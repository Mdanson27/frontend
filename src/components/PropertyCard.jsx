import React, { Fragment, useEffect, useMemo, useState } from 'react';
import api from '../api';

/**
 * PropertyCard — Zimba Rent
 * - Fetches tenants for this property
 * - KPIs: expected / collected / unpaid, tenant count
 * - Per-tenant status: paid / overdue / upcoming / dueToday
 * - Inline actions: send reminder (email), mark paid (with modal)
 * - Bulk actions: select tenants, send reminders, mark paid
 * - Search / filter (status) / sort (name, rent, updated)
 * - CSV export
 * - Loading skeletons + error state w/ retry
 *
 * Expected tenant fields from API:
 * { id, fullName, email, rentAmount, dueDayBase ('first'|'firstMonday'), hasPaidThisMonth?, updatedAt? }
 *
 * Endpoints (adjust names if needed):
 * GET  /api/tenants?propertyId=<id>
 * POST /api/reminders/send { tenantIds: string[], channel: 'email' }
 * POST /api/payments/mark-paid { tenantIds: string[], amount?: number|null, paymentDate: ISO, month: 'YYYY-MM' }
 */

const UGX = (n) =>
  new Intl.NumberFormat('en-UG', { style: 'currency', currency: 'UGX', maximumFractionDigits: 0 }).format(Number(n || 0));

const IconMail = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2"></rect>
    <path d="M3 7l9 6 9-6"></path>
  </svg>
);
const IconCheck = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
);
const IconDownload = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
    <polyline points="7 10 12 15 17 10"/>
    <line x1="12" y1="15" x2="12" y2="3"/>
  </svg>
);
const IconSearch = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
    <circle cx="11" cy="11" r="7"></circle>
    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
  </svg>
);
const IconReload = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
    <polyline points="23 4 23 10 17 10"/>
    <polyline points="1 20 1 14 7 14"/>
    <path d="M3.51 9a9 9 0 0 1 14.13-3.36L23 10"/>
    <path d="M20.49 15a9 9 0 0 1-14.13 3.36L1 14"/>
  </svg>
);
const IconClock = (p) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...p}>
    <circle cx="12" cy="12" r="10"></circle>
    <polyline points="12 6 12 12 16 14"/>
  </svg>
);

