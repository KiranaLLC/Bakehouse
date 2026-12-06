/*
==================================================
DELIVERY DATES: which days customers can choose

This is the only file to edit when your delivery
days change. Every date is written YYYY-MM-DD, in
quotes, with a comma after it.

After editing:
  1. From the worker folder, run  npm run dates
     to check for typos and see the next delivery
     dates customers will be offered.
  2. Bump the ?v= number in order.html (see the
     note at the bottom of that file).
  3. Push to GitHub (updates the website), then
     run  npm run deploy  from the worker folder
     (updates checkout, which double-checks the
     date a customer picked).
==================================================
*/

export const DELIVERY_DATES = {

  // The days of the week you normally deliver.
  usualDays: ["Wednesday", "Thursday", "Friday"],

  // Days you WON'T deliver, even if it's a usual day: holidays, trips,
  // sold-out days. One date, or a range: "2026-12-24 to 2026-12-26".
  // Old dates do no harm; delete them whenever you like.
  noDelivery: [
    "2026-10-22 to 2026-10-29",
    "2026-11-13",
    "2026-12-02 to 2026-12-04",
    "2026-12-11"
  ],

  // Extra days you WILL deliver, even though it isn't a usual day
  // (say, a Saturday before Christmas). One date, or a range.
  // If a date is in both lists, "noDelivery" wins.
  extraDays: [
  ],

  // How many days' notice you need: 3 means an order placed on Monday
  // can be for Thursday at the earliest.
  noticeDays: 3,

  // How many days of the calendar customers can pick from, counting
  // from that first possible day.
  bookAheadDays: 15

};
