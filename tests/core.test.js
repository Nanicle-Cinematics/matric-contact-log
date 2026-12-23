const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const order = (x = {}) => C.cleanOrder({ id: 'a', eventId: 'e', ticket: 1, name: 'Ama Mensah', phone: '024 123 4567', group: 'BTech Accounting', items: [{ name: '6×8', price: 30, qty: 2 }, { name: 'A4', price: 50, qty: 1 }], payments: [{ amount: 60, method: 'momo', ref: 'T1' }], updatedAt: 5, ...x });
const state = (orders = [], ev = {}) => C.cleanState({ events: [{ id: 'e', name: 'Graduation', prices: [], ...ev }], current: 'e', orders: Object.fromEntries(orders.map(o => [o.id, o])) });

test('totals, balance and payment state', () => {
  const o = order();
  assert.deepEqual([C.total(o), C.paid(o), C.owed(o), C.payState(o), C.prints(o)], [110, 60, 50, 'part', 3]);
  assert.equal(C.payState(order({ payments: [] })), 'unpaid');
  assert.equal(C.payState(order({ payments: [{ amount: 200 }] })), 'paid');
  assert.equal(C.owed(order({ payments: [{ amount: 200 }] })), 0);
  assert.equal(C.total(order({ items: [{ name: 'x', price: 0.1, qty: 3 }] })), 0.3);
});

test('Ghana numbers become WhatsApp numbers', () => {
  for (const p of ['024 123 4567', '241234567', '+233 24 123 4567', '00233241234567']) assert.equal(C.waNumber(p), '233241234567');
  assert.equal(C.waNumber('+44 7700 900123'), '447700900123');
});

test('ticket numbers are per event and not reused after a delete', () => {
  const s = state([order({ ticket: 4 })], { lastTicket: 9 });
  assert.equal(C.nextTicket(s, 'e'), 10);
  s.events.push(C.cleanEvent({ id: 'f', name: 'Wedding' }));
  assert.equal(C.nextTicket(s, 'f'), 1);
});

test('contacts from the first version keep every detail', () => {
  const old = { entries: {
    a: { id: 'a', name: 'Ama', phone: '0241234567', program: 'BTech', copies: 3, price: 50, amountPaid: 100, ticket: 7, sent: false, shot: '0412', email: 'a@x.gh', notes: 'Framed', createdAt: 1000, updatedAt: 2000 },
    b: { id: 'b', name: 'Kofi', phone: '0551234567', program: 'HND', copies: 1, price: 50, paid: true, sent: true, createdAt: 2000 },
    c: { id: 'c', name: 'Esi', phone: '0201112222', program: 'HND', copies: 0, paid: true, createdAt: 3000 } } };
  const s = C.migrate(old, { lastTicket: 12, price: 50, lastBackup: 99 });
  const { a, b, c } = s.orders;
  assert.deepEqual([a.ticket, a.group, a.shot, a.email, a.notes, C.total(a), C.paid(a), C.owed(a), a.status], [7, 'BTech', '0412', 'a@x.gh', 'Framed', 150, 100, 50, 'ordered']);
  assert.deepEqual([C.owed(b), b.status, b.ticket], [0, 'collected', 13]);
  assert.match(c.notes, /Marked as paid/);
  assert.equal(s.events[0].prices[0].price, 50);
  assert.equal(C.nextTicket(s, 'first-event'), 15);
  assert.equal(C.migrate({ entries: {} }, {}), null);
});

test('CSV backups from the first version can be restored once', () => {
  const csv = '\ufeffTicket,Name,Phone,WhatsApp number,Program,Copies,Price per copy (GHS),Total (GHS),Amount paid (GHS),Owed (GHS),Payment,Photo no.,Email,Photos sent,Notes,Time\r\n#001,"Ama ""AJ"" Mensah",024 123 4567,233241234567,BTech,2,50,100,40,60,Part paid,,,No,,2026-12-05 08:04\r\n#002,"Kofi, B",\'+233551234567,233551234567,BTech,1,50,50,50,0,Paid,,,Yes,,2026-12-05 08:05\r\n,TOTAL,,,,3,,150,90,60,,,,,,';
  const s = state();
  assert.deepEqual(C.importLegacyCSV(s, 'e', csv), { added: 2, updated: 0, skipped: 0 });
  assert.deepEqual(C.importLegacyCSV(s, 'e', csv), { added: 0, updated: 0, skipped: 2 });
  const [a, k] = Object.values(s.orders).sort((x, y) => x.ticket - y.ticket);
  assert.deepEqual([a.name, C.owed(a), k.name, k.phone, k.status], ['Ama "AJ" Mensah', 60, 'Kofi, B', '+233551234567', 'collected']);
  assert.equal(C.importLegacyCSV(s, 'e', 'x,y\n1,2'), null);
});

test('backup merge adds missing orders and keeps the newer copy', () => {
  const s = state([order({ notes: 'new', updatedAt: 10 }), order({ id: 'b', updatedAt: 1 })]);
  const r = C.merge(s, JSON.parse(JSON.stringify(state([order({ notes: 'old', updatedAt: 5 }), order({ id: 'b', notes: 'newer', updatedAt: 9 }), order({ id: 'c' })]))));
  assert.deepEqual(r, { added: 1, updated: 1, skipped: 1 });
  assert.deepEqual([s.orders.a.notes, s.orders.b.notes], ['new', 'newer']);
});

test('damaged backup data cannot break the app', () => {
  const s = C.cleanState({ events: [{ id: 'e' }, {}], orders: { x: null, y: { name: 'A', eventId: 'e', items: 'no', payments: [{ amount: -5 }], status: 'zzz' }, z: { name: 'B', eventId: 'missing' } } });
  const o = Object.values(s.orders);
  assert.equal(o.length, 1);
  assert.deepEqual([o[0].items, o[0].payments, o[0].status], [[], [], 'ordered']);
  assert.equal(C.cleanState(null).events.length, 0);
});

test('spreadsheet totals and formula guard', () => {
  const rows = C.parseCSV(C.toCSV([order(), order({ id: 'b', ticket: 2, name: '=HYPERLINK("x")', payments: [{ amount: 110, method: 'cash' }] })]));
  assert.equal(rows[2][1], '\'=HYPERLINK("x")');
  assert.deepEqual(rows[3].slice(6, 13), ['6', '220', '170', '50', '110', '60', '0']);
});

test('summary splits cash and MoMo and counts prints still to make', () => {
  const r = C.summary([order(), order({ id: 'b', status: 'ready', payments: [{ amount: 110, method: 'cash', at: 1000 }] })]);
  assert.deepEqual([r.sales, r.paid, r.owed, r.owing, r.methods.cash, r.methods.momo, r.today.cash, r.today.momo], [220, 170, 50, 1, 110, 60, 0, 60]);
  assert.deepEqual({ ...r.sizes['6×8'] }, { all: 4, todo: 2 });
  assert.equal(C.summary([order({ group: '__proto__' })]).people, 1);
});

test('messages fill in the order and drop empty lines', () => {
  const ev = { name: 'Graduation' };
  assert.equal(C.fill(C.TEMPLATES.reminder, order(), ev, { name: '', momo: '' }), 'Hello Ama, the balance on your photo order #001 is GH₵50.');
  assert.match(C.fill(C.TEMPLATES.receipt, order(), ev, { name: 'Studio', momo: '' }), /2 × 6×8\n1 × A4\nTotal: GH₵110\. Paid: GH₵60\. Balance: GH₵50\.\nStudio$/);
});
