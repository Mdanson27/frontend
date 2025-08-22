import React, { useEffect, useState, useCallback, useMemo, createContext, useContext } from 'react';
import { Outlet, Link, Navigate, Route, Routes, useLocation, useNavigate, BrowserRouter } from 'react-router-dom';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './lib/firebase';
import api from './api';
import Admin from './pages/Admin.jsx';

import Login from './pages/Login';
import Signup from './pages/Signup';
import Dashboard from './pages/Dashboard';

/* ================= Auth context ================= */
const AuthCtx = createContext({ user: null, token: null });
export const useAuth = () => useContext(AuthCtx);

function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, token: null, ready: false });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        localStorage.removeItem('zimba.token');
        setState({ user: null, token: null, ready: true });
        return;
      }
      const token = await user.getIdToken();
      localStorage.setItem('zimba.token', token);
      setState({ user, token, ready: true });
    });
    return () => unsub();
  }, []);

  // keep axios header in sync
  useEffect(() => {
    const token = state.token || localStorage.getItem('zimba.token');
    if (token) api.defaults.headers.common.Authorization = `Bearer ${token}`;
    else delete api.defaults.headers.common.Authorization;
  }, [state.token]);

  const value = useMemo(() => state, [state]);
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

/* =============== Helpers =============== */
function FullScreenLoader() {
  return (
    <div className="min-h-[60vh] grid place-items-center">
      <div className="flex items-center gap-3 text-gray-600">
        <span className="h-4 w-4 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
        Loading…
      </div>
    </div>
  );
}

/* =============== Terms page (reads from API) =============== */
function TermsPage() {
  const [txt, setTxt] = useState('Loading…');
  const [ver, setVer] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get('/api/terms');
        setTxt(data?.text || 'Terms unavailable.');
        setVer(data?.version || '');
      } catch {
        setTxt('Terms unavailable.');
      }
    })();
  }, []);
  return (
    <div className="prose max-w-none">
      <h1 className="text-2xl font-semibold">Terms of Service {ver ? `(v${ver})` : ''}</h1>
      <pre className="whitespace-pre-wrap text-sm mt-3">{txt}</pre>
    </div>
  );
}

/* =============== Account gate (terms + access) =============== */
function hasActiveAccess(acc) {
  if (!acc) return false;
  if (acc.acceptedTermsVersion !== acc.termsVersionRequired) return false;
  if (acc.subscriptionStatus === 'active') return true;
  const trialEnd = acc.trialEndsAt ? new Date(acc.trialEndsAt) : null;
  if (trialEnd && Date.now() < trialEnd.getTime()) return true;
  return false;
}

