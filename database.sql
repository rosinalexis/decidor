-- Schéma de référence de la base "decidor".
-- Les tables sont créées automatiquement par Sequelize (sync) au démarrage de l'app ;
-- ce fichier sert de documentation et d'init de secours (monté dans
-- /docker-entrypoint-initdb.d, il s'exécute à la première création du volume MySQL).

CREATE DATABASE IF NOT EXISTS decidor CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE decidor;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS decisions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_decisions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS criteria (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  decision_id INT UNSIGNED NOT NULL,
  parent_id INT UNSIGNED NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  weight DECIMAL(6,4) NOT NULL DEFAULT 1.0000, -- relatif à ses frères, somme des frères = 1
  type ENUM('quantitative','qualitative') NOT NULL DEFAULT 'quantitative',
  unit VARCHAR(50) NULL,
  is_beneficial TINYINT(1) NOT NULL DEFAULT 1,  -- 1 = bénéfique, 0 = coût
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_criteria_decision FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE,
  CONSTRAINT fk_criteria_parent FOREIGN KEY (parent_id) REFERENCES criteria(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS alternatives (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  decision_id INT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_alternatives_decision FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS evaluations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  criterion_id INT UNSIGNED NOT NULL,
  alternative_id INT UNSIGNED NOT NULL,
  value DOUBLE NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_eval (criterion_id, alternative_id),
  CONSTRAINT fk_eval_criterion FOREIGN KEY (criterion_id) REFERENCES criteria(id) ON DELETE CASCADE,
  CONSTRAINT fk_eval_alternative FOREIGN KEY (alternative_id) REFERENCES alternatives(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Comparaisons par paires AHP.
-- matrix_type = 'criteria'    : comparaison des critères racines (criterion_id NULL,
--                               item_a_id / item_b_id = ids de critères racines)
-- matrix_type = 'alternative' : comparaison des alternatives sur le critère feuille
--                               criterion_id (item_a_id / item_b_id = ids d'alternatives)
-- value = importance de A par rapport à B (échelle de Saaty, 1/9 à 9).
-- Convention : on ne stocke que la paire canonique (item_a_id < item_b_id),
-- la réciproque est déduite (1/value).
CREATE TABLE IF NOT EXISTS pairwise_comparisons (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  decision_id INT UNSIGNED NOT NULL,
  matrix_type ENUM('criteria','alternative') NOT NULL,
  criterion_id INT UNSIGNED NULL,
  item_a_id INT UNSIGNED NOT NULL,
  item_b_id INT UNSIGNED NOT NULL,
  value DOUBLE NOT NULL,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_pairwise (decision_id, matrix_type, criterion_id, item_a_id, item_b_id),
  CONSTRAINT fk_pc_decision FOREIGN KEY (decision_id) REFERENCES decisions(id) ON DELETE CASCADE,
  CONSTRAINT fk_pc_criterion FOREIGN KEY (criterion_id) REFERENCES criteria(id) ON DELETE CASCADE
) ENGINE=InnoDB;
