import fs from 'fs';
import path from 'path';
import { env } from '../config/index.js';
import { GenerateArtifactsResponse } from '../clients/types.js';
import { uploadToS3, downloadFromS3 } from './s3Client.js';

type ArtifactType = 'resume' | 'cover-letter';

function getArtifactS3Key(jobId: string, type: ArtifactType): string {
  return `artifacts/${jobId}/${type}.pdf`;
}

function getLocalArtifactDir(jobId: string): string {
  const dir = path.join(env.STORAGE_DIR, 'applications', jobId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Persist tailored PDFs onto automation-engine's local disk (from base64 when
 * brain-engine runs remotely) and back them up to S3 so ephemeral restarts
 * do not lose generated files.
 */
export async function persistGeneratedArtifacts(
  jobId: string,
  result: GenerateArtifactsResponse
): Promise<{ resumePath: string; coverLetterPath: string }> {
  const dir = getLocalArtifactDir(jobId);

  const persistOne = async (
    reportedPath: string,
    base64Data: string | undefined,
    type: ArtifactType
  ): Promise<string> => {
    const filename = path.basename(reportedPath || `${type}.pdf`);
    const localPath = path.join(dir, filename);

    let buffer: Buffer | null = null;
    if (base64Data) {
      buffer = Buffer.from(base64Data, 'base64');
      fs.writeFileSync(localPath, buffer);
    } else if (reportedPath && fs.existsSync(path.resolve(reportedPath))) {
      const resolved = path.resolve(reportedPath);
      buffer = fs.readFileSync(resolved);
      if (resolved !== path.resolve(localPath)) {
        fs.writeFileSync(localPath, buffer);
      }
    }

    if (buffer) {
      try {
        await uploadToS3({
          key: getArtifactS3Key(jobId, type),
          body: buffer,
          contentType: 'application/pdf',
        });
      } catch (err: any) {
        console.warn(`⚠️ [ArtifactStorage] S3 backup skipped for ${type} (${jobId}): ${err.message}`);
      }
    }

    return localPath;
  };

  const resumePath = await persistOne(result.resume_pdf_path, result.resume_pdf_base64, 'resume');
  const coverLetterPath = await persistOne(
    result.cover_letter_pdf_path,
    result.cover_letter_pdf_base64,
    'cover-letter'
  );

  return { resumePath, coverLetterPath };
}

/**
 * Ensure an artifact exists on local disk, restoring from S3 if the container
 * filesystem was wiped. Returns null if neither local disk nor S3 has it.
 */
export async function ensureLocalArtifact(
  jobId: string,
  type: ArtifactType,
  currentPath?: string | null
): Promise<string | null> {
  if (currentPath && fs.existsSync(path.resolve(currentPath))) {
    return path.resolve(currentPath);
  }

  try {
    const buffer = await downloadFromS3(getArtifactS3Key(jobId, type));
    const dir = getLocalArtifactDir(jobId);
    const filename = currentPath ? path.basename(currentPath) : `${type}.pdf`;
    const localPath = path.join(dir, filename);
    fs.writeFileSync(localPath, buffer);
    return localPath;
  } catch {
    return null;
  }
}

export async function saveSinglePdfArtifact(
  jobId: string,
  type: ArtifactType,
  pdfBase64: string,
  currentPath?: string | null
): Promise<string> {
  const dir = getLocalArtifactDir(jobId);
  const filename = currentPath ? path.basename(currentPath) : `${type}.pdf`;
  const localPath = path.join(dir, filename);
  const buffer = Buffer.from(pdfBase64, 'base64');
  fs.writeFileSync(localPath, buffer);

  try {
    await uploadToS3({
      key: getArtifactS3Key(jobId, type),
      body: buffer,
      contentType: 'application/pdf',
    });
  } catch (err: any) {
    console.warn(`⚠️ [ArtifactStorage] S3 backup skipped for ${type} (${jobId}): ${err.message}`);
  }
  return localPath;
}

export async function uploadScreenshotToS3(
  userId: string,
  jobId: string,
  screenshotPath: string
): Promise<string | undefined> {
  if (!fs.existsSync(screenshotPath)) return undefined;
  const key = `screenshots/${userId}/${jobId}/submission_proof.png`;
  try {
    const buffer = fs.readFileSync(screenshotPath);
    await uploadToS3({ key, body: buffer, contentType: 'image/png' });
    return key;
  } catch (err: any) {
    console.warn(`⚠️ [ArtifactStorage] Screenshot S3 upload skipped (${jobId}): ${err.message}`);
    return undefined;
  }
}

export async function ensureLocalScreenshot(
  jobId: string,
  currentPath?: string | null,
  s3Key?: string | null
): Promise<string | null> {
  if (currentPath && fs.existsSync(path.resolve(currentPath))) {
    return path.resolve(currentPath);
  }
  if (!s3Key) return null;
  try {
    const buffer = await downloadFromS3(s3Key);
    const dir = path.join(env.STORAGE_DIR, 'screenshots', jobId);
    fs.mkdirSync(dir, { recursive: true });
    const localPath = path.join(dir, 'submission_proof.png');
    fs.writeFileSync(localPath, buffer);
    return localPath;
  } catch {
    return null;
  }
}
