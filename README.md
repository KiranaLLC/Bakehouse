# Kirana Bakehouse website

The public website plus online delivery ordering with Stripe. The pages are
plain HTML, CSS and JavaScript hosted on GitHub Pages. One small piece of
server code, a **Cloudflare Worker** in `worker/`, checks delivery addresses
and starts Stripe payments, because the Stripe secret key can't live in
public web pages.

## How ordering works

1. On `order.html` the customer picks their loaves, chooses a tip, enters
   their name, phone and address, and picks a delivery date.
2. As soon as the address is complete, the page asks the worker whether it
   is inside the delivery area and shows the delivery fee and total.
3. **Continue to Payment** sends the order to the worker, which re-checks
   everything (prices, quantities, delivery date, delivery area, fee and tip;
   the browser is never trusted for these) and creates a Stripe Checkout
   session for the exact total.
4. The customer enters their email and card on Stripe, then lands on
   `success.html`, which shows their order summary.

Each paid order appears in the Stripe Dashboard under **Payments** with its
line items, delivery charge and tip, and with the delivery date, name,
phone, address and delivery instructions under **Metadata** and **Shipping**.

## One-time setup

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account,
your Stripe account, and [Node.js](https://nodejs.org) (version 20 or newer)
on your computer.

### 1. Deploy the worker

In a terminal, from the `worker` folder of this repository:

```bash
cd worker
npm install
npx wrangler login            # opens a browser window to log in to Cloudflare
npx wrangler secret put STRIPE_SECRET_KEY
```

When asked for the secret, paste your Stripe **secret key** (from
Stripe → Developers → API keys; use the `sk_test_…` key while testing and
the `sk_live_…` key when you go live). Then:

```bash
npx wrangler deploy
```

The last line printed is the worker's address, something like
`https://kirana-checkout.<your-account>.workers.dev`.

### 2. Tell the website where the worker is

In `macros.js`, replace the placeholder in `WORKER_URL` with that address.
Until you do, the order page tells customers to email instead.

### 3. Test, then go live

With the test key in place, open the order page and place an order with
Stripe's test card `4242 4242 4242 4242` (any future date, any CVC). When it
works, run `npx wrangler secret put STRIPE_SECRET_KEY` again with your live
key and `npx wrangler deploy`.

Also worth turning on in Stripe: customer email receipts for successful
payments, and an email to you for each successful payment.

### Daily capacity

Each delivery day takes at most `DELIVERY.dailyLoafLimit` loaves (10) across
all orders, set in `macros.js`. The order page shows how many loaves are left
on each date, and the worker refuses a checkout that doesn't fit.

There's no separate database: the worker counts loaves from Stripe Checkout
Sessions. Paid orders count, and so do customers who are on the Stripe payment
page right now. Their loaves are held for about 30 minutes, until that payment
page expires. A customer who goes back to change their order releases their
own hold. To change the limit, edit `dailyLoafLimit` and deploy the worker
again (see below).

Two customers paying for the very last loaves at the same moment could both
get through, so a day can occasionally go a loaf or two over.

### Orders page

Your private orders page runs as its own small worker, `kirana-orders`,
separate from the public checkout worker. Its address is
`https://kirana-orders.<your-account>.workers.dev` (Cloudflare shows the full
address under Workers & Pages → kirana-orders). Nothing on the website links
to it. Bookmark it on your phone. It has four tabs:

- **Calendar** (opens first): the month, with each day marked Delivery,
  Extra (an extra delivery day), Pickup or Day off, and its orders. Tap a day
  to see everything for it: a **Delivering / Day off** switch, its pickups
  (add, edit, cancel, copy customers' emails, show customers), what to bake,
  and its orders. **Change** at the top opens the **Settings** tab, which sets the usual delivery days, when
  orders close (**Close orders (hours before)**, 72 to start: a delivery
  day closes that many hours before its 2 pm window, so Saturday closes
  Wednesday at 2 pm) and how far ahead customers can book. Changes show on the
  order page straight away; orders already booked are never moved. Turning
  delivery off for a day doesn't touch a pickup on that day.
  Each order shows the customer's address (tap for directions), phone (tap
  to call), email and delivery notes. A red box at the top lists orders from
  past dates that were never marked delivered or picked up (tap a date to
  open it), and any order with no delivery date.
- **Past orders**: orders already delivered or picked up, newest first, with
  totals (orders, loaves, money paid), for orders from the last 30 days.
  Search by name, email, phone or loaf.
  Marked one delivered by mistake? Put it back on the calendar from here.

**Invoices** you create in Stripe (e.g. for catering) appear too, marked
"Invoice": paid ones, and sent ones not yet paid (also marked "Unpaid").
Drafts and voided invoices don't. To put an invoice under its delivery day,
add metadata to it in Stripe with the key `delivery_date` and a value like
`2026-12-16`; otherwise it's shown in the red box at the top of the Calendar. Each
invoice line counts as loaves in the prep view, except lines mentioning
delivery, shipping, tips, fees or discounts.

Sent and paid invoices with a `delivery_date` also **use up that day's
loaves**, so the website won't oversell a day you've taken a catering order
for. To put an invoice on a pickup drop instead, add `drop_id` with the drop's
number. If the line quantities aren't loaves, add `loaf_count` (e.g. `12`) and
that number is used instead.

Each order has two separate buttons:

- **Email \<name\>** opens a ready-written "your order has been delivered"
  email to the customer in your Mail app; press Send. It doesn't change the
  order.
- **Mark delivered** saves the order as delivered in Stripe, and it drops
  off the page. Tapped the wrong one? **Undo** puts it back. The email
  button stays available until you leave the page.

**Move to another day** (under each paid order) moves the whole order, or
just some of its loaves, to any day you pick, past or future, even one with
nothing else scheduled. A pickup order can go to another pickup drop, or to
"Another day (no drop)" for a pickup you arrange with the customer. The moved loaves show up on the new day marked "Moved",
and can be delivered, emailed or moved again on their own; moving them back to
the order's own day puts them back on it. Loaves already handed over can't be
moved. The day's loaf counts, prep and the website's sold-out checks all
follow the move. Nothing in Stripe changes (the move is saved in the pickup
database), and the customer isn't emailed: after moving, a link opens a
ready-written email to let them know. Needs the pickup database with the
latest `schema.sql` applied (see "Pickup drops").

Two locks keep it private:

1. **Cloudflare Access**: Cloudflare emails a one-time code to your address
   before the page even loads. Anyone else is stopped by Cloudflare and
   never reaches the page.
2. **Your password**: then the page itself asks for your password.

Each device remembers you, so you won't be asked every time: the password
for 30 days, the Access code for as long as the Access settings say.

#### One-time setup

From the `worker` folder:

```bash
npx wrangler secret put STRIPE_SECRET_KEY --config wrangler.orders.toml   # same live key as the checkout worker
npx wrangler secret put ADMIN_PASSWORD --config wrangler.orders.toml      # a long password you don't use anywhere else
npm run deploy:orders
```

Then turn on Cloudflare Access:

1. In the Cloudflare dashboard, go to **Workers & Pages** → **kirana-orders**
   → **Settings** → **Domains & Routes**.
2. Next to `workers.dev`, click **Enable Cloudflare Access**.
3. Click **Manage Cloudflare Access** and make sure the allowed email is
   only hellokiranabakehouse@gmail.com. Remove any other address.
4. Open the orders page in a private window to check: you should get a
   Cloudflare screen asking for your email before anything else.
5. Let the page's icon through, so Safari shows it in the tab (Safari
   fetches icons without your Access sign-in and shows a grey letter
   instead). In **Manage Cloudflare Access** (Zero Trust → Access →
   Applications → the kirana-orders app → **Edit**), under
   **Public path overrides** click **Manage public paths** and add
   `/icons/*` and `/favicon.ico`, then save. Only the icon lives there.
   If your dashboard has no public paths option, add a second
   self-hosted application for `kirana-orders.<your-account>.workers.dev`
   with the path `icons/*` and one policy: action **Bypass**, include
   **Everyone**.

