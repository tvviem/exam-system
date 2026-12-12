import { parseCodeList } from '@exam/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FileSpreadsheet, Mail, MailPlus, Shuffle, UserMinus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sessionAwaitingQuery, type TrackingRow } from '../account-support';
import { errorMessage } from '../errors';
import { requestAssignment, saveBlob } from '../paper-export';
import { canChangeVariant, type VariantLoad, variantLoadSummary } from '../session-variants';
import {
  addToRoster,
  type RosterAddResult,
  type RosterItem,
  type RosterSelector,
  type RosterSort,
  rebalanceVariants,
  removeFromRoster,
  rosterQuery,
  rosterSearchQuery,
  type SessionSummary,
  setExtraMinutes,
  setRosterVariant,
} from '../sessions';
import { useResetState } from '../use-reset-state';
import {
  Badge,
  Button,
  Card,
  Dialog,
  ErrorMessage,
  PrimaryButton,
  SearchField,
  SelectField,
} from '.';
import { ChangeEmailDialog, SupportLinkDialog } from './account-support-card';
import { EmptyState, ListSkeleton, Pagination } from './admin';
import { RowMenu } from './row-menu';
import { StickyActionBar } from './sticky-action-bar';
import { useToast } from './toast';

function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Danh sách dự thi của một Phiên thi (Q200): thêm theo người, theo Lớp, theo danh sách mã dán vào; bớt; phút cộng sẵn. */
export function SessionRoster({ session }: { session: SessionSummary }) {
  const { t } = useTranslation();
  const over = session.phase === 'closed' || session.phase === 'cancelled';
  return (
    <div className="flex flex-col gap-4">
      {over ? (
        <p role="status" className="rounded-lg border border-border bg-surface p-3 text-sm">
          {t('session.roster.closedNote')}
        </p>
      ) : (
        <AddPanel sessionId={session.id} />
      )}
      <RosterList session={session} readOnly={over} />
    </div>
  );
}

function useRosterRefresh(sessionId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['sessions', 'roster', sessionId] }),
      queryClient.invalidateQueries({ queryKey: ['sessions', 'roster-search', sessionId] }),
      queryClient.invalidateQueries({ queryKey: ['sessions', 'detail', sessionId] }),
      queryClient.invalidateQueries({ queryKey: ['sessions', 'list'] }),
    ]);
}

