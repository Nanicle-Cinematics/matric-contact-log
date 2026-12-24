'use strict';
{
const C = Core, KEY = 'photo-order-book-v2', OLD = 'matric-log-v1', OLD_PREFS = 'matric-log-prefs', UI = 'photo-order-book-ui';
// Used wherever no business name has been typed in Settings.
const BRAND = 'Nanicle Cinematics', LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="logo" aria-hidden="true"><path fill="#3d1f5e" d="M41.66 6.8 66 52V9.01A44 44 0 0 1 58.34 93.2L34 48V90.99A44 44 0 0 1 41.66 6.8Z"/><circle cx="58.5" cy="17" r="6" fill="#e8b210"/></svg>';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { ordered: 'To print', ready: 'Ready', collected: 'Handed over' }, METHOD = { cash: 'Cash', momo: 'MoMo', other: 'Not recorded' };
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let S, ui = Object.assign({ method: 'cash', group: '', more: false }, read(UI)), saveFailed = false;
let view = 'new', draft = null, last = null, openId = null, paying = false, filter = { q: '', status: '', group: '' }, confirmDelete = false;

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
const when = t => { const d = C.day(t), h = C.clock(t).slice(-5); return (d === C.day(Date.now()) ? 'Today' : d === C.day(Date.now() - 864e5) ? 'Yesterday' : niceDate(d)) + ' ' + h; };
const icon = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = { chat: 'M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12z', phone: 'M6 3h3l1.5 5-2 1.5a12 12 0 0 0 6 6l1.5-2 5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z', close: 'M6 6l12 12M18 6L6 18', search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM20 20l-4-4', print: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z', sheet: 'M5 3h14v18H5zM5 9h14M5 15h14M11 9v12' };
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
    ${first ? `<div class="hello">${LOGO}<b>${BRAND}</b></div>` : ''}<div><h1>${first ? 'Set up your event' : 'New event'}</h1><p class="hint">Each event has its own orders, ticket numbers and prices.</p></div>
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
  : `<div><b>${esc(r.name)}</b><small>${C.money(r.price)}</small></div>`}
  ${r.qty || r.custom ? `<div class="step"><button type="button" data-step="-1" aria-label="One fewer ${esc(r.name || 'print')}">−</button><input data-r="qty" type="number" inputmode="numeric" min="0" max="999" aria-label="Number of ${esc(r.name || 'prints')}" value="${r.qty}"><button type="button" data-step="1" aria-label="One more ${esc(r.name || 'print')}">+</button></div>` : `<button type="button" class="soft" data-step="1" aria-label="Add ${esc(r.name)}">Add</button>`}</div>`;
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
  $('#main').innerHTML = `${notices()}${!ed && o && o.eventId === S.current ? `<div class="saved" role="status"><div class="no">${C.ticket(o.ticket)}</div><div><b>${esc(o.name)}</b><small>${C.owed(o) ? C.money(C.owed(o)) + ' to collect' : C.total(o) ? 'Paid in full' : 'Order saved'}</small></div><div class="acts">${waLink(o, 'receipt', icon(I.chat) + 'Send receipt')}<button type="button" data-open="${esc(o.id)}">View order</button></div></div>` : ''}
  <div class="top"><h1>${ed ? 'Edit order' : 'New order'}</h1><span class="tno"><span class="sr">Ticket </span>${C.ticket(ed ? d.ticket : C.nextTicket(S, S.current))}</span></div>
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
      <div><h2>Prints</h2><div id="rows">${d.rows.map(rowHTML).join('')}</div><button type="button" class="link" data-act="add-row">Add a different size</button></div>
      ${ed ? '<p class="hint">To change payments, open the order after saving.</p>' : `<div><h2>Payment</h2><label for="amount">Paid now, GH₵</label><div class="pay"><input id="amount" data-d="amount" type="number" inputmode="decimal" min="0" step="any" placeholder="0" value="${esc(d.amount)}"><button type="button" class="soft" data-pay="0.5">Half</button><button type="button" class="soft" data-pay="1">Full</button></div></div>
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
const moneyCell = o => { const p = C.payState(o); return p === 'paid' ? '<span class="okk">Paid</span>' : p === 'none' ? '<small>No price</small>' : `<span class="due">${C.money(C.owed(o))} due</span>`; };
function found() {
  const q = filter.q.trim().toLowerCase(), tq = /^#?\d{1,5}$/.test(q) ? parseInt(q.replace('#', ''), 10) : 0, qd = C.digits(q), phoneQ = /^[+\d\s()-]+$/.test(q) && qd.length > 3;
  return orders().filter(o => (!filter.group || o.group === filter.group) && (!filter.status || (filter.status === 'owing' ? C.owed(o) > 0 : o.status === filter.status)) &&
    (!q || (tq && o.ticket === tq) || (!q.startsWith('#') && ([o.name, o.group, o.shot, o.email, o.notes, ...o.payments.map(p => p.ref)].join(' ').toLowerCase().includes(q) || (phoneQ && (C.digits(o.phone).includes(qd) || C.waNumber(o.phone).includes(qd.replace(/^0+/, ''))))))))
    .sort((a, b) => (tq ? (b.ticket === tq) - (a.ticket === tq) : 0) || b.ticket - a.ticket);
}
function renderOrders() {
  const g = groups(); if (filter.group && !g.includes(filter.group)) filter.group = '';
  $('#main').innerHTML = `<div class="top"><h1>Orders</h1><small id="count"></small></div>
  <div class="find"><div class="search">${icon(I.search)}<input type="search" id="q" placeholder="Search" aria-label="Search orders" value="${esc(filter.q)}"></div>
    ${g.length > 1 ? `<select id="fg" aria-label="Group"><option value="">All groups</option>${g.map(x => `<option${filter.group === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>` : ''}</div>
  <div class="chips" role="group" aria-label="Show">${[['', 'All'], ['owing', 'Owes money'], ['ordered', 'To print'], ['ready', 'Ready'], ['collected', 'Handed over']].map(([v, l]) => `<button type="button" data-chip="${v}" aria-pressed="${filter.status === v}">${l}<span></span></button>`).join('')}</div>
  <div class="list" id="list"></div>`;
  const on = $('.chips [aria-pressed=true]'); $('.chips').scrollLeft = on.offsetLeft - 16;
  renderList();
}
function renderList() {
  const all = orders().length, list = found(), due = C.round(list.reduce((s, o) => s + C.owed(o), 0)); let prev = '';
  // Counts follow the chosen group, so they always match the list.
  const pool = orders().filter(o => !filter.group || o.group === filter.group);
  $$('.chips button').forEach(b => { const s = b.dataset.chip; $('span', b).textContent = pool.filter(o => s === 'owing' ? C.owed(o) > 0 : !s || o.status === s).length; });
  $('#count').textContent = all ? `${C.money(due)} to collect` : '';
  $('#list').innerHTML = list.map(o => { const d = when(o.createdAt).slice(0, -6), head = !filter.q.trim() && d !== prev ? `<h2 class="day">${d}</h2>` : ''; prev = d;
    return `${head}<button type="button" class="row" data-open="${esc(o.id)}"><span class="no">${C.ticket(o.ticket).slice(1)}</span><span class="n">${esc(o.name)}</span><span class="i">${esc(C.itemText(o) || 'No prints')}${o.group ? ` · ${esc(o.group)}` : ''}</span><span class="m">${moneyCell(o)}</span><span class="st ${o.status}">${STATUS[o.status]}</span></button>`; }).join('')
    || `<div class="empty"><b>${all ? 'No orders match' : 'No orders yet'}</b><p>${all ? 'Try another search or filter.' : 'Save your first order and it will appear here.'}</p>${all ? '' : '<button type="button" class="primary" data-view="new">New order</button>'}</div>`;
}
const waLink = (o, kind, label) => { const n = C.waNumber(o.phone), e = S.events.find(x => x.id === o.eventId); return n.length >= 10 ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(C.fill(S.templates[kind], o, e, { ...S.business, name: S.business.name || BRAND }))}">${label}</a>` : ''; };

function openOrder(id) { openId = id; paying = false; renderSheet(); if (!$('#dlg').open) $('#dlg').showModal(); $('#dlg').scrollTop = 0; }
function renderSheet() {
  const o = S.orders[openId]; if (!o) { $('#dlg').close(); return; }
  const due = C.owed(o), t = C.total(o), at = C.STATUSES.indexOf(o.status); document.body.append($('#toast'));
  // One obvious next step: print it, collect the money, hand it over.
  const next = o.status === 'ordered' ? '<button type="button" class="primary" data-next="ready">Mark as ready</button>'
    : due ? `<button type="button" class="primary" data-act="pay">Take ${C.money(due)}</button>`
    : o.status === 'ready' ? '<button type="button" class="primary" data-next="collected">Hand over prints</button>' : '';
  const say = { receipt: 'Send receipt', reminder: 'Send reminder', ready: 'Say it’s ready' }, kind = o.status === 'ready' ? 'ready' : o.status === 'collected' && due ? 'reminder' : 'receipt';
  const others = Object.keys(say).filter(k => k !== kind && (k !== 'reminder' || due)).map(k => waLink(o, k, icon(I.chat) + say[k])).join('');
  $('#dlg').innerHTML = `<div class="tk"><div class="no">${C.ticket(o.ticket)}</div><button type="button" data-act="close" aria-label="Close">${icon(I.close)}</button><div class="nm">${esc(o.name)}</div><small>${esc(o.group || event().name)}</small></div>
  <div class="sheet">
    <div class="bal"><b class="${due ? 'due' : t ? 'okk' : ''}">${due ? C.money(due) + ' to collect' : t ? 'Paid in full' : 'No price yet'}</b>${t ? `<div class="meter"><i style="width:${Math.min(100, C.paid(o) / t * 100)}%"></i></div><small>${C.money(C.paid(o))} paid of ${C.money(t)}</small>` : ''}</div>
    ${paying && due ? `<form id="payform" class="f payform" novalidate><h2>Record payment</h2><div class="two"><input id="pa" type="number" inputmode="decimal" min="0" step="any" aria-label="Amount in cedis" value="${due}"><div class="seg" role="radiogroup" aria-label="Payment method">${['cash', 'momo'].map(m => `<label><input type="radio" name="pm" value="${m}"${ui.method === m ? ' checked' : ''}><span>${METHOD[m]}</span></label>`).join('')}</div></div>
      <input id="pr" placeholder="MoMo transaction ID" aria-label="MoMo transaction ID"${ui.method === 'momo' ? '' : ' hidden'}><div class="acts"><button class="primary">Save payment</button><button type="button" data-act="nopay">Cancel</button></div></form>` : ''}
    <div class="prog" role="radiogroup" aria-label="Progress">${C.STATUSES.map((s, i) => `<label class="${i < at ? 'done' : ''}"><input type="radio" name="status" value="${s}"${i === at ? ' checked' : ''}><span>${STATUS[s]}</span></label>`).join('')}</div>
    <section><h2>Prints</h2><table><tbody>${o.items.map(i => `<tr><td>${i.qty} × ${esc(i.name)}</td><td class="r">${C.money(i.qty * i.price)}</td></tr>`).join('') || '<tr><td>No prints ordered</td><td></td></tr>'}</tbody></table></section>
    ${o.payments.length || (due && !paying) ? `<section><h2>Payments</h2>${o.payments.length ? `<table><tbody>${o.payments.map(p => `<tr><td>${METHOD[p.method]}${p.ref ? ' ' + esc(p.ref) : ''}<br><small>${when(p.at)}</small></td><td class="r">${C.money(p.amount)}</td><td class="r x"><button type="button" class="rm" data-unpay="${esc(p.id)}" aria-label="Remove payment of ${C.money(p.amount)}">${icon(I.close)}</button></td></tr>`).join('')}</tbody></table>` : ''}${due && !paying ? '<button type="button" class="link" data-act="pay">Record a payment</button>' : ''}</section>` : ''}
    <section><h2>Contact</h2><p>${esc(o.phone)}${o.email ? '<br>' + esc(o.email) : ''}${o.shot ? '<br>Photos ' + esc(o.shot) : ''}${o.notes ? '<br>' + esc(o.notes).replace(/\n/g, '<br>') : ''}</p><div class="acts"><a class="btn" href="tel:+${C.waNumber(o.phone)}">${icon(I.phone)}Call</a>${others}</div></section>
    <div class="acts end"><button type="button" class="link" data-act="edit">Edit order</button><button type="button" class="link danger" data-act="delete">Delete order</button></div>
  </div>
  ${paying ? '' : `<div class="foot">${waLink(o, kind, icon(I.chat) + say[kind])}${next}</div>`}`;
}

/* ---------- summary ---------- */
function renderSummary() {
  const s = C.summary(orders()), pct = s.sales ? Math.round((s.sales - s.owed) / s.sales * 100) : 0, today = C.round(s.today.cash + s.today.momo + s.today.other);
  const size = Object.entries(s.sizes).sort((a, b) => b[1].all - a[1].all), grp = Object.entries(s.groups).sort((a, b) => b[1].people - a[1].people), top = Math.max(1, ...size.map(x => x[1].all));
  $('#main').innerHTML = `${notices()}<div class="top"><h1>Summary</h1><small>${niceDate(event().date)}</small></div>
  <div class="hero"><div><b>${C.money(s.paid)}</b><span>collected of ${C.money(s.sales)}</span><div class="meter"><i style="width:${pct}%"></i></div></div>
    <button type="button" data-show="owing"><b class="${s.owed ? 'due' : 'okk'}">${C.money(s.owed)}</b><span>${s.owing ? `to collect from ${s.owing} ${s.owing === 1 ? 'customer' : 'customers'}` : 'nothing to collect'}</span></button></div>
  <div class="stages">${C.STATUSES.map(k => `<button type="button" data-show="${k}"><b>${s.status[k]}</b><span class="st ${k}">${STATUS[k]}</span></button>`).join('')}</div>
  <div class="cols">
    <section><h2>Prints to make</h2>${size.length ? `<ul class="bars">${size.map(([n, x]) => `<li><span>${esc(n)}</span><b>${x.todo ? `${x.todo} left` : 'All done'}</b><div class="meter"><i style="width:${x.all / top * 100}%"><u style="width:${(x.all - x.todo) / x.all * 100}%"></u></i></div><small>${x.all - x.todo} of ${x.all} printed</small></li>`).join('')}</ul>` : '<p class="hint">No prints ordered yet.</p>'}</section>
    <section><h2>Money in</h2><table><thead><tr><th>Method</th><th class="r">Today</th><th class="r">Whole event</th></tr></thead><tbody>${C.METHODS.filter(k => k !== 'other' || s.methods.other).map(k => `<tr><td>${METHOD[k]}</td><td class="r">${C.money(s.today[k])}</td><td class="r">${C.money(s.methods[k])}</td></tr>`).join('')}<tr class="t"><td>Total</td><td class="r">${C.money(today)}</td><td class="r">${C.money(s.paid)}</td></tr></tbody></table></section>
    <section class="wide"><h2>By group</h2>${grp.length ? `<table><thead><tr><th>Group</th><th class="r">People</th><th class="r">Prints</th><th class="r">Due</th></tr></thead><tbody>${grp.map(([n, x]) => `<tr><td>${esc(n)}</td><td class="r">${x.people}</td><td class="r">${x.prints}</td><td class="r">${x.owed ? C.money(x.owed) : '–'}</td></tr>`).join('')}</tbody></table>` : '<p class="hint">No customers yet.</p>'}</section>
  </div>
  ${s.people ? `<div class="acts end"><button type="button" data-act="print">${icon(I.print)}Print order sheet</button><button type="button" data-act="csv">${icon(I.sheet)}Export spreadsheet</button></div>` : ''}`;
}
function printSheet() {
  const s = C.summary(orders()), list = orders().sort((a, b) => (a.group || '~').localeCompare(b.group || '~') || a.ticket - b.ticket);
  $('#print').innerHTML = `<header>${LOGO}<div><h1>${esc(event().name)}</h1><p>${esc(S.business.name || BRAND)}, ${niceDate(event().date)}</p></div></header>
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
    <form id="bizform" class="f" novalidate><div class="two"><div><label for="bn">Business name</label><input id="bn" placeholder="${BRAND}" value="${esc(S.business.name)}"></div><div><label for="bm">MoMo number and name</label><input id="bm" value="${esc(S.business.momo)}"></div></div>
    <details><summary>WhatsApp messages</summary><div class="f">${[['receipt', 'Receipt message'], ['reminder', 'Balance reminder'], ['ready', 'Photos ready message']].map(([k, l]) => `<div><label for="t-${k}">${l}</label><textarea id="t-${k}" rows="4">${esc(S.templates[k])}</textarea></div>`).join('')}
    <p class="hint">Words in curly brackets are filled in for each customer: {name}, {event}, {ticket}, {items}, {total}, {paid}, {balance}, {momo}, {business}.</p>
    <button type="button" class="link" data-act="reset-messages">Use standard messages</button></div></details>
    <div class="acts"><button class="primary">Save business details</button></div></form></section>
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
  'cancel-edit': () => { draft = null; go('orders'); },
  close: () => $('#dlg').close(),
  pay: () => { paying = true; renderSheet(); $('#dlg').scrollTop = 0; $('#pa').select(); },
  nopay: () => { paying = false; renderSheet(); },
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
  if (b.dataset.step) { const el = b.closest('.pr'), i = el.dataset.i, r = draft.rows[i], d = b.dataset.step; r.qty = Math.max(0, Math.min(999, r.qty + +d)); el.outerHTML = rowHTML(r, i); ($(`.pr[data-i="${i}"] [data-step="${d}"]`) || $(`.pr[data-i="${i}"] [data-step]`)).focus({ preventScroll: true }); return updateSum(); }
  if (b.dataset.pay) { const t = draftTotal(); if (!t) { $('.err').textContent = 'Add the prints first.'; return; } $('.err').textContent = ''; draft.amount = String(C.round(t * b.dataset.pay)); $('#amount').value = draft.amount; return updateSum(); }
  if (b.dataset.show !== undefined) { filter = { q: '', status: b.dataset.show, group: '' }; return go('orders'); }
  if (b.dataset.chip !== undefined) { filter.status = b.dataset.chip; $$('.chips button').forEach(x => x.setAttribute('aria-pressed', x === b)); return renderList(); }
  if (b.dataset.next) { const o = S.orders[openId], was = o.status; o.status = b.dataset.next; touch(o); renderSheet(); render(); toast(`${C.ticket(o.ticket)} is ${o.status === 'ready' ? 'ready to collect' : 'handed over'}`, () => { o.status = was; touch(o); if ($('#dlg').open) renderSheet(); render(); }); return; }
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
  if (id === 'bizform') { S.business = { name: C.text($('#bn').value, 120), momo: C.text($('#bm').value, 120) }; for (const k of Object.keys(C.TEMPLATES)) S.templates[k] = $('#t-' + k).value.trim() || C.TEMPLATES[k]; save(); render(); toast('Business details saved'); }
  if (id === 'payform') { const o = S.orders[openId], amount = C.num($('#pa').value); if (!amount) { $('#pa').focus(); return; } o.payments.push({ id: C.uid(), amount, method: ui.method, ref: ui.method === 'momo' ? C.text($('#pr').value, 60) : '', at: Date.now() }); paying = false; touch(o); renderSheet(); render(); toast(`${C.money(amount)} recorded`); }
});
$('#dlg').addEventListener('close', () => document.body.append($('#toast')));
$('#dlg').addEventListener('click', ev => { if (ev.target === $('#dlg')) $('#dlg').close(); });
// The app open in a second tab: pick up its changes instead of overwriting them.
addEventListener('storage', ev => { if (ev.key === KEY && ev.newValue) { S = C.cleanState(JSON.parse(ev.newValue)); if (view !== 'new' && view !== 'settings') render(); if ($('#dlg').open) renderSheet(); } });

load(); render();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
