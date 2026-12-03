'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setStatus({ text: data.message, ok: true });
    } catch (err: any) {
      setStatus({ text: err.message, ok: false });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card fade-in">
        <div className="auth-logo">
          <h1>AI Job <span>Agent</span></h1>
          <p>Reset your password</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reset-email">Account Email</label>
            <input
              id="reset-email"
              type="email"
              className="form-input"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          {status && (
            <p className={status.ok ? 'text-sm' : 'form-error'} style={status.ok ? { color: 'var(--green)', marginBottom: 12 } : undefined}>
              {status.text}
            </p>
          )}

          <button type="submit" className="btn btn-primary w-full btn-lg mt-2" disabled={loading}>
            {loading ? 'Sending link…' : 'Send Reset Link'}
          </button>
        </form>

        <div className="divider" />
        <p className="text-center text-sm text-muted">
          Remembered it?{' '}
          <Link href="/login" style={{ color: 'var(--accent)' }}>Back to Sign In</Link>
        </p>
      </div>
    </div>
  );
}
