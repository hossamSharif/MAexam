import { expect, test, type Page } from '@playwright/test';

const LOCALES = [
  {
    locale: 'ar',
    dir: 'rtl',
    home: '/',
    cta: 'ابدأ النموذج الأول الآن',
    practice: 'وضع التدريب',
    exam: 'وضع الامتحان',
    switchTo: 'English',
    other: { locale: 'en', dir: 'ltr', prefix: '/en' },
  },
  {
    locale: 'en',
    dir: 'ltr',
    home: '/en',
    cta: 'Start Model 01 now',
    practice: 'Practice mode',
    exam: 'Exam mode',
    switchTo: 'العربية',
    other: { locale: 'ar', dir: 'rtl', prefix: '' },
  },
] as const;

const isDesktop = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

/** Opens the question palette (bottom sheet on mobile, side panel on desktop) and returns it. */
async function openPalette(page: Page) {
  if (!isDesktop(page)) await page.getByTestId('palette-open').click();
  const palette = page.getByTestId('palette');
  await expect(palette).toBeVisible();
  return palette;
}

for (const L of LOCALES) {
  test.describe(`${L.locale.toUpperCase()} UI`, () => {
    test('take a model in practice mode and see the result', async ({ page }) => {
      await page.goto(L.home);
      await expect(page.locator('html')).toHaveAttribute('lang', L.locale);
      await expect(page.locator('html')).toHaveAttribute('dir', L.dir);

      await page.getByRole('link', { name: L.cta }).click();
      await expect(page).toHaveURL(new RegExp(`${L.locale === 'en' ? '/en' : ''}/exams/exam-01$`));
      await expect(page.locator('html')).toHaveAttribute('dir', L.dir);

      // Practice mode
      await page.getByText(L.practice, { exact: true }).click();
      await page.getByTestId('begin').click();

      // Answer question 1 and get immediate feedback
      const q1 = page.locator('fieldset.opts');
      await expect(q1).toHaveAttribute('dir', 'ltr');
      await q1.locator('label.opt').first().click();
      const feedback = page.getByTestId('feedback');
      await expect(feedback.locator('.fb')).toBeVisible();
      await expect(q1.locator('label.opt.ok')).toHaveCount(1);

      // Jump to question 65 through the palette
      const palette = await openPalette(page);
      await palette.locator('button[data-n="65"]').click();
      await expect(page.locator('#q-heading')).toContainText('65');

      // Submit
      await page.getByTestId('finish').click();
      await expect(page.getByTestId('confirm')).toBeVisible();
      await page.getByTestId('confirm-submit').click();

      const results = page.getByTestId('results');
      await expect(results).toBeVisible();
      await expect(page.getByTestId('score')).toHaveText(/^\d+\/65 = \d+%$/);
      await expect(results.locator('.review > li')).toHaveCount(65);

      // Landing page shows the best score badge
      await page.goto(L.home);
      await expect(page.locator('[data-slug="exam-01"] .badge')).toHaveAttribute('data-state', 'done');
    });

    test('language switcher keeps the current exam and answers', async ({ page }) => {
      await page.goto(`${L.home === '/' ? '' : L.home}/exams/exam-03`);
      await page.getByText(L.exam, { exact: true }).click();
      await page.getByTestId('begin').click();

      // Answer question 1 with (C), move to question 2 and answer (B)
      await page.keyboard.press('c');
      await page.getByTestId('next').click();
      await expect(page.locator('#q-heading')).toContainText('2');
      await page.keyboard.press('2');

      await page.getByRole('link', { name: L.switchTo }).click();
      await expect(page).toHaveURL(new RegExp(`^[^?#]*${L.other.prefix}/exams/exam-03$`));
      await expect(page.locator('html')).toHaveAttribute('lang', L.other.locale);
      await expect(page.locator('html')).toHaveAttribute('dir', L.other.dir);

      // Continued silently on question 2 with both answers kept
      await expect(page.locator('#q-heading')).toContainText('2');
      await expect(page.locator('input#q2o1')).toBeChecked();
      await expect(page.locator('.prog-txt')).toHaveText('2/65');
      const palette = await openPalette(page);
      await palette.locator('button[data-n="1"]').click();
      await expect(page.locator('input#q1o2')).toBeChecked();
    });
  });
}

test('custom 404 page', async ({ page }) => {
  const res = await page.goto('/this-page-does-not-exist');
  expect(res?.status()).toBe(404);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الصفحة غير موجودة');
});

test('exam mode: warnings at 10 and 1 minutes, auto-submit at 0', async ({ page }) => {
  await page.clock.install();
  await page.goto('/en/exams/exam-05');
  await page.getByText('Exam mode', { exact: true }).click();
  await page.getByTestId('begin').click();
  await expect(page.locator('.timer')).toContainText('1:15:00');

  // fastForward jumps time (like a sleeping laptop); the next tick catches up in one step.
  await page.clock.fastForward(65 * 60_000 + 2_000);
  await expect(page.locator('.notice')).toHaveText('10 minutes left.');
  await expect(page.locator('.timer')).toHaveClass(/low/);
  await page.clock.fastForward(9 * 60_000);
  await expect(page.locator('.notice')).toContainText('1 minute left.');
  await page.clock.fastForward(61_000);
  await expect(page.getByTestId('results')).toBeVisible();
  await expect(page.getByTestId('score')).toHaveText('0/65 = 0%');
});

test('reload offers to continue or start over', async ({ page }) => {
  await page.goto('/exams/exam-07');
  await page.getByTestId('begin').click();
  await page.keyboard.press('a');
  await page.reload();
  await expect(page.getByRole('button', { name: 'متابعة من حيث توقفت' })).toBeVisible();
  await page.getByRole('button', { name: 'متابعة من حيث توقفت' }).click();
  await expect(page.locator('.prog-txt')).toHaveText('1/65');
  await page.reload();
  await page.getByRole('button', { name: 'البدء من جديد' }).click();
  await expect(page.getByTestId('begin')).toBeVisible();
});

test('error identification: tapping an underlined segment selects it', async ({ page }) => {
  await page.goto('/en/exams/exam-12');
  await page.getByText('Exam mode', { exact: true }).click();
  await page.getByTestId('begin').click();
  const palette = await openPalette(page);
  await palette.locator('button[data-n="63"]').click();
  await page.locator('legend .seg label').nth(2).click();
  await expect(page.locator('input#q63o2')).toBeChecked();
  await expect(page.locator('legend .seg')).toHaveCount(4);
});
