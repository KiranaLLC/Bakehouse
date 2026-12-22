/**
 * Delivery and pricing rules shared by the order page and the checkout
 * server, so what the customer sees is exactly what they are charged.
 */
import { DELIVERY, DELIVERY_SERVICE, MONEY, SERVICE_FEE } from "./macros.js";
import { PRODUCTS } from "./menu.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function formatMoney(cents) {
  return new Intl.NumberFormat(MONEY.locale, { style: "currency", currency: MONEY.currency }).format(cents / MONEY.centsPerDollar);
}

/*
==================================================
DELIVERY DATES
==================================================
*/

// Today's date in the bakery's time zone, as a UTC-midnight Date.
function bakeryToday(now) {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: DELIVERY.timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now)
    .split("-")
    .map(Number);
  return Date.UTC(year, month - 1, day);
}

// Today in the bakery's time zone, as "YYYY-MM-DD".
export function bakeryTodayValue(now = new Date()) {
  return new Date(bakeryToday(now)).toISOString().slice(0, 10);
}

export function formatDeliveryDate(value) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString(DELIVERY.locale, { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
}

/*
  The delivery schedule: which weekdays are usual
  delivery days, single dates off or extra, and how
  far ahead customers can book. The live one is kept
  in the database and changed from the admin
  calendar (worker/src/schedule.js); the starting
  values in DELIVERY (macros.js) are used until then,
  and on the order page until the server answers.

    { usualDays: [3, 4, 5],          // Sunday = 0 … Saturday = 6
      offDates: ["2026-12-11", …],   // no delivery, even if usual
      extraDates: ["2026-12-19", …], // delivery, even if not usual
      closeHours: 72, bookAheadDays: 15 }

  closeHours: ordering for a day closes this many
  hours before its delivery window starts
  (DELIVERY.windowStart). noticeDays is worked out
  from it: the days from today to the first day
  that could still be open.
*/
export function defaultSchedule() {
  const offDates = [];
  for (const { from, to } of DELIVERY.closedDates) {
    for (let day = Date.parse(`${from}T00:00:00Z`); day <= Date.parse(`${to}T00:00:00Z`); day += MS_PER_DAY) {
      offDates.push(new Date(day).toISOString().slice(0, 10));
    }
  }
  return {
    usualDays: [0, 1, 2, 3, 4, 5, 6].filter(day => !DELIVERY.unavailableDays.includes(day)),
    offDates,
    extraDates: [],
    closeHours: DELIVERY.closeHoursBefore,
    windowStart: DELIVERY.windowStart,
    noticeDays: noticeDaysFor(DELIVERY.closeHoursBefore),
    bookAheadDays: DELIVERY.bookingWindowDays
  };
}

export function noticeDaysFor(closeHours) {
  return Math.ceil(closeHours / 24);
}

/*
==================================================
CLOSING TIMES
==================================================
*/

// "2026-12-26", "14:00", 72 → "2026-12-23T14:00": the wall-clock time that
// many hours before (in the bakery's time zone, as customers read it).
export function closesBefore(date, time, hours) {
  const [h, m] = time.split(":").map(Number);
  const at = new Date(Date.parse(`${date}T00:00:00Z`) + ((h * 60 + m) - hours * 60) * 60000);
  return at.toISOString().slice(0, 16);
}

// "2026-12-23T14:00" in the bakery's time zone → that moment, in ms.
export function bakeryTimeToMs(local) {
  const guess = Date.parse(`${local}:00Z`);
  const offset = at => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: DELIVERY.timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(at).map(({ type, value }) => [type, value]));
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - at;
  };
  const first = guess - offset(guess);
  return guess - offset(first);
}

// When ordering for a delivery day closes, in ms.
export function deliveryClosesAt(value, schedule = DEFAULT_SCHEDULE) {
  return bakeryTimeToMs(closesBefore(value, DELIVERY.windowStart, schedule.closeHours ?? schedule.noticeDays * 24));
}

const DEFAULT_SCHEDULE = defaultSchedule();

// Is "YYYY-MM-DD" a delivery day on this schedule (however far ahead it is)?
// A date off beats an extra date.
export function isDeliveryDay(value, schedule = DEFAULT_SCHEDULE) {
  if (schedule.offDates.includes(value)) return false;
  return schedule.usualDays.includes(new Date(`${value}T00:00:00Z`).getUTCDay()) || schedule.extraDates.includes(value);
}

// The furthest ahead of today a customer can book, in days.
export function deliveryLookaheadDays(schedule = DEFAULT_SCHEDULE) {
  return noticeDaysFor(schedule.closeHours ?? schedule.noticeDays * 24) + schedule.bookAheadDays;
}

/**
 * Every date a customer can currently choose, as { value: "YYYY-MM-DD", label }.
 */
