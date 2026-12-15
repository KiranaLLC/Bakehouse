/*
==================================================
MENU (both workers)

The loaves on the order page, changed from the
admin page's Menu tab:

  menu_items   one row per loaf, in menu order;
               removed = 1 takes it off the menu
               (kept so old orders keep its name,
               and so it can be put back)
  menu_photos  photos uploaded on the Menu tab
               (base64), served by the checkout
               worker at /api/menu/photo/<id>
  menu_state   one row once the menu has been
               copied in from PRODUCTS (macros.js)

The tables make themselves the first time they're
needed, starting from PRODUCTS, so nothing has to
be run by hand. Without a database the starting
menu in macros.js is used.

A loaf's image is either a path on the website
("./img/menu/pesto.jpg") or "photo:<id>" for an
uploaded photo.
==================================================
*/

import { PRODUCTS as STARTING_MENU } from "../../macros.js";
import { PRODUCTS, setMenu } from "../../menu.js";

export class MenuError extends Error {}

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 1_500_000;

const LIMITS = { name: 60, description: 240, ingredient: 60, ingredients: 25, label: 24 };
const ID = /^[a-z0-9_]{1,60}$/;
const ready = new WeakSet();

// How long a worker keeps the menu it last read before reading it again.
const MENU_MAX_AGE_MS = 10_000;
let loadedAt = 0;
let loadedFrom = null;