function AccountGate({ children }) {
  const [loading, setLoading] = useState(true);
  const [acc, setAcc] = useState(null);
  const [err, setErr] = useState('');
  const [accepting, setAccepting] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setErr('');
      const { data } = await api.get('/api/account');
      setAcc(data || {});
    } catch (e) {
      setErr('Failed to load account.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <FullScreenLoader />;
  if (err) return (
    <div className="max-w-lg mx-auto rounded-2xl border bg-rose-50 border-rose-200 text-rose-700 p-4">
      {err}
      <div className="mt-3">
        <button onClick={load} className="px-3 py-1.5 rounded-lg bg-white border hover:bg-gray-50">Retry</button>
      </div>
    </div>
  );
  if (!acc) return null;

  const needsTerms = acc.acceptedTermsVersion !== acc.termsVersionRequired;

  if (needsTerms) {
    return (
      <div className="max-w-xl mx-auto rounded-2xl border bg-white p-5">
        <h2 className="text-lg font-semibold">Accept updated Terms</h2>
        <p className="text-sm text-gray-600 mt-2">
          You must accept the latest Terms of Service (v{acc.termsVersionRequired}) to use the dashboard.
        </p>
        <div className="flex items-center gap-2 mt-4">
          <Link to="/terms" className="px-3 py-2 rounded-xl bg-white border hover:bg-gray-50">View Terms</Link>
          <button
            className="px-3 py-2 rounded-xl bg-[#153e75] text-white disabled:opacity-60"
            disabled={accepting}
            onClick={async () => {
              try {
                setAccepting(true);
                await api.post('/api/account/accept-terms', {});
                await load();
              } finally {
                setAccepting(false);
              }
            }}
          >
            {accepting ? 'Saving…' : 'I Accept'}
          </button>
        </div>
      </div>
    );
  }

  if (!hasActiveAccess(acc)) {
    const trialEnds = acc.trialEndsAt ? new Date(acc.trialEndsAt) : null;
    return (
      <div className="max-w-xl mx-auto rounded-2xl border bg-white p-5">
        <h2 className="text-lg font-semibold">Account inactive</h2>
        <p className="text-sm text-gray-600 mt-2">
          Your account doesn’t have active access. {trialEnds ? `Trial ends on ${trialEnds.toDateString()}.` : 'Your trial has ended.'}
        </p>
        <p className="text-sm text-gray-600 mt-2">
          Billing is handled by monthly invoices (0.5% of total rent) sent to your signup email. Once paid, your access is re-enabled.
        </p>
        <div className="flex items-center gap-2 mt-4">
          <button onClick={load} className="px-3 py-2 rounded-xl bg-white border hover:bg-gray-50">Refresh status</button>
          <a href="mailto:support@zimba.example" className="px-3 py-2 rounded-xl bg-white border hover:bg-gray-50">Contact support</a>
        </div>
      </div>
    );
  }

  return children;
}

/* =============== Route guards =============== */
function PrivateRoute({ element }) {
  const { user, ready } = useAuth();
  if (!ready) return <FullScreenLoader />;
  return user ? <AccountGate>{element}</AccountGate> : <Navigate to="/login" replace />;
}

function PublicOnlyRoute({ element }) {
  const { user, ready } = useAuth();
  if (!ready) return <FullScreenLoader />;
  return user ? <Navigate to="/dashboard" replace /> : element;
}

/* =============== App Shell =============== */
function Shell() {
  const { user } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();

  const doLogout = useCallback(async () => {
    await signOut(auth);
    localStorage.removeItem('zimba.token');
    nav('/login', { replace: true });
  }, [nav]);

  const link = (active) =>
    `px-3 py-1.5 rounded-lg ${active ? 'bg-brand-navy text-white' : 'hover:bg-gray-100 text-gray-800'}`;

  return (
    <main className="min-h-screen">
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b">
        <div className="max-w-6xl mx-auto flex items-center justify-between p-4">
          <Link to="/dashboard" className="text-xl font-semibold text-brand-navy">Zimba Rent</Link>
          <nav className="flex items-center gap-2 text-sm">
            <Link className={link(loc.pathname.startsWith('/dashboard'))} to="/dashboard">Dashboard</Link>
            {user ? (
              <button onClick={doLogout} className="px-3 py-1.5 rounded-lg bg-white border hover:bg-gray-50">Logout</button>
            ) : (
              <>
                <Link className={link(loc.pathname === '/signup')} to="/signup">Sign up</Link>
                <Link className={link(loc.pathname === '/login')} to="/login">Login</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <section className="max-w-6xl mx-auto p-4 md:p-6">
        <Outlet />
      </section>

      <footer className="py-6 text-center text-xs text-gray-500">
        © {new Date().getFullYear()} Zimba Rent
      </footer>
    </main>
  );
}

/* =============== Pages wiring =============== */
function NotFound() {
  return (
    <div className="card text-center">
      <div className="text-lg font-semibold mb-1">Page not found</div>
      <div className="text-sm text-gray-600">The page you’re looking for doesn’t exist.</div>
      <div className="mt-4">
        <Link to="/dashboard" className="btn">Go to Dashboard</Link>
      </div>
    </div>
  );
}

/* =============== App root =============== */
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public shell wraps all routes for consistent header/footer */}
          <Route element={<Shell />}>
            {/* Public */}
            <Route path="/login" element={<PublicOnlyRoute element={<Login />} />} />
            <Route path="/signup" element={<PublicOnlyRoute element={<Signup />} />} />
            <Route path="/terms" element={<TermsPage />} />

            <Route path="/admin" element={<Admin />} />

            {/* Private */}
            <Route path="/dashboard" element={<PrivateRoute element={<Dashboard />} />} />

            {/* Default redirect */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            {/* 404 */}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
