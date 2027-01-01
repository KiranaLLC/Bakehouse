/*
==================================================
BAKES (orders worker, admin page's Bakes tab)

Every loaf ordered for a day, split into batches
of 2 (the bakery preps 2 at a time), with each
batch's steps: autolyse, ferment start, stretch
and folds, 1st proof in the fridge, shape, 2nd
proof (hours), final proof, bake.
Shape and bake are ticked loaf by loaf. Work starts about 3
days before the order day, but it's all kept on
the order day.

  bake_extras    loaves added by hand to a day
                 (another channel, a test loaf)
  bake_counts    the loaves ordered for each day,
                 saved by the admin page: once
                 loaves are delivered their orders
                 leave the list, and the batches
                 mustn't shrink
  bake_progress  each batch's ticks and counts,
                 by order day, loaf and batch
                 number. A loaf is its name,
                 lower case, so orders and added
                 loaves of one flavour share
                 batches.

The tables make themselves the first time.
==================================================
*/

export class BakeError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Ferment start: "2026-12-19T07:30" (older ones are just "07:30").
const TIME = /^(\d{4}-\d{2}-\d{2}T)?([01]\d|2[0-3]):[0-5]\d$/;
const ready = new WeakSet();

// Each step on the tracker and the values it takes.
const FIELDS = {
  autolyse: "flag",
  ferment: "time",
  folds: "count",
  bulk1: "flag",
  shape: "loaves",
  bulk2: "hours",
  proof: "flag",
  bake: "loaves"
};

