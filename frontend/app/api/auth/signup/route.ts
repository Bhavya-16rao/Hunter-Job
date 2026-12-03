import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = (
  process.env.AUTOMATION_ENGINE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

/**
 * Server-side proxy for user signup so browser requests never need direct
 * access to AUTOMATION_ENGINE_URL or cross-origin CORS configuration.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const res = await fetch(`${BACKEND_URL}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });

    const data = await res.text();
    return new NextResponse(data, {
      status: res.status,
      headers: {
        'Content-Type': res.headers.get('content-type') || 'application/json',
      },
    });
  } catch (err: any) {
    console.error('[Auth Signup Proxy] Downstream request failed:', err.message);
    return NextResponse.json(
      { error: 'Backend service unavailable' },
      { status: 502 }
    );
  }
}
