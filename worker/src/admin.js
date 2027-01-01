/*
==================================================
BAKERY ADMIN

The bakery's private orders page, served by this
worker at /admin so the page and its data share
one origin (the session cookie never has to cross
sites, which Safari would block).

  GET  /admin                                the page itself
  POST /admin/api/login                      { password } → session cookie
  POST /admin/api/logout                     clears the cookie
  GET  /admin/api/orders                     paid orders and invoices not yet delivered
  POST /admin/api/orders/<id>/delivered      { delivered: true | false }
  POST /admin/api/orders/<id>/partial        { items: { "<loaf name>": <loaves delivered so far> } }
  GET  /admin/api/past-orders?days=90        delivered and picked-up orders
  GET  /admin/api/gift-cards                 every gift card and its balance
  POST /admin/api/gift-cards                 { amountCents, recipientName, recipientEmail?, message?, note?, send? }: issue one
  POST /admin/api/gift-cards/<id>/email      email a gift card to its recipient (again)
  POST /admin/api/gift-cards/<id>/cancel     { cancelled: true|false }: cancel or restore a card
  POST /admin/api/orders/<id>/move           { items: { "<loaf name>": <loaves to move> }, deliveryDate | dropId }
  GET  /admin/api/drops                      pickup drops (recent and upcoming)
  POST /admin/api/drops                      create a drop
  POST /admin/api/drops/<id>                 change a drop
  POST /admin/api/drops/<id>/cancel          { cancelled: true | false }
  POST /admin/api/drops/<id>/delete          delete a pickup nobody has ordered from
  GET  /admin/api/schedule                   the delivery schedule (usual days, days off, extra days)
  POST /admin/api/schedule                   { usualDays: [3, 4, 5], noticeDays, bookAheadDays }
  POST /admin/api/schedule/day               { date, delivering: true | false }
  GET  /admin/api/settings/address           which service looks addresses up (and whether Google's key is set)
  POST /admin/api/settings/address           { provider: "osm" | "google" }
  GET  /admin/api/address/suggest|place      address suggestions for the pickup form (Google Maps)
  GET  /admin/api/customers                  everyone who's ordered: orders, loaves, spend, notes
  POST /admin/api/customers/notes            { id, notes }: your notes on a customer
  GET  /admin/api/bakes                      loaves added by hand and each batch's progress
  POST /admin/api/bakes/loaves               { date, name, quantity }: add loaves to a bake
  POST /admin/api/bakes/loaves/<id>/remove   take added loaves off
  POST /admin/api/bakes/loaves/<id>/rename   { name }: rename added loaves ("Extra" → a flavour)
  POST /admin/api/bakes/progress             { date, changes: [{ loaf, batch, field, value }] }
  POST /admin/api/bakes/counts               { date, counts: [{ name, quantity }] }: the loaves ordered
  GET  /admin/api/menu                       every loaf, on the menu and removed
  POST /admin/api/menu                       add a loaf
  POST /admin/api/menu/order                 { ids: [...] }: the menu's new order
  POST /admin/api/menu/<id>                  change a loaf
  POST /admin/api/menu/<id>/remove           { removed: true | false }
  POST /admin/api/menu/photos                upload a photo (the body is the image)
  GET  /admin/api/menu/photos/<id>           an uploaded photo
  GET  /admin/api/subscribers                the "next drop" email list
  POST /admin/api/subscribers/remove         { email }

There's one password, set as a Cloudflare secret:
  npx wrangler secret put ADMIN_PASSWORD
Changing it signs out every device.

Orders come from Stripe: website checkouts, and
invoices (paid or sent). "Delivered" is saved in
Stripe (delivered_at in the payment's or the
invoice's metadata), and delivered orders drop off
the list.
==================================================
*/

import { CONTACT, DELIVERY, PICKUP } from "../../macros.js";
import { productName } from "../../menu.js";
import { bakeryTodayValue, formatDeliveryDate } from "../../delivery-rules.js";
import { NON_LOAF_LINES, invoiceLoafItems } from "./capacity.js";
import { ADMIN_PAGE } from "./admin-page.js";
import { iconResponse } from "./admin-icons.js";
import { cachedOrderHistory } from "./stripe-cache.js";
import { CustomerError, listCustomers, saveCustomerNotes } from "./customers.js";
import { AddressSettingError, addressSettings, handleAddressRoute, saveAddressProvider } from "./address.js";
import { BakeError, addBakeLoaves, bakeUpgradeDone, listBakes, loafKey, lowerBakeCount, markBakeUpgradeDone, removeBakeLoaves, renameBakeLoaves, saveBakeCounts, saveBakeProgress, savedBakeCounts, takeOffBakeCounts } from "./bakes.js";
import {
  DropError,
  createDrop,
  getDrop,
  getDropBookings,
  getEmailLog,
  getQuietDropIds,
  hasDatabase,
  listDrops,
  listSubscribers,
  logEmail,
  removeSubscriber,
  deleteDrop,
  setDropCancelled,
  updateDrop
} from "./drops.js";
import { EmailError, canEmail, deliveredEmail, firstName, pickupReadyEmail, sendEmail } from "./email.js";
import { announceDrop, announceKey, customersByDrop, placeLines, remindDrop, remindKey } from "./email-flows.js";
import { dropStatus, formatMoment, formatPickupWhen, utcToLocal } from "../../pickup-rules.js";
import { GiftCardError, createGiftCard, getGiftCard, listGiftCards, setGiftCardCancelled } from "./gift-cards.js";
import { emailGiftCard } from "./gift-orders.js";
import { canEmail as canSendEmail } from "./email.js";
import { ScheduleError, getSchedule, saveSchedule, setDeliveryDay } from "./schedule.js";
import { MAX_PHOTO_BYTES, MenuError, createMenuItem, imageUrl, listMenu, menuPhotoResponse, refreshMenu, reorderMenu, saveMenuPhoto, setMenuItemRemoved, updateMenuItem } from "./menu.js";
import { getMove, insertMove, listMoves, movedOutByOrder, setMoveDelivered, sumItems, updateMoveItems, updateMoveTarget } from "./moves.js";

const COOKIE_NAME = "kirana_admin";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
// Long enough to keep showing orders whose delivery date has passed but
// that were never marked delivered.
const ORDER_LOOKBACK_SECONDS = 60 * 24 * 60 * 60;
const FAILED_LOGIN_DELAY_MS = 1000;

const encoder = new TextEncoder();

const SEND_BUTTONS = /^\/admin\/api\/(orders\/[^/]+\/email|gift-cards|gift-cards\/\d+\/email|drops\/\d+\/(announce|remind))$/;

