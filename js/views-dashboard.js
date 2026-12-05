/* Dashboard (company / PM / accounts) and Pending Actions queue */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, App = window.App, { esc, icon, inr } = U;

  // ------------------------------------------------------------ shared bits
  App.recentActivity = function (pids, limit) {
    const set = new Set(pids);
    const items = [];
    S.db.grns.forEach((g) => set.has(g.projectId) && items.push({ date: g.date, live: !g.hist, ic: 'box', cls: g.status === 'cost_pending' ? 'gold' : '', t1: `Material receipt · ${S.vendor(g.vendorId).name}`, t2: `${S.project(g.projectId).short} · ${S.grnAmount(g) == null ? 'Cost pending' : inr(S.grnAmount(g))}`, href: `#/materials/grn/${g.id}` }));
    S.db.expenses.forEach((e) => set.has(e.projectId) && items.push({ date: e.date, live: !e.hist, ic: 'receipt', cls: e.status === 'submitted' ? 'gold' : '', t1: `Expense · ${e.desc}`, t2: `${S.project(e.projectId).short} · ${inr(e.amount)}`, href: `#/expenses/${e.id}` }));
    S.db.labour.forEach((l) => set.has(l.projectId) && items.push({ date: l.date, live: !l.hist, ic: 'hardhat', cls: l.status === 'submitted' ? 'gold' : '', t1: `Labour · ${S.vendor(l.contractorId).name}`, t2: `${S.project(l.projectId).short} · ${inr(l.amount)}`, href: `#/labour/${l.id}` }));
    S.db.payments.forEach((p) => (set.has(p.projectId) || !p.projectId) && items.push({ date: p.date, live: !p.hist, ic: 'rupee', cls: 'good', t1: `Payment · ${S.vendor(p.vendorId).name}`, t2: `${inr(p.amount)} from ${S.account(p.accountId).name}`, href: `#/vendors/${p.vendorId}` }));
    items.sort((a, b) => (a.date === b.date ? (b.live - a.live) : a.date < b.date ? 1 : -1));
    return items.slice(0, limit || 8);
  };
  App.activityList = (items) => `<div class="list">${items.map((i) => `<a class="li" href="${i.href}"><span class="ico ${i.cls}">${icon(i.ic, 16)}</span><div class="grow"><div class="t1 small">${esc(i.t1)}</div><div class="t2">${esc(i.t2)}</div></div><span class="tiny muted nowrap">${U.dateShort(i.date)}</span></a>`).join('')}</div>`;

  function pendingList(q, u) {
    const rows = [
      ['cost', 'box', 'gold', 'Material receipts awaiting cost', q.costPending.length],
      ['confirm', 'check', '', 'Receipts to confirm', q.grnConfirm.length],
      ['expenses', 'receipt', '', u.role === 'admin' ? 'Expenses to approve (incl. above limit)' : 'Expenses to approve', q.expenses.length + q.expensesAdmin.length],
      ['labour', 'hardhat', '', 'Labour entries to approve', q.labour.length],
      ['transfers', 'swap', '', 'Site transfers to approve', q.transfers.length],
      ['revisions', 'layers', 'warn', 'Budget revisions', q.revisions.length],
      ['pay', 'rupee', 'good', 'Approved expenses to pay', q.toPay.length],
    ].filter((r) => r[4] > 0 || (r[0] === 'cost' && S.can('grn.cost', u)));
    if (!rows.length) return `<div class="empty">${icon('checkCircle', 26)}<div>All caught up</div></div>`;
    return `<div class="list">${rows.map(([k, ic, cls, label, n]) => `<a class="li" href="#/approvals/${k}"><span class="ico ${cls}">${icon(ic, 16)}</span><div class="grow t1 small">${label}</div><span class="badge ${n ? 'gold' : ''}">${n}</span>${icon('arrow', 14)}</a>`).join('')}</div>`;
  }

  // ------------------------------------------------------------ dashboard
  App.route('dashboard', (p, q, u) => {
    if (u.role === 'supervisor') return { redirect: '#/site' };
    const projects = S.visibleProjects(u);
    const pids = projects.map((x) => x.id);
    const costs = projects.map((x) => ({ p: x, c: S.projectCost(x.id) }));
    const active = projects.filter((x) => x.status === 'Active');
    const totBudget = S.sum(costs, (x) => x.p.budget), totSpent = S.sum(costs, (x) => x.c.total);
    const month = S.sum(costs, (x) => x.c.last30);
    const vendorsOut = S.db.vendors.map((v) => ({ v, l: S.vendorLedger(v.id) })).filter((x) => x.l.outstanding > 0.5);
    const outstanding = S.sum(vendorsOut, (x) => x.l.outstanding);
    const qq = S.queues(u);
    const fin = u.role !== 'pm';

    // cost heads across projects
    const heads = S.db.costHeads.map((h) => ({ label: h.name, value: S.sum(costs, (x) => x.c.heads[h.id]) })).sort((a, b) => b.value - a.value);
    const trend = S.monthlySpend(pids).slice(-10).map((m) => ({ label: U.monthLabel(m.month), value: m.amount, tip: `<b>${U.monthLabel(m.month)}</b><br>Spend ${inr(m.amount)}` }));

    // alerts: heads ≥ 80%
    const alerts = [];
    costs.forEach(({ p: pr, c }) => S.db.costHeads.forEach((h) => {
      const a = pr.alloc[h.id]; if (!a) return;
      const r = c.heads[h.id] / a;
      if (r >= 0.8) alerts.push({ pr, h, r, actual: c.heads[h.id], alloc: a });
    }));
    alerts.sort((a, b) => b.r - a.r);

    // labour this week (latest 7 days of entries)
    const t = S.today();
    const recentLab = S.inScope(S.db.labour, u).filter((l) => S.daysBetween(l.date, t) <= 10 && l.lines.length);
    const heads7 = S.sum(recentLab, (l) => S.sum(l.lines, (x) => x.male + x.female));

    const kpi = (label, value, sub, ic, extra) => `<div class="kpi ${extra ? 'hero' : ''}"><div class="label">${icon(ic, 14)}${label}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}${extra || ''}</div>`;

    const html = `
      ${u.role === 'pm' ? `<div class="alert info mb">${icon('info')}<div>You see the projects assigned to you: <b>${projects.map((x) => esc(x.short)).join(', ')}</b>.</div></div>` : ''}
      <div class="card kpi-strip mb">
        ${kpi('Total spent', inr(totSpent, 'compact'), `${U.pct(totSpent / totBudget)} of ${inr(totBudget, 'compact')} budget`, 'chart', U.meter(totSpent / totBudget))}
        ${kpi('Active projects', active.length, `${projects.length} in total`, 'folder')}
        ${kpi('Total budget', inr(totBudget, 'compact'), 'All cost heads', 'layers')}
        ${kpi('Balance', inr(totBudget - totSpent, 'compact'), 'Budget left', 'wallet')}
        ${kpi('Spent, last 30 days', inr(month, 'compact'), `Since ${U.dateShort(new Date(new Date(t) - 30 * 864e5).toISOString())}`, 'calendar')}
        ${fin ? kpi('Vendor outstanding', inr(outstanding, 'compact'), `${vendorsOut.length} vendors`, 'truck') : kpi('Pending actions', qq.total, 'Waiting for you', 'inbox')}
      </div>
      <div class="grid g3 mb">
        <div class="card span2"><div class="card-h"><h2>Budget vs actual by project</h2>${App.HIDE_REPORTS ? '' : `<a class="btn sm" href="#/reports/bva">Report ${icon('arrow', 14)}</a>`}</div>
          <div class="card-b">${U.bulletBars(costs.map(({ p: pr, c }) => ({ label: pr.short, sub: pr.sample ? 'Sample data' : pr.type, actual: c.total, budget: pr.budget, href: `#/projects/${pr.id}/budget` })))}</div></div>
        <div class="card"><div class="card-h"><h2>Pending actions</h2><a class="btn sm" href="#/approvals">Open</a></div>${pendingList(qq, u)}</div>
      </div>
      ${alerts.length ? `<div class="card mb"><div class="card-h"><h2>Budget alerts</h2><span class="badge warn">${alerts.length}</span></div><div class="list">${alerts.slice(0, 6).map((a) => `<a class="li" href="#/projects/${a.pr.id}/budget"><span class="ico ${S.status(a.r)}">${icon('alert', 16)}</span><div class="grow"><div class="t1 small">${esc(a.pr.short)} · ${esc(a.h.name)}</div><div class="t2">${inr(a.actual)} spent of ${inr(a.alloc)} allocated</div></div>${U.budgetBadge(a.r)}<span class="num strong">${U.pct(a.r)}</span></a>`).join('')}</div></div>` : ''}
      <div class="grid g2 mb">
        <div class="card"><div class="card-h"><h2>Monthly spend</h2><span class="small muted">All visible projects</span></div><div class="card-b">${U.columnBars(trend, { label: 'Monthly spend' })}</div></div>
        <div class="card"><div class="card-h"><h2>Spend by cost head</h2></div><div class="card-b">${U.rankBars(heads, totSpent)}</div></div>
      </div>
      <div class="grid g3">
        ${fin ? `<div class="card"><div class="card-h"><h2>Bank & cash balances ${U.rBadge()}</h2><a class="btn sm" href="#/accounts">Ledgers</a></div><div class="list">${S.db.accounts.map((a) => { const l = S.accountLedger(a.id); return `<a class="li" href="#/accounts/${a.id}"><span class="ico">${icon(a.type === 'bank' ? 'bank' : 'wallet', 16)}</span><div class="grow t1 small">${esc(a.name)}</div><span class="num strong">${inr(l.balance)}</span></a>`; }).join('')}</div></div>`
          : `<div class="card"><div class="card-h"><h2>Vendor dues on my projects</h2></div><div class="list">${vendorsOut.filter((x) => x.l.rows.some((r) => pids.includes(r.projectId))).slice(0, 5).map((x) => `<a class="li" href="#/vendors/${x.v.id}"><span class="ico">${icon('truck', 16)}</span><div class="grow t1 small">${esc(x.v.name)}</div><span class="num strong">${inr(x.l.outstanding)}</span></a>`).join('') || '<div class="empty">No dues</div>'}</div></div>`}
        <div class="card"><div class="card-h"><h2>Labour this week ${U.rBadge()}</h2><a class="btn sm" href="#/labour">Register</a></div><div class="card-b">
          <div class="hero-num">${heads7}</div><div class="muted small">worker-days logged in the last 10 days</div>
          <div class="stack-sm mt">${recentLab.slice(0, 4).map((l) => `<div class="row between small"><span>${esc(S.project(l.projectId).short)} · ${esc(S.vendor(l.contractorId).name)}</span>${U.badge(l.status)}</div>`).join('') || '<span class="muted small">No entries yet this week</span>'}</div></div></div>
        <div class="card"><div class="card-h"><h2>Recent activity</h2></div>${App.activityList(App.recentActivity(pids, 7))}</div>
      </div>`;
    return { title: `Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${u.name}`, crumbs: `${S.ROLE_LABEL[u.role]} dashboard · ${U.date(t)}`,
      actions: u.role === 'admin' ? `<a class="btn" href="#/projects/new">${icon('plus', 16)} New project</a>` : u.role === 'accounts' ? `<a class="btn gold" href="#/payments/new">${icon('rupee', 16)} Record payment</a>` : `<a class="btn" href="#/expenses/new">${icon('plus', 16)} Expense</a>`, html };
  });

  // ------------------------------------------------------------ approvals / pending actions
  const TABS = [
    ['cost', 'Cost pending', 'costPending'], ['confirm', 'Receipts to confirm', 'grnConfirm'], ['expenses', 'Expenses', 'expenses'],
    ['labour', 'Labour', 'labour'], ['transfers', 'Site transfers', 'transfers'], ['revisions', 'Budget revisions', 'revisions'], ['pay', 'To pay', 'toPay'],
  ];
  const photosRow = (ph) => (ph && ph.length ? `<div class="photos">${ph.map(U.photoThumb).join('')}</div>` : '<span class="muted small">No photos</span>');
  const who = (id) => { const x = S.user(id); return x ? esc(x.name) : '—'; };

  App.route('approvals/:tab?', (p, q, u) => {
    if (u.role === 'supervisor') return { redirect: '#/site/entries' };
    const qq = S.queues(u);
    const counts = { costPending: qq.costPending.length, grnConfirm: qq.grnConfirm.length, expenses: qq.expenses.length + qq.expensesAdmin.length, labour: qq.labour.length, transfers: qq.transfers.length, revisions: qq.revisions.length, toPay: qq.toPay.length };
    const allowed = TABS.filter(([k, , key]) => counts[key] > 0 || (k === 'cost' && S.can('grn.cost', u)) || (k === 'expenses' && S.can('expense.approve', u)) || (k === 'pay' && S.can('payment.record', u)) || (k === 'revisions' && S.can('budget.approve', u)) || (k === 'labour' && S.can('labour.approve', u)) || (k === 'transfers' && S.can('transfer.approve', u)));
    const tab = p.tab || (allowed.find(([, , key]) => counts[key]) || allowed[0])[0];
    let body = '';

    if (tab === 'cost') {
      body = `<div class="alert gold mb">${icon('info')}<div>The supervisor recorded these receipts without a price. <b>Nothing posts to stock, budget or the vendor's account until a cost is filled and confirmed.</b></div></div>` +
        `<div class="card">${U.table([
          { label: 'Date', html: (g) => U.date(g.date) },
          { label: 'Project', html: (g) => esc(S.project(g.projectId).short) },
          { label: 'Vendor / bill', html: (g) => `<div class="primary-text">${esc(S.vendor(g.vendorId).name)}</div><div class="secondary-text">${g.billNo ? 'Bill ' + esc(g.billNo) : 'No bill number'}</div>` },
          { label: 'Materials', html: (g) => g.lines.map((l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit} ${esc(S.material(l.materialId).name)}`).join('<br>') },
          { label: 'Entered by', html: (g) => who(g.by) },
          { label: 'Photos', html: (g) => `${icon('camera', 14)} ${g.photos.length}` },
          { label: '', html: (g) => `<a class="btn sm gold" href="#/materials/grn/${g.id}">Fill cost ${icon('arrow', 14)}</a>` },
        ], qq.costPending, { empty: 'No receipts waiting for a cost', href: (g) => `#/materials/grn/${g.id}` })}</div>`;
    } else if (tab === 'confirm') {
      body = `<div class="card">${U.table([
        { label: 'Date', html: (g) => U.date(g.date) }, { label: 'Project', html: (g) => esc(S.project(g.projectId).short) },
        { label: 'Vendor', html: (g) => esc(S.vendor(g.vendorId).name) }, { label: 'Amount', num: true, html: (g) => inr(S.grnAmount(g)) },
        { label: 'Entered by', html: (g) => who(g.by) },
        { label: '', html: (g) => `<div class="row"><a class="btn sm" href="#/materials/grn/${g.id}">Review</a><button class="btn sm good" data-act="grnConfirm" data-id="${g.id}">${icon('check', 14)} Confirm</button></div>` },
      ], qq.grnConfirm, { empty: 'Nothing to confirm' })}</div>`;
    } else if (tab === 'expenses') {
      const list = [...qq.expensesAdmin, ...qq.expenses];
      body = list.length ? `<div class="stack">${list.map((e) => `<div class="card"><div class="card-b"><div class="row top wrap">
          <div class="grow stack-sm">
            <div class="row wrap"><b>${esc(e.desc)}</b>${U.badge(e.status)}${e.amount > S.db.meta.approvalLimit ? `<span class="badge warn" data-tip="Above the ₹${S.db.meta.approvalLimit.toLocaleString('en-IN')} limit – Admin must also approve">${icon('shield', 12)} Above limit ${U.rBadge('Amount-based second approval by Admin')}</span>` : ''}</div>
            <div class="small muted">${esc(S.project(e.projectId).short)} · ${esc(e.cat)} · ${U.date(e.date)} · by ${who(e.by)}${e.approvals.length ? ` · PM approved by ${who(e.approvals[0].by)}` : ''}</div>
            ${e.payment ? `<div class="small">${icon('wallet', 12)} Already paid from ${esc(S.account(e.payment.accountId).name)} (${esc(e.payment.mode)})</div>` : ''}
            ${photosRow(e.photos)}
          </div>
          <div class="stack-sm" style="align-items:flex-end"><div class="hero-num">${inr(e.amount)}</div>
            <div class="row"><button class="btn danger sm" data-act="expReject" data-id="${e.id}">${icon('x', 14)} Reject</button><button class="btn good sm" data-act="expApprove" data-id="${e.id}">${icon('check', 14)} Approve</button></div></div>
        </div></div></div>`).join('')}</div>` : U.table([], [], { empty: 'No expenses waiting for approval' });
    } else if (tab === 'labour') {
      body = qq.labour.length ? `<div class="stack">${qq.labour.map((l) => App.labourCard(l, true)).join('')}</div>` : U.table([], [], { empty: 'No labour entries waiting' });
    } else if (tab === 'transfers') {
      body = qq.transfers.length ? `<div class="stack">${qq.transfers.map((t) => {
        const m = S.material(t.materialId); const s = S.stockOf(t.from, t.materialId);
        return `<div class="card"><div class="card-b row wrap top"><div class="grow stack-sm">
          <div class="row wrap"><b>${S.fmtQty(t.qty)} ${m.unit} · ${esc(m.name)}</b>${U.badge(t.status)}</div>
          <div class="row small"><span class="badge">${esc(S.project(t.from).short)}</span>${icon('arrow', 14)}<span class="badge brand">${esc(S.project(t.to).short)}</span></div>
          <div class="small muted">${U.date(t.date)} · requested by ${who(t.by)} · ${esc(t.note)}</div>
          <div class="small">Stock at ${esc(S.project(t.from).short)}: <b>${S.fmtQty(s.qty)} ${m.unit}</b> · average cost ${inr(s.avg)}/${m.unit} → value moved <b>${inr(t.qty * s.avg)}</b></div>
        </div><div class="row"><button class="btn danger sm" data-act="trReject" data-id="${t.id}">${icon('x', 14)} Reject</button><button class="btn good sm" data-act="trApprove" data-id="${t.id}">${icon('check', 14)} Approve</button></div></div></div>`;
      }).join('')}</div>` : U.table([], [], { empty: 'No transfer requests' });
    } else if (tab === 'revisions') {
      body = qq.revisions.length ? `<div class="stack">${qq.revisions.map((r) => {
        const pr = S.project(r.projectId); const c = S.projectCost(pr.id); const spent = c.heads[r.headId];
        return `<div class="card"><div class="card-b row wrap top"><div class="grow stack-sm">
          <div class="row wrap"><b>${esc(pr.short)} · ${esc(S.head(r.headId).name)}</b>${U.badge('pending')}</div>
          <div class="row small wrap"><span>Current allocation <b>${inr(r.from)}</b></span>${icon('arrow', 14)}<span>Proposed <b>${inr(r.to)}</b></span><span class="badge warn">+${inr(r.to - r.from)}</span></div>
          <div class="small">Spent so far: <b>${inr(spent)}</b> (${U.pct(spent / r.from)} of current allocation)</div>
          <div class="small muted">“${esc(r.reason)}” · proposed by ${who(r.by)} on ${U.date(r.date)}</div>
        </div><div class="row"><button class="btn danger sm" data-act="revReject" data-id="${r.id}">${icon('x', 14)} Reject</button><button class="btn good sm" data-act="revApprove" data-id="${r.id}">${icon('check', 14)} Approve</button></div></div></div>`;
      }).join('')}</div>` : U.table([], [], { empty: 'No budget revisions waiting' });
    } else if (tab === 'pay') {
      const dues = S.db.vendors.map((v) => ({ v, l: S.vendorLedger(v.id) })).filter((x) => x.l.outstanding > 0.5).sort((a, b) => b.l.outstanding - a.l.outstanding);
      body = `<div class="grid g2"><div class="card"><div class="card-h"><h2>Approved expenses to pay</h2></div>${U.table([
        { label: 'Expense', html: (e) => `<div class="primary-text">${esc(e.desc)}</div><div class="secondary-text">${esc(S.project(e.projectId).short)} · ${U.date(e.date)}</div>` },
        { label: 'Amount', num: true, html: (e) => inr(e.amount) },
        { label: '', html: (e) => `<button class="btn sm gold" data-act="expPay" data-id="${e.id}">${icon('rupee', 14)} Pay</button>` },
      ], qq.toPay, { empty: 'No approved expenses waiting' })}</div>
      <div class="card"><div class="card-h"><h2>Vendor dues</h2><a class="btn sm" href="#/vendors">All vendors</a></div>${U.table([
        { label: 'Vendor', html: (x) => `<div class="primary-text">${esc(x.v.name)}</div><div class="secondary-text">${esc(x.v.type)}</div>` },
        { label: '90+ days', num: true, html: (x) => (x.l.ageing.a91 ? `<span style="color:var(--crit)">${inr(x.l.ageing.a91)}</span>` : '—') },
        { label: 'Outstanding', num: true, html: (x) => `<b>${inr(x.l.outstanding)}</b>` },
        { label: '', html: (x) => `<a class="btn sm" href="#/payments/new?vendor=${x.v.id}">Pay</a>` },
      ], dues, { empty: 'No vendor dues' })}</div></div>`;
    }

    const tabs = `<div class="tabs">${allowed.map(([k, l, key]) => `<a href="#/approvals/${k}" class="${k === tab ? 'active' : ''}">${l}<span class="count">${counts[key]}</span></a>`).join('')}</div>`;
    return { title: 'Pending actions', crumbs: `${qq.total} item${qq.total === 1 ? '' : 's'} waiting for you`, html: tabs + body };
  });

  // labour card used by approvals and labour detail
  App.labourCard = (l, actions) => {
    const pr = S.project(l.projectId);
    return `<div class="card"><div class="card-b stack-sm">
      <div class="row wrap"><b>${esc(S.vendor(l.contractorId).name)}</b>${U.badge(l.status)}<span class="small muted">${esc(pr.short)} · week ending ${U.date(l.date)} · by ${esc((S.user(l.by) || {}).name || '')}</span><span class="grow"></span><span class="hero-num" style="font-size:22px">${inr(l.amount)}</span></div>
      ${l.lines.length ? U.table([
        { label: 'Category', html: (x) => esc(S.labourCat(x.catId).name) }, { label: 'Male', num: true, key: 'male' }, { label: 'Female', num: true, key: 'female' },
        { label: 'Shift', key: 'shift' },
        { label: 'Rate / day (M · F)', num: true, html: (x) => { const rm = x.rateM != null ? x.rateM : x.rate, rf = x.rateF != null ? x.rateF : x.rate; return rm === rf ? inr(rm) : `${inr(rm)} · ${inr(rf)}`; } },
        { label: 'Amount', num: true, html: (x) => inr(S.lineAmount(x)) }], l.lines,
        { foot: ['Total', S.sum(l.lines, (x) => x.male), S.sum(l.lines, (x) => x.female), '', l.extra ? `+ ${esc(l.extraNote || 'Extra')}` : '', inr(l.amount)] }) : `<div class="small muted">Lump-sum settlement: ${esc(l.note)}</div>`}
      ${l.extra ? `<div class="small">Overtime / extra ${U.rBadge('Overtime / extra amount per entry')}: <b>${inr(l.extra)}</b> · ${esc(l.extraNote)}</div>` : ''}
      ${l.reason ? `<div class="alert crit">${icon('x')}<div>Rejected: ${esc(l.reason)}</div></div>` : ''}
      ${actions ? `<div class="row" style="justify-content:flex-end"><button class="btn danger sm" data-act="labReject" data-id="${l.id}">${icon('x', 14)} Reject</button><button class="btn good sm" data-act="labApprove" data-id="${l.id}">${icon('check', 14)} Approve · post ${inr(l.amount)} to ${esc(S.vendor(l.contractorId).name)}</button></div>` : ''}
    </div></div>`;
  };

  // ------------------------------------------------------------ approval actions
  App.acts.grnConfirm = (el) => { S.actions.confirmGRN(el.dataset.id); U.toast('Receipt confirmed – stock and payable updated'); App.refresh(); };
  App.acts.expApprove = (el) => {
    S.actions.approveExpense(el.dataset.id);
    const e = S.db.expenses.find((x) => x.id === el.dataset.id);
    U.toast(e.status === 'pm_approved' ? 'Approved – sent to Admin (above limit)' : 'Expense approved'); App.refresh();
  };
  App.acts.expReject = (el) => U.askReason('Reject expense', (r) => { S.actions.rejectExpense(el.dataset.id, r); U.toast('Expense rejected – supervisor notified'); App.refresh(); });
  App.acts.labApprove = (el) => { S.actions.approveLabour(el.dataset.id); U.toast('Labour approved – posted to budget and contractor payable'); App.refresh(); };
  App.acts.labReject = (el) => U.askReason('Reject labour entry', (r) => { S.actions.rejectLabour(el.dataset.id, r); U.toast('Labour entry rejected'); App.refresh(); });
  App.acts.trApprove = (el) => { const r = S.actions.approveTransfer(el.dataset.id); if (r.error) { U.toast(r.error); return; } U.toast('Transfer approved – stock and cost moved'); App.refresh(); };
  App.acts.trReject = (el) => U.askReason('Reject transfer', (r) => { S.actions.rejectTransfer(el.dataset.id, r); U.toast('Transfer rejected'); App.refresh(); });
  App.acts.revApprove = (el) => { S.actions.decideRevision(el.dataset.id, true); U.toast('Budget revised'); App.refresh(); };
  App.acts.revReject = (el) => U.askReason('Reject budget revision', (r) => { S.actions.decideRevision(el.dataset.id, false, r); U.toast('Revision rejected'); App.refresh(); });

  // pay an approved expense
  App.payFields = (amount, accountId) => `
    <div class="form-grid">
      <div class="field"><label class="req">Payment date</label><input type="date" name="date" value="${S.today()}" required></div>
      <div class="field"><label class="req">Mode</label><select name="mode">${U.opts(['Cash', 'UPI', 'Bank Transfer', 'Cheque'], accountId && accountId.match(/A3|A4/) ? 'Cash' : 'UPI')}</select></div>
      <div class="field full"><label class="req">Paid from account</label><select name="accountId" required>${S.db.accounts.map((a) => `<option value="${a.id}" ${a.id === accountId ? 'selected' : ''}>${esc(a.name)} · balance ${inr(S.accountLedger(a.id).balance)}</option>`).join('')}</select><span class="hint">Every payment records the bank, cash or petty-cash account it came from.</span></div>
      <div class="field full"><label>Reference (UTR / cheque no.)</label><input name="ref" placeholder="Optional"></div>
    </div>`;
  App.acts.expPay = (el) => {
    const e = S.db.expenses.find((x) => x.id === el.dataset.id);
    U.modal(`Pay ${inr(e.amount)} – ${e.desc}`, `<form data-form="expPay" id="f-pay"><input type="hidden" name="id" value="${e.id}">${App.payFields(e.amount, e.amount <= 2000 ? 'A4' : 'A3')}</form>`,
      { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn gold" type="submit" form="f-pay">${icon('rupee', 16)} Record payment</button>` });
  };
  App.forms.expPay = (v) => { S.actions.payExpense(v.id, v); U.closeModal(); U.toast('Expense paid – account ledger updated'); App.refresh(); };
})();