To sign out every device, set a new password the same way and run
`npm run deploy:orders` again.

Orders come straight from Stripe, so there's nothing else to keep in sync.
"Delivered" is saved on the order's payment in Stripe as `delivered_at`.

### Pickup drops

Pickup works like Hotplate: you schedule **drops** (a pickup day, a pickup
window, a location, how many loaves, and when ordering opens and closes), and
customers order and pay for a drop on the order page. Pickup has its own loaf
limit per drop, separate from delivery's daily limit.

**Customers** see a Delivery / Pickup choice at checkout. Pickup asks only for
a name and phone, then shows the next drops as cards:

- *Order by …* when a drop is open,
- *Opens … in 2d 4h* (a live countdown) before it opens,
- *Sold out* when every loaf is taken, or *Can't fit your order* when the cart
  is bigger than what's left.

Below the drops, customers can join the **notify list** to hear about the
next drop. A link to `order.html?pickup` opens the order page on pickup.

**You** manage drops (pickups) on the admin page's **Calendar** tab:

- Tap a day, then **+ Add a pickup on this day**. The form starts from your
  latest pickup's place, times and loaves (or `PICKUP.defaults` in
  `macros.js` for the very first one); ordering closes the same number of
  hours before the pickup's start time (72: a Saturday 11 am pickup closes
  Wednesday 11 am), following the date and start time until you change the
  closing time by hand. All times are Pacific.