export async function handleAdmin(request, env, { stripe }) {

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const secure = url.protocol === "https:";

  // Only these send-button requests (after the password check below) may email.
  if (request.method === "POST" && SEND_BUTTONS.test(path)) env = { ...env, SEND_PRESSED: true };

  try {

    if (request.method === "GET" && path === "/admin") {
      return page();
    }

    // The page's icon (nothing private).
    const icon = request.method === "GET" && iconResponse(path);
    if (icon) return icon;

    if (!env.ADMIN_PASSWORD) {
      return json({ error: "The orders page isn't set up yet. Run: npx wrangler secret put ADMIN_PASSWORD" }, 503);
    }

    // Only this page may change anything (the cookie is also SameSite=Strict).
    if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) {
      return json({ error: "Forbidden." }, 403);
    }

    if (request.method === "POST" && path === "/admin/api/login") {
      return await login(request, env, secure);
    }

    if (request.method === "POST" && path === "/admin/api/logout") {
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0, secure) });
    }

    if (!(await isSignedIn(request, env))) {
      return json({ error: "Please sign in." }, 401);
    }

    // Loaf names on orders follow the menu as changed on the Menu tab.
    await refreshMenu(env);

    if (path.startsWith("/admin/api/menu")) {
      const menu = await handleMenuRoutes(request, path, env);
      if (menu) return menu;
    }

    if (request.method === "GET" && path === "/admin/api/orders") {
      return json(await listOpenOrders(env, stripe));
    }

    if (request.method === "GET" && path === "/admin/api/customers") {
      return json(await listCustomers(env, await orderHistory(env, stripe), entry => historyItems(env, stripe, entry)));
    }
    if (request.method === "POST" && path === "/admin/api/customers/notes") {
      return json(await saveCustomerNotes(env, await request.json().catch(() => ({}))));
    }

    if (path === "/admin/api/settings/address") {
      if (request.method === "GET") return json(await addressSettings(env));
      if (request.method === "POST") return json(await saveAddressProvider(env, await request.json().catch(() => ({}))));
    }
    if (request.method === "GET" && path.startsWith("/admin/api/address/")) {
      const result = await handleAddressRoute(env, url, "/admin/api/address");
      if (result) return json(result);
    }

    if (path.startsWith("/admin/api/bakes")) {
      const bakes = await handleBakeRoutes(request, path, env, stripe);
      if (bakes) return bakes;
    }

    if (path.startsWith("/admin/api/gift-cards")) {
      const gifts = await handleGiftCards(request, path, env);
      if (gifts) return gifts;
    }

    if (request.method === "GET" && path === "/admin/api/past-orders") {
      return json(await listPastOrders(env, stripe, url.searchParams.get("days")));
    }

    const deliveredMatch = path.match(/^\/admin\/api\/orders\/((?:cs|in)_[A-Za-z0-9_]+|mv_\d+)\/delivered$/);
    if (request.method === "POST" && deliveredMatch) {
      const body = await request.json().catch(() => ({}));
      const result = await setDelivered(deliveredMatch[1], body.delivered !== false, env, stripe);
      return json(result, result.ok ? 200 : 400);
    }

    const partialMatch = path.match(/^\/admin\/api\/orders\/((?:cs|in)_[A-Za-z0-9_]+|mv_\d+)\/partial$/);
    if (request.method === "POST" && partialMatch) {
      const body = await request.json().catch(() => ({}));
      const result = await setPartlyDelivered(partialMatch[1], body.items, env, stripe);
      return json(result, result.ok ? 200 : 400);
    }

    const moveMatch = path.match(/^\/admin\/api\/orders\/((?:cs|in)_[A-Za-z0-9_]+|mv_\d+)\/move$/);
    if (request.method === "POST" && moveMatch) {
      const body = await request.json().catch(() => ({}));
      const result = await moveOrder(moveMatch[1], body, env, stripe);
      return json(result, result.ok ? 200 : 400);
    }

    const emailMatch = path.match(/^\/admin\/api\/orders\/((?:cs|in)_[A-Za-z0-9_]+|mv_\d+)\/email$/);
    if (request.method === "POST" && emailMatch) {
      return json(await emailCustomer(emailMatch[1], env, stripe));
    }

    if (path === "/admin/api/schedule" || path === "/admin/api/schedule/day") {
      if (request.method === "GET" && path === "/admin/api/schedule") {
        return json({ schedule: await getSchedule(env), today: bakeryTodayValue() });
      }
      if (request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        const schedule = path.endsWith("/day") ? await setDeliveryDay(env, body.date, body.delivering) : await saveSchedule(env, body);
        return json({ ok: true, schedule });
      }
    }

    const dropRoute = await handleDropRoutes(request, path, env, stripe);
    if (dropRoute) return dropRoute;

    return json({ error: "Not found." }, 404);

  } catch (error) {

    if (error instanceof DropError || error instanceof EmailError || error instanceof ScheduleError || error instanceof MenuError || error instanceof BakeError || error instanceof CustomerError || error instanceof AddressSettingError) {
      return json({ error: error.message }, 400);
    }

    if (/no such table: order_moves/i.test(error.message || "")) {
      return json({ error: "Moving orders needs a new table in the pickup database. Run: npx wrangler d1 execute kirana-pickup --remote --file=schema.sql" }, 400);
    }

    console.error(error);
    return json({ error: error.publicMessage || "Something went wrong. Please try again." }, 500);

  }

}

/*
==================================================
BAKES (see bakes.js)
==================================================
*/

/*
  Once, for moves made before a move took loaves
  off the old day's count: a day that loaves were
  moved away from, on or before today, is recounted
  from its orders (delivered or not, moves applied).
  Where its saved count is higher, it comes down to
  the recount, but by no more than the loaves moved
  away from that day, so nothing else changes.
  If Stripe can't be reached it tries again next
  time the Bakes tab loads.
*/
const PAST_MOVES_FIX = "moves off saved counts";

async function fixCountsForPastMoves(env, stripe) {
  try {
    if (await bakeUpgradeDone(env, PAST_MOVES_FIX)) return;
    const today = bakeryTodayValue();
    const movedAway = new Map();
    for (const move of await listMoves(env)) {
      if (!move.fromDate || move.fromDate > today) continue;
      const day = movedAway.get(move.fromDate) || new Map();
      for (const [name, count] of Object.entries(move.items)) day.set(loafKey(name), (day.get(loafKey(name)) || 0) + count);
      movedAway.set(move.fromDate, day);
    }
    if (movedAway.size) {
      const open = (await listOpenOrders(env, stripe)).orders;
      const past = (await listPastOrders(env, stripe, PAST_DAYS_MAX)).orders;
      for (const [date, moved] of movedAway) {
        const saved = await savedBakeCounts(env, date);
        if (!saved.size) continue;
        const recount = new Map();
        for (const order of [...open, ...past]) {
          if (order.deliveryDate !== date) continue;
          for (const { name, quantity } of order.items) recount.set(loafKey(name), (recount.get(loafKey(name)) || 0) + quantity);
        }
        for (const [loaf, quantity] of saved) {
          const lowest = quantity - (moved.get(loaf) || 0);
          const fixed = Math.max(recount.get(loaf) || 0, lowest);
          if (fixed < quantity) await lowerBakeCount(env, date, loaf, fixed);
        }
      }
    }
    await markBakeUpgradeDone(env, PAST_MOVES_FIX);
  } catch (error) {
    console.error("Couldn't fix bake counts for past moves; will try again", error);
  }
}

async function handleBakeRoutes(request, path, env, stripe) {
  if (request.method === "GET" && path === "/admin/api/bakes") {
    if (!env.DB) return json({ ready: false, counts: [], extras: [], progress: [] });
    await fixCountsForPastMoves(env, stripe);
    return json({ ready: true, ...(await listBakes(env, bakeryTodayValue())) });
  }
  if (request.method !== "POST") return null;
  const body = await request.json().catch(() => ({}));
  if (path === "/admin/api/bakes/loaves") return json({ ok: true, extra: await addBakeLoaves(env, body) });
  if (path === "/admin/api/bakes/progress") return json(await saveBakeProgress(env, body));
  if (path === "/admin/api/bakes/counts") return json(await saveBakeCounts(env, body));
  const rename = path.match(/^\/admin\/api\/bakes\/loaves\/(\d+)\/rename$/);
  if (rename) return json({ ok: true, extra: await renameBakeLoaves(env, rename[1], body) });
  const remove = path.match(/^\/admin\/api\/bakes\/loaves\/(\d+)\/remove$/);
  if (remove) {
    await removeBakeLoaves(env, remove[1]);
    return json({ ok: true });
  }
  return null;
}

/*
==================================================
MENU (see menu.js)
==================================================
*/

