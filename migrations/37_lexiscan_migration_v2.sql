-- ============================================================
-- LexiScan: Historial de versiones de texto  (v2 — sin FK)
-- Schema: english
-- Tabla:  lexiscan_text_versions
-- Fecha:  2026-12-02
-- ============================================================
-- NOTA: Se eliminó la FK hacia lexiscan_pages porque el tipo
-- de su columna id en Supabase no coincide con UUID.
-- La integridad se maneja a nivel de aplicación.
-- ============================================================

CREATE TABLE IF NOT EXISTS english.lexiscan_text_versions (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id      TEXT        NOT NULL,   -- ID de la página (sin FK para evitar conflicto de tipos)
  version      INTEGER     NOT NULL,
  text         TEXT        NOT NULL,
  corrections  TEXT,                   -- resumen de correcciones (solo versiones IA)
  source       TEXT        NOT NULL DEFAULT 'manual',  -- 'manual' | 'ai_adjusted'
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Garantiza que no haya dos versiones iguales para la misma página
  CONSTRAINT lexiscan_text_versions_page_ver_uniq UNIQUE (page_id, version)
);

-- Índice para búsquedas rápidas por página
CREATE INDEX IF NOT EXISTS english_lexiscan_text_ver_page_idx
  ON english.lexiscan_text_versions (page_id);

COMMENT ON TABLE  english.lexiscan_text_versions             IS 'Historial de versiones del texto extraído por LexiScan. v1=manual, v2+=ajuste IA.';
COMMENT ON COLUMN english.lexiscan_text_versions.source      IS 'manual = guardado por el usuario | ai_adjusted = corregido por IA';
COMMENT ON COLUMN english.lexiscan_text_versions.corrections IS 'Descripción en español de las correcciones realizadas (solo source=ai_adjusted)';