function AddPanel({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const refresh = useRosterRefresh(sessionId);
  const [text, setText] = useState('');
  const [pasting, setPasting] = useState(false);
  const q = useDebounced(text.trim());
  const found = useQuery(rosterSearchQuery(sessionId, q));
  const add = useMutation({
    mutationFn: (selector: RosterSelector) => addToRoster(sessionId, selector),
    onSuccess: async (result) => {
      await refresh();
      toast(
        result.added > 0
          ? t('session.roster.addedToast', { count: result.added })
          : t('session.roster.nothingAdded'),
      );
    },
    onError: (error) => toast(errorMessage(t, error), 'error'),
  });

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-base font-semibold">{t('session.roster.addTitle')}</h2>
      <SearchField
        id="roster-add-search"
        label={t('session.roster.addSearch')}
        hint={t('session.roster.addSearchHint')}
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
      />
      {found.data && (
        <div className="flex flex-col gap-2">
          {found.data.classes.map((cls) => (
            <Button
              key={cls.label}
              disabled={add.isPending}
              onClick={() => add.mutate({ classLabel: cls.label })}
            >
              {t('session.roster.addClass', { label: cls.label, count: cls.count })}
            </Button>
          ))}
          <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {found.data.users.map((user) => (
              <li key={user.userId} className="flex items-center justify-between gap-3 p-3">
                <span className="min-w-0">
                  <span className="block break-words font-medium">{user.fullName}</span>
                  <span className="block text-sm text-fg-muted">
                    {[user.code, user.classLabel].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {user.inRoster ? (
                  <span className="text-sm text-fg-muted">{t('session.roster.inRoster')}</span>
                ) : (
                  <Button
                    aria-label={t('session.roster.addAria', { name: user.fullName })}
                    disabled={add.isPending}
                    onClick={() => add.mutate({ userIds: [user.userId] })}
                  >
                    {t('session.roster.add')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {found.data.users.length === 0 && found.data.classes.length === 0 && (
            <p className="text-sm text-fg-muted">{t('session.roster.noMatch')}</p>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => setPasting(true)}>{t('session.roster.paste')}</Button>
        <Link
          to="/examiner/account-requests"
          className="inline-flex min-h-12 items-center text-sm text-primary underline pointer-fine:min-h-9"
        >
          {t('session.roster.noAccount')}
        </Link>
      </div>
      <PasteDialog
        open={pasting}
        sessionId={sessionId}
        onClose={() => setPasting(false)}
        onAdded={refresh}
      />
    </Card>
  );
}

/** Dán nhiều Mã định danh: xem kết quả khớp trước (dryRun) rồi mới thêm. */
function PasteDialog({
  open,
  sessionId,
  onClose,
  onAdded,
}: {
  open: boolean;
  sessionId: string;
  onClose: () => void;
  onAdded: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [text, setText] = useState('');
  const [result, setResult] = useState<RosterAddResult | null>(null);
  const codes = parseCodeList(text);
  const change = (value: string) => {
    setText(value);
    setResult(null); // đổi danh sách thì kết quả kiểm tra cũ không còn đúng
  };
  const check = useMutation({
    mutationFn: () => addToRoster(sessionId, { codes }, true),
    onSuccess: setResult,
  });
  const confirm = useMutation({
    mutationFn: () => addToRoster(sessionId, { codes }, false),
    onSuccess: async (done) => {
      await onAdded();
      toast(t('session.roster.addedToast', { count: done.added }));
      setText('');
      setResult(null);
      onClose();
    },
  });
  const error = check.error ?? confirm.error;
  return (
    <Dialog open={open} onClose={onClose} title={t('session.roster.paste')}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="roster-paste" className="text-sm font-medium">
            {t('session.roster.pasteLabel')}
          </label>
          <textarea
            id="roster-paste"
            rows={6}
            value={text}
            spellCheck={false}
            className="w-full rounded-lg border border-border-strong bg-surface p-3 font-mono text-base outline-none focus:border-primary focus:ring-2 focus:ring-ring/40"
            onChange={(e) => change(e.target.value)}
          />
          <p className="text-sm text-fg-muted">{t('session.roster.pasteHint')}</p>
        </div>
        {result && (
          <div role="status" className="flex flex-col gap-1 rounded-lg bg-surface p-3 text-sm">
            <p>
              {t('session.roster.pasteResult', {
                added: result.added,
                alreadyIn: result.alreadyIn,
              })}
            </p>
            {result.notFound.length > 0 && (
              <p className="text-warning">
                {t('session.roster.pasteNotFound', {
                  count: result.notFound.length,
                  codes: result.notFound.join(', '),
                })}
              </p>
            )}
            {result.ineligible.length > 0 && (
              <p className="text-warning">
                {t('session.roster.pasteIneligible', {
                  count: result.ineligible.length,
                  reasons: [
                    ...new Set(
                      result.ineligible.map((i) => t(`session.roster.ineligible.${i.reason}`)),
                    ),
                  ].join(', '),
                })}
              </p>
            )}
          </div>
        )}
        <ErrorMessage>{error && errorMessage(t, error)}</ErrorMessage>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          {result && result.added > 0 ? (
            <PrimaryButton loading={confirm.isPending} onClick={() => confirm.mutate()}>
              {t('session.roster.pasteConfirm', { count: result.added })}
            </PrimaryButton>
          ) : (
            <PrimaryButton
              loading={check.isPending}
              disabled={codes.length === 0 || check.isPending}
              onClick={() => check.mutate()}
            >
              {check.isPending ? t('session.roster.pasteChecking') : t('session.roster.pasteCheck')}
            </PrimaryButton>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function RosterList({ session, readOnly }: { session: SessionSummary; readOnly: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const refresh = useRosterRefresh(session.id);
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [sort, setSort] = useState<RosterSort>('name');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [support, setSupport] = useState<{ kind: 'email' | 'link'; row: TrackingRow } | null>(null);
  const q = useDebounced(text.trim());
  // Đổi từ khóa hay cách xếp thì về trang 1.
  const [page, setPage] = useResetState(1, JSON.stringify([q, sort]));
  const roster = useQuery(
    rosterQuery(session.id, { q: q || undefined, page, sort: sort === 'name' ? undefined : sort }),
  );
  const items = roster.data?.items ?? [];
  // Mã đề (Q479): chỉ Phiên thi dùng chung từ hai Mã đề mới có cột Mã đề, số người từng Mã đề và nút Chia lại.
  const variantLoads = roster.data?.variants ?? [];
  const showVariants = session.drawScope === 'shared' && variantLoads.length >= 2;
  const [rebalancing, setRebalancing] = useState(false);
  // Ai còn Chờ kích hoạt (7d-2, E-05): dấu trên dòng và hai việc hỗ trợ trong menu. Lỗi (ví dụ không đủ quyền) thì bỏ qua, danh sách vẫn dùng được.
  const awaiting = useQuery(sessionAwaitingQuery(session.id));
  const awaitingBy = new Map((awaiting.data?.items ?? []).map((row) => [row.userId, row]));
  const canSupport = (userId: string) => awaitingBy.get(userId)?.actionable === true;
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const remove = useMutation({
    mutationFn: (userIds: string[]) => removeFromRoster(session.id, userIds),
    onSuccess: async (result) => {
      setSelected(new Set());
      await refresh();
      toast(t('session.roster.removedToast', { count: result.removed }));
    },
    onError: (error) => toast(errorMessage(t, error), 'error'),
  });

  // Excel phân Mã đề (Q473): ai nhận Mã đề nào, để in danh sách phòng thi.
  const assignment = useMutation({
    mutationFn: () => requestAssignment(session.id),
    onSuccess: (file) => {
      saveBlob(file.blob, file.filename);
      toast(t('session.roster.variants.assignmentDone'));
    },
    onError: (error) => toast(errorMessage(t, error), 'error'),
  });
  const rebalance = useMutation({
    mutationFn: () => rebalanceVariants(session.id),
    onSuccess: async () => {
      setRebalancing(false);
      await refresh();
      toast(t('session.roster.variants.rebalanced'));
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-base font-semibold">
          {t('session.roster.title')}{' '}
          <span className="font-normal text-fg-muted">
            ({t('session.roster.count', { count: session.rosterCount })})
          </span>
        </h2>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
          <div className="w-full sm:w-56">
            <SelectField
              id="roster-sort"
              label={t('session.roster.sort')}
              value={sort}
              onChange={(e) => setSort(e.target.value as RosterSort)}
            >
              <option value="name">{t('session.roster.sortName')}</option>
              <option value="code">{t('session.roster.sortCode')}</option>
            </SelectField>
          </div>
          <div className="w-full sm:w-72">
            <SearchField
              id="roster-search"
              label={t('session.roster.search')}
              value={text}
              maxLength={200}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        </div>
      </div>

      {showVariants && (
        <VariantLoadBar
          loads={variantLoads}
          canRebalance={!readOnly && session.drawLocked !== true}
          locked={session.drawLocked === true}
          onRebalance={() => setRebalancing(true)}
          onDownload={() => assignment.mutate()}
          downloading={assignment.isPending}
        />
      )}

      {roster.isPending ? (
        <ListSkeleton rows={4} />
      ) : roster.isError ? (
        <ErrorMessage>{errorMessage(t, roster.error)}</ErrorMessage>
      ) : items.length === 0 ? (
        <EmptyState>{q ? t('session.roster.noMatch') : t('session.roster.empty')}</EmptyState>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-surface">
            {items.map((user) => (
              <li key={user.userId} className="flex flex-wrap items-center gap-3 p-3">
                {!readOnly && (
                  <label className="-m-2 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center pointer-fine:size-9">
                    <input
                      type="checkbox"
                      className="size-5"
                      aria-label={t('session.roster.select', { name: user.fullName })}
                      checked={selected.has(user.userId)}
                      onChange={() => toggle(user.userId)}
                    />
                  </label>
                )}
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block break-words font-medium">{user.fullName}</span>
                  <span className="block text-sm text-fg-muted">
                    {[user.code, user.classLabel].filter(Boolean).join(' · ')}
                  </span>
                  {awaitingBy.has(user.userId) && (
                    <span className="mt-1 inline-flex">
                      <Badge tone="warning">
                        {t(`tracking.state.${awaitingBy.get(user.userId)?.state}`)}
                      </Badge>
                    </span>
                  )}
                </span>
                {showVariants && (
                  <VariantSelect
                    sessionId={session.id}
                    user={user}
                    loads={variantLoads}
                    disabled={readOnly}
                    onSaved={() => refresh()}
                  />
                )}
                <ExtraMinutes
                  sessionId={session.id}
                  user={user}
                  disabled={readOnly}
                  onSaved={() => refresh()}
                />
                {!readOnly && (
                  <RowMenu
                    label={t('session.roster.rowActions', { name: user.fullName })}
                    items={[
                      {
                        label: t('session.roster.remove'),
                        icon: <UserMinus aria-hidden className="size-4" />,
                        danger: true,
                        onSelect: () => remove.mutate([user.userId]),
                      },
                      ...(canSupport(user.userId)
                        ? [
                            {
                              label: t('tracking.changeEmail'),
                              icon: <Mail aria-hidden className="size-4" />,
                              onSelect: () =>
                                setSupport({
                                  kind: 'email' as const,
                                  row: awaitingBy.get(user.userId) as TrackingRow,
                                }),
                            },
                            {
                              label: t('tracking.link'),
                              icon: <MailPlus aria-hidden className="size-4" />,
                              onSelect: () =>
                                setSupport({
                                  kind: 'link' as const,
                                  row: awaitingBy.get(user.userId) as TrackingRow,
                                }),
                            },
                          ]
                        : []),
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
          <Pagination
            page={roster.data.page}
            pageSize={roster.data.pageSize}
            total={roster.data.total}
            onPage={setPage}
          />
        </>
      )}

      {selected.size > 0 && (
        <StickyActionBar align="end">
          <Button
            variant="danger"
            disabled={remove.isPending}
            onClick={() => remove.mutate([...selected])}
          >
            {t('session.roster.removeSelected', { count: selected.size })}
          </Button>
        </StickyActionBar>
      )}

      <Dialog
        open={rebalancing}
        onClose={() => setRebalancing(false)}
        title={t('session.roster.variants.rebalanceTitle')}
      >
        <p className="text-sm text-fg-muted">{t('session.roster.variants.rebalanceBody')}</p>
        <ErrorMessage>{rebalance.isError && errorMessage(t, rebalance.error)}</ErrorMessage>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button onClick={() => setRebalancing(false)}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            disabled={rebalance.isPending}
            onClick={() => rebalance.mutate()}
          >
            {t('session.roster.variants.rebalanceConfirm')}
          </Button>
        </div>
      </Dialog>

      {support?.kind === 'email' && (
        <ChangeEmailDialog
          target={{
            id: support.row.userId,
            fullName: support.row.fullName,
            email: support.row.email,
            pending: true,
            emailVerified: false,
            status: 'active',
          }}
          onClose={() => setSupport(null)}
          onDone={async () => {
            setSupport(null);
            toast(t('accountSupport.emailChanged'));
            await queryClient.invalidateQueries({ queryKey: ['account-support'] });
          }}
        />
      )}
      {support?.kind === 'link' && (
        <SupportLinkDialog
          target={{
            id: support.row.userId,
            fullName: support.row.fullName,
            email: support.row.email,
            pending: true,
            emailVerified: false,
            status: 'active',
          }}
          onClose={() => setSupport(null)}
          onDone={() => queryClient.invalidateQueries({ queryKey: ['account-support'] })}
        />
      )}
    </div>
  );
}

/** Số người từng Mã đề, cảnh báo khi lệch và nút Chia lại (Phiên thi dùng chung từ hai Mã đề). */
function VariantLoadBar({
  loads,
  canRebalance,
  locked,
  onRebalance,
  onDownload,
  downloading,
}: {
  loads: VariantLoad[];
  canRebalance: boolean;
  locked: boolean;
  onRebalance: () => void;
  onDownload: () => void;
  downloading: boolean;
}) {
  const { t } = useTranslation();
  const summary = variantLoadSummary(loads);
  return (
    <section
      data-testid="roster-variants"
      aria-label={t('session.roster.variants.title')}
      className="flex flex-col gap-2 rounded-xl border border-border bg-surface-raised p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {summary.parts.map((part) => (
            <li key={part.number} data-testid="variant-load">
              <span className="font-medium">{part.label}</span>:{' '}
              {t('session.roster.variants.people', { count: part.count })}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button disabled={downloading} onClick={onDownload}>
            <FileSpreadsheet aria-hidden className="size-5" />
            {t('session.roster.variants.assignment')}
          </Button>
          <Button disabled={!canRebalance} onClick={onRebalance}>
            <Shuffle aria-hidden className="size-5" />
            {t('session.roster.variants.rebalance')}
          </Button>
        </div>
      </div>
      {/* Chỉ nhắc Chia lại khi còn Chia lại được; đã khóa thì không có việc gì để làm với số lệch. */}
      {summary.uneven && canRebalance && (
        <p
          role="status"
          data-testid="variants-uneven"
          className="rounded-lg border border-warning bg-warning-soft p-2 text-sm"
        >
          {t('session.roster.variants.uneven')}
        </p>
      )}
      {locked && (
        <p data-testid="rebalance-locked" className="text-sm text-fg-muted">
          {t('session.roster.variants.locked')}
        </p>
      )}
    </section>
  );
}

/** Mã đề của một người: đổi tay bằng hộp chọn; người đã có Lượt thì khóa (Mã đề đã chụp vào Lượt). */
function VariantSelect({
  sessionId,
  user,
  loads,
  disabled,
  onSaved,
}: {
  sessionId: string;
  user: RosterItem;
  loads: VariantLoad[];
  disabled: boolean;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const change = useMutation({
    mutationFn: (number: number) => setRosterVariant(sessionId, user.userId, number),
    onSuccess: onSaved,
    onError: (error) => toast(errorMessage(t, error), 'error'),
  });
  const editable = !disabled && canChangeVariant(user);
  return (
    <label className="flex items-center gap-2 text-sm text-fg-muted">
      <span>{t('session.roster.variants.column')}</span>
      <select
        aria-label={t('session.roster.variants.aria', { name: user.fullName })}
        title={editable ? undefined : t('session.roster.variants.rowLocked')}
        value={user.variant?.number ?? ''}
        disabled={!editable || change.isPending}
        className="h-12 rounded-lg border border-border-strong bg-surface px-2 text-base text-fg pointer-fine:h-10"
        onChange={(e) => change.mutate(Number(e.target.value))}
      >
        {user.variant === null && <option value="">—</option>}
        {loads.map((load) => (
          <option key={load.number} value={load.number}>
            {load.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Phút cộng sẵn của một người: lưu khi rời ô hoặc nhấn Enter, ô sai thì trả về giá trị cũ. */
function ExtraMinutes({
  sessionId,
  user,
  disabled,
  onSaved,
}: {
  sessionId: string;
  user: RosterItem;
  disabled: boolean;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [value, setValue] = useState(String(user.extraMinutes));
  // Số phút từ server đổi (lưu xong, người khác sửa) thì ô hiện số mới; chỉnh ngay khi dựng, không qua Effect.
  const [seen, setSeen] = useState(user.extraMinutes);
  if (seen !== user.extraMinutes) {
    setSeen(user.extraMinutes);
    setValue(String(user.extraMinutes));
  }
  const save = useMutation({
    mutationFn: (minutes: number) => setExtraMinutes(sessionId, user.userId, minutes),
    onSuccess: onSaved,
    onError: (error) => {
      setValue(String(user.extraMinutes));
      toast(errorMessage(t, error), 'error');
    },
  });
  const commit = () => {
    const minutes = Number(value);
    if (value.trim() === '' || !Number.isInteger(minutes) || minutes < 0 || minutes > 600) {
      setValue(String(user.extraMinutes));
      return;
    }
    if (minutes !== user.extraMinutes) save.mutate(minutes);
  };
  return (
    <label className="flex items-center gap-2 text-sm text-fg-muted">
      <span>{t('session.roster.extra')}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={600}
        aria-label={t('session.roster.extraAria', { name: user.fullName })}
        title={t('session.roster.extraHint')}
        value={value}
        disabled={disabled}
        className="h-12 w-20 rounded-lg border border-border-strong bg-surface px-2 text-base text-fg pointer-fine:h-10"
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </label>
  );
}
