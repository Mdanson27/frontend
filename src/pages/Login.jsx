import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
} from 'firebase/auth';
import api from '../api';
import { adminApi } from '../api';

/**
 * Zimba Rent — Professional Login
 * - Firebase Auth (Email/Password)
 * - Remember me (local vs session)
 * - Show/hide password
 * - Strong validation & error mapping
 * - Loading & disabled states
 * - Password reset (email)
 * - Post-login: fetch ID token and (optionally) hand it to your backend
 *
 * To integrate with backend:
 *   - After sign-in, we fetch an ID token and store it in localStorage.
 *   - Your axios instance can attach it as Authorization: Bearer <token>.
 */

// ---------- Firebase init (safe for HMR) ----------
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
};

if (!getApps().length) initializeApp(firebaseConfig);
const auth = getAuth();

// ---------- Small utilities ----------
const emailRegex =
  // basic robust email check
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

function classNames(...xs) {
  return xs.filter(Boolean).join(' ');
}

const ErrorBanner = ({ msg }) =>
  !msg ? null : (
    <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 px-3 py-2 text-sm">
      {msg}
    </div>
  );

const SuccessBanner = ({ msg }) =>
  !msg ? null : (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 px-3 py-2 text-sm">
      {msg}
    </div>
  );

// Map Firebase auth error codes to human messages
function mapAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'The email address is invalid.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Incorrect email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please try again later.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

// ---------- Main ----------
export default function Login() {
  const navigate = useNavigate();

  // form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(true);

  // ui state
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  // auto-redirect if already authed
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        // already logged in
        const token = await user.getIdToken();
        localStorage.setItem('zimba.token', token);
        try {
  const me = await adminApi.whoami();
  if (me?.ok) {
    navigate('/admin', { replace: true });
    return;
  }
} catch (_) {
  // not admin, just continue
}
navigate('/dashboard', { replace: true });

      }
    });
    return () => unsub();
  }, [navigate]);

  const canSubmit = useMemo(() => {
    return emailRegex.test(email) && password.length >= 6 && !loading;
  }, [email, password, loading]);

  const onSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      setErrMsg('');
      setOkMsg('');

      if (!emailRegex.test(email)) {
        setErrMsg('Enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        setErrMsg('Password must be at least 6 characters.');
        return;
      }

      try {
        setLoading(true);
        await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);

        // Fetch ID token and store for backend API calls
        const token = await cred.user.getIdToken(/* forceRefresh? false */);
        localStorage.setItem('zimba.token', token);

        // Optional: you can fetch profile/role here from your backend if needed
        // await api.get('/me', { headers: { Authorization: `Bearer ${token}` } });

        navigate('/dashboard', { replace: true });
      } catch (err) {
        setErrMsg(mapAuthError(err));
      } finally {
        setLoading(false);
      }
    },
    [email, password, remember, navigate]
  );

  const onResetPassword = useCallback(
    async (e) => {
      e.preventDefault();
      setErrMsg('');
      setOkMsg('');

      if (!emailRegex.test(resetEmail)) {
        setErrMsg('Enter a valid email to reset your password.');
        return;
      }
      try {
        setLoading(true);
        await api.post('/api/auth/send-reset', { email: resetEmail.trim() });
        setOkMsg('Password reset email sent. Check your inbox.');
        setResetOpen(false);
      } catch (err) {
        setErrMsg(mapAuthError(err));
      } finally {
        setLoading(false);
      }
    },
    [resetEmail]
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#153e75]/5 via-white to-white flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        {/* Card */}
        <div className="bg-white rounded-2xl shadow-xl p-6 md:p-8 border border-gray-100">
          {/* Brand */}
          <div className="flex flex-col items-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[#153e75] text-white grid place-items-center shadow">
              {/* Simple Z icon */}
              <span className="text-xl font-bold">Z</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold text-[#153e75]">Zimba Rent</h1>
            <p className="text-sm text-gray-500">Sign in to manage your properties and tenants</p>
          </div>

          {/* Alerts */}
          <div className="space-y-2 mb-4">
            <ErrorBanner msg={errMsg} />
            <SuccessBanner msg={okMsg} />
          </div>

          {/* Form */}
          <form onSubmit={onSubmit} className="grid gap-4">
            <label className="block">
              <div className="text-sm font-medium text-gray-700">Email</div>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={classNames(
                  'mt-1 w-full rounded-xl border px-3 py-2 outline-none',
                  'focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]',
                  !email ? 'border-gray-300' : emailRegex.test(email) ? 'border-emerald-300' : 'border-rose-300'
                )}
                required
              />
            </label>

            <label className="block">
              <div className="text-sm font-medium text-gray-700">Password</div>
              <div className="mt-1 relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={classNames(
                    'w-full rounded-xl border px-3 py-2 pr-12 outline-none',
                    'focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]',
                    password.length === 0 ? 'border-gray-300' : password.length >= 6 ? 'border-emerald-300' : 'border-rose-300'
                  )}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-xs text-gray-600 hover:bg-gray-100"
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                >
                  {showPwd ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>

            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm text-gray-600 select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="rounded border-gray-300"
                />
                Remember me
              </label>

              <button
                type="button"
                onClick={() => {
                  setResetEmail(email);
                  setResetOpen(true);
                  setErrMsg('');
                  setOkMsg('');
                }}
                className="text-sm text-[#153e75] hover:underline"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={!canSubmit}
              className={classNames(
                'w-full inline-flex items-center justify-center px-4 py-2 rounded-xl text-white transition',
                canSubmit ? 'bg-[#153e75] hover:opacity-95' : 'bg-gray-300 cursor-not-allowed'
              )}
            >
              {loading ? (
                <span className="inline-flex items-center gap-2">
                  <span className="h-4 w-4 border-2 border-white/60 border-t-transparent rounded-full animate-spin" />
                  Signing in...
                </span>
              ) : (
                'Log In'
              )}
            </button>
          </form>

          {/* Footer */}
          <div className="mt-6 text-center text-xs text-gray-500">
  By continuing you agree to Zimba Rent’s <Link to="/terms" className="underline text-[#153e75]">Terms</Link> and Privacy Policy.
</div>

        </div>

        {/* Links */}
<div className="text-center text-sm mt-4 text-gray-600">
  <span>Need an account? </span>
  <Link className="text-[#153e75] hover:underline" to="/signup">
    Create an account
  </Link>
</div>

      </div>

      {/* Reset Password Modal */}
      {resetOpen && (
        <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h3 className="text-lg font-semibold">Reset Password</h3>
              <button
                onClick={() => setResetOpen(false)}
                className="p-2 rounded-lg hover:bg-gray-100"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <form onSubmit={onResetPassword} className="p-5 grid gap-4">
              <label className="block">
                <div className="text-sm font-medium text-gray-700">Email</div>
                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]"
                  required
                />
              </label>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading || !emailRegex.test(resetEmail)}
                  className={classNames(
                    'px-4 py-2 rounded-xl text-white',
                    loading || !emailRegex.test(resetEmail)
                      ? 'bg-gray-300 cursor-not-allowed'
                      : 'bg-[#153e75] hover:opacity-95'
                  )}
                >
                  Send reset link
                </button>
              </div>
            </form>

            {okMsg && <div className="px-5 pb-5"><SuccessBanner msg={okMsg} /></div>}
            {errMsg && <div className="px-5 pb-5"><ErrorBanner msg={errMsg} /></div>}
          </div>
        </div>
      )}
    </div>
  );
}
