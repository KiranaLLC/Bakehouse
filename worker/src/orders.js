/*
==================================================
KIRANA BAKEHOUSE ORDERS WORKER

The bakery's private orders page (see admin.js),
deployed as its own worker, "kirana-orders", so
the whole thing can sit behind Cloudflare Access
(only the bakery's email gets in) while the
checkout worker stays public for customers.

  /        → redirects to /admin
  /favicon.ico, /apple-touch-icon.png → the page's icon
  /admin   → the orders page and its API

Deploy with:
  npx wrangler deploy --config wrangler.orders.toml
==================================================
*/

import { handleAdmin } from "./admin.js";
import { stripe } from "./stripe.js";
import { iconResponse } from "./admin-icons.js";

export default {

  async fetch(request, env) {

    const url = new URL(request.url);

    if (url.pathname === "/admin" || url.pathname.startsWith("/admin/")) {
      return handleAdmin(request, env, { stripe });
    }

    // Safari and some others ask the site's root for its icon, whatever the page says.
    if (request.method === "GET" || request.method === "HEAD") {
      const root = { "/favicon.ico": "/admin/icon-32.png", "/apple-touch-icon.png": "/admin/apple-touch-icon.png", "/apple-touch-icon-precomposed.png": "/admin/apple-touch-icon.png" }[url.pathname];
      if (root) return iconResponse(root);
    }

    if (url.pathname === "/" && request.method === "GET") {
      return Response.redirect(`${url.origin}/admin`, 302);
    }

    return new Response("Not found.", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

  }

};
