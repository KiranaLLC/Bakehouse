/*
==================================================
THE MENU, AS IT IS RIGHT NOW

Shared by the order page and both workers.

PRODUCTS in macros.js is the starting menu. Once
the admin page's Menu tab has been opened, the
menu lives in the database and is changed there:
the workers load it with setMenu() (see
worker/src/menu.js), and the order page loads it
from the checkout worker's /api/menu.

Until then, or if the menu can't be loaded, the
starting menu in macros.js is used.

Each loaf:
  { name, description, price (cents), image,
    imageCenter, ingredients: [..], maxQuantity,
    vegan, limited, limitedLabel }
==================================================
*/

import { PAST_FLAVOURS as STARTING_PAST, PRODUCTS as STARTING_MENU, RETIRED_PRODUCTS } from "./macros.js";

// Live binding: modules that import PRODUCTS see the menu setMenu() last set.
export let PRODUCTS = STARTING_MENU;

// Loaves off the menu, newest first: [{ id, name, description, image, imageCenter }].
// Shown as "Past flavours"; old orders keep these names.
export let PAST_FLAVOURS = STARTING_PAST;

export function setMenu(products, past = PAST_FLAVOURS) {
  PRODUCTS = Object.freeze({ ...products });
  PAST_FLAVOURS = Object.freeze([...past]);
}

// A loaf's name from its id, including loaves no longer on the menu.
export function productName(productId) {
  if (Object.hasOwn(PRODUCTS, productId)) return PRODUCTS[productId].name;
  const past = PAST_FLAVOURS.find(flavour => flavour.id === productId);
  if (past) return past.name;
  if (Object.hasOwn(STARTING_MENU, productId)) return STARTING_MENU[productId].name;
  if (Object.hasOwn(RETIRED_PRODUCTS, productId)) return RETIRED_PRODUCTS[productId];
  return productId;
}

// The words on a loaf's "limited time" ribbon: [big word, the rest].
export function ribbonWords(product) {
  const label = String(product.limitedLabel || (product.seasonal ? "Holiday Special" : "Limited Time")).trim();
  const [first, ...rest] = label.split(/\s+/);
  return [first, rest.join(" ")];
}

/*
  How a loaf's photo sits in its 4:5 card: { x, y } is
  the object-position (%) and zoom how far it's zoomed
  in (100 = just fills the card, the smallest). Older loaves only
  have imageCenter: how far down the photo the loaf's
  middle is.
*/
export function photoFraming(product) {
  const y = Number.isFinite(product.imageY)
    ? product.imageY
    : Math.round(Math.min(Math.max((Number(product.imageCenter ?? 50) / 100 - 1 / 3) * 3, 0), 1) * 100);
  return {
    x: Number.isFinite(product.imageX) ? product.imageX : 50,
    y,
    // Never below 100%: the photo always fills its card.
    zoom: Number.isFinite(product.imageZoom) ? Math.max(100, product.imageZoom) : 100
  };
}

// Applies photoFraming to an <img> (inside a box that hides what spills over).
export function frameImage(img, product) {
  const { x, y, zoom } = photoFraming(product);
  img.style.objectPosition = `${x}% ${y}%`;
  img.style.transformOrigin = `${x}% ${y}%`;
  img.style.transform = zoom === 100 ? "" : `scale(${zoom / 100})`;
}

export function isLimited(product) {
  return Boolean(product.limited || product.seasonal);
}
