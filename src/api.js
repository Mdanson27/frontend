// src/api.js
import axios from "axios";

// ------------------------------------------------------------
// Axios instance
// ------------------------------------------------------------
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:3000",
  withCredentials: false,
});

// Attach Firebase ID token from localStorage
api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem("zimba.token");
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

// Surface gate errors consistently (terms / invoice gating)
api.interceptors.response.use(
  (r) => r,
  (err) => {
    const code = err?.response?.status;
    const e = err?.response?.data || {};
    if (code === 451 && e?.error === "terms_not_accepted") {
      err.gate = "terms";
    } else if (
      code === 402 &&
      (e?.error === "payment_required" || e?.error === "invoice_unpaid")
    ) {
      err.gate = "invoice";
      if (e?.invoice) err.invoice = e.invoice;
    }
    throw err;
  }
);

export default api;

// Small helper for idempotency headers on mutating calls
const idemKey = () =>
  (crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`)
    .replace(/[^a-zA-Z0-9-]/g, "");

// ------------------------------------------------------------
// Account / Auth
// ------------------------------------------------------------
export const accountApi = {
  me: async () => (await api.get("/api/account")).data,
  terms: async () => (await api.get("/api/terms")).data,
  acceptTerms: async () => (await api.post("/api/account/accept-terms")).data,
  // server-sent password reset email
  sendReset: async (email) =>
    (await api.post("/api/auth/send-reset", { email })).data,
};

// ------------------------------------------------------------
// Properties
// ------------------------------------------------------------
export const propertiesApi = {
  list: async () => (await api.get("/api/properties")).data,
  get: async (id) => (await api.get(`/api/properties/${id}`)).data,
  create: async (payload) =>
    (
      await api.post("/api/properties", payload, {
        headers: { "Idempotency-Key": idemKey() },
      })
    ).data,
  update: async (id, patch) =>
    (
      await api.patch(`/api/properties/${id}`, patch, {
        headers: { "Idempotency-Key": idemKey() },
      })
    ).data,
  archive: async (id) =>
    (
      await api.delete(`/api/properties/${id}`, {
        headers: { "Idempotency-Key": idemKey() },
      })
    ).data,
};

// ------------------------------------------------------------
// Tenants
// ------------------------------------------------------------
export const tenantsApi = {
  list: async (params = {}) => (await api.get("/api/tenants", { params })).data,
  get: async (id) => (await api.get(`/api/tenants/${id}`)).data,
  create: async (payload) =>
    (
      await api.post("/api/tenants", payload, {
        headers: { "Idempotency-Key": idemKey() },
      })
    ).data,
  update: async (id, patch) =>
    (
      await api.patch(`/api/tenants/${id}`, patch, {
        headers: { "Idempotency-Key": idemKey() },
      })
    ).data,
  archive: async (id) =>
    (
      await api.delete(`/api/tenants/${id}`, {
        headers: { "Idempotency-Key": idemKey() },
      })
    ).data,
};

// ------------------------------------------------------------
// Payments
// ------------------------------------------------------------
export const paymentsApi = {
  list: async (params = {}) => (await api.get("/api/payments", { params })).data,
  markPaid: async ({ tenantIds, amount, month, paymentDate }) =>
    (
      await api.post(
        "/api/payments/mark-paid",
        { tenantIds, amount, month, paymentDate },
        { headers: { "Idempotency-Key": idemKey() } }
      )
    ).data,
};

// ------------------------------------------------------------
// Reminders
// ------------------------------------------------------------
export const remindersApi = {
  logs: async (params = {}) =>
    (await api.get("/api/reminders/logs", { params })).data,
  send: async (tenantIds) =>
    (
      await api.post(
        "/api/reminders/send",
        { tenantIds },
        { headers: { "Idempotency-Key": idemKey() } }
      )
    ).data,
};

// ------------------------------------------------------------
// Billing (landlord self-service)
// ------------------------------------------------------------
export const billingApi = {
  myInvoices: async (params = {}) =>
    (await api.get("/api/billing/invoices", { params })).data,
  markPaid: async (invoiceId, reference = "") =>
    (
      await api.post(
        `/api/billing/invoices/${invoiceId}/mark-paid`,
        { reference },
        { headers: { "Idempotency-Key": idemKey() } }
      )
    ).data,
};

// ------------------------------------------------------------
// Exports (CSV)
// ------------------------------------------------------------
export const exportApi = {
  tenantsCsv: async () =>
    (
      await api.get("/api/export/tenants.csv", {
        responseType: "blob",
      })
    ).data,
  paymentsCsv: async (params = {}) =>
    (
      await api.get("/api/export/payments.csv", {
        params,
        responseType: "blob",
      })
    ).data,
};

// ------------------------------------------------------------
// Admin API (matches Admin.jsx usage exactly)
// ------------------------------------------------------------
export const adminApi = {
  // 200 only if the logged-in user email is on ADMIN_EMAILS
  whoami: async () => (await api.get("/api/admin/whoami")).data,

  // List landlords with optional { q, afterEmail, limit }
  listLandlords: async (params = {}) =>
    (await api.get("/api/admin/landlords", { params })).data,

  // Import Firebase Auth users into Firestore landlords (skips admin emails)
  backfill: async () =>
    (await api.post("/api/admin/landlords/backfill")).data,

  // Exact match search by email; auto-creates landlord doc if the auth user exists
  searchByEmail: async (email) =>
    (await api.get("/api/admin/landlords/search", { params: { email } })).data,

  // Invoices for a landlord
  listInvoices: async (uid) =>
    (await api.get("/api/admin/invoices", { params: { uid } })).data,

  // Change landlord subscription status: 'trial' | 'active' | 'suspended'
  setStatus: async (uid, status) =>
    (await api.post(`/api/admin/landlords/${uid}/set-status`, { status })).data,

  // Issue an invoice (month optional 'YYYY-MM')
  issueInvoice: async (uid, month) =>
    (await api.post("/api/admin/invoices/issue", { uid, month })).data,

  // Update invoice status: 'paid' | 'open' | 'overdue'
  markInvoice: async (id, status, reference = "") =>
    (await api.post(`/api/admin/invoices/${id}/mark`, { status, reference }))
      .data,
};
