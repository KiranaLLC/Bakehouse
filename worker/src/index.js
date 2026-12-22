/*
==================================================
KIRANA BAKEHOUSE CHECKOUT WORKER
==================================================

Runs on Cloudflare Workers. The website calls it to:

  POST /api/check-delivery          is this address in the delivery area?
  POST /api/check-discount          is this discount code valid?
  POST /api/gift-cards/check        what's left on a gift card?
  POST /api/create-checkout-session start a Stripe payment for an order
  GET  /api/capacity                loaves still available on each delivery date
  GET  /api/menu                    the loaves on the menu (changed on the admin page)
  GET  /api/menu/photo/<id>          a photo uploaded on the admin page's Menu tab
  GET  /api/drops                   upcoming pickup drops and whether they're open
  POST /api/subscribe               join the "next drop" email list
  GET  /api/order-summary           details of a paid order, for the thank-you page
  GET  /api/calendar                that order as a calendar file (.ics), see calendar.js
  GET  /api/address/config|suggest|place   address suggestions (Google Maps, when chosen), see address.js
  GET  /api/status                  is the worker set up correctly? (open it in a browser)

And, once email is set up (README, "Emails"):

  POST /api/stripe-webhook          Stripe says an order was paid: email the bakery
  GET  /api/subscribe/confirm       the link in the "confirm your sign-up" email
  GET  /api/unsubscribe             the unsubscribe link in drop emails
  (hourly schedule)                 "a new drop is open" and "pickup tomorrow" emails

The bakery's private orders page is a separate worker (orders.js), so it
can sit behind Cloudflare Access while this one stays public.

IMPORTANT:
Prices, the delivery fee and the delivery area
are all worked out HERE, never trusted from the
browser. The Stripe secret key lives here too.
==================================================
*/

import { API, DELIVERY, DELIVERY_SERVICE, PICKUP, SERVICE_FEE, TIP } from "../../macros.js";
import { PRODUCTS } from "../../menu.js";
import { menuPhotoResponse, publicMenu, refreshMenu } from "./menu.js";
import {
  calculateDeliveryFee,
  calculateDiscount,
  calculateServiceFee,
  calculateSubtotal,
  describeDeliveryDays,
  findDeliveryZone,
  formatDeliveryDate,
  formatDeliverySlot,
  bakeryTodayValue,
  getDeliveryDates,
  isDeliveryDateAvailable
} from "../../delivery-rules.js";
import { stripe } from "./stripe.js";
import { forgetStripeLists, listSessionsSince } from "./stripe-cache.js";
import { applyMoves, listMoves } from "./moves.js";
import { GiftCardError, attachGiftUse, checkGiftCard, findGiftCard, holdGiftCard, planGiftCard, releaseGiftUse, settleGiftForSession, settleStaleGiftHolds } from "./gift-cards.js";
import { fulfillGiftCardOrder, fulfillPendingGiftCardOrders, giftCardLineItems, giftCardLinesTotal, parseGiftCardLines, saveGiftCardOrder } from "./gift-orders.js";
import { DropError, addSubscriber, confirmSubscriber, getDrop, getDropBookings, hasDatabase, listDropBookings, listDrops, unsubscribeByToken } from "./drops.js";
import { dropStatus, formatMoment, formatPickupWhen } from "../../pickup-rules.js";
import { getSchedule } from "./schedule.js";
import { calendarEvent, icsResponse } from "./calendar.js";
import { activeProvider, googleGeocode, handleAddressRoute } from "./address.js";
import {
  CHECKOUT_HOLD_SECONDS,
  countLoaves,
  describeShortfall,
  holdsCapacity,
  listCapacityInvoices,
  placeInLine,
  loavesFromLineItems,
  loavesFromMetadata,
  lookbackSeconds,
  remainingLoaves
} from "./capacity.js";

const GEOCODE_CACHE_LIMIT = 500;

class AddressNotFoundError extends Error {}
class OrderValidationError extends Error {}

let originCoordinates;
const geocodeCache = new Map();

export default {

  async fetch(request, env) {

    const url = new URL(request.url);

    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {

      // The menu as changed on the admin page (prices, names, what's on it).
      await refreshMenu(env);

      // Uploaded menu photos, shown on the order page.
      const photo = request.method === "GET" && /^\/api\/menu\/photo\/(\d+)$/.exec(url.pathname);
      if (photo) {
        return await menuPhotoResponse(env, photo[1]) || new Response("Not found.", { status: 404 });
      }

      // Links people tap in emails, and Stripe's own calls: not from the website.
      if (url.pathname === "/api/stripe-webhook" && request.method === "POST") {
        return await handleStripeWebhook(request, env);
      }
      if (url.pathname === "/api/subscribe/confirm" && request.method === "GET") {
        return await handleConfirmLink(url, env);
      }
      if (url.pathname === "/api/unsubscribe" && (request.method === "GET" || request.method === "POST")) {
        return await handleUnsubscribeLink(url, request, env);
      }

      let result;

      if (request.method === "POST" && url.pathname === API.checkDelivery) {
        result = await checkDelivery(await readJson(request), env);
      } else if (request.method === "POST" && url.pathname === API.checkDiscount) {
        result = findDiscount((await readJson(request)).code, env);
      } else if (request.method === "POST" && url.pathname === API.checkGiftCard) {
        result = await checkGiftCard(env, (await readJson(request)).code);
      } else if (request.method === "POST" && url.pathname === API.createCheckoutSession) {
        result = await createCheckoutSession(await readJson(request), env, getSiteUrl(request, env));
      } else if (request.method === "GET" && url.pathname === API.menu) {
        result = await publicMenu(env, url.origin);
      } else if (request.method === "GET" && url.pathname === API.drops) {
        result = await getPublicDrops(url.searchParams.get("exclude"), env);
      } else if (request.method === "POST" && url.pathname === API.subscribe) {
        result = await subscribe(await readJson(request), env, url.origin);
      } else if (request.method === "GET" && url.pathname === API.capacity) {
        result = await getCapacity(url.searchParams.get("exclude"), env);
      } else if (request.method === "GET" && url.pathname === API.orderSummary) {
        result = await getOrderSummary(url.searchParams.get("session_id"), env);
      } else if (request.method === "GET" && url.pathname === API.calendar) {
        // A calendar file, not JSON: opened straight from the thank-you page.
        return await getCalendarFile(url.searchParams.get("session_id"), env);
      } else if (request.method === "GET" && url.pathname.startsWith(API.address + "/")) {
        result = await handleAddressRoute(env, url, API.address);
        if (!result) return json({ error: "Not found." }, 404, corsHeaders);
      } else if (request.method === "GET" && url.pathname === "/api/status") {
        result = await getStatus(env);
      } else {
        return json({ error: "Not found." }, 404, corsHeaders);
      }

      return json(result, 200, corsHeaders);

    } catch (error) {

      if (error instanceof OrderValidationError || error instanceof AddressNotFoundError || error instanceof DropError || error instanceof GiftCardError) {
        return json({ error: error.message }, 400, corsHeaders);
      }

      console.error(error);
      return json({ error: error.publicMessage || "Something went wrong. Please try again." }, 500, corsHeaders);

    }

  },

  // Every hour (wrangler.toml [triggers]): settling gift card amounts held
  // by unfinished payments, and making paid gift cards. Never sends email.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(settleStaleGiftHolds(env, stripe, CHECKOUT_HOLD_SECONDS).then(
      settled => console.log("gift card holds settled", settled),
      error => console.error("gift card holds failed", error)
    ));
    ctx.waitUntil(fulfillPendingGiftCardOrders(env).then(
      done => console.log("gift card orders finished", done),
      error => console.error("gift card orders failed", error)
    ));
  }

};

