/* Materials (receipts, stock, consumption, transfers), Labour register, Expenses register */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, App = window.App, { esc, icon, inr } = U;

  const projFilter = (u, sel, all) => `<div class="field"><label>Project</label><select data-filter="project">${all !== false ? `<option value="">All projects</option>` : ''}${U.opts(S.visibleProjects(u), sel, 'id', 'short')}</select></div>`;
  // filters write to the query string
  document.addEventListener('change', (e) => {
    const f = e.target.closest('[data-filter]');
    if (!f) return;
    const { path, query } = App.current;
    query[f.dataset.filter] = f.value;
    const qs = Object.entries(query).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    App.go(`#/${path}${qs ? '?' + qs : ''}`);
  });
  let searchT;
  document.addEventListener('input', (e) => {
    const f = e.target.closest('[data-search]');
    if (!f) return;
    clearTimeout(searchT);
    searchT = setTimeout(() => {
      const term = f.value.toLowerCase();
      document.querySelectorAll(f.dataset.search).forEach((r) => { r.style.display = r.textContent.toLowerCase().includes(term) ? '' : 'none'; });
    }, 120);
  });
  App.tabs = (base, list, cur) => `<div class="tabs">${list.map(([k, l, n]) => `<a href="${base}/${k}" class="${k === cur ? 'active' : ''}">${l}${n != null ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</div>`;

  // ------------------------------------------------------------ materials
  App.route('materials/:tab?', (p, q, u) => {
    const tab = p.tab || (u.role === 'supervisor' ? 'stock' : 'receipts');
    const vis = S.visibleProjects(u);
    const pid = q.project || (tab === 'stock' ? (u.role === 'supervisor' ? App.site(u) : vis[0].id) : '');
    const inP = (x) => !pid || x.projectId === pid;
    const grns = S.inScope(S.db.grns, u).filter(inP).filter((g) => !q.status || g.status === q.status).sort((a, b) => (a.date < b.date ? 1 : -1));
    const transfers = S.db.transfers.filter((t) => S.canSeeProject(t.from, u) || S.canSeeProject(t.to, u)).filter((t) => !pid || t.from === pid || t.to === pid);
    let body = '';
    const newBtn = `<a class="btn primary" href="#/materials/grn/new">${icon('plus', 16)} New receipt</a>`;

    if (tab === 'receipts') {
      body = `<div class="filters">${projFilter(u, pid)}
          <div class="field"><label>Status</label><select data-filter="status"><option value="">All</option>${U.opts([['cost_pending', 'Cost pending'], ['submitted', 'Submitted'], ['confirmed', 'Posted'], ['rejected', 'Rejected']].map(([v, l]) => ({ v, l })), q.status, 'v', 'l')}</select></div>
          <div class="field grow"><label>Search</label><input data-search="#grn-t tbody tr" placeholder="Vendor, material, bill no…"></div></div>
        <div class="card" id="grn-t">${U.table([
          { label: 'Date', html: (g) => U.date(g.date) },
          { label: 'Receipt', html: (g) => `<span class="mono">${esc(g.id)}</span>${g.photos.length ? ` ${icon('camera', 12)}` : ''}` },
          { label: 'Project', html: (g) => esc(S.project(g.projectId).short) },
          { label: 'Vendor', html: (g) => esc(S.vendor(g.vendorId).name) },
          { label: 'Materials', html: (g) => `<span class="small">${g.lines.map((l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit} ${esc(S.material(l.materialId).name)}`).join(', ')}</span>` },
          { label: 'Amount', num: true, html: (g) => (S.grnAmount(g) == null ? '—' : inr(S.grnAmount(g))) },
          { label: 'Status', html: (g) => U.badge(g.status) },
        ], grns, { href: (g) => `#/materials/grn/${g.id}`, max: 640, empty: 'No receipts' })}</div>`;
    } else if (tab === 'stock') {
      const st = S.stock(pid);
      body = `<div class="filters">${projFilter(u, pid, false)}<span class="grow"></span>
          <a class="btn" href="#/site/consume/new?project=${pid}">${icon('layers', 16)} Record consumption</a>
          <a class="btn" href="#/site/transfer/new?project=${pid}">${icon('swap', 16)} Transfer</a></div>
        <div class="alert info mb">${icon('info')}<div>Stock = receipts + transfers in − consumption − transfers out. Each site has its own stock. Low-stock alerts are excluded from Phase 1, as agreed.</div></div>
        <div class="card">${U.table([
          { label: 'Material', html: (s) => `<div class="primary-text">${esc(s.material.name)}</div><div class="secondary-text">${esc(s.material.cat)}</div>` },
          { label: 'Received', num: true, html: (s) => S.fmtQty(s.inQty - s.tIn) },
          { label: 'Transfer in', num: true, html: (s) => (s.tIn ? S.fmtQty(s.tIn) : '—') },
          { label: 'Consumed', num: true, html: (s) => S.fmtQty(s.consumed) },
          { label: 'Transfer out', num: true, html: (s) => (s.tOut ? S.fmtQty(s.tOut) : '—') },
          { label: 'In stock', num: true, html: (s) => `<b>${S.fmtQty(s.qty)}</b> ${s.material.unit}` },
          { label: 'Avg cost', num: true, html: (s) => `${inr(s.avg)}/${s.material.unit}` },
          { label: 'Stock value', num: true, html: (s) => inr(s.value) },
        ], st, { empty: 'No stock at this site', foot: ['Total', '', '', '', '', '', '', inr(S.sum(st, (s) => s.value))] })}</div>`;
    } else if (tab === 'consumption') {
      const list = S.inScope(S.db.consumptions, u).filter(inP).sort((a, b) => (a.date < b.date ? 1 : -1));
      body = `<div class="filters">${projFilter(u, pid)}</div><div class="card">${U.table([
        { label: 'Date', html: (c) => U.date(c.date) }, { label: 'Project', html: (c) => esc(S.project(c.projectId).short) },
        { label: 'Material', html: (c) => esc(S.material(c.materialId).name) }, { label: 'Qty', num: true, html: (c) => `${S.fmtQty(c.qty)} ${S.material(c.materialId).unit}` },
        { label: 'Stage', html: (c) => esc(c.stage || '—') }, { label: 'Note', html: (c) => `<span class="small">${esc(c.note)}</span>` },
      ], list, { max: 640 })}</div>`;
    } else if (tab === 'transfers') {
      body = `<div class="filters">${projFilter(u, pid)}<span class="grow"></span>${S.can('transfer.request', u) ? `<a class="btn" href="#/site/transfer/new">${icon('swap', 16)} New transfer</a>` : ''}</div><div class="card">${U.table([
        { label: 'Date', html: (t) => U.date(t.date) }, { label: 'From', html: (t) => esc(S.project(t.from).short) }, { label: 'To', html: (t) => esc(S.project(t.to).short) },
        { label: 'Material', html: (t) => `${S.fmtQty(t.qty)} ${S.material(t.materialId).unit} ${esc(S.material(t.materialId).name)}` },
        { label: 'Value moved', num: true, html: (t) => (t.value ? inr(t.value) : '—') }, { label: 'Status', html: (t) => U.badge(t.status) },
        { label: '', html: (t) => (t.status === 'requested' && S.can('transfer.approve', u) ? `<a class="btn sm" href="#/approvals/transfers">Review</a>` : '') },
      ], transfers, { empty: 'No transfers' })}</div>`;
    }
    const cp = S.inScope(S.db.grns, u).filter((g) => g.status === 'cost_pending').length;
    return { title: 'Materials & stock', crumbs: 'Receipts (GRN), site stock, consumption and transfers', actions: newBtn,
      html: App.tabs('#/materials', [['receipts', 'Receipts (GRN)', cp ? `${cp} pending` : null], ['stock', 'Site stock'], ['consumption', 'Consumption'], ['transfers', 'Site transfers']], tab) + body };
  });

  // ------------------------------------------------------------ labour
  const weekStart = (d) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x.toISOString().slice(0, 10); };
  App.route('labour/:tab?', (p, q, u) => {
    if (p.tab && p.tab !== 'weekly' && p.tab !== 'register') {
      const l = S.db.labour.find((x) => x.id === p.tab);
      if (!l) return null;
      const can = l.status === 'submitted' && S.can('labour.approve', u);
      return { title: `Labour entry ${l.id}`, crumbs: `<a href="#/labour">Labour</a> / ${esc(S.project(l.projectId).short)}`,
        html: App.labourCard(l, can) + (l.src ? `<p class="src mt">Source: Kristurajapuram.xlsx · ${esc(l.src)}</p>` : '') };
    }
    const tab = p.tab || 'register';
    const pid = q.project || '';
    const list = S.inScope(S.db.labour, u).filter((l) => !pid || l.projectId === pid).sort((a, b) => (a.date < b.date ? 1 : -1));
    let body;
    if (tab === 'register') {
      body = `<div class="filters">${projFilter(u, pid)}<div class="field grow"><label>Search</label><input data-search="#lab-t tbody tr" placeholder="Contractor, note…"></div></div>
        <div class="card" id="lab-t">${U.table([
          { label: 'Date', html: (l) => U.date(l.date) }, { label: 'Project', html: (l) => esc(S.project(l.projectId).short) },
          { label: 'Contractor', html: (l) => `<div class="primary-text">${esc(S.vendor(l.contractorId).name)}</div><div class="secondary-text">${esc(S.subHead(l.sub).sub.name)}</div>` },
          { label: 'Male', num: true, html: (l) => (l.lines.length ? S.sum(l.lines, (x) => x.male) : '—') },
          { label: 'Female', num: true, html: (l) => (l.lines.length ? S.sum(l.lines, (x) => x.female) : '—') },
          { label: 'Note', html: (l) => `<span class="small">${esc(l.note)}</span>` },
          { label: 'Amount', num: true, html: (l) => inr(l.amount) }, { label: 'Status', html: (l) => U.badge(l.status) },
        ], list, { href: (l) => `#/labour/${l.id}`, max: 640 })}</div>`;
    } else {
      const g = {};
      list.filter((l) => l.status === 'approved').forEach((l) => {
        const k = `${weekStart(l.date)}|${l.projectId}|${l.contractorId}`;
        g[k] = g[k] || { week: weekStart(l.date), projectId: l.projectId, contractorId: l.contractorId, m: 0, f: 0, amount: 0, n: 0 };
        g[k].m += S.sum(l.lines, (x) => x.male); g[k].f += S.sum(l.lines, (x) => x.female); g[k].amount += l.amount; g[k].n++;
      });
      const rows = Object.values(g).sort((a, b) => (a.week < b.week ? 1 : -1));
      body = `<div class="filters">${projFilter(u, pid)}</div><div class="alert gold mb">${icon('info')}<div>Weekly settlement view ${U.rBadge('Weekly labour summary')}: approved labour per contractor per week. Pay the contractor from their vendor ledger.</div></div>
        <div class="card">${U.table([
          { label: 'Week of', html: (r) => U.date(r.week) }, { label: 'Project', html: (r) => esc(S.project(r.projectId).short) },
          { label: 'Contractor', html: (r) => `<a href="#/vendors/${r.contractorId}">${esc(S.vendor(r.contractorId).name)}</a>` },
          { label: 'Worker-days (M)', num: true, key: 'm' }, { label: 'Worker-days (F)', num: true, key: 'f' }, { label: 'Entries', num: true, key: 'n' },
          { label: 'Labour cost', num: true, html: (r) => `<b>${inr(r.amount)}</b>` },
        ], rows, { max: 640 })}</div>`;
    }
    return { title: 'Labour', crumbs: 'Daily / weekly labour, wage rates and contractor settlement',
      actions: S.can('labour.create', u) ? `<a class="btn primary" href="#/labour/new">${icon('plus', 16)} Labour entry</a>` : '',
      html: App.tabs('#/labour', [['register', 'Labour register'], ['weekly', 'Weekly summary']], tab) + body };
  });

  // ------------------------------------------------------------ expenses
  App.route('expenses', (p, q, u) => {
    const pid = q.project || '';
    const st = q.status || '';
    let list = S.inScope(S.db.expenses, u).filter((e) => (!pid || e.projectId === pid) && (!st || e.status === st) && (!q.cat || e.cat === q.cat));
    if (u.role === 'supervisor') list = list.filter((e) => e.by === u.id || e.hist);
    list.sort((a, b) => (a.date < b.date ? 1 : -1));
    const html = `<div class="filters">${projFilter(u, pid)}
        <div class="field"><label>Status</label><select data-filter="status"><option value="">All</option>${U.opts(['submitted', 'pm_approved', 'approved', 'paid', 'rejected'].map((v) => ({ v, l: { submitted: 'Submitted', pm_approved: 'Awaiting Admin', approved: 'Approved', paid: 'Paid', rejected: 'Rejected' }[v] })), st, 'v', 'l')}</select></div>
        <div class="field"><label>Category</label><select data-filter="cat"><option value="">All</option>${U.opts(S.db.expenseCats, q.cat)}</select></div>
        <div class="field grow"><label>Search</label><input data-search="#exp-t tbody tr" placeholder="Description…"></div></div>
      <div class="card" id="exp-t">${U.table([
        { label: 'Date', html: (e) => U.date(e.date) }, { label: 'Project', html: (e) => esc(S.project(e.projectId).short) },
        { label: 'Description', html: (e) => `<div class="primary-text">${esc(e.desc)}</div><div class="secondary-text">${esc(e.cat)} · ${esc(S.subHead(e.sub).sub.name)}</div>` },
        { label: 'Paid from', html: (e) => (e.payment ? `<span class="small">${esc(S.account(e.payment.accountId).name)}</span>` : '—') },
        { label: 'Amount', num: true, html: (e) => inr(e.amount) }, { label: 'Status', html: (e) => U.badge(e.status) },
      ], list, { href: (e) => `#/expenses/${e.id}`, max: 640, foot: ['Total', '', '', '', inr(S.sum(list, (e) => e.amount)), ''] })}</div>`;
    return { title: 'Expenses', crumbs: 'Site expenses with approval and payment', actions: `<a class="btn primary" href="#/expenses/new">${icon('plus', 16)} New expense</a>`, html };
  });

  App.route('expenses/:id', (p, q, u) => {
    const e = S.db.expenses.find((x) => x.id === p.id);
    if (!e) return null;
    const pr = S.project(e.projectId);
    const lim = S.db.meta.approvalLimit;
    const needAdmin = e.amount > lim;
    const st = e.status;
    const steps = [['Submitted', `${(S.user(e.by) || {}).name || ''} · ${U.date(e.date)}`, true],
      ['PM approval', e.approvals[0] ? `${(S.user(e.approvals[0].by) || {}).name}` : 'Waiting', !!e.approvals[0]]];
    if (needAdmin) steps.push(['Admin approval', e.approvals[1] || (e.approvals[0] && S.user(e.approvals[0].by).role === 'admin') ? 'Approved' : 'Above limit', !!e.approvals[1] || (e.approvals[0] && S.user(e.approvals[0].by).role === 'admin')]);
    steps.push(['Paid', e.payment ? `${S.account(e.payment.accountId).name}` : 'Not yet', !!e.payment]);
    const canApprove = (st === 'submitted' && S.can('expense.approve', u)) || (st === 'pm_approved' && u.role === 'admin');
    const canPay = st === 'approved' && !e.payment && S.can('payment.record', u);
    const html = `<div class="flow card mb">${steps.map(([b, s, d], i) => `<div class="step ${d ? 'done' : (i === steps.findIndex((x) => !x[2]) ? 'now' : '')}"><b>${d ? '✓ ' : ''}${b}</b><span>${esc(s)}</span></div>`).join('')}</div>
      ${e.reason ? `<div class="alert crit mb">${icon('x')}<div><b>Rejected:</b> ${esc(e.reason)}</div></div>` : ''}
      <div class="grid g3"><div class="card span2"><div class="card-b stack">
        <div class="row wrap top"><div class="grow"><h2>${esc(e.desc)}</h2><div class="muted small">${esc(pr.name)}</div></div><div class="hero-num">${inr(e.amount)}</div></div>
        <dl class="kv"><dt>Category</dt><dd>${esc(e.cat)}</dd><dt>Cost head</dt><dd>${esc(S.subHead(e.sub).head.name)} › ${esc(S.subHead(e.sub).sub.name)}</dd>
          <dt>Vendor</dt><dd>${e.vendorId ? `<a href="#/vendors/${e.vendorId}">${esc(S.vendor(e.vendorId).name)}</a>` : '—'}</dd><dt>Status</dt><dd>${U.badge(st)}</dd>
          ${e.payment ? `<dt>Payment</dt><dd>${esc(e.payment.mode)} · ${esc(S.account(e.payment.accountId).name)} · ${U.date(e.payment.date)}${e.payment.ref ? ' · ' + esc(e.payment.ref) : ''}</dd>` : ''}
          ${e.src ? `<dt>Source</dt><dd class="src">Kristurajapuram.xlsx · ${esc(e.src)}</dd>` : ''}</dl>
        ${canApprove || canPay ? `<div class="row" style="justify-content:flex-end">${canApprove ? `<button class="btn danger" data-act="expReject" data-id="${e.id}">${icon('x', 16)} Reject</button><button class="btn good" data-act="expApprove" data-id="${e.id}">${icon('check', 16)} Approve</button>` : ''}${canPay ? `<button class="btn gold" data-act="expPay" data-id="${e.id}">${icon('rupee', 16)} Record payment</button>` : ''}</div>` : ''}
      </div></div>
      <div class="card"><div class="card-h"><h2>Bill / photos</h2></div><div class="card-b">${e.photos && e.photos.length ? `<div class="photos">${e.photos.map(U.photoThumb).join('')}</div>` : '<span class="muted">No photo</span>'}</div></div></div>`;
    return { title: `Expense ${e.id}`, crumbs: `<a href="#/expenses">Expenses</a> / ${esc(pr.short)}`, html };
  });
})();