function adminMenuItem(item) {
  return { ...item, imageUrl: imageUrl(item.image, "/admin/api/menu/photos/", SITE) };
}

async function handleMenuRoutes(request, path, env) {

  if (request.method === "GET" && path === "/admin/api/menu") {
    if (!env.DB) return json({ ready: false, items: [] });
    return json({ ready: true, items: (await listMenu(env)).map(adminMenuItem) });
  }

  const photo = path.match(/^\/admin\/api\/menu\/photos\/(\d+)$/);
  if (request.method === "GET" && photo) {
    return await menuPhotoResponse(env, photo[1], { "X-Robots-Tag": "noindex, nofollow" }) || json({ error: "Not found." }, 404);
  }

  if (request.method !== "POST") return null;

  if (path === "/admin/api/menu/photos") {
    const size = Number(request.headers.get("Content-Length") || 0);
    if (size > MAX_PHOTO_BYTES) throw new MenuError("That photo is too big. Please choose a smaller one.");
    const image = await saveMenuPhoto(env, request.headers.get("Content-Type"), await request.arrayBuffer());
    return json({ ok: true, image, imageUrl: imageUrl(image, "/admin/api/menu/photos/", SITE) });
  }

  const body = await request.json().catch(() => ({}));

  if (path === "/admin/api/menu") {
    return json({ ok: true, item: adminMenuItem(await createMenuItem(env, body)) });
  }

  if (path === "/admin/api/menu/order") {
    return json({ ok: true, items: (await reorderMenu(env, body.ids)).map(adminMenuItem) });
  }

  const remove = path.match(/^\/admin\/api\/menu\/([a-z0-9_]+)\/remove$/);
  if (remove) {
    return json({ ok: true, item: adminMenuItem(await setMenuItemRemoved(env, remove[1], body.removed !== false)) });
  }

  const change = path.match(/^\/admin\/api\/menu\/([a-z0-9_]+)$/);
  if (change) {
    return json({ ok: true, item: adminMenuItem(await updateMenuItem(env, change[1], body)) });
  }

  return null;
}

/*
==================================================
RESPONSES
==================================================
*/

// The public website, for the menu's photos that live there (img/menu/).
const SITE = "https://www.kiranabakehouse.com";

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff"
};

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...PRIVATE_HEADERS, ...headers, "Content-Type": "application/json" } });
}

function page() {
  return new Response(ADMIN_PAGE, {
    headers: {
      ...PRIVATE_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob: ${SITE}; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`
    }
  });
}

/*
==================================================
SIGNING IN

The session cookie is "<expiry>.<signature>",
signed with the admin password, so it can't be
forged and changing the password ends it.
==================================================
*/

async function login(request, env, secure) {

  const { password } = await request.json().catch(() => ({}));

  if (typeof password !== "string" || !(await passwordMatches(password, env.ADMIN_PASSWORD))) {
    // Slows down anyone guessing.
    await new Promise(resolve => setTimeout(resolve, FAILED_LOGIN_DELAY_MS));
    return json({ error: "That password isn't right." }, 401);
  }

  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const token = `${expires}.${toHex(await sign(env.ADMIN_PASSWORD, `session:${expires}`))}`;

  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(token, SESSION_SECONDS, secure) });

}

function sessionCookie(value, maxAge, secure) {
  return `${COOKIE_NAME}=${value}; Max-Age=${maxAge}; Path=/admin; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

async function isSignedIn(request, env) {

  const cookie = (request.headers.get("Cookie") || "")
    .split(";")
    .map(part => part.trim())
    .find(part => part.startsWith(`${COOKIE_NAME}=`));

  const [expires, signature] = (cookie?.slice(COOKIE_NAME.length + 1) || "").split(".");

  if (!/^\d+$/.test(expires || "") || Number(expires) < Date.now() / 1000 || !/^[0-9a-f]{64}$/.test(signature || "")) {
    return false;
  }

  return verify(env.ADMIN_PASSWORD, `session:${expires}`, fromHex(signature));

}

// Compares in constant time, so response timing doesn't leak the password.
async function passwordMatches(given, actual) {
  const expected = await sign("kirana-admin-password", actual);
  return verify("kirana-admin-password", given, expected);
}

async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function sign(secret, message) {
  return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(message)));
}

async function verify(secret, message, signature) {
  return crypto.subtle.verify("HMAC", await hmacKey(secret), signature, encoder.encode(message));
}

function toHex(bytes) {
  return [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  return new Uint8Array(hex.match(/../g).map(pair => parseInt(pair, 16)));
}

/*
==================================================
ORDERS
==================================================
*/

/*
  Every paid delivery order not yet marked
  delivered, oldest delivery date first, plus the
  loaves to bake for each date.
*/
async function listOpenOrders(env, stripe) {

  const since = Math.floor(Date.now() / 1000) - ORDER_LOOKBACK_SECONDS;
  const today = bakeryTodayValue();
  const moves = await listMoves(env);
  const movedOut = movedOutByOrder(moves);
  const orders = [];
  let startingAfter;

  do {

    const page = await stripe(env, "GET", "/checkout/sessions", {
      limit: 100,
      status: "complete",
      created: { gte: since },
      starting_after: startingAfter,
      expand: ["data.payment_intent", "data.customer"]
    });

    for (const session of page.data) {
      if (!isOpenOrder(session)) continue;
      orders.push(await describeOrder(session, today, env, stripe));
    }

    startingAfter = page.has_more ? page.data.at(-1).id : undefined;

  } while (startingAfter);

  orders.push(...await listOpenInvoices(env, stripe, since, today));

  // Loaves moved to another day leave their order and show up on that day.
  const drops = new Map();
  const dropFor = async id => {
    if (!id || !hasDatabase(env)) return null;
    if (!drops.has(id)) drops.set(id, await getDrop(env, Number(id)));
    return drops.get(id);
  };
  const open = [];
  for (const order of orders) {
    const moved = movedOut.get(order.id);
    if (!moved) { open.push(order); continue; }
    const left = withoutMoved(order, moved);
    left.movedTo = await describeMovedTo(moves.filter(move => move.orderId === order.id), dropFor);
    if (left.loaves > 0) open.push(left);
  }
  for (const move of moves) {
    if (!move.deliveredAt) open.push(describeMove(move, today, await dropFor(move.dropId)));
  }
  orders.length = 0;
  orders.push(...open);

  // Dated orders first, oldest date first; invoices with no delivery date last.
  // (Plain comparison: localeCompare would sort "~" before digits.)
  const sortKey = order => order.deliveryDate || "~";
  orders.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0) || a.created - b.created);

  // When each order's email was sent from this page (email turned on only).
  const emailReady = canEmail(env);
  if (emailReady) {
    const log = await getEmailLog(env, orders.map(({ id }) => `order:${id}`));
    for (const order of orders) order.emailedAt = log.get(`order:${order.id}`)?.sentAt || "";
  }

  await markRepeatCustomers(env, stripe, orders);

  return { today, emailReady, contact: CONTACT, orders, prep: prepByDate(orders) };

}

/*
==================================================
REPEAT CUSTOMERS

Each order says which order it is for that
customer (1 = their first) and when they first
ordered. A customer is matched by email or by
phone number, over every paid order and invoice
in Stripe. The list is kept for 5 minutes
(stripe-cache.js).
==================================================
*/

function customerEmail(email) {
  return String(email || "").trim().toLowerCase();
}

// The last 10 digits, so +1 (650) 555-0100 and 6505550100 match.
function customerPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : "";
}

function orderHistory(env, stripe) {
  return cachedOrderHistory(env, () => loadOrderHistory(env, stripe));
}

