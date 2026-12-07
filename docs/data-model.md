# Данные, SQLite и транзакционные правила

Связанные документы: [архитектура](architecture.md), [интеграции](integrations.md), [продуктовые правила](user-flow.md). Схема v1 реализована в `src/infrastructure/database/schema.ts`, применение и проверка checksum — в `initialize.ts` рядом с ней.

## 1. Базовые типы и точность

| Значение | Представление | Правило |
| --- | --- | --- |
| ID сущности / команды | UUID-строка, генерируется через порт | Не использовать номер строки SQLite как публичный ID |
| Тип операции/категории | `expense` / `income` | Направление отдельно от положительной суммы |
| Сумма одной операции | SQLite INTEGER, в JS безопасный integer | Копейки, от 1 до 99 999 999 999 включительно |
| Деньги в доменных вычислениях | `bigint` | Сложение и сравнение без floating point |
| Деньги в DTO/JSON | Десятичная строка, например `"125050"` | Целые копейки, не локализованный текст |
| Календарная дата | `YYYY-MM-DD` | Проверка реального дня календаря, не только regexp |
| Локальное время | `HH:mm:ss` или null | null при банковской точности до дня; не подставлять полночь как реальное время |
| Точность даты операции | `day` / `second` | Связана с наличием времени, сохраняется при импорте |
| Системный timestamp | UTC ISO 8601 | Для аудита записи; не заменяет локальную дату операции |
| Дни недели | Битовая маска 1…127 | Бит 0 — понедельник, бит 6 — воскресенье |
| Версия строки | INTEGER, начинается с 1 | Проверка expectedRevision при изменении |

`parseMoney("1 250,50")` должен получить ровно 125050 копеек через разбор строки. `Math.round(parseFloat(value) * 100)` не является базовым алгоритмом. Больше двух дробных знаков — ошибка ввода, не тихое округление. Для банковской строки с иной точностью требуется явное правило конкретного адаптера.

Сумма нескольких операций может выйти за `Number.MAX_SAFE_INTEGER`, хотя каждая операция укладывается. SQL-агрегат возвращать как текст (`CAST(SUM(amount_minor) AS TEXT)`), преобразовывать в BigInt в домене и строку в DTO. SQLite SUM имеет предел signed 64-bit: при integer overflow использовать потоковое точное сложение BigInt, не переходить на `TOTAL()`/REAL. Для графика в Number преобразуются только нормализованные пропорции/координаты, не исходные деньги. Форматтер денег не конвертирует полный большой итог в Number.

Дата операции сохраняет исходный календарный день при путешествии. Привычки используют локальный день текущей зоны устройства; прошлые отметки не пересчитываются через UTC. Часы и зона получаются через порты, чтобы проверить полночь, DST, перелёт и високосный год детерминированно.

Арифметика LocalDate работает с явными компонентами григорианского календаря и номером дня; она не читает зону компьютера/сервера. UTC допустим как внутренний технический способ вычислить номер календарного дня, но такой маркер не становится timestamp пользовательского события. Не использовать `new Date('YYYY-MM-DD')` с последующим локальным getter как календарный parser. Один и тот же LocalDate fixture должен давать одинаковую сетку при TZ=UTC и TZ=Europe/Moscow.

## 2. Подключение и режим работы

