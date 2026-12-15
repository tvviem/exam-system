import { useTranslation } from 'react-i18next';
import { SCENE_IDS, type SceneId } from '../stage/stage-model';
import { SelectField } from '.';

/** Chọn Cảnh của ván (Q594): Bến đảo hợp mọi môn; bốn Cảnh còn lại gợi ý theo nhóm môn. */
export function SceneSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: SceneId;
  onChange: (scene: SceneId) => void;
}) {
  const { t } = useTranslation();
  return (
    <SelectField
      id={id}
      label={t('game.scene.label')}
      hint={t(`game.scene.hint.${value}`)}
      value={value}
      onChange={(event) => onChange(event.target.value as SceneId)}
    >
      {SCENE_IDS.map((scene) => (
        <option key={scene} value={scene}>
          {t(`game.scene.name.${scene}`)}
        </option>
      ))}
    </SelectField>
  );
}
