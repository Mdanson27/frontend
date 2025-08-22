import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../api';

function Badge({ children, tone = 'slate' }) {
  const t = {
    slate: 'bg-slate-50 text-slate-700 border-slate-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  }[tone];
  return <span className={`px-2 py-1 text-xs rounded-full border ${t}`}>{children}</span>;
}

export default function Admin() {
  const nav = useNavigate();
  const [isAdmin, setIsAdmin] = useState(false);

  // list
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [next, setNext] = useState(null);
  const [loadingList, setLoadingList] = useState(false);

  // detail
  const [selected, setSelected] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [month, setMonth] = useState('');

  const [toast, setToast] = useState('');
  const [err, setErr] = useState('');

  // gate
  useEffect(() => {
    (async () => {
      try {
        await adminApi.whoami();
        setIsAdmin(true);
      } catch {
        nav('/dashboard', { replace: true });
      }
    })();
  }, [nav]);

  async function loadList(reset = true, cursor = null) {
    setLoadingList(true);
    setErr('');
    try {
      const r = await adminApi.listLandlords({
        q: q.trim() || undefined,
        afterEmail: cursor || undefined,
        limit: 50,
      });
      if (reset) setRows(r.items);
      else setRows(prev => [...prev, ...r.items]);
      setNext(r.next || null);
    } catch {
      setErr('Failed to load landlords.');
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    if (isAdmin) loadList(true, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // debounce search
  useEffect(() => {
    if (!isAdmin) return;
    const t = setTimeout(() => loadList(true, null), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  async function backfill() {
    setErr('');
    setToast('');
    setLoadingList(true);
    try {
      const r = await adminApi.backfill();
      setToast(`Backfill complete: created ${r.created} record(s).`);
      await loadList(true, null);
    } catch {
      setErr('Backfill failed.');
    } finally {
      setLoadingList(false);
    }
  }

  async function openDetail(l) {
    setSelected(l);
    setInvoices([]);
    setLoadingDetail(true);
    try {
      const inv = await adminApi.listInvoices(l.uid);
      setInvoices(inv);
    } catch {
      setErr('Failed to load invoices.');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function setStatus(status) {
    if (!selected) return;
    setLoadingDetail(true);
    setErr('');
    try {
      await adminApi.setStatus(selected.uid, status);
      setSelected({ ...selected, subscriptionStatus: status });
      setRows(rows.map(r => r.uid === selected.uid ? { ...r, subscriptionStatus: status } : r));
    } catch {
      setErr('Failed to update status.');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function issue() {
    if (!selected) return;
    setLoadingDetail(true);
    setErr('');
    try {
      await adminApi.issueInvoice(selected.uid, month);
      const inv = await adminApi.listInvoices(selected.uid);
      setInvoices(inv);
      setToast('Invoice issued.');
    } catch {
      setErr('Failed to issue invoice.');
    } finally {
      setLoadingDetail(false);
    }
  }

  async function mark(invId, status) {
    const reference = status === 'paid' ? prompt('Payment reference (optional):', '') || '' : '';
    setLoadingDetail(true);
    setErr('');
    try {
      await adminApi.markInvoice(invId, status, reference);
      setInvoices(prev => prev.map(i => i.id === invId ? {
        ...i, status, reference, paidAt: status === 'paid' ? new Date() : null
      } : i));
      setToast('Invoice updated.');
    } catch {
      setErr('Failed to update invoice.');
    } finally {
      setLoadingDetail(false);
    }
  }

  if (!isAdmin) return null;

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-7xl mx-auto grid gap-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-[#153e75]">Zimba Rent — Admin</h1>
            <p className="text-sm text-gray-600">Manage landlords, invoices, and access.</p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={backfill} className="h-10 px-4 rounded-xl border bg-white hover:bg-slate-50">Sync Firebase Users</button>
            <button onClick={() => loadList(true, null)} className="h-10 px-4 rounded-xl text-white bg-[#153e75]">Refresh</button>
          </div>
        </div>

        {(toast || err) && (
          <div className="grid gap-2">
            {toast && <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 px-3 py-2 text-sm">{toast}</div>}
            {err && <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 px-3 py-2 text-sm">{err}</div>}
          </div>
        )}

        <div className="bg-white rounded-2xl shadow p-5 border">
          <div className="flex flex-col md:flex-row md:items-end gap-3">
            <label className="flex-1">
              <div className="text-sm font-medium text-gray-700">Search</div>
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder="Filter by email…"
                className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-300"
              />
            </label>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500">
                  <th className="py-2">Email</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Open/Overdue</th>
                  <th className="py-2">Trial Ends</th>
                  <th className="py-2">Created</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(l => (
                  <tr key={l.uid} className="border-t">
                    <td className="py-2">{l.email}</td>
                    <td className="py-2">
                      {l.subscriptionStatus === 'active' && <Badge tone="emerald">active</Badge>}
                      {l.subscriptionStatus === 'trial' && <Badge tone="indigo">trial</Badge>}
                      {l.subscriptionStatus === 'suspended' && <Badge tone="amber">suspended</Badge>}
                    </td>
                    <td className="py-2">{l.openInvoices}</td>
                    <td className="py-2">{l.trialEndsAt ? new Date(l.trialEndsAt).toLocaleDateString() : '—'}</td>
                    <td className="py-2">{l.createdAt ? new Date(l.createdAt).toLocaleDateString() : '—'}</td>
                    <td className="py-2 space-x-2">
                      <button onClick={() => openDetail(l)} className="px-3 py-1 rounded-lg border bg-white hover:bg-slate-50">View</button>
                      <button onClick={() => (setSelected(l), setStatus('active'))} className="px-3 py-1 rounded-lg border bg-white hover:bg-emerald-50">Set Active</button>
                      <button onClick={() => (setSelected(l), setStatus('suspended'))} className="px-3 py-1 rounded-lg border bg-white hover:bg-amber-50">Suspend</button>
                    </td>
                  </tr>
                ))}
                {!loadingList && rows.length === 0 && (
                  <tr><td className="py-6 text-gray-500" colSpan={6}>No landlords yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3">
            {next ? (
              <button
                onClick={() => loadList(false, next.afterEmail)}
                className="h-10 px-4 rounded-xl border bg-white hover:bg-slate-50"
                disabled={loadingList}
              >
                {loadingList ? 'Loading…' : 'Load more'}
              </button>
            ) : (
              <span className="text-xs text-gray-500">End of list</span>
            )}
          </div>
        </div>

        {selected && (
          <div className="bg-white rounded-2xl shadow p-5 border">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-gray-500">Landlord</div>
                <div className="font-medium">{selected.email}</div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={selected.subscriptionStatus === 'active' ? 'emerald' : selected.subscriptionStatus === 'trial' ? 'indigo' : 'amber'}>
                  {selected.subscriptionStatus}
                </Badge>
                <button onClick={() => setStatus('active')} className="px-3 py-1.5 rounded-lg border bg-white hover:bg-emerald-50">Set Active</button>
                <button onClick={() => setStatus('suspended')} className="px-3 py-1.5 rounded-lg border bg-white hover:bg-amber-50">Suspend</button>
                <button onClick={() => setStatus('trial')} className="px-3 py-1.5 rounded-lg border bg-white hover:bg-indigo-50">Set Trial</button>
              </div>
            </div>

            <div className="mt-4 flex items-end gap-2">
              <label>
                <div className="text-sm text-gray-700">Issue invoice for month (YYYY-MM)</div>
                <input
                  value={month}
                  onChange={e => setMonth(e.target.value)}
                  placeholder="2025-07"
                  className="mt-1 rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-amber-300 focus:border-amber-300"
                />
              </label>
              <button onClick={issue} disabled={loadingDetail} className="h-10 px-4 rounded-xl text-white bg-[#153e75]">
                Issue Invoice
              </button>
            </div>

            <div className="mt-5">
              <div className="text-sm font-medium text-gray-700 mb-3">Invoices</div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500">
                      <th className="py-2">Month</th>
                      <th className="py-2">Fee (UGX)</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Due</th>
                      <th className="py-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map(i => (
                      <tr key={i.id} className="border-t">
                        <td className="py-2">{i.month}</td>
                        <td className="py-2">{Number(i.amountUGX || 0).toLocaleString('en-UG')}</td>
                        <td className="py-2">{i.status}</td>
                        <td className="py-2">{i.dueAt ? new Date(i.dueAt).toLocaleDateString() : '—'}</td>
                        <td className="py-2 space-x-2">
                          <button onClick={() => mark(i.id, 'paid')} className="px-3 py-1 rounded-lg border bg-white hover:bg-emerald-50">Mark Paid</button>
                          <button onClick={() => mark(i.id, 'open')} className="px-3 py-1 rounded-lg border bg-white hover:bg-amber-50">Mark Open</button>
                          <button onClick={() => mark(i.id, 'overdue')} className="px-3 py-1 rounded-lg border bg-white hover:bg-rose-50">Overdue</button>
                        </td>
                      </tr>
                    ))}
                    {invoices.length === 0 && (
                      <tr><td className="py-6 text-gray-500" colSpan={5}>No invoices.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {loadingDetail && <div className="mt-3 text-xs text-gray-500">Working…</div>}
          </div>
        )}
      </div>
    </div>
  );
}
