// Migration 1. Keep immutable after release.
export const schemaV1 = `CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
) STRICT;

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  name_key TEXT NOT NULL,
  icon_id TEXT NOT NULL,
  color_id TEXT NOT NULL,
  is_fallback INTEGER NOT NULL DEFAULT 0 CHECK (is_fallback IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (type, name_key),
  UNIQUE (id, type)
) STRICT;
CREATE UNIQUE INDEX category_fallback ON categories(type) WHERE is_fallback = 1;

CREATE TABLE operations (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor BETWEEN 1 AND 99999999999),
  currency TEXT NOT NULL DEFAULT 'RUB' CHECK (currency = 'RUB'),
  category_id TEXT NOT NULL,
  local_date TEXT NOT NULL CHECK (length(local_date) = 10),
  local_time TEXT,
  date_precision TEXT NOT NULL CHECK (date_precision IN ('day', 'second')),
  timezone TEXT,
  note TEXT CHECK (note IS NULL OR length(note) <= 250),
  origin TEXT NOT NULL CHECK (origin IN ('manual', 'tbank')),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (category_id, type) REFERENCES categories(id, type),
  CHECK ((date_precision = 'day' AND local_time IS NULL)
    OR (date_precision = 'second' AND local_time IS NOT NULL))
) STRICT;
CREATE INDEX operations_period ON operations(local_date DESC, COALESCE(local_time, '') DESC, id DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX operations_category ON operations(category_id, local_date)
  WHERE deleted_at IS NULL;
CREATE INDEX operations_type_period ON operations(type, local_date)
  WHERE deleted_at IS NULL;

CREATE TABLE import_sources (
  id TEXT PRIMARY KEY,
  bank TEXT NOT NULL CHECK (bank = 'tbank'),
  display_name TEXT NOT NULL,
  external_account_id TEXT,
  created_at TEXT NOT NULL
) STRICT;
CREATE UNIQUE INDEX source_account ON import_sources(bank, external_account_id)
  WHERE external_account_id IS NOT NULL;

CREATE TABLE import_batches (
  id TEXT PRIMARY KEY,
  command_id TEXT NOT NULL UNIQUE,
  file_sha256 TEXT NOT NULL,
  added_count INTEGER NOT NULL CHECK (added_count >= 0),
  linked_count INTEGER NOT NULL CHECK (linked_count >= 0),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE imported_events (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES import_sources(id),
  batch_id TEXT NOT NULL REFERENCES import_batches(id),
  key_kind TEXT NOT NULL CHECK (key_kind IN ('external_id', 'fingerprint')),
  external_id TEXT,
  fingerprint TEXT,
  occurrence INTEGER,
  operation_id TEXT REFERENCES operations(id) ON DELETE SET NULL,
  state TEXT NOT NULL CHECK (state IN ('linked', 'excluded')),
  canonical_version INTEGER NOT NULL,
  adapter_version TEXT NOT NULL,
  original_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK ((key_kind = 'external_id' AND external_id IS NOT NULL)
    OR (key_kind = 'fingerprint' AND external_id IS NULL
      AND fingerprint IS NOT NULL AND occurrence IS NOT NULL AND occurrence >= 1)),
  CHECK (state != 'linked' OR operation_id IS NOT NULL)
) STRICT;
CREATE UNIQUE INDEX imported_external ON imported_events(source_id, external_id)
  WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX imported_occurrence ON imported_events(source_id, fingerprint, occurrence)
  WHERE key_kind = 'fingerprint';
CREATE UNIQUE INDEX imported_operation ON imported_events(operation_id)
  WHERE operation_id IS NOT NULL;

CREATE TABLE bank_category_mappings (
  source_id TEXT NOT NULL REFERENCES import_sources(id),
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  bank_name_key TEXT NOT NULL,
  category_id TEXT NOT NULL,
  PRIMARY KEY (source_id, type, bank_name_key),
  FOREIGN KEY (category_id, type) REFERENCES categories(id, type)
) STRICT;

CREATE TABLE habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  icon_id TEXT NOT NULL,
  color_id TEXT NOT NULL,
  start_date TEXT NOT NULL CHECK (length(start_date) = 10),
  reminder_json TEXT NOT NULL,
  reminder_revision INTEGER NOT NULL DEFAULT 1 CHECK (reminder_revision >= 1),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE habit_schedule_versions (
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  effective_from TEXT NOT NULL CHECK (length(effective_from) = 10),
  weekdays_mask INTEGER NOT NULL CHECK (weekdays_mask BETWEEN 1 AND 127),
  PRIMARY KEY (habit_id, effective_from)
) STRICT;
CREATE TABLE habit_day_overrides (
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL CHECK (length(local_date) = 10),
  planned INTEGER NOT NULL DEFAULT 1 CHECK (planned = 1),
  PRIMARY KEY (habit_id, local_date)
) STRICT;
CREATE TABLE habit_completions (
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL CHECK (length(local_date) = 10),
  created_at TEXT NOT NULL,
  PRIMARY KEY (habit_id, local_date)
) STRICT;
CREATE INDEX completions_date ON habit_completions(local_date, habit_id);

CREATE TABLE notification_requests (
  semantic_key TEXT PRIMARY KEY,
  habit_id TEXT NOT NULL,
  reminder_revision INTEGER NOT NULL,
  native_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK (state IN ('active', 'cancel_pending')),
  updated_at TEXT NOT NULL
) STRICT;
CREATE TABLE system_effects (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('reconcile_reminders', 'cancel_reminders')),
  desired_revision INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  UNIQUE (owner_id, kind, desired_revision)
) STRICT;
CREATE TABLE command_receipts (
  command_id TEXT PRIMARY KEY,
  command_type TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX operations_category_all ON operations(category_id);
CREATE INDEX mappings_category ON bank_category_mappings(category_id);
CREATE INDEX operations_duplicate_candidate ON operations(local_date,type,amount_minor,id) WHERE deleted_at IS NULL;
CREATE INDEX imported_coarse ON imported_events(source_id,json_extract(original_json,'$.localDate'),json_extract(original_json,'$.type'),json_extract(original_json,'$.amountMinor'));
`;
