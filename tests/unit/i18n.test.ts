import { describe, expect, it } from 'vitest';
import { basePath, dictionaries, localizePath, playerMessages, useTranslations } from '../../src/i18n';
import { createT } from '../../src/i18n/t';

describe('t()', () => {
  it('interpolates variables', () => {
    const t = createT('en', { hi: 'Hello {name}, {name}!' });
    expect(t('hi', { name: 'Sam' })).toBe('Hello Sam, Sam!');
    expect(t('hi')).toBe('Hello {name}, {name}!');
  });

  it('uses Arabic plural forms (one, two, few, many, other)', () => {
    const t = useTranslations('ar');
    expect(t('count.questions', { count: 1 })).toBe('سؤال واحد');
    expect(t('count.questions', { count: 2 })).toBe('سؤالان');
    expect(t('count.questions', { count: 3 })).toBe('3 أسئلة');
    expect(t('count.questions', { count: 65 })).toBe('65 سؤالاً');
    expect(t('count.questions', { count: 1625 })).toBe('1625 سؤالاً');
    expect(t('count.questions', { count: 100 })).toBe('100 سؤال');
    expect(t('count.models', { count: 25 })).toBe('25 نموذجاً');
    expect(t('count.minutes', { count: 75 })).toBe('75 دقيقة');
  });

  it('uses English plural forms', () => {
    const t = useTranslations('en');
    expect(t('count.questions', { count: 1 })).toBe('1 question');
    expect(t('count.questions', { count: 65 })).toBe('65 questions');
  });

  it('keeps Western digits', () => {
    const t = useTranslations('ar');
    expect(t('models.status.best', { percent: 82 })).toBe('أفضل نتيجة: 82%');
  });

  it('falls back to the key for unknown messages', () => {
    const t = createT<string>('en', {});
    expect(t('missing.key')).toBe('missing.key');
  });
});

describe('dictionaries', () => {
  it('have identical keys', () => {
    expect(Object.keys(dictionaries.en).sort()).toEqual(Object.keys(dictionaries.ar).sort());
  });
  it('give the island only player strings', () => {
    const m = playerMessages('ar');
    expect(Object.keys(m).every((k) => /^(p|r|count)\./.test(k))).toBe(true);
    expect(m['p.finish']).toBe('إنهاء وتسليم');
  });
});

describe('paths', () => {
  it('localises paths', () => {
    expect(localizePath('ar', '/')).toBe('/');
    expect(localizePath('en', '/')).toBe('/en/');
    expect(localizePath('ar', '/exams/exam-01')).toBe('/exams/exam-01');
    expect(localizePath('en', '/exams/exam-01')).toBe('/en/exams/exam-01');
  });
  it('strips the locale prefix', () => {
    expect(basePath('/en/exams/exam-01')).toBe('/exams/exam-01');
    expect(basePath('/en/')).toBe('/');
    expect(basePath('/en')).toBe('/');
    expect(basePath('/exams/exam-02/')).toBe('/exams/exam-02/');
    expect(basePath('/english-page')).toBe('/english-page');
  });
});
