/*
  delivery-dates.js: the real file has no typos, and
  usual days, days off and extra days work together.
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDeliveryDates, getDeliveryDates } from "../../delivery-rules.js";

// Noon Pacific on Sunday, Dec 6, 2026: the first bookable day is Wednesday the 9th.
const SUNDAY = new Date("2026-12-06T20:00:00Z");
const base = { usualDays: ["Wednesday", "Thursday", "Friday"], noDelivery: [], extraDays: [], noticeDays: 3, bookAheadDays: 7 };
const dates = (changes) => getDeliveryDates(SUNDAY, { ...base, ...changes }).map(({ value }) => value);

test("delivery-dates.js has no mistakes in it", () => {
  assert.deepEqual(checkDeliveryDates(), []);
});

test("usual days within the notice and book-ahead window", () => {
  assert.deepEqual(dates({}), ["2026-12-09", "2026-12-10", "2026-12-11"]);
  assert.deepEqual(dates({ noticeDays: 4 }), ["2026-12-10", "2026-12-11", "2026-12-16"]);
});

test("days off, as one date or a range", () => {
  assert.deepEqual(dates({ noDelivery: ["2026-12-10"] }), ["2026-12-09", "2026-12-11"]);
  assert.deepEqual(dates({ noDelivery: ["2026-12-09 to 2026-12-10"] }), ["2026-12-11"]);
});

test("extra days are added, and a day off beats an extra day", () => {
  assert.deepEqual(dates({ extraDays: ["2026-12-12"] }), ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
  assert.deepEqual(dates({ extraDays: ["2026-12-12 to 2026-12-13"], noDelivery: ["2026-12-13"] }), ["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
  assert.deepEqual(dates({ extraDays: ["2026-12-30"] }), ["2026-12-09", "2026-12-10", "2026-12-11"], "too far ahead to book yet");
});

test("typos are reported in plain words and skipped, not crashing", () => {
  const typo = { ...base, usualDays: ["Wednesday", "Thrusday"], noDelivery: ["12/11/2026", "2026-12-10 to 2026-12-09"], extraDays: ["2026-02-30"] };
  const problems = checkDeliveryDates(typo);
  assert.equal(problems.length, 4);
  assert.match(problems[0], /"Thrusday" isn't a day of the week/);
  assert.match(problems[1], /"12\/11\/2026"/);
  assert.deepEqual(getDeliveryDates(SUNDAY, typo).map(({ value }) => value), ["2026-12-09"]);
});

test("day names don't care about capitals or spaces", () => {
  assert.deepEqual(dates({ usualDays: [" wednesday", "THURSDAY"] }), ["2026-12-09", "2026-12-10"]);
});