/*
==================================================
RESPONSES
==================================================
*/

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new OrderValidationError("Invalid request.");
  }
}

function getAllowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean);
}

// Customers are sent back to the website they ordered from (so testing from
// localhost returns to localhost), as long as it's one of ours.
function getSiteUrl(request, env) {
  const origin = request.headers.get("Origin");
  const siteUrl = origin && getAllowedOrigins(env).includes(origin) ? origin : env.SITE_URL || "";
  return siteUrl.replace(/\/$/, "");
}

// The website is on a different domain to the worker, so browsers need
// these headers before they will let the page read the response.
function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !getAllowedOrigins(env).includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}

/*
==================================================
DELIVERY AREA CHECK
==================================================
*/

async function checkDelivery(body, env) {

  const address = parseAddress(body.address);

  const { distanceMiles, zone } = await checkDeliveryArea(address, env);

  if (!zone) {
    return { deliverable: false, distanceMiles, message: `This address is outside our ${DELIVERY_SERVICE.maxMiles}-mile delivery area.` };
  }

  return { deliverable: true, distanceMiles, feeCents: zone.feeCents, freeOverCents: zone.freeOverCents };

}

/*
==================================================
CREATE STRIPE CHECKOUT SESSION
==================================================
*/

async function createCheckoutSession(body, env, siteUrl) {

  // Just gift cards: no day, no delivery.
  const hasLoaves = Array.isArray(body.items) && body.items.some(item => Number(item?.quantity) > 0);
  if (!hasLoaves && Array.isArray(body.giftCards) && body.giftCards.length) {
    return createGiftCardOnlyCheckoutSession(body, env, siteUrl);
  }

  if (body.fulfillment === "pickup") {
    return createPickupCheckoutSession(body, env, siteUrl);
  }

  const items = parseItems(body.items);
  const deliveryDate = parseDeliveryDate(body.deliveryDate, await getSchedule(env));
  const customer = parseCustomer(body.customer);
  const address = parseAddress(body.address);
  const notes = cleanText(body.notes, DELIVERY.notesMaxLength);
  const tipCents = parseTip(body.tipCents);
  const discount = body.discountCode ? findDiscount(body.discountCode, env) : null;
  const loafCount = countLoaves(items);
  const giftCardLines = parseGiftCardLines(body.giftCards);
  if (giftCardLines.length && !env.DB) throw new GiftCardError("Gift cards aren't available right now.");

  const { distanceMiles, zone } = await checkDeliveryArea(address, env);

  if (!zone) {
    throw new OrderValidationError(`Sorry, this address is about ${distanceMiles} miles away, outside our ${DELIVERY_SERVICE.maxMiles}-mile delivery area.`);
  }

  /*
  ==========================================
  DAILY CAPACITY

  If this customer already started a payment
  (and came back to change their order), let
  that one go first so their own loaves don't
  count against them twice.
  ==========================================
  */

  const released = await releaseCheckoutSession(body.previousSessionId, env);
  const booked = await getBookedLoaves(env, [deliveryDate], released);
  const remaining = remainingLoaves(booked.get(deliveryDate) || 0);

  if (loafCount > remaining) {
    throw new OrderValidationError(describeShortfall(remaining, loafCount, formatDeliveryDate(deliveryDate)));
  }

  const subtotal = calculateSubtotal(items);
  const deliveryFee = calculateDeliveryFee(zone, subtotal);
  const discountCents = discount ? calculateDiscount(discount.percent, subtotal, deliveryFee) : 0;
  const { gift, giftCents, serviceFee } = await useGiftCard(env, body.giftCode, { baseCents: subtotal + deliveryFee - discountCents, tipCents, giftCardsCents: giftCardLinesTotal(giftCardLines) });

  /*
  ==========================================
  LINE ITEMS
  ==========================================
  */

  const lineItems = items.map(({ productId, quantity }) => ({
    price_data: {
      currency: "usd",
      product_data: { name: PRODUCTS[productId].name },
      unit_amount: PRODUCTS[productId].price
    },
    quantity
  }));

  if (deliveryFee > 0) {
    lineItems.push({ price_data: { currency: "usd", product_data: { name: "Local delivery" }, unit_amount: deliveryFee }, quantity: 1 });
  }

  if (tipCents > 0) {
    lineItems.push({ price_data: { currency: "usd", product_data: { name: "Tip for your baker" }, unit_amount: tipCents }, quantity: 1 });
  }

  lineItems.push(...giftCardLineItems(giftCardLines));

  if (serviceFee > 0) {
    lineItems.push(serviceFeeLine(serviceFee));
  }

  /*
  ==========================================
  ORDER DETAILS

  Saved on the Stripe payment so every order
  shows its delivery date, address and phone
  number in the Stripe Dashboard.
  ==========================================
  */

  const deliveryDateLabel = formatDeliveryDate(deliveryDate);
  const deliverySlotLabel = formatDeliverySlot(deliveryDate);
  const addressLine = formatAddress(address);

  const metadata = {
    delivery_date: deliveryDate,
    delivery_date_label: deliverySlotLabel,
    loaf_count: String(loafCount),
    // e.g. "house_white:2,margherita:1", for the bakery's prep list.
    items: items.map(({ productId, quantity }) => `${productId}:${quantity}`).join(","),
    customer_name: customer.name,
    customer_phone: customer.phone,
    delivery_address: addressLine,
    delivery_distance_miles: String(distanceMiles),
    delivery_notes: notes,
    tip_cents: String(tipCents),
    discount_code: discount?.code || "",
    discount_cents: String(discountCents),
    service_fee_cents: String(serviceFee),
    gift_card_code: gift && giftCents ? gift.code : "",
    gift_cents: String(giftCents),
    gift_cards_cents: String(giftCardLinesTotal(giftCardLines))
  };

  /*
  ==========================================
  DISCOUNT

  Stripe Checkout applies discounts through
  coupons, so each discounted order gets its
  own single-use coupon for the exact amount
  (loaves and delivery only, not the tip).
  ==========================================
  */

  const discounts = await createDiscountCoupon(env, discount, discountCents, giftCents);

  /*
  ==========================================
  STRIPE CHECKOUT

  Stripe collects the email address and card
  details. The delivery address was already
  checked above, so Stripe doesn't ask for it
  again.
  ==========================================
  */

  return withGiftHold(env, gift, giftCents, metadata, giftCardLines, async () => {

  const session = await stripe(env, "POST", "/checkout/sessions", {
    mode: "payment",
    // Holds this order's loaves only while the customer is paying.
    expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_HOLD_SECONDS,
    line_items: lineItems,
    discounts,
    customer_creation: "always",
    payment_intent_data: {
      description: `Kirana Bakehouse delivery — ${deliveryDateLabel}`,
      shipping: {
        name: customer.name,
        phone: customer.phone,
        address: {
          line1: address.line1,
          line2: address.line2 || undefined,
          city: address.city,
          state: DELIVERY.state,
          postal_code: address.postalCode,
          country: "US"
        }
      },
      metadata
    },
    metadata,
    custom_text: {
      submit: {
        message: `Delivering to ${addressLine} on ${deliverySlotLabel}. Your sourdough will be baked fresh that morning.`
      }
    },
    success_url: `${siteUrl}/success.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/order.html?cancelled=true`
  });

  await confirmPlaceInLine(env, session, loafCount,
    await listDeliveryBookings(env, [deliveryDate]),
    DELIVERY.dailyLoafLimit,
    left => describeShortfall(left, loafCount, formatDeliveryDate(deliveryDate)),
    released);

  return session;

  });

}

