import React, { useCallback, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { initializeApp, getApps } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword, updateProfile, setPersistence, browserLocalPersistence } from "firebase/auth";
import api from "../api";

// Firebase (same config used in Login)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
};
if (!getApps().length) initializeApp(firebaseConfig);
const auth = getAuth();

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const cn = (...xs) => xs.filter(Boolean).join(" ");

export default function Signup() {
  const nav = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm]   = useState("");
  const [accept, setAccept]     = useState(false); // accept ToS + billing
  const [showPwd, setShowPwd]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [err, setErr]           = useState("");
  const [ok, setOk]             = useState("");

  const canSubmit = useMemo(() =>
    fullName.trim().length >= 2 &&
    emailRegex.test(email) &&
    password.length >= 6 &&
    confirm === password &&
    accept &&
    !loading
  , [fullName, email, password, confirm, accept, loading]);

  const onSubmit = useCallback(async (e) => {
    e.preventDefault();
    setErr(""); setOk("");

    if (!canSubmit) return;

    try {
      setLoading(true);
      await setPersistence(auth, browserLocalPersistence);

      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (fullName.trim()) {
        await updateProfile(cred.user, { displayName: fullName.trim() });
      }

      // get token and persist for API
      const token = await cred.user.getIdToken();
      localStorage.setItem("zimba.token", token);

      // Ensure landlord record exists on backend (optional helper you added)
      try {
        await api.post("/api/register", { email: email.trim(), password: "******", name: fullName.trim() });
      } catch (_) { /* ignore if disabled on server */ }

      // Accept terms immediately if the user ticked the checkbox
      if (accept) {
        try { await api.post("/api/account/accept-terms", {}); } catch (_) {}
      }

      setOk("Account created. Redirecting…");
      nav("/dashboard", { replace: true });
    } catch (er) {
      const code = er?.code || "";
      const map = {
        "auth/email-already-in-use": "That email is already registered.",
        "auth/invalid-email": "The email address is invalid.",
        "auth/weak-password": "Password must be at least 6 characters.",
        "auth/network-request-failed": "Network error. Check your connection.",
      };
      setErr(map[code] || "Sign up failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [fullName, email, password, confirm, accept, nav]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#153e75]/5 via-white to-white flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl p-6 md:p-8 border border-gray-100">
          <div className="flex flex-col items-center mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[#153e75] text-white grid place-items-center shadow">
              <span className="text-xl font-bold">Z</span>
            </div>
            <h1 className="mt-3 text-2xl font-semibold text-[#153e75]">Create your account</h1>
            <p className="text-sm text-gray-500">For landlords managing properties & tenants</p>
          </div>

          {err ? <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 px-3 py-2 text-sm mb-3">{err}</div> : null}
          {ok  ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 px-3 py-2 text-sm mb-3">{ok}</div> : null}

          <form onSubmit={onSubmit} className="grid gap-4">
            <label className="block">
              <div className="text-sm font-medium text-gray-700">Full name</div>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Landlord"
                className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]"
                required
              />
            </label>

            <label className="block">
              <div className="text-sm font-medium text-gray-700">Email</div>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={cn(
                  "mt-1 w-full rounded-xl border px-3 py-2 outline-none",
                  email ? (emailRegex.test(email) ? "border-emerald-300" : "border-rose-300") : "border-gray-300",
                  "focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]"
                )}
                required
              />
            </label>

            <label className="block">
              <div className="text-sm font-medium text-gray-700">Password</div>
              <div className="mt-1 relative">
                <input
                  type={showPwd ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className={cn(
                    "w-full rounded-xl border px-3 py-2 pr-12 outline-none",
                    password.length ? (password.length >= 6 ? "border-emerald-300" : "border-rose-300") : "border-gray-300",
                    "focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]"
                  )}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-xs text-gray-600 hover:bg-gray-100"
                >
                  {showPwd ? "Hide" : "Show"}
                </button>
              </div>
            </label>

            <label className="block">
              <div className="text-sm font-medium text-gray-700">Confirm password</div>
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Repeat your password"
                className={cn(
                  "mt-1 w-full rounded-xl border px-3 py-2 outline-none",
                  confirm.length ? (confirm === password ? "border-emerald-300" : "border-rose-300") : "border-gray-300",
                  "focus:ring-2 focus:ring-[#f6ad1b]/50 focus:border-[#f6ad1b]"
                )}
                required
              />
            </label>

            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-1 rounded border-gray-300" />
              <span>
                I accept the <Link className="text-[#153e75] underline" to="/terms" target="_blank">Terms</Link> and the billing policy
                (<strong>0.5% of rent collected</strong> invoiced monthly).
              </span>
            </label>

            <button
              type="submit"
              disabled={!canSubmit}
              className={cn(
                "w-full inline-flex items-center justify-center px-4 py-2 rounded-xl text-white transition",
                canSubmit ? "bg-[#153e75] hover:opacity-95" : "bg-gray-300 cursor-not-allowed"
              )}
            >
              {loading ? (
                <span className="inline-flex items-center gap-2">
                  <span className="h-4 w-4 border-2 border-white/60 border-t-transparent rounded-full animate-spin" />
                  Creating account…
                </span>
              ) : (
                "Sign Up"
              )}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-gray-600">
            Already have an account?{" "}
            <Link className="text-[#153e75] hover:underline" to="/login">Log in</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
