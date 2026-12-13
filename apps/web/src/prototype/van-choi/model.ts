/**
 * PROTOTYPE G0, Ván chơi tại lớp (docs/plan/van-choi-tai-lop-thiet-ke.md). Mã bỏ đi được, không vào main.
 * Câu hỏi bản thử trả lời: cảm giác của Ván chơi (Lựa chọn tạm trực tiếp, sương mù, Hé lộ có hoạt họa, các Cảnh theo nhóm
 * môn) và Canvas 2D có kéo được 300 nhân vật không. Kiểu dữ liệu và luật chung cho máy chủ giả (plugin Vite) lẫn trình duyệt.
 */
import type { RichText } from '@exam/shared';

// ---------- Cảnh theo nhóm môn ----------

export type SceneId = 'ben-dao' | 'tram-vu-tru' | 'bang-mach' | 'hai-trinh' | 'ga-tau';

export interface SceneInfo {
  id: SceneId;
  name: string;
  group: string;
  subjects: string;
  /** Câu mô tả Hé lộ ngắn, hiện khi chọn Cảnh. */
  reveal: string;
}

export const SCENES: SceneInfo[] = [
  {
    id: 'ben-dao',
    name: 'Bến đảo',
    group: 'Mặc định (mọi chủ đề)',
    subjects: 'Dùng cho mọi học phần, kể cả nhóm ngoài danh mục',
    reveal:
      'Đảo sai nứt đôi, rơi xuống hồ cá sấu (nổi trên phao, không ai bị cắn); đảo đúng bay lên dưới đèn rọi, pháo giấy',
  },
  {
    id: 'tram-vu-tru',
    name: 'Trạm vũ trụ',
    group: 'Khoa học tự nhiên',
    subjects: 'Toán, Vật lý, Hóa học, Sinh học, Khoa học môi trường',
    reveal:
      'Bệ sai sập, nhân vật nhảy dù xuống hồ chất nhờn của người ngoài hành tinh; tên lửa đúng rời bệ bay vút lên',
  },
  {
    id: 'bang-mach',
    name: 'Bảng mạch',
    group: 'Kỹ thuật và Công nghệ thông tin',
    subjects: 'Lập trình, Cấu trúc dữ liệu, Mạng máy tính, Điện, Cơ khí',
    reveal:
      'Chip sai chập điện, nhân vật tóc dựng, lọ lem, rơi vào Vùng lỗi đầy bọ; chip đúng sáng neon, tia dữ liệu bắn lên',
  },
  {
    id: 'hai-trinh',
    name: 'Hải trình',
    group: 'Khoa học xã hội và nhân văn',
    subjects: 'Lịch sử, Địa lý, Văn học, Triết học, Kinh tế, Luật, Giáo dục chính trị',
    reveal:
      'Thuyền sai vỡ đôi, nhân vật ôm thùng gỗ giữa bạch tuộc; thuyền đúng cưỡi sóng, cắm cờ, mưa tiền vàng',
  },
  {
    id: 'ga-tau',
    name: 'Ga tàu chữ',
    group: 'Ngoại ngữ',
    subjects: 'Tiếng Anh, Tiếng Trung, Tiếng Pháp, Tiếng Khmer và các ngoại ngữ khác',
    reveal:
      'Toa sai gãy đôi, nhân vật ngã xuống đầm bùn cùng bầy ếch; toa đúng sáng đèn, còi hơi, chữ cái bay tung',
  },
];

export const sceneOf = (id: SceneId) => SCENES.find((s) => s.id === id) ?? (SCENES[0] as SceneInfo);

// ---------- Câu hỏi mẫu ----------

const t = (text: string) => ({ type: 'text' as const, text });
const code = (text: string) => ({
  type: 'text' as const,
  text,
  marks: [{ type: 'code' as const }],
});
const m = (latex: string) => ({ type: 'math' as const, attrs: { latex, display: false } });
type Inline = ReturnType<typeof t> | ReturnType<typeof code> | ReturnType<typeof m>;
const doc = (...content: Inline[]): RichText => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});
const docCode = (lead: string, source: string): RichText => ({
  type: 'doc',
  content: [
    { type: 'paragraph', content: [t(lead)] },
    { type: 'codeBlock', content: [{ type: 'text', text: source }] },
  ],
});

