import {
  drawProblemsOf,
  EXAM_TITLE_MAX,
  imageNodesOf,
  POINTS_MAX,
  POINTS_MIN,
  POINTS_STEP,
  type PublishProblem,
  questionInputSchema,
  richTextFieldsOf,
} from '@exam/shared';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { ANSWER_EXPOSURE, type AnswerExposure } from '../../common/answer-exposure';
import { ApiError } from '../../common/api-error';
import { type Database, DB } from '../../db/db.module';
import { illustrations, questions } from '../question-bank/question-bank.schema';
import {
  examItemIllustrations,
  examItems,
  examSectionDraws,
  examSections,
  exams,
} from './exam.schema';

type Db = Pick<Database, 'select'>;

/** Bản chụp một câu lúc Phát hành (Q172, ADR-0005). Điểm nằm ở `exam_items.points`, không lặp ở đây. */
export type ItemSnapshot = {
  questionId: string;
  questionVersion: number;
  type: string;
  stem: unknown;
  payload: unknown;
  illustrations: { id: string; width: number | null; height: number | null; variants: number[] }[];
};

const pointsValid = (points: number) =>
  Number.isFinite(points) &&
  points >= POINTS_MIN &&
  points <= POINTS_MAX &&
  Math.abs(points / POINTS_STEP - Math.round(points / POINTS_STEP)) < 1e-9;

