import { describe, expect, it } from 'vitest';
import type { StageView } from '../games';
import { stageInput, stagePhase } from './stage-input';
import { avatarOfSeat } from './stage-model';
import { TEAM_HUES } from './team-style';

const text = (t: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }],
});
const opt = (id: string) => ({ id, content: text(id) }) as never;

function view(patch: Partial<StageView> = {}): StageView {
  return {
    id: 'g',
    status: 'playing',
    code: '123456',
    roundSeconds: 20,
    fog: true,
    anonymous: false,
    scene: 'ben-dao',
    players: [
      { seat: 1, name: 'An', committed: true, option: null, team: null },
      { seat: 2, name: 'Bình', committed: false, option: null, team: null },
    ],
    teams: null,
    teamBoard: [],
    leaderboard: [],
    round: {
      ordinal: 2,
      total: 3,
      phase: 'thinking',
      deadline: '2026-12-15T08:00:20Z',
      serverNow: '2026-12-15T08:00:00Z',
      question: { stem: text('Câu?') as never, options: [opt('o1'), opt('o2'), opt('o3')] },
      committed: 1,
      counts: null,
      answer: null,
    },
    ...patch,
  };
}

describe('stagePhase', () => {
  it('sảnh khi chưa có Vòng, đã kết thúc khi hết ván, còn lại theo pha của Vòng', () => {
    expect(stagePhase(view({ status: 'lobby', round: null }))).toBe('lobby');
    expect(stagePhase(view({ status: 'ended' }))).toBe('ended');
    expect(stagePhase(view())).toBe('thinking');
  });
});

describe('stageInput', () => {
  it('Cảnh lấy từ ván, không cố định', () => {
    expect(stageInput(view({ scene: 'bang-mach' })).sceneId).toBe('bang-mach');
  });

  it('đổi mã Phương án sang vị trí; sương mù thì không ai có chỗ đứng, chỉ có cờ Chốt', () => {
    const input = stageInput(view(), 'ben-dao');
    expect(input).toMatchObject({
      options: 3,
      key: null,
      fog: true,
      showNames: true,
      roundIndex: 1,
    });
    expect(input.players.map((p) => [p.name, p.lean, p.committed])).toEqual([
      ['An', null, true],
      ['Bình', null, false],
    ]);
  });

  it('sau Hé lộ: chỗ của từng người và Phương án đúng là vị trí trong câu', () => {
    const input = stageInput(
      view({
        players: [
          { seat: 1, name: 'An', committed: true, option: 'o2', team: null },
          { seat: 2, name: 'Bình', committed: true, option: 'o3', team: null },
        ],
        round: {
          ...(view().round as NonNullable<StageView['round']>),
          phase: 'revealed',
          answer: 'o2',
        },
      }),
      'ben-dao',
    );
    expect(input.key).toBe(1);
    expect(input.players.map((p) => p.lean)).toEqual([1, 2]);
  });

  it('ẩn danh: không tên; nhân vật theo số thứ tự, ổn định giữa các lần gọi', () => {
    const a = stageInput(
      view({
        anonymous: true,
        players: [{ seat: 3, name: null, committed: false, option: null, team: null }],
      }),
      'ben-dao',
    );
    const b = stageInput(
      view({
        anonymous: true,
        players: [{ seat: 3, name: null, committed: false, option: null, team: null }],
      }),
      'ben-dao',
    );
    expect(a.showNames).toBe(false);
    expect(a.players[0]).toMatchObject({ id: 's3', name: '' });
    expect(a.players[0]?.avatar).toEqual(b.players[0]?.avatar);
  });
});

describe('stageInput: chế độ đội', () => {
  it('màu đội ghi đè màu nhân vật, kiểu phụ kiện vẫn theo chỗ ngồi; người chưa có đội giữ màu cũ', () => {
    const teamed = view({
      teams: 2,
      players: [
        { seat: 1, name: 'An', committed: true, option: null, team: 1 },
        { seat: 2, name: 'Bình', committed: false, option: null, team: 2 },
        { seat: 3, name: 'Cường', committed: false, option: null, team: null },
      ],
    });
    const [an, binh, cuong] = stageInput(teamed).players;
    expect(an?.avatar.hue).toBe(TEAM_HUES[0]);
    expect(binh?.avatar.hue).toBe(TEAM_HUES[1]);
    expect(an?.avatar.extra).toBe(avatarOfSeat(1).extra);
    expect(cuong?.avatar).toEqual(avatarOfSeat(3));
    // Ván cá nhân: không đổi gì.
    expect(stageInput(view()).players[0]?.avatar).toEqual(avatarOfSeat(1));
  });
});
