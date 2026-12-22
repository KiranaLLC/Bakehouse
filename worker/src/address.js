/*
==================================================
ADDRESS LOOKUP (both workers)

Which service looks addresses up, chosen on the
admin page's Calendar (Change › Address lookup):

  osm     OpenStreetMap (Nominatim), free. Finds
          the delivery distance; no suggestions
          while typing (its rules don't allow it).
  google  Google Maps. Suggests real addresses as
          customers type (order page) and on the
          pickup form (admin page), and finds the
          delivery distance. Needs the secret
          GOOGLE_MAPS_API_KEY on each worker (see
          README, "Address lookup"); without it the
          site stays on OpenStreetMap.

The key stays on the worker: the pages ask the
worker, the worker asks Google. Suggestions and
the chosen address share a session token, which
Google bills as one lookup.

  address_settings  the choice (one row)
==================================================
*/

export class AddressSettingError extends Error {}

const PROVIDERS = ["osm", "google"];
const ready = new WeakSet();
let cached = null;   // { db, at, provider }
const CACHE_MS = 10 * 1000;

// Suggestions are biased to around the bakery (metres).
const BIAS = { latitude: 37.4626, longitude: -122.1781, radius: 25000 };

async function ensureTable(env) {
  if (ready.has(env.DB)) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS address_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    provider TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`).run();
  ready.add(env.DB);
}

// What's chosen on the admin page: "osm" or "google".
export async function chosenProvider(env) {
  if (!env.DB) return "osm";
  if (cached && cached.db === env.DB && Date.now() - cached.at < CACHE_MS) return cached.provider;
  try {
    await ensureTable(env);
    const row = await env.DB.prepare("SELECT provider FROM address_settings WHERE id = 1").first();
    const provider = PROVIDERS.includes(row?.provider) ? row.provider : "osm";
    cached = { db: env.DB, at: Date.now(), provider };
    return provider;
  } catch (error) {
    console.error("Couldn't read the address setting; using OpenStreetMap", error);
    return "osm";
  }
}

// What's actually used: Google only when chosen and its key is set.
export async function activeProvider(env) {
  return (await chosenProvider(env)) === "google" && env.GOOGLE_MAPS_API_KEY ? "google" : "osm";
}

export async function addressSettings(env) {
  return { provider: await chosenProvider(env), active: await activeProvider(env), googleKey: Boolean(env.GOOGLE_MAPS_API_KEY) };
}

export async function saveAddressProvider(env, input = {}) {
  if (!env.DB) throw new AddressSettingError("This setting needs the pickup database. See README, \"Pickup drops\".");
  if (!PROVIDERS.includes(input.provider)) throw new AddressSettingError("Please choose OpenStreetMap or Google Maps.");
  await ensureTable(env);
  await env.DB.prepare(`INSERT INTO address_settings (id, provider, updated_at) VALUES (1, ?1, ?2)
    ON CONFLICT (id) DO UPDATE SET provider = excluded.provider, updated_at = excluded.updated_at`).bind(input.provider, new Date().toISOString()).run();
  cached = null;
  return addressSettings(env);
}

/*
==================================================
GOOGLE
==================================================
*/

const SESSION = /^[A-Za-z0-9-]{8,64}$/;

async function google(env, url, init) {
  const response = await fetch(url, init);
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw Object.assign(new Error(`Google request failed with status ${response.status}: ${detail.slice(0, 200)}`), { publicMessage: "Address suggestions aren't working right now. Please type your address." });
  }
  return response.json();
}

/*
  Addresses starting with what's typed:
  [{ id, text, main, secondary }].
*/
export async function suggestAddresses(env, query, session) {
  const input = String(query ?? "").replace(/\s+/g, " ").trim();
  if (input.length < 3 || input.length > 120) return [];
  const body = {
    input,
    includedRegionCodes: ["us"],
    locationBias: { circle: { center: { latitude: BIAS.latitude, longitude: BIAS.longitude }, radius: BIAS.radius } }
  };
  if (SESSION.test(session || "")) body.sessionToken = session;
  const data = await google(env, "https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY },
    body: JSON.stringify(body)
  });
  return (data.suggestions || []).map(({ placePrediction: p }) => p && {
    id: p.placeId,
    text: p.text?.text || "",
    main: p.structuredFormat?.mainText?.text || p.text?.text || "",
    secondary: p.structuredFormat?.secondaryText?.text || ""
  }).filter(Boolean).slice(0, 5);
}

/*
  The chosen address, in the order page's fields:
  { line1, line2, city, state, postalCode,
    formatted, latitude, longitude }.
*/
export async function addressDetails(env, placeId, session) {
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(String(placeId || ""))) throw Object.assign(new Error("Bad place id"), { publicMessage: "Please choose an address from the list." });
  const params = SESSION.test(session || "") ? `?sessionToken=${encodeURIComponent(session)}` : "";
  const place = await google(env, `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}${params}`, {
    headers: { "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": "addressComponents,formattedAddress,location" }
  });
  const part = (type, short) => {
    const component = (place.addressComponents || []).find(c => (c.types || []).includes(type));
    return component ? (short ? component.shortText : component.longText) || "" : "";
  };
  const line1 = [part("street_number"), part("route", true) || part("route")].filter(Boolean).join(" ");
  return {
    line1: line1 || part("premise") || (place.formattedAddress || "").split(",")[0],
    line2: part("subpremise") ? `#${part("subpremise")}` : "",
    city: part("locality") || part("postal_town") || part("sublocality") || part("administrative_area_level_2"),
    state: part("administrative_area_level_1", true),
    postalCode: part("postal_code"),
    formatted: place.formattedAddress || "",
    latitude: place.location?.latitude,
    longitude: place.location?.longitude
  };
}

// An address (string or { line1, city, postalCode }) → { latitude, longitude }, or null.
export async function googleGeocode(env, address, state = "CA") {
  const text = typeof address === "string" ? address : `${address.line1}, ${address.city}, ${state} ${address.postalCode}`;
  const params = new URLSearchParams({ address: text, region: "us", key: env.GOOGLE_MAPS_API_KEY });
  const data = await google(env, `https://maps.googleapis.com/maps/api/geocode/json?${params}`);
  const location = data.status === "OK" ? data.results?.[0]?.geometry?.location : null;
  return location && Number.isFinite(location.lat) && Number.isFinite(location.lng) ? { latitude: location.lat, longitude: location.lng } : null;
}

/*
  The routes both workers share, under a prefix:
    GET <prefix>/config                     { provider }
    GET <prefix>/suggest?q=…&session=…      { suggestions }
    GET <prefix>/place?id=…&session=…       { address }
  Returns null for any other path.
*/
export async function handleAddressRoute(env, url, prefix) {
  const path = url.pathname.slice(prefix.length);
  if (path === "/config") return { provider: await activeProvider(env) };
  if (path !== "/suggest" && path !== "/place") return null;
  if ((await activeProvider(env)) !== "google") return { provider: "osm", suggestions: [] };
  if (path === "/suggest") return { suggestions: await suggestAddresses(env, url.searchParams.get("q"), url.searchParams.get("session")) };
  return { address: await addressDetails(env, url.searchParams.get("id"), url.searchParams.get("session")) };
}