/*
  Every paid order and invoice, oldest details kept: who (email, phone,
  name), when, how it went out, what it cost and its loaves. items is
  null when it would take another Stripe call (an old order without its
  items saved on it, an invoice with many lines); customers.js fills
  those in.
*/
async function loadOrderHistory(env, stripe) {
  const orders = [];
  let startingAfter;
  do {
    const page = await stripe(env, "GET", "/checkout/sessions", { limit: 100, status: "complete", starting_after: startingAfter });
    for (const session of page.data) {
      const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
      if (!paid || !orderDate(session)) continue;
      const metadata = session.metadata || {};
      orders.push({
        id: session.id,
        kind: "checkout",
        created: session.created,
        date: orderDate(session),
        fulfillment: isPickup(session) ? "pickup" : "delivery",
        name: metadata.customer_name || session.customer_details?.name || "",
        email: customerEmail(session.customer_details?.email),
        phone: customerPhone(metadata.customer_phone),
        phoneShown: metadata.customer_phone || "",
        totalCents: session.amount_total || 0,
        items: metadata.items ? await orderItems(session, env, stripe) : null
      });
    }
    startingAfter = page.has_more ? page.data.at(-1).id : undefined;
  } while (startingAfter);
  for (const status of ["paid", "open"]) {
    startingAfter = undefined;
    do {
      const page = await stripe(env, "GET", "/invoices", { limit: 100, status, starting_after: startingAfter });
      for (const invoice of page.data) {
        const phone = invoice.customer_shipping?.phone || invoice.customer_phone || "";
        orders.push({
          id: invoice.id,
          kind: "invoice",
          invoiceNumber: invoice.number || "",
          unpaid: status !== "paid",
          created: invoice.created,
          date: /^\d{4}-\d{2}-\d{2}$/.test(invoice.metadata?.delivery_date || "") ? invoice.metadata.delivery_date : "",
          fulfillment: invoice.metadata?.drop_id ? "pickup" : "delivery",
          name: invoice.customer_shipping?.name || invoice.customer_name || "",
          email: customerEmail(invoice.customer_email),
          phone: customerPhone(phone),
          phoneShown: phone,
          totalCents: status === "paid" ? invoice.amount_paid || 0 : 0,
          items: invoice.lines && !invoice.lines.has_more ? invoiceLoafItems(invoice.lines.data || []) : null
        });
      }
      startingAfter = page.has_more ? page.data.at(-1).id : undefined;
    } while (startingAfter);
  }
  return orders;
}

// The loaves of an order whose history entry had none: from Stripe.
async function historyItems(env, stripe, entry) {
  if (entry.kind === "invoice") {
    return invoiceLoafItems((await stripe(env, "GET", `/invoices/${entry.id}/lines`, { limit: 100 })).data);
  }
  return orderItems({ id: entry.id, metadata: {} }, env, stripe);
}

async function markRepeatCustomers(env, stripe, orders) {
  let history;
  try {
    history = await orderHistory(env, stripe);
  } catch (error) {
    console.error("Couldn't count repeat customers", error);
    return;
  }
  for (const order of orders) {
    if (order.kind === "moved") continue;
    const email = customerEmail(order.email);
    const phone = customerPhone(order.phone);
    if (!email && !phone) continue;
    const theirs = history.filter(past => (email && past.email === email) || (phone && past.phone === phone));
    const before = theirs.filter(past => past.created < order.created);
    order.customerOrder = before.length + 1;
    order.customerOrders = Math.max(theirs.length, order.customerOrder);
    order.customerSince = before.length ? Math.min(...before.map(past => past.created)) : order.created;
  }
}


function isPickup(session) {
  return session.metadata?.fulfillment === "pickup";
}

// The day the order goes out: its delivery date, or its pickup date.
function orderDate(session) {
  return session.metadata?.delivery_date || (isPickup(session) ? session.metadata?.pickup_date : "") || "";
}

/*
==================================================
GIFT CARDS (see gift-cards.js)

Every card with what's left on it, and issuing a
card from here (a giveaway, or making up for a
mistake), emailed to them if there's an address.
==================================================
*/

async function handleGiftCards(request, path, env) {
  try {
    if (request.method === "GET" && path === "/admin/api/gift-cards") {
      return json({ ...(env.DB ? await listGiftCards(env) : { ready: false, cards: [] }), emailReady: canSendEmail(env) });
    }
    if (request.method === "POST" && path === "/admin/api/gift-cards") {
      const body = await request.json().catch(() => ({}));
      const card = await issueGiftCard(env, body);
      let emailed = false;
      let emailError = "";
      if (body.send && card.recipientEmail) {
        try {
          await emailGiftCard(env, card);
          emailed = true;
        } catch (error) {
          emailError = error.message;
        }
      }
      return json({ ok: true, card, emailed, emailError });
    }
    const cancelMatch = path.match(/^\/admin\/api\/gift-cards\/(\d+)\/cancel$/);
    if (request.method === "POST" && cancelMatch) {
      const body = await request.json().catch(() => ({}));
      return json({ ok: true, card: await setGiftCardCancelled(env, cancelMatch[1], body.cancelled !== false) });
    }
    const match = path.match(/^\/admin\/api\/gift-cards\/(\d+)\/email$/);
    if (request.method === "POST" && match) {
      const card = await getGiftCard(env, match[1]);
      if (!card) return json({ error: "That gift card wasn't found." }, 404);
      if (!canSendEmail(env)) return json({ error: "Email isn't set up yet, so copy the code and send it yourself." }, 400);
      await emailGiftCard(env, card);
      return json({ ok: true });
    }
  } catch (error) {
    if (error instanceof GiftCardError || error instanceof EmailError) return json({ error: error.message }, 400);
    if (/no such table: gift_card/i.test(error.message || "")) {
      return json({ error: "Gift cards need new tables in the pickup database. Run: npx wrangler d1 execute kirana-pickup --remote --file=schema.sql" }, 400);
    }
    throw error;
  }
  return null;
}

async function issueGiftCard(env, input) {
  const amountCents = Number(input?.amountCents);
  if (!Number.isInteger(amountCents) || amountCents < 100 || amountCents > 100000) {
    throw new GiftCardError("Enter an amount from $1 to $1,000.");
  }
  const recipientName = String(input?.recipientName ?? "").trim().slice(0, 60);
  const recipientEmail = String(input?.recipientEmail ?? "").trim().toLowerCase().slice(0, 254);
  if (!recipientName) throw new GiftCardError("Who is it for? Add their name.");
  if (recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) throw new GiftCardError("That email address doesn't look right.");
  return createGiftCard(env, {
    amountCents,
    source: "issued",
    fromName: "Kirana Bakehouse",
    recipientName,
    recipientEmail,
    message: String(input?.message ?? "").trim().slice(0, 300),
    note: String(input?.note ?? "").trim().slice(0, 200)
  });
}

/*
==================================================
PAST ORDERS

Orders already delivered or picked up, newest
first, from the last `days` days (by when they
were placed): website orders, invoices and moved
parts. Read only, apart from Undo, which puts an
order back on the list.
==================================================
*/

// The Past tab only goes back this far.
const PAST_DAYS_DEFAULT = 30;
const PAST_DAYS_MAX = 30;

