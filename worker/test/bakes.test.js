/*
  Bake tracker tests: the admin page's Bakes tab saves loaves added by
  hand, each order day's loaf counts and every batch's steps. Run from
  the worker folder with: npm test
*/

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { forgetStripeLists } from "../src/stripe-cache.js";
import { createFakeD1 } from "./fake-d1.js";
import adminWorker from "../src/orders.js";
import { ADMIN_PAGE } from "../src/admin-page.js";

const ADMIN = "https://kirana-orders.example.workers.dev";
const PASSWORD = "correct horse battery staple";
const DAY = "2027-01-09";

let env;

beforeEach(() => {
  forgetStripeLists();
  env = { STRIPE_SECRET_KEY: "sk_test_fake", ADMIN_PASSWORD: PASSWORD, DB: createFakeD1() };
  globalThis.fetch = async () => { throw new Error("no network in these tests"); };
});

async function admin(method, path, { body, cookie } = {}) {
  const headers = { Origin: ADMIN };
  if (cookie) headers.Cookie = cookie;
  if (body) headers["Content-Type"] = "application/json";
  const response = await adminWorker.fetch(new Request(`${ADMIN}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), env);
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function signIn() {
  const response = await adminWorker.fetch(new Request(`${ADMIN}/admin/api/login`, {
    method: "POST", headers: { Origin: ADMIN, "Content-Type": "application/json" }, body: JSON.stringify({ password: PASSWORD })
  }), env);
  return response.headers.get("Set-Cookie").split(";")[0];
}

test("the bake tracker needs signing in", async () => {
  assert.equal((await admin("GET", "/admin/api/bakes")).status, 401);
  assert.equal((await admin("POST", "/admin/api/bakes/loaves", { body: { date: DAY, name: "House White", quantity: 2 } })).status, 401);
  assert.equal((await admin("POST", "/admin/api/bakes/progress", { body: { date: DAY, changes: [] } })).status, 401);
});

test("loaves added by hand are kept and can be removed", async () => {
  const cookie = await signIn();
  const added = await admin("POST", "/admin/api/bakes/loaves", { cookie, body: { date: DAY, name: "  Cheddar   & Jalapeño ", quantity: 2 } });
  assert.equal(added.status, 200);
  assert.deepEqual({ ...added.body.extra, id: 0 }, { id: 0, date: DAY, name: "Cheddar & Jalapeño", quantity: 2 });
  let list = (await admin("GET", "/admin/api/bakes", { cookie })).body;
  assert.equal(list.ready, true);
  assert.deepEqual(list.extras.map(e => [e.date, e.name, e.quantity]), [[DAY, "Cheddar & Jalapeño", 2]]);
  assert.equal((await admin("POST", `/admin/api/bakes/loaves/${added.body.extra.id}/remove`, { cookie })).status, 200);
  list = (await admin("GET", "/admin/api/bakes", { cookie })).body;
  assert.deepEqual(list.extras, []);
});

test("adding loaves checks the name, quantity and day", async () => {
  const cookie = await signIn();
  for (const body of [
    { date: DAY, name: "", quantity: 2 },
    { date: DAY, name: "House White", quantity: 0 },
    { date: DAY, name: "House White", quantity: 1.5 },
    { date: "next friday", name: "House White", quantity: 1 }
  ]) {
    const { status, body: result } = await admin("POST", "/admin/api/bakes/loaves", { cookie, body });
    assert.equal(status, 400, JSON.stringify(body));
    assert.ok(result.error);
  }
});

test("each batch's steps are saved by order day, loaf (any case) and batch", async () => {
  const cookie = await signIn();
  const saved = await admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes: [
    { loaf: "Cong La", batch: 0, field: "autolyse", value: true },
    { loaf: "cong la", batch: 0, field: "ferment", value: "07:30" },
    { loaf: "Cong La", batch: 0, field: "folds", value: 3 },
    { loaf: "Cong La", batch: 1, field: "bulk2", value: 1.5 }
  ] } });
  assert.equal(saved.status, 200);
  const { progress } = (await admin("GET", "/admin/api/bakes", { cookie })).body;
  const first = progress.find(p => p.batch === 0);
  assert.deepEqual(first, { date: DAY, loaf: "cong la", batch: 0, autolyse: true, ferment: "07:30", folds: 3, bulk1: false, shape: 0, bulk2: 0, proof: false, bake: 0 });
  assert.equal(progress.find(p => p.batch === 1).bulk2, 1.5);
});

test("steps only take sensible values", async () => {
  const cookie = await signIn();
  for (const change of [
    { loaf: "Cong La", batch: 0, field: "ferment", value: "7.30am" },
    { loaf: "Cong La", batch: 0, field: "folds", value: -1 },
    { loaf: "Cong La", batch: 0, field: "bulk2", value: 1.25 },
    { loaf: "Cong La", batch: 0, field: "price_cents", value: 1 }
  ]) {
    const { status } = await admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes: [change] } });
    assert.equal(status, 400, JSON.stringify(change));
  }
});

test("each order day's loaf counts are kept, merged by loaf", async () => {
  const cookie = await signIn();
  await admin("POST", "/admin/api/bakes/counts", { cookie, body: { date: DAY, counts: [{ name: "House White", quantity: 3 }, { name: "house white", quantity: 2 }, { name: "Cong La", quantity: 6 }] } });
  let { counts } = (await admin("GET", "/admin/api/bakes", { cookie })).body;
  assert.deepEqual(counts.map(c => [c.loaf, c.quantity]).sort(), [["cong la", 6], ["house white", 5]]);
  await admin("POST", "/admin/api/bakes/counts", { cookie, body: { date: DAY, counts: [{ name: "Cong La", quantity: 4 }] } });
  ({ counts } = (await admin("GET", "/admin/api/bakes", { cookie })).body);
  assert.deepEqual(counts.map(c => [c.loaf, c.quantity]), [["cong la", 4]]);
});

test("the admin page has a Bakes tab", () => {
  assert.match(ADMIN_PAGE, /id="tab-bakes"/);
  assert.match(ADMIN_PAGE, /id="bakes-view"/);
});

test("loaves added by hand can be renamed, and keep their progress", async () => {
  const cookie = await signIn();
  const { body } = await admin("POST", "/admin/api/bakes/loaves", { cookie, body: { date: DAY, name: "Extra", quantity: 2 } });
  await admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes: [{ loaf: "Extra", batch: 0, field: "autolyse", value: true }] } });
  const renamed = await admin("POST", `/admin/api/bakes/loaves/${body.extra.id}/rename`, { cookie, body: { name: " Miso  Sesame " } });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.extra.name, "Miso Sesame");
  const list = (await admin("GET", "/admin/api/bakes", { cookie })).body;
  assert.deepEqual(list.extras.map(e => e.name), ["Miso Sesame"]);
  assert.deepEqual(list.progress.map(p => [p.loaf, p.autolyse]), [["miso sesame", true]]);
});

test("renaming needs a name, and leaves progress alone when the old name is still used", async () => {
  const cookie = await signIn();
  const one = (await admin("POST", "/admin/api/bakes/loaves", { cookie, body: { date: DAY, name: "Extra", quantity: 1 } })).body.extra;
  await admin("POST", "/admin/api/bakes/loaves", { cookie, body: { date: DAY, name: "Extra", quantity: 1 } });
  await admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes: [{ loaf: "Extra", batch: 0, field: "shape", value: true }] } });
  assert.equal((await admin("POST", `/admin/api/bakes/loaves/${one.id}/rename`, { cookie, body: { name: "  " } })).status, 400);
  assert.equal((await admin("POST", "/admin/api/bakes/loaves/99999/rename", { cookie, body: { name: "Pesto" } })).status, 400);
  await admin("POST", `/admin/api/bakes/loaves/${one.id}/rename`, { cookie, body: { name: "Pesto" } });
  const list = (await admin("GET", "/admin/api/bakes", { cookie })).body;
  assert.deepEqual(list.extras.map(e => e.name).sort(), ["Extra", "Pesto"]);
  assert.deepEqual(list.progress.map(p => p.loaf), ["extra"]);
});

test("a tracker made before Final proof gets the new column, keeping its ticks", async () => {
  await env.DB.prepare(`CREATE TABLE bake_progress (
    order_date TEXT NOT NULL, loaf TEXT NOT NULL, batch INTEGER NOT NULL,
    autolyse INTEGER NOT NULL DEFAULT 0, ferment TEXT NOT NULL DEFAULT '', folds INTEGER NOT NULL DEFAULT 0,
    bulk1 INTEGER NOT NULL DEFAULT 0, shape INTEGER NOT NULL DEFAULT 0, bulk2 REAL NOT NULL DEFAULT 0,
    bake INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL, PRIMARY KEY (order_date, loaf, batch))`).run();
  await env.DB.prepare("INSERT INTO bake_progress (order_date, loaf, batch, shape, updated_at) VALUES (?1, 'cong la', 0, 1, 'x')").bind(DAY).run();
  const cookie = await signIn();
  const saved = await admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes: [{ loaf: "Cong La", batch: 0, field: "proof", value: true }] } });
  assert.equal(saved.status, 200);
  const [row] = (await admin("GET", "/admin/api/bakes", { cookie })).body.progress;
  assert.equal(row.shape, 3, "a batch tick from before means both loaves");
  assert.equal(row.proof, true);
  assert.equal(row.bake, 0);
});

test("Shape and Bake are ticked loaf by loaf", async () => {
  const cookie = await signIn();
  const save = changes => admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes } });
  assert.equal((await save([{ loaf: "Cong La", batch: 0, field: "shape", value: 2 }, { loaf: "Cong La", batch: 0, field: "bake", value: 1 }])).status, 200);
  let [row] = (await admin("GET", "/admin/api/bakes", { cookie })).body.progress;
  assert.equal(row.shape, 2, "only the second loaf is shaped");
  assert.equal(row.bake, 1, "only the first loaf is baked");
  await save([{ loaf: "Cong La", batch: 0, field: "bake", value: true }]);
  [row] = (await admin("GET", "/admin/api/bakes", { cookie })).body.progress;
  assert.equal(row.bake, 3, "a page from before ticks the whole batch");
  assert.equal((await save([{ loaf: "Cong La", batch: 0, field: "bake", value: 4 }])).status, 400);
});

test("ferment start keeps its date, and older time-only ones still save", async () => {
  const cookie = await signIn();
  const save = value => admin("POST", "/admin/api/bakes/progress", { cookie, body: { date: DAY, changes: [{ loaf: "Cong La", batch: 0, field: "ferment", value }] } });
  assert.equal((await save("2027-01-07T07:45")).status, 200);
  let [row] = (await admin("GET", "/admin/api/bakes", { cookie })).body.progress;
  assert.equal(row.ferment, "2027-01-07T07:45");
  assert.equal((await save("08:00")).status, 200);
  assert.equal((await save("2027-13-40T07:45")).status, 400);
  assert.equal((await save("tomorrow 7am")).status, 400);
});
