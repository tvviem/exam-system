import {
  type AttemptPrintsRequest,
  type AttemptPrintView,
  RESULT_SHEET_PARTS,
  type ResultSheetShow,
  type ResultSheetsRequest,
} from '@exam/shared';
import { apiFetch } from './api';
import { type ExportedPaper, postForFile } from './paper-export';

// Hộp "Xuất bài làm" (docs/plan/xuat-bai-lam-thiet-ke.md mục 3): yêu cầu gửi api và nhớ lựa chọn trên thiết bị.

export interface SheetForm {
  /** Phiếu kết quả (máy chủ dựng tệp) hay Bản in bài làm (in trên trình duyệt). */
  kind: 'sheet' | 'print';
  file: ResultSheetsRequest['file'];
  /** Bản in: Phương án ngắn xếp nhiều cột, hình nhỏ hơn. */
  compact: boolean;
  show: ResultSheetShow;
}

const KEY = 'exam:result-sheets';
type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

const browserStorage = (): KeyValueStorage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const defaults = (): SheetForm => ({
  kind: 'sheet',
  file: 'pdf',
  compact: false,
  show: Object.fromEntries(RESULT_SHEET_PARTS.map((part) => [part, true])) as ResultSheetShow,
});

/** Lựa chọn lần trước; chưa có, hỏng hay kho bị chặn thì Phiếu một PDF và bật mọi phần. */
export function loadSheetForm(storage: KeyValueStorage | null = browserStorage()): SheetForm {
  const form = defaults();
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null') as {
      kind?: unknown;
      file?: unknown;
      compact?: unknown;
      show?: Record<string, unknown>;
    } | null;
    if (saved?.kind === 'print') form.kind = 'print';
    if (saved?.file === 'zip') form.file = 'zip';
    form.compact = saved?.compact === true;
    for (const part of RESULT_SHEET_PARTS) {
      const value = saved?.show?.[part];
      if (typeof value === 'boolean') form.show[part] = value;
    }
  } catch {
    return defaults();
  }
  return form;
}

/** Nhớ loại, tệp và các phần hiển thị (không nhớ Đơn vị và người đã chọn). */
export function saveSheetForm(
  form: SheetForm,
  storage: KeyValueStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(KEY, JSON.stringify(form));
  } catch {
    // Kho bị chặn: bỏ qua, hộp thoại vẫn dùng được.
  }
}

export const requestResultSheets = (
  sessionId: string,
  body: ResultSheetsRequest,
): Promise<ExportedPaper> =>
  postForFile(`/api/sessions/${sessionId}/results/sheets`, body, `phieu-ket-qua.${body.file}`);

export const requestAttemptPrints = (sessionId: string, body: AttemptPrintsRequest) =>
  apiFetch<AttemptPrintView>(`/sessions/${sessionId}/results/attempt-prints`, {
    method: 'POST',
    body,
  });
