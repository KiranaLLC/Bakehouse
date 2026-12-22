/**
 * Application-wide configuration values.
 *
 * Keep values that describe the business or application in this file so the
 * storefront and checkout server use the same source of truth.
 */
// Every loaf starts with these; each product lists only what it adds.
export const BASE_INGREDIENTS = Object.freeze(["Organic Unbleached All Purpose Flour", "Water", "Sea Salt"]);

/*
==================================================
PICKUP DROPS

Pickup is sold in "drops": each pickup day is
scheduled on the orders page with its own loaf
limit and the moment ordering opens and closes.
These are the defaults filled in when you create
a new drop; every drop can change them.
==================================================
*/

// How customers reach the bakery: the thank-you page and the site's emails.
export const CONTACT = Object.freeze({
  email: "hellokiranabakehouse@gmail.com",
  instagram: "kiranabakehouse",
  // A number to call or text on pickup day (e.g. a Google Voice number),
  // written how it should show, like "(650) 555-0123". "" leaves it out.
  pickupPhone: "(408) 548-7856"
});

export const PICKUP = Object.freeze({
  timeZone: "America/Los_Angeles",
  // How many upcoming drops the order page shows at once.
  maxDropsShown: 4,
  defaults: Object.freeze({
    locationName: "Outside Verve Coffee Roasters",
    locationAddress: "162 University Ave, Palo Alto, CA 94301",
    notes: "Meet us in the outdoor seating area at Verve.",
    windowStart: "14:00",
    windowEnd: "15:00",
    loafLimit: 20
    // Ordering for a new pickup closes the delivery schedule's "close orders"
    // hours (DELIVERY.closeHoursBefore to start) before the pickup starts.
  })
});

