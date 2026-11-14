-- Только один активный сезон: частичный уникальный индекс по is_active.
-- Поле seasons.is_active уже есть (миграция travel_agent_model).
create unique index seasons_one_active_idx on public.seasons (is_active) where is_active;

-- Внешний ключ inquiries.season_id -> seasons(id) ON DELETE RESTRICT уже создан
-- в миграции travel_agent_model, поэтому второй раз его не добавляем.
-- Тест tests/db-constraints.test.ts проверяет, что сезон со связанной заявкой не удаляется.
