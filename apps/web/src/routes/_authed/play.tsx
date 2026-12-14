import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

// Ván chơi của Người chơi: tài khoản Người dự thi (Q585).
export const Route = createFileRoute('/_authed/play')({
  beforeLoad: ({ context }) => {
    if (!context.me.roleTags.includes('candidate')) throw redirect({ to: '/' });
  },
  component: Outlet,
});