// Stripe takes one coupon per payment, so a discount code and a gift card share one.
async function createDiscountCoupon(env, discount, discountCents, giftCents = 0) {
  if (!discountCents && !giftCents) return undefined;
  const names = [];
  if (discountCents) names.push(`${discount.code} (${discount.percent}% off)`);
  if (giftCents) names.push("Gift card");
  const coupon = await stripe(env, "POST", "/coupons", {
    amount_off: discountCents + giftCents,
    currency: "usd",
    duration: "once",
    max_redemptions: 1,
    name: names.join(" + ").slice(0, 40)
  });
  return [{ coupon: coupon.id }];
}

/*
==================================================
GIFT CARDS AT CHECKOUT (see gift-cards.js)

The card pays for loaves and delivery first, then
the tip; the payment processing fee is only on
what's left to pay by card.
==================================================
*/

async function useGiftCard(env, code, { baseCents, tipCents, giftCardsCents = 0 }) {
  const gift = code ? await findGiftCard(env, code) : null;
  if (gift && gift.balanceCents <= 0) throw new GiftCardError("That gift card has been used up.");
  // Gift cards being bought aren't paid by a gift card, but count toward the fee.
  const plan = planGiftCard(gift ? gift.balanceCents : 0, { baseCents, tipCents, giftCardsCents });
  return { gift, giftCents: gift ? plan.giftCents : 0, serviceFee: plan.serviceFee };
}

/*
  Holds the gift card amount while the payment
  page is made, and gives it back if anything
  goes wrong (including the order not fitting).
  openSession returns the Stripe session.
*/
async function withGiftHold(env, gift, giftCents, metadata, giftCardLines, openSession) {
  const useId = gift && giftCents ? await holdGiftCard(env, gift, giftCents) : null;
  if (useId) metadata.gift_use_id = String(useId);
  let session;
  try {
    session = await openSession();
    if (useId) await attachGiftUse(env, useId, session.id);
    // Gift cards being bought: saved, to be made once it's paid.
    await saveGiftCardOrder(env, session.id, giftCardLines);
    return { url: session.url, id: session.id };
  } catch (error) {
    if (useId) await releaseGiftUse(env, useId).catch(() => {});
    // The page exists but couldn't be finished: close it so nobody pays for it.
    if (session?.id && giftCardLines.length) await stripe(env, "POST", `/checkout/sessions/${session.id}/expire`, {}).catch(() => {});
    throw error;
  }
}

