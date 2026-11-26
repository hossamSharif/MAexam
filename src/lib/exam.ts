// Pure exam logic: flattening, scoring, timer maths and (de)serialising attempt state.
// No DOM or storage access here, so everything is unit-testable.
import type { Exam, OptionIndex, Question, SectionId, WritingPart } from './types';

export const STORAGE_PREFIX = 'qayd:v1:';
export const PROGRESS_KEY = `${STORAGE_PREFIX}progress`;
export const LANG_KEY = `${STORAGE_PREFIX}lang`;
export const attemptKey = (slug: string): string => `${STORAGE_PREFIX}${slug}`;

export type Mode = 'practice' | 'exam';
export type Answer = OptionIndex | null;
export type Answers = Answer[];

/* ------------------------------------------------------------------ */
/* Flattening                                                          */
/* ------------------------------------------------------------------ */

export interface FlatQuestion {
  /** 0-based position in the exam. */
  index: number;
  /** Global question number, 1..65. */
  n: number;
  sectionIndex: number;
  sectionId: SectionId;
  /** Index of the passage inside the reading section (0 = Passage I), reading only. */
  passageIndex?: number;
  part?: WritingPart;
  partInstructions?: string;
  firstInSection: boolean;
  firstInGroup: boolean;
  q: Question;
}

export function flatten(exam: Exam): FlatQuestion[] {
  const out: FlatQuestion[] = [];
  exam.sections.forEach((section, sectionIndex) => {
    let passageCount = 0;
    section.groups.forEach((group, groupIndex) => {
      const passageIndex = group.passage ? passageCount++ : undefined;
      group.questions.forEach((q, qi) => {
        const fq: FlatQuestion = {
          index: out.length,
          n: q.n,
          sectionIndex,
          sectionId: section.id,
          firstInSection: groupIndex === 0 && qi === 0,
          firstInGroup: qi === 0,
          q,
        };
        if (passageIndex !== undefined) fq.passageIndex = passageIndex;
        if (group.part) fq.part = group.part;
        if (group.instructions) fq.partInstructions = group.instructions;
        out.push(fq);
      });
    });
  });
  return out;
}

/** Reading passages in display order (Passage I, Passage II). */
export function passages(exam: Exam): string[] {
  return exam.sections.flatMap((s) => s.groups.flatMap((g) => (g.passage ? [g.passage.text] : [])));
}

/** Splits a prompt on the "___" gap marker. Returns text chunks; a gap sits between consecutive chunks. */
export function splitGap(prompt: string): string[] {
  return prompt.split(/_{3,}/);
}

/** Splits passage text into paragraphs. */
export function paragraphs(text: string): string[] {
  return text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
}

export const LETTERS = ['A', 'B', 'C', 'D'] as const;

