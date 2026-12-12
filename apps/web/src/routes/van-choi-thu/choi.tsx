// PROTOTYPE G0 Ván chơi: route thử, chỉ chạy khi `vite dev` (nhánh prototype/van-choi, không vào main).
import { createFileRoute } from '@tanstack/react-router';
import { devOnly } from '../../prototype/van-choi/net';
import { PlayScreen } from '../../prototype/van-choi/play';
import { DevOnly } from '../../prototype/van-choi/ui';

export const Route = createFileRoute('/van-choi-thu/choi')({
  component: () => (devOnly ? <PlayScreen /> : <DevOnly />),
});
