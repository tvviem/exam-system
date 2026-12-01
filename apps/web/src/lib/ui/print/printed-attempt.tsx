import type {
  AttemptPrintItem,
  AttemptPrintPerson,
  AttemptPrintView,
  ResultSheetShow,
  RichText,
} from '@exam/shared';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatDateTime } from '../../format';
import { hasRichText } from '../../take/one-mode';
import { RichTextView } from '../rich-text-view';

// Một người trên Bản in bài làm: đề đúng thứ tự và chữ cái đã thấy, lựa chọn của họ, kết luận và điểm. Không có Đáp án đúng.
// Mọi ý nghĩa đều có chữ, không chỉ dựa vào màu hay nền (máy in bỏ nền).

const LETTERS = 'ABCDEFGH';
const numberText = (value: number) => value.toLocaleString('vi-VN');

interface Choice {
  id: string;
  content: RichText;
}

interface Answer {
  optionId?: string;
  optionIds?: string[];
  answers?: Record<string, boolean>;
  text?: string;
}

/** Bản Gọn: số cột cho Phương án, theo Phương án dài nhất; có hình hay công thức riêng dòng thì một cột. */
function columnsOf(options: Choice[]): 1 | 2 | 4 {
  let longest = 0;
  for (const { content } of options) {
    let length = 0;
    for (const block of content.content) {
      if (block.type !== 'paragraph') return 1;
      for (const node of block.content ?? []) {
        if (node.type === 'text') length += node.text.length;
        else if (node.type === 'math') {
          if (node.attrs.display) return 1;
          length += node.attrs.latex.length / 2;
        }
      }
    }
    longest = Math.max(longest, length);
  }
  return longest <= 14 ? 4 : longest <= 36 ? 2 : 1;
}

