/* Vendors (master, ledger, ageing, payments) and Bank & Cash accounts */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, App = window.App, { esc, icon, inr } = U;
  const TYPES = ['Material Supplier', 'Labour Contractor', 'Equipment Rental', 'Service Provider'];

  // ------------------------------------------------------------ vendor list
  App.route('vendors', (p, q, u) => {
    const type = q.type || '';
    const rows = S.db.vendors.filter((v) => !type || v.type === type).map((v) => ({ v, l: S.vendorLedger(v.id) }))
      .filter((x) => u.role === 'admin' || u.role === 'accounts' || x.l.rows.some((r) => S.canSeeProject(r.projectId, u)) || !x.l.rows.length)
      .sort((a, b) => Math.round(b.l.outstanding) - Math.round(a.l.outstanding) || b.l.billed - a.l.billed);
    const tot = (k) => S.sum(rows, (x) => x.l.ageing[k]);
    const out = S.sum(rows, (x) => Math.max(0, x.l.outstanding));
    const html = `<div class="grid g4 mb">
        <div class="card kpi accent"><div class="label">Total outstanding</div><div class="value">${inr(out)}</div><div class="sub">${rows.filter((x) => x.l.outstanding > 0.5).length} vendors with dues</div></div>
        <div class="card kpi"><div class="label">0–30 days</div><div class="value">${inr(tot('a0'), 'compact')}</div></div>
        <div class="card kpi"><div class="label">31–90 days</div><div class="value">${inr(tot('a31') + tot('a61'), 'compact')}</div></div>
        <div class="card kpi"><div class="label">${icon('alert', 14)} Over 90 days ${U.rBadge('Outstanding ageing buckets')}</div><div class="value" style="color:var(--crit)">${inr(tot('a91'), 'compact')}</div></div></div>
      <div class="filters"><div class="field"><label>Type</label><select data-filter="type"><option value="">All types</option>${U.opts(TYPES, type)}</select></div>
        <div class="field grow"><label>Search</label><input data-search="#v-t tbody tr" placeholder="Vendor name…"></div></div>
      <div class="card" id="v-t">${U.table([
        { label: 'Vendor', html: (x) => `<div class="primary-text">${esc(x.v.name)}</div><div class="secondary-text">${esc(x.v.type)}${x.v.cats ? ' · ' + esc(x.v.cats) : ''}</div>` },
        { label: 'Billed', num: true, html: (x) => inr(x.l.billed) }, { label: 'Paid', num: true, html: (x) => inr(x.l.paid) },
        { label: '0–30', num: true, html: (x) => (x.l.ageing.a0 ? inr(x.l.ageing.a0) : '—') }, { label: '31–60', num: true, html: (x) => (x.l.ageing.a31 ? inr(x.l.ageing.a31) : '—') },
        { label: '61–90', num: true, html: (x) => (x.l.ageing.a61 ? inr(x.l.ageing.a61) : '—') }, { label: '90+', num: true, html: (x) => (x.l.ageing.a91 ? `<span style="color:var(--crit)">${inr(x.l.ageing.a91)}</span>` : '—') },
        { label: 'Outstanding', num: true, html: (x) => (x.l.outstanding > 0.5 ? `<b>${inr(x.l.outstanding)}</b>` : x.l.outstanding < -0.5 ? `<span class="badge info">Advance ${inr(-x.l.outstanding)}</span>` : '<span class="muted">Settled</span>') },
      ], rows, { href: (x) => `#/vendors/${x.v.id}` })}</div>`;
    return { title: 'Vendors', crumbs: `${S.db.vendors.length} suppliers, contractors and service providers`,
      actions: S.can('vendor.add', u) ? `<a class="btn primary" href="#/vendors/new">${icon('plus', 16)} Add vendor</a>` : '', html };
  });

  // ------------------------------------------------------------ add vendor
  App.route('vendors/new', (p, q, u) => ({ title: 'Add vendor', crumbs: '<a href="#/vendors">Vendors</a> / New',
    html: `<form data-form="vendor" class="card" style="max-width:820px"><div class="card-b stack"><div class="form-grid">
      <div class="field"><label class="req">Vendor name</label><input name="name" required></div>
      <div class="field"><label class="req">Type</label><select name="type">${U.opts(TYPES)}</select></div>
      <div class="field"><label>Contact person</label><input name="contact"></div>
      <div class="field"><label>Phone</label><input name="phone" inputmode="tel"></div>
      <div class="field"><label>GSTIN</label><input name="gstin" placeholder="15 characters"></div>
      <div class="field"><label>PAN</label><input name="pan"></div>
      <div class="field full"><label>Address</label><input name="address"></div>
      <div class="field full"><label>Bank details (A/c no., IFSC)</label><input name="bank"></div>
      <div class="field full"><label>Material categories supplied</label><input name="cats" placeholder="e.g. Cement, Steel"></div>
    </div><div class="form-actions"><a class="btn" href="#/vendors">Cancel</a><button class="btn primary" type="submit">${icon('check', 16)} Save vendor</button></div></div></form>` }));
  App.forms.vendor = (v) => { const x = S.actions.addVendor(v); U.toast('Vendor added'); App.go(`#/vendors/${x.id}`); };

  // ------------------------------------------------------------ vendor detail / ledger
  App.route('vendors/:id', (p, q, u) => {
    const v = S.vendor(p.id);
    if (!v) return null;
    const l = S.vendorLedger(v.id);
    const pid = q.project || '';
    const rows = l.rows.filter((r) => !pid || r.projectId === pid);
    const canPay = S.can('payment.record', u);
    const age = [['0–30 days', l.ageing.a0], ['31–60', l.ageing.a31], ['61–90', l.ageing.a61], ['90+ days', l.ageing.a91]];
    const html = `<div class="grid g4 mb">
        <div class="card kpi"><div class="label">Total billed</div><div class="value">${inr(l.billed)}</div></div>
        <div class="card kpi"><div class="label">Total paid</div><div class="value">${inr(l.paid)}</div></div>
        <div class="card kpi accent"><div class="label">Outstanding</div><div class="value" style="color:${l.outstanding > 0.5 ? 'var(--crit)' : 'var(--good)'}">${l.outstanding < -0.5 ? 'Advance ' + inr(-l.outstanding) : inr(Math.max(0, l.outstanding))}</div></div>
        <div class="card kpi"><div class="label">Ageing ${U.rBadge('Outstanding ageing')}</div><div class="stack-sm mt">${age.map(([k, a]) => `<div class="row between small"><span class="muted">${k}</span><span class="num ${a && k.startsWith('90') ? 'strong' : ''}" style="${a && k.startsWith('90') ? 'color:var(--crit)' : ''}">${a ? inr(a) : '—'}</span></div>`).join('')}</div></div>
      </div>
      <div class="grid g3">
        <div class="card span2"><div class="card-h"><h2>Ledger</h2>
          <select data-filter="project" style="max-width:200px;height:34px"><option value="">All projects</option>${U.opts(S.visibleProjects(u), pid, 'id', 'short')}</select>
          <button class="btn sm" data-act="vendorCsv" data-id="${v.id}">${icon('download', 14)} Excel</button><button class="btn sm" data-act="print">${icon('printer', 14)} PDF</button></div>
          <div class="print-head"><img src="assets/logo.png" alt=""><div><b>Vendor statement – ${esc(v.name)}</b><br><span class="small">As on ${U.date(S.today())}</span></div></div>
          ${U.table([
            { label: 'Date', html: (r) => U.date(r.date) }, { label: 'Type', html: (r) => `<span class="badge ${r.paid ? 'good' : ''}">${esc(r.type)}</span>` },
            { label: 'Particulars', html: (r) => `<div class="small">${esc(r.desc)}</div><div class="secondary-text">${r.projectId ? esc(S.project(r.projectId).short) : ''} · <span class="mono">${esc(r.ref)}</span></div>` },
            { label: 'Bill', num: true, html: (r) => (r.bill ? inr(r.bill) : '') }, { label: 'Paid', num: true, html: (r) => (r.paid ? inr(r.paid) : '') },
            { label: 'Balance', num: true, html: (r) => `<b>${inr(r.balance)}</b>` },
          ], rows.slice().reverse(), { max: 620, empty: 'No transactions yet' })}</div>
        <div class="stack">
          <div class="card"><div class="card-h"><h2>${esc(v.name)}</h2></div><div class="card-b"><dl class="kv">
            <dt>Type</dt><dd>${esc(v.type)}</dd><dt>Supplies</dt><dd>${esc(v.cats || '—')}</dd><dt>Contact</dt><dd>${esc(v.contact || '—')}</dd>
            <dt>Phone</dt><dd>${esc(v.phone || '—')}</dd><dt>GSTIN</dt><dd>${esc(v.gstin || '—')}</dd><dt>Bank</dt><dd>${esc(v.bank || '—')}</dd></dl>
            <div class="small muted mt">Contact and bank details are filled during master-data import.</div></div></div>
          ${l.openBills.length ? `<div class="card"><div class="card-h"><h2>Open bills</h2></div>${U.table([
            { label: 'Date', html: (b) => U.dateShort(b.date) }, { label: 'Bill', html: (b) => `<span class="small">${esc(b.desc.slice(0, 40))}</span>` },
            { label: 'Days', num: true, html: (b) => { const d = S.daysBetween(b.date, S.today()); return `<span style="${d > 90 ? 'color:var(--crit);font-weight:650' : ''}">${d}</span>`; } },
            { label: 'Open', num: true, html: (b) => inr(b.open) }], l.openBills)}</div>` : ''}
        </div></div>`;
    return { title: v.name, crumbs: `<a href="#/vendors">Vendors</a> / ${esc(v.type)}`,
      actions: canPay ? `<a class="btn" href="#/payments/new?vendor=${v.id}&advance=1">Advance</a><a class="btn gold" href="#/payments/new?vendor=${v.id}">${icon('rupee', 16)} Record payment</a>` : '', html };
  });
  App.acts.vendorCsv = (el) => {
    const v = S.vendor(el.dataset.id); const l = S.vendorLedger(v.id);
    U.downloadCSV(`Vendor statement - ${v.name}`, [{ label: 'Date', key: 'date' }, { label: 'Type', key: 'type' }, { label: 'Particulars', key: 'desc' },
      { label: 'Project', raw: (r) => (r.projectId ? S.project(r.projectId).short : '') }, { label: 'Ref', key: 'ref' }, { label: 'Bill', key: 'bill' }, { label: 'Paid', key: 'paid' }, { label: 'Balance', key: 'balance' }], l.rows);
  };

  // ------------------------------------------------------------ record payment
  App.route('payments/new', (p, q, u) => {
    if (!S.can('payment.record', u)) return { title: 'Not allowed', html: `<div class="alert warn">${icon('shield')}<div>Only Accounts and Admin record payments.</div></div>` };
    const vid = q.vendor || '';
    const l = vid ? S.vendorLedger(vid) : null;
    const adv = q.advance === '1';
    const defAmt = l && !adv ? Math.max(0, Math.round(l.outstanding)) : '';
    const projs = l ? [...new Set(l.openBills.map((b) => b.projectId))] : [];
    const html = `<form data-form="payment" class="card" style="max-width:820px"><div class="card-b stack">
      <div class="form-grid">
        <div class="field full"><label class="req">Vendor</label><select name="vendorId" required data-vendor-pick><option value="">Select vendor…</option>${S.db.vendors.map((v) => { const o = S.vendorLedger(v.id).outstanding; return `<option value="${v.id}" ${v.id === vid ? 'selected' : ''}>${esc(v.name)}${o > 0.5 ? ` · due ${inr(o)}` : ''}</option>`; }).join('')}</select></div>
        ${l ? `<div class="full">${l.openBills.length ? `<div class="alert ${l.ageing.a91 ? 'crit' : 'info'}">${icon(l.ageing.a91 ? 'alert' : 'info')}<div><b>${inr(l.outstanding)}</b> outstanding across ${l.openBills.length} bill(s)${l.ageing.a91 ? `, <b>${inr(l.ageing.a91)} over 90 days</b>` : ''}. Payments settle the oldest bills first.</div></div>` : `<div class="alert good">${icon('checkCircle')}<div>No dues – this will be recorded as an advance and adjusted against later bills.</div></div>`}</div>` : ''}
        <div class="field"><label class="req">Amount</label><div class="input-pre"><span>₹</span><input name="amount" type="number" min="1" step="any" class="num-in" required value="${defAmt}"></div></div>
        <div class="field"><label>Project</label><select name="projectId"><option value="">—</option>${U.opts(S.db.projects, projs[0] || '', 'id', 'short')}</select></div>
        <div class="field full"><label class="row" style="gap:8px"><input type="checkbox" name="advance" ${adv ? 'checked' : ''}> This is an advance (adjusted against future bills)</label></div>
      </div>
      ${App.payFields(0, 'A2')}
      <div class="field"><label>Note</label><input name="note" placeholder="e.g. Part payment – painting"></div>
      <div class="form-actions"><a class="btn" href="${vid ? '#/vendors/' + vid : '#/vendors'}">Cancel</a><button class="btn gold lg" type="submit">${icon('rupee', 16)} Record payment</button></div>
    </div></form>`;
    return { title: adv ? 'Pay advance' : 'Record vendor payment', crumbs: '<a href="#/vendors">Vendors</a> / Payment', html,
      mount: (root) => root.querySelector('[data-vendor-pick]').addEventListener('change', (e) => App.go(`#/payments/new?vendor=${e.target.value}${adv ? '&advance=1' : ''}`)) };
  });
  App.forms.payment = (v) => {
    const pay = S.actions.recordPayment({ ...v, advance: !!v.advance });
    U.toast(`Paid ${inr(pay.amount)} from ${S.account(pay.accountId).name}`);
    App.go(`#/vendors/${pay.vendorId}`);
  };

  // ------------------------------------------------------------ bank & cash
  App.route('accounts', (p, q, u) => {
    if (!S.can('accounts.view', u)) return { title: 'Not allowed', html: `<div class="alert warn">${icon('shield')}<div>Bank & cash ledgers are visible to Accounts and Admin.</div></div>` };
    const list = S.db.accounts.map((a) => ({ a, l: S.accountLedger(a.id) }));
    const total = S.sum(list, (x) => x.l.balance);
    const fin = S.db.fundsIn.slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    const html = `<div class="grid g4 mb">${list.map(({ a, l }) => `<a class="card kpi" href="#/accounts/${a.id}" style="color:inherit;text-decoration:none">
        <div class="label">${icon(a.type === 'bank' ? 'bank' : 'wallet', 14)}${esc(a.name)} ${a.type === 'petty' ? U.rBadge('Site petty cash') : ''}</div>
        <div class="value">${inr(l.balance)}</div><div class="sub">In ${inr(l.inflow, 'compact')} · out ${inr(l.outflow, 'compact')}</div></a>`).join('')}</div>
      <div class="grid g3">
        <div class="card span2"><div class="card-h"><h2>Funds received</h2><span class="small muted">From the "sft" sheet</span></div>${U.table([
          { label: 'Date', html: (f) => U.date(f.date) }, { label: 'Into', html: (f) => esc(S.account(f.accountId).name) },
          { label: 'Source', html: (f) => esc(f.source) }, { label: 'Project', html: (f) => (f.projectId ? esc(S.project(f.projectId).short) : '—') },
          { label: 'Amount', num: true, html: (f) => inr(f.amount) }], fin, { foot: ['Total', '', '', '', inr(S.sum(fin, (f) => f.amount))] })}</div>
        <div class="card"><div class="card-h"><h2>Summary</h2></div><div class="card-b stack-sm">
          <div class="hero-num">${inr(total)}</div><div class="muted small">Total across all bank, cash and petty-cash accounts</div>
          <div class="alert info mt">${icon('info')}<div>Every vendor, expense and labour payment selects its <b>Paid From</b> account, so these balances stay current without manual tracking.</div></div>
          <div class="small muted">Past entries' Paid From accounts are inferred for the demo; opening balances are balancing figures.</div></div></div>
      </div>`;
    return { title: 'Bank & cash accounts', crumbs: 'Balances, funds in and transfers',
      actions: `<button class="btn" data-act="accTransfer">${icon('swap', 16)} Transfer</button><button class="btn primary" data-act="fundsIn">${icon('plus', 16)} Funds in</button>`, html };
  });

  App.route('accounts/:id', (p, q, u) => {
    if (!S.can('accounts.view', u)) return { redirect: '#/dashboard' };
    const a = S.account(p.id);
    if (!a) return null;
    const l = S.accountLedger(a.id);
    const type = q.type || '';
    const rows = l.rows.filter((r) => !type || r.type === type).slice().reverse();
    const types = [...new Set(l.rows.map((r) => r.type))];
    const html = `<div class="grid g4 mb">
        <div class="card kpi accent"><div class="label">Balance</div><div class="value">${inr(l.balance)}</div></div>
        <div class="card kpi"><div class="label">Opening (${U.date(a.openingDate)})</div><div class="value">${inr(a.opening)}</div></div>
        <div class="card kpi"><div class="label">Money in</div><div class="value">${inr(l.inflow)}</div></div>
        <div class="card kpi"><div class="label">Money out</div><div class="value">${inr(l.outflow)}</div></div></div>
      <div class="card"><div class="card-h"><h2>Ledger</h2><select data-filter="type" style="max-width:200px;height:34px"><option value="">All types</option>${U.opts(types, type)}</select>
        <button class="btn sm" data-act="accCsv" data-id="${a.id}">${icon('download', 14)} Excel</button><button class="btn sm" data-act="print">${icon('printer', 14)} PDF</button></div>
        ${U.table([
          { label: 'Date', html: (r) => U.date(r.date) }, { label: 'Type', html: (r) => `<span class="badge ${r.cr ? 'good' : ''}">${esc(r.type)}</span>` },
          { label: 'Particulars', html: (r) => `<div class="small">${esc(r.desc)}</div><div class="secondary-text">${r.projectId ? esc(S.project(r.projectId).short) : ''}</div>` },
          { label: 'Credit (in)', num: true, html: (r) => (r.cr ? inr(r.cr) : '') }, { label: 'Debit (out)', num: true, html: (r) => (r.dr ? inr(r.dr) : '') },
          { label: 'Balance', num: true, html: (r) => `<b>${inr(r.balance)}</b>` }], rows, { max: 680 })}</div>`;
    return { title: a.name, crumbs: `<a href="#/accounts">Bank & cash</a> / ${esc(a.bank || a.type)} · ${esc(a.holder)}`, html };
  });
  App.acts.accCsv = (el) => {
    const a = S.account(el.dataset.id);
    U.downloadCSV(`Account ledger - ${a.name}`, [{ label: 'Date', key: 'date' }, { label: 'Type', key: 'type' }, { label: 'Particulars', key: 'desc' }, { label: 'Credit', key: 'cr' }, { label: 'Debit', key: 'dr' }, { label: 'Balance', key: 'balance' }], S.accountLedger(a.id).rows);
  };

  App.acts.fundsIn = () => U.modal('Record funds received', `<form data-form="fundsIn" id="f-fin"><div class="form-grid">
      <div class="field"><label class="req">Date</label><input type="date" name="date" value="${S.today()}"></div>
      <div class="field"><label class="req">Into account</label><select name="accountId">${U.opts(S.db.accounts, 'A2', 'id', 'name')}</select></div>
      <div class="field"><label class="req">Amount</label><div class="input-pre"><span>₹</span><input name="amount" type="number" min="1" class="num-in" required></div></div>
      <div class="field"><label>Project</label><select name="projectId"><option value="">—</option>${U.opts(S.db.projects, '', 'id', 'short')}</select></div>
      <div class="field full"><label class="req">Source</label><select name="source">${U.opts(['Client payment', 'Capital – MG Sir (SBI)', 'Capital – MG Madam (Axis)', 'Loan', 'Other'])}</select></div>
      <div class="field full"><label>Reference</label><input name="ref"></div></div></form>`,
  { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-fin">Save</button>` });
  App.forms.fundsIn = (v) => { S.actions.fundsIn(v); U.closeModal(); U.toast('Funds recorded'); App.refresh(); };
  App.acts.accTransfer = () => U.modal('Transfer between accounts', `<form data-form="accTransfer" id="f-trf"><div class="form-grid">
      <div class="field"><label class="req">From</label><select name="from">${U.opts(S.db.accounts, 'A2', 'id', 'name')}</select></div>
      <div class="field"><label class="req">To</label><select name="to">${U.opts(S.db.accounts, 'A4', 'id', 'name')}</select></div>
      <div class="field"><label class="req">Amount</label><div class="input-pre"><span>₹</span><input name="amount" type="number" min="1" class="num-in" required></div></div>
      <div class="field"><label>Date</label><input type="date" name="date" value="${S.today()}"></div>
      <div class="field full"><label>Note</label><input name="note" value="Petty cash top-up"></div></div></form>`,
  { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="f-trf">Transfer</button>` });
  App.forms.accTransfer = (v) => { if (v.from === v.to) { U.toast('Choose two different accounts'); return; } S.actions.accTransfer(v); U.closeModal(); U.toast('Transfer recorded'); App.refresh(); };
})();
