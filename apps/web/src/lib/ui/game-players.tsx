import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserMinus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { formatDateTime } from '../format';
import { type HostView, hostQuery, removePlayer, setGameLocked } from '../games';
import { Button, Dialog } from '.';
import { TeamBadge } from './team-badge';
import { useToast } from './toast';

type Player = HostView['players'][number];

/**
 * Khóa ván (G6c, Q637): khóa thì người mới không vào được, người đã vào vào lại bình thường. Ô đánh dấu đổi ngay trong hàm xử
 * lý sự kiện (giá trị cục bộ), máy chủ xác nhận sau; lỗi thì về giá trị thật.
 */
export function LockSwitch({ view }: { view: HostView }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<boolean | null>(null);
  const lock = useMutation({
    mutationFn: (locked: boolean) => setGameLocked(view.id, locked),
    onSuccess: (saved) => {
      queryClient.setQueryData(hostQuery(view.id).queryKey, (old) =>
        old ? { ...old, ...saved } : old,
      );
    },
    onError: (error) => toast(errorMessage(t, error)),
    onSettled: () => setPending(null),
  });
  const checked = pending ?? view.locked;
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-12 cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          className="size-5"
          checked={checked}
          onChange={(event) => {
            setPending(event.target.checked);
            lock.mutate(event.target.checked);
          }}
        />
        {t('game.host.lock')}
      </label>
      <p className="text-sm text-fg-muted">
        {t(
          view.lockOnStart && view.round === null ? 'game.host.lockAutoHint' : 'game.host.lockHint',
        )}
      </p>
    </div>
  );
}

/** Danh sách Người chơi kèm nút Mời ra; người vào sau khi Vòng 1 đã mở gom riêng, kèm giờ vào (Q639). */
export function PlayerList({ view }: { view: HostView }) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<Player | null>(null);
  const early = view.players.filter((p) => !p.late);
  const late = view.players.filter((p) => p.late);
  const ended = view.status === 'ended';
  return (
    <>
      <PlayerChips players={early} view={view} onRemove={ended ? undefined : setTarget} />
      {late.length > 0 && (
        <section aria-labelledby="late-heading" className="flex flex-col gap-2">
          <h3 id="late-heading" className="text-sm font-semibold">
            {t('game.host.late', { count: late.length })}
          </h3>
          <PlayerChips
            players={late}
            view={view}
            onRemove={ended ? undefined : setTarget}
            showTime
          />
        </section>
      )}
      <RemoveDialog gameId={view.id} player={target} onClose={() => setTarget(null)} />
    </>
  );
}

function PlayerChips({
  players,
  view,
  onRemove,
  showTime = false,
}: {
  players: Player[];
  view: HostView;
  onRemove?: (player: Player) => void;
  showTime?: boolean;
}) {
  const { t } = useTranslation();
  if (players.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {players.map((p) => (
        <li
          key={p.userId}
          className="flex items-center gap-2 rounded-full border border-border py-1 pr-1 pl-3 text-sm"
        >
          {p.name}
          {p.team && <TeamBadge team={p.team} className="text-fg-muted" />}
          {showTime && <span className="text-fg-muted">{formatDateTime(p.joinedAt)}</span>}
          {onRemove && view.status !== 'ended' && (
            <button
              type="button"
              onClick={() => onRemove(p)}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-danger hover:bg-danger-soft pointer-coarse:size-11"
              aria-label={t('game.host.removeAria', { name: p.name })}
            >
              <UserMinus aria-hidden className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function RemoveDialog({
  gameId,
  player,
  onClose,
}: {
  gameId: string;
  player: Player | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const remove = useMutation({
    mutationFn: (userId: string) => removePlayer(gameId, userId),
    onSuccess: (next) => {
      queryClient.setQueryData(hostQuery(gameId).queryKey, next);
      onClose();
    },
    onError: (error) => toast(errorMessage(t, error)),
  });
  return (
    <Dialog
      open={player !== null}
      onClose={onClose}
      title={t('game.host.removeTitle', { name: player?.name ?? '' })}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => player && remove.mutate(player.userId)}
          >
            {t('game.host.removeConfirm')}
          </Button>
        </div>
      }
    >
      <p>{t('game.host.removeBody')}</p>
    </Dialog>
  );
}
