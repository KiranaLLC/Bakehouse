/*
==================================================
DROP EMAILS (both workers)

"A new drop is open" goes to everyone confirmed
on the next-drop list, and "reminder: pickup
tomorrow" to everyone with a paid order for the
drop. Both only when the bakery presses the
button on the orders page: the site never sends
email on its own.
==================================================
*/

import { API } from "../../macros.js";
import { formatMoment, formatPickupWhen } from "../../pickup-rules.js";
import { dropOpenEmail, pickupReminderEmail, sendEmails } from "./email.js";
import { claimEmail, forgetEmail, listSubscribers, logEmail, unsubscribeToken } from "./drops.js";
import { listSessionsSince } from "./stripe-cache.js";
import { CHECKOUT_HOLD_SECONDS, loavesFromMetadata } from "./capacity.js";
import { listMoves, movedOutByOrder, sumItems } from "./moves.js";

const SITE = "https://www.kiranabakehouse.com";


export const announceKey = drop => `announce:${drop.id}`;
export const remindKey = drop => `remind:${drop.id}`;

export function placeLines(drop) {
  return [`Where: ${drop.locationName}, ${drop.locationAddress}`, ...(drop.notes ? [drop.notes] : [])];
}

export function orderPageUrl(env) {
  return `${env.SITE_URL || SITE}/order.html?pickup`;
}

/*
  Each email is claimed in the email log under
  "<kind>:<drop id>:<address>" before it's sent, so
  no one gets the same email twice from the
  schedule, even when runs overlap or a send fails
  halfway (only the ones that didn't go out are let
  go, and the next run sends just those). The
  orders page's buttons pass force, which sends to
  everyone again. "<kind>:<drop id>" keeps a
  summary for the orders page: when, and how many.
*/
async function sendToEach(env, prefix, recipients, makeMessage, { force = false } = {}) {

  const claimed = [];
  const newClaims = new Set();
  for (const email of recipients) {
    const key = `${prefix}:${email}`;
    if (await claimEmail(env, key)) {
      claimed.push(email);
      newClaims.add(email);
    } else if (force) {
      claimed.push(email);
    }
  }

  let sent = 0;
  for (let i = 0; i < claimed.length; i += 100) {
    const batch = claimed.slice(i, i + 100);
    try {
      await sendEmails(env, await Promise.all(batch.map(makeMessage)));
    } catch (error) {
      for (const email of claimed.slice(i).filter(email => newClaims.has(email))) {
        await forgetEmail(env, `${prefix}:${email}`).catch(() => {});
      }
      if (sent) await summarize(env, prefix);
      error.sent = sent;
      throw error;
    }
    sent += batch.length;
  }

  if (sent) await summarize(env, prefix);
  return sent;

}

// "<kind>:<drop id>" = when it last went out, and to how many people in all.
async function summarize(env, prefix) {
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM email_log WHERE key LIKE ?1").bind(`${prefix}:%`).first();
    await logEmail(env, prefix, Number(row?.n) || 0);
  } catch (error) {
    console.error("couldn't update the email log summary", error);
  }
}

// Everyone confirmed on the list, each with their own unsubscribe link.
export async function announceDrop(env, drop, { now = Date.now(), force = false } = {}) {

  const people = (await listSubscribers(env)).map(({ email }) => email);
  const opening = now < Date.parse(drop.opensAt)
    ? `Ordering opens ${formatMoment(drop.opensAt)} and closes ${formatMoment(drop.closesAt)}.`
    : `Ordering is open now and closes ${formatMoment(drop.closesAt)}.`;

  return sendToEach(env, announceKey(drop), people, async email => dropOpenEmail({
    to: email,
    when: formatPickupWhen(drop),
    place: placeLines(drop),
    opening,
    orderUrl: orderPageUrl(env),
    unsubscribeUrl: `${API.origin}/api/unsubscribe?token=${await unsubscribeToken(env, email)}`
  }), { force });

}

// Emails of everyone with a paid order for this drop, each once.
export async function dropCustomerEmails(env, stripe, drop) {
  const since = Math.floor(Date.parse(drop.opensAt) / 1000) - CHECKOUT_HOLD_SECONDS;
  const emails = new Set();
  // Orders moved here count; orders moved wholly to another day don't.
  const moves = await listMoves(env);
  const movedOut = movedOutByOrder(moves);
  for (const session of await listSessionsSince(env, stripe, since)) {
    if (session.status !== "complete" || session.metadata?.fulfillment !== "pickup" || session.metadata?.drop_id !== String(drop.id)) continue;
    const left = (loavesFromMetadata(session) ?? 1) - sumItems(movedOut.get(session.id) || {});
    const email = session.customer_details?.email;
    if (email && left > 0) emails.add(email.toLowerCase());
  }
  for (const move of moves) {
    if (move.dropId === String(drop.id) && move.email && !move.deliveredAt) emails.add(move.email.toLowerCase());
  }
  return [...emails];
}

/*
  For the Drops tab's customer list and "Copy
  emails" button: everyone who ordered from each
  drop, as { name, email }, once per email, from one
  look at Stripe (the bookings count just before has
  usually fetched it already). Loaves already picked
  up still count; orders moved wholly to another day
  don't.
*/
export async function customersByDrop(env, stripe, drops) {
  const byDrop = new Map(drops.map(({ id }) => [String(id), new Map()]));
  if (!drops.length) return new Map();
  const add = (people, email, name) => {
    if (!people || !email) return;
    const key = email.toLowerCase();
    const known = people.get(key);
    if (!known) people.set(key, { name: (name || "").trim(), email: key });
    else if (!known.name && name) known.name = name.trim();
  };
  const earliestOpen = Math.min(...drops.map(({ opensAt }) => Date.parse(opensAt)));
  const since = Math.floor(Math.min(earliestOpen, Date.now()) / 1000) - CHECKOUT_HOLD_SECONDS;
  const moves = await listMoves(env);
  const movedOut = movedOutByOrder(moves);
  for (const session of await listSessionsSince(env, stripe, since, { fresh: false })) {
    const people = byDrop.get(session.metadata?.drop_id);
    if (!people || session.status !== "complete" || session.metadata?.fulfillment !== "pickup") continue;
    const left = (loavesFromMetadata(session) ?? 1) - sumItems(movedOut.get(session.id) || {});
    if (left > 0) add(people, session.customer_details?.email, session.metadata?.customer_name || session.customer_details?.name);
  }
  for (const move of moves) add(byDrop.get(move.dropId), move.email, move.name);
  return new Map([...byDrop].map(([id, people]) => [id,
    [...people.values()].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, "en", { sensitivity: "base" }))]));
}

export async function remindDrop(env, stripe, drop, { force = false } = {}) {
  const emails = await dropCustomerEmails(env, stripe, drop);
  return sendToEach(env, remindKey(drop), emails,
    to => pickupReminderEmail({ to, when: formatPickupWhen(drop), place: placeLines(drop) }), { force });
}

