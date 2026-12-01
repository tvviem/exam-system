import '@fontsource/noto-serif/latin-400.css';
import '@fontsource/noto-serif/vietnamese-400.css';
import '@fontsource/noto-serif/latin-600.css';
import '@fontsource/noto-serif/vietnamese-600.css';
import './print.css';
import type { AttemptPrintView } from '@exam/shared';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../errors';
import { loadSheetForm, requestAttemptPrints } from '../../result-sheets';
import { Button, ErrorMessage, PrimaryButton } from '..';
import { MediaSourceContext, PrintImagesContext } from '../illustration-image';
import { PrintedAttempt } from './printed-attempt';
import { usePrintReady } from './use-print-ready';

/** Chữ không dấu, nối bằng gạch: tên tệp trình duyệt gợi ý khi lưu PDF. */
const slug = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function AttemptPrintPage({
  sessionId,
  userIds,
  unit,
}: {
  sessionId: string;
  userIds: string[];
  unit?: string;
}) {
  const { t } = useTranslation();
  // Mỗi lần lấy dữ liệu ghi một dòng Nhật ký thao tác: không tự lấy lại khi đổi thẻ hay có mạng lại.
  const data = useQuery({
    queryKey: ['attempt-prints', sessionId, userIds, unit],
    queryFn: () => requestAttemptPrints(sessionId, { userIds, ...(unit ? { unit } : {}) }),
    enabled: userIds.length > 0,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });

  // Bản in luôn dùng giao diện sáng.
  useEffect(() => {
    const before = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    window.examApplyTheme('light');
    return () => window.examApplyTheme(before);
  }, []);

  if (userIds.length === 0) return <Message>{t('attemptPrint.nobody')}</Message>;
  if (data.isPending) return <Message>{t('attemptPrint.loading')}</Message>;
  if (data.isError) {
    return (
      <div className="p-6">
        <ErrorMessage>{errorMessage(t, data.error)}</ErrorMessage>
      </div>
    );
  }
  return <Sheets view={data.data} />;
}

const Message = ({ children }: { children: string }) => (
  <p role="status" className="p-6 text-center text-fg-muted">
    {children}
  </p>
);

function Sheets({ view }: { view: AttemptPrintView }) {
  const { t } = useTranslation();
  // Phần hiển thị và bản Gọn là lựa chọn vừa lưu ở hộp "Xuất bài làm".
  const [form] = useState(() => loadSheetForm());
  const [round, setRound] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const state = usePrintReady(root, round);

  useEffect(() => {
    const before = document.title;
    const only = view.people.length === 1 ? (view.people[0]?.code ?? '') : '';
    document.title = ['ban-in', slug(view.sessionTitle), slug(only)].filter(Boolean).join('-');
    return () => {
      document.title = before;
    };
  }, [view]);

  return (
    <div className="min-h-dvh bg-bg pb-6">
      <div className="print-toolbar sticky top-0 z-10 flex flex-col gap-2 border-b border-border bg-surface px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-base font-semibold">{t('attemptPrint.title')}</h1>
          <span className="text-sm text-fg-muted">
            {t('attemptPrint.people', { count: view.people.length })}
          </span>
          <PrimaryButton className="ml-auto" disabled={!state.ready} onClick={() => window.print()}>
            <Printer aria-hidden className="size-5" />
            {t('attemptPrint.print')}
          </PrimaryButton>
        </div>
        <p role="status" className="text-sm text-fg-muted">
          {state.ready || state.broken.length > 0
            ? t('attemptPrint.browser')
            : t('attemptPrint.preparing')}
        </p>
        {state.broken.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-1 rounded-lg bg-danger-soft p-3 text-sm text-danger"
          >
            <p className="font-medium">{t('attemptPrint.broken')}</p>
            <ul className="list-disc pl-5">
              {state.broken.map((image, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: một câu có thể thiếu hai hình
                <li key={index}>
                  {t('attemptPrint.brokenAt', { name: image.name, no: image.no })}
                </li>
              ))}
            </ul>
            <Button className="w-fit" onClick={() => setRound((n) => n + 1)}>
              {t('attemptPrint.reload')}
            </Button>
          </div>
        )}
      </div>
      <PrintImagesContext.Provider value>
        <MediaSourceContext.Provider value={(id, side) => `${view.mediaBase}/${id}/${side}`}>
          <div className="overflow-x-auto pt-4 print:overflow-visible print:pt-0">
            {/* Đổi `key` khi "Tải lại": dựng lại tờ in để hình được tải lại. */}
            <div
              key={round}
              ref={root}
              className={`print-paper ${form.compact ? 'print-compact' : ''}`}
            >
              {view.people.map((person) => (
                <PrintedAttempt
                  key={person.userId}
                  view={view}
                  person={person}
                  show={form.show}
                  compact={form.compact}
                />
              ))}
            </div>
          </div>
        </MediaSourceContext.Provider>
      </PrintImagesContext.Provider>
    </div>
  );
}