/*
  An order of just gift cards: no day, delivery or
  tip, and a gift card can't pay for it. The
  processing fee applies.
*/
async function createGiftCardOnlyCheckoutSession(body, env, siteUrl) {
  if (!env.DB) throw new GiftCardError("Gift cards aren't available right now.");
  if (body.giftCode) throw new GiftCardError("A gift card can't be used to buy gift cards. Remove it to continue.");
  const lines = parseGiftCardLines(body.giftCards);
  const total = giftCardLinesTotal(lines);
  const serviceFee = calculateServiceFee(SERVICE_FEE, total);
  await releaseCheckoutSession(env, body.previousSessionId);

  const lineItems = giftCardLineItems(lines);
  if (serviceFee > 0) lineItems.push(serviceFeeLine(serviceFee));
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const metadata = {
    kind: "gift_cards",
    gift_cards_cents: String(total),
    service_fee_cents: String(serviceFee)
  };

  return withGiftHold(env, null, 0, metadata, lines, () => stripe(env, "POST", "/checkout/sessions", {
    mode: "payment",
    line_items: lineItems,
    customer_creation: "always",
    payment_intent_data: { description: `Kirana Bakehouse gift card${count === 1 ? "" : "s"}`, metadata },
    metadata,
    custom_text: { submit: { message: `We'll email your gift card${count === 1 ? "" : "s"} as soon as you've paid.` } },
    success_url: `${siteUrl}/success.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/order.html?cancelled=true`
  }));
}

/*
==================================================
PICKUP CHECKOUT

Like delivery, minus the address and delivery
fee: the customer picks an open drop, and the
drop's own loaf limit is checked instead of the
daily delivery limit.
==================================================
*/

async function createPickupCheckoutSession(body, env, siteUrl) {

  const items = parseItems(body.items);
  const customer = parseCustomer(body.customer);
  const notes = cleanText(body.notes, DELIVERY.notesMaxLength);
  const tipCents = parseTip(body.tipCents);
  const discount = body.discountCode ? findDiscount(body.discountCode, env) : null;
  const loafCount = countLoaves(items);

  const drop = await getDrop(env, Number(body.dropId));

  if (!drop || drop.cancelled) {
    throw new OrderValidationError("Sorry, that pickup isn't available any more. Please choose another.");
  }

  const pickupWhen = formatPickupWhen(drop);
  const now = Date.now();

  if (now < Date.parse(drop.opensAt)) {
    throw new OrderValidationError(`Ordering for this pickup opens ${formatMoment(drop.opensAt)}.`);
  }

  if (now >= Date.parse(drop.closesAt)) {
    throw new OrderValidationError("Sorry, ordering for this pickup has closed. Please choose another.");
  }

  const released = await releaseCheckoutSession(body.previousSessionId, env);
  const booked = await getDropBookings(env, stripe, [drop], { ignoreSessionId: released });
  const remaining = Math.max(drop.loafLimit - booked.get(String(drop.id)), 0);

  if (loafCount > remaining) {
    throw new OrderValidationError(remaining === 0
      ? `Sorry, the ${pickupWhen} pickup is sold out. Please choose another.`
      : `Sorry, the ${pickupWhen} pickup can't fit your order of ${loafCount} loaves. Please choose another pickup, or remove a few loaves.`);
  }

  const subtotal = calculateSubtotal(items);
  const discountCents = discount ? calculateDiscount(discount.percent, subtotal, 0) : 0;
  const giftCardLines = parseGiftCardLines(body.giftCards);
  if (giftCardLines.length && !env.DB) throw new GiftCardError("Gift cards aren't available right now.");
  const { gift, giftCents, serviceFee } = await useGiftCard(env, body.giftCode, { baseCents: subtotal - discountCents, tipCents, giftCardsCents: giftCardLinesTotal(giftCardLines) });

  const lineItems = items.map(({ productId, quantity }) => ({
    price_data: { currency: "usd", product_data: { name: PRODUCTS[productId].name }, unit_amount: PRODUCTS[productId].price },
    quantity
  }));

  if (tipCents > 0) {
    lineItems.push({ price_data: { currency: "usd", product_data: { name: "Tip for your baker" }, unit_amount: tipCents }, quantity: 1 });
  }

  lineItems.push(...giftCardLineItems(giftCardLines));

  if (serviceFee > 0) {
    lineItems.push(serviceFeeLine(serviceFee));
  }

  const location = `${drop.locationName}, ${drop.locationAddress}`;

  const metadata = {
    fulfillment: "pickup",
    drop_id: String(drop.id),
    pickup_date: drop.pickupDate,
    pickup_label: pickupWhen,
    pickup_start: drop.windowStart,
    pickup_end: drop.windowEnd,
    pickup_location: location,
    // Same key as a delivery's notes, so the orders page and emails show them.
    delivery_notes: notes,
    loaf_count: String(loafCount),
    items: items.map(({ productId, quantity }) => `${productId}:${quantity}`).join(","),
    customer_name: customer.name,
    customer_phone: customer.phone,
    tip_cents: String(tipCents),
    discount_code: discount?.code || "",
    discount_cents: String(discountCents),
    service_fee_cents: String(serviceFee),
    gift_card_code: gift && giftCents ? gift.code : "",
    gift_cents: String(giftCents),
    gift_cards_cents: String(giftCardLinesTotal(giftCardLines))
  };

  const discounts = await createDiscountCoupon(env, discount, discountCents, giftCents);

  return withGiftHold(env, gift, giftCents, metadata, giftCardLines, async () => {

  const session = await stripe(env, "POST", "/checkout/sessions", {
    mode: "payment",
    // Holds this order's loaves only while the customer is paying.
    expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_HOLD_SECONDS,
    line_items: lineItems,
    discounts,
    customer_creation: "always",
    payment_intent_data: {
      description: `Kirana Bakehouse pickup — ${pickupWhen}`,
      metadata
    },
    metadata,
    custom_text: {
      submit: { message: `Pickup at ${location}, ${pickupWhen}. Your sourdough will be baked fresh that morning.` }
    },
    success_url: `${siteUrl}/success.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/order.html?cancelled=true`
  });

  await confirmPlaceInLine(env, session, loafCount,
    await listDropBookings(env, stripe, [drop]),
    drop.loafLimit,
    left => left === 0
      ? `Sorry, the ${pickupWhen} pickup is sold out. Please choose another.`
      : `Sorry, the ${pickupWhen} pickup can't fit your order of ${loafCount} loaves. Please choose another pickup, or remove a few loaves.`,
    released);

  return session;

  });

}

