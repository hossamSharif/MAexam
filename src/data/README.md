# Exam data: 25 practice models

`src/data/exams/exam-01.json` … `exam-25.json` hold the 25 exams, and `src/data/exams/index.json` lists them.
The JSON is generated. To change a question, edit `content-tools/source/*.txt`, then run
`python3 content-tools/build_exams.py`. The script validates every exam and rewrites the JSON.
`npm run validate-data` (also run before every build) checks the JSON the website uses.

## Exam format (modelled on the published Higher Institute of Languages papers)

| # | Section (`id`)                                  | Questions | What it tests |
|---|-------------------------------------------------|-----------|---------------|
| 1 | English in Use (`use`)                          | 1–10      | Choosing the natural reply in short everyday dialogues |
| 2 | Structure (`structure`)                         | 11–40     | Gap-fill grammar: tenses, conditionals, passive, reported speech, modals, relatives, articles, quantifiers, comparatives, inversion, question tags, causatives, phrasal verbs, proverbs |
| 3 | Reading Comprehension and Vocabulary (`reading`) | 41–53     | Two passages (6 and 7 questions): main idea or best title, details, vocabulary in context, opposites, reference words, NOT/EXCEPT, inference |
| 4 | Controlled Writing (`writing`)                  | 54–65     | Part I sentence completion (5), Part II linking words (3), Part III error identification (4) |

Every exam has 65 questions, takes 75 minutes, and the pass mark is 50 %. All questions are multiple choice
with four options (A–D).

## Schema

```ts
type ExamIndex = Array<{
  id: number; slug: string;            // "exam-01"
  title: string; titleAr: string;      // "Model 01", "النموذج 01"
  durationMinutes: number;             // 75
  totalQuestions: number;              // 65
  passMarkPercent: number;             // 50
}>;

type Exam = {
  id: number; slug: string; title: string; titleAr: string;
  durationMinutes: number; totalQuestions: number; passMarkPercent: number;
  sections: Section[];                 // always 4, in order: use, structure, reading, writing
};

type Section = {
  id: "use" | "structure" | "reading" | "writing";
  title: string;                       // English section title
  titleAr: string;                     // Arabic section title
  instructions: string;                // English instructions, as printed on the real paper
  range: [number, number];             // first and last question number, e.g. [41, 53]
  groups: Group[];
};

type Group = {
  passage?: { title: string; text: string };  // reading only; paragraphs separated by "\n\n"
  part?: "completion" | "linking" | "error";  // writing only
  instructions?: string;                      // writing parts only
  questions: Question[];
};

type Question = McqQuestion | ErrorQuestion;

type McqQuestion = {
  n: number;                 // global question number 1..65
  type: "mcq";
  prompt: string;            // "___" marks the gap
  options: [string, string, string, string];
  answer: 0 | 1 | 2 | 3;     // index of the correct option
  explanation?: string;      // short Arabic explanation (structure and writing items)
  explanationEn?: string;    // optional, not used yet: English explanation shown in the English UI
};

type ErrorQuestion = {
  n: number;
  type: "error";
  prompt: string;            // the full plain sentence
  parts: Array<{ text: string; seg?: 0 | 1 | 2 | 3 }>; // concatenate parts in order; seg = underlined A–D
  options: [string, string, string, string];           // the four underlined segments
  answer: 0 | 1 | 2 | 3;     // the segment that is NOT correct
  explanation?: string;
};
```

Notes:
- `passage.title` is internal. Do **not** show it while the student is taking an exam, because it can give away
  the "best title" question. Label passages "Passage I" and "Passage II", as the real paper does.
- Option order is already balanced so that correct answers are spread across A–D. Do not shuffle at runtime,
  or answer reviews will stop matching the printed letters.
- Explanations are in Arabic, so render them with `dir="rtl"`. All question text is English (`dir="ltr"`).
