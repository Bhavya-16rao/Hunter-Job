import nodemailer from 'nodemailer';
import { emailConfig } from '../config/index.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper function to resolve the email templates dynamically in dev/compiled modes
const getTemplate = (filename: string): string => {
  const searchPaths = [
    path.join(__dirname, 'templates', filename),
    path.join(__dirname, '..', 'notifications', 'templates', filename),
    path.join(process.cwd(), 'src', 'notifications', 'templates', filename),
    path.join(process.cwd(), 'dist', 'notifications', 'templates', filename),
  ];
  for (const p of searchPaths) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf8');
    }
  }
  throw new Error(`Email template ${filename} not found in search paths: ${searchPaths.join(', ')}`);
};

export interface EmailPayload {
  jobTitle: string;
  companyName: string;
  jobUrl: string;
  success: boolean;
  errorDetails?: string;
  screenshotPath?: string;
}

export class EmailSender {
  private transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: emailConfig.host,
      port: emailConfig.port,
      secure: emailConfig.secure,
      auth: emailConfig.auth,
    });
  }

  async sendNotification(payload: EmailPayload): Promise<void> {
    const { jobTitle, companyName, jobUrl, success, errorDetails, screenshotPath } = payload;

    const templateName = success ? 'applicationSubmitted.html' : 'applicationFailed.html';
    let html = getTemplate(templateName);

    // Replace template variables
    html = html
      .replace(/\{\{jobTitle\}\}/g, jobTitle)
      .replace(/\{\{companyName\}\}/g, companyName)
      .replace(/\{\{jobUrl\}\}/g, jobUrl)
      .replace(/\{\{appliedAt\}\}/g, new Date().toLocaleString())
      .replace(/\{\{errorDetails\}\}/g, errorDetails || 'No details provided');

    const subject = success
      ? `🚀 Application Submitted: ${jobTitle} at ${companyName}`
      : `⚠️ Application Failed: ${jobTitle} at ${companyName}`;

    const attachments = [];
    if (screenshotPath && fs.existsSync(screenshotPath)) {
      attachments.push({
        filename: 'submission_proof.png',
        path: screenshotPath,
      });
    }

    const mailOptions = {
      from: emailConfig.from,
      to: emailConfig.notifyTo,
      subject,
      html,
      attachments,
    };

    console.log(`✉️ [EmailSender] Dispatching subject "${subject}" to ${emailConfig.notifyTo}...`);
    await this.transporter.sendMail(mailOptions);
    console.log('✅ [EmailSender] Notification email dispatched successfully.');
  }

  async sendTransactional(to: string, subject: string, html: string): Promise<void> {
    await this.transporter.sendMail({
      from: emailConfig.from,
      to,
      subject,
      html,
    });
  }

  async sendDailyDigest(
    to: string,
    jobs: Array<{ title: string; company: string; score: number | null; url: string }>
  ): Promise<void> {
    const rows = jobs
      .map(
        (j) =>
          `<li><strong>${j.title}</strong> at ${j.company} (Score: ${j.score ?? 'N/A'}) — <a href="${j.url}">View</a></li>`
      )
      .join('');
    const html = `
      <h2>Your AI Job Agent Daily Digest</h2>
      <p>Here are your latest top job matches:</p>
      <ul>${rows}</ul>
      <p>Review and submit applications from your dashboard.</p>
    `;
    await this.sendTransactional(to, `📬 Daily Job Match Digest (${jobs.length} matches)`, html);
  }
}

export const emailSender = new EmailSender();
export default emailSender;
