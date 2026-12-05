/* MG Planners ERP prototype – router, login, shell, global actions, demo tour */
(function () {
  'use strict';
  const S = window.Store, U = window.UI, { esc, icon } = U;

  const App = window.App = { routes: [], acts: {}, forms: {}, current: null };

  // ------------------------------------------------------------ routing
  App.route = (pattern, fn) => {
    const parts = pattern.split('/').filter(Boolean);
    App.routes.push({ parts, fn });
  };
  function match(path) {
    const segs = path.split('/').filter(Boolean);
    for (const r of App.routes) {
      const params = {}; let ok = true;
      const max = Math.max(r.parts.length, segs.length);
      for (let i = 0; i < max; i++) {
        const p = r.parts[i], s = segs[i];
        if (p === undefined) { ok = false; break; }
        const opt = p.endsWith('?'); const name = p.replace(/^:|\?$/g, '');
        if (p.startsWith(':')) { if (s === undefined) { if (!opt) { ok = false; break; } } else params[name] = decodeURIComponent(s); }
        else if (p !== s) { ok = false; break; }
      }
      if (ok) return { fn: r.fn, params };
    }
    return null;
  }
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    const query = {};
    (qs || '').split('&').filter(Boolean).forEach((kv) => { const [k, v] = kv.split('='); query[decodeURIComponent(k)] = decodeURIComponent(v || ''); });
    return { path: path || '', query };
  }
  App.go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
  App.refresh = () => render(true);

  // ------------------------------------------------------------ navigation per role
  function nav(u, q) {
    const N = (href, ic, label, count) => ({ href, icon: ic, label, count });
    const G = (g) => ({ g });
    const common = {
      projects: N('#/projects', 'folder', 'Projects'),
      materials: N('#/materials', 'box', 'Materials & stock'),
      labour: N('#/labour', 'hardhat', 'Labour'),
      expenses: N('#/expenses', 'receipt', 'Expenses'),
      vendors: N('#/vendors', 'truck', 'Vendors'),
      accounts: N('#/accounts', 'bank', 'Bank & cash'),
      reports: N('#/reports', 'chart', 'Reports'),
    };
    if (u.role === 'supervisor') {
      return [G('My site'), N('#/site', 'home', 'Site home'), N('#/site/new', 'plus', 'New entry'),
        N('#/site/entries', 'clipboard', 'My entries', q.mine.length), N('#/materials/stock', 'box', 'Site stock'),
        N('#/site/reports', 'file', 'Daily reports'), G('View'), common.projects, N('#/reports', 'chart', 'Site reports')];
    }
    const base = [G('Overview'), N('#/dashboard', 'dashboard', 'Dashboard'), N('#/approvals', 'inbox', 'Pending actions', q.total)];
    if (u.role === 'admin') return [...base, G('Operations'), common.projects, common.materials, common.labour, common.expenses, G('Finance'), common.vendors, common.accounts, G('Insights'), common.reports, G('Administration'), N('#/admin', 'settings', 'Users & masters')];
    if (u.role === 'pm') return [...base, G('Operations'), common.projects, common.materials, common.labour, common.expenses, G('Finance'), common.vendors, G('Insights'), common.reports];
    return [...base, G('Finance'), common.vendors, common.accounts, common.expenses, G('Operations'), common.materials, common.labour, common.projects, G('Insights'), common.reports];
  }
  function bottomNav(u, q, path) {
    const items = u.role === 'supervisor'
      ? [['#/site', 'home', 'Home'], ['#/site/entries', 'clipboard', 'Entries', q.mine.length], ['#/site/new', 'plus', 'Add', 0, true], ['#/materials/stock', 'box', 'Stock'], ['menu', 'menu', 'More']]
      : [['#/dashboard', 'dashboard', 'Home'], ['#/approvals', 'inbox', 'Pending', q.total], [u.role === 'accounts' ? '#/payments/new' : '#/expenses/new', 'plus', u.role === 'accounts' ? 'Pay' : 'Add', 0, true], ['#/projects', 'folder', 'Projects'], ['menu', 'menu', 'More']];
    return `<nav class="bottom-nav no-print">${items.map(([h, ic, l, c, fab]) => {
      const active = h !== 'menu' && ('#/' + path).startsWith(h) && (h !== '#/site' || path === 'site');
      return `<a href="${h === 'menu' ? '#' : h}" ${h === 'menu' ? 'data-act="menu"' : ''} class="${active ? 'active' : ''} ${fab ? 'fab' : ''}">${fab ? `<span class="f">${icon(ic, 24)}</span>` : icon(ic, 22)}${fab ? '' : `<span>${l}</span>`}${c ? `<span class="count">${c}</span>` : ''}</a>`;
    }).join('')}</nav>`;
  }

  // ------------------------------------------------------------ login
  const ROLE_INFO = {
    admin: ['shield', 'Admin', 'Owner – all projects, approvals, settings'],
    pm: ['folder', 'Project Manager', 'Costs, approvals, budgets'],
    supervisor: ['hardhat', 'Supervisor', 'Site entries from phone'],
    accounts: ['wallet', 'Accounts', 'Payments, ledgers, bank & cash'],
  };
  // Admin-only build: other roles exist in the data (as PM / supervisor on projects) but cannot sign in here.
  const ADMIN_ONLY = true;
  const HIDE_REPORTS = true;
  App.HIDE_REPORTS = HIDE_REPORTS;
  const canSignIn = (u) => !!u && (!ADMIN_ONLY || u.role === 'admin');
  function loginView() {
    const u = S.db.users.find((x) => x.role === 'admin');
    return `<div class="login">
      <section class="login-art">
        <div class="login-logo"><img src="assets/logo.png" alt="MG Planners"></div>
        <div style="position:relative;z-index:1">
          <h1>Every site, every rupee, one place.</h1>
          <p>The MG Planners construction portal replaces WhatsApp groups and Excel sheets with one record for budgets, materials, labour, expenses, vendors and bank payments.</p>
          <ul>
            <li><span class="tick">✓</span><span><b>Supervisors</b> log material, labour and bills from the site, with photos, even without knowing the price.</span></li>
            <li><span class="tick">✓</span><span><b>Project Managers & Accounts</b> work from one queue: fill costs, approve, pay from the right account.</span></li>
            <li><span class="tick">✓</span><span><b>Management</b> sees budget against actual for every project, with alerts at 80% and 100%.</span></li>
          </ul>
        </div>
        <div class="small" style="color:#bdb7ea;position:relative;z-index:1">Phase 1 · Clickable prototype for design review</div>
      </section>
      <section class="login-panel">
        <form class="login-card" data-form="login" autocomplete="off">
          <h2>Sign in</h2>
          <p class="muted">Sign in to the MG Planners construction portal.</p>
          <div class="stack-sm">
            <div class="field"><label for="lg-user">Username</label><input id="lg-user" name="login" value="${esc(u.login)}"></div>
            <div class="field"><label for="lg-pass">Password</label><input id="lg-pass" name="password" type="password" value="demo123"></div>
            <div class="row between small"><label class="row" style="gap:6px"><input type="checkbox" checked> Keep me signed in</label><a href="#" data-act="forgot">Forgot password?</a></div>
            <button class="btn primary lg block mt" type="submit">Sign in ${icon('arrow', 16)}</button>
          </div>
          <div class="demo-note">${icon('info', 14)} <b>Prototype.</b> Data is MG Planners' real Kristurajapuram sheet, stored only in this browser. Username <b>${esc(u.login)}</b>, password <b>demo123</b>.</div>
        </form>
      </section></div>`;
  }
  App.acts.pickRole = (el) => { sessionStorage.setItem('mgp-login-role', el.dataset.role); render(); };
  App.acts.forgot = () => U.modal('Reset password', `<p>Enter your registered username. A reset link is sent to the email on file.</p><div class="field"><label for="fp">Username</label><input id="fp" placeholder="e.g. supervisor"></div>`,
    { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" data-act="forgotSend">Send reset link</button>` });
  App.acts.forgotSend = () => { U.closeModal(); U.toast('Reset link sent (simulated in prototype)'); };
  App.forms.login = (v) => {
    const u = S.db.users.find((x) => x.login === v.login.trim().toLowerCase());
    if (!u || v.password !== 'demo123') { U.toast('Wrong username or password'); return; }
    if (!canSignIn(u)) { U.toast('Only the Admin login is enabled in this prototype'); return; }
    S.actions.login(u.id);
    App.go(u.role === 'supervisor' ? '#/site' : '#/dashboard');
  };

  // ------------------------------------------------------------ shell
  function shell(u, view, path) {
    const q = S.queues(u);
    const items = nav(u, q).filter((it) => !(HIDE_REPORTS && it.href === '#/reports') && it.g !== (HIDE_REPORTS ? 'Insights' : null));
    const unread = S.myNotifications().filter((n) => !n.readBy.includes(u.id)).length;
    const cur = '#/' + path;
    const isActive = (h) => {
      if (h === '#/site') return path === 'site';
      if (h === '#/materials/stock') return path.startsWith('materials/stock');
      if (h === '#/materials') return path.startsWith('materials') && !path.startsWith('materials/stock');
      return cur === h || cur.startsWith(h + '/');
    };
    return `<div class="shell">
      <aside class="sidebar" id="sidebar">
        <div class="sb-brand"><img src="assets/logo.png" alt="MG Planners"><small>Construction ERP</small></div>
        <nav class="sb-nav">${items.map((it) => it.g ? `<div class="sb-group">${esc(it.g)}</div>` :
          `<a class="sb-link ${isActive(it.href) ? 'active' : ''}" href="${it.href}">${icon(it.icon)}<span>${esc(it.label)}</span>${it.count ? `<span class="count">${it.count}</span>` : ''}</a>`).join('')}</nav>
        <div class="sb-foot stack-sm">
          ${ADMIN_ONLY ? '' : `<button class="btn sm block" data-act="startTour">${icon('play', 14)} Guided demo</button>`}
          <button class="btn sm ghost block" data-act="resetDemo">${icon('refresh', 14)} Reset demo data</button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar no-print">
          <button class="icon-btn mobile-only" data-act="menu" aria-label="Menu">${icon('menu')}</button>
          <div class="title">${view.crumbs ? `<div class="crumbs">${view.crumbs}</div>` : ''}<h1>${esc(view.title)}</h1></div>
          ${view.actions ? `<div class="row hide-sm">${view.actions}</div>` : ''}
          <button class="icon-btn" data-act="notifications" aria-label="Notifications">${icon('bell')}${unread ? `<span class="dot">${unread}</span>` : ''}</button>
          <button class="user-chip" data-act="switchUser" aria-label="Switch user"><span class="avatar ${u.role === 'supervisor' ? 'gold' : ''}">${U.initials(u.name)}</span><div><b>${esc(u.name)}</b><span>${S.ROLE_LABEL[u.role]}</span></div></button>
        </header>
        <main class="content">${view.actions ? `<div class="row wrap mb mobile-only" style="display:none" data-mobile-actions>${view.actions}</div>` : ''}${view.html}</main>
      </div></div>${bottomNav(u, q, path)}`;
  }

  // ------------------------------------------------------------ render
  let lastPath = null;
  function render(keepScroll) {
    const root = document.getElementById('app');
    const { path, query } = parseHash();
    let u = S.me();
    U.closeModal();
    if (u && !canSignIn(u)) { S.actions.logout(); u = null; } // e.g. a non-admin session left over from an older build
    if (!u) {
      if (path !== 'login' && path !== '') { location.hash = '#/login'; return; }
      root.innerHTML = loginView();
      document.title = 'Sign in · MG Planners ERP';
      renderTour();
      return;
    }
    if (path === '' || path === 'login') { location.hash = u.role === 'supervisor' ? '#/site' : '#/dashboard'; return; }
    const m = match(path);
    let view;
    try {
      view = m ? m.fn(m.params, query, u) : null;
    } catch (err) {
      console.error(err);
      view = { title: 'Something went wrong', html: `<div class="alert crit">${icon('alert')}<div>${esc(err.message)}</div></div>` };
    }
    if (!view) view = { title: 'Not found', html: `<div class="card card-b">This page does not exist. <a href="#/dashboard">Go to dashboard</a></div>` };
    if (HIDE_REPORTS && (path === 'reports' || path.startsWith('reports/'))) view = { redirect: '#/dashboard' };
    if (view.redirect) { location.hash = view.redirect; return; }
    App.current = { path, query, view };
    const y = window.scrollY;
    root.innerHTML = shell(u, view, path);
    // fade new pages in; keep in-place refreshes (approve, reject…) still
    if (keepScroll || lastPath === path) root.querySelector('.content').classList.add('static');
    document.title = `${view.title} · MG Planners ERP`;
    const mob = root.querySelector('[data-mobile-actions]');
    if (mob && innerWidth <= 900) mob.style.display = 'flex';
    U.bindPhotoInputs(root);
    if (view.mount) view.mount(root.querySelector('.content'));
    if (keepScroll || lastPath === path) window.scrollTo(0, y); else window.scrollTo(0, 0);
    lastPath = path;
    renderTour();
  }

  // ------------------------------------------------------------ global events
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = App.acts[el.dataset.act];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const v = {};
    new FormData(f).forEach((val, k) => {
      if (k.endsWith('[]')) { const kk = k.slice(0, -2); (v[kk] = v[kk] || []).push(val); } else v[k] = val;
    });
    const fn = App.forms[f.dataset.form];
    if (fn) fn(v, f, e);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { U.closeModal(); closeDrawer(); } });

  App.acts.closeModal = () => U.closeModal();
  App.acts.logout = () => { S.actions.logout(); location.hash = '#/login'; };
  App.acts.menu = () => {
    const sb = document.getElementById('sidebar');
    sb.classList.toggle('open');
    if (sb.classList.contains('open')) setTimeout(() => document.addEventListener('click', function off(ev) { if (!sb.contains(ev.target)) { sb.classList.remove('open'); document.removeEventListener('click', off); } }), 0);
  };
  App.acts.print = () => window.print();
  App.acts.viewPhoto = (el) => U.modal('Photo', `<img src="${el.dataset.src}" alt="Uploaded photo" style="width:100%;border-radius:10px">`, { wide: true });
  App.acts.resetDemo = () => U.modal('Reset demo data?', `<p>This clears every entry made during the demo and reloads MG Planners' original Kristurajapuram data.</p>`,
    { footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn danger" data-act="resetDo">${icon('refresh', 16)} Reset</button>` });
  App.acts.resetDo = () => { const uid = S.session.userId; S.actions.reset(); S.session.userId = uid; U.closeModal(); U.toast('Demo data restored'); render(); };
  App.acts.switchUser = () => {
    const u = S.me();
    if (ADMIN_ONLY) {
      return U.modal('Account', `<div class="list card"><div class="li"><span class="avatar">${U.initials(u.name)}</span><div class="grow"><div class="t1">${esc(u.name)}</div><div class="t2">${S.ROLE_LABEL[u.role]} · All projects</div></div></div></div>`,
        { footer: `<button class="btn danger" data-act="logout">${icon('logout', 16)} Sign out</button>` });
    }
    U.modal('Switch user', `<p class="muted small">In the real portal each person has their own login. For the demo, switch to see another role's view.</p>
      <div class="list card">${S.db.users.map((x) => `<a class="li" href="#" data-act="switchTo" data-id="${x.id}"><span class="avatar ${x.role === 'supervisor' ? 'gold' : ''}">${U.initials(x.name)}</span><div class="grow"><div class="t1">${esc(x.name)} ${x.id === u.id ? '<span class="badge brand">Current</span>' : ''}</div><div class="t2">${S.ROLE_LABEL[x.role]} · ${x.projects.length ? x.projects.map((p) => esc(S.project(p) ? S.project(p).short : p)).join(', ') : 'All projects'}</div></div>${icon('arrow', 16)}</a>`).join('')}</div>`,
    { footer: `<button class="btn danger" data-act="logout">${icon('logout', 16)} Sign out</button>` });
  };
  App.acts.switchTo = (el) => { S.actions.login(el.dataset.id); U.closeModal(); const u = S.me(); App.go(u.role === 'supervisor' ? '#/site' : '#/dashboard'); };

  // notifications drawer
  function closeDrawer() { document.querySelectorAll('.drawer,.overlay.dr').forEach((x) => x.remove()); }
  App.acts.notifications = () => {
    closeDrawer();
    const list = S.myNotifications();
    const u = S.me();
    const ov = document.createElement('div'); ov.className = 'overlay dr'; ov.onclick = closeDrawer;
    const d = document.createElement('aside'); d.className = 'drawer';
    d.innerHTML = `<div class="modal-h"><h2>Notifications</h2><button class="btn sm ghost" data-act="readAll">Mark all read</button><button class="icon-btn" data-act="closeDrawer" aria-label="Close">${icon('x')}</button></div>
      <div class="list" style="overflow-y:auto">${list.length ? list.map((n) => `<a class="li" href="${n.link}" data-act="closeDrawerGo" data-href="${n.link}"><span class="ico ${n.readBy.includes(u.id) ? '' : 'gold'}">${icon('bell', 16)}</span><div class="grow"><div class="t1" style="font-weight:${n.readBy.includes(u.id) ? 500 : 650}">${esc(n.text)}</div><div class="t2">${U.ago(n.ts)}</div></div></a>`).join('')
        : `<div class="empty">${icon('bell', 26)}<div>No notifications yet.<br><span class="small">Approvals, cost-pending entries and budget alerts (80% / 100%) appear here as people work.</span></div></div>`}</div>`;
    document.body.append(ov, d);
  };
  App.acts.closeDrawer = closeDrawer;
  App.acts.closeDrawerGo = (el) => { closeDrawer(); App.go(el.dataset.href); };
  App.acts.readAll = () => { S.markAllRead(); closeDrawer(); render(true); };

  // ------------------------------------------------------------ guided demo tour
  const painter = () => (S.db.vendors.find((v) => v.name.startsWith('Painter')) || {}).id;
  const TOUR = [
    { role: 'supervisor', go: '#/site', h: '1 · Site supervisor on a phone', p: 'Srinivas runs the Kristurajapuram site. Instead of posting in WhatsApp, one tap records whatever just happened at site. (Narrow your browser to see the phone layout.)' },
    { role: 'supervisor', go: '#/site/grn/new', h: '2 · Material arrives – price unknown', p: '50 bags of KCP cement arrive. The supervisor picks the vendor, enters the quantity, photographs the bill and the bags, and ticks "I don\'t know the price". The receipt goes to the Cost Pending queue, so nothing is missed.' },
    { role: 'pm', go: '#/approvals/cost', h: '3 · PM fills the cost', p: 'Prakash (Project Manager) sees every receipt waiting for a price: open it, enter ₹275 a bag, confirm. Site stock, the cement budget and the KCP dealer\'s payable all update together.' },
    { role: 'pm', go: '#/approvals/expenses', h: '4 · Approvals in one queue', p: 'Site expenses and weekly labour wait here with bill photos. The ₹14,000 JCB bill is above the ₹10,000 limit, so after the PM approves it, it also goes to Admin.' },
    { role: 'admin', go: '#/approvals', h: '5 · Owner approves', p: 'MG Sir sees only what needs him: the large expense and the PM\'s budget revision for Subcontract work, which is already over budget.' },
    { role: 'accounts', go: () => `#/vendors/${painter()}`, h: '6 · Accounts pays the right party', p: 'Lakshmi (Accounts) opens the painter\'s ledger: ₹2.8 L billed, ₹2.3 L paid, ₹50,000 overdue more than 90 days. Recording a payment means choosing which account it came from (Axis, SBI, cash or petty cash).' },
    { role: 'accounts', go: '#/accounts', h: '7 · Bank & cash, always reconciled', p: 'Every payment carries a Paid From account, so balances for SBI, Axis, cash and site petty cash are always up to date. These replace the "sft" sheet\'s funds list.' },
    { role: 'admin', go: '#/dashboard', h: '8 · Management view', p: 'Budget vs actual for every project, spend per month, cost heads crossing 80% and 100%, and everything waiting for action, all from the same live data.' },
    { role: 'admin', go: '#/reports/persft', h: '9 · Reports like the MASTER sheet', p: 'The cost-per-sq-ft report recreates your MASTER sheet automatically, alongside 12 standard reports. Each exports to Excel or prints to PDF.' },
  ];
  function renderTour() {
    document.querySelectorAll('.tour').forEach((x) => x.remove());
    if (ADMIN_ONLY) { sessionStorage.removeItem('mgp-tour'); return; } // the tour switches between roles
    const i = +sessionStorage.getItem('mgp-tour');
    if (!sessionStorage.getItem('mgp-tour')) return;
    const s = TOUR[i]; if (!s) return;
    const el = document.createElement('div'); el.className = 'tour no-print';
    el.innerHTML = `<h4>Guided demo · ${i + 1} / ${TOUR.length}</h4><h3 style="margin-bottom:6px">${esc(s.h.replace(/^\d+ · /, ''))}</h3><p>${esc(s.p)}</p>
      <div class="row between mt"><button class="btn sm ghost" data-act="tourEnd">End</button><div class="row"><button class="btn sm" data-act="tourPrev" ${i === 0 ? 'disabled' : ''}>Back</button><button class="btn sm gold" data-act="tourNext">${i === TOUR.length - 1 ? 'Finish' : 'Next'} ${icon('arrow', 14)}</button></div></div>`;
    document.body.appendChild(el);
  }
  function tourGo(i) {
    if (i < 0 || i >= TOUR.length) { sessionStorage.removeItem('mgp-tour'); renderTour(); U.toast('Demo finished – keep exploring'); return; }
    sessionStorage.setItem('mgp-tour', i);
    const s = TOUR[i];
    const u = S.db.users.find((x) => x.role === s.role);
    if (!S.me() || S.me().role !== s.role) S.actions.login(u.id);
    App.go(typeof s.go === 'function' ? s.go() : s.go);
  }
  App.acts.startTour = () => { if (!ADMIN_ONLY) tourGo(0); };
  App.acts.tourNext = () => tourGo(+sessionStorage.getItem('mgp-tour') + 1);
  App.acts.tourPrev = () => tourGo(+sessionStorage.getItem('mgp-tour') - 1);
  App.acts.tourEnd = () => { sessionStorage.removeItem('mgp-tour'); renderTour(); };

  // ------------------------------------------------------------ boot
  window.addEventListener('hashchange', () => render());
  document.addEventListener('DOMContentLoaded', () => { U.initTips(); render(); });
})();
