/* Projects: list, create, detail (overview, budget, stages, stock, reports, documents, transactions) */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, App = window.App, { esc, icon, inr } = U;

  // ------------------------------------------------------------ allocation editor (₹ or %, optional sub-heads)
  /** alloc: {headId: ₹}, subAlloc: {subId: ₹}. Head inputs switch between ₹ and % of the total; sub-head inputs are ₹. */
  App.allocEditor = (alloc, subAlloc, opts) => {
    opts = opts || {};
    return `<div class="stack-sm" data-alloc>
      <div class="row between wrap"><b>Split across cost heads</b>
        <div class="seg" role="radiogroup" aria-label="Allocate by"><label><input type="radio" name="allocMode" value="pct" data-alloc-mode ${opts.mode === 'amt' ? '' : 'checked'}><span>By %</span></label><label><input type="radio" name="allocMode" value="amt" data-alloc-mode ${opts.mode === 'amt' ? 'checked' : ''}><span>By ₹</span></label></div></div>
      ${S.db.costHeads.map((h) => `<div class="card" style="box-shadow:none"><div class="card-b" style="padding:10px 12px">
        <div class="row"><span class="grow strong">${esc(h.name)}</span>
          <div class="input-pre" style="width:150px"><span data-unit-lbl>${opts.mode === 'amt' ? '₹' : '%'}</span><input type="number" min="0" step="any" class="num-in" data-alloc-head="${h.id}" data-amt="${alloc[h.id] || 0}" aria-label="${esc(h.name)} allocation"></div>
          <span class="num small muted" style="width:110px" data-alloc-other="${h.id}"></span></div>
        ${h.subs.length && opts.subs !== false ? `<details style="margin-top:8px"><summary class="small muted" style="cursor:pointer">Sub-head allocations (optional) ${U.rBadge('Sub-heads under cost heads')}</summary>
          <div class="grid g2" style="gap:8px;margin-top:8px">${h.subs.map((s) => `<div class="row" style="gap:8px"><span class="grow small">${esc(s.name)}</span><div class="input-pre" style="width:130px"><span>₹</span><input type="number" min="0" step="any" class="num-in" style="height:34px" data-alloc-sub="${s.id}" data-head="${h.id}" value="${subAlloc[s.id] || ''}" placeholder="—"></div></div>`).join('')}</div>
          <div class="small" data-sub-warn="${h.id}" style="margin-top:6px"></div></details>` : ''}
      </div></div>`).join('')}
      <div class="total-bar" data-alloc-total><span>Allocated</span><span class="amt">₹0</span></div>
      <div class="small" data-alloc-left></div>
    </div>`;
  };
  App.bindAllocEditor = (root, getBudget) => {
    const box = root.querySelector('[data-alloc]');
    const heads = [...box.querySelectorAll('[data-alloc-head]')];
    const mode = () => box.querySelector('[data-alloc-mode]:checked').value;
    // data-amt always holds ₹; the visible value is ₹ or % depending on the mode
    const show = () => {
      const b = getBudget() || 0;
      heads.forEach((i) => { const a = +i.dataset.amt || 0; i.value = mode() === 'pct' ? (b ? Math.round((a / b) * 10000) / 100 : 0) : Math.round(a); });
      box.querySelectorAll('[data-unit-lbl]').forEach((x) => { x.textContent = mode() === 'pct' ? '%' : '₹'; });
      calc();
    };
    const calc = () => {
      const b = getBudget() || 0;
      heads.forEach((i) => {
        i.dataset.amt = mode() === 'pct' ? ((+i.value || 0) / 100) * b : (+i.value || 0);
        box.querySelector(`[data-alloc-other="${i.dataset.allocHead}"]`).textContent = mode() === 'pct' ? inr(+i.dataset.amt) : (b ? `${Math.round((+i.dataset.amt / b) * 1000) / 10}%` : '');
        const subs = S.sum([...box.querySelectorAll(`[data-alloc-sub][data-head="${i.dataset.allocHead}"]`)], (x) => +x.value || 0);
        const w = box.querySelector(`[data-sub-warn="${i.dataset.allocHead}"]`);
        if (w) w.innerHTML = subs > +i.dataset.amt + 0.5 ? `<span style="color:var(--crit)">${icon('alert', 12)} Sub-heads total ${inr(subs)} – more than the head's ${inr(+i.dataset.amt)}</span>` : subs ? `<span class="muted">Sub-heads ${inr(subs)} of ${inr(+i.dataset.amt)}</span>` : '';
      });
      const tot = S.sum(heads, (i) => +i.dataset.amt || 0);
      box.querySelector('[data-alloc-total] .amt').textContent = `${inr(tot)}${b ? ` · ${Math.round((tot / b) * 1000) / 10}%` : ''}`;
      const left = b - tot;
      box.querySelector('[data-alloc-left]').innerHTML = Math.abs(left) < 1 ? `<span style="color:var(--good)">${icon('checkCircle', 12)} Fully allocated</span>`
        : left > 0 ? `<span class="muted">${inr(left)} of ${inr(b)} not yet allocated to a head – allowed, shown as “Unallocated”.</span>`
          : `<span style="color:var(--crit)">${icon('alert', 12)} Allocated ${inr(-left)} more than the total budget of ${inr(b)}</span>`;
    };
    box.addEventListener('input', (e) => { if (!e.target.matches('[data-alloc-mode]')) calc(); });
    box.querySelectorAll('[data-alloc-mode]').forEach((r) => r.addEventListener('change', show));
    App._allocRefresh = show; // when the total changes, keep ₹ fixed and recompute %
    show();
  };
  App.readAlloc = (root) => {
    const alloc = {}; const subAlloc = {};
    root.querySelectorAll('[data-alloc-head]').forEach((i) => { alloc[i.dataset.allocHead] = Math.round(+i.dataset.amt || 0); });
    root.querySelectorAll('[data-alloc-sub]').forEach((i) => { if (+i.value) subAlloc[i.dataset.allocSub] = Math.round(+i.value); });
    return { alloc, subAlloc };
  };

  App.route('projects', (p, q, u) => {
    const list = S.visibleProjects(u);
    const cards = list.map((pr) => {
      const c = S.projectCost(pr.id);
      const stage = pr.stages.find((s) => s.pct < 100) || pr.stages[pr.stages.length - 1];
      const done = Math.round(S.sum(pr.stages, (s) => s.pct) / pr.stages.length);
      return `<a class="card" href="#/projects/${pr.id}" style="color:inherit;text-decoration:none"><div class="card-b stack-sm">
        <div class="row top"><div class="grow"><div class="row wrap" style="gap:8px"><b style="font-size:15px">${esc(pr.name)}</b>${pr.sample ? '<span class="sample-flag">Sample</span>' : ''}</div><div class="small muted">${esc(pr.code)} · ${esc(pr.type)} · ${S.fmtQty(pr.builtUp)} sq ft</div></div>${U.badge(pr.status)}</div>
        <div class="row between small"><span class="muted">Spent ${inr(c.total, 'compact')} of ${inr(pr.budget, 'compact')}</span>${U.budgetBadge(c.pct)}</div>
        ${U.meter(c.pct)}
        <div class="row between small"><span>${icon('layers', 12)} ${esc(stage.name)}</span><span class="muted">Overall ${done}% complete</span></div>
        <div class="row small muted" style="gap:14px"><span>${icon('users', 12)} PM ${esc((S.user(pr.pm) || {}).name || '—')}</span><span>${icon('hardhat', 12)} ${pr.supervisors.map((x) => esc((S.user(x) || {}).name)).join(', ')}</span><span>${icon('calendar', 12)} ${U.date(pr.plannedEnd)}</span></div>
      </div></a>`;
    }).join('');
    return { title: 'Projects', crumbs: u.role === 'admin' || u.role === 'accounts' ? 'All projects' : 'Projects assigned to you',
      actions: S.can('project.create', u) ? `<a class="btn primary" href="#/projects/new">${icon('plus', 16)} New project</a>` : '', html: `<div class="grid g2">${cards}</div>` };
  });

  // ------------------------------------------------------------ new project
  App.route('projects/new', (p, q, u) => {
    if (!S.can('project.create', u)) return { redirect: '#/projects' };
    const pms = S.db.users.filter((x) => x.role === 'pm'), sups = S.db.users.filter((x) => x.role === 'supervisor');
    return { title: 'New project', crumbs: '<a href="#/projects">Projects</a> / New',
      html: `<form data-form="project" class="card" style="max-width:900px"><div class="card-b stack">
        <h3>Project</h3><div class="form-grid">
          <div class="field full"><label class="req">Project name</label><input name="name" required placeholder="e.g. Ramnagar – G+1 Villa"></div>
          <div class="field"><label class="req">Type</label><select name="type">${U.opts(['Residential', 'Commercial', 'Commercial + Residential', 'Villa', 'Apartment', 'Other'])}</select></div>
          <div class="field"><label>Client name</label><input name="client"></div>
          <div class="field"><label>Client phone</label><input name="clientPhone" inputmode="tel"></div>
          <div class="field"><label>Site address</label><input name="address"></div>
        </div>
        <h3>Area & budget</h3><div class="form-grid">
          <div class="field"><label>Site / plot area (sq ft)</label><input name="siteArea" type="number" class="num-in"></div>
          <div class="field"><label class="req">Built-up area (sq ft) ${U.rBadge('Built-up area and floors')}</label><input name="builtUp" type="number" class="num-in" required data-bu value="2000"></div>
          <div class="field"><label>Floors ${U.rBadge('Number of floors')}</label><input name="floors" type="number" class="num-in" value="2"></div>
          <div class="field"><label class="req">Rate per sq ft (₹)</label><input name="rate" type="number" class="num-in" required data-rate value="1500"></div>
          <div class="field full"><label class="req" for="np-total">Total budget (₹)</label><div class="input-pre"><span>₹</span><input id="np-total" name="budget" type="number" min="1" class="num-in" required value="3000000" data-np-total></div>
            <span class="hint">Area × rate = <b id="np-budget">₹30,00,000</b>. <span id="np-mode">Follows area × rate until you type your own figure.</span> <a href="#" data-act="npUseCalc" id="np-reset" hidden>Use area × rate</a></span></div>
          <div class="field"><label>Contract value (₹)</label><input name="contractValue" type="number" class="num-in"></div>
        </div>
        ${Object.keys(S.budgetTemplate()).length ? `<div class="alert info">${icon('info')}<div>Pre-filled from your default split (Admin › Settings). Change it for this project if needed.</div></div>`
          : `<div class="alert gold">${icon('info')}<div>No default split is set, so every head starts at 0. Enter this project's split, or leave it unallocated and set it later in the Budget tab. ${S.can('admin', u) ? '<a href="#/admin/settings">Set a default split</a>' : ''}</div></div>`}
        ${App.allocEditor((() => { const t = S.budgetTemplate(); const a = {}; S.db.costHeads.forEach((h) => { a[h.id] = ((+t[h.id] || 0) / 100) * 3000000; }); return a; })(), {}, { subs: false })}
        <h3>Dates & team</h3><div class="form-grid">
          <div class="field"><label class="req">Start date</label><input type="date" name="start" value="${S.today()}" required></div>
          <div class="field"><label class="req">Planned completion</label><input type="date" name="plannedEnd" required></div>
          <div class="field"><label class="req">Project Manager</label><select name="pm">${U.opts(pms, '', 'id', 'name')}</select></div>
          <div class="field"><label class="req">Supervisor</label><select name="supervisor">${U.opts(sups, '', 'id', 'name')}</select></div>
        </div>
        <h3>Stages</h3>
        <div class="field"><label for="np-stages">One stage per line, in order</label><textarea id="np-stages" name="stagesText" rows="${Math.max(4, S.stageTemplate().length)}">${esc(S.stageTemplate().join('\n'))}</textarea>
          <span class="hint">From the company default (${S.can('admin', u) ? '<a href="#/admin/masters">Admin › Masters</a>' : 'Admin › Masters'}). Change it for this project if needed – dates and % are set later in the project's Stages tab.</span></div>
        <div class="form-actions"><a class="btn" href="#/projects">Cancel</a><button class="btn primary lg" type="submit">${icon('check', 16)} Create project</button></div>
      </div></form>`,
      mount: (root) => {
        const calc = () => Math.round((+root.querySelector('[data-bu]').value || 0) * (+root.querySelector('[data-rate]').value || 0));
        const totalIn = root.querySelector('[data-np-total]');
        const total = () => +totalIn.value || 0;
        let manual = false; // once the user types a budget, area/rate no longer overwrite it
        App.bindAllocEditor(root, total);
        // on a new project the split is a share of the total, so when the total changes keep the % and move the ₹
        const totalChanged = () => {
          if (root.querySelector('[data-alloc-mode]:checked').value === 'pct') root.querySelector('[data-alloc]').dispatchEvent(new Event('input'));
          else App._allocRefresh();
        };
        const showMode = () => {
          root.querySelector('#np-mode').textContent = manual ? 'Your own figure is used.' : 'Follows area × rate until you type your own figure.';
          root.querySelector('#np-reset').hidden = !manual;
        };
        root.querySelectorAll('[data-bu],[data-rate]').forEach((el) => el.addEventListener('input', () => {
          root.querySelector('#np-budget').textContent = inr(calc());
          if (!manual) { totalIn.value = calc(); totalChanged(); }
        }));
        totalIn.addEventListener('input', () => { manual = +totalIn.value !== calc(); showMode(); totalChanged(); });
        App.acts.npUseCalc = () => { manual = false; totalIn.value = calc(); showMode(); totalChanged(); };
      } };
  });
  App.forms.project = (v, form) => {
    const { alloc } = App.readAlloc(form);
    if (!(+v.budget > 0)) { U.toast('Enter the total budget'); return; }
    if (S.sum(Object.values(alloc)) > +v.budget + 1) { U.toast('Allocation is more than the total budget'); return; }
    const stages = (v.stagesText || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const pr = S.actions.addProject({ ...v, alloc, stages }); U.toast('Project created'); App.go(`#/projects/${pr.id}/budget`);
  };

  // ------------------------------------------------------------ project detail
  App.route('projects/:id/:tab?', (p, q, u) => {
    const pr = S.project(p.id);
    if (!pr || !S.canSeeProject(pr.id, u)) return null;
    const tab = p.tab || 'overview';
    const c = S.projectCost(pr.id);
    const pend = { grn: S.db.grns.filter((g) => g.projectId === pr.id && g.status === 'cost_pending').length };
    const tabs = App.tabs(`#/projects/${pr.id}`, [['overview', 'Overview'], ['budget', 'Budget'], ['stages', 'Stages'], ['stock', 'Site stock'], ['reports', 'Daily reports'], ['documents', 'Documents'], ['transactions', 'Transactions']], tab);
    const body = (TAB[tab] || TAB.overview)(pr, c, u, q, pend);
    const head = `<div class="row wrap mb" style="gap:8px">${U.badge(pr.status)}<span class="badge">${esc(pr.code)}</span><span class="badge">${esc(pr.type)}</span>${pr.sample ? '<span class="sample-flag">Sample data</span>' : '<span class="badge gold">Real data · Kristurajapuram.xlsx</span>'}</div>`;
    return { title: pr.name, crumbs: `<a href="#/projects">Projects</a> / ${esc(pr.short)}`, html: head + tabs + body,
      actions: u.role === 'supervisor' ? `<a class="btn primary" href="#/site/report/new">${icon('file', 16)} Daily report</a>` : '' };
  });

  const TAB = {};
  TAB.overview = (pr, c, u) => {
    const done = Math.round(S.sum(pr.stages, (s) => s.pct) / pr.stages.length);
    const lastRep = S.db.reports.find((r) => r.projectId === pr.id);
    const perSft = pr.builtUp ? c.total / pr.builtUp : 0;
    return `<div class="grid g4 mb">
        <div class="card kpi"><div class="label">Budget (${S.fmtQty(pr.builtUp)} sft × ₹${pr.rate})</div><div class="value">${inr(pr.budget)}</div></div>
        <div class="card kpi accent"><div class="label">Spent</div><div class="value">${inr(c.total)}</div><div class="sub">${U.pct(c.pct)} used · ${inr(perSft)}/sft so far</div></div>
        <div class="card kpi"><div class="label">Balance</div><div class="value">${inr(c.balance)}</div><div class="sub">${U.budgetBadge(c.pct)}</div></div>
        <div class="card kpi"><div class="label">Progress</div><div class="value">${done}%</div><div class="sub">${pr.stages.filter((s) => s.pct === 100).length} of ${pr.stages.length} stages complete</div></div></div>
      <div class="grid g3">
        <div class="card span2"><div class="card-h"><h2>Budget by cost head</h2><a class="btn sm" href="#/projects/${pr.id}/budget">Details</a></div><div class="card-b">${U.bulletBars(S.db.costHeads.map((h) => ({ label: h.name, actual: c.heads[h.id], budget: pr.alloc[h.id] || 0, href: `#/projects/${pr.id}/budget` })))}</div></div>
        <div class="card"><div class="card-h"><h2>Project details</h2></div><div class="card-b"><dl class="kv">
          <dt>Client</dt><dd>${esc(pr.client || '—')}</dd><dt>Site</dt><dd>${esc(pr.address)}${pr.map ? ` <a href="${esc(pr.map)}" target="_blank" rel="noopener">${icon('pin', 12)} Map</a>` : ''}</dd>
          <dt>Built-up area</dt><dd>${S.fmtQty(pr.builtUp)} sq ft · ${pr.floors} floor(s) ${U.rBadge('Built-up area and floors')}</dd>
          <dt>Start</dt><dd>${U.date(pr.start)}</dd><dt>Planned finish</dt><dd>${U.date(pr.plannedEnd)}</dd>
          <dt>Project Manager</dt><dd>${esc((S.user(pr.pm) || {}).name || '—')}</dd><dt>Supervisor</dt><dd>${pr.supervisors.map((x) => esc((S.user(x) || {}).name)).join(', ')}</dd>
          <dt>Accounts</dt><dd>${esc((S.user(pr.accountsUser) || {}).name || '—')}</dd></dl></div></div>
      </div>
      <div class="grid g3 mt">
        ${pr.pendingWorks.length ? `<div class="card"><div class="card-h"><h2>Pending works</h2><span class="small muted">From MASTER sheet</span></div><div class="list">${pr.pendingWorks.map((w) => `<div class="li"><span class="ico gold">${icon('clock', 16)}</span><div class="t1 small">${esc(w)}</div></div>`).join('')}</div></div>` : ''}
        <div class="card"><div class="card-h"><h2>Stages</h2><a class="btn sm" href="#/projects/${pr.id}/stages">Timeline</a></div><div class="card-b stack-sm">${pr.stages.map((s) => `<div><div class="row between small"><span>${esc(s.name)}</span><span class="num">${s.pct}%</span></div><div class="meter" style="margin-top:3px"><i style="width:${s.pct}%;background:${s.pct === 100 ? 'var(--good)' : 'var(--brand)'}"></i></div></div>`).join('')}</div></div>
        <div class="card"><div class="card-h"><h2>Recent activity</h2></div>${App.activityList(App.recentActivity([pr.id], 6))}</div>
        ${lastRep ? `<div class="card"><div class="card-h"><h2>Latest site report</h2><a class="btn sm" href="#/projects/${pr.id}/reports">All</a></div><div class="card-b stack-sm"><div class="small muted">${U.date(lastRep.date)}</div><div>${esc(lastRep.work)}</div>${lastRep.issues ? `<div class="alert warn">${icon('alert')}<div>${esc(lastRep.issues)}</div></div>` : ''}<div class="photos">${lastRep.photos.map(U.photoThumb).join('')}</div></div></div>` : ''}
      </div>`;
  };

  TAB.budget = (pr, c, u) => {
    const revs = S.db.revisions.filter((r) => r.projectId === pr.id);
    const sa = pr.subAlloc || {};
    const sft = (v) => (pr.builtUp ? `${inr(v / pr.builtUp)}` : '—');
    const usedCell = (a, act) => {
      if (!a) return act ? '<td></td><td><span class="badge warn">' + icon('alert', 12) + 'Not allocated</span></td>' : '<td></td><td><span class="muted small">—</span></td>';
      const r = act / a;
      return `<td style="min-width:160px">${U.meter(r)}<div class="small muted" style="margin-top:3px">${U.pct(r)}</div></td><td>${U.budgetBadge(r)}</td>`;
    };
    const rows = S.db.costHeads.map((h) => {
      const a = pr.alloc[h.id] || 0, act = c.heads[h.id] || 0;
      const subs = h.subs.filter((s) => c.subs[s.id] || sa[s.id]).map((s) => {
        const sAl = sa[s.id] || 0, sAct = c.subs[s.id] || 0;
        return `<tr class="sub-row"><td style="padding-left:28px">${esc(s.name)}</td><td class="num ${sAl ? '' : 'muted'}">${sAl ? inr(sAl) : '—'}</td><td class="num">${inr(sAct)}</td><td class="num ${sAl ? '' : 'muted'}">${sAl ? inr(sAl - sAct) : '—'}</td><td class="num">${sft(sAct)}</td>${sAl ? usedCell(sAl, sAct) : '<td colspan="2"></td>'}</tr>`;
      }).join('');
      return `<tr><td><b>${esc(h.name)}</b></td><td class="num">${a ? inr(a) : '<span class="muted">0</span>'}</td><td class="num">${inr(act)}</td><td class="num">${a ? inr(a - act) : '—'}</td><td class="num">${sft(act)}</td>${usedCell(a, act)}</tr>${subs}`;
    }).join('');
    const unalloc = pr.budget - S.allocated(pr);
    const unallocRow = Math.abs(unalloc) >= 1 ? `<tr><td><i>Unallocated</i></td><td class="num" style="${unalloc < 0 ? 'color:var(--crit)' : ''}">${inr(unalloc)}</td><td colspan="5" class="small muted">${unalloc > 0 ? 'Part of the total budget not yet split to a head' : 'Head allocations exceed the total budget'}</td></tr>` : '';
    return `${pr.allocNote ? `<div class="alert gold mb">${icon('info')}<div><b>Illustrative split.</b> ${esc(pr.allocNote.replace(/^Illustrative split\.\s*/, ''))}</div></div>` : ''}
      <div class="grid g4 mb">
        <div class="card kpi"><div class="label">Built-up area</div><div class="value">${S.fmtQty(pr.builtUp)} sft</div></div>
        <div class="card kpi"><div class="label">Rate per sq ft</div><div class="value">${inr(pr.rate)}</div></div>
        <div class="card kpi accent"><div class="label">Budget (area × rate${pr.budget !== pr.builtUp * pr.rate ? ', revised' : ''})</div><div class="value">${inr(pr.budget)}</div></div>
        <div class="card kpi"><div class="label">Spent</div><div class="value">${inr(c.total)}</div><div class="sub">${U.pct(c.pct)} · ${U.budgetBadge(c.pct)}</div></div></div>
      <div class="card mb"><div class="card-h"><h2>Allocation by cost head</h2><span class="small muted">Sub-heads ${U.rBadge('Sub-heads under cost heads')}</span>
        ${S.can('budget.set', u) ? `<button class="btn sm" data-act="editBudget" data-id="${pr.id}">${icon('settings', 14)} Edit budget</button>` : ''}
        ${S.can('budget.propose', u) ? `<button class="btn sm gold" data-act="proposeRev" data-id="${pr.id}">${icon('layers', 14)} Propose revision</button>` : ''}</div>
        <div class="table-wrap"><table class="t"><thead><tr><th>Cost head</th><th class="num">Allocated</th><th class="num">Actual</th><th class="num">Balance</th><th class="num">Actual / sft</th><th>Used</th><th>Status</th></tr></thead><tbody>${rows}${unallocRow}</tbody>
        <tfoot><tr><td>Total</td><td class="num">${inr(pr.budget)}</td><td class="num">${inr(c.total)}</td><td class="num">${inr(c.balance)}</td><td class="num">${pr.builtUp ? inr(c.total / pr.builtUp) : '—'}</td><td>${U.pct(c.pct)}</td><td></td></tr></tfoot></table></div></div>
      <div class="alert info mb">${icon('bell')}<div>In-app alerts go to Admin, the PM and Accounts when a cost head crosses <b>80%</b> and <b>100%</b> of its allocation. Actual spend posts automatically from material receipts, labour, expenses and contractor bills to the head each one is mapped to. Cost heads and those mappings are set by Admin in <b>Users & masters › Masters</b>.</div></div>
      <div class="card"><div class="card-h"><h2>Revision history</h2></div>${U.table([
        { label: 'Date', html: (r) => U.date(r.date) }, { label: 'Head', html: (r) => esc(S.head(r.headId).name) },
        { label: 'From', num: true, html: (r) => inr(r.from) }, { label: 'To', num: true, html: (r) => inr(r.to) },
        { label: 'Reason', html: (r) => `<span class="small">${esc(r.reason)}</span>` }, { label: 'By', html: (r) => esc((S.user(r.by) || {}).name) },
        { label: 'Status', html: (r) => U.badge(r.status === 'approved' ? 'approved' : r.status === 'rejected' ? 'rejected' : 'pending') }], revs, { empty: 'No revisions yet' })}</div>`;
  };

  TAB.stages = (pr, c, u) => {
    const dates = pr.stages.flatMap((s) => [s.ps, s.pe, s.as, s.ae]).filter(Boolean).sort();
    const t0 = new Date(dates[0] || pr.start), t1 = new Date(dates[dates.length - 1] || pr.plannedEnd);
    const span = Math.max(1, t1 - t0);
    const x = (d) => `${(((new Date(d) - t0) / span) * 100).toFixed(2)}%`;
    const w = (a, b) => `${Math.max(0.8, ((new Date(b) - new Date(a)) / span) * 100).toFixed(2)}%`;
    const today = S.today();
    const canEdit = S.can('project.edit', u);
    return `<div class="card"><div class="card-h"><h2>Planned vs actual</h2><div class="legend"><span><i style="background:var(--brand-100)"></i>Planned</span><span><i style="background:var(--brand)"></i>Actual</span><span><i style="background:var(--warn)"></i>Finished late</span><span><i style="background:var(--gold);width:2px"></i>Today</span></div></div>
      <div class="card-b"><div class="gantt">${pr.stages.map((s, i) => {
        const late = s.ae && s.pe && s.ae > s.pe;
        const tip = `<b>${esc(s.name)}</b><br><span class=k>Planned</span> ${U.date(s.ps)} → ${U.date(s.pe)}<br><span class=k>Actual</span> ${U.date(s.as)} → ${s.ae ? U.date(s.ae) : 'in progress'}<br>${s.pct}% complete`;
        return `<div class="small strong">${esc(s.name)}</div>
          <div class="bar-wrap" data-tip="${esc(tip)}">${s.ps && s.pe ? `<i class="plan" style="left:${x(s.ps)};width:${w(s.ps, s.pe)}"></i>` : ''}${s.as ? `<i class="act ${late ? 'late' : ''}" style="left:${x(s.as)};width:${w(s.as, s.ae || (today < (s.pe || today) ? today : today))}"></i>` : ''}${today >= dates[0] && today <= dates[dates.length - 1] ? `<i class="today" style="left:${x(today)}"></i>` : ''}</div>
          <div class="pct">${canEdit ? `<input type="number" min="0" max="100" value="${s.pct}" class="num-in" style="height:30px;width:64px" data-stage="${i}" data-pid="${pr.id}" aria-label="${esc(s.name)} percent complete">` : `<span class="num">${s.pct}%</span>`}</div>`;
      }).join('')}</div>${canEdit ? '<p class="small muted mt">Change % complete and press Enter – actual start/finish dates fill in automatically.</p>' : ''}</div></div>
      ${canEdit ? stageManager(pr) : ''}`;
  };
  const stageManager = (pr) => {
    const n = pr.stages.length;
    const used = (i) => S.db.reports.filter((r) => r.projectId === pr.id && +r.stage === i).length;
    const btn = (act, i, ic, label, dis) => `<button class="btn sm ghost" data-act="${act}" data-pid="${pr.id}" data-idx="${i}" title="${label}" aria-label="${label}"${dis ? ' disabled' : ''}>${icon(ic, 14)}</button>`;
    const rows = pr.stages.map((s, i) => `<tr>
      <td class="num muted">${i + 1}</td><td><b>${esc(s.name)}</b></td>
      <td>${s.ps ? U.dateShort(s.ps) : '—'} → ${s.pe ? U.dateShort(s.pe) : '—'}</td>
      <td>${s.as ? U.dateShort(s.as) : '—'} → ${s.ae ? U.dateShort(s.ae) : '—'}</td>
      <td class="num">${s.pct}%</td><td class="num">${used(i) || '—'}</td>
      <td style="white-space:nowrap">${btn('stageUp', i, 'up', 'Move up', i === 0)}${btn('stageDown', i, 'down', 'Move down', i === n - 1)}${btn('stageEdit', i, 'edit', 'Edit stage')}${btn('stageRm', i, 'trash', used(i) ? 'Tagged on daily reports – cannot remove' : 'Remove stage', used(i) > 0 || n <= 1)}</td></tr>`).join('');
    return `<div class="card"><div class="card-h"><h2>Manage stages</h2><button class="btn sm primary" data-act="stageAdd" data-pid="${pr.id}">${icon('plus', 14)} Add stage</button></div>
      <div class="table-wrap"><table class="t"><thead><tr><th class="num">#</th><th>Stage</th><th>Planned</th><th>Actual</th><th class="num">Done</th><th class="num">Daily reports</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="small muted" style="padding:0 16px 14px">Each project keeps its own stage list. New projects start from the company default in <b>Users & masters › Masters</b>. A stage tagged on daily reports can be renamed or moved but not removed.</p></div>`;
  };
  const stageForm = (pr, idx) => {
    const s = idx == null ? { name: '', ps: '', pe: '', as: '', ae: '', pct: 0 } : pr.stages[idx];
    const d = (name, label, v) => `<div class="field"><label for="st-${name}">${label}</label><input id="st-${name}" type="date" name="${name}" value="${v || ''}"></div>`;
    U.modal(idx == null ? `Add stage – ${pr.short}` : `Edit stage – ${s.name}`, `<form data-form="stage" id="f-stage"><input type="hidden" name="pid" value="${pr.id}"><input type="hidden" name="idx" value="${idx == null ? '' : idx}"><div class="stack">
        <div class="field"><label class="req" for="st-name">Stage name</label><input id="st-name" name="name" required value="${esc(s.name)}" placeholder="e.g. Waterproofing"></div>
        ${idx == null ? `<div class="field"><label for="st-after">Position</label><select id="st-after" name="after"><option value="">At the end</option>${pr.stages.map((x, i) => `<option value="${i}">After ${esc(x.name)}</option>`).join('')}</select></div>` : ''}
        <div class="form-grid">${d('ps', 'Planned start', s.ps)}${d('pe', 'Planned finish', s.pe)}${d('as', 'Actual start', s.as)}${d('ae', 'Actual finish', s.ae)}</div>
        <div class="field"><label for="st-pct">% complete</label><input id="st-pct" type="number" class="num-in" name="pct" min="0" max="100" value="${s.pct}"></div></div></form>`,
    { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-stage">${idx == null ? 'Add stage' : 'Save'}</button>` });
  };
  Object.assign(App.acts, {
    stageAdd: (el) => stageForm(S.project(el.dataset.pid)),
    stageEdit: (el) => stageForm(S.project(el.dataset.pid), +el.dataset.idx),
    stageUp: (el) => { S.actions.moveProjectStage(el.dataset.pid, +el.dataset.idx, -1); App.refresh(); },
    stageDown: (el) => { S.actions.moveProjectStage(el.dataset.pid, +el.dataset.idx, 1); App.refresh(); },
    stageRm: (el) => {
      const pr = S.project(el.dataset.pid); const i = +el.dataset.idx;
      U.modal('Remove stage?', `<p>Remove <b>${esc(pr.stages[i].name)}</b> from ${esc(pr.short)}? Its dates and % complete are deleted.</p>`,
        { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn danger" data-act="stageRmDo" data-pid="${pr.id}" data-idx="${i}">${icon('trash', 16)} Remove</button>` });
    },
    stageRmDo: (el) => {
      const r = S.actions.removeProjectStage(el.dataset.pid, +el.dataset.idx);
      U.closeModal();
      if (r.error) U.toast(r.error); else { U.toast('Stage removed'); App.refresh(); }
    },
  });
  App.forms.stage = (v) => {
    const idx = v.idx;
    if (!v.name || !v.name.trim()) return U.toast('Enter a stage name');
    if (v.ps && v.pe && v.pe < v.ps) return U.toast('Planned finish is before planned start');
    if (v.as && v.ae && v.ae < v.as) return U.toast('Actual finish is before actual start');
    if (idx === '') S.actions.addProjectStage(v.pid, v); else S.actions.editProjectStage(v.pid, +idx, v);
    U.closeModal(); U.toast(idx === '' ? 'Stage added' : 'Stage saved'); App.refresh();
  };
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-stage]');
    if (!el) return;
    S.actions.updateStage(el.dataset.pid, +el.dataset.stage, el.value); U.toast('Stage updated'); App.refresh();
  });

  TAB.stock = (pr) => {
    const st = S.stock(pr.id);
    return `<div class="row mb"><span class="grow"></span><a class="btn" href="#/materials/stock?project=${pr.id}">Open in Materials ${icon('arrow', 14)}</a></div><div class="card">${U.table([
      { label: 'Material', html: (s) => esc(s.material.name) }, { label: 'Received', num: true, html: (s) => S.fmtQty(s.inQty) },
      { label: 'Used / moved', num: true, html: (s) => S.fmtQty(s.consumed + s.tOut) }, { label: 'In stock', num: true, html: (s) => `<b>${S.fmtQty(s.qty)}</b> ${s.material.unit}` },
      { label: 'Value', num: true, html: (s) => inr(s.value) }], st, { empty: 'No stock' })}</div>`;
  };
  TAB.reports = (pr) => App.reportList(S.db.reports.filter((r) => r.projectId === pr.id));
  TAB.documents = (pr, c, u) => {
    const docs = S.db.documents.filter((d) => d.projectId === pr.id);
    return `<div class="card"><div class="card-h"><h2>Documents ${U.rBadge('Project document uploads')}</h2>${S.can('project.edit', u) ? `<label class="btn sm primary">${icon('plus', 14)} Upload<input type="file" hidden data-doc-upload="${pr.id}"></label>` : ''}</div>
      ${U.table([{ label: 'Name', html: (d) => `${icon('file', 14)} ${esc(d.name)}` }, { label: 'Type', html: (d) => `<span class="badge">${esc(d.type)}</span>` },
        { label: 'Uploaded', html: (d) => U.date(d.date) }, { label: 'Size', num: true, key: 'size' }], docs, { empty: 'No documents yet' })}</div>`;
  };
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-doc-upload]');
    if (!el || !el.files[0]) return;
    const f = el.files[0];
    S.db.documents.push({ projectId: el.dataset.docUpload, name: f.name, type: /\.(dwg|dxf)$/i.test(f.name) ? 'Drawing' : 'Document', date: S.today(), size: `${(f.size / 1048576).toFixed(1)} MB` });
    S.save(); U.toast('Document uploaded'); App.refresh();
  });
  TAB.transactions = (pr, c, u, q) => {
    const kind = q.kind || '';
    const lines = S.costLines(pr.id).filter((l) => !kind || l.kind === kind).sort((a, b) => (a.date < b.date ? 1 : -1));
    const kinds = ['Material', 'Labour', 'Expense', 'Contract bill', 'Transfer in', 'Transfer out'];
    const link = (l) => (l.ref.startsWith('GRN') ? `#/materials/grn/${l.ref}` : l.ref.startsWith('LAB') ? `#/labour/${l.ref}` : l.ref.startsWith('EXP') ? `#/expenses/${l.ref}` : l.vendorId ? `#/vendors/${l.vendorId}` : '#/materials/transfers');
    return `<div class="filters"><div class="field"><label>Type</label><select data-filter="kind"><option value="">All</option>${U.opts(kinds, kind)}</select></div><div class="field grow"><label>Search</label><input data-search="#tx-t tbody tr" placeholder="Description, vendor…"></div></div>
      <div class="card" id="tx-t">${U.table([
        { label: 'Date', html: (l) => U.date(l.date) }, { label: 'Type', html: (l) => `<span class="badge">${esc(l.kind)}</span>` },
        { label: 'Description', html: (l) => `<div class="small">${esc(l.desc)}</div><div class="secondary-text">${l.vendorId ? esc(S.vendor(l.vendorId).name) : ''}</div>` },
        { label: 'Cost head', html: (l) => `<span class="small">${esc(S.subHead(l.sub).head.name)} › ${esc(S.subHead(l.sub).sub.name)}</span>` },
        { label: 'Amount', num: true, html: (l) => inr(l.amount) }], lines, { href: link, max: 680, foot: ['Total', '', `${lines.length} entries`, '', inr(S.sum(lines, (l) => l.amount))] })}</div>`;
  };

  // ------------------------------------------------------------ budget modals
  App.acts.editBudget = (el) => {
    const pr = S.project(el.dataset.id);
    const revised = pr.budget !== Math.round(pr.builtUp * pr.rate);
    U.modal(`Budget – ${pr.short}`, `<form data-form="budget" id="f-bud"><input type="hidden" name="id" value="${pr.id}"><div class="stack">
        <div class="form-grid">
          <div class="field"><label>Built-up area (sft)</label><input name="builtUp" type="number" class="num-in" value="${pr.builtUp}" data-b></div>
          <div class="field"><label>Rate per sft (₹)</label><input name="rate" type="number" class="num-in" value="${pr.rate}" data-b></div>
          <div class="field full"><label>Total budget (₹)</label><div class="input-pre"><span>₹</span><input name="budget" type="number" class="num-in" value="${pr.budget}" data-total></div>
            <span class="hint">Area × rate = <b id="bud-calc">${inr(pr.builtUp * pr.rate)}</b>${revised ? ' · current total includes approved revisions' : ''}. Changing area or rate resets the total to area × rate.</span></div>
        </div>
        ${App.allocEditor(pr.alloc, pr.subAlloc || {}, { mode: 'amt' })}
      </div></form>`,
    { wide: true, footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-bud">Save budget</button>`,
      onMount: (ov) => {
        const f = ov.querySelector('form');
        App.bindAllocEditor(ov, () => +f.budget.value || 0);
        f.querySelectorAll('[data-b]').forEach((x) => x.addEventListener('input', () => {
          const t = Math.round((+f.builtUp.value || 0) * (+f.rate.value || 0));
          ov.querySelector('#bud-calc').textContent = inr(t); f.budget.value = t; App._allocRefresh();
        }));
        f.budget.addEventListener('input', () => App._allocRefresh());
      } });
  };
  App.forms.budget = (v, form) => {
    const { alloc, subAlloc } = App.readAlloc(form);
    if (S.sum(Object.values(alloc)) > +v.budget + 1) { U.toast('Head allocations are more than the total budget'); return; }
    const over = S.db.costHeads.find((h) => S.sum(h.subs, (s) => subAlloc[s.id] || 0) > (alloc[h.id] || 0) + 1);
    if (over) { U.toast(`${over.name}: sub-head allocations are more than the head`); return; }
    S.actions.setAllocation(v.id, { alloc, subAlloc, rate: v.rate, builtUp: v.builtUp, budget: v.budget }); U.closeModal(); U.toast('Budget saved'); App.refresh();
  };
  App.acts.proposeRev = (el) => {
    const pr = S.project(el.dataset.id); const c = S.projectCost(pr.id);
    U.modal(`Propose budget revision – ${pr.short}`, `<form data-form="revision" id="f-rev"><input type="hidden" name="projectId" value="${pr.id}"><div class="stack">
        <div class="field"><label class="req">Cost head</label><select name="headId">${S.db.costHeads.map((h) => `<option value="${h.id}">${esc(h.name)} – allocated ${inr(pr.alloc[h.id])}, spent ${inr(c.heads[h.id])}</option>`).join('')}</select></div>
        <div class="field"><label class="req">New allocation</label><div class="input-pre"><span>₹</span><input name="to" type="number" class="num-in" required></div></div>
        <div class="field"><label class="req">Reason</label><textarea name="reason" required></textarea></div>
        <div class="alert info">${icon('info')}<div>Admin approves the revision. The full history is kept.</div></div></div></form>`,
    { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn gold" type="submit" form="f-rev">Send to Admin</button>` });
  };
  App.forms.revision = (v) => { S.actions.proposeRevision(v); U.closeModal(); U.toast('Revision sent to Admin'); App.refresh(); };
})();
