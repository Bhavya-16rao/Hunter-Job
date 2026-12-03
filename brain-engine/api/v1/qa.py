import json
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel
from groq import Groq
from config import settings

router = APIRouter()


class AnswerQuestionRequest(BaseModel):
    question: str
    options: Optional[List[str]] = None
    job_title: str = ""
    company_name: str = ""
    resume_content: str = ""
    candidate_profile: Dict[str, Any] = {}


class AnswerQuestionResponse(BaseModel):
    answer: str
    confidence: float


@router.post("/answer-question", response_model=AnswerQuestionResponse)
async def answer_question(request: AnswerQuestionRequest):
    question = (request.question or "").strip()
    if not question:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="question is required.",
        )

    if not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GROQ_API_KEY is not configured.",
        )

    client = Groq(api_key=settings.GROQ_API_KEY)
    model = settings.GROQ_MODEL
    if "llama" in model.lower():
        model = "qwen/qwen3.8-27b"

    options_block = (
        f"\nAllowed options (you MUST pick one verbatim): {json.dumps(request.options)}"
        if request.options
        else ""
    )

    system_prompt = (
        "You fill out job application screening questions truthfully using ONLY the candidate's "
        "resume and profile. Never fabricate credentials, years of experience, or authorization status. "
        "Return ONLY valid JSON: {\"answer\": \"...\", \"confidence\": 0.0_to_1.0}."
    )

    user_prompt = (
        f"Company: {request.company_name}\n"
        f"Role: {request.job_title}\n"
        f"Question: {question}{options_block}\n\n"
        f"Candidate Profile:\n{json.dumps(request.candidate_profile, indent=2)}\n\n"
        f"Resume:\n{request.resume_content[:4000]}"
    )

    try:
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
        )
        data = json.loads(response.choices[0].message.content or "{}")
        return AnswerQuestionResponse(
            answer=str(data.get("answer", "")).strip(),
            confidence=float(data.get("confidence", 0.5)),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to answer question: {str(e)}",
        )
