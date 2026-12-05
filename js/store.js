/* MG Planners ERP prototype – data store, business rules and workflow actions.
   Everything lives in the browser (localStorage) so the demo works offline. */
(function () {
  'use strict';
  const KEY = 'mgp-erp-prototype-v1';
  const clone = (o) => JSON.parse(JSON.stringify(o));
  let db;

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === window.MGP_SEED.version) return parsed;
      }
    } catch (e) { /* ignore corrupt storage */ }
    return clone(window.MGP_SEED);
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) {
      // Storage full (usually from photos) – drop photo data from oldest live entries and retry once
      ['grns', 'expenses', 'reports'].forEach((k) => db[k].forEach((x) => {
        if (x.photos) x.photos = x.photos.map((p) => (String(p).startsWith('data:') ? 'photo' : p));
      }));
      try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e2) { /* give up silently */ }
    }
  }
  db = load();

  // ------------------------------------------------------------ utils
  const today = () => {
    const d = new Date();
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    return iso < db.meta.today ? db.meta.today : iso;
  };
  const nowTs = () => new Date().toISOString();
  const byId = (list, id) => list.find((x) => x.id === id);
  const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
  const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
  let seq = Date.now() % 100000;
  const newId = (p) => `${p}-${(++seq).toString(36).toUpperCase()}`;

  // ------------------------------------------------------------ session
  const session = {
    get userId() { return sessionStorage.getItem('mgp-user'); },
    set userId(v) { v ? sessionStorage.setItem('mgp-user', v) : sessionStorage.removeItem('mgp-user'); },
  };
  const me = () => byId(db.users, session.userId);

  // ------------------------------------------------------------ permissions (proposal §3, default matrix)
  const ALL = ['admin', 'pm', 'supervisor', 'accounts'];
  const PERMS = {
    'project.create': ['admin'],
    'project.edit': ['admin', 'pm'],
    'budget.set': ['admin'],
    'budget.propose': ['pm'],
    'budget.approve': ['admin'],
    'grn.create': ALL,
    'grn.cost': ['admin', 'pm', 'accounts'],
    'grn.confirm': ['admin', 'pm', 'accounts'],
    'transfer.request': ['admin', 'pm', 'supervisor'],
    'transfer.approve': ['admin', 'pm'],
    'consume.create': ['admin', 'pm', 'supervisor'],
    'labour.create': ['admin', 'pm', 'supervisor'],
    'labour.approve': ['admin', 'pm'],
    'expense.create': ALL,
    'expense.approve': ['admin', 'pm'],
    'payment.record': ['admin', 'accounts'],
    'vendor.manage': ['admin', 'accounts'],
    'vendor.add': ['admin', 'pm', 'accounts'],
    'accounts.view': ['admin', 'accounts'],
    'report.create': ['admin', 'pm', 'supervisor'],
    'reports.financial': ['admin', 'accounts', 'pm'],
    'admin': ['admin'],
  };
  const can = (perm, u) => {
    u = u || me();
    return !!u && (PERMS[perm] || []).includes(u.role);
  };
  const ROLE_LABEL = { admin: 'Admin', pm: 'Project Manager', supervisor: 'Supervisor', accounts: 'Accounts' };

  // ------------------------------------------------------------ lookups
  const project = (id) => byId(db.projects, id);
  const vendor = (id) => byId(db.vendors, id);
  const account = (id) => byId(db.accounts, id);
  const material = (id) => byId(db.materials, id);
  const user = (id) => byId(db.users, id);
  const head = (id) => byId(db.costHeads, id);
  const subHead = (subId) => {
    for (const h of db.costHeads) {
      const s = h.subs.find((x) => x.id === subId);
      if (s) return { head: h, sub: s };
    }
    // unknown sub-head (should not happen – removal is blocked while in use): post to the last head
    const h = db.costHeads[db.costHeads.length - 1];
    return { head: h, sub: { id: subId, name: 'Unmapped' } };
  };
  const labourCat = (id) => byId(db.labourCats, id);

  const visibleProjects = (u) => {
    u = u || me();
    if (!u) return [];
    if (u.role === 'admin' || u.role === 'accounts') return db.projects;
    return db.projects.filter((p) => u.projects.includes(p.id));
  };
  const canSeeProject = (pid, u) => visibleProjects(u).some((p) => p.id === pid);
  const inScope = (list, u) => {
    const ids = new Set(visibleProjects(u).map((p) => p.id));
    return list.filter((x) => ids.has(x.projectId));
  };

  // ------------------------------------------------------------ money maths
  const grnAmount = (g) => {
    if (g.lines.some((l) => l.rate == null || l.rate === '')) return null;
    return sum(g.lines, (l) => l.qty * l.rate) + (+g.tax || 0) + (+g.transport || 0);
  };
  /** One labour line: male × male rate + female × female rate, halved for half-day shifts. */
  const lineAmount = (x) => {
    const rm = x.rateM != null ? x.rateM : x.rate, rf = x.rateF != null ? x.rateF : x.rate;
    return (x.male * rm + x.female * rf) * (x.shift === 'Half day' ? 0.5 : 1);
  };
  const labourAmount = (l) => {
    if (l.lumpsum) return l.lumpsum + (+l.extra || 0);
    return sum(l.lines, lineAmount) + (+l.extra || 0);
  };

  /** Every posted cost line: what hits the budget. */
  function costLines(pid) {
    const out = [];
    db.grns.forEach((g) => {
      if (g.status !== 'confirmed' || (pid && g.projectId !== pid)) return;
      const extra = (+g.tax || 0) + (+g.transport || 0);
      g.lines.forEach((l, i) => {
        const m = material(l.materialId);
        out.push({ date: g.date, projectId: g.projectId, sub: m.sub, amount: l.qty * l.rate + (i === 0 ? extra : 0),
          kind: 'Material', ref: g.id, desc: `${m.name} · ${fmtQty(l.qty)} ${m.unit}`, vendorId: g.vendorId });
      });
    });
    db.labour.forEach((l) => {
      if (l.status !== 'approved' || (pid && l.projectId !== pid)) return;
      out.push({ date: l.date, projectId: l.projectId, sub: l.sub, amount: l.amount, kind: 'Labour', ref: l.id,
        desc: l.note || 'Labour', vendorId: l.contractorId });
    });
    db.expenses.forEach((e) => {
      if (!['approved', 'paid'].includes(e.status) || (pid && e.projectId !== pid)) return;
      out.push({ date: e.date, projectId: e.projectId, sub: e.sub, amount: e.amount, kind: 'Expense', ref: e.id,
        desc: e.desc, vendorId: e.vendorId });
    });
    db.bills.forEach((b) => {
      if (pid && b.projectId !== pid) return;
      out.push({ date: b.date, projectId: b.projectId, sub: b.sub, amount: b.amount, kind: 'Contract bill', ref: b.id,
        desc: b.desc, vendorId: b.vendorId });
    });
    db.transfers.forEach((t) => {
      if (t.status !== 'approved') return;
      const m = material(t.materialId);
      if (!pid || t.from === pid) out.push({ date: t.date, projectId: t.from, sub: m.sub, amount: -t.value, kind: 'Transfer out', ref: t.id, desc: `${m.name} → ${project(t.to).short}` });
      if (!pid || t.to === pid) out.push({ date: t.date, projectId: t.to, sub: m.sub, amount: t.value, kind: 'Transfer in', ref: t.id, desc: `${m.name} ← ${project(t.from).short}` });
    });
    return out;
  }

  function projectCost(pid) {
    const heads = {}; const subs = {};
    db.costHeads.forEach((h) => { heads[h.id] = 0; });
    const lines = costLines(pid);
    lines.forEach((l) => {
      const { head: h } = subHead(l.sub);
      heads[h.id] += l.amount;
      subs[l.sub] = (subs[l.sub] || 0) + l.amount;
    });
    const total = sum(Object.values(heads));
    const p = project(pid);
    const t = today();
    return { heads, subs, total, budget: p.budget, balance: p.budget - total, pct: p.budget ? total / p.budget : 0,
      last30: sum(lines.filter((l) => !l.kind.startsWith('Transfer') && daysBetween(l.date, t) <= 30), (l) => l.amount) };
  }

  const status = (pct) => (pct >= 1 ? 'crit' : pct >= 0.8 ? 'warn' : 'good');
  const statusLabel = (pct) => (pct >= 1 ? 'Over budget' : pct >= 0.8 ? 'Above 80%' : 'On track');

  function monthlySpend(pids) {
    const set = new Set(pids);
    const map = {};
    costLines().filter((l) => set.has(l.projectId) && !l.kind.startsWith('Transfer')).forEach((l) => {
      const m = l.date.slice(0, 7);
      map[m] = (map[m] || 0) + l.amount;
    });
    return Object.keys(map).sort().map((m) => ({ month: m, amount: map[m] }));
  }

  // ------------------------------------------------------------ stock
  function stock(pid) {
    const map = {};
    const get = (mid) => (map[mid] = map[mid] || { materialId: mid, inQty: 0, inVal: 0, outQty: 0, consumed: 0, tIn: 0, tOut: 0 });
    db.grns.forEach((g) => {
      if (g.projectId !== pid || g.status !== 'confirmed') return;
      g.lines.forEach((l) => { const s = get(l.materialId); s.inQty += l.qty; s.inVal += l.qty * l.rate; });
    });
    db.transfers.forEach((t) => {
      if (t.status !== 'approved') return;
      if (t.to === pid) { const s = get(t.materialId); s.inQty += t.qty; s.inVal += t.value; s.tIn += t.qty; }
      if (t.from === pid) { const s = get(t.materialId); s.tOut += t.qty; }
    });
    db.consumptions.forEach((c) => { if (c.projectId === pid) get(c.materialId).consumed += c.qty; });
    return Object.values(map).map((s) => {
      const avg = s.inQty ? s.inVal / s.inQty : 0;
      const qty = Math.round((s.inQty - s.consumed - s.tOut) * 1000) / 1000;
      return { ...s, qty, avg, value: qty * avg, material: material(s.materialId) };
    }).sort((a, b) => b.value - a.value);
  }
  const stockOf = (pid, mid) => (stock(pid).find((s) => s.materialId === mid) || { qty: 0, avg: 0 });

  // ------------------------------------------------------------ vendor ledger
  function vendorLedger(vid) {
    const rows = [];
    db.grns.forEach((g) => { if (g.vendorId === vid && g.status === 'confirmed') rows.push({ date: g.date, type: 'Material bill', ref: g.id, projectId: g.projectId, desc: g.note || g.lines.map((l) => material(l.materialId).name).join(', '), bill: grnAmount(g), paid: 0 }); });
    db.labour.forEach((l) => { if (l.contractorId === vid && l.status === 'approved') rows.push({ date: l.date, type: 'Labour', ref: l.id, projectId: l.projectId, desc: l.note || 'Labour entry', bill: l.amount, paid: 0 }); });
    db.bills.forEach((b) => { if (b.vendorId === vid) rows.push({ date: b.date, type: 'Contract bill', ref: b.id, projectId: b.projectId, desc: b.desc, bill: b.amount, paid: 0 }); });
    db.expenses.forEach((e) => {
      if (e.vendorId !== vid || !['approved', 'paid'].includes(e.status)) return;
      rows.push({ date: e.date, type: 'Expense', ref: e.id, projectId: e.projectId, desc: e.desc, bill: e.amount, paid: 0 });
      if (e.payment) rows.push({ date: e.payment.date, type: 'Payment', ref: e.id, projectId: e.projectId, desc: `${e.payment.mode} · ${account(e.payment.accountId).name}`, bill: 0, paid: e.amount });
    });
    db.payments.forEach((p) => { if (p.vendorId === vid) rows.push({ date: p.date, type: p.advance ? 'Advance' : 'Payment', ref: p.id, projectId: p.projectId, desc: `${p.mode} · ${account(p.accountId).name}${p.note ? ' · ' + p.note : ''}`, bill: 0, paid: p.amount }); });
    rows.sort((a, b) => (a.date === b.date ? (a.bill ? -1 : 1) : a.date < b.date ? -1 : 1));
    let bal = 0;
    rows.forEach((r) => { bal += r.bill - r.paid; r.balance = bal; });
    // ageing – FIFO allocation of payments against bills
    const bills = rows.filter((r) => r.bill > 0).map((r) => ({ ...r, open: r.bill }));
    let pool = sum(rows, (r) => r.paid);
    bills.forEach((b) => { const take = Math.min(pool, b.open); b.open -= take; pool -= take; });
    const ageing = { a0: 0, a31: 0, a61: 0, a91: 0 };
    const t = today();
    bills.forEach((b) => {
      if (b.open <= 0.5) return;
      const d = daysBetween(b.date, t);
      if (d <= 30) ageing.a0 += b.open; else if (d <= 60) ageing.a31 += b.open; else if (d <= 90) ageing.a61 += b.open; else ageing.a91 += b.open;
    });
    return { rows, outstanding: bal, advance: pool, ageing, openBills: bills.filter((b) => b.open > 0.5),
      billed: sum(rows, (r) => r.bill), paid: sum(rows, (r) => r.paid) };
  }

  // ------------------------------------------------------------ bank & cash ledger
  function accountLedger(aid) {
    const a = account(aid);
    const rows = [{ date: a.openingDate, type: 'Opening', desc: 'Opening balance', ref: '', projectId: '', cr: a.opening, dr: 0 }];
    db.fundsIn.forEach((f) => { if (f.accountId === aid) rows.push({ date: f.date, type: 'Funds in', desc: f.source, ref: f.id, projectId: f.projectId, cr: f.amount, dr: 0 }); });
    db.accTransfers.forEach((t) => {
      if (t.to === aid) rows.push({ date: t.date, type: 'Transfer in', desc: `${t.note || 'Transfer'} · from ${account(t.from).name}`, ref: t.id, projectId: '', cr: t.amount, dr: 0 });
      if (t.from === aid) rows.push({ date: t.date, type: 'Transfer out', desc: `${t.note || 'Transfer'} · to ${account(t.to).name}`, ref: t.id, projectId: '', cr: 0, dr: t.amount });
    });
    db.payments.forEach((p) => { if (p.accountId === aid) rows.push({ date: p.date, type: 'Vendor payment', desc: `${vendor(p.vendorId).name}${p.note ? ' · ' + p.note : ''}`, ref: p.id, projectId: p.projectId, cr: 0, dr: p.amount }); });
    db.expenses.forEach((e) => { if (e.payment && e.payment.accountId === aid) rows.push({ date: e.payment.date, type: 'Expense', desc: e.desc, ref: e.id, projectId: e.projectId, cr: 0, dr: e.amount }); });
    rows.sort((x, y) => (x.date === y.date ? (x.type === 'Opening' ? -1 : y.type === 'Opening' ? 1 : y.cr - x.cr) : x.date < y.date ? -1 : 1));
    let bal = 0;
    rows.forEach((r) => { bal += r.cr - r.dr; r.balance = bal; });
    return { rows, balance: bal, inflow: sum(rows.slice(1), (r) => r.cr), outflow: sum(rows, (r) => r.dr) };
  }

  // ------------------------------------------------------------ pending queues
  function queues(u) {
    u = u || me();
    const q = { costPending: [], grnConfirm: [], expenses: [], expensesAdmin: [], labour: [], transfers: [], revisions: [], toPay: [], mine: [] };
    if (!u) return q;
    const scoped = (list) => inScope(list, u);
    if (can('grn.cost', u)) q.costPending = scoped(db.grns).filter((g) => g.status === 'cost_pending');
    if (can('grn.confirm', u)) q.grnConfirm = scoped(db.grns).filter((g) => g.status === 'submitted');
    if (can('expense.approve', u)) {
      q.expenses = scoped(db.expenses).filter((e) => e.status === 'submitted');
      if (u.role === 'admin') q.expensesAdmin = scoped(db.expenses).filter((e) => e.status === 'pm_approved');
    }
    if (can('labour.approve', u)) q.labour = scoped(db.labour).filter((l) => l.status === 'submitted');
    if (can('transfer.approve', u)) q.transfers = db.transfers.filter((t) => t.status === 'requested' && (canSeeProject(t.from, u) || canSeeProject(t.to, u)));
    if (can('budget.approve', u)) q.revisions = db.revisions.filter((r) => r.status === 'pending');
    if (can('payment.record', u)) q.toPay = db.expenses.filter((e) => e.status === 'approved' && !e.payment);
    if (u.role === 'supervisor') {
      q.mine = [
        ...scoped(db.grns).filter((g) => g.by === u.id && ['cost_pending', 'submitted'].includes(g.status)).map((x) => ({ kind: 'grn', x })),
        ...scoped(db.expenses).filter((e) => e.by === u.id && ['submitted', 'pm_approved', 'rejected'].includes(e.status) && !e.hist).map((x) => ({ kind: 'expense', x })),
        ...scoped(db.labour).filter((l) => l.by === u.id && ['submitted', 'rejected'].includes(l.status)).map((x) => ({ kind: 'labour', x })),
        ...db.transfers.filter((t) => t.by === u.id && t.status === 'requested').map((x) => ({ kind: 'transfer', x })),
      ];
    }
    q.total = q.costPending.length + q.grnConfirm.length + q.expenses.length + q.expensesAdmin.length + q.labour.length + q.transfers.length + q.revisions.length + q.toPay.length;
    return q;
  }

  // ------------------------------------------------------------ audit & notifications
  function audit(action, entity, ref, detail) {
    const u = me();
    db.audit.unshift({ ts: nowTs(), userId: u ? u.id : '', action, entity, ref, detail: detail || '' });
  }
  function notify(text, link, roles, projectId) {
    db.notifications.unshift({ id: newId('N'), ts: nowTs(), text, link, roles, projectId: projectId || '', readBy: [] });
  }
  function myNotifications() {
    const u = me();
    if (!u) return [];
    return db.notifications.filter((n) => n.roles.includes(u.role) && (!n.projectId || canSeeProject(n.projectId, u)));
  }
  function markAllRead() {
    const u = me();
    myNotifications().forEach((n) => { if (!n.readBy.includes(u.id)) n.readBy.push(u.id); });
    save();
  }

  // ------------------------------------------------------------ budget alerts (80% / 100%)
  function checkBudget(pid, before) {
    const after = projectCost(pid);
    const p = project(pid);
    db.costHeads.forEach((h) => {
      const alloc = p.alloc[h.id] || 0;
      if (!alloc) return;
      const b = before.heads[h.id] / alloc; const a = after.heads[h.id] / alloc;
      [[0.8, '80%'], [1, '100%']].forEach(([lvl, txt]) => {
        if (b < lvl && a >= lvl) notify(`${p.short}: ${h.name} crossed ${txt} of budget`, `#/projects/${pid}/budget`, ['admin', 'pm', 'accounts'], pid);
      });
    });
  }
  function withBudgetCheck(pid, fn) {
    const before = projectCost(pid);
    const r = fn();
    checkBudget(pid, before);
    return r;
  }

  // ------------------------------------------------------------ actions
  const A = {};

  A.login = (uid) => { session.userId = uid; audit('Signed in', 'Session', uid); save(); };
  A.logout = () => { session.userId = ''; };
  A.reset = () => { localStorage.removeItem(KEY); db = clone(window.MGP_SEED); save(); };

  A.createGRN = (d) => {
    const u = me();
    const hasCost = d.lines.every((l) => l.rate != null && l.rate !== '');
    const status = !hasCost ? 'cost_pending' : (u.role === 'supervisor' ? 'submitted' : 'confirmed');
    const g = { id: newId('GRN'), projectId: d.projectId, vendorId: d.vendorId, billNo: d.billNo || '', billDate: d.billDate || d.date,
      date: d.date, lines: d.lines.map((l) => ({ materialId: l.materialId, qty: +l.qty, rate: hasCost ? +l.rate : (l.rate === '' || l.rate == null ? null : +l.rate) })),
      tax: 0, transport: 0, status, by: u.id, note: d.note || '', photos: d.photos || [] };
    withBudgetCheck(d.projectId, () => db.grns.unshift(g));
    audit('Created material receipt', 'GRN', g.id, `${project(g.projectId).short} · ${vendor(g.vendorId).name} · ${status}`);
    if (status === 'cost_pending') notify(`Cost pending: ${vendor(g.vendorId).name} receipt at ${project(g.projectId).short}`, `#/materials/grn/${g.id}`, ['admin', 'pm', 'accounts'], g.projectId);
    if (status === 'submitted') notify(`Receipt to confirm: ${vendor(g.vendorId).name} at ${project(g.projectId).short}`, `#/materials/grn/${g.id}`, ['admin', 'pm'], g.projectId);
    save();
    return g;
  };
  A.costGRN = (id, d) => {
    const g = byId(db.grns, id);
    withBudgetCheck(g.projectId, () => {
      g.lines.forEach((l, i) => { l.rate = +d.rates[i]; });
      g.tax = +d.tax || 0; g.transport = +d.transport || 0;
      g.status = 'confirmed'; g.costedBy = me().id; g.confirmedAt = nowTs();
    });
    audit('Filled cost & confirmed', 'GRN', id, `Amount ${grnAmount(g)}`);
    notify(`Receipt ${id} costed – stock and ${vendor(g.vendorId).name} payable updated`, `#/materials/grn/${id}`, ['supervisor', 'accounts', 'admin'], g.projectId);
    save();
  };
  A.confirmGRN = (id) => {
    const g = byId(db.grns, id);
    withBudgetCheck(g.projectId, () => { g.status = 'confirmed'; g.costedBy = me().id; g.confirmedAt = nowTs(); });
    audit('Confirmed receipt', 'GRN', id);
    save();
  };
  A.rejectGRN = (id, reason) => {
    const g = byId(db.grns, id);
    g.status = 'rejected'; g.reason = reason;
    audit('Rejected receipt', 'GRN', id, reason);
    notify(`Receipt ${id} rejected: ${reason}`, `#/materials/grn/${id}`, ['supervisor'], g.projectId);
    save();
  };

  A.createLabour = (d) => {
    const u = me();
    const l = { id: newId('LAB'), projectId: d.projectId, date: d.date, period: d.period, contractorId: d.contractorId,
      sub: labourSub(d.lines[0].catId), lines: d.lines, extra: +d.extra || 0, extraNote: d.extraNote || '', lumpsum: 0,
      status: u.role === 'supervisor' ? 'submitted' : 'approved', by: u.id, note: d.note || '' };
    l.amount = labourAmount(l);
    if (l.status === 'approved') l.approvedBy = u.id;
    withBudgetCheck(d.projectId, () => db.labour.unshift(l));
    audit('Recorded labour', 'Labour', l.id, `${project(l.projectId).short} · ${l.amount}`);
    if (l.status === 'submitted') notify(`Labour to approve: ${vendor(l.contractorId).name} at ${project(l.projectId).short}`, '#/approvals/labour', ['admin', 'pm'], l.projectId);
    save();
    return l;
  };
  A.approveLabour = (id) => {
    const l = byId(db.labour, id);
    withBudgetCheck(l.projectId, () => { l.status = 'approved'; l.approvedBy = me().id; });
    audit('Approved labour', 'Labour', id, `${l.amount}`);
    notify(`Labour approved – ${vendor(l.contractorId).name} payable +₹${l.amount.toLocaleString('en-IN')}`, `#/vendors/${l.contractorId}`, ['accounts', 'supervisor'], l.projectId);
    save();
  };
  A.rejectLabour = (id, reason) => {
    const l = byId(db.labour, id);
    l.status = 'rejected'; l.reason = reason;
    audit('Rejected labour', 'Labour', id, reason);
    notify(`Labour entry rejected: ${reason}`, '#/site/entries', ['supervisor'], l.projectId);
    save();
  };

  A.createExpense = (d) => {
    const u = me();
    const e = { id: newId('EXP'), projectId: d.projectId, date: d.date, cat: d.cat, amount: +d.amount, desc: d.desc,
      vendorId: d.vendorId || null, sub: d.sub, status: 'submitted', by: u.id, approvals: [], payment: null, photos: d.photos || [] };
    if (d.paidNow) e.payment = { date: d.date, mode: d.mode, accountId: d.accountId, ref: d.ref || '' };
    if (u.role === 'admin' || (u.role === 'pm' && e.amount <= db.meta.approvalLimit)) {
      e.status = e.payment ? 'paid' : 'approved'; e.approvals.push({ by: u.id, date: today() });
    }
    withBudgetCheck(d.projectId, () => db.expenses.unshift(e));
    audit('Created expense', 'Expense', e.id, `${project(e.projectId).short} · ${e.amount}`);
    if (e.status === 'submitted') notify(`Expense to approve: ₹${e.amount.toLocaleString('en-IN')} – ${e.desc}`, `#/expenses/${e.id}`, ['admin', 'pm'], e.projectId);
    save();
    return e;
  };
  A.approveExpense = (id) => {
    const e = byId(db.expenses, id);
    const u = me();
    withBudgetCheck(e.projectId, () => {
      e.approvals.push({ by: u.id, date: today() });
      if (u.role === 'pm' && e.amount > db.meta.approvalLimit) e.status = 'pm_approved';
      else e.status = e.payment ? 'paid' : 'approved';
    });
    audit(e.status === 'pm_approved' ? 'Approved (needs Admin)' : 'Approved expense', 'Expense', id, `${e.amount}`);
    if (e.status === 'pm_approved') notify(`Admin approval needed: ₹${e.amount.toLocaleString('en-IN')} – ${e.desc}`, `#/expenses/${id}`, ['admin'], e.projectId);
    if (e.status === 'approved') notify(`Expense approved – ready to pay: ${e.desc}`, `#/expenses/${id}`, ['accounts', 'supervisor'], e.projectId);
    save();
  };
  A.rejectExpense = (id, reason) => {
    const e = byId(db.expenses, id);
    e.status = 'rejected'; e.reason = reason;
    audit('Rejected expense', 'Expense', id, reason);
    notify(`Expense rejected: ${e.desc} – ${reason}`, `#/expenses/${id}`, ['supervisor'], e.projectId);
    save();
  };
  A.payExpense = (id, d) => {
    const e = byId(db.expenses, id);
    e.payment = { date: d.date, mode: d.mode, accountId: d.accountId, ref: d.ref || '' };
    e.status = 'paid';
    audit('Paid expense', 'Expense', id, `${e.amount} from ${account(d.accountId).name}`);
    save();
  };

  A.recordPayment = (d) => {
    const p = { id: newId('PAY'), date: d.date, vendorId: d.vendorId, projectId: d.projectId || '', amount: +d.amount, mode: d.mode,
      accountId: d.accountId, ref: d.ref || '', note: d.note || '', by: me().id, advance: !!d.advance };
    db.payments.unshift(p);
    audit(p.advance ? 'Paid advance' : 'Recorded payment', 'Payment', p.id, `${vendor(p.vendorId).name} · ${p.amount} · ${account(p.accountId).name}`);
    save();
    return p;
  };

  A.requestTransfer = (d) => {
    const t = { id: newId('TRN'), date: d.date, from: d.from, to: d.to, materialId: d.materialId, qty: +d.qty, status: 'requested', by: me().id, note: d.note || '' };
    db.transfers.unshift(t);
    audit('Requested transfer', 'Transfer', t.id, `${project(t.from).short} → ${project(t.to).short}`);
    notify(`Transfer request: ${t.qty} ${material(t.materialId).unit} ${material(t.materialId).name}, ${project(t.from).short} → ${project(t.to).short}`, '#/approvals/transfers', ['admin', 'pm'], t.from);
    save();
    return t;
  };
  A.approveTransfer = (id) => {
    const t = byId(db.transfers, id);
    const s = stockOf(t.from, t.materialId);
    if (s.qty < t.qty) return { error: `Only ${fmtQty(s.qty)} ${material(t.materialId).unit} in stock at ${project(t.from).short}` };
    t.avgCost = s.avg; t.value = Math.round(t.qty * s.avg);
    t.status = 'approved'; t.approvedBy = me().id;
    checkBudget(t.to, projectCost(t.to));
    audit('Approved transfer', 'Transfer', id, `value ${t.value}`);
    notify(`Transfer approved: ${t.qty} ${material(t.materialId).unit} moved to ${project(t.to).short}`, '#/materials/transfers', ['supervisor', 'accounts'], t.to);
    save();
    return {};
  };
  A.rejectTransfer = (id, reason) => {
    const t = byId(db.transfers, id);
    t.status = 'rejected'; t.reason = reason;
    audit('Rejected transfer', 'Transfer', id, reason);
    save();
  };

  A.addConsumption = (d) => {
    const c = { id: newId('CON'), projectId: d.projectId, date: d.date, materialId: d.materialId, qty: +d.qty, stage: d.stage || '', by: me().id, note: d.note || '' };
    db.consumptions.unshift(c);
    audit('Recorded consumption', 'Consumption', c.id, `${material(c.materialId).name} ${c.qty}`);
    save();
  };
  A.addReport = (d) => {
    const r = { id: newId('DSR'), ...d, by: me().id };
    db.reports.unshift(r);
    audit('Daily site report', 'Project', r.projectId, d.work.slice(0, 60));
    notify(`Daily report: ${project(r.projectId).short} – ${d.work.slice(0, 50)}`, `#/projects/${r.projectId}/reports`, ['admin', 'pm'], r.projectId);
    save();
  };
  A.proposeRevision = (d) => {
    const p = project(d.projectId);
    const r = { id: newId('REV'), projectId: d.projectId, headId: d.headId, from: p.alloc[d.headId] || 0, to: +d.to, reason: d.reason, status: 'pending', by: me().id, date: today() };
    db.revisions.unshift(r);
    audit('Proposed budget revision', 'Budget', r.id, `${head(r.headId).name}: ${r.from} → ${r.to}`);
    notify(`Budget revision proposed: ${p.short} · ${head(r.headId).name}`, '#/approvals/revisions', ['admin'], p.id);
    save();
  };
  A.decideRevision = (id, ok, reason) => {
    const r = byId(db.revisions, id);
    const p = project(r.projectId);
    r.status = ok ? 'approved' : 'rejected'; r.decidedBy = me().id; r.decidedOn = today(); r.note = reason || '';
    // a revision changes one head's allocation; the project total moves by the same amount
    if (ok) { const cur = p.alloc[r.headId] || 0; p.alloc[r.headId] = r.to; p.budget += r.to - cur; }
    audit(ok ? 'Approved budget revision' : 'Rejected budget revision', 'Budget', id, reason || '');
    notify(`Budget revision ${ok ? 'approved' : 'rejected'}: ${p.short} · ${head(r.headId).name}`, `#/projects/${p.id}/budget`, ['pm', 'accounts'], p.id);
    save();
  };
  /** Total budget = built-up area × rate (or a revised total). Head allocations may leave part of it unallocated. */
  A.setAllocation = (pid, d) => {
    const p = project(pid);
    p.rate = +d.rate; p.builtUp = +d.builtUp; p.budget = +d.budget;
    p.alloc = d.alloc; p.subAlloc = d.subAlloc || {};
    delete p.allocNote; // a real split has now been entered
    audit('Set budget', 'Budget', pid, `₹${p.budget} · allocated ₹${sum(Object.values(p.alloc))}`);
    save();
  };
  const allocated = (p) => sum(Object.values(p.alloc || {}));

  // ------------------------------------------------------------ configurable cost heads & mappings
  /** Every sub-head that has a posting or a master mapping pointing at it. */
  function subUsage() {
    const used = {};
    const add = (s, why) => { if (s) (used[s] = used[s] || new Set()).add(why); };
    costLines().forEach((l) => add(l.sub, 'transactions'));
    db.materials.forEach((m) => add(m.sub, 'materials'));
    db.labourCats.forEach((c) => add(labourSub(c.id), 'labour categories'));
    db.expenseCats.forEach((c) => add(expenseSub(c), 'expense categories'));
    return used;
  }
  const slug = (s) => s.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 4) || 'H';
  const uniqueId = (base, taken) => { let id = base, n = 2; while (taken.includes(id)) id = `${base}${n++}`; return id; };
  const allSubIds = () => db.costHeads.flatMap((h) => h.subs.map((s) => s.id));

  A.addHead = (name) => {
    const id = uniqueId(slug(name), db.costHeads.map((h) => h.id));
    db.costHeads.push({ id, name: name.trim(), subs: [] });
    db.projects.forEach((p) => { p.alloc[id] = 0; });
    audit('Added cost head', 'Master', id, name);
    save();
    return id;
  };
  A.renameHead = (id, name) => { head(id).name = name.trim(); audit('Renamed cost head', 'Master', id, name); save(); };
  A.removeHead = (id) => {
    const h = head(id);
    const used = subUsage();
    if (h.subs.some((s) => used[s.id])) return { error: 'Some sub-heads are still in use – move or remove them first' };
    if (db.projects.some((p) => (p.alloc[id] || 0) > 0)) return { error: 'A project still has budget allocated to this head' };
    db.costHeads = db.costHeads.filter((x) => x.id !== id);
    db.projects.forEach((p) => { delete p.alloc[id]; });
    audit('Removed cost head', 'Master', id, h.name);
    save();
    return {};
  };
  A.addSub = (headId, name) => {
    const id = uniqueId(`${headId}-${slug(name)}`, allSubIds());
    head(headId).subs.push({ id, name: name.trim() });
    audit('Added sub-head', 'Master', id, name);
    save();
    return id;
  };
  A.renameSub = (subId, name) => { subHead(subId).sub.name = name.trim(); audit('Renamed sub-head', 'Master', subId, name); save(); };
  A.removeSub = (subId) => {
    const used = subUsage()[subId];
    if (used) return { error: `Still used by ${[...used].join(', ')}` };
    db.costHeads.forEach((h) => { h.subs = h.subs.filter((s) => s.id !== subId); });
    db.projects.forEach((p) => { if (p.subAlloc) delete p.subAlloc[subId]; });
    audit('Removed sub-head', 'Master', subId);
    save();
    return {};
  };

  // Which sub-head a new entry posts to. Defaults match the seed; Admin can remap each one.
  const DEFAULT_EXP_SUB = { Transport: 'OVH-TRN', 'Equipment rent': 'EQP-HIR', Fuel: 'EQP-HIR', 'Food / tea': 'OVH-CNS', 'Site office': 'OVH-MSC', Repairs: 'OVH-MSC', 'Pooja & ceremonies': 'OVH-PUJ', 'Site consumables': 'OVH-CNS', Miscellaneous: 'OVH-MSC' };
  const DEFAULT_LC_SUB = { 'LC-MAS': 'LAB-MAS', 'LC-HLP': 'LAB-MAS', 'LC-CAR': 'LAB-MAS', 'LC-BAR': 'LAB-BAR', 'LC-ELE': 'LAB-ELL', 'LC-PLB': 'LAB-PLL', 'LC-PNT': 'LAB-MAS', 'LC-TIL': 'LAB-TLL' };
  const exists = (s) => s && allSubIds().includes(s);
  const firstSub = () => (db.costHeads.find((h) => h.subs.length) || { subs: [{ id: '' }] }).subs[0].id;
  function expenseSub(cat) {
    const m = (db.meta.expenseCatSub || {})[cat];
    return exists(m) ? m : exists(DEFAULT_EXP_SUB[cat]) ? DEFAULT_EXP_SUB[cat] : firstSub();
  }
  function labourSub(catId) {
    const c = labourCat(catId);
    return c && exists(c.sub) ? c.sub : exists(DEFAULT_LC_SUB[catId]) ? DEFAULT_LC_SUB[catId] : firstSub();
  }
  A.setExpenseCatSub = (cat, sub) => { db.meta.expenseCatSub = db.meta.expenseCatSub || {}; db.meta.expenseCatSub[cat] = sub; audit('Mapped expense category', 'Master', cat, sub); save(); };
  A.setLabourCatSub = (id, sub) => { labourCat(id).sub = sub; audit('Mapped labour category', 'Master', id, sub); save(); };
  A.setMaterialSub = (id, sub) => { material(id).sub = sub; audit('Mapped material', 'Master', id, sub); save(); };

  // ------------------------------------------------------------ configurable project stages
  const DEFAULT_STAGES = ['Foundation', 'Structure', 'Brickwork', 'Plastering', 'Finishing', 'Handover'];
  /** Company default stage list for new projects (Admin › Masters). */
  const stageTemplate = () => (db.meta.stageTemplate && db.meta.stageTemplate.length ? db.meta.stageTemplate : DEFAULT_STAGES);
  A.setStageTemplate = (list) => {
    db.meta.stageTemplate = list.map((s) => s.trim()).filter(Boolean);
    audit('Set default stages', 'Settings', '', db.meta.stageTemplate.join(' → '));
    save();
  };
  // Daily reports reference a stage by its position, so every structural change keeps them pointing at the same stage.
  const reportsOn = (pid, idx) => db.reports.filter((r) => r.projectId === pid && +r.stage === idx).length;
  A.addProjectStage = (pid, d) => {
    const p = project(pid);
    const s = { name: d.name.trim(), ps: d.ps || '', pe: d.pe || '', as: d.as || '', ae: d.ae || '', pct: Math.max(0, Math.min(100, +d.pct || 0)) };
    const at = d.after === '' || d.after == null ? p.stages.length : +d.after + 1;
    p.stages.splice(at, 0, s);
    db.reports.forEach((r) => { if (r.projectId === pid && +r.stage >= at) r.stage = +r.stage + 1; });
    audit('Added stage', 'Project', pid, s.name);
    save();
  };
  A.editProjectStage = (pid, idx, d) => {
    const s = project(pid).stages[idx];
    Object.assign(s, { name: d.name.trim(), ps: d.ps || '', pe: d.pe || '', as: d.as || '', ae: d.ae || '', pct: Math.max(0, Math.min(100, +d.pct || 0)) });
    audit('Edited stage', 'Project', pid, `${s.name} ${s.pct}%`);
    save();
  };
  A.removeProjectStage = (pid, idx) => {
    const p = project(pid);
    const n = reportsOn(pid, idx);
    if (n) return { error: `${n} daily report(s) are tagged with “${p.stages[idx].name}” – it can't be removed` };
    if (p.stages.length <= 1) return { error: 'A project needs at least one stage' };
    const [s] = p.stages.splice(idx, 1);
    db.reports.forEach((r) => { if (r.projectId === pid && +r.stage > idx) r.stage = +r.stage - 1; });
    audit('Removed stage', 'Project', pid, s.name);
    save();
    return {};
  };
  A.moveProjectStage = (pid, idx, dir) => {
    const p = project(pid); const j = idx + dir;
    if (j < 0 || j >= p.stages.length) return;
    [p.stages[idx], p.stages[j]] = [p.stages[j], p.stages[idx]];
    db.reports.forEach((r) => { if (r.projectId !== pid) return; if (+r.stage === idx) r.stage = j; else if (+r.stage === j) r.stage = idx; });
    audit('Reordered stages', 'Project', pid, p.stages.map((s) => s.name).join(' → '));
    save();
  };

  /** Default % split for new projects. Empty until MG Planners sets their own. */
  const budgetTemplate = () => db.meta.budgetTemplate || {};
  A.setBudgetTemplate = (pcts) => { db.meta.budgetTemplate = pcts; audit('Set default budget split', 'Settings', '', JSON.stringify(pcts)); save(); };
  A.fundsIn = (d) => {
    const f = { id: newId('FIN'), date: d.date, accountId: d.accountId, amount: +d.amount, source: d.source, ref: d.ref || '', projectId: d.projectId || '' };
    db.fundsIn.unshift(f);
    audit('Funds received', 'Account', f.accountId, `${f.amount} · ${f.source}`);
    save();
  };
  A.accTransfer = (d) => {
    const t = { id: newId('TRF'), date: d.date, from: d.from, to: d.to, amount: +d.amount, ref: d.ref || '', note: d.note || 'Transfer', by: me().id };
    db.accTransfers.unshift(t);
    audit('Account transfer', 'Account', t.id, `${account(t.from).name} → ${account(t.to).name} · ${t.amount}`);
    save();
  };
  A.addVendor = (d) => {
    const v = { id: newId('V'), name: d.name, type: d.type, contact: d.contact || '', phone: d.phone || '', email: '', address: d.address || '', gstin: d.gstin || '', pan: '', bank: d.bank || '', cats: d.cats || '' };
    db.vendors.push(v);
    audit('Added vendor', 'Vendor', v.id, v.name);
    save();
    return v;
  };
  A.addProject = (d) => {
    const n = db.projects.length + 1;
    const budget = Math.round(+d.budget > 0 ? +d.budget : +d.builtUp * +d.rate);
    const alloc = {};
    db.costHeads.forEach((h) => { alloc[h.id] = Math.round(+(d.alloc && d.alloc[h.id]) || 0); });
    const p = { id: newId('P'), code: `MGP-${String(n).padStart(2, '0')}`, name: d.name, short: d.name.split(/[–-]/)[0].trim(), type: d.type, client: d.client,
      clientPhone: d.clientPhone || '', address: d.address || '', map: '', status: 'Planned', siteArea: +d.siteArea || 0, builtUp: +d.builtUp, floors: +d.floors || 1,
      contractValue: +d.contractValue || 0, start: d.start, plannedEnd: d.plannedEnd, actualEnd: '', rate: +d.rate, budget, pm: d.pm, supervisors: d.supervisor ? [d.supervisor] : [],
      accountsUser: 'u4', sample: false, pendingWorks: [],
      alloc, subAlloc: {},
      stages: (d.stages && d.stages.length ? d.stages : stageTemplate()).map((s) => ({ name: s, ps: '', pe: '', as: '', ae: '', pct: 0 })) };
    db.projects.push(p);
    [d.pm, d.supervisor].filter(Boolean).forEach((uid) => { const x = user(uid); if (x && !x.projects.includes(p.id)) x.projects.push(p.id); });
    audit('Created project', 'Project', p.id, p.name);
    save();
    return p;
  };
  A.updateStage = (pid, idx, pct) => {
    const s = project(pid).stages[idx];
    s.pct = Math.max(0, Math.min(100, +pct));
    if (s.pct > 0 && !s.as) s.as = today();
    if (s.pct === 100 && !s.ae) s.ae = today();
    audit('Updated stage', 'Project', pid, `${s.name} ${s.pct}%`);
    save();
  };
  A.setLabourRate = (id, m, f) => { const c = labourCat(id); c.rateM = +m; c.rateF = +f; audit('Updated wage rate', 'Master', id, `${c.name} ${m}/${f}`); save(); };
  A.setApprovalLimit = (v) => { db.meta.approvalLimit = +v; audit('Changed approval limit', 'Settings', '', `₹${v}`); save(); };
  A.addMaster = (list, value) => {
    if (list === 'expenseCats') db.expenseCats.push(value);
    if (list === 'materials') db.materials.push(value);
    if (list === 'labourCats') db.labourCats.push(value);
    audit('Added master item', 'Master', list, typeof value === 'string' ? value : value.name);
    save();
  };
  A.addUser = (d) => {
    const u = { id: newId('u'), name: d.name, role: d.role, title: ROLE_LABEL[d.role], login: d.login, projects: d.projects || [] };
    db.users.push(u);
    audit('Added user', 'User', u.id, `${u.name} · ${ROLE_LABEL[u.role]}`);
    save();
  };

  function fmtQty(q) { return (Math.round(q * 1000) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 }); }

  window.Store = {
    get db() { return db; }, save, today, me, can, ROLE_LABEL, session,
    project, vendor, account, material, user, head, subHead, labourCat,
    visibleProjects, canSeeProject, inScope,
    grnAmount, labourAmount, lineAmount, costLines, projectCost, status, statusLabel, monthlySpend,
    stock, stockOf, vendorLedger, accountLedger, queues, myNotifications, markAllRead,
    daysBetween, sum, fmtQty, actions: A,
    allocated, subUsage, expenseSub, labourSub, budgetTemplate, stageTemplate,
  };
})();
