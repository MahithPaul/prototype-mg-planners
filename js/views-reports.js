/* Reports (12 + cost per sq ft) and Administration (users, permissions, masters, settings, audit, [R] checklist) */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, App = window.App, { esc, icon, inr } = U;
  const inDate = (d, f) => (!f.from || d >= f.from) && (!f.to || d <= f.to);
  const inProj = (pid, f, u) => (!f.project || pid === f.project) && S.canSeeProject(pid, u);
  const pn = (id) => (id ? S.project(id).short : '');

  // column helpers: {label, v(r), t:'inr'|'qty'|'date'|'pct'|'html', num}
  const C = (label, v, t, extra) => ({ label, v, t: t || 'text', num: ['inr', 'qty', 'pct', 'num'].includes(t), ...(extra || {}) });

  const REPORTS = [
    { id: 'bva', title: 'Project Budget vs Actual', desc: 'Budget, actual, balance and % used per cost head', roles: ['admin', 'pm', 'accounts'], filters: ['project'],
      build: (f, u) => {
        const rows = [];
        S.visibleProjects(u).filter((p) => !f.project || p.id === f.project).forEach((p) => {
          const c = S.projectCost(p.id);
          S.db.costHeads.forEach((h) => { const a = p.alloc[h.id] || 0; rows.push({ p: p.short, h: h.name, a, act: c.heads[h.id], r: a ? c.heads[h.id] / a : 0 }); });
        });
        return { cols: [C('Project', (r) => r.p), C('Cost head', (r) => r.h), C('Budget', (r) => r.a, 'inr'), C('Actual', (r) => r.act, 'inr'), C('Balance', (r) => r.a - r.act, 'inr'), C('% used', (r) => r.r, 'pct'), C('Status', (r) => S.statusLabel(r.r), 'text', { html: (r) => U.budgetBadge(r.r) })], rows,
          foot: ['Total', '', S.sum(rows, (r) => r.a), S.sum(rows, (r) => r.act), S.sum(rows, (r) => r.a - r.act), '', ''] };
      } },
    { id: 'summary', title: 'Project Cost Summary', desc: 'Material, labour, subcontract, equipment and overheads per project', roles: ['admin', 'pm', 'accounts'], filters: [],
      build: (f, u) => {
        const rows = S.visibleProjects(u).map((p) => ({ p, c: S.projectCost(p.id) }));
        return { cols: [C('Project', (r) => r.p.short), ...S.db.costHeads.map((h) => C(h.name, (r) => r.c.heads[h.id], 'inr')), C('Total', (r) => r.c.total, 'inr'), C('Per sq ft', (r) => (r.p.builtUp ? r.c.total / r.p.builtUp : 0), 'inr')], rows,
          foot: ['Total', ...S.db.costHeads.map((h) => S.sum(rows, (r) => r.c.heads[h.id])), S.sum(rows, (r) => r.c.total), ''] };
      } },
    { id: 'persft', title: 'Cost per Sq Ft (MASTER sheet)', desc: 'Your MASTER sheet, generated automatically: amount and per-sft by item', roles: ['admin', 'pm', 'accounts'], filters: ['project'], defaults: { project: 'P1' },
      build: (f, u) => {
        const p = S.project(f.project || 'P1'); const c = S.projectCost(p.id);
        const rows = S.db.costHeads.flatMap((h) => h.subs.filter((s) => c.subs[s.id]).map((s) => ({ h: h.name, s: s.name, a: c.subs[s.id] })));
        return { note: `${p.name} · built-up area ${S.fmtQty(p.builtUp)} sq ft`, cols: [C('Cost head', (r) => r.h), C('Description', (r) => r.s), C('Amount', (r) => r.a, 'inr'), C('Total sft', () => p.builtUp, 'num'), C('Per sft', (r) => r.a / p.builtUp, 'inr')], rows,
          foot: ['Total', '', c.total, p.builtUp, c.total / p.builtUp] };
      } },
    { id: 'expenses', title: 'Expense Register', desc: 'All expenses with category, approval status and payment', filters: ['project', 'from', 'to'],
      build: (f, u) => {
        const rows = S.db.expenses.filter((e) => inProj(e.projectId, f, u) && inDate(e.date, f)).sort((a, b) => (a.date < b.date ? 1 : -1));
        return { cols: [C('Date', (r) => r.date, 'date'), C('Project', (r) => pn(r.projectId)), C('Category', (r) => r.cat), C('Description', (r) => r.desc), C('Status', (r) => r.status, 'text', { html: (r) => U.badge(r.status) }), C('Paid from', (r) => (r.payment ? S.account(r.payment.accountId).name : '')), C('Amount', (r) => r.amount, 'inr')], rows,
          foot: ['Total', '', '', `${rows.length} entries`, '', '', S.sum(rows, (r) => r.amount)] };
      } },
    { id: 'grn', title: 'Material Receipt (GRN) Register', desc: 'All receipts by vendor, material, invoice and cost status', filters: ['project', 'from', 'to'],
      build: (f, u) => {
        const rows = [];
        S.db.grns.filter((g) => inProj(g.projectId, f, u) && inDate(g.date, f)).forEach((g) => g.lines.forEach((l) => rows.push({ g, l, m: S.material(l.materialId) })));
        rows.sort((a, b) => (a.g.date < b.g.date ? 1 : -1));
        return { cols: [C('Date', (r) => r.g.date, 'date'), C('GRN', (r) => r.g.id), C('Project', (r) => pn(r.g.projectId)), C('Vendor', (r) => S.vendor(r.g.vendorId).name), C('Bill no.', (r) => r.g.billNo), C('Material', (r) => r.m.name), C('Qty', (r) => r.l.qty, 'qty'), C('Unit', (r) => r.m.unit), C('Rate', (r) => r.l.rate, 'inr'), C('Amount', (r) => (r.l.rate == null ? null : r.l.qty * r.l.rate), 'inr'), C('Status', (r) => r.g.status, 'text', { html: (r) => U.badge(r.g.status) })], rows,
          foot: ['Total', '', '', '', '', '', '', '', '', S.sum(rows, (r) => (r.l.rate == null ? 0 : r.l.qty * r.l.rate)), ''] };
      } },
    { id: 'stock', title: 'Site Stock Report', desc: 'Current stock of each material at each site', filters: ['project'],
      build: (f, u) => {
        const rows = S.visibleProjects(u).filter((p) => !f.project || p.id === f.project).flatMap((p) => S.stock(p.id).filter((s) => s.qty > 0.0005).map((s) => ({ p, s })));
        return { cols: [C('Site', (r) => r.p.short), C('Material', (r) => r.s.material.name), C('In stock', (r) => r.s.qty, 'qty'), C('Unit', (r) => r.s.material.unit), C('Avg cost', (r) => r.s.avg, 'inr'), C('Value', (r) => r.s.value, 'inr')], rows,
          foot: ['Total', '', '', '', '', S.sum(rows, (r) => r.s.value)] };
      } },
    { id: 'consumption', title: 'Material Consumption Report', desc: 'Quantity and value consumed per site and stage', filters: ['project', 'from', 'to'],
      build: (f, u) => {
        const rows = S.db.consumptions.filter((c) => inProj(c.projectId, f, u) && inDate(c.date, f)).map((c) => ({ c, m: S.material(c.materialId), avg: S.stockOf(c.projectId, c.materialId).avg }));
        return { cols: [C('Date', (r) => r.c.date, 'date'), C('Site', (r) => pn(r.c.projectId)), C('Material', (r) => r.m.name), C('Qty', (r) => r.c.qty, 'qty'), C('Unit', (r) => r.m.unit), C('Stage', (r) => r.c.stage), C('Value (avg cost)', (r) => r.c.qty * r.avg, 'inr')], rows,
          foot: ['Total', '', '', '', '', '', S.sum(rows, (r) => r.c.qty * r.avg)] };
      } },
    { id: 'transfers', title: 'Site Transfer Register', desc: 'Transfers between sites with quantity and value', filters: ['from', 'to'],
      build: (f, u) => {
        const rows = S.db.transfers.filter((t) => (S.canSeeProject(t.from, u) || S.canSeeProject(t.to, u)) && inDate(t.date, f));
        return { cols: [C('Date', (r) => r.date, 'date'), C('From', (r) => pn(r.from)), C('To', (r) => pn(r.to)), C('Material', (r) => S.material(r.materialId).name), C('Qty', (r) => r.qty, 'qty'), C('Value', (r) => r.value || null, 'inr'), C('Status', (r) => r.status, 'text', { html: (r) => U.badge(r.status) })], rows };
      } },
    { id: 'labour', title: 'Labour Register', desc: 'Headcount (M/F) and cost by category and contractor', filters: ['project', 'from', 'to'],
      build: (f, u) => {
        const rows = S.db.labour.filter((l) => inProj(l.projectId, f, u) && inDate(l.date, f)).sort((a, b) => (a.date < b.date ? 1 : -1));
        return { cols: [C('Date', (r) => r.date, 'date'), C('Project', (r) => pn(r.projectId)), C('Contractor', (r) => S.vendor(r.contractorId).name), C('Category', (r) => (r.lines.length ? r.lines.map((x) => S.labourCat(x.catId).name).join(', ') : S.subHead(r.sub).sub.name)), C('Male', (r) => S.sum(r.lines, (x) => x.male), 'num'), C('Female', (r) => S.sum(r.lines, (x) => x.female), 'num'), C('Status', (r) => r.status, 'text', { html: (r) => U.badge(r.status) }), C('Amount', (r) => r.amount, 'inr')], rows,
          foot: ['Total', '', '', '', S.sum(rows, (r) => S.sum(r.lines, (x) => x.male)), S.sum(rows, (r) => S.sum(r.lines, (x) => x.female)), '', S.sum(rows, (r) => r.amount)] };
      } },
    { id: 'vendors', title: 'Vendor Ledger & Outstanding', desc: 'Bills, payments and balance per vendor, with ageing', roles: ['admin', 'accounts', 'pm'], filters: [],
      build: () => {
        const rows = S.db.vendors.map((v) => ({ v, l: S.vendorLedger(v.id) })).filter((x) => x.l.billed || x.l.paid).sort((a, b) => b.l.outstanding - a.l.outstanding);
        return { cols: [C('Vendor', (r) => r.v.name), C('Type', (r) => r.v.type), C('Billed', (r) => r.l.billed, 'inr'), C('Paid', (r) => r.l.paid, 'inr'), C('0–30', (r) => r.l.ageing.a0, 'inr'), C('31–60', (r) => r.l.ageing.a31, 'inr'), C('61–90', (r) => r.l.ageing.a61, 'inr'), C('90+', (r) => r.l.ageing.a91, 'inr'), C('Outstanding', (r) => r.l.outstanding, 'inr')], rows,
          foot: ['Total', '', S.sum(rows, (r) => r.l.billed), S.sum(rows, (r) => r.l.paid), S.sum(rows, (r) => r.l.ageing.a0), S.sum(rows, (r) => r.l.ageing.a31), S.sum(rows, (r) => r.l.ageing.a61), S.sum(rows, (r) => r.l.ageing.a91), S.sum(rows, (r) => r.l.outstanding)] };
      } },
    { id: 'bank', title: 'Bank & Cash Account Ledger', desc: 'Transactions and running balance per account', roles: ['admin', 'accounts'], filters: ['account', 'from', 'to'], defaults: { account: 'A2' },
      build: (f) => {
        const rows = S.accountLedger(f.account || 'A2').rows.filter((r) => inDate(r.date, f));
        return { cols: [C('Date', (r) => r.date, 'date'), C('Type', (r) => r.type), C('Particulars', (r) => r.desc), C('Project', (r) => pn(r.projectId)), C('Credit', (r) => r.cr || null, 'inr'), C('Debit', (r) => r.dr || null, 'inr'), C('Balance', (r) => r.balance, 'inr')], rows };
      } },
    { id: 'costpending', title: 'Cost Pending Report', desc: 'Material entries still waiting for a unit cost', roles: ['admin', 'pm', 'accounts', 'supervisor'], filters: ['project'],
      build: (f, u) => {
        const rows = S.db.grns.filter((g) => g.status === 'cost_pending' && inProj(g.projectId, f, u));
        return { cols: [C('Date', (r) => r.date, 'date'), C('GRN', (r) => r.id), C('Project', (r) => pn(r.projectId)), C('Vendor', (r) => S.vendor(r.vendorId).name), C('Materials', (r) => r.lines.map((l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit} ${S.material(l.materialId).name}`).join('; ')), C('Days waiting', (r) => S.daysBetween(r.date, S.today()), 'num'), C('Entered by', (r) => (S.user(r.by) || {}).name)], rows };
      } },
    { id: 'audit', title: 'Approvals & Audit Log', desc: 'Who created, approved or changed what, and when', roles: ['admin', 'accounts'], filters: [],
      build: () => ({ cols: [C('When', (r) => U.time(r.ts)), C('User', (r) => (S.user(r.userId) || {}).name), C('Action', (r) => r.action), C('Entity', (r) => r.entity), C('Reference', (r) => r.ref), C('Detail', (r) => r.detail)], rows: S.db.audit,
        note: S.db.audit.length ? '' : 'The log fills as people sign in, create, approve and pay during the demo.' }) },
  ];
  const ORDER = ['bva', 'summary', 'expenses', 'grn', 'stock', 'consumption', 'transfers', 'labour', 'vendors', 'bank', 'costpending', 'audit'];
  const allowed = (r, u) => !r.roles || r.roles.includes(u.role);

  App.route('reports', (p, q, u) => {
    const list = ORDER.map((id) => REPORTS.find((r) => r.id === id)).filter((r) => allowed(r, u));
    const ps = REPORTS.find((r) => r.id === 'persft');
    return { title: 'Reports', crumbs: 'Filter by project and date, export to Excel or PDF',
      html: `${allowed(ps, u) ? `<a class="report-card mb" href="#/reports/persft" style="border-color:var(--gold);background:var(--gold-50)"><span class="n" style="background:var(--gold);color:#fff">${icon('layers', 16)}</span><div><b>${ps.title}</b><div class="small muted">${ps.desc}. This replaces the manual per-sft calculation in Kristurajapuram.xlsx.</div></div></a>` : ''}
        <div class="grid g3">${list.map((r) => `<a class="report-card" href="#/reports/${r.id}"><span class="n">${ORDER.indexOf(r.id) + 1}</span><div><b>${esc(r.title)}</b><div class="small muted">${esc(r.desc)}</div></div></a>`).join('')}</div>` };
  });

  const fmt = (c, r) => {
    const v = c.v(r);
    if (c.html) return c.html(r);
    if (v == null || v === '') return c.num ? '—' : '';
    if (c.t === 'inr') return inr(v);
    if (c.t === 'qty') return S.fmtQty(v);
    if (c.t === 'pct') return U.pct(v);
    if (c.t === 'date') return U.date(v);
    if (c.t === 'num') return (+v).toLocaleString('en-IN');
    return esc(v);
  };
  const fmtFoot = (cols, foot) => foot.map((x, i) => (typeof x === 'number' ? (cols[i].t === 'inr' ? inr(x) : x.toLocaleString('en-IN', { maximumFractionDigits: 2 })) : esc(x)));

  App.route('reports/:id', (p, q, u) => {
    const r = REPORTS.find((x) => x.id === p.id);
    if (!r || !allowed(r, u)) return null;
    const f = { ...(r.defaults || {}), ...q };
    const out = r.build(f, u);
    App._report = { r, out };
    const fl = (r.filters || []).map((k) => {
      if (k === 'project') return `<div class="field"><label>Project</label><select data-filter="project">${r.defaults && r.defaults.project ? '' : '<option value="">All projects</option>'}${U.opts(S.visibleProjects(u), f.project, 'id', 'short')}</select></div>`;
      if (k === 'account') return `<div class="field"><label>Account</label><select data-filter="account">${U.opts(S.db.accounts, f.account, 'id', 'name')}</select></div>`;
      if (k === 'from') return `<div class="field"><label>From</label><input type="date" data-filter="from" value="${f.from || ''}"></div>`;
      if (k === 'to') return `<div class="field"><label>To</label><input type="date" data-filter="to" value="${f.to || ''}"></div>`;
      return '';
    }).join('');
    const tableHtml = U.table(out.cols.map((c) => ({ label: c.label, num: c.num, html: (row) => fmt(c, row) })), out.rows, { foot: out.foot && fmtFoot(out.cols, out.foot), empty: 'No data for these filters' });
    return { title: r.title, crumbs: `<a href="#/reports">Reports</a> / ${out.rows.length} rows`,
      actions: `<button class="btn" data-act="reportCsv">${icon('download', 16)} Excel</button><button class="btn" data-act="print">${icon('printer', 16)} PDF</button>`,
      html: `<div class="filters no-print">${fl}<div class="field grow"><label>Search</label><input data-search="#rep-t tbody tr" placeholder="Filter rows…"></div></div>
        <div class="print-head"><img src="assets/logo.png" alt=""><div style="text-align:right"><b>${esc(r.title)}</b><br><span class="small">Generated ${U.date(S.today())}</span></div></div>
        ${out.note ? `<div class="alert info mb">${icon('info')}<div>${esc(out.note)}</div></div>` : ''}
        <div class="card" id="rep-t">${tableHtml}</div>` };
  });
  App.acts.reportCsv = () => {
    const { r, out } = App._report;
    const rows = out.foot ? [...out.rows, { __foot: out.foot }] : out.rows;
    U.downloadCSV(`${r.title} - MG Planners`, out.cols.map((c, i) => ({ label: c.label, raw: (row) => {
      if (row.__foot) return typeof row.__foot[i] === 'number' ? Math.round(row.__foot[i] * 100) / 100 : row.__foot[i];
      const v = c.v(row); return typeof v === 'number' ? Math.round(v * 100) / 100 : v;
    } })), rows);
    U.toast('Excel (CSV) downloaded');
  };

  // ------------------------------------------------------------ administration
  const R_ITEMS = [
    'Projects: built-up area and number of floors, alongside site area', 'Projects: document uploads (drawings, agreements, approvals)',
    'Budget: sub-heads under cost heads (e.g. Cement, Steel under Material)', 'Labour: full-day / half-day shift and overtime / extra amount',
    'Labour: tagging entries to a labour contractor (mestri) with weekly settlement summary', 'Materials: Supervisors can add new materials, subject to approval',
    'Materials: returns to vendor', 'Expenses: second approval by Admin above a set amount', 'Expenses: site petty cash accounts for supervisors',
    'Vendors: outstanding ageing buckets (0–30, 31–60, 61–90, 90+ days)', 'Dashboard: bank/cash balances and today\'s labour headcount',
  ];
  const PERM_ROWS = [
    ['Dashboard', 'All projects', 'Assigned projects', 'Assigned site (summary)', 'All projects (financial)'],
    ['Projects – create / edit', 'Yes', 'Edit assigned', 'View', 'View'], ['Budget – set / revise', 'Yes', 'Propose revision', 'No', 'View'],
    ['Material receipt (GRN) – create', 'Yes', 'Yes', 'Yes', 'Yes'], ['Material cost – fill / correct', 'Yes', 'Yes', 'Own entries only', 'Yes'],
    ['Site transfer – request / approve', 'Yes', 'Request + approve', 'Request', 'View'], ['Labour entry', 'Yes', 'Yes', 'Yes', 'View'],
    ['Expenses – create', 'Yes', 'Yes', 'Yes', 'Yes'], ['Expenses – approve', 'Yes', 'Yes (assigned)', 'No', 'No'], ['Payments (vendor / expense)', 'Yes', 'No', 'No', 'Yes'],
    ['Vendors – manage', 'Yes', 'Add / view', 'View', 'Yes'], ['Bank & cash accounts – ledger', 'Yes', 'No', 'Own petty cash', 'Yes'],
    ['Reports', 'All', 'Assigned projects', 'Site-level', 'Financial reports'], ['Users, roles & settings', 'Yes', 'No', 'No', 'No'],
  ];
  App.route('admin/:tab?', (p, q, u) => {
    if (!S.can('admin', u)) return { redirect: '#/dashboard' };
    const tab = p.tab || 'users';
    let body = '';
    if (tab === 'users') {
      body = `<div class="card"><div class="card-h"><h2>Users</h2><button class="btn sm primary" data-act="addUser">${icon('plus', 14)} Add user</button></div>${U.table([
        { label: 'Name', html: (x) => `<div class="row"><span class="avatar ${x.role === 'supervisor' ? 'gold' : ''}">${U.initials(x.name)}</span><div><div class="primary-text">${esc(x.name)}</div><div class="secondary-text">${esc(x.login)}</div></div></div>` },
        { label: 'Role', html: (x) => `<span class="badge brand">${S.ROLE_LABEL[x.role]}</span>` },
        { label: 'Projects', html: (x) => (x.role === 'admin' || x.role === 'accounts' ? '<span class="muted">All projects</span>' : x.projects.map((pid) => `<span class="badge">${esc(pn(pid))}</span>`).join(' ')) },
        { label: 'Status', html: () => U.badge('Active') }], S.db.users)}</div>`;
    } else if (tab === 'permissions') {
      body = `<div class="alert info mb">${icon('info')}<div>Default permission matrix from the proposal (§3). Admin can change it per role. Supervisors and Project Managers see only their assigned projects.</div></div>
        <div class="card">${U.table([{ label: 'Module / action', html: (r) => `<b>${esc(r[0])}</b>` }, ...['Admin', 'Project Manager', 'Supervisor', 'Accounts'].map((h, i) => ({ label: h, html: (r) => (r[i + 1] === 'Yes' ? `<span class="badge good">${icon('check', 12)} Yes</span>` : r[i + 1] === 'No' ? '<span class="badge">No</span>' : `<span class="small">${esc(r[i + 1])}</span>`) }))], PERM_ROWS)}</div>`;
    } else if (tab === 'masters') {
      const used = S.subUsage();
      const mapSel = (attr, id, sel) => `<select ${attr}="${esc(id)}" style="height:32px;min-width:200px" aria-label="Cost head">${App.subOpts(sel)}</select>`;
      body = `<div class="alert info mb">${icon('info')}<div><b>Cost heads are MG Planners' own.</b> Add, rename or remove heads and sub-heads to match how they track costs, for example the item list in their MASTER sheet. Then map each material, labour category and expense category to the sub-head it should post to. A head or sub-head can only be removed while nothing is booked against it.</div></div>
        <div class="card mb"><div class="card-h"><h2>Cost heads & sub-heads</h2><button class="btn sm primary" data-act="addHead">${icon('plus', 14)} Add cost head</button></div>
          <div class="card-b stack">${S.db.costHeads.map((h) => `<div style="border:1px solid var(--line-2);border-radius:10px;padding:12px">
            <div class="row"><input value="${esc(h.name)}" data-head-name="${h.id}" style="max-width:280px;font-weight:650" aria-label="Cost head name"><span class="mono muted">${esc(h.id)}</span><span class="grow"></span>
              <button class="btn sm" data-act="addSub" data-head="${h.id}">${icon('plus', 14)} Sub-head</button>
              <button class="btn sm danger" data-act="rmHead" data-head="${h.id}" aria-label="Remove ${esc(h.name)}">${icon('x', 14)}</button></div>
            <div class="row wrap" style="gap:8px;margin-top:10px">${h.subs.map((s) => `<span class="row" style="gap:4px;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;padding:3px 4px 3px 8px">
              <input value="${esc(s.name)}" data-sub-name="${s.id}" style="height:28px;width:${Math.max(110, s.name.length * 8)}px;border:0;background:transparent;padding:0" aria-label="Sub-head name">
              ${used[s.id] ? `<span class="tiny muted" data-tip="${esc('In use by ' + [...used[s.id]].join(', '))}">in use</span>` : `<button class="icon-btn" style="width:24px;height:24px" data-act="rmSub" data-sub="${s.id}" aria-label="Remove ${esc(s.name)}">${icon('x', 12)}</button>`}</span>`).join('') || '<span class="small muted">No sub-heads – entries can still post to the head once a sub-head is added.</span>'}</div>
          </div>`).join('')}</div></div>
        <div class="card mb"><div class="card-h"><h2>Project stages – default for new projects</h2><button class="btn sm primary" data-act="addTplStage">${icon('plus', 14)} Add stage</button></div>
          <div class="card-b stack-sm"><p class="small muted">Every new project starts with this list, in this order. After that each project's stages are its own: Admin and the PM can add, rename, reorder or remove them from the project's <b>Stages</b> tab. Changing this list does not change existing projects.</p>
          <ol class="stack-sm" style="margin:0;padding:0;list-style:none">${S.stageTemplate().map((s, i, a) => `<li class="row" style="gap:6px"><span class="mono muted" style="width:22px;text-align:right">${i + 1}</span>
            <input value="${esc(s)}" data-tpl-stage="${i}" style="max-width:280px" aria-label="Stage ${i + 1} name"><span class="grow"></span>
            <button class="btn sm ghost" data-act="tplStageMove" data-idx="${i}" data-dir="-1" aria-label="Move ${esc(s)} up"${i === 0 ? ' disabled' : ''}>${icon('up', 14)}</button>
            <button class="btn sm ghost" data-act="tplStageMove" data-idx="${i}" data-dir="1" aria-label="Move ${esc(s)} down"${i === a.length - 1 ? ' disabled' : ''}>${icon('down', 14)}</button>
            <button class="btn sm danger ghost" data-act="tplStageRm" data-idx="${i}" aria-label="Remove ${esc(s)}"${a.length <= 1 ? ' disabled' : ''}>${icon('x', 14)}</button></li>`).join('')}</ol></div></div>
        <div class="grid g2">
        <div class="card"><div class="card-h"><h2>Labour categories, wage rates & cost head</h2></div>${U.table([
          { label: 'Category', html: (c) => esc(c.name) },
          { label: 'Male ₹/day', num: true, html: (c) => `<input type="number" class="num-in" value="${c.rateM}" style="height:32px;width:90px" data-rate-m="${c.id}">` },
          { label: 'Female ₹/day', num: true, html: (c) => `<input type="number" class="num-in" value="${c.rateF}" style="height:32px;width:90px" data-rate-f="${c.id}">` },
          { label: 'Posts to', html: (c) => mapSel('data-map-lab', c.id, S.labourSub(c.id)) }], S.db.labourCats)}
          <div class="card-b small muted">Mason ₹1,000 and helper ₹800 come from the "sft" sheet's weekly calculation.</div></div>
        <div class="card"><div class="card-h"><h2>Expense categories & cost head</h2><button class="btn sm" data-act="addExpCat">${icon('plus', 14)} Add</button></div>${U.table([
          { label: 'Category', html: (c) => `<span class="badge brand">${esc(c)}</span>` },
          { label: 'Posts to', html: (c) => mapSel('data-map-exp', c, S.expenseSub(c)) }], S.db.expenseCats)}
          <div class="card-b small muted">The supervisor can still change the cost head on an individual expense.</div></div>
        <div class="card span2"><div class="card-h"><h2>Materials, units & cost head</h2><button class="btn sm" data-act="addMaterial">${icon('plus', 14)} Add</button></div>${U.table([
          { label: 'Category', key: 'cat' }, { label: 'Material', key: 'name' }, { label: 'Unit', key: 'unit' },
          { label: 'Posts to', html: (m) => mapSel('data-map-mat', m.id, m.sub) }], S.db.materials, { max: 420 })}</div>
      </div>`;
    } else if (tab === 'settings') {
      body = `<div class="grid g2"><form class="card" data-form="settings"><div class="card-h"><h2>Approvals</h2></div><div class="card-b stack">
          <div class="field"><label>Admin approval needed for expenses above ${U.rBadge('Amount-based second approval')}</label><div class="input-pre"><span>₹</span><input name="limit" type="number" class="num-in" value="${S.db.meta.approvalLimit}"></div></div>
          <div class="form-actions"><button class="btn primary" type="submit">Save</button></div></div></form>
        <form class="card" data-form="budgetTemplate"><div class="card-h"><h2>Default budget split for new projects</h2></div><div class="card-b stack-sm">
          <p class="small muted">Optional. MG Planners' own percentages per cost head, used to pre-fill new projects. Leave all at 0 to start new projects unallocated. Each project's split can still be changed.</p>
          ${S.db.costHeads.map((h) => `<div class="row"><span class="grow small strong">${esc(h.name)}</span><div class="input-pre" style="width:120px"><span>%</span><input type="number" min="0" max="100" step="any" class="num-in" style="height:34px" name="t_${h.id}" value="${S.budgetTemplate()[h.id] || 0}" data-tpl></div></div>`).join('')}
          <div class="row between small"><span>Total</span><b id="tpl-total">${S.sum(Object.values(S.budgetTemplate()), (x) => +x || 0)}%</b></div>
          <div class="form-actions"><button class="btn primary" type="submit">Save split</button></div></div></form>
        <div class="card"><div class="card-h"><h2>Company profile & branding</h2></div><div class="card-b stack-sm"><img src="assets/logo.png" alt="MG Planners" style="height:56px;align-self:flex-start"><dl class="kv"><dt>Company</dt><dd>MG Planners</dd><dt>Website</dt><dd>mgplanners.com</dd><dt>Used on</dt><dd>Portal header, login and every exported report</dd></dl></div></div>
        <div class="card"><div class="card-h"><h2>Master-data import</h2></div><div class="card-b stack-sm"><p class="small">One-time import of projects, vendors, materials and opening balances from Excel using the provided template.</p><div class="row"><button class="btn" data-act="tplCsv">${icon('download', 16)} Download template</button><label class="btn">${icon('plus', 16)} Upload filled template<input type="file" hidden accept=".xlsx,.csv" data-import></label></div></div></div>
        <div class="card"><div class="card-h"><h2>Demo data</h2></div><div class="card-b stack-sm small"><p>${S.db.meta.notes.map(esc).join('<br>')}</p><p class="src">Source: ${esc(S.db.meta.source)}</p><button class="btn danger sm" data-act="resetDemo">${icon('refresh', 14)} Reset demo data</button></div></div></div>`;
    } else if (tab === 'audit') {
      body = `<div class="card">${U.table([{ label: 'When', html: (r) => U.time(r.ts) }, { label: 'User', html: (r) => esc((S.user(r.userId) || {}).name || '—') }, { label: 'Action', key: 'action' }, { label: 'Entity', key: 'entity' }, { label: 'Ref', html: (r) => `<span class="mono">${esc(r.ref)}</span>` }, { label: 'Detail', key: 'detail' }], S.db.audit, { empty: 'Every create, edit, approval and payment made in the demo is logged here with user, date and time.', max: 680 })}</div>`;
    } else if (tab === 'recommendations') {
      const chk = S.db.meta.rChecks || {};
      body = `<div class="alert gold mb">${icon('info')}<div>Items marked ${U.rBadge()} in the prototype were added beyond the original brief. Tick the ones to keep in Phase 1 during Milestone 1. Unticked items move to Phase 2 at no change to the Phase 1 fee.</div></div>
        <div class="card"><div class="list">${R_ITEMS.map((t, i) => `<label class="li" style="cursor:pointer"><input type="checkbox" data-rcheck="${i}" ${chk[i] ? 'checked' : ''}><div class="grow t1 small">${esc(t)}</div>${chk[i] ? '<span class="badge good">Keep in Phase 1</span>' : '<span class="badge">Undecided</span>'}</label>`).join('')}</div></div>
        <div class="row mt"><button class="btn" data-act="print">${icon('printer', 16)} Print for sign-off</button></div>`;
    }
    return { title: 'Users & masters', crumbs: 'Administration',
      html: App.tabs('#/admin', [['users', 'Users'], ['permissions', 'Roles & permissions'], ['masters', 'Masters'], ['settings', 'Settings'], ['audit', 'Audit log'], ['recommendations', '[R] Recommendations']], tab) + body };
  });
  document.addEventListener('change', (e) => {
    const m = e.target.closest('[data-rate-m],[data-rate-f]');
    if (m) {
      const id = m.dataset.rateM || m.dataset.rateF; const c = S.labourCat(id);
      S.actions.setLabourRate(id, m.dataset.rateM ? m.value : c.rateM, m.dataset.rateF ? m.value : c.rateF); U.toast(`${c.name} rate updated`);
    }
    const r = e.target.closest('[data-rcheck]');
    if (r) { S.db.meta.rChecks = S.db.meta.rChecks || {}; S.db.meta.rChecks[r.dataset.rcheck] = r.checked; S.save(); App.refresh(); }
    const imp = e.target.closest('[data-import]');
    if (imp && imp.files[0]) U.toast(`${imp.files[0].name} received – import runs in the real system`);
  });
  // ---- cost head masters & mappings
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-head-name]') && t.value.trim()) { S.actions.renameHead(t.dataset.headName, t.value); U.toast('Cost head renamed'); App.refresh(); }
    if (t.matches('[data-sub-name]') && t.value.trim()) { S.actions.renameSub(t.dataset.subName, t.value); U.toast('Sub-head renamed'); }
    if (t.matches('[data-map-exp]')) { S.actions.setExpenseCatSub(t.dataset.mapExp, t.value); U.toast('Mapping saved – new expenses post here'); }
    if (t.matches('[data-map-lab]')) { S.actions.setLabourCatSub(t.dataset.mapLab, t.value); U.toast('Mapping saved – new labour entries post here'); }
    if (t.matches('[data-map-mat]')) { S.actions.setMaterialSub(t.dataset.mapMat, t.value); U.toast('Mapping saved – receipts of this material post here'); App.refresh(); }
  });
  document.addEventListener('input', (e) => {
    if (!e.target.matches('[data-tpl]')) return;
    const tot = S.sum([...document.querySelectorAll('[data-tpl]')], (x) => +x.value || 0);
    const el = document.getElementById('tpl-total');
    el.textContent = `${Math.round(tot * 100) / 100}%`; el.style.color = tot > 100 ? 'var(--crit)' : '';
  });
  const nameModal = (title, cb) => U.modal(title, `<form data-form="nameModal" id="f-nm"><div class="field"><label class="req" for="nm">Name</label><input id="nm" name="name" required></div></form>`,
    { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-nm">Add</button>` }) && (App._nameCb = cb);
  App.forms.nameModal = (v) => { U.closeModal(); App._nameCb(v.name.trim()); App.refresh(); };
  App.acts.addHead = () => nameModal('Add cost head', (n) => { S.actions.addHead(n); U.toast(`Cost head “${n}” added – add its sub-heads next`); });
  App.acts.addSub = (el) => nameModal(`Add sub-head to ${S.head(el.dataset.head).name}`, (n) => { S.actions.addSub(el.dataset.head, n); U.toast('Sub-head added'); });
  // ---- default project stages
  const tplStages = () => [...S.stageTemplate()];
  App.acts.addTplStage = () => nameModal('Add default stage', (n) => { S.actions.setStageTemplate([...tplStages(), n]); U.toast(`“${n}” added – new projects get it`); });
  App.acts.tplStageMove = (el) => {
    const l = tplStages(); const i = +el.dataset.idx; const j = i + +el.dataset.dir;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]]; S.actions.setStageTemplate(l); App.refresh();
  };
  App.acts.tplStageRm = (el) => {
    const l = tplStages(); if (l.length <= 1) return U.toast('Keep at least one stage');
    const [s] = l.splice(+el.dataset.idx, 1); S.actions.setStageTemplate(l); U.toast(`“${s}” removed from the default list`); App.refresh();
  };
  document.addEventListener('change', (e) => {
    const t = e.target.closest('[data-tpl-stage]');
    if (!t || !t.value.trim()) return;
    const l = tplStages(); l[+t.dataset.tplStage] = t.value.trim(); S.actions.setStageTemplate(l); U.toast('Stage renamed');
  });
  App.acts.rmHead = (el) => { const r = S.actions.removeHead(el.dataset.head); if (r.error) U.toast(r.error); else { U.toast('Cost head removed'); App.refresh(); } };
  App.acts.rmSub = (el) => { const r = S.actions.removeSub(el.dataset.sub); if (r.error) U.toast(r.error); else { U.toast('Sub-head removed'); App.refresh(); } };
  App.forms.budgetTemplate = (v) => {
    const t = {}; S.db.costHeads.forEach((h) => { const x = +v[`t_${h.id}`] || 0; if (x) t[h.id] = x; });
    if (S.sum(Object.values(t)) > 100) { U.toast('The split adds up to more than 100%'); return; }
    S.actions.setBudgetTemplate(t); U.toast('Default split saved'); App.refresh();
  };
  App.forms.settings = (v) => { S.actions.setApprovalLimit(v.limit); U.toast('Approval limit saved'); App.refresh(); };
  App.acts.tplCsv = () => U.downloadCSV('MG Planners - master data template', ['Sheet', 'Name', 'Type / category', 'Unit', 'Phone', 'GSTIN', 'Opening balance'].map((l) => ({ label: l, raw: () => '' })), []);
  App.acts.addExpCat = () => U.modal('Add expense category', `<form data-form="expCat" id="f-ec"><div class="field"><label class="req">Category</label><input name="name" required></div></form>`, { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-ec">Add</button>` });
  App.forms.expCat = (v) => { S.actions.addMaster('expenseCats', v.name); U.closeModal(); App.refresh(); };
  App.acts.addMaterial = () => U.modal('Add material', `<form data-form="material" id="f-mt"><div class="form-grid">
      <div class="field"><label class="req">Category</label><select name="cat">${U.opts([...new Set(S.db.materials.map((m) => m.cat))])}</select></div>
      <div class="field"><label class="req">Unit</label><select name="unit">${U.opts(['bag', 'kg', 'ton', 'cft', 'load', 'nos', 'sqft', 'lot'])}</select></div>
      <div class="field full"><label class="req">Material name</label><input name="name" required></div></div></form>`, { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-mt">Add</button>` });
  App.forms.material = (v) => {
    const same = S.db.materials.find((m) => m.cat === v.cat);
    S.actions.addMaster('materials', { id: `M-${Date.now().toString(36).toUpperCase()}`, cat: v.cat, name: v.name, unit: v.unit, sub: same ? same.sub : 'MAT-HDW' });
    U.closeModal(); U.toast('Material added'); App.refresh();
  };
  App.acts.addUser = () => U.modal('Add user', `<form data-form="user" id="f-us"><div class="form-grid">
      <div class="field"><label class="req">Name</label><input name="name" required></div><div class="field"><label class="req">Username</label><input name="login" required></div>
      <div class="field"><label class="req">Role</label><select name="role">${U.opts(Object.entries(S.ROLE_LABEL).map(([v, l]) => ({ v, l })), 'supervisor', 'v', 'l')}</select></div>
      <div class="field"><label>Assign project</label><select name="projects[]">${U.opts(S.db.projects, '', 'id', 'short')}</select></div></div>
      <p class="small muted mt">A temporary password is emailed to the user.</p></form>`, { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-us">Add user</button>` });
  App.forms.user = (v) => { S.actions.addUser(v); U.closeModal(); U.toast('User added'); App.refresh(); };
})();