async function listPastOrders(env, stripe, daysParam) {

  const days = Math.min(Math.max(Number.parseInt(daysParam, 10) || PAST_DAYS_DEFAULT, 1), PAST_DAYS_MAX);
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const today = bakeryTodayValue();
  const moves = await listMoves(env);
  const movedOut = movedOutByOrder(moves);
  const orders = [];

  let startingAfter;
  do {
    const page = await stripe(env, "GET", "/checkout/sessions", {
      limit: 100,
      status: "complete",
      created: { gte: since },
      starting_after: startingAfter,
      expand: ["data.payment_intent", "data.customer"]
    });
    for (const session of page.data) {
      const paid = session.payment_status === "paid" || session.payment_status === "no_payment_required";
      if (!paid || !orderDate(session) || !deliveredAt(session)) continue;
      const order = await describeOrder(session, today, env, stripe);
      const moved = movedOut.get(session.id);
      const left = moved ? withoutMoved(order, moved) : order;
      // Wholly moved: its moved parts are listed instead.
      if (left.loaves > 0) orders.push({ ...left, deliveredAt: deliveredAt(session) });
    }
    startingAfter = page.has_more ? page.data.at(-1).id : undefined;
  } while (startingAfter);

  startingAfter = undefined;
  do {
    const page = await stripe(env, "GET", "/invoices", { limit: 100, status: "paid", created: { gte: since }, starting_after: startingAfter });
    for (const invoice of page.data) {
      if (!invoice.metadata?.delivered_at) continue;
      orders.push({ ...await describeInvoice(invoice, today, env, stripe), deliveredAt: invoice.metadata.delivered_at });
    }
    startingAfter = page.has_more ? page.data.at(-1).id : undefined;
  } while (startingAfter);

  for (const move of moves) {
    if (!move.deliveredAt || Date.parse(move.createdAt) / 1000 < since) continue;
    const drop = move.dropId && hasDatabase(env) ? await getDrop(env, Number(move.dropId)) : null;
    orders.push({ ...describeMove(move, today, drop), deliveredAt: move.deliveredAt });
  }

  // Newest delivery date first.
  orders.sort((a, b) => (a.deliveryDate < b.deliveryDate ? 1 : a.deliveryDate > b.deliveryDate ? -1 : 0) || b.created - a.created);

  return {
    days,
    maxDays: PAST_DAYS_MAX,
    orders,
    totals: {
      orders: orders.filter(({ kind }) => kind !== "moved").length,
      loaves: orders.reduce((total, { loaves }) => total + loaves, 0),
      paidCents: orders.reduce((total, { totalCents, unpaid }) => total + (unpaid ? 0 : totalCents || 0), 0)
    }
  };

}

function isOpenOrder(session) {
  return Boolean(orderDate(session))
    && (session.payment_status === "paid" || session.payment_status === "no_payment_required")
    && !deliveredAt(session);
}

// Saved on the payment, or on the customer for an order that was free
// (a 100% discount has no payment).
function deliveredAt(session) {
  return session.payment_intent?.metadata?.delivered_at || session.customer?.metadata?.delivered_at || "";
}

/*
  PARTLY DELIVERED

  When only some loaves have gone out, the orders
  page saves how many of each in delivered_items,
  next to delivered_at: {"House White":1,"Pesto":2}.
  The order stays on the list (and in the prep
  counts, for what's left) until it's fully
  delivered.
*/
function parseDeliveredItems(value) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function withDelivered(items, delivered) {
  return items.map(item => ({ ...item, delivered: Math.min(item.quantity, Math.max(0, Number(delivered[item.name]) || 0)) }));
}

// An order with the loaves moved to other days taken off.
function withoutMoved(order, moved) {
  const items = order.items
    .map(item => {
      const quantity = Math.max(0, item.quantity - (moved[item.name] || 0));
      return { ...item, quantity, delivered: Math.min(item.delivered || 0, quantity) };
    })
    .filter(({ quantity }) => quantity > 0);
  return {
    ...order,
    items,
    loaves: items.reduce((total, { quantity }) => total + quantity, 0),
    loavesDelivered: items.reduce((total, { delivered }) => total + delivered, 0),
    movedLoaves: sumItems(moved)
  };
}

async function describeMovedTo(moves, dropFor) {
  const list = [];
  for (const move of moves) {
    const drop = await dropFor(move.dropId);
    const date = drop ? drop.pickupDate : move.deliveryDate;
    list.push({ label: date ? formatDeliveryDate(date) : "another day", loaves: sumItems(move.items) });
  }
  return list;
}

/*
  A moved part, shown as its own order on its new
  day. Its id is "mv_<number>".
*/
function describeMove(move, today, drop) {
  const pickup = move.fulfillment === "pickup";
  // A pickup moved to a day with no drop keeps the day it was given.
  const date = move.dropId ? drop?.pickupDate || "" : move.deliveryDate;
  const items = withDelivered(Object.entries(move.items).map(([name, quantity]) => ({ name, quantity })), move.deliveredItems);
  return {
    id: move.partId,
    kind: "moved",
    orderId: move.orderId,
    fulfillment: pickup ? "pickup" : "delivery",
    dropId: move.dropId,
    pickupWhen: drop ? formatPickupWhen(drop) : pickup && date ? `${formatDeliveryDate(date)} (arranged with the customer)` : "",
    unpaid: false,
    created: Math.floor(Date.parse(move.createdAt) / 1000) || 0,
    deliveryDate: date,
    deliveryLabel: date ? formatDeliveryDate(date) : "Pickup drop not found",
    pastDue: Boolean(date) && date < today,
    name: move.name,
    phone: move.phone,
    email: move.email,
    address: drop ? `${drop.locationName}, ${drop.locationAddress}` : move.address,
    notes: move.notes,
    items,
    loaves: items.reduce((total, { quantity }) => total + quantity, 0),
    loavesDelivered: items.reduce((total, { delivered }) => total + delivered, 0),
    movedFrom: move.fromDate,
    movedFromLabel: move.fromDate ? formatDeliveryDate(move.fromDate) : "",
    totalCents: 0,
    tipCents: 0
  };
}

function sessionDeliveredItems(session) {
  return parseDeliveredItems(session.payment_intent?.metadata?.delivered_items || session.customer?.metadata?.delivered_items);
}

async function describeOrder(session, today, env, stripe) {

  const metadata = session.metadata;
  const items = withDelivered(await orderItems(session, env, stripe), sessionDeliveredItems(session));
  const pickup = isPickup(session);
  const date = orderDate(session);

  return {
    id: session.id,
    kind: "checkout",
    fulfillment: pickup ? "pickup" : "delivery",
    dropId: pickup ? metadata.drop_id : "",
    pickupWhen: pickup ? metadata.pickup_label || "" : "",
    unpaid: false,
    created: session.created,
    deliveryDate: date,
    deliveryLabel: formatDeliveryDate(date),
    pastDue: date < today,
    name: metadata.customer_name || session.customer_details?.name || "",
    phone: metadata.customer_phone || "",
    email: session.customer_details?.email || "",
    address: (pickup ? metadata.pickup_location : metadata.delivery_address) || "",
    notes: metadata.delivery_notes || "",
    items,
    loaves: items.reduce((total, { quantity }) => total + quantity, 0),
    loavesDelivered: items.reduce((total, { delivered }) => total + delivered, 0),
    totalCents: session.amount_total || 0,
    tipCents: Number(metadata.tip_cents) || 0,
    serviceFeeCents: Number(metadata.service_fee_cents) || 0,
    giftCents: Number(metadata.gift_cents) || 0,
    giftCardsBoughtCents: Number(metadata.gift_cards_cents) || 0
  };

}

/*
  Loaves in an order as [{ name, quantity }]. New
  orders list them in metadata ("house_white:2");
  older ones are read from their Stripe line items.
  Loaves that have since left the menu keep the
  name they were sold under.
*/
async function orderItems(session, env, stripe) {

  if (session.metadata?.items) {
    return session.metadata.items.split(",").map(entry => {
      const [productId, quantity] = entry.split(":");
      return { name: productName(productId), quantity: Number(quantity) || 0 };
    }).filter(({ quantity }) => quantity > 0);
  }

  const lineItems = await stripe(env, "GET", `/checkout/sessions/${session.id}/line_items`, { limit: 100 });

  return lineItems.data
    .filter(({ description }) => !NON_LOAF_LINES.has(description))
    .map(({ description, quantity }) => ({ name: description, quantity }));

}

