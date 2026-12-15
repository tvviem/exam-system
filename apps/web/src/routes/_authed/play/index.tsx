import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { JoinGameForm } from '../../../lib/ui/game-play';

export const Route = createFileRoute('/_authed/play/')({
  // Mã ván điền sẵn từ mã QR trên Màn chiếu (Q620): `/play?code=123456`.
  // Bộ định tuyến đọc `?code=123456` thành số (còn `012345` vẫn là chuỗi), nên nhận cả hai.
  validateSearch: (search: Record<string, unknown>): { code?: string } => {
    const raw = typeof search.code === 'number' ? String(search.code) : search.code;
    const code = typeof raw === 'string' ? raw.replace(/\D/g, '').slice(0, 6) : '';
    return code ? { code } : {};
  },
  component: JoinGamePage,
});

function JoinGamePage() {
  const { t } = useTranslation();
  const { code } = Route.useSearch();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <h1 className="text-xl font-semibold">{t('game.play.title')}</h1>
      <JoinGameForm key={code} initialCode={code} />
    </div>
  );
}
