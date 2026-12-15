/*
  Menu tests: the admin page's Menu tab, the order page's /api/menu and
  checkout charging what the menu says. Run from the worker folder with:
  npm test

  Stripe and the address lookup are replaced with fakes, and the database
  with an in-memory one, so these never touch the network.
*/

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { forgetStripeLists } from "../src/stripe-cache.js";
import { createFakeD1 } from "./fake-d1.js";

import adminWorker from "../src/orders.js";
import checkoutWorker from "../src/index.js";
import { PAST_FLAVOURS as STARTING_PAST, PRODUCTS as STARTING_MENU } from "../../macros.js";
import { PRODUCTS, productName } from "../../menu.js";
import { getDeliveryDates } from "../../delivery-rules.js";

const ADMIN = "https://kirana-orders.example.workers.dev";
const CHECKOUT = "https://kirana-checkout.example.workers.dev";
const SITE = "https://www.kiranabakehouse.com";
const PASSWORD = "correct horse battery staple";

// A tiny real JPEG header is enough: the worker checks the first bytes.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

let env;
let created;

beforeEach(() => {
  forgetStripeLists();
  env = { STRIPE_SECRET_KEY: "sk_test_fake", ADMIN_PASSWORD: PASSWORD, SITE_URL: SITE, ALLOWED_ORIGINS: SITE, DB: createFakeD1() };
  created = [];
  globalThis.fetch = fakeFetch;
});

async function fakeFetch(input, init = {}) {
  const url = new URL(input);
  if (url.hostname === "nominatim.openstreetmap.org") return Response.json([{ lat: "37.4530", lon: "-122.1817" }]);
  assert.equal(url.hostname, "api.stripe.com", `unexpected request to ${url.hostname}`);
  const method = init.method || "GET";
  if (method === "GET" && url.pathname === "/v1/checkout/sessions") return Response.json({ data: [], has_more: false });
  if (method === "GET" && url.pathname === "/v1/invoices") return Response.json({ data: [], has_more: false });
  if (method === "POST" && url.pathname === "/v1/checkout/sessions") {
    created.push(new URLSearchParams(init.body));
    return Response.json({ id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" });
  }
  throw new Error(`Unexpected Stripe call: ${method} ${url.pathname}`);
}

async function admin(method, path, { body, cookie, raw, type } = {}) {
  const headers = { Origin: ADMIN };
  if (cookie) headers.Cookie = cookie;
  if (raw) headers["Content-Type"] = type;
  else if (body) headers["Content-Type"] = "application/json";
  const response = await adminWorker.fetch(new Request(`${ADMIN}${path}`, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) }), env);
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, headers: response.headers, body: data };
}

