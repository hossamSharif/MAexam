# Prompt for Claude Code

Copy everything below the line into Claude Code, run from the root of this kit folder (the folder that
contains `data/`, `source/` and `tools/`).

---

Build a production-ready, lightweight, interactive practice website for the **English language admission
exam for Master's programmes in Syria** ("اختبار القيد للماجستير" / "اختبار اللغة الأجنبية للقيد في درجة
الماجستير لغير المختصين"). Its purpose is to let Syrian university graduates practise 25 full model exams
in the official format and get an instant score with explanations. Deploy target: **Vercel**.

## 0. Ground rules
- The question bank already exists and is final: `data/exams/exam-01.json` … `exam-25.json` plus
  `data/exams/index.json`. Read `data/README.md` first; it documents the exact JSON schema and the exam
  format. **Do not rewrite, reorder, shuffle or "improve" any question, option or answer.** If you find a
  data problem, list it in your final report instead of changing it.
- Copy `data/exams/` into the app (e.g. `src/data/exams/`) and import the JSON at build time. Keep
  `source/` and `tools/build_exams.py` in the repo under `content-tools/`, with a short README line
  explaining how to regenerate the JSON (`python3 content-tools/build_exams.py`). Adjust the paths in the
  script so it writes into the app's data folder.
- Work step by step, commit at sensible milestones, and finish with a short report: what was built, how
  to run it, test results, the Lighthouse scores you measured, and any open issues.

## 1. Tech stack (light and fast, Vercel-friendly)
- **Astro (latest stable 5.x), static output** (`output: 'static'`). No server and no database. Every page
  is pre-rendered, including one page per exam: `/exams/exam-01` … `/exams/exam-25`.
- **TypeScript** in strict mode.
- Interactivity: one small **Preact** island for the exam player (`@astrojs/preact`). The landing page and
  the other static pages must ship **zero framework JS**, apart from a tiny inline script that reads saved
  progress from `localStorage` to show "best score" badges.
- Styling: plain CSS with custom properties (one `global.css` plus scoped component styles). No Tailwind,
  no UI kits and no icon fonts. Use inline SVG for the few icons you need.
- Font: self-host **IBM Plex Sans Arabic** (it covers both Arabic and Latin) with `@fontsource`: weights
  400 and 600 only, `font-display: swap`, and preload the 400 weight. Use a system-font fallback stack.
- `@astrojs/sitemap` for the sitemap. Add a `robots.txt`.
- Testing: **Vitest** for the logic, and **Playwright** for one end-to-end smoke test.
- Package manager: npm. Node 20+. Provide `npm run dev`, `build`, `preview`, `test`, `test:e2e`,
  and `validate-data`.

## 2. Visual design: simple, formal, two colours
- The brand uses exactly **two colours**, defined as CSS variables:
  - `--primary: #1F3A5F` (deep academic navy): header, primary buttons, headings, selected states.
  - `--accent: #C9A227` (muted gold): highlights, progress bar, active question in the palette, focus ring.
  - Neutrals are allowed: white `#FFFFFF`, page background `#F7F8FA`, borders `#E3E6EB`, text `#1B1F24`,
    secondary text `#5B6470`.
  - Semantic colours are allowed **only** for answer feedback: correct `#2E7D4F`, incorrect `#B3261E`.
    Always pair them with an icon and text, never colour alone.
- The look is clean, calm and official, like a university portal. Generous white space, one 8 px spacing
  scale, 12 px border radius on cards, soft shadows only on cards. No gradients, no stock photos and no
  emoji. One simple SVG illustration or emblem in the hero is fine.
- **Fully responsive, mobile-first.** Phones are the main device. It must work from 360 px wide up to
  desktop, with tap targets of at least 44 px and no horizontal scrolling.
- **The interface is bilingual (Arabic default, English available). See section 2b.** In both languages,
  all English exam content (prompts, options, passages) must be wrapped in `dir="ltr" lang="en"` blocks
  and left-aligned. Arabic explanations use `dir="rtl"`. Use Western digits (0–9) throughout.
