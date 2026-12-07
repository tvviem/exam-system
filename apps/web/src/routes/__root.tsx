import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { useDialogBackBlocker } from '../lib/ui/dialog-back';
import { ToastProvider } from '../lib/ui/toast';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: RootLayout,
});

function RootLayout() {
  useDialogBackBlocker();
  return (
    <ToastProvider>
      <div className="min-h-dvh">
        <Outlet />
      </div>
    </ToastProvider>
  );
}