- Each pickup shows whether it's open, how many loaves are booked, and
  buttons to **Copy emails**, **Edit** or **Cancel** it, plus **Show
  customers** (name and email of everyone who ordered).
- **Show list** under the calendar shows the notify list, with **Remove** and
  **Copy all emails**. Nothing is ever emailed to the list by the site.

Pickup orders appear on their day in the Calendar, marked *Pickup* (with
**Mark picked up**).

#### One-time setup

Drops and the notify list live in a small Cloudflare D1 database (free). Until
it exists, the order page simply doesn't offer pickup.

From the `worker` folder:

```bash
npx wrangler d1 create kirana-pickup
```

It prints a `database_id`. In **both** `wrangler.toml` and
`wrangler.orders.toml`, paste that id into the `[[d1_databases]]` block at the
bottom and remove the `#` at the start of those four lines. Then:

```bash
npx wrangler d1 execute kirana-pickup --remote --file=schema.sql
npx wrangler deploy
npm run deploy:orders
```

When you're ready to stop using Hotplate, point the home page's pickup links
(`index.html`) at `order.html?pickup`.

### Emails

The site can send its own emails through [Resend](https://resend.com) (free up
to 3,000 a month). Until it's set up, nothing is sent and the orders page keeps
opening drafts in the Mail app, so this is optional.

**The site never sends an email on its own.** Nothing goes out when someone
signs up, places an order or buys a gift card, and there's no schedule. Every
email is sent only when you press a send button on the orders page:

- **Email** on an order card: the "delivered" or "ready for pickup" email (it
  asks first), and shows when it was sent.
- **Email notify list** on a drop: "a new drop is open" to everyone on the
  next-drop list.
- **Remind customers** on a drop: a pickup reminder to everyone who ordered
  from it.
- **Email it to them** / **Email it again** on a gift card, or ticking
  **Email it to them now** (never ticked for you) when issuing one.

Signing up for the next-drop list adds people straight away (no confirm
email). Every drop email has an unsubscribe link, which asks before
unsubscribing, plus one-click unsubscribe for mail apps.

Emails come from `hello@kiranabakehouse.com` (`EMAIL_FROM` in both wrangler
files); replies go to the Gmail. To set it up:

1. In Resend: **Domains → Add domain** → `kiranabakehouse.com`, and add the
   DNS records it shows at your domain provider. Wait until it says Verified.
2. In Resend: **API Keys → Create API key** (sending access is enough).
3. Add the new email tables to the pickup database (safe to run again):

   ```bash
   cd worker
   npx wrangler d1 execute kirana-pickup --remote --file=schema.sql
   ```

