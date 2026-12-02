-- ============================================================
-- Migration 0036 — Sistema: Roles & Permisos + LinguaLab: LexiScan
-- ============================================================
-- Ejecutar en Supabase SQL Editor o con:
--   psql $DATABASE_URL_UNPOOLED -f supabase/migrations/0036_sistema_roles_lingualab_lexiscan.sql
-- ============================================================

-- ── 1. SHARED: Roles ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shared.roles (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  is_default  BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed: roles base del sistema
INSERT INTO shared.roles (name, description, is_default) VALUES
  ('Administrador', 'Acceso completo a todos los módulos y configuración del sistema', false),
  ('Estudiante',    'Acceso a los módulos de aprendizaje de idiomas', true)
ON CONFLICT (name) DO NOTHING;

-- ── 2. SHARED: User Roles ────────────────────────────────────
CREATE TABLE IF NOT EXISTS shared.user_roles (
  user_id     UUID NOT NULL,
  role_id     INT  NOT NULL REFERENCES shared.roles(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_by UUID,
  PRIMARY KEY (user_id, role_id)
);

-- ── 3. SHARED: Modules ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS shared.modules (
  id          SERIAL PRIMARY KEY,
  key         VARCHAR(100) NOT NULL UNIQUE,
  label       VARCHAR(200) NOT NULL,
  description TEXT,
  app_name    VARCHAR(100) NOT NULL DEFAULT 'english',
  section     VARCHAR(100),
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT true
);

-- Seed: módulos de la plataforma
INSERT INTO shared.modules (key, label, app_name, section, sort_order) VALUES
  ('dashboard',         'Dashboard',          'english', 'General',              1),
  ('bbc-learning',      'BBC Learning',       'english', 'Módulo Administrador', 2),
  ('flashcards',        'Flashcards',         'english', 'Módulo Administrador', 3),
  ('irregular-verbs',   'Verbos Irregulares', 'english', 'Módulo Administrador', 4),
  ('asistente-ia',      'Asistente IA',       'english', 'Módulo Administrador', 5),
  ('videos',            'Videos',             'english', 'Módulo Administrador', 6),
  ('lexiscan',          'LexiScan',           'english', 'LinguaLab',            7),
  ('sistema-usuarios',  'Usuarios',           'english', 'Sistema',              8),
  ('sistema-roles',     'Roles',              'english', 'Sistema',              9),
  ('sistema-permisos',  'Permisos',           'english', 'Sistema',             10),
  ('sistema-parametros','Parámetros',         'english', 'Sistema',             11)
ON CONFLICT (key) DO NOTHING;

-- ── 4. SHARED: Role Permissions ──────────────────────────────
CREATE TABLE IF NOT EXISTS shared.role_permissions (
  role_id    INT          NOT NULL REFERENCES shared.roles(id) ON DELETE CASCADE,
  module_key VARCHAR(100) NOT NULL,
  has_access BOOLEAN      NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_by UUID,
  PRIMARY KEY (role_id, module_key)
);

-- Seed permisos por defecto:
-- Administrador = acceso a todo
-- Estudiante = acceso solo a módulos de aprendizaje
DO $$
DECLARE
  v_admin_id INT;
  v_student_id INT;
BEGIN
  SELECT id INTO v_admin_id FROM shared.roles WHERE name = 'Administrador';
  SELECT id INTO v_student_id FROM shared.roles WHERE name = 'Estudiante';

  IF v_admin_id IS NOT NULL THEN
    INSERT INTO shared.role_permissions (role_id, module_key, has_access) VALUES
      (v_admin_id, 'dashboard',          true),
      (v_admin_id, 'bbc-learning',       true),
      (v_admin_id, 'flashcards',         true),
      (v_admin_id, 'irregular-verbs',    true),
      (v_admin_id, 'asistente-ia',       true),
      (v_admin_id, 'videos',             true),
      (v_admin_id, 'lexiscan',           true),
      (v_admin_id, 'sistema-usuarios',   true),
      (v_admin_id, 'sistema-roles',      true),
      (v_admin_id, 'sistema-permisos',   true),
      (v_admin_id, 'sistema-parametros', true)
    ON CONFLICT (role_id, module_key) DO NOTHING;
  END IF;

  IF v_student_id IS NOT NULL THEN
    INSERT INTO shared.role_permissions (role_id, module_key, has_access) VALUES
      (v_student_id, 'dashboard',          true),
      (v_student_id, 'bbc-learning',       true),
      (v_student_id, 'flashcards',         true),
      (v_student_id, 'irregular-verbs',    true),
      (v_student_id, 'asistente-ia',       true),
      (v_student_id, 'videos',             true),
      (v_student_id, 'lexiscan',           true),
      (v_student_id, 'sistema-usuarios',   false),
      (v_student_id, 'sistema-roles',      false),
      (v_student_id, 'sistema-permisos',   false),
      (v_student_id, 'sistema-parametros', false)
    ON CONFLICT (role_id, module_key) DO NOTHING;
  END IF;
END $$;

-- ── 5. ENGLISH: LexiScan Enums ───────────────────────────────
DO $$ BEGIN
  CREATE TYPE english.lexiscan_page_status AS ENUM ('processing', 'ready', 'error');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE english.verb_tense AS ENUM ('base', 'past_simple', 'past_participle', 'present_participle');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── 6. ENGLISH: LexiScan Pages ───────────────────────────────
CREATE TABLE IF NOT EXISTS english.lexiscan_pages (
  id            SERIAL PRIMARY KEY,
  user_id       UUID NOT NULL,
  title         VARCHAR(300) NOT NULL DEFAULT 'Página sin título',
  image_url     TEXT,
  raw_text      TEXT,
  page_number   INT,
  book_name     VARCHAR(300),
  status        english.lexiscan_page_status NOT NULL DEFAULT 'processing',
  error_message TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lexiscan_pages_user ON english.lexiscan_pages(user_id);

-- ── 7. ENGLISH: LexiScan Verbs ───────────────────────────────
CREATE TABLE IF NOT EXISTS english.lexiscan_verbs (
  id                     SERIAL PRIMARY KEY,
  page_id                INT NOT NULL REFERENCES english.lexiscan_pages(id) ON DELETE CASCADE,
  verb_base              VARCHAR(200) NOT NULL,
  verb_past_simple       VARCHAR(200),
  verb_past_participle   VARCHAR(200),
  verb_present_participle VARCHAR(200),
  translation_es         VARCHAR(300),
  context_sentence       TEXT
);

CREATE INDEX IF NOT EXISTS idx_lexiscan_verbs_page ON english.lexiscan_verbs(page_id);

-- ── 8. ENGLISH: LexiScan Sentences ───────────────────────────
CREATE TABLE IF NOT EXISTS english.lexiscan_sentences (
  id          SERIAL PRIMARY KEY,
  page_id     INT NOT NULL REFERENCES english.lexiscan_pages(id) ON DELETE CASCADE,
  sentence_en TEXT NOT NULL,
  sentence_es TEXT,
  difficulty  VARCHAR(20) NOT NULL DEFAULT 'intermediate'
    CHECK (difficulty IN ('beginner', 'intermediate', 'advanced'))
);

CREATE INDEX IF NOT EXISTS idx_lexiscan_sentences_page ON english.lexiscan_sentences(page_id);

-- ── 9. ENGLISH: LexiScan Evaluations ─────────────────────────
CREATE TABLE IF NOT EXISTS english.lexiscan_evaluations (
  id               SERIAL PRIMARY KEY,
  user_id          UUID NOT NULL,
  page_id          INT NOT NULL REFERENCES english.lexiscan_pages(id) ON DELETE CASCADE,
  total_questions  INT NOT NULL DEFAULT 0,
  correct_count    INT NOT NULL DEFAULT 0,
  score_percentage NUMERIC(5,2),
  status           english.eval_status NOT NULL DEFAULT 'pending',
  started_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lexiscan_evals_user ON english.lexiscan_evaluations(user_id);
CREATE INDEX IF NOT EXISTS idx_lexiscan_evals_page ON english.lexiscan_evaluations(page_id);

-- ── 10. ENGLISH: LexiScan Evaluation Questions ───────────────
CREATE TABLE IF NOT EXISTS english.lexiscan_evaluation_questions (
  id               SERIAL PRIMARY KEY,
  evaluation_id    INT NOT NULL REFERENCES english.lexiscan_evaluations(id) ON DELETE CASCADE,
  question_text    TEXT NOT NULL,
  question_type    english.question_type NOT NULL DEFAULT 'multiple_choice',
  correct_answer   TEXT NOT NULL,
  user_answer      TEXT,
  is_correct       BOOLEAN,
  options          JSONB,
  explanation      TEXT,
  sort_order       INT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_lexiscan_eq_eval ON english.lexiscan_evaluation_questions(evaluation_id);

-- ============================================================
-- FIN DE MIGRACIÓN 0036
-- ============================================================
