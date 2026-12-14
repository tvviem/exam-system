import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { JoinGameForm } from '../../../lib/ui/game-play';

export const Route = createFileRoute('/_authed/play/')({
  component: JoinGamePage,
});

function JoinGamePage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <h1 className="text-xl font-semibold">{t('game.play.title')}</h1>
      <JoinGameForm />
    </div>
  );
}
