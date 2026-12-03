import type { Page } from 'playwright';

export interface ApplyCandidateContext {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  workAuthorized?: boolean;
  requiresSponsorship?: boolean;
  noticePeriod?: string | null;
  salaryExpectation?: string | null;
  answerQuestion?: (question: string, options?: string[]) => Promise<string>;
}

/**
 * Best-effort autofill of custom text/textarea/select screening questions
 * on Greenhouse or Lever forms using the user's CandidateProfile + brain-engine Q&A.
 */
export async function fillCustomFormQuestions(
  page: Page,
  ctx?: ApplyCandidateContext
): Promise<void> {
  if (!ctx?.answerQuestion) return;

  try {
    const fields = page.locator(
      '.field input[type="text"], .field textarea, .field select, .application-question input[type="text"], .application-question textarea, .application-question select'
    );
    const count = Math.min(await fields.count(), 10);

    for (let i = 0; i < count; i++) {
      const el = fields.nth(i);
      const id = await el.getAttribute('id').catch(() => null);
      const name = await el.getAttribute('name').catch(() => null);

      // Skip standard contact inputs already handled
      if (
        id &&
        ['first_name', 'last_name', 'email', 'phone'].includes(id.toLowerCase())
      ) {
        continue;
      }
      if (name && ['name', 'email', 'phone'].includes(name.toLowerCase())) {
        continue;
      }

      const tag = await el.evaluate((node) => node.tagName.toLowerCase()).catch(() => '');
      const currentVal = await el.inputValue().catch(() => '');
      if (tag !== 'select' && currentVal.trim() !== '') continue;

      let labelText = '';
      if (id) {
        labelText =
          (await page
            .locator(`label[for="${id}"]`)
            .first()
            .innerText()
            .catch(() => '')) || '';
      }
      if (!labelText) {
        labelText =
          (await el
            .locator('xpath=ancestor::*[self::div or self::li][1]//label')
            .first()
            .innerText()
            .catch(() => '')) || '';
      }
      labelText = labelText.replace(/\s+/g, ' ').trim();
      if (!labelText) continue;

      // Fast deterministic fills for common profile URLs
      const lower = labelText.toLowerCase();
      if (lower.includes('linkedin') && ctx.linkedinUrl) {
        await el.fill(ctx.linkedinUrl).catch(() => {});
        continue;
      }
      if (lower.includes('github') && ctx.githubUrl) {
        await el.fill(ctx.githubUrl).catch(() => {});
        continue;
      }
      if ((lower.includes('portfolio') || lower.includes('website')) && ctx.portfolioUrl) {
        await el.fill(ctx.portfolioUrl).catch(() => {});
        continue;
      }

      if (tag === 'select') {
        const optionTexts = await el
          .locator('option')
          .allInnerTexts()
          .catch(() => []);
        const validOptions = optionTexts.map((o) => o.trim()).filter((o) => o && o !== 'Select...');
        if (validOptions.length === 0) continue;
        const answer = await ctx.answerQuestion(labelText, validOptions).catch(() => '');
        if (answer && validOptions.includes(answer)) {
          await el.selectOption({ label: answer }).catch(() => {});
        }
      } else {
        const answer = await ctx.answerQuestion(labelText).catch(() => '');
        if (answer) {
          await el.fill(answer).catch(() => {});
        }
      }
    }
  } catch (err: any) {
    console.warn(`⚠️ [QuestionFiller] Skipped custom question autofill: ${err.message}`);
  }
}
