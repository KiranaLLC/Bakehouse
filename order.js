/*
==================================================
KIRANA BAKEHOUSE
DELIVERY ORDERING SYSTEM
==================================================
*/

import { API, BASE_INGREDIENTS, DELIVERY, DELIVERY_SERVICE, GIFT_CARDS, SERVICE_FEE, TIP } from "./macros.js";
import { PRODUCTS, frameImage, isLimited, ribbonWords, setMenu } from "./menu.js";
import { renderPastFlavours } from "./past-flavours.js";
import { attachAddressSuggestions } from "./address-suggest.js";
import {
  calculateDeliveryFee,
  calculateDiscount,
  calculateServiceFee,
  planGiftCard,
  calculateSubtotal,
  describeDeliveryDays,
  formatMoney,
  getDeliveryDates
} from "./delivery-rules.js";
import { formatCountdown, formatMoment, formatPickupWindow } from "./pickup-rules.js";

const STORAGE_KEY = "kirana-delivery-order";
// The Stripe payment this browser last started, so going back to change the
// order releases the loaves it was holding.
const PENDING_SESSION_KEY = "kirana-pending-session";
const LAST_ORDER_KEY = "kirana-last-order";
const REMEMBER_DAYS = 90;
const ADDRESS_CHECK_DELAY_MS = 800;

const form = document.getElementById("order-form");
const fields = {
  name: document.getElementById("customer-name"),
  phone: document.getElementById("customer-phone"),
  line1: document.getElementById("address-line1"),
  line2: document.getElementById("address-line2"),
  city: document.getElementById("address-city"),
  postalCode: document.getElementById("address-zip"),
  notes: document.getElementById("delivery-notes"),
  pickupNotes: document.getElementById("pickup-notes"),
  deliveryDate: document.getElementById("delivery-date")
};
const ADDRESS_FIELDS = ["line1", "city", "postalCode"];


/*
==================================================
STATE
==================================================
*/

// { productId: quantity }, filled once the menu has loaded (see INITIALIZE).
const cart = {};

/*
  The result of the last delivery-area check:
  { key, status: "checking" | "valid" | "invalid" | "error", zone, message }
*/
let addressCheck = null;
let addressCheckTimer;

/*
  The tip: a percentage of the subtotal, or a
  custom amount in cents when the customer picks
  "Other".
*/
const tip = { percent: 0, customCents: null };

// The applied discount code, e.g. { code: "BREADUCATION", percent: 20 }.
let discount = null;

// The applied gift card, e.g. { code: "KIRANA-7QKM-X2PD", balanceCents: 5000 }.
let giftCard = null;

// Gift cards being bought:
// [{ amountCents, quantity, recipientName, recipientEmail, message, fromName }]
const giftCart = [];

/*
  Loaves still available per delivery date, from
  the worker: { "YYYY-MM-DD": remaining }. null
  until loaded (or if it couldn't be loaded; the
  worker still enforces the limit at checkout).
*/
let capacity = null;


/*
==================================================
RENDER PRODUCTS
==================================================
*/

/*
  The menu as changed on the admin page, from the
  worker. If it's slow or can't be reached, the
  starting menu in macros.js is shown instead (the
  worker still checks every price at checkout).
*/
const MENU_WAIT_MS = 4000;

async function loadMenu() {
  if (!API.isConfigured) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MENU_WAIT_MS);
  try {
    const response = await fetch(`${API.origin}${API.menu}`, { signal: controller.signal });
    if (!response.ok) return;
    const { items, past } = await response.json();
    if (!Array.isArray(items) || items.length === 0) return;
    const products = {};
    items.forEach(({ id, ...product }) => {
      if (typeof id === "string" && typeof product.name === "string" && Number.isInteger(product.price)) products[id] = product;
    });
    const pastFlavours = Array.isArray(past) ? past.filter(flavour => typeof flavour?.name === "string") : undefined;
    if (Object.keys(products).length) setMenu(products, pastFlavours);
  } catch {
    // Keep the starting menu.
  } finally {
    clearTimeout(timer);
  }
}

// Text typed on the admin page, made safe to put in the page.
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function renderProducts() {

  const grid =
    document.getElementById("product-grid");

  grid.innerHTML = "";

  Object.entries(PRODUCTS).forEach(
    ([id, product]) => {

      const card =
        document.createElement("article");

      card.className =
        "product-card";

      const name = escapeHtml(product.name);
      const [ribbonBig, ribbonSmall] = ribbonWords(product).map(escapeHtml);

      card.innerHTML = `

        ${product.vegan ? `<span class="vegan-label">Vegan</span>` : ""}

        ${isLimited(product) ? `<span class="seasonal-label"><span class="big">${ribbonBig}</span>${ribbonSmall ? `<span class="small">${ribbonSmall}</span>` : ""}</span>` : ""}

        ${product.image ? `
        <div class="product-photo">
        <img
          src="${escapeHtml(product.image)}"
          alt="${name}"
          class="product-image"
          loading="lazy"
        />
        </div>` : `
        <div class="product-image product-tile" aria-hidden="true">${name}</div>`}

        <div class="product-info">

          <h2 class="product-name">
            ${name}
          </h2>

          <p class="product-description">
            ${escapeHtml(product.description)}
          </p>

          <button
            type="button"
            class="ingredients-toggle"
            data-action="ingredients"
            data-product="${id}"
            aria-expanded="false"
            aria-controls="ingredients-${id}"
          >
            Ingredients
          </button>

          <p
            id="ingredients-${id}"
            class="ingredients"
          >
            ${escapeHtml([...BASE_INGREDIENTS, ...(product.ingredients || [])].join(", "))}
          </p>

          <div class="product-price">
            ${formatMoney(product.price)}
          </div>

          <div class="quantity-row">

            <button
              type="button"
              data-action="minus"
              data-product="${id}"
              aria-label="Remove one ${name}"
            >
              −
            </button>

            <span
              id="quantity-${id}"
              class="quantity"
              aria-live="polite"
            >
              0
            </span>

            <button
              type="button"
              data-action="plus"
              data-product="${id}"
              aria-label="Add one ${name}"
            >
              +
            </button>

          </div>

        </div>

      `;

      const photo = card.querySelector("img.product-image");
      if (photo) frameImage(photo, product);

      grid.appendChild(card);

    }
  );

  grid.addEventListener(
    "click",
    handleProductClick
  );

}


/*
==================================================
PRODUCT BUTTONS
==================================================
*/

function handleProductClick(event) {

  const button =
    event.target.closest("button");

  if (!button) return;

  const productId =
    button.dataset.product;

  const product =
    PRODUCTS[productId];

  if (!product) return;

  if (button.dataset.action === "ingredients") {
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(open));
    document.getElementById(`ingredients-${productId}`).classList.toggle("open", open);
    return;
  }

  if (button.dataset.action === "plus" && cart[productId] < product.maxQuantity) {
    const limit = getDayLimit();
    if (limit !== null && getLoafCount() >= limit) {
      showMenuLimit(limit);
      return;
    }
    cart[productId]++;
  }

  if (button.dataset.action === "minus" && cart[productId] > 0) {
    cart[productId]--;
  }

  hideError();
  updateCart();
  saveOrder();

}


/*
==================================================
UPDATE CART
==================================================
*/

function getCartItems() {
  return Object.entries(cart)
    .filter(([, quantity]) => quantity > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));
}