/*
==================================================
DROPS (order page)

Upcoming pickup drops, soonest first, with
whether each is open, not open yet, sold out or
closed. "remaining" lets the page grey out drops
that can't fit the cart; it isn't shown.
==================================================
*/

async function getPublicDrops(excludeSessionId, env) {

  if (!hasDatabase(env)) return { available: false, drops: [] };

  const now = Date.now();
  const drops = (await listDrops(env, { fromDate: bakeryTodayValue() }))
    .filter(({ closesAt }) => Date.parse(closesAt) > now)
    .slice(0, PICKUP.maxDropsShown);
  const booked = await getDropBookings(env, stripe, drops, { ignoreOpenSessionId: excludeSessionId, fresh: false });

  return {
    available: true,
    now: new Date(now).toISOString(),
    drops: drops.map(drop => {
      const remaining = Math.max(drop.loafLimit - booked.get(String(drop.id)), 0);
      return {
        id: drop.id,
        pickupDate: drop.pickupDate,
        windowStart: drop.windowStart,
        windowEnd: drop.windowEnd,
        locationName: drop.locationName,
        locationAddress: drop.locationAddress,
        notes: drop.notes,
        opensAt: drop.opensAt,
        closesAt: drop.closesAt,
        remaining,
        status: dropStatus(drop, remaining, now)
      };
    })
  };

}

/*
  With email on, the person gets a "confirm your
  sign-up" email first and only joins the list when
  they tap its link; without email, they join
  straight away.
*/
async function subscribe(body, env, workerOrigin) {

  if (!hasDatabase(env)) {
    throw new OrderValidationError("Sorry, sign-ups aren't open yet. Please email hellokiranabakehouse@gmail.com.");
  }

  // No email is ever sent on its own (the bakery sends every email by hand
  // from the orders page), so signing up adds them straight to the list.
  return addSubscriber(env, body);

}

/*
==================================================
EMAIL LINKS AND THE STRIPE WEBHOOK
==================================================
*/

