/* MG Planners ERP prototype – UI helpers (formatting, icons, badges, charts, modals, photos, export) */
(function () {
  'use strict';
  const S = () => window.Store;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ------------------------------------------------------------ formatting
  const inr = (n, opt) => {
    if (n == null || isNaN(n)) return '—';
    const neg = n < 0; n = Math.abs(n);
    let s;
    if (opt === 'compact') {
      if (n >= 1e7) s = `${(n / 1e7).toFixed(2)} Cr`;
      else if (n >= 1e5) s = `${(n / 1e5).toFixed(n >= 1e6 ? 1 : 2)} L`;
      else if (n >= 1e3) s = `${(n / 1e3).toFixed(1)} K`;
      else s = Math.round(n).toString();
    } else s = Math.round(n).toLocaleString('en-IN');
    return `${neg ? '−' : ''}₹${s}`;
  };
  const num = (n, d) => (n == null ? '—' : (+n).toLocaleString('en-IN', { maximumFractionDigits: d == null ? 2 : d }));
  const pct = (p) => `${Math.round(p * 100)}%`;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const date = (s) => { if (!s) return '—'; const [y, m, d] = s.slice(0, 10).split('-'); return `${+d} ${MON[+m - 1]} ${y}`; };
  const dateShort = (s) => { if (!s) return '—'; const [, m, d] = s.slice(0, 10).split('-'); return `${+d} ${MON[+m - 1]}`; };
  const monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${MON[+m - 1]} ${y.slice(2)}`; };
  const time = (ts) => { const d = new Date(ts); return `${date(ts.slice(0, 10))}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`; };
  const ago = (ts) => {
    const s = (Date.now() - new Date(ts)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return date(ts.slice(0, 10));
  };
  const initials = (n) => n.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();

  // ------------------------------------------------------------ icons (stroke icons, 24 grid)
  const P = {
    home: 'M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
    dashboard: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
    inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
    folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
    users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    receipt: 'M4 2v20l3-2 3 2 3-2 3 2 3-2 1 .7V2l-1 .7L16 1l-3 2-3-2-3 2zM8 7h8M8 11h8M8 15h5',
    truck: 'M1 3h15v13H1zM16 8h4l3 3v5h-7zM5.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18.5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    bank: 'M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10l10-6 10 6z',
    chart: 'M3 3v18h18M7 16v-5M12 16V7M17 16v-8',
    settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68 1.65 1.65 0 0 0 10 3.17V3a2 2 0 1 1 4 0v.09A1.65 1.65 0 0 0 15 4.6a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9 1.65 1.65 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
    plus: 'M12 5v14M5 12h14',
    up: 'M18 15l-6-6-6 6',
    down: 'M6 9l6 6 6-6',
    edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
    trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
    camera: 'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    check: 'M20 6 9 17l-5-5',
    checkCircle: 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3',
    x: 'M18 6 6 18M6 6l12 12',
    alert: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
    bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    arrow: 'M5 12h14M12 5l7 7-7 7',
    back: 'M19 12H5M12 19l-7-7 7-7',
    swap: 'M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16',
    clipboard: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6v4H9z',
    hardhat: 'M2 18h20M4 18v-3a8 8 0 0 1 16 0v3M10 7V4h4v3M8 10V8M16 10V8',
    rupee: 'M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10',
    file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
    menu: 'M3 12h18M3 6h18M3 18h18',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    printer: 'M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z',
    pin: 'M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    calendar: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18',
    wallet: 'M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z',
    flame: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14 0-5.5 3-7 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z',
    layers: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    image: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
    refresh: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
    eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    play: 'M5 3l14 9-14 9z',
    clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  };
  const icon = (name, size) => `<svg width="${size || 18}" height="${size || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name] || P.info}"/></svg>`;

  // ------------------------------------------------------------ badges
  const STATUS = {
    cost_pending: ['gold', 'Cost pending', 'clock'],
    submitted: ['info', 'Submitted', 'clock'],
    pm_approved: ['warn', 'Awaiting Admin', 'clock'],
    approved: ['good', 'Approved', 'check'],
    confirmed: ['good', 'Posted', 'check'],
    paid: ['brand', 'Paid', 'check'],
    rejected: ['crit', 'Rejected', 'x'],
    requested: ['info', 'Requested', 'clock'],
    pending: ['gold', 'Pending', 'clock'],
    Active: ['good', 'Active', ''], Planned: ['info', 'Planned', ''], 'On Hold': ['warn', 'On hold', ''], Completed: ['brand', 'Completed', ''],
  };
  const badge = (key, text) => {
    const s = STATUS[key] || ['', text || key, ''];
    return `<span class="badge ${s[0]}">${s[2] ? icon(s[2], 12) : ''}${esc(text || s[1])}</span>`;
  };
  const budgetBadge = (p) => {
    const st = S().status(p);
    const ic = st === 'good' ? 'check' : 'alert';
    return `<span class="badge ${st}">${icon(ic, 12)}${S().statusLabel(p)}</span>`;
  };
  const rBadge = (title) => `<span class="badge r" data-tip="${esc('<b>Recommended [R]</b><br>' + (title || 'Added beyond the original brief – keep or drop at Milestone 1.'))}">R</span>`;
  const meter = (p) => `<div class="meter ${S().status(p)}"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i></div>`;

  // ------------------------------------------------------------ tooltip
  let tipEl;
  function initTips() {
    tipEl = document.createElement('div'); tipEl.className = 'tip'; document.body.appendChild(tipEl);
    document.addEventListener('mouseover', (e) => {
      const t = e.target.closest('[data-tip]');
      if (!t) { tipEl.classList.remove('show'); return; }
      tipEl.innerHTML = t.getAttribute('data-tip'); tipEl.classList.add('show');
    });
    document.addEventListener('mousemove', (e) => {
      if (!tipEl.classList.contains('show')) return;
      const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
      let x = e.clientX + 14, y = e.clientY + 14;
      if (x + w > innerWidth - 8) x = e.clientX - w - 14;
      if (y + h > innerHeight - 8) y = e.clientY - h - 14;
      tipEl.style.left = `${x}px`; tipEl.style.top = `${y}px`;
    });
    document.addEventListener('scroll', () => tipEl.classList.remove('show'), true);
  }

  // ------------------------------------------------------------ charts (single-series; status colour always paired with icon + label)
  /** Budget vs actual – horizontal bullet bars. items: {label, sub, actual, budget, href} */
  function bulletBars(items) {
    const rowH = 46, w = 640, labelW = 170, valW = 120, plotW = w - labelW - valW;
    const max = Math.max(1, ...items.map((i) => Math.max(i.actual, i.budget)));
    const h = items.length * rowH + 8;
    const rows = items.map((it, i) => {
      const y = i * rowH + 6;
      const noAlloc = !it.budget && it.actual > 0;
      const p = it.budget ? it.actual / it.budget : 0;
      const st = noAlloc ? 'warn' : S().status(p);
      const bw = Math.max(2, (it.budget / max) * plotW), aw = Math.max(2, (it.actual / max) * plotW);
      const tip = `<b>${esc(it.label)}</b><br><span class=k>Budget</span> ${inr(it.budget)}<br><span class=k>Actual</span> ${inr(it.actual)}<br><span class=k>Used</span> ${noAlloc ? 'Not allocated' : `${pct(p)} · ${S().statusLabel(p)}`}`;
      const link = it.href ? `onclick="location.hash='${it.href}'" style="cursor:pointer"` : '';
      return `<g class="hov" data-tip="${esc(tip)}" ${link}>
        <rect class="hit" x="0" y="${y - 4}" width="${w}" height="${rowH}"/>
        <text class="lbl" x="0" y="${y + 13}">${esc(it.label.length > 24 ? it.label.slice(0, 23) + '…' : it.label)}</text>
        ${it.sub ? `<text x="0" y="${y + 29}">${esc(it.sub)}</text>` : ''}
        <rect class="track" x="${labelW}" y="${y + 4}" width="${bw}" height="22" rx="4"/>
        <rect class="bar ${st === 'good' ? '' : st}" x="${labelW}" y="${y + 9}" width="${aw}" height="12" rx="4"/>
        <line class="mark" x1="${labelW + bw}" x2="${labelW + bw}" y1="${y + 1}" y2="${y + 29}"/>
        <text class="val" x="${w}" y="${y + 13}" text-anchor="end">${inr(it.actual, 'compact')}</text>
        <text x="${w}" y="${y + 29}" text-anchor="end">${noAlloc ? 'Not allocated' : `${pct(p)} of ${inr(it.budget, 'compact')}`}</text>
      </g>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Budget versus actual">${rows}</svg>
      <div class="legend mt"><span><i style="background:var(--brand-50);border:1px solid var(--brand-100)"></i>Budget</span><span><i style="background:var(--brand)"></i>Actual spend</span><span><i style="background:var(--text);width:2px"></i>Budget line</span><span>${icon('alert', 12)} Amber ≥ 80%, red ≥ 100%</span></div>`;
  }

  /** Vertical bars – e.g. monthly spend. items: {label, value, tip} */
  function columnBars(items, opts) {
    opts = opts || {};
    const w = 640, h = 220, padL = 52, padB = 26, padT = 18;
    const plotW = w - padL - 8, plotH = h - padB - padT;
    const max = Math.max(1, ...items.map((i) => i.value));
    const step = niceStep(max);
    const top = Math.ceil(max / step) * step;
    const n = items.length, gap = 2, bw = Math.min(46, plotW / n - 10);
    const peak = items.reduce((a, b, i) => (b.value > items[a].value ? i : a), 0);
    let grid = '';
    for (let v = 0; v <= top; v += step) {
      const y = padT + plotH - (v / top) * plotH;
      grid += `<line class="grid-line" x1="${padL}" x2="${w}" y1="${y}" y2="${y}"/><text x="${padL - 8}" y="${y + 4}" text-anchor="end">${inr(v, 'compact')}</text>`;
    }
    const bars = items.map((it, i) => {
      const cx = padL + (plotW / n) * (i + 0.5);
      const bh = Math.max(1, (it.value / top) * plotH);
      const x = cx - bw / 2, y = padT + plotH - bh;
      const r = Math.min(4, bw / 2, bh);
      const path = `M${x},${padT + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${padT + plotH} Z`;
      const showVal = i === peak || i === n - 1;
      return `<g class="hov" data-tip="${esc(it.tip || `<b>${esc(it.label)}</b><br>${inr(it.value)}`)}">
        <rect class="hit" x="${cx - plotW / n / 2}" y="${padT}" width="${plotW / n}" height="${plotH}"/>
        <path class="bar ${showVal ? '' : 'soft'}" d="${path}"/>
        ${showVal ? `<text class="val" x="${cx}" y="${y - 6}" text-anchor="middle">${inr(it.value, 'compact')}</text>` : ''}
        <text x="${cx}" y="${h - 8}" text-anchor="middle">${esc(it.label)}</text></g>`;
    }).join('');
    void gap;
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label || 'Bar chart')}">${grid}<line class="axis" x1="${padL}" x2="${w}" y1="${padT + plotH}" y2="${padT + plotH}"/>${bars}</svg>`;
  }

  /** Horizontal ranked bars – e.g. spend by cost head. items: {label, value} */
  function rankBars(items, total) {
    const max = Math.max(1, ...items.map((i) => i.value));
    return `<div class="stack-sm">${items.map((it) => `
      <div data-tip="${esc(`<b>${esc(it.label)}</b><br>${inr(it.value)} · ${total ? pct(it.value / total) : ''} of spend`)}">
        <div class="row between small"><span class="strong">${esc(it.label)}</span><span class="num">${inr(it.value, 'compact')} <span class="muted">${total ? pct(it.value / total) : ''}</span></span></div>
        <div class="meter" style="height:10px;margin-top:4px"><i style="width:${(it.value / max * 100).toFixed(1)}%"></i></div>
      </div>`).join('')}</div>`;
  }
  function niceStep(max) {
    const raw = max / 4; const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }

  // ------------------------------------------------------------ modal, toast
  function modal(title, body, opts) {
    opts = opts || {};
    closeModal();
    const ov = document.createElement('div');
    ov.className = 'overlay'; ov.id = 'modal';
    ov.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-h"><h2>${esc(title)}</h2><button class="icon-btn" data-act="closeModal" aria-label="Close">${icon('x')}</button></div>
      <div class="modal-b">${body}</div>${opts.footer ? `<div class="modal-f">${opts.footer}</div>` : ''}</div>`;
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) closeModal(); });
    document.body.appendChild(ov);
    const f = ov.querySelector('input:not([type=hidden]),select,textarea');
    if (f) setTimeout(() => f.focus(), 30);
    if (opts.onMount) opts.onMount(ov);
    return ov;
  }
  function closeModal() { const m = document.getElementById('modal'); if (m) m.remove(); }
  function toast(msg) {
    let box = document.querySelector('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
    const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = `${icon('checkCircle')}<span>${esc(msg)}</span>`;
    box.appendChild(t); setTimeout(() => t.remove(), 3200);
  }
  /** Ask for a rejection reason, then call cb(reason). */
  function askReason(title, cb) {
    modal(title, `<div class="field"><label class="req" for="reason">Reason</label><textarea id="reason" placeholder="Tell the site team what to fix"></textarea></div>`,
      { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn danger" id="reasonOk">${icon('x', 16)}Reject</button>`,
        onMount: (ov) => ov.querySelector('#reasonOk').addEventListener('click', () => {
          const v = ov.querySelector('#reason').value.trim();
          if (!v) { ov.querySelector('#reason').focus(); return; }
          closeModal(); cb(v);
        }) });
  }

  // ------------------------------------------------------------ photos
  const PH_LABEL = { bill: 'Vendor bill', material: 'Material at site', site: 'Site photo', photo: 'Photo' };
  function photoThumb(p) {
    if (String(p).startsWith('data:')) return `<a class="photo" style="background-image:url('${p}')" href="#" data-act="viewPhoto" data-src="${esc(p)}" aria-label="View photo"></a>`;
    return `<div class="photo ph" title="${esc(PH_LABEL[p] || 'Photo')}">${icon(p === 'bill' ? 'receipt' : 'image', 26)}<br>${esc(PH_LABEL[p] || 'Photo')}</div>`;
  }
  function photoPicker(id, label) {
    return `<div class="photos" id="${id}" data-photos="[]">
      <label class="photo add">${icon('camera', 22)}<br>${esc(label || 'Add photo')}<input type="file" accept="image/*" capture="environment" multiple data-photo-input="${id}"></label></div>`;
  }
  function compress(file) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => {
        const img = new Image();
        img.onload = () => {
          const max = 720, k = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.55));
        };
        img.onerror = () => resolve(null);
        img.src = r.result;
      };
      r.readAsDataURL(file);
    });
  }
  function bindPhotoInputs(root) {
    root.querySelectorAll('[data-photo-input]').forEach((inp) => {
      inp.addEventListener('change', async () => {
        const box = document.getElementById(inp.dataset.photoInput);
        const list = JSON.parse(box.dataset.photos);
        for (const f of inp.files) { const d = await compress(f); if (d) list.push(d); }
        box.dataset.photos = JSON.stringify(list);
        box.querySelectorAll('.photo:not(.add)').forEach((x) => x.remove());
        list.forEach((d, i) => {
          const el = document.createElement('div'); el.className = 'photo'; el.style.backgroundImage = `url('${d}')`;
          el.innerHTML = `<button type="button" class="x" aria-label="Remove photo">×</button>`;
          el.querySelector('.x').onclick = () => { list.splice(i, 1); box.dataset.photos = JSON.stringify(list); el.remove(); };
          box.insertBefore(el, box.querySelector('.add'));
        });
        inp.value = '';
      });
    });
  }
  const photosOf = (id) => { const b = document.getElementById(id); return b ? JSON.parse(b.dataset.photos) : []; };

  // ------------------------------------------------------------ select options
  const opts = (list, sel, val, lab) => list.map((x) => {
    const v = val ? x[val] : x; const l = lab ? (typeof lab === 'function' ? lab(x) : x[lab]) : x;
    return `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`;
  }).join('');

  // ------------------------------------------------------------ export
  function downloadCSV(name, cols, rows) {
    const q = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const csv = '﻿' + [cols.map((c) => q(c.label)).join(','), ...rows.map((r) => cols.map((c) => q(c.raw ? c.raw(r) : r[c.key])).join(','))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${name}.csv`; document.body.appendChild(a); a.click(); a.remove();
  }

  /** Generic table. cols: {label, key|html(r), num, raw} */
  function table(cols, rows, o) {
    o = o || {};
    if (!rows.length) return `<div class="empty">${icon('checkCircle', 26)}<div>${esc(o.empty || 'Nothing here yet')}</div></div>`;
    const head = cols.map((c) => `<th class="${c.num ? 'num' : ''} ${c.cls || ''}">${esc(c.label)}</th>`).join('');
    const body = rows.map((r) => `<tr class="${o.href ? 'click' : ''}" ${o.href ? `onclick="location.hash='${o.href(r)}'"` : ''}>${cols.map((c) => `<td class="${c.num ? 'num' : ''} ${c.cls || ''}">${c.html ? c.html(r) : esc(r[c.key])}</td>`).join('')}</tr>`).join('');
    const foot = o.foot ? `<tfoot><tr>${o.foot.map((f, i) => `<td class="${cols[i] && cols[i].num ? 'num' : ''}">${f}</td>`).join('')}</tr></tfoot>` : '';
    return `<div class="table-wrap" ${o.max ? `style="max-height:${o.max}px"` : ''}><table class="t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
  }

  window.UI = { esc, inr, num, pct, date, dateShort, monthLabel, time, ago, initials, icon, badge, budgetBadge, rBadge, meter,
    initTips, bulletBars, columnBars, rankBars, modal, closeModal, toast, askReason, photoThumb, photoPicker, bindPhotoInputs,
    photosOf, opts, downloadCSV, table };
})();