/* ---------------- date helpers ---------------- */
function firstMonday(year, monthIndex) {
  const d = new Date(year, monthIndex, 1);
  const day = d.getDay(); // Sun=0..Sat=6
  const offset = (1 - day + 7) % 7; // Monday=1
  d.setDate(d.getDate() + offset);
  return d;
}
function computeDueDate(tenant, ref = new Date()) {
  const base = (tenant?.dueDayBase || 'first').toLowerCase();
  const y = ref.getFullYear(), m = ref.getMonth();
  return base === 'firstmonday' ? firstMonday(y, m) : new Date(y, m, 1);
}
function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth() === b.getMonth() &&
         a.getDate() === b.getDate();
}
function daysBetween(a, b) {
  const A = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const B = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((B - A) / (24*60*60*1000));
}
function yyyyMm(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}`;
}

/* ---------------- CSV utils ---------------- */
function csvEncodeRow(cells){return cells.map(c=>{const s=String(c??'');return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}).join(',')}
function downloadCSV(filename, rows) {
  const csv = rows.map(csvEncodeRow).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ---------------- status ---------------- */
function statusOf(tenant, now = new Date()) {
  if (tenant?.hasPaidThisMonth) return 'paid';
  const due = computeDueDate(tenant, now);
  if (sameDay(due, now)) return 'dueToday';
  const diff = daysBetween(due, now);
  if (diff < 0 && Math.abs(diff) <= 5) return 'upcoming';
  if (diff > 0) return 'overdue';
  return 'upcoming';
}
const statusStyles = {
  paid:      'bg-emerald-50 text-emerald-700 border-emerald-200',
  overdue:   'bg-rose-50 text-rose-700 border-rose-200',
  upcoming:  'bg-amber-50 text-amber-700 border-amber-200',
  dueToday:  'bg-amber-50 text-amber-700 border-amber-200'
};

/* ---------------- simple toast ---------------- */
function useToasts(){
  const [items, set] = useState([]);
  const add = (msg, type='info', ms=3000)=>{
    const id = Math.random().toString(36).slice(2);
    set(x=>[...x,{id,msg,type}]);
    setTimeout(()=>set(x=>x.filter(i=>i.id!==id)), ms);
  };
  return { items, add };
}

/* ---------------- component ---------------- */
export default function PropertyCard({ property }) {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [tenants, setTenants] = useState([]);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all|paid|overdue|upcoming
  const [sortBy, setSortBy] = useState('updated'); // updated|name|rent|status
  const [asc, setAsc] = useState(false);
  const [selected, setSelected] = useState(new Set());

  const [markOpen, setMarkOpen] = useState(false);
  const [markTenant, setMarkTenant] = useState(null);
  const [markAmount, setMarkAmount] = useState('');
  const [markDate, setMarkDate] = useState(new Date().toISOString().slice(0,10));
  const [markMonth, setMarkMonth] = useState(yyyyMm());
  const { items: toasts, add: toast } = useToasts();

  useEffect(() => {
    let mounted = true;
    (async function fetchTenants() {
      try {
        setLoading(true);
        setErr('');
        const res = await api.get('/api/tenants', { params: { propertyId: property.id } });
        if (!mounted) return;
        setTenants(Array.isArray(res.data) ? res.data : []);
      } catch (e) {
        console.error(e);
        setErr('Failed to load tenants.');
      } finally {
        mounted && setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [property.id]);

  /* ---------------- KPIs ---------------- */
  const kpi = useMemo(() => {
    const now = new Date();
    let expected=0, collected=0, unpaid=0;
    for (const t of tenants) {
      const amt = Number(t.rentAmount||0);
      expected += amt;
      if (statusOf(t, now) === 'paid') collected += amt;
    }
    unpaid = Math.max(0, expected - collected);
    return { expected, collected, unpaid, count: tenants.length };
  }, [tenants]);

  /* ---------------- filter/sort ---------------- */
  const filtered = useMemo(() => {
    const now = new Date();
    let list = tenants.filter(t => {
      const st = statusOf(t, now);
      const passQ = !q || (t.fullName||'').toLowerCase().includes(q.toLowerCase()) || (t.email||'').toLowerCase().includes(q.toLowerCase());
      const passStatus =
        statusFilter === 'all' ||
        (statusFilter === 'paid' && st === 'paid') ||
        (statusFilter === 'overdue' && st === 'overdue') ||
        (statusFilter === 'upcoming' && (st === 'upcoming' || st === 'dueToday'));
      return passQ && passStatus;
    });

    list.sort((a,b)=>{
      if (sortBy==='name') {
        return asc
          ? String(a.fullName||'').localeCompare(String(b.fullName||''))
          : String(b.fullName||'').localeCompare(String(a.fullName||''));
      }
      if (sortBy==='rent') {
        return asc ? (a.rentAmount||0)-(b.rentAmount||0) : (b.rentAmount||0)-(a.rentAmount||0);
      }
      if (sortBy==='status') {
        const order = { overdue:3, upcoming:2, dueToday:2, paid:1 };
        return asc ? (order[a]-order[b]) : (order[b]-order[a]);
      }
      // updated
      const ad = new Date(a.updatedAt||0).getTime();
      const bd = new Date(b.updatedAt||0).getTime();
      return asc ? ad - bd : bd - ad;
    });
    return list;
  }, [tenants, q, statusFilter, sortBy, asc]);

  /* ---------------- selection ---------------- */
  const toggleOne = (id)=>{
    setSelected(s=>{
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };
  const toggleAllVisible = ()=>{
    const allIds = filtered.map(t=>t.id);
    setSelected(s=>{
      const allSelected = allIds.every(id => s.has(id));
      if (allSelected) return new Set();
      return new Set(allIds);
    });
  };

  /* ---------------- actions ---------------- */
  async function sendReminders(ids) {
    if (!ids.length) return toast('Select at least one tenant.', 'error');
    try {
      await api.post('/api/reminders/send', { tenantIds: ids, channel: 'email' });
      toast('Reminder emails queued.', 'success');
    } catch (e) {
      console.error(e);
      toast('Failed to send reminders.', 'error');
    }
  }
  async function markPaid(ids, amount, dateISO, monthStr) {
    if (!ids.length) return toast('Select at least one tenant.', 'error');
    try {
      await api.post('/api/payments/mark-paid', {
        tenantIds: ids,
        amount: amount ?? null,
        paymentDate: dateISO || new Date().toISOString(),
        month: monthStr || yyyyMm()
      });
      toast('Marked paid & emailed receipts.', 'success');
      // refresh tenants
      const res = await api.get('/api/tenants', { params: { propertyId: property.id } });
      setTenants(Array.isArray(res.data) ? res.data : []);
      setSelected(new Set());
    } catch (e) {
      console.error(e);
      toast('Failed to mark paid.', 'error');
    }
  }

  function exportCSV() {
    const now = new Date();
    const rows = [['Tenant','Email','Rent','Status','DueBase','DueDate','PaidThisMonth']];
    for (const t of filtered) {
      const st = statusOf(t, now);
      const due = computeDueDate(t, now);
      rows.push([t.fullName||'', t.email||'', Number(t.rentAmount||0), st, t.dueDayBase||'first', due.toISOString().slice(0,10), t.hasPaidThisMonth?'yes':'no']);
    }
    downloadCSV(`zimba_property_${property.id}_tenants_${Date.now()}.csv`, rows);
  }

  /* ---------------- UI helpers ---------------- */
  function Pill({ t }) {
    const st = statusOf(t, new Date());
    const label = st === 'dueToday' ? 'Due Today' : st[0].toUpperCase()+st.slice(1);
    return <span className={`px-2 py-1 rounded-full text-xs border ${statusStyles[st]}`}>{label}</span>;
  }

  /* ---------------- render ---------------- */
  return (
    <div className="card">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-brand-navy">{property.name}</h3>
          <div className="text-xs text-gray-500">{[property.type, property.city, property.address].filter(Boolean).join(' • ')}</div>
        </div>
        {/* KPIs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MiniStat label="Tenants" value={kpi.count}/>
          <MiniStat label="Expected" value={UGX(kpi.expected)}/>
          <MiniStat label="Collected" value={UGX(kpi.collected)}/>
          <MiniStat label="Unpaid" value={UGX(kpi.unpaid)}/>
        </div>
      </div>

      {/* Tools */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-5">
          <label className="text-sm font-medium text-gray-700">Search tenants</label>
          <div className="mt-1 relative">
            <IconSearch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
            <input
              value={q}
              onChange={(e)=>setQ(e.target.value)}
              placeholder="Search by name or email"
              className="w-full pl-9 pr-3 py-2 rounded-xl border focus:ring-2 focus:ring-brand-gold/60 focus:border-brand-gold outline-none"
            />
          </div>
        </div>
        <div className="lg:col-span-2">
          <label className="text-sm font-medium text-gray-700">Status</label>
          <select value={statusFilter} onChange={(e)=>setStatusFilter(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-brand-gold/60">
            <option value="all">All</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
            <option value="upcoming">Upcoming</option>
          </select>
        </div>
        <div className="lg:col-span-3">
          <label className="text-sm font-medium text-gray-700">Sort</label>
          <div className="grid grid-cols-2 gap-2">
            <select value={sortBy} onChange={(e)=>setSortBy(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-brand-gold/60">
              <option value="updated">Recently Updated</option>
              <option value="name">Name</option>
              <option value="rent">Rent</option>
              <option value="status">Status</option>
            </select>
            <select value={asc?'asc':'desc'} onChange={(e)=>setAsc(e.target.value==='asc')}
              className="w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-brand-gold/60">
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
          </div>
        </div>
        <div className="lg:col-span-2 flex gap-2">
          <button onClick={exportCSV} className="px-3 py-2 rounded-xl bg-white border hover:bg-gray-50">
            <IconDownload className="w-4 h-4 inline mr-1"/> Export CSV
          </button>
          <button onClick={async ()=>{
            // refetch
            try{
              setLoading(true);
              const res=await api.get('/api/tenants',{params:{propertyId:property.id}});
              setTenants(Array.isArray(res.data)?res.data:[]);
            }catch(e){toast('Refresh failed','error')}finally{setLoading(false)}
          }} className="px-3 py-2 rounded-xl bg-white border hover:bg-gray-50" title="Refresh">
            <IconReload className="w-4 h-4"/>
          </button>
        </div>
      </div>

      {/* Bulk actions */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm text-gray-600">
          Showing <strong>{filtered.length}</strong> of <strong>{tenants.length}</strong> tenants
        </div>
        <div className="flex gap-2">
          <button onClick={toggleAllVisible} className="px-3 py-2 rounded-xl bg-white border hover:bg-gray-50">
            Select {filtered.every(t=>selected.has(t.id))?'None':'All'}
          </button>
          <button onClick={()=>sendReminders(Array.from(selected))} className="px-3 py-2 rounded-xl bg-brand-navy text-white">
            <IconMail className="w-4 h-4 inline mr-1"/> Send Reminders
          </button>
          <button onClick={()=>markPaid(Array.from(selected), null, new Date().toISOString(), yyyyMm())} className="px-3 py-2 rounded-xl bg-emerald-600 text-white">
            <IconCheck className="w-4 h-4 inline mr-1"/> Mark Paid
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="mt-4 overflow-x-auto">
        {loading ? (
          <SkeletonTable/>
        ) : err ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 p-4 flex items-center justify-between">
            <div>{err}</div>
            <button onClick={async ()=>{
              try{
                setLoading(true); setErr('');
                const res=await api.get('/api/tenants',{params:{propertyId:property.id}});
                setTenants(Array.isArray(res.data)?res.data:[]);
              }catch(e){setErr('Failed to load tenants.')}finally{setLoading(false)}
            }} className="px-3 py-1.5 rounded-lg bg-white border">Retry</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border bg-white p-6 text-center text-sm text-gray-600">
            No tenants match your filters.
          </div>
        ) : (
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-gray-500">
                <th className="py-2 pr-3">
                  <input
                    type="checkbox"
                    onChange={toggleAllVisible}
                    checked={filtered.length>0 && filtered.every(t=>selected.has(t.id))}
                  />
                </th>
                <th className="py-2 pr-3">Tenant</th>
                <th className="py-2 pr-3">Email</th>
                <th className="py-2 pr-3">Rent</th>
                <th className="py-2 pr-3">Due Base</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => {
                const now = new Date();
                const due = computeDueDate(t, now);
                const checked = selected.has(t.id);
                return (
                  <tr key={t.id} className="border-t">
                    <td className="py-2 pr-3 align-middle">
                      <input type="checkbox" checked={checked} onChange={()=>toggleOne(t.id)}/>
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <div className="font-medium">{t.fullName}</div>
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <a className="text-brand-navy hover:underline" href={`mailto:${t.email}`}>{t.email}</a>
                    </td>
                    <td className="py-2 pr-3 align-middle">{UGX(t.rentAmount)}</td>
                    <td className="py-2 pr-3 align-middle text-xs">
                      <div className="inline-flex items-center gap-1">
                        <IconClock className="w-4 h-4"/>
                        {t.dueDayBase === 'firstMonday' ? 'First Monday' : '1st of Month'} • {due.toISOString().slice(0,10)}
                      </div>
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <Pill t={t}/>
                    </td>
                    <td className="py-2 pr-3 align-middle">
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={()=>sendReminders([t.id])}
                          className="px-3 py-1.5 rounded-lg bg-white border hover:bg-gray-50"
                          title="Send reminder email"
                        >
                          <IconMail className="w-4 h-4 inline mr-1"/> Reminder
                        </button>
                        <button
                          onClick={()=>{
                            setMarkTenant(t);
                            setMarkAmount(Number(t.rentAmount||0));
                            setMarkDate(new Date().toISOString().slice(0,10));
                            setMarkMonth(yyyyMm());
                            setMarkOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:opacity-90"
                          title="Mark paid & email receipt"
                        >
                          <IconCheck className="w-4 h-4 inline mr-1"/> Mark Paid
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Mark Paid Modal */}
      {markOpen && (
        <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b">
              <h3 className="text-lg font-semibold">Mark Paid — {markTenant?.fullName}</h3>
              <button onClick={()=>setMarkOpen(false)} className="p-2 rounded-lg hover:bg-gray-100">✕</button>
            </div>
            <form
              className="p-5 grid gap-4"
              onSubmit={async (e)=>{
                e.preventDefault();
                await markPaid([markTenant.id], Number(markAmount||0), new Date(markDate).toISOString(), markMonth);
                setMarkOpen(false);
              }}
            >
              <label className="block">
                <div className="text-sm font-medium">Amount (UGX)</div>
                <input type="number" min="0" step="1000" value={markAmount}
                  onChange={(e)=>setMarkAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-brand-gold/50"/>
              </label>
              <label className="block">
                <div className="text-sm font-medium">Payment Date</div>
                <input type="date" value={markDate}
                  onChange={(e)=>setMarkDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-brand-gold/50"/>
              </label>
              <label className="block">
                <div className="text-sm font-medium">Month (YYYY-MM)</div>
                <input value={markMonth}
                  onChange={(e)=>setMarkMonth(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:ring-2 focus:ring-brand-gold/50"/>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={()=>setMarkOpen(false)} className="px-4 py-2 rounded-xl bg-white border">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white">Confirm & Email Receipt</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2">
        {toasts.map(t=>(
          <div key={t.id}
               className={`rounded-xl px-4 py-2 shadow text-white ${t.type==='success'?'bg-emerald-600':t.type==='error'?'bg-rose-600':'bg-brand-navy'}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- small subcomponents ---------------- */
function MiniStat({ label, value }) {
  return (
    <div className="bg-gray-50 rounded-xl px-3 py-2">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-sm font-semibold">{value}</div>
    </div>
  );
}

function SkeletonTable(){
  return (
    <div className="rounded-xl border bg-white p-4">
      <div className="animate-pulse space-y-3">
        <div className="h-4 bg-gray-200 rounded w-1/3"></div>
        <div className="h-3 bg-gray-200 rounded w-2/3"></div>
        <div className="h-3 bg-gray-200 rounded w-1/2"></div>
        <div className="h-40 bg-gray-100 rounded"></div>
      </div>
    </div>
  );
}
