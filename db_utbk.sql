-- --------------------------------------------------------
-- Host:                         127.0.0.1
-- Server version:               8.0.30 - MySQL Community Server - GPL
-- Server OS:                    Win64
-- HeidiSQL Version:             12.1.0.6537
-- --------------------------------------------------------

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET NAMES utf8 */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;


-- Dumping database structure for db_utbk
CREATE DATABASE IF NOT EXISTS `db_utbk` /*!40100 DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci */ /*!80016 DEFAULT ENCRYPTION='N' */;
USE `db_utbk`;

-- Dumping structure for table db_utbk.announcements
CREATE TABLE IF NOT EXISTS `announcements` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(150) NOT NULL,
  `body` text NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_by` int DEFAULT NULL,
  `created_at` bigint NOT NULL,
  `expires_at` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_active` (`is_active`,`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.attempt_sections
CREATE TABLE IF NOT EXISTS `attempt_sections` (
  `attempt_id` int NOT NULL,
  `section_idx` int NOT NULL,
  `subtest_id` varchar(20) NOT NULL,
  `total` int NOT NULL,
  `correct` int NOT NULL,
  `wrong` int NOT NULL,
  `points` int NOT NULL,
  `closed_at` bigint NOT NULL,
  PRIMARY KEY (`attempt_id`,`section_idx`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.audit_logs
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `actor_id` int DEFAULT NULL,
  `action` varchar(40) NOT NULL,
  `target` varchar(80) DEFAULT NULL,
  `detail` varchar(500) DEFAULT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `created_at` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_time` (`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=131 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.classes
CREATE TABLE IF NOT EXISTS `classes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL,
  `created_at` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.exams
CREATE TABLE IF NOT EXISTS `exams` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(150) NOT NULL,
  `description` text,
  `kind` varchar(10) NOT NULL DEFAULT 'sekolah',
  `sections` text NOT NULL,
  `status` varchar(10) NOT NULL DEFAULT 'draft',
  `start_at` bigint DEFAULT NULL,
  `end_at` bigint DEFAULT NULL,
  `access_token` varchar(12) DEFAULT NULL,
  `max_attempts` int NOT NULL DEFAULT '1',
  `max_violations` int NOT NULL DEFAULT '3',
  `shuffle_questions` tinyint(1) NOT NULL DEFAULT '1',
  `shuffle_options` tinyint(1) NOT NULL DEFAULT '1',
  `result_mode` varchar(10) NOT NULL DEFAULT 'score',
  `created_by` int DEFAULT NULL,
  `created_at` bigint NOT NULL,
  `updated_at` bigint DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.exam_attempts
CREATE TABLE IF NOT EXISTS `exam_attempts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `exam_id` int NOT NULL,
  `user_id` int NOT NULL,
  `status` varchar(10) NOT NULL DEFAULT 'running',
  `current_section` int NOT NULL DEFAULT '0',
  `section_started_at` bigint NOT NULL,
  `started_at` bigint NOT NULL,
  `finished_at` bigint DEFAULT NULL,
  `end_reason` varchar(12) DEFAULT NULL,
  `violations` int NOT NULL DEFAULT '0',
  `last_violation_at` bigint DEFAULT NULL,
  `last_seen_at` bigint DEFAULT NULL,
  `extra_seconds` int NOT NULL DEFAULT '0',
  `ip` varchar(64) DEFAULT NULL,
  `user_agent` varchar(255) DEFAULT NULL,
  `plan` mediumtext NOT NULL,
  `answers` mediumtext,
  `total_questions` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_exam_user` (`exam_id`,`user_id`),
  KEY `idx_user_status` (`user_id`,`status`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.exam_classes
CREATE TABLE IF NOT EXISTS `exam_classes` (
  `exam_id` int NOT NULL,
  `class_id` int NOT NULL,
  PRIMARY KEY (`exam_id`,`class_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.export_files
CREATE TABLE IF NOT EXISTS `export_files` (
  `id` int NOT NULL AUTO_INCREMENT,
  `file_id` varchar(40) NOT NULL,
  `title` varchar(200) NOT NULL,
  `kind` varchar(10) NOT NULL,
  `filename` varchar(200) NOT NULL,
  `size_bytes` int NOT NULL DEFAULT '0',
  `created_by` int DEFAULT NULL,
  `created_at` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `file_id` (`file_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.materials
CREATE TABLE IF NOT EXISTS `materials` (
  `id` int NOT NULL AUTO_INCREMENT,
  `subject_id` int DEFAULT NULL,
  `title` varchar(150) NOT NULL,
  `content` text,
  `image_url` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `subject_id` (`subject_id`),
  CONSTRAINT `materials_ibfk_1` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.old_questions
CREATE TABLE IF NOT EXISTS `old_questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `subject_id` int DEFAULT NULL,
  `question_text` text NOT NULL,
  `question_image_url` varchar(255) DEFAULT NULL,
  `option_a` text NOT NULL,
  `option_b` text NOT NULL,
  `option_c` text NOT NULL,
  `option_d` text NOT NULL,
  `option_e` text NOT NULL,
  `correct_option` enum('A','B','C','D','E') NOT NULL,
  `score_correct` decimal(4,1) DEFAULT '4.0',
  `score_wrong` decimal(4,1) DEFAULT '-1.0',
  PRIMARY KEY (`id`),
  KEY `subject_id` (`subject_id`),
  CONSTRAINT `old_questions_ibfk_1` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.practice_results
CREATE TABLE IF NOT EXISTS `practice_results` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `subtest_id` varchar(20) NOT NULL,
  `source` varchar(10) NOT NULL,
  `attempt_id` int DEFAULT NULL,
  `total` int NOT NULL,
  `correct` int NOT NULL,
  `wrong` int NOT NULL,
  `points` int NOT NULL,
  `created_at` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_time` (`user_id`,`created_at`)
) ENGINE=InnoDB AUTO_INCREMENT=28 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.questions
CREATE TABLE IF NOT EXISTS `questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(40) DEFAULT NULL,
  `subtest_id` varchar(20) NOT NULL,
  `passage` text,
  `text` text NOT NULL,
  `options` text NOT NULL,
  `correct_index` tinyint NOT NULL,
  `explanation` text,
  `difficulty` tinyint NOT NULL DEFAULT '2',
  `usage_type` varchar(10) NOT NULL DEFAULT 'semua',
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `created_by` int DEFAULT NULL,
  `created_at` bigint NOT NULL,
  `updated_at` bigint DEFAULT NULL,
  `image_url` varchar(255) DEFAULT NULL,
  `option_images` text,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`),
  KEY `idx_subtest` (`subtest_id`,`is_active`)
) ENGINE=InnoDB AUTO_INCREMENT=2041 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.rooms
CREATE TABLE IF NOT EXISTS `rooms` (
  `id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(8) NOT NULL,
  `host_id` int NOT NULL,
  `subtest_id` varchar(20) NOT NULL,
  `question_ids` text NOT NULL,
  `duration_seconds` int NOT NULL,
  `status` varchar(10) NOT NULL DEFAULT 'waiting',
  `started_at` bigint DEFAULT NULL,
  `created_at` bigint NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `code` (`code`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.room_players
CREATE TABLE IF NOT EXISTS `room_players` (
  `id` int NOT NULL AUTO_INCREMENT,
  `room_id` int NOT NULL,
  `user_id` int NOT NULL,
  `joined_at` bigint NOT NULL,
  `score` int NOT NULL DEFAULT '0',
  `correct` int NOT NULL DEFAULT '0',
  `wrong` int NOT NULL DEFAULT '0',
  `answers` text,
  `submitted_at` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_room_user` (`room_id`,`user_id`),
  KEY `idx_room` (`room_id`)
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.subjects
CREATE TABLE IF NOT EXISTS `subjects` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(50) NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.subtests
CREATE TABLE IF NOT EXISTS `subtests` (
  `id` varchar(20) NOT NULL,
  `code` varchar(10) NOT NULL,
  `name` varchar(100) NOT NULL,
  `is_utbk` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.tryouts
CREATE TABLE IF NOT EXISTS `tryouts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(100) NOT NULL,
  `duration_minutes` int NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.tryout_attempts
CREATE TABLE IF NOT EXISTS `tryout_attempts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `status` varchar(10) NOT NULL DEFAULT 'running',
  `current_section` int NOT NULL DEFAULT '0',
  `section_started_at` bigint NOT NULL,
  `started_at` bigint NOT NULL,
  `finished_at` bigint DEFAULT NULL,
  `end_reason` varchar(12) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_user_status` (`user_id`,`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.tryout_questions
CREATE TABLE IF NOT EXISTS `tryout_questions` (
  `id` int NOT NULL AUTO_INCREMENT,
  `tryout_id` int DEFAULT NULL,
  `question_id` int DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `tryout_id` (`tryout_id`),
  KEY `question_id` (`question_id`),
  CONSTRAINT `tryout_questions_ibfk_1` FOREIGN KEY (`tryout_id`) REFERENCES `tryouts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `tryout_questions_ibfk_2` FOREIGN KEY (`question_id`) REFERENCES `old_questions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.users
CREATE TABLE IF NOT EXISTS `users` (
  `id` int NOT NULL AUTO_INCREMENT,
  `name` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  `role` varchar(10) NOT NULL DEFAULT 'siswa',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `nis` varchar(30) DEFAULT NULL,
  `class_id` int DEFAULT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT '1',
  `must_change_password` tinyint(1) NOT NULL DEFAULT '0',
  `failed_logins` int NOT NULL DEFAULT '0',
  `locked_until` bigint DEFAULT NULL,
  `session_id` varchar(64) DEFAULT NULL,
  `last_login_at` bigint DEFAULT NULL,
  `created_ms` bigint DEFAULT NULL,
  `logout_at` bigint DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `uq_users_nis` (`nis`),
  KEY `idx_users_class` (`class_id`)
) ENGINE=InnoDB AUTO_INCREMENT=19 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.user_answers
CREATE TABLE IF NOT EXISTS `user_answers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_tryout_id` int DEFAULT NULL,
  `question_id` int DEFAULT NULL,
  `selected_option` enum('A','B','C','D','E') DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `user_tryout_id` (`user_tryout_id`),
  KEY `question_id` (`question_id`),
  CONSTRAINT `user_answers_ibfk_1` FOREIGN KEY (`user_tryout_id`) REFERENCES `user_tryouts` (`id`) ON DELETE CASCADE,
  CONSTRAINT `user_answers_ibfk_2` FOREIGN KEY (`question_id`) REFERENCES `old_questions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.user_tryouts
CREATE TABLE IF NOT EXISTS `user_tryouts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int DEFAULT NULL,
  `tryout_id` int DEFAULT NULL,
  `started_at` datetime NOT NULL,
  `end_time` datetime NOT NULL,
  `finished_at` datetime DEFAULT NULL,
  `total_score` decimal(6,2) DEFAULT '0.00',
  `status` enum('ongoing','finished','force_closed') DEFAULT 'ongoing',
  PRIMARY KEY (`id`),
  KEY `user_id` (`user_id`),
  KEY `tryout_id` (`tryout_id`),
  CONSTRAINT `user_tryouts_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `user_tryouts_ibfk_2` FOREIGN KEY (`tryout_id`) REFERENCES `tryouts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.user_violations
CREATE TABLE IF NOT EXISTS `user_violations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_tryout_id` int DEFAULT NULL,
  `violation_type` varchar(50) NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `user_tryout_id` (`user_tryout_id`),
  CONSTRAINT `user_violations_ibfk_1` FOREIGN KEY (`user_tryout_id`) REFERENCES `user_tryouts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

-- Dumping structure for table db_utbk.violation_logs
CREATE TABLE IF NOT EXISTS `violation_logs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `attempt_id` int NOT NULL,
  `user_id` int NOT NULL,
  `type` varchar(20) NOT NULL,
  `counted` tinyint(1) NOT NULL DEFAULT '1',
  `detail` varchar(200) DEFAULT NULL,
  `created_at` bigint NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_attempt` (`attempt_id`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Data exporting was unselected.

/*!40103 SET TIME_ZONE=IFNULL(@OLD_TIME_ZONE, 'system') */;
/*!40101 SET SQL_MODE=IFNULL(@OLD_SQL_MODE, '') */;
/*!40014 SET FOREIGN_KEY_CHECKS=IFNULL(@OLD_FOREIGN_KEY_CHECKS, 1) */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40111 SET SQL_NOTES=IFNULL(@OLD_SQL_NOTES, 1) */;
