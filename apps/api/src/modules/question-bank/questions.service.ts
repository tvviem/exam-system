import {
  normalizeForSearch,
  plainTextOf,
  type QuestionInput,
  TAGS_MAX,
  type TagMatch,
  tagGroups,
} from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  sql,
} from 'drizzle-orm';
import { ANSWER_EXPOSURE, type AnswerExposure } from '../../common/answer-exposure';
import { ApiError } from '../../common/api-error';
import { EXAM_USAGE, type ExamRef, type ExamUsage } from '../../common/exam-usage';
import { countUpTo, type Page, paginateCapped } from '../../common/pagination';
import { type Database, DB } from '../../db/db.module';
import { IllustrationsService } from './illustrations/illustrations.service';
import { assertLatexValid } from './latex';
import { questions, topics } from './question-bank.schema';
import { questionColumnsOf } from './question-columns';
import { TopicsService } from './topics.service';

export interface QuestionFilter {
  topicId?: string;
  type?: QuestionInput['type'];
  /** Tag đã chuẩn hóa; cách ghép theo `tagMatch` (docs/plan/loc-nhieu-tag-thiet-ke.md mục 2). */
  tags?: string[];
  tagMatch?: TagMatch;
  q?: string;
  /** Mặc định ẩn câu đã Lưu trữ; `true` chỉ hiện câu đã Lưu trữ (Q174). */
  archived?: boolean;
}

const PREVIEW_CHARS = 160;
/** Số tag nhiều nhất trong danh sách tag (nhiều câu nhất được giữ). */
const TAG_LIST_MAX = 500;
const textArray = (values: string[]) =>
  sql`ARRAY[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )}]::text[]`;

/** `INVALID_STATE` nêu các Bộ đề nháp đang giữ Câu hỏi (Q166). */
const questionInExam = (exams: ExamRef[]) =>
  new ApiError('INVALID_STATE', {
    reason: 'QUESTION_IN_EXAM',
    exams: [...new Map(exams.map((exam) => [exam.id, exam])).values()],
  });

/** Câu có trong Bộ đề đã Phát hành hoặc Lưu trữ: chỉ Lưu trữ được (Q174). */
const questionInPublishedExam = (publishedCount: number) =>
  new ApiError('INVALID_STATE', { reason: 'QUESTION_IN_PUBLISHED_EXAM', publishedCount });

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Điều kiện "câu của người này khớp bộ lọc": danh sách và Chọn ngẫu nhiên dùng chung nên không lệch nghĩa. */
function matching(ownerId: string, filter: QuestionFilter) {
  const q = filter.q ? normalizeForSearch(filter.q) : '';
  return and(
    eq(questions.ownerId, ownerId),
    filter.topicId ? eq(questions.topicId, filter.topicId) : undefined,
    filter.type ? eq(questions.type, filter.type) : undefined,
    // Mỗi nhóm cần ít nhất một tag của nó (`&&`, đi cùng chỉ mục GIN).
    ...tagGroups(filter.tags ?? [], filter.tagMatch ?? 'all').map(
      (group) => sql`${questions.tags} && ${textArray(group)}`,
    ),
    q ? sql`${questions.searchText} LIKE ${`%${escapeLike(q)}%`}` : undefined,
    filter.archived ? isNotNull(questions.archivedAt) : isNull(questions.archivedAt),
  );
}

/** Cột của phần tóm tắt một Câu hỏi: đủ để vẽ dòng trong danh sách và trong Bộ đề. */
const summaryColumns = {
  id: questions.id,
  topicId: questions.topicId,
  topicName: topics.name,
  type: questions.type,
  stem: questions.stem,
  defaultPoints: questions.defaultPoints,
  tags: questions.tags,
};

function toSummary<T extends { stem: QuestionInput['stem']; defaultPoints: string }>(row: T) {
  const { stem, defaultPoints, ...rest } = row;
  return {
    ...rest,
    defaultPoints: Number(defaultPoints),
    preview: plainTextOf(stem).slice(0, PREVIEW_CHARS),
  };
}

const fullColumns = {
  id: questions.id,
  topicId: questions.topicId,
  type: questions.type,
  stem: questions.stem,
  payload: questions.payload,
  defaultPoints: questions.defaultPoints,
  tags: questions.tags,
  searchText: questions.searchText,
  version: questions.version,
  createdAt: questions.createdAt,
  updatedAt: questions.updatedAt,
  archivedAt: questions.archivedAt,
};

type FullRow = Pick<typeof questions.$inferSelect, keyof typeof fullColumns>;

