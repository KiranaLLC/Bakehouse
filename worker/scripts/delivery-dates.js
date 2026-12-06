/*
  npm run dates
  Checks delivery-dates.js for typos and lists the delivery dates
  customers can choose right now. Nothing is changed or deployed.
*/
import { DELIVERY_DATES } from "../../delivery-dates.js";
import { bakeryTodayValue, checkDeliveryDates, describeDeliveryDays, formatDeliveryDate, getDeliveryDates } from "../../delivery-rules.js";

const problems = checkDeliveryDates();
if (problems.length) {
  console.log("Please fix delivery-dates.js:\n");
  for (const problem of problems) console.log("  ✗ " + problem);
  console.log("");
  process.exitCode = 1;
} else {
  console.log("✓ delivery-dates.js looks good.\n");
}

const today = bakeryTodayValue();
const usual = new Set(DELIVERY_DATES.usualDays.map(day => String(day).trim().toLowerCase()));
console.log(`Usual days: ${describeDeliveryDays() || "none"}`);
console.log(`Today is ${formatDeliveryDate(today)}. Customers can choose:\n`);

const dates = getDeliveryDates();
if (!dates.length) console.log("  (no dates: nothing will be bookable for delivery)");
for (const { value, label } of dates) {
  const weekday = new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" }).toLowerCase();
  console.log(`  ${value}  ${label}${usual.has(weekday) ? "" : "  (extra day)"}`);
}
