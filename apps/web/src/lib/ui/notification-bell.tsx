import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../format';
import { type AppNotification, markNotificationsRead, notificationsQuery } from '../notifications';
import { Badge, Button, Dialog } from '.';

/** Chuông thông báo trên thanh trên cùng: số chưa đọc, bấm mở danh sách (Q95). */
export function NotificationBell({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const notifications = useQuery(notificationsQuery);
  const unread = notifications.data?.unreadCount ?? 0;
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => markNotificationsRead(ids),
    onSuccess: (list) => queryClient.setQueryData(notificationsQuery.queryKey, list),
  });

  const textOf = (n: AppNotification) => {
    // Một số loại có nhiều nội dung theo `status` kèm theo (đã duyệt, bị từ chối...).
    const key = ['account_request.reviewed', 'credential_slip.ready'].includes(n.type)
      ? `notification.${n.type}_${String(n.data.status)}`
      : n.type === 'topics.transferred' && Number(n.data.exams) > 0
        ? 'notification.topics.transferred_exams'
        : `notification.${n.type}`;
    // Việc sao lưu lỗi: dịch tên loại việc ra tiếng Việt cho câu thông báo (Q364).
    const extra =
      n.type === 'backup.failed'
        ? {
            kindLabel: t(`admin.backup.kind.${String(n.data.kind)}`, {
              defaultValue: String(n.data.kind),
            }),
          }
        : n.type === 'account.supported_by_examiner'
          ? { what: t(`notification.supportAction.${String(n.data.action)}`) }
          : {};
    return t(key, { ...n.data, ...extra, defaultValue: t('notification.unknown') });
  };
  const openNotification = async (n: AppNotification) => {
    if (!n.readAt) markRead.mutate([n.id]);
    setOpen(false);
    if (n.type.startsWith('backup.')) {
      await navigate({ to: '/admin/backup' });
      return;
    }
    if (n.type === 'mail.quota_high') {
      await navigate({ to: '/admin/mail-queue' });
      return;
    }
    if (n.type === 'topics.transferred') {
      await navigate({ to: '/examiner/questions' });
      return;
    }
    if (
      (n.type === 'account.password_reset_by_email' ||
        n.type === 'account.supported_by_examiner') &&
      typeof n.data.userId === 'string'
    ) {
      await navigate({ to: '/admin/users/$userId', params: { userId: n.data.userId } });
      return;
    }
    if (n.type === 'results.released' && typeof n.data.sessionId === 'string') {
      await navigate({ to: '/take/results/$sessionId', params: { sessionId: n.data.sessionId } });
      return;
    }
    if (
      (n.type === 'appeal.resolved' ||
        n.type === 'appeal.period_extended' ||
        n.type === 'result.corrected') &&
      typeof n.data.sessionId === 'string'
    ) {
      await navigate({ to: '/take/results/$sessionId', params: { sessionId: n.data.sessionId } });
      return;
    }
    if (
      (n.type === 'appeal.new' || n.type === 'appeal.overdue') &&
      typeof n.data.sessionId === 'string'
    ) {
      await navigate({
        to: '/examiner/sessions/$sessionId/results',
        params: { sessionId: n.data.sessionId },
      });
      return;
    }
    if (n.type === 'session.grading_delegated' && typeof n.data.sessionId === 'string') {
      await navigate({
        to: '/examiner/sessions/$sessionId/results',
        params: { sessionId: n.data.sessionId },
      });
      return;
    }
    if (n.type === 'session.grading_delegate_revoked') {
      await navigate({ to: '/examiner/sessions' });
      return;
    }
    if (n.type === 'sessions.transferred') {
      await navigate({ to: '/examiner/sessions' });
      return;
    }
    const requestId = typeof n.data.requestId === 'string' ? n.data.requestId : null;
    if (
      (n.type.startsWith('account_request.') || n.type.startsWith('credential_slip.')) &&
      requestId
    ) {
      await navigate(
        isAdmin
          ? { to: '/admin/account-requests/$requestId', params: { requestId } }
          : { to: '/examiner/account-requests/$requestId', params: { requestId } },
      );
    }
  };

  return (
    <>
      {/* Vùng thông báo riêng, nói số chưa đọc có ngữ cảnh khi chuông đổi (không đọc số trần) */}
      <span role="status" className="sr-only">
        {unread > 0 ? t('notification.bell', { count: unread }) : t('notification.bellNone')}
      </span>
      <button
        type="button"
        aria-label={
          unread > 0 ? t('notification.bell', { count: unread }) : t('notification.bellNone')
        }
        aria-haspopup="dialog"
        className="relative inline-flex min-h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted hover:bg-primary-soft hover:text-fg"
        onClick={() => setOpen(true)}
      >
        <Bell aria-hidden className="size-6" />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute top-1.5 right-1 min-w-5 rounded-full bg-danger px-1 text-center text-[13px] font-semibold text-on-danger"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('nav.notifications')}>
        {notifications.data?.items.length ? (
          <>
            <ul className="flex flex-col divide-y divide-border">
              {notifications.data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(n)}
                    className="flex min-h-12 w-full cursor-pointer flex-col gap-1 py-3 text-left hover:bg-primary-soft"
                  >
                    <span className={n.readAt ? 'text-fg-muted' : 'font-medium'}>{textOf(n)}</span>
                    <span className="flex items-center gap-2 text-sm text-fg-muted tabular-nums">
                      {formatDateTime(n.createdAt)}
                      {!n.readAt && <Badge tone="primary">{t('notification.unread')}</Badge>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {unread > 0 && (
              <Button disabled={markRead.isPending} onClick={() => markRead.mutate(undefined)}>
                {t('notification.markAllRead')}
              </Button>
            )}
          </>
        ) : (
          <p className="text-fg-muted">{t('notification.empty')}</p>
        )}
      </Dialog>
    </>
  );
}
