BEGIN;
SET LOCAL search_path = public;

-- 1. Control de versiones de parches de Ankama
CREATE TABLE game_versions (
  version VARCHAR(32) PRIMARY KEY,
  released_at TIMESTAMPTZ DEFAULT NOW(),
  is_active BOOLEAN DEFAULT FALSE
);
-- 2. Catálogo de ítems (Equipos, Recursos, Sublimaciones, Planos)
CREATE TABLE items (
  id INTEGER PRIMARY KEY,
  version VARCHAR(32) REFERENCES game_versions(version),
  name JSONB NOT NULL,
  description JSONB,
  level INTEGER NOT NULL,
  rarity INTEGER NOT NULL,
  item_type_id INTEGER NOT NULL,
  slot VARCHAR(32),
  stats JSONB NOT NULL DEFAULT '{}',
  shards_params JSONB,
  sublimation_params JSONB,
  acquisition JSONB DEFAULT '{"droppable": false, "craftable": false, "liquidity_tier": 2}',
  gfx_id INTEGER
);
CREATE INDEX idx_items_level_slot ON items(level, slot);
CREATE INDEX idx_items_stats_gin ON items USING GIN (stats);
-- 3. Recetas de Crafteo
CREATE TABLE recipes (
  id INTEGER PRIMARY KEY,
  result_item_id INTEGER REFERENCES items(id),
  job_id INTEGER NOT NULL,
  job_level INTEGER NOT NULL,
  result_quantity INTEGER DEFAULT 1,
  ingredients JSONB NOT NULL
);
-- 4. Estados, Buffs, Debuffs y Pasivas
CREATE TABLE states (
  id INTEGER PRIMARY KEY,
  name JSONB NOT NULL,
  description JSONB,
  state_type VARCHAR(16),
  effects JSONB DEFAULT '{}'
);
-- 5. Mazmorras y Estelas
CREATE TABLE dungeons (
  id SERIAL PRIMARY KEY,
  name JSONB NOT NULL,
  min_level INTEGER NOT NULL,
  modulated_band INTEGER NOT NULL,
  steles JSONB DEFAULT '{"unified_stele": true, "max_difficulty_level": 10, "modifiers": []}' -- Sistema unificado de estela competitiva (niveles 1 a 10)
);
-- 6. Jefes, Mobs, Resistencias y Fases por Turno
CREATE TABLE entities (
  id SERIAL PRIMARY KEY,
  dungeon_id INTEGER REFERENCES dungeons(id),
  name JSONB NOT NULL,
  is_boss BOOLEAN DEFAULT FALSE,
  base_hp INTEGER,
  gfx_id INTEGER,
  resistances JSONB NOT NULL,
  xp_rating JSONB DEFAULT '{}',
  phases JSONB DEFAULT '[]'
);
-- 7. Artefactos de Brechas Dimensionales
CREATE TABLE rift_artifacts (
  id SERIAL PRIMARY KEY,
  name JSONB NOT NULL,
  rarity VARCHAR(16),
  weights JSONB NOT NULL
);
-- 8. Precios de Mercado por Servidor (Telemetría + OCR)
CREATE TABLE market_prices (
  id BIGSERIAL PRIMARY KEY,
  server VARCHAR(24) NOT NULL,
  item_id INTEGER REFERENCES items(id),
  price_kamas BIGINT NOT NULL,
  sockets_count INTEGER DEFAULT 0,
  sockets_colors JSONB,
  source VARCHAR(16) NOT NULL,
  reporter_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_market_server_item_date ON market_prices(server, item_id, created_at DESC);
-- 9. Resumen de Mercado (Mediana anti-troleo + Costo de crafteo)
CREATE TABLE item_market_summary (
  server VARCHAR(24) NOT NULL,
  item_id INTEGER REFERENCES items(id),
  median_price_7d BIGINT,
  min_price_24h BIGINT,
  estimated_craft_cost BIGINT,
  unavailability_reports INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (server, item_id)
);
-- 10. Builds, Sinergias de Equipo y Decks
CREATE TABLE builds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title VARCHAR(120) NOT NULL,
  class_id INTEGER NOT NULL,
  target_level INTEGER NOT NULL,
  dungeon_id INTEGER REFERENCES dungeons(id),
  server VARCHAR(24),
  wakfu_build_code TEXT,
  deck_code TEXT,
  equipment JSONB NOT NULL,
  team_group_id UUID,
  is_public BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
-- 11. Perfil Persistente de Personajes (Protegido con RLS)
CREATE TABLE user_characters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  name VARCHAR(64) NOT NULL,
  class_id INTEGER NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  server VARCHAR(24) NOT NULL,
  kamas_balance BIGINT DEFAULT 0,
  jobs JSONB DEFAULT '{}',
  active_build_id UUID REFERENCES builds(id),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
-- 12. Inventario y Materiales Acumulados (Protegido con RLS)
CREATE TABLE user_inventory_items (
  character_id UUID REFERENCES user_characters(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id),
  quantity INTEGER NOT NULL DEFAULT 0,
  sockets_data JSONB,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (character_id, item_id)
);
-- 13. Telemetría de Combate Top y Benchmarks Reales
CREATE TABLE combat_benchmarks (
  id BIGSERIAL PRIMARY KEY,
  game_version VARCHAR(32) REFERENCES game_versions(version),
  class_id INTEGER NOT NULL,
  level_band INTEGER NOT NULL,
  metric_type VARCHAR(24) NOT NULL,
  value_amount BIGINT NOT NULL,
  targets_count INTEGER DEFAULT 1,
  party_classes JSONB DEFAULT '[]',
  active_buffs JSONB DEFAULT '[]',
  target_debuffs JSONB DEFAULT '[]',
  spell_sequence JSONB DEFAULT '[]',
  reference_build_id UUID REFERENCES builds(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
-- 14. Control de Rate Limit y Caché de IA ($0)
CREATE TABLE ai_rate_limits (
  identifier VARCHAR(64) PRIMARY KEY,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  request_count INTEGER NOT NULL DEFAULT 1
);
-- ai_response_cache se aplaza para mantener el límite de 15 tablas.
-- Políticas RLS de Privacidad
CREATE POLICY "Owner access characters" ON user_characters
  FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY "Owner access inventory" ON user_inventory_items
  FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM user_characters WHERE id = user_inventory_items.character_id AND user_id = (SELECT auth.uid()))
  );
-- NOTA: El Diario de Runs de Mazmorra (dungeon_run_logs) se almacena 100% en local (IndexedDB en Web / SQLite en Tauri)
-- para preservar la cuota de 500 MB de Supabase Free Tier, con soporte de exportación directa a CSV y Excel (.xlsx).
-- Esquema local de referencia: stasis_level (1 a 10, escala actual), party_composition, drops, kamas_est, etc.
-- 15. Histórico de Precios de Recursos y Consumibles (Tendencias de Mercado)
CREATE TABLE resource_price_history (
  id BIGSERIAL PRIMARY KEY,
  server VARCHAR(24) NOT NULL,
  item_id INTEGER REFERENCES items(id),
  median_price BIGINT NOT NULL,
  sample_count INTEGER DEFAULT 1,
  recorded_date DATE NOT NULL DEFAULT CURRENT_DATE,
  UNIQUE (server, item_id, recorded_date)
);

ALTER TABLE game_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE items ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE states ENABLE ROW LEVEL SECURITY;
ALTER TABLE dungeons ENABLE ROW LEVEL SECURITY;
ALTER TABLE entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE rift_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE market_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_market_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE builds ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE combat_benchmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE resource_price_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON game_versions, items, recipes, states, dungeons, entities, rift_artifacts, market_prices, item_market_summary, builds, user_characters, user_inventory_items, combat_benchmarks, ai_rate_limits, resource_price_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON game_versions, items, recipes, states, dungeons, entities, rift_artifacts, item_market_summary, resource_price_history, combat_benchmarks TO anon, authenticated;
CREATE POLICY "game_versions public read" ON game_versions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "items public read" ON items FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "recipes public read" ON recipes FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "states public read" ON states FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "dungeons public read" ON dungeons FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "entities public read" ON entities FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "rift_artifacts public read" ON rift_artifacts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "item_market_summary public read" ON item_market_summary FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "resource_price_history public read" ON resource_price_history FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "combat_benchmarks public read" ON combat_benchmarks FOR SELECT TO anon, authenticated USING (true);

GRANT SELECT ON builds TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON builds, user_characters, user_inventory_items TO authenticated;
CREATE POLICY "Read public or own builds" ON builds
  FOR SELECT TO anon, authenticated USING (is_public OR user_id = (SELECT auth.uid()));
CREATE POLICY "Owner access builds" ON builds
  FOR ALL TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON game_versions, items, recipes, states, dungeons, entities, rift_artifacts, market_prices, item_market_summary, builds, user_characters, user_inventory_items, combat_benchmarks, ai_rate_limits, resource_price_history TO service_role;
GRANT USAGE ON SEQUENCE dungeons_id_seq, entities_id_seq, rift_artifacts_id_seq,
  market_prices_id_seq, combat_benchmarks_id_seq, resource_price_history_id_seq TO service_role;

CREATE UNIQUE INDEX idx_game_versions_one_active ON game_versions (is_active) WHERE is_active;

COMMIT;
