import { useTranslation } from 'react-i18next';
import { teamHue } from '../stage/team-style';

/** Tên đội kèm chấm màu; màu chỉ để nhận nhanh, tên đội luôn có chữ (không dựa vào màu). */
export function TeamBadge({ team, className = '' }: { team: number; className?: string }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <span
        aria-hidden
        className="inline-block size-3 rounded-full"
        style={{ backgroundColor: `hsl(${teamHue(team)} 62% 48%)` }}
      />
      {t(`game.team.name_${team}`)}
    </span>
  );
}
