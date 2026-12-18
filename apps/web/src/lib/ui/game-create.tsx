import type { TagMatch } from '@exam/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ChevronLeft, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../errors';
import { examQuery, examsQuery } from '../exams';
import { formatDateTime } from '../format';
import {
  type GameQuestionChoice,
  gameQuestions,
  groupByTopic,
  type KindFilter,
  kindCounts,
  totalRounds,
} from '../game-questions';
import { createGame, LEADERBOARD_MODES, type LeaderboardMode } from '../games';
import type { SceneId } from '../stage/stage-model';
import { useDebounced } from '../use-debounced';
import {
  Button,
  buttonClass,
  Dialog,
  ErrorMessage,
  PrimaryButton,
  SearchField,
  SelectField,
  Spinner,
  TextField,
} from '.';
import { Chip, ChipGroup } from './chips';
import { SceneSelect } from './scene-select';
import { TagFilter, TagFilterSummary } from './tag-filter';
import { useToast } from './toast';

// Tạo Ván chơi ở trang Ván chơi (docs/plan/van-choi-g1.md mục 10): bước 1 tìm Bộ đề đã Phát hành theo tên, bước 2 chọn
// Câu chọn một theo Chủ đề, lọc tag như Ngân hàng câu hỏi.

const EXAMS_SHOWN = 10;

/** Nút "Tạo Ván chơi"; mỗi lần mở là một hộp thoại mới (đặt lại bằng `key`). */
export function CreateGameButton() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(0);
  const [open, setOpen] = useState(false);
  return (
    <>
      <PrimaryButton
        onClick={() => {
          setOpened((n) => n + 1);
          setOpen(true);
        }}
      >
        <Plus aria-hidden className="size-5" />
        {t('game.create.action')}
      </PrimaryButton>
      {open && <CreateGameDialog key={opened} onClose={() => setOpen(false)} />}
    </>
  );
}

function CreateGameDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [exam, setExam] = useState<{ id: string; title: string } | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [tags, setTags] = useState<string[]>([]);
  const [match, setMatch] = useState<TagMatch>('all');
  const [kind, setKind] = useState<KindFilter>('all');
  const [seconds, setSeconds] = useState('20');
  const [scene, setScene] = useState<SceneId>('ben-dao');
  const [leaderboard, setLeaderboard] = useState<LeaderboardMode>('top5');
  const [teams, setTeams] = useState('0');
  const [lockOnStart, setLockOnStart] = useState(true);
  const value = Number(seconds);
  const validSeconds = Number.isInteger(value) && value >= 5 && value <= 120;
  const detail = useQuery({ ...examQuery(exam?.id ?? ''), enabled: exam !== null });
  const choice = exam && detail.data ? gameQuestions(detail.data) : null;
  // Gửi theo thứ tự trong Bộ đề (server cũng giữ thứ tự này).
  const chosen = (choice?.questions ?? []).filter((q) => selected.has(q.questionId));
  const rounds = totalRounds(chosen);
  const minutes = Math.max(1, Math.round((rounds * (validSeconds ? value : 20)) / 60));
  // Lời giải chỉ có ở Câu chọn một (Q627): Câu chùm không tính vào "n/N câu có Lời giải".
  const explainable = chosen.filter((q) => !q.cluster);

  // Đổi Bộ đề thì bỏ các câu và lọc đã chọn (đặt lại trong hàm xử lý sự kiện, ADR-0011).
  const pickExam = (next: { id: string; title: string } | null) => {
    setExam(next);
    setSelected(new Set());
    setTags([]);
    setMatch('all');
    setKind('all');
  };

  const create = useMutation({
    mutationFn: () =>
      createGame({
        examId: exam?.id ?? '',
        roundSeconds: value,
        scene,
        leaderboard,
        ...(Number(teams) >= 2 ? { teams: Number(teams) } : {}),
        lockOnStart,
        questionIds: chosen.map((q) => q.questionId),
      }),
    onSuccess: async (game) => {
      await queryClient.invalidateQueries({ queryKey: ['games', 'list'] });
      onClose();
      await navigate({ to: '/examiner/games/$gameId', params: { gameId: game.id } });
    },
    onError: (error) => toast(errorMessage(t, error)),
  });

  return (
    <Dialog
      open
      onClose={onClose}
      onEscape={exam ? () => pickExam(null) : undefined}
      title={t('game.create.title')}
      footer={
        exam ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium" aria-live="polite">
              {chosen.length === 0
                ? t('game.create.noneChosen')
                : rounds === chosen.length
                  ? t('game.create.chosen', { count: chosen.length, minutes })
                  : t('game.create.chosenRounds', { count: chosen.length, rounds, minutes })}
              {explainable.length > 0 && (
                <span className="block font-normal text-fg-muted">
                  {t('game.create.explanationCount', {
                    with: explainable.filter((q) => q.hasExplanation).length,
                    total: explainable.length,
                  })}
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={onClose}>{t('common.cancel')}</Button>
              <PrimaryButton
                loading={create.isPending}
                disabled={chosen.length === 0 || !validSeconds}
                onClick={() => create.mutate()}
              >
                {t('game.create.submit')}
              </PrimaryButton>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button onClick={onClose}>{t('common.cancel')}</Button>
          </div>
        )
      }
    >
      {exam ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words">
              {t('game.create.examChosen')} <span className="font-semibold">{exam.title}</span>
            </p>
            <Button onClick={() => pickExam(null)}>
              <ChevronLeft aria-hidden className="size-5" />
              {t('game.create.changeExam')}
            </Button>
          </div>
          {detail.isPending ? (
            <Spinner />
          ) : detail.isError ? (
            <ErrorMessage>{errorMessage(t, detail.error)}</ErrorMessage>
          ) : choice && choice.questions.length === 0 ? (
            <p className="text-fg-muted">{t('game.create.noPlayable')}</p>
          ) : (
            choice && (
              <QuestionStep
                choice={choice}
                tags={tags}
                match={match}
                kind={kind}
                onKind={setKind}
                onFilter={(nextTags, nextMatch) => {
                  setTags(nextTags);
                  setMatch(nextMatch);
                }}
                selected={selected}
                onToggle={(ids, on) =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    for (const id of ids) {
                      if (on) next.add(id);
                      else next.delete(id);
                    }
                    return next;
                  })
                }
                seconds={seconds}
                validSeconds={validSeconds}
                onSeconds={setSeconds}
                scene={scene}
                onScene={setScene}
                leaderboard={leaderboard}
                onLeaderboard={setLeaderboard}
                teams={teams}
                onTeams={setTeams}
                lockOnStart={lockOnStart}
                onLockOnStart={setLockOnStart}
              />
            )
          )}
        </div>
      ) : (
        <ExamStep onPick={pickExam} />
      )}
    </Dialog>
  );
}