export function PrintedAttempt({
  view,
  person,
  show,
  compact,
}: {
  view: AttemptPrintView;
  person: AttemptPrintPerson;
  show: ResultSheetShow;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const { summary } = person;
  const facts: [string, string][] = [
    ...(show.identity
      ? ([
          ['code', person.code ?? ''],
          ['class', person.classLabel ?? ''],
          ['variant', person.variant ?? ''],
        ] as [string, string][])
      : []),
    ...(show.submission
      ? ([
          ['submitted', formatDateTime(person.submittedAt)],
          [
            'attempt',
            person.attemptCount > 1
              ? t('attemptPrint.attemptValue', {
                  no: person.attemptNo,
                  count: person.attemptCount,
                })
              : '',
          ],
        ] as [string, string][])
      : []),
  ];
  const running = [person.fullName, show.identity ? person.code : null].filter(Boolean).join(' · ');

  return (
    <section data-print-sheet className="print-sheet" aria-label={person.fullName}>
      {/* Bảng một ô: Chrome và Edge lặp lại đầu bảng ở mỗi trang giấy, nên trang nào cũng biết của ai. */}
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            <td className="border-b border-black pb-1 text-right text-[0.75rem]">{running}</td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="pt-3 align-top">
              <header className="flex flex-col gap-1">
                {show.unit && (
                  <p>
                    <strong className="uppercase">{view.school}</strong>
                    {view.unit && <span className="block">{view.unit}</span>}
                  </p>
                )}
                <h2 className="text-center text-xl font-bold uppercase">
                  {t('attemptPrint.title')}
                </h2>
                <p className="text-center">{view.sessionTitle}</p>
                <p className="mt-1 font-semibold">
                  {t('attemptPrint.name')}: {person.fullName}
                </p>
                {facts
                  .filter(([, value]) => value)
                  .map(([name, value]) => (
                    <p key={name}>
                      {t(`attemptPrint.${name}`)}: {value}
                    </p>
                  ))}
                <p className="mt-1 text-lg font-bold">
                  {t('attemptPrint.score', {
                    score: numberText(summary.finalScore),
                    max: numberText(summary.maxScore),
                  })}
                </p>
                <p>{t('attemptPrint.scaled', { score: numberText(summary.scaledScore) })}</p>
                {show.penalty && person.penalties.length > 0 && (
                  <>
                    <p>{t('attemptPrint.raw', { score: numberText(summary.rawScore) })}</p>
                    {person.penalties.map((penalty) => (
                      <p key={penalty.id}>
                        {penalty.type === 'void'
                          ? t('attemptPrint.penaltyVoid', { reason: penalty.reason })
                          : t('attemptPrint.penaltyPercent', {
                              percent: penalty.percent,
                              reason: penalty.reason,
                            })}
                      </p>
                    ))}
                  </>
                )}
                {summary.voided && <p className="font-bold">{t('attemptPrint.voided')}</p>}
                {person.resolvedAppeals > 0 && (
                  <p>{t('attemptPrint.appeals', { count: person.resolvedAppeals })}</p>
                )}
                {!view.finalized && <p>{t('attemptPrint.notFinal')}</p>}
                <p className="text-[0.75rem]">
                  {t('attemptPrint.exportedAt', { time: formatDateTime(view.exportedAt) })}
                </p>
              </header>

              <div className="font-serif">
                {hasRichText(person.instructions as RichText) && (
                  <div className="mt-3 border-y border-neutral-400 py-2">
                    <RichTextView doc={person.instructions as RichText} />
                  </div>
                )}
                {person.sections.map((section) => (
                  <section key={section.id} className="mt-4 flex flex-col gap-3">
                    {section.title && (
                      <h3 className="break-after-avoid font-sans text-base font-bold">
                        {section.title}
                      </h3>
                    )}
                    {hasRichText(section.instructions as RichText) && (
                      <div className="italic">
                        <RichTextView doc={section.instructions as RichText} />
                      </div>
                    )}
                    {section.items.map((item) => (
                      <Item
                        key={item.itemId}
                        item={item}
                        name={person.fullName}
                        show={show}
                        compact={compact}
                      />
                    ))}
                  </section>
                ))}
              </div>

              {(show.candidateSignature || show.examinerSignature) && (
                <div className="mt-8 grid min-h-[28mm] break-inside-avoid grid-cols-2 text-center">
                  {(
                    [
                      ['candidate', show.candidateSignature],
                      ['examiner', show.examinerSignature],
                    ] as const
                  ).map(([who, visible]) => (
                    <p key={who} className={visible ? '' : 'invisible'}>
                      <strong>{t(`attemptPrint.${who}`)}</strong>
                      <span className="block text-[0.85em]">{t('attemptPrint.sign')}</span>
                    </p>
                  ))}
                </div>
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function Item({
  item,
  name,
  show,
  compact,
}: {
  item: AttemptPrintItem;
  name: string;
  show: ResultSheetShow;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const payload = item.payload as { options?: Choice[]; statements?: Choice[] };
  const answer = (item.answer ?? null) as Answer | null;
  const chosen = new Set(answer?.optionIds ?? (answer?.optionId ? [answer.optionId] : []));
  const columns = compact && payload.options ? columnsOf(payload.options) : 1;
  return (
    <article data-print-item data-person={name} data-no={item.no} className="print-item">
      <h4 className="break-after-avoid font-sans font-bold">
        {t('take.question', { no: item.no })}
        <span className="ml-2 font-normal">{t('take.points', { count: item.points })}</span>
      </h4>
      <RichTextView doc={item.stem as RichText} />

      {payload.options && (
        <ul
          className={`mt-1 grid gap-1 ${columns === 4 ? 'grid-cols-4' : columns === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}
        >
          {payload.options.map((option, index) => {
            const mine = show.chosen && chosen.has(option.id);
            return (
              <li
                key={option.id}
                data-chosen={mine}
                className={`flex min-w-0 break-inside-avoid items-start gap-2 rounded border-2 px-2 py-0.5 ${mine ? 'border-black' : 'border-transparent'}`}
              >
                <span className="font-sans font-semibold">{LETTERS[index]}.</span>
                <RichTextView doc={option.content} className="min-w-0 flex-1" />
                {mine && <Mark />}
              </li>
            );
          })}
        </ul>
      )}

      {payload.statements && (
        <ul className="mt-1 flex flex-col gap-1">
          {payload.statements.map((statement, index) => {
            const said = answer?.answers?.[statement.id];
            return (
              <li key={statement.id} className="flex break-inside-avoid items-start gap-2 px-2">
                <span className="font-sans font-semibold">{String.fromCharCode(97 + index)})</span>
                <RichTextView doc={statement.content} className="min-w-0 flex-1" />
                {show.chosen && (
                  <span className="shrink-0 font-sans text-[0.85em] font-semibold">
                    {said === undefined
                      ? t('attemptPrint.blank')
                      : t('attemptPrint.chosenValue', {
                          value: said ? t('take.true') : t('take.false'),
                        })}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {item.type === 'essay' && show.essay && (
        <div className="mt-1 rounded border border-neutral-500 p-2">
          <p className="font-sans text-[0.85em] font-semibold">{t('attemptPrint.essay')}</p>
          <p className="whitespace-pre-wrap break-words">
            {answer?.text?.trim() || t('attemptPrint.blank')}
          </p>
        </div>
      )}
      {item.type === 'essay' && show.feedback && item.feedback && (
        <p className="mt-1 whitespace-pre-wrap break-words">
          {t('attemptPrint.feedback', { feedback: item.feedback })}
        </p>
      )}

      <p className="mt-1 font-sans text-[0.9em] font-semibold">
        {t('attemptPrint.verdict', {
          verdict:
            item.verdict === 'pending'
              ? t('attemptPrint.verdictPending')
              : t(`myResult.verdictShort.${item.verdict}`),
          score: item.score === null ? '—' : numberText(item.score),
          points: numberText(item.points),
        })}
      </p>
    </article>
  );
}

function Mark() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex shrink-0 items-center gap-1 font-sans text-[0.8em] font-bold">
      <Check aria-hidden className="size-4" />
      {t('attemptPrint.chosen')}
    </span>
  );
}
