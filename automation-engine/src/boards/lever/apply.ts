import { browserPool } from '../../browser/browserPool.js';
import { ApplyCandidateContext, fillCustomFormQuestions } from '../questionFiller.js';
import fs from 'fs';
import path from 'path';

export async function applyLever(
  url: string,
  resumePath: string,
  coverLetterPath?: string,
  screenshotPath?: string,
  candidate?: ApplyCandidateContext
): Promise<void> {
  console.log(`🚀 [Lever Apply] Beginning application process for: ${url}`);
  const context = await browserPool.newContext();
  const page = await context.newPage();

  try {
    // Append /apply path extension to go straight to form page
    let applyUrl = url.trim();
    if (!applyUrl.endsWith('/apply')) {
      applyUrl = applyUrl.replace(/\/$/, '') + '/apply';
    }

    console.log(`🚀 [Lever Apply] Loading URL: ${applyUrl}`);
    await page.goto(applyUrl, { waitUntil: 'load' });
    await browserPool.randomDelay(2000, 3500);

    const first = candidate?.firstName || process.env.CANDIDATE_FIRST_NAME || 'John';
    const last = candidate?.lastName || process.env.CANDIDATE_LAST_NAME || 'Doe';
    const fullName = `${first} ${last}`.trim();
    const email = candidate?.email || process.env.CANDIDATE_EMAIL || process.env.NOTIFY_TO_EMAIL || 'candidate@example.com';
    const phone = candidate?.phone || process.env.CANDIDATE_PHONE || '+1-555-0199';

    // Fill contact details
    await page.fill('input[name="name"]', fullName).catch(() => {});
    await page.fill('input[name="email"]', email).catch(() => {});
    await page.fill('input[name="phone"]', phone).catch(() => {});
    if (candidate?.linkedinUrl) {
      await page.fill('input[name="urls[LinkedIn]"]', candidate.linkedinUrl).catch(() => {});
    }
    if (candidate?.githubUrl) {
      await page.fill('input[name="urls[GitHub]"]', candidate.githubUrl).catch(() => {});
    }
    if (candidate?.portfolioUrl) {
      await page.fill('input[name="urls[Portfolio]"]', candidate.portfolioUrl).catch(() => {});
    }
    await browserPool.randomDelay(1000, 2000);

    // Fill custom screening questions via CandidateProfile + LLM Q&A
    await fillCustomFormQuestions(page, candidate);

    // Locate and upload resume file input
    const fileInput = page.locator('input[type="file"]#resume-upload-input, input[type="file"][name*="resume"]').first();
    if ((await fileInput.count()) > 0) {
      console.log(`📂 [Lever Apply] Uploading resume document: ${resumePath}`);
      await fileInput.setInputFiles(resumePath);
      await browserPool.randomDelay(2000, 3000);
    }

    // Locate submit button
    const submitBtn = page.locator('button[type="submit"], #btn-submit, button:has-text("Submit Application")').first();
    if ((await submitBtn.count()) === 0) {
      throw new Error('Lever Submit button locator was not found.');
    }

    console.log('💾 [Lever Apply] Clicking submit button...');
    await submitBtn.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await browserPool.randomDelay(4000, 6000);

    // Save proof screenshot
    if (screenshotPath) {
      console.log(`📸 [Lever Apply] Saving submission screenshot: ${screenshotPath}`);
      fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      await page.screenshot({ path: screenshotPath, fullPage: true });
    }
  } catch (applyError: any) {
    console.error('❌ [Lever Apply] Application submission failed:', applyError.message);
    throw applyError;
  } finally {
    await page.close().catch(() => {});
    await context.close().catch(() => {});
  }
}

export default applyLever;
