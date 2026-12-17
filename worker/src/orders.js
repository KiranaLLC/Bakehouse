/*
==================================================
KIRANA BAKEHOUSE ORDERS WORKER

The bakery's private orders page (see admin.js),
deployed as its own worker, "kirana-orders", so
the whole thing can sit behind Cloudflare Access
(only the bakery's email gets in) while the
checkout worker stays public for customers.

  /        → redirects to /admin
  /icons/..., /favicon.ico → the page's icon (public: nothing private)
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

    // The page's icon, outside /admin so Cloudflare Access can let it through.
    if ((request.method === "GET" || request.method === "HEAD") && (url.pathname.startsWith("/icons/") || url.pathname === "/favicon.ico" || url.pathname.startsWith("/apple-touch-icon"))) {
      const icon = iconResponse(url.pathname);
      if (icon) return icon;
    }

    if (url.pathname === "/" && request.method === "GET") {
      return Response.redirect(`${url.origin}/admin`, 302);
    }

    return new Response("Not found.", { status: 404, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });

  }

};
