import { useCallback, useEffect, useState } from 'react';
import type { RevealCue } from './scene-renderer';
import { playCue, unlockAudio } from './stage-audio';

const SOUND_KEY = 'van-choi:sound';

/** Âm thanh Hé lộ: mặc định bật, nhớ lựa chọn; trình duyệt chỉ cho phát sau cú bấm/phím đầu tiên trên trang. */
export function useStageSound() {
  const [on, setOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off');
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  const toggle = () => {
    unlockAudio();
    setOn((value) => {
      localStorage.setItem(SOUND_KEY, value ? 'off' : 'on');
      return !value;
    });
  };
  const onCue = useCallback((cue: RevealCue) => on && playCue(cue), [on]);
  return { on, toggle, onCue };
}
