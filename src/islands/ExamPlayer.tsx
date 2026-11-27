// The exam player: the only client-side island on the site.
// It receives the current exam and the UI strings as props (no client fetch).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Exam, OptionIndex, Question, Section } from '../lib/types';
import {
  LETTERS,
  PROGRESS_KEY,
  STORAGE_PREFIX,
  attemptKey,
  counts,
  createAttempt,
  crossedWarning,
  durationMs,
  filterReview,
  flatten,
  formatClock,
  paragraphs,
  parseProgress,
  passages,
  recordResult,
  restore,
  roman,
  scoreExam,
  serialize,
  splitGap,
  tick,
  type AttemptState,
  type FlatQuestion,
  type Mode,
  type ReviewFilter,
} from '../lib/exam';
import { load, remove, save } from '../lib/storage';
import { createT, type Message, type TFunction } from '../i18n/t';
import { Book, Check, Clock, Cross, Dash, Flag, Grid, Next, Prev } from './icons';

interface Props {
  exam: Exam;
  locale: 'ar' | 'en';
  messages: Record<string, Message>;
  homeHref: string;
  nextHref: string | null;
}

type Phase = 'start' | 'resume' | 'run' | 'results';
type Setter = (fn: (s: AttemptState | null) => AttemptState | null) => void;

const CARRY_KEY = `${STORAGE_PREFIX}carry`;
const UI_KEY = `${STORAGE_PREFIX}ui`;
const PROBE_KEY = `${STORAGE_PREFIX}probe`;
const WARN10 = 10 * 60_000;
const DESKTOP = '(min-width: 1024px)';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function useMedia(query: string): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const h = () => setM(mq.matches);
    h();
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [query]);
  return m;
}

function Modal(p: { open: boolean; onClose: () => void; label: string; class?: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p.open && !d.open) d.showModal();
    else if (!p.open && d.open) d.close();
  }, [p.open]);
  return (
    <dialog
      ref={ref}
      class={p.class}
      aria-label={p.label}
      onClose={p.onClose}
      onClick={(e) => e.target === ref.current && p.onClose()}
    >
      {p.children}
    </dialog>
  );
}

/** English text with "___" gaps rendered as visible blanks. */
function Prompt({ text }: { text: string }) {
  const parts = splitGap(text);
  return (
    <>
      {parts.map((chunk, i) => (
        <>
          {chunk}
          {i < parts.length - 1 && (
            <span class="gap">
              <span class="visually-hidden">(blank)</span>
            </span>
          )}
        </>
      ))}
    </>
  );
}

/** Error-identification sentence: underlined segments with a small letter; optionally linked to radio inputs. */
function ErrorSentence({ q, idPrefix }: { q: Extract<Question, { type: 'error' }>; idPrefix?: string }) {
  return (
    <>
      {q.parts.map((p) =>
        p.seg === undefined ? (
          p.text
        ) : (
          <span class="seg">
            {idPrefix ? <label for={`${idPrefix}${p.seg}`}>{p.text}</label> : <u>{p.text}</u>}
            <span class="seg-l" aria-hidden="true">
              {LETTERS[p.seg]}
            </span>
            <span class="visually-hidden"> ({LETTERS[p.seg]})</span>
          </span>
        ),
      )}
    </>
  );
}

function QuestionText({ q, idPrefix }: { q: Question; idPrefix?: string }) {
  return q.type === 'error' ? <ErrorSentence q={q} idPrefix={idPrefix} /> : <Prompt text={q.prompt} />;
}

function PassageText({ text }: { text: string }) {
  return (
    <>
      {paragraphs(text).map((p) => (
        <p>{p}</p>
      ))}
    </>
  );
}

function explanationFor(q: Question, locale: string, t: TFunction) {
  if (locale === 'en' && q.explanationEn) return { text: q.explanationEn, lang: 'en', label: t('p.explanationEn') };
  if (q.explanation) return { text: q.explanation, lang: 'ar', label: t('p.explanation') };
  if (q.explanationEn) return { text: q.explanationEn, lang: 'en', label: t('p.explanation') };
  return null;
}

