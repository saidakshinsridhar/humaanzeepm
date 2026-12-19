import { useState } from 'react';
import { supabaseClient } from '../lib/supabase';
import { HumanzeeWordmarkBanner } from './HumanzeeLogo';

const inputClass =
  'min-h-11 min-w-0 w-full rounded-lg border border-[#dedcd2] bg-white px-3 text-sm text-[#18181b]';
const primaryBtn =
  'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#111111] px-4 text-sm font-bold text-[#F5E600] shadow-sm hover:bg-[#242424] disabled:bg-zinc-400 disabled:text-zinc-100';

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
    <div className="flex min-h-screen items-center justify-center bg-[#f6f5ef] p-4 text-[#18181b]">
      <div className="w-full max-w-[430px] rounded-2xl border border-[#e5e3d8] bg-white p-6 shadow-xl">
        <HumanzeeWordmarkBanner />

        <div className="mt-5">
          <h1 className="text-xl font-bold tracking-tight text-[#111111]">
            Humanzee PM
          </h1>
          <p className="mt-1 text-xs font-medium text-zinc-600">
            Authorized Humanzee Labs & Dots team emails only.
          </p>
        </div>

        <div className="mt-4 flex rounded-[10px] bg-[#f3f2eb] p-1 text-xs font-semibold">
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
                mode === id
                  ? 'bg-[#111111] text-[#F5E600] shadow-sm'
                  : 'text-zinc-600 hover:text-[#111111]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold text-zinc-800">
            Email
            <input
              autoFocus
              required
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className={inputClass}
            />
          </label>

          {mode !== 'magic' && (
            <label className="grid gap-1.5 text-sm font-semibold text-zinc-800">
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
            <p
              role="status"
              className="rounded-lg border border-[#F5E600] bg-[#fefbe8] p-3 text-sm font-medium text-[#111111]"
            >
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