async function ensureTables(env) {
  if (!env.DB) throw new BakeError("The bake tracker needs the pickup database. See README, \"Pickup drops\".");
  if (ready.has(env.DB)) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS bake_extras (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_date TEXT NOT NULL,
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS bake_counts (
    order_date TEXT NOT NULL,
    loaf TEXT NOT NULL,
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (order_date, loaf)
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS bake_progress (
    order_date TEXT NOT NULL,
    loaf TEXT NOT NULL,
    batch INTEGER NOT NULL,
    autolyse INTEGER NOT NULL DEFAULT 0,
    ferment TEXT NOT NULL DEFAULT '',
    folds INTEGER NOT NULL DEFAULT 0,
    bulk1 INTEGER NOT NULL DEFAULT 0,
    shape INTEGER NOT NULL DEFAULT 0,
    bulk2 REAL NOT NULL DEFAULT 0,
    proof INTEGER NOT NULL DEFAULT 0,
    bake INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (order_date, loaf, batch)
  )`).run();
  // Final proof came later: add its column to a table made before it.
  const columns = (await env.DB.prepare("PRAGMA table_info(bake_progress)").all()).results.map(column => column.name);
  if (!columns.includes("proof")) await env.DB.prepare("ALTER TABLE bake_progress ADD COLUMN proof INTEGER NOT NULL DEFAULT 0").run();
  // Shape and Bake are ticked per loaf: bit 1 the first loaf of the batch,
  // bit 2 the second. Ticks saved before that meant the whole batch.
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS bake_upgrades (name TEXT PRIMARY KEY)").run();
  const upgraded = await env.DB.prepare("SELECT name FROM bake_upgrades WHERE name = 'per-loaf ticks'").first();
  if (!upgraded) {
    await env.DB.prepare("UPDATE bake_progress SET shape = 3 WHERE shape = 1").run();
    await env.DB.prepare("UPDATE bake_progress SET bake = 3 WHERE bake = 1").run();
    await env.DB.prepare("INSERT OR IGNORE INTO bake_upgrades (name) VALUES ('per-loaf ticks')").run();
  }
  ready.add(env.DB);
}

// A loaf's key: its name, tidied and lower case.
export function loafKey(name) {
  return String(name ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function checkDate(date) {
  if (typeof date !== "string" || !DATE.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    throw new BakeError("That order day isn't a date. Refresh the page and try again.");
  }
  return date;
}

// Added loaves and progress for bakes from a week ago on.
export async function listBakes(env, today) {
  await ensureTables(env);
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
  const extras = (await env.DB.prepare("SELECT id, order_date, name, quantity FROM bake_extras WHERE order_date >= ?1 ORDER BY id").bind(from).all()).results;
  const progress = (await env.DB.prepare("SELECT * FROM bake_progress WHERE order_date >= ?1").bind(from).all()).results;
  const counts = (await env.DB.prepare("SELECT order_date, loaf, name, quantity FROM bake_counts WHERE order_date >= ?1").bind(from).all()).results;
  return {
    counts: counts.map(row => ({ date: row.order_date, loaf: row.loaf, name: row.name, quantity: Number(row.quantity) })),
    extras: extras.map(row => ({ id: row.id, date: row.order_date, name: row.name, quantity: Number(row.quantity) })),
    progress: progress.map(row => ({
      date: row.order_date,
      loaf: row.loaf,
      batch: Number(row.batch),
      autolyse: Boolean(row.autolyse),
      ferment: row.ferment || "",
      folds: Number(row.folds),
      bulk1: Boolean(row.bulk1),
      shape: Number(row.shape),
      bulk2: Number(row.bulk2),
      proof: Boolean(row.proof),
      bake: Number(row.bake)
    }))
  };
}

export async function addBakeLoaves(env, input = {}) {
  const date = checkDate(input.date);
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim();
  if (!name) throw new BakeError("Please choose or type a loaf.");
  if (name.length > 60) throw new BakeError("Please keep the loaf's name to 60 characters.");
  const quantity = Number(input.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) throw new BakeError("Please add from 1 to 50 loaves.");
  await ensureTables(env);
  const row = await env.DB.prepare("INSERT INTO bake_extras (order_date, name, quantity, created_at) VALUES (?1, ?2, ?3, ?4) RETURNING id")
    .bind(date, name, quantity, new Date().toISOString()).first();
  return { id: row.id, date, name, quantity };
}

export async function removeBakeLoaves(env, id) {
  if (!/^\d{1,9}$/.test(String(id))) throw new BakeError("Those loaves aren't on the bake any more. Refresh the page.");
  await ensureTables(env);
  await env.DB.prepare("DELETE FROM bake_extras WHERE id = ?1").bind(Number(id)).run();
}

function cleanValue(field, value) {
  const kind = FIELDS[field];
  if (kind === "flag") return value ? 1 : 0;
  if (kind === "loaves") {
    // Which loaves of the batch are ticked: 1 the first, 2 the second, 3 both.
    // A page from before per-loaf ticks sends true or false for the batch.
    if (typeof value === "boolean") return value ? 3 : 0;
    const loaves = Number(value);
    if (!Number.isInteger(loaves) || loaves < 0 || loaves > 3) throw new BakeError("Couldn't save that tick. Refresh the page and try again.");
    return loaves;
  }
  if (kind === "time") {
    const time = String(value ?? "").trim();
    if (time && (!TIME.test(time) || (time.length > 5 && Number.isNaN(Date.parse(`${time.slice(0, 10)}T00:00:00Z`))))) {
      throw new BakeError("Please enter the ferment start as a date and time.");
    }
    return time;
  }
  if (kind === "count") {
    const count = Number(value);
    if (!Number.isInteger(count) || count < 0 || count > 50) throw new BakeError("Stretch and folds should be from 0 to 50.");
    return count;
  }
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0 || hours > 72 || Math.round(hours * 2) !== hours * 2) {
    throw new BakeError("2nd proof should be in hours, up to 72.");
  }
  return hours;
}

/*
  changes: [{ loaf, batch, field, value }], each
  setting one step on one batch of the bake.
*/
export async function saveBakeProgress(env, input = {}) {
  const date = checkDate(input.date);
  const changes = Array.isArray(input.changes) ? input.changes : [];
  if (!changes.length || changes.length > 300) throw new BakeError("Nothing to save. Refresh the page and try again.");
  const clean = changes.map(change => {
    const loaf = loafKey(change.loaf);
    const batch = Number(change.batch);
    if (!loaf || loaf.length > 60 || !Number.isInteger(batch) || batch < 0 || batch > 100 || !Object.hasOwn(FIELDS, change.field)) {
      throw new BakeError("Couldn't save that. Refresh the page and try again.");
    }
    return { loaf, batch, field: change.field, value: cleanValue(change.field, change.value) };
  });
  await ensureTables(env);
  const now = new Date().toISOString();
  for (const { loaf, batch, field, value } of clean) {
    await env.DB.prepare("INSERT OR IGNORE INTO bake_progress (order_date, loaf, batch, updated_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(date, loaf, batch, now).run();
    // field is one of FIELDS' names, checked above.
    await env.DB.prepare(`UPDATE bake_progress SET ${field} = ?4, updated_at = ?5 WHERE order_date = ?1 AND loaf = ?2 AND batch = ?3`)
      .bind(date, loaf, batch, value, now).run();
  }
  return { ok: true, saved: clean.length };
}

/*
  The loaves ordered for a bake, as the admin page
  counts them: [{ name, quantity }]. Replaces what
  was saved for that day.
*/
export async function saveBakeCounts(env, input = {}) {
  const date = checkDate(input.date);
  const counts = Array.isArray(input.counts) ? input.counts : [];
  if (counts.length > 100) throw new BakeError("Couldn't save the bake. Refresh the page and try again.");
  const clean = new Map();
  for (const count of counts) {
    const name = String(count?.name ?? "").replace(/\s+/g, " ").trim();
    const quantity = Number(count?.quantity);
    if (!name || name.length > 60 || !Number.isInteger(quantity) || quantity < 0 || quantity > 1000) {
      throw new BakeError("Couldn't save the bake. Refresh the page and try again.");
    }
    const key = loafKey(name);
    const before = clean.get(key);
    clean.set(key, { name: before?.name || name, quantity: (before?.quantity || 0) + quantity });
  }
  await ensureTables(env);
  const now = new Date().toISOString();
  await env.DB.prepare("DELETE FROM bake_counts WHERE order_date = ?1").bind(date).run();
  for (const [loaf, { name, quantity }] of clean) {
    if (!quantity) continue;
    await env.DB.prepare("INSERT INTO bake_counts (order_date, loaf, name, quantity, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(date, loaf, name, quantity, now).run();
  }
  return { ok: true };
}

// One-off fixes to saved bakes, each run once (see bake_upgrades).
export async function bakeUpgradeDone(env, name) {
  await ensureTables(env);
  return Boolean(await env.DB.prepare("SELECT name FROM bake_upgrades WHERE name = ?1").bind(name).first());
}

export async function markBakeUpgradeDone(env, name) {
  await ensureTables(env);
  await env.DB.prepare("INSERT OR IGNORE INTO bake_upgrades (name) VALUES (?1)").bind(name).run();
}

// A day's saved counts: Map of loaf key → quantity.
export async function savedBakeCounts(env, date) {
  await ensureTables(env);
  const { results } = await env.DB.prepare("SELECT loaf, quantity FROM bake_counts WHERE order_date = ?1").bind(date).all();
  return new Map(results.map(({ loaf, quantity }) => [loaf, quantity]));
}

// Lowers one loaf's saved count for a day (0 removes it).
export async function lowerBakeCount(env, date, loaf, quantity) {
  await ensureTables(env);
  if (quantity > 0) {
    await env.DB.prepare("UPDATE bake_counts SET quantity = ?3, updated_at = ?4 WHERE order_date = ?1 AND loaf = ?2 AND quantity > ?3")
      .bind(date, loaf, quantity, new Date().toISOString()).run();
  } else {
    await env.DB.prepare("DELETE FROM bake_counts WHERE order_date = ?1 AND loaf = ?2").bind(date, loaf).run();
  }
}

/*
  An order (or some of its loaves) moved to
  another day: those loaves come off the old day's
  saved count. The saved count keeps delivered
  loaves on the list from the order day on, so
  without this a move on or after the order day
  would leave the loaves counted on both days.
  The new day picks them up from its orders.
*/
export async function takeOffBakeCounts(env, date, items = {}) {
  if (!env.DB || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return;
  await ensureTables(env);
  const now = new Date().toISOString();
  for (const [name, count] of Object.entries(items)) {
    if (!(count > 0)) continue;
    await env.DB.prepare("UPDATE bake_counts SET quantity = MAX(0, quantity - ?3), updated_at = ?4 WHERE order_date = ?1 AND loaf = ?2")
      .bind(date, loafKey(name), count, now).run();
  }
  await env.DB.prepare("DELETE FROM bake_counts WHERE order_date = ?1 AND quantity <= 0").bind(date).run();
}

/*
  Renames loaves added by hand (say "Extra" once you know what it'll be).
  Loaves from orders can't be renamed: they aren't here. If nothing else
  on that day had the old name, its batches' progress moves to the new
  name, unless that loaf already has progress of its own.
*/
export async function renameBakeLoaves(env, id, input = {}) {
  if (!/^\d{1,9}$/.test(String(id))) throw new BakeError("Those loaves aren't on the bake any more. Refresh the page.");
  const name = String(input.name ?? "").replace(/\s+/g, " ").trim();
  if (!name) throw new BakeError("Please type the loaf's new name.");
  if (name.length > 60) throw new BakeError("Please keep the loaf's name to 60 characters.");
  await ensureTables(env);
  const row = await env.DB.prepare("SELECT id, order_date, name, quantity FROM bake_extras WHERE id = ?1").bind(Number(id)).first();
  if (!row) throw new BakeError("Those loaves aren't on the bake any more. Refresh the page.");
  const date = row.order_date;
  const from = loafKey(row.name);
  const to = loafKey(name);
  await env.DB.prepare("UPDATE bake_extras SET name = ?2 WHERE id = ?1").bind(row.id, name).run();
  if (from !== to) {
    const sameDay = (await env.DB.prepare("SELECT id, name FROM bake_extras WHERE order_date = ?1 AND id != ?2").bind(date, row.id).all()).results;
    const others = { n: sameDay.filter(other => loafKey(other.name) === from).length };
    const ordered = await env.DB.prepare("SELECT COUNT(*) AS n FROM bake_counts WHERE order_date = ?1 AND loaf = ?2 AND quantity > 0").bind(date, from).first();
    const taken = await env.DB.prepare("SELECT COUNT(*) AS n FROM bake_progress WHERE order_date = ?1 AND loaf = ?2").bind(date, to).first();
    if (!Number(others.n) && !Number(ordered.n) && !Number(taken.n)) {
      await env.DB.prepare("UPDATE bake_progress SET loaf = ?3 WHERE order_date = ?1 AND loaf = ?2").bind(date, from, to).run();
    }
  }
  return { id: row.id, date, name, quantity: Number(row.quantity) };
}