/** Một Vòng của Ván chơi: Câu chọn một, hoặc một Mệnh đề của Chùm đúng/sai (hai phương án Đúng, Sai). */
export interface RoundQuestion {
  subject: string;
  kind: 'single' | 'statement';
  /** Phần dẫn chung của Chùm (chỉ với `statement`). */
  lead?: RichText;
  stem: RichText;
  options: RichText[];
  key: number;
}

export const QUESTION_SET: RoundQuestion[] = [
  {
    subject: 'Vật lý',
    kind: 'single',
    stem: doc(
      t('Một vật rơi tự do từ độ cao 20 m, lấy '),
      m('g = 10\\ \\text{m/s}^2'),
      t('. Tốc độ của vật khi chạm đất là'),
    ),
    options: [
      doc(m('10\\ \\text{m/s}')),
      doc(m('14{,}1\\ \\text{m/s}')),
      doc(m('20\\ \\text{m/s}')),
      doc(m('40\\ \\text{m/s}')),
    ],
    key: 2,
  },
  {
    subject: 'Hóa học',
    kind: 'single',
    stem: doc(t('Chất nào sau đây là axit mạnh?')),
    options: [
      doc(m('\\mathrm{CH_3COOH}')),
      doc(m('\\mathrm{H_2CO_3}')),
      doc(m('\\mathrm{HCl}')),
      doc(m('\\mathrm{H_2S}')),
    ],
    key: 2,
  },
  {
    subject: 'Toán',
    kind: 'single',
    stem: doc(t('Đạo hàm của '), m('f(x) = x^3 - 3x'), t(' tại '), m('x = 2'), t(' bằng')),
    options: [doc(m('3')), doc(m('6')), doc(m('9')), doc(m('12'))],
    key: 2,
  },
  {
    subject: 'Lập trình Python',
    kind: 'single',
    stem: docCode('Đoạn mã sau in ra gì?', 'x = [1, 2, 3]\ny = x\ny.append(4)\nprint(len(x))'),
    options: [
      doc(code('3')),
      doc(code('4')),
      doc(code('[1, 2, 3]')),
      doc(t('Lỗi '), code('NameError')),
    ],
    key: 1,
  },
  {
    subject: 'Lịch sử',
    kind: 'single',
    stem: doc(t('Chiến thắng Điện Biên Phủ kết thúc vào năm nào?')),
    options: [doc(t('1945')), doc(t('1954')), doc(t('1968')), doc(t('1975'))],
    key: 1,
  },
  {
    subject: 'Tiếng Anh',
    kind: 'single',
    stem: doc(t('Choose the correct word: "She has lived here '), code('___'), t(' 2019."')),
    options: [doc(t('for')), doc(t('since')), doc(t('during')), doc(t('from'))],
    key: 1,
  },
  {
    subject: 'Sinh học',
    kind: 'statement',
    lead: doc(t('Về quá trình quang hợp ở thực vật:')),
    stem: doc(t('Quang hợp giải phóng khí '), m('\\mathrm{O_2}'), t(' và tạo ra chất hữu cơ.')),
    options: [doc(t('Đúng')), doc(t('Sai'))],
    key: 0,
  },
  {
    subject: 'Sinh học',
    kind: 'statement',
    lead: doc(t('Về quá trình quang hợp ở thực vật:')),
    stem: doc(t('Pha tối của quang hợp chỉ diễn ra vào ban đêm.')),
    options: [doc(t('Đúng')), doc(t('Sai'))],
    key: 1,
  },
];

// ---------- Ván chơi ----------

export interface Settings {
  sceneId: SceneId;
  seconds: number;
  fog: boolean;
  nameMode: 'ten-goi' | 'an-danh';
  leaderboard: 'tat' | 'top5' | 'day-du';
}

export const DEFAULT_SETTINGS: Settings = {
  sceneId: 'ben-dao',
  seconds: 20,
  fog: true,
  nameMode: 'ten-goi',
  leaderboard: 'top5',
};

export interface Avatar {
  hue: number;
  /** Kiểu phụ kiện: 0 không, 1 mũ, 2 nơ, 3 kính. */
  extra: 0 | 1 | 2 | 3;
}

export type Phase = 'lobby' | 'thinking' | 'closed' | 'revealed' | 'ended';