- Accessibility (WCAG 2.1 AA): proper contrast, visible focus states, real `<fieldset>`/`<legend>` and
  radio inputs for options, `aria-live="polite"` for feedback and the timer, and `prefers-reduced-motion`
  respected. Answering must work fully by keyboard.

## 2b. Multi-language interface (website UI, not the exam content)
The website interface must be available in **Arabic (default) and English**, and built so that a third
language can be added later by adding one translation file. The exam questions themselves stay in English
in every language. Only the site's own text is translated: navigation, landing copy, buttons, labels,
instructions around the exam, results, FAQ, footer, meta tags and the 404 page.
- **Routing:** use Astro's built-in i18n (`i18n: { locales: ['ar','en'], defaultLocale: 'ar',
  routing: { prefixDefaultLocale: false } }`). That gives Arabic at `/` and `/exams/exam-01`, and English at
  `/en/` and `/en/exams/exam-01`. Pre-render every page in both languages (2 × 25 exam pages plus the
  landing and 404 pages).
- **Direction and fonts:** each page sets `<html lang="ar" dir="rtl">` or `<html lang="en" dir="ltr">` from
  its locale. Write all layout CSS with **logical properties** (`margin-inline-start`, `padding-inline`,
  `inset-inline-end`, `text-align: start`) so the same components mirror correctly. Never hard-code
  left/right. Directional icons (back/next arrows) must flip with the direction. IBM Plex Sans Arabic
  covers both scripts, so one font works for both languages.
- **Translations:** keep all UI strings in `src/i18n/ar.json` and `src/i18n/en.json` (typed keys, one `t()`
  helper shared by Astro pages and the Preact island). No user-facing string is hard-coded in components.
  Write the English copy as natural English for international or non-Arabic-speaking students, not a
  literal translation. Use plural-aware messages (Arabic has dual and plural forms, e.g. "سؤال/سؤالان/أسئلة").
- **Section names:** use `section.titleAr` in Arabic and `section.title` in English. In Arabic, keep the
  English section name as a small secondary label, as on the real paper.
- **Explanations:** the question bank only has Arabic explanations (`explanation`). Show them in both UIs.
  In the English UI, label the block "Explanation (Arabic)" and render it `dir="rtl"`. Support an optional
  future field `explanationEn`: when it exists, the English UI shows it instead. Do not machine-translate
  the explanations yourself.
- **Language switcher:** put a visible toggle in the header ("English" on Arabic pages, "العربية" on English
  pages) that links to the **same page** in the other language. On an exam page the in-progress attempt
  must carry over, because progress keys (`qayd:v1:*`) are shared between languages. Remember the
  last choice in `localStorage` for in-app links only. Do **not** auto-redirect by browser language
  (it hurts SEO and confuses shared links).
- **SEO:** add `<link rel="alternate" hreflang="ar|en|x-default">` on every page, localised `<title>`,
  meta description and Open Graph tags (`og:locale` `ar_SY` / `en_US`), and an i18n sitemap.
- **Checks:** `npm run validate-data` must also confirm that `ar.json` and `en.json` contain exactly the
  same keys. The Playwright smoke test runs once in Arabic and once in English, and asserts `dir` and
  `lang` on `<html>` and that the switcher keeps the current exam and answers.

## 3. Pages and content
The copy below is given in Arabic; provide the equivalent English text in `en.json`.


### 3.1 Landing page `/`
Its job is to make the purpose clear in five seconds and get the visitor into a model exam in one click.
1. **Header:** site name (suggestion: "تدرّب على القيد" with the subtitle "اختبار اللغة الإنكليزية
   للماجستير") and a short nav: النماذج، عن الامتحان، الأسئلة الشائعة, plus the language switcher
   (English / العربية) at the inline end of the header. On mobile, the nav collapses but the switcher stays
   visible.
2. **Hero:** headline "استعد لاختبار القيد للماجستير في اللغة الإنكليزية بثقة". Sub-headline: "25 نموذجاً
   كاملاً بنمط الامتحان الرسمي: 65 سؤالاً، 75 دقيقة، تصحيح فوري مع شرح الإجابات، ومجاناً بالكامل".
   Primary CTA "ابدأ النموذج الأول الآن" → `/exams/exam-01`. Secondary CTA "تصفّح النماذج" scrolls to the
   grid. Below the CTAs, three small facts: 25 نموذجاً · 1625 سؤالاً · بدون تسجيل.
3. **"How it works" in 3 steps:** choose a model → answer in practice or exam mode → see your score,
   section breakdown and explanations.
4. **"About the exam"** (عن الامتحان): a short explanation. The exam is a foreign-language proficiency test
   run by the Higher Institutes of Languages at Syrian public universities, and passing it is required to
   enrol in Master's and PhD programmes. Then a clear **table or 4 cards for the format:**
   - English in Use (استخدام اللغة): questions 1–10, choose the right reply in a dialogue
   - Structure (القواعد والتراكيب): questions 11–40
   - Reading Comprehension & Vocabulary (الفهم القرائي والمفردات): questions 41–53, two passages
   - Controlled Writing (الكتابة الموجّهة): questions 54–65, sentence completion, linking words and error
     identification

   Also show: 65 multiple-choice questions (A–D), 75 minutes, practice pass mark 50 %.
   Add a note: "عدد الأسئلة والمدة وعلامة النجاح قد تختلف بين الجامعات ومن دورة لأخرى؛ راجع إعلان المعهد
   العالي للغات في جامعتك".
5. **Models grid** (`#models`): 25 cards (النموذج 01 … 25), each showing 65 سؤالاً · 75 دقيقة, a status badge
   from `localStorage` (لم يبدأ / قيد التقدم / أفضل نتيجة: 82%), and a "ابدأ" or "تابع" button. Use 2
   columns on phones, 3–5 on wider screens.
