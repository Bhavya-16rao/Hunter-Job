import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getBackendUrl, signedBackendHeaders } from '@/lib/internalAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id as string | undefined;
  if (!userId) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const upstream = await fetch(`${getBackendUrl()}/api/me/events`, {
      headers: signedBackendHeaders(userId),
      cache: 'no-store',
    });

    if (!upstream.ok || !upstream.body) {
      return new Response('Event stream unavailable', { status: 502 });
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      },
    });
  } catch {
    return new Response('Event stream unavailable', { status: 502 });
  }
}
