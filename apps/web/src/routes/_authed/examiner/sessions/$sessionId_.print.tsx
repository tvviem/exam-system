import { createFileRoute } from '@tanstack/react-router';
import { AttemptPrintPage } from '../../../../lib/ui/print/print-page';

// Trang "Bản in bài làm" (docs/plan/xuat-bai-lam-thiet-ke.md): đường dẫn riêng, không có khung ứng dụng.

export const Route = createFileRoute('/_authed/examiner/sessions/$sessionId_/print')({
  staticData: { bare: true },
  validateSearch: (search: Record<string, unknown>): { users: string; unit?: string } => ({
    users: typeof search.users === 'string' ? search.users : '',
    ...(typeof search.unit === 'string' && search.unit ? { unit: search.unit } : {}),
  }),
  component: Page,
});

function Page() {
  const { sessionId } = Route.useParams();
  const { users, unit } = Route.useSearch();
  return (
    <AttemptPrintPage
      sessionId={sessionId}
      userIds={users.split(',').filter(Boolean)}
      unit={unit}
    />
  );
}
