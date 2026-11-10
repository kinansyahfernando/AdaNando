import 'package:flutter_test/flutter_test.dart';

import 'package:frontend/features/student_dashboard/data/models/question.dart';
import 'package:frontend/features/student_dashboard/data/models/session_result.dart';
import 'package:frontend/features/student_dashboard/data/models/tryout.dart';
import 'package:frontend/features/student_dashboard/data/bank_lookup.dart';
import 'package:frontend/features/student_dashboard/data/models/result_entry.dart';
import 'package:frontend/features/student_dashboard/data/study_stats.dart';

/// Uji model murni (tanpa platform). Jalankan: flutter test
void main() {
  group('Soal selama ujian', () {
    test('tidak membawa kunci jawaban', () {
      final q = Question.fromJson({
        'id': 7,
        'text': 'Contoh?',
        'options': ['a', 'b', 'c', 'd'],
      }, subtestId: 'pu');

      expect(q.hasKey, isFalse);
      expect(q.correctIndex, -1);
      expect(q.explanation, isEmpty);
      expect(q.correctLabel, '-');
    });

    test('kunci baru terisi lewat withKey', () {
      final q = const Question(
        id: '1',
        subtestId: 'pu',
        text: 'x',
        options: ['a', 'b'],
      ).withKey(correctIndex: 1, explanation: 'karena b');

      expect(q.hasKey, isTrue);
      expect(q.correctLabel, 'B');
      expect(q.explanation, 'karena b');
    });
  });

  group('Gambar pada soal', () {
    test('imageUrl dan optionImages terbaca; pilihan khusus-gambar diberi label', () {
      final q = Question.fromJson({
        'id': 1,
        'text': 'Mana kubus?',
        'imageUrl': '/uploads/questions/2026/11/a.png',
        'options': ['Opsi A', '', 'Opsi C'],
        'optionImages': [null, '/uploads/questions/2026/11/b.png', null],
      }, subtestId: 'pu');

      expect(q.imageUrl, '/uploads/questions/2026/11/a.png');
      expect(q.optionImage(0), isNull);
      expect(q.optionImage(1), '/uploads/questions/2026/11/b.png');
      expect(q.optionLabel(1), '(gambar)');
      expect(q.optionLabel(0), 'Opsi A');
      expect(q.withKey(correctIndex: 1, explanation: '').imageUrl, q.imageUrl);
    });
  });

  group('Respons server', () {
    test('SectionData: urutan soal dan jawaban tersimpan', () {
      final data = SectionData.fromJson({
        'sectionIndex': 1,
        'subtest': {'id': 'pu', 'name': 'Penalaran Umum'},
        'questions': [
          {'text': 'S1', 'options': ['a', 'b']},
          {'text': 'S2', 'options': ['c', 'd']},
        ],
        'answers': {'1': 0},
        'endsAt': 1000,
        'serverNow': 500,
      });

      expect(data.sectionIndex, 1);
      expect(data.questions.length, 2);
      expect(data.questions.first.hasKey, isFalse);
      expect(data.answers, {1: 0});
    });

    test('TryoutState: nilai tersembunyi bila server tidak mengirim', () {
      final s = TryoutState.fromJson({
        'attempt': {
          'id': 3,
          'status': 'finished',
          'currentSection': 0,
          'endReason': 'violation',
          'violations': 3,
          'maxViolations': 3,
        },
        'exam': {
          'id': 9,
          'title': 'Ulangan',
          'kind': 'sekolah',
          'sections': [
            {'id': 'pu', 'name': 'PU', 'questions': 10, 'seconds': 600},
          ],
        },
        'result': null,
        'reviewAvailable': false,
      });

      expect(s.isFinished, isTrue);
      expect(s.endReason, 'violation');
      expect(s.result, isNull);
      expect(s.totalQuestions, 10);
    });

    test('ExamScore dibaca apa adanya dari server', () {
      final score = ExamScore.fromJson({
        'total': 4,
        'correct': 3,
        'wrong': 1,
        'points': 11,
        'score': 75,
        'sections': [
          {'id': 'pu', 'name': 'PU', 'total': 4, 'correct': 3, 'wrong': 1, 'points': 11, 'worked': true},
        ],
      });

      expect(score.points, 11);
      expect(score.blank, 0);
      expect(score.sections.single.worked, isTrue);
    });
  });


  group('Statistik belajar (rentetan, target, lencana)', () {
    final now = DateTime(2026, 11, 10, 15, 0);

    ResultEntry entry(DateTime d, {int total = 10, int correct = 8, String source = 'latihan'}) => ResultEntry(
      id: d.millisecondsSinceEpoch,
      subtestId: 'pu',
      source: source,
      total: total,
      correct: correct,
      wrong: total - correct,
      points: correct * 4 - (total - correct),
      createdAt: d.millisecondsSinceEpoch,
    );

    test('tanpa riwayat: semua nol dan lencana terkunci', () {
      final s = StudyStats.compute(const [], now: now);
      expect(s.streak, 0);
      expect(s.studiedToday, isFalse);
      expect(s.todayProgress, 0);
      expect(s.unlockedCount, 0);
    });

    test('rentetan menghitung hari berturut-turut sampai hari ini', () {
      final s = StudyStats.compute([
        entry(now),
        entry(now.subtract(const Duration(days: 1))),
        entry(now.subtract(const Duration(days: 2))),
        entry(now.subtract(const Duration(days: 5))),
      ], now: now);
      expect(s.streak, 3);
      expect(s.bestStreak, 3);
      expect(s.studiedToday, isTrue);
      expect(s.badges.firstWhere((b) => b.id == 'streak3').unlocked, isTrue);
    });

    test('belum belajar hari ini tapi kemarin ya: rentetan tidak putus', () {
      final s = StudyStats.compute([
        entry(now.subtract(const Duration(days: 1))),
        entry(now.subtract(const Duration(days: 2))),
      ], now: now);
      expect(s.streak, 2);
      expect(s.studiedToday, isFalse);
    });

    test('lewat sehari penuh memutus rentetan', () {
      final s = StudyStats.compute([entry(now.subtract(const Duration(days: 3)))], now: now);
      expect(s.streak, 0);
    });

    test('target harian dan lencana soal / akurasi / try out', () {
      final s = StudyStats.compute([
        entry(now, total: 30, correct: 27),
        entry(now.subtract(const Duration(days: 9)), total: 80, correct: 70, source: 'tryout'),
      ], now: now);
      expect(s.todayQuestions, 30);
      expect(s.todayDone, isTrue);
      expect(s.todayProgress, 1);
      expect(s.totalQuestions, 110);
      for (final id in ['first', 'target', 'q100', 'acc80', 'tryout']) {
        expect(s.badges.firstWhere((b) => b.id == id).unlocked, isTrue, reason: id);
      }
      expect(s.badges.firstWhere((b) => b.id == 'streak7').unlocked, isFalse);
    });
  });

  group('SessionResult', () {
    test('memakai angka server bila pembahasan belum dibuka', () {
      final r = SessionResult(
        subtest: BankLookup.forSection('pu', 'Penalaran Umum'),
        questions: const [],
        answers: const {},
        fixedTotal: 10,
        fixedCorrect: 7,
        fixedWrong: 2,
      );

      expect(r.hasReview, isFalse);
      expect(r.correct, 7);
      expect(r.wrong, 2);
      expect(r.blank, 1);
      expect(r.points, 26);
    });

    test('mapel buatan sekolah mendapat tampilan umum', () {
      final s = BankLookup.forSection('mtk-xi', 'Matematika Kelas XI');
      expect(s.id, 'mtk-xi');
      expect(s.code, 'MKX');
    });
  });
}
