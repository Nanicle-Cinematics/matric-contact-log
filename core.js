// Order, money, import and export rules. No page code here, so it can be tested with Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STATUSES = ['ordered', 'ready', 'collected'];
  const METHODS = ['cash', 'momo', 'other'];
  const TEMPLATES = {
    receipt: 'Hello {name}, thank you for your order at {event}.\nTicket: {ticket}\n{items}\nTotal: {total}. Paid: {paid}. Balance: {balance}.\n{business}',
    reminder: 'Hello {name}, the balance on your photo order {ticket} is {balance}.\n{momo}\n{business}',
    ready: 'Hello {name}, your photos from {event} are ready.\nTicket: {ticket}. Balance: {balance}.\n{business}',
  };

  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? round(n) : 0; };
  const int = v => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : 0; };
  const text = (v, max = 500) => String(v ?? '').trim().slice(0, max);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const money = n => 'GH₵' + round(n).toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const ticket = n => '#' + String(n).padStart(3, '0');
  const digits = p => String(p ?? '').replace(/\D/g, '');

  // Ghana numbers become 233…; a number that already has a country code is kept.
  function waNumber(phone) {
    let d = digits(phone);
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 10 && d[0] === '0') return '233' + d.slice(1);
    if (d.length === 9) return '233' + d;
    return d;
  }

  const total = o => round(o.items.reduce((s, i) => s + i.price * i.qty, 0));
  const paid = o => round(o.payments.reduce((s, p) => s + p.amount, 0));
  const owed = o => Math.max(0, round(total(o) - paid(o)));
  const prints = o => o.items.reduce((s, i) => s + i.qty, 0);
  const payState = o => owed(o) > 0 ? (paid(o) > 0 ? 'part' : 'unpaid') : (total(o) > 0 ? 'paid' : 'none');
  const itemText = o => o.items.map(i => `${i.qty} × ${i.name}`).join(', ');

  const day = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const clock = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${day(t)} ${p(d.getHours())}:${p(d.getMinutes())}`; };

  function cleanOrder(o, now = Date.now()) {
    return {
      id: text(o.id, 60) || uid(), eventId: text(o.eventId, 60), ticket: int(o.ticket),
      name: text(o.name, 120), phone: text(o.phone, 40), group: text(o.group, 120),
      email: text(o.email, 160), shot: text(o.shot, 120), notes: text(o.notes, 2000), marketing: o.marketing === true,
      items: (Array.isArray(o.items) ? o.items : []).map(i => ({ name: text(i.name, 60) || 'Print', price: num(i.price), qty: Math.min(999, int(i.qty)) })).filter(i => i.qty),
      payments: (Array.isArray(o.payments) ? o.payments : []).map(p => ({ id: text(p.id, 60) || uid(), amount: num(p.amount), method: METHODS.includes(p.method) ? p.method : 'other', ref: text(p.ref, 60), at: Number(p.at) || now })).filter(p => p.amount),
      status: STATUSES.includes(o.status) ? o.status : 'ordered',
      createdAt: Number(o.createdAt) || now, updatedAt: Number(o.updatedAt) || 0,
    };
  }
  function cleanEvent(e) {
    return {
      id: text(e.id, 60) || uid(), name: text(e.name, 120) || 'Event', date: /^\d{4}-\d\d-\d\d$/.test(e.date) ? e.date : day(Date.now()),
      prices: (Array.isArray(e.prices) ? e.prices : []).map(p => ({ name: text(p.name, 60) || 'Print', price: num(p.price) })),
      lastTicket: int(e.lastTicket),
    };
  }
  function cleanState(s) {
    s = s && typeof s === 'object' ? s : {};
    const events = (Array.isArray(s.events) ? s.events : []).map(cleanEvent), ids = new Set(events.map(e => e.id)), orders = Object.create(null);
    for (const raw of Object.values(s.orders || {})) {
      if (!raw || typeof raw !== 'object') continue;
      const o = cleanOrder(raw);
      if (o.name && ids.has(o.eventId)) orders[o.id] = o;
    }
    const b = s.business || {}, t = s.templates || {};
    return {
      v: 2, business: { name: text(b.name, 120), momo: text(b.momo, 120) },
      templates: Object.fromEntries(Object.keys(TEMPLATES).map(k => [k, typeof t[k] === 'string' && t[k].trim() ? t[k].slice(0, 1000) : TEMPLATES[k]])),
      events, current: ids.has(s.current) ? s.current : (events[0] || {}).id || '', orders, lastBackup: Number(s.lastBackup) || 0,
    };
  }

  function nextTicket(state, eventId) {
    const ev = state.events.find(e => e.id === eventId);
    return Object.values(state.orders).reduce((m, o) => o.eventId === eventId ? Math.max(m, o.ticket) : m, ev ? ev.lastTicket : 0) + 1;
  }

  // One entry from the first version (matric-log-v1), which had one price and one amount paid.
  function fromLegacy(e, eventId, now = Date.now()) {
    const qty = int(e.copies), price = num(e.price), sum = round(qty * price);
    const amount = e.amountPaid != null ? num(e.amountPaid) : (e.paid ? sum : 0);
    const createdAt = Number(e.createdAt) || now;
    const unpriced = e.paid && !sum && !amount;
    return cleanOrder({
      id: e.id, eventId, ticket: e.ticket, name: e.name, phone: e.phone, group: e.program, email: e.email, shot: e.shot,
      notes: [e.notes, unpriced ? 'Marked as paid before the update, with no price recorded.' : ''].filter(Boolean).join('\n'),
      items: qty ? [{ name: 'Print', price, qty }] : [], payments: amount ? [{ id: text(e.id, 50) + '-p', amount, method: 'other', at: createdAt }] : [],
      status: e.sent ? 'collected' : 'ordered', createdAt, updatedAt: e.updatedAt || createdAt,
    }, now);
  }
  function migrate(old, prefs) {
    prefs = prefs || {};
    const list = Object.values((old && old.entries) || {}).filter(e => e && e.name).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (!list.length) return null;
    const ev = { id: 'first-event', name: 'Matriculation', date: day(list[0].createdAt || Date.now()), prices: [], lastTicket: int(prefs.lastTicket) };
    const orders = {};
    list.forEach(e => { const o = fromLegacy(e, ev.id); orders[o.id] = o; });
    const price = num(prefs.price) || Object.values(orders).reduce((p, o) => (o.items[0] && o.items[0].price) || p, 0);
    if (price) ev.prices.push({ name: 'Print', price });
    const s = cleanState({ events: [ev], orders, current: ev.id, lastBackup: prefs.lastBackup });
    numberMissing(s, ev.id);
    return s;
  }
  function numberMissing(state, eventId) {
    const ev = state.events.find(e => e.id === eventId);
    Object.values(state.orders).filter(o => o.eventId === eventId && !o.ticket).sort((a, b) => a.createdAt - b.createdAt)
      .forEach(o => { o.ticket = nextTicket(state, eventId); });
    ev.lastTicket = nextTicket(state, eventId) - 1;
  }

  // Newer copy of an order wins; nothing on the phone is removed.
  function merge(state, incoming) {
    const inc = cleanState(incoming), out = { added: 0, updated: 0, skipped: 0 };
    inc.events.forEach(e => {
      const mine = state.events.find(x => x.id === e.id);
      if (!mine) state.events.push(e);
      else { mine.lastTicket = Math.max(mine.lastTicket, e.lastTicket); if (!mine.prices.length) mine.prices = e.prices; }
    });
    for (const o of Object.values(inc.orders)) {
      const mine = state.orders[o.id];
      if (!mine) { state.orders[o.id] = o; out.added++; }
      else if (o.updatedAt > mine.updatedAt) { state.orders[o.id] = o; out.updated++; }
      else out.skipped++;
    }
    if (!state.business.name) state.business.name = inc.business.name;
    if (!state.business.momo) state.business.momo = inc.business.momo;
    for (const k of Object.keys(TEMPLATES)) if (state.templates[k] === TEMPLATES[k]) state.templates[k] = inc.templates[k];
    if (!state.events.some(e => e.id === state.current)) state.current = inc.current;
    return out;
  }

  function parseCSV(s) {
    const rows = []; let row = [], f = '', q = false; s = String(s).replace(/^\ufeff/, '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  // CSV backups made by the first version. Returns null when the file is something else.
  function importLegacyCSV(state, eventId, csv, now = Date.now()) {
    const rows = parseCSV(csv), h = (rows.shift() || []).map(x => x.trim());
    if (!['Ticket', 'Name', 'Phone', 'Copies', 'Price per copy (GHS)'].every(k => h.includes(k))) return null;
    const val = (r, k) => { const i = h.indexOf(k); return i < 0 ? '' : String(r[i] ?? '').trim().replace(/^'(?=[=+\-@])/, ''); };
    const key = o => o.name.toLowerCase() + '|' + waNumber(o.phone), mine = Object.values(state.orders).filter(o => o.eventId === eventId);
    const have = new Set(mine.map(key)), used = new Set(mine.map(o => o.ticket)), out = { added: 0, updated: 0, skipped: 0 };
    rows.forEach((r, i) => {
      const name = val(r, 'Name');
      if (!name || (name === 'TOTAL' && !val(r, 'Phone'))) return;
      const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(val(r, 'Time'));
      const o = fromLegacy({
        id: uid() + i, name, phone: val(r, 'Phone'), program: val(r, 'Program'), copies: val(r, 'Copies'), price: val(r, 'Price per copy (GHS)'),
        amountPaid: num(val(r, 'Amount paid (GHS)')), paid: val(r, 'Payment') === 'Paid', sent: /^yes$/i.test(val(r, 'Photos sent')), shot: val(r, 'Photo no.'),
        email: val(r, 'Email'), notes: val(r, 'Notes'), ticket: val(r, 'Ticket').replace('#', ''),
        createdAt: m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime() : now + i,
      }, eventId, now);
      if (have.has(key(o))) { out.skipped++; return; }
      if (used.has(o.ticket)) o.ticket = 0;
      o.updatedAt = now; have.add(key(o)); used.add(o.ticket); state.orders[o.id] = o; out.added++;
    });
    numberMissing(state, eventId);
    return out;
  }

  function toCSV(orders) {
    const cell = v => { v = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const label = { paid: 'Paid', part: 'Part paid', unpaid: 'Not paid', none: 'No price' }, st = { ordered: 'To print', ready: 'Ready', collected: 'Handed over' };
    const by = (o, m) => round(o.payments.filter(p => p.method === m).reduce((s, p) => s + p.amount, 0));
    const head = ['Ticket', 'Name', 'Phone', 'WhatsApp number', 'Group', 'Order', 'Prints', 'Total (GHS)', 'Paid (GHS)', 'Owed (GHS)', 'Cash (GHS)', 'MoMo (GHS)', 'Method not recorded (GHS)', 'Payment', 'Status', 'MoMo references', 'Photo no.', 'Email', 'Future events OK', 'Notes', 'Time'];
    const rows = orders.slice().sort((a, b) => a.ticket - b.ticket).map(o => [ticket(o.ticket), o.name, o.phone, waNumber(o.phone), o.group, itemText(o), prints(o), total(o), paid(o), owed(o), by(o, 'cash'), by(o, 'momo'), by(o, 'other'),
      label[payState(o)], st[o.status], o.payments.map(p => p.ref).filter(Boolean).join(' '), o.shot, o.email, o.marketing ? 'Yes' : 'No', o.notes, clock(o.createdAt)]);
    const sum = i => round(rows.reduce((s, r) => s + r[i], 0));
    rows.push(head.map((_, i) => i === 1 ? 'TOTAL' : i >= 6 && i <= 12 ? sum(i) : ''));
    return '\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n');
  }

  function summary(orders, today = day(Date.now())) {
    const r = { people: orders.length, prints: 0, sales: 0, paid: 0, owed: 0, owing: 0, methods: { cash: 0, momo: 0, other: 0 }, today: { cash: 0, momo: 0, other: 0 }, status: { ordered: 0, ready: 0, collected: 0 }, sizes: {}, groups: {} };
    r.sizes = Object.create(null); r.groups = Object.create(null);
    for (const o of orders) {
      r.prints += prints(o); r.sales += total(o); r.paid += paid(o); r.owed += owed(o); if (owed(o)) r.owing++; r.status[o.status]++;
      o.payments.forEach(p => { r.methods[p.method] += p.amount; if (day(p.at) === today) r.today[p.method] += p.amount; });
      o.items.forEach(i => { const s = r.sizes[i.name] = r.sizes[i.name] || { all: 0, todo: 0 }; s.all += i.qty; if (o.status === 'ordered') s.todo += i.qty; });
      const g = r.groups[o.group || 'No group'] = r.groups[o.group || 'No group'] || { people: 0, prints: 0, owed: 0 };
      g.people++; g.prints += prints(o); g.owed = round(g.owed + owed(o));
    }
    ['sales', 'paid', 'owed'].forEach(k => { r[k] = round(r[k]); });
    METHODS.forEach(m => { r.methods[m] = round(r.methods[m]); r.today[m] = round(r.today[m]); });
    return r;
  }

  function fill(template, o, event, business) {
    const v = {
      name: o.name.split(/\s+/)[0], event: event.name, ticket: ticket(o.ticket), items: o.items.map(i => `${i.qty} × ${i.name}`).join('\n'),
      total: money(total(o)), paid: money(paid(o)), balance: money(owed(o)), business: business.name, momo: business.momo ? `You can pay by Mobile Money to ${business.momo}.` : '',
    };
    return template.replace(/\{(\w+)\}/g, (m, k) => k in v ? v[k] : m).split('\n').map(l => l.trimEnd()).filter(Boolean).join('\n');
  }

  return { STATUSES, METHODS, TEMPLATES, num, int, text, uid, money, ticket, digits, waNumber, total, paid, owed, prints, payState, itemText, day, clock, cleanOrder, cleanEvent, cleanState, nextTicket, migrate, merge, parseCSV, importLegacyCSV, toCSV, summary, fill, round };
});
