'use client';

import { Suspense, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      setStatus({ text: 'Missing reset token in URL.', ok: false });
      return;
    }
    if (password.length < 8) {
      setStatus({ text: 'Password must be at least 8 characters.', ok: false });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed');
      setStatus({ text: data.message, ok: true });
      setTimeout(() => router.push('/login'), 1500);
    } catch (err: any) {
      setStatus({ text: err.message, ok: false });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-group">
        <label className="form-label" htmlFor="new-password">New Password</label>
        <input
          id="new-password"
          type="password"
          className="form-input"
          placeholder="Min 8 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>

      {status && (
        <p className={status.ok ? 'text-sm' : 'form-error'} style={status.ok ? { color: 'var(--green)', marginBottom: 12 } : undefined}>
          {status.text}
        </p>
      )}

      <button type="submit" className="btn btn-primary w-full btn-lg mt-2" disabled={loading}>
        {loading ? 'Updating…' : 'Update Password'}
      </button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="auth-page">
      <div className="auth-card fade-in">
        <div className="auth-logo">
          <h1>AI Job <span>Agent</span></h1>
          <p>Choose a new password</p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <ResetPasswordForm />
        </Suspense>
        <div className="divider" />
        <p className="text-center text-sm text-muted">
          <Link href="/login" style={{ color: 'var(--accent)' }}>Back to Sign In</Link>
        </p>
      </div>
    </div>
  );
}