function Explanation({ q, locale, t }: { q: Question; locale: string; t: TFunction }) {
  const e = explanationFor(q, locale, t);
  if (!e) return null;
  return (
    <div class="expl">
      <p class="expl-label">{e.label}</p>
      <p class="expl-text" lang={e.lang} dir={e.lang === 'ar' ? 'rtl' : 'ltr'}>
        {e.text}
      </p>
    </div>
  );
}

function SectionName({ s, locale }: { s: Section; locale: string }) {
  return locale === 'ar' ? (
    <>
      {s.titleAr}{' '}
      <span class="en sec-en" lang="en">
        {s.title}
      </span>
    </>
  ) : (
    <>{s.title}</>
  );
}

const optionLabel = (q: Question, i: number) => `(${LETTERS[i]}) ${q.options[i]}`;

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */

export default function ExamPlayer({ exam, locale, messages, homeHref, nextHref }: Props) {
  const t = useMemo(() => createT(locale, messages), [locale, messages]);
  const flat = useMemo(() => flatten(exam), [exam]);
  const texts = useMemo(() => passages(exam), [exam]);
  const total = flat.length;
  const key = attemptKey(exam.slug);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  const [phase, setPhase] = useState<Phase>('start');
  const [st, setSt] = useState<AttemptState | null>(null);
  const [saved, setSaved] = useState<AttemptState | null>(null);
  const [mode, setMode] = useState<Mode>('practice');
  const [storageOk, setStorageOk] = useState(true);
  const [notice, setNotice] = useState('');
  const [instrOpen, setInstrOpen] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [passageOpen, setPassageOpen] = useState(true);
  const isDesktop = useMedia(DESKTOP);

  const stRef = useRef(st);
  stRef.current = st;
  const rootRef = useRef<HTMLDivElement>(null);
  const qRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef(false);
  const prevRemaining = useRef<number | null>(null);

  // Restore saved state once, on the client.
  useEffect(() => {
    const ok = save(PROBE_KEY, '1');
    remove(PROBE_KEY);
    setStorageOk(ok);
    try {
      const ui = JSON.parse(load(UI_KEY) || '{}') as { passageOpen?: boolean };
      if (typeof ui.passageOpen === 'boolean') setPassageOpen(ui.passageOpen);
    } catch {
      /* ignore */
    }
    let carry = false;
    try {
      carry = sessionStorage.getItem(CARRY_KEY) === '1';
      sessionStorage.removeItem(CARRY_KEY);
    } catch {
      /* ignore */
    }
    const s = restore(load(key), exam);
    if (!s) return;
    if (s.submitted) {
      setSt(s);
      setPhase('results');
    } else if (carry) {
      // Came here through the language switcher: continue silently.
      setSt(s);
      setPhase('run');
    } else {
      setSaved(s);
      setPhase('resume');
    }
  }, []);

  // Autosave every change synchronously after render, and once more when the page is hidden or closed.
  useLayoutEffect(() => {
    if (st) save(key, serialize(st));
  }, [st]);
  useEffect(() => {
    const flush = () => stRef.current && save(key, serialize(stRef.current));
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  // Clock: elapsed time in both modes, countdown in exam mode.
  useEffect(() => {
    if (phase !== 'run') return;
    let last = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      setSt((s) => {
        if (!s || s.submitted) return s;
        const next = { ...s, elapsedMs: s.elapsedMs + Math.max(0, dt) };
        if (s.mode === 'exam' && s.remainingMs !== null) next.remainingMs = tick(s.remainingMs, dt);
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  // Warnings at 10 and 1 minutes; auto-submit at 0.
  const remaining = st?.remainingMs ?? null;
  useEffect(() => {
    if (phase !== 'run' || remaining === null) {
      prevRemaining.current = remaining;
      return;
    }
    const prev = prevRemaining.current;
    prevRemaining.current = remaining;
    if (remaining <= 0) {
      setNotice(t('p.timeUp'));
      submit();
      return;
    }
    if (prev !== null) {
      const w = crossedWarning(prev, remaining);
      if (w !== null) setNotice(t(w === WARN10 ? 'p.warn10' : 'p.warn1'));
    }
  }, [remaining, phase]);

  // Hide a warning after a while (but keep the time-up message).
  useEffect(() => {
    if (!notice || phase !== 'run') return;
    const id = window.setTimeout(() => setNotice(''), 12_000);
    return () => window.clearTimeout(id);
  }, [notice, phase]);

  // When submitted during this session: save progress, show results.
  const submittedNow = st?.submitted === true && phase === 'run';
  useEffect(() => {
    const s = stRef.current;
    if (!submittedNow || !s) return;
    const sc = scoreExam(exam, s.answers);
    const progress = recordResult(parseProgress(load(PROGRESS_KEY)), exam.slug, {
      correct: sc.correct,
      total: sc.total,
      percent: sc.percent,
      mode: s.mode,
      date: Date.now(),
    });
    save(PROGRESS_KEY, JSON.stringify(progress));
    setConfirmOpen(false);
    setPaletteOpen(false);
    setPhase('results');
    scrollTop();
  }, [submittedNow]);

  // Move focus to the new question after navigation.
  const current = st?.current ?? 0;
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    const el = qRef.current;
    if (el) {
      const top = el.getBoundingClientRect().top;
      if (top < 0 || top > window.innerHeight * 0.6) el.scrollIntoView({ block: 'start' });
    }
    headRef.current?.focus({ preventScroll: true });
  }, [current]);

  // Keyboard shortcuts (registered once; active only while answering).
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'run') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
      if (el && el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'radio') return;
      const s = stRef.current;
      if (!s || s.submitted) return;
      const k = e.key.toLowerCase();
      const idx = k.length === 1 ? Math.max('abcd'.indexOf(k), '1234'.indexOf(k)) : -1;
      if (idx >= 0) {
        e.preventDefault();
        answer(s.current, idx as OptionIndex);
      } else if (k === 'f') {
        e.preventDefault();
        toggleFlag(s.current);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const forward = (e.key === 'ArrowRight') === (dir === 'ltr');
        go(s.current + (forward ? 1 : -1));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /* ---------------- actions ---------------- */

  function scrollTop() {
    const el = rootRef.current;
    if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 16) });
  }

  /** Marks the section of question i as seen (its instructions open only on the first visit). */
  function withSection(s: AttemptState, i: number): AttemptState {
    const sec = flat[i]!.sectionId;
    return s.seenSections.includes(sec) ? s : { ...s, seenSections: [...s.seenSections, sec] };
  }

  function openInstructions(s: AttemptState, i: number) {
    const sec = flat[i]!.sectionId;
    setInstrOpen(s.seenSections.includes(sec) ? null : sec);
  }

  function begin(m: Mode) {
    remove(key);
    const fresh = createAttempt(exam, m, Date.now());
    openInstructions(fresh, 0);
    const s = withSection(fresh, 0);
    prevRemaining.current = s.remainingMs;
    setSt(s);
    setSaved(null);
    setNotice('');
    setPhase('run');
    scrollTop();
  }

  function resume() {
    if (!saved) return;
    openInstructions(saved, saved.current);
    const s = withSection(saved, saved.current);
    prevRemaining.current = s.remainingMs;
    setSt(s);
    setSaved(null);
    setPhase('run');
  }

  function restart() {
    remove(key);
    setSaved(null);
    setSt(null);
    setPhase('start');
  }

  const update: Setter = (fn) => setSt((s) => (s && !s.submitted ? fn(s) : s));

  function answer(i: number, opt: OptionIndex) {
    update((s) => {
      if (!s || (s.mode === 'practice' && s.answers[i] !== null) || s.answers[i] === opt) return s;
      const answers = s.answers.slice();
      answers[i] = opt;
      return { ...s, answers };
    });
  }

  function resetAnswer(i: number) {
    update((s) => {
      if (!s) return s;
      const answers = s.answers.slice();
      answers[i] = null;
      return { ...s, answers };
    });
  }

  function toggleFlag(i: number) {
    update((s) => {
      if (!s) return s;
      const flags = s.flags.slice();
      flags[i] = !flags[i];
      return { ...s, flags };
    });
  }

  function go(i: number) {
    const s = stRef.current;
    if (!s || i < 0 || i >= total || i === s.current) return;
    focusNext.current = true;
    openInstructions(s, i);
    update((x) => (x ? withSection({ ...x, current: i }, i) : x));
  }

  function submit() {
    update((s) => (s ? { ...s, submitted: true, submittedAt: Date.now() } : s));
  }

  function retake() {
    remove(key);
    setSt(null);
    setNotice('');
    setPhase('start');
    scrollTop();
  }

  function togglePassage(open: boolean) {
    setPassageOpen(open);
    save(UI_KEY, JSON.stringify({ passageOpen: open }));
  }

  /* ---------------- views ---------------- */

  const examTitle = locale === 'ar' ? exam.titleAr : exam.title;
  const summary = t('p.summary', {
    questions: t('count.questions', { count: exam.totalQuestions }),
    minutes: t('count.minutes', { count: exam.durationMinutes }),
  });

  let body: ComponentChildren;

  if (phase === 'start' || !st) {
    if (phase === 'resume' && saved) {
      const c = counts(saved.answers, saved.flags);
      body = (
        <div class="card panel">
          <h2>{t('p.resume.title')}</h2>
          <p>
            {t('p.resume.text', {
              answered: c.answered,
              total,
              mode: t(saved.mode === 'exam' ? 'p.mode.exam' : 'p.mode.practice'),
            })}
            {saved.mode === 'exam' && saved.remainingMs !== null && (
              <>
                {' '}
                {t('p.timer')}:{' '}
                <span dir="ltr" class="tnum">
                  {formatClock(saved.remainingMs)}
                </span>
              </>
            )}
          </p>
          <div class="row">
            <button type="button" class="btn" onClick={resume}>
              {t('p.resume.continue')}
            </button>
            <button type="button" class="btn btn-secondary" onClick={restart}>
              {t('p.resume.restart')}
            </button>
          </div>
        </div>
      );
    } else {
      body = (
        <div class="card panel start">
          <p class="summary">{summary}</p>
          <h2 class="visually-hidden">{t('p.sectionsLabel')}</h2>
          <ol class="sec-list" aria-label={t('p.sectionsLabel')}>
            {exam.sections.map((s) => (
              <li>
                <span class="sec-name">{locale === 'ar' ? s.titleAr : s.title}</span>
                {locale === 'ar' && (
                  <span class="sec-en" lang="en" dir="ltr">
                    {s.title}
                  </span>
                )}
                <span class="sec-range">
                  {s.range[0]}–{s.range[1]}
                </span>
              </li>
            ))}
          </ol>
          <fieldset class="modes">
            <legend>{t('p.chooseMode')}</legend>
            {(['practice', 'exam'] as const).map((m) => (
              <label class={`mode${mode === m ? ' sel' : ''}`}>
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} />
                <span>
                  <strong>{t(`p.mode.${m}`)}</strong>
                  <span>{t(`p.mode.${m}Desc`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {!storageOk && <p class="warn-text">{t('p.storageOff')}</p>}
          <button type="button" class="btn btn-lg" onClick={() => begin(mode)} data-testid="begin">
            {t('p.begin')}
          </button>
        </div>
      );
    }
  } else if (phase === 'results') {
    body = (
      <Results
        exam={exam}
        flat={flat}
        texts={texts}
        st={st}
        t={t}
        locale={locale}
        homeHref={homeHref}
        nextHref={nextHref}
        onRetake={retake}
      />
    );
  } else {
    const fq = flat[st.current]!;
    const section = exam.sections[fq.sectionIndex]!;
    const c = counts(st.answers, st.flags);
    const rem = st.remainingMs;
    const timerClass = rem === null ? '' : rem <= 60_000 ? ' critical' : rem <= WARN10 ? ' low' : '';
    const isReading = fq.passageIndex !== undefined;
    const passageText = isReading ? texts[fq.passageIndex!]! : '';
    const passageLabel = isReading ? t('p.passage', { roman: roman(fq.passageIndex!) }) : '';

    const question = (
      <QuestionCard
        fq={fq}
        st={st}
        section={section}
        total={total}
        t={t}
        locale={locale}
        instrOpen={instrOpen === fq.sectionId}
        headRef={headRef}
        onAnswer={(o) => answer(fq.index, o)}
        onReset={() => resetAnswer(fq.index)}
      />
    );

    const palette = (
      <Palette
        exam={exam}
        flat={flat}
        st={st}
        t={t}
        locale={locale}
        onGo={(i) => {
          setPaletteOpen(false);
          go(i);
        }}
      />
    );

    body = (
      <>
        <div class="topbar">
          <div class="tb-row">
            <div class="tb-title">
              <span class="tb-model">{examTitle}</span>
              <span class="tb-sec">
                <SectionName s={section} locale={locale} />
              </span>
            </div>
            {rem !== null && (
              <div class={`timer${timerClass}`} role="timer" aria-label={t('p.timer')}>
                <Clock />
                <span>{formatClock(rem)}</span>
              </div>
            )}
          </div>
          <div class="tb-row">
            <div class="prog">
              <div
                class="meter"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={c.answered}
                aria-label={t('p.progress', { answered: c.answered, total })}
              >
                <span style={{ inlineSize: `${(c.answered / total) * 100}%` }} />
              </div>
              <span class="prog-txt" aria-hidden="true">
                {c.answered}/{total}
              </span>
            </div>
            {!isDesktop && (
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                aria-haspopup="dialog"
                onClick={() => setPaletteOpen(true)}
                data-testid="palette-open"
              >
                <Grid />
                <span class="pal-btn-text">{t('p.palette')}</span>
              </button>
            )}
            <button type="button" class="btn btn-sm" onClick={() => setConfirmOpen(true)} data-testid="finish">
              {t('p.finish')}
            </button>
          </div>
          <div class="notice" role="status" aria-live="polite">
            {notice}
          </div>
        </div>

        <div class="run">
          <div class="main-col" ref={qRef}>
            {isReading && isDesktop ? (
              <div class="split" dir="ltr">
                <aside class="card passage en" lang="en" aria-label={passageLabel} tabIndex={0}>
                  <h3 class="p-label">{passageLabel}</h3>
                  <PassageText text={passageText} />
                </aside>
                <div dir={dir}>{question}</div>
              </div>
            ) : (
              <>
                {isReading && (
                  <details
                    class="card passage-m"
                    open={passageOpen}
                    onToggle={(e) => togglePassage((e.currentTarget as HTMLDetailsElement).open)}
                  >
                    <summary>
                      <Book />
                      <span lang="en">{passageLabel}</span>
                    </summary>
                    <div class="p-body en" lang="en" tabIndex={0}>
                      <PassageText text={passageText} />
                    </div>
                  </details>
                )}
                {question}
              </>
            )}

            <div class="q-nav">
              <button
                type="button"
                class="btn btn-secondary prev"
                disabled={st.current === 0}
                onClick={() => go(st.current - 1)}
              >
                <Prev />
                {t('p.prev')}
              </button>
              <button
                type="button"
                class="btn btn-secondary flag"
                aria-pressed={st.flags[st.current] ? 'true' : 'false'}
                onClick={() => toggleFlag(st.current)}
              >
                <Flag />
                <span class="flag-text">{t('p.flag')}</span>
              </button>
              {st.current < total - 1 ? (
                <button type="button" class="btn next" onClick={() => go(st.current + 1)} data-testid="next">
                  {t('p.next')}
                  <Next />
                </button>
              ) : (
                <button type="button" class="btn next" onClick={() => setConfirmOpen(true)}>
                  {t('p.finish')}
                </button>
              )}
            </div>
            <p class="kbd-hint">{t('p.shortcuts')}</p>
          </div>

          {isDesktop && (
            <aside class="card side" aria-label={t('p.palette')}>
              <h2 class="pal-title visually-hidden">{t('p.palette')}</h2>
              {palette}
            </aside>
          )}
        </div>

        {!isDesktop && (
          <Modal open={paletteOpen} onClose={() => setPaletteOpen(false)} label={t('p.palette')} class="sheet">
            <div class="sheet-head">
              <h2>{t('p.palette')}</h2>
              <button type="button" class="btn btn-ghost btn-sm" onClick={() => setPaletteOpen(false)}>
                <Cross />
                <span class="visually-hidden">{t('p.close')}</span>
              </button>
            </div>
            <div class="sheet-body">{palette}</div>
          </Modal>
        )}

        <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} label={t('p.confirm.title')}>
          <div class="dlg" data-testid="confirm">
            <h2>{t('p.confirm.title')}</h2>
            <ul>
              <li>
                {c.unanswered === 0
                  ? t('p.confirm.allAnswered')
                  : t('p.confirm.unanswered', { count: c.unanswered })}
              </li>
              <li>{t('p.confirm.flagged', { count: c.flagged })}</li>
            </ul>
            <div class="row">
              <button type="button" class="btn" onClick={submit} data-testid="confirm-submit">
                {t('p.confirm.submit')}
              </button>
              <button type="button" class="btn btn-secondary" onClick={() => setConfirmOpen(false)}>
                {t('p.confirm.cancel')}
              </button>
            </div>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <div class="player" ref={rootRef} data-phase={phase}>
      {body}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Question card                                                       */
/* ------------------------------------------------------------------ */

interface QuestionCardProps {
  fq: FlatQuestion;
  st: AttemptState;
  section: Section;
  total: number;
  t: TFunction;
  locale: string;
  instrOpen: boolean;
  headRef: { current: HTMLHeadingElement | null };
  onAnswer: (o: OptionIndex) => void;
  onReset: () => void;
}

function QuestionCard({ fq, st, section, total, t, locale, instrOpen, headRef, onAnswer, onReset }: QuestionCardProps) {
  const q = fq.q;
  const a = st.answers[fq.index] ?? null;
  const practice = st.mode === 'practice';
  const locked = practice && a !== null;
  const idPrefix = `q${fq.n}o`;
  const ok = a === q.answer;

  return (
    <article class="card qcard" aria-labelledby="q-heading">
      <div class="q-head">
        <h2 class="q-num" id="q-heading" tabIndex={-1} ref={headRef}>
          {t('p.questionOf', { n: fq.n, total })}
        </h2>
        <span class="q-sec">{locale === 'ar' ? section.titleAr : section.title}</span>
      </div>

      <details class="instr" key={`i${fq.n}`} open={instrOpen}>
        <summary>{t('p.instructions')}</summary>
        <p class="en" lang="en">
          {section.instructions}
        </p>
      </details>
      {fq.partInstructions && (
        <p class="part-instr en" lang="en">
          {fq.partInstructions}
        </p>
      )}

      <fieldset class="opts en" lang="en" dir="ltr" key={`f${fq.n}`}>
        <legend class="prompt">
          <QuestionText q={q} idPrefix={idPrefix} />
        </legend>
        {q.options.map((o, i) => {
          const chosen = a === i;
          let cls = 'opt';
          let mark = null;
          if (locked && i === q.answer) {
            cls += ' ok';
            mark = <Check class="mark" />;
          } else if (locked && chosen) {
            cls += ' bad';
            mark = <Cross class="mark" />;
          } else if (chosen) cls += ' sel';
          if (locked) cls += ' locked';
          return (
            <label class={cls} for={`${idPrefix}${i}`}>
              <input
                type="radio"
                id={`${idPrefix}${i}`}
                name={`q${fq.n}`}
                value={i}
                checked={chosen}
                disabled={locked && !chosen}
                onChange={() => onAnswer(i as OptionIndex)}
              />
              <span class="letter" aria-hidden="true">
                {LETTERS[i]}
              </span>
              <span class="otext">
                <span class="visually-hidden">({LETTERS[i]}) </span>
                {o}
              </span>
              {mark}
            </label>
          );
        })}
      </fieldset>

      <div class="fb-region" role="status" aria-live="polite" data-testid="feedback">
        {locked && (
          <div class={`fb ${ok ? 'ok' : 'bad'}`} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
            <p class="fb-title">
              {ok ? <Check /> : <Cross />}
              {ok ? t('p.correct') : t('p.incorrect')}
            </p>
            {!ok && (
              <p>
                {t('p.answerIs')}{' '}
                <span class="en" lang="en">
                  {optionLabel(q, q.answer)}
                </span>
              </p>
            )}
            <Explanation q={q} locale={locale} t={t} />
            <button type="button" class="btn btn-secondary btn-sm" onClick={onReset}>
              {t('p.tryAgain')}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

function Palette(p: {
  exam: Exam;
  flat: FlatQuestion[];
  st: AttemptState;
  t: TFunction;
  locale: string;
  onGo: (i: number) => void;
}) {
  const { exam, flat, st, t, locale, onGo } = p;
  const sep = locale === 'ar' ? '، ' : ', ';
  return (
    <div class="palette" data-testid="palette">
      <ul class="legend">
        <li>
          <i /> {t('p.state.unanswered')}
        </li>
        <li>
          <i class="answered" /> {t('p.state.answered')}
        </li>
        <li>
          <i class="flagged" /> {t('p.state.flagged')}
        </li>
        <li>
          <i class="current" /> {t('p.state.current')}
        </li>
      </ul>
      {exam.sections.map((s, si) => (
        <div class="pal-sec">
          <h3 class="pal-h">{locale === 'ar' ? s.titleAr : s.title}</h3>
          <ol class="pal-grid">
            {flat
              .filter((f) => f.sectionIndex === si)
              .map((f) => {
                const answered = st.answers[f.index] !== null;
                const flagged = st.flags[f.index] === true;
                const cur = st.current === f.index;
                const state = [
                  t(answered ? 'p.state.answered' : 'p.state.unanswered'),
                  flagged ? t('p.state.flagged') : '',
                  cur ? t('p.state.current') : '',
                ]
                  .filter(Boolean)
                  .join(sep);
                const cls = [cur ? 'current' : answered ? 'answered' : '', flagged ? 'flagged' : '']
                  .filter(Boolean)
                  .join(' ');
                return (
                  <li>
                    <button
                      type="button"
                      class={cls}
                      aria-current={cur ? 'step' : undefined}
                      aria-label={t('p.goto', { n: f.n, state })}
                      onClick={() => onGo(f.index)}
                      data-n={f.n}
                    >
                      {f.n}
                    </button>
                  </li>
                );
              })}
          </ol>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

function Results(p: {
  exam: Exam;
  flat: FlatQuestion[];
  texts: string[];
  st: AttemptState;
  t: TFunction;
  locale: string;
  homeHref: string;
  nextHref: string | null;
  onRetake: () => void;
}) {
  const { exam, flat, texts, st, t, locale, homeHref, nextHref, onRetake } = p;
  const sc = useMemo(() => scoreExam(exam, st.answers), [exam, st.answers]);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headRef.current?.focus({ preventScroll: true }), []);
  const items = filterReview(flat, st.answers, st.flags, filter);
  const timeTaken = st.mode === 'exam' ? durationMs(exam) - (st.remainingMs ?? 0) : st.elapsedMs;
  const filters: ReviewFilter[] = ['all', 'wrong', 'unanswered', 'flagged'];

  return (
    <section class="results" data-testid="results">
      <div class="card res-summary">
        <h2 ref={headRef} tabIndex={-1}>
          {t('r.title')}
        </h2>
        <p class="big" data-testid="score">
          {sc.correct}/{sc.total} = {sc.percent}%
        </p>
        <p class="visually-hidden">{t('r.score', { correct: sc.correct, total: sc.total })}</p>
        <p class={`verdict ${sc.passed ? 'pass' : 'fail'}`}>
          {sc.passed ? <Check /> : <Cross />}
          {sc.passed ? t('r.pass') : t('r.fail')}
        </p>
        <p class="res-note">
          {t('r.passMark', { pass: exam.passMarkPercent })} {t('r.note')}
        </p>
        {st.mode === 'exam' && (
          <p class="res-note">
            {t('r.time', { time: '' })}
            <span dir="ltr">{formatClock(timeTaken)}</span>
          </p>
        )}
      </div>

      <div class="card res-sec">
        <h3>{t('r.sections')}</h3>
        <ul>
          {sc.sections.map((s, i) => (
            <li>
              <span>
                <SectionName s={exam.sections[i]!} locale={locale} />
              </span>
              <span class="val">
                {s.correct}/{s.total}
              </span>
              <span class="meter" aria-hidden="true">
                <span style={{ inlineSize: `${(s.correct / s.total) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div class="res-actions">
        <button type="button" class="btn" onClick={onRetake}>
          {t('r.retake')}
        </button>
        {nextHref && (
          <a class="btn btn-secondary" href={nextHref}>
            {t('r.next')}
            <Next />
          </a>
        )}
        <a class="btn btn-ghost" href={homeHref}>
          {t('r.back')}
        </a>
      </div>

      <section aria-labelledby="review-title">
        <h3 id="review-title">{t('r.review')}</h3>
        <div class="filters" role="group" aria-label={t('r.filterLabel')}>
          {filters.map((f) => (
            <button type="button" aria-pressed={filter === f ? 'true' : 'false'} onClick={() => setFilter(f)}>
              {t(`r.filter.${f}`)}
              <span class="n">{filterReview(flat, st.answers, st.flags, f).length}</span>
            </button>
          ))}
        </div>
        {items.length === 0 ? (
          <p>{t('r.empty')}</p>
        ) : (
          <ol class="review">
            {items.map((fq) => (
              <ReviewItem fq={fq} st={st} texts={texts} t={t} locale={locale} />
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}

function ReviewItem({ fq, st, texts, t, locale }: { fq: FlatQuestion; st: AttemptState; texts: string[]; t: TFunction; locale: string }) {
  const q = fq.q;
  const a = st.answers[fq.index] ?? null;
  const status = a === null ? 'none' : a === q.answer ? 'ok' : 'bad';
  return (
    <li class={`card rv ${status}`}>
      <div class="rv-head">
        <h4 class="q-num">{t('p.question', { n: fq.n })}</h4>
        <span class="rv-status">
          {status === 'ok' ? <Check /> : status === 'bad' ? <Cross /> : <Dash />}
          {status === 'ok' ? t('p.correct') : status === 'bad' ? t('p.incorrect') : t('r.noAnswer')}
        </span>
        {st.flags[fq.index] && (
          <span class="rv-flag">
            <Flag /> {t('p.state.flagged')}
          </span>
        )}
      </div>
      {fq.passageIndex !== undefined && (
        <details class="rv-passage">
          <summary>
            {t('r.showPassage')}&nbsp;(<span lang="en">{t('p.passage', { roman: roman(fq.passageIndex) })}</span>)
          </summary>
          <div class="p-body en" lang="en">
            <PassageText text={texts[fq.passageIndex]!} />
          </div>
        </details>
      )}
      <p class="rv-prompt en" lang="en">
        <QuestionText q={q} />
      </p>
      <p class="rv-line">
        <span class="k">{t('r.yourAnswer')}</span>
        {a === null ? (
          t('r.noAnswer')
        ) : (
          <span class="en" lang="en">
            {optionLabel(q, a)}
          </span>
        )}
      </p>
      <p class="rv-line">
        <span class="k">{t('r.correctAnswer')}</span>
        <span class="en" lang="en">
          {optionLabel(q, q.answer)}
        </span>
      </p>
      <Explanation q={q} locale={locale} t={t} />
    </li>
  );
}
