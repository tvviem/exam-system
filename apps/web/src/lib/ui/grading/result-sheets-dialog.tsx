import { RESULT_SHEET_PARTS } from '@exam/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronRight, Download } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../errors';
import { saveBlob } from '../../paper-export';
import {
  loadSheetForm,
  requestResultSheets,
  type SheetForm,
  saveSheetForm,
} from '../../result-sheets';
import { Button, Dialog, ErrorMessage, PrimaryButton, TextField } from '..';
import { useToast } from '../toast';

const choiceClass =
  'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-1 text-sm hover:bg-primary-soft pointer-fine:min-h-9 has-disabled:cursor-not-allowed has-disabled:opacity-60';

function Choices({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {children}
    </fieldset>
  );
}

/** Mở khi cần (gỡ khi đóng), nên mỗi lần mở lấy lại lựa chọn đã nhớ và danh sách người đang chọn. */
export function ResultSheetsDialog({
  sessionId,
  withResult,
  withoutResult,
  selected,
  onClose,
}: {
  sessionId: string;
  /** Số người trong phòng có bài đã nộp và không có. */
  withResult: number;
  withoutResult: number;
  /** Những người đang được chọn trong bảng. */
  selected: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [form, setForm] = useState<SheetForm>(() => loadSheetForm());
  const [onlySelected, setOnlySelected] = useState(selected.length > 0);
  const [unit, setUnit] = useState('');
  const hidden = RESULT_SHEET_PARTS.filter((part) => !form.show[part]).length;
  const download = useMutation({
    mutationFn: () =>
      requestResultSheets(sessionId, {
        ...form,
        ...(onlySelected ? { userIds: selected } : {}),
        ...(unit.trim() ? { unit: unit.trim() } : {}),
      }),
    onSuccess: ({ blob, filename }) => {
      saveSheetForm(form);
      saveBlob(blob, filename);
      toast(t('grading.sheets.done', { filename }));
      onClose();
    },
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('grading.sheets.title')}
      dismissible={!download.isPending}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          download.mutate();
        }}
      >
        <p className="text-sm text-fg-muted">{t('grading.sheets.intro')}</p>
        <Choices legend={t('grading.sheets.people')}>
          <label className={choiceClass}>
            <input
              type="radio"
              name="sheet-people"
              className="size-5"
              checked={!onlySelected}
              onChange={() => setOnlySelected(false)}
            />
            {t('grading.sheets.everyone', { with: withResult, without: withoutResult })}
          </label>
          <label className={choiceClass}>
            <input
              type="radio"
              name="sheet-people"
              className="size-5"
              disabled={selected.length === 0}
              checked={onlySelected}
              onChange={() => setOnlySelected(true)}
            />
            {t('grading.sheets.selected', { count: selected.length })}
          </label>
        </Choices>
        <Choices legend={t('grading.sheets.file')}>
          {(['pdf', 'zip'] as const).map((file) => (
            <label key={file} className={choiceClass}>
              <input
                type="radio"
                name="sheet-file"
                className="size-5"
                checked={form.file === file}
                onChange={() => setForm((current) => ({ ...current, file }))}
              />
              {t(`grading.sheets.${file}`)}
            </label>
          ))}
        </Choices>
        <TextField
          id="sheet-unit"
          label={t('grading.sheets.unit')}
          hint={t('grading.sheets.unitHint')}
          maxLength={200}
          value={unit}
          onChange={(event) => setUnit(event.target.value)}
        />
        <details className="group">
          <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-medium hover:bg-primary-soft pointer-fine:min-h-9 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden
              className="size-4 motion-safe:transition-transform group-open:rotate-90"
            />
            {hidden === 0
              ? t('grading.sheets.partsAll')
              : t('grading.sheets.partsOff', { count: hidden })}
          </summary>
          <fieldset className="flex flex-col pt-1">
            <legend className="sr-only">{t('grading.sheets.parts')}</legend>
            <p className="pb-1 text-sm text-fg-muted">{t('grading.sheets.always')}</p>
            {RESULT_SHEET_PARTS.map((part) => (
              <label key={part} className={choiceClass}>
                <input
                  type="checkbox"
                  className="size-5"
                  checked={form.show[part]}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      show: { ...current.show, [part]: event.target.checked },
                    }))
                  }
                />
                {t(`grading.sheets.part.${part}`)}
              </label>
            ))}
          </fieldset>
        </details>
        {download.isError && <ErrorMessage>{errorMessage(t, download.error)}</ErrorMessage>}
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <PrimaryButton type="submit" loading={download.isPending}>
            <Download aria-hidden className="size-5" />
            {t(download.isPending ? 'grading.sheets.building' : 'grading.sheets.download')}
          </PrimaryButton>
          <Button onClick={onClose} disabled={download.isPending}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
