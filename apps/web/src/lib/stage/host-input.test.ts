import { describe, expect, it } from 'vitest';
import type { HostView } from '../games';
import { hostStageInput } from './host-input';
import { avatarOfSeat } from './stage-model';
import { TEAM_HUES } from './team-style';

const text = { type: 'doc', content: [{ type: 'paragraph' }] } as never;
const opt = (id: string) => ({ id, content: text });

function view(
  patch: Partial<NonNullable<HostView['round']>> = {},
  status: HostView['status'] = 'playing',
): HostView {
  return {
    id: 'g',
    examId: 'e',
    status,
    code: '123456',
    roundSeconds: 20,
    fog: true,
    anonymous: false,
    scene: 'ben-dao',
    leaderboard: [],
    locked: false,
    lockOnStart: true,
    teams: null,
    teamBoard: [],
    players: [
      {
        userId: 'u1',
        name: 'Nguyễn Văn An',
        team: null,
        joinedAt: '2026-12-18T08:00:00.000Z',
        late: false,
      },
      {
        userId: 'u2',
        name: 'Trần Thị Bình',
        team: null,
        joinedAt: '2026-12-18T08:00:00.000Z',
        late: false,
      },
    ],
    round: {
      ordinal: 1,
      total: 2,
      phase: 'thinking',
      deadline: '',
      serverNow: '',
      question: {
        questionId: 'q',
        stem: text,
        options: [opt('o1'), opt('o2')],
        key: 'o2',
        explanation: null,
        statement: null,
      },
      counts: {},
      committed: 0,
      waiting: [],
      choices: [
        { userId: 'u1', option: 'o1', committed: false },
        { userId: 'u2', option: null, committed: false },
      ],
      ...patch,
    },
  };
}

describe('hostStageInput', () => {
  it('Cảnh lấy từ ván', () => {
    expect(hostStageInput({ ...view(), scene: 'ga-tau' }).sceneId).toBe('ga-tau');
  });

  it('thấy Lựa chọn tạm của mọi người, tên đầy đủ; chưa Hé lộ thì chưa đánh dấu Đáp án đúng', () => {
    const input = hostStageInput(view(), 'ben-dao');
    expect(input).toMatchObject({ fog: false, showNames: true, key: null, phase: 'thinking' });
    expect(input.players.map((p) => [p.name, p.lean])).toEqual([
      ['Nguyễn Văn An', 0],
      ['Trần Thị Bình', null],
    ]);
  });

  it('sau Hé lộ: Đáp án đúng là vị trí trong câu; nhân vật giống Màn chiếu theo số thứ tự vào ván', () => {
    const input = hostStageInput(view({ phase: 'revealed' }), 'ben-dao');
    expect(input.key).toBe(1);
    expect(input.players.map((p) => p.id)).toEqual(['s1', 's2']);
  });

  it('chưa có Vòng thì là sảnh, hết ván thì kết thúc', () => {
    expect(hostStageInput({ ...view(), round: null }, 'ben-dao').phase).toBe('lobby');
    expect(hostStageInput(view({}, 'ended'), 'ben-dao').phase).toBe('ended');
  });
});

describe('hostStageInput: chế độ đội', () => {
  it('màu nhân vật theo đội', () => {
    const base = view();
    const teamed: HostView = {
      ...base,
      teams: 2,
      players: [
        {
          userId: 'u1',
          name: 'Nguyễn Văn An',
          team: 2,
          joinedAt: '2026-12-18T08:00:00.000Z',
          late: false,
        },
        {
          userId: 'u2',
          name: 'Trần Thị Bình',
          team: null,
          joinedAt: '2026-12-18T08:00:00.000Z',
          late: false,
        },
      ],
    };
    const [an, binh] = hostStageInput(teamed).players;
    expect(an?.avatar.hue).toBe(TEAM_HUES[1]);
    expect(binh?.avatar).toEqual(avatarOfSeat(2));
  });
});
