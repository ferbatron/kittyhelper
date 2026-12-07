import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useAction, useApplication } from '@/bootstrap/provider';
import { AppError, errorMessage } from '@/core/domain/errors';
import { formatDate } from '@/core/domain/calendar';
import { formatMoney } from '@/core/domain/money';
import { pickImportFile } from '@/infrastructure/files/import-file';
import { detectMapping, type ColumnMapping } from '@/modules/bank-import/domain/bank-event';
import type {
  ImportFile,
  ImportResult,
  ImportSession,
  ImportSource,
  PreviewRow,
} from '@/modules/bank-import/application/contracts';
import { useSession } from '@/state/session';
import { Screen } from '@/ui/screen';
import { Button, Card, EmptyState, Input, Loading, Segments, Select, Txt } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { Icon } from '@/ui/icons';
import { useUnsavedChanges } from '@/ui/form-utils';

const fieldLabels: {
  key: Exclude<keyof ColumnMapping, 'confirmRub' | 'confirmSettled' | 'dateFormat'>;
  label: string;
}[] = [
  { key: 'date', label: 'Дата операции' },
  { key: 'amount', label: 'Сумма со знаком' },
  { key: 'currency', label: 'Валюта суммы' },
  { key: 'category', label: 'Категория' },
  { key: 'description', label: 'Описание' },
  { key: 'status', label: 'Статус' },
  { key: 'account', label: 'Счёт' },
  { key: 'externalId', label: 'Банковский ID' },
  { key: 'card', label: 'Карта' },
  { key: 'direction', label: 'Направление' },
  { key: 'debit', label: 'Отдельная колонка списания' },
  { key: 'credit', label: 'Отдельная колонка зачисления' },
];
type SheetPrompt = {
  names: string[];
  resolve: (name: string) => void;
  reject: (error: Error) => void;
};