/*
  imageCenter: how far down the photo the middle of the loaf is, as a
  percentage (50 = exactly halfway, the default). The order page crops each
  photo to a wider shape, and uses this to keep the loaf in the middle.
*/
export const PRODUCTS = Object.freeze({
  bacon_cheddar: {
    name: "Bacon & Cheddar",
    description: "Smoky bacon and sharp cheddar, swirled through every layer.",
    price: 1600,
    image: "./img/menu/bacon-cheddar.jpg",
    imageCenter: 52,
    ingredients: ["Bacon", "Sharp Cheddar Cheese"],
    maxQuantity: 6
  },
  birthday: {
    name: "Birthday",
    description: "Rainbow sprinkles folded into a sourdough bread.",
    price: 1600,
    image: "./img/menu/birthday.jpg",
    imageCenter: 49,
    ingredients: ["Rainbow Sprinkles"],
    maxQuantity: 6
  },
  cheddar_jalapeno: {
    name: "Cheddar & Jalapeño",
    description: "A classic sourdough flavour with melty cheese and a kick of jalapeño.",
    price: 1600,
    image: "./img/menu/cheddar-jalapeno.jpg",
    ingredients: ["Sharp Cheddar Cheese", "Pickled Jalapeños"],
    maxQuantity: 6
  },
  // coconut_laddoo: {
  //   name: "Coconut Laddoo",
  //   description: "The classic Indian sweet, reimagined as a sourdough.",
  //   price: 1600,
  //   image: "./img/menu/coconut-laddoo.jpg",
  //   ingredients: ["Dried Coconut", "Brown Sugar", "Jaggery", "Cardamom"],
  //   maxQuantity: 6
  // },
  cong_la: {
    name: "Cong La",
    description: "Scallion pancakes with chili oil inspired sourdough bread.",
    // Shows a green "Vegan" tag on the photo.
    vegan: true,
    price: 1600,
    image: "./img/menu/cong-la.jpg",
    ingredients: ["Scallions", "Garlic", "Chili Oil"],
    maxQuantity: 6
  },
  double_chocolate: {
    name: "Double Chocolate",
    description: "Every chocolate craving, answered in sourdough.",
    price: 1600,
    image: "./img/menu/double-chocolate.png",
    ingredients: ["Milk Chocolate Chips", "Unsweetened Cocoa Powder", "Vanilla Essence"],
    maxQuantity: 6
  },
  eggnog: {
    name: "Eggnog",
    description: "We swapped all the water in this loaf for eggnog.",
    price: 1600,
    image: "./img/menu/eggnog.jpg",
    // Shows a gold "Holiday Special" ribbon on the photo.
    seasonal: true,
    imageCenter: 51,
    ingredients: ["Clover Eggnog"],
    maxQuantity: 6
  },
  everything_seasoning: {
    name: "Everything Seasoning",
    description: "The everything bagel inspired sourdough bread.",
    vegan: true,
    price: 1300,
    image: "./img/menu/everything-seasoning-2.jpg",
    imageCenter: 48,
    ingredients: ["Sesame Seeds", "Black Sesame Seeds", "Poppy Seeds", "Dehydrated Garlic", "Dehydrated Onion", "Salt"],
    maxQuantity: 6
  },
  frangipane: {
    name: "Frangipane",
    description: "An almond croissant, reimagined as a sourdough.",
    vegan: true,
    price: 1600,
    image: "./img/menu/frangipane.jpg",
    imageCenter: 47,
    ingredients: ["Almond Paste", "Slivered Almonds"],
    maxQuantity: 6
  },
  french_onion_soup: {
    name: "French Onion Soup",
    description: "The cozy French classic soup inspired sourdough bread.",
    price: 1600,
    image: "./img/menu/french-onion-soup.jpg",
    imageCenter: 54,
    ingredients: ["Caramelized Onions", "Gruyère Cheese"],
    maxQuantity: 6
  },
  house_white: {
    name: "House White",
    description: "Our classic sourdough: simple and made for every day.",
    vegan: true,
    price: 1200,
    image: "./img/menu/house-white.jpg",
    imageCenter: 49,
    ingredients: [],
    maxQuantity: 6
  },
  // margherita: {
  //   name: "Margherita",
  //   description: "Margherita pizza(not the drink!), reimagined as a sourdough.",
  //   price: 1600,
  //   image: "./img/menu/margherita.jpg",
  //   imageCenter: 49,
  //   ingredients: ["Tomato", "Mozzarella Cheese", "Italian Seasoning", "Basil"],
  //   maxQuantity: 6
  // },
  pesto: {
    name: "Pesto",
    description: "Basil pesto mixed right into the dough, for an herby, golden-green sourdough.",
    price: 1600,
    image: "./img/menu/pesto-2.jpg",
    imageCenter: 48,
    ingredients: ["Organic Basil Pesto", "Olive Oil"],
    maxQuantity: 6
  },
  sticky_toffee: {
    name: "Sticky Toffee Pudding",
    description: "The classic holiday dessert, baked as a sourdough.",
    vegan: true,
    price: 1600,
    image: "./img/menu/sticky-toffee.jpg",
    seasonal: true,
    imageCenter: 49,
    ingredients: ["Dates", "Nutmeg", "Ginger", "Vanilla Essence"],
    maxQuantity: 6
  },
  // pumpkin_spice: {
  //   name: "Pumpkin Spice",
  //   description: "Autumn's favourite flavour, baked into a sourdough.",
  //   price: 1600,
  //   image: "./img/menu/pumpkin-spice.jpg",
  //   ingredients: ["Pumpkin Purée", "Cinnamon", "Ginger", "Lemon Peel", "Nutmeg", "Cloves", "Cardamom"],
  //   maxQuantity: 6
  // }
});

/*
  Names of loaves no longer on the menu, by their old id, so orders placed
  before they were retired still show the loaf's name (on the orders page
  and in emails). Add a loaf here when you take it out of PRODUCTS.
*/
export const RETIRED_PRODUCTS = Object.freeze({
  croissourdough: "Croissourdough",
  birds_eye: "Bird's Eye"
});

