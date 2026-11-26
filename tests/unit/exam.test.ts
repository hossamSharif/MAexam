import { describe, expect, it } from 'vitest';
import exam01 from '../../src/data/exams/exam-01.json';
import {
  attemptKey,
  counts,
  createAttempt,
  crossedWarning,
  durationMs,
  filterReview,
  flatten,
  formatClock,
  isPass,
  minutesLeft,
  paragraphs,
  parseProgress,
  passages,
  percentOf,
  recordResult,
  restore,
  roman,
  scoreExam,
  serialize,
  splitGap,
  tick,
  type Answers,
} from '../../src/lib/exam';
import type { Exam } from '../../src/lib/types';

const exam = exam01 as Exam;
const flat = flatten(exam);
const correctAnswers = (): Answers => flat.map((fq) => fq.q.answer);
const wrong = (a: number) => ((a + 1) % 4) as 0 | 1 | 2 | 3;

describe('flatten', () => {
  it('returns 65 questions numbered 1..65 in order', () => {
    expect(flat).toHaveLength(65);
    expect(flat.map((f) => f.n)).toEqual(Array.from({ length: 65 }, (_, i) => i + 1));
    expect(flat.every((f, i) => f.index === i)).toBe(true);
  });

  it('tags sections, passages and writing parts', () => {
    expect(flat[0]!.sectionId).toBe('use');
    expect(flat[0]!.firstInSection).toBe(true);
    expect(flat[1]!.firstInSection).toBe(false);
    expect(flat[10]!.sectionId).toBe('structure');
    expect(flat[10]!.firstInSection).toBe(true);
    expect(flat[40]!.passageIndex).toBe(0);
    expect(flat[46]!.passageIndex).toBe(1);
    expect(flat[46]!.firstInGroup).toBe(true);
    expect(flat[46]!.firstInSection).toBe(false);
    expect(flat[53]!.part).toBe('completion');
    expect(flat[58]!.part).toBe('linking');
    expect(flat[61]!.part).toBe('error');
    expect(flat[61]!.partInstructions).toMatch(/NOT CORRECT/);
    expect(flat[0]!.passageIndex).toBeUndefined();
  });
});

describe('text helpers', () => {
  it('splits gaps', () => {
    expect(splitGap('I ___ never ___ seen it.')).toEqual(['I ', ' never ', ' seen it.']);
    expect(splitGap('No gap here.')).toEqual(['No gap here.']);
  });
  it('splits paragraphs and lists passages', () => {
    expect(paragraphs('a\n\nb\n\n\nc')).toEqual(['a', 'b', 'c']);
    expect(passages(exam)).toHaveLength(2);
  });
  it('makes roman numerals', () => {
    expect(roman(0)).toBe('I');
    expect(roman(1)).toBe('II');
  });
});