/*
==================================================
EMAILING A CUSTOMER

"Your order has been delivered", or "your order is
ready for pickup", sent straight from the orders
page through Resend. The order is read fresh from
Stripe so the email matches it.
==================================================
*/

async function emailCustomer(id, env, stripe) {

  if (!canEmail(env)) throw new EmailError("Email isn't set up yet, so use the draft instead.");

  const order = await describeAny(id, bakeryTodayValue(), env, stripe);
  if (!order) throw new EmailError("That order wasn't found.");

  if (!order.email) throw new EmailError("This order has no email address.");

  // Website orders are people ("Hi Ben"); invoices are often businesses.
  const name = order.kind === "invoice" ? order.name || "there" : firstName(order.name);
  let message;

  if (order.fulfillment === "pickup") {
    const drop = order.dropId && hasDatabase(env) ? await getDrop(env, Number(order.dropId)) : null;
    message = pickupReadyEmail({ to: order.email, name, items: order.items, when: order.pickupWhen, place: drop ? placeLines(drop) : [`Where: ${order.address}`] });
  } else {
    message = deliveredEmail({ to: order.email, name, items: order.items });
  }

  await sendEmail(env, message);
  if (hasDatabase(env)) await logEmail(env, `order:${id}`, 1).catch(() => {});

  return { ok: true, sentAt: new Date().toISOString() };

}

// Any order or moved part by id, as the orders page shows it (loaves moved
// off an order are taken off it). null if a moved part isn't found.
async function describeAny(id, today, env, stripe) {
  if (id.startsWith("mv_")) {
    const move = await getMove(env, id);
    return move ? describeMove(move, today, move.dropId ? await getDrop(env, Number(move.dropId)) : null) : null;
  }
  const order = id.startsWith("cs_")
    ? await describeOrder(await stripe(env, "GET", `/checkout/sessions/${id}`, { expand: ["payment_intent", "customer"] }), today, env, stripe)
    : await describeInvoice(await stripe(env, "GET", `/invoices/${id}`, {}), today, env, stripe);
  const moved = movedOutByOrder(await listMoves(env)).get(id);
  return moved ? withoutMoved(order, moved) : order;
}

/*
==================================================
INVOICES

Invoices made in the Stripe Dashboard, e.g. for
catering. Paid ones, and sent ones not yet paid
(shown as "Unpaid"); drafts and voided invoices
are left out. To give one a delivery date, add
metadata delivery_date = YYYY-MM-DD to it in
Stripe; without it, it's listed under "No
delivery date set".
==================================================
*/

async function listOpenInvoices(env, stripe, since, today) {

  const invoices = [];

  for (const status of ["paid", "open"]) {
    let startingAfter;
    do {
      const page = await stripe(env, "GET", "/invoices", { limit: 100, status, created: { gte: since }, starting_after: startingAfter });
      for (const invoice of page.data) {
        if (invoice.metadata?.delivered_at) continue;
        invoices.push(await describeInvoice(invoice, today, env, stripe));
      }
      startingAfter = page.has_more ? page.data.at(-1).id : undefined;
    } while (startingAfter);
  }

  return invoices;

}

async function describeInvoice(invoice, today, env, stripe) {

  // An invoice with drop_id is a pickup order for that drop.
  const dropId = /^\d+$/.test(invoice.metadata?.drop_id || "") ? invoice.metadata.drop_id : "";
  const drop = dropId && hasDatabase(env) ? await getDrop(env, Number(dropId)) : null;
  const date = drop ? drop.pickupDate
    : /^\d{4}-\d{2}-\d{2}$/.test(invoice.metadata?.delivery_date || "") ? invoice.metadata.delivery_date : "";
  const lines = invoice.lines?.has_more
    ? (await stripe(env, "GET", `/invoices/${invoice.id}/lines`, { limit: 100 })).data
    : invoice.lines?.data || [];
  const items = withDelivered(invoiceLoafItems(lines), parseDeliveredItems(invoice.metadata?.delivered_items));
  const shipping = invoice.customer_shipping;
  const paid = invoice.status === "paid";

  return {
    id: invoice.id,
    kind: "invoice",
    fulfillment: dropId ? "pickup" : "delivery",
    dropId,
    pickupWhen: drop ? formatPickupWhen(drop) : "",
    invoiceNumber: invoice.number || "",
    unpaid: !paid,
    created: invoice.created,
    deliveryDate: date,
    deliveryLabel: date ? formatDeliveryDate(date) : "No delivery date set",
    pastDue: Boolean(date) && date < today,
    name: shipping?.name || invoice.customer_name || "",
    phone: shipping?.phone || invoice.customer_phone || "",
    email: invoice.customer_email || "",
    address: drop ? `${drop.locationName}, ${drop.locationAddress}` : formatStripeAddress(shipping?.address || invoice.customer_address),
    notes: invoice.description || "",
    items,
    loaves: items.reduce((total, { quantity }) => total + quantity, 0),
    loavesDelivered: items.reduce((total, { delivered }) => total + delivered, 0),
    totalCents: paid ? invoice.amount_paid : invoice.amount_due,
    tipCents: 0
  };

}

function formatStripeAddress(address) {
  if (!address) return "";
  const cityLine = [address.city, [address.state, address.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return [address.line1, address.line2, cityLine].filter(Boolean).join(", ");
}

// For each delivery date: how many of each loaf still to bake or hand over, most first.
export function prepByDate(orders) {

  const dates = new Map();

  for (const order of orders) {
    const day = dates.get(order.deliveryDate) || { date: order.deliveryDate, label: order.deliveryLabel, pastDue: order.pastDue, orders: 0, total: 0, loaves: new Map() };
    day.orders += 1;
    for (const { name, quantity, delivered = 0 } of order.items) {
      const left = quantity - delivered;
      if (left <= 0) continue;
      day.loaves.set(name, (day.loaves.get(name) || 0) + left);
      day.total += left;
    }
    dates.set(order.deliveryDate, day);
  }

  return [...dates.values()].map(day => ({
    ...day,
    loaves: [...day.loaves].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name))
  }));

}

/*
  Saves how many of each loaf have gone out so
  far. Once every loaf has, the order is marked
  delivered and leaves the list.
*/
async function setPartlyDelivered(id, input, env, stripe) {

  const target = id.startsWith("mv_") ? await findMoveTarget(id, env) : await findDeliveryTarget(id, env, stripe);
  if (!target.ok) return target;

  const delivered = {};
  for (const item of target.items) {
    const count = Number(input?.[item.name]);
    if (input?.[item.name] === undefined || input[item.name] === "") continue;
    if (!Number.isInteger(count) || count < 0 || count > item.quantity) {
      return { ok: false, error: `${item.name}: enter a number from 0 to ${item.quantity}.` };
    }
    if (count > 0) delivered[item.name] = count;
  }

  const total = target.items.reduce((sum, { quantity }) => sum + quantity, 0);
  const done = Object.values(delivered).reduce((sum, count) => sum + count, 0);
  const complete = total > 0 && done === total;
  const value = JSON.stringify(delivered);

  if (value.length > 500) return { ok: false, error: "Too many loaf types to save on this order." };

  if (target.move) {
    await setMoveDelivered(env, target.move, { deliveredItems: delivered, deliveredAt: complete ? new Date().toISOString() : "" });
    return { ok: true, delivered, loavesDelivered: done, loaves: total, complete };
  }

  await stripe(env, "POST", target.path, { metadata: {
    // Empty values remove the keys in Stripe.
    delivered_items: done ? value : "",
    delivered_at: complete ? new Date().toISOString() : ""
  } });

  return { ok: true, delivered, loavesDelivered: done, loaves: total, complete };

}

