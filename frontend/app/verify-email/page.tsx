'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [state, setState] = useState<'verifying' | 'ok' | 'err'>('verifying');
  const [message, setMessage] = useState('Verifying your email…');

  useEffect(() => {
    if (!token) {
      setState('err');
      setMessage('Missing verification token.');
      return;
    }
    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Verification failed');
        setState('ok');
        setMessage(data.message || 'Email verified successfully!');
      })
      .catch((err) => {
        setState('err');
        setMessage(err.message || 'Verification failed.');
      });
  }, [token]);

  return (
    <div style={{ textAlign: 'center', padding: '12px 0' }}>
      <p style={{ color: state === 'err' ? 'var(--red)' : state === 'ok' ? 'var(--green)' : 'var(--text-muted)', fontWeight: 600 }}>
        {message}
      </p>
      <div className="mt-4">
        <Link href="/login" className="btn btn-primary btn-md">Go to Sign In</Link>
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="auth-page">
      <div className="auth-card fade-in">
        <div className="auth-logo">
          <h1>AI Job <span>Agent</span></h1>
          <p>Email Verification</p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <VerifyEmailContent />
        </Suspense>
      </div>
    </div>
  );
}