function updateCart() {

  const cartElement =
    document.getElementById("cart-items");

  const items =
    getCartItems();

  cartElement.innerHTML = "";

  items.forEach(({ productId, quantity }) => {

    const product =
      PRODUCTS[productId];

    const item =
      document.createElement("div");

    item.className =
      "cart-item";

    item.innerHTML = `

      <span>
        ${escapeHtml(product.name)} × ${quantity}
      </span>

      <span>
        ${formatMoney(product.price * quantity)}
      </span>

    `;

    cartElement.appendChild(item);

  });

  giftCart.forEach((line, index) => {
    const item = document.createElement("div");
    item.className = "cart-item";
    const label = document.createElement("span");
    label.textContent = `Gift card ${formatMoney(line.amountCents)}${line.recipientName ? ` for ${line.recipientName}` : ""} × ${line.quantity}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "cart-remove";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${label.textContent}`);
    remove.addEventListener("click", () => {
      giftCart.splice(index, 1);
      updateCart();
      saveOrder();
    });
    label.append(" ", remove);
    const price = document.createElement("span");
    price.textContent = formatMoney(line.amountCents * line.quantity);
    item.append(label, price);
    cartElement.appendChild(item);
  });

  if (items.length === 0 && giftCart.length === 0) {

    cartElement.innerHTML = `

      <p class="empty-cart">
        Your cart is empty.
      </p>

    `;

  }

  Object.entries(PRODUCTS).forEach(([productId, product]) => {
    const quantityElement = document.getElementById(`quantity-${productId}`);
    if (!quantityElement) return;

    quantityElement.textContent = cart[productId];

    const row = quantityElement.parentElement;
    row.querySelector('[data-action="minus"]').disabled = cart[productId] === 0;
    row.querySelector('[data-action="plus"]').disabled = cart[productId] >= product.maxQuantity;
  });

  updateTotals();

  renderDateAvailability();

  syncDropPicker();

  const limit = getDayLimit();
  if (limit === null || getLoafCount() < limit) {
    document.getElementById("menu-limit").hidden = true;
  }

}


/*
==================================================
TOTALS
==================================================

The delivery fee depends on the address
(distance zone) and the subtotal (free over
a certain amount). The server recalculates
both before creating the Stripe checkout.
==================================================
*/

function updateTotals() {

  const subtotal =
    calculateSubtotal(getCartItems());

  const giftCardsCents =
    getGiftCartCents();

  document.querySelector(".order-summary").classList.toggle("gift-only", isGiftCardsOnly());

  document.getElementById("cart-giftcards-line").hidden =
    !giftCardsCents;

  document.getElementById("cart-giftcards").textContent =
    formatMoney(giftCardsCents);

  const feeElement =
    document.getElementById("cart-delivery-fee");

  let deliveryFee = 0;

  document.getElementById("cart-delivery-label").textContent =
    isPickup() ? "Pickup" : "Delivery";

  if (isGiftCardsOnly()) {

    // Nothing to deliver.
    feeElement.textContent = "–";

  } else if (isPickup()) {

    feeElement.textContent = "Free";

  } else if (addressCheck?.status === "valid") {

    deliveryFee =
      calculateDeliveryFee(addressCheck.zone, subtotal);

    feeElement.textContent =
      deliveryFee === 0 ? "Free" : formatMoney(deliveryFee);

  } else {

    feeElement.textContent =
      addressCheck?.status === "checking" ? "Checking…" : "Enter your address";

  }

  const tipCents =
    getTipCents(subtotal);

  document.getElementById("cart-subtotal").textContent =
    formatMoney(subtotal);

  document.getElementById("cart-tip").textContent =
    formatMoney(tipCents);

  const discountCents =
    discount ? calculateDiscount(discount.percent, subtotal, deliveryFee) : 0;

  document.getElementById("cart-discount-line").hidden =
    !discount;

  if (discount) {
    document.getElementById("cart-discount-label").textContent = `Discount (${discount.code}, ${discount.percent}% off)`;
    document.getElementById("cart-discount").textContent = `−${formatMoney(discountCents)}`;
  }

  // A gift card pays for loaves and delivery, then the tip; the fee is on
  // what's left. Worked out again on the server.
  const { giftCents, serviceFee } =
    planGiftCard(giftCard && !isGiftCardsOnly() ? giftCard.balanceCents : 0, { baseCents: subtotal + deliveryFee - discountCents, tipCents, giftCardsCents });

  document.getElementById("cart-gift-line").hidden =
    !giftCents;

  document.getElementById("cart-gift").textContent =
    `−${formatMoney(giftCents)}`;

  document.getElementById("cart-service-line").hidden =
    !serviceFee;

  document.getElementById("cart-service-label").textContent =
    SERVICE_FEE.label;

  document.getElementById("cart-service").textContent =
    formatMoney(serviceFee);

  document.getElementById("cart-total").textContent =
    formatMoney(subtotal + deliveryFee + tipCents - discountCents - giftCents + giftCardsCents + serviceFee);

}


/*
==================================================
DISCOUNT CODE

The worker checks the code (codes are kept
private there) and applies it again at checkout.
Discounts cover the loaves and delivery, not
the tip.
==================================================
*/

async function applyDiscountCode() {

  const input = document.getElementById("discount-code");
  const button = document.getElementById("discount-apply");
  const code = input.value.trim();

  if (!code) return;

  if (!API.isConfigured) {
    showDiscountStatus("error", "Discount codes aren't available yet.");
    return;
  }

  button.disabled = true;
  showDiscountStatus("", "Checking…");

  try {
    discount = await postJson(API.checkDiscount, { code });
    input.value = "";
    showAppliedDiscount();
    updateTotals();
    saveOrder();
  } catch (error) {
    showDiscountStatus("error", error.message);
  } finally {
    button.disabled = false;
  }

}

function showAppliedDiscount() {

  showDiscountStatus("applied", `✓ ${discount.code} applied: ${discount.percent}% off your loaves and delivery.`);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove";
  remove.addEventListener("click", removeDiscount);
  document.getElementById("discount-status").appendChild(remove);

  document.getElementById("discount-entry").hidden = true;

  // The code box is tucked away by default; show the applied code.
  document.getElementById("discount-details").open = true;

}

function removeDiscount() {
  discount = null;
  document.getElementById("discount-entry").hidden = false;
  showDiscountStatus("", "");
  updateTotals();
  saveOrder();
}

function showDiscountStatus(status, message) {
  const element = document.getElementById("discount-status");
  element.className = `discount-status ${status}`;
  element.textContent = message;
}


/*
==================================================
GIFT CARDS FOR SALE

The Gift Card item opens a pop-up: amount, how
many, and (optionally) who it's for. Added to the
cart, they're paid for with the loaves, or on
their own. The worker makes and emails the cards
once paid (worker/src/gift-orders.js).
==================================================
*/

const giftForm = {
  amountCents: GIFT_CARDS.amounts[0],
  other: false,
  quantity: 1
};

function getGiftCartCents() {
  return giftCart.reduce((sum, line) => sum + line.amountCents * line.quantity, 0);
}

// Gift cards in the cart, and no loaves.
function isGiftCardsOnly() {
  return giftCart.length > 0 && getCartItems().length === 0;
}

const wholeDollars = cents => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

function giftOtherCents() {
  const dollars = Number(document.getElementById("gift-other-input").value);
  return Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars) * 100 : 0;
}