export function getDeliveryDates(now = new Date(), schedule = DEFAULT_SCHEDULE) {
  const today = bakeryToday(now);
  const dates = [];
  const notice = noticeDaysFor(schedule.closeHours ?? schedule.noticeDays * 24);

  // From today, a day is open until its closing time; the last is "book up to" days past the notice.
  for (let offset = 0; offset < notice + schedule.bookAheadDays; offset++) {
    const value = new Date(today + offset * MS_PER_DAY).toISOString().slice(0, 10);
    if (isDeliveryDay(value, schedule) && now.getTime() < deliveryClosesAt(value, schedule)) {
      dates.push({ value, label: formatDeliveryDate(value) });
    }
  }

  return dates;
}

export function isDeliveryDateAvailable(value, now = new Date(), schedule = DEFAULT_SCHEDULE) {
  return getDeliveryDates(now, schedule).some(date => date.value === value);
}

// e.g. "Thursday, October 15, between 2 pm and 4 pm"
export function formatDeliverySlot(value) {
  return `${formatDeliveryDate(value)}, ${DELIVERY.windowLabel}`;
}

// e.g. "Wednesdays, Thursdays, Fridays" (the usual days)
export function describeDeliveryDays(schedule = DEFAULT_SCHEDULE) {
  const sunday = Date.UTC(2024, 0, 7);
  return [1, 2, 3, 4, 5, 6, 0]
    .filter(day => schedule.usualDays.includes(day))
    .map(day => `${new Date(sunday + day * MS_PER_DAY).toLocaleDateString(DELIVERY.locale, { timeZone: "UTC", weekday: "long" })}s`)
    .join(", ");
}

/*
==================================================
PRICING
==================================================
*/

export function calculateSubtotal(items) {
  return items.reduce((total, { productId, quantity }) => total + PRODUCTS[productId].price * quantity, 0);
}

export function findDeliveryZone(distanceMiles) {
  return DELIVERY_SERVICE.zones.find(({ maxMiles }) => distanceMiles <= maxMiles) || null;
}

// Discounts apply to the loaves and delivery, never to the tip.
export function calculateDiscount(percent, subtotalCents, deliveryFeeCents) {
  if (!percent) return 0;
  return Math.round((subtotalCents + deliveryFeeCents) * percent / 100);
}

// The service fee on an order (SERVICE_FEE in macros.js), from the loaves and
// delivery after any discount, in cents. 0 when there's nothing to pay.
export function calculateServiceFee(fee, chargeableCents) {
  if (!fee || chargeableCents <= 0 || (!fee.percent && !fee.flatCents)) return 0;
  return Math.round(chargeableCents * fee.percent / 100) + fee.flatCents;
}

export function calculateDeliveryFee(zone, subtotalCents) {
  if (!zone || zone.feeCents === 0) return 0;
  return subtotalCents >= zone.freeOverCents ? 0 : zone.feeCents;
}

/*
==================================================
GIFT CARDS

Used by the order page (for its totals) and the
worker (for the real charge), so they agree.
==================================================
*/

// Stripe can't charge a card less than this.
export const STRIPE_MINIMUM_CENTS = 50;

/*
  How much of a card an order uses, and the
  payment processing fee on what's left.
    baseCents:      loaves + delivery − discount
    tipCents:       the tip
    giftCardsCents: gift cards being bought in the
                    same order (a gift card can't pay
                    for those, but they carry the fee)
  Returns { giftCents, serviceFee, totalCents }.
  Never leaves a card payment under Stripe's 50¢
  minimum: the card covers the whole order, or
  leaves at least 50¢ to pay.
*/
export function planGiftCard(balanceCents, { baseCents, tipCents, giftCardsCents = 0 }, fee = SERVICE_FEE) {
  const base = Math.max(0, baseCents);
  const tip = Math.max(0, tipCents);
  const bought = Math.max(0, giftCardsCents);
  const balance = Math.max(0, balanceCents);

  let onBase = Math.min(balance, base);
  let onTip = Math.min(balance - onBase, tip);
  const totalFor = () => {
    const serviceFee = calculateServiceFee(fee, base - onBase + bought);
    return { serviceFee, totalCents: base - onBase + bought + serviceFee + tip - onTip };
  };

  let { serviceFee, totalCents } = totalFor();
  for (let tries = 0; totalCents > 0 && totalCents < STRIPE_MINIMUM_CENTS && tries < 10; tries += 1) {
    let short = STRIPE_MINIMUM_CENTS - totalCents;
    const fromTip = Math.min(onTip, short);
    onTip -= fromTip;
    short -= fromTip;
    onBase -= Math.min(onBase, short);
    ({ serviceFee, totalCents } = totalFor());
  }

  return { giftCents: onBase + onTip, serviceFee, totalCents };
}

