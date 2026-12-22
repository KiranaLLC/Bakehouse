/*
==================================================
ADD TO CALENDAR (checkout worker)

The thank-you page offers to put the pickup or
delivery in the customer's calendar:

  GET /api/calendar?session_id=…   an .ics file
       (Apple Calendar, Outlook; Safari on an
       iPhone offers "Add to Calendar") with a
       reminder an hour before
  calendarEvent(...)               the same event
       for the order summary, so the page can make
       a Google Calendar link

The times are the pickup's own window (or the
2–4 pm delivery window) in the bakery's time zone.
==================================================
*/

import { DELIVERY } from "../../macros.js";
import { bakeryTimeToMs } from "../../delivery-rules.js";
import { getDrop } from "./drops.js";

// Minutes before the start that the calendar reminds them.
export const REMINDER_MINUTES = 60;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/*
  The event for a paid order's session:
  { title, startMs, endMs, location, details },
  or null if it isn't a dated pickup or delivery.
*/
export async function calendarEvent(env, session) {
  const meta = session.metadata || {};
  if (meta.kind === "gift_cards") return null;
  if (meta.fulfillment === "pickup") {
    let start = meta.pickup_start, end = meta.pickup_end;
    if ((!TIME.test(start || "") || !TIME.test(end || "")) && meta.drop_id && env.DB) {
      const drop = await getDrop(env, Number(meta.drop_id)).catch(() => null);
      start = drop?.windowStart;
      end = drop?.windowEnd;
    }
    if (!DATE.test(meta.pickup_date || "") || !TIME.test(start || "") || !TIME.test(end || "")) return null;
    return {
      title: "Pick up your Kirana Bakehouse bread",
      startMs: bakeryTimeToMs(`${meta.pickup_date}T${start}`),
      endMs: bakeryTimeToMs(`${meta.pickup_date}T${end}`),
      location: meta.pickup_location || "",
      details: "Your sourdough, baked fresh that morning. Thank you for ordering!"
    };
  }
  if (!DATE.test(meta.delivery_date || "")) return null;
  return {
    title: "Kirana Bakehouse bread delivery",
    startMs: bakeryTimeToMs(`${meta.delivery_date}T${DELIVERY.windowStart}`),
    endMs: bakeryTimeToMs(`${meta.delivery_date}T${DELIVERY.windowEnd}`),
    location: meta.delivery_address || "",
    details: `Your sourdough arrives ${DELIVERY.windowLabel}.`
  };
}

function icsTime(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Text in an .ics: commas, semicolons and backslashes escaped, newlines as \n.
function icsText(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

// Lines over 75 bytes are folded, as the format asks.
function fold(line) {
  const parts = [];
  let rest = line;
  while (new TextEncoder().encode(rest).length > 74) {
    let cut = 74;
    while (new TextEncoder().encode(rest.slice(0, cut)).length > 74) cut--;
    parts.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  parts.push(rest);
  return parts.join("\r\n");
}

export function icsFile(event, uid) {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kirana Bakehouse//Orders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}@kiranabakehouse.com`,
    `DTSTAMP:${icsTime(Date.now())}`,
    `DTSTART:${icsTime(event.startMs)}`,
    `DTEND:${icsTime(event.endMs)}`,
    `SUMMARY:${icsText(event.title)}`,
    `LOCATION:${icsText(event.location)}`,
    `DESCRIPTION:${icsText(event.details)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(event.title)}`,
    `TRIGGER:-PT${REMINDER_MINUTES}M`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    ""
  ].map(fold).join("\r\n");
}

export function icsResponse(event, uid) {
  return new Response(icsFile(event, uid), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="kirana-bakehouse.ics"',
      "Cache-Control": "private, no-store"
    }
  });
}