function renderGiftProduct() {
  document.getElementById("gift-product-name").textContent = GIFT_CARDS.name;
  document.getElementById("gift-product-description").textContent = GIFT_CARDS.description;
  document.getElementById("gift-product-terms").textContent = GIFT_CARDS.terms;
  document.getElementById("gift-dialog-note").textContent = GIFT_CARDS.terms;
  document.getElementById("gift-product-price").textContent = `${wholeDollars(GIFT_CARDS.minCents)} – ${wholeDollars(GIFT_CARDS.maxCents)}`;
  const other = document.getElementById("gift-other-input");
  other.min = String(GIFT_CARDS.minCents / 100);
  other.max = String(GIFT_CARDS.maxCents / 100);
  other.placeholder = `${GIFT_CARDS.minCents / 100}–${GIFT_CARDS.maxCents / 100}`;
  document.getElementById("gift-message").maxLength = GIFT_CARDS.messageMaxLength;
  document.querySelectorAll("[data-gift-open]").forEach(button => button.addEventListener("click", openGiftDialog));
}

function renderGiftAmounts() {
  const group = document.getElementById("gift-amounts");
  const choose = (cents, other) => {
    giftForm.other = other;
    giftForm.amountCents = other ? giftOtherCents() : cents;
    renderGiftAmounts();
    updateGiftDialog();
    if (other) setTimeout(() => document.getElementById("gift-other-input").focus(), 0);
  };
  const buttons = GIFT_CARDS.amounts.map(cents => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = wholeDollars(cents);
    button.setAttribute("aria-pressed", String(!giftForm.other && giftForm.amountCents === cents));
    button.addEventListener("click", () => choose(cents, false));
    return button;
  });
  const other = document.createElement("button");
  other.type = "button";
  other.textContent = "Other";
  other.setAttribute("aria-pressed", String(giftForm.other));
  other.addEventListener("click", () => choose(0, true));
  group.replaceChildren(...buttons, other);
  document.getElementById("gift-other").hidden = !giftForm.other;
}

function updateGiftDialog() {
  const amount = giftForm.other ? giftOtherCents() : giftForm.amountCents;
  document.getElementById("gift-dialog-art-amount").textContent = amount ? wholeDollars(amount) : "";
  document.getElementById("gift-quantity").textContent = String(giftForm.quantity);
  document.getElementById("gift-minus").disabled = giftForm.quantity <= 1;
  document.getElementById("gift-plus").disabled = giftForm.quantity >= GIFT_CARDS.maxQuantity;
  document.getElementById("gift-add-total").textContent = formatMoney(amount * giftForm.quantity);
}

function openGiftDialog() {
  const dialog = document.getElementById("gift-dialog");
  giftForm.amountCents = GIFT_CARDS.amounts[0];
  giftForm.other = false;
  giftForm.quantity = 1;
  document.getElementById("gift-dialog-form").reset();
  document.getElementById("gift-send").open = false;
  document.getElementById("gift-dialog-error").hidden = true;
  renderGiftAmounts();
  updateGiftDialog();
  dialog.showModal();
}

function addGiftCardToCart(event) {
  event.preventDefault();
  const error = document.getElementById("gift-dialog-error");
  const amountCents = giftForm.other ? giftOtherCents() : giftForm.amountCents;
  const fail = (message, field) => {
    error.textContent = message;
    error.hidden = false;
    if (field) field.focus();
  };

  if (!amountCents || amountCents < GIFT_CARDS.minCents || amountCents > GIFT_CARDS.maxCents) {
    return fail(`Choose an amount from ${wholeDollars(GIFT_CARDS.minCents)} to ${wholeDollars(GIFT_CARDS.maxCents)}.`, document.getElementById("gift-other-input"));
  }
  const email = document.getElementById("gift-to-email");
  if (email.value.trim() && !email.checkValidity()) {
    return fail("That email address doesn't look right.", email);
  }
  if (giftCart.length >= 10) {
    return fail("That's as many gift cards as one order can take.");
  }

  giftCart.push({
    amountCents,
    quantity: giftForm.quantity,
    recipientName: document.getElementById("gift-to-name").value.trim(),
    recipientEmail: email.value.trim(),
    message: document.getElementById("gift-message").value.trim(),
    fromName: document.getElementById("gift-from").value.trim()
  });
  document.getElementById("gift-dialog").close();
  updateCart();
  saveOrder();
}

function setUpGiftDialog() {
  renderGiftProduct();
  const dialog = document.getElementById("gift-dialog");
  document.getElementById("gift-dialog-close").addEventListener("click", () => dialog.close());
  // A click on the dark backdrop closes it too.
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  document.getElementById("gift-minus").addEventListener("click", () => { giftForm.quantity = Math.max(1, giftForm.quantity - 1); updateGiftDialog(); });
  document.getElementById("gift-plus").addEventListener("click", () => { giftForm.quantity = Math.min(GIFT_CARDS.maxQuantity, giftForm.quantity + 1); updateGiftDialog(); });
  document.getElementById("gift-other-input").addEventListener("input", () => { giftForm.amountCents = giftOtherCents(); updateGiftDialog(); });
  document.getElementById("gift-dialog-form").addEventListener("submit", addGiftCardToCart);
}


/*
==================================================
GIFT CARD

The worker checks the code and what's left on it,
and takes it off again at checkout. What isn't
used stays on the card.
==================================================
*/

async function applyGiftCard() {

  const input = document.getElementById("gift-code");
  const button = document.getElementById("gift-apply");
  const code = input.value.trim();

  if (!code) return;

  if (!API.isConfigured) {
    showGiftStatus("error", "Gift cards aren't available yet.");
    return;
  }

  button.disabled = true;
  showGiftStatus("", "Checking…");

  try {
    giftCard = await postJson(API.checkGiftCard, { code });
    input.value = "";
    showAppliedGiftCard();
    updateTotals();
    saveOrder();
  } catch (error) {
    showGiftStatus("error", error.message);
  } finally {
    button.disabled = false;
  }

}

function showAppliedGiftCard() {

  showGiftStatus("applied", `✓ Gift card ${giftCard.code} applied (${formatMoney(giftCard.balanceCents)} on the card).`);

  const remove = document.createElement("button");
  remove.type = "button";
  remove.textContent = "Remove";
  remove.addEventListener("click", removeGiftCard);
  document.getElementById("gift-status").appendChild(remove);

  document.getElementById("gift-entry").hidden = true;
  document.getElementById("gift-details").open = true;

}

function removeGiftCard() {
  giftCard = null;
  document.getElementById("gift-entry").hidden = false;
  showGiftStatus("", "");
  updateTotals();
  saveOrder();
}

function showGiftStatus(status, message) {
  const element = document.getElementById("gift-status");
  element.className = `discount-status ${status}`;
  element.textContent = message;
}


/*
==================================================
TIP
==================================================
*/

function getTipCents(subtotal) {
  if (tip.customCents !== null) return tip.customCents;
  return Math.round(subtotal * tip.percent / 100);
}

function renderTipOptions() {

  const options =
    document.getElementById("tip-options");

  const labels = [
    ...TIP.presetPercents.map(percent => [String(percent), percent === 0 ? "No tip" : `${percent}%`]),
    ["custom", "Other"]
  ];

  labels.forEach(([value, label]) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "tip-option";
    option.dataset.tip = value;
    option.textContent = label;
    options.appendChild(option);
  });

  options.addEventListener("click", event => {
    const option = event.target.closest(".tip-option");
    if (!option) return;
    selectTip(option.dataset.tip);
    if (option.dataset.tip === "custom") document.getElementById("tip-amount").focus();
    saveOrder();
  });

  document.getElementById("tip-amount").addEventListener("input", event => {
    const dollars = Number(event.target.value);
    tip.customCents = Number.isFinite(dollars) && dollars > 0 ? Math.min(Math.round(dollars * 100), TIP.maxCents) : 0;
    updateTotals();
    saveOrder();
  });

}