function ExamStep({ onPick }: { onPick: (exam: { id: string; title: string }) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const q = useDebounced(text.trim());
  const exams = useQuery(
    examsQuery({ status: 'published', pageSize: EXAMS_SHOWN, ...(q ? { q } : {}) }),
  );
  const items = exams.data?.items ?? [];
  return (
    <div className="flex flex-col gap-3">
      <SearchField
        id="game-exam-search"
        label={t('game.create.examSearch')}
        hint={t('game.create.examSearchHint')}
        value={text}
        maxLength={200}
        autoComplete="off"
        onChange={(event) => setText(event.target.value)}
      />
      {exams.isPending ? (
        <Spinner />
      ) : exams.isError ? (
        <ErrorMessage>{errorMessage(t, exams.error)}</ErrorMessage>
      ) : items.length === 0 ? (
        <p className="text-fg-muted">
          {q ? t('game.create.examNotFound') : t('game.create.examNone')}{' '}
          {!q && (
            <Link to="/examiner/exams" className="text-primary underline">
              {t('game.create.examsLink')}
            </Link>
          )}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t('game.create.examList')}>
          {items.map((exam) => (
            <li key={exam.id}>
              <button
                type="button"
                className="flex min-h-12 w-full flex-col gap-0.5 rounded-lg border border-border bg-surface px-3 py-2 text-left hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring"
                onClick={() => onPick({ id: exam.id, title: exam.title })}
              >
                <span className="font-medium break-words">{exam.title}</span>
                <span className="text-sm text-fg-muted">
                  {t('game.create.examMeta', {
                    items: exam.itemCount,
                    when: exam.publishedAt ? formatDateTime(exam.publishedAt) : '—',
                  })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function QuestionStep({
  choice,
  tags,
  match,
  kind,
  onKind,
  onFilter,
  selected,
  onToggle,
  seconds,
  validSeconds,
  onSeconds,
  scene,
  onScene,
  leaderboard,
  onLeaderboard,
  teams,
  onTeams,
  lockOnStart,
  onLockOnStart,
}: {
  choice: ReturnType<typeof gameQuestions>;
  tags: string[];
  match: TagMatch;
  kind: KindFilter;
  onKind: (kind: KindFilter) => void;
  onFilter: (tags: string[], match: TagMatch) => void;
  selected: ReadonlySet<string>;
  onToggle: (ids: string[], on: boolean) => void;
  seconds: string;
  validSeconds: boolean;
  onSeconds: (value: string) => void;
  scene: SceneId;
  onScene: (scene: SceneId) => void;
  leaderboard: LeaderboardMode;
  onLeaderboard: (mode: LeaderboardMode) => void;
  teams: string;
  onTeams: (teams: string) => void;
  lockOnStart: boolean;
  onLockOnStart: (on: boolean) => void;
}) {
  const { t } = useTranslation();
  const groups = groupByTopic(choice.questions, tags, match, kind);
  const counts = kindCounts(choice.questions);
  return (
    <>
      <p className="text-sm text-fg-muted">{t('game.create.kindHint')}</p>
      {counts.single.questions > 0 && counts.cluster.questions > 0 && (
        <ChipGroup label={t('game.create.kindLabel')}>
          <Chip
            active={kind === 'all'}
            count={counts.single.questions + counts.cluster.questions}
            onClick={() => onKind('all')}
          >
            {t('game.create.kind.all')}
          </Chip>
          <Chip
            active={kind === 'single'}
            count={counts.single.questions}
            onClick={() => onKind('single')}
          >
            {t('game.create.kind.single')}
          </Chip>
          <Chip
            active={kind === 'cluster'}
            count={counts.cluster.questions}
            onClick={() => onKind('cluster')}
          >
            {t('game.create.kind.cluster')}
          </Chip>
        </ChipGroup>
      )}
      {choice.tagCounts.length > 0 && (
        <div className="flex flex-col gap-1">
          <TagFilter counts={choice.tagCounts} selected={tags} match={match} onChange={onFilter} />
          <TagFilterSummary tags={tags} match={match} />
        </div>
      )}
      {groups.length === 0 && <p className="text-fg-muted">{t('game.create.noMatch')}</p>}
      {groups.map((group) => (
        <TopicQuestions
          key={group.topicName}
          topicName={group.topicName}
          questions={group.questions}
          selected={selected}
          onToggle={onToggle}
        />
      ))}
      {choice.skipped > 0 && (
        <p className="text-sm text-fg-muted">
          {t('game.create.skippedNote', { count: choice.skipped })}
        </p>
      )}
      {choice.questions.some((q) => !q.cluster && !q.hasExplanation) && (
        <p className="text-sm text-fg-muted">{t('game.create.explanationMissing')}</p>
      )}
      <TextField
        id="game-seconds"
        label={t('game.create.seconds')}
        hint={t('game.create.secondsHint')}
        type="number"
        inputMode="numeric"
        min={5}
        max={120}
        value={seconds}
        onChange={(event) => onSeconds(event.target.value)}
        error={validSeconds ? undefined : t('game.create.secondsHint')}
      />
      <SceneSelect id="game-scene" value={scene} onChange={onScene} />
      <SelectField
        id="game-leaderboard"
        label={t('game.create.leaderboard')}
        hint={t('game.create.leaderboardHint')}
        value={leaderboard}
        onChange={(event) => onLeaderboard(event.target.value as LeaderboardMode)}
      >
        {LEADERBOARD_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {t(`game.create.leaderboardMode.${mode}`)}
          </option>
        ))}
      </SelectField>
      <SelectField
        id="game-teams"
        label={t('game.create.teams')}
        hint={t('game.create.teamsHint')}
        value={teams}
        onChange={(event) => onTeams(event.target.value)}
      >
        <option value="0">{t('game.create.teamsNone')}</option>
        {[2, 3, 4, 5, 6].map((n) => (
          <option key={n} value={n}>
            {t('game.create.teamsCount', { count: n })}
          </option>
        ))}
      </SelectField>
      <label className="flex min-h-12 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0"
          checked={lockOnStart}
          onChange={(event) => onLockOnStart(event.target.checked)}
        />
        <span className="flex flex-col">
          <span>{t('game.create.lockOnStart')}</span>
          <span className="text-sm text-fg-muted">{t('game.create.lockOnStartHint')}</span>
        </span>
      </label>
    </>
  );
}

function TopicQuestions({
  topicName,
  questions,
  selected,
  onToggle,
}: {
  topicName: string;
  questions: GameQuestionChoice[];
  selected: ReadonlySet<string>;
  onToggle: (ids: string[], on: boolean) => void;
}) {
  const { t } = useTranslation();
  const ids = questions.map((q) => q.questionId);
  const count = ids.filter((id) => selected.has(id)).length;
  const all = count === ids.length;
  return (
    <fieldset className="flex flex-col gap-1 rounded-lg border border-border p-3">
      <legend className="sr-only">{topicName}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 font-semibold break-words" aria-hidden>
          {topicName}
        </span>
        <span className="flex items-center gap-2">
          <span className="text-sm text-fg-muted tabular-nums">
            {t('game.create.topicCount', { count, total: ids.length })}
          </span>
          <button
            type="button"
            className={buttonClass('ghost', 'min-h-10 px-2 text-sm')}
            aria-label={t(all ? 'game.create.noneOfTopic' : 'game.create.allOfTopic', {
              topic: topicName,
            })}
            onClick={() => onToggle(ids, !all)}
          >
            {t(all ? 'game.create.none' : 'game.create.all')}
          </button>
        </span>
      </div>
      {questions.map((question) => (
        <label
          key={question.questionId}
          className="flex min-h-12 cursor-pointer items-start gap-3 rounded-md px-1 py-2 hover:bg-primary-soft"
        >
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0"
            checked={selected.has(question.questionId)}
            onChange={(event) => onToggle([question.questionId], event.target.checked)}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="wrap-anywhere">{question.preview}</span>
            {question.cluster && (
              <span className="text-sm text-fg-muted">
                {t('game.create.clusterRounds', { count: question.rounds })}
              </span>
            )}
            {question.hasExplanation && (
              <span className="text-sm text-success">{t('game.create.withExplanation')}</span>
            )}
            {question.tags.length > 0 && (
              <span className="text-sm text-fg-muted wrap-anywhere">
                {question.tags.join(' · ')}
              </span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