async function ensureTables(env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    ingredients TEXT NOT NULL DEFAULT '[]',
    price_cents INTEGER NOT NULL,
    max_quantity INTEGER NOT NULL DEFAULT 6,
    vegan INTEGER NOT NULL DEFAULT 0,
    limited INTEGER NOT NULL DEFAULT 0,
    limited_label TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    image_center INTEGER NOT NULL DEFAULT 50,
    sort_order INTEGER NOT NULL,
    removed INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS menu_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content_type TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS menu_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    seeded_at TEXT NOT NULL
  )`).run();

  // First time: copy in the menu from macros.js, in the same order.
  const now = new Date().toISOString();
  const created = await env.DB.prepare("INSERT OR IGNORE INTO menu_state (id, seeded_at) VALUES (1, ?1)").bind(now).run();
  if (created.meta?.changes) {
    let order = 0;
    for (const [id, product] of Object.entries(STARTING_MENU)) {
      order += 10;
      await env.DB.prepare(`INSERT OR IGNORE INTO menu_items
        (id, name, description, ingredients, price_cents, max_quantity, vegan, limited, limited_label, image, image_center, sort_order, removed, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, ?13)`).bind(
        id,
        product.name,
        product.description || "",
        JSON.stringify(product.ingredients || []),
        product.price,
        product.maxQuantity || 6,
        product.vegan ? 1 : 0,
        product.seasonal || product.limited ? 1 : 0,
        product.seasonal ? "Holiday Special" : product.limitedLabel || "",
        product.image || "",
        product.imageCenter ?? 50,
        order,
        now
      ).run();
    }
  }
  ready.add(env.DB);
}

function fromRow(row) {
  let ingredients = [];
  try { ingredients = JSON.parse(row.ingredients); } catch { /* keep [] */ }
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    ingredients: Array.isArray(ingredients) ? ingredients : [],
    price: Number(row.price_cents),
    maxQuantity: Number(row.max_quantity),
    vegan: Boolean(row.vegan),
    limited: Boolean(row.limited),
    limitedLabel: row.limited_label || "",
    image: row.image || "",
    imageCenter: Number(row.image_center),
    removed: Boolean(row.removed)
  };
}

// Every loaf, menu order first, then removed ones.
export async function listMenu(env) {
  if (!env.DB) throw new MenuError("The menu needs the pickup database. See README, \"Pickup drops\".");
  await ensureTables(env);
  const { results } = await env.DB.prepare("SELECT * FROM menu_items ORDER BY removed, sort_order, name").all();
  return results.map(fromRow);
}

function toProduct(item) {
  const { id, removed, ...product } = item;
  return product;
}

/*
  Reads the menu into the shared PRODUCTS (menu.js),
  at most every few seconds unless fresh is asked
  for. If it can't be read, the last menu stays.
*/
export async function refreshMenu(env, { fresh = false } = {}) {
  if (!env.DB) return;
  if (!fresh && loadedFrom === env.DB && Date.now() - loadedAt < MENU_MAX_AGE_MS) return;
  try {
    const items = await listMenu(env);
    const products = {};
    const removedNames = {};
    for (const item of items) {
      if (item.removed) removedNames[item.id] = item.name;
      else products[item.id] = toProduct(item);
    }
    setMenu(products, removedNames);
    loadedAt = Date.now();
    loadedFrom = env.DB;
  } catch (error) {
    console.error("Couldn't read the menu; keeping the last one", error);
  }
}

// The menu for the order page, with uploaded photos' full addresses.
export async function publicMenu(env, origin) {
  await refreshMenu(env, { fresh: true });
  return {
    items: Object.entries(PRODUCTS).map(([id, product]) => ({ id, ...product, image: imageUrl(product.image, `${origin}/api/menu/photo/`) }))
  };
}

export function imageUrl(image, photoBase, siteBase = "") {
  const photo = /^photo:(\d+)$/.exec(image || "");
  if (photo) return photoBase + photo[1];
  if (image && siteBase && image.startsWith("./")) return siteBase + image.slice(1);
  return image || "";
}

/*
==================================================
CHANGING THE MENU (admin page)
==================================================
*/

function text(value, max, what, { required = false } = {}) {
  const clean = String(value ?? "").replace(/\s+/g, " ").trim();
  if (required && !clean) throw new MenuError(`Please add ${what}.`);
  if (clean.length > max) throw new MenuError(`Please keep ${what} to ${max} characters.`);
  return clean;
}

function cleanItem(input = {}) {
  const name = text(input.name, LIMITS.name, "a name", { required: true });
  const description = text(input.description, LIMITS.description, "the description");

  const rawIngredients = Array.isArray(input.ingredients) ? input.ingredients : String(input.ingredients ?? "").split(",");
  const ingredients = rawIngredients.map(value => text(value, LIMITS.ingredient, "each ingredient")).filter(Boolean);
  if (ingredients.length > LIMITS.ingredients) throw new MenuError(`Please list at most ${LIMITS.ingredients} ingredients.`);

  const price = Number(input.price);
  if (!Number.isInteger(price) || price < 100 || price > 20000) throw new MenuError("Please set a price from $1 to $200.");

  const maxQuantity = input.maxQuantity === undefined || input.maxQuantity === "" ? 6 : Number(input.maxQuantity);
  if (!Number.isInteger(maxQuantity) || maxQuantity < 1 || maxQuantity > 20) throw new MenuError("Most per order should be a whole number from 1 to 20.");

  const imageCenter = input.imageCenter === undefined || input.imageCenter === "" ? 50 : Number(input.imageCenter);
  if (!Number.isFinite(imageCenter) || imageCenter < 0 || imageCenter > 100) throw new MenuError("Please set the photo position from 0 to 100.");

  const image = String(input.image ?? "").trim();
  if (image && !/^photo:\d+$/.test(image) && !/^\.\/img\/menu\/[\w.-]+\.(jpe?g|png|webp)$/i.test(image)) {
    throw new MenuError("Please upload the photo again.");
  }

  const limited = Boolean(input.limited);
  const limitedLabel = limited ? text(input.limitedLabel, LIMITS.label, "the ribbon text") : "";

  return { name, description, ingredients, price, maxQuantity, vegan: Boolean(input.vegan), limited, limitedLabel, image, imageCenter: Math.round(imageCenter) };
}

function newId(name, taken) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 50) || "loaf";
  // An id of only digits would jump to the front of the menu's order.
  const start = /^\d+$/.test(base) ? `loaf_${base}` : base;
  let id = start;
  for (let n = 2; taken.has(id); n++) id = `${start}_${n}`;
  return id;
}

async function getItem(env, id) {
  const row = await env.DB.prepare("SELECT * FROM menu_items WHERE id = ?1").bind(id).first();
  if (!row) throw new MenuError("That loaf isn't on the menu any more. Refresh the page.");
  return fromRow(row);
}

export async function createMenuItem(env, input) {
  const item = cleanItem(input);
  const existing = await listMenu(env);
  const id = newId(item.name, new Set(existing.map(({ id }) => id)));
  // New loaves go to the end of the menu.
  const last = await env.DB.prepare("SELECT MAX(sort_order) AS last FROM menu_items").first();
  await env.DB.prepare(`INSERT INTO menu_items
    (id, name, description, ingredients, price_cents, max_quantity, vegan, limited, limited_label, image, image_center, sort_order, removed, updated_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, ?13)`).bind(
    id, item.name, item.description, JSON.stringify(item.ingredients), item.price, item.maxQuantity,
    item.vegan ? 1 : 0, item.limited ? 1 : 0, item.limitedLabel, item.image, item.imageCenter,
    (Number(last?.last) || 0) + 10, new Date().toISOString()
  ).run();
  await refreshMenu(env, { fresh: true });
  return getItem(env, id);
}

export async function updateMenuItem(env, id, input) {
  if (!ID.test(id)) throw new MenuError("That loaf isn't on the menu any more. Refresh the page.");
  await ensureTables(env);
  await getItem(env, id);
  const item = cleanItem(input);
  await env.DB.prepare(`UPDATE menu_items SET name = ?2, description = ?3, ingredients = ?4, price_cents = ?5, max_quantity = ?6,
    vegan = ?7, limited = ?8, limited_label = ?9, image = ?10, image_center = ?11, updated_at = ?12 WHERE id = ?1`).bind(
    id, item.name, item.description, JSON.stringify(item.ingredients), item.price, item.maxQuantity,
    item.vegan ? 1 : 0, item.limited ? 1 : 0, item.limitedLabel, item.image, item.imageCenter, new Date().toISOString()
  ).run();
  await refreshMenu(env, { fresh: true });
  return getItem(env, id);
}

// Takes a loaf off the menu (removed: true) or puts it back at the end.
export async function setMenuItemRemoved(env, id, removed) {
  if (!ID.test(id)) throw new MenuError("That loaf isn't on the menu any more. Refresh the page.");
  await ensureTables(env);
  await getItem(env, id);
  if (removed) {
    await env.DB.prepare("UPDATE menu_items SET removed = 1, updated_at = ?2 WHERE id = ?1").bind(id, new Date().toISOString()).run();
  } else {
    const last = await env.DB.prepare("SELECT MAX(sort_order) AS last FROM menu_items WHERE removed = 0").first();
    await env.DB.prepare("UPDATE menu_items SET removed = 0, sort_order = ?2, updated_at = ?3 WHERE id = ?1")
      .bind(id, (Number(last?.last) || 0) + 10, new Date().toISOString()).run();
  }
  await refreshMenu(env, { fresh: true });
  return getItem(env, id);
}

// ids: the loaves on the menu, in their new order.
export async function reorderMenu(env, ids) {
  if (!Array.isArray(ids) || ids.length > 200 || ids.some(id => typeof id !== "string" || !ID.test(id))) {
    throw new MenuError("Couldn't change the order. Refresh the page and try again.");
  }
  await ensureTables(env);
  const now = new Date().toISOString();
  for (const [index, id] of ids.entries()) {
    await env.DB.prepare("UPDATE menu_items SET sort_order = ?2, updated_at = ?3 WHERE id = ?1").bind(id, (index + 1) * 10, now).run();
  }
  await refreshMenu(env, { fresh: true });
  return listMenu(env);
}

/*
==================================================
PHOTOS
==================================================
*/

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// Checks the file really is the picture type it says it is.
function looksLike(type, bytes) {
  if (type === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (type === "image/webp") return String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" && String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP";
  return false;
}

// Saves an uploaded photo; returns its image value ("photo:<id>").
export async function saveMenuPhoto(env, contentType, buffer) {
  if (!env.DB) throw new MenuError("The menu needs the pickup database. See README, \"Pickup drops\".");
  const type = String(contentType || "").split(";")[0].trim().toLowerCase();
  const bytes = new Uint8Array(buffer);
  if (!PHOTO_TYPES.includes(type) || !looksLike(type, bytes)) throw new MenuError("Please choose a JPG, PNG or WebP photo.");
  if (bytes.length > MAX_PHOTO_BYTES) throw new MenuError("That photo is too big. Please choose a smaller one.");
  await ensureTables(env);
  const result = await env.DB.prepare("INSERT INTO menu_photos (content_type, data, created_at) VALUES (?1, ?2, ?3) RETURNING id")
    .bind(type, toBase64(bytes), new Date().toISOString()).first();
  return `photo:${result.id}`;
}

// An uploaded photo as a response, or null if there's no such photo.
export async function menuPhotoResponse(env, id, headers = {}) {
  if (!env.DB || !/^\d{1,9}$/.test(String(id))) return null;
  await ensureTables(env);
  const row = await env.DB.prepare("SELECT content_type, data FROM menu_photos WHERE id = ?1").bind(Number(id)).first();
  if (!row) return null;
  return new Response(fromBase64(row.data), {
    headers: {
      ...headers,
      "Content-Type": row.content_type,
      // A photo never changes: a new upload gets a new id.
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
