// Validates the question bank and the translation files. Exits with code 1 on any error,
// which makes `npm run build` fail (it runs this script as `prebuild`).
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Exam, ExamIndexEntry, Question } from '../src/lib/types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const examsDir = join(root, 'src/data/exams');
const i18nDir = join(root, 'src/i18n');

const errors: string[] = [];
const warnings: string[] = [];
const err = (m: string) => errors.push(m);
const warn = (m: string) => warnings.push(m);

const EXPECTED_SECTIONS = [
  { id: 'use', range: [1, 10] },
  { id: 'structure', range: [11, 40] },
  { id: 'reading', range: [41, 53] },
  { id: 'writing', range: [54, 65] },
] as const;
const WRITING_PARTS = { completion: 5, linking: 3, error: 4 } as const;
const TOTAL = 65;

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

function checkQuestion(where: string, q: Question) {
  if (!q.prompt || typeof q.prompt !== 'string') err(`${where}: empty prompt`);
  if (!Array.isArray(q.options) || q.options.length !== 4) err(`${where}: needs exactly 4 options`);
  else {
    if (q.options.some((o) => typeof o !== 'string' || !o.trim())) err(`${where}: empty option`);
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) err(`${where}: duplicate options`);
  }
  if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) err(`${where}: answer ${q.answer} out of range 0-3`);
  if (q.type === 'error') {
    const segs = q.parts.filter((p) => p.seg !== undefined);
    if (segs.length !== 4) err(`${where}: error item has ${segs.length} segments, expected 4`);
    segs.forEach((p, i) => {
      if (p.seg !== i) err(`${where}: segment ${i} has seg=${p.seg}`);
      if (q.options[i] !== p.text) err(`${where}: option ${i} "${q.options[i]}" does not match segment "${p.text}"`);
    });
    const joined = q.parts.map((p) => p.text).join('').trim();
    if (joined !== q.prompt.trim()) err(`${where}: parts do not join up to the prompt`);
  } else if (q.type !== 'mcq') {
    err(`${where}: unknown type ${(q as { type: string }).type}`);
  }
}

function checkExam(file: string, exam: Exam) {
  const w = file;
  if (exam.durationMinutes !== 75) warn(`${w}: durationMinutes is ${exam.durationMinutes}`);
  if (exam.totalQuestions !== TOTAL) err(`${w}: totalQuestions is ${exam.totalQuestions}, expected ${TOTAL}`);
  if (!(exam.passMarkPercent > 0 && exam.passMarkPercent <= 100)) err(`${w}: bad passMarkPercent`);
  if (exam.slug !== file.replace(/\.json$/, '')) err(`${w}: slug "${exam.slug}" does not match the file name`);
  if (!Array.isArray(exam.sections) || exam.sections.length !== 4) {
    err(`${w}: expected 4 sections, found ${exam.sections?.length}`);
    return;
  }
  let expectedN = 1;
  exam.sections.forEach((s, i) => {
    const exp = EXPECTED_SECTIONS[i]!;
    const sw = `${w} [${s.id}]`;
    if (s.id !== exp.id) err(`${sw}: section ${i + 1} should be "${exp.id}"`);
    if (s.range?.[0] !== exp.range[0] || s.range?.[1] !== exp.range[1])
      err(`${sw}: range ${JSON.stringify(s.range)}, expected ${JSON.stringify(exp.range)}`);
    if (!s.title || !s.titleAr || !s.instructions) err(`${sw}: missing title, titleAr or instructions`);
    for (const g of s.groups) {
      for (const q of g.questions) {
        const qw = `${sw} Q${q.n}`;
        if (q.n !== expectedN) err(`${qw}: expected question number ${expectedN}`);
        expectedN = q.n + 1;
        if (q.n < s.range[0] || q.n > s.range[1]) err(`${qw}: outside section range`);
        checkQuestion(qw, q);
        if (q.type === 'error' && !(s.id === 'writing' && g.part === 'error')) err(`${qw}: error item outside writing/error`);
        if (s.id === 'writing' && g.part === 'error' && q.type !== 'error') err(`${qw}: writing/error item is not type "error"`);
      }
    }
    if (s.id === 'reading') {
      const ps = s.groups.filter((g) => g.passage);
      if (ps.length !== 2 || s.groups.length !== 2) err(`${sw}: expected 2 passages, found ${ps.length}`);
      ps.forEach((g, pi) => {
        if (!g.passage?.text?.trim()) err(`${sw}: passage ${pi + 1} has no text`);
        if (g.questions.length === 0) err(`${sw}: passage ${pi + 1} has no questions`);
      });
    }
    if (s.id === 'writing') {
      for (const [part, count] of Object.entries(WRITING_PARTS)) {
        const g = s.groups.find((x) => x.part === part);
        if (!g) err(`${sw}: missing part "${part}"`);
        else if (g.questions.length !== count) err(`${sw}: part "${part}" has ${g.questions.length} questions, expected ${count}`);
      }
    }
  });
  if (expectedN - 1 !== TOTAL) err(`${w}: has ${expectedN - 1} questions, expected ${TOTAL}`);
}