function selectTip(value) {

  if (value === "custom") {
    tip.customCents = tip.customCents ?? 0;
  } else {
    tip.percent = Number(value);
    tip.customCents = null;
  }

  document.querySelectorAll(".tip-option").forEach(option => {
    option.setAttribute("aria-pressed", String(option.dataset.tip === value));
  });

  document.getElementById("tip-custom").hidden =
    value !== "custom";

  updateTotals();

}


/*
==================================================
DELIVERY ADDRESS CHECK
==================================================
*/

function getAddress() {
  return {
    line1: fields.line1.value.trim(),
    line2: fields.line2.value.trim(),
    city: fields.city.value.trim(),
    postalCode: fields.postalCode.value.trim()
  };
}

function addressKey({ line1, city, postalCode }) {
  return [line1, city, postalCode].join("|").toLowerCase();
}

function isAddressComplete({ line1, city, postalCode }) {
  return Boolean(line1 && city && /^\d{5}(-\d{4})?$/.test(postalCode));
}

function scheduleAddressCheck() {

  clearTimeout(addressCheckTimer);

  const address = getAddress();

  if (addressCheck && addressCheck.key !== addressKey(address)) {
    addressCheck = null;
    showAddressStatus("", "");
    updateTotals();
  }

  if (isAddressComplete(address)) {
    addressCheckTimer = setTimeout(checkAddress, ADDRESS_CHECK_DELAY_MS);
  }

}

/*
  Resolves to the check result for the address
  currently in the form. Re-uses the last result
  if the address hasn't changed.
*/
async function checkAddress() {

  clearTimeout(addressCheckTimer);

  const address = getAddress();
  const key = addressKey(address);

  if (addressCheck?.key === key && addressCheck.status !== "error") {
    return addressCheck.promise;
  }

  const check = { key, status: "checking" };
  addressCheck = check;
  showAddressStatus("checking", "Checking your address…");
  updateTotals();

  check.promise = (async () => {

    try {

      const data =
        await postJson(API.checkDelivery, { address });

      if (data.deliverable) {
        check.status = "valid";
        check.zone = { feeCents: data.feeCents, freeOverCents: data.freeOverCents };
        check.message = data.freeOverCents > 0
          ? `We deliver to you! About ${data.distanceMiles} miles away — delivery is free on orders over ${formatMoney(data.freeOverCents)}.`
          : `We deliver to you! About ${data.distanceMiles} miles away — delivery is free.`;
      } else {
        check.status = "invalid";
        check.message = `Sorry, this address is about ${data.distanceMiles} miles away, outside our ${DELIVERY_SERVICE.maxMiles}-mile delivery area.`;
      }

    } catch (error) {

      check.status = "error";
      check.message = error.message;

    }

    // Ignore the result if the address was edited while we were checking.
    if (addressCheck === check) {
      showAddressStatus(check.status, check.message);
      updateTotals();
    }

    return check;

  })();

  return check.promise;

}

function showAddressStatus(status, message) {

  const element =
    document.getElementById("address-status");

  element.className =
    `address-status ${status}`;

  element.textContent =
    message;

}


/*
==================================================
DELIVERY DATES
==================================================
*/

function renderDeliveryDates() {

  // The starting schedule from macros.js, until the server sends the one set
  // on the admin page's Calendar tab (see loadCapacity).
  setDeliveryDateOptions(getDeliveryDates(), describeDeliveryDays());

  document.querySelectorAll(".delivery-window").forEach(element => {
    element.textContent = DELIVERY.windowLabel;
  });

  document.getElementById("delivery-radius").textContent =
    DELIVERY_SERVICE.maxMiles;

  document.querySelectorAll(".daily-loaf-limit").forEach(element => {
    element.textContent = DELIVERY.dailyLoafLimit;
  });

}


// Fills the hidden date select (and the date cards) with these dates,
// keeping the customer's choice if it's still there.
function setDeliveryDateOptions(dates, deliveryDays) {

  const select =
    fields.deliveryDate;

  const current = [...select.options].filter(option => option.value).map(option => option.value).join(",");
  const next = dates.map(({ value }) => value).join(",");

  if (current !== next) {

    const chosen = select.value;
    [...select.options].filter(option => option.value).forEach(option => option.remove());

    dates.forEach(({ value, label }) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      option.dataset.label = label;
      select.appendChild(option);
    });

    select.value = dates.some(({ value }) => value === chosen) ? chosen : "";
    renderDatePicker();
    if (chosen && select.value !== chosen) select.dispatchEvent(new Event("change"));

  }

  if (deliveryDays) {
    document.querySelectorAll(".delivery-days").forEach(element => {
      element.textContent = deliveryDays;
    });
  }

}

/*
==================================================
DATE CARDS

The delivery day is chosen from cards (Wed / 11
/ Nov). They drive the hidden #delivery-date
select, which the rest of the page reads, and
mirror its options: a day that can't take the
order is greyed out.
==================================================
*/

function renderDatePicker() {

  const picker =
    document.getElementById("date-picker");

  picker.replaceChildren();

  [...fields.deliveryDate.options].forEach(option => {

    if (!option.value) return;

    const date = new Date(`${option.value}T00:00:00Z`);
    const part = format => date.toLocaleDateString(DELIVERY.locale, { timeZone: "UTC", ...format });

    const card = document.createElement("label");
    card.className = "date-card";
    card.dataset.value = option.value;

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "delivery-day";
    input.value = option.value;
    input.setAttribute("aria-label", option.dataset.label);

    const parts = [["date-dow", { weekday: "short" }], ["date-day", { day: "numeric" }], ["date-month", { month: "short" }]].map(([className, format]) => {
      const span = document.createElement("span");
      span.className = className;
      span.setAttribute("aria-hidden", "true");
      span.textContent = part(format);
      return span;
    });

    input.addEventListener("change", () => {
      fields.deliveryDate.value = option.value;
      fields.deliveryDate.dispatchEvent(new Event("change"));
    });
    // Ring only for keyboard focus, not taps.
    input.addEventListener("focus", () => card.classList.toggle("is-focused", input.matches(":focus-visible")));
    input.addEventListener("blur", () => card.classList.remove("is-focused"));

    card.append(input, ...parts);
    picker.appendChild(card);

  });

  syncDatePicker();

}

function syncDatePicker() {

  const options =
    [...fields.deliveryDate.options];

  document.querySelectorAll("#date-picker .date-card").forEach(card => {
    const option = options.find(({ value }) => value === card.dataset.value);
    const input = card.querySelector("input");
    const selected = fields.deliveryDate.value === card.dataset.value;
    input.checked = selected;
    input.disabled = Boolean(option?.disabled);
    card.classList.toggle("is-selected", selected);
    card.classList.toggle("is-unavailable", input.disabled);
  });

  updateChosenDay();

}


/*
==================================================
DAILY CAPACITY

Each delivery day has room for a limited number
of loaves across all orders. The date list shows
what's left, and the line under it compares that
with the cart.
==================================================
*/

function getPendingSessionId() {
  try {
    return sessionStorage.getItem(PENDING_SESSION_KEY) || "";
  } catch {
    return "";
  }
}

async function loadCapacity() {

  if (!API.isConfigured) return;

  try {
    const exclude = getPendingSessionId();
    const response = await fetch(`${API.origin}${API.capacity}${exclude ? `?exclude=${encodeURIComponent(exclude)}` : ""}`);
    if (!response.ok) return;
    const data = await response.json();
    // The server's dates follow the schedule set on the admin page.
    if (data.dates.every(({ label }) => label)) setDeliveryDateOptions(data.dates, data.deliveryDays);
    capacity = Object.fromEntries(data.dates.map(({ value, remaining }) => [value, remaining]));
  } catch {
    return;
  }

  renderDateAvailability();

}