function page(title, message, status = 200) {
  const site = "https://www.kiranabakehouse.com";
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Kirana Bakehouse</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f0e7c8;color:#4d1a00;font-family:-apple-system,system-ui,sans-serif;text-align:center;padding:24px}h1{color:#a63a1f;font-size:1.8rem;margin:0 0 12px}p{font-size:1.05rem;line-height:1.5;max-width:28rem;margin:0 auto 20px}a{color:#a63a1f;font-weight:600}</style></head>
<body><main><h1>${title}</h1><p>${message}</p><p><a href="${site}">Back to Kirana Bakehouse</a></p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function handleConfirmLink(url, env) {
  const email = hasDatabase(env) ? await confirmSubscriber(env, url.searchParams.get("token")) : null;
  return email
    ? page("You're on the list!", "We'll email you whenever a new pickup drop opens. Every email has an unsubscribe link.")
    : page("That link has expired", "Please sign up again on the order page, and use the newest email we send.", 404);
}

/*
  GET (someone tapped the link) only asks; the
  button POSTs. Some workplace mail systems open
  every link in an email to scan it, and that
  mustn't unsubscribe anyone. A mail app's one-click
  unsubscribe POSTs straight away.
*/
async function handleUnsubscribeLink(url, request, env) {

  const token = url.searchParams.get("token") || "";

  if (request.method === "GET") {
    const action = `/api/unsubscribe?token=${encodeURIComponent(token)}`;
    return page("Unsubscribe?", `You'll stop getting emails when a new pickup drop opens.</p>
<form method="post" action="${action.replace(/"/g, "&quot;")}"><button type="submit" style="font:inherit;font-weight:600;padding:12px 24px;border-radius:999px;border:0;background:#a63a1f;color:#fff;cursor:pointer">Unsubscribe</button></form><p>`);
  }

  const email = hasDatabase(env) ? await unsubscribeByToken(env, token) : null;
  const oneClick = (request.headers.get("Content-Type") || "").includes("form") && (await request.clone().text()).includes("List-Unsubscribe=One-Click");
  if (oneClick) return new Response(null, { status: email ? 200 : 404 });
  return email
    ? page("You're unsubscribed", "You won't get any more pickup drop emails. You can sign up again any time on the order page.")
    : page("You're unsubscribed", "That address isn't on our list any more.");

}

/*
  Stripe calls this when an order is paid (event
  checkout.session.completed). The bakery gets a
  "new order" email and the customer gets an order
  confirmation, each once per order. The call is
  checked with STRIPE_WEBHOOK_SECRET so no one else
  can fake it.
*/
async function handleStripeWebhook(request, env) {

  const payload = await request.text();

  if (!env.STRIPE_WEBHOOK_SECRET) return new Response("Webhook secret not set.", { status: 503 });
  if (!await isFromStripe(payload, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET)) {
    return new Response("Bad signature.", { status: 400 });
  }

  const event = JSON.parse(payload);
  const session = event.data?.object;
  const paid = (event.type === "checkout.session.completed" && session?.payment_status !== "unpaid") ||
    event.type === "checkout.session.async_payment_succeeded";

  // Gift cards: a finished or abandoned payment settles the card it used.
  if (session?.metadata?.gift_use_id && (paid || event.type === "checkout.session.expired")) {
    await settleGiftForSession(env, { ...session, status: paid ? "complete" : "expired" });
  }

  // Gift cards bought: make them (no email; the orders page sends them by hand).
  if (paid && Number(session?.metadata?.gift_cards_cents) > 0) {
    await fulfillGiftCardOrder(env, session);
  }

  // Nothing else: the site never emails on its own.
  return new Response("Done.", { status: 200 });

}

// Stripe-Signature: t=<unix time>,v1=<hex HMAC-SHA256 of "t.payload">. Five minutes' leeway.
export async function isFromStripe(payload, header, secret, now = Date.now()) {

  const parts = Object.fromEntries((header || "").split(",").map(part => part.split("=")).filter(pair => pair.length === 2));
  const signatures = (header || "").split(",").filter(part => part.startsWith("v1=")).map(part => part.slice(3));
  const timestamp = Number(parts.t);
  if (!timestamp || !signatures.length || Math.abs(now / 1000 - timestamp) > 300) return false;

  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`)));
  const expected = [...mac].map(byte => byte.toString(16).padStart(2, "0")).join("");

  return signatures.some(signature => signature.length === expected.length &&
    [...signature].reduce((diff, char, i) => diff | (char.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0);

}

/*
==================================================
CAPACITY (order page)

Loaves still available on each date a customer
can choose. "exclude" is the customer's own
unfinished payment, if they came back from it.
==================================================
*/

async function getCapacity(excludeSessionId, env) {

  // The delivery schedule set on the admin page's Calendar tab.
  const schedule = await getSchedule(env);
  const dates = getDeliveryDates(new Date(), schedule);
  // A count up to STRIPE_CACHE_SECONDS old is fine here; checkout re-counts fresh.
  const booked = await getBookedLoaves(env, dates.map(({ value }) => value), null, excludeSessionId, { fresh: false });

  return {
    limit: DELIVERY.dailyLoafLimit,
    deliveryDays: describeDeliveryDays(schedule),
    dates: dates.map(({ value, label }) => ({ value, label, remaining: remainingLoaves(booked.get(value) || 0) }))
  };

}

/*
  Loaves booked per delivery date, as a Map of
  "YYYY-MM-DD" → count, for the given dates only.
  ignoreSessionId is skipped whatever its state;
  ignoreOpenSessionId only while it is unpaid.
*/
async function getBookedLoaves(env, dates, ignoreSessionId, ignoreOpenSessionId, { fresh = true } = {}) {

  const booked = new Map();

  for (const booking of await listDeliveryBookings(env, dates, { fresh })) {
    if (booking.id === ignoreSessionId) continue;
    if (booking.id === ignoreOpenSessionId && booking.status === "open") continue;
    booked.set(booking.date, (booked.get(booking.date) || 0) + booking.loaves);
  }

  return booked;

}

// Every booking on these delivery dates, as { id, date, created, loaves, status, invoice? }.
async function listDeliveryBookings(env, dates, { fresh = true } = {}) {

  const wanted = new Set(dates);
  const bookings = [];
  const since = Math.floor(Date.now() / 1000) - lookbackSeconds(await getSchedule(env));

  for (const session of await listSessionsSince(env, stripe, since, { fresh })) {
    const date = session.metadata?.delivery_date;
    if (!holdsCapacity(session) || !wanted.has(date)) continue;
    bookings.push({ id: session.id, date, created: session.created, loaves: await countSessionLoaves(session, env), status: session.status });
  }

  // Catering and other invoices on these days take loaves too.
  for (const invoice of await listCapacityInvoices(env, stripe, { fresh })) {
    if (!wanted.has(invoice.deliveryDate)) continue;
    bookings.push({ id: invoice.id, date: invoice.deliveryDate, created: 0, loaves: invoice.loaves, status: "invoice", invoice: true });
  }

  // Orders moved to or from these days on the orders page.
  const moves = await listMoves(env).catch(error => { console.error("Couldn't read moved orders", error); return []; });
  return applyMoves(bookings, moves, { key: "date", wanted });

}

/*
  After a payment page is created: if another
  customer got in first and the day or drop is now
  over its limit, end this page and say so (see
  FIRST COME, FIRST SERVED in capacity.js).
*/
async function confirmPlaceInLine(env, session, loafCount, bookings, limit, describeFull, released) {

  forgetStripeLists();

  // The customer's own earlier page was just ended; Stripe may still list it as open.
  bookings = bookings.filter(({ id }) => id !== released);

  if (!bookings.some(({ id }) => id === session.id)) {
    // Not listed yet: line it up with what we know about it.
    bookings = [...bookings, { id: session.id, created: session.created ?? Math.floor(Date.now() / 1000), loaves: loafCount }];
  }

  const { ahead, fits } = placeInLine(bookings, session.id, limit);
  if (fits) return;

  await releaseCheckoutSession(session.id, env);
  throw new OrderValidationError(describeFull(Math.max(limit - ahead, 0)));

}

async function countSessionLoaves(session, env) {
  const fromMetadata = loavesFromMetadata(session);
  if (fromMetadata !== null) return fromMetadata;
  const lineItems = await stripe(env, "GET", `/checkout/sessions/${session.id}/line_items`, { limit: 100 });
  return loavesFromLineItems(lineItems.data);
}

/*
  Ends a customer's unfinished payment page so its
  loaves are free again. Returns the session id if
  it was released, or null (no id, already paid,
  already expired, not ours).
*/
async function releaseCheckoutSession(sessionId, env) {

  if (typeof sessionId !== "string" || !isSessionId(sessionId)) return null;

  try {
    const session = await stripe(env, "POST", `/checkout/sessions/${sessionId}/expire`, {});
    forgetStripeLists();
    // Its gift card amount goes back on the card.
    await settleGiftForSession(env, session).catch(error => console.error("Couldn't release gift card", error));
    return sessionId;
  } catch {
    return null;
  }

}

function isSessionId(value) {
  return /^cs_[A-Za-z0-9_]+$/.test(value);
}

/*
==================================================
ORDER SUMMARY (thank-you page)
==================================================
*/

async function getOrderSummary(sessionId, env) {

  if (typeof sessionId !== "string" || !isSessionId(sessionId)) {
    throw new OrderValidationError("Invalid order reference.");
  }

  const session = await stripe(env, "GET", `/checkout/sessions/${sessionId}`, { "expand[]": "line_items" });

  // "no_payment_required": a gift card or discount covered the whole order.
  if (session.status !== "complete" || (session.payment_status !== "paid" && session.payment_status !== "no_payment_required")) {
    throw new OrderValidationError("We couldn't find a completed payment for this order.");
  }

  await settleGiftForSession(env, session).catch(error => console.error("Couldn't settle gift card", error));

  // Gift cards bought in this order: made now if the webhook hasn't yet.
  const giftCards = Number(session.metadata.gift_cards_cents) > 0
    ? (await fulfillGiftCardOrder(env, session).catch(error => { console.error("Couldn't make gift cards", error); return []; }))
      .map(card => ({ code: card.code, amountCents: card.initialCents, recipientName: card.recipientName, recipientEmail: card.recipientEmail, emailed: card.emailed }))
    : [];

  const pickup = session.metadata.fulfillment === "pickup";
  const giftCents = Number(session.metadata.gift_cents) || 0;
  const items = session.line_items.data.map(item => ({ name: item.description, quantity: item.quantity, amountTotal: item.amount_subtotal ?? item.amount_total }));

  if (session.metadata.kind === "gift_cards") {
    return { kind: "gift_cards", email: session.customer_details?.email || "", items, giftCards, amountDiscount: 0, amountGiftCard: 0, amountTotal: session.amount_total };
  }

  const event = await calendarEvent(env, session).catch(error => { console.error("Couldn't work out the calendar event", error); return null; });

  return {
    giftCards,
    // For the thank-you page's Add to calendar buttons.
    calendar: event ? { title: event.title, start: new Date(event.startMs).toISOString(), end: new Date(event.endMs).toISOString(), location: event.location, details: event.details } : null,
    email: session.customer_details?.email || "",
    name: session.metadata.customer_name,
    fulfillment: pickup ? "pickup" : "delivery",
    deliveryDate: pickup ? session.metadata.pickup_label : session.metadata.delivery_date_label,
    address: pickup ? session.metadata.pickup_location : session.metadata.delivery_address,
    items,
    discountCode: session.metadata.discount_code || "",
    // Stripe shows the discount and the gift card as one coupon; split them back out.
    amountDiscount: Math.max(0, (session.total_details?.amount_discount || 0) - giftCents),
    amountGiftCard: giftCents,
    amountTotal: session.amount_total
  };

}

// The order's pickup or delivery as an .ics file (see calendar.js).
async function getCalendarFile(sessionId, env) {
  const missing = () => new Response("We couldn't find that order.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (typeof sessionId !== "string" || !isSessionId(sessionId)) return missing();
  const session = await stripe(env, "GET", `/checkout/sessions/${sessionId}`).catch(() => null);
  if (!session || session.status !== "complete" || (session.payment_status !== "paid" && session.payment_status !== "no_payment_required")) return missing();
  const event = await calendarEvent(env, session);
  return event ? icsResponse(event, sessionId.slice(-24)) : missing();
}

/*
==================================================
STATUS CHECK

Open https://<your-worker>/api/status in a
browser to see whether the Stripe key works.
Never reveals the key itself.
==================================================
*/

async function getStatus(env) {

  const key = env.STRIPE_SECRET_KEY || "";
  const status = {
    stripeKeySet: Boolean(key),
    stripeKeyLooksLike: key ? `${key.slice(0, 8)}… (${key.length} characters)` : "not set",
    siteUrl: env.SITE_URL || "not set",
    allowedOrigins: env.ALLOWED_ORIGINS || "not set"
  };

  if (!key) {
    status.problem = "STRIPE_SECRET_KEY is not set. Run: npx wrangler secret put STRIPE_SECRET_KEY";
    return status;
  }

  if (!/^sk_(test|live)_/.test(key)) {
    status.problem = "The key doesn't look like a Stripe secret key. It should start with sk_test_ or sk_live_ (Stripe Dashboard → Developers → API keys → Secret key).";
  }

  try {
    const account = await stripe(env, "GET", "/account", {});
    status.stripe = `OK — connected to Stripe account ${account.id}${account.business_profile?.name ? ` (${account.business_profile.name})` : ""} in ${key.startsWith("sk_test_") ? "TEST" : "LIVE"} mode`;
  } catch (error) {
    status.stripe = `Stripe rejected the key: ${error.message}`;
  }

  return status;

}

/*
==================================================
VALIDATION
==================================================
*/

function parseItems(items) {

  if (!Array.isArray(items) || items.length === 0) {
    throw new OrderValidationError("Your cart is empty.");
  }

  // Combine repeated products so the per-product limit can't be bypassed.
  const quantities = new Map();

  for (const item of items) {
    const productId = item?.productId;
    const product = Object.hasOwn(PRODUCTS, productId) ? PRODUCTS[productId] : null;
    const quantity = Number(item?.quantity);

    if (!product) {
      throw new OrderValidationError("Invalid product.");
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new OrderValidationError("Invalid quantity.");
    }

    const total = (quantities.get(productId) || 0) + quantity;

    if (total > product.maxQuantity) {
      throw new OrderValidationError(`${product.name} has a maximum quantity of ${product.maxQuantity}.`);
    }

    quantities.set(productId, total);
  }

  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));

}

function parseDeliveryDate(deliveryDate, schedule) {

  if (!deliveryDate) {
    throw new OrderValidationError("Please select a delivery date.");
  }

  if (typeof deliveryDate !== "string" || !isDeliveryDateAvailable(deliveryDate, new Date(), schedule)) {
    throw new OrderValidationError(`That delivery date is no longer available. We deliver ${describeDeliveryDays(schedule)} — please choose another date.`);
  }

  return deliveryDate;

}

function parseCustomer(customer) {

  const name = cleanText(customer?.name, 100);
  const phone = cleanText(customer?.phone, 30);

  if (!name) throw new OrderValidationError("Please enter your name.");

  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    throw new OrderValidationError("Please enter a valid phone number so we can reach you on delivery day.");
  }

  return { name, phone };

}

function parseAddress(address) {

  const line1 = cleanText(address?.line1, 200);
  const line2 = cleanText(address?.line2, 100);
  const city = cleanText(address?.city, 100);
  const postalCode = cleanText(address?.postalCode, 10);

  if (!line1 || !city) {
    throw new OrderValidationError("Please enter your street address and city.");
  }

  if (!/^\d{5}(-\d{4})?$/.test(postalCode)) {
    throw new OrderValidationError("Please enter a valid 5-digit ZIP code.");
  }

  return { line1, line2, city, postalCode };

}

/*
  Discount codes are a Cloudflare secret so they
  stay out of the public repository:
    npx wrangler secret put DISCOUNT_CODES
  with a value like  BREADUCATION=20,FRIENDS=10
  (code = percent off). Codes aren't case-sensitive.
*/
function findDiscount(code, env) {

  const wanted = cleanText(code, 40).toUpperCase();

  for (const entry of (env.DISCOUNT_CODES || "").split(",")) {
    const [name, percent] = entry.split("=").map(part => part.trim());
    const value = Number(percent);
    if (name && name.toUpperCase() === wanted && Number.isInteger(value) && value > 0 && value <= 100) {
      return { code: name.toUpperCase(), percent: value };
    }
  }

  throw new OrderValidationError("That discount code isn't valid.");

}

// The payment processing fee as a Stripe line item.
function serviceFeeLine(cents) {
  return { price_data: { currency: "usd", product_data: { name: SERVICE_FEE.label }, unit_amount: cents }, quantity: 1 };
}

function parseTip(tipCents) {

  if (tipCents === undefined || tipCents === null || tipCents === 0) return 0;

  if (!Number.isInteger(tipCents) || tipCents < 0 || tipCents > TIP.maxCents) {
    throw new OrderValidationError("Please enter a valid tip amount.");
  }

  return tipCents;

}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, maxLength) : "";
}

function formatAddress({ line1, line2, city, postalCode }) {
  return [line1, line2, `${city}, ${DELIVERY.state} ${postalCode}`].filter(Boolean).join(", ");
}

/*
==================================================
DELIVERY AREA
==================================================
*/

async function checkDeliveryArea(address, env = {}) {
  const origin = await getOriginCoordinates();
  const destination = await findAddress(address, env);
  const distanceMiles = Number(calculateDistanceMiles(origin, destination).toFixed(1));
  return { distanceMiles, zone: findDeliveryZone(distanceMiles) };
}

async function getOriginCoordinates() {
  if (!originCoordinates) originCoordinates = await geocodeAddress(DELIVERY_SERVICE.originAddress);
  return originCoordinates;
}

/*
  With Google Maps chosen (admin Calendar › Address
  lookup), Google finds the address; if it can't or
  fails, OpenStreetMap still does, as before.
*/
async function findAddress(address, env) {
  if ((await activeProvider(env)) === "google") {
    try {
      const found = await googleGeocode(env, address, DELIVERY.state);
      if (found) return found;
    } catch (error) {
      console.error("Google couldn't find the address; trying OpenStreetMap", error);
    }
  }
  return geocodeAddress(address);
}

/*
  Accepts a free-form string (the kitchen's own
  address) or a { line1, city, postalCode }
  object (a customer's address).
  Structured searches are more accurate, so try
  that first and fall back to a free-form search.
*/
async function geocodeAddress(address) {

  const searches = typeof address === "string"
    ? [{ q: address }]
    : [
      { street: address.line1, city: address.city, state: DELIVERY.state, postalcode: address.postalCode },
      { q: `${address.line1}, ${address.city}, ${DELIVERY.state} ${address.postalCode}` }
    ];

  const cacheKey = JSON.stringify(searches[0]).toLowerCase();
  if (geocodeCache.has(cacheKey)) return geocodeCache.get(cacheKey);

  for (const search of searches) {
    const location = await searchGeocoder(search);
    if (location) {
      if (geocodeCache.size >= GEOCODE_CACHE_LIMIT) geocodeCache.delete(geocodeCache.keys().next().value);
      geocodeCache.set(cacheKey, location);
      return location;
    }
  }

  throw new AddressNotFoundError("We couldn't find that address. Please check the street address and ZIP code.");

}

async function searchGeocoder(search) {

  const searchParams = new URLSearchParams({ ...search, format: "jsonv2", limit: "1", countrycodes: DELIVERY_SERVICE.countryCode });
  const response = await fetch(`${DELIVERY_SERVICE.geocoderUrl}?${searchParams}`, { headers: { "User-Agent": DELIVERY_SERVICE.userAgent } });

  if (!response.ok) {
    throw Object.assign(new Error(`Geocoder request failed with status ${response.status}.`), { publicMessage: "We couldn't check that address right now. Please try again in a moment." });
  }

  const [location] = await response.json();
  const latitude = Number(location?.lat);
  const longitude = Number(location?.lon);
  if (!location || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };

}

function calculateDistanceMiles(start, end) {
  const toRadians = degrees => degrees * (Math.PI / 180);
  const latitudeDifference = toRadians(end.latitude - start.latitude);
  const longitudeDifference = toRadians(end.longitude - start.longitude);
  const haversine = Math.sin(latitudeDifference / 2) ** 2 + Math.cos(toRadians(start.latitude)) * Math.cos(toRadians(end.latitude)) * Math.sin(longitudeDifference / 2) ** 2;
  return DELIVERY_SERVICE.earthRadiusMiles * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}