/* ---------------- exams ---------------- */
const files = readdirSync(examsDir).filter((f) => /^exam-\d{2}\.json$/.test(f)).sort();
if (files.length !== 25) err(`expected 25 exam files, found ${files.length}`);
const exams = new Map<string, Exam>();
for (const f of files) {
  try {
    const exam = readJson<Exam>(join(examsDir, f));
    exams.set(exam.slug, exam);
    checkExam(f, exam);
  } catch (e) {
    err(`${f}: cannot be parsed (${(e as Error).message})`);
  }
}

const index = readJson<ExamIndexEntry[]>(join(examsDir, 'index.json'));
if (index.length !== files.length) err(`index.json lists ${index.length} exams, found ${files.length} files`);
index.forEach((entry, i) => {
  const exam = exams.get(entry.slug);
  if (!exam) return err(`index.json: "${entry.slug}" has no exam file`);
  if (entry.id !== i + 1) err(`index.json: entry ${i} has id ${entry.id}`);
  for (const k of ['id', 'title', 'titleAr', 'durationMinutes', 'totalQuestions', 'passMarkPercent'] as const) {
    if (entry[k] !== exam[k]) err(`index.json: ${entry.slug}.${k} does not match the exam file`);
  }
});

/* ---------------- translations ---------------- */
type Msg = string | Record<string, string>;
const PLURAL = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const placeholders = (m: Msg) =>
  [...new Set((typeof m === 'string' ? m : Object.values(m).join(' ')).match(/\{\w+\}/g) ?? [])].sort().join(',');

const dicts = readdirSync(i18nDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({ file: f, dict: readJson<Record<string, Msg>>(join(i18nDir, f)) }));
const base = dicts.find((d) => d.file === 'ar.json');
if (!base) err('src/i18n/ar.json is missing');
for (const { file, dict } of dicts) {
  for (const [k, v] of Object.entries(dict)) {
    if (typeof v === 'object') {
      if (!('other' in v)) err(`i18n/${file}: plural "${k}" has no "other" form`);
      for (const cat of Object.keys(v)) if (!PLURAL.has(cat)) err(`i18n/${file}: plural "${k}" has unknown form "${cat}"`);
    } else if (typeof v !== 'string' || !v.trim()) err(`i18n/${file}: "${k}" is empty`);
  }
  if (!base || file === base.file) continue;
  const a = Object.keys(base.dict);
  const b = Object.keys(dict);
  for (const k of a) if (!(k in dict)) err(`i18n/${file}: missing key "${k}"`);
  for (const k of b) if (!(k in base.dict)) err(`i18n/${file}: extra key "${k}" (not in ar.json)`);
  for (const k of a) {
    const x = base.dict[k];
    const y = dict[k];
    if (x === undefined || y === undefined) continue;
    if (typeof x !== typeof y) err(`i18n/${file}: "${k}" is ${typeof y}, ar.json has ${typeof x}`);
    else if (placeholders(x) !== placeholders(y)) err(`i18n/${file}: "${k}" placeholders differ from ar.json`);
  }
}

/* ---------------- report ---------------- */
for (const w of warnings) console.warn(`warning: ${w}`);
if (errors.length) {
  console.error(`\nvalidate-data: ${errors.length} error(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(
  `validate-data: OK (${exams.size} exams, ${exams.size * TOTAL} questions; ${dicts.length} locales with ${base ? Object.keys(base.dict).length : 0} keys each)`,
);