function renderDateAvailability() {

  // Dates show without counts; a day that can't fit the cart is greyed out.
  const loaves = getLoafCount();

  [...fields.deliveryDate.options].forEach(option => {
    if (!option.value) return;
    const remaining = capacity?.[option.value];
    if (remaining === undefined) return;
    // Keep an unavailable date selectable if it's already chosen, so the
    // customer sees why it can't be used rather than it silently changing.
    option.disabled = !dayFits(remaining, loaves) && option.value !== fields.deliveryDate.value;
  });

  syncDatePicker();

  updateDateStatus();

}

function dayFits(remaining, loaves) {
  return remaining > 0 && loaves <= remaining;
}

function getLoafCount() {
  return getCartItems().reduce((total, { quantity }) => total + quantity, 0);
}

// Delivery's daily limit; pickup drops have their own.
function isLargeOrder() {
  return !isPickup() && getLoafCount() > DELIVERY.dailyLoafLimit;
}

// Why the chosen date can't take this order, or null if it can (or we don't know yet).
function getCapacityProblem() {

  // More than a whole day's bake: arranged by email, on any date.
  if (isLargeOrder()) {
    return `For orders of more than ${DELIVERY.dailyLoafLimit} loaves on one day, please email us at hellokiranabakehouse@gmail.com and we'll arrange it with you.`;
  }

  const remaining = capacity?.[fields.deliveryDate.value];
  if (remaining === undefined) return null;

  const loaves = getLoafCount();

  if (dayFits(remaining, loaves)) return null;

  return remaining === 0
    ? "This day is fully booked. Please choose another delivery date."
    : "This day can't fit your order. Please choose another delivery date, or remove a few loaves.";

}

function updateDateStatus() {

  document.getElementById("large-order-note").hidden =
    !isLargeOrder();

  // Only speaks up when the chosen day can't take the order; no counts shown.
  const element =
    document.getElementById("date-status");

  const problem =
    getCapacityProblem();

  element.className =
    `address-status date-status${problem ? " invalid" : ""}`;

  element.textContent =
    problem || "";

}


/*
==================================================
SAVE ORDER IN PROGRESS

Keeps the cart and form filled in if the
customer goes back from Stripe Checkout or
refreshes the page.
==================================================
*/

const SAVED_FIELDS = ["name", "phone", "line1", "line2", "city", "postalCode", "notes", "pickupNotes", "deliveryDate"];

function saveOrder() {
  try {
    const values = Object.fromEntries(SAVED_FIELDS.map(name => [name, fields[name].value]));
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ cart, values, tip, discount, giftCard, giftCart, fulfillment, dropId: selectedDropId }));
  } catch {
    // Storage can be unavailable (e.g. private browsing). Nothing to do.
  }
}

function restoreOrder() {

  let saved;

  try {
    saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return;
  }

  if (!saved) return;

  applySavedOrder(saved, { cart: true, tip: true, details: true });

  // Applied once the drops load (pickup is only offered if they do).
  if (saved.fulfillment === "pickup") wantedFulfillment = "pickup";
  if (typeof saved.dropId === "string") selectedDropId = saved.dropId;

  // Gift cards being bought (the worker checks them again at checkout).
  if (Array.isArray(saved.giftCart)) {
    saved.giftCart.slice(0, 10).forEach(line => {
      if (Number.isInteger(line?.amountCents) && Number.isInteger(line?.quantity)) giftCart.push(line);
    });
  }

  // The worker re-checks the code at checkout, so a stale one is caught there.
  if (typeof saved.giftCard?.code === "string" && Number.isInteger(saved.giftCard.balanceCents)) {
    giftCard = { code: saved.giftCard.code, balanceCents: saved.giftCard.balanceCents };
    showAppliedGiftCard();
  }

  if (typeof saved.discount?.code === "string" && Number.isInteger(saved.discount.percent)) {
    discount = { code: saved.discount.code, percent: saved.discount.percent };
    showAppliedDiscount();
  }

}

/*
  Fills the page from a saved order:
  { cart: { productId: quantity }, tip, values: { name, phone, … } }
*/
function applySavedOrder(saved, parts) {

  if (parts.cart) {
    Object.entries(saved.cart || {}).forEach(([productId, quantity]) => {
      if (Object.hasOwn(cart, productId) && Number.isInteger(quantity)) {
        cart[productId] = Math.min(Math.max(quantity, 0), PRODUCTS[productId].maxQuantity);
      }
    });
  }

  if (parts.tip) {
    if (Number.isInteger(saved.tip?.customCents) && saved.tip.customCents >= 0) {
      tip.customCents = Math.min(saved.tip.customCents, TIP.maxCents);
      document.getElementById("tip-amount").value = (tip.customCents / 100).toFixed(2);
      selectTip("custom");
    } else if (TIP.presetPercents.includes(saved.tip?.percent)) {
      selectTip(String(saved.tip.percent));
    }
  }

  if (parts.details) {
    SAVED_FIELDS.forEach(name => {
      const value = saved.values?.[name];
      if (typeof value !== "string") return;
      // Only restore a delivery date that is still available.
      if (name === "deliveryDate" && ![...fields.deliveryDate.options].some(option => option.value === value)) return;
      fields[name].value = value;
    });
  }

}


/*
==================================================
RETURNING CUSTOMERS

The thank-you page saves each completed order in
the browser for REMEMBER_DAYS days. On the next
visit the details are filled in and the last
order can be put in the cart with one click.
==================================================
*/

function loadLastOrder() {

  let last;

  try {
    last = JSON.parse(localStorage.getItem(LAST_ORDER_KEY));
  } catch {
    return null;
  }

  const ageDays = (Date.now() - Number(last?.savedAt)) / (24 * 60 * 60 * 1000);

  if (!last || !(ageDays >= 0 && ageDays <= REMEMBER_DAYS)) {
    forgetLastOrder();
    return null;
  }

  return last;

}

function forgetLastOrder() {
  try {
    localStorage.removeItem(LAST_ORDER_KEY);
  } catch {
    // Ignore.
  }
}

function describeOrder(savedCart) {
  return Object.entries(savedCart || {})
    .filter(([productId, quantity]) => Object.hasOwn(PRODUCTS, productId) && quantity > 0)
    .map(([productId, quantity]) => `${quantity} × ${PRODUCTS[productId].name}`)
    .join(", ");
}

function showWelcomeBack(last) {

  const section = document.getElementById("welcome-back");
  const firstName = (last.values?.name || "").trim().split(" ")[0];
  const summary = describeOrder(last.cart);

  // Details are filled in straight away; the loaves wait for a click.
  applySavedOrder(last, { details: true });

  document.getElementById("welcome-back-text").textContent =
    `Welcome back${firstName ? `, ${firstName}` : ""}! Your delivery details are filled in below.` +
    (summary ? ` Last time you ordered ${summary}.` : "");

  document.getElementById("reorder-button").hidden = !summary;

  document.getElementById("reorder-button").addEventListener("click", () => {
    applySavedOrder(last, { cart: true, tip: true });
    updateCart();
    saveOrder();
    section.hidden = true;
    document.getElementById("when-section").scrollIntoView({ behavior: "smooth" });
  });

  document.getElementById("forget-button").addEventListener("click", () => {
    forgetLastOrder();
    SAVED_FIELDS.forEach(name => { fields[name].value = ""; });
    addressCheck = null;
    showAddressStatus("", "");
    updateTotals();
    saveOrder();
    section.hidden = true;
  });

  section.hidden = false;

}

