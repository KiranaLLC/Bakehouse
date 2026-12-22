/*
==================================================
DELIVERY SCHEDULE (both workers)

Which days customers can choose for delivery,
changed from the admin page's Calendar tab:

  delivery_schedule  one row: the usual weekdays,
                     days' notice, days ahead
  delivery_days      single dates: "off" (no
                     delivery, even on a usual day)
                     or "extra" (delivery, even on
                     an unusual day)

The tables make themselves the first time they're
needed, starting from the values in DELIVERY
(macros.js), so nothing has to be run by hand.
Without a database the starting values are used.
==================================================
*/

import { defaultSchedule, noticeDaysFor } from "../../delivery-rules.js";
import { DELIVERY } from "../../macros.js";

export class ScheduleError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ready = new WeakSet();

function isRealDate(value) {
  return typeof value === "string" && DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

async function ensureTables(env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS delivery_schedule (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    usual_days TEXT NOT NULL,
    notice_days INTEGER NOT NULL,
    book_ahead_days INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS delivery_days (
    date TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('off', 'extra')),
    updated_at TEXT NOT NULL
  )`).run();

  // First time: start from the values in macros.js.
  const now = new Date().toISOString();
  const start = defaultSchedule();
  const created = await env.DB.prepare(`INSERT OR IGNORE INTO delivery_schedule (id, usual_days, notice_days, book_ahead_days, updated_at)
    VALUES (1, ?1, ?2, ?3, ?4)`).bind(start.usualDays.join(","), start.noticeDays, start.bookAheadDays, now).run();
  if (created.meta?.changes) {
    for (const date of start.offDates) {
      await env.DB.prepare("INSERT OR IGNORE INTO delivery_days (date, kind, updated_at) VALUES (?1, 'off', ?2)").bind(date, now).run();
    }
  }
  // Closing by hours came later: add its column, starting from the days' notice.
  const columns = (await env.DB.prepare("PRAGMA table_info(delivery_schedule)").all()).results.map(column => column.name);
  if (!columns.includes("close_hours")) {
    await env.DB.prepare("ALTER TABLE delivery_schedule ADD COLUMN close_hours INTEGER").run();
    await env.DB.prepare("UPDATE delivery_schedule SET close_hours = notice_days * 24 WHERE close_hours IS NULL").run();
  }
  ready.add(env.DB);
}

export async function getSchedule(env) {
  if (!env.DB) return defaultSchedule();
  try {
    await ensureTables(env);
    const row = await env.DB.prepare("SELECT * FROM delivery_schedule WHERE id = 1").first();
    const closeHours = row.close_hours == null ? Number(row.notice_days) * 24 : Number(row.close_hours);
    const { results } = await env.DB.prepare("SELECT date, kind FROM delivery_days ORDER BY date").all();
    return {
      usualDays: String(row.usual_days).split(",").filter(Boolean).map(Number),
      offDates: results.filter(({ kind }) => kind === "off").map(({ date }) => date),
      extraDates: results.filter(({ kind }) => kind === "extra").map(({ date }) => date),
      closeHours,
      windowStart: DELIVERY.windowStart,
      noticeDays: noticeDaysFor(closeHours),
      bookAheadDays: Number(row.book_ahead_days)
    };
  } catch (error) {
    // Better the starting values than no delivery dates at all.
    console.error("Couldn't read the delivery schedule; using the starting values", error);
    return defaultSchedule();
  }
}

// The usual weekdays, when ordering closes and days ahead: { usualDays: [3, 4, 5], closeHours, bookAheadDays }.
export async function saveSchedule(env, input = {}) {
  if (!env.DB) throw new ScheduleError("The delivery schedule needs the pickup database. See README, \"Pickup drops\".");
  const usualDays = [...new Set(Array.isArray(input.usualDays) ? input.usualDays.map(Number) : [])];
  if (usualDays.some(day => !Number.isInteger(day) || day < 0 || day > 6)) throw new ScheduleError("Please choose days of the week.");
  // closeHours: ordering closes this many hours before a day's window starts.
  const closeHours = input.closeHours === undefined ? Number(input.noticeDays) * 24 : Number(input.closeHours);
  const bookAheadDays = Number(input.bookAheadDays);
  if (!Number.isInteger(closeHours) || closeHours < 0 || closeHours > 720) throw new ScheduleError("Close orders should be a whole number of hours from 0 to 720.");
  if (!Number.isInteger(bookAheadDays) || bookAheadDays < 1 || bookAheadDays > 120) throw new ScheduleError("Days ahead should be a whole number from 1 to 120.");
  await ensureTables(env);
  await env.DB.prepare("UPDATE delivery_schedule SET usual_days = ?1, notice_days = ?2, book_ahead_days = ?3, updated_at = ?4, close_hours = ?5 WHERE id = 1")
    .bind(usualDays.sort().join(","), noticeDaysFor(closeHours), bookAheadDays, new Date().toISOString(), closeHours).run();
  return getSchedule(env);
}

/*
  Turn delivery on or off for one date. On a usual
  weekday "off" is saved as a day off; on any other
  day "on" is saved as an extra day; going back to
  normal clears the date. Orders already booked for
  the date are never touched.
*/
export async function setDeliveryDay(env, date, delivering) {
  if (!env.DB) throw new ScheduleError("The delivery schedule needs the pickup database. See README, \"Pickup drops\".");
  if (!isRealDate(date)) throw new ScheduleError("Please choose a date.");
  const schedule = await getSchedule(env);
  const usual = schedule.usualDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
  if (Boolean(delivering) === usual) {
    await env.DB.prepare("DELETE FROM delivery_days WHERE date = ?1").bind(date).run();
  } else {
    await env.DB.prepare(`INSERT INTO delivery_days (date, kind, updated_at) VALUES (?1, ?2, ?3)
      ON CONFLICT (date) DO UPDATE SET kind = excluded.kind, updated_at = excluded.updated_at`)
      .bind(date, delivering ? "extra" : "off", new Date().toISOString()).run();
  }
  return getSchedule(env);
}
