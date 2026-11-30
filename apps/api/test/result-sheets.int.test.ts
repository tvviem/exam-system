import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pdfPages } from '../src/modules/grading/pdf-reader.test-support';
import { createTestApp, type TestApp } from './support/app';
import { sql } from './support/db';
import { call, login } from './support/http';
import { openLiveSession } from './support/live-session';
import { resetState } from './support/reset';
import type { Taker } from './support/take';
import { DEFAULT_PASSWORD, seedUser } from './support/users';

// E1 (docs/plan/xuat-bai-lam-thiet-ke.md): Phiếu kết quả. Bộ đề của `fullExam`: chọn một (1), chọn nhiều, chùm đúng/sai, tự luận;
// mỗi câu 1 điểm, xáo Phương án. An làm gần đúng hết, Bình làm sai, Chi nộp trắng, Dũng không vào thi.

let t: TestApp;
let live: Awaited<ReturnType<typeof openLiveSession>>;
/** Chữ cái Người dự thi đã thấy lúc làm bài, tính từ đề họ nhận (nguồn đối chiếu độc lập với bản xuất). */
let seen: Record<string, { itemIds: Record<string, string>; options: Record<string, string[]> }>;

beforeAll(async () => {
  t = await createTestApp();
});
afterAll(async () => {
  await t.app.close();
});

const NAMES = { an: 'Trần Thị An', binh: 'Lê Văn Bình', chi: 'Phạm Ngọc Chi', dung: 'Đỗ Dũng' };

async function answer(name: 'an' | 'binh', values: Record<string, unknown>) {
  const taker = live.takers[name] as Taker;
  const id = live.attemptIds[name];
  const view = (await taker.call('GET', `/take/attempts/${id}`)).json();
  type Item = { type: string; itemId: string; payload: { options?: { id: string }[] } };
  const items = view.sections[0].items as Item[];
  seen[name] = {
    itemIds: Object.fromEntries(items.map((i) => [i.type, i.itemId])),
    options: Object.fromEntries(
      items.map((i) => [i.type, i.payload.options?.map((o) => o.id) ?? []]),
    ),
  };
  const saved = await taker.call('PUT', `/take/attempts/${id}/responses`, {
    items: Object.entries(values).map(([type, value]) => ({
      itemId: seen[name]?.itemIds[type],
      value,
      clientSeq: 1,
    })),
  });
  expect(saved.statusCode, saved.body).toBe(200);
}

const api = (method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown, who?: string) =>
  call(t.app, method, `/api${path}`, { cookie: who ?? live.examiner, body });
const base = () => `/sessions/${live.sessionId}`;
const sheets = (body: Record<string, unknown> = { file: 'pdf' }, who?: string) =>
  api('POST', `${base()}/results/sheets`, body, who);

async function release(appealPeriodDays = 0) {
  const res = await api('POST', `${base()}/release`, { appealPeriodDays });
  expect(res.statusCode, res.body).toBe(200);
}

const letter = (name: string, type: string, optionId: string) =>
  'ABCDEF'[seen[name]?.options[type]?.indexOf(optionId) ?? -1] as string;

beforeEach(async () => {
  await resetState();
  seen = {};
  live = await openLiveSession(t, ['an', 'binh', 'chi'], { shuffleOptions: true });
  for (const [username, fullName] of Object.entries(NAMES)) {
    await sql('update users set full_name = $1 where username = $2', [fullName, username]);
  }
  await answer('an', {
    single_choice: { optionId: 'o2' },
    multiple_choice: { optionIds: ['o3', 'o1'] },
    true_false_cluster: { answers: { s1: true, s2: true } },
    essay: { text: 'Giới hạn là một giá trị' },
  });
  await answer('binh', { single_choice: { optionId: 'o1' }, essay: { text: 'Chưa rõ' } });
  for (const name of ['an', 'binh', 'chi']) {
    await (live.takers[name] as Taker).call(
      'POST',
      `/take/attempts/${live.attemptIds[name]}/submit`,
    );
  }
  await t.queue.drain();
  t.clock.set(new Date('2026-11-02T10:30:00+07:00'));
  await api('GET', `${base()}/results`); // chấm bù
  for (const [name, score, feedback] of [
    ['an', 0.5, 'Khá tốt, thiếu điều kiện'],
    ['binh', 0, undefined],
  ] as const) {
    const graded = await api(
      'PUT',
      `${base()}/grading/attempts/${live.attemptIds[name]}/items/${seen[name]?.itemIds.essay}`,
      { score, feedback },
    );
    expect(graded.statusCode, graded.body).toBe(200);
  }
});

