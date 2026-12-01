import { RESULT_SHEET_PARTS, type ResultSheetShow, type ResultSheetsRequest } from '@exam/shared';
import { type ExportedPaper, postForFile } from './paper-export';

// Hộp "Xuất Phiếu kết quả" (docs/plan/xuat-bai-lam-thiet-ke.md mục 3): yêu cầu gửi api và nhớ lựa chọn trên thiết bị.

export interface SheetForm {
  file: ResultSheetsRequest['file'];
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

const allShown = () =>
  Object.fromEntries(RESULT_SHEET_PARTS.map((part) => [part, true])) as ResultSheetShow;

/** Lựa chọn lần trước; chưa có, hỏng hay kho bị chặn thì một PDF và bật mọi phần. */
export function loadSheetForm(storage: KeyValueStorage | null = browserStorage()): SheetForm {
  const form: SheetForm = { file: 'pdf', show: allShown() };
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null') as {
      file?: unknown;
      show?: Record<string, unknown>;
    } | null;
    if (saved?.file === 'zip') form.file = 'zip';
    for (const part of RESULT_SHEET_PARTS) {
      const value = saved?.show?.[part];
      if (typeof value === 'boolean') form.show[part] = value;
    }
  } catch {
    return { file: 'pdf', show: allShown() };
  }
  return form;
}

/** Nhớ loại tệp và các phần hiển thị (không nhớ Đơn vị và người đã chọn). */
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