/** Roman numeral for a 0-based passage index (Passage I, Passage II, ...). */
export function roman(index: number): string {
  return ['I', 'II', 'III', 'IV'][index] ?? String(index + 1);
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

export interface SectionScore {
  id: SectionId;
  correct: number;
  total: number;
}

export interface Score {
  correct: number;
  total: number;
  percent: number;
  passed: boolean;
  answered: number;
  sections: SectionScore[];
}

export function percentOf(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

/** Pass if the exact ratio reaches the pass mark (rounding never turns a fail into a pass). */
export function isPass(correct: number, total: number, passMarkPercent: number): boolean {
  return total > 0 && correct * 100 >= passMarkPercent * total;
}

export function isCorrect(q: Question, answer: Answer | undefined): boolean {
  return answer !== null && answer !== undefined && answer === q.answer;
}

export function scoreExam(exam: Exam, answers: Answers): Score {
  const flat = flatten(exam);
  const sections: SectionScore[] = exam.sections.map((s) => ({ id: s.id, correct: 0, total: 0 }));
  let correct = 0;
  let answered = 0;
  for (const fq of flat) {
    const a = answers[fq.index];
    const sec = sections[fq.sectionIndex]!;
    sec.total++;
    if (a !== null && a !== undefined) answered++;
    if (isCorrect(fq.q, a)) {
      correct++;
      sec.correct++;
    }
  }
  const total = flat.length;
  return {
    correct,
    total,
    percent: percentOf(correct, total),
    passed: isPass(correct, total, exam.passMarkPercent),
    answered,
    sections,
  };
}

export interface Counts {
  answered: number;
  unanswered: number;
  flagged: number;
}

export function counts(answers: Answers, flags: boolean[]): Counts {
  const answered = answers.filter((a) => a !== null).length;
  return { answered, unanswered: answers.length - answered, flagged: flags.filter(Boolean).length };
}

export type ReviewFilter = 'all' | 'wrong' | 'unanswered' | 'flagged';

export function filterReview(
  flat: FlatQuestion[],
  answers: Answers,
  flags: boolean[],
  filter: ReviewFilter,
): FlatQuestion[] {
  switch (filter) {
    case 'wrong':
      return flat.filter((fq) => {
        const a = answers[fq.index];
        return a !== null && a !== undefined && a !== fq.q.answer;
      });
    case 'unanswered':
      return flat.filter((fq) => answers[fq.index] === null || answers[fq.index] === undefined);
    case 'flagged':
      return flat.filter((fq) => flags[fq.index] === true);
    default:
      return flat;
  }
}

/* ------------------------------------------------------------------ */
/* Timer maths                                                         */
/* ------------------------------------------------------------------ */

export const WARNINGS_MS = [10 * 60_000, 60_000] as const;

export const durationMs = (exam: Pick<Exam, 'durationMinutes'>): number => exam.durationMinutes * 60_000;

/** Remaining time after `elapsed` ms, never below 0. Negative elapsed (clock moved back) counts as 0. */
export function tick(remainingMs: number, elapsedMs: number): number {
  return Math.max(0, remainingMs - Math.max(0, elapsedMs));
}

/** Formats milliseconds as m:ss (or h:mm:ss), rounding up to the next whole second. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Whole minutes, rounded up (used for spoken/announced time). */
export const minutesLeft = (ms: number): number => Math.ceil(Math.max(0, ms) / 60_000);

/** Returns the warning threshold crossed when time goes from `prev` to `next`, if any (the smallest one). */
export function crossedWarning(prevMs: number, nextMs: number, thresholds: readonly number[] = WARNINGS_MS): number | null {
  let hit: number | null = null;
  for (const t of thresholds) {
    if (prevMs > t && nextMs <= t && nextMs > 0) hit = hit === null ? t : Math.min(hit, t);
  }
  return hit;
}

/* ------------------------------------------------------------------ */
/* Attempt state                                                       */
/* ------------------------------------------------------------------ */

export interface AttemptState {
  v: 1;
  slug: string;
  mode: Mode;
  answers: Answers;
  flags: boolean[];
  current: number;
  /** Exam mode only; null in practice mode. */
  remainingMs: number | null;
  /** Active time spent answering. */
  elapsedMs: number;
  seenSections: SectionId[];
  submitted: boolean;
  startedAt: number;
  submittedAt?: number;
}

export function createAttempt(exam: Exam, mode: Mode, now: number): AttemptState {
  const total = flatten(exam).length;
  return {
    v: 1,
    slug: exam.slug,
    mode,
    answers: Array<Answer>(total).fill(null),
    flags: Array<boolean>(total).fill(false),
    current: 0,
    remainingMs: mode === 'exam' ? durationMs(exam) : null,
    elapsedMs: 0,
    seenSections: [],
    submitted: false,
    startedAt: now,
  };
}

export function serialize(state: AttemptState): string {
  return JSON.stringify(state);
}

const SECTION_IDS: readonly SectionId[] = ['use', 'structure', 'reading', 'writing'];
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

/** Parses saved state; returns null when it is missing, corrupt or belongs to another exam shape. */
export function restore(raw: string | null | undefined, exam: Exam): AttemptState | null {
  if (!raw) return null;
  let d: unknown;
  try {
    d = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!d || typeof d !== 'object') return null;
  const s = d as Record<string, unknown>;
  const total = flatten(exam).length;
  if (s.v !== 1 || s.slug !== exam.slug) return null;
  if (s.mode !== 'practice' && s.mode !== 'exam') return null;
  const answers = s.answers;
  const flags = s.flags;
  if (!Array.isArray(answers) || answers.length !== total) return null;
  if (!answers.every((a) => a === null || (isInt(a) && a >= 0 && a <= 3))) return null;
  if (!Array.isArray(flags) || flags.length !== total || !flags.every((f) => typeof f === 'boolean')) return null;
  if (!isInt(s.current) || s.current < 0 || s.current >= total) return null;
  const remainingMs =
    s.mode === 'exam'
      ? typeof s.remainingMs === 'number' && s.remainingMs >= 0
        ? Math.min(s.remainingMs, durationMs(exam))
        : null
      : null;
  if (s.mode === 'exam' && remainingMs === null) return null;
  const seen = Array.isArray(s.seenSections)
    ? (s.seenSections as unknown[]).filter((x): x is SectionId => SECTION_IDS.includes(x as SectionId))
    : [];
  const out: AttemptState = {
    v: 1,
    slug: exam.slug,
    mode: s.mode,
    answers: answers as Answers,
    flags: flags as boolean[],
    current: s.current,
    remainingMs,
    elapsedMs: typeof s.elapsedMs === 'number' && s.elapsedMs >= 0 ? s.elapsedMs : 0,
    seenSections: seen,
    submitted: s.submitted === true,
    startedAt: typeof s.startedAt === 'number' ? s.startedAt : 0,
  };
  if (typeof s.submittedAt === 'number') out.submittedAt = s.submittedAt;
  return out;
}

/* ------------------------------------------------------------------ */
/* Progress (landing-page badges)                                      */
/* ------------------------------------------------------------------ */

export interface ResultSummary {
  correct: number;
  total: number;
  percent: number;
  mode: Mode;
  date: number;
}

export interface ProgressEntry {
  best: ResultSummary;
  last: ResultSummary;
  attempts: number;
}

export type ProgressMap = Record<string, ProgressEntry>;

export function parseProgress(raw: string | null | undefined): ProgressMap {
  if (!raw) return {};
  try {
    const d: unknown = JSON.parse(raw);
    if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
    const out: ProgressMap = {};
    for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
      const e = v as Partial<ProgressEntry> | null;
      if (e && typeof e.best?.percent === 'number' && typeof e.last?.percent === 'number') {
        out[k] = { best: e.best, last: e.last, attempts: typeof e.attempts === 'number' ? e.attempts : 1 };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function recordResult(progress: ProgressMap, slug: string, result: ResultSummary): ProgressMap {
  const prev = progress[slug];
  const best = !prev || result.correct > prev.best.correct ? result : prev.best;
  return { ...progress, [slug]: { best, last: result, attempts: (prev?.attempts ?? 0) + 1 } };
}