export default function BankImportScreen() {
  const app = useApplication();
  const { colors } = useTheme();
  const sourcesQuery = useQuery({
    queryKey: ['finance', 'sources'],
    queryFn: () => app.imports.sources(),
  });
  const categories = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: () => app.finance.categories(),
  });
  const [file, setFile] = useState<ImportFile | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [sources, setSources] = useState<Record<string, ImportSource>>({});
  const [session, setSession] = useState<ImportSession | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const [sheetPrompt, setSheetPrompt] = useState<SheetPrompt | null>(null);
  const [editing, setEditing] = useState<PreviewRow | null>(null);
  const [choosingCategory, setChoosingCategory] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const controller = useRef(new AbortController());
  const currentFile = useRef<ImportFile | null>(null);
  const currentSession = useRef<string | null>(null);
  const command = useRef({ commandId: app.env.id() });
  const commit = useAction((value: ImportSession) => app.imports.commit(value, command.current));
  useUnsavedChanges(Boolean(file || session), commit.isPending, finished);
  useEffect(
    () => () => {
      controller.current.abort();
      currentFile.current?.cleanup();
      if (currentSession.current) app.imports.cancel(currentSession.current);
    },
    [app],
  );
  const groups =
    file && mapping
      ? [
          ...new Set(
            file.table.rows.map((row) =>
              mapping.account >= 0 ? row[mapping.account]?.trim() || 'Основной' : 'Основной',
            ),
          ),
        ]
      : [];
  const sourceDefaults = (
    selected: ImportFile,
    next: ColumnMapping,
    old: Record<string, ImportSource> = {},
  ) => {
    const groups = [
      ...new Set(
        selected.table.rows.map((row) =>
          next.account >= 0 ? row[next.account]?.trim() || 'Основной' : 'Основной',
        ),
      ),
    ];
    const existing = sourcesQuery.data ?? [];
    return Object.fromEntries(
      groups.map((group) => {
        // Bind only a full account number; masked card digits are not an account identity.
        const accountId =
          next.account >= 0 && /^\d{20}$/.test(group.replace(/\s/g, ''))
            ? group.replace(/\s/g, '')
            : null;
        const known = accountId
          ? existing.find((item) => item.externalAccountId === accountId)
          : null;
        const previous = existing.at(-1);
        const source =
          known ??
          old[group] ??
          (!accountId && groups.length === 1 && previous
            ? previous
            : { id: app.env.id(), name: `Т-Банк · ${group}`, externalAccountId: accountId });
        return [group, source];
      }),
    );
  };
  const changeMapping = (next: ColumnMapping) => {
    setMapping(next);
    if (file && next.account !== mapping?.account)
      setSources((old) => sourceDefaults(file, next, old));
  };
  const pick = async () => {
    controller.current.abort();
    controller.current = new AbortController();
    currentFile.current?.cleanup();
    if (currentSession.current) app.imports.cancel(currentSession.current);
    setFile(null);
    setSession(null);
    setResult(null);
    setBusy(true);
    setProgress(0);
    currentFile.current = null;
    currentSession.current = null;
    try {
      const selected = await pickImportFile(
        controller.current.signal,
        (names) => new Promise((resolve, reject) => setSheetPrompt({ names, resolve, reject })),
      );
      if (selected) {
        currentFile.current = selected;
        setFile(selected);
        const detected = detectMapping(selected.table.headers);
        if (selected.table.rows[0]?.[detected.date]?.match(/^\d{4}-/)) detected.dateFormat = 'iso';
        setMapping(detected);
        setSources(sourceDefaults(selected, detected));
      }
    } catch (error) {
      if (!(error instanceof AppError && error.code === 'CANCELLED'))
        Alert.alert('Не удалось открыть файл', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const prepare = async () => {
    if (!file || !mapping) return;
    if (groups.some((group) => !sources[group]?.name.trim())) {
      Alert.alert('Назовите источник', 'Укажите название счёта для импорта.');
      return;
    }
    setBusy(true);
    setProgress(0);
    try {
      command.current = { commandId: app.env.id() };
      const preview = await app.imports.prepare(
        file,
        mapping,
        sources,
        setProgress,
        controller.current.signal,
      );
      currentSession.current = preview.id;
      setSession(preview);
    } catch (error) {
      Alert.alert('Не удалось подготовить импорт', errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const mutateRow = (
    row: PreviewRow,
    changes: Partial<Pick<PreviewRow, 'selected' | 'categoryId' | 'type' | 'linkId'>>,
  ) => {
    if (!session) return;
    const next = app.imports.updateDecision(session.id, row.index, changes);
    setSession(next);
    setEditing((editing) => (editing?.index === row.index ? next.rows[row.index]! : editing));
  };
  const apply = async () => {
    if (!session) return;
    try {
      const result = await commit.mutateAsync(session);
      app.imports.cancel(session.id);
      currentSession.current = null;
      currentFile.current = null;
      setFile(null);
      setSession(null);
      setResult(result);
    } catch {
      /* The mutation displays its error without discarding the preview. */
    }
  };
  const selectedCount = session?.rows.filter((row) => row.selected).length ?? 0;
  const candidates = session?.rows.filter((row) => row.state === 'review').length ?? 0;
  const duplicateCount = session?.rows.filter((row) => row.state === 'duplicate').length ?? 0;
  const newCount = session?.rows.filter((row) => row.state === 'new').length ?? 0;
  const visibleRows = session
    ? reviewOnly
      ? session.rows.filter((row) => row.state === 'review' || row.state === 'invalid')
      : session.rows
    : [];
  const columnOptions = file
    ? [
        { value: '-1', label: 'Не указано' },
        ...file.table.headers.map((label, index) => ({
          value: String(index),
          label: label || `Колонка ${index + 1}`,
        })),
      ]
    : [];
  const toggleRow = (row: PreviewRow) => {
    if (!row.event || row.state === 'duplicate' || row.state === 'invalid') return;
    if (row.state === 'review' && !row.selected) {
      setEditing(row);
      return;
    }
    mutateRow(row, { selected: !row.selected });
  };
  return (
    <Screen
      title="Импорт из Т-Банка"
      back
      scroll={!session}
      footer={
        session ? (
          <Button
            label={selectedCount ? `Импортировать ${selectedCount}` : 'Готово'}
            loading={commit.isPending}
            onPress={() => {
              if (selectedCount) void apply();
              else {
                app.imports.cancel(session.id);
                currentSession.current = null;
                currentFile.current = null;
                setFile(null);
                setSession(null);
                setFinished(true);
              }
            }}
          />
        ) : undefined
      }
    >
      {busy ? (
        <>
          <Loading />
          <Txt style={{ textAlign: 'center' }}>
            {progress ? `Обработано строк: ${progress}` : 'Читаем файл…'}
          </Txt>
          <Button
            label="Отменить"
            variant="secondary"
            onPress={() => {
              controller.current.abort();
              setBusy(false);
            }}
          />
        </>
      ) : result ? (
        <>
          <Card>
            <Icon name="check" color={colors.success} size={40} />
            <Txt kind="title">Добавлено {result.createdOperations} операций</Txt>
            <Txt color={colors.textSecondary}>
              Категорий: {result.createdCategories} · Связано: {result.linkedOperations} ·
              Пропущено: {result.skippedRows}
            </Txt>
          </Card>
          <Button
            label="Показать операции"
            onPress={() => {
              if (result.period)
                useSession.setState({ period: result.period, financeType: 'all', categoryIds: [] });
              router.replace('/finance/operations');
            }}
          />
          <Button label="Готово" variant="secondary" onPress={() => router.back()} />
        </>
      ) : session ? (
        <FlatList
          data={visibleRows}
          extraData={session.version}
          keyExtractor={(item) => String(item.index)}
          contentContainerStyle={{ padding: 20, gap: 8 }}
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 12 }}>
              <Txt kind="section">{session.fileName}</Txt>
              <Txt kind="caption" color={colors.textSecondary}>
                Новых {newCount} · Повторов {duplicateCount} · Проверить {candidates}
              </Txt>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Txt kind="caption">Только требующие проверки</Txt>
                <Switch
                  value={reviewOnly}
                  onValueChange={setReviewOnly}
                  trackColor={{ true: colors.primary }}
                />
              </View>
              <Button
                label="Снять весь выбор"
                variant="ghost"
                onPress={() => {
                  setSession(app.imports.clearSelection(session.id));
                }}
              />
            </View>
          }
          ListEmptyComponent={<EmptyState title="Нет строк для проверки" />}
          renderItem={({ item }) => (
            <View
              style={{
                backgroundColor: colors.surface,
                borderRadius: 20,
                padding: 12,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: item.selected,
                  disabled: !item.event || item.state === 'duplicate' || item.state === 'invalid',
                }}
                onPress={() => toggleRow(item)}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: colors.controlBorder,
                    backgroundColor: item.selected ? colors.primary : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {item.selected && <Icon name="check" size={18} color={colors.onPrimary} />}
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setChoosingCategory(false);
                  setEditing(item);
                }}
                style={{ flex: 1, minHeight: 56, justifyContent: 'center' }}
              >
                <Txt numberOfLines={1}>
                  {item.event?.description ||
                    item.event?.categoryName ||
                    `Строка ${item.index + 2}`}
                </Txt>
                <Txt kind="caption" color={colors.textSecondary}>
                  {item.event
                    ? `${formatDate(item.event.localDate)} · ${formatMoney(item.event.amountMinor, item.type)}`
                    : item.error}
                </Txt>
                <Txt
                  kind="small"
                  color={item.state === 'review' ? colors.warning : colors.textSecondary}
                >
                  {item.state === 'duplicate'
                    ? 'Уже учтена'
                    : item.state === 'review'
                      ? 'Проверьте совпадение или перевод'
                      : item.state === 'invalid'
                        ? item.error
                        : item.categoryId
                          ? categories.data?.find((category) => category.id === item.categoryId)
                              ?.name
                          : item.event?.categoryName || 'Другое'}
                </Txt>
              </Pressable>
            </View>
          )}
        />
      ) : !file ? (
        <>
          <Card>
            <Txt kind="section">Операции из файла</Txt>
            <Txt color={colors.textSecondary}>
              Скачайте историю операций Т-Банка и сохраните её на телефоне.
            </Txt>
            <Txt kind="caption" color={colors.textSecondary}>
              CSV, XLSX или XLS · до 20 МиБ и 50 000 строк. PDF и сканы не подходят.
            </Txt>
          </Card>
          <Button
            label="Выбрать файл"
            icon="download"
            onPress={() => {
              void pick();
            }}
          />
        </>
      ) : (
        mapping && (
          <>
            <Card>
              <Txt kind="section">{file.name}</Txt>
              <Txt kind="caption" color={colors.textSecondary}>
                Строк: {file.table.rows.length}. Проверьте поля перед загрузкой.
              </Txt>
            </Card>
            {groups.map((group) => {
              const source = sources[group];
              if (!source) return null;
              const existing = sourcesQuery.data ?? [];
              const isDraft = !existing.some((item) => item.id === source.id);
              return (
                <Card key={group}>
                  <Select
                    label={groups.length > 1 ? `Счёт: ${group}` : 'Источник'}
                    value={source.id}
                    options={[
                      ...existing.map((item) => ({ value: item.id, label: item.name })),
                      ...(isDraft
                        ? [{ value: source.id, label: source.name || 'Новый источник' }]
                        : []),
                      { value: '__new__', label: 'Другой счёт' },
                    ]}
                    onChange={(value) =>
                      setSources((old) => ({
                        ...old,
                        [group]:
                          value === '__new__'
                            ? {
                                id: app.env.id(),
                                name: `Т-Банк · ${group}`,
                                externalAccountId: source.externalAccountId ?? null,
                              }
                            : {
                                ...(existing.find((item) => item.id === value) ?? source),
                                externalAccountId:
                                  source.externalAccountId ??
                                  existing.find((item) => item.id === value)?.externalAccountId ??
                                  null,
                              },
                      }))
                    }
                  />
                  {isDraft && (
                    <Input
                      label="Название источника"
                      value={source.name}
                      maxLength={80}
                      onChangeText={(name) =>
                        setSources((old) => ({ ...old, [group]: { ...source, name } }))
                      }
                    />
                  )}
                  <Txt kind="caption" color={colors.textSecondary}>
                    Для одного счёта выбирайте один источник.
                  </Txt>
                </Card>
              );
            })}
            {fieldLabels
              .filter((_, index) => advanced || index < 5)
              .map((field) => (
                <Select
                  key={field.key}
                  label={field.label}
                  value={String(mapping[field.key])}
                  options={columnOptions}
                  onChange={(value) => changeMapping({ ...mapping, [field.key]: Number(value) })}
                />
              ))}
            <Button
              label={advanced ? 'Скрыть дополнительные поля' : 'Другие поля'}
              variant="ghost"
              onPress={() => setAdvanced((value) => !value)}
            />
            <Segments
              value={mapping.dateFormat}
              options={[
                { value: 'russian', label: 'ДД.ММ.ГГГГ' },
                { value: 'iso', label: 'ГГГГ-ММ-ДД' },
              ]}
              onChange={(dateFormat) => setMapping({ ...mapping, dateFormat })}
            />
            {mapping.currency < 0 && (
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Txt style={{ flex: 1 }}>Все суммы в RUB</Txt>
                <Switch
                  value={mapping.confirmRub}
                  onValueChange={(confirmRub) => setMapping({ ...mapping, confirmRub })}
                />
              </View>
            )}
            {mapping.status < 0 && (
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Txt style={{ flex: 1 }}>В файле только проведённые операции</Txt>
                <Switch
                  value={mapping.confirmSettled}
                  onValueChange={(confirmSettled) => setMapping({ ...mapping, confirmSettled })}
                />
              </View>
            )}
            <Button
              label="Подготовить предпросмотр"
              disabled={
                mapping.date < 0 ||
                (mapping.amount < 0 && mapping.debit < 0 && mapping.credit < 0) ||
                (mapping.currency < 0 && !mapping.confirmRub) ||
                (mapping.status < 0 && !mapping.confirmSettled)
              }
              onPress={() => {
                void prepare();
              }}
            />
            <Button
              label="Выбрать другой файл"
              variant="secondary"
              onPress={() => {
                void pick();
              }}
            />
          </>
        )
      )}
      <Modal
        visible={Boolean(sheetPrompt)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          sheetPrompt?.reject(new AppError('CANCELLED', 'Отменено'));
          setSheetPrompt(null);
          controller.current.abort();
        }}
      >
        <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }}>
          <View
            style={{
              maxHeight: '85%',
              padding: 24,
              backgroundColor: colors.surfaceElevated,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              gap: 16,
            }}
          >
            <Txt kind="title">Выберите лист</Txt>
            <FlatList
              data={sheetPrompt?.names ?? []}
              keyExtractor={(name) => name}
              style={{ flexGrow: 0 }}
              renderItem={({ item }) => (
                <Button
                  label={item}
                  variant="ghost"
                  onPress={() => {
                    sheetPrompt?.resolve(item);
                    setSheetPrompt(null);
                  }}
                />
              )}
            />
            <Button
              label="Отмена"
              variant="ghost"
              onPress={() => {
                sheetPrompt?.reject(new AppError('CANCELLED', 'Отменено'));
                setSheetPrompt(null);
                controller.current.abort();
              }}
            />
          </View>
        </View>
      </Modal>
      <Modal
        visible={Boolean(editing)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditing(null)}
      >
        <View style={{ flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' }}>
          <View
            style={{
              maxHeight: '90%',
              backgroundColor: colors.surfaceElevated,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              padding: 20,
              gap: 12,
            }}
          >
            {editing && (
              <>
                {choosingCategory ? (
                  <>
                    <Txt kind="title">Категория</Txt>
                    <FlatList
                      style={{ flexGrow: 0 }}
                      data={[
                        { id: '', name: 'Автоматически' },
                        ...(categories.data ?? []).filter(
                          (category) => category.type === editing.type,
                        ),
                      ]}
                      keyExtractor={(item) => item.id}
                      renderItem={({ item }) => (
                        <Button
                          label={item.name}
                          variant="ghost"
                          onPress={() => {
                            mutateRow(editing, { categoryId: item.id || null });
                            setChoosingCategory(false);
                          }}
                        />
                      )}
                    />
                  </>
                ) : (
                  <>
                    <Txt kind="section">{editing.event?.description || 'Строка импорта'}</Txt>
                    {editing.event ? (
                      <>
                        <Txt>
                          {formatMoney(editing.event.amountMinor, editing.type)} ·{' '}
                          {formatDate(editing.event.localDate)}
                        </Txt>
                        <Segments
                          value={editing.type}
                          options={[
                            { value: 'expense', label: 'Расход' },
                            { value: 'income', label: 'Доход' },
                          ]}
                          onChange={(type) =>
                            mutateRow(editing, { type, categoryId: null, linkId: null })
                          }
                        />
                        <Button
                          label={`Категория: ${editing.categoryId ? categories.data?.find((item) => item.id === editing.categoryId)?.name : editing.event.categoryName || 'Другое'}`}
                          variant="secondary"
                          onPress={() => setChoosingCategory(true)}
                        />
                        {editing.candidates.length > 0 && (
                          <>
                            <Txt kind="caption" color={colors.warning}>
                              Похожие операции уже есть. Выберите связь с ручной записью или
                              добавьте отдельно.
                            </Txt>
                            <FlatList
                              style={{ maxHeight: 170 }}
                              data={editing.candidates}
                              keyExtractor={(item) => item.id}
                              renderItem={({ item }) =>
                                item.alreadyImported ? (
                                  <Txt kind="caption" color={colors.textSecondary}>
                                    {item.categoryName} · уже импортирована
                                  </Txt>
                                ) : (
                                  <Button
                                    label={`Связать: ${item.categoryName}`}
                                    variant="ghost"
                                    onPress={() => {
                                      mutateRow(editing, { linkId: item.id, selected: true });
                                      setEditing(null);
                                    }}
                                  />
                                )
                              }
                            />
                          </>
                        )}
                        {(editing.state === 'new' || editing.state === 'review') && (
                          <Button
                            label={editing.state === 'review' ? 'Это новая операция' : 'Добавить'}
                            onPress={() => {
                              mutateRow(editing, { selected: true, linkId: null });
                              setEditing(null);
                            }}
                          />
                        )}
                      </>
                    ) : (
                      <Txt color={colors.warning}>{editing.error}</Txt>
                    )}
                    {editing.state === 'duplicate' && (
                      <Txt kind="caption" color={colors.textSecondary}>
                        Операция уже учтена. Повторная загрузка её не изменит.
                      </Txt>
                    )}
                    <Button
                      label="Пропустить"
                      variant="ghost"
                      onPress={() => {
                        mutateRow(editing, { selected: false, linkId: null });
                        setEditing(null);
                      }}
                    />
                  </>
                )}
                <Button label="Закрыть" variant="ghost" onPress={() => setEditing(null)} />
              </>
            )}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
