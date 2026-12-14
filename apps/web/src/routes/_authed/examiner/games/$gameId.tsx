import { createFileRoute } from '@tanstack/react-router';
import { HostConsole } from '../../../../lib/ui/game-host';

export const Route = createFileRoute('/_authed/examiner/games/$gameId')({
  component: HostPage,
});

function HostPage() {
  const { gameId } = Route.useParams();
  return <HostConsole key={gameId} gameId={gameId} />;
}