Одна основная БД `kittyhelper.db` в приватном каталоге приложения. В базовой реализации одно соединение и очередь всех DB-заданий: пока выполняется транзакция, внешние чтения/записи ожидают. WAL используется как режим журнала; конкурентное чтение через дополнительные соединения пока не требуется. Foreign keys включены на соединении; durability — `synchronous=FULL`. Параметры устанавливаются до обслуживания команд, соединения не создаются произвольно внутри экранов.

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = FULL;
PRAGMA busy_timeout = 5000;
```

`withTransactionAsync` вызывается только из закрытого DB-executor. Внутри transaction-scoped репозитории используют выданный контекст и не вызывают внешнюю очередь повторно; вложенный enqueue создал бы deadlock. Запросы в обход executor запрещены. Значения пользователя передаются параметрами prepared statement. Интерполяция строк допускается только для статического проверенного SQL миграции, не для названий категорий/заметок. Prepared statements освобождаются в finally.

`busy_timeout` не заменяет сериализацию writer. Ошибка `database is locked` не запускает бесконечный цикл; повторяется вся безопасная команда с тем же commandId либо возвращается STORAGE. Сеть, парсинг файла, вызовы уведомлений и анимация не удерживают транзакцию.

Временный preview импорта хранится отдельно: память ограниченного размера и/или staging-файл в приватном cache. В основной БД до подтверждения нет новых пользовательских операций/категорий. Если временная сессия потеряна, пользователь выбирает файл снова; это не потеря уже импортированных данных.

## 3. Базовая DDL-схема

Ниже показаны ограничения и связи. Проверки названий, JSON-схем, валидности даты и планового дня выполняются в обработчиках дополнительно: CHECK длины не доказывает корректность календаря. STRICT предполагает SQLite с поддержкой этого режима; проверить runtime выбранного SDK при bootstrap.

```sql
CREATE TABLE settings (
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
```

`notification_requests` и `system_effects` намеренно не имеют каскадного FK на привычку: отмена системных запросов должна пережить её удаление. После завершения cleanup их строки удаляются. `original_json`, `reminder_json`, `payload_json` и `result_json` имеют версию схемы и валидируются Zod; это не разрешение хранить всё приложение одним JSON-документом.

У таблицы ImportedEvent исключение сохраняется как `state='excluded'` даже после физического удаления Operation. Перед удалением связанной операции **сначала** изменить event на excluded; иначе CHECK linked/operation_id не позволит ON DELETE SET NULL. Tombstone не содержит редактируемую пользовательскую заметку, но сохраняет поля, необходимые для идентичности исходного события.

## 4. Инварианты прикладных команд

| Действие | Что проверяется и сохраняется атомарно |
| --- | --- |
| Изменить операцию | Revision, тип категории, сумма/дата, обновление строки; исходный ImportedEvent не переписывается |
| Сменить тип категории | Только если нет связанных операций любого состояния и mappings; иначе тип заблокирован |
| Удалить категорию | Не fallback; замена того же типа; переназначить в том числе временно удалённые операции и mappings, затем удалить категорию |
| Удалить операцию | `deleted_at`, новая revision, event → excluded; исчезновение из read models сразу |
| Отменить удаление | В течение 4 секунд и при ожидаемой revision вернуть ту же операцию; event → linked, сохранить банковскую идентичность |
| Завершить удаление | После окна undo физически удалить Operation, event исключения остаётся; незавершённую уборку выполнить при следующем старте |
| Отметить привычку | Реальный плановый день, не будущее, одна строка на пару; повтор `completed=true` не добавляет вторую |
| Снять отметку | Удалить completion, сохранив существующий day override |
| Изменить расписание | Новая версия с сегодня, до сегодня история неизменна; сохранить override сегодня, если выполненный день исключён |
| Удалить привычку | Создать cleanup-задание, сохранить native IDs вне cascade, удалить привычку и её историю |
| CommitImport | Повторная проверка дублей, категории/mappings, источник, batch/events/operations/receipt в одной транзакции |

В пределах сеанса окно undo измеряется монотонными часами; после перезапуска оно не предлагается. `deleted_at` нужен для recovery и фильтрации, а не для сравнения четырёх секунд при переводе часов устройства. Tombstones импорта не очищаются по таймеру: иначе старая выписка восстановит удалённое событие.

`SetHabitCompletion` и UpdateSchedule не могут одновременно потерять сегодняшнюю отметку: writer сериализует команды, а обработчик проверяет актуальные версии внутри транзакции. Конец действия версии расписания — день перед следующей `effective_from`; отдельного `effective_to` нет, поэтому перекрывающихся интервалов не создаётся. Последняя версия действует в будущее.

При удалении привычки общее годовое число уменьшается вместе с её историей — это явно подтверждаемое продуктовое поведение. Историю остальных привычек не менять. Физическое удаление сейчас не является готовой политикой tombstones для будущей сетевой синхронизации.

## 5. Запросы и read models

Финансовые выборки всегда фильтруют `deleted_at IS NULL` и сохранённый `local_date` с включительными границами. Пагинация списка — keyset по `(local_date, COALESCE(local_time,''), id)` в одном согласованном порядке, без больших OFFSET. Дата без времени сортируется после записей с известным временем этого дня; в UI неизвестное время не показывается как 00:00.

Сводки группируют операции в SQL по типу/категории/дню и возвращают компактные read DTO. Правила границ недель/месяцев и распределения по bucket одинаковы для графика и списка. Нельзя вычислять точный финансовый итог только по уже загруженной странице списка.

Годовой запрос получает нужные версии расписаний и completions, затем чистая функция строит 365/366 дней и суммирует план по привычкам. Не выполнять один SQL-запрос на каждый квадрат. Фильтр года не меняет расписание; будущие плановые даты не становятся пропусками.

Индексы выбираются по реальным запросам: EXPLAIN QUERY PLAN для списка по периоду, фильтра категории, lookup банковского ID и годовых отметок. Дополнительные индексы вводить по замеру, потому что каждый увеличивает стоимость импорта и объём БД.

## 6. Миграции и начальные данные

SQL-миграции нумеруются, версионируются в Git и не изменяются после выпуска. Migration runner держит таблицу `schema_migrations` с номером, checksum и временем успешного применения; version нельзя продвинуть до commit. Инициализация writer блокируется до окончания migration. Миграции не стартуют из каждого screen или React effect.

Для первой инициализации все шаблонные категории и seed marker сохраняются одной транзакцией. Последующие запуски не восстанавливают удалённые пользователем шаблоны. Изменение набора шаблонов в будущем — отдельная миграция с политикой для существующих пользователей, не безусловный повтор seed.

Перед разрушительной миграцией — согласованный SQLite snapshot в приватном каталоге при приостановленной записи, проверка свободного места; обычное копирование только `.db` при открытом WAL недопустимо. После миграции проверить `foreign_key_check` и профильные инварианты. Snapshot удаляется после подтверждённого успеха и проверки. Это временная техническая защита обновления, не пользовательская резервная копия.

При ошибке сохраняются исходная БД/snapshot и диагностический код; показать повтор/инструкцию восстановления, не выполнять автоматический reset. Старую бинарную версию нельзя выпускать поверх новой несовместимой схемы; это учитывается при rollback релиза.

## 7. Защита и будущий перенос

В базовом варианте используется приватный app sandbox и защита ОС, а не прикладное шифрование SQLite. Не обещать зашифрованную БД. Не включать file sharing приватной БД, не записывать выписку в общие каталоги, не логировать персональные строки. Политика системных backup — в [development.md](development.md).

Если вводится SQLCipher: отдельная миграция plaintext → encrypted, ключ из SecureStore, проверка key lifecycle и всех дополнительных соединений/транзакций. Простое `useSQLCipher=true` не шифрует ранее созданный файл. Expo отмечает особенности соединений при exclusive transaction; их необходимо решить в DB-адаптере до включения. [SQLite / SQLCipher configuration](https://docs.expo.dev/versions/latest/sdk/sqlite/), [замечания Expo о соединениях](https://github.com/expo/expo/blob/main/packages/expo-sqlite/skills/expo-sqlite/references/web-and-config.md).

Для будущего сервера сохранить UUID, исходные календарные даты, ревизии и импортную идентичность. `user_id` пока не добавляется как фиктивная защита: на сервере вводится реальный owner scope и все уникальные ключи расширяются этим scope. Временные системные native IDs и очередь эффектов не мигрируют между устройствами.