describe('scoring', () => {
  it('scores a perfect paper', () => {
    const s = scoreExam(exam, correctAnswers());
    expect(s).toMatchObject({ correct: 65, total: 65, percent: 100, passed: true, answered: 65 });
    expect(s.sections.map((x) => [x.id, x.correct, x.total])).toEqual([
      ['use', 10, 10],
      ['structure', 30, 30],
      ['reading', 13, 13],
      ['writing', 12, 12],
    ]);
  });

  it('scores an empty paper', () => {
    const s = scoreExam(exam, Array(65).fill(null));
    expect(s).toMatchObject({ correct: 0, percent: 0, passed: false, answered: 0 });
  });

  it('counts only correct answers, per section', () => {
    const a = correctAnswers();
    a[0] = wrong(a[0]!); // use
    a[11] = null; // structure, unanswered
    a[64] = wrong(a[64]!); // writing
    const s = scoreExam(exam, a);
    expect(s.correct).toBe(62);
    expect(s.answered).toBe(64);
    expect(s.sections[0]!.correct).toBe(9);
    expect(s.sections[1]!.correct).toBe(29);
    expect(s.sections[3]!.correct).toBe(11);
  });

  it('applies the pass mark on the exact ratio', () => {
    expect(isPass(33, 65, 50)).toBe(true); // 50.8 %
    expect(isPass(32, 65, 50)).toBe(false); // 49.2 %
    expect(isPass(39, 65, 60)).toBe(true); // exactly 60 %
    expect(isPass(38, 65, 60)).toBe(false);
    expect(isPass(0, 0, 50)).toBe(false);
    expect(percentOf(47, 65)).toBe(72);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('counts answered, unanswered and flagged', () => {
    const a: Answers = Array(65).fill(null);
    a[0] = 1;
    a[5] = 0;
    const f = Array(65).fill(false);
    f[3] = true;
    expect(counts(a, f)).toEqual({ answered: 2, unanswered: 63, flagged: 1 });
  });

  it('filters the review list', () => {
    const a = correctAnswers();
    a[2] = wrong(a[2]!);
    a[7] = null;
    const f = Array(65).fill(false);
    f[9] = true;
    expect(filterReview(flat, a, f, 'all')).toHaveLength(65);
    expect(filterReview(flat, a, f, 'wrong').map((x) => x.n)).toEqual([3]);
    expect(filterReview(flat, a, f, 'unanswered').map((x) => x.n)).toEqual([8]);
    expect(filterReview(flat, a, f, 'flagged').map((x) => x.n)).toEqual([10]);
  });
});

describe('timer maths', () => {
  it('computes the duration', () => {
    expect(durationMs(exam)).toBe(75 * 60_000);
  });
  it('ticks down and clamps at zero', () => {
    expect(tick(10_000, 3_000)).toBe(7_000);
    expect(tick(1_000, 5_000)).toBe(0);
    expect(tick(1_000, -500)).toBe(1_000);
  });
  it('formats the clock', () => {
    expect(formatClock(75 * 60_000)).toBe('1:15:00');
    expect(formatClock(59 * 60_000 + 59_000)).toBe('59:59');
    expect(formatClock(61_000)).toBe('1:01');
    expect(formatClock(500)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-5)).toBe('0:00');
  });
  it('rounds minutes up', () => {
    expect(minutesLeft(60_000)).toBe(1);
    expect(minutesLeft(60_001)).toBe(2);
    expect(minutesLeft(0)).toBe(0);
  });
  it('detects warning thresholds', () => {
    expect(crossedWarning(600_500, 599_500)).toBe(600_000);
    expect(crossedWarning(60_500, 59_500)).toBe(60_000);
    expect(crossedWarning(599_000, 598_000)).toBeNull();
    expect(crossedWarning(700_000, 30_000)).toBe(60_000); // jumped past both
    expect(crossedWarning(30_000, 0)).toBeNull(); // time-up is not a warning
  });
});

describe('attempt state', () => {
  it('creates a fresh attempt per mode', () => {
    const p = createAttempt(exam, 'practice', 1);
    expect(p.answers).toHaveLength(65);
    expect(p.remainingMs).toBeNull();
    const e = createAttempt(exam, 'exam', 1);
    expect(e.remainingMs).toBe(75 * 60_000);
    expect(attemptKey(exam.slug)).toBe('qayd:v1:exam-01');
  });

  it('round-trips through serialise/restore', () => {
    const s = createAttempt(exam, 'exam', 123);
    s.answers[4] = 2;
    s.flags[10] = true;
    s.current = 30;
    s.remainingMs = 1_234_567;
    s.seenSections = ['use', 'structure'];
    s.elapsedMs = 999;
    expect(restore(serialize(s), exam)).toEqual(s);
  });

  it('rejects corrupt or foreign state', () => {
    expect(restore(null, exam)).toBeNull();
    expect(restore('not json', exam)).toBeNull();
    expect(restore('[]', exam)).toBeNull();
    const s = createAttempt(exam, 'practice', 1);
    expect(restore(serialize({ ...s, slug: 'exam-02' }), exam)).toBeNull();
    expect(restore(serialize({ ...s, answers: s.answers.slice(1) }), exam)).toBeNull();
    expect(restore(JSON.stringify({ ...s, answers: [7, ...s.answers.slice(1)] }), exam)).toBeNull();
    expect(restore(serialize({ ...s, current: 65 }), exam)).toBeNull();
    expect(restore(JSON.stringify({ ...s, mode: 'exam', remainingMs: null }), exam)).toBeNull();
    expect(restore(JSON.stringify({ ...s, v: 2 }), exam)).toBeNull();
  });

  it('clamps an oversized remaining time and drops unknown sections', () => {
    const s = createAttempt(exam, 'exam', 1);
    const raw = JSON.stringify({ ...s, remainingMs: 10 ** 9, seenSections: ['use', 'bogus'] });
    const r = restore(raw, exam)!;
    expect(r.remainingMs).toBe(75 * 60_000);
    expect(r.seenSections).toEqual(['use']);
  });
});

describe('progress', () => {
  const res = (correct: number, date = 1) =>
    ({ correct, total: 65, percent: percentOf(correct, 65), mode: 'exam', date }) as const;

  it('keeps the best and the last result', () => {
    let p = recordResult({}, 'exam-01', res(40, 1));
    p = recordResult(p, 'exam-01', res(30, 2));
    expect(p['exam-01']!.best.correct).toBe(40);
    expect(p['exam-01']!.last.correct).toBe(30);
    expect(p['exam-01']!.attempts).toBe(2);
    p = recordResult(p, 'exam-01', res(50, 3));
    expect(p['exam-01']!.best.correct).toBe(50);
  });

  it('parses saved progress defensively', () => {
    expect(parseProgress(null)).toEqual({});
    expect(parseProgress('{bad')).toEqual({});
    expect(parseProgress('[1,2]')).toEqual({});
    const good = recordResult({}, 'exam-02', res(33));
    expect(parseProgress(JSON.stringify({ ...good, 'exam-03': { foo: 1 } }))).toEqual(good);
  });
});
