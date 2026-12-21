/*
==================================================
CUSTOMERS (orders worker, admin page's Customers tab)

Everyone who's ordered, worked out from every paid
order and invoice in Stripe (see loadOrderHistory
in admin.js). Orders with the same email or the
same phone number are one customer, so someone who
changes email but keeps their phone stays one
person.

For each customer: their orders, loaves (and which
ones), what they've spent, when they started and
last ordered, and your notes on them.

  customer_notes  your notes, by customer: the
                  customer's id is one of their
                  email or phone keys, and notes
                  are found by any of them
  order_items     the loaves of old orders that
                  took a Stripe call to find, kept
                  so it's only asked once

The tables make themselves the first time.
==================================================
*/

export class CustomerError extends Error {}

const ready = new WeakSet();

// Old orders' loaves fetched from Stripe per visit, at most; the rest next time.
const FETCH_PER_VISIT = 40;

async function ensureTables(env) {
  if (!env.DB) throw new CustomerError("Customer notes need the pickup database. See README, \"Pickup drops\".");
  if (ready.has(env.DB)) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS customer_notes (
    key TEXT PRIMARY KEY,
    notes TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    items TEXT NOT NULL
  )`).run();
  ready.add(env.DB);
}

function keysOf(entry) {
  const keys = [];
  if (entry.email) keys.push(`email:${entry.email}`);
  if (entry.phone) keys.push(`phone:${entry.phone}`);
  return keys;
}

// Orders sharing an email or a phone, joined into one customer each.
export function groupCustomers(history) {
  const parent = new Map();
  const find = key => {
    while (parent.get(key) !== key) {
      parent.set(key, parent.get(parent.get(key)));
      key = parent.get(key);
    }
    return key;
  };
  const join = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };
  for (const entry of history) {
    const keys = keysOf(entry);
    for (const key of keys) if (!parent.has(key)) parent.set(key, key);
    for (const key of keys.slice(1)) join(keys[0], key);
  }
  const groups = new Map();
  for (const entry of history) {
    const keys = keysOf(entry);
    if (!keys.length) continue;
    const root = find(keys[0]);
    if (!groups.has(root)) groups.set(root, { keys: new Set(), orders: [] });
    const group = groups.get(root);
    keys.forEach(key => group.keys.add(key));
    group.orders.push(entry);
  }
  return [...groups.values()].map(({ keys, orders }) => {
    orders.sort((a, b) => b.created - a.created);
    const sortedKeys = [...keys].sort();
    return { id: sortedKeys[0], keys: sortedKeys, orders };
  });
}

function stats(orders) {
  const loaves = new Map();
  let loafCount = 0, spentCents = 0, paidOrders = 0;
  for (const order of orders) {
    if (!order.unpaid) { spentCents += order.totalCents; paidOrders++; }
    for (const { name, quantity } of order.items || []) {
      loafCount += quantity;
      loaves.set(name, (loaves.get(name) || 0) + quantity);
    }
  }
  const created = orders.map(order => order.created);
  return {
    orders: orders.length,
    loaves: loafCount,
    spentCents,
    averageCents: paidOrders ? Math.round(spentCents / paidOrders) : 0,
    firstAt: Math.min(...created),
    lastAt: Math.max(...created),
    deliveries: orders.filter(order => order.fulfillment !== "pickup").length,
    pickups: orders.filter(order => order.fulfillment === "pickup").length,
    favourites: [...loaves].map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
  };
}

/*
  Every customer, most recent first, with their
  orders, stats and notes. itemsFor(entry) fetches
  an order's loaves from Stripe when the history
  didn't have them.
*/
export async function listCustomers(env, history, itemsFor) {
  if (!env.DB) return { ready: false, customers: [], missing: 0 };
  await ensureTables(env);

  // Old orders' loaves: saved ones first, then a few more from Stripe.
  const entries = history.map(entry => ({ ...entry }));
  const missing = entries.filter(entry => !entry.items);
  if (missing.length) {
    const saved = new Map((await env.DB.prepare("SELECT id, items FROM order_items").all()).results.map(row => [row.id, row.items]));
    let fetched = 0;
    for (const entry of missing) {
      if (saved.has(entry.id)) { entry.items = JSON.parse(saved.get(entry.id)); continue; }
      if (fetched >= FETCH_PER_VISIT) continue;
      fetched++;
      try {
        entry.items = await itemsFor(entry);
        await env.DB.prepare("INSERT OR REPLACE INTO order_items (id, items) VALUES (?1, ?2)").bind(entry.id, JSON.stringify(entry.items)).run();
      } catch (error) {
        console.error("Couldn't read an order's loaves", entry.id, error);
      }
    }
  }

  const notes = new Map((await env.DB.prepare("SELECT key, notes, updated_at FROM customer_notes").all()).results.map(row => [row.key, row]));
  const customers = groupCustomers(entries).map(({ id, keys, orders }) => {
    // The newest of the notes kept under any of their keys.
    const note = keys.map(key => notes.get(key)).filter(Boolean).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
    const latest = orders[0];
    return {
      id,
      name: orders.find(order => order.name)?.name || "",
      emails: [...new Set(orders.map(order => order.email).filter(Boolean))],
      phones: [...new Set(orders.map(order => order.phoneShown || order.phone).filter(Boolean))],
      notes: note?.notes || "",
      notesUpdatedAt: note?.updated_at || "",
      stats: stats(orders),
      orders: orders.map(order => ({
        id: order.id,
        kind: order.kind,
        invoiceNumber: order.invoiceNumber || "",
        unpaid: Boolean(order.unpaid),
        created: order.created,
        date: order.date,
        fulfillment: order.fulfillment,
        totalCents: order.totalCents,
        items: order.items
      })),
      lastAt: latest.created
    };
  }).sort((a, b) => b.lastAt - a.lastAt);

  return { ready: true, customers, missing: entries.filter(entry => !entry.items).length };
}

export async function saveCustomerNotes(env, input = {}) {
  const id = String(input.id ?? "");
  if (!/^(email|phone):.{1,200}$/.test(id)) throw new CustomerError("Couldn't find that customer. Refresh the page and try again.");
  const notes = String(input.notes ?? "").replace(/\r\n/g, "\n");
  if (notes.length > 5000) throw new CustomerError("Please keep notes to 5,000 characters.");
  await ensureTables(env);
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT INTO customer_notes (key, notes, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET notes = ?2, updated_at = ?3")
    .bind(id, notes, now).run();
  return { ok: true, id, notes, notesUpdatedAt: now };
}