// A moved part's loaves; its delivered state lives in the database.
async function findMoveTarget(id, env) {
  const move = await getMove(env, id);
  if (!move) return { ok: false, error: "That moved order wasn't found." };
  return { ok: true, move, items: Object.entries(move.items).map(([name, quantity]) => ({ name, quantity })) };
}

// The loaves still on an order, after any moved to other days.
async function itemsLeft(id, items, env) {
  const moved = movedOutByOrder(await listMoves(env)).get(id) || {};
  return items.map(item => ({ ...item, quantity: Math.max(0, item.quantity - (moved[item.name] || 0)) })).filter(({ quantity }) => quantity > 0);
}

// Where an order's delivered state lives in Stripe, and its loaves (those
// still on it, not moved to another day).
async function findDeliveryTarget(id, env, stripe) {

  if (id.startsWith("in_")) {
    const invoice = await stripe(env, "GET", `/invoices/${id}`, {});
    if (invoice.status !== "paid" && invoice.status !== "open") {
      return { ok: false, error: "Only paid or sent invoices can be marked delivered." };
    }
    const lines = invoice.lines?.has_more
      ? (await stripe(env, "GET", `/invoices/${id}/lines`, { limit: 100 })).data
      : invoice.lines?.data || [];
    return { ok: true, path: `/invoices/${id}`, items: await itemsLeft(id, invoiceLoafItems(lines), env) };
  }

  const session = await stripe(env, "GET", `/checkout/sessions/${id}`, {});
  if (session.status !== "complete" || !orderDate(session)) {
    return { ok: false, error: "That isn't a completed delivery order." };
  }
  const items = await itemsLeft(id, await orderItems(session, env, stripe), env);
  if (session.payment_intent) return { ok: true, path: `/payment_intents/${session.payment_intent}`, items };
  if (session.customer) return { ok: true, path: `/customers/${session.customer}`, items };
  return { ok: false, error: "This order has no payment or customer in Stripe to mark." };

}

/*
  Marks an order delivered (or not, to undo a
  mistaken tick) on its Stripe payment, or on
  the invoice itself.
*/
async function setDelivered(id, delivered, env, stripe) {

  const value = delivered ? new Date().toISOString() : "";

  if (id.startsWith("mv_")) {
    const move = await getMove(env, id);
    if (!move) return { ok: false, error: "That moved order wasn't found." };
    // Undoing a tick keeps any loaves marked as partly delivered.
    await setMoveDelivered(env, move, { deliveredItems: delivered ? {} : move.deliveredItems, deliveredAt: value });
    return { ok: true, delivered };
  }

  // An empty value removes the key in Stripe.
  const params = { metadata: { delivered_at: value } };

  if (id.startsWith("in_")) {
    const invoice = await stripe(env, "GET", `/invoices/${id}`, {});
    if (invoice.status !== "paid" && invoice.status !== "open") {
      return { ok: false, error: "Only paid or sent invoices can be marked delivered." };
    }
    await stripe(env, "POST", `/invoices/${id}`, params);
    return { ok: true, delivered };
  }

  const sessionId = id;
  const session = await stripe(env, "GET", `/checkout/sessions/${sessionId}`, {});

  if (session.status !== "complete" || !orderDate(session)) {
    return { ok: false, error: "That isn't a completed delivery order." };
  }

  if (session.payment_intent) {
    await stripe(env, "POST", `/payment_intents/${session.payment_intent}`, params);
  } else if (session.customer) {
    await stripe(env, "POST", `/customers/${session.customer}`, params);
  } else {
    return { ok: false, error: "This order has no payment or customer in Stripe to mark." };
  }

  return { ok: true, delivered };

}

/*
==================================================
MOVING AN ORDER

Moves a paid order, or some of its loaves, to
any day, past or future, whether or not anything
else is scheduled then. A pickup order can also
go to a pickup drop; on a day with no drop, the
pickup is arranged with the customer directly.
Delivery stays delivery and pickup stays pickup.
Stripe isn't changed:
the move is saved in the database (see moves.js),
and the order page, prep and capacity all follow
it. Loaves already handed over can't be moved.

Moving a moved part again changes its day, or
splits it. Moving it back to the order's own day
puts its loaves back on the order.

The customer isn't emailed; the page offers a
draft to let them know.
==================================================
*/

async function moveOrder(id, input, env, stripe) {

  if (!hasDatabase(env)) return { ok: false, error: "Moving orders needs the pickup database. See README, \"Pickup drops\"." };

  const today = bakeryTodayValue();
  const source = await describeAny(id, today, env, stripe);
  if (!source) return { ok: false, error: "That order wasn't found." };
  if (source.kind !== "moved" && source.unpaid) return { ok: false, error: "Only paid orders can be moved." };

  // The original order: a moved part goes back onto it when moved to its day.
  const original = source.kind === "moved" ? await describeAny(source.orderId, today, env, stripe).catch(() => null) : source;
  const pickup = source.fulfillment === "pickup";

  // Where to: any day at all, or for a pickup order, a pickup drop.
  let target;
  if (pickup && input?.dropId) {
    const drop = /^\d+$/.test(String(input.dropId)) ? await getDrop(env, Number(input.dropId)) : null;
    if (!drop || drop.cancelled) return { ok: false, error: "That pickup drop isn't available." };
    target = { dropId: String(drop.id), deliveryDate: "", date: drop.pickupDate };
  } else {
    const date = String(input?.deliveryDate || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
      return { ok: false, error: pickup ? "Pick a pickup drop or a day to move it to." : "Pick a day to move it to." };
    }
    target = { dropId: "", deliveryDate: date, date };
  }
  // The same place in the schedule: the same drop, or the same day with no drop.
  const sameTarget = order => order && (target.dropId
    ? String(order.dropId || "") === target.dropId
    : !order.dropId && order.deliveryDate === target.deliveryDate);
  if (sameTarget(source)) return { ok: false, error: "It's already on that day." };

  // Which loaves: up to what's still to hand over, for each.
  const items = {};
  for (const item of source.items) {
    const raw = input?.items?.[item.name];
    if (raw === undefined || raw === "" || raw === 0 || raw === "0") continue;
    const count = Number(raw);
    const movable = item.quantity - (item.delivered || 0);
    if (!Number.isInteger(count) || count < 0 || count > movable) {
      return { ok: false, error: `${item.name}: enter a number from 0 to ${movable}.` };
    }
    items[item.name] = count;
  }
  if (!sumItems(items)) return { ok: false, error: "Pick at least one loaf to move." };

  const moves = await listMoves(env);
  const sourceMove = source.kind === "moved" ? moves.find(move => move.partId === id) : null;
  if (source.kind === "moved" && !sourceMove) return { ok: false, error: "That moved order wasn't found." };

  const takeOff = (from, gone) => Object.fromEntries(Object.entries(from).map(([name, count]) => [name, count - (gone[name] || 0)]).filter(([, count]) => count > 0));
  const addOn = (to, more) => { const sum = { ...to }; for (const [name, count] of Object.entries(more)) sum[name] = (sum[name] || 0) + count; return sum; };
  const everything = sourceMove && !sumItems(sourceMove.deliveredItems) && sumItems(takeOff(sourceMove.items, items)) === 0;

  // Another moved part of the same order already on that day takes them.
  const orderId = sourceMove ? sourceMove.orderId : id;
  const join = moves.find(move => move.orderId === orderId && move.partId !== id && !move.deliveredAt && sameTarget({ dropId: move.dropId, deliveryDate: move.dropId ? "" : move.deliveryDate }));

  if (sourceMove && sameTarget(original)) {
    // Back onto the order itself.
    await updateMoveItems(env, sourceMove, takeOff(sourceMove.items, items));
  } else if (join) {
    await updateMoveItems(env, join, addOn(join.items, items));
    if (sourceMove) await updateMoveItems(env, sourceMove, takeOff(sourceMove.items, items));
  } else if (everything) {
    await updateMoveTarget(env, { ...sourceMove, fulfillment: source.fulfillment }, { ...target, fromDate: source.deliveryDate });
  } else {
    await insertMove(env, {
      orderId,
      items,
      deliveryDate: target.deliveryDate,
      dropId: target.dropId,
      fulfillment: source.fulfillment,
      fromDate: source.deliveryDate,
      name: source.name,
      email: source.email,
      phone: source.phone,
      // At a drop, the place comes from the drop; on another day, it's where they'd pick up before.
      address: source.address,
      notes: source.notes
    });
    if (sourceMove) await updateMoveItems(env, sourceMove, takeOff(sourceMove.items, items));
  }

  // The Bakes tab: the loaves come off the old day (the new day gets them from its orders).
  try {
    await takeOffBakeCounts(env, source.deliveryDate, items);
  } catch (error) {
    console.error("Couldn't update the bake counts after a move", error);
  }

  return { ok: true, moved: sumItems(items), to: formatDeliveryDate(target.date) };

}