/** Người chơi như Bảng điều khiển thấy (tên thật đầy đủ). */
export interface HostPlayer {
  id: string;
  fullName: string;
  shortName: string;
  avatar: Avatar;
  bot: boolean;
  online: boolean;
  score: number;
  streak: number;
  correct: number;
  /** Lựa chọn tạm hiện tại của vòng (null = chưa chạm). */
  lean: number | null;
  committed: boolean;
  /** Đường đi trong vòng: [phương án, mili giây từ lúc mở vòng]. */
  path: [number, number][];
  /** Kết quả vòng vừa Hé lộ. */
  last: { correct: boolean; gained: number } | null;
}

export interface RoundStats {
  index: number;
  subject: string;
  correctRate: number;
  avgSwitches: number;
  medianCommitMs: number | null;
  /** Tỷ lệ người từng chạm phương án đúng nhưng chốt phương án sai. */
  rightToWrong: number;
  /** Số người chốt mỗi phương án. */
  counts: number[];
  key: number;
}

/** Ảnh trạng thái đầy đủ cho Bảng điều khiển (có đáp án, tên thật, Lựa chọn tạm). */
export interface HostState {
  code: string;
  urls: string[];
  /** Máy chủ chạy trong WSL mạng NAT: điện thoại cần cổng chuyển tiếp trên Windows (xem mo-cong-wsl.ps1). */
  wsl: boolean;
  settings: Settings;
  phase: Phase;
  roundIndex: number;
  totalRounds: number;
  question: RoundQuestion | null;
  deadline: number | null;
  serverNow: number;
  players: HostPlayer[];
  history: RoundStats[];
}

/** Trạng thái cho Màn chiếu: không có tên thật, Lựa chọn tạm bị che khi sương mù, đáp án chỉ có sau Hé lộ. */
export interface StageState extends Omit<HostState, 'players' | 'question' | 'urls'> {
  question: (Omit<RoundQuestion, 'key'> & { key: number | null }) | null;
  players: Array<
    Pick<HostPlayer, 'id' | 'avatar' | 'score' | 'committed' | 'last' | 'online'> & {
      name: string;
      lean: number | null;
    }
  >;
  urls: string[];
}

/** Trạng thái riêng cho điện thoại của một Người chơi: không có ai khác, không có đáp án trước Hé lộ. */
export interface PlayerState {
  code: string;
  sceneId: SceneId;
  seconds: number;
  /** Sương mù đang bật (để điện thoại chờ đúng nhịp Hé lộ của Màn chiếu). */
  fog: boolean;
  phase: Phase;
  roundIndex: number;
  totalRounds: number;
  question: (Omit<RoundQuestion, 'key'> & { key: number | null }) | null;
  deadline: number | null;
  serverNow: number;
  me:
    | (Pick<
        HostPlayer,
        | 'id'
        | 'fullName'
        | 'avatar'
        | 'score'
        | 'streak'
        | 'correct'
        | 'lean'
        | 'committed'
        | 'last'
      > & {
        /** Hệ thống chốt thay khi hết giờ (hoặc Hé lộ sớm) bằng Lựa chọn tạm đang có; người chơi chưa bấm Chốt. */
        autoCommitted: boolean;
      })
    | null;
  rank: number | null;
  /** Số bậc tăng (dương) hoặc giảm (âm) sau lần Hé lộ gần nhất. */
  rankDelta: number;
  playerCount: number;
  committedCount: number;
  leaderboard: Settings['leaderboard'];
  top: Array<{ name: string; score: number; avatar: Avatar }>;
  summary: PlayerSummary | null;
}

export interface PlayerSummary {
  correct: number;
  total: number;
  score: number;
  rank: number;
  badges: { name: string; why: string }[];
  bestMoment: string | null;
  classRates: { subject: string; rate: number; mine: boolean | null }[];
}

// ---------- Điểm ----------

/** Đúng 1.000 điểm, thưởng nhanh tối đa 300 (giảm tuyến tính theo thời gian), chuỗi đúng tối đa 200 (50 mỗi câu). */
export function roundPoints(
  correct: boolean,
  commitMs: number,
  totalMs: number,
  streakBefore: number,
): number {
  if (!correct) return 0;
  const speed = Math.round(300 * Math.max(0, 1 - commitMs / totalMs));
  const streak = Math.min(200, 50 * streakBefore);
  return 1000 + speed + streak;
}

export const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/** Tên gọi: chữ cuối của họ tên (tiếng Việt gọi bằng tên). */
export function shortNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[parts.length - 1] ?? fullName;
}