6. **Tips:** 4–6 short exam tips (manage time ~1 minute per question, read the questions before the
   passage, eliminate wrong options, don't leave blanks because there is no negative marking in this
   simulator, review flagged questions).
7. **FAQ** using `<details>`: Is it free? Do I need an account? Are these real past papers? (Answer: no.
   They are original practice questions written to match the published format and level.) What is the pass
   mark? Can I retake a model? Does my progress save? (Answer: yes, in this browser only.)
8. **Footer:** a clear disclaimer: "موقع تدريبي مستقل، غير تابع لأي جامعة أو جهة رسمية. الأسئلة تدريبية
   مؤلَّفة وفق النمط المنشور للامتحان". Include the year as well.

### 3.2 Exam page `/exams/[slug]` (Preact island)
**Start screen:** model title, format summary and a choice between two modes:
- **وضع التدريب (Practice):** no timer. After the student picks an option, show correct or incorrect
  immediately, highlight the right option, and show the Arabic explanation if there is one. Answers lock
  once chosen, with a "حاول مرة أخرى" reset per question.
- **وضع الامتحان (Exam simulation):** a 75-minute countdown and no feedback until submission. The student
  can change answers freely. A warning at 10 and 1 minutes left, then auto-submit at 0.

**Layout while answering:**
- A sticky top bar with the model name, current section name (Arabic and English), the progress bar
  (answered/65), the timer (exam mode) and a "إنهاء وتسليم" button.
- One question per screen on mobile. On desktop (≥1024 px), show one question per screen with a
  side **question palette** (1–65 grid, grouped by section, with states: unanswered, answered, flagged,
  current). On mobile the palette opens in a bottom sheet.
- Show the section instructions (English, from the JSON) when the student enters a section, then collapse
  them.
- **Reading questions:** on desktop, a two-column split with the passage on the left (LTR, sticky,
  scrollable) and the question on the right. On mobile, put the passage in a collapsible panel above the
  question that remembers its open or closed state. Label passages "Passage I" and "Passage II". **Never
  display `passage.title`.**
- **Error-identification questions:** render the sentence from `parts`, underline each `seg` part and put a
  small letter (A–D) under or after it. The four options are the letters with their segment text, and
  tapping an underlined segment also selects it.
