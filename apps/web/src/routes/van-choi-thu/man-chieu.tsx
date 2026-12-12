// PROTOTYPE G0 Ván chơi: route thử, chỉ chạy khi `vite dev` (nhánh prototype/van-choi, không vào main).
import { createFileRoute } from '@tanstack/react-router';
import { devOnly } from '../../prototype/van-choi/net';
import { StageScreen } from '../../prototype/van-choi/stage';
import { DevOnly } from '../../prototype/van-choi/ui';

export const Route = createFileRoute('/van-choi-thu/man-chieu')({
  component: () => (devOnly ? <StageScreen /> : <DevOnly />),
});