/*
  A reorder link looks like
  order.html?reorder=house_white:2,margherita:1
  and fills the cart with those loaves.
*/
function applyReorderLink(value) {

  const savedCart = {};

  value.split(",").forEach(part => {
    const [productId, quantity] = part.split(":");
    if (Object.hasOwn(PRODUCTS, productId)) savedCart[productId] = Number(quantity) || 1;
  });

  if (Object.keys(savedCart).length === 0) return false;

  applySavedOrder({ cart: savedCart }, { cart: true });
  showNotice(`Your previous order (${describeOrder(cart)}) is in the cart. Change anything you like, then continue below.`);
  return true;

}


/*
==================================================
MESSAGES
==================================================
*/

function showError(message, focusElement) {

  if (focusElement?.id === "drop-picker") {
    focusElement = document.querySelector("#drop-picker input:not(:disabled)") || focusElement;
  }

  // The date select is hidden behind the date cards: point at those instead.
  if (focusElement === fields.deliveryDate) {
    focusElement = document.querySelector("#date-picker input:not(:disabled)") || document.getElementById("date-picker");
  }

  const element =
    document.getElementById("checkout-error");

  element.textContent =
    message;

  element.style.display =
    "block";

  if (focusElement) {
    focusElement.focus();
    focusElement.scrollIntoView({ behavior: "smooth", block: "center" });
  } else {
    element.scrollIntoView({ behavior: "smooth", block: "center" });
  }

}

function hideError() {
  document.getElementById("checkout-error").style.display = "none";
}

function showNotice(message) {
  const element = document.getElementById("checkout-notice");
  element.textContent = message;
  element.style.display = "block";
}


/*
==================================================
VALIDATION
==================================================
*/

function validateForm() {

  Object.values(fields).forEach(field => field.removeAttribute("aria-invalid"));

  // Just gift cards: no day, address or phone needed (Stripe asks for an email).
  if (isGiftCardsOnly()) {
    return giftCard
      ? { message: "A gift card can't be used to buy gift cards. Remove it to continue.", field: document.getElementById("gift-details") }
      : null;
  }

  // Step 1 comes first: the loaves.
  if (getCartItems().length === 0) {
    return { message: "Your cart is empty. Add some sourdough above to get started.", field: document.getElementById("product-grid") };
  }

  // Then step 2: pickup drop or delivery day.
  if (isPickup() && !selectedDropId) {
    return { message: "Please choose a pickup drop.", field: document.getElementById("drop-picker") };
  }

  if (!isPickup() && !fields.deliveryDate.value && !isLargeOrder()) {
    return { message: "Please choose a delivery day.", field: document.getElementById("date-picker") };
  }

  const required = isPickup()
    ? [
      ["name", "Please enter your name."],
      ["phone", "Please enter your phone number so we can reach you about your pickup."]
    ]
    : [
      ["name", "Please enter your name."],
      ["phone", "Please enter your phone number so we can reach you on delivery day."],
      ["line1", "Please enter your street address."],
      ["city", "Please enter your city."],
      ["postalCode", "Please enter a valid 5-digit ZIP code."]
    ];

  for (const [name, message] of required) {
    if (!fields[name].value.trim() || !fields[name].checkValidity()) {
      fields[name].setAttribute("aria-invalid", "true");
      return { message, field: fields[name] };
    }
  }

  const phoneDigits = fields.phone.value.replace(/\D/g, "");

  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    fields.phone.setAttribute("aria-invalid", "true");
    return { message: "Please enter a valid phone number, including area code.", field: fields.phone };
  }

  if (isPickup()) {
    const picker = document.getElementById("drop-picker");
    if (!selectedDropId) return { message: "Please choose a pickup drop.", field: picker };
    const problem = getDropProblem();
    return problem ? { message: problem, field: picker } : null;
  }

  // Checked before the date: no date can take an order this big.
  if (isLargeOrder()) {
    return { message: getCapacityProblem(), field: document.getElementById("large-order-note") };
  }

  if (!fields.deliveryDate.value) {
    return { message: "Please select a delivery date.", field: fields.deliveryDate };
  }

  const capacityProblem =
    getCapacityProblem();

  if (capacityProblem) {
    return { message: capacityProblem, field: fields.deliveryDate };
  }

  return null;

}


/*
==================================================
CHECKOUT
==================================================
*/

async function checkout(event) {

  event.preventDefault();

  hideError();

  const invalid =
    validateForm();

  if (invalid) {
    showError(invalid.message, invalid.field);
    return;
  }

  if (!API.isConfigured) {
    showError("Online ordering isn't set up yet. Please email us at hellokiranabakehouse@gmail.com to place your order.");
    return;
  }

  const button =
    document.getElementById("checkout-button");

  button.disabled =
    true;

  button.textContent =
    "Preparing secure checkout...";

  try {

    /*
    ------------------------------------------
    CONFIRM WE DELIVER TO THIS ADDRESS
    ------------------------------------------
    */

    if (isGiftCardsOnly()) {

      const data = await postJson(API.createCheckoutSession, {
        items: [],
        giftCards: giftCart,
        previousSessionId: getPendingSessionId() || undefined
      });

      try {
        sessionStorage.setItem(PENDING_SESSION_KEY, data.id);
      } catch {
        // Storage unavailable: nothing is held for gift cards anyway.
      }

      window.location.href = data.url;
      return;

    }

    if (!isPickup()) {

      const check =
        await checkAddress();

      if (check.status !== "valid") {
        throw Object.assign(new Error(check.message), { field: fields.line1 });
      }

    }

    /*
    ------------------------------------------
    SEND ORDER TO SERVER
    ------------------------------------------
    */

    const data = isPickup()
      ? await postJson(API.createCheckoutSession, {
        fulfillment: "pickup",
        dropId: Number(selectedDropId),
        items: getCartItems(),
        customer: { name: fields.name.value, phone: fields.phone.value },
        notes: fields.pickupNotes.value,
        tipCents: getTipCents(calculateSubtotal(getCartItems())),
        discountCode: discount?.code,
        giftCode: giftCard?.code,
        giftCards: giftCart.length ? giftCart : undefined,
        previousSessionId: getPendingSessionId() || undefined
      })
      : await postJson(API.createCheckoutSession, {
        items: getCartItems(),
        deliveryDate: fields.deliveryDate.value,
        customer: { name: fields.name.value, phone: fields.phone.value },
        address: getAddress(),
        notes: fields.notes.value,
        tipCents: getTipCents(calculateSubtotal(getCartItems())),
        discountCode: discount?.code,
        giftCode: giftCard?.code,
        giftCards: giftCart.length ? giftCart : undefined,
        previousSessionId: getPendingSessionId() || undefined
      });

    try {
      sessionStorage.setItem(PENDING_SESSION_KEY, data.id);
    } catch {
      // Storage unavailable: the hold simply expires on its own.
    }

    /*
      Redirect customer to Stripe.
    */

    window.location.href =
      data.url;

  }

  catch (error) {

    console.error(
      "Checkout error:",
      error
    );

    showError(
      error.message || "Something went wrong. Please try again.",
      error.field
    );

    // Someone else may have just booked the last loaves for this day or drop.
    loadCapacity();
    loadDrops();

    button.disabled =
      false;

    button.textContent =
      "Continue to Payment";

  }

}


