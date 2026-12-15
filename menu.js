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

import { PRODUCTS as STARTING_MENU, RETIRED_PRODUCTS } from "./macros.js";

// Live binding: modules that import PRODUCTS see the menu setMenu() last set.
export let PRODUCTS = STARTING_MENU;

// Names of loaves taken off the menu, so old orders keep their names.
let removedNames = {};

export function setMenu(products, namesOfRemoved = {}) {
  PRODUCTS = Object.freeze({ ...products });
  removedNames = { ...namesOfRemoved };
}

// A loaf's name from its id, including loaves no longer on the menu.
export function productName(productId) {
  if (Object.hasOwn(PRODUCTS, productId)) return PRODUCTS[productId].name;
  if (Object.hasOwn(removedNames, productId)) return removedNames[productId];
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

export function isLimited(product) {
  return Boolean(product.limited || product.seasonal);
}