4. Save the key on both workers, and deploy both:

   ```bash
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put RESEND_API_KEY --config wrangler.orders.toml
   npx wrangler deploy
   npm run deploy:orders
   ```

5. For gift cards and holds, in Stripe: **Developers → Webhooks → Add endpoint**,
   URL `https://kirana-checkout.vanya-weng.workers.dev/api/stripe-webhook`,
   events `checkout.session.completed`,
   `checkout.session.async_payment_succeeded` and `checkout.session.expired`
   (the last one gives a gift card's balance back straight away when someone
   leaves the payment page; otherwise the hourly check does it). Copy its **Signing secret**
   (`whsec_…`) and save it:

   ```bash
   npx wrangler secret put STRIPE_WEBHOOK_SECRET
   ```

The hourly check in `worker/wrangler.toml` (`[triggers]`) only tidies up gift
card holds and makes paid-for gift cards; it never sends email.

### Payment processing fee

Every website order (delivery and pickup) has a payment processing fee to
cover card fees: **3% of the loaves and delivery (after any discount), plus 30¢**.
It isn't charged on the tip, or on an order that comes to $0. It shows as its
own line, "Payment processing fee", on the order page, the Stripe payment
page, the confirmation page and on your orders page.

California requires a fee like this, and what it's for, to be shown wherever
prices are, so the order page says so under "Review & pay", next to the total. If you post prices anywhere else (Instagram, a market sign),
add the same line there.

To change it, edit `SERVICE_FEE` in `macros.js` (percent, flat amount and the
note), then redeploy the checkout worker. Set both to 0 to turn it off.

### Gift cards

**Gift Card** is an item on the order page, under the menu. It opens a pop-up:
an amount ($25, $50, $100 or another amount from $15 to $300), how many, and
optionally **Send it to someone** (their name, email, a message, and who it's
from). It goes in the cart, and is paid for together with any loaves, or on
its own (then no day, address or tip is needed). The payment processing fee
applies to gift cards too, and a gift card can't be used to buy gift cards.

Once paid, each card is made with a code like `KIRANA-7QKM-X2PD`, and the
thank-you page shows the codes. Nothing is emailed automatically: bought cards
show up in the **Gift cards** tab with a note that they haven't been emailed,
and **Email it to them** sends each one (to the person it's for, or to the buyer
if they didn't give one) when you press it.

Gift cards can only be used on purchases made through the website, and don't
expire. On
the order page, **Have a gift card?** takes a code: the card pays for loaves
and delivery first, then the tip, and the processing fee is only charged on
what's left to pay. Whatever isn't used stays on the card. A gift card and a
discount code can be used together. (California law: a customer can ask for
cash back for a balance under $15.)

While someone is paying with a gift card, the amount is held on the card so it
can't be spent twice; if they leave the payment page, it goes back (from the
Stripe webhook, the next time they try, or within the hour). Gift cards that
were paid for are made by the webhook, the thank-you page, or the hourly
check, whichever comes first, and only once.

The orders page has a **Gift cards** tab: every card, who it's for and from,
what's left on it and how many orders it's paid for, with search. **Issue a
gift card** makes a free one (giveaways, making up for a mistake); it's only
emailed if you tick **Email it to them now**. **Email it again** resends any card. **Cancel
card** stops a card from being used (it asks once more first); its balance is
kept, and **Restore card** turns it back on.

Needs the pickup database with the latest `schema.sql` applied, and email
(Resend, above) for the emails. Amounts and limits are `GIFT_CARDS` in
`macros.js`.

### Discount codes

Codes are kept as a Cloudflare secret, so they don't appear in this public
repository. From the `worker` folder:

```bash
npx wrangler secret put DISCOUNT_CODES
```

and enter the codes as `CODE=percent`, separated by commas, for example
`BREADUCATION=20` or `BREADUCATION=20,FRIENDS=10`. Codes aren't
case-sensitive. To add, change or remove a code, run the same command again
with the full new list (it replaces the old one). Discounts apply to the loaves
and delivery, not the tip. Each discounted order appears in Stripe with a
single-use coupon named after the code.

