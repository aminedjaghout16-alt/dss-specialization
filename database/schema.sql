-- Decision Support System for University Specialization Selection
-- MySQL 8.0.16+ / MariaDB 10.5+ (CHECK constraints are enforced from these versions)

CREATE TABLE IF NOT EXISTS students (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name       VARCHAR(120) NOT NULL,
  email           VARCHAR(160) NULL,
  gpa             DECIMAL(4,2) NULL,
  strengths       VARCHAR(255) NULL,
  interests       VARCHAR(255) NULL,
  career_goal     VARCHAR(255) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_email (email),
  CONSTRAINT ck_students_gpa CHECK (gpa IS NULL OR (gpa >= 0 AND gpa <= 20))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS specializations (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name            VARCHAR(120) NOT NULL,
  description     VARCHAR(500) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_specializations_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A criterion carries its own direction and weight.
CREATE TABLE IF NOT EXISTS criteria (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name            VARCHAR(120) NOT NULL,
  direction       ENUM('max','min') NOT NULL DEFAULT 'max',
  weight          DECIMAL(5,4) NOT NULL DEFAULT 0,
  sort_order      INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_criteria_name (name),
  CONSTRAINT ck_criteria_weight CHECK (weight >= 0 AND weight <= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- One score per student, specialization and criterion.
CREATE TABLE IF NOT EXISTS evaluations (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id         INT UNSIGNED NOT NULL,
  specialization_id  INT UNSIGNED NOT NULL,
  criterion_id       INT UNSIGNED NOT NULL,
  score              TINYINT UNSIGNED NOT NULL,
  updated_at         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_evaluation_cell (student_id, specialization_id, criterion_id),
  CONSTRAINT fk_eval_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_eval_spec FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON DELETE CASCADE,
  CONSTRAINT fk_eval_criterion FOREIGN KEY (criterion_id) REFERENCES criteria(id) ON DELETE CASCADE,
  CONSTRAINT ck_eval_score CHECK (score BETWEEN 1 AND 10)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
