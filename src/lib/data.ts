// Build-time access to the question bank. Only imported by Astro pages (never by the island).
import indexJson from '../data/exams/index.json';
import type { Exam, ExamIndexEntry } from './types';

const modules = import.meta.glob<{ default: Exam }>('../data/exams/exam-*.json', { eager: true });

export const examIndex: ExamIndexEntry[] = indexJson as ExamIndexEntry[];

const bySlug = new Map<string, Exam>(Object.values(modules).map((m) => [m.default.slug, m.default]));

export function getExam(slug: string): Exam {
  const exam = bySlug.get(slug);
  if (!exam) throw new Error(`Unknown exam: ${slug}`);
  return exam;
}

export const totalQuestions = examIndex.reduce((sum, e) => sum + e.totalQuestions, 0);
