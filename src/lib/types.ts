// Types for the question bank. They mirror src/data/README.md exactly.

export type SectionId = 'use' | 'structure' | 'reading' | 'writing';
export type WritingPart = 'completion' | 'linking' | 'error';
export type OptionIndex = 0 | 1 | 2 | 3;

export interface ExamIndexEntry {
  id: number;
  slug: string;
  title: string;
  titleAr: string;
  durationMinutes: number;
  totalQuestions: number;
  passMarkPercent: number;
}

export interface McqQuestion {
  n: number;
  type: 'mcq';
  prompt: string;
  options: [string, string, string, string];
  answer: OptionIndex;
  explanation?: string;
  /** Optional future English explanation; shown instead of `explanation` in the English UI. */
  explanationEn?: string;
}

export interface ErrorPart {
  text: string;
  seg?: OptionIndex;
}

export interface ErrorQuestion {
  n: number;
  type: 'error';
  prompt: string;
  parts: ErrorPart[];
  options: [string, string, string, string];
  answer: OptionIndex;
  explanation?: string;
  explanationEn?: string;
}

export type Question = McqQuestion | ErrorQuestion;

export interface Passage {
  /** Internal only. Never displayed (it can give away the "best title" question). */
  title: string;
  text: string;
}

export interface Group {
  passage?: Passage;
  part?: WritingPart;
  instructions?: string;
  questions: Question[];
}

export interface Section {
  id: SectionId;
  title: string;
  titleAr: string;
  instructions: string;
  range: [number, number];
  groups: Group[];
}

export interface Exam {
  id: number;
  slug: string;
  title: string;
  titleAr: string;
  durationMinutes: number;
  totalQuestions: number;
  passMarkPercent: number;
  sections: Section[];
}