/*
==================================================
PICKUP DROPS

Scheduling drops and the notify list. Needs the
pickup database (binding DB); without it, these
say so instead of failing.
==================================================
*/

// How far back the drops list goes, so recent drops stay visible for reminders.
const DROPS_LOOKBACK_DAYS = 14;

// Linked from "a new drop is open" emails; ?pickup opens the order page on pickup.
const ORDER_PAGE_URL = "https://www.kiranabakehouse.com/order.html?pickup";

// "2026-11-08", 6 (Saturday) → the next Saturday after that date
function nextWeekday(date, weekday) {
  const day = new Date(`${date}T00:00:00Z`);
  const ahead = ((weekday - day.getUTCDay() + 7) % 7) || 7;
  return new Date(day.getTime() + ahead * 864e5).toISOString().slice(0, 10);
}

async function handleDropRoutes(request, path, env, stripe) {

  const isDropPath = path === "/admin/api/drops" || path.startsWith("/admin/api/drops/") || path.startsWith("/admin/api/subscribers");
  if (!isDropPath) return null;

  if (request.method === "GET" && path === "/admin/api/drops") {
    return json(await listAdminDrops(env, stripe));
  }

  if (!hasDatabase(env)) {
    return json({ error: "The pickup database isn't set up yet. See README, \"Pickup drops\"." }, 503);
  }

  const body = request.method === "POST" ? await request.json().catch(() => ({})) : {};

  if (request.method === "POST" && path === "/admin/api/drops") {
    return json({ drop: await createDrop(env, body) });
  }

  const deleteMatch = path.match(/^\/admin\/api\/drops\/(\d+)\/delete$/);
  if (request.method === "POST" && deleteMatch) {
    return json(await deleteDrop(env, stripe, Number(deleteMatch[1])));
  }

  const cancelMatch = path.match(/^\/admin\/api\/drops\/(\d+)\/cancel$/);
  if (request.method === "POST" && cancelMatch) {
    return json({ drop: await setDropCancelled(env, Number(cancelMatch[1]), body.cancelled !== false) });
  }

  const updateMatch = path.match(/^\/admin\/api\/drops\/(\d+)$/);
  if (request.method === "POST" && updateMatch) {
    return json({ drop: await updateDrop(env, Number(updateMatch[1]), body) });
  }

  const sendMatch = path.match(/^\/admin\/api\/drops\/(\d+)\/(announce|remind)$/);
  if (request.method === "POST" && sendMatch) {
    if (!canEmail(env)) throw new EmailError("Email isn't set up yet, so use the draft instead.");
    const drop = await getDrop(env, Number(sendMatch[1]));
    if (!drop) return json({ error: "That drop doesn't exist." }, 404);
    try {
      const sent = sendMatch[2] === "announce" ? await announceDrop(env, drop, { force: true }) : await remindDrop(env, stripe, drop, { force: true });
      return json({ ok: true, sent });
    } catch (error) {
      if (/no such table/i.test(error.message || "")) {
        throw new EmailError("The email tables aren't in the pickup database yet. Run: npx wrangler d1 execute kirana-pickup --remote --file=schema.sql");
      }
      if (error.sent) throw new EmailError(`Sent to ${error.sent}, then stopped: ${error.message}`);
      throw error;
    }
  }

  if (request.method === "GET" && path === "/admin/api/subscribers") {
    return json({ subscribers: await listSubscribers(env) });
  }

  if (request.method === "POST" && path === "/admin/api/subscribers/remove") {
    return json(await removeSubscriber(env, body.email));
  }

  return json({ error: "Not found." }, 404);

}

async function listAdminDrops(env, stripe) {

  const { date: today, time: nowTime } = utcToLocal(new Date().toISOString());
  // For the new-drop form: today in bakery time, and the next Saturday.
  const clock = { today, nowLocal: `${today}T${nowTime}`, nextSaturday: nextWeekday(today, 6), orderPageUrl: ORDER_PAGE_URL };

  if (!hasDatabase(env)) {
    return { databaseReady: false, drops: [], subscriberCount: 0, defaults: { ...PICKUP.defaults, closeHours: DELIVERY.closeHoursBefore }, ...clock };
  }

  const fromDate = new Date(Date.parse(`${bakeryTodayValue()}T00:00:00Z`) - DROPS_LOOKBACK_DAYS * 864e5).toISOString().slice(0, 10);
  const drops = await listDrops(env, { fromDate, includeCancelled: true });
  const booked = await getDropBookings(env, stripe, drops.filter(({ cancelled }) => !cancelled));
  const subscribers = await listSubscribers(env);
  const now = Date.now();
  const emailReady = canEmail(env);
  const log = emailReady ? await getEmailLog(env, drops.flatMap(drop => [announceKey(drop), remindKey(drop)])) : new Map();
  const quiet = await getQuietDropIds(env);
  // Everyone who ordered from each drop, for the customer list and "Copy emails".
  const customers = await customersByDrop(env, stripe, drops.filter(({ cancelled }) => !cancelled));

  return {
    databaseReady: true,
    emailReady,
    // A new pickup closes the schedule's "close orders" hours before it starts.
    defaults: { ...PICKUP.defaults, closeHours: (await getSchedule(env)).closeHours },
    ...clock,
    subscriberCount: subscribers.length,
    // For the "a new drop is open" email (sent as BCC).
    subscriberEmails: subscribers.map(({ email }) => email),
    drops: drops.map(drop => {
      const loaves = booked.get(String(drop.id)) || 0;
      const remaining = Math.max(drop.loafLimit - loaves, 0);
      return {
        ...drop,
        booked: loaves,
        remaining,
        status: dropStatus(drop, remaining, now),
        when: formatPickupWhen(drop),
        opensLabel: formatMoment(drop.opensAt),
        closesLabel: formatMoment(drop.closesAt),
        announce: !quiet.has(drop.id),
        announced: log.get(announceKey(drop)) || null,
        reminded: log.get(remindKey(drop)) || null,
        customers: customers.get(String(drop.id)) || []
      };
    })
  };

}
