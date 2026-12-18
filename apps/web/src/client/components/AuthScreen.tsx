import { useState } from 'react';
import { Github, Lock, Mail, Sparkles } from 'lucide-react';
import { supabaseClient } from '../lib/supabase';

export function AuthScreen() {
  const [mode, setMode] = useState<'magic' | 'password' | 'signup'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!supabaseClient) return null;

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    const { error: err } = await supabaseClient!.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setLoading(false);
    if (err) {
      setError(err.message);
    } else {
      setMessage('Check your email for the magic sign-in link.');
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    if (mode === 'signup') {
      const { data, error: err } = await supabaseClient!.auth.signUp({
        email: email.trim(),
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      setLoading(false);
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
    setLoading(false);
    if (err) {
      setError(err.message);
    }
  };

  const handleOAuth = async (provider: 'github') => {
    setError(null);
    const { error: err } = await supabaseClient!.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    });
    if (err) setError(err.message);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-950 p-4 text-zinc-100">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 font-bold text-sm text-white">
            HZ
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-100">Humanzee PM</h1>
            <p className="text-xs text-zinc-400">
              Sign in to your workspace
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {message}
          </div>
        )}

        <div className="flex rounded-lg border border-zinc-800 bg-zinc-950 p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('password');
              setError(null);
              setMessage(null);
            }}
            className={`flex-1 rounded-md py-1.5 font-medium ${
              mode === 'password' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
            }`}
          >
            Password
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('magic');
              setError(null);
              setMessage(null);
            }}
            className={`flex-1 rounded-md py-1.5 font-medium ${
              mode === 'magic' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
            }`}
          >
            Magic Link
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
              setMessage(null);
            }}
            className={`flex-1 rounded-md py-1.5 font-medium ${
              mode === 'signup' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form
          onSubmit={mode === 'magic' ? handleMagicLink : handlePasswordSubmit}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Email
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                required
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'magic' && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 pl-9 pr-3 py-2 text-sm text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {loading
              ? 'Please wait...'
              : mode === 'magic'
              ? 'Send Magic Link'
              : mode === 'signup'
              ? 'Create Account'
              : 'Sign In'}
          </button>
        </form>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-zinc-800" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase">
            <span className="bg-zinc-900 px-2 text-zinc-500">Or continue with</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleOAuth('github')}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          <Github className="h-4 w-4" /> GitHub
        </button>
      </div>
    </div>
  );
}