async function checkout(method, path, body) {
  const response = await checkoutWorker.fetch(new Request(`${CHECKOUT}${path}`, {
    method,
    headers: { Origin: SITE, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  }), env);
  return response;
}

async function signIn() {
  const { status, headers } = await admin("POST", "/admin/api/login", { body: { password: PASSWORD } });
  assert.equal(status, 200);
  return headers.get("Set-Cookie").split(";")[0];
}

const cinnamon = {
  name: "Cinnamon Swirl",
  description: "Brown sugar and cinnamon in every layer.",
  ingredients: ["Cinnamon", " Brown Sugar ", ""],
  price: 1700,
  maxQuantity: 4,
  vegan: true,
  limited: true,
  limitedLabel: "New Loaf"
};

test("the menu needs signing in", async () => {
  assert.equal((await admin("GET", "/admin/api/menu")).status, 401);
  assert.equal((await admin("POST", "/admin/api/menu", { body: cinnamon })).status, 401);
});

test("the first visit copies in the menu from macros.js, in order, keeping tags", async () => {
  const cookie = await signIn();
  const { status, body } = await admin("GET", "/admin/api/menu", { cookie });
  assert.equal(status, 200);
  assert.equal(body.ready, true);
  assert.deepEqual(body.items.filter(({ removed }) => !removed).map(({ id }) => id), Object.keys(STARTING_MENU));
  const eggnog = body.items.find(({ id }) => id === "eggnog");
  assert.equal(eggnog.limited, true);
  assert.equal(eggnog.limitedLabel, "Holiday Special");
  assert.equal(eggnog.imageUrl, `${SITE}/img/menu/eggnog.jpg`);
  const congLa = body.items.find(({ id }) => id === "cong_la");
  assert.equal(congLa.vegan, true);
  assert.deepEqual(congLa.ingredients, STARTING_MENU.cong_la.ingredients);
});

test("adding a loaf puts it at the end of the order page's menu", async () => {
  const cookie = await signIn();
  const { status, body } = await admin("POST", "/admin/api/menu", { cookie, body: cinnamon });
  assert.equal(status, 200);
  assert.equal(body.item.id, "cinnamon_swirl");
  assert.deepEqual(body.item.ingredients, ["Cinnamon", "Brown Sugar"]);

  const menu = await (await checkout("GET", "/api/menu")).json();
  const last = menu.items.at(-1);
  assert.equal(last.id, "cinnamon_swirl");
  assert.equal(last.price, 1700);
  assert.equal(last.vegan, true);
  assert.equal(last.limited, true);
  assert.equal(last.limitedLabel, "New Loaf");
  // A website photo keeps its path; the order page is on the website.
  assert.equal(menu.items.find(({ id }) => id === "pesto").image, "./img/menu/pesto-2.jpg");
});

test("the same name twice gets its own id", async () => {
  const cookie = await signIn();
  await admin("POST", "/admin/api/menu", { cookie, body: cinnamon });
  const { body } = await admin("POST", "/admin/api/menu", { cookie, body: cinnamon });
  assert.equal(body.item.id, "cinnamon_swirl_2");
});

test("a loaf needs a name and a sensible price", async () => {
  const cookie = await signIn();
  for (const bad of [{ ...cinnamon, name: " " }, { ...cinnamon, price: 50 }, { ...cinnamon, price: 16.5 }, { ...cinnamon, maxQuantity: 0 }, { ...cinnamon, image: "https://elsewhere.example/x.jpg" }]) {
    const { status, body } = await admin("POST", "/admin/api/menu", { cookie, body: bad });
    assert.equal(status, 400, JSON.stringify(bad));
    assert.ok(body.error);
  }
});

test("checkout charges the price and name set on the Menu tab", async () => {
  const cookie = await signIn();
  await admin("POST", "/admin/api/menu/pesto", { cookie, body: { ...STARTING_MENU.pesto, name: "Basil Pesto", price: 1850, limited: false } });

  const response = await checkout("POST", "/api/create-checkout-session", {
    items: [{ productId: "pesto", quantity: 2 }],
    deliveryDate: getDeliveryDates()[0].value,
    customer: { name: "Test Customer", phone: "650-555-0100" },
    address: { line1: "1 Test Street", city: "Menlo Park", postalCode: "94025" },
    tipCents: 0
  });
  assert.equal(response.status, 200, await response.clone().text());
  const sent = created[0];
  const lines = [...sent.keys()].filter(key => /^line_items\[\d+\]\[price_data\]\[product_data\]\[name\]$/.test(key));
  const pestoLine = lines.find(key => sent.get(key) === "Basil Pesto");
  assert.ok(pestoLine, "the new name is on the Stripe line");
  assert.equal(sent.get(pestoLine.replace("[product_data][name]", "[unit_amount]")), "1850");
});

test("a loaf taken off the menu can't be ordered, keeps its name, and can come back", async () => {
  const cookie = await signIn();
  const off = await admin("POST", "/admin/api/menu/eggnog/remove", { cookie, body: { removed: true } });
  assert.equal(off.status, 200);

  const menu = await (await checkout("GET", "/api/menu")).json();
  assert.ok(!menu.items.some(({ id }) => id === "eggnog"));
  assert.equal(productName("eggnog"), "Eggnog");

  const response = await checkout("POST", "/api/create-checkout-session", {
    items: [{ productId: "eggnog", quantity: 1 }],
    deliveryDate: getDeliveryDates()[0].value,
    customer: { name: "Test Customer", phone: "650-555-0100" },
    address: { line1: "1 Test Street", city: "Menlo Park", postalCode: "94025" },
    tipCents: 0
  });
  assert.equal(response.status, 400);

  const back = await admin("POST", "/admin/api/menu/eggnog/remove", { cookie, body: { removed: false } });
  assert.equal(back.body.item.removed, false);
  const again = await (await checkout("GET", "/api/menu")).json();
  assert.equal(again.items.at(-1).id, "eggnog");
});

test("the menu can be put in a new order", async () => {
  const cookie = await signIn();
  const ids = Object.keys(STARTING_MENU).reverse();
  const { status } = await admin("POST", "/admin/api/menu/order", { cookie, body: { ids } });
  assert.equal(status, 200);
  const menu = await (await checkout("GET", "/api/menu")).json();
  assert.deepEqual(menu.items.map(({ id }) => id), ids);
  assert.deepEqual(Object.keys(PRODUCTS), ids);
});

test("photos upload, show on both pages, and only real pictures are taken", async () => {
  const cookie = await signIn();
  const upload = await admin("POST", "/admin/api/menu/photos", { cookie, raw: JPEG, type: "image/jpeg" });
  assert.equal(upload.status, 200);
  assert.match(upload.body.image, /^photo:\d+$/);
  const id = upload.body.image.split(":")[1];
  assert.equal(upload.body.imageUrl, `/admin/api/menu/photos/${id}`);

  const preview = await adminWorker.fetch(new Request(`${ADMIN}/admin/api/menu/photos/${id}`, { headers: { Cookie: cookie } }), env);
  assert.equal(preview.status, 200);
  assert.deepEqual(new Uint8Array(await preview.arrayBuffer()), JPEG);

  await admin("POST", "/admin/api/menu", { cookie, body: { ...cinnamon, image: upload.body.image } });
  const menu = await (await checkout("GET", "/api/menu")).json();
  assert.equal(menu.items.at(-1).image, `${CHECKOUT}/api/menu/photo/${id}`);

  const shown = await checkout("GET", `/api/menu/photo/${id}`);
  assert.equal(shown.status, 200);
  assert.equal(shown.headers.get("Content-Type"), "image/jpeg");
  assert.match(shown.headers.get("Cache-Control"), /immutable/);
  assert.deepEqual(new Uint8Array(await shown.arrayBuffer()), JPEG);

  assert.equal((await checkout("GET", "/api/menu/photo/999")).status, 404);

  const fake = await admin("POST", "/admin/api/menu/photos", { cookie, raw: new TextEncoder().encode("<svg onload=alert(1)>"), type: "image/jpeg" });
  assert.equal(fake.status, 400);
  const svg = await admin("POST", "/admin/api/menu/photos", { cookie, raw: new TextEncoder().encode("<svg/>"), type: "image/svg+xml" });
  assert.equal(svg.status, 400);
});

test("photos can't be uploaded from another site", async () => {
  const cookie = await signIn();
  const response = await adminWorker.fetch(new Request(`${ADMIN}/admin/api/menu/photos`, {
    method: "POST",
    headers: { Origin: "https://evil.example", Cookie: cookie, "Content-Type": "image/jpeg" },
    body: JPEG
  }), env);
  assert.equal(response.status, 403);
});

test("without a database the order page gets the starting menu", async () => {
  delete env.DB;
  const menu = await (await checkout("GET", "/api/menu")).json();
  assert.ok(menu.items.length > 0);
});

test("past flavours are copied in after the menu, newest first, keeping old ids", async () => {
  const cookie = await signIn();
  const { body } = await admin("GET", "/admin/api/menu", { cookie });
  const past = body.items.filter(({ removed }) => removed);
  assert.deepEqual(past.map(({ name }) => name), STARTING_PAST.map(({ name }) => name));
  assert.equal(past[0].id, "croissourdough");
  assert.equal(past[1].id, "birds_eye");
  const margherita = past.find(({ name }) => name === "Margherita");
  assert.deepEqual(margherita.ingredients, ["Tomato", "Mozzarella Cheese", "Italian Seasoning", "Basil"]);
  assert.equal(margherita.price, 1600);

  const menu = await (await checkout("GET", "/api/menu")).json();
  assert.deepEqual(menu.past.map(({ name }) => name), STARTING_PAST.map(({ name }) => name));
  assert.ok(!("price" in menu.past[0]), "past flavours don't show prices");
});

test("taking a loaf off puts it first in past flavours; bringing one back puts it on the menu", async () => {
  const cookie = await signIn();
  await admin("POST", "/admin/api/menu/pesto/remove", { cookie, body: { removed: true } });
  let menu = await (await checkout("GET", "/api/menu")).json();
  assert.equal(menu.past[0].id, "pesto");
  assert.ok(!menu.items.some(({ id }) => id === "pesto"));

  // Bring back Margherita with a new price.
  const { body } = await admin("GET", "/admin/api/menu", { cookie });
  const margherita = body.items.find(({ name }) => name === "Margherita");
  await admin("POST", `/admin/api/menu/${margherita.id}`, { cookie, body: { ...margherita, price: 1750 } });
  const back = await admin("POST", `/admin/api/menu/${margherita.id}/remove`, { cookie, body: { removed: false } });
  assert.equal(back.status, 200);
  menu = await (await checkout("GET", "/api/menu")).json();
  assert.equal(menu.items.at(-1).name, "Margherita");
  assert.equal(menu.items.at(-1).price, 1750);
  assert.ok(!menu.past.some(({ name }) => name === "Margherita"));
  assert.equal(productName("pesto"), "Pesto");
});

test("each loaf keeps its photo framing: position and zoom", async () => {
  const cookie = await signIn();
  const { body } = await admin("GET", "/admin/api/menu", { cookie });
  // Older loaves' framing is worked out from imageCenter (52% down → 56% position).
  const bacon = body.items.find(({ id }) => id === "bacon_cheddar");
  assert.deepEqual([bacon.imageX, bacon.imageY, bacon.imageZoom], [50, 56, 100]);

  const saved = await admin("POST", "/admin/api/menu", { cookie, body: { ...cinnamon, imageX: 30, imageY: 80, imageZoom: 140 } });
  assert.deepEqual([saved.body.item.imageX, saved.body.item.imageY, saved.body.item.imageZoom], [30, 80, 140]);
  const menu = await (await checkout("GET", "/api/menu")).json();
  const last = menu.items.at(-1);
  assert.deepEqual([last.imageX, last.imageY, last.imageZoom], [30, 80, 140]);

  for (const bad of [{ imageZoom: 90 }, { imageZoom: 500 }, { imageX: -5 }, { imageY: 140 }]) {
    const { status } = await admin("POST", "/admin/api/menu", { cookie, body: { ...cinnamon, ...bad } });
    assert.equal(status, 400, JSON.stringify(bad));
  }
});

test("a menu set up before past flavours existed gets them once, after its own", async () => {
  // The first version's tables: no past flavours, Pesto taken off, Margherita added by hand.
  const stamp = "2026-12-14T20:00:00.000Z";
  await env.DB.prepare(`CREATE TABLE menu_items (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    ingredients TEXT NOT NULL DEFAULT '[]', price_cents INTEGER NOT NULL, max_quantity INTEGER NOT NULL DEFAULT 6, vegan INTEGER NOT NULL DEFAULT 0,
    limited INTEGER NOT NULL DEFAULT 0, limited_label TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', image_center INTEGER NOT NULL DEFAULT 50,
    sort_order INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)`).run();
  await env.DB.prepare("CREATE TABLE menu_state (id INTEGER PRIMARY KEY CHECK (id = 1), seeded_at TEXT NOT NULL)").run();
  await env.DB.prepare("INSERT INTO menu_state VALUES (1, ?1)").bind(stamp).run();
  await env.DB.prepare("INSERT INTO menu_items (id, name, price_cents, sort_order, removed, updated_at) VALUES ('house_white', 'House White', 1200, 10, 0, ?1)").bind(stamp).run();
  await env.DB.prepare("INSERT INTO menu_items (id, name, price_cents, sort_order, removed, updated_at) VALUES ('pesto', 'Pesto', 1600, 20, 1, ?1)").bind(stamp).run();
  await env.DB.prepare("INSERT INTO menu_items (id, name, price_cents, sort_order, removed, updated_at) VALUES ('margherita', 'Margherita', 1700, 30, 0, ?1)").bind(stamp).run();

  const cookie = await signIn();
  const { body } = await admin("GET", "/admin/api/menu", { cookie });
  const past = body.items.filter(({ removed }) => removed).map(({ name }) => name);
  assert.equal(past[0], "Pesto", "what was taken off here comes first");
  assert.deepEqual(past.slice(1), STARTING_PAST.map(({ name }) => name).filter(name => name !== "Margherita"));
  assert.equal(body.items.filter(({ name }) => name === "Margherita").length, 1, "no second Margherita");
  assert.deepEqual(body.items.filter(({ removed }) => !removed).map(({ id }) => id), ["house_white", "margherita"]);

  // Opening the tab again doesn't add them twice.
  const again = await admin("GET", "/admin/api/menu", { cookie });
  assert.equal(again.body.items.length, body.items.length);

  const menu = await (await checkout("GET", "/api/menu")).json();
  assert.equal(menu.past[0].name, "Pesto");
  assert.equal(menu.past.length, past.length);
});
