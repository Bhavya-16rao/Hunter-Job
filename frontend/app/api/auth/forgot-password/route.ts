import { NextRequest, NextResponse } from 'next/server';
import { getBackendUrl } from '@/lib/internalAuth';

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const res = await fetch(`${getBackendUrl()}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    const data = await res.text();
    return new NextResponse(data, {
      status: res.status,
      headers: { 'Content-Type': res.headers.get('content-type') || 'application/json' },
    });
  } catch {
    return NextResponse.json({ error: 'Backend service unavailable' }, { status: 502 });
  }
}
