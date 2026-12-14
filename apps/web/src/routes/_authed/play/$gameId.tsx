import { createFileRoute } from '@tanstack/react-router';
import { PlayScreen } from '../../../lib/ui/game-play';

export const Route = createFileRoute('/_authed/play/$gameId')({
  component: PlayPage,
});

function PlayPage() {
  const { gameId } = Route.useParams();
  return <PlayScreen key={gameId} gameId={gameId} />;
}