### Menu

You change the menu on the admin page's **Menu** tab:

- **+ Add a loaf**: name, price, most per order, description, ingredients
  (separated by commas; flour, water and sea salt are listed on every loaf
  automatically), a photo, and the **Vegan** and **Limited time** tags.
  Limited time puts a gold ribbon on the photo; you choose its words
  ("Limited Time", "Holiday Special").
- **Edit** changes any of those. The editor shows a live preview of the
  loaf's card exactly as the order page shows it: drag the photo to move it,
  and zoom in (up to 300%) to crop tighter. The photo always fills the card,
  like every other loaf. **Reset photo** puts it back to the start.
- The tab has two lists: **On the menu now** (what customers can order) and
  **Past flavours** (off the menu, most recent first; customers see these
  greyed out under "Past flavours" on the order page).
- **Take off the menu** moves a loaf to the top of Past flavours.
  **Bring back to the menu** opens a past flavour with its old details
  filled in, so you can check the price and photo, then puts it at the end
  of the menu. Old orders keep the loaf's name either way.
- The arrows change the order loaves appear in.

Changes show on the order page right away, and checkout charges the price
on the Menu tab. Nothing needs deploying.

The menu lives in the pickup database (tables `menu_items` and
`menu_photos`, which make themselves). The first time the Menu tab is
opened, it starts from `PRODUCTS` and `PAST_FLAVOURS` in `macros.js`; after
that, editing them changes nothing (it's only used if the database can't be read).
Photos are shrunk in the browser before uploading (up to 1200px wide) and
served by the checkout worker at `/api/menu/photo/<id>`.

### Repeat customers

Each order on the Calendar has a badge by the name: **New customer** on
someone's first order, otherwise which order it is for them (**2nd
order**, **5th order**), with "Ordering since …" and their total in the
details. A customer is matched by email or by phone number, over every
paid order and invoice in Stripe (counted every 5 minutes or so).

### Address lookup

The admin page's **Settings** tab has **Address lookup**:

- **OpenStreetMap** (to start): free. Checks how far a delivery address is.
  No suggestions while typing; its rules don't allow them.
- **Google Maps**: as customers type their street address on the order
  page, real addresses drop down; picking one fills in street, apartment,
  city and ZIP. The pickup form's **Address** gets the same. Google also
  checks the delivery distance (if Google fails, OpenStreetMap still does).

Google needs a key, kept on the workers (the pages never see it). Once:

1. Go to https://console.cloud.google.com, make a project (e.g.
   "Kirana Bakehouse") and add a billing account (Google asks for a card
   even for the free allowance).
2. **APIs & Services › Library**: enable **Places API (New)** and
   **Geocoding API**.
3. **APIs & Services › Credentials › Create credentials › API key**. Edit
   it: under *API restrictions* choose **Restrict key** and tick those two
   APIs. Leave *Application restrictions* as None (the workers call Google,
   not browsers).
4. To be safe on cost: **APIs & Services › Places API (New) › Quotas** and
   lower the per-day requests (a few hundred is plenty), and set a budget
   alert under **Billing › Budgets & alerts**.
5. Give the key to both workers, from the `worker` folder:

   ```
   npx wrangler secret put GOOGLE_MAPS_API_KEY
   npx wrangler secret put GOOGLE_MAPS_API_KEY --config wrangler.orders.toml
   ```

6. On the admin page choose **Google Maps**. Until the key is on both
   workers it says so and the site stays on OpenStreetMap.

### Customers

The admin page's **Customers** tab lists everyone who has ordered, worked
out from every paid order and invoice in Stripe. Orders with the same
email or the same phone number count as one customer.

- The list shows each customer's orders, loaves, total spent and last
  order, with totals at the top. Search by name, email, phone or notes;
  sort by most recent, most spent, most orders or name.
