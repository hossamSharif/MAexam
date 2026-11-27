# Qayd Practice (تدرّب على القيد)

A lightweight, bilingual practice website for the English-language admission test for Master's programmes in
Syria (اختبار اللغة الأجنبية للقيد في درجة الماجستير لغير المختصين). Students take 25 full model exams in the
official format (65 questions, 75 minutes) and get an instant score, a breakdown by section and explanations.

- Static site built with [Astro 5](https://astro.build) (`output: 'static'`), no server and no database.
- One small [Preact](https://preactjs.com) island for the exam player; every other page ships no framework JS.
- Arabic interface by default (RTL, `/`), English at `/en/`. Exam content is always English (LTR).
- Progress is saved in the browser's `localStorage` (keys `qayd:v1:*`), shared between both languages.

The questions are original practice items written to match the published exam format. They are not official
past papers, and this project is not affiliated with any university.

## Requirements

- Node.js 20.3 or later (22 recommended), npm
- Python 3 (only to regenerate the question JSON from the text sources)

## Local setup

```bash
npm install
npm run dev        # http://localhost:4321
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Validates the data, builds `dist/`, then checks the JS budget |
| `npm run preview` | Serves the built `dist/` locally |
| `npm test` | Unit tests (Vitest) for exam logic, scoring, timer, state and i18n |
| `npm run test:e2e` | Builds, then runs the Playwright smoke tests (Arabic and English, mobile and desktop) |
| `npm run validate-data` | Checks all 25 exams and that `ar.json`/`en.json` have identical keys |
| `npm run check` | TypeScript and Astro diagnostics (`astro check`) |
| `npm run content:build` | Regenerates the exam JSON from `content-tools/source/*.txt` |

The first Playwright run may need a browser: `npx playwright install chromium`.

## Project structure

```
src/
  data/exams/        exam-01.json … exam-25.json, index.json (generated; see src/data/README.md)
  i18n/              ar.json, en.json (UI strings), t.ts (plural-aware t()), index.ts (locales, paths)
  lib/exam.ts        pure logic: flattening, scoring, timer maths, state (de)serialisation, progress
  lib/storage.ts     localStorage wrapper that never throws
  islands/           ExamPlayer.tsx (the only client component), icons.tsx
  components/        Header, Footer, Landing, ExamPage, NotFound (Astro, zero JS)
  layouts/Base.astro <head>: SEO, hreflang, Open Graph, font preload
  pages/             / and /en/ routes, exams/[slug], 404, robots.txt
  styles/            global.css (tokens, logical properties), player.css
scripts/             validate-data.ts, check-budget.mjs, make-og.mjs
content-tools/       question sources and build_exams.py
tests/unit/          Vitest
e2e/                 Playwright
```

## Editing questions

1. Edit `content-tools/source/*.txt` (format described at the top of `content-tools/build_exams.py`).
2. Run `python3 content-tools/build_exams.py` to validate and regenerate `src/data/exams/*.json`.
3. Run `npm run validate-data && npm test`, then commit the source and JSON together.

Do not shuffle options in the app: the answer letters in reviews must match the printed letters.

## Translations and adding a language

All interface text lives in `src/i18n/ar.json` and `src/i18n/en.json`; components never hard-code text.
Plural messages are objects keyed by CLDR category (`zero`, `one`, `two`, `few`, `many`, `other`).
To add a language: create `src/i18n/xx.json` with the same keys, register it in `src/i18n/index.ts`
(`locales`, `localeMeta`, `dictionaries`), add it to `i18n.locales` in `astro.config.mjs`, and add the
`src/pages/xx/` route files (copies of `src/pages/en/`). `npm run validate-data` fails if keys differ.

Explanations in the question bank are Arabic. An optional `explanationEn` field is supported and, when
present, is shown in the English UI instead.

## Deploying to Vercel

The project works with zero configuration (framework preset **Astro**, output directory `dist/`).
`vercel.json` adds clean URLs and long-term immutable caching for `/_astro/*` and fonts.

- **Dashboard:** import the Git repository at vercel.com/new and deploy.
- **CLI:** `npm i -g vercel`, then `vercel` (preview) or `vercel --prod`.

The canonical/hreflang/sitemap URLs use the production domain Vercel provides at build time
(`VERCEL_PROJECT_PRODUCTION_URL`). To use a custom domain, set the `SITE_URL` environment variable,
e.g. `SITE_URL=https://example.com`.
