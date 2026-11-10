import 'dart:convert';

import 'package:dio/dio.dart';

import '../../features/student_dashboard/data/room_repository.dart' show ApiException;
import '../network/dio_client.dart';

/// Gambar yang dipilih pengguna. Memakai bytes (bukan File) supaya jalan sama
/// di web, Android, iOS, dan desktop.
/// Contoh dari file_picker:  PickedImage(file.name, file.bytes!)
class PickedImage {
  const PickedImage(this.filename, this.bytes);

  final String filename;
  final List<int> bytes;
}

class OptionDraft {
  const OptionDraft({this.text = '', this.image});

  /// Boleh kosong bila pilihan hanya berisi gambar.
  final String text;
  final PickedImage? image;
}

/// Isi satu soal yang akan dikirim ke server.
class QuestionDraft {
  const QuestionDraft({
    required this.subtestId,
    required this.text,
    required this.options,
    required this.correctIndex,
    this.questionImage,
    this.passage = '',
    this.explanation = '',
    this.usage = 'ujian',
  });

  final String subtestId;
  final String text;
  final String passage;
  final String explanation;

  /// 'ujian' | 'latihan' | 'semua'
  final String usage;
  final List<OptionDraft> options;
  final int correctIndex;
  final PickedImage? questionImage;
}

class BulkImportResult {
  const BulkImportResult({
    required this.created,
    required this.images,
    required this.errors,
  });

  final int created;
  final int images;

  /// Baris Excel yang gagal beserta alasannya.
  final List<({int row, String message})> errors;
}

/// Mengirim soal (teks + gambar) ke API Express dalam SATU permintaan
/// multipart/form-data: bagian "data" berisi JSON teks soal, sedangkan
/// berkas gambar dikirim sebagai "questionImage" dan "optionImage0..5".
/// Hanya akun guru / admin yang diizinkan server.
class QuestionUploadService {
  QuestionUploadService({Dio? dio}) : _dio = dio ?? DioClient.instance;

  final Dio _dio;

  Map<String, dynamic> _dataOf(
    QuestionDraft d, {
    bool removeQuestionImage = false,
    Set<int> removeOptionImages = const {},
  }) {
    return {
      'subtestId': d.subtestId,
      'text': d.text,
      'passage': d.passage,
      'explanation': d.explanation,
      'usage': d.usage,
      'correctIndex': d.correctIndex,
      'options': [for (final o in d.options) o.text],
      'removeQuestionImage': removeQuestionImage,
      'removeOptionImages': removeOptionImages.toList(),
    };
  }

  FormData _formOf(
    QuestionDraft d, {
    bool removeQuestionImage = false,
    Set<int> removeOptionImages = const {},
  }) {
    final form = FormData();
    form.fields.add(
      MapEntry(
        'data',
        jsonEncode(
          _dataOf(
            d,
            removeQuestionImage: removeQuestionImage,
            removeOptionImages: removeOptionImages,
          ),
        ),
      ),
    );
    final qi = d.questionImage;
    if (qi != null) {
      form.files.add(
        MapEntry(
          'questionImage',
          MultipartFile.fromBytes(qi.bytes, filename: qi.filename),
        ),
      );
    }
    for (var i = 0; i < d.options.length; i++) {
      final img = d.options[i].image;
      if (img != null) {
        form.files.add(
          MapEntry(
            'optionImage$i',
            MultipartFile.fromBytes(img.bytes, filename: img.filename),
          ),
        );
      }
    }
    return form;
  }

  /// Buat soal baru. Mengembalikan id soal.
  Future<int> createQuestion(
    QuestionDraft draft, {
    void Function(int sent, int total)? onProgress,
  }) async {
    final response = await _dio.post(
      '/admin/questions/multipart',
      data: _formOf(draft),
      options: Options(contentType: Headers.multipartFormDataContentType),
      onSendProgress: onProgress,
    );
    return (_handle(response)['id'] as num).toInt();
  }

  /// Ubah soal. Gambar baru menggantikan yang lama; gambar lama dipertahankan
  /// bila tidak diganti / dihapus.
  Future<void> updateQuestion(
    int id,
    QuestionDraft draft, {
    bool removeQuestionImage = false,
    Set<int> removeOptionImages = const {},
    void Function(int sent, int total)? onProgress,
  }) async {
    final response = await _dio.put(
      '/admin/questions/$id/multipart',
      data: _formOf(
        draft,
        removeQuestionImage: removeQuestionImage,
        removeOptionImages: removeOptionImages,
      ),
      options: Options(contentType: Headers.multipartFormDataContentType),
      onSendProgress: onProgress,
    );
    _handle(response);
  }

  /// Impor massal: berkas Excel (.xlsx) + ZIP berisi gambar (opsional).
  Future<BulkImportResult> importExcel({
    required PickedImage excel,
    PickedImage? zip,
    void Function(int sent, int total)? onProgress,
  }) async {
    final form = FormData();
    form.files.add(
      MapEntry(
        'excel',
        MultipartFile.fromBytes(excel.bytes, filename: excel.filename),
      ),
    );
    if (zip != null) {
      form.files.add(
        MapEntry(
          'images',
          MultipartFile.fromBytes(zip.bytes, filename: zip.filename),
        ),
      );
    }
    final response = await _dio.post(
      '/admin/questions/import-excel',
      data: form,
      options: Options(
        contentType: Headers.multipartFormDataContentType,
        // ZIP besar butuh waktu kirim lebih lama dari batas bawaan
        sendTimeout: const Duration(minutes: 5),
        receiveTimeout: const Duration(minutes: 5),
      ),
      onSendProgress: onProgress,
    );
    final data = _handle(response);
    return BulkImportResult(
      created: (data['created'] as num?)?.toInt() ?? 0,
      images: (data['images'] as num?)?.toInt() ?? 0,
      errors: [
        for (final e in (data['errors'] as List? ?? const []))
          (
            row: ((e as Map)['row'] as num).toInt(),
            message: e['message'].toString(),
          ),
      ],
    );
  }

  Map<String, dynamic> _handle(Response response) {
    final code = response.statusCode ?? 0;
    final data = response.data;
    if (code >= 200 && code < 300 && data is Map<String, dynamic>) return data;
    final message = (data is Map && data['message'] != null)
        ? data['message'].toString()
        : 'Terjadi kesalahan (kode $code)';
    throw ApiException(message, code);
  }
}