- Prompts contain `___` for the gap. Render it as a visible blank (e.g. a bordered inline span).
- Controls: السابق / التالي buttons, "علّم للمراجعة" (flag) toggle, keyboard shortcuts (A–D or 1–4 to answer,
  ← → to navigate, F to flag). Show a small shortcut hint on desktop only.
- **Autosave** every change to `localStorage`: answers, flags, mode, current question and the remaining
  time, using the key `qayd:v1:exam-01`. On reload, offer "متابعة من حيث توقفت" or "البدء من جديد". Wrap all
  storage access in try/catch, so the app still works when storage is unavailable.
- Before submitting, show a confirmation dialog with the number of unanswered and flagged questions.

**Results screen** (same page, after submit):
- A big score (e.g. 47/65 = 72%) and a pass/fail badge against `passMarkPercent` (50 %). Add the note "علامة
  النجاح الرسمية قد تكون 50% أو 60% حسب الجامعة".
- A per-section breakdown (4 rows with correct/total and a mini bar), plus the time taken (exam mode).
- A **review list** of all 65 questions with filters: الكل / الخاطئة / غير المجاب عنها / المعلّمة. Each item
  shows the student's choice, the correct answer and the Arabic explanation. Reading items show their
  passage in a collapsible block.
- Buttons: "أعد هذا النموذج", "النموذج التالي", "العودة إلى النماذج".
- Save the best score and the last attempt for the landing-page badges (`qayd:v1:progress`).

### 3.3 Other
- A custom 404 page in Arabic with a link home.
- `<title>`, meta description, Open Graph tags (Arabic) and a simple static OG image (1200×630, using the
  two brand colours and the site name), plus a favicon in SVG.

## 4. Code structure and logic
- `src/lib/exam.ts`: pure functions for flattening questions, scoring (total, per section, pass/fail),
  timer math, and serialising and restoring state. Cover all of them with Vitest unit tests.
- `scripts/validate-data.ts` (`npm run validate-data`, also run before `build`): checks every exam has 65
  questions with numbers 1–65 in order, 4 sections with the documented ranges, 4 options per question,
  `answer` in range, error items with exactly 4 segments, and 2 reading passages. If any check fails, the
  build fails.
- Load exam JSON at build time and pass only the current exam to the island as props, so there is no
  client fetch.
- Playwright smoke test: open `/`, click the primary CTA, choose Practice mode, answer question 1, check
  the feedback appears, open the palette, jump to question 65, submit, and check the results screen shows
  a score. Run it at a 390×844 viewport and a desktop viewport.

## 5. Performance budget (must verify)
- Landing page: ≤ 15 KB JS (gzip). Exam page: ≤ 35 KB JS (gzip), including Preact.
- Lighthouse (mobile) of at least 95 for Performance, Accessibility, Best Practices and SEO on `/` and
  `/exams/exam-01`. Run it with `npx lighthouse` against `npm run preview` and report the numbers.
- No layout shift from fonts (use `size-adjust` or a matched fallback). Pages must not lazy-load
  above-the-fold content.

## 6. Vercel
- Must work with zero configuration on Vercel (framework preset: Astro, output `dist/`).
- Add `vercel.json` with long-term immutable caching for `/_astro/*` and fonts, and `cleanUrls: true`.
- Write a `README.md` covering local setup, scripts, how to edit questions (edit `content-tools/source/*.txt`
  → run the build script → commit), and how to deploy (`vercel` CLI, or importing the repo in the Vercel
  dashboard).

## 7. Definition of done
- `npm run validate-data`, `npm test`, `npm run build` and `npm run test:e2e` all pass.
- All 25 exam pages are pre-rendered in both languages and work on mobile and desktop.
- The UI is in Arabic (RTL, default) and English (LTR) with a working language switcher, matching
  translation keys and hreflang tags. Exam content is always English (LTR). Arabic explanations are shown
  in practice mode and in the review in both languages.
- The performance budget and Lighthouse targets are met, with the numbers in your final report.