/** Phát hành, Nhân bản, Lưu trữ và Khôi phục Bộ đề (Q171–Q173, Q177, Q179). */
@Injectable()
export class ExamLifecycleService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ANSWER_EXPOSURE) private readonly exposure: AnswerExposure,
  ) {}

  /** Chỉ để hiện cho người dùng; `publish` chạy lại cùng phép kiểm trong giao dịch có khóa (Q171). */
  async publishCheck(ownerId: string, id: string) {
    const [exam] = await this.db
      .select({ status: exams.status })
      .from(exams)
      .where(and(eq(exams.id, id), eq(exams.ownerId, ownerId)));
    if (!exam) throw new ApiError('NOT_FOUND');
    if (exam.status !== 'draft') throw new ApiError('INVALID_STATE', { reason: 'EXAM_NOT_DRAFT' });
    const { problems, warnings } = await this.inspect(this.db, id);
    return { problems, warnings };
  }

  async publish(ownerId: string, id: string, version: number) {
    await this.db.transaction(async (tx) => {
      const [exam] = await tx
        .select({ status: exams.status, version: exams.version })
        .from(exams)
        .where(and(eq(exams.id, id), eq(exams.ownerId, ownerId)))
        .for('update');
      if (!exam) throw new ApiError('NOT_FOUND');
      if (exam.status !== 'draft')
        throw new ApiError('INVALID_STATE', { reason: 'EXAM_NOT_DRAFT' });
      if (exam.version !== version) throw new ApiError('CONFLICT', { field: 'version' });

      // Khóa chia sẻ các Câu hỏi: không ai sửa câu giữa lúc kiểm tra và lúc chụp.
      const { problems, snapshots } = await this.inspect(tx, id, true);
      if (problems.length > 0) {
        throw new ApiError('INVALID_STATE', { reason: 'PUBLISH_BLOCKED', problems });
      }
      for (const [itemId, snapshot] of snapshots) {
        await tx.update(examItems).set({ snapshot }).where(eq(examItems.id, itemId));
        const ids = snapshot.illustrations.map((i) => i.id);
        if (ids.length > 0) {
          await tx
            .insert(examItemIllustrations)
            .values(ids.map((illustrationId) => ({ examItemId: itemId, illustrationId })));
        }
      }
      await tx
        .update(exams)
        .set({ status: 'published', publishedAt: sql`now()` })
        .where(eq(exams.id, id));
    });
    return { id };
  }

  /** Nháp mới cùng chủ, câu lấy theo bản hiện tại của ngân hàng (Q177). */
  async duplicate(ownerId: string, id: string) {
    const copyId = await this.db.transaction(async (tx) => {
      const [source] = await tx
        .select()
        .from(exams)
        .where(and(eq(exams.id, id), eq(exams.ownerId, ownerId)));
      if (!source) throw new ApiError('NOT_FOUND');
      const [copy] = await tx
        .insert(exams)
        .values({
          ownerId,
          title: `${source.title} (bản sao)`.slice(0, EXAM_TITLE_MAX),
          instructions: source.instructions,
        })
        .returning({ id: exams.id });
      if (!copy) throw new Error('Không nhân bản được Bộ đề');
      const sections = await tx
        .select()
        .from(examSections)
        .where(eq(examSections.examId, id))
        .orderBy(asc(examSections.sort));
      const items = await tx
        .select()
        .from(examItems)
        .where(eq(examItems.examId, id))
        .orderBy(asc(examItems.sort));
      for (const section of sections) {
        const [created] = await tx
          .insert(examSections)
          .values({
            examId: copy.id,
            title: section.title,
            instructions: section.instructions,
            sort: section.sort,
          })
          .returning({ id: examSections.id });
        if (!created) throw new Error('Không nhân bản được Phần');
        const [draw] = await tx
          .select()
          .from(examSectionDraws)
          .where(eq(examSectionDraws.sectionId, section.id));
        if (draw) {
          await tx
            .insert(examSectionDraws)
            .values({ sectionId: created.id, percent: draw.percent });
        }
        const own = items.filter((item) => item.sectionId === section.id);
        if (own.length > 0) {
          await tx.insert(examItems).values(
            own.map((item) => ({
              examId: copy.id,
              sectionId: created.id,
              questionId: item.questionId,
              points: item.points,
              sort: item.sort,
            })),
          );
        }
      }
      return copy.id;
    });
    return { id: copyId };
  }

  /** published → archived (Q179); nháp không Lưu trữ. */
  archive(ownerId: string, id: string) {
    return this.transition(ownerId, id, 'published', 'archived');
  }

  /** archived → published. */
  restore(ownerId: string, id: string) {
    return this.transition(ownerId, id, 'archived', 'published');
  }

  private async transition(
    ownerId: string,
    id: string,
    from: 'published' | 'archived',
    to: 'published' | 'archived',
  ) {
    await this.db.transaction(async (tx) => {
      const [exam] = await tx
        .select({ status: exams.status })
        .from(exams)
        .where(and(eq(exams.id, id), eq(exams.ownerId, ownerId)))
        .for('update');
      if (!exam) throw new ApiError('NOT_FOUND');
      if (exam.status !== from)
        throw new ApiError('INVALID_STATE', { reason: 'EXAM_WRONG_STATUS' });
      await tx
        .update(exams)
        .set({ status: to, archivedAt: to === 'archived' ? sql`now()` : null })
        .where(eq(exams.id, id));
    });
    return { id };
  }

  /** Mọi vấn đề chặn Phát hành, kèm bản chụp từng câu (dùng khi không có vấn đề nào). */
  private async inspect(db: Db, examId: string, lock = false) {
    const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
    if (!exam) throw new ApiError('NOT_FOUND');
    const sections = await db
      .select()
      .from(examSections)
      .where(eq(examSections.examId, examId))
      .orderBy(asc(examSections.sort));
    const itemQuery = db
      .select({
        itemId: examItems.id,
        sectionId: examItems.sectionId,
        points: examItems.points,
        question: questions,
      })
      .from(examItems)
      .innerJoin(questions, eq(questions.id, examItems.questionId))
      .where(eq(examItems.examId, examId))
      .orderBy(asc(examItems.sort));
    const items = await (lock ? itemQuery.for('share', { of: questions }) : itemQuery);

    const imageIdsOf = (q: typeof questions.$inferSelect) =>
      richTextFieldsOf({ type: q.type, stem: q.stem, payload: q.payload } as Parameters<
        typeof richTextFieldsOf
      >[0]).flatMap((field) => imageNodesOf(field.doc).map((node) => node.illustrationId));
    const wanted = [...new Set(items.flatMap((item) => imageIdsOf(item.question)))];
    const images = new Map(
      (wanted.length === 0
        ? []
        : await db.select().from(illustrations).where(inArray(illustrations.id, wanted))
      ).map((row) => [row.id, row]),
    );

    const problems: PublishProblem[] = [];
    // Cảnh báo không chặn Phát hành (Q469 a): Phần rút dưới 100 % mà các câu khác điểm. Lúc Phát hành chưa biết Phiên thi dùng kiểu nào
    // (dùng chung Mã đề thì không cần cùng điểm); Phiên thi mỗi người một bộ câu vẫn bị chặn khi lưu (Q441).
    const warnings: PublishProblem[] = [];
    const snapshots = new Map<string, ItemSnapshot>();
    if (exam.title.trim() === '') problems.push({ code: 'title_missing' });
    if (items.length === 0) problems.push({ code: 'empty_exam' });
    else {
      for (const section of sections) {
        if (!items.some((item) => item.sectionId === section.id)) {
          problems.push({ code: 'empty_section', sectionId: section.id });
        }
      }
    }
    if (items.length > 0) {
      const draws = new Map(
        (
          await db
            .select()
            .from(examSectionDraws)
            .where(
              inArray(
                examSectionDraws.sectionId,
                sections.map((section) => section.id),
              ),
            )
        ).map((row) => [row.sectionId, Number(row.percent)]),
      );
      // Rút câu theo Phần (Q440, Q469): không để Người dự thi không có câu nào (chặn); câu lệch điểm chỉ cảnh báo.
      const drawProblems = drawProblemsOf(
        sections.map((section) => ({
          id: section.id,
          percent: draws.get(section.id) ?? 100,
          points: items
            .filter((item) => item.sectionId === section.id)
            .map((item) => Number(item.points)),
        })),
      );
      for (const problem of drawProblems) {
        (problem.code === 'draw_points_uneven' ? warnings : problems).push(problem);
      }
    }
    for (const { itemId, sectionId, points, question: q } of items) {
      const at = { questionId: q.id, sectionId };
      if (q.archivedAt !== null) problems.push({ code: 'question_archived', ...at });
      // Câu phải của chính chủ Bộ đề (Q181); Chuyển giao Chủ đề có thể đã đổi chủ câu trong lúc là nháp.
      if (q.ownerId !== exam.ownerId) problems.push({ code: 'question_invalid', ...at });
      if (!pointsValid(Number(points))) problems.push({ code: 'points_invalid', ...at });
      const parsed = questionInputSchema.safeParse({
        type: q.type,
        topicId: q.topicId,
        stem: q.stem,
        defaultPoints: Number(q.defaultPoints),
        tags: q.tags,
        payload: q.payload,
      });
      if (!parsed.success) problems.push({ code: 'question_invalid', ...at });
      const used = imageIdsOf(q);
      if (used.some((imageId) => images.get(imageId)?.status !== 'ready')) {
        problems.push({ code: 'illustration_not_ready', ...at });
      }
      snapshots.set(itemId, {
        questionId: q.id,
        questionVersion: q.version,
        type: q.type,
        stem: q.stem,
        payload: q.payload,
        illustrations: [...new Set(used)].flatMap((imageId) => {
          const row = images.get(imageId);
          return row
            ? [{ id: row.id, width: row.width, height: row.height, variants: row.variants }]
            : [];
        }),
      });
    }
    // Câu đã Hé lộ đáp án trong Ván chơi (ADR-0013): chỉ cảnh báo, Người ra đề có thể vẫn muốn dùng.
    const revealed = await this.exposure.revealedGamesOf(
      exam.ownerId,
      items.map((item) => item.question.id),
    );
    for (const { question: q } of items) {
      const games = revealed.get(q.id) ?? 0;
      if (games > 0) warnings.push({ code: 'answers_revealed', questionId: q.id, games });
    }
    return { problems, warnings, snapshots };
  }
}