describe('Phiếu kết quả', () => {
  it('một PDF cả phòng: mỗi người có bài một trang, theo tên gọi, đúng lựa chọn đã thấy, kết luận và điểm', async () => {
    await release();
    const res = await sheets();
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="phieu-ket-qua-giua-ky-ca-1.pdf"',
    );
    const pages = pdfPages(res.rawPayload);
    expect(pages).toHaveLength(3);
    const [an, binh, chi] = pages as [string, string, string];
    for (const text of [
      'TRƯỜNG ĐẠI HỌC BẠC LIÊU',
      'PHIẾU KẾT QUẢ',
      'Giữa kỳ - ca 1',
      'Trần Thị An',
      'SV001',
      'Người dự thi',
      'Người ra đề',
      'Khá tốt, thiếu điều kiện',
      'Giới hạn là một giá trị',
    ]) {
      expect(an).toContain(text);
    }
    expect(binh).toContain('Lê Văn Bình');
    expect(chi).toContain('Phạm Ngọc Chi');
    expect(an).not.toContain('Lê Văn Bình');

    // Mỗi dòng của bảng: số câu, đã chọn, kết luận, điểm
    const result = (
      await (live.takers.an as Taker).call('GET', `/take/sessions/${live.sessionId}/result`)
    ).json();
    const noOf = (type: string) =>
      result.items.find((item: { type: string }) => item.type === type).no as number;
    const multiple = ['o1', 'o3'].map((id) => letter('an', 'multiple_choice', id)).sort();
    expect(an).toContain(
      `${noOf('single_choice')}\n${letter('an', 'single_choice', 'o2')}\nĐúng\n1/1`,
    );
    expect(an).toContain(`${noOf('multiple_choice')}\n${multiple.join(', ')}\nĐúng\n1/1`);
    expect(an).toContain(`${noOf('true_false_cluster')}\na:Đ b:Đ\n`);
    expect(an).toContain(`${noOf('essay')}\n6 từ\nMột phần\n0,5/1`);
    expect(binh).toContain(`\n${letter('binh', 'single_choice', 'o1')}\nSai\n0/1`);
    expect(chi).toContain('\n—\nBỏ trống\n0/1');
    const score = result.summary.finalScore.toLocaleString('vi-VN');
    expect(an).toContain(`Điểm: ${score}/4`);
    expect(an).toContain(
      `Điểm quy đổi (thang 10): ${result.summary.scaledScore.toLocaleString('vi-VN')}`,
    );

    // Không nội dung câu, không Đáp án đúng, không Hướng dẫn chấm
    const all = pages.join('\n');
    for (const secret of ['Chọn các số nguyên tố', 'Xét hàm số', 'ε-δ', 'Nêu đủ']) {
      expect(all).not.toContain(secret);
    }
    expect(all).not.toContain('chưa Chốt');
  });

  it('còn hạn Phúc khảo thì ghi rõ kết quả tại thời điểm xuất, chưa Chốt (Q562)', async () => {
    await release(3);
    const [an] = pdfPages((await sheets()).rawPayload);
    expect(an).toContain('Kết quả tại thời điểm xuất, chưa Chốt');
  });

  it('tắt các phần thì không còn trên Phiếu; họ tên, kết luận và điểm vẫn còn; đơn vị sửa được', async () => {
    await release();
    const off = Object.fromEntries(
      [
        'unit',
        'identity',
        'submission',
        'chosen',
        'essay',
        'feedback',
        'penalty',
        'candidateSignature',
        'examinerSignature',
      ].map((part) => [part, false]),
    );
    const [an] = pdfPages((await sheets({ file: 'pdf', show: off })).rawPayload);
    for (const text of ['Trần Thị An', 'Đúng', 'Một phần', 'Điểm: ']) expect(an).toContain(text);
    for (const text of [
      'TRƯỜNG',
      'SV001',
      'Đã chọn',
      '6 từ',
      'Giới hạn là một giá trị',
      'Khá tốt',
      'Nộp lúc',
      'Người dự thi',
      'Người ra đề',
    ]) {
      expect(an).not.toContain(text);
    }
    const custom = pdfPages(
      (await sheets({ file: 'pdf', unit: 'Khoa Công nghệ thông tin' })).rawPayload,
    );
    expect(custom[0]).toContain('Khoa Công nghệ thông tin');
  });

  it('chọn từng người: chỉ người được chọn; người không có bài thì bỏ qua; không ai có bài thì báo', async () => {
    await release();
    const one = await sheets({ file: 'pdf', userIds: [live.userIds.binh, live.userIds.dung] });
    const pages = pdfPages(one.rawPayload);
    expect(pages).toHaveLength(1);
    expect(pages[0]).toContain('Lê Văn Bình');
    const none = await sheets({ file: 'pdf', userIds: [live.userIds.dung] });
    expect([none.statusCode, none.json().reason]).toEqual([409, 'NO_RESULTS']);
  });

  it('zip: mỗi người một PDF và Excel liệt kê cả Danh sách dự thi', async () => {
    await release();
    const res = await sheets({ file: 'zip' });
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="phieu-ket-qua-giua-ky-ca-1.zip"',
    );
    const zip = await JSZip.loadAsync(res.rawPayload);
    expect(Object.keys(zip.files).sort()).toEqual([
      'SV001-tran-thi-an.pdf',
      'SV002-le-van-binh.pdf',
      'SV003-pham-ngoc-chi.pdf',
      'danh-sach.xlsx',
    ]);
    const an = await zip.file('SV001-tran-thi-an.pdf')?.async('nodebuffer');
    expect(pdfPages(an as Buffer).join('\n')).toContain('Trần Thị An');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await zip.file('danh-sach.xlsx')?.async('arraybuffer')) as ArrayBuffer);
    const rows: unknown[][] = [];
    book.worksheets[0]?.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    expect(rows[0]).toEqual(['Mã định danh', 'Họ và tên', 'Lớp', 'Điểm', 'Tên tệp', 'Ghi chú']);
    expect(rows).toHaveLength(5);
    expect(rows.find((row) => row[0] === 'SV004')).toEqual([
      'SV004',
      'Đỗ Dũng',
      '',
      '',
      '',
      'Không làm bài',
    ]);
    expect(rows.find((row) => row[0] === 'SV001')?.[4]).toBe('SV001-tran-thi-an.pdf');
  });

  it('chỉ chủ Phiên thi, sau Công bố; mỗi lần xuất ghi Nhật ký thao tác', async () => {
    const early = await sheets();
    expect([early.statusCode, early.json().reason]).toEqual([409, 'NOT_RELEASED']);

    await seedUser({ username: 'qt', isAdmin: true, roleTags: ['examiner'] });
    const adminCookie = (await login(t.app, 'qt', DEFAULT_PASSWORD)).cookie as string;
    const gv2 = (await sql<{ id: string }>(`select id from users where username = 'gv2'`))[0]?.id;
    const delegated = await api('PUT', `${base()}/grading-delegate`, { userId: gv2 });
    expect(delegated.statusCode, delegated.body).toBe(200);
    await release();

    expect((await sheets({ file: 'pdf' }, live.other)).statusCode).toBe(404); // được Ủy quyền chấm
    expect((await sheets({ file: 'pdf' }, adminCookie)).statusCode).toBe(404);
    expect((await sheets({ file: 'pdf' }, (live.takers.an as Taker).cookie)).statusCode).toBe(403);
    expect((await sheets({ file: 'docx' })).statusCode).toBe(400);

    expect((await sheets({ file: 'zip' })).statusCode).toBe(200);
    const logs = await sql<{ action: string; entity_id: string; after: unknown }>(
      `select action, entity_id, after from audit_logs where action like 'session.export%'`,
    );
    expect(logs).toEqual([
      {
        action: 'session.export_result_sheets',
        entity_id: live.sessionId,
        after: { people: 3, file: 'zip' },
      },
    ]);
  });
});
