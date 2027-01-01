/*
  The bakery's private orders page, served by the worker at /admin
  (see admin.js). One self-contained page: no outside scripts, fonts or
  images, so nothing else ever sees the orders.

  Written as a String.raw template, so the page's own script below avoids
  backticks and dollar-brace.
*/

export const ADMIN_PAGE = String.raw`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Orders · Kirana Bakehouse</title>
<link rel="icon" href="/icons/orders.svg" type="image/svg+xml">
<link rel="icon" href="/icons/orders-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-title" content="Kirana Orders">
<style>
  :root {
    --cream: #f0e7c8;
    --paper: #fbf7ea;
    --terracotta: #b32000;
    --deep-brown: #4d1a00;
    --ink: #2a1a10;
    --muted: #7a6a5a;
    --line: #e2d6b5;
    --good: #2f6b2f;
    --warn: #9a5b00;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--cream);
    color: var(--ink);
    font: 16px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  header {
    background: var(--deep-brown);
    color: var(--cream);
    position: sticky;
    top: 0;
    z-index: 2;
  }
  /* The header and its tabs keep one width on every tab, so nothing jumps. */
  header .bar, header .tabs { max-width: 1200px; margin: 0 auto; padding: 0 16px; }
  header .bar { display: flex; align-items: center; gap: 12px; padding-top: 12px; padding-bottom: 10px; }
  header h1 { font-size: 1.05rem; margin: 0; flex: 1; font-weight: 600; }
  header button { background: none; border: 1px solid rgba(240,231,200,.5); color: var(--cream); border-radius: 999px; padding: 6px 12px; font: inherit; font-size: .85rem; cursor: pointer; }
  main { max-width: 720px; margin: 0 auto; padding: 16px; }
  [hidden] { display: none !important; }

  .card { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 16px; margin-bottom: 12px; }

  /* Sign in */
  .signin { max-width: 360px; margin: 12vh auto 0; }
  .signin h2 { margin: 0 0 4px; color: var(--deep-brown); }
  .signin p { margin: 0 0 16px; color: var(--muted); }
  .signin input { width: 100%; padding: 12px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: white; margin-bottom: 12px; }
  .primary { width: 100%; padding: 12px; font: inherit; font-weight: 600; border: 0; border-radius: 999px; background: var(--terracotta); color: white; cursor: pointer; }
  .primary:disabled { opacity: .6; cursor: default; }
  .error { color: var(--terracotta); margin: 0 0 12px; }

  /* Tabs: a row of links along the bottom of the header. More fit as
     they're added; on narrow screens the row scrolls sideways. */
  header .tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
  header .tabs::-webkit-scrollbar { display: none; }
  header .tabs button { flex: 0 0 auto; padding: 10px 14px 12px; font: inherit; font-weight: 600; font-size: .95rem; white-space: nowrap; border: 0; border-bottom: 3px solid transparent; border-radius: 0; background: none; color: rgba(240, 231, 200, .7); cursor: pointer; }
  header .tabs button:hover { color: var(--cream); }
  header .tabs button[aria-selected="true"] { color: var(--cream); border-bottom-color: #e9c76a; }
  header .tabs .sep { flex: 0 0 1px; margin: 12px 8px 14px; background: rgba(240, 231, 200, .25); }

  .summary { color: var(--muted); margin: 0 0 16px; }

  /* Gift cards */
  .gift-card { padding: 14px 16px; }
  .gift-card.used { opacity: .65; }
  .gift-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .gift-code { font: 700 1.05rem ui-monospace, Menlo, Consolas, monospace; letter-spacing: .04em; color: var(--deep-brown); }
  .gift-balance { margin: 6px 0 8px; }
  .gift-balance strong { font-size: 1.3rem; color: var(--good); }
  .gift-card.used .gift-balance strong { color: var(--muted); }
  .gift-card dl { margin: 0 0 8px; display: grid; grid-template-columns: max-content 1fr; gap: 3px 12px; font-size: .92rem; }
  .gift-card dt { color: var(--muted); }
  .gift-card dd { margin: 0; overflow-wrap: anywhere; }
  .gift-actions { display: flex; gap: 16px; flex-wrap: wrap; }
  .gift-waiting { background: #fff4d6; border: 1px solid #e6c77a; color: #7a5200; border-radius: 10px; padding: 8px 12px; margin: 0 0 12px; font-weight: 600; }
  .badge.cancelled { color: var(--terracotta); }
  .linkish.danger { color: var(--terracotta); }
  .gift-issue { padding: 12px 16px; margin-bottom: 14px; }
  .gift-issue summary { font-weight: 700; cursor: pointer; color: var(--deep-brown); }
  .gift-issue[open] summary { margin-bottom: 8px; }
  .issue-field { margin-bottom: 10px; }
  .issue-field label { display: block; font-weight: 600; font-size: .92rem; margin-bottom: 4px; }
  .issue-field input, .issue-field textarea { width: 100%; padding: 10px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
  .issue-field .muted { font-size: .85rem; }
  .issue-send { display: flex; align-items: center; gap: 8px; margin: 6px 0 10px; font-weight: 600; }
  .issue-done { color: var(--good); font-weight: 600; margin: 0 0 12px; }

  /* Past orders */
  .past-search { width: 100%; padding: 12px 14px; font: inherit; border: 1px solid var(--line); border-radius: 10px; background: #fff; margin-bottom: 8px; }
  .card.past { padding: 14px 16px; }
  .past-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .past-top h3 { margin: 0; font-size: 1.05rem; }
  .card.past .items { margin: 6px 0 4px; font-weight: 600; }
  .past-when { margin: 0 0 8px; color: var(--good); font-size: .9rem; font-weight: 600; }
  .empty { text-align: center; color: var(--muted); padding: 40px 16px; }

  /* Day headings */
  .day { margin: 24px 0 8px; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .day:first-child { margin-top: 0; }
  .day h2 { font-size: 1.1rem; margin: 0; color: var(--deep-brown); }
  .day span { color: var(--muted); font-size: .9rem; white-space: nowrap; }
  .past-due h2 { color: var(--warn); }
  .badge { display: inline-block; font-size: .75rem; font-weight: 600; color: var(--warn); border: 1px solid currentColor; border-radius: 999px; padding: 1px 8px; margin-left: 6px; vertical-align: middle; }
  .badge.invoice { color: var(--deep-brown); }
  .badge.unpaid { color: var(--terracotta); }
  .badge.pickup { color: var(--good); }
  .badge.new-customer { color: white; background: var(--good); border-color: var(--good); }
  .badge.repeat { color: white; background: var(--deep-brown); border-color: var(--deep-brown); }
  .badge.delivery { color: var(--terracotta); }
  .prep-part h4 .badge { margin-left: 0; }

  /* Drops */
  .drops-toolbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; }
  .drops-toolbar .primary { width: auto; padding: 10px 18px; }
  .drops-toolbar .count { color: var(--muted); font-size: .95rem; }
  .drop h3 { margin: 0 0 4px; font-size: 1.05rem; }
  .drop .where { margin: 0 0 8px; color: var(--muted); font-size: .95rem; }
  .status { display: inline-block; font-size: .78rem; font-weight: 700; border-radius: 999px; padding: 2px 10px; margin: 0 0 10px; }
  .status.open { background: #e3f0e3; color: var(--good); }
  .status.upcoming { background: #fbefd9; color: var(--warn); }
  .status.sold_out { background: #f6dcd5; color: var(--terracotta); }
  .status.closed, .status.cancelled { background: #ece6d6; color: var(--muted); }
  .meter { height: 8px; border-radius: 999px; background: var(--line); overflow: hidden; margin: 6px 0 4px; }
  .meter span { display: block; height: 100%; background: var(--deep-brown); }
  .drop-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .drop-actions > * { padding: 8px 14px; font: inherit; font-size: .9rem; font-weight: 600; border-radius: 999px; border: 1.5px solid var(--deep-brown); background: white; color: var(--deep-brown); text-decoration: none; cursor: pointer; }
  .drop-actions .quiet { border-color: var(--line); color: var(--muted); }
  .drop-customers { margin-top: 12px; font-size: .95rem; }
  .drop-customers summary { cursor: pointer; font-weight: 600; color: var(--deep-brown); width: fit-content; }
  .drop-customers ul { list-style: none; margin: 8px 0 0; padding: 0; }
  .drop-customers li { display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 6px 0; border-top: 1px solid var(--line); }
  .drop-customers .who { font-weight: 600; min-width: 10em; }
  .drop-customers .email { color: var(--muted); overflow-wrap: anywhere; }
  .drop-form { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px 12px; }
  .drop-form label { display: block; font-size: .85rem; color: var(--muted); margin-bottom: 4px; }
  .drop-form input, .drop-form textarea { width: 100%; min-width: 0; padding: 9px 10px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: white; }
  .drop-form .wide { grid-column: 1 / -1; }
  .drop-form .buttons { grid-column: 1 / -1; display: flex; gap: 8px; }
  .drop-form .buttons .primary { width: auto; padding: 10px 20px; }
  .drop-form .check { grid-column: 1 / -1; display: flex; gap: 10px; align-items: flex-start; font-size: .95rem; color: var(--ink); margin: 2px 0 4px; }
  .drop-form .check input { width: 20px; height: 20px; flex: none; margin: 1px 0 0; accent-color: var(--terracotta); }
  .drop-form .check small { display: block; color: var(--muted); font-size: .82rem; margin-top: 2px; }
  .subscribers { list-style: none; margin: 0; padding: 0; }
  .subscribers li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
  .subscribers li:last-child { border-bottom: 0; }


  /* Calendar tab: the month on the left, the chosen day on the right. */
  .cal-layout { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 20px; align-items: start; }
  .schedule-strip { display: flex; align-items: center; gap: 10px; padding: 10px 12px 10px 16px; font-size: .95rem; }
  .schedule-strip .facts { flex: 1; display: flex; flex-wrap: wrap; gap: 2px 10px; }
  #day-panel { scroll-margin-top: 72px; }
  .schedule-strip strong { color: var(--deep-brown); }
  .schedule-strip .sep { color: var(--line); }
  .pill { padding: 8px 14px; font: inherit; font-size: .9rem; font-weight: 600; border-radius: 999px; border: 1.5px solid var(--deep-brown); background: white; color: var(--deep-brown); cursor: pointer; text-decoration: none; }
  .pill.quiet { border-color: var(--line); color: var(--muted); }
  .settings-grid .card > h2, .address-lookup h3 { font-size: 1.25rem; margin: 0 0 4px; color: var(--deep-brown); }
  .settings-grid .card > .sub, .address-lookup .sub { margin: 0 0 14px; color: var(--muted); font-size: .95rem; }
  .settings-grid .note { margin: 0 0 12px; padding: 8px 12px; border-radius: 10px; background: #e3f0e3; color: #2f6b2f; font-weight: 600; }
  .settings-head h2 { margin: 0; }
  .settings-head .sub { margin: 4px 0 14px; }
  .settings-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; align-items: start; }
  .settings-grid .card { margin: 0; }
  .address-lookup h3 { margin: 0 0 2px; font-size: 1.05rem; color: var(--deep-brown); }
  .address-lookup .providers { display: grid; gap: 8px; margin: 10px 0 6px; }
  .address-lookup .provider { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 12px; background: white; cursor: pointer; }
  .address-lookup .provider.on { border-color: var(--deep-brown); background: #fbf6e6; }
  .address-lookup .provider input { margin-top: 3px; accent-color: var(--deep-brown); }
  .address-lookup .provider span { display: grid; gap: 2px; }
  .address-lookup .provider small { color: var(--muted); }
  .addr-suggest { position: relative; }
  .addr-list { position: absolute; z-index: 30; left: 0; right: 0; top: 100%; margin: 4px 0 0; padding: 6px; list-style: none; background: white; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 28px rgba(42, 26, 16, .16); }
  .addr-list li { display: grid; padding: 8px 10px; border-radius: 8px; cursor: pointer; }
  .addr-list li small { color: var(--muted); }
  .addr-list li.on, .addr-list li:hover { background: var(--cream); }
  .pill.quiet.danger { color: var(--terracotta); border-color: #e7b8a8; }
  .pill.good { border-color: var(--good); color: var(--good); }
  .pill.go { background: var(--terracotta); border-color: var(--terracotta); color: white; }
  .pill:disabled { opacity: .6; cursor: default; }
  .month-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
  .month-head h2 { margin: 0; font-size: 1.25rem; color: var(--deep-brown); flex: 1; }
  .month-head button { width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: white; color: var(--deep-brown); font: inherit; font-size: 1.1rem; cursor: pointer; }
  .month-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
  .month-dow { text-align: center; font-size: .75rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .month-day { min-height: 88px; background: white; border: 1px solid var(--line); border-radius: 10px; padding: 6px 7px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; font: inherit; text-align: left; color: var(--ink); cursor: pointer; min-width: 0; }
  .month-day .n { font-weight: 700; font-size: .92rem; }
  .month-day.past { background: transparent; border-color: transparent; }
  .month-day.past .n { color: #b9ab92; }
  .month-day.today .n { background: var(--deep-brown); color: var(--cream); border-radius: 999px; padding: 0 7px; }
  .month-day.off { background: repeating-linear-gradient(135deg, #f6efda, #f6efda 6px, #efe6cc 6px, #efe6cc 12px); }
  .month-day.chosen { outline: 3px solid var(--terracotta); outline-offset: -1px; }
  .month-blank { min-height: 1px; }
  .tag { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .72rem; font-weight: 700; border-radius: 6px; padding: 1px 6px; }
  .tag.del { background: #e3f0e3; color: var(--good); }
  .month-day .tag { font-size: .66rem; padding: 2px 5px; white-space: normal; line-height: 1.15; text-align: left; }
  .tag.pick { background: #dfe9f4; color: #2f5d8a; }
  .tag.extra { background: #fbefd9; color: var(--warn); }
  .tag.off { color: var(--muted); padding-left: 0; }
  /* Not choosable on the order page right now: outlined, not filled. */
  .tag.later { background: transparent; box-shadow: inset 0 0 0 1px currentColor; opacity: .7; font-weight: 600; }
  .month-day .dots i.later { background: transparent; box-shadow: inset 0 0 0 1.5px var(--good); }
  .month-day .dots i.p.later { box-shadow: inset 0 0 0 1.5px #2f5d8a; }
  .month-day .top { display: flex; align-items: center; justify-content: space-between; gap: 4px; align-self: stretch; }
  .month-day.live { background: #e9f4e4; border-color: #9cc79a; }
  .live-badge { font-size: .6rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: white; background: var(--good); border-radius: 999px; padding: 1px 6px; line-height: 1.4; }
  .live-chip { display: inline-block; font-size: .78rem; font-weight: 700; border-radius: 999px; padding: 2px 10px; background: #e3f0e3; color: var(--good); }
  .live-chip.not { background: #ece6d6; color: var(--muted); }
  .month-legend .sw.outline { background: transparent !important; box-shadow: inset 0 0 0 1.5px var(--good); border: 0; }
  .month-legend .sw.live { background: #e9f4e4; border-color: #9cc79a; }
  /* Orders booked, at the foot of the day: a truck for deliveries, a bag for pickups. */
  .month-day .counts { display: grid; gap: 1px; margin-top: auto; align-self: stretch; font-size: .74rem; line-height: 1.25; }
  .month-day .kinds { display: flex; gap: 8px; }
  .month-day .count { display: inline-flex; align-items: center; gap: 3px; color: var(--ink); }
  .month-day .count b { font-weight: 800; font-size: .8rem; }
  .month-day .count::before { content: ""; flex: 0 0 14px; height: 14px; background: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .month-day .count.by-delivery::before, .legend-count.by-delivery::before { color: var(--good); }
  .month-day .count.by-pickup::before { color: #2f5d8a; }
  .month-day .loaves { color: var(--muted); }
  .legend-count { display: inline-flex; align-items: center; gap: 4px; }
  .legend-count::before { content: ""; width: 14px; height: 14px; background: currentColor; -webkit-mask: var(--icon) center / contain no-repeat; mask: var(--icon) center / contain no-repeat; }
  .legend-count.by-pickup::before { color: #2f5d8a; }
  .count.by-delivery { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M2 6a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v2h3.4a1 1 0 0 1 .8.4l2.6 3.4a1 1 0 0 1 .2.6V16a1 1 0 0 1-1 1h-1.1a3 3 0 0 1-5.8 0H9.9a3 3 0 0 1-5.8 0H3a1 1 0 0 1-1-1zm4 11a1 1 0 1 0 2 0 1 1 0 0 0-2 0zm10 0a1 1 0 1 0 2 0 1 1 0 0 0-2 0zm-1-7v3h5l-2.3-3z'/%3E%3C/svg%3E"); }
  .count.by-pickup { --icon: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M8 7V6a4 4 0 0 1 8 0v1h3a1 1 0 0 1 1 .9l1 12A1 1 0 0 1 20 21H4a1 1 0 0 1-1-1.1l1-12A1 1 0 0 1 5 7zm2 0h4V6a2 2 0 0 0-4 0z'/%3E%3C/svg%3E"); }
  .month-day .dots { display: none; gap: 3px; margin-top: auto; }
  .month-day .dots i { width: 7px; height: 7px; border-radius: 50%; display: block; }
  .dots i.d { background: var(--good); } .dots i.p { background: #2f5d8a; } .dots i.o { background: var(--terracotta); }
  .month-legend { display: flex; gap: 6px 14px; flex-wrap: wrap; align-items: center; margin-top: 12px; font-size: .85rem; color: var(--muted); }
  .month-legend .sw { display: inline-block; width: 14px; height: 14px; border-radius: 4px; vertical-align: -2px; margin-right: 5px; border: 1px solid var(--line); }
  .month-legend .notify { margin-left: auto; }
  .day-panel h2 { margin: 0; font-size: 1.3rem; color: var(--deep-brown); }
  .day-panel .sub { margin: 2px 0 14px; color: var(--muted); }
  .panel-section { border-top: 1px solid var(--line); padding-top: 14px; margin-top: 14px; }
  .panel-section > h3 { margin: 0 0 10px; font-size: .8rem; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
  .switch-row { display: flex; align-items: center; gap: 8px 12px; flex-wrap: wrap; }
  .seg { display: inline-flex; border: 1.5px solid var(--deep-brown); border-radius: 999px; overflow: hidden; }
  .seg button { border: 0; background: white; color: var(--deep-brown); font: inherit; font-weight: 600; padding: 8px 16px; font-size: .92rem; cursor: pointer; white-space: nowrap; }
  .seg button[aria-pressed="true"] { background: var(--good); color: white; }
  .seg button.off[aria-pressed="true"] { background: var(--muted); }
  .seg button:disabled { cursor: default; }
  .hint { font-size: .88rem; color: var(--muted); margin: 8px 0 0; }
  .bake-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .bake-chips span { background: white; border: 1px solid var(--line); border-radius: 999px; padding: 3px 10px; font-size: .9rem; font-weight: 600; }
  .bake-chips b { color: var(--terracotta); }
  .add-pickup { width: 100%; padding: 12px; border: 1.5px dashed var(--deep-brown); background: transparent; border-radius: 10px; font: inherit; font-weight: 600; color: var(--deep-brown); cursor: pointer; }
  .pickup-box { background: white; border: 1px solid var(--line); border-left: 4px solid #2f5d8a; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; }
  .pickup-box .when { font-weight: 700; margin: 0; }
  .pickup-box .where { margin: 0; color: var(--muted); font-size: .92rem; }
  .pickup-box .status { margin: 0 0 6px; }
  .pickup-box.cancelled { border-left-color: var(--line); opacity: .75; }
  .day-panel .card { background: white; }
  .day-panel .drop-form { padding: 0; border: 0; background: none; margin: 0; }
  .day-panel .drop-form h3 { margin: 0 0 2px; font-size: 1rem; color: var(--deep-brown); }
  .day-panel .drop-form + .add-pickup, .day-panel .pickup-box + .drop-form { margin-top: 12px; }
  .weekday-picks { display: flex; gap: 6px; flex-wrap: wrap; }
  .weekday-picks button { width: 52px; padding: 9px 0; border-radius: 10px; border: 1.5px solid var(--line); background: white; font: inherit; font-weight: 700; color: var(--muted); cursor: pointer; }
  .weekday-picks button[aria-pressed="true"] { border-color: var(--good); background: #e3f0e3; color: var(--good); }
  .settings-form label { display: block; font-weight: 600; font-size: .9rem; margin: 0 0 6px; }
  .settings-form .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 14px 0; }
  .settings-form input { width: 100%; padding: 10px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: #fff; }
  .row-buttons { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
  /* Phones: the day goes under the month, and each day shows dots. */
  @media (max-width: 760px) {
    .cal-layout { grid-template-columns: 1fr; }
    .month-grid { gap: 4px; }
    .month-day { min-height: 50px; padding: 4px; align-items: center; }
    .month-day .tag, .month-day .counts, .live-badge { display: none; }
    .month-day .top { justify-content: center; }
    .month-day .dots { display: flex; }
    .month-legend .notify { margin-left: 0; }
  }

  /* Prep */
  .prep-list { list-style: none; margin: 0; padding: 0; }
  .prep-part { margin-top: 16px; padding-top: 12px; border-top: 2px solid var(--line); }
  body.wide main { max-width: 1200px; }
  .prep-day .day { flex-direction: column; align-items: flex-start; gap: 2px; }
  .prep-part.only { margin-top: 0; padding-top: 0; border-top: 0; }
  .prep-part.only .prep-list li { padding: 10px 0; font-size: 1rem; }
  .prep-part.only .prep-list .count { font-size: 1.15rem; }
  .prep-part h4 { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 4px; font-size: .95rem; }
  .prep-part h4 .muted { font-weight: 400; color: var(--muted); font-size: .85rem; }
  .prep-part .prep-list li { padding: 6px 0; font-size: .95rem; }
  .prep-part .prep-list .count { font-size: 1rem; }
  .prep-heading { margin: 0 0 4px; font-size: .95rem; color: var(--muted); font-weight: 600; }
  .prep-list li { display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid var(--line); }
  .prep-list li:last-child { border-bottom: 0; }
  .prep-list .count { font-weight: 700; font-size: 1.15rem; color: var(--deep-brown); min-width: 2.5ch; text-align: right; }
  .prep-total { display: flex; justify-content: space-between; font-weight: 700; padding-top: 10px; margin-top: 4px; border-top: 2px solid var(--deep-brown); }

  /* Orders */
  .order h3 { margin: 0 0 2px; font-size: 1.05rem; }
  .order .items { margin: 0 0 10px; font-weight: 600; color: var(--deep-brown); }
  .order dl, .card.past dl { margin: 0 0 14px; display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; font-size: .95rem; }
  .order dt, .card.past dt { color: var(--muted); }
  .order dd, .card.past dd { margin: 0; overflow-wrap: anywhere; }
  .order a, .card.past a { color: var(--terracotta); }
  .order-actions { display: flex; gap: 8px; }
  .order-actions > * { flex: 1; padding: 12px; font: inherit; font-weight: 600; text-align: center; text-decoration: none; border-radius: 999px; cursor: pointer; }
  .deliver { border: 2px solid var(--good); background: white; color: var(--good); }
  .deliver:disabled { opacity: .6; cursor: default; }
  .sent-note { margin: 8px 0 0; font-size: .85rem; color: var(--muted); }
  .badge.moved { color: #8a5a00; }
  .move-note { margin: -4px 0 10px; font-size: .9rem; color: var(--muted); font-style: italic; }
  .move-label { display: block; font-weight: 600; margin-bottom: 6px; }
  .part-editor select, .part-editor input[type=date] { width: 100%; padding: 10px; font: inherit; border: 1px solid var(--line); border-radius: 8px; background: #fff; margin-bottom: 6px; }
  .move-hint { min-height: 1em; }
  .move-done { color: var(--good) !important; font-weight: 600; }
  .part-list { list-style: none; margin: 0 0 12px; padding: 0; }
  .part-list li { display: flex; align-items: baseline; gap: 8px; padding: 3px 0; font-weight: 600; }
  .part-list .mark { width: 1.1em; flex: none; text-align: center; }
  .part-list li.some .mark, .part-list li.todo .mark { width: 12px; height: 12px; margin: 0 2px; border-radius: 50%; border: 2px solid #8a5a00; align-self: center; }
  .part-list li.some .mark { background: linear-gradient(90deg, #8a5a00 50%, transparent 50%); }
  .part-list li.todo .mark { border-color: var(--muted); }
  .part-list .what { flex: 1; }
  .part-list .status { font-size: .85rem; font-weight: 500; color: var(--muted); white-space: nowrap; }
  .part-list li.done { color: var(--good); }
  .part-list li.done .what { text-decoration: line-through; }
  .part-list li.done .status { color: var(--good); }
  .part-list li.some .status { color: #8a5a00; }
  .part-note { margin: -4px 0 10px; font-size: .9rem; color: var(--good); font-weight: 600; }
  .part-toggle { display: block; margin: 10px auto 0; background: none; border: 0; padding: 4px; font: inherit; font-size: .9rem; color: var(--terracotta); text-decoration: underline; cursor: pointer; }
  .part-editor { margin-top: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; }
  .part-editor p { margin: 0 0 8px; font-size: .9rem; color: var(--muted); }
  .part-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; }
  .part-row label { flex: 1; }
  .part-row input { width: 64px; padding: 8px; font: inherit; text-align: center; border: 1px solid var(--line); border-radius: 8px; }
  .part-row .of { color: var(--muted); font-size: .9rem; min-width: 3.5ch; }
  .part-buttons { display: flex; gap: 8px; margin-top: 10px; }
  .part-buttons button { flex: 1; padding: 10px; font: inherit; font-weight: 600; border-radius: 999px; cursor: pointer; border: 2px solid var(--good); background: white; color: var(--good); }
  .part-buttons .cancel { border-color: var(--line); color: var(--muted); }
  .done { border-color: var(--good); }
  .done p { margin: 0 0 6px; color: var(--good); font-weight: 600; }
  .done .actions { display: flex; gap: 16px; flex-wrap: wrap; font-size: .95rem; }
  .done a { color: var(--terracotta); }
  .overdue { border: 2px solid var(--terracotta); background: #fdf0e8; }
  .overdue h3 { margin: 0 0 8px; font-size: 1rem; color: var(--terracotta); }
  .overdue ul { list-style: none; margin: 0; padding: 0; }
  .overdue li { padding: 4px 0; }
  .overdue h3.again { margin-top: 14px; }
  .overdue .card { margin: 10px 0 0; }
  .linkish { background: none; border: 0; padding: 0; font: inherit; color: var(--terracotta); text-decoration: underline; cursor: pointer; }

  /* Menu */
  .menu-note { margin: 0 0 12px; color: var(--good); font-weight: 600; }
  .menu-item { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 14px; align-items: start; }
  .menu-thumb { width: 104px; aspect-ratio: 4 / 5; border-radius: 10px; overflow: hidden; background: #efe4c4; }
  .menu-thumb img, .menu-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .menu-tile { display: flex; align-items: center; justify-content: center; text-align: center; height: 100%; padding: 8px; font-weight: 700; font-size: .85rem; color: var(--deep-brown); }
  .menu-item h3 { margin: 0 0 4px; font-size: 1.05rem; color: var(--deep-brown); }
  .menu-item h3 .badge:first-of-type { margin-left: 8px; }
  .menu-item .price { margin: 0 0 4px; font-weight: 700; }
  .menu-item .price span { font-weight: 400; color: var(--muted); font-size: .88rem; }
  .menu-item .desc { margin: 0 0 4px; }
  .menu-item .ingr { margin: 0; color: var(--muted); font-size: .85rem; }
  .menu-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; border-top: 1px solid var(--line); padding-top: 10px; }
  .menu-actions .order { display: flex; gap: 6px; margin-left: auto; }
  .menu-actions .order button { width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line); background: white; color: var(--deep-brown); font: inherit; cursor: pointer; }
  .menu-actions .order button:disabled { opacity: .35; cursor: default; }
  .badge.vegan { color: var(--good); }
  .badge.ribbon { color: #8a6500; }
  .menu-form { margin-bottom: 12px; }
  .menu-form h3 { grid-column: 1 / -1; margin: 0; color: var(--deep-brown); }
  .menu-editor { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 24px; align-items: start; }
  .menu-editor .drop-form { padding: 0; border: 0; background: none; margin: 0; }
  .menu-editor .buttons { flex-wrap: wrap; }
  .menu-editor .buttons button { flex: 0 0 auto; white-space: nowrap; }
  .menu-editor-side { position: sticky; top: 120px; }
  .menu-editor-side .label { display: block; font-size: .85rem; color: var(--muted); margin-bottom: 6px; }
  /* A copy of the order page's card, so what you see is what customers see. */
  .card-preview { position: relative; width: 340px; max-width: 100%; background: #f7f0d9; border: 1px solid rgba(77, 26, 0, .2); border-radius: 14px; overflow: hidden; }
  .card-preview .photo { position: relative; aspect-ratio: 4 / 5; overflow: hidden; background: #efe4c4; cursor: grab; touch-action: none; user-select: none; }
  .card-preview .photo.dragging { cursor: grabbing; }
  .card-preview .photo img { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; -webkit-user-drag: none; }
  .card-preview .photo .empty-photo { display: flex; height: 100%; align-items: center; justify-content: center; text-align: center; padding: 20px; color: var(--muted); font-weight: 600; }
  .card-preview .vegan { position: absolute; top: 12px; right: 12px; z-index: 1; padding: 6px 12px 5px; border-radius: 999px; background: #2f6b3a; color: #fff; font-size: .8rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; line-height: 1; box-shadow: 0 2px 8px rgba(0, 0, 0, .3); pointer-events: none; }
  .card-preview .ribbon { position: absolute; top: 46px; left: -58px; z-index: 1; width: 250px; padding: 7px 0 6px; transform: rotate(-45deg); background: linear-gradient(90deg, #b8892e, #f6dc8a 45%, #e9c76a 60%, #b8892e); color: #2a1a10; text-align: center; text-transform: uppercase; line-height: 1; box-shadow: 0 3px 10px rgba(0, 0, 0, .35); pointer-events: none; }
  .card-preview .ribbon .big { display: block; font-size: 1.15rem; font-weight: 800; letter-spacing: .08em; }
  .card-preview .ribbon .small { display: block; margin-top: 3px; font-size: .66rem; font-weight: 700; letter-spacing: .14em; }
  .card-preview .info { padding: 22px; }
  .card-preview .name { margin: 0 0 8px; font-size: 1.35rem; color: #4d1a00; font-weight: 700; }
  .card-preview .desc { margin: 0 0 12px; color: #7a6a5a; font-size: .95rem; }
  .card-preview .ingr-toggle { padding: 0; border: 0; background: none; color: #4d1a00; font: inherit; font-size: .9rem; font-style: italic; text-decoration: underline; cursor: pointer; margin-bottom: 12px; }
  .card-preview .ingr { margin: -6px 0 12px; color: #7a6a5a; font-size: .88rem; line-height: 1.5; }
  .card-preview .price { margin: 0 0 18px; color: #b32000; font-size: 1.15rem; font-weight: 600; }
  .card-preview .qty { display: flex; align-items: center; gap: 12px; }
  .card-preview .qty span { width: 38px; height: 38px; border-radius: 50%; border: 1px solid #4d1a00; display: inline-flex; align-items: center; justify-content: center; color: #4d1a00; font-size: 1.2rem; }
  .card-preview .qty span.off { opacity: .35; }
  .photo-tools { margin-top: 12px; }
  .photo-tools .row { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center; }
  .photo-tools .zoom { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; margin: 12px 0 4px; }
  .photo-tools .zoom button { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); background: white; color: var(--deep-brown); font: inherit; font-weight: 700; cursor: pointer; }
  .photo-tools input[type="range"] { width: 100%; padding: 0; border: 0; background: none; accent-color: var(--terracotta); }
  .photo-tools .percent { font-variant-numeric: tabular-nums; font-size: .88rem; color: var(--muted); min-width: 3.2em; text-align: right; }
  .photo-status { font-size: .88rem; color: var(--muted); }
  .menu-form .hint { margin: 4px 0 0; }
  .menu-heading { display: flex; align-items: baseline; gap: 10px; margin: 26px 0 6px; }
  .menu-heading.first { margin-top: 4px; }
  .menu-heading h2 { margin: 0; font-size: 1.2rem; color: var(--deep-brown); }
  .menu-heading .count { font-weight: 700; color: var(--muted); }
  .menu-heading .live, .menu-heading .gone { align-self: center; font-size: .7rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; border-radius: 999px; padding: 2px 9px; }
  .menu-heading .live { color: white; background: var(--good); }
  .menu-heading .gone { color: var(--muted); border: 1px solid var(--muted); padding: 1px 8px; }
  .menu-intro { margin: 0 0 12px; color: var(--muted); font-size: .9rem; }
  .menu-item.past { background: #f5efdd; }
  .menu-item.past .menu-thumb { filter: grayscale(.85); opacity: .75; }
  .menu-item.past h3 { color: var(--muted); }
  .bring-back { font: inherit; font-weight: 700; font-size: .9rem; padding: 7px 14px; border-radius: 999px; border: 1.5px solid var(--good); background: white; color: var(--good); cursor: pointer; }
  @media (max-width: 560px) {
    .menu-item { grid-template-columns: 80px minmax(0, 1fr); }
    .menu-thumb { width: 80px; }
  }
  @media (max-width: 760px) {
    .menu-editor { grid-template-columns: 1fr; }
    .menu-editor-side { position: static; }
  }
  /* Bakes */
  .bake-head h2 { margin: 12px 0 2px; }
  .bake-head .muted { margin: 0; }
  .bake-pick { display: flex; gap: 8px; align-items: center; }
  .date-strip { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; flex: 1; padding: 2px; }
  .date-strip::-webkit-scrollbar { display: none; }
  .date-chip { flex: 0 0 auto; scroll-snap-align: start; display: grid; justify-items: center; gap: 1px; min-width: 92px; padding: 8px 12px; font: inherit; border: 1.5px solid var(--line); border-radius: 12px; background: white; color: var(--deep-brown); cursor: pointer; }
  .date-chip:hover { border-color: var(--deep-brown); }
  .date-chip .dc-day { font-size: .72rem; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: var(--muted); }
  .date-chip .dc-date { font-size: 1rem; }
  .date-chip .dc-count { font-size: .78rem; color: var(--muted); }
  .date-chip.past { opacity: .7; }
  .date-chip.on { background: var(--deep-brown); border-color: var(--deep-brown); color: white; opacity: 1; box-shadow: 0 2px 6px rgba(77, 26, 0, .25); }
  .date-chip.on .dc-day, .date-chip.on .dc-count { color: #f2dfc0; }
  .strip-arrow { flex: 0 0 auto; width: 36px; height: 36px; border-radius: 50%; border: 1.5px solid var(--line); background: white; color: var(--deep-brown); font-size: 1.3rem; line-height: 1; cursor: pointer; }
  .strip-arrow:disabled { opacity: .35; cursor: default; }
  .strip-arrow[hidden] { display: none; }
  .bake-scroll { overflow-x: auto; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; margin-bottom: 12px; }
  .bake-table { width: 100%; border-collapse: collapse; font-size: .92rem; }
  .bake-table th, .bake-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: center; vertical-align: middle; white-space: nowrap; }
  .bake-table thead th { font-size: .74rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); font-weight: 700; background: white; white-space: normal; line-height: 1.25; }
  .bake-table thead .th-note { display: block; font-size: .68rem; font-weight: 600; text-transform: none; letter-spacing: 0; }
  @media (min-width: 761px) { .bake-table th, .bake-table td { padding: 8px 6px; } .bake-table th.loaf, .bake-table thead th:first-child { padding-left: 12px; } .time-row .mini { padding: 0 6px; } }
  .bake-table th.loaf, .bake-table thead th:first-child { text-align: left; white-space: normal; min-width: 150px; }
  .bake-table th.loaf span { display: block; font-weight: 700; color: var(--deep-brown); }
  .bake-table th.loaf small { color: var(--muted); font-weight: 400; }
  .bake-table tbody tr.first:not(:first-child) th, .bake-table tbody tr.first:not(:first-child) td { border-top: 2px solid var(--line); }
  /* The row under the pointer (or being typed in) is highlighted with a bar on its left, and the row just changed lights up, so it's clear which loaf you're on. */
  .bake-table tbody tr.done { background: #eef5e8; }
  .bake-table tbody tr > :first-child { box-shadow: inset 4px 0 0 transparent; transition: box-shadow .12s; }
  .bake-table tbody tr:focus-within { background: #f3e6cc; }
  .bake-table tbody tr:focus-within > :first-child { box-shadow: inset 4px 0 0 var(--deep-brown); }
  @media (hover: hover) {
    .bake-table tbody tr:hover { background: #f3e6cc; }
    .bake-table tbody tr.done:hover, .bake-table tbody tr.done:focus-within { background: #dcebd1; }
    .bake-table tbody tr:hover > :first-child { box-shadow: inset 4px 0 0 var(--deep-brown); }
  }
  .bake-table tbody tr.flash > * { animation: bake-flash 1.4s ease-out; }
  @keyframes bake-flash { 0%, 35% { background: #f6d58e; } 100% { background: transparent; } }
  .bake-table tfoot th, .bake-table tfoot td { background: white; border-bottom: 0; }
  .bake-table .qty-cell b { font-size: 1.05rem; }
  .loaf-ticks { display: inline-flex; gap: 8px; }
  .bake-table .tick input { width: 22px; height: 22px; accent-color: var(--good); cursor: pointer; }
  .bake-table input[type=time] { font: inherit; padding: 4px 6px; border: 1px solid var(--line); border-radius: 8px; background: white; }
  .time-row, .counter { display: inline-flex; gap: 6px; align-items: center; }
  .ferment-shown { font: inherit; font-size: .88rem; font-weight: 600; color: var(--deep-brown); background: transparent; border: 1px dashed transparent; border-radius: 8px; padding: 4px 8px; cursor: pointer; white-space: nowrap; }
  .ferment-shown:hover, .ferment-shown:focus-visible { border-color: var(--line); background: white; }
  .bake-table input.ferment-edit { font: inherit; font-size: .85rem; padding: 4px 6px; border: 1.5px solid var(--deep-brown); border-radius: 8px; background: white; color: var(--ink); }
  .mini.quiet { font-weight: 600; color: var(--muted); }
  .counter b { min-width: 34px; display: inline-block; }
  .mini { font: inherit; font-size: .85rem; font-weight: 700; min-width: 30px; height: 30px; padding: 0 8px; border-radius: 8px; border: 1.5px solid var(--line); background: white; color: var(--deep-brown); cursor: pointer; }
  .mini:disabled { opacity: .4; cursor: default; }
  .mini.wide { white-space: nowrap; }
  .bake-actions { margin: 0 0 12px; }
  .add-title h3 { margin: 0; font-size: 1.1rem; color: var(--deep-brown); }
  .add-title .hint { margin: 2px 0 12px; }
  .add-loaves .add-row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .combo { position: relative; flex: 1 1 280px; }
  .combo-input { width: 100%; box-sizing: border-box; font: inherit; font-size: 1rem; padding: 11px 40px 11px 14px; border: 1.5px solid var(--line); border-radius: 12px; background: white; color: var(--ink); }
  .combo-input:focus { outline: none; border-color: var(--deep-brown); box-shadow: 0 0 0 3px rgba(77, 26, 0, .12); }
  .combo.has-pick .combo-input { padding-left: 42px; font-weight: 700; color: var(--deep-brown); border-color: var(--good); background: #f3f8ef; }
  .combo-input::selection { background: rgba(47, 107, 47, .18); }
  .combo-tick { display: none; position: absolute; left: 12px; top: 50%; transform: translateY(-50%); width: 22px; height: 22px; border-radius: 50%; background: var(--good); color: white; font-size: .75rem; font-weight: 800; place-items: center; pointer-events: none; }
  .combo.has-pick .combo-tick { display: grid; }
  .combo-caret { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); border: 0; background: none; color: var(--muted); font-size: 1rem; width: 30px; height: 30px; cursor: pointer; transition: transform .15s; }
  .combo.open .combo-caret { transform: translateY(-50%) rotate(180deg); }
  .combo-list { position: absolute; z-index: 20; left: 0; right: 0; top: calc(100% + 6px); margin: 0; padding: 6px; list-style: none; max-height: 300px; overflow-y: auto; background: white; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 12px 28px rgba(42, 26, 16, .16); }
  .combo-head { padding: 10px 10px 4px; font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .combo-option { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 8px; cursor: pointer; color: var(--ink); }
  .combo-option.active { background: var(--cream); }
  .combo-option.chosen { font-weight: 700; color: var(--deep-brown); background: #eef5e8; }
  .combo-option.chosen.active { background: #e3eed9; }
  .combo-option .opt-tick { color: var(--good); font-weight: 800; }
  .combo-option.new { color: var(--terracotta); font-weight: 600; }
  .combo-empty { padding: 10px; color: var(--muted); }
  .qty-step { display: inline-flex; align-items: center; gap: 10px; }
  .qty-step .qty-value { min-width: 26px; text-align: center; font-size: 1.15rem; }
  .mini.big { min-width: 38px; height: 38px; font-size: 1rem; }
  .add-buttons { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
  .add-buttons .pill.go:disabled { background: var(--line); border-color: var(--line); color: var(--muted); opacity: 1; }
  .bake-extras h3 { margin: 0 0 8px; font-size: 1rem; }
  .bake-extras ul { list-style: none; margin: 0; padding: 0; }
  .bake-extras li { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; border-top: 1px solid var(--line); }
  .bake-extras li:first-child { border-top: 0; }
  .bake-extras .hint { margin: -4px 0 8px; }
  .row-buttons { display: flex; gap: 6px; }
  .rename-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; width: 100%; }
  .rename-input { flex: 1 1 180px; font: inherit; font-weight: 600; padding: 8px 12px; border: 1.5px solid var(--deep-brown); border-radius: 10px; color: var(--deep-brown); }
  .rename-input:focus { outline: none; box-shadow: 0 0 0 3px rgba(77, 26, 0, .12); }
  @media (max-width: 760px) {
    .bake-scroll { overflow: visible; background: none; border: 0; }
    .bake-table, .bake-table tbody, .bake-table tfoot, .bake-table tr { display: block; }
    .bake-table thead { display: none; }
    .bake-table tr { background: var(--paper); border: 1px solid var(--line); border-radius: 12px; margin-bottom: 10px; padding: 6px 12px; }
    .bake-table tbody tr.done { background: #eef5e8; }
    .bake-table tbody tr:focus-within:not(.done) { background: var(--paper); }
    .bake-table tbody tr > :first-child { box-shadow: none; }
    .bake-table tbody tr.first:not(:first-child) th, .bake-table tbody tr.first:not(:first-child) td { border-top: 0; }
    .bake-table th, .bake-table td { display: flex; justify-content: space-between; align-items: center; padding: 8px 0; text-align: left; border-bottom: 1px solid var(--line); }
    .bake-table tr > :last-child { border-bottom: 0; }
    .bake-table td::before { content: attr(data-label); font-weight: 600; color: var(--muted); }
    .bake-table th.loaf { display: block; }
    .bake-table .mini { min-width: 40px; height: 40px; }
    .date-chip { min-width: 74px; padding: 7px 8px; }
  }
  /* Customers */
  .customers-head h2 { margin: 0 0 12px; }
  .stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin: 0 0 14px; }
  .stat { background: white; border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; display: grid; gap: 2px; }
  .stat b { font-size: 1.25rem; color: var(--deep-brown); }
  .stat span { font-size: .78rem; color: var(--muted); }
  .customer-tools { display: flex; gap: 8px; flex-wrap: wrap; }
  .customer-search { flex: 1 1 260px; font: inherit; padding: 10px 14px; border: 1.5px solid var(--line); border-radius: 12px; background: white; }
  .customer-search:focus { outline: none; border-color: var(--deep-brown); box-shadow: 0 0 0 3px rgba(77, 26, 0, .12); }
  .customer-sort { font: inherit; font-weight: 600; padding: 9px 10px; border: 1.5px solid var(--line); border-radius: 12px; background: white; color: var(--ink); }
  .customer-count { margin: 10px 0 0; font-size: .9rem; }
  .customer-list { display: grid; gap: 8px; }
  .customer-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; width: 100%; text-align: left; font: inherit; color: var(--ink); background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; cursor: pointer; }
  .customer-row:hover { border-color: var(--deep-brown); box-shadow: inset 4px 0 0 var(--deep-brown); }
  .customer-row .who { display: grid; gap: 2px; min-width: 0; }
  .customer-row .who b { color: var(--deep-brown); }
  .customer-row .who small { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .customer-row .note-snippet { color: var(--terracotta); }
  .customer-row .nums { display: grid; grid-template-columns: repeat(4, minmax(64px, auto)); gap: 18px; text-align: right; }
  .customer-row .nums span { display: grid; white-space: nowrap; }
  .customer-page .stat-row { grid-template-columns: repeat(3, 1fr); }
  .customer-row .nums small { color: var(--muted); font-size: .72rem; }
  .customer-back { margin-bottom: 10px; }
  .customer-page h2 { display: flex; align-items: center; gap: 4px; margin: 0; }
  .customer-page .contact { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 4px 0 14px; }
  .customer-page .contact a { color: var(--terracotta); }
  .customer-page h3 { margin: 0 0 10px; font-size: 1.05rem; color: var(--deep-brown); }
  .customer-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .customer-cols .card { margin: 0; }
  .customer-page > .card, .customer-cols { margin-bottom: 12px; }
  .customer-notes { width: 100%; box-sizing: border-box; font: inherit; padding: 10px 12px; border: 1.5px solid var(--line); border-radius: 12px; background: white; resize: vertical; }
  .customer-notes:focus { outline: none; border-color: var(--deep-brown); box-shadow: 0 0 0 3px rgba(77, 26, 0, .12); }
  .notes-actions { display: flex; justify-content: flex-end; align-items: center; gap: 10px; margin-top: 8px; }
  .fav-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .fav-list li { display: grid; grid-template-columns: minmax(110px, 40%) 1fr 32px; align-items: center; gap: 10px; }
  .fav-name { font-weight: 600; }
  .fav-bar { height: 10px; background: #efe6cc; border-radius: 999px; overflow: hidden; }
  .fav-bar i { display: block; height: 100%; background: var(--terracotta); border-radius: 999px; }
  .fav-list b { text-align: right; }
  .table-scroll { overflow-x: auto; }
  .customer-orders { width: 100%; border-collapse: collapse; font-size: .92rem; }
  .customer-orders th { text-align: left; font-size: .74rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); padding: 6px 8px; border-bottom: 1px solid var(--line); }
  .customer-orders td { padding: 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  .customer-orders .num { text-align: right; white-space: nowrap; }
  .customer-orders .legend-count { white-space: nowrap; }
  @media (max-width: 760px) {
    .customer-row { flex-direction: column; align-items: stretch; }
    .customer-row .nums { grid-template-columns: repeat(4, 1fr); text-align: left; gap: 8px; }
    .customer-cols { grid-template-columns: 1fr; }
    .customer-orders .ordered { display: none; }
  }
</style>
</head>
<body>

<header>
  <div class="bar">
    <h1>Kirana Bakehouse · Admin</h1>
    <button id="refresh" type="button" hidden>Refresh</button>
    <button id="signout" type="button" hidden>Sign out</button>
  </div>
  <nav id="tabs" class="tabs" role="tablist" aria-label="Sections" hidden>
    <button id="tab-calendar" type="button" role="tab" aria-selected="true">Calendar</button>
    <button id="tab-bakes" type="button" role="tab" aria-selected="false">Bakes</button>
    <button id="tab-past" type="button" role="tab" aria-selected="false">Past orders</button>
    <button id="tab-customers" type="button" role="tab" aria-selected="false">Customers</button>
    <span class="sep" aria-hidden="true"></span>
    <button id="tab-menu" type="button" role="tab" aria-selected="false">Menu</button>
    <button id="tab-gifts" type="button" role="tab" aria-selected="false">Gift cards</button>
    <button id="tab-settings" type="button" role="tab" aria-selected="false">Settings</button>
  </nav>
</header>

<main>

  <form id="signin" class="card signin" hidden>
    <h2>Sign in</h2>
    <p>Bakery staff only.</p>
    <p id="signin-error" class="error" role="alert" hidden></p>
    <input id="password" type="password" autocomplete="current-password" placeholder="Password" required>
    <button class="primary" type="submit">Sign in</button>
  </form>

  <div id="app" hidden>
    <p id="summary" class="summary"></p>
    <p id="load-error" class="error" role="alert" hidden></p>
    <section id="calendar-view"></section>
    <section id="bakes-view" hidden></section>
    <section id="past-view" hidden></section>
    <section id="customers-view" hidden></section>
    <section id="gifts-view" hidden></section>
    <section id="menu-view" hidden></section>
    <section id="settings-view" hidden></section>
  </div>

  <p id="loading" class="empty">Loading…</p>

</main>

<script>
(function () {

  var state = { orders: [], delivered: {}, tab: "calendar", schedule: null, scheduleError: "", chosenDate: null, monthShown: null, drops: null, dropsError: "", editing: null, subscribers: null, past: null, pastError: "", pastDays: 30, pastQuery: "", gifts: null, giftsError: "", giftQuery: "", menu: null, menuError: "", menuEditing: null, menuNote: "", bakes: null, bakesError: "", bakeDate: null, bakesAdding: false, bakesNote: "", bakesRenaming: null, fermentEditing: null, addressSettings: null, addressPick: null, addressSaved: false, settingsNote: "", loaded: false, customers: null, customersError: "", customerOpen: null, customerQuery: "", customerSort: "recent" };

  var $ = function (id) { return document.getElementById(id); };

  // Builds an element; strings become text (never HTML), so order details
  // typed by customers can't inject anything into the page.
  function el(tag, attrs) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "class") node.className = attrs[key];
      else if (key === "text") node.textContent = attrs[key];
      else if (key.indexOf("on") === 0) node.addEventListener(key.slice(2), attrs[key]);
      else node.setAttribute(key, attrs[key]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined || child === false) continue;
      node.append(child);
    }
    return node;
  }

  function money(cents) {
    return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  }

  function plural(count, word) {
    return count + " " + word + (count === 1 ? "" : "s");
  }

  function describeItems(items) {
    // Non-breaking spaces keep "2 × House White" on one line.
    return items.map(function (item) {
      return item.quantity + "\u00a0×\u00a0" + item.name + (item.delivered ? " (" + item.delivered + "\u00a0delivered)" : "");
    }).join(", ");
  }

  function api(method, path, body) {
    return fetch("/admin/api/" + path, {
      method: method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: "same-origin"
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (response.status === 401) { showSignIn(); throw new Error("signed-out"); }
        if (!response.ok) throw new Error(data.error || "Something went wrong.");
        return data;
      });
    });
  }

  /* ---------- Signing in ---------- */

  function showSignIn(message) {
    $("loading").hidden = true;
    $("app").hidden = true;
    $("refresh").hidden = true;
    $("signout").hidden = true;
    $("tabs").hidden = true;
    $("signin").hidden = false;
    $("signin-error").hidden = !message;
    $("signin-error").textContent = message || "";
    $("password").focus();
  }

  $("signin").addEventListener("submit", function (event) {
    event.preventDefault();
    var button = event.target.querySelector("button");
    button.disabled = true;
    button.textContent = "Signing in…";
    fetch("/admin/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: $("password").value }),
      credentials: "same-origin"
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (!response.ok) throw new Error(data.error || "Couldn't sign in.");
        $("password").value = "";
        $("signin").hidden = true;
        load();
      });
    }).catch(function (error) {
      showSignIn(error.message);
    }).then(function () {
      button.disabled = false;
      button.textContent = "Sign in";
    });
  });

  $("signout").addEventListener("click", function () {
    api("POST", "logout", {}).catch(function () {}).then(function () { showSignIn(); });
  });

  /* ---------- Loading ---------- */

  function load() {
    $("load-error").hidden = true;
    $("refresh").disabled = true;
    // Drops load alongside orders; if they fail, orders still show.
    var drops = api("GET", "drops").then(function (data) {
      state.drops = data;
      state.dropsError = "";
    }).catch(function (error) {
      if (error.message === "signed-out") throw error;
      state.dropsError = error.message;
    });
    // The delivery schedule (usual days, days off, extra days) for the calendar.
    var schedule = api("GET", "schedule").then(function (data) {
      state.schedule = data.schedule;
      state.scheduleError = "";
    }).catch(function (error) {
      if (error.message === "signed-out") throw error;
      state.scheduleError = error.message;
    });
    return Promise.all([api("GET", "orders"), drops, schedule]).then(function (results) {
      var data = results[0];
      state.orders = data.orders;
      state.loaded = true;
      state.today = data.today;
      state.delivered = {};
      $("loading").hidden = true;
      $("signin").hidden = true;
      $("app").hidden = false;
      $("refresh").hidden = false;
      $("signout").hidden = false;
      $("tabs").hidden = false;
      render();
    }).catch(function (error) {
      if (error.message === "signed-out") return;
      $("loading").hidden = true;
      $("app").hidden = false;
      $("tabs").hidden = false;
      $("load-error").hidden = false;
      $("load-error").textContent = "Couldn't load orders: " + error.message;
    }).then(function () {
      $("refresh").disabled = false;
    });
  }

  $("refresh").addEventListener("click", function () {
    load();
    if (state.past) loadPast();
    if (state.gifts) loadGifts();
    if (state.menu) loadMenu();
    if (state.bakes) loadBakes();
    if (state.customers) loadCustomers();
  });

  /* ---------- Tabs ---------- */

  var TABS = ["calendar", "bakes", "past", "customers", "gifts", "menu", "settings"];

  function selectTab(tab) {
    state.tab = tab;
    TABS.forEach(function (name) {
      $("tab-" + name).setAttribute("aria-selected", String(tab === name));
      $(name + "-view").hidden = tab !== name;
    });
    var current = $("tab-" + tab);
    if (current && current.scrollIntoView) current.scrollIntoView({ block: "nearest", inline: "nearest" });
    render();
  }

  $("tab-calendar").addEventListener("click", function () { selectTab("calendar"); });
  $("tab-settings").addEventListener("click", function () { state.settingsNote = ""; state.addressPick = null; state.addressSaved = false; selectTab("settings"); });
  $("tab-gifts").addEventListener("click", function () {
    selectTab("gifts");
    if (!state.gifts) loadGifts();
  });
  $("tab-menu").addEventListener("click", function () {
    selectTab("menu");
    if (!state.menu) loadMenu();
  });
  $("tab-bakes").addEventListener("click", function () {
    selectTab("bakes");
    if (!state.bakes) loadBakes();
  });
  $("tab-customers").addEventListener("click", function () {
    selectTab("customers");
    if (!state.customers) loadCustomers();
  });
  $("tab-past").addEventListener("click", function () {
    selectTab("past");
    if (!state.past) loadPast();
  });

  /* ---------- Rendering ---------- */

  function openOrders() {
    return state.orders.filter(function (order) { return !state.delivered[order.id]; });
  }

  // Groups orders by delivery date, in date order.
  function byDay(orders) {
    var days = [];
    orders.forEach(function (order) {
      var day = days.length && days[days.length - 1].date === order.deliveryDate ? days[days.length - 1] : null;
      if (!day) {
        day = { date: order.deliveryDate, label: order.deliveryLabel, pastDue: order.pastDue, orders: [] };
        days.push(day);
      }
      day.orders.push(order);
    });
    return days;
  }

  // Loaves still to go out: partly delivered loaves don't count.
  function loafCount(orders) {
    return orders.reduce(function (total, order) { return total + order.loaves - (order.loavesDelivered || 0); }, 0);
  }

  function render() {
    // The calendar lays the month and the day side by side, so it uses more of a wide screen.
    document.body.classList.toggle("wide", state.tab === "calendar" || state.tab === "bakes");
    var open = openOrders();
    $("summary").textContent = open.length && state.tab === "calendar"
      ? plural(open.length, "order") + " to deliver · " + plural(loafCount(open), "loaf").replace("loafs", "loaves")
      : "";
    if (state.tab === "past") renderPast();
    else if (state.tab === "gifts") renderGifts();
    else if (state.tab === "menu") renderMenu();
    else if (state.tab === "bakes") renderBakes();
    else if (state.tab === "customers") renderCustomers();
    else if (state.tab === "settings") renderSettings();
    else renderCalendar();
  }

  // "New customer" on someone's first order, otherwise "3rd order" and so on.
  function customerBadge(order) {
    if (!order.customerOrder) return null;
    if (order.customerOrder === 1) return el("span", { class: "badge new-customer", text: "New customer" });
    return el("span", { class: "badge repeat", text: ordinal(order.customerOrder) + " order" });
  }

  function ordinal(n) {
    var tens = n % 100;
    var suffix = tens >= 11 && tens <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th";
    return n + suffix;
  }

  function sinceDate(seconds) {
    return new Date(seconds * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function orderCard(order) {
    var details = el("dl", {},
      order.pickupWhen ? el("dt", { text: "Pickup" }) : null,
      order.pickupWhen ? el("dd", { text: order.pickupWhen }) : null,
      order.address ? el("dt", { text: order.fulfillment === "pickup" ? "Where" : "Address" }) : null,
      order.address ? el("dd", {}, el("a", { href: "https://maps.apple.com/?q=" + encodeURIComponent(order.address), target: "_blank", rel: "noopener", text: order.address })) : null,
      order.phone ? el("dt", { text: "Phone" }) : null,
      order.phone ? el("dd", {}, el("a", { href: "tel:" + order.phone.replace(/[^0-9+]/g, ""), text: order.phone })) : null,
      order.email ? el("dt", { text: "Email" }) : null,
      order.email ? el("dd", { text: order.email }) : null,
      order.customerOrder > 1 ? el("dt", { text: "Customer" }) : null,
      order.customerOrder > 1 ? el("dd", { text: "Ordering since " + sinceDate(order.customerSince) + " · " + plural(order.customerOrders, "order") + " in all" }) : null,
      order.notes ? el("dt", { text: "Notes" }) : null,
      order.notes ? el("dd", { text: order.notes }) : null,
      order.kind === "moved" ? el("dt", { text: "Moved from" }) : null,
      order.kind === "moved" ? el("dd", { text: (order.movedFromLabel || "another day") + " (already paid)" }) : null,
      order.kind === "moved" ? null : el("dt", { text: order.unpaid ? "Amount due" : "Paid" }),
      order.kind === "moved" ? null : el("dd", { text: money(order.totalCents) + paidExtras(order) })
    );

    var button = el("button", { class: "deliver", type: "button", text: doneLabel(order) });
    button.addEventListener("click", function () { markDelivered(order, button); });

    return el("article", { class: "card order" },
      el("h3", { text: order.name || "(no name)" },
        order.kind === "invoice" ? el("span", { class: "badge invoice", text: "Invoice" + (order.invoiceNumber ? " " + order.invoiceNumber : "") }) : null,
        order.fulfillment === "pickup" ? el("span", { class: "badge pickup", text: "Pickup" }) : null,
        order.kind === "moved" ? el("span", { class: "badge moved", text: "Moved" }) : null,
        order.unpaid ? el("span", { class: "badge unpaid", text: "Unpaid" }) : null,
        customerBadge(order)
      ),
      order.loavesDelivered ? null : el("p", { class: "items", text: order.items.length ? describeItems(order.items) : "No loaves listed on this invoice" }),
      order.loavesDelivered ? el("p", { class: "part-note", text: "Partly " + (order.fulfillment === "pickup" ? "picked up" : "delivered") + ": " + order.loavesDelivered + " of " + order.loaves + " loaves" }) : null,
      order.loavesDelivered ? partList(order) : null,
      ...(order.movedTo || []).map(function (move) {
        return el("p", { class: "move-note", text: plural(move.loaves, "loaf").replace("loafs", "loaves") + " moved to " + move.label });
      }),
      details,
      el("div", { class: "order-actions" },
        button
      ),
      order.items.length ? partControl(order) : null,
      order.items.length && !order.unpaid ? moveControl(order) : null
    );
  }

  // Each loaf of a partly delivered order: done, partly done, or still to go.
  function partList(order) {
    var verb = order.fulfillment === "pickup" ? "picked up" : "delivered";
    return el("ul", { class: "part-list" }, ...order.items.map(function (item) {
      var done = item.delivered || 0;
      var state = done >= item.quantity ? "done" : done ? "some" : "todo";
      var status = state === "done" ? "all " + verb : state === "some" ? done + " of " + item.quantity + " " + verb : "still to go";
      return el("li", { class: state },
        el("span", { class: "mark", "aria-hidden": "true", text: state === "done" ? "\u2713" : "" }),
        el("span", { class: "what", text: item.quantity + " \u00d7 " + item.name }),
        el("span", { class: "status", text: status })
      );
    }));
  }

  /*
    "Move to another day": all or some of a paid
    order's loaves, to another delivery day or
    pickup drop. Loaves already handed over stay.
  */
  // " (incl. $2.00 tip, $1.26 processing fee)"
  function paidExtras(order) {
    var parts = [];
    if (order.tipCents) parts.push(money(order.tipCents) + " tip");
    if (order.serviceFeeCents) parts.push(money(order.serviceFeeCents) + " processing fee");
    if (order.giftCents) parts.push(money(order.giftCents) + " paid by gift card");
    return parts.length ? " (incl. " + parts.join(", ") + ")" : "";
  }

  function moveControl(order) {
    var wrap = el("div", {});
    var pickup = order.fulfillment === "pickup";
    var toggle = el("button", { class: "part-toggle", type: "button", text: "Move to another day" });
    wrap.append(toggle);

    toggle.addEventListener("click", function () {
      toggle.hidden = true;
      var movable = order.items.map(function (item) { return { item: item, left: item.quantity - (item.delivered || 0) }; })
        .filter(function (entry) { return entry.left > 0; });
      var error = el("p", { class: "error", role: "alert", hidden: "hidden" });
      var cancel = el("button", { class: "cancel", type: "button", text: "Cancel" });
      var save = el("button", { type: "button", text: "Move" });
      var hint = el("p", { class: "move-hint" });
      var where;

      // Any day at all; a pickup order can also go to an upcoming drop.
      var day = el("input", { type: "date", id: "move-day-" + order.id });
      day.addEventListener("change", function () {
        var booked = loafCount(state.orders.filter(function (other) { return other.deliveryDate === day.value; }));
        hint.textContent = day.value ? plural(booked, "loaf").replace("loafs", "loaves") + " already on the orders list that day." : "";
      });
      var drops = [];
      if (pickup) {
        drops = ((state.drops && state.drops.drops) || []).filter(function (drop) {
          return !drop.cancelled && drop.pickupDate >= state.today && String(drop.id) !== String(order.dropId);
        });
        where = el("select", { id: "move-to-" + order.id },
          el("option", { value: "", text: "Choose a drop or another day" }),
          ...drops.map(function (drop) {
            return el("option", { value: String(drop.id), text: drop.when + " · " + drop.booked + " of " + drop.loafLimit + " loaves booked" + (drop.booked >= drop.loafLimit ? " (full)" : "") });
          }),
          el("option", { value: "day", text: "Another day (no drop)" })
        );
        day.hidden = true;
        where.addEventListener("change", function () {
          day.hidden = where.value !== "day";
          if (day.hidden) { day.value = ""; hint.textContent = ""; }
        });
      } else {
        where = day;
      }

      var inputs = movable.map(function (entry, index) {
        var field = el("input", { type: "number", id: "move-" + order.id + "-" + index, min: "0", max: String(entry.left), value: String(entry.left), inputmode: "numeric" });
        return { item: entry.item, left: entry.left, field: field };
      });

      var editor = el("div", { class: "part-editor" },
        el("label", { class: "move-label", for: where.id, text: pickup ? "Move to which pickup drop or day?" : "Move to which day?" }),
        where,
        pickup ? day : null,
        hint,
        el("p", { text: "Loaves to move (leave them all for the whole order):" }),
        ...inputs.map(function (entry) {
          return el("div", { class: "part-row" },
            el("label", { for: entry.field.id, text: entry.item.name }),
            entry.field,
            el("span", { class: "of", text: "of " + entry.left })
          );
        }),
        error,
        el("div", { class: "part-buttons" }, cancel, save)
      );
      wrap.append(editor);

      cancel.addEventListener("click", function () { editor.remove(); toggle.hidden = false; });
      save.addEventListener("click", function () {
        var items = {};
        inputs.forEach(function (entry) { items[entry.item.name] = Number(entry.field.value || 0); });
        var body = { items: items };
        if (pickup && where.value && where.value !== "day") body.dropId = where.value;
        else body.deliveryDate = day.value;
        save.disabled = true;
        save.textContent = "Moving…";
        api("POST", "orders/" + order.id + "/move", body).then(function (result) {
          takeOffCounted(order.deliveryDate, items);
          var moved = movable.filter(function (entry) { return items[entry.item.name] > 0; })
            .map(function (entry) { return { name: entry.item.name, quantity: items[entry.item.name] }; });
          editor.replaceChildren(
            el("p", { class: "move-done", text: plural(result.moved, "loaf").replace("loafs", "loaves") + " moved to " + result.to + "." }),
            el("div", { class: "part-buttons" }, el("button", { type: "button", text: "Done", onclick: load }))
          );
        }).catch(function (problem) {
          if (problem.message === "signed-out") return;
          save.disabled = false;
          save.textContent = "Move";
          error.textContent = problem.message;
          error.hidden = false;
        });
      });
    });

    return wrap;
  }

  // "Part delivered…": how many of each loaf have gone out so far.
  function partControl(order) {
    var wrap = el("div", {});
    var verb = order.fulfillment === "pickup" ? "picked up" : "delivered";
    var toggle = el("button", { class: "part-toggle", type: "button", text: order.loavesDelivered ? "Update what\u2019s been " + verb : "Mark some loaves " + verb });
    wrap.append(toggle);

    toggle.addEventListener("click", function () {
      toggle.hidden = true;
      var inputs = order.items.map(function (item, index) {
        var field = el("input", { type: "number", id: "part-" + order.id + "-" + index, min: "0", max: String(item.quantity), value: String(item.delivered || 0), inputmode: "numeric" });
        return { item: item, field: field };
      });
      var error = el("p", { class: "error", role: "alert", hidden: "hidden" });
      var save = el("button", { type: "button", text: "Save" });
      var cancel = el("button", { class: "cancel", type: "button", text: "Cancel" });
      var editor = el("div", { class: "part-editor" },
        el("p", { text: "How many of each loaf have been " + verb + " so far? The order stays here until every loaf has." }),
        ...inputs.map(function (entry) {
          return el("div", { class: "part-row" },
            el("label", { for: entry.field.id, text: entry.item.name }),
            entry.field,
            el("span", { class: "of", text: "of " + entry.item.quantity })
          );
        }),
        error,
        el("div", { class: "part-buttons" }, cancel, save)
      );
      wrap.append(editor);

      cancel.addEventListener("click", function () { editor.remove(); toggle.hidden = false; });
      save.addEventListener("click", function () {
        var items = {};
        inputs.forEach(function (entry) { items[entry.item.name] = Number(entry.field.value || 0); });
        save.disabled = true;
        save.textContent = "Saving\u2026";
        api("POST", "orders/" + order.id + "/partial", { items: items }).then(function () {
          load();
        }).catch(function (problem) {
          if (problem.message === "signed-out") return;
          save.disabled = false;
          save.textContent = "Save";
          error.textContent = problem.message;
          error.hidden = false;
        });
      });
    });

    return wrap;
  }

  // Every send asks first. Nothing goes out unless you press OK.
  var CHECK = "Send with Resend? This emails right away and can't be undone.\n\n";

  function shortTime(iso) {
    return new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  function deliveredCard(order) {
    var undo = el("button", { class: "linkish", type: "button", text: "Undo" });
    undo.addEventListener("click", function () {
      undo.disabled = true;
      api("POST", "orders/" + order.id + "/delivered", { delivered: false }).then(function () {
        delete state.delivered[order.id];
        render();
      }).catch(function (error) {
        if (error.message !== "signed-out") alertInCard(undo, error.message);
      });
    });

    return el("article", { class: "card done" },
      el("p", { text: "✓ " + (order.name || "Order") + (order.fulfillment === "pickup" ? " picked up" : " delivered") }),
      el("div", { class: "actions" },
        undo
      )
    );
  }

  /* ---------- Gift cards ---------- */

  function loadGifts() {
    state.giftsError = "";
    return api("GET", "gift-cards").then(function (data) {
      state.gifts = data;
      if (state.tab === "gifts") renderGifts();
    }).catch(function (error) {
      if (error.message === "signed-out") return;
      state.giftsError = error.message;
      if (state.tab === "gifts") renderGifts();
    });
  }

  function renderGifts() {
    var view = $("gifts-view");
    if (state.giftsError) {
      view.replaceChildren(el("p", { class: "error", text: state.giftsError }), el("button", { type: "button", text: "Try again", onclick: loadGifts }));
      return;
    }
    if (!state.gifts) {
      view.replaceChildren(el("p", { class: "empty", text: "Loading gift cards\u2026" }));
      return;
    }
    if (!state.gifts.ready) {
      view.replaceChildren(el("p", { class: "empty", text: "Gift cards need new tables in the pickup database. From the worker folder, run: npx wrangler d1 execute kirana-pickup --remote --file=schema.sql" }));
      return;
    }

    var cards = state.gifts.cards;
    var outstanding = cards.reduce(function (sum, card) { return sum + (card.cancelledAt ? 0 : card.balanceCents); }, 0);
    var search = el("input", { type: "search", class: "past-search", placeholder: "Search by code, name or email", value: state.giftQuery, "aria-label": "Search gift cards" });
    var list = el("div", { id: "gift-list" });

    var waiting = cards.filter(function (card) { return card.source === "purchase" && card.recipientEmail && !card.emailedAt && !card.cancelledAt; }).length;
    view.replaceChildren(...[
      el("p", { class: "summary", text: plural(cards.length, "gift card") + " \u00b7 " + money(outstanding) + " still to spend" }),
      waiting ? el("p", { class: "gift-waiting", text: plural(waiting, "bought gift card") + " not emailed yet. Nothing is sent automatically: press \u201cEmail it to them\u201d on each one when you're ready." }) : null,
      issueGiftForm(),
      search,
      list
    ].filter(Boolean));
    search.addEventListener("input", function () {
      state.giftQuery = search.value;
      fillGifts(list);
    });
    fillGifts(list);
  }

  function fillGifts(list) {
    var query = state.giftQuery.trim().toLowerCase();
    var cards = state.gifts.cards.filter(function (card) {
      if (!query) return true;
      return [card.code, card.recipientName, card.recipientEmail, card.fromName, card.purchaserEmail, card.note].join(" ").toLowerCase().indexOf(query) !== -1;
    });
    if (!cards.length) {
      list.replaceChildren(el("p", { class: "empty", text: query ? "No gift cards match." : "No gift cards yet. Bought ones show up here as soon as they're paid." }));
      return;
    }
    list.replaceChildren(...cards.map(giftCardItem));
  }

  function giftCardItem(card) {
    var cancelled = Boolean(card.cancelledAt);
    var used = card.balanceCents <= 0;
    var copy = el("button", { type: "button", class: "linkish", text: "Copy code" });
    copy.addEventListener("click", function () {
      var done = function () { copy.textContent = "Copied"; };
      if (navigator.clipboard) navigator.clipboard.writeText(card.code).then(done, function () { copy.textContent = card.code; });
      else copy.textContent = card.code;
    });
    var actions = el("div", { class: "gift-actions" }, copy);

    // Cancel (asks once more first), or restore a cancelled card.
    var cancel = el("button", { type: "button", class: "linkish" + (cancelled ? "" : " danger"), text: cancelled ? "Restore card" : "Cancel card" });
    var confirming = false;
    cancel.addEventListener("click", function () {
      if (!cancelled && !confirming) {
        confirming = true;
        cancel.textContent = "Yes, cancel it (it can't be used after this)";
        return;
      }
      cancel.disabled = true;
      api("POST", "gift-cards/" + card.id + "/cancel", { cancelled: !cancelled }).then(function (result) {
        Object.assign(card, result.card);
        renderGifts();
      }).catch(function (error) {
        cancel.disabled = false;
        if (error.message !== "signed-out") alertInCard(cancel, error.message);
      });
    });

    if (card.recipientEmail && state.gifts.emailReady && !cancelled) {
      var send = el("button", { type: "button", class: "linkish", text: card.emailedAt ? "Email it again" : "Email it to them" });
      send.addEventListener("click", function () {
        if (!window.confirm(CHECK + "Email this gift card to " + card.recipientEmail + "?")) return;
        send.disabled = true;
        send.textContent = "Sending\u2026";
        api("POST", "gift-cards/" + card.id + "/email", {}).then(function () {
          send.textContent = "Sent";
          card.emailedAt = new Date().toISOString();
        }).catch(function (error) {
          send.disabled = false;
          send.textContent = "Email it again";
          if (error.message !== "signed-out") alertInCard(send, error.message);
        });
      });
      actions.append(send);
    }
    actions.append(cancel);

    return el("article", { class: "card gift-card" + (used || cancelled ? " used" : "") },
      el("div", { class: "gift-top" },
        el("code", { class: "gift-code", text: card.code }),
        el("span", { class: "badge" + (card.source === "issued" ? " moved" : " pickup"), text: card.source === "issued" ? "Issued" : "Bought" }),
        cancelled ? el("span", { class: "badge cancelled", text: "Cancelled " + shortTime(card.cancelledAt) }) : used ? el("span", { class: "badge", text: "Used up" }) : null
      ),
      el("p", { class: "gift-balance" },
        el("strong", { text: money(card.balanceCents) }),
        el("span", { text: " left of " + money(card.initialCents) + (card.timesUsed ? " \u00b7 used on " + plural(card.timesUsed, "order") : "") })
      ),
      el("dl", { class: "details" },
        el("dt", { text: "For" }),
        el("dd", { text: card.recipientName + (card.recipientEmail ? " (" + card.recipientEmail + ")" : "") }),
        el("dt", { text: "From" }),
        el("dd", { text: (card.fromName || "\u2013") + (card.purchaserEmail ? " (" + card.purchaserEmail + ")" : "") }),
        card.message ? el("dt", { text: "Message" }) : null,
        card.message ? el("dd", { text: "\u201c" + card.message + "\u201d" }) : null,
        card.note ? el("dt", { text: "Note" }) : null,
        card.note ? el("dd", { text: card.note }) : null,
        el("dt", { text: "Made" }),
        el("dd", { text: shortTime(card.createdAt) + (card.emailedAt ? " \u00b7 emailed " + shortTime(card.emailedAt) : card.recipientEmail ? " \u00b7 not emailed yet" : "") })
      ),
      actions
    );
  }

  function issueGiftForm() {
    var details = el("details", { class: "card gift-issue" });
    var amount = el("input", { type: "number", id: "issue-amount", min: "1", max: "1000", step: "1", inputmode: "numeric", placeholder: "25" });
    var name = el("input", { type: "text", id: "issue-name", maxlength: "60" });
    var email = el("input", { type: "email", id: "issue-email", maxlength: "254" });
    var message = el("textarea", { id: "issue-message", maxlength: "300", rows: "2" });
    var note = el("input", { type: "text", id: "issue-note", maxlength: "200", placeholder: "Just for you, e.g. Sorry about the late delivery" });
    var send = el("input", { type: "checkbox", id: "issue-send" });
    // Never ticked for you: it only emails if you tick it yourself.
    send.checked = false;
    send.disabled = !state.gifts.emailReady;
    var error = el("p", { class: "error", role: "alert", hidden: "hidden" });
    var done = el("p", { class: "issue-done", role: "status", hidden: "hidden" });
    var button = el("button", { type: "button", text: "Make gift card" });

    function field(label, input, hint) {
      return el("div", { class: "issue-field" }, el("label", { for: input.id, text: label }), input, hint ? el("span", { class: "muted", text: hint }) : null);
    }

    button.addEventListener("click", function () {
      if (send.checked && !window.confirm(CHECK + "Make this gift card and email it to " + email.value + "?")) return;
      error.hidden = true;
      done.hidden = true;
      button.disabled = true;
      api("POST", "gift-cards", {
        amountCents: Math.round(Number(amount.value || 0)) * 100,
        recipientName: name.value,
        recipientEmail: email.value,
        message: message.value,
        note: note.value,
        send: send.checked
      }).then(function (result) {
        button.disabled = false;
        state.gifts.cards.unshift(Object.assign({ timesUsed: 0 }, result.card, result.emailed ? { emailedAt: new Date().toISOString() } : {}));
        renderGifts();
        var again = $("gift-done-note");
        if (again) {
          again.textContent = "Made " + result.card.code + " for " + result.card.recipientName + (result.emailed ? ", and emailed it." : result.emailError ? ". The email didn't send: " + result.emailError : ". Copy the code to send it yourself.");
          again.hidden = false;
        }
      }).catch(function (problem) {
        button.disabled = false;
        if (problem.message === "signed-out") return;
        error.textContent = problem.message;
        error.hidden = false;
      });
    });

    details.append(
      el("summary", { text: "Issue a gift card" }),
      el("p", { class: "muted", text: "For giveaways, or to make up for a mistake. It works just like a bought one." }),
      field("Amount ($)", amount),
      field("Their name", name),
      field("Their email (optional)", email),
      field("Message to them (optional)", message),
      field("Note for you (optional)", note),
      el("label", { class: "issue-send", for: "issue-send" }, send, state.gifts.emailReady ? " Email it to them now" : " Email it to them now (needs email set up)"),
      error,
      el("div", { class: "part-buttons" }, button)
    );
    return el("div", {}, details, el("p", { id: "gift-done-note", class: "issue-done", role: "status", hidden: "hidden" }));
  }

  /* ---------- Customers ---------- */

  // Everyone who's ordered: a list to search and sort, and each customer's
  // page with their stats, favourite loaves, orders and your notes.

  function loadCustomers() {
    state.customersError = "";
    return api("GET", "customers").then(function (data) {
      state.customers = data;
      if (state.tab === "customers") renderCustomers();
    }).catch(function (error) {
      if (error.message === "signed-out") return;
      state.customersError = error.message;
      if (state.tab === "customers") renderCustomers();
    });
  }

  function customerName(customer) {
    return customer.name || customer.emails[0] || customer.phones[0] || "(no name)";
  }

  function shortDay(seconds) {
    return new Date(seconds * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function renderCustomers() {
    var view = $("customers-view");
    if (state.customersError) {
      view.replaceChildren(el("p", { class: "error", text: state.customersError }), el("button", { type: "button", text: "Try again", onclick: loadCustomers }));
      return;
    }
    if (!state.customers) {
      view.replaceChildren(el("p", { class: "empty", text: "Loading your customers… (the first time can take a little while)" }));
      return;
    }
    if (!state.customers.ready) {
      view.replaceChildren(el("p", { class: "empty", text: "Customer notes need the pickup database. See README, “Pickup drops”." }));
      return;
    }
    var open = state.customerOpen && state.customers.customers.find(function (c) { return c.id === state.customerOpen; });
    view.replaceChildren(open ? customerPage(open) : customersList());
  }

  var CUSTOMER_SORTS = {
    recent: { label: "Most recent", by: function (a, b) { return b.stats.lastAt - a.stats.lastAt; } },
    spent: { label: "Most spent", by: function (a, b) { return b.stats.spentCents - a.stats.spentCents; } },
    orders: { label: "Most orders", by: function (a, b) { return b.stats.orders - a.stats.orders || b.stats.lastAt - a.stats.lastAt; } },
    name: { label: "Name", by: function (a, b) { return customerName(a).localeCompare(customerName(b)); } }
  };

  function customersList() {
    var all = state.customers.customers;
    var search = el("input", { type: "search", class: "customer-search", placeholder: "Search by name, email, phone or notes", value: state.customerQuery, "aria-label": "Search customers" });
    var sort = el("select", { class: "customer-sort", "aria-label": "Sort customers" }, ...Object.keys(CUSTOMER_SORTS).map(function (key) {
      var option = el("option", { value: key, text: CUSTOMER_SORTS[key].label });
      if (key === state.customerSort) option.selected = true;
      return option;
    }));
    var list = el("div", { class: "customer-list" });
    var countLine = el("p", { class: "muted customer-count" });

    function draw() {
      var q = state.customerQuery.trim().toLowerCase();
      var digits = q.replace(/\D/g, "");
      var shown = all.filter(function (c) {
        if (!q) return true;
        var text = [c.name, c.notes].concat(c.emails).join(" ").toLowerCase();
        return text.indexOf(q) !== -1 || (digits.length >= 3 && c.phones.join(" ").replace(/\D/g, "").indexOf(digits) !== -1);
      }).sort(CUSTOMER_SORTS[state.customerSort].by);
      countLine.textContent = plural(shown.length, "customer") + (q ? " found" : "") + " · " + plural(all.filter(function (c) { return c.stats.orders > 1; }).length, "regular") + " (2 or more orders)";
      list.replaceChildren(...(shown.length ? shown.map(customerRow) : [el("p", { class: "empty", text: "No customers match." })]));
    }
    search.addEventListener("input", function () { state.customerQuery = search.value; draw(); });
    sort.addEventListener("change", function () { state.customerSort = sort.value; draw(); });
    draw();

    var totals = all.reduce(function (t, c) { t.spent += c.stats.spentCents; t.loaves += c.stats.loaves; return t; }, { spent: 0, loaves: 0 });
    return el("div", {},
      el("div", { class: "card customers-head" },
        el("h2", { text: "Customers" }),
        el("div", { class: "stat-row" },
          statTile(String(all.length), "customers"),
          statTile(String(all.filter(function (c) { return c.stats.orders > 1; }).length), "came back"),
          statTile(money(totals.spent), "spent in all"),
          statTile(String(totals.loaves), "loaves")),
        el("div", { class: "customer-tools" }, search, sort),
        countLine,
        state.customers.missing ? el("p", { class: "hint", text: "Still reading the loaves of " + plural(state.customers.missing, "older order") + " from Stripe; refresh to fill in more." }) : null),
      list);
  }

  function statTile(value, label) {
    return el("div", { class: "stat" }, el("b", { text: value }), el("span", { text: label }));
  }

  function customerRow(c) {
    var row = el("button", { type: "button", class: "customer-row" },
      el("span", { class: "who" },
        el("b", { text: customerName(c) }),
        el("small", { text: [c.emails[0], c.phones[0]].filter(Boolean).join(" · ") }),
        c.notes ? el("small", { class: "note-snippet", text: "✎ " + c.notes.split("\n")[0] }) : null),
      el("span", { class: "nums" },
        el("span", {}, el("b", { text: String(c.stats.orders) }), el("small", { text: c.stats.orders === 1 ? "order" : "orders" })),
        el("span", {}, el("b", { text: String(c.stats.loaves) }), el("small", { text: c.stats.loaves === 1 ? "loaf" : "loaves" })),
        el("span", {}, el("b", { text: money(c.stats.spentCents) }), el("small", { text: "spent" })),
        el("span", { class: "last" }, el("b", { text: shortDay(c.stats.lastAt) }), el("small", { text: "last order" }))));
    row.addEventListener("click", function () { state.customerOpen = c.id; renderCustomers(); window.scrollTo(0, 0); });
    return row;
  }

  function customerPage(c) {
    var back = el("button", { type: "button", class: "pill quiet", text: "‹ All customers", onclick: function () { state.customerOpen = null; renderCustomers(); } });
    var s = c.stats;
    var top = s.favourites[0] ? s.favourites[0].quantity : 1;

    var notes = el("textarea", { class: "customer-notes", rows: "5", maxlength: "5000", placeholder: "Allergies, favourite loaves, where to leave deliveries, birthdays…", "aria-label": "Notes on " + customerName(c) });
    notes.value = c.notes;
    var status = el("span", { class: "muted save-status", text: c.notesUpdatedAt ? "Saved " + new Date(c.notesUpdatedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "" });
    var save = el("button", { type: "button", class: "pill go", text: "Save notes" });
    save.disabled = true;
    notes.addEventListener("input", function () { save.disabled = notes.value === c.notes; status.textContent = save.disabled ? status.textContent : "Not saved yet"; });
    save.addEventListener("click", function () {
      save.disabled = true;
      status.textContent = "Saving…";
      api("POST", "customers/notes", { id: c.id, notes: notes.value }).then(function (result) {
        c.notes = result.notes;
        c.notesUpdatedAt = result.notesUpdatedAt;
        status.textContent = "Saved";
      }).catch(function (e) {
        if (e.message === "signed-out") return;
        save.disabled = false;
        status.textContent = "Couldn't save: " + e.message;
      });
    });

    var history = el("table", { class: "customer-orders" },
      el("thead", {}, el("tr", {}, el("th", { class: "ordered", text: "Ordered" }), el("th", { text: "For" }), el("th", { text: "Loaves" }), el("th", { class: "num", text: "Paid" }))),
      el("tbody", {}, ...c.orders.map(function (o) {
        return el("tr", {},
          el("td", { class: "ordered", text: shortDay(o.created) }),
          el("td", {}, el("span", { class: "count " + (o.fulfillment === "pickup" ? "by-pickup" : "by-delivery") + " legend-count" }, o.date ? shortDate(o.date) : (o.kind === "invoice" ? "Invoice" : "—"))),
          el("td", { text: o.items ? (o.items.length ? describeItems(o.items) : "No loaves listed") : "Loading from Stripe…" }),
          el("td", { class: "num", text: o.unpaid ? "Unpaid" : money(o.totalCents) }));
      })));

    return el("div", { class: "customer-page" },
      el("div", { class: "customer-back" }, back),
      el("div", { class: "card" },
        el("h2", { text: customerName(c) }, s.orders === 1 ? el("span", { class: "badge new-customer", text: "New customer" }) : el("span", { class: "badge repeat", text: plural(s.orders, "order") })),
        el("p", { class: "contact" }, ...c.emails.map(function (e) { return el("a", { href: "mailto:" + e, text: e }); }),
          ...c.phones.map(function (p) { return el("a", { href: "tel:" + p.replace(/[^0-9+]/g, ""), text: p }); })),
        el("div", { class: "stat-row" },
          statTile(money(s.spentCents), "spent"),
          statTile(String(s.orders), s.orders === 1 ? "order" : "orders"),
          statTile(String(s.loaves), s.loaves === 1 ? "loaf" : "loaves"),
          statTile(money(s.averageCents), "per order"),
          statTile(shortDay(s.firstAt), "first order"),
          statTile(shortDay(s.lastAt), "last order")),
        el("p", { class: "muted", text: plural(s.deliveries, "delivery").replace("deliverys", "deliveries") + " · " + plural(s.pickups, "pickup") })),
      el("div", { class: "customer-cols" },
        el("div", { class: "card" },
          el("h3", { text: "Notes" }), notes, el("div", { class: "notes-actions" }, status, save)),
        el("div", { class: "card" },
          el("h3", { text: "Favourite loaves" }),
          s.favourites.length ? el("ul", { class: "fav-list" }, ...s.favourites.map(function (f) {
            return el("li", {}, el("span", { class: "fav-name", text: f.name }),
              el("span", { class: "fav-bar" }, el("i", { style: "width:" + Math.max(6, Math.round(f.quantity / top * 100)) + "%" })),
              el("b", { text: String(f.quantity) }));
          })) : el("p", { class: "muted", text: "No loaves recorded yet." }))),
      el("div", { class: "card" }, el("h3", { text: "Orders" }), el("div", { class: "table-scroll" }, history)));
  }

  /* ---------- Bakes ---------- */

  // Each order day's loaves in batches of 2, with a column per step.
  // Work starts about 3 days before, but it's all kept on the order day.

  var BAKE_STEPS = [
    { field: "autolyse", label: "Autolyse", kind: "flag" },
    { field: "ferment", label: "Ferment start", kind: "time" },
    { field: "folds", label: "Stretch & folds", kind: "count", step: 1, max: 50 },
    { field: "bulk1", label: "1st proof (fridge)", title: "1st proof", note: "(fridge)", kind: "flag" },
    { field: "shape", label: "Shape", kind: "loaves" },
    { field: "bulk2", label: "2nd proof (room temp)", title: "2nd proof", note: "(room temp)", kind: "count", step: 1, max: 72 },
    { field: "proof", label: "Final proof (fridge)", title: "Final proof", note: "(fridge)", kind: "flag" },
    { field: "bake", label: "Bake", kind: "loaves" }
  ];
  var bakeQueue = Promise.resolve();
  var stripWatch = null;

  function loafKey(name) {
    return String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function loadBakes() {
    state.bakesError = "";
    return api("GET", "bakes").then(function (data) {
      state.bakes = data;
      if (state.tab === "bakes") renderBakes();
    }).catch(function (error) {
      if (error.message === "signed-out") return;
      state.bakesError = error.message;
      if (state.tab === "bakes") renderBakes();
    });
  }

  // Loaves ordered for a day, by loaf: { key: { name, quantity } }.
  function orderedOn(date) {
    var totals = {};
    state.orders.forEach(function (order) {
      if (order.deliveryDate !== date) return;
      order.items.forEach(function (item) {
        var key = loafKey(item.name);
        if (!totals[key]) totals[key] = { name: item.name, quantity: 0 };
        totals[key].quantity += item.quantity;
      });
    });
    return totals;
  }

  // From the order day on, delivered orders drop off the list, so
  // keep the most that was counted; before then, the orders as they are.
  function countedOn(date) {
    var live = orderedOn(date);
    var saved = {};
    state.bakes.counts.forEach(function (count) {
      if (count.date === date) saved[count.loaf] = { name: count.name, quantity: count.quantity };
    });
    var totals = {};
    if (date > today()) totals = live;
    else {
      Object.keys(saved).concat(Object.keys(live)).forEach(function (key) {
        var a = saved[key] ? saved[key].quantity : 0;
        var b = live[key] ? live[key].quantity : 0;
        totals[key] = { name: (live[key] || saved[key]).name, quantity: Math.max(a, b) };
      });
    }
    var same = Object.keys(totals).length === Object.keys(saved).length && Object.keys(totals).every(function (key) {
      return saved[key] && saved[key].quantity === totals[key].quantity;
    });
    if (!same && state.loaded) {
      var counts = Object.keys(totals).map(function (key) { return { name: totals[key].name, quantity: totals[key].quantity }; });
      state.bakes.counts = state.bakes.counts.filter(function (count) { return count.date !== date; }).concat(Object.keys(totals).map(function (key) {
        return { date: date, loaf: key, name: totals[key].name, quantity: totals[key].quantity };
      }));
      bakeQueue = bakeQueue.then(function () { return api("POST", "bakes/counts", { date: date, counts: counts }); }).catch(function () {});
    }
    return totals;
  }

  // Loaves moved off a day come off its saved count here too (the server
  // does the same), so the Bakes tab doesn't save the old count back.
  function takeOffCounted(date, items) {
    if (!state.bakes || !date) return;
    state.bakes.counts = state.bakes.counts.map(function (count) {
      if (count.date !== date) return count;
      var gone = 0;
      Object.keys(items).forEach(function (name) { if (loafKey(name) === count.loaf) gone += Number(items[name]) || 0; });
      return gone ? { date: count.date, loaf: count.loaf, name: count.name, quantity: Math.max(0, count.quantity - gone) } : count;
    }).filter(function (count) { return count.quantity > 0; });
  }

  // Order days to show: from 3 days ago on, with orders or added loaves.
  function bakeDates() {
    var from = addDays(today(), -3);
    var seen = {};
    state.orders.forEach(function (order) { if (order.deliveryDate) seen[order.deliveryDate] = true; });
    state.bakes.extras.forEach(function (extra) { seen[extra.date] = true; });
    state.bakes.counts.forEach(function (count) { seen[count.date] = true; });
    return Object.keys(seen).filter(function (date) { return date >= from; }).sort();
  }

  // Every loaf for the day, split into batches of 2 (6 → 2, 2, 2; 5 → 2, 2, 1).
  function bakeBatches(date) {
    var loaves = countedOn(date);
    state.bakes.extras.forEach(function (extra) {
      if (extra.date !== date) return;
      var key = loafKey(extra.name);
      if (!loaves[key]) loaves[key] = { name: extra.name, quantity: 0 };
      loaves[key].quantity += extra.quantity;
    });
    var keys = Object.keys(loaves).filter(function (key) { return loaves[key].quantity > 0; });
    keys.sort(function (a, b) { return loaves[b].quantity - loaves[a].quantity || loaves[a].name.localeCompare(loaves[b].name); });
    var rows = [];
    keys.forEach(function (key) {
      var total = loaves[key].quantity;
      var count = Math.ceil(total / 2);
      for (var i = 0; i < count; i++) {
        rows.push({ key: key, name: loaves[key].name, batch: i, of: count, quantity: Math.min(2, total - i * 2) });
      }
    });
    return rows;
  }

  function progressOf(date, row) {
    var found = state.bakes.progress.find(function (p) { return p.date === date && p.loaf === row.key && p.batch === row.batch; });
    if (!found) {
      found = { date: date, loaf: row.key, batch: row.batch, autolyse: false, ferment: "", folds: 0, bulk1: false, shape: 0, bulk2: 0, proof: false, bake: 0 };
      state.bakes.progress.push(found);
    }
    return found;
  }

  // Sets steps right away on the page, then saves them in order.
  function saveSteps(date, changes) {
    changes.forEach(function (change) { progressOf(date, change.row)[change.field] = change.value; });
    // The row just changed lights up for a moment, to show where it landed.
    state.bakeFlash = changes.length === 1 ? changes[0].row.key + "|" + changes[0].row.batch : null;
    renderBakes();
    state.bakeFlash = null;
    var body = { date: date, changes: changes.map(function (change) { return { loaf: change.row.key, batch: change.row.batch, field: change.field, value: change.value }; }) };
    bakeQueue = bakeQueue.then(function () { return api("POST", "bakes/progress", body); }).catch(function (error) {
      if (error.message === "signed-out") return;
      state.bakesNote = "Couldn't save: " + error.message;
      loadBakes();
    });
  }

  // Now on this device's clock, as "2026-12-19T07:30".
  function nowStamp() {
    var now = new Date();
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + "T" + pad(now.getHours()) + ":" + pad(now.getMinutes());
  }

  // "2026-12-19T07:30" → "Sat, Dec 19, 7:30 am"; "07:30" → "7:30 am".
  function fermentLabel(stamp) {
    var time = stamp.length > 5 ? stamp.slice(11, 16) : stamp;
    var h = Number(time.slice(0, 2)), m = time.slice(3, 5);
    var clock = (h % 12 || 12) + ":" + m + (h < 12 ? " am" : " pm");
    if (stamp.length <= 5) return clock;
    var d = new Date(stamp.slice(0, 10) + "T12:00:00Z");
    return d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }) + ", " + clock;
  }

  function hoursText(value) {
    return String(value).replace(".5", "½").replace(/^0½/, "½") + " h";
  }

  // Shape and Bake are ticked loaf by loaf: bit 1 the batch's first loaf, bit 2 its second.
  function loafBits(row) { return (1 << row.quantity) - 1; }
  function loavesDone(date, row, field) {
    var value = Number(progressOf(date, row)[field]) & loafBits(row);
    return (value & 1) + ((value >> 1) & 1);
  }
  function allLoavesDone(date, row, field) { return loavesDone(date, row, field) === row.quantity; }

  function stepCell(date, row, step) {
    var p = progressOf(date, row);
    var cell = el("td", { class: "step step-" + step.kind, "data-label": step.label });
    var name = row.name + " batch " + (row.batch + 1) + ": " + step.label;
    if (step.kind === "loaves") {
      var ticks = el("span", { class: "loaf-ticks" });
      for (var i = 0; i < row.quantity; i++) (function (bit, n) {
        var one = el("input", { type: "checkbox", "aria-label": name + (row.quantity > 1 ? ", loaf " + n : "") });
        one.checked = Boolean(Number(p[step.field]) & bit);
        one.addEventListener("change", function () {
          var value = Number(progressOf(date, row)[step.field]) & loafBits(row);
          saveSteps(date, [{ row: row, field: step.field, value: one.checked ? value | bit : value & ~bit }]);
        });
        ticks.append(el("label", { class: "tick" }, one));
      })(1 << i, i + 1);
      cell.append(ticks);
    } else if (step.kind === "flag") {
      var box = el("input", { type: "checkbox", "aria-label": name });
      box.checked = Boolean(p[step.field]);
      box.addEventListener("change", function () { saveSteps(date, [{ row: row, field: step.field, value: box.checked }]); });
      cell.append(el("label", { class: "tick" }, box));
    } else if (step.kind === "time") {
      // Ferment start ("2026-12-19T07:30"; older ones are only "07:30"): shown as text,
      // changed only after clicking it, in one date-and-time box.
      var stamp = p.ferment || "";
      var key = row.key + "|" + row.batch;
      if (state.fermentEditing === key) {
        var box = el("input", { type: "datetime-local", class: "ferment-edit", value: stamp.length > 5 ? stamp : (stamp ? nowStamp().slice(0, 11) + stamp : nowStamp()), "aria-label": name });
        var done = false;
        var finish = function (save) {
          if (done) return;
          done = true;
          state.fermentEditing = null;
          if (save && box.value && box.value !== stamp) saveSteps(date, [{ row: row, field: "ferment", value: box.value.slice(0, 16) }]);
          else renderBakes();
        };
        box.addEventListener("change", function () { finish(true); });
        box.addEventListener("keydown", function (event) { if (event.key === "Escape") finish(false); if (event.key === "Enter") finish(true); });
        box.addEventListener("blur", function () { setTimeout(function () { finish(false); }, 150); });
        setTimeout(function () { box.focus(); }, 0);
        cell.append(box);
      } else if (stamp) {
        var shown = el("button", { type: "button", class: "ferment-shown", text: fermentLabel(stamp), title: "Change the ferment start", "aria-label": name + ": " + fermentLabel(stamp) + ". Change" });
        shown.addEventListener("click", function () { state.fermentEditing = key; renderBakes(); });
        cell.append(shown);
      } else {
        var now = el("button", { type: "button", class: "mini", text: "Now" });
        now.addEventListener("click", function () { saveSteps(date, [{ row: row, field: "ferment", value: nowStamp() }]); });
        var set = el("button", { type: "button", class: "mini quiet", text: "Set", "aria-label": "Set " + name });
        set.addEventListener("click", function () { state.fermentEditing = key; renderBakes(); });
        cell.append(el("span", { class: "time-row" }, now, set));
      }
    } else {
      var value = Number(p[step.field]) || 0;
      var less = el("button", { type: "button", class: "mini", text: "−", "aria-label": "Less: " + name });
      less.disabled = value <= 0;
      less.addEventListener("click", function () { saveSteps(date, [{ row: row, field: step.field, value: Math.max(0, value - step.step) }]); });
      var more = el("button", { type: "button", class: "mini", text: "+", "aria-label": "More: " + name });
      more.disabled = value >= step.max;
      more.addEventListener("click", function () { saveSteps(date, [{ row: row, field: step.field, value: Math.min(step.max, value + step.step) }]); });
      cell.append(el("span", { class: "counter" }, less, el("b", { text: step.field === "bulk2" ? hoursText(value) : String(value) }), more));
    }
    return cell;
  }

  // The "All batches" row: tick, start or add to every batch at once.
  function allCell(date, rows, step) {
    var cell = el("td", { class: "step", "data-label": step.label });
    var label, changes;
    if (step.kind === "loaves") {
      var everyLoaf = rows.every(function (row) { return allLoavesDone(date, row, step.field); });
      label = everyLoaf ? "Untick all" : "Tick all";
      changes = rows.map(function (row) { return { row: row, field: step.field, value: everyLoaf ? 0 : loafBits(row) }; });
    } else if (step.kind === "flag") {
      var allDone = rows.every(function (row) { return progressOf(date, row)[step.field]; });
      label = allDone ? "Untick all" : "Tick all";
      changes = rows.map(function (row) { return { row: row, field: step.field, value: !allDone }; });
    } else if (step.kind === "time") {
      label = "All now";
      var time = nowStamp();
      changes = rows.filter(function (row) { return !progressOf(date, row).ferment; }).map(function (row) { return { row: row, field: "ferment", value: time }; });
      if (!changes.length) return cell;
    } else {
      label = step.field === "bulk2" ? "+1 h all" : "+1 all";
      changes = rows.map(function (row) { return { row: row, field: step.field, value: Math.min(step.max, (Number(progressOf(date, row)[step.field]) || 0) + step.step) }; });
    }
    cell.append(el("button", { type: "button", class: "mini wide", text: label, onclick: function () { saveSteps(date, changes); } }));
    return cell;
  }

  // Add loaves: a dropdown of loaves (on the menu, then past) you can type in to
  // search, or to name a new test loaf; then how many.
  function addLoavesForm(date) {
    var f = state.bakeForm || (state.bakeForm = { picked: "", qty: 1 });
    var onMenu = {}, past = {};
    state.orders.forEach(function (order) { order.items.forEach(function (item) { onMenu[loafKey(item.name)] = item.name; }); });
    if (state.menu && state.menu.items) state.menu.items.forEach(function (item) {
      var key = loafKey(item.name);
      if (item.removed) { if (!onMenu[key]) past[key] = item.name; }
      else { onMenu[key] = item.name; delete past[key]; }
    });
    var known = Object.assign({}, past, onMenu);
    function sorted(map) { return Object.keys(map).map(function (key) { return map[key]; }).sort(function (a, b) { return a.localeCompare(b); }); }

    var input = el("input", { type: "text", class: "combo-input", placeholder: "Choose a loaf", maxlength: "60", autocomplete: "off",
      role: "combobox", "aria-expanded": "false", "aria-controls": "loaf-list", "aria-label": "Loaf" });
    input.value = f.picked;
    var tick = el("span", { class: "combo-tick", "aria-hidden": "true", text: "✓" });
    var caret = el("button", { type: "button", class: "combo-caret", tabindex: "-1", "aria-label": "Show loaves", text: "▾" });
    var list = el("ul", { id: "loaf-list", class: "combo-list", role: "listbox", hidden: "hidden" });
    var combo = el("div", { class: "combo" }, tick, input, caret, list);
    var qtyValue = el("b", { class: "qty-value" });
    var less = el("button", { type: "button", class: "mini big", text: "−", "aria-label": "Fewer" });
    var more = el("button", { type: "button", class: "mini big", text: "+", "aria-label": "More" });
    var add = el("button", { type: "submit", class: "pill go" });
    var cancel = el("button", { type: "button", class: "pill quiet", text: "Cancel", onclick: function () { state.bakesAdding = false; state.bakeForm = null; renderBakes(); } });
    var error = el("p", { class: "error", role: "alert", hidden: "hidden" });
    var options = [];
    var active = -1;

    function pick(name) {
      f.picked = name;
      input.value = name;
      close();
      error.hidden = true;
      draw();
    }

    function fill() {
      var typed = input.value.replace(/\s+/g, " ").trim();
      // Showing the picked loaf lists everything; typing searches.
      var query = f.picked && typed === f.picked ? "" : loafKey(typed);
      var match = function (name) { return !query || loafKey(name).indexOf(query) !== -1; };
      var rows = [];
      options = [];
      function section(title, names) {
        names = names.filter(match);
        if (!names.length) return;
        rows.push(el("li", { class: "combo-head", role: "presentation", text: title }));
        names.forEach(function (name) { rows.push(option(name, name)); });
      }
      function option(name, label, isNew) {
        var chosen = f.picked && loafKey(f.picked) === loafKey(name);
        var li = el("li", { class: "combo-option" + (chosen ? " chosen" : "") + (isNew ? " new" : ""), role: "option", "aria-selected": String(Boolean(chosen)), id: "loaf-opt-" + options.length },
          el("span", { text: label }), chosen ? el("span", { class: "opt-tick", text: "✓" }) : null);
        var index = options.length;
        li.addEventListener("mousedown", function (event) { event.preventDefault(); });
        li.addEventListener("click", function () { pick(name); });
        li.addEventListener("mousemove", function () { if (active !== index) { active = index; mark(); } });
        options.push({ li: li, name: name });
        return li;
      }
      section("On the menu", sorted(onMenu));
      section("Past flavours", sorted(past));
      if (typed && !known[loafKey(typed)]) {
        rows.push(el("li", { class: "combo-head", role: "presentation", text: "Test or new loaf" }));
        rows.push(option(typed, "Add “" + typed + "” as a new loaf", true));
      }
      if (!rows.length) rows.push(el("li", { class: "combo-empty", text: state.menu ? "No loaves match." : "Loading your menu…" }));
      list.replaceChildren(...rows);
      var chosenIndex = options.findIndex(function (o) { return f.picked && loafKey(o.name) === loafKey(f.picked); });
      active = query ? 0 : chosenIndex;
      mark();
    }

    function mark() {
      options.forEach(function (o, i) { o.li.classList.toggle("active", i === active); });
      if (options[active]) {
        input.setAttribute("aria-activedescendant", options[active].li.id);
        var li = options[active].li;
        if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop - 30;
        else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
      } else input.removeAttribute("aria-activedescendant");
    }

    function open() {
      if (!list.hidden) return;
      list.hidden = false;
      combo.classList.add("open");
      input.setAttribute("aria-expanded", "true");
      fill();
    }
    function close() {
      list.hidden = true;
      combo.classList.remove("open");
      input.setAttribute("aria-expanded", "false");
    }

    function draw() {
      combo.classList.toggle("has-pick", Boolean(f.picked) && input.value === f.picked);
      qtyValue.textContent = String(f.qty);
      less.disabled = f.qty <= 1;
      more.disabled = f.qty >= 50;
      add.disabled = !f.picked;
      add.textContent = f.picked ? "Add " + loavesText(f.qty) + " of " + f.picked : "Choose a loaf first";
    }

    input.addEventListener("focus", function () { input.select(); open(); });
    input.addEventListener("click", open);
    input.addEventListener("blur", function () {
      close();
      // Leaving without choosing puts back the loaf that was picked.
      input.value = f.picked;
      draw();
    });
    input.addEventListener("input", function () {
      if (loafKey(input.value) !== loafKey(f.picked)) f.picked = "";
      open();
      fill();
      draw();
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        open();
        if (!options.length) return;
        active = event.key === "ArrowDown" ? Math.min(options.length - 1, active + 1) : Math.max(0, active - 1);
        mark();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (!list.hidden && options[active]) pick(options[active].name);
        else if (f.picked) form.requestSubmit();
      } else if (event.key === "Escape" && !list.hidden) {
        event.preventDefault();
        close();
      }
    });
    caret.addEventListener("mousedown", function (event) { event.preventDefault(); });
    caret.addEventListener("click", function () { if (list.hidden) { input.focus(); open(); } else close(); });
    less.addEventListener("click", function () { f.qty = Math.max(1, f.qty - 1); draw(); });
    more.addEventListener("click", function () { f.qty = Math.min(50, f.qty + 1); draw(); });

    var form = el("form", { class: "add-loaves" },
      el("div", { class: "add-title" }, el("h3", { text: "Add loaves" }), el("p", { class: "hint", text: "For loaves that didn't come through the website. Type to search, or to name a test loaf." })),
      el("div", { class: "add-row" }, combo, el("div", { class: "qty-step" }, less, qtyValue, more)),
      el("div", { class: "add-buttons" }, cancel, add),
      error);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (!f.picked) return;
      add.disabled = true;
      api("POST", "bakes/loaves", { date: date, name: known[loafKey(f.picked)] || f.picked, quantity: f.qty }).then(function (result) {
        state.bakes.extras.push(result.extra);
        state.bakesAdding = false;
        state.bakeForm = null;
        state.bakesNote = "Added " + loavesText(result.extra.quantity) + " of " + result.extra.name + ".";
        renderBakes();
      }).catch(function (e) {
        if (e.message === "signed-out") return;
        add.disabled = false;
        error.hidden = false;
        error.textContent = e.message;
      });
    });
    draw();
    if (!f.picked) setTimeout(function () { input.focus(); }, 0);
    return form;
  }

  // One hand-added loaf: rename it (it keeps its ticks) or remove it.
  function addedRow(extra) {
    var remove = el("button", { type: "button", class: "pill quiet", text: "Remove" });
    remove.addEventListener("click", function () {
      remove.disabled = true;
      api("POST", "bakes/loaves/" + extra.id + "/remove").then(function () {
        state.bakes.extras = state.bakes.extras.filter(function (other) { return other.id !== extra.id; });
        state.bakesNote = "";
        renderBakes();
      }).catch(function (e) {
        if (e.message === "signed-out") return;
        remove.disabled = false;
        state.bakesNote = "Couldn't remove: " + e.message;
        renderBakes();
      });
    });
    if (state.bakesRenaming !== extra.id) {
      var rename = el("button", { type: "button", class: "pill quiet", text: "Rename", onclick: function () { state.bakesRenaming = extra.id; renderBakes(); } });
      return el("li", {}, el("span", { text: extra.quantity + "\u00a0×\u00a0" + extra.name }), el("span", { class: "row-buttons" }, rename, remove));
    }
    var input = el("input", { type: "text", class: "rename-input", maxlength: "60", value: extra.name, "aria-label": "New name for " + extra.name });
    var save = el("button", { type: "submit", class: "pill go", text: "Save" });
    var cancel = el("button", { type: "button", class: "pill quiet", text: "Cancel", onclick: function () { state.bakesRenaming = null; renderBakes(); } });
    var form = el("form", { class: "rename-form" }, el("span", { class: "muted", text: extra.quantity + "\u00a0×" }), input, save, cancel);
    input.addEventListener("keydown", function (event) { if (event.key === "Escape") { state.bakesRenaming = null; renderBakes(); } });
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var typed = input.value.replace(/\s+/g, " ").trim();
      if (!typed) { input.focus(); return; }
      // A loaf you already have keeps its usual spelling.
      var known = {};
      state.orders.forEach(function (order) { order.items.forEach(function (item) { known[loafKey(item.name)] = item.name; }); });
      if (state.menu && state.menu.items) state.menu.items.forEach(function (item) { known[loafKey(item.name)] = item.name; });
      save.disabled = true;
      api("POST", "bakes/loaves/" + extra.id + "/rename", { name: known[loafKey(typed)] || typed }).then(function (result) {
        state.bakesRenaming = null;
        state.bakesNote = "Renamed to " + result.extra.name + ".";
        return loadBakes();
      }).catch(function (e) {
        if (e.message === "signed-out") return;
        save.disabled = false;
        state.bakesNote = "Couldn't rename: " + e.message;
        renderBakes();
      });
    });
    setTimeout(function () { input.focus(); input.select(); }, 0);
    return el("li", {}, form);
  }

  function renderBakes() {
    var view = $("bakes-view");
    if (state.bakesError) {
      view.replaceChildren(el("p", { class: "error", text: state.bakesError }), el("button", { type: "button", text: "Try again", onclick: loadBakes }));
      return;
    }
    if (!state.bakes || !state.loaded) {
      view.replaceChildren(el("p", { class: "empty", text: "Loading your bakes…" }));
      return;
    }
    if (!state.bakes.ready) {
      view.replaceChildren(el("p", { class: "empty", text: "The bake tracker needs the pickup database. See README, “Pickup drops”." }));
      return;
    }
    var dates = bakeDates();
    if (!state.bakeDate || (dates.indexOf(state.bakeDate) === -1 && state.bakeDate !== today())) {
      state.bakeDate = dates.find(function (date) { return date >= today(); }) || dates[dates.length - 1] || today();
    }
    var date = state.bakeDate;
    if (dates.indexOf(date) === -1) { dates.push(date); dates.sort(); }
    var rows = bakeBatches(date);
    var loaves = rows.reduce(function (total, row) { return total + row.quantity; }, 0);
    var baked = rows.reduce(function (total, row) { return total + loavesDone(date, row, "bake"); }, 0);

    // Every day as a button; the arrows scroll when there are more than fit.
    function go(d) { state.bakeDate = d; state.bakesAdding = false; state.bakeForm = null; state.bakesNote = ""; renderBakes(); }
    var strip = el("div", { class: "date-strip", role: "tablist", "aria-label": "Order days" }, ...dates.map(function (d) {
      var count = bakeBatches(d).reduce(function (total, row) { return total + row.quantity; }, 0);
      var parts = shortDate(d).split(", ");
      var chip = el("button", { type: "button", role: "tab", class: "date-chip" + (d === date ? " on" : "") + (d < today() ? " past" : ""), "aria-selected": String(d === date) },
        el("span", { class: "dc-day", text: d === today() ? "Today" : parts[0] }),
        el("b", { class: "dc-date", text: parts[1] }),
        el("span", { class: "dc-count", text: count ? loavesText(count) : "No loaves" }));
      chip.addEventListener("click", function () { go(d); });
      return chip;
    }));
    var back = el("button", { type: "button", class: "strip-arrow", "aria-label": "Earlier days", text: "‹" });
    var next = el("button", { type: "button", class: "strip-arrow", "aria-label": "Later days", text: "›" });
    function arrows() {
      var overflow = strip.scrollWidth > strip.clientWidth + 2;
      back.hidden = next.hidden = !overflow;
      back.disabled = strip.scrollLeft <= 2;
      next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
    }
    back.addEventListener("click", function () { strip.scrollBy({ left: -strip.clientWidth * 0.8, behavior: "smooth" }); });
    next.addEventListener("click", function () { strip.scrollBy({ left: strip.clientWidth * 0.8, behavior: "smooth" }); });
    strip.addEventListener("scroll", arrows);
    setTimeout(function () {
      var on = strip.querySelector(".date-chip.on");
      if (on) strip.scrollLeft = Math.max(0, on.offsetLeft - strip.offsetLeft - 8);
      arrows();
    }, 0);
    if (stripWatch) stripWatch.disconnect();
    if (window.ResizeObserver) { stripWatch = new ResizeObserver(arrows); stripWatch.observe(strip); }

    var head = el("div", { class: "card bake-head" },
      el("div", { class: "bake-pick" }, back, strip, next),
      el("h2", { text: longDate(date) }),
      el("p", { class: "muted", text: rows.length
        ? loavesText(loaves) + " · " + baked + " of " + loaves + " baked · Start by " + shortDate(addDays(date, -3))
        : "No loaves for this day yet." })
    );

    var table = null;
    if (rows.length) {
      var body = el("tbody", {}, ...rows.map(function (row) {
        var done = allLoavesDone(date, row, "bake");
        var flash = state.bakeFlash === row.key + "|" + row.batch;
        return el("tr", { class: (done ? "done " : "") + (row.batch === 0 ? "first " : "") + (flash ? "flash" : "") },
          el("th", { scope: "row", class: "loaf" }, el("span", { text: row.name }), row.of > 1 ? el("small", { text: "Batch " + (row.batch + 1) + " of " + row.of }) : null),
          el("td", { class: "qty-cell", "data-label": "Qty" }, el("b", { text: String(row.quantity) })),
          ...BAKE_STEPS.map(function (step) { return stepCell(date, row, step); })
        );
      }));
      var foot = rows.length > 1 ? el("tfoot", {}, el("tr", {},
        el("th", { scope: "row", class: "loaf" }, el("span", { text: "All batches" })),
        el("td", { class: "qty-cell", "data-label": "Qty" }, el("b", { text: String(loaves) })),
        ...BAKE_STEPS.map(function (step) { return allCell(date, rows, step); })
      )) : null;
      table = el("div", { class: "bake-scroll" }, el("table", { class: "bake-table" },
        el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "Loaf" }), el("th", { scope: "col", text: "Qty" }),
          ...BAKE_STEPS.map(function (step) {
            // A note like "fridge" goes on its own line under the title.
            return step.note
              ? el("th", { scope: "col", "aria-label": step.label }, el("span", { text: step.title }), el("small", { class: "th-note", text: step.note }))
              : el("th", { scope: "col", text: step.label });
          }))),
        body, foot));
    }

    var extras = state.bakes.extras.filter(function (extra) { return extra.date === date; });
    var added = extras.length ? el("div", { class: "card bake-extras" },
      el("h3", { text: "Added by hand" }),
      el("p", { class: "hint", text: "Only loaves you added can be renamed, say from “Extra” once you know the flavour." }),
      el("ul", {}, ...extras.map(addedRow))) : null;

    var addButton = el("button", { type: "button", class: "pill", text: "+ Add loaves", onclick: function () { state.bakesAdding = true; state.bakeForm = null; if (!state.menu) loadMenu(); renderBakes(); } });
    view.replaceChildren(...[
      head,
      state.bakesNote ? el("p", { class: "hint note", role: "status", text: state.bakesNote }) : null,
      table,
      state.bakesAdding ? el("div", { class: "card" }, addLoavesForm(date)) : el("div", { class: "bake-actions" }, addButton),
      added
    ].filter(Boolean));
  }

  /* ---------- Menu ---------- */

  function loadMenu() {
    state.menuError = "";
    return api("GET", "menu").then(function (data) {
      state.menu = data;
      if (state.tab === "menu") renderMenu();
      if (state.tab === "bakes" && state.bakesAdding) renderBakes();
    }).catch(function (error) {
      if (error.message === "signed-out") return;
      state.menuError = error.message;
      if (state.tab === "menu") renderMenu();
    });
  }

  function onMenuItems() {
    return state.menu.items.filter(function (item) { return !item.removed; });
  }

  function putMenuItem(item) {
    var index = state.menu.items.findIndex(function (other) { return other.id === item.id; });
    if (index === -1) state.menu.items.push(item);
    else state.menu.items[index] = item;
  }

  function renderMenu() {
    var view = $("menu-view");
    if (state.menuError) {
      view.replaceChildren(el("p", { class: "error", text: state.menuError }), el("button", { type: "button", text: "Try again", onclick: loadMenu }));
      return;
    }
    if (!state.menu) {
      view.replaceChildren(el("p", { class: "empty", text: "Loading the menu…" }));
      return;
    }
    if (!state.menu.ready) {
      view.replaceChildren(el("p", { class: "empty", text: "The menu needs the pickup database. See README, “Pickup drops”." }));
      return;
    }

    var onMenu = onMenuItems();
    var off = state.menu.items.filter(function (item) { return item.removed; });
    var children = [
      state.menuNote ? el("p", { class: "menu-note", role: "status", text: state.menuNote }) : null,
      el("div", { class: "menu-heading first" }, el("h2", { text: "On the menu now" }), el("span", { class: "count", text: String(onMenu.length) }), el("span", { class: "live", text: "Live" })),
      el("p", { class: "menu-intro", text: "What customers can order, in this order. Changes show on the order page right away." })
    ];

    if (state.menuEditing === "new") children.push(menuForm(null));
    else children.push(el("button", { type: "button", class: "add-pickup", text: "+ Add a loaf", onclick: function () { state.menuEditing = "new"; state.menuNote = ""; renderMenu(); } }));
    children.push(el("div", { style: "height:12px" }));

    onMenu.forEach(function (item, index) {
      children.push(state.menuEditing === item.id ? menuForm(item) : menuRow(item, index, onMenu));
    });
    if (!onMenu.length) children.push(el("p", { class: "empty", text: "Nothing on the menu. Add a loaf, or bring one back from past flavours below." }));

    children.push(
      el("div", { class: "menu-heading" }, el("h2", { text: "Past flavours" }), el("span", { class: "count", text: String(off.length) }), el("span", { class: "gone", text: "Not for sale" })),
      el("p", { class: "menu-intro", text: "Off the menu, most recent first. Customers see these greyed out under \u201cPast flavours\u201d on the order page. Edit one as much as you like; it only goes back on sale when you bring it back." })
    );
    off.forEach(function (item) {
      children.push(state.menuEditing === item.id ? menuForm(item) : pastRow(item));
    });
    if (!off.length) children.push(el("p", { class: "empty", text: "No past flavours yet. Loaves you take off the menu land here." }));

    view.replaceChildren(...children.filter(Boolean));
  }

  // Places a photo in its card the way the order page does (see frameImage in menu.js).
  function frame(img, item) {
    var x = Number(item.imageX), y = Number(item.imageY), zoom = Math.max(100, Number(item.imageZoom) || 100);
    if (!isFinite(x)) x = 50;
    if (!isFinite(y)) y = 50;
    img.style.objectPosition = x + "% " + y + "%";
    img.style.transformOrigin = x + "% " + y + "%";
    img.style.transform = zoom === 100 ? "" : "scale(" + zoom / 100 + ")";
  }

  function menuThumb(item) {
    var box = el("div", { class: "menu-thumb" });
    if (item.imageUrl) {
      var img = el("img", { src: item.imageUrl, alt: "", loading: "lazy" });
      frame(img, item);
      box.append(img);
    } else {
      box.append(el("div", { class: "menu-tile", text: item.name }));
    }
    return box;
  }

  function menuRow(item, index, onMenu) {
    function move(delta) {
      var ids = onMenu.map(function (other) { return other.id; });
      var to = index + delta;
      ids.splice(to, 0, ids.splice(index, 1)[0]);
      state.menuNote = "";
      api("POST", "menu/order", { ids: ids }).then(function (result) {
        state.menu.items = result.items;
        renderMenu();
      }).catch(function (error) {
        if (error.message !== "signed-out") alertInCard(up, error.message);
      });
    }
    var up = el("button", { type: "button", "aria-label": "Move " + item.name + " up", text: "↑", onclick: function () { move(-1); } });
    var down = el("button", { type: "button", "aria-label": "Move " + item.name + " down", text: "↓", onclick: function () { move(1); } });
    up.disabled = index === 0;
    down.disabled = index === onMenu.length - 1;

    var remove = el("button", { type: "button", class: "linkish danger", text: "Take off the menu" });
    var confirming = false;
    remove.addEventListener("click", function () {
      if (!confirming) {
        confirming = true;
        remove.textContent = "Yes, move it to past flavours";
        return;
      }
      remove.disabled = true;
      api("POST", "menu/" + item.id + "/remove", { removed: true }).then(function (result) {
        putMenuItem(result.item);
        state.menuNote = item.name + " is off the menu, at the top of past flavours.";
        renderMenu();
      }).catch(function (error) {
        remove.disabled = false;
        if (error.message !== "signed-out") alertInCard(remove, error.message);
      });
    });

    return el("article", { class: "card menu-item" },
      menuThumb(item),
      el("div", {},
        el("h3", { text: item.name },
          item.vegan ? el("span", { class: "badge vegan", text: "Vegan" }) : null,
          item.limited ? el("span", { class: "badge ribbon", text: item.limitedLabel || "Limited Time" }) : null
        ),
        el("p", { class: "price" }, money(item.price), el("span", { text: " · up to " + item.maxQuantity + " per order" })),
        item.description ? el("p", { class: "desc", text: item.description }) : null,
        el("p", { class: "ingr", text: item.ingredients.length ? "Ingredients: " + item.ingredients.join(", ") : "No extra ingredients" })
      ),
      el("div", { class: "menu-actions" },
        el("button", { type: "button", class: "linkish", text: "Edit", onclick: function () { state.menuEditing = item.id; state.menuNote = ""; renderMenu(); } }),
        remove,
        el("div", { class: "order" }, up, down)
      )
    );
  }

  // Puts a past flavour back on the menu, at the end.
  function bringBack(item) {
    return api("POST", "menu/" + item.id + "/remove", { removed: false }).then(function (result) {
      putMenuItem(result.item);
      state.menuEditing = null;
      state.menuNote = result.item.name + " is back on the menu, at the end. Use the arrows to move it.";
      return loadMenu();
    });
  }

  function pastRow(item) {
    var edit = el("button", { type: "button", class: "linkish", text: "Edit", onclick: function () {
      state.menuEditing = item.id;
      state.menuNote = "";
      renderMenu();
    } });
    var back = el("button", { type: "button", class: "bring-back", text: "Bring back to the menu" });
    back.addEventListener("click", function () {
      back.disabled = true;
      bringBack(item).then(function () { window.scrollTo(0, 0); }).catch(function (error) {
        back.disabled = false;
        if (error.message !== "signed-out") alertInCard(back, error.message);
      });
    });
    return el("article", { class: "card menu-item past" },
      menuThumb(item),
      el("div", {},
        el("h3", { text: item.name },
          item.vegan ? el("span", { class: "badge vegan", text: "Vegan" }) : null
        ),
        el("p", { class: "price" }, el("span", { text: "Last price " + money(item.price) })),
        item.description ? el("p", { class: "desc", text: item.description }) : null,
        item.ingredients.length ? el("p", { class: "ingr", text: "Ingredients: " + item.ingredients.join(", ") }) : null
      ),
      el("div", { class: "menu-actions" }, edit, back)
    );
  }

  // Makes a phone photo small enough to load quickly on the order page.
  function shrinkPhoto(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        // Sharp on phone and laptop screens (cards show at up to ~400px, twice that on sharp screens).
        var scale = Math.min(1, 1200 / img.naturalWidth, 1500 / img.naturalHeight);
        var canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        var context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        var attempt = function (quality) {
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error("Couldn't read that photo.")); return; }
            if (blob.size > 1400000 && quality > 0.5) { attempt(quality - 0.15); return; }
            resolve(blob);
          }, "image/jpeg", quality);
        };
        attempt(0.9);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("Couldn't read that photo. Please choose a JPG or PNG."));
      };
      img.src = url;
    });
  }

  function uploadPhoto(blob) {
    return fetch("/admin/api/menu/photos", {
      method: "POST",
      headers: { "Content-Type": "image/jpeg" },
      body: blob,
      credentials: "same-origin"
    }).then(function (response) {
      return response.json().catch(function () { return {}; }).then(function (data) {
        if (response.status === 401) { showSignIn(); throw new Error("signed-out"); }
        if (!response.ok) throw new Error(data.error || "Couldn't upload the photo.");
        return data;
      });
    });
  }

  var BASE_INGREDIENTS = ["Organic Unbleached All Purpose Flour", "Water", "Sea Salt"];

  function menuForm(item) {
    var isNew = !item;
    // A past flavour is edited without going back on the menu, until you say so.
    var isPast = Boolean(item && item.removed);
    var draft = {
      image: item ? item.image : "",
      imageUrl: item ? item.imageUrl : "",
      imageX: item ? item.imageX : 50,
      imageY: item ? item.imageY : 50,
      imageZoom: item ? item.imageZoom : 100
    };
    var uid = "menu-" + (item ? item.id : "new") + "-";
    function field(label, input, hint, wide) {
      input.id = input.id || uid + label.toLowerCase().replace(/[^a-z]+/g, "-");
      return el("div", { class: wide ? "wide" : "" }, el("label", { for: input.id, text: label }), input, hint ? el("p", { class: "hint", text: hint }) : null);
    }

    var name = el("input", { type: "text", maxlength: "60", value: item ? item.name : "", placeholder: "e.g. Cinnamon Swirl" });
    var price = el("input", { type: "number", min: "1", max: "200", step: "0.01", inputmode: "decimal", value: item ? (item.price / 100).toFixed(2) : "16.00" });
    var description = el("textarea", { rows: "2", maxlength: "240", placeholder: "One line that makes people want it" });
    description.value = item ? item.description : "";
    var ingredients = el("textarea", { rows: "2", placeholder: "e.g. Cinnamon, Brown Sugar, Butter" });
    ingredients.value = item ? item.ingredients.join(", ") : "";
    var most = el("input", { type: "number", min: "1", max: "20", step: "1", inputmode: "numeric", value: item ? String(item.maxQuantity) : "6" });

    var vegan = el("input", { type: "checkbox", id: uid + "vegan" });
    vegan.checked = Boolean(item && item.vegan);
    var limited = el("input", { type: "checkbox", id: uid + "limited" });
    limited.checked = Boolean(item && item.limited);
    var label = el("input", { type: "text", maxlength: "24", value: item && item.limitedLabel ? item.limitedLabel : "Limited Time", placeholder: "Limited Time" });
    var labelField = field("Ribbon text", label, "Shown on the photo, e.g. Limited Time or Holiday Special.", true);
    labelField.hidden = !limited.checked;

    function typedIngredients() {
      return ingredients.value.split(/[,\n]/).map(function (part) { return part.trim(); }).filter(Boolean);
    }

    /* ----- The live preview: the order page's card ----- */

    var photoBox = el("div", { class: "photo", title: "Drag to move the photo" });
    var ingrOpen = false;
    var info = el("div", { class: "info" });
    var preview = el("div", { class: "card-preview", "aria-label": "Preview of the card on the order page" }, photoBox, info);
    var photoImg = null;

    function drawPhoto() {
      var parts = [];
      if (draft.imageUrl) {
        if (!photoImg || photoImg.getAttribute("src") !== draft.imageUrl) photoImg = el("img", { src: draft.imageUrl, alt: "", draggable: "false" });
        frame(photoImg, draft);
        parts.push(photoImg);
      } else {
        photoImg = null;
        parts.push(el("div", { class: "empty-photo", text: "Choose a photo to see it here" }));
      }
      if (limited.checked) {
        var words = (label.value.trim() || "Limited Time").split(/\s+/);
        parts.push(el("span", { class: "ribbon" }, el("span", { class: "big", text: words[0] }), words.length > 1 ? el("span", { class: "small", text: words.slice(1).join(" ") }) : null));
      }
      if (vegan.checked) parts.push(el("span", { class: "vegan", text: "Vegan" }));
      photoBox.replaceChildren(...parts);
    }

    function drawInfo() {
      var cents = Math.round(Number(price.value) * 100);
      var toggle = el("button", { type: "button", class: "ingr-toggle", text: "Ingredients " + (ingrOpen ? "▴" : "▾") });
      toggle.addEventListener("click", function () { ingrOpen = !ingrOpen; drawInfo(); });
      info.replaceChildren(...[
        el("h4", { class: "name", text: name.value.trim() || "Loaf name" }),
        el("p", { class: "desc", text: description.value.trim() || "Your description shows here." }),
        toggle,
        ingrOpen ? el("p", { class: "ingr", text: BASE_INGREDIENTS.concat(typedIngredients()).join(", ") }) : null,
        el("p", { class: "price", text: isFinite(cents) && cents > 0 ? money(cents) : "$0.00" }),
        el("div", { class: "qty" }, el("span", { class: "off", text: "−" }), el("strong", { text: "0" }), el("span", { text: "+" }))
      ].filter(Boolean));
    }

    // Drag the photo to move it.
    var dragging = null;
    photoBox.addEventListener("pointerdown", function (event) {
      if (!draft.imageUrl) return;
      dragging = { x: event.clientX, y: event.clientY, startX: draft.imageX, startY: draft.imageY };
      photoBox.setPointerCapture(event.pointerId);
      photoBox.classList.add("dragging");
    });
    photoBox.addEventListener("pointermove", function (event) {
      if (!dragging) return;
      var box = photoBox.getBoundingClientRect();
      var speed = 150 / Math.max(draft.imageZoom / 100, 1);
      draft.imageX = Math.round(Math.min(100, Math.max(0, dragging.startX - (event.clientX - dragging.x) / box.width * speed)));
      draft.imageY = Math.round(Math.min(100, Math.max(0, dragging.startY - (event.clientY - dragging.y) / box.height * speed)));
      if (photoImg) frame(photoImg, draft);
    });
    function stopDrag() {
      dragging = null;
      photoBox.classList.remove("dragging");
    }
    photoBox.addEventListener("pointerup", stopDrag);
    photoBox.addEventListener("pointercancel", stopDrag);

    // Zoom: 100% just fills the card (it never goes smaller, so there are no gaps).
    var zoom = el("input", { type: "range", min: "100", max: "300", step: "5", value: String(draft.imageZoom), "aria-label": "Zoom" });
    var percent = el("span", { class: "percent", text: draft.imageZoom + "%" });
    function setZoom(value) {
      draft.imageZoom = Math.min(300, Math.max(100, Math.round(value / 5) * 5));
      zoom.value = String(draft.imageZoom);
      percent.textContent = draft.imageZoom + "%";
      if (photoImg) frame(photoImg, draft);
    }
    zoom.addEventListener("input", function () { setZoom(Number(zoom.value)); });
    var zoomOut = el("button", { type: "button", "aria-label": "Zoom out", text: "−", onclick: function () { setZoom(draft.imageZoom - 10); } });
    var zoomIn = el("button", { type: "button", "aria-label": "Zoom in", text: "+", onclick: function () { setZoom(draft.imageZoom + 10); } });
    var reset = el("button", { type: "button", class: "linkish", text: "Reset photo", onclick: function () {
      draft.imageX = 50;
      draft.imageY = 50;
      setZoom(100);
    } });

    reset.hidden = !draft.imageUrl;
    var file = el("input", { type: "file", accept: "image/*", hidden: "hidden" });
    var choose = el("button", { type: "button", class: "pill", text: draft.imageUrl ? "Change photo" : "Choose photo", onclick: function () { file.click(); } });
    var status = el("span", { class: "photo-status", role: "status" });
    var save = el("button", { type: "button", class: "primary", text: isNew ? "Put it on the menu" : "Save changes" });
    var saveBack = isPast ? el("button", { type: "button", class: "bring-back", text: "Save and bring back" }) : null;

    file.addEventListener("change", function () {
      var picked = file.files && file.files[0];
      file.value = "";
      if (!picked) return;
      choose.disabled = true;
      save.disabled = true;
      status.textContent = "Uploading…";
      shrinkPhoto(picked).then(uploadPhoto).then(function (result) {
        draft.image = result.image;
        draft.imageUrl = result.imageUrl;
        draft.imageX = 50;
        draft.imageY = 50;
        setZoom(100);
        status.textContent = "Uploaded. Drag or zoom to frame it, then save.";
        choose.textContent = "Change photo";
        reset.hidden = false;
        drawPhoto();
      }).catch(function (error) {
        status.textContent = error.message === "signed-out" ? "" : error.message;
      }).then(function () {
        choose.disabled = false;
        save.disabled = false;
      });
    });

    [vegan, limited, label].forEach(function (input) {
      input.addEventListener("input", function () {
        labelField.hidden = !limited.checked;
        drawPhoto();
      });
    });
    [name, description, price, ingredients].forEach(function (input) {
      input.addEventListener("input", drawInfo);
    });
    drawPhoto();
    drawInfo();

    var error = el("p", { class: "error", role: "alert", hidden: "hidden" });

    function submit(andBringBack) {
      error.hidden = true;
      save.disabled = true;
      if (saveBack) saveBack.disabled = true;
      var body = {
        name: name.value,
        description: description.value,
        ingredients: typedIngredients(),
        price: Math.round(Number(price.value) * 100),
        maxQuantity: Number(most.value),
        vegan: vegan.checked,
        limited: limited.checked,
        limitedLabel: label.value.trim() || "Limited Time",
        image: draft.image,
        imageX: draft.imageX,
        imageY: draft.imageY,
        imageZoom: draft.imageZoom
      };
      api("POST", isNew ? "menu" : "menu/" + item.id, body).then(function (result) {
        putMenuItem(result.item);
        if (andBringBack) return bringBack(result.item);
        state.menuEditing = null;
        state.menuNote = isNew ? "Added " + result.item.name + ". It's on the order page now."
          : isPast ? "Saved " + result.item.name + ". It's still a past flavour: bring it back when you're ready."
          : "Saved " + result.item.name + ". It's on the order page now.";
        renderMenu();
      }).then(function () {
        window.scrollTo(0, 0);
      }).catch(function (problem) {
        save.disabled = false;
        if (saveBack) saveBack.disabled = false;
        if (problem.message === "signed-out") return;
        error.textContent = problem.message;
        error.hidden = false;
      });
    }
    save.addEventListener("click", function () { submit(false); });
    if (saveBack) saveBack.addEventListener("click", function () { submit(true); });

    return el("div", { class: "card menu-form" },
      el("h3", { text: isNew ? "Add a loaf" : "Edit " + item.name + (isPast ? " (past flavour)" : "") }),
      isPast ? el("p", { class: "hint", text: "Saving keeps it off the menu, so you can come back to it. Bring it back when you're happy: it goes at the end of the menu." }) : null,
      el("div", { class: "menu-editor" },
        el("div", { class: "menu-editor-side" },
          el("span", { class: "label", text: "Preview: how it looks on the order page" }),
          preview,
          el("div", { class: "photo-tools" },
            el("div", { class: "row" }, choose, file, reset),
            el("div", { class: "zoom" }, zoomOut, zoom, zoomIn),
            el("div", { class: "row" }, el("span", { class: "photo-status", text: "Zoom" }), percent, status),
            el("p", { class: "hint", text: "The photo always fills the card. Drag it to choose which part shows, and zoom in to crop tighter." })
          )
        ),
        el("div", { class: "drop-form" },
          field("Name", name, null, true),
          field("Price ($)", price),
          field("Most per order", most),
          field("Description", description, null, true),
          field("Ingredients", ingredients, "Separate with commas. Flour, water and sea salt are listed on every loaf automatically.", true),
          el("label", { class: "check", for: vegan.id }, vegan, el("span", {}, "Vegan", el("small", { text: "Shows a green Vegan tag on the photo." }))),
          el("label", { class: "check", for: limited.id }, limited, el("span", {}, "Limited time", el("small", { text: "Shows a gold ribbon on the photo." }))),
          labelField,
          error,
          el("div", { class: "buttons" }, save, saveBack, el("button", { type: "button", class: "pill", text: "Cancel", onclick: function () { state.menuEditing = null; renderMenu(); } }))
        )
      )
    );
  }

  /* ---------- Past orders ---------- */

  // Delivered and picked-up orders, newest first, from the last state.pastDays days.
  function loadPast() {
    state.pastError = "";
    state.pastLoading = true;
    if (state.tab === "past") renderPast();
    api("GET", "past-orders?days=" + state.pastDays).then(function (data) {
      state.past = data;
      state.pastLoading = false;
      if (state.tab === "past") renderPast();
    }).catch(function (error) {
      state.pastLoading = false;
      if (error.message === "signed-out") return;
      state.pastError = error.message;
      if (state.tab === "past") renderPast();
    });
  }

  function renderPast() {
    var view = $("past-view");
    if (state.pastError) {
      view.replaceChildren(el("p", { class: "error", text: state.pastError }), el("button", { type: "button", text: "Try again", onclick: loadPast }));
      return;
    }
    if (!state.past) {
      view.replaceChildren(el("p", { class: "empty", text: "Loading past orders\u2026" }));
      return;
    }

    var data = state.past;
    var search = el("input", { type: "search", id: "past-search", class: "past-search", placeholder: "Search by name, email, phone or loaf", value: state.pastQuery, "aria-label": "Search past orders" });
    var list = el("div", { id: "past-list" });
    var more = el("p", { class: "summary", text: "Showing orders from the last " + data.days + " days." });

    view.replaceChildren(
      el("p", { class: "summary", text: "Last " + data.days + " days: " + plural(data.totals.orders, "order") + " \u00b7 " +
        plural(data.totals.loaves, "loaf").replace("loafs", "loaves") + " \u00b7 " + money(data.totals.paidCents) + " paid" }),
      search,
      list,
      more
    );

    search.addEventListener("input", function () {
      state.pastQuery = search.value;
      fillPast(list);
    });
    fillPast(list);
  }

  function fillPast(list) {
    var query = state.pastQuery.trim().toLowerCase();
    var orders = state.past.orders.filter(function (order) {
      if (!query) return true;
      var haystack = [order.name, order.email, order.phone, order.address, order.notes]
        .concat(order.items.map(function (item) { return item.name; })).join(" ").toLowerCase();
      var digits = query.replace(/\D/g, "");
      return haystack.indexOf(query) !== -1 || (digits.length >= 3 && String(order.phone || "").replace(/\D/g, "").indexOf(digits) !== -1);
    });
    if (!orders.length) {
      list.replaceChildren(el("p", { class: "empty", text: query ? "No past orders match \u201c" + state.pastQuery.trim() + "\u201d." : "No delivered or picked-up orders in this time." }));
      return;
    }
    list.replaceChildren(...byDay(orders).map(function (day) {
      return el("div", { class: "past-day" },
        el("div", { class: "day" }, el("h2", { text: day.label }), el("span", { text: plural(day.orders.length, "order") })),
        ...day.orders.map(pastCard)
      );
    }));
  }

  function pastCard(order) {
    var pickup = order.fulfillment === "pickup";
    var undo = el("button", { class: "linkish", type: "button", text: "Not " + (pickup ? "picked up" : "delivered") + "? Put it back on the calendar" });
    undo.addEventListener("click", function () {
      undo.disabled = true;
      api("POST", "orders/" + order.id + "/delivered", { delivered: false }).then(function () {
        state.past.orders = state.past.orders.filter(function (other) { return other.id !== order.id; });
        renderPast();
        load();
      }).catch(function (error) {
        if (error.message !== "signed-out") alertInCard(undo, error.message);
      });
    });

    return el("article", { class: "card past" },
      el("div", { class: "past-top" },
        el("h3", { text: order.name || "Order" }),
        pickup ? el("span", { class: "badge pickup", text: "Pickup" }) : null,
        order.kind === "invoice" ? el("span", { class: "badge", text: "Invoice" }) : null,
        order.kind === "moved" ? el("span", { class: "badge moved", text: "Moved" }) : null
      ),
      el("p", { class: "items", text: order.items.map(function (item) { return item.quantity + "\u00a0\u00d7\u00a0" + item.name; }).join(", ") }),
      el("p", { class: "past-when", text: "\u2713 " + (pickup ? "Picked up " : "Delivered ") + (order.deliveredAt ? shortTime(order.deliveredAt) : "") }),
      el("dl", { class: "details" },
        order.address ? el("dt", { text: pickup ? "Pickup" : "Address" }) : null,
        order.address ? el("dd", { text: order.address }) : null,
        order.phone ? el("dt", { text: "Phone" }) : null,
        order.phone ? el("dd", {}, el("a", { href: "tel:" + order.phone, text: order.phone })) : null,
        order.email ? el("dt", { text: "Email" }) : null,
        order.email ? el("dd", {}, el("a", { href: "mailto:" + order.email, text: order.email })) : null,
        el("dt", { text: order.kind === "moved" ? "Moved from" : "Paid" }),
        el("dd", { text: order.kind === "moved" ? (order.movedFromLabel || "another day") : money(order.totalCents) + paidExtras(order) })
      ),
      undo
    );
  }

  function alertInCard(node, message) {
    node.disabled = false;
    node.after(el("span", { class: "error", text: " " + message }));
  }

  /* ---------- Calendar ---------- */

  /*
    The month on the left: each day says whether
    there's delivery (usual or extra), a pickup, a
    day off, and how many orders. Tap a day to see
    and change it on the right (below, on a phone).
  */

  var WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function addDays(date, days) {
    return new Date(Date.parse(date + "T00:00:00Z") + days * 864e5).toISOString().slice(0, 10);
  }

  function longDate(date) {
    return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
  }

  function shortDate(date) {
    return new Date(date + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  }

  function loavesText(count) {
    return plural(count, "loaf").replace("loafs", "loaves");
  }

  // What the schedule says about one date.
  function deliveryOn(date) {
    var s = state.schedule;
    if (!s) return { usual: false, delivering: false, off: false, extra: false };
    var usual = s.usualDays.indexOf(new Date(date + "T00:00:00Z").getUTCDay()) !== -1;
    var off = s.offDates.indexOf(date) !== -1;
    var extra = s.extraDates.indexOf(date) !== -1;
    return { usual: usual, delivering: !off && (usual || extra), off: usual && off, extra: !usual && extra && !off };
  }

  // "Wed, Thu, Fri"
  function usualDaysText() {
    var days = (state.schedule ? state.schedule.usualDays : []).slice().sort(function (a, b) { return ((a + 6) % 7) - ((b + 6) % 7); });
    return days.length ? days.map(function (day) { return WEEKDAY_NAMES[day].slice(0, 3); }).join(", ") : "no usual days";
  }

  // "2026-12-26", "14:00", 72 → "2026-12-23T14:00": that many hours before, on the clock.
  function closesBefore(date, time, hours) {
    var hm = time.split(":");
    var at = new Date(Date.parse(date + "T00:00:00Z") + ((Number(hm[0]) * 60 + Number(hm[1])) - hours * 60) * 60000);
    return at.toISOString().slice(0, 16);
  }

  // Now on the bakery's clock, as "2026-12-21T13:05".
  function bakeryNowLocal() {
    var p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date()).forEach(function (part) { p[part.type] = part.value; });
    return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
  }

  // "Wed, Dec 23, 2 pm"
  function closingLabel(local) {
    var d = new Date(local + ":00Z");
    var h = d.getUTCHours(), m = d.getUTCMinutes();
    var time = (h % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (h < 12 ? " am" : " pm");
    return d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" }) + ", " + time;
  }

  // The delivery days customers can choose on the order page right now:
  // from today + days' notice, for "book up to" days.
  function bookingWindow() {
    var s = state.schedule;
    if (!s) return null;
    return { first: addDays(today(), s.noticeDays), last: addDays(today(), s.noticeDays + s.bookAheadDays - 1) };
  }

  function isLiveDelivery(date) {
    var range = bookingWindow();
    return Boolean(range) && deliveryOn(date).delivering && date >= range.first && date <= range.last;
  }

  // A pickup customers can order from right now.
  function isLivePickup(drop) {
    return !drop.cancelled && drop.status === "open";
  }

  function pickupsOn(date) {
    return ((state.drops && state.drops.drops) || []).filter(function (drop) { return drop.pickupDate === date; });
  }

  function ordersOn(date) {
    return state.orders.filter(function (order) { return order.deliveryDate === date; });
  }

  function today() {
    return state.today || new Date().toISOString().slice(0, 10);
  }

  function renderCalendar() {
    var view = $("calendar-view");
    view.replaceChildren();
    if (!state.chosenDate) state.chosenDate = today();
    if (!state.monthShown) state.monthShown = state.chosenDate.slice(0, 7);

    var left = el("div", {},
      overdueCard(),
      state.scheduleError ? el("p", { class: "error", text: "Couldn't load the delivery schedule: " + state.scheduleError }) : null,
      state.dropsError ? el("p", { class: "error", text: "Couldn't load pickups: " + state.dropsError }) : null,
      scheduleStrip(),
      monthCard(),
      state.subscribers ? subscribersCard() : null
    );
    var right = el("div", { class: "card day-panel", id: "day-panel" }, ...dayPanel(state.chosenDate));
    view.append(el("div", { class: "cal-layout" }, left, right));
  }

  /*
    Orders that could be forgotten: from days that
    have passed but not marked delivered or picked
    up (tap a day to open it), and orders with no
    date (such as a Stripe invoice without
    delivery_date), shown here in full since they
    aren't on any day.
  */
  function overdueCard() {
    var now = today();
    var open = openOrders();
    var late = open.filter(function (order) { return order.deliveryDate && order.deliveryDate < now; });
    var undated = open.filter(function (order) { return !order.deliveryDate; });
    if (!late.length && !undated.length) return null;
    var days = {};
    late.forEach(function (order) { (days[order.deliveryDate] = days[order.deliveryDate] || []).push(order); });
    var dates = Object.keys(days).sort();
    return el("div", { class: "card overdue", role: "alert" },
      late.length ? el("h3", { text: plural(late.length, "order") + " from past dates " + (late.length === 1 ? "hasn't" : "haven't") + " been marked delivered or picked up" }) : null,
      late.length ? el("ul", {}, ...dates.map(function (date) {
        var open = el("button", { type: "button", class: "linkish", text: longDate(date) });
        open.addEventListener("click", function () {
          state.chosenDate = date;
          state.monthShown = date.slice(0, 7);
                    render();
          showPanel();
        });
        var names = days[date].map(function (order) { return order.name || order.email || "An order"; }).join(", ");
        return el("li", {}, open, el("span", { text: " · " + names }));
      })) : null,
      undated.length ? el("h3", { class: late.length ? "again" : "", text: plural(undated.length, "order") + " with no delivery date" }) : null,
      undated.length ? el("p", { class: "hint", text: "In Stripe, add metadata delivery_date (e.g. 2026-12-18) to put it on its day." }) : null,
      ...undated.map(function (order) { return orderCard(order); })
    );
  }

  function scheduleStrip() {
    var s = state.schedule;
    var change = el("button", { class: "pill quiet", type: "button", text: "Change" });
    change.addEventListener("click", function () { selectTab("settings"); });
    return el("div", { class: "card schedule-strip" },
      el("div", { class: "facts" },
        el("span", {}, el("strong", { text: "Delivery: " }), usualDaysText()),
        s ? el("span", { class: "sep", text: "|" }) : null,
        s ? el("span", { text: "orders close " + plural(s.closeHours, "hour") + " before" }) : null,
        s ? el("span", { class: "sep", text: "|" }) : null,
        s ? el("span", { text: "book up to " + plural(s.bookAheadDays, "day") + " ahead" }) : null
      ),
      s ? change : null
    );
  }

  function monthCard() {
    var month = state.monthShown;
    var year = Number(month.slice(0, 4));
    var monthIndex = Number(month.slice(5, 7)) - 1;
    var startDow = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
    var daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    var label = new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
    var now = today();

    function shift(by) {
      state.monthShown = new Date(Date.UTC(year, monthIndex + by, 1)).toISOString().slice(0, 7);
      render();
    }
    var prev = el("button", { type: "button", "aria-label": "Previous month", text: "‹" });
    var next = el("button", { type: "button", "aria-label": "Next month", text: "›" });
    prev.addEventListener("click", function () { shift(-1); });
    next.addEventListener("click", function () { shift(1); });

    var cells = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(function (day) { return el("div", { class: "month-dow", text: day }); });
    for (var i = 0; i < startDow; i++) cells.push(el("div", { class: "month-blank" }));

    for (var n = 1; n <= daysInMonth; n++) {
      cells.push(dayCell(month + "-" + (n < 10 ? "0" + n : String(n)), n, now));
    }

    var listButton = el("button", { class: "linkish", type: "button", text: state.subscribers ? "Hide list" : "Show list" });
    listButton.addEventListener("click", toggleSubscribers);
    var subscriberCount = state.drops && state.drops.subscriberCount;

    return el("div", { class: "card" },
      el("div", { class: "month-head" }, prev, el("h2", { text: label }), next),
      el("div", { class: "month-grid" }, ...cells),
      el("div", { class: "month-legend" },
        el("span", {}, el("span", { class: "sw live" }), "Live: customers can order for this day"),
        el("span", { class: "count by-delivery legend-count" }, "Deliveries booked"),
        el("span", { class: "count by-pickup legend-count" }, "Pickups booked"),
        el("span", {}, el("span", { class: "sw outline" }), "Not open to customers yet"),
        el("span", {}, el("span", { class: "sw", style: "background:#dfe9f4" }), "Pickup day"),
        el("span", {}, el("span", { class: "sw", style: "background:#fbefd9" }), "Extra delivery day"),
        el("span", {}, el("span", { class: "sw", style: "background:repeating-linear-gradient(135deg,#f6efda,#f6efda 3px,#efe6cc 3px,#efe6cc 6px)" }), "Day off"),
        subscriberCount != null ? el("span", { class: "notify" }, plural(subscriberCount, "person").replace("persons", "people") + " on the notify list · ", listButton) : null
      )
    );
  }

  // The orders booked for a day: a truck and how many deliveries, a bag and
  // how many pickups, then the loaves.
  function orderLines(orders) {
    if (!orders.length) return null;
    var pickup = orders.filter(function (order) { return order.fulfillment === "pickup"; }).length;
    var delivery = orders.length - pickup;
    var said = [];
    if (delivery) said.push(plural(delivery, "delivery").replace("deliverys", "deliveries"));
    if (pickup) said.push(plural(pickup, "pickup"));
    return el("span", { class: "counts", title: said.join(", ") + " booked" },
      el("span", { class: "kinds" },
        delivery ? el("span", { class: "count by-delivery" }, el("b", { text: String(delivery) })) : null,
        pickup ? el("span", { class: "count by-pickup" }, el("b", { text: String(pickup) })) : null),
      el("span", { class: "loaves", text: loavesText(loafCount(orders)) }));
  }

  function dayCell(date, n, now) {
    var past = date < now;
    var delivery = deliveryOn(date);
    var pickups = pickupsOn(date).filter(function (drop) { return !drop.cancelled; });
    var orders = ordersOn(date).filter(function (order) { return !state.delivered[order.id]; });
    var loaves = loafCount(orders);
    var liveDay = !past && (isLiveDelivery(date) || pickups.some(isLivePickup));
    var classes = "month-day" + (past ? " past" : "") + (date === now ? " today" : "") + (!past && delivery.off ? " off" : "") + (liveDay ? " live" : "") + (date === state.chosenDate ? " chosen" : "");

    var tags = [];
    var dots = [];
    if (!past) {
      if (delivery.delivering) {
        var live = isLiveDelivery(date);
        tags.push(el("span", { class: "tag " + (delivery.extra ? "extra" : "del") + (live ? "" : " later"), }, delivery.extra ? "Extra" : "Delivery", el("span", { class: "day-word", text: " day" })));
        dots.push(el("i", { class: "d" + (live ? "" : " later") }));
      }
      if (delivery.off) tags.push(el("span", { class: "tag off", text: "Day off" }));
    }
    if (pickups.length) {
      var pickupLive = pickups.some(isLivePickup);
      tags.push(el("span", { class: "tag pick" + (pickupLive ? "" : " later") }, "Pickup", el("span", { class: "day-word", text: " day" })));
      dots.push(el("i", { class: "p" + (pickupLive ? "" : " later") }));
    }
    if (orders.length) dots.push(el("i", { class: "o" }));

    var described = [longDate(date)];
    if (delivery.delivering) described.push((delivery.extra ? "extra delivery day" : "delivery") + (isLiveDelivery(date) ? ", open to customers" : ", not open to customers"));
    if (delivery.off) described.push("day off");
    if (pickups.length) described.push("pickup");
    var pickupOrders = orders.filter(function (order) { return order.fulfillment === "pickup"; }).length;
    if (orders.length - pickupOrders) described.push(plural(orders.length - pickupOrders, "delivery order"));
    if (pickupOrders) described.push(plural(pickupOrders, "pickup order"));

    if (liveDay) described.push("live");
    var cell = el("button", { type: "button", class: classes, "aria-label": described.join(", "), "aria-pressed": String(date === state.chosenDate) },
      el("span", { class: "top" }, el("span", { class: "n", text: String(n) }), liveDay ? el("span", { class: "live-badge", text: "Live" }) : null),
      ...tags,
      orderLines(orders),
      el("span", { class: "dots" }, ...dots)
    );
    cell.addEventListener("click", function () {
      state.chosenDate = date;
            state.editing = null;
      render();
      showPanel();
    });
    return cell;
  }

  // On a phone the day is under the month: bring it into view.
  function showPanel() {
    var panel = $("day-panel");
    if (panel && window.matchMedia && window.matchMedia("(max-width: 760px)").matches) panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- The chosen day ---------- */

  function dayPanel(date) {
    var now = today();
    var past = date < now;
    var delivery = deliveryOn(date);
    var pickups = pickupsOn(date);
    var live = pickups.filter(function (drop) { return !drop.cancelled; });
    var orders = ordersOn(date);
    var open = orders.filter(function (order) { return !state.delivered[order.id]; });
    var deliveryOrders = orders.filter(function (order) { return order.fulfillment !== "pickup"; });
    var pickupOrders = orders.filter(function (order) { return order.fulfillment === "pickup"; });

    var kinds = [];
    if (delivery.delivering) kinds.push(delivery.extra ? "Extra delivery day" : "Delivery");
    if (live.length) kinds.push(kinds.length ? "pickup" : "Pickup");
    var sub = (kinds.length ? kinds.join(" and ") + " · " : "") + (open.length ? plural(open.length, "order") + " · " + loavesText(loafCount(open)) : "Nothing booked");

    var parts = [
      el("h2", { text: longDate(date) }),
      el("p", { class: "sub", text: sub }),
      past ? el("p", { class: "hint", text: "This day has passed." }) : deliverySwitch(date, delivery, deliveryOrders.filter(function (order) { return !state.delivered[order.id]; }).length)
    ];

    // Pickups on this day, and adding one.
    var pickupSection = el("div", { class: "panel-section" }, el("h3", { text: pickups.length > 1 ? "Pickups" : "Pickup" }));
    pickups.forEach(function (drop) { pickupSection.append(state.editing === drop.id ? dropForm(drop) : pickupBox(drop)); });
    if (state.editing === "new") {
      pickupSection.append(dropForm(null, date));
    } else if (!past && state.drops && state.drops.databaseReady) {
      var add = el("button", { class: "add-pickup", type: "button", text: live.length ? "+ Add another pickup" : "+ Add a pickup on this day" });
      add.addEventListener("click", function () { state.editing = "new"; render(); });
      pickupSection.append(add);
    } else if (!pickups.length) {
      pickupSection = null;
    }

    if (live.length) parts.push(pickupSection);

    if (open.length) parts.push(bakeList(open));

    if (deliveryOrders.length) {
      parts.push(el("div", { class: "panel-section" },
        el("h3", { text: (pickupOrders.length ? "Delivery orders · " : "Orders · ") + deliveryOrders.length }),
        ...deliveryOrders.map(function (order) { return state.delivered[order.id] ? deliveredCard(order) : orderCard(order); })
      ));
    }
    if (pickupOrders.length) {
      parts.push(el("div", { class: "panel-section" },
        el("h3", { text: (deliveryOrders.length ? "Pickup orders · " : "Orders · ") + pickupOrders.length }),
        ...pickupOrders.map(function (order) { return state.delivered[order.id] ? deliveredCard(order) : orderCard(order); })
      ));
    }

    if (!live.length && pickupSection) parts.push(pickupSection);
    return parts;
  }

  // "Delivering" / "Day off" for one date. Orders already booked stay put.
  function deliverySwitch(date, delivery, bookedDeliveries) {
    var on = el("button", { type: "button", "aria-pressed": String(delivery.delivering), text: "Delivering" });
    var off = el("button", { type: "button", class: "off", "aria-pressed": String(!delivery.delivering), text: "Day off" });
    var hint = el("p", { class: "hint" });
    var s = state.schedule;

    if (!s) {
      on.disabled = off.disabled = true;
      hint.textContent = "The delivery schedule couldn't be loaded, so this day can't be changed right now.";
    } else if (delivery.delivering) {
      var last = addDays(today(), s.noticeDays + s.bookAheadDays - 1);
      var closes = closesBefore(date, s.windowStart || "14:00", s.closeHours);
      hint.textContent = closes <= bakeryNowLocal()
        ? "Orders for this day closed " + closingLabel(closes) + "."
        : date > last
          ? "Customers can choose it from " + shortDate(addDays(date, -(s.noticeDays + s.bookAheadDays - 1))) + "."
          : "Customers can choose this day until " + closingLabel(closes) + ".";
      if (bookedDeliveries) hint.textContent += " A day off would stop new delivery orders; the " + plural(bookedDeliveries, "order") + " already booked would stay.";
    } else {
      hint.textContent = delivery.usual ? "A usual delivery day, turned off. Customers can’t choose it." : "Tap “Delivering” to make this an extra delivery day.";
    }

    function set(delivering) {
      if (delivering === delivery.delivering) return;
      on.disabled = off.disabled = true;
      api("POST", "schedule/day", { date: date, delivering: delivering }).then(function (result) {
        state.schedule = result.schedule;
        render();
      }).catch(function (error) {
        if (error.message === "signed-out") return;
        on.disabled = off.disabled = false;
        hint.textContent = error.message;
        hint.className = "error";
      });
    }
    on.addEventListener("click", function () { set(true); });
    off.addEventListener("click", function () { set(false); });

    return el("div", {},
      el("div", { class: "switch-row" },
        el("div", { class: "seg", role: "group", "aria-label": "Delivery on this day" }, on, off),
        delivery.delivering
          ? el("span", { class: "live-chip" + (isLiveDelivery(date) ? "" : " not"), text: isLiveDelivery(date) ? "Live on the order page" : "Not on the order page yet" })
          : null,
        el("span", { class: "muted", text: delivery.usual ? "A usual delivery day" : "Not a usual delivery day" })
      ),
      hint
    );
  }

  // What to bake for the day: every loaf, then how it splits if there's both.
  function bakeList(orders) {
    function counts(list) {
      var totals = {};
      list.forEach(function (order) {
        order.items.forEach(function (item) {
          var left = item.quantity - (item.delivered || 0);
          if (left > 0) totals[item.name] = (totals[item.name] || 0) + left;
        });
      });
      return totals;
    }
    var all = counts(orders);
    var names = Object.keys(all).sort(function (a, b) { return all[b] - all[a] || a.localeCompare(b); });
    var delivery = orders.filter(function (order) { return order.fulfillment !== "pickup"; });
    var pickup = orders.filter(function (order) { return order.fulfillment === "pickup"; });
    return el("div", { class: "panel-section" },
      el("h3", { text: "Bake list · " + loavesText(loafCount(orders)) }),
      el("div", { class: "bake-chips" }, ...names.map(function (name) { return el("span", {}, el("b", { text: String(all[name]) }), " " + name); })),
      delivery.length && pickup.length ? el("p", { class: "hint", text: "Delivery " + loavesText(loafCount(delivery)) + " · Pickup " + loavesText(loafCount(pickup)) }) : null
    );
  }

  function pickupBox(drop) {
    var share = drop.loafLimit ? Math.min(100, Math.round(drop.booked / drop.loafLimit * 100)) : 0;
    var edit = el("button", { class: "pill quiet", type: "button", text: "Edit" });
    edit.addEventListener("click", function () { state.editing = drop.id; render(); });
    // Nobody has ordered: it can be deleted outright (the server checks again).
    var noOrders = !drop.booked && !(drop.customers || []).length;
    var remove = noOrders ? el("button", { class: "pill quiet danger", type: "button", text: "Delete pickup" }) : null;
    if (remove) remove.addEventListener("click", function () {
      if (!window.confirm("Delete this pickup? It will be gone from the calendar and the order page. This can’t be undone.")) return;
      remove.disabled = true;
      api("POST", "drops/" + drop.id + "/delete").then(reloadDrops).catch(function (error) {
        remove.disabled = false;
        if (error.message !== "signed-out") alertInCard(remove, error.message);
      });
    });
    var cancel = drop.cancelled || !noOrders ? el("button", { class: "pill quiet", type: "button", text: drop.cancelled ? "Restore pickup" : "Cancel pickup" }) : null;
    if (cancel) cancel.addEventListener("click", function () {
      if (!drop.cancelled && drop.booked && !window.confirm("Cancel this pickup? Customers can no longer order from it. The " + loavesText(drop.booked) + " already booked stay on the orders list.")) return;
      cancel.disabled = true;
      api("POST", "drops/" + drop.id + "/cancel", { cancelled: !drop.cancelled }).then(reloadDrops).catch(function (error) {
        if (error.message !== "signed-out") alertInCard(cancel, error.message);
      });
    });
    var copy = copyEmailsButton(drop);
    if (copy) copy.className = "pill";

    var opensLine = drop.status === "upcoming"
      ? "Ordering opens " + drop.opensLabel + " · closes " + drop.closesLabel
      : "Ordering " + (drop.status === "closed" ? "closed " : "closes ") + drop.closesLabel;

    return el("div", { class: "pickup-box" + (drop.cancelled ? " cancelled" : "") },
      el("span", { class: "status " + drop.status, text: STATUS_TEXT[drop.status] || drop.status }),
      el("p", { class: "when", text: drop.when.replace(/^[^,]+, [^,]+, /, "") + " · " + drop.locationName }),
      el("p", { class: "where", text: drop.locationAddress + " · " + opensLine }),
      drop.cancelled ? null : el("div", { class: "meter", "aria-hidden": "true" }, el("span", { style: "width:" + share + "%" })),
      drop.cancelled ? null : el("p", { class: "where", text: drop.booked + " of " + drop.loafLimit + " loaves booked" }),
      el("div", { class: "row-buttons" }, copy, edit, cancel, remove),
      customerList(drop)
    );
  }

  /* ---------- Usual delivery pattern ---------- */

  function scheduleSettings() {
    var s = state.schedule;
    var chosen = s.usualDays.slice();
    var order = [0, 1, 2, 3, 4, 5, 6];
    var buttons = order.map(function (day) {
      var button = el("button", { type: "button", "aria-pressed": String(chosen.indexOf(day) !== -1), text: WEEKDAY_NAMES[day].slice(0, 3), "aria-label": WEEKDAY_NAMES[day] });
      button.addEventListener("click", function () {
        var at = chosen.indexOf(day);
        if (at === -1) chosen.push(day); else chosen.splice(at, 1);
        button.setAttribute("aria-pressed", String(at === -1));
      });
      return button;
    });
    var notice = el("input", { id: "schedule-notice", type: "number", min: "0", max: "720", inputmode: "numeric", value: String(s.closeHours) });
    var ahead = el("input", { id: "schedule-ahead", type: "number", min: "1", max: "120", inputmode: "numeric", value: String(s.bookAheadDays) });
    var error = el("p", { class: "error", role: "alert", hidden: "hidden" });
    var save = el("button", { class: "pill go", type: "submit", text: "Save" });
    var cancel = el("button", { class: "pill quiet", type: "button", text: "Undo changes" });
    cancel.addEventListener("click", function () { state.settingsNote = ""; renderSettings(); });

    var form = el("form", { class: "settings-form" },
      el("label", { text: "Days you usually deliver" }),
      el("div", { class: "weekday-picks" }, ...buttons),
      el("div", { class: "two" },
        el("div", {}, el("label", { for: notice.id, text: "Close orders (hours before)" }), notice),
        el("div", {}, el("label", { for: ahead.id, text: "Book up to (days ahead)" }), ahead)
      ),
      error,
      el("div", { class: "row-buttons" }, cancel, save),
      el("p", { class: "hint", text: "Orders for a delivery day close that many hours before its window starts (2 pm), and a new pickup starts with the same before its start time. Changes show on the order page straight away. Orders already booked are never moved or cancelled. Single days off and extra days stay as you set them on the calendar." })
    );
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      save.disabled = true;
      error.hidden = true;
      api("POST", "schedule", { usualDays: chosen, closeHours: Number(notice.value), bookAheadDays: Number(ahead.value) }).then(function (result) {
        state.schedule = result.schedule;
        state.settingsNote = "Saved. The order page shows it straight away.";
        renderSettings();
      }).catch(function (problem) {
        if (problem.message === "signed-out") return;
        save.disabled = false;
        error.hidden = false;
        error.textContent = problem.message;
      });
    });

    return [
      el("h2", { text: "Delivery schedule" }),
      el("p", { class: "sub", text: "Your usual pattern. Change single days on the calendar." }),
      state.settingsNote ? el("p", { class: "hint note", role: "status", text: state.settingsNote }) : null,
      form
    ].filter(Boolean);
  }

  /*
    Settings: what changes how the main website works. The delivery
    schedule and the address lookup; more can join as cards.
  */
  function renderSettings() {
    var view = $("settings-view");
    if (!state.schedule) {
      view.replaceChildren(el("p", { class: "empty", text: state.scheduleError || "Loading your settings…" }));
      return;
    }
    view.replaceChildren(
      el("div", { class: "settings-head" }, el("h2", { text: "Website settings" }), el("p", { class: "sub", text: "These change what customers see on kiranabakehouse.com." })),
      el("div", { class: "settings-grid" },
        el("div", { class: "card" }, ...scheduleSettings()),
        el("div", { class: "card" }, addressLookupSection())));
  }

  /*
    Address lookup: OpenStreetMap (free; finds the delivery distance) or
    Google Maps (suggests real addresses as people type, on the order page
    and the pickup form). Saved as soon as it's picked.
  */
  // Suggestions under an address field; picking one puts in the full address.
  function attachAddressSuggest(input) {
    api("GET", "address/config").then(function (config) {
      if (config.provider !== "google" || !input.isConnected) return;
      var wrap = el("div", { class: "addr-suggest" });
      input.parentNode.insertBefore(wrap, input);
      wrap.append(input);
      var list = el("ul", { class: "addr-list", role: "listbox", hidden: "hidden" });
      wrap.append(list);
      input.setAttribute("autocomplete", "off");
      var session = "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      var timer, asked = 0, items = [], active = -1;
      function close() { list.hidden = true; active = -1; }
      function pick(item) {
        close();
        api("GET", "address/place?id=" + encodeURIComponent(item.id) + "&session=" + session).then(function (result) {
          var a = result.address;
          if (a) input.value = a.line1 + (a.line2 ? " " + a.line2 : "") + ", " + a.city + ", " + a.state + " " + a.postalCode;
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }).catch(function () {});
        session = "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      }
      function mark() { Array.prototype.forEach.call(list.children, function (li, i) { li.classList.toggle("on", i === active); }); }
      input.addEventListener("input", function (event) {
        if (!event.isTrusted) return;
        clearTimeout(timer);
        var q = input.value.trim();
        if (q.length < 3) { close(); return; }
        timer = setTimeout(function () {
          var mine = ++asked;
          api("GET", "address/suggest?q=" + encodeURIComponent(q) + "&session=" + session).then(function (result) {
            if (mine !== asked || document.activeElement !== input) return;
            items = result.suggestions || [];
            list.replaceChildren(...items.map(function (item) {
              var li = el("li", { role: "option" }, el("b", { text: item.main }), el("small", { text: item.secondary }));
              li.addEventListener("mousedown", function (e) { e.preventDefault(); });
              li.addEventListener("click", function () { pick(item); });
              return li;
            }));
            list.hidden = !items.length;
            active = -1;
          }).catch(close);
        }, 220);
      });
      input.addEventListener("keydown", function (event) {
        if (list.hidden) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          active = event.key === "ArrowDown" ? Math.min(items.length - 1, active + 1) : Math.max(0, active - 1);
          mark();
        } else if (event.key === "Enter" && active >= 0) { event.preventDefault(); pick(items[active]); }
        else if (event.key === "Escape") close();
      });
      input.addEventListener("blur", close);
    }).catch(function () {});
  }

  function addressLookupSection() {
    var box = el("div", { class: "address-lookup" });
    function draw() {
      var a = state.addressSettings;
      if (!a) {
        box.replaceChildren(el("h3", { text: "Address lookup" }), el("p", { class: "hint", text: "Loading…" }));
        api("GET", "settings/address").then(function (result) { state.addressSettings = result; draw(); }).catch(function (problem) {
          if (problem.message !== "signed-out") box.replaceChildren(el("h3", { text: "Address lookup" }), el("p", { class: "error", text: problem.message }));
        });
        return;
      }
      var note = el("p", { class: "hint", role: "status" });
      // Picking only selects; Save makes it live.
      var picked = state.addressPick || a.provider;
      var save = el("button", { type: "button", class: "pill go", text: "Save" });
      save.disabled = picked === a.provider;
      save.addEventListener("click", function () {
        save.disabled = true;
        note.textContent = "Saving…";
        api("POST", "settings/address", { provider: picked }).then(function (result) {
          state.addressSettings = result;
          state.addressPick = null;
          state.addressSaved = true;
          draw();
        }).catch(function (problem) {
          if (problem.message === "signed-out") return;
          save.disabled = false;
          note.textContent = "Couldn't save: " + problem.message;
        });
      });
      function option(value, title, text) {
        var radio = el("input", { type: "radio", name: "address-provider", value: value });
        radio.checked = picked === value;
        radio.addEventListener("change", function () {
          if (!radio.checked) return;
          state.addressPick = value;
          state.addressSaved = false;
          draw();
        });
        return el("label", { class: "provider" + (picked === value ? " on" : "") }, radio, el("span", {}, el("b", { text: title }), el("small", { text: text })));
      }
      note.textContent = picked !== a.provider
        ? "Not saved yet."
        : a.provider === "google" && !a.googleKey
          ? "Google Maps is chosen, but its key isn't set on the workers yet, so the site still uses OpenStreetMap. See README, “Address lookup”."
          : state.addressSaved ? (a.active === "google" ? "Saved. Customers see address suggestions as they type." : "Saved. The site uses OpenStreetMap.")
            : a.active === "google" ? "Customers see address suggestions as they type." : "";
      box.replaceChildren(
        el("h3", { text: "Address lookup" }),
        el("p", { class: "sub", text: "Used by the order page and this admin page." }),
        el("div", { class: "providers" },
          option("osm", "OpenStreetMap", "Free. Checks delivery distance; no suggestions while typing."),
          option("google", "Google Maps", "Suggests real addresses as people type, and checks delivery distance.")),
        el("div", { class: "row-buttons" }, save),
        note);
    }
    draw();
    return box;
  }

  /* ---------- Delivering ---------- */

  function doneLabel(order) {
    return order.fulfillment === "pickup" ? "Mark picked up" : "Mark delivered";
  }

  function markDelivered(order, button) {
    button.disabled = true;
    button.textContent = "Saving…";
    api("POST", "orders/" + order.id + "/delivered", { delivered: true }).then(function () {
      state.delivered[order.id] = true;
      render();
    }).catch(function (error) {
      if (error.message === "signed-out") return;
      button.disabled = false;
      button.textContent = doneLabel(order);
      button.after(el("p", { class: "error", text: error.message }));
    });
  }

  /* ---------- Drops ---------- */

  var STATUS_TEXT = { open: "Open", upcoming: "Not open yet", sold_out: "Sold out", closed: "Ordering closed", cancelled: "Cancelled" };

  // Everyone who ordered from this drop, comma-separated, ready to paste.
  function copyEmailsButton(drop) {
    var emails = (drop.customers || []).map(function (person) { return person.email; });
    if (!emails.length) return null;
    var label = "Copy emails (" + emails.length + ")";
    var button = el("button", { type: "button", text: label });
    button.addEventListener("click", function () {
      var text = emails.join(", ");
      var shown = function (message) {
        button.textContent = message;
        setTimeout(function () { button.textContent = label; }, 2000);
      };
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(function () { shown("Copied!"); }, function () { window.prompt("Copy these emails:", text); });
      } else {
        window.prompt("Copy these emails:", text);
      }
    });
    return button;
  }

  // Tap to see who ordered: name and email, one per line.
  function customerList(drop) {
    var people = drop.customers || [];
    if (!people.length) return null;
    return el("details", { class: "drop-customers" },
      el("summary", { text: "Show customers (" + people.length + ")" }),
      el("ul", {}, ...people.map(function (person) {
        return el("li", {},
          el("span", { class: "who", text: person.name || "(no name)" }),
          el("span", { class: "email", text: person.email })
        );
      }))
    );
  }

  function field(label, input, wide) {
    return el("div", { class: wide ? "wide" : "" }, el("label", { for: input.id, text: label }), input);
  }

  function input(id, type, value, extra) {
    var attrs = { id: id, type: type, value: value == null ? "" : String(value) };
    Object.keys(extra || {}).forEach(function (key) { attrs[key] = extra[key]; });
    return el("input", attrs);
  }

  // A pickup's form: editing one, or a new one on presetDate. A new pickup
  // starts from the place, times and loaves of the latest one.
  function dropForm(drop, presetDate) {
    var data = state.drops;
    var d = data.defaults;
    var latest = data.drops.filter(function (other) { return !other.cancelled; })
      .sort(function (a, b) { return a.pickupDate < b.pickupDate ? 1 : -1; })[0];
    var start = drop || (latest ? { windowStart: latest.windowStart, windowEnd: latest.windowEnd, locationName: latest.locationName, locationAddress: latest.locationAddress, notes: latest.notes, loafLimit: latest.loafLimit } : null);
    var pickupDate = drop ? drop.pickupDate : presetDate || data.nextSaturday;
    // Ordering closes the schedule's hours before the pickup starts (11 am, 2 pm…).
    var closesDefault = function (date, startTime) {
      return closesBefore(date, startTime || d.windowStart, d.closeHours || 72);
    };

    var f = {
      date: input("drop-date", "date", pickupDate, { required: "required" }),
      start: input("drop-start", "time", start ? start.windowStart : d.windowStart, { required: "required" }),
      end: input("drop-end", "time", start ? start.windowEnd : d.windowEnd, { required: "required" }),
      name: input("drop-name", "text", start ? start.locationName : d.locationName, { required: "required", maxlength: "100" }),
      address: input("drop-address", "text", start ? start.locationAddress : d.locationAddress, { required: "required", maxlength: "200" }),
      notes: input("drop-notes", "text", start ? start.notes : d.notes, { maxlength: "300" }),
      opens: input("drop-opens", "datetime-local", drop ? drop.opensLocal : data.nowLocal, { required: "required" }),
      closes: input("drop-closes", "datetime-local", drop ? drop.closesLocal : closesDefault(pickupDate, start ? start.windowStart : d.windowStart), { required: "required" }),
      limit: input("drop-limit", "number", start ? start.loafLimit : d.loafLimit, { required: "required", min: "1", max: "500", inputmode: "numeric" })
    };

    // A new drop's closing time follows its date and start time until it's changed by hand.
    var closesTouched = Boolean(drop);
    f.closes.addEventListener("input", function () { closesTouched = true; });
    var followClose = function () { if (!closesTouched && f.date.value && f.start.value) f.closes.value = closesDefault(f.date.value, f.start.value); };
    // Real addresses to pick from, when Google Maps is chosen (Settings › Address lookup).
    setTimeout(function () { attachAddressSuggest(f.address); }, 0);
    f.date.addEventListener("change", followClose);
    f.start.addEventListener("change", followClose);

    var error = el("p", { class: "error wide", role: "alert", hidden: "hidden" });
    var save = el("button", { class: "primary", type: "submit", text: drop ? "Save changes" : "Add pickup" });
    var cancel = el("button", { class: "linkish", type: "button", text: "Cancel" });
    cancel.addEventListener("click", function () { state.editing = null; render(); });

    var form = el("form", { class: "card drop-form" },
      el("h3", { class: "wide", text: drop ? "Edit pickup" : "New pickup" }),
      field("Pickup date", f.date, true),
      field("Pickup from", f.start),
      field("until", f.end),
      field("Location", f.name, true),
      field("Address", f.address, true),
      field("Note for customers (optional)", f.notes, true),
      field("Ordering opens (Pacific time)", f.opens, true),
      field("Ordering closes (Pacific time)", f.closes, true),
      field("Loaves available", f.limit),
      error,
      el("div", { class: "buttons" }, save, cancel)
    );

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      save.disabled = true;
      error.hidden = true;
      var body = {
        pickupDate: f.date.value, windowStart: f.start.value, windowEnd: f.end.value,
        locationName: f.name.value, locationAddress: f.address.value, notes: f.notes.value,
        opensLocal: f.opens.value, closesLocal: f.closes.value, loafLimit: Number(f.limit.value)
      };
      api("POST", drop ? "drops/" + drop.id : "drops", body).then(function () {
        state.editing = null;
        return reloadDrops();
      }).catch(function (problem) {
        if (problem.message === "signed-out") return;
        save.disabled = false;
        error.hidden = false;
        error.textContent = problem.message;
      });
    });

    return form;
  }

  function reloadDrops() {
    return api("GET", "drops").then(function (data) {
      state.drops = data;
      if (state.subscribers) return loadSubscribers();
    }).then(render);
  }

  function loadSubscribers() {
    return api("GET", "subscribers").then(function (data) { state.subscribers = data.subscribers; });
  }

  function toggleSubscribers() {
    if (state.subscribers) {
      state.subscribers = null;
      render();
      return;
    }
    loadSubscribers().then(render).catch(function () {});
  }

  function subscribersCard() {
    var list = state.subscribers;
    var copy = el("button", { class: "quiet", type: "button", text: "Copy all emails" });
    copy.addEventListener("click", function () {
      navigator.clipboard.writeText(list.map(function (subscriber) { return subscriber.email; }).join(", ")).then(function () {
        copy.textContent = "Copied ✓";
      });
    });

    return el("div", { class: "card" },
      el("h3", { text: "Notify list" }),
      list.length ? el("ul", { class: "subscribers" }, ...list.map(function (subscriber) {
        var remove = el("button", { class: "linkish", type: "button", text: "Remove" });
        remove.addEventListener("click", function () {
          remove.disabled = true;
          api("POST", "subscribers/remove", { email: subscriber.email }).then(reloadDrops).catch(function () { remove.disabled = false; });
        });
        return el("li", {}, el("span", { text: subscriber.email + (subscriber.name ? " (" + subscriber.name + ")" : "") }), remove);
      })) : el("p", { class: "empty", text: "Nobody yet. Customers can join from the order page." }),
      list.length ? el("div", { class: "drop-actions" }, copy) : null
    );
  }

  load();

})();
</script>
</body>
</html>`;
