import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { deleteGame } from '../games';
import { Button, Dialog } from '.';
import { useToast } from './toast';

/**
 * Nút "Xóa ván" của ván đã Kết thúc kèm hộp xác nhận (G6a, Q633, Q634). Máy chủ chọn xóa cứng hay ẩn; hộp nói rõ số Người
 * chơi và hệ quả, gợi ý tải Excel trước.
 */
export function DeleteGameButton({
  gameId,
  code,
  players,
  onDeleted,
}: {
  gameId: string;
  code: string;
  players: number;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteGame(gameId),
    onSuccess: async (done) => {
      setOpen(false);
      toast(t(`game.delete.done.${done.result}`));
      await queryClient.invalidateQueries({ queryKey: ['games', 'list'] });
      onDeleted?.();
    },
    onError: (error) => toast(errorMessage(t, error)),
  });
  return (
    <>
      <Button variant="danger-ghost" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden className="size-5" />
        {t('game.delete.button')}
        <span className="sr-only"> {code}</span>
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('game.delete.title', { code })}
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
              {t('game.delete.confirm')}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-2">
          <p>{t('game.delete.body', { count: players })}</p>
          <p className="text-fg-muted">{t('game.delete.excelHint')}</p>
          <a
            className="font-medium text-primary underline"
            href={`/api/games/${gameId}/summary.xlsx`}
          >
            {t('game.delete.excel')}
          </a>
        </div>
      </Dialog>
    </>
  );
}
