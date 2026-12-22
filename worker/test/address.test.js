/*
  Address lookup tests: the admin page's OpenStreetMap / Google Maps switch,
  Google's suggestions and chosen address (faked), and the delivery check
  using whichever is chosen. Run from the worker folder with: npm test
*/

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import checkoutWorker from "../src/index.js";
import ordersWorker from "../src/orders.js";
import { createFakeD1 } from "./fake-d1.js";

const SITE = "https://www.kiranabakehouse.com";
const CHECKOUT = "https://kirana-checkout.example.workers.dev";
const ORDERS = "https://kirana-orders.example.workers.dev";
const PASSWORD = "a long test password";

let env, calls, cookie;

const NEAR = { lat: 37.46, lng: -122.17 };   // a mile or so from the bakery

function fakeFetch(request, init = {}) {
  const url = new URL(typeof request === "string" ? request : request.url);
  calls.push(url.hostname + url.pathname);
  const reply = body => Promise.resolve(new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }));
  if (url.hostname === "places.googleapis.com" && url.pathname.endsWith(":autocomplete")) {
    const body = JSON.parse(init.body);
    assert.equal(init.headers["X-Goog-Api-Key"], "google-test-key");
    return reply({ suggestions: [{ placePrediction: { placeId: "ChIJtestplace123", text: { text: `${body.input} Way, Menlo Park, CA, USA` }, structuredFormat: { mainText: { text: "339 Trenton Way" }, secondaryText: { text: "Menlo Park, CA, USA" } } } }] });
  }
  if (url.hostname === "places.googleapis.com") {
    return reply({
      formattedAddress: "339 Trenton Way #2, Menlo Park, CA 94025, USA",
      location: { latitude: NEAR.lat, longitude: NEAR.lng },
      addressComponents: [
        { longText: "339", shortText: "339", types: ["street_number"] },
        { longText: "Trenton Way", shortText: "Trenton Way", types: ["route"] },
        { longText: "2", shortText: "2", types: ["subpremise"] },
        { longText: "Menlo Park", shortText: "Menlo Park", types: ["locality"] },
        { longText: "California", shortText: "CA", types: ["administrative_area_level_1"] },
        { longText: "94025", shortText: "94025", types: ["postal_code"] }
      ]
    });
  }
  if (url.hostname === "maps.googleapis.com") return reply({ status: "OK", results: [{ geometry: { location: NEAR } }] });
  if (url.hostname === "nominatim.openstreetmap.org") return reply([{ lat: String(NEAR.lat), lon: String(NEAR.lng) }]);
  return Promise.reject(new Error(`unexpected fetch ${url}`));
}

beforeEach(() => {
  env = { STRIPE_SECRET_KEY: "sk_test_fake", SITE_URL: SITE, ALLOWED_ORIGINS: SITE, ADMIN_PASSWORD: PASSWORD, DB: createFakeD1() };
  calls = [];
  cookie = null;
  globalThis.fetch = fakeFetch;
});

async function checkout(path, body) {
  const response = await checkoutWorker.fetch(new Request(`${CHECKOUT}${path}`, {
    method: body ? "POST" : "GET", headers: { Origin: SITE, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined
  }), env);
  return { status: response.status, body: await response.json() };
}

async function admin(method, path, body) {
  if (!cookie) {
    const login = await ordersWorker.fetch(new Request(`${ORDERS}/admin/api/login`, { method: "POST", headers: { Origin: ORDERS, "Content-Type": "application/json" }, body: JSON.stringify({ password: PASSWORD }) }), env);
    cookie = login.headers.get("Set-Cookie").split(";")[0];
  }
  const response = await ordersWorker.fetch(new Request(`${ORDERS}${path}`, {
    method, headers: { Origin: ORDERS, Cookie: cookie, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined
  }), env);
  return { status: response.status, body: await response.json() };
}

test("OpenStreetMap to start: no suggestions, and the delivery check uses it", async () => {
  assert.deepEqual((await admin("GET", "/admin/api/settings/address")).body, { provider: "osm", active: "osm", googleKey: false });
  assert.equal((await checkout("/api/address/config")).body.provider, "osm");
  assert.deepEqual((await checkout("/api/address/suggest?q=339%20Trenton")).body.suggestions, []);
  const check = await checkout("/api/check-delivery", { address: { line1: "339 Trenton Way", city: "Menlo Park", postalCode: "94025" } });
  assert.equal(check.status, 200, JSON.stringify(check.body));
  assert.ok(!calls.some(call => call.includes("googleapis")));
});

test("Google Maps chosen without its key stays on OpenStreetMap", async () => {
  const saved = await admin("POST", "/admin/api/settings/address", { provider: "google" });
  assert.deepEqual(saved.body, { provider: "google", active: "osm", googleKey: false });
  assert.equal((await checkout("/api/address/config")).body.provider, "osm");
});

test("Google Maps: suggestions as you type, the chosen address split into fields, and the delivery check", async () => {
  env.GOOGLE_MAPS_API_KEY = "google-test-key";
  assert.equal((await admin("POST", "/admin/api/settings/address", { provider: "google" })).body.active, "google");
  assert.equal((await checkout("/api/address/config")).body.provider, "google");

  const { body } = await checkout("/api/address/suggest?q=339%20Trenton&session=abcdef1234");
  assert.deepEqual(body.suggestions[0], { id: "ChIJtestplace123", text: "339 Trenton Way, Menlo Park, CA, USA", main: "339 Trenton Way", secondary: "Menlo Park, CA, USA" });
  assert.deepEqual((await checkout("/api/address/suggest?q=33")).body.suggestions, [], "too short to ask");

  const place = (await checkout("/api/address/place?id=ChIJtestplace123&session=abcdef1234")).body.address;
  assert.equal(place.line1, "339 Trenton Way");
  assert.equal(place.line2, "#2");
  assert.equal(place.city, "Menlo Park");
  assert.equal(place.postalCode, "94025");
  assert.equal(place.state, "CA");

  // The admin page's pickup form asks its own worker.
  assert.equal((await admin("GET", "/admin/api/address/suggest?q=339%20Trenton&session=abcdef1234")).body.suggestions.length, 1);

  calls = [];
  const check = await checkout("/api/check-delivery", { address: { line1: "339 Trenton Way", city: "Menlo Park", postalCode: "94025" } });
  assert.equal(check.status, 200, JSON.stringify(check.body));
  assert.ok(calls.includes("maps.googleapis.com/maps/api/geocode/json"), "the customer's address went to Google");
});

test("if Google fails, the delivery check falls back to OpenStreetMap", async () => {
  env.GOOGLE_MAPS_API_KEY = "google-test-key";
  await admin("POST", "/admin/api/settings/address", { provider: "google" });
  globalThis.fetch = (request, init) => {
    const url = new URL(typeof request === "string" ? request : request.url);
    if (url.hostname === "maps.googleapis.com") return Promise.resolve(new Response("quota", { status: 429 }));
    return fakeFetch(request, init);
  };
  const check = await checkout("/api/check-delivery", { address: { line1: "1 Fallback St", city: "Menlo Park", postalCode: "94025" } });
  assert.equal(check.status, 200, JSON.stringify(check.body));
});

test("the address setting needs signing in and a real choice", async () => {
  const anonymous = await ordersWorker.fetch(new Request(`${ORDERS}/admin/api/settings/address`, { headers: { Origin: ORDERS } }), env);
  assert.equal(anonymous.status, 401);
  assert.equal((await admin("POST", "/admin/api/settings/address", { provider: "mapquest" })).status, 400);
});
