// PROTOTYPE G0 Ván chơi: route thử, chỉ chạy khi `vite dev` (nhánh prototype/van-choi, không vào main).
import { createFileRoute } from '@tanstack/react-router';
import { IntroPage } from '../../prototype/van-choi/intro';
import { devOnly } from '../../prototype/van-choi/net';
import { DevOnly } from '../../prototype/van-choi/ui';

export const Route = createFileRoute('/van-choi-thu/')({
  component: () => (devOnly ? <IntroPage /> : <DevOnly />),
});