// A loaf's name from its id, including retired loaves.
export function productName(productId) {
  if (Object.hasOwn(PRODUCTS, productId)) return PRODUCTS[productId].name;
  if (Object.hasOwn(RETIRED_PRODUCTS, productId)) return RETIRED_PRODUCTS[productId];
  return productId;
}

/*
  Loaves we've baked before, shown in "Past flavours" on the order page
  (newest first). Like PRODUCTS, this is only where the admin page's Menu
  tab started: past flavours are now listed, edited and brought back there.
  image is optional: without one, the card shows the loaf's name on a tile.
*/
export const PAST_FLAVOURS = Object.freeze([
  { name: "Croissourdough", description: "Sourdough laminated with butter like a croissant, for flaky, golden layers.", image: "./img/menu/croissourdough.jpg" },
  { name: "Bird's Eye", description: "Chili cheese garlic bread, with the kick of bird's eye chili.", image: "./img/menu/birds-eye.jpg" },
  { name: "Coconut Laddoo", description: "The classic Indian sweet, reimagined as a sourdough.", image: "./img/menu/coconut-laddoo.jpg", ingredients: ["Dried Coconut", "Brown Sugar", "Jaggery", "Cardamom"] },
  { name: "Margherita", description: "Margherita pizza (not the drink!), reimagined as a sourdough.", image: "./img/menu/margherita.jpg", imageCenter: 49, ingredients: ["Tomato", "Mozzarella Cheese", "Italian Seasoning", "Basil"] },
  { name: "Pumpkin Spice", description: "Autumn's favourite flavour, baked into a sourdough.", image: "./img/menu/pumpkin-spice.jpg", ingredients: ["Pumpkin Purée", "Cinnamon", "Ginger", "Lemon Peel", "Nutmeg", "Cloves", "Cardamom"] },
  { name: "I'm Like a Bird (ILAB)", description: "A seed-packed sourdough the birds would envy.", image: "./img/menu/ilab.jpg" },
  { name: "Elote", description: "Bringing Mexican street corn flavours to sourdough bread.", image: "./img/menu/elote.jpg" },
  { name: "Strawberry & White Chocolate", description: "", image: "" },
  { name: "Olives", description: "", image: "" },
  { name: "Cheddar", description: "", image: "" },
  { name: "Chocolate Chip", description: "", image: "" }
]);

export const DELIVERY = Object.freeze({
  // Dates are always calculated in the bakery's time zone so the server
  // (which may run in UTC) and the customer's browser agree on "today".
  timeZone: "America/Los_Angeles",
  // Starting values for the delivery schedule. After the first visit to the
  // admin page, the schedule lives in the database and is changed on its
  // Calendar tab; editing these four then changes nothing.
  // Ordering for a day closes this many hours before its delivery window
  // starts (and a pickup's form starts from the same, before its start time).
  closeHoursBefore: 72,
  bookingWindowDays: 15,
  // Most loaves we can bake for one delivery day, across all orders.
  dailyLoafLimit: 10,
  // Sunday = 0 … Saturday = 6
  unavailableDays: Object.freeze([0, 1, 2, 6]),
  // Dates we're closed (holidays, trips). Inclusive, YYYY-MM-DD.
  closedDates: Object.freeze([
    Object.freeze({ from: "2026-11-13", to: "2026-11-13" }),
    Object.freeze({ from: "2026-10-22", to: "2026-10-29" }),
    Object.freeze({ from: "2026-12-02", to: "2026-12-04" }),
    Object.freeze({ from: "2026-12-11", to: "2026-12-11" })
  ]),
  // Deliveries are made within this window on the chosen day.
  windowLabel: "between 2 pm and 4 pm",
  // When that window starts: ordering closes closeHoursBefore before it.
  windowStart: "14:00",
  // And ends (for the customer's calendar).
  windowEnd: "16:00",
  state: "CA",
  locale: "en-US",
  notesMaxLength: 300
});

