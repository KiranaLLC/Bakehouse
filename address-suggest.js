/*
==================================================
ADDRESS SUGGESTIONS (order page)

When the admin page's Calendar › Address lookup is
set to Google Maps, typing in Street address shows
real addresses to pick from; picking one fills in
the street, apartment, city and ZIP code. With
OpenStreetMap chosen nothing changes: the fields
work as plain inputs.

The worker talks to Google (the key never reaches
this page). One session token covers the typing
and the pick, so Google bills it as one lookup.
==================================================
*/

const DELAY_MS = 220;

function newSession() {
  return (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^A-Za-z0-9-]/g, "");
}

/*
  input: the Street address field.
  baseUrl: the worker's address routes, e.g. https://…/api/address
  onPick(address): fill the form from
    { line1, line2, city, state, postalCode }.
*/
export async function attachAddressSuggestions(input, baseUrl, onPick) {
  try {
    const response = await fetch(`${baseUrl}/config`);
    if (!response.ok || (await response.json()).provider !== "google") return false;
  } catch {
    return false;
  }

  const wrap = input.parentElement;
  wrap.classList.add("address-suggest");
  const list = document.createElement("ul");
  list.className = "address-suggestions";
  list.id = `${input.id}-suggestions`;
  list.setAttribute("role", "listbox");
  list.hidden = true;
  wrap.append(list);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");
  // The browser's own saved-address menu would sit on top of ours.
  input.setAttribute("autocomplete", "off");

  let session = newSession();
  let timer;
  let asked = 0;
  let items = [];
  let active = -1;

  const close = () => {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  };

  const mark = () => {
    [...list.children].forEach((li, i) => li.classList.toggle("is-active", i === active));
    if (active >= 0) input.setAttribute("aria-activedescendant", list.children[active].id);
    else input.removeAttribute("aria-activedescendant");
  };

  const pick = async item => {
    close();
    input.value = item.main;
    try {
      const response = await fetch(`${baseUrl}/place?id=${encodeURIComponent(item.id)}&session=${session}`);
      const { address } = await response.json();
      if (address) onPick(address);
    } catch {
      // The street name is in; the customer can finish the rest by hand.
    }
    session = newSession();
  };

  const show = suggestions => {
    items = suggestions;
    list.replaceChildren(...suggestions.map((item, i) => {
      const li = document.createElement("li");
      li.id = `${list.id}-${i}`;
      li.setAttribute("role", "option");
      const main = document.createElement("strong");
      main.textContent = item.main;
      const rest = document.createElement("span");
      rest.textContent = item.secondary;
      li.append(main, rest);
      li.addEventListener("mousedown", event => event.preventDefault());
      li.addEventListener("click", () => pick(item));
      return li;
    }));
    if (suggestions.length) {
      const note = document.createElement("li");
      note.className = "address-suggestions-credit";
      note.setAttribute("role", "presentation");
      note.textContent = "Powered by Google";
      list.append(note);
    }
    list.hidden = !suggestions.length;
    input.setAttribute("aria-expanded", String(Boolean(suggestions.length)));
    active = -1;
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const query = input.value.trim();
    if (query.length < 3) { close(); return; }
    timer = setTimeout(async () => {
      const mine = ++asked;
      try {
        const response = await fetch(`${baseUrl}/suggest?q=${encodeURIComponent(query)}&session=${session}`);
        const { suggestions = [] } = await response.json();
        if (mine === asked && document.activeElement === input) show(suggestions);
      } catch {
        close();
      }
    }, DELAY_MS);
  });

  input.addEventListener("keydown", event => {
    if (list.hidden) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      active = event.key === "ArrowDown" ? Math.min(items.length - 1, active + 1) : Math.max(0, active - 1);
      mark();
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      pick(items[active]);
    } else if (event.key === "Escape") {
      close();
    }
  });

  input.addEventListener("blur", close);
  return true;
}
