import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../../../lib/errors';
import { formatDateTime } from '../../../../lib/format';
import { GAME_STATUS_TONE, gamesQuery } from '../../../../lib/games';
import { Badge, ErrorMessage } from '../../../../lib/ui';
import { ListSkeleton } from '../../../../lib/ui/admin';
import { CreateGameButton } from '../../../../lib/ui/game-create';
import { DeleteGameButton } from '../../../../lib/ui/game-delete';
import { PageHeader } from '../../../../lib/ui/page-header';

export const Route = createFileRoute('/_authed/examiner/games/')({
  component: GamesPage,
});

function GamesPage() {
  const { t } = useTranslation();
  const games = useQuery(gamesQuery);
  return (
    <section className="flex flex-col gap-4">
      <PageHeader
        title={t('game.title')}
        actions={games.data && games.data.items.length > 0 && <CreateGameButton />}
      />
      <p className="text-fg-muted">{t('game.intro')}</p>
      {games.isPending ? (
        <ListSkeleton rows={3} />
      ) : games.isError ? (
        <ErrorMessage>{errorMessage(t, games.error)}</ErrorMessage>
      ) : games.data.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-4 py-10">
          <p className="text-center text-fg-muted">{t('game.listEmpty')}</p>
          <CreateGameButton />
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {games.data.items.map((game) => (
            <li key={game.id} className="flex flex-col gap-2">
              <Link
                to="/examiner/games/$gameId"
                params={{ gameId: game.id }}
                className="flex min-h-12 flex-col gap-1 rounded-xl border border-border bg-surface p-4 hover:bg-primary-soft"
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words font-medium">
                    {game.examTitle ?? '—'}{' '}
                    <span className="font-mono text-fg-muted">{game.code}</span>
                  </span>
                  <Badge tone={GAME_STATUS_TONE[game.status]}>
                    {t(`game.status.${game.status}`)}
                  </Badge>
                </span>
                <span className="text-sm text-fg-muted">
                  {t('game.listMeta', {
                    exam: game.examTitle ?? '—',
                    rounds: game.rounds,
                    players: game.players,
                  })}
                </span>
                <span className="text-sm text-fg-muted">
                  {t('game.created', { when: formatDateTime(game.createdAt) })}
                </span>
              </Link>
              {game.status === 'ended' && (
                <div className="flex justify-end">
                  <DeleteGameButton gameId={game.id} code={game.code} players={game.players} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
