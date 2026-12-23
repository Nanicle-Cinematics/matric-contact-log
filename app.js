'use strict';
{
const C = Core, KEY = 'photo-order-book-v2', OLD = 'matric-log-v1', OLD_PREFS = 'matric-log-prefs', UI = 'photo-order-book-ui';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { ordered: 'To print', ready: 'Ready', collected: 'Handed over' }, METHOD = { cash: 'Cash', momo: 'MoMo', other: 'Not recorded' };
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let S, ui = Object.assign({ method: 'cash', group: '', more: false }, read(UI)), saveFailed = false;
let view = 'new', draft = null, last = null, openId = null, filter = { q: '', status: '', group: '' }, confirmDelete = false;

function load() {
  const saved = read(KEY);
  // First open after the update: bring over contacts from the old version. The old copy is left alone.
  S = saved ? C.cleanState(saved) : C.migrate(read(OLD), read(OLD_PREFS)) || C.cleanState(null);
  if (!saved && S.events.length) save();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); saveFailed = false; }
  catch { saveFailed = true; toast('This phone could not save. Save a backup file now.'); }
  return !saveFailed;
}
const saveUI = () => { try { localStorage.setItem(UI, JSON.stringify(ui)); } catch {} };
const event = () => S.events.find(e => e.id === S.current);
const orders = () => Object.values(S.orders).filter(o => o.eventId === S.current);
const touch = o => { o.updatedAt = Date.now(); S.orders[o.id] = o; save(); };
const unsaved = () => Object.values(S.orders).filter(o => o.updatedAt > S.lastBackup).length;
const niceDate = d => new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

let timer;
function toast(msg, undo) {
  const t = $('#toast'), b = $('button', t); (($('#dlg').open && $('#dlg')) || document.body).append(t);
  $('span', t).textContent = msg; b.hidden = !undo; b.onclick = () => { t.hidden = true; undo(); }; t.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 3500);
}

