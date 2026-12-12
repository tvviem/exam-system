/** PROTOTYPE G0: trang mở đầu bản thử, chọn vai và xem nhanh các Cảnh. */
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { type Phase, SCENES, type SceneId } from './model';
import type { StageInput } from './stage-canvas';
import { StageCanvas } from './ui';

const ROLES = [
  {
    to: '/van-choi-thu/dieu-khien' as const,
    title: 'Bảng điều khiển',
    who: 'Người ra đề, trên laptop',
    text: 'Thiết kế ván (chọn Cảnh theo nhóm môn), thêm người chơi giả, điều nhịp, xem Lựa chọn tạm của từng người.',
  },
  {
    to: '/van-choi-thu/man-chieu' as const,
    title: 'Màn chiếu',
    who: 'Máy chiếu cho cả lớp',
    text: 'Không tên thật, sương mù che lựa chọn đến lúc Hé lộ. Mở ở cửa sổ hoặc màn hình thứ hai.',
  },
  {
    to: '/van-choi-thu/choi' as const,
    title: 'Vào chơi',
    who: 'Người dự thi, trên điện thoại',
    text: 'Nhập tên, chọn nhân vật, chạm chọn và Chốt. Mở trên điện thoại cùng Wi-Fi hoặc nhiều tab.',
  },
];

/** Bộ người mẫu cố định để xem trước Cảnh mà không cần máy chủ. */
function demoPlayers(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `demo-${i}`,
    name: [
      'An',
      'Bình',
      'Chi',
      'Dũng',
      'Giang',
      'Hà',
      'Khoa',
      'Lan',
      'Minh',
      'Nga',
      'Phúc',
      'Quân',
    ][i % 12] as string,
    avatar: { hue: (i * 47) % 360, extra: (i % 4) as 0 | 1 | 2 | 3 },
    lean: i % 9 === 0 ? null : ([0, 1, 2, 2, 2, 3, 1, 2][i % 8] ?? 2),
    committed: i % 3 !== 0,
    online: true,
  }));
}

export function IntroPage() {
  const [scene, setScene] = useState<SceneId>('ben-dao');
  const [phase, setPhase] = useState<Phase>('thinking');
  const input = useMemo<StageInput>(
    () => ({
      sceneId: scene,
      phase,
      options: 4,
      key: phase === 'revealed' ? 2 : null,
      fog: false,
      showNames: true,
      highlightId: null,
      roundIndex: 0,
      players: demoPlayers(24),
    }),
    [scene, phase],
  );
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
        <header>
          <p className="text-sm font-semibold text-warning">
            BẢN THỬ G0 · chỉ chạy trên máy phát triển
          </p>
          <h1 className="text-2xl font-bold sm:text-3xl">Ván chơi tại lớp</h1>
          <p className="mt-1 max-w-3xl text-fg-muted">
            Trắc nghiệm có hoạt họa: Người ra đề thấy cả lớp đang phân vân theo thời gian thực, Hé
            lộ đáp án có hoạt họa, tổng kết vui cho Người dự thi. Máy chủ giả chạy trong `vite dev`,
            dữ liệu nằm trong bộ nhớ.
          </p>
        </header>
        <nav className="grid gap-3 md:grid-cols-3">
          {ROLES.map((r) => (
            <Link
              key={r.to}
              to={r.to}
              className="rounded-2xl border-2 border-transparent bg-surface p-5 shadow-sm transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <p className="text-lg font-bold">{r.title}</p>
              <p className="text-sm font-semibold text-primary">{r.who}</p>
              <p className="mt-2 text-fg-muted">{r.text}</p>
            </Link>
          ))}
        </nav>
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Xem nhanh các Cảnh</h2>
          <div className="flex flex-wrap gap-2">
            {SCENES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={scene === s.id}
                onClick={() => setScene(s.id)}
                className={`min-h-12 rounded-xl border-2 px-3 text-left ${scene === s.id ? 'border-primary bg-primary-soft' : 'border-border bg-surface'}`}
              >
                <span className="block font-semibold">{s.name}</span>
                <span className="block text-xs text-fg-muted">{s.group}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['thinking', 'Đang suy nghĩ'],
                ['revealed', 'Hé lộ (C đúng)'],
              ] as const
            ).map(([p, label]) => (
              <button
                key={p}
                type="button"
                aria-pressed={phase === p}
                onClick={() => setPhase(p)}
                className={`min-h-11 rounded-xl border px-3 ${phase === p ? 'border-fg font-semibold' : 'border-border'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="text-fg-muted">{SCENES.find((s) => s.id === scene)?.reveal}</p>
          <StageCanvas input={input} className="h-[52vh] min-h-72 rounded-2xl shadow-sm" />
        </section>
      </div>
    </div>
  );
}
