import { useState } from 'react';
import { supabaseClient } from '../lib/supabase';

const inputClass =
  'min-h-11 min-w-0 w-full rounded-lg border border-[#dfe2d9] bg-white px-3 text-sm text-[#232820]';
const primaryBtn =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#315843] px-4 text-sm font-semibold text-white shadow-[0_2px_3px_#21382a22] hover:bg-[#234332] disabled:bg-[#66786c]';

export function AuthScreen() {
  const [mode, setMode] = useState<'password' | 'magic' | 'signup'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  if (!supabaseClient) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');

    try {
      if (mode === 'magic') {
        const { error: err } = await supabaseClient!.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: window.location.origin },
        });
        if (err) {
          setError(err.message);
        } else {
          setMessage('Check your email for the magic sign-in link.');
        }
        return;
      }

      if (mode === 'signup') {
        const { data, error: err } = await supabaseClient!.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (err) {
          setError(err.message);
        } else if (!data.session) {
          setMessage('Account created. Check your email to confirm before signing in.');
        }
        return;
      }

      const { error: err } = await supabaseClient!.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (err) setError(err.message);
    } catch {
      setError('Could not sign in. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f7f7f2] p-4 text-[#232820]">
      <div className="w-full max-w-[420px] rounded-2xl border border-[#e5e8df] bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-[#315843] text-white">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M2.5 11.8 12 3l9.5 8.8-3.5 3.3-6-5.6-6 5.6-3.5-3.3Z" fill="currentColor" />
              <path d="M8.1 16.8 12 13l3.9 3.8L12 21l-3.9-4.2Z" fill="currentColor" opacity=".7" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#232820]">
              Sign in to Humanzee PM
            </h1>
            <p className="text-xs font-medium text-[#60675b]">
              Team workspace · Dots & Humanzee Labs
            </p>
          </div>
        </div>

        <div className="mt-5 flex rounded-[10px] bg-[#f3f4ef] p-1 text-xs font-semibold">
          {(
            [
              ['password', 'Password'],
              ['magic', 'Magic link'],
              ['signup', 'Sign up'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setError('');
                setMessage('');
              }}
              className={`min-h-9 flex-1 rounded-lg px-2 ${
                mode === id ? 'bg-white text-[#2e553e] shadow-sm' : 'text-[#596158]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold text-[#454c42]">
            Email
            <input
              autoFocus
              required
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className={inputClass}
            />
          </label>

          {mode !== 'magic' && (
            <label className="grid gap-1.5 text-sm font-semibold text-[#454c42]">
              Password
              <input
                required
                minLength={6}
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </label>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-[#faeee7] p-3 text-sm text-[#84492d]">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="rounded-lg bg-[#eef4eb] p-3 text-sm text-[#2c523c]">
              {message}
            </p>
          )}

          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy
              ? 'Please wait…'
              : mode === 'magic'
              ? 'Send magic link'
              : mode === 'signup'
              ? 'Create account'
              : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
