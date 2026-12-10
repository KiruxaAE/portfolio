CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  session TEXT NOT NULL,
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS analytics_events_day ON analytics_events (day);