const NO_USAGE = { draftExams: [], publishedCount: 0 };

/** Trả cho client: điểm là số, `searchText` chỉ dùng nội bộ. */
const present = ({ searchText: _searchText, ...row }: FullRow) => ({
  ...row,
  defaultPoints: Number(row.defaultPoints),
});

/** Câu hỏi của Người ra đề. Mọi truy cập lọc theo `owner_id`; câu của người khác coi như không tồn tại. */
@Injectable()
export class QuestionsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly topics: TopicsService,
    private readonly illustrations: IllustrationsService,
    @Inject(EXAM_USAGE) private readonly examUsage: ExamUsage,
    @Inject(ANSWER_EXPOSURE) private readonly exposure: AnswerExposure,
  ) {}

  async create(ownerId: string, input: QuestionInput) {
    assertLatexValid(input);
    await this.topics.requireUsable(ownerId, input.topicId);
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(questions)
        .values({ ownerId, ...questionColumnsOf(input) })
        .returning(fullColumns);
      if (!row) throw new Error('Không tạo được Câu hỏi');
      await this.illustrations.syncUsage(tx, ownerId, row.id, input);
      return { ...present(row), usage: NO_USAGE };
    });
  }

  /** Kèm `usage` để trình soạn báo "đang dùng ở đâu" (Q175); chỉ báo, không chặn sửa. */
  async get(ownerId: string, id: string) {
    const row = await this.load(ownerId, id);
    const usage = (await this.examUsage.usageOf(ownerId, [id])).get(id);
    return { ...present(row), usage: usage ?? NO_USAGE };
  }

  /** Lưu trữ: ẩn khỏi danh sách và bảng chọn câu của Bộ đề, không xóa (Q174). Làm lại không sao. */
  async archive(ownerId: string, ids: string[]) {
    return this.setArchived(ownerId, ids, sql`now()`);
  }

  async restore(ownerId: string, ids: string[]) {
    return this.setArchived(ownerId, ids, null);
  }

  private async setArchived(ownerId: string, ids: string[], value: ReturnType<typeof sql> | null) {
    const unique = [...new Set(ids)];
    return this.db.transaction(async (tx) => {
      const changed = await tx
        .update(questions)
        .set({ archivedAt: value })
        .where(and(inArray(questions.id, unique), eq(questions.ownerId, ownerId)))
        .returning({ id: questions.id });
      if (changed.length !== unique.length) throw new ApiError('NOT_FOUND');
      return { updated: changed.length };
    });
  }

  private async load(ownerId: string, id: string) {
    const [row] = await this.db
      .select(fullColumns)
      .from(questions)
      .where(and(eq(questions.id, id), eq(questions.ownerId, ownerId)));
    if (!row) throw new ApiError('NOT_FOUND');
    return row;
  }

  /** Thay toàn bộ nội dung. `version` là bản client đang sửa; lệch thì CONFLICT (sửa từ hai nơi). */
  async update(ownerId: string, id: string, input: QuestionInput, version: number) {
    assertLatexValid(input);
    const current = await this.get(ownerId, id);
    if (input.topicId !== current.topicId) await this.topics.requireUsable(ownerId, input.topicId);
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(questions)
        .set({ ...questionColumnsOf(input), version: sql`${questions.version} + 1` })
        .where(
          and(eq(questions.id, id), eq(questions.ownerId, ownerId), eq(questions.version, version)),
        )
        .returning(fullColumns);
      if (!row) throw new ApiError('CONFLICT', { field: 'version' });
      await this.illustrations.syncUsage(tx, ownerId, id, input);
      return {
        ...present(row),
        usage: (await this.examUsage.usageOf(ownerId, [id])).get(id) ?? NO_USAGE,
      };
    });
  }

  async duplicate(ownerId: string, id: string) {
    const source = await this.load(ownerId, id);
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(questions)
        .values({
          ownerId,
          topicId: source.topicId,
          type: source.type,
          stem: source.stem,
          payload: source.payload,
          defaultPoints: String(source.defaultPoints),
          tags: source.tags,
          searchText: source.searchText,
        })
        .returning(fullColumns);
      if (!row) throw new Error('Không nhân bản được Câu hỏi');
      await this.illustrations.copyUsage(tx, id, row.id);
      return { ...present(row), usage: NO_USAGE };
    });
  }

  async move(ownerId: string, ids: string[], topicId: string) {
    await this.topics.requireUsable(ownerId, topicId);
    return this.db.transaction(async (tx) => {
      const unique = [...new Set(ids)];
      const moved = await tx
        .update(questions)
        .set({ topicId, version: sql`${questions.version} + 1` })
        .where(and(inArray(questions.id, unique), eq(questions.ownerId, ownerId)))
        .returning({ id: questions.id });
      // Có id không thuộc về chủ: ném lỗi để giao dịch hoàn tác toàn bộ.
      if (moved.length !== unique.length) throw new ApiError('NOT_FOUND');
      return { moved: moved.length };
    });
  }

  /**
   * Thêm và bỏ tag cho nhiều Câu hỏi trong một giao dịch. Câu sẽ vượt số tag tối đa thì bỏ qua (đếm ở `skipped`); chỉ
   * câu thật sự đổi mới tăng `version`. Bản chụp trong Bộ đề đã Phát hành không đổi.
   */
  applyTags(ownerId: string, ids: string[], add: string[], remove: string[]) {
    const unique = [...new Set(ids)];
    // Tag giữ lại theo thứ tự cũ, rồi tới tag thêm chưa có.
    const next = sql`(ARRAY(SELECT x FROM unnest(${questions.tags}) WITH ORDINALITY AS kept(x, i)
        WHERE x <> ALL(${textArray(remove)}) ORDER BY i)
      || ARRAY(SELECT y FROM unnest(${textArray(add)}) WITH ORDINALITY AS added(y, i)
        WHERE y <> ALL(${questions.tags}) ORDER BY i))`;
    const tooMany = sql`cardinality(${next}) > ${TAGS_MAX}`;
    return this.db.transaction(async (tx) => {
      const mine = and(inArray(questions.id, unique), eq(questions.ownerId, ownerId));
      const owned = await tx.select({ id: questions.id }).from(questions).where(mine).for('update');
      if (owned.length !== unique.length) throw new ApiError('NOT_FOUND');
      const skipped = await tx
        .select({ id: questions.id })
        .from(questions)
        .where(and(mine, tooMany));
      const changed = await tx
        .update(questions)
        .set({ tags: next, version: sql`${questions.version} + 1` })
        .where(and(mine, sql`NOT (${tooMany})`, sql`${next} <> ${questions.tags}`))
        .returning({ id: questions.id });
      return { changed: changed.length, skipped: skipped.length };
    });
  }

  /** Đổi tên một tag trên các Câu hỏi của người này; đổi sang tag đã có là gộp. `dryRun` chỉ đếm. */
  async renameTag(
    ownerId: string,
    { from, to, topicId, dryRun }: { from: string; to: string; topicId?: string; dryRun: boolean },
  ) {
    const where = and(
      eq(questions.ownerId, ownerId),
      topicId ? eq(questions.topicId, topicId) : undefined,
      sql`${questions.tags} @> ${textArray([from])}`,
    );
    if (dryRun) {
      const [row] = await this.db.select({ total: count() }).from(questions).where(where);
      return { changed: row?.total ?? 0 };
    }
    // Gộp trùng: mỗi tag giữ vị trí xuất hiện đầu tiên.
    const next = sql`ARRAY(SELECT t FROM (
        SELECT CASE WHEN x = ${from} THEN ${to}::text ELSE x END AS t, i
        FROM unnest(${questions.tags}) WITH ORDINALITY AS u(x, i)
      ) renamed GROUP BY t ORDER BY min(i))`;
    const changed = await this.db
      .update(questions)
      .set({ tags: next, version: sql`${questions.version} + 1` })
      .where(where)
      .returning({ id: questions.id });
    return { changed: changed.length };
  }

  async remove(ownerId: string, ids: string[]) {
    const unique = [...new Set(ids)];
    // Câu còn nằm trong Bộ đề nháp thì không xóa (Q166): nêu tên các Bộ đề để người dùng biết gỡ ở đâu.
    const usage = await this.examUsage.usageOf(ownerId, unique);
    const drafts = [...usage.values()].flatMap((entry) => entry.draftExams);
    if (drafts.length > 0) throw questionInExam(drafts);
    // Đã nằm trong Bộ đề Phát hành hoặc Lưu trữ: bản chụp cần câu gốc còn đó, nên chỉ Lưu trữ (Q174).
    const published = [...usage.values()].reduce((sum, entry) => sum + entry.publishedCount, 0);
    if (published > 0) throw questionInPublishedExam(published);
    try {
      return await this.db.transaction(async (tx) => {
        const deleted = await tx
          .delete(questions)
          .where(and(inArray(questions.id, unique), eq(questions.ownerId, ownerId)))
          .returning({ id: questions.id });
        if (deleted.length !== unique.length) throw new ApiError('NOT_FOUND');
        return { deleted: deleted.length };
      });
    } catch (error) {
      // Câu vừa được thêm vào một Bộ đề nháp giữa lúc kiểm tra và lúc xóa: khóa ngoại RESTRICT từ chối.
      if ((error as { cause?: { code?: string } }).cause?.code === '23503') {
        throw questionInExam([]);
      }
      throw error;
    }
  }

  /** Các tag đang có (theo Chủ đề và trạng thái Lưu trữ) kèm số câu, nhiều câu trước; chỉ câu của người này. */
  tags(ownerId: string, filter: Pick<QuestionFilter, 'topicId' | 'archived'>) {
    const tag = sql<string>`tag`;
    const total = count();
    return this.db
      .select({ tag, count: total })
      .from(sql`${questions}, unnest(${questions.tags}) AS tag`)
      .where(
        and(
          eq(questions.ownerId, ownerId),
          filter.topicId ? eq(questions.topicId, filter.topicId) : undefined,
          filter.archived ? isNotNull(questions.archivedAt) : isNull(questions.archivedAt),
        ),
      )
      .groupBy(tag)
      .orderBy(desc(total), asc(tag))
      .limit(TAG_LIST_MAX);
  }

  /**
   * Chọn ngẫu nhiên tối đa `count` câu trong các câu khớp bộ lọc (docs/plan/chon-ngau-nhien-thiet-ke.md). Ít hơn `count`
   * nghĩa là đã lấy hết. Chọn id trước rồi mới đọc phần tóm tắt, để bước sắp ngẫu nhiên không phải mang theo nội dung câu.
   */
  async pickRandom(
    ownerId: string,
    filter: QuestionFilter,
    pick: { count: number; excludeIds: string[] },
  ) {
    const chosen = this.db
      .select({ id: questions.id, seq: sql<number>`random()`.as('seq') })
      .from(questions)
      .where(
        and(
          matching(ownerId, filter),
          pick.excludeIds.length > 0 ? notInArray(questions.id, pick.excludeIds) : undefined,
        ),
      )
      .orderBy(sql`seq`)
      .limit(pick.count)
      .as('chosen');
    const rows = await this.db
      .select(summaryColumns)
      .from(chosen)
      .innerJoin(questions, eq(questions.id, chosen.id))
      .innerJoin(topics, eq(topics.id, questions.topicId))
      .orderBy(chosen.seq);
    return { items: rows.map(toSummary) };
  }

  async list(ownerId: string, filter: QuestionFilter, page: Page) {
    const q = filter.q ? normalizeForSearch(filter.q) : '';
    const where = matching(ownerId, filter);
    const result = await paginateCapped(
      page,
      (limit) => countUpTo(this.db, questions, where, limit),
      (limit, offset) =>
        this.db
          .select({
            id: questions.id,
            topicId: questions.topicId,
            topicName: topics.name,
            type: questions.type,
            stem: questions.stem,
            defaultPoints: questions.defaultPoints,
            tags: questions.tags,
            version: questions.version,
            updatedAt: questions.updatedAt,
            archivedAt: questions.archivedAt,
          })
          .from(questions)
          .innerJoin(topics, eq(topics.id, questions.topicId))
          .where(where)
          // Có từ khóa hoặc tag thì sắp theo biểu thức (cùng thứ tự): nếu không, PostgreSQL đi dọc chỉ mục "mới sửa trước" rồi lọc
          // từng dòng, và khi câu khớp hiếm hoặc cũ thì đi gần hết ngân hàng (docs/plan/quy-mo-lon-thiet-ke.md mục 3.3).
          .orderBy(
            desc(
              q || filter.tags?.length
                ? sql`${questions.updatedAt} + interval '0'`
                : questions.updatedAt,
            ),
            desc(questions.id),
          )
          .limit(limit)
          .offset(offset),
    );
    const ids = result.items.map((item) => item.id);
    const usage = await this.examUsage.usageOf(ownerId, ids);
    const revealed = await this.exposure.revealedGamesOf(ownerId, ids);
    return {
      ...result,
      items: result.items.map(({ stem, defaultPoints, ...item }) => ({
        ...item,
        defaultPoints: Number(defaultPoints),
        preview: plainTextOf(stem).slice(0, PREVIEW_CHARS),
        revealedGames: revealed.get(item.id) ?? 0,
        usage: {
          draftCount: usage.get(item.id)?.draftExams.length ?? 0,
          publishedCount: usage.get(item.id)?.publishedCount ?? 0,
        },
      })),
    };
  }
}