/*
  The checkout worker (see worker/ and README.md). The website talks to it
  for address checks and to start a Stripe payment.
*/

// A page opened from localhost always talks to the worker started on this
// computer with `npx wrangler dev` (using your Stripe test key), so a local
// preview can never take a real payment.
const WORKER_URL = "https://kirana-checkout.vanya-weng.workers.dev";
const LOCAL_WORKER_URL = "http://localhost:8787";

const isWorkerConfigured = !WORKER_URL.includes("REPLACE_WITH_YOUR_WORKER");
const isLocalSite = typeof location !== "undefined" && ["localhost", "127.0.0.1"].includes(location.hostname);

export const API = Object.freeze({
  origin: isLocalSite ? LOCAL_WORKER_URL : WORKER_URL,
  isConfigured: isWorkerConfigured || isLocalSite,
  createCheckoutSession: "/api/create-checkout-session",
  checkDelivery: "/api/check-delivery",
  checkDiscount: "/api/check-discount",
  capacity: "/api/capacity",
  drops: "/api/drops",
  menu: "/api/menu",
  subscribe: "/api/subscribe",
  orderSummary: "/api/order-summary",
  calendar: "/api/calendar",
  address: "/api/address",
  checkGiftCard: "/api/gift-cards/check"
});

/*
  Gift cards: an item on the order page. The
  amounts offered as buttons, and the range for
  "Other", in cents. Cards can only be used on
  purchases made through the website.
*/
export const GIFT_CARDS = Object.freeze({
  amounts: [2500, 5000, 10000],
  minCents: 1500,
  maxCents: 30000,
  maxQuantity: 10,
  messageMaxLength: 300,
  name: "Gift Card",
  description: "Choose your amount, and add a message if you like.",
  terms: "This gift card can only be used on purchases made through our website."
});

/*
  Payment processing fee added to every order (delivery and
  pickup) to cover card processing: a percentage of
  the loaves and delivery after any discount, plus a
  flat amount. Not charged on the tip, or when the
  order comes to $0. Set percent and flatCents to 0
  to turn it off.

  California requires the fee and its purpose to be
  shown wherever prices are, so the order page
  shows `note` under "Review & pay", next to the total.
*/
export const SERVICE_FEE = Object.freeze({
  percent: 3,
  flatCents: 30,
  label: "Payment processing fee",
  note: "A payment processing fee of 3% + 30¢ is added to every order to cover card fees."
});

export const TIP = Object.freeze({
  // Percentages offered on the order page (0 = "No tip").
  presetPercents: Object.freeze([0, 10, 15, 20]),
  maxCents: 20000
});

export const HTTP_STATUS = Object.freeze({
  badRequest: 400,
  notFound: 404,
  internalServerError: 500
});

export const MONEY = Object.freeze({
  locale: "en-US",
  currency: "USD",
  centsPerDollar: 100
});

export const DELIVERY_SERVICE = Object.freeze({
  originAddress: "339 Trenton Way, Menlo Park, CA 94025",
  maxMiles: 4,
  // Sent with address lookups so OpenStreetMap can contact us if needed.
  userAgent: "Kirana-Bakehouse-Delivery-Checker/1.0 (hellokiranabakehouse@gmail.com)",
  countryCode: "us",
  geocoderUrl: "https://nominatim.openstreetmap.org/search",
  earthRadiusMiles: 3958.8,
  zones: Object.freeze([
    Object.freeze({ maxMiles: 1, feeCents: 0, freeOverCents: 0 }),
    Object.freeze({ maxMiles: 2, feeCents: 300, freeOverCents: 5000 }),
    Object.freeze({ maxMiles: 3, feeCents: 450, freeOverCents: 5000 }),
    Object.freeze({ maxMiles: 4, feeCents: 600, freeOverCents: 5000 })
  ])
});