- Click a customer for their page: what they've spent, orders, loaves,
  average order, first and last order, deliveries vs pickups, their
  favourite loaves, every order, and **Notes** (allergies, where to leave
  deliveries, birthdays…), saved with **Save notes**.
- "Spent" is what Stripe took for each order (loaves, delivery, tips),
  before any refunds.

Notes are kept in the pickup database (`customer_notes`). Older orders
that don't carry their loaves are read from Stripe a few dozen at a time
and kept (`order_items`), so the first visits may say some are still
loading.

### Bakes

The admin page's **Bakes** tab tracks each order day's loaves through
the steps, about 3 days ahead of the order day:

- Pick the order day at the top (‹ Earlier / Later ›).
- Every loaf ordered for that day is listed in **batches of 2** (6 loaves
  make 3 batches of 2; 5 make 2, 2, 1), with a column per step:
  Autolyse, Ferment start (a time, or **Now**), Stretch & folds (a
  count), 1st proof (fridge), Shape, 2nd proof (room temp, hours),
  Final proof (fridge), Bake. Shape and Bake have a tick for each loaf
  in the batch (two for a batch of 2). **All batches** at the bottom ticks, starts or adds to every
  batch at once. On a phone each batch is a card.
- **+ Add loaves** adds loaves that didn't come through the website:
  choose a loaf from the menu (current or past) or type a new name for a
  test loaf, and how many. They join that loaf's batches: 5 Cheddar &
  Jalapeño from orders plus 2 added become batches of 2, 2, 2, 1.
  **Added by hand** lists them, with **Remove**.

Progress is saved on the server, so the phone and laptop show the same
thing. The loaf counts are kept too, so batches don't disappear once
loaves are delivered. The tables (`bake_extras`, `bake_counts`,
`bake_progress`) make themselves in the pickup database.

### Updating the worker later

If `worker/`, `macros.js` or `delivery-rules.js` change (for example new
prices or delivery zones), run `npx wrangler deploy` from the `worker` folder
again so the worker picks up the new values. The website itself updates
whenever `main` is pushed to GitHub, as before.

## What to edit

All in `macros.js`:

| What | Where |
| --- | --- |
| Menu items, prices, descriptions, ingredients, photos, Vegan and Limited time tags, max per order | The admin page's **Menu** tab (`PRODUCTS` is only the menu it started from; `BASE_INGREDIENTS` is what every loaf shares) |
| Delivery window, loaves per day | `DELIVERY` |
| Delivery days, days off, extra days, when orders close, how far ahead customers can book | The admin page's **Calendar** tab (the values in `DELIVERY` are only where it started) |
| Tip percentages offered, maximum tip | `TIP` |
| Kitchen address, delivery radius, fee per distance zone, free-delivery threshold | `DELIVERY_SERVICE` |
| The worker's address | `WORKER_URL` |

After changing `order.js`, `success.js`, `macros.js` or `delivery-rules.js`,
bump the `?v=` number in `order.html` and `success.html` (it appears in the
`importmap` and the `<script>` tag) so browsers load the new scripts instead
of a cached copy.

Photos uploaded on the Menu tab are shrunk automatically and kept in the
database. The menu's original photos are in `img/menu/`.

## Previewing locally

Run the website and the worker side by side, in two terminals:

```bash
# Terminal 1, in the repository folder: the website
python3 -m http.server 8000

# Terminal 2, in the worker folder: the worker (needs worker/.dev.vars, see .dev.vars.example)
cd worker && npx wrangler dev
```

Then open http://localhost:8000/order.html.

To run the worker's tests (no Stripe account or network needed):

```bash
cd worker && npm test
```

To preview the orders page, set `ADMIN_PASSWORD` in `worker/.dev.vars`,
run `npm run dev:orders` in a third terminal (in the `worker` folder) and open
http://localhost:8788/admin. Access isn't involved locally, only the
password.

On localhost the order page always uses the worker from Terminal 2, never the
live one, so local test orders go to your Stripe test account. If Terminal 2
isn't running, the order page says it can't reach the ordering system; the
other pages work as normal.
