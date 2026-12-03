export interface EvaluationRequest {
  job_title: string;
  job_description: string;
  resume_content?: string;
}

export interface EvaluationResult {
  score: number;
  explanation: string;
  key_matches: string[];
  missing_keywords: string[];
}

export interface GenerateArtifactsRequest {
  job_title: string;
  company_name: string;
  job_description: string;
  resume_content?: string;
  output_dir?: string;
}

export interface GenerateArtifactsResponse {
  resume_pdf_path: string;
  cover_letter_pdf_path: string;
  resume_pdf_base64?: string;
  cover_letter_pdf_base64?: string;
  tailored_resume_markdown: string;
  cover_letter_markdown: string;
}

export interface RecompilePdfRequest {
  markdown_content: string;
  doc_type: 'resume' | 'cover-letter';
  job_title?: string;
  company_name?: string;
}

export interface RecompilePdfResponse {
  pdf_base64: string;
}

export interface AnswerQuestionRequest {
  question: string;
  options?: string[];
  job_title?: string;
  company_name?: string;
  resume_content?: string;
  candidate_profile?: Record<string, unknown>;
}

export interface AnswerQuestionResponse {
  answer: string;
  confidence: number;
}