async function postJson(path, body) {

  let response;

  try {
    response = await fetch(`${API.origin}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error("We couldn't reach our ordering system. Please check your connection and try again.");
  }

  const data =
    await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong. Please try again.");
  }

  return data;

}


/*
==================================================
PICKUP DROPS

Pickup is offered only once the worker returns
the drop list (it needs the pickup database).
Each drop opens and closes at set times and has
its own loaf limit; the cards show a countdown
until it opens and grey out when it can't take
the cart.
==================================================
*/

let fulfillment = "delivery";
// What the customer last chose, applied once drops load.
let wantedFulfillment = "delivery";
let drops = null;
let selectedDropId = "";
// The worker's clock minus this device's, so countdowns don't depend on the phone's clock.
let serverOffsetMs = 0;
let countdownTimer;

function isPickup() {
  return fulfillment === "pickup";
}

function dropNow() {
  return Date.now() + serverOffsetMs;
}

async function loadDrops() {

  if (!API.isConfigured) return;

  try {
    const exclude = getPendingSessionId();
    const response = await fetch(`${API.origin}${API.drops}${exclude ? `?exclude=${encodeURIComponent(exclude)}` : ""}`);
    if (!response.ok) return;
    const data = await response.json();
    if (!data.available) return;
    drops = data.drops;
    serverOffsetMs = Date.parse(data.now) - Date.now();
  } catch {
    return;
  }

  document.getElementById("fulfillment-choice").hidden = false;
  document.getElementById("pickup-line").hidden = false;
  updateWhenTitle();

  if (selectedDropId && !drops.some(({ id }) => String(id) === selectedDropId)) {
    selectedDropId = "";
  }

  renderDropPicker();

  if (wantedFulfillment !== fulfillment) {
    setFulfillment(wantedFulfillment);
  }

}

function setFulfillment(value) {

  fulfillment = value === "pickup" && drops ? "pickup" : "delivery";
  wantedFulfillment = fulfillment;

  document.getElementById("shop").classList.toggle("is-pickup", isPickup());

  document.querySelectorAll('input[name="fulfillment"]').forEach(input => {
    input.checked = input.value === fulfillment;
    input.closest(".fulfillment-option").classList.toggle("is-selected", input.checked);
  });

  document.getElementById("details-title").textContent = isPickup() ? "Your details" : "Delivery details";
  updateWhenTitle();

  hideError();
  updateTotals();
  renderDateAvailability();
  syncDropPicker();
  updateChosenDay();
  saveOrder();

}

// Recomputed here as well as on the worker, so a drop opens on screen on time.
function liveDropStatus(drop) {
  const now = dropNow();
  if (now >= Date.parse(drop.closesAt)) return "closed";
  if (now < Date.parse(drop.opensAt)) return "upcoming";
  return drop.remaining <= 0 ? "sold_out" : "open";
}

function dropFits(drop) {
  return liveDropStatus(drop) === "open" && getLoafCount() <= drop.remaining;
}

function findDrop(id) {
  return drops?.find(drop => String(drop.id) === id);
}

// "Sat, Nov 14"
function formatShortDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(DELIVERY.locale, { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
}

// "Saturday, Nov 14"
function formatDropDate(date) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(DELIVERY.locale, { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" });
}

function renderDropPicker() {

  const picker =
    document.getElementById("drop-picker");

  picker.replaceChildren();

  if (!drops?.length) {
    const empty = document.createElement("p");
    empty.className = "drop-empty";
    empty.textContent = "No pickup drops are scheduled right now. Leave your email below and we'll let you know when the next one opens.";
    picker.appendChild(empty);
    document.getElementById("notify-details").open = true;
    updateDropStatus();
    return;
  }

  drops.forEach(drop => {

    const card = document.createElement("label");
    card.className = "drop-card";
    card.dataset.id = String(drop.id);

    const input = document.createElement("input");
    input.type = "radio";
    input.name = "pickup-drop";
    input.value = String(drop.id);
    input.setAttribute("aria-label", `${formatDropDate(drop.pickupDate)}, ${formatPickupWindow(drop)}, at ${drop.locationName}`);

    const parts = [
      ["drop-date", formatShortDate(drop.pickupDate)],
      ["drop-place", `${formatPickupWindow(drop)} · ${drop.locationName}`],
      ["drop-state", ""]
    ].map(([className, text]) => {
      const span = document.createElement("span");
      span.className = className;
      span.textContent = text;
      return span;
    });

    input.addEventListener("change", () => {
      selectedDropId = String(drop.id);
      hideError();
      syncDropPicker();
      saveOrder();
    });
    input.addEventListener("focus", () => card.classList.toggle("is-focused", input.matches(":focus-visible")));
    input.addEventListener("blur", () => card.classList.remove("is-focused"));

    card.append(input, ...parts);
    picker.appendChild(card);

  });

  syncDropPicker();
  startDropCountdown();

}

function syncDropPicker() {

  if (!drops) return;

  document.querySelectorAll("#drop-picker .drop-card").forEach(card => {

    const drop = findDrop(card.dataset.id);
    const status = liveDropStatus(drop);
    const fits = dropFits(drop);
    const selected = selectedDropId === card.dataset.id;
    const input = card.querySelector("input");

    input.checked = selected;
    input.disabled = !fits && !selected;
    card.classList.toggle("is-selected", selected);
    card.classList.toggle("is-upcoming", status === "upcoming");
    card.classList.toggle("is-unavailable", status !== "upcoming" && !fits && !selected);

    card.querySelector(".drop-state").textContent =
      status === "upcoming" ? `Opens ${formatMoment(drop.opensAt)} · in ${formatCountdown(Date.parse(drop.opensAt) - dropNow())}`
        : status === "sold_out" ? "Sold out"
          : status === "closed" ? "Ordering closed"
            : !fits ? "Can't fit your order"
              : `Order by ${formatMoment(drop.closesAt)}`;

  });

  updateDropStatus();

  updateChosenDay();

}

// Why the chosen drop can't take this order, or null if it can.
function getDropProblem() {
  if (!selectedDropId) return null;
  const drop = findDrop(selectedDropId);
  if (!drop) return "That pickup isn't available any more. Please choose another.";
  const status = liveDropStatus(drop);
  if (status === "upcoming") return `Ordering for this pickup opens ${formatMoment(drop.opensAt)}.`;
  if (status === "closed") return "Ordering for this pickup has closed. Please choose another.";
  if (status === "sold_out") return "This pickup is sold out. Please choose another.";
  if (getLoafCount() > drop.remaining) return "This pickup can't fit your order. Please choose another, or remove a few loaves.";
  return null;
}

function updateDropStatus() {
  const notes = document.getElementById("drop-notes");
  const chosen = selectedDropId && findDrop(selectedDropId);
  notes.textContent = chosen?.notes || "";
  notes.hidden = !chosen?.notes;
  const element = document.getElementById("drop-status");
  const problem = isPickup() ? getDropProblem() : null;
  element.className = `address-status date-status${problem ? " invalid" : ""}`;
  element.textContent = problem || "";
}

// Ticks the "opens in …" countdowns, and fetches fresh drops when one opens or closes.
function startDropCountdown() {

  clearInterval(countdownTimer);

  const changes = (drops || [])
    .flatMap(({ opensAt, closesAt }) => [Date.parse(opensAt), Date.parse(closesAt)])
    .filter(time => time > dropNow());

  if (!changes.length) return;

  const nextChange = Math.min(...changes);

  countdownTimer = setInterval(() => {
    if (dropNow() >= nextChange) {
      clearInterval(countdownTimer);
      loadDrops();
      return;
    }
    syncDropPicker();
  }, 1000);

}

document.querySelectorAll('input[name="fulfillment"]').forEach(input => {
  const option = input.closest(".fulfillment-option");
  input.addEventListener("change", () => setFulfillment(input.value));
  input.addEventListener("focus", () => option.classList.toggle("is-focused", input.matches(":focus-visible")));
  input.addEventListener("blur", () => option.classList.remove("is-focused"));
});

/*
==================================================
THE CHOSEN DAY

Step 2 (pickup drop or delivery day) drives the
line above the menu, the top of the order
summary, and how many loaves can be added.
==================================================
*/

function updateWhenTitle() {
  document.getElementById("when-title").textContent =
    drops ? "Pickup or delivery?" : "Choose a delivery day";
}

// { kind: "Pickup" | "Delivery", text } for what's chosen in step 2, or null.
function getChosenDay() {

  if (isPickup()) {
    const drop = selectedDropId && findDrop(selectedDropId);
    if (!drop) return null;
    return { kind: "Pickup", short: formatDropDate(drop.pickupDate), text: `${formatDropDate(drop.pickupDate)}, ${formatPickupWindow(drop)} · ${drop.locationName}` };
  }

  const option = fields.deliveryDate.selectedOptions[0];
  if (!option?.value) return null;
  return { kind: "Delivery", short: formatDropDate(option.value), text: `${formatDropDate(option.value)}, ${DELIVERY.windowLabel}` };

}

function updateChosenDay() {

  const chosen = getChosenDay();
  const kind = isPickup() ? "Pickup" : "Delivery";

  const summary = document.getElementById("summary-when");
  summary.classList.toggle("is-missing", !chosen);
  document.getElementById("summary-when-label").textContent = kind;
  document.getElementById("summary-when-text").textContent =
    chosen ? chosen.text : (isPickup() ? "Choose a pickup drop" : "Choose a delivery day");
  summary.querySelector(".summary-when-change").textContent = chosen ? "Change" : "Choose";

  const menuFor = document.getElementById("menu-for");
  menuFor.replaceChildren();
  if (chosen) {
    const strong = document.createElement("strong");
    strong.textContent = `${kind} · ${chosen.short}`;
    menuFor.append("For ", strong);
  }

}

// Most loaves the chosen day can still take, or null if no day is chosen (or we don't know yet).
function getDayLimit() {

  if (isPickup()) {
    const drop = selectedDropId && findDrop(selectedDropId);
    return drop && liveDropStatus(drop) === "open" ? Math.max(0, drop.remaining) : null;
  }

  const remaining = fields.deliveryDate.value ? capacity?.[fields.deliveryDate.value] : undefined;
  return remaining === undefined ? null : Math.max(0, Math.min(remaining, DELIVERY.dailyLoafLimit));

}

function showMenuLimit(limit) {

  const element = document.getElementById("menu-limit");
  const chosen = getChosenDay();
  const email = '<a href="mailto:hellokiranabakehouse@gmail.com">hellokiranabakehouse@gmail.com</a>';

  element.innerHTML = !isPickup() && limit >= DELIVERY.dailyLoafLimit
    ? `Planning a bigger bake? We'd love to help. For more than ${DELIVERY.dailyLoafLimit} loaves on one day, please email us at ${email} and we'll arrange it with you.`
    : limit === 0
      ? `${chosen?.short || "This day"} is fully booked. Please <a href="#when-section">choose another day</a>.`
      : `That's all the loaves we have left for ${chosen?.short || "this day"}. <a href="#when-section">Choose another day</a> for more.`;

  element.hidden = false;

}

document.getElementById("notify-form").addEventListener("submit", async event => {

  event.preventDefault();

  const input = document.getElementById("notify-email");
  const status = document.getElementById("notify-status");
  const button = event.target.querySelector("button");

  if (!input.value.trim() || !input.checkValidity()) {
    status.className = "notify-status error";
    status.textContent = "Please enter a valid email address.";
    return;
  }

  button.disabled = true;

  try {
    const result = await postJson(API.subscribe, { email: input.value.trim(), name: fields.name.value.trim() });
    status.className = "notify-status";
    status.textContent = result?.confirm
      ? "Almost there! Check your inbox and tap the link to confirm."
      : "You're on the list! We'll email you when the next drop opens.";
    input.value = "";
  } catch (error) {
    status.className = "notify-status error";
    status.textContent = error.message;
  }

  button.disabled = false;

});


/*
==================================================
INITIALIZE
==================================================
*/

await loadMenu();

Object.keys(PRODUCTS).forEach(productId => {
  cart[productId] = 0;
});

renderProducts();

renderPastFlavours();

setUpGiftDialog();

renderDeliveryDates();

renderTipOptions();

selectTip("0");

const params =
  new URLSearchParams(window.location.search);

const lastOrder =
  loadLastOrder();

if (params.has("cancelled")) {
  restoreOrder();
  showNotice("Your payment was cancelled and you haven't been charged. Your order is saved below whenever you're ready.");
} else if (params.has("reorder")) {
  if (lastOrder) applySavedOrder(lastOrder, { details: true });
  applyReorderLink(params.get("reorder"));
} else if (sessionStorage.getItem(STORAGE_KEY)) {
  restoreOrder();
} else if (lastOrder) {
  showWelcomeBack(lastOrder);
}

// order.html?pickup (e.g. from a "new drop" email) opens on pickup.
if (params.has("pickup")) {
  wantedFulfillment = "pickup";
}

if (params.has("cancelled") || params.has("reorder")) {
  history.replaceState(null, "", window.location.pathname);
}

updateCart();

if (isAddressComplete(getAddress())) {
  checkAddress();
}

ADDRESS_FIELDS.forEach(name => {
  fields[name].addEventListener("input", scheduleAddressCheck);
  fields[name].addEventListener("change", () => isAddressComplete(getAddress()) && checkAddress());
});

Object.values(fields).forEach(field => {
  field.addEventListener("input", () => {
    field.removeAttribute("aria-invalid");
    hideError();
    saveOrder();
  });
});

fields.deliveryDate.addEventListener("change", () => {
  hideError();
  saveOrder();
  renderDateAvailability();
  loadCapacity();
});

loadCapacity();

loadDrops();

// Real addresses to pick from as people type, when Google Maps is chosen on the admin page.
if (API.isConfigured) {
  attachAddressSuggestions(fields.line1, `${API.origin}${API.address}`, address => {
    fields.line1.value = address.line1;
    if (address.line2 && !fields.line2.value.trim()) fields.line2.value = address.line2;
    if (address.city) fields.city.value = address.city;
    if (address.postalCode) fields.postalCode.value = address.postalCode;
    [fields.line1, fields.line2, fields.city, fields.postalCode].forEach(field => field.dispatchEvent(new Event("input", { bubbles: true })));
    if (isAddressComplete(getAddress())) checkAddress();
  });
}

form.addEventListener(
  "submit",
  checkout
);

document.getElementById("discount-apply").addEventListener("click", applyDiscountCode);

document.getElementById("gift-apply").addEventListener("click", applyGiftCard);

document.getElementById("gift-code").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    applyGiftCard();
  }
});

document.getElementById("discount-code").addEventListener("keydown", event => {
  if (event.key === "Enter") {
    event.preventDefault();
    applyDiscountCode();
  }
});

/*
==================================================
PAYMENT PROCESSING FEE NOTICE

California requires the payment processing fee and its
purpose to be shown wherever prices are. It is
shown under "Review & pay", next to the total.
==================================================
*/

if (SERVICE_FEE.percent || SERVICE_FEE.flatCents) {
  for (const id of ["service-fee-note"]) {
    const note = document.getElementById(id);
    if (!note) continue;
    note.textContent = SERVICE_FEE.note;
    note.hidden = false;
  }
}
