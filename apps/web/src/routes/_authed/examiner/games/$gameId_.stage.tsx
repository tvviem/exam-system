import { createFileRoute } from '@tanstack/react-router';
import { StageScreen } from '../../../../lib/ui/game-stage';

/** Màn chiếu cho cả lớp: toàn trang, không thanh menu (mở ở cửa sổ riêng từ Bảng điều khiển). */
export const Route = createFileRoute('/_authed/examiner/games/$gameId_/stage')({
  staticData: { bare: true },
  component: StagePage,
});

function StagePage() {
  const { gameId } = Route.useParams();
  return <StageScreen key={gameId} gameId={gameId} />;
}
