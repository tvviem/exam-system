import { useTranslation } from 'react-i18next';
import { type GameStatement, statementLetter } from '../games';
import { RichTextView } from './rich-text-view';

/**
 * Mệnh đề của Vòng khi câu là Câu chùm đúng/sai (G4c): khung nổi dưới Phần dẫn, vì Mệnh đề là điều Người chơi phải nhận định
 * Đúng hay Sai. Dùng cho điện thoại, Bảng điều khiển và Màn chiếu (`large`). Nhãn "Mệnh đề a" luôn bằng chữ, không chỉ dựa
 * vào màu khung.
 */
export function StatementBlock({
  statement,
  large = false,
}: {
  statement: GameStatement;
  large?: boolean;
}) {
  const { t } = useTranslation();
  const label = t('game.statement', { letter: statementLetter(statement.index) });
  return (
    <section
      aria-label={label}
      className="rounded-xl border-2 border-primary bg-primary-soft px-4 py-3 text-fg"
    >
      <p className={`mb-1 font-semibold text-on-primary-soft ${large ? 'text-lg' : 'text-sm'}`}>
        {label}
      </p>
      <RichTextView
        doc={statement.content}
        className={large ? 'font-serif text-2xl leading-relaxed' : 'font-serif text-lg'}
      />
    </section>
  );
}