/* ---------- shell ---------- */
function render() {
  const ready = !!event();
  $('#bar').hidden = !ready;
  if (!ready) { renderSetup(); return; }
  $('#event').innerHTML = S.events.map(e => `<option value="${esc(e.id)}"${e.id === S.current ? ' selected' : ''}>${esc(e.name)}</option>`).join('') + '<option value="+">New event…</option>';
  $$('nav button').forEach(b => b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  ({ new: renderForm, orders: renderOrders, summary: renderSummary, settings: renderSettings })[view]();
}
function go(v) { if (v !== 'new' && draft && draft.id) draft = null; view = v; confirmDelete = false; render(); scrollTo(0, 0); }

const priceRow = (p = {}) => `<div class="price"><input data-p="name" placeholder="Size, e.g. A4" aria-label="Size or package" value="${esc(p.name)}"><input data-p="price" type="number" inputmode="decimal" min="0" step="any" placeholder="GH₵" aria-label="Price in cedis" value="${p.price || ''}"><button type="button" data-act="drop-price" aria-label="Remove this size">×</button></div>`;
const readPrices = root => $$('.price', root).map(r => ({ name: C.text($('[data-p=name]', r).value, 60), price: C.num($('[data-p=price]', r).value) })).filter(p => p.name || p.price).map(p => ({ name: p.name || 'Print', price: p.price }));

function renderSetup() {
  const first = !S.events.length, prev = S.events[S.events.length - 1];
  $('#main').innerHTML = `<form class="setup f" id="setup" novalidate>
    <div><h1>${first ? 'Set up your event' : 'New event'}</h1><p class="hint">Each event has its own orders, ticket numbers and prices.</p></div>
    <div><label for="en">Event name</label><input id="en" placeholder="e.g. KTU Matriculation"></div>
    <div><label for="ed">Date</label><input id="ed" type="date" value="${C.day(Date.now())}"></div>
    <div><span class="lab">Sizes and prices</span><div id="prices">${(prev && prev.prices.length ? prev.prices : [{}, {}]).map(priceRow).join('')}</div>
      <button type="button" class="link" data-act="add-price">Add another size</button></div>
    <p class="err" role="alert"></p>
    <div class="acts"><button class="primary">Create event</button>${first ? '<button type="button" data-act="restore">Restore a backup</button>' : '<button type="button" data-act="cancel-event">Cancel</button>'}</div>
    ${first ? '<p class="hint">Everything you enter stays on this phone, in this browser.</p>' : ''}</form>`;
}

/* ---------- order form ---------- */
function newDraft() {
  const rows = event().prices.map(p => ({ ...p, qty: 0 }));
  if (rows.length === 1) rows[0].qty = 1;
  if (!rows.length) rows.push({ name: '', price: 0, qty: 1, custom: true });
  return { rows, name: '', phone: '', group: ui.group, shot: '', email: '', notes: '', marketing: false, amount: '', method: ui.method, ref: '' };
}
function editDraft(o) {
  const rows = event().prices.map(p => ({ ...p, qty: 0 }));
  o.items.forEach(i => { const r = rows.find(x => !x.qty && x.name === i.name && x.price === i.price); if (r) r.qty = i.qty; else rows.push({ ...i, custom: true }); });
  return { ...o, rows };
}
const rowHTML = (r, i) => `<div class="pr" data-i="${i}">${r.custom
  ? `<div class="cus"><input data-r="name" placeholder="Size" aria-label="Size" value="${esc(r.name)}"><input data-r="price" type="number" inputmode="decimal" min="0" step="any" placeholder="GH₵" aria-label="Price in cedis" value="${r.price || ''}"></div>`
  : `<div>${esc(r.name)}<br><small>${C.money(r.price)}</small></div>`}
  <div class="step"><button type="button" data-step="-1" aria-label="One fewer ${esc(r.name || 'print')}">−</button><input data-r="qty" type="number" inputmode="numeric" min="0" max="999" aria-label="Number of ${esc(r.name || 'prints')}" value="${r.qty}"><button type="button" data-step="1" aria-label="One more ${esc(r.name || 'print')}">+</button></div></div>`;
const draftTotal = () => C.round(draft.rows.reduce((s, r) => s + r.qty * r.price, 0));

function notices() {
  let h = '';
  if (saveFailed) h += '<div class="notice warn"><div><b>This phone is not saving.</b> Use Chrome or Safari outside private mode, and save a backup now.</div><button type="button" data-act="backup">Save backup</button></div>';
  else if (unsaved() >= 20) h += `<div class="notice warn"><div>${unsaved()} orders are not in a backup yet.</div><button type="button" data-act="backup">Save backup</button></div>`;
  return h;
}
function renderForm() {
  draft = draft || newDraft();
  const d = draft, ed = !!d.id, o = last && S.orders[last];
  $('#main').innerHTML = `${notices()}${!ed && o && o.eventId === S.current ? `<div class="notice done"><div>Saved <b>${C.ticket(o.ticket)}</b> for ${esc(o.name)}</div><button type="button" data-open="${esc(o.id)}">Show ticket</button>${waLink(o, 'receipt', 'Send receipt')}</div>` : ''}
  <div class="top"><h1>${ed ? 'Edit order' : 'New order'}</h1><span class="tno">Ticket ${C.ticket(ed ? d.ticket : C.nextTicket(S, S.current))}</span></div>
  <form class="order" id="order" novalidate autocomplete="off">
    <div class="f">
      <div><label for="name">Full name</label><input id="name" data-d="name" autocapitalize="words" enterkeyhint="next" value="${esc(d.name)}"></div>
      <div><label for="phone">Phone or WhatsApp</label><input id="phone" data-d="phone" type="tel" inputmode="tel" enterkeyhint="next" value="${esc(d.phone)}"></div>
      <div><label for="group">Programme or group</label><input id="group" data-d="group" list="groups" autocapitalize="words" value="${esc(d.group)}"><datalist id="groups">${groups().map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>
      <details${ed || ui.more ? ' open' : ''} id="more"><summary>Photo number, email and notes</summary><div class="f">
        <div><label for="shot">Photo numbers</label><input id="shot" data-d="shot" placeholder="e.g. 0412–0418" value="${esc(d.shot)}"></div>
        <div><label for="email">Email</label><input id="email" data-d="email" type="email" autocapitalize="off" value="${esc(d.email)}"></div>
        <div><label for="notes">Notes</label><textarea id="notes" data-d="notes">${esc(d.notes)}</textarea></div>
        <label class="check"><input type="checkbox" id="marketing"${d.marketing ? ' checked' : ''}>Customer agrees to hear about future events</label></div></details>
    </div>
    <div class="f">
      <div><span class="lab">Prints</span><div id="rows">${d.rows.map(rowHTML).join('')}</div><button type="button" class="link" data-act="add-row">Add a different size</button></div>
      ${ed ? '<p class="hint">To change payments, open the order after saving.</p>' : `<div><label for="amount">Paid now, GH₵</label><div class="pay"><input id="amount" data-d="amount" type="number" inputmode="decimal" min="0" step="any" placeholder="0" value="${esc(d.amount)}"><button type="button" data-act="full">Paid in full</button></div></div>
      <div class="two"><div class="seg" role="radiogroup" aria-label="Payment method">${['cash', 'momo'].map(m => `<label><input type="radio" name="method" value="${m}"${d.method === m ? ' checked' : ''}><span>${METHOD[m]}</span></label>`).join('')}</div>
      <input data-d="ref" id="ref" placeholder="Transaction ID" aria-label="MoMo transaction ID" value="${esc(d.ref)}"${d.method === 'momo' ? '' : ' hidden'}></div>`}
    </div>
    <p class="err" role="alert"></p>
    <div class="save"><div class="sum" id="sum" aria-live="polite"></div>${ed ? '<button type="button" data-act="cancel-edit">Cancel</button>' : ''}<button class="primary">${ed ? 'Save changes' : 'Save order'}</button></div>
  </form>`;
  updateSum();
}
function updateSum() {
  const t = draftTotal(), p = draft.id ? C.paid(draft) : C.num(draft.amount), due = Math.max(0, C.round(t - p));
  $('#sum').innerHTML = `<b>${C.money(t)}</b><br><small class="${due ? 'due' : ''}">${due ? C.money(due) + ' still owed' : t ? 'Fully paid' : 'No prints yet'}</small>`;
}
const groups = () => [...new Set(orders().map(o => o.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));

let dupOK = '';
function submitOrder() {
  const d = draft, err = (m, id) => { $('.err').textContent = m; if (id) $('#' + id).focus(); };
  if (!d.name.trim()) return err('Add the customer’s name.', 'name');
  if (C.digits(d.phone).length < 9) return err('Add a phone number with at least 9 digits.', 'phone');
  const n = C.waNumber(d.phone), twin = orders().find(o => o.id !== d.id && C.waNumber(o.phone) === n);
  if (twin && dupOK !== n && !(d.id && C.waNumber(S.orders[d.id].phone) === n)) { dupOK = n; return err(`${C.ticket(twin.ticket)} ${twin.name} already has this number. Save again to keep both.`); }
  const items = d.rows.filter(r => r.qty > 0), old = d.id && S.orders[d.id], now = Date.now(), amount = C.num(d.amount);
  const o = C.cleanOrder({ ...(old || { id: C.uid(), eventId: S.current, ticket: C.nextTicket(S, S.current), createdAt: now, status: 'ordered',
    payments: amount ? [{ amount, method: d.method, ref: d.method === 'momo' ? d.ref : '', at: now }] : [] }),
    name: d.name, phone: d.phone, group: d.group, shot: d.shot, email: d.email, notes: d.notes, marketing: d.marketing, items });
  if (!old) { event().lastTicket = o.ticket; ui.group = o.group; ui.method = d.method; saveUI(); last = o.id; }
  touch(o); draft = null; dupOK = '';
  if (old) { go('orders'); openOrder(o.id); } else { render(); scrollTo(0, 0); if (matchMedia('(min-width:821px)').matches) $('#name').focus(); }
}

/* ---------- orders ---------- */
const moneyCell = o => { const p = C.payState(o); return p === 'paid' ? '<span class="okk">Paid</span>' : p === 'none' ? '<small>No price</small>' : `<span class="due">Owes ${C.money(C.owed(o))}</span>`; };
function found() {
  const q = filter.q.trim().toLowerCase(), tq = /^#?\d{1,5}$/.test(q) ? parseInt(q.replace('#', ''), 10) : 0, qd = C.digits(q), phoneQ = /^[+\d\s()-]+$/.test(q) && qd.length > 3;
  return orders().filter(o => (!filter.group || o.group === filter.group) && (!filter.status || (filter.status === 'owing' ? C.owed(o) > 0 : o.status === filter.status)) &&
    (!q || (tq && o.ticket === tq) || (!q.startsWith('#') && ([o.name, o.group, o.shot, o.email, o.notes, ...o.payments.map(p => p.ref)].join(' ').toLowerCase().includes(q) || (phoneQ && (C.digits(o.phone).includes(qd) || C.waNumber(o.phone).includes(qd.replace(/^0+/, ''))))))))
    .sort((a, b) => (tq ? (b.ticket === tq) - (a.ticket === tq) : 0) || b.ticket - a.ticket);
}
function renderOrders() {
  const g = groups(); if (filter.group && !g.includes(filter.group)) filter.group = '';
  $('#main').innerHTML = `<div class="top"><h1>Orders</h1><small id="count"></small></div>
  <div class="find"><input type="search" id="q" placeholder="Ticket, name or phone" aria-label="Search orders" value="${esc(filter.q)}">
    <select id="fs" aria-label="Show">${[['', 'All orders'], ['owing', 'Owes money'], ['ordered', 'To print'], ['ready', 'Ready'], ['collected', 'Handed over']].map(([v, l]) => `<option value="${v}"${filter.status === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
    <select id="fg" aria-label="Group"><option value="">All groups</option>${g.map(x => `<option${filter.group === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
  <div class="list" id="list"></div>`;
  renderList();
}
function renderList() {
  const all = orders().length, list = found(), due = C.round(list.reduce((s, o) => s + C.owed(o), 0));
  $('#count').textContent = all ? `${list.length === all ? all : list.length + ' of ' + all} · ${C.money(due)} owed` : '';
  $('#list').innerHTML = list.map(o => `<button type="button" class="row" data-open="${esc(o.id)}"><b class="num">${C.ticket(o.ticket)}</b><span class="n">${esc(o.name)}<small>${esc(o.group || o.phone)}</small></span><span class="i">${esc(C.itemText(o) || 'No prints')}</span><span class="st ${o.status}">${STATUS[o.status]}</span><span class="m">${moneyCell(o)}</span></button>`).join('')
    || `<div class="empty"><b>${all ? 'No orders match' : 'No orders yet'}</b>${all ? 'Try another search or filter.' : 'Your first order will appear here.'}</div>`;
}
const waLink = (o, kind, label) => { const n = C.waNumber(o.phone), e = S.events.find(x => x.id === o.eventId); return n.length >= 10 ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(C.fill(S.templates[kind], o, e, S.business))}">${label}</a>` : ''; };

function openOrder(id) { openId = id; renderSheet(); if (!$('#dlg').open) $('#dlg').showModal(); }
function renderSheet() {
  const o = S.orders[openId]; if (!o) { $('#dlg').close(); return; }
  const due = C.owed(o), t = $('#toast'); document.body.append(t);
  $('#dlg').innerHTML = `<div class="tk"><div class="no">${C.ticket(o.ticket)}</div><button type="button" data-act="close">Close</button><div class="nm">${esc(o.name)}</div><small>${esc([o.group, event().name].filter(Boolean).join(' · '))}</small></div>
  <div class="sheet">
    <div><table><tbody>${o.items.map(i => `<tr><td>${i.qty} × ${esc(i.name)}</td><td class="r">${C.money(i.qty * i.price)}</td></tr>`).join('') || '<tr><td>No prints ordered</td><td></td></tr>'}
      <tr class="t"><td>Total</td><td class="r">${C.money(C.total(o))}</td></tr><tr><td>Paid</td><td class="r">${C.money(C.paid(o))}</td></tr><tr class="t"><td>Balance</td><td class="r ${due ? 'due' : 'okk'}">${C.money(due)}</td></tr></tbody></table></div>
    <div><h2>Progress</h2><div class="seg" role="radiogroup" aria-label="Progress">${C.STATUSES.map(s => `<label><input type="radio" name="status" value="${s}"${o.status === s ? ' checked' : ''}><span>${STATUS[s]}</span></label>`).join('')}</div>${o.status === 'collected' && due ? `<p class="hint due">Handed over with ${C.money(due)} still owed.</p>` : ''}</div>
    <div><h2>Payments</h2>${o.payments.length ? `<table><tbody>${o.payments.map(p => `<tr><td>${METHOD[p.method]}${p.ref ? ' ' + esc(p.ref) : ''}<br><small>${C.clock(p.at)}</small></td><td class="r">${C.money(p.amount)}</td><td class="r"><button type="button" class="rm" data-unpay="${esc(p.id)}" aria-label="Remove payment of ${C.money(p.amount)}">Remove</button></td></tr>`).join('')}</tbody></table>` : ''}
      ${due ? `<form id="payform" class="f" style="gap:10px;margin-top:10px" novalidate><div class="two"><input id="pa" type="number" inputmode="decimal" min="0" step="any" aria-label="Amount in cedis" value="${due}"><div class="seg" role="radiogroup" aria-label="Payment method">${['cash', 'momo'].map(m => `<label><input type="radio" name="pm" value="${m}"${ui.method === m ? ' checked' : ''}><span>${METHOD[m]}</span></label>`).join('')}</div></div>
      <input id="pr" placeholder="MoMo transaction ID" aria-label="MoMo transaction ID"${ui.method === 'momo' ? '' : ' hidden'}><button class="primary">Record payment</button></form>` : ''}</div>
    <div><h2>Contact</h2><p>${esc(o.phone)}${o.email ? '<br>' + esc(o.email) : ''}${o.shot ? '<br>Photos ' + esc(o.shot) : ''}${o.notes ? '<br>' + esc(o.notes).replace(/\n/g, '<br>') : ''}</p>
      <div class="acts">${waLink(o, 'receipt', 'Send receipt')}${due ? waLink(o, 'reminder', 'Send reminder') : ''}${waLink(o, 'ready', 'Photos ready')}</div><p class="hint">Opens WhatsApp with the message written. You press send.</p></div>
    <div class="acts"><button type="button" data-act="edit">Edit order</button><button type="button" class="danger" data-act="delete">Delete</button></div>
  </div>`;
}

/* ---------- summary ---------- */
function renderSummary() {
  const s = C.summary(orders()), m = k => C.money(s.methods[k]), t = k => C.money(s.today[k]);
  const size = Object.entries(s.sizes).sort((a, b) => b[1].all - a[1].all), grp = Object.entries(s.groups).sort((a, b) => b[1].people - a[1].people);
  $('#main').innerHTML = `${notices()}<div class="top"><h1>${esc(event().name)}</h1><small>${niceDate(event().date)}</small><div class="r"><button type="button" data-act="print"${s.people ? '' : ' disabled'}>Print order sheet</button><button type="button" data-act="csv"${s.people ? '' : ' disabled'}>Spreadsheet</button></div></div>
  <div class="figs"><div><b>${C.money(s.sales)}</b><span>ordered by ${s.people} ${s.people === 1 ? 'customer' : 'customers'}</span></div><div><b>${C.money(s.paid)}</b><span>collected</span></div><div><b class="${s.owed ? 'due' : ''}">${C.money(s.owed)}</b><span>owed by ${s.owing}</span></div><div><b>${s.prints}</b><span>prints ordered</span></div></div>
  <div class="cols">
    <div><h2>Money collected</h2><table><thead><tr><th>Method</th><th class="r">Today</th><th class="r">Whole event</th></tr></thead><tbody>
      <tr><td>Cash</td><td class="r">${t('cash')}</td><td class="r">${m('cash')}</td></tr><tr><td>MoMo</td><td class="r">${t('momo')}</td><td class="r">${m('momo')}</td></tr>
      ${s.methods.other ? `<tr><td>Not recorded</td><td class="r">${t('other')}</td><td class="r">${m('other')}</td></tr>` : ''}<tr class="t"><td>Total</td><td class="r">${C.money(s.today.cash + s.today.momo + s.today.other)}</td><td class="r">${C.money(s.paid)}</td></tr></tbody></table></div>
    <div><h2>Prints by size</h2>${size.length ? `<table><thead><tr><th>Size</th><th class="r">Ordered</th><th class="r">Still to print</th></tr></thead><tbody>${size.map(([n, x]) => `<tr><td>${esc(n)}</td><td class="r">${x.all}</td><td class="r">${x.todo}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No prints ordered yet.</p>'}</div>
    <div><h2>Order progress</h2><table><tbody>${C.STATUSES.map(k => `<tr><td>${STATUS[k]}</td><td class="r">${s.status[k]}</td></tr>`).join('')}</tbody></table></div>
    <div><h2>By group</h2>${grp.length ? `<table><thead><tr><th>Group</th><th class="r">Customers</th><th class="r">Prints</th><th class="r">Owed</th></tr></thead><tbody>${grp.map(([n, x]) => `<tr><td>${esc(n)}</td><td class="r">${x.people}</td><td class="r">${x.prints}</td><td class="r">${C.money(x.owed)}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No customers yet.</p>'}</div>
  </div>`;
}
function printSheet() {
  const s = C.summary(orders()), list = orders().sort((a, b) => (a.group || '~').localeCompare(b.group || '~') || a.ticket - b.ticket);
  $('#print').innerHTML = `<h1>${esc(event().name)}, ${niceDate(event().date)}</h1><p>${esc(S.business.name)}</p>
  <table><thead><tr><th>Size</th><th class="r">Ordered</th><th class="r">Still to print</th></tr></thead><tbody>${Object.entries(s.sizes).map(([n, x]) => `<tr><td>${esc(n)}</td><td class="r">${x.all}</td><td class="r">${x.todo}</td></tr>`).join('')}</tbody></table>
  <table><thead><tr><th>Ticket</th><th>Name</th><th>Group</th><th>Order</th><th>Photos</th><th>Status</th><th class="r">Balance</th></tr></thead><tbody>${list.map(o => `<tr><td>${C.ticket(o.ticket)}</td><td>${esc(o.name)}</td><td>${esc(o.group)}</td><td>${esc(C.itemText(o))}</td><td>${esc(o.shot)}</td><td>${STATUS[o.status]}</td><td class="r">${C.money(C.owed(o))}</td></tr>`).join('')}</tbody></table>`;
  print();
}

/* ---------- settings ---------- */
function renderSettings() {
  const e = event(), n = unsaved(), total = Object.keys(S.orders).length, here = orders().length;
  $('#main').innerHTML = `<div class="top"><h1>Settings</h1></div>
  <section class="set first"><div><h2>Backup</h2><small>${!total ? 'Nothing to back up yet.' : S.lastBackup ? `Last saved ${C.clock(S.lastBackup)}. ${n ? n + (n === 1 ? ' order has' : ' orders have') + ' changed since.' : 'Up to date.'}` : 'You have not saved a backup yet.'}</small></div>
    <div><div class="acts"><button type="button" class="primary" data-act="backup"${total ? '' : ' disabled'}>Save backup file</button><button type="button" data-act="restore">Restore a backup</button></div>
    <p class="hint">Orders live only on this phone. Send the backup to yourself after every event. Restoring adds missing orders and never removes any.</p></div></section>
  <section class="set"><div><h2>This event</h2><small>Price changes apply to new orders only.</small></div>
    <form id="evform" class="f" novalidate><div class="two"><div><label for="en">Name</label><input id="en" value="${esc(e.name)}"></div><div><label for="ed">Date</label><input id="ed" type="date" value="${e.date}"></div></div>
    <div><span class="lab">Sizes and prices</span><div id="prices">${(e.prices.length ? e.prices : [{}]).map(priceRow).join('')}</div><button type="button" class="link" data-act="add-price">Add another size</button></div>
    <div class="acts"><button class="primary">Save event</button></div></form></section>
  <section class="set"><div><h2>Your business</h2><small>Used in customer messages.</small></div>
    <form id="bizform" class="f" novalidate><div class="two"><div><label for="bn">Business name</label><input id="bn" value="${esc(S.business.name)}"></div><div><label for="bm">MoMo number and name</label><input id="bm" value="${esc(S.business.momo)}"></div></div>
    ${[['receipt', 'Receipt message'], ['reminder', 'Balance reminder'], ['ready', 'Photos ready message']].map(([k, l]) => `<div><label for="t-${k}">${l}</label><textarea id="t-${k}" rows="4">${esc(S.templates[k])}</textarea></div>`).join('')}
    <p class="hint">Words in curly brackets are filled in for each customer: {name}, {event}, {ticket}, {items}, {total}, {paid}, {balance}, {momo}, {business}.</p>
    <div class="acts"><button class="primary">Save messages</button><button type="button" data-act="reset-messages">Use the standard messages</button></div></form></section>
  <section class="set"><div><h2>Delete event</h2><small>Removes customer details you no longer need.</small></div>
    <div>${confirmDelete ? `<p><b>Delete ${esc(e.name)} and its ${here} ${here === 1 ? 'order' : 'orders'} from this phone?</b> This cannot be undone.</p><div class="acts"><button type="button" class="danger" data-act="delete-event">Delete permanently</button><button type="button" data-act="keep-event">Keep it</button></div>`
      : '<div class="acts"><button type="button" class="danger" data-act="ask-delete">Delete this event</button></div>'}</div></section>`;
}

/* ---------- files ---------- */
async function give(body, name, type) {
  const file = new File([body], name, { type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}
async function backup() {
  const at = Date.now();
  // Saved as .txt because phones refuse to share .json files.
  if (await give(JSON.stringify({ app: 'photo-order-book', savedAt: at, ...S }), `photo-orders-backup-${C.day(at)}.txt`, 'text/plain')) { S.lastBackup = at; save(); render(); toast('Backup file created'); }
}
async function restore(file) {
  let body; try { body = await file.text(); } catch { return toast('That file could not be read'); }
  let data = null; try { data = JSON.parse(body); } catch {}
  let r = null;
  if (data && data.app === 'photo-order-book') r = C.merge(S, data);
  else if (!data) {
    const temp = !event() && C.cleanEvent({ id: 'first-event', name: 'Matriculation' });
    if (temp) { S.events.push(temp); S.current = temp.id; }
    r = C.importLegacyCSV(S, S.current, body);
    if (!r && temp) { S.events = []; S.current = ''; }
  }
  if (!r) return toast('That is not a Photo Order Book backup');
  draft = null; save(); render();
  toast(`${r.added} added, ${r.updated} updated, ${r.skipped} already here`);
}

/* ---------- events ---------- */
const actions = {
  'add-price': () => { $('#prices').insertAdjacentHTML('beforeend', priceRow()); $$('#prices [data-p=name]').pop().focus(); },
  'drop-price': b => b.closest('.price').remove(),
  'cancel-event': render,
  'add-row': () => { draft.rows.push({ name: '', price: 0, qty: 1, custom: true }); $('#rows').insertAdjacentHTML('beforeend', rowHTML(draft.rows[draft.rows.length - 1], draft.rows.length - 1)); $$('#rows [data-r=name]').pop().focus(); },
  full: () => { const t = draftTotal(); if (!t) { $('.err').textContent = 'Add the prints first.'; return; } draft.amount = String(t); $('#amount').value = t; updateSum(); },
  'cancel-edit': () => { draft = null; go('orders'); },
  close: () => $('#dlg').close(),
  edit: () => { draft = editDraft(S.orders[openId]); $('#dlg').close(); view = 'new'; render(); scrollTo(0, 0); },
  delete: () => { const o = S.orders[openId]; delete S.orders[openId]; save(); $('#dlg').close(); render(); toast(`Deleted ${C.ticket(o.ticket)} ${o.name}`, () => { touch(o); render(); }); },
  backup, restore: () => $('#file').click(), print: printSheet,
  csv: () => give(C.toCSV(orders()), `${event().name.replace(/[^\w-]+/g, '-').toLowerCase()}-orders.csv`, 'text/csv'),
  'reset-messages': () => { S.templates = { ...C.TEMPLATES }; save(); render(); toast('Standard messages restored'); },
  'ask-delete': () => { confirmDelete = true; renderSettings(); $('[data-act=keep-event]').focus(); },
  'keep-event': () => { confirmDelete = false; renderSettings(); },
  'delete-event': () => {
    const id = S.current; for (const k of Object.keys(S.orders)) if (S.orders[k].eventId === id) delete S.orders[k];
    S.events = S.events.filter(e => e.id !== id); S.current = (S.events[0] || {}).id || ''; draft = null; last = null; save();
    // The old version's copy holds the same people, so it goes too.
    if (id === 'first-event') try { localStorage.removeItem(OLD); } catch {}
    go('settings'); toast('Event deleted');
  },
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.view) { if (b.dataset.view === 'new' && draft && draft.id) draft = null; return go(b.dataset.view); }
  if (b.dataset.open) return openOrder(b.dataset.open);
  if (b.dataset.act) return actions[b.dataset.act](b);
  if (b.dataset.step) { const el = b.closest('.pr'), r = draft.rows[el.dataset.i]; r.qty = Math.max(0, Math.min(999, r.qty + +b.dataset.step)); $('[data-r=qty]', el).value = r.qty; return updateSum(); }
  if (b.dataset.unpay) { const o = S.orders[openId], keep = o.payments; o.payments = keep.filter(p => p.id !== b.dataset.unpay); touch(o); renderSheet(); render(); toast('Payment removed', () => { o.payments = keep; touch(o); if ($('#dlg').open) renderSheet(); render(); }); }
});
document.addEventListener('input', ev => {
  const t = ev.target, d = t.dataset;
  if (d.d) { draft[d.d] = t.value; if (d.d === 'amount') updateSum(); }
  if (d.r) { const r = draft.rows[t.closest('.pr').dataset.i]; r[d.r] = d.r === 'name' ? t.value : d.r === 'price' ? C.num(t.value) : Math.min(999, C.int(t.value)); updateSum(); }
  if (t.id === 'marketing') draft.marketing = t.checked;
  if (t.id === 'q') { filter.q = t.value; renderList(); }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'event') { if (t.value === '+') { $$('nav button').forEach(b => b.removeAttribute('aria-current')); renderSetup(); t.value = S.current; } else { S.current = t.value; draft = null; last = null; filter = { q: '', status: '', group: '' }; confirmDelete = false; save(); render(); } }
  if (t.id === 'fs') { filter.status = t.value; renderList(); }
  if (t.id === 'fg') { filter.group = t.value; renderList(); }
  if (t.name === 'method') { draft.method = t.value; $('#ref').hidden = t.value !== 'momo'; }
  if (t.name === 'pm') { ui.method = t.value; saveUI(); $('#pr').hidden = t.value !== 'momo'; }
  if (t.name === 'status') { const o = S.orders[openId]; o.status = t.value; touch(o); renderSheet(); $(`#dlg [name=status][value=${o.status}]`).focus(); render(); }
  if (t.id === 'file' && t.files[0]) { restore(t.files[0]); t.value = ''; }
});
document.addEventListener('toggle', ev => { if (ev.target.id === 'more' && !(draft && draft.id)) { ui.more = ev.target.open; saveUI(); } }, true);
document.addEventListener('submit', ev => {
  ev.preventDefault(); const id = ev.target.id;
  if (id === 'order') submitOrder();
  if (id === 'setup') {
    const name = $('#en').value.trim(); if (!name) { $('.err').textContent = 'Give the event a name.'; $('#en').focus(); return; }
    const e = C.cleanEvent({ name, date: $('#ed').value, prices: readPrices(ev.target) }); S.events.unshift(e); S.current = e.id; draft = null; last = null; filter = { q: '', status: '', group: '' }; ui.group = ''; save(); go('new');
  }
  if (id === 'evform') { const e = event(); e.name = C.text($('#en').value, 120) || e.name; e.date = $('#ed').value || e.date; e.prices = readPrices(ev.target); draft = null; save(); render(); toast('Event saved'); }
  if (id === 'bizform') { S.business = { name: C.text($('#bn').value, 120), momo: C.text($('#bm').value, 120) }; for (const k of Object.keys(C.TEMPLATES)) S.templates[k] = $('#t-' + k).value.trim() || C.TEMPLATES[k]; save(); render(); toast('Messages saved'); }
  if (id === 'payform') { const o = S.orders[openId], amount = C.num($('#pa').value); if (!amount) { $('#pa').focus(); return; } o.payments.push({ id: C.uid(), amount, method: ui.method, ref: ui.method === 'momo' ? C.text($('#pr').value, 60) : '', at: Date.now() }); touch(o); renderSheet(); render(); toast(`${C.money(amount)} recorded`); }
});
$('#dlg').addEventListener('close', () => document.body.append($('#toast')));
$('#dlg').addEventListener('click', ev => { if (ev.target === $('#dlg')) $('#dlg').close(); });
// The app open in a second tab: pick up its changes instead of overwriting them.
addEventListener('storage', ev => { if (ev.key === KEY && ev.newValue) { S = C.cleanState(JSON.parse(ev.newValue)); if (view !== 'new' && view !== 'settings') render(); if ($('#dlg').open) renderSheet(); } });

load(); render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
