/* Supervisor site screens + all data-entry forms (GRN, labour, expense, consumption, transfer, daily report) */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, App = window.App, { esc, icon, inr } = U;

  // current site for the supervisor
  App.site = (u) => {
    const vis = S.visibleProjects(u);
    let id = sessionStorage.getItem('mgp-site');
    if (!vis.some((p) => p.id === id)) id = vis[0] && vis[0].id;
    return id;
  };
  App.acts.pickSite = () => {};
  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-site-select]')) { sessionStorage.setItem('mgp-site', e.target.value); App.refresh(); }
  });

  const projOpts = (u, sel) => U.opts(S.visibleProjects(u).filter((p) => p.status !== 'Completed'), sel, 'id', (p) => `${p.short}${p.sample ? ' (sample)' : ''}`);
  const vendorOpts = (types, sel) => {
    const list = S.db.vendors.filter((v) => !types || types.includes(v.type)).sort((a, b) => a.name.localeCompare(b.name));
    return `<option value="">Select…</option>` + U.opts(list, sel, 'id', 'name');
  };
  const materialOpts = (sel, filter) => {
    const cats = [...new Set(S.db.materials.map((m) => m.cat))];
    return `<option value="">Select material…</option>` + cats.map((c) => {
      const ms = S.db.materials.filter((m) => m.cat === c && (!filter || filter(m)));
      return ms.length ? `<optgroup label="${esc(c)}">${ms.map((m) => `<option value="${m.id}" data-unit="${m.unit}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</optgroup>` : '';
    }).join('');
  };
  const subOpts = App.subOpts = (sel) => S.db.costHeads.map((h) => `<optgroup label="${esc(h.name)}">${h.subs.map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</optgroup>`).join('');
  const backTo = (u) => (u.role === 'supervisor' ? '#/site' : '#/dashboard');

  // ------------------------------------------------------------ site home
  const TILES = [
    ['#/site/grn/new', 'box', 'Material received', 'Bill + photo, price optional', 'gold'],
    ['#/site/labour/new', 'hardhat', 'Labour', 'Daily / weekly headcount'],
    ['#/site/expense/new', 'receipt', 'Site expense', 'Rent, transport, tea…'],
    ['#/site/report/new', 'file', 'Daily report', 'Work done, issues, photos'],
    ['#/site/consume/new', 'layers', 'Material used', 'Reduce site stock'],
    ['#/site/transfer/new', 'swap', 'Transfer request', 'Send material to another site'],
  ];
  const tiles = () => `<div class="tiles">${TILES.map(([h, ic, b, s, c]) => `<a class="tile ${c || ''}" href="${h}"><span class="ico">${icon(ic, 22)}</span><b>${b}</b><span>${s}</span></a>`).join('')}</div>`;

  App.route('site', (p, q, u) => {
    if (u.role !== 'supervisor') return { redirect: '#/dashboard' };
    const pid = App.site(u); const pr = S.project(pid);
    const qq = S.queues(u);
    const st = S.stock(pid).filter((s) => s.material.unit !== 'lot' && s.qty > 0).slice(0, 6);
    const petty = pid === 'P1' ? S.accountLedger('A4').balance : null;
    const lastRep = S.db.reports.find((r) => r.projectId === pid);
    const stage = pr.stages.find((s) => s.pct < 100) || pr.stages[pr.stages.length - 1];
    const html = `
      <div class="site-banner mb"><div class="grow stack-sm">
        <span class="k">Working on site</span>
        <select data-site-select aria-label="Site">${projOpts(u, pid)}</select>
        <span class="k">Current stage: <b style="color:#fff">${esc(stage.name)}</b> · ${stage.pct}%</span></div>
        ${petty != null ? `<div style="text-align:right"><div class="k">Petty cash ${U.rBadge('Site petty cash for supervisors')}</div><div class="v">${inr(petty)}</div></div>` : ''}
      </div>
      <h2 class="mb">What happened at site?</h2>
      ${tiles()}
      <div class="grid g2 mt">
        <div class="card"><div class="card-h"><h2>Waiting on the office</h2><a class="btn sm" href="#/site/entries">All my entries</a></div>
          ${qq.mine.length ? `<div class="list">${qq.mine.slice(0, 6).map(App.mineItem).join('')}</div>` : `<div class="empty">${icon('checkCircle', 26)}<div>Nothing pending – all your entries are processed</div></div>`}</div>
        <div class="card"><div class="card-h"><h2>Site stock</h2><a class="btn sm" href="#/materials/stock">Full stock</a></div>
          ${U.table([{ label: 'Material', html: (s) => esc(s.material.name) }, { label: 'In stock', num: true, html: (s) => `<b>${S.fmtQty(s.qty)}</b> ${s.material.unit}` }], st, { empty: 'No stock recorded' })}</div>
      </div>
      ${lastRep ? `<div class="card mt"><div class="card-h"><h2>Last daily report · ${U.date(lastRep.date)}</h2><a class="btn sm" href="#/site/reports">All reports</a></div><div class="card-b stack-sm"><div>${esc(lastRep.work)}</div>${lastRep.issues ? `<div class="alert warn">${icon('alert')}<div>${esc(lastRep.issues)}</div></div>` : ''}<div class="photos">${lastRep.photos.map(U.photoThumb).join('')}</div></div></div>` : ''}`;
    return { title: `Hello, ${u.name}`, crumbs: `${esc(pr.name)} · ${U.date(S.today())}`, html };
  });

  App.mineItem = ({ kind, x }) => {
    const M = {
      grn: () => [`#/materials/grn/${x.id}`, 'box', `${S.vendor(x.vendorId).name}`, x.lines.map((l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit} ${S.material(l.materialId).name}`).join(', ')],
      expense: () => [`#/expenses/${x.id}`, 'receipt', x.desc, inr(x.amount)],
      labour: () => [`#/labour/${x.id}`, 'hardhat', `Labour · ${S.vendor(x.contractorId).name}`, inr(x.amount)],
      transfer: () => ['#/materials/transfers', 'swap', `Transfer to ${S.project(x.to).short}`, `${S.fmtQty(x.qty)} ${S.material(x.materialId).unit} ${S.material(x.materialId).name}`],
    }[kind]();
    return `<a class="li" href="${M[0]}"><span class="ico ${x.status === 'rejected' ? 'crit' : 'gold'}">${icon(M[1], 16)}</span><div class="grow"><div class="t1 small">${esc(M[2])}</div><div class="t2">${esc(M[3])} · ${U.dateShort(x.date)}</div></div>${U.badge(x.status)}</a>`;
  };

  App.route('site/new', (p, q, u) => ({ title: 'New entry', crumbs: 'Choose what to record', html: tiles() }));

  App.route('site/entries', (p, q, u) => {
    const mine = [
      ...S.db.grns.filter((g) => g.by === u.id && !g.hist).map((x) => ({ kind: 'grn', x })),
      ...S.db.expenses.filter((e) => e.by === u.id && !e.hist).map((x) => ({ kind: 'expense', x })),
      ...S.db.labour.filter((l) => l.by === u.id && !l.hist).map((x) => ({ kind: 'labour', x })),
      ...S.db.transfers.filter((t) => t.by === u.id).map((x) => ({ kind: 'transfer', x })),
    ].sort((a, b) => (a.x.date < b.x.date ? 1 : -1));
    const open = mine.filter((m) => ['cost_pending', 'submitted', 'pm_approved', 'requested', 'rejected'].includes(m.x.status));
    const done = mine.filter((m) => !open.includes(m));
    return { title: 'My entries', crumbs: 'Track what you sent to the office',
      html: `<div class="card mb"><div class="card-h"><h2>In progress</h2><span class="badge gold">${open.length}</span></div>${open.length ? `<div class="list">${open.map(App.mineItem).join('')}</div>` : `<div class="empty">${icon('checkCircle', 26)}<div>Nothing pending</div></div>`}</div>
        <div class="card"><div class="card-h"><h2>Processed</h2></div>${done.length ? `<div class="list">${done.map(App.mineItem).join('')}</div>` : '<div class="empty">Your approved and posted entries appear here.</div>'}</div>` };
  });

  App.route('site/reports', (p, q, u) => {
    const pid = q.project || App.site(u);
    const list = S.db.reports.filter((r) => r.projectId === pid);
    return { title: 'Daily site reports', crumbs: esc(S.project(pid).name), actions: `<a class="btn primary" href="#/site/report/new">${icon('plus', 16)} New report</a>`,
      html: `<div class="row mb"><select data-site-select style="max-width:320px" aria-label="Site">${projOpts(u, pid)}</select></div>` + App.reportList(list) };
  });
  App.reportList = (list) => (list.length ? `<div class="stack">${list.map((r) => {
    const pr = S.project(r.projectId);
    return `<div class="card"><div class="card-b stack-sm"><div class="row wrap"><b>${U.date(r.date)}</b><span class="badge brand">${esc((pr.stages[r.stage] || {}).name || '—')}</span><span class="small muted">by ${esc((S.user(r.by) || {}).name || '')}</span></div>
      <div>${esc(r.work)}</div><div class="small muted">${icon('hardhat', 12)} ${esc(r.labour || '—')}</div>
      ${r.issues ? `<div class="alert warn">${icon('alert')}<div><b>Issue / delay:</b> ${esc(r.issues)}</div></div>` : ''}
      <div class="photos">${(r.photos || []).map(U.photoThumb).join('')}</div></div></div>`;
  }).join('')}</div>` : `<div class="card"><div class="empty">No daily reports yet</div></div>`);

  // ------------------------------------------------------------ GRN form
  function grnLine(i) {
    return `<div class="line" data-line>
      <div class="field f-mat"><label class="req">Material</label><select name="mat[]" required data-mat>${materialOpts()}</select></div>
      <div class="field"><label class="req">Quantity</label><input name="qty[]" type="number" step="any" min="0" inputmode="decimal" class="num-in" required data-qty></div>
      <div class="field"><label>Unit</label><div class="unit" data-unit>—</div></div>
      <div class="field" data-costwrap><label>Unit cost (₹)</label><input name="rate[]" type="number" step="any" min="0" inputmode="decimal" class="num-in" data-rate placeholder="Optional"></div>
      <button type="button" class="icon-btn" data-act="rmLine" aria-label="Remove line" ${i === 0 ? 'style="visibility:hidden"' : ''}>${icon('x', 16)}</button>
    </div>`;
  }
  function grnForm(u) {
    const pid = App.site(u);
    return {
      title: 'Material received', crumbs: `<a href="${backTo(u)}">${u.role === 'supervisor' ? 'Site home' : 'Dashboard'}</a> / New material receipt (GRN)`,
      html: `<form data-form="grn" class="card" style="max-width:860px"><div class="card-b stack">
        <div class="form-grid">
          <div class="field"><label class="req">Project / site</label><select name="projectId" required>${projOpts(u, pid)}</select></div>
          <div class="field"><label class="req">Vendor</label><select name="vendorId" required>${vendorOpts(['Material Supplier'])}</select><span class="hint">Supplier not listed? ${S.can('vendor.add', u) ? '<a href="#/vendors/new">Add vendor</a>' : 'Ask your PM to add them.'}</span></div>
          <div class="field"><label>Vendor bill / invoice no.</label><input name="billNo" placeholder="e.g. KCP/2311"></div>
          <div class="field"><label class="req">Bill date</label><input type="date" name="billDate" value="${S.today()}" required></div>
        </div>
        <label class="toggle-cost"><input type="checkbox" name="nocost" data-nocost ${u.role === 'supervisor' ? 'checked' : ''}> I don't know the price – send to Cost Pending for the PM / Accounts to fill</label>
        <div><div class="row between mb"><h3>Materials received</h3><button type="button" class="btn sm" data-act="addLine">${icon('plus', 14)} Add material</button></div>
          <div class="lines" id="grn-lines">${grnLine(0)}</div></div>
        <div class="total-bar hidden" id="grn-total"><span>Total</span><span class="amt">₹0</span></div>
        <div class="form-grid">
          <div class="field"><label>Photo of vendor bill</label>${U.photoPicker('ph-bill', 'Bill photo')}</div>
          <div class="field"><label>Photo of material at site</label>${U.photoPicker('ph-mat', 'Material photo')}</div>
          <div class="field full"><label>Note</label><input name="note" placeholder="e.g. 50 bags for toilet sunken filling"></div>
        </div>
        <div class="alert info">${icon('info')}<div>Photos are compressed automatically for mobile data. Nothing posts to stock, budget or vendor dues until the receipt is costed and confirmed.</div></div>
        <div class="form-actions"><a class="btn" href="${backTo(u)}">Cancel</a><button class="btn primary lg" type="submit">${icon('check', 16)} Submit receipt</button></div>
      </div></form>`,
      mount: (root) => {
        const lines = root.querySelector('#grn-lines');
        const sync = () => {
          const noCost = root.querySelector('[data-nocost]').checked;
          let tot = 0, all = true;
          lines.querySelectorAll('[data-line]').forEach((ln) => {
            const sel = ln.querySelector('[data-mat]'); const opt = sel.selectedOptions[0];
            ln.querySelector('[data-unit]').textContent = opt && opt.dataset.unit ? opt.dataset.unit : '—';
            const r = ln.querySelector('[data-rate]'); r.disabled = noCost; ln.querySelector('[data-costwrap]').style.opacity = noCost ? 0.4 : 1;
            const q = +ln.querySelector('[data-qty]').value; const rv = r.value;
            if (rv === '') all = false; else tot += q * +rv;
          });
          const bar = root.querySelector('#grn-total');
          bar.classList.toggle('hidden', noCost || !all);
          bar.querySelector('.amt').textContent = inr(tot);
        };
        root.addEventListener('input', sync); root.addEventListener('change', sync);
        App.acts.addLine = () => { lines.insertAdjacentHTML('beforeend', grnLine(1)); sync(); };
        App.acts.rmLine = (el) => { el.closest('[data-line]').remove(); sync(); };
        sync();
      },
    };
  }
  App.route('site/grn/new', (p, q, u) => grnForm(u));
  App.route('materials/grn/new', (p, q, u) => grnForm(u));
  App.forms.grn = (v) => {
    const noCost = !!v.nocost;
    const lines = v.mat.map((m, i) => ({ materialId: m, qty: +v.qty[i], rate: noCost ? null : (v.rate && v.rate[i] !== '' && v.rate[i] != null ? +v.rate[i] : null) })).filter((l) => l.materialId && l.qty > 0);
    if (!lines.length) { U.toast('Add at least one material with quantity'); return; }
    const g = S.actions.createGRN({ projectId: v.projectId, vendorId: v.vendorId, billNo: v.billNo, billDate: v.billDate, date: S.today(), lines, note: v.note,
      photos: [...U.photosOf('ph-bill'), ...U.photosOf('ph-mat')] });
    U.toast(g.status === 'cost_pending' ? 'Receipt saved – sent to Cost Pending' : g.status === 'submitted' ? 'Receipt submitted for confirmation' : 'Receipt posted');
    App.go(`#/materials/grn/${g.id}`);
  };

  // ------------------------------------------------------------ GRN detail (fill cost / confirm)
  App.route('materials/grn/:id', (p, q, u) => {
    const g = S.db.grns.find((x) => x.id === p.id);
    if (!g) return null;
    const pr = S.project(g.projectId), v = S.vendor(g.vendorId);
    const amt = S.grnAmount(g);
    const canCost = g.status === 'cost_pending' && S.can('grn.cost', u) && S.canSeeProject(g.projectId, u);
    const canConfirm = g.status === 'submitted' && S.can('grn.confirm', u);
    const steps = [['Received at site', `${(S.user(g.by) || {}).name || 'Supervisor'} · ${U.date(g.date)}`, true],
      ['Cost filled', g.status === 'cost_pending' ? 'Waiting for PM / Accounts' : (g.costedBy ? `${(S.user(g.costedBy) || {}).name}` : 'Entered at site'), g.status !== 'cost_pending'],
      ['Posted', g.status === 'confirmed' ? 'Stock, budget & vendor dues updated' : 'Not yet posted', g.status === 'confirmed']];
    const flow = `<div class="flow card mb">${steps.map(([b, s, done], i) => `<div class="step ${done ? 'done' : (i === steps.findIndex((x) => !x[2]) ? 'now' : '')}"><b>${done ? '✓ ' : ''}${b}</b><span>${esc(s)}</span></div>`).join('')}</div>`;

    let costForm = '';
    if (canCost) {
      costForm = `<form data-form="grnCost" class="card mb" style="border-color:var(--gold)"><input type="hidden" name="id" value="${g.id}">
        <div class="card-h" style="background:var(--gold-50)"><h2>Fill cost & confirm</h2><span class="badge gold">${icon('clock', 12)} Cost pending</span></div>
        <div class="card-b stack">
          ${U.table([
            { label: 'Material', html: (l) => esc(S.material(l.materialId).name) },
            { label: 'Qty', num: true, html: (l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit}` },
            { label: 'Last rate paid', num: true, html: (l) => { const last = lastRate(l.materialId, g.id); return last ? `<a href="#" data-act="useRate" data-rate="${last}" data-i="${g.lines.indexOf(l)}" data-tip="Use this rate">${inr(last)}</a>` : '—'; } },
            { label: 'Unit cost (₹)', html: (l, i) => `<input name="rates[]" type="number" step="any" min="0" class="num-in" required data-cost-rate data-qty="${l.qty}" style="max-width:140px;margin-left:auto">` },
          ], g.lines)}
          <div class="form-grid">
            <div class="field"><label>Taxes (GST) ₹</label><input name="tax" type="number" step="any" min="0" class="num-in" value="0" data-cost-x></div>
            <div class="field"><label>Transport / unloading ₹</label><input name="transport" type="number" step="any" min="0" class="num-in" value="0" data-cost-x></div>
          </div>
          <div class="total-bar"><span>Bill total</span><span class="amt" id="cost-total">₹0</span></div>
          <div class="small muted">On confirm: stock +${g.lines.map((l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit}`).join(', ')} at ${esc(pr.short)} · Material cost head · ${esc(v.name)} payable.</div>
          <div class="form-actions"><button class="btn gold lg" type="submit">${icon('check', 16)} Save cost & confirm</button></div>
        </div></form>`;
    }
    const html = `${flow}${costForm}
      <div class="grid g3">
        <div class="card span2"><div class="card-h"><h2>Materials</h2>${U.badge(g.status)}</div>${U.table([
          { label: 'Material', html: (l) => `<div class="primary-text">${esc(S.material(l.materialId).name)}</div><div class="secondary-text">${esc(S.material(l.materialId).cat)}</div>` },
          { label: 'Qty', num: true, html: (l) => `${S.fmtQty(l.qty)} ${S.material(l.materialId).unit}` },
          { label: 'Unit cost', num: true, html: (l) => (l.rate == null ? '<span class="badge gold">Pending</span>' : inr(l.rate)) },
          { label: 'Amount', num: true, html: (l) => (l.rate == null ? '—' : inr(l.qty * l.rate)) }], g.lines,
          { foot: ['Total' + (g.tax || g.transport ? ` (incl. tax ${inr(g.tax)}, transport ${inr(g.transport)})` : ''), '', '', amt == null ? '—' : inr(amt)] })}
          ${canConfirm ? `<div class="card-b row" style="justify-content:flex-end"><button class="btn danger" data-act="grnReject" data-id="${g.id}">${icon('x', 16)} Reject</button><button class="btn good" data-act="grnConfirm" data-id="${g.id}">${icon('check', 16)} Confirm & post</button></div>` : ''}
        </div>
        <div class="card"><div class="card-h"><h2>Details</h2></div><div class="card-b"><dl class="kv">
          <dt>Receipt no.</dt><dd class="mono">${esc(g.id)}</dd><dt>Project</dt><dd><a href="#/projects/${pr.id}">${esc(pr.short)}</a></dd>
          <dt>Vendor</dt><dd><a href="#/vendors/${v.id}">${esc(v.name)}</a></dd><dt>Bill no.</dt><dd>${esc(g.billNo || '—')}</dd>
          <dt>Bill date</dt><dd>${U.date(g.billDate)}</dd><dt>Received</dt><dd>${U.date(g.date)}</dd>
          <dt>Entered by</dt><dd>${esc((S.user(g.by) || {}).name || '—')}</dd><dt>Note</dt><dd>${esc(g.note || '—')}</dd>
          ${g.src ? `<dt>Source</dt><dd class="src">Kristurajapuram.xlsx · ${esc(g.src)}</dd>` : ''}
        </dl></div></div>
      </div>
      <div class="card mt"><div class="card-h"><h2>Bill & site photos</h2></div><div class="card-b">${g.photos.length ? `<div class="photos">${g.photos.map(U.photoThumb).join('')}</div>` : '<span class="muted">No photos attached</span>'}</div></div>
      ${g.reason ? `<div class="alert crit mt">${icon('x')}<div>Rejected: ${esc(g.reason)}</div></div>` : ''}`;
    return { title: `Material receipt ${g.id}`, crumbs: `<a href="#/materials">Materials</a> / ${esc(pr.short)} / ${esc(v.name)}`, html,
      mount: (root) => {
        const f = root.querySelector('[data-form=grnCost]'); if (!f) return;
        const calc = () => {
          let t = 0; f.querySelectorAll('[data-cost-rate]').forEach((r) => { t += (+r.value || 0) * +r.dataset.qty; });
          f.querySelectorAll('[data-cost-x]').forEach((x) => { t += +x.value || 0; });
          root.querySelector('#cost-total').textContent = inr(t);
        };
        f.addEventListener('input', calc);
        App.acts.useRate = (el) => { f.querySelectorAll('[data-cost-rate]')[+el.dataset.i].value = el.dataset.rate; calc(); };
      } };
  });
  function lastRate(mid, exclude) {
    const self = S.db.grns.find((x) => x.id === exclude);
    const list = S.db.grns.filter((x) => x.id !== exclude && x.status === 'confirmed' && x.lines.some((l) => l.materialId === mid)).sort((a, b) => (a.date < b.date ? 1 : -1));
    const g = list.find((x) => self && x.projectId === self.projectId) || list[0];
    return g ? Math.round(g.lines.find((l) => l.materialId === mid).rate * 100) / 100 : null;
  }
  App.forms.grnCost = (v) => {
    S.actions.costGRN(v.id, { rates: v.rates, tax: v.tax, transport: v.transport });
    U.toast('Cost saved – stock, budget and vendor dues updated');
    App.refresh();
  };
  App.acts.grnReject = (el) => U.askReason('Reject receipt', (r) => { S.actions.rejectGRN(el.dataset.id, r); U.toast('Receipt rejected'); App.refresh(); });

  // ------------------------------------------------------------ labour form
  function labLine(u, i) {
    return `<div class="lab-line" data-line>
      <div class="field f-cat"><label class="req">Category</label><select name="cat[]" data-cat>${U.opts(S.db.labourCats, '', 'id', (c) => `${c.name} · ₹${c.rateM}${c.rateF !== c.rateM ? ' / ₹' + c.rateF : ''}`)}</select></div>
      <div class="field"><label>Male</label><input name="male[]" type="number" min="0" value="0" inputmode="numeric" class="num-in" data-m></div>
      <div class="field"><label>Female</label><input name="female[]" type="number" min="0" value="0" inputmode="numeric" class="num-in" data-f></div>
      <div class="field"><label>Shift ${U.rBadge('Full-day / half-day shift')}</label><select name="shift[]" data-s><option>Full day</option><option>Half day</option></select></div>
      <div class="field"><label>Amount</label><div class="unit strong" data-amt>₹0</div></div>
      <button type="button" class="icon-btn" data-act="rmLabLine" aria-label="Remove" ${i === 0 ? 'style="visibility:hidden"' : ''}>${icon('x', 16)}</button></div>`;
  }
  function labourForm(u) {
    const pid = App.site(u);
    return { title: 'Labour entry', crumbs: `<a href="${backTo(u)}">Back</a> / Record labour`,
      html: `<form data-form="labour" class="card" style="max-width:900px"><div class="card-b stack">
        <div class="form-grid">
          <div class="field"><label class="req">Project / site</label><select name="projectId">${projOpts(u, pid)}</select></div>
          <div class="field"><label class="req">Labour contractor (mestri) ${U.rBadge('Tag entries to a labour contractor; wages build their payable for weekly settlement')}</label><select name="contractorId" required>${vendorOpts(['Labour Contractor'], (S.db.vendors.find((v) => v.name === 'Nagaraju Mastry') || {}).id)}</select></div>
          <div class="field"><label class="req">Entry for</label><div class="seg"><label><input type="radio" name="period" value="day"><span>One day</span></label><label><input type="radio" name="period" value="week" checked><span>Whole week</span></label></div></div>
          <div class="field"><label class="req">Date / week ending</label><input type="date" name="date" value="${S.today()}" required></div>
        </div>
        <div class="alert info">${icon('info')}<div>For a week, enter <b>worker-days</b>, e.g. 4 masons × 3 days = 12. That's the same as your sheet's "Nagaraju 19 and 17". Rates come from the wage master.</div></div>
        <div><div class="row between mb"><h3>Headcount</h3><button type="button" class="btn sm" data-act="addLabLine">${icon('plus', 14)} Add category</button></div><div class="lines" id="lab-lines">${labLine(u, 0)}${labLine(u, 1)}</div></div>
        <div class="form-grid">
          <div class="field"><label>Overtime / extra amount ₹ ${U.rBadge('Overtime / extra amount per entry')}</label><input name="extra" type="number" min="0" value="0" class="num-in" data-extra></div>
          <div class="field"><label>Extra for</label><input name="extraNote" placeholder="e.g. Lifting tiles to 2nd floor"></div>
          <div class="field full"><label>Note</label><input name="note" placeholder="e.g. Weekly – Nagaraju 12 and 16"></div>
        </div>
        <div class="total-bar"><span>Labour cost</span><span class="amt" id="lab-total">₹0</span></div>
        <div class="form-actions"><a class="btn" href="${backTo(u)}">Cancel</a><button class="btn primary lg" type="submit">${icon('check', 16)} ${u.role === 'supervisor' ? 'Submit for approval' : 'Save & approve'}</button></div>
      </div></form>`,
      mount: (root) => {
        const box = root.querySelector('#lab-lines');
        const sel = box.querySelectorAll('[data-cat]'); if (sel[1]) sel[1].value = 'LC-HLP';
        const calc = () => {
          let t = 0;
          box.querySelectorAll('[data-line]').forEach((ln) => {
            const c = S.labourCat(ln.querySelector('[data-cat]').value);
            const a = S.lineAmount({ male: +ln.querySelector('[data-m]').value || 0, female: +ln.querySelector('[data-f]').value || 0, shift: ln.querySelector('[data-s]').value, rateM: c.rateM, rateF: c.rateF });
            ln.querySelector('[data-amt]').textContent = inr(a); t += a;
          });
          t += +root.querySelector('[data-extra]').value || 0;
          root.querySelector('#lab-total').textContent = inr(t);
        };
        root.addEventListener('input', calc); root.addEventListener('change', calc);
        App.acts.addLabLine = () => { box.insertAdjacentHTML('beforeend', labLine(u, 1)); calc(); };
        App.acts.rmLabLine = (el) => { el.closest('[data-line]').remove(); calc(); };
        calc();
      } };
  }
  App.route('site/labour/new', (p, q, u) => labourForm(u));
  App.route('labour/new', (p, q, u) => labourForm(u));
  App.forms.labour = (v) => {
    const lines = v.cat.map((c, i) => { const lc = S.labourCat(c); return { catId: c, male: +v.male[i] || 0, female: +v.female[i] || 0, shift: v.shift[i], rateM: lc.rateM, rateF: lc.rateF }; }).filter((l) => l.male + l.female > 0);
    if (!lines.length) { U.toast('Enter at least one worker count'); return; }
    const l = S.actions.createLabour({ projectId: v.projectId, contractorId: v.contractorId, period: v.period, date: v.date, lines, extra: v.extra, extraNote: v.extraNote, note: v.note });
    U.toast(l.status === 'submitted' ? `Labour ${inr(l.amount)} sent for approval` : `Labour ${inr(l.amount)} posted`);
    App.go(`#/labour/${l.id}`);
  };

  // ------------------------------------------------------------ expense form
  function expenseForm(u) {
    const pid = App.site(u);
    const lim = S.db.meta.approvalLimit;
    return { title: 'Site expense', crumbs: `<a href="${backTo(u)}">Back</a> / New expense`,
      html: `<form data-form="expense" class="card" style="max-width:760px"><div class="card-b stack">
        <div class="form-grid">
          <div class="field"><label class="req">Project / site</label><select name="projectId">${projOpts(u, pid)}</select></div>
          <div class="field"><label class="req">Date</label><input type="date" name="date" value="${S.today()}" required></div>
          <div class="field"><label class="req">Category</label><select name="cat" data-cat>${U.opts(S.db.expenseCats, 'Equipment rent')}</select></div>
          <div class="field"><label class="req">Amount</label><div class="input-pre"><span>₹</span><input name="amount" type="number" min="1" step="any" inputmode="decimal" class="num-in" required data-amt></div></div>
          <div class="field full"><label class="req">Description</label><input name="desc" required placeholder="e.g. Sipayi balla rent – 1 week"></div>
          <div class="field"><label>Vendor (optional)</label><select name="vendorId">${vendorOpts()}</select></div>
          <div class="field"><label>Cost head</label><select name="sub" data-sub>${subOpts(S.expenseSub('Equipment rent'))}</select><span class="hint">Set from the category (Admin › Masters › mappings). Can be changed.</span></div>
          <div class="field full"><label>Bill / photo</label>${U.photoPicker('ph-exp', 'Bill photo')}</div>
        </div>
        <label class="toggle-cost" style="background:var(--surface-2);color:var(--text-2)"><input type="checkbox" name="paidNow" data-paid ${u.role === 'supervisor' ? 'checked' : ''}> Already paid at site ${U.rBadge('Site petty cash for supervisors')}</label>
        <div class="form-grid" data-paywrap>
          <div class="field"><label>Mode</label><select name="mode">${U.opts(['Cash', 'UPI', 'Bank Transfer', 'Cheque'], 'Cash')}</select></div>
          <div class="field"><label>Paid from</label><select name="accountId">${S.db.accounts.filter((a) => u.role !== 'supervisor' || a.type === 'petty').map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        </div>
        <div class="alert info" id="exp-rule">${icon('info')}<div>Goes to the Project Manager for approval.</div></div>
        <div class="form-actions"><a class="btn" href="${backTo(u)}">Cancel</a><button class="btn primary lg" type="submit">${icon('check', 16)} Submit expense</button></div>
      </div></form>`,
      mount: (root) => {
        const cat = root.querySelector('[data-cat]'), sub = root.querySelector('[data-sub]'), amt = root.querySelector('[data-amt]'), paid = root.querySelector('[data-paid]');
        const sync = () => {
          root.querySelector('[data-paywrap]').style.display = paid.checked ? '' : 'none';
          const a = +amt.value || 0;
          root.querySelector('#exp-rule div').innerHTML = u.role === 'admin' ? 'Admin entries are approved immediately.'
            : a > lim ? `<b>Above ₹${lim.toLocaleString('en-IN')}</b>: the Project Manager approves first, then Admin. ${U.rBadge('Amount-based second approval')}`
              : u.role === 'pm' ? 'Within your approval limit, so it is approved immediately.' : 'Goes to the Project Manager for approval.';
        };
        cat.addEventListener('change', () => { sub.value = S.expenseSub(cat.value); });
        root.addEventListener('input', sync); root.addEventListener('change', sync); sync();
      } };
  }
  App.route('site/expense/new', (p, q, u) => expenseForm(u));
  App.route('expenses/new', (p, q, u) => expenseForm(u));
  App.forms.expense = (v) => {
    const e = S.actions.createExpense({ ...v, paidNow: !!v.paidNow, photos: U.photosOf('ph-exp') });
    U.toast(e.status === 'submitted' ? 'Expense sent for approval' : 'Expense recorded');
    App.go(`#/expenses/${e.id}`);
  };

  // ------------------------------------------------------------ consumption
  App.route('site/consume/new', (p, q, u) => {
    const pid = q.project || App.site(u);
    const st = S.stock(pid).filter((s) => s.qty > 0);
    const pr = S.project(pid);
    return { title: 'Material used', crumbs: `<a href="${backTo(u)}">Back</a> / Record consumption`,
      html: `<form data-form="consume" class="card" style="max-width:640px"><div class="card-b stack">
        <div class="form-grid">
          <div class="field"><label class="req">Project / site</label><select name="projectId" data-site-select>${projOpts(u, pid)}</select></div>
          <div class="field"><label class="req">Date</label><input type="date" name="date" value="${S.today()}"></div>
          <div class="field full"><label class="req">Material</label><select name="materialId" required>${st.length ? st.map((s) => `<option value="${s.materialId}">${esc(s.material.name)} · ${S.fmtQty(s.qty)} ${s.material.unit} in stock</option>`).join('') : '<option value="">No stock at this site</option>'}</select></div>
          <div class="field"><label class="req">Quantity used</label><input name="qty" type="number" step="any" min="0" class="num-in" required></div>
          <div class="field"><label>Stage</label><select name="stage"><option value="">—</option>${U.opts(pr.stages.map((s) => s.name))}</select></div>
          <div class="field full"><label>Note</label><input name="note" placeholder="e.g. Toilet sunken filling"></div>
        </div>
        <div class="form-actions"><a class="btn" href="${backTo(u)}">Cancel</a><button class="btn primary lg" type="submit">${icon('check', 16)} Save</button></div></div></form>` };
  });
  App.forms.consume = (v) => {
    const s = S.stockOf(v.projectId, v.materialId);
    if (+v.qty > s.qty + 1e-9) { U.toast(`Only ${S.fmtQty(s.qty)} in stock`); return; }
    S.actions.addConsumption(v); U.toast('Consumption saved – site stock reduced'); App.go('#/materials/stock');
  };

  // ------------------------------------------------------------ transfer request
  App.route('site/transfer/new', (p, q, u) => {
    const pid = q.project || App.site(u);
    const st = S.stock(pid).filter((s) => s.qty > 0 && s.material.unit !== 'lot');
    return { title: 'Transfer request', crumbs: `<a href="${backTo(u)}">Back</a> / Site-to-site transfer`,
      html: `<form data-form="transfer" class="card" style="max-width:640px"><div class="card-b stack">
        <div class="form-grid">
          <div class="field"><label class="req">From site</label><select name="from" data-site-select>${projOpts(u, pid)}</select></div>
          <div class="field"><label class="req">To site</label><select name="to">${U.opts(S.db.projects.filter((x) => x.id !== pid), '', 'id', 'short')}</select></div>
          <div class="field full"><label class="req">Material</label><select name="materialId" required>${st.length ? st.map((s) => `<option value="${s.materialId}">${esc(s.material.name)} · ${S.fmtQty(s.qty)} ${s.material.unit} available</option>`).join('') : '<option value="">No stock at this site</option>'}</select></div>
          <div class="field"><label class="req">Quantity</label><input name="qty" type="number" step="any" min="0" class="num-in" required></div>
          <div class="field"><label>Date</label><input type="date" name="date" value="${S.today()}"></div>
          <div class="field full"><label>Reason</label><input name="note" placeholder="e.g. Plinth beam – short by 10 bags"></div>
        </div>
        <div class="alert info">${icon('info')}<div>Once the Project Manager approves, stock moves between sites and its cost moves from one project to the other at average cost.</div></div>
        <div class="form-actions"><a class="btn" href="${backTo(u)}">Cancel</a><button class="btn primary lg" type="submit">${icon('swap', 16)} Request transfer</button></div></div></form>` };
  });
  App.forms.transfer = (v) => {
    const s = S.stockOf(v.from, v.materialId);
    if (+v.qty > s.qty + 1e-9) { U.toast(`Only ${S.fmtQty(s.qty)} available`); return; }
    S.actions.requestTransfer(v); U.toast('Transfer requested – PM notified'); App.go('#/materials/transfers');
  };

  // ------------------------------------------------------------ daily report
  App.route('site/report/new', (p, q, u) => {
    const pid = App.site(u); const pr = S.project(pid);
    const cur = pr.stages.findIndex((s) => s.pct < 100);
    return { title: 'Daily site report', crumbs: `<a href="${backTo(u)}">Back</a> / New report`,
      html: `<form data-form="report" class="card" style="max-width:760px"><div class="card-b stack"><div class="form-grid">
        <div class="field"><label class="req">Project / site</label><select name="projectId" data-site-select>${projOpts(u, pid)}</select></div>
        <div class="field"><label class="req">Date</label><input type="date" name="date" value="${S.today()}"></div>
        <div class="field full"><label class="req">Stage</label><select name="stage">${pr.stages.map((s, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(s.name)} (${s.pct}%)</option>`).join('')}</select></div>
        <div class="field full"><label class="req">Work done today</label><textarea name="work" required placeholder="e.g. UPVC window fixing – 2nd floor, 6 of 9 done"></textarea></div>
        <div class="field full"><label>Labour on site</label><input name="labour" placeholder="e.g. Mason 3, Helper 4"></div>
        <div class="field full"><label>Issues or delays</label><textarea name="issues" placeholder="e.g. Wood doors delivery delayed"></textarea></div>
        <div class="field full"><label>Site photos</label>${U.photoPicker('ph-dsr', 'Add photo')}</div>
      </div><div class="form-actions"><a class="btn" href="${backTo(u)}">Cancel</a><button class="btn primary lg" type="submit">${icon('check', 16)} Submit report</button></div></div></form>` };
  });
  App.forms.report = (v) => {
    S.actions.addReport({ projectId: v.projectId, date: v.date, stage: +v.stage, work: v.work, labour: v.labour, issues: v.issues, photos: U.photosOf('ph-dsr') });
    U.toast('Daily report submitted'); App.go(`#/site/reports?project=${v.projectId}`);
  };
})();
