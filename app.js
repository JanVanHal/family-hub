/* Family Hub — static household dashboard. All data stays in localStorage. */
(() => {
  const KEY = "family-hub-v1";
  const TZ = "Asia/Bangkok";
  const PALETTE = [
    "#C4502A", "#3D6B4F", "#2F5D8A", "#8B5A2B", "#6B4C7A",
    "#B85C38", "#4A7C6F", "#C47B2C", "#5C6B7A", "#A33B5A",
  ];
  const NOTE_COLORS = ["#F4E4A4", "#F6C9B8", "#CDE4D4", "#D5D4F0", "#F3D6E4", "#F8E0B0"];
  const DEFAULT_CATS = ["groceries", "bills", "school", "transport", "health", "fun", "other"];
  const ROLES = ["parent", "child", "other"];
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const SHIFT_LABELS = ["Work", "School", "Day off", "Errand", "Travel"];
  const ROUTES = ["home", "calendars", "work", "lists", "finance", "members", "settings"];
  const NAV = [
    ["home", "🏠", "Home"],
    ["calendars", "📅", "Calendars"],
    ["work", "🕐", "Work"],
    ["lists", "📝", "Lists"],
    ["finance", "฿", "Money"],
    ["members", "👥", "Family"],
    ["settings", "⚙️", "Settings"],
  ];

  const $ = (sel, el = document) => el.querySelector(sel);
  const uid = () =>
    (crypto.randomUUID && crypto.randomUUID()) ||
    "id" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  }

  function luminance(hex) {
    const h = String(hex || "").replace("#", "");
    if (h.length < 6) return 0;
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function onColor(hex) {
    return luminance(hex) > 0.48 ? "#1A1612" : "#FFF8F2";
  }

  function defaultState() {
    return {
      members: [],
      calendars: [],
      shifts: [],
      items: [],
      notes: [],
      tx: [],
      categories: DEFAULT_CATS.slice(),
      budgets: {},
      settings: {
        theme: "system",
        calendarView: "single",
        listTab: "shopping",
        selectedCal: null,
      },
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultState();
      const s = JSON.parse(raw);
      if (!s || typeof s !== "object") return defaultState();
      const d = defaultState();
      return {
        ...d,
        ...s,
        members: Array.isArray(s.members) ? s.members : [],
        calendars: Array.isArray(s.calendars) ? s.calendars : [],
        shifts: Array.isArray(s.shifts) ? s.shifts : [],
        items: Array.isArray(s.items) ? s.items : [],
        notes: Array.isArray(s.notes) ? s.notes : [],
        tx: Array.isArray(s.tx) ? s.tx : [],
        categories: Array.isArray(s.categories) && s.categories.length ? s.categories : d.categories,
        budgets: s.budgets && typeof s.budgets === "object" ? s.budgets : {},
        settings: { ...d.settings, ...(s.settings || {}) },
      };
    } catch {
      return defaultState();
    }
  }

  let state = load();
  let route = "home";
  let navOpen = false;
  let clockTimer = null;
  let toastTimer = null;

  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
  }

  function persist(renderAfter = true) {
    save();
    if (renderAfter) render();
  }

  /* Time in Chiang Rai (Asia/Bangkok), week starts Monday, 24-hour clock */

  function tzParts(date = new Date()) {
    const fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      weekday: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const map = {};
    for (const p of fmt.formatToParts(date)) map[p.type] = p.value;
    return map;
  }

  function todayISO(date = new Date()) {
    const p = tzParts(date);
    return `${p.year}-${p.month}-${p.day}`;
  }

  function monthKey(date = new Date()) {
    const p = tzParts(date);
    return `${p.year}-${p.month}`;
  }

  function parseISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12));
  }

  function dowMonday(iso) {
    const d = parseISO(iso).getUTCDay();
    return d === 0 ? 6 : d - 1;
  }

  function mondayOf(iso) {
    const d = parseISO(iso);
    const dow = d.getUTCDay();
    const diff = dow === 0 ? -6 : 1 - dow;
    d.setUTCDate(d.getUTCDate() + diff);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDays(iso, n) {
    const d = parseISO(iso);
    d.setUTCDate(d.getUTCDate() + n);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function formatLong(iso) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(parseISO(iso));
  }

  function formatShort(iso) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
    }).format(parseISO(iso));
  }

  function greeting(hour) {
    const h = Number(hour);
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }

  function baht(n) {
    const v = Number(n) || 0;
    const sign = v < 0 ? "−" : "";
    return (
      sign +
      "฿" +
      Math.abs(v).toLocaleString("en-US", {
        minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
        maximumFractionDigits: 2,
      })
    );
  }

  function memberById(id) {
    return state.members.find((m) => m.id === id);
  }

  function avatarHTML(m, size = 36) {
    if (!m) return "";
    const label = esc(m.avatar || (m.name.trim()[0] || "?").toUpperCase());
    return `<span class="avatar" style="--c:${esc(m.color)};--on:${onColor(m.color)};width:${size}px;height:${size}px;font-size:${size < 30 ? 13 : 16}px" title="${esc(m.name)}">${label}</span>`;
  }

  function applyTheme() {
    const t = state.settings.theme;
    let theme = t;
    if (t === "system") {
      theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === "dark" ? "#161310" : "#C45C32";
  }

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2400);
  }

  function closeModal() {
    const dlg = $("#modal");
    if (dlg.open) dlg.close();
    dlg.innerHTML = "";
  }

  function openModal({ title, body, ok = "Save", danger = false, onOk }) {
    const dlg = $("#modal");
    dlg.innerHTML = `
      <form class="modal-inner" data-modal-form>
        <h2 id="modal-title">${esc(title)}</h2>
        <div class="modal-body">${body}</div>
        <div class="modal-actions">
          <button type="button" class="btn ghost" data-act="close-modal">Cancel</button>
          <button type="submit" class="btn ${danger ? "danger" : ""}">${esc(ok)}</button>
        </div>
      </form>`;
    dlg.showModal();
    const form = $("[data-modal-form]", dlg);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const result = onOk(fd, form);
      if (result !== false) closeModal();
    });
    const first = form.querySelector("input, select, textarea");
    if (first) setTimeout(() => first.focus(), 30);
  }

  function colorPicker(name, selected) {
    return `<div class="swatches" role="listbox" aria-label="Colour">
      ${PALETTE.map((c) => {
        const on = (selected || PALETTE[0]).toLowerCase() === c.toLowerCase();
        return `<button type="button" class="swatch ${on ? "on" : ""}" data-act="pick-color" data-name="${esc(name)}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`;
      }).join("")}
      <input type="hidden" name="${esc(name)}" value="${esc(selected || PALETTE[0])}" />
    </div>`;
  }

  function memberOptions(selected, extra = "") {
    return `<select name="memberId">
      ${extra}
      ${state.members
        .map(
          (m) =>
            `<option value="${esc(m.id)}" ${m.id === selected ? "selected" : ""}>${esc(m.name)}</option>`
        )
        .join("")}
    </select>`;
  }

  /* Calendar URL parsing — only Google Calendar embed HTTPS URLs */

  function parseCalendarSrc(raw) {
    const t = String(raw || "").trim();
    if (!t) return null;
    const iframeSrc = t.match(/src\s*=\s*["']([^"']+)["']/i);
    let url = iframeSrc ? iframeSrc[1] : t;
    url = url.replace(/&amp;/g, "&");
    let u;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (u.protocol !== "https:") return null;
    if (u.hostname !== "calendar.google.com") return null;
    const cid = u.searchParams.get("cid");
    if (cid) {
      return `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(cid)}&ctz=${encodeURIComponent(TZ)}`;
    }
    const src = u.searchParams.get("src");
    if (u.pathname.includes("/calendar/embed") || src) {
      if (src && !u.pathname.includes("/calendar/embed")) {
        u = new URL("https://calendar.google.com/calendar/embed");
        u.searchParams.set("src", src);
      }
      if (!u.searchParams.get("ctz")) u.searchParams.set("ctz", TZ);
      return u.toString();
    }
    return null;
  }

  function shiftsForDay(iso) {
    const dow = dowMonday(iso);
    return state.shifts.filter((s) => {
      if (s.repeat) return Number(s.dow) === dow;
      return s.date === iso;
    });
  }

  function isWorkingShift(s) {
    const lab = (s.label || "").toLowerCase();
    return lab !== "day off" && lab !== "off";
  }

  function workingToday(iso) {
    const shifts = shiftsForDay(iso).filter(isWorkingShift);
    const byMem = new Map();
    for (const s of shifts) {
      const m = memberById(s.memberId);
      if (!m) continue;
      if (!byMem.has(m.id)) byMem.set(m.id, { member: m, shifts: [] });
      byMem.get(m.id).shifts.push(s);
    }
    return [...byMem.values()];
  }

  /* Routing */

  function setRoute(r) {
    route = ROUTES.includes(r) ? r : "home";
    navOpen = false;
    location.hash = route;
    render();
  }

  function readHash() {
    const h = (location.hash || "#home").replace(/^#\/?/, "");
    route = ROUTES.includes(h) ? h : "home";
  }

  /* Views */

  function shell(title, body) {
    const firstRun = state.members.length === 0;
    if (firstRun) return welcomeView();
    return `
      ${navOpen ? `<button class="scrim" data-act="close-nav" aria-label="Close menu"></button>` : ""}
      <aside class="nav ${navOpen ? "open" : ""}" aria-label="Sections">
        <div class="brand">
          <div class="brand-mark" aria-hidden="true">🏠</div>
          <div>
            <strong>Family Hub</strong>
            <span>Chiang Rai</span>
          </div>
        </div>
        ${NAV.map(
          ([id, ico, label]) =>
            `<button type="button" class="nav-btn ${route === id ? "active" : ""}" data-act="nav" data-to="${id}" ${route === id ? 'aria-current="page"' : ""}>
              <span class="ico">${ico}</span> ${label}
            </button>`
        ).join("")}
      </aside>
      <div class="shell">
        <header class="topbar">
          <button type="button" class="icon-btn" data-act="open-nav" aria-label="Open menu">☰</button>
          <h1>${esc(title)}</h1>
        </header>
        <main class="main">${body}</main>
      </div>`;
  }

  function welcomeView() {
    const color = PALETTE[0];
    return `
      <div class="welcome">
        <div class="welcome-card">
          <div class="mark" aria-hidden="true">🏠</div>
          <h1>Family Hub</h1>
          <p class="lede">One place for calendars, work, lists and household money. Add the first family member to begin.</p>
          <form data-form="first-member">
            <div class="field">
              <label for="w-name">Name</label>
              <input id="w-name" name="name" type="text" required maxlength="40" autocomplete="name" placeholder="e.g. Jan" />
            </div>
            <div class="field">
              <label for="w-role">Role</label>
              <select id="w-role" name="role">
                ${ROLES.map((r) => `<option value="${r}" ${r === "parent" ? "selected" : ""}>${r}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <span class="lbl">Colour</span>
              ${colorPicker("color", color)}
            </div>
            <div class="field">
              <label for="w-avatar">Avatar (emoji, or leave blank for an initial)</label>
              <input id="w-avatar" name="avatar" type="text" maxlength="8" placeholder="Leave blank for an initial" />
            </div>
            <button class="btn block" type="submit">Add and continue</button>
          </form>
        </div>
      </div>`;
  }

  function homeView() {
    const p = tzParts();
    const iso = todayISO();
    const working = workingToday(iso);
    const upcoming = state.items.filter((i) => !i.done).slice(0, 8);
    const mk = monthKey();
    const monthTx = state.tx.filter((t) => (t.date || "").startsWith(mk));
    const income = monthTx.filter((t) => t.type === "income").reduce((a, t) => a + Number(t.amount || 0), 0);
    const expense = monthTx.filter((t) => t.type === "expense").reduce((a, t) => a + Number(t.amount || 0), 0);
    const names = state.members.map((m) => m.name).slice(0, 4);
    const greetLine = names.length ? `${greeting(p.hour)}` : greeting(p.hour);

    return shell(
      "Today",
      `
      <section class="hero">
        <div class="kicker">Chiang Rai · Asia/Bangkok</div>
        <h1>${esc(greetLine)}</h1>
        <div class="clock" id="live-clock">${esc(p.hour)}:${esc(p.minute)}:${esc(p.second)}</div>
        <p class="sub">${esc(formatLong(iso))}</p>
      </section>
      <div class="cards-2">
        <section class="card">
          <div class="section-head">
            <h2>Who is working today</h2>
          </div>
          ${
            working.length
              ? `<div class="who-grid">${working
                  .map(({ member, shifts }) => {
                    const bits = shifts
                      .map(
                        (s) =>
                          `${esc(s.start)}–${esc(s.end)} ${esc(s.label)}${s.note ? " · " + esc(s.note) : ""}`
                      )
                      .join("<br>");
                    return `<div class="who">${avatarHTML(member, 40)}<div><strong>${esc(member.name)}</strong><div class="small muted">${bits}</div></div></div>`;
                  })
                  .join("")}</div>`
              : `<div class="empty"><div class="big">🍵</div>No one has a shift today.</div>`
          }
        </section>
        <section class="card">
          <div class="section-head">
            <h2>This month</h2>
            <button class="btn ghost sm" data-act="nav" data-to="finance">Money</button>
          </div>
          <div class="stack">
            <div class="row"><span class="muted">Income</span><strong class="grow right">${esc(baht(income))}</strong></div>
            <div class="row"><span class="muted">Expenses</span><strong class="grow right">${esc(baht(expense))}</strong></div>
            <div class="hr"></div>
            <div class="row"><span>Balance</span><strong class="grow right">${esc(baht(income - expense))}</strong></div>
          </div>
        </section>
      </div>
      <section class="card" style="margin-top:14px">
        <div class="section-head">
          <h2>Upcoming from lists</h2>
          <button class="btn ghost sm" data-act="nav" data-to="lists">Lists</button>
        </div>
        ${
          upcoming.length
            ? upcoming
                .map((i) => {
                  const m = memberById(i.assigneeId);
                  const tag = i.list === "shopping" ? "Shopping" : i.list === "chores" ? "Chore" : "To-do";
                  return `<div class="item">
                    <span class="small faint" style="width:76px;flex-shrink:0">${esc(tag)}</span>
                    <span class="txt grow">${esc(i.text)}</span>
                    ${m ? avatarHTML(m, 28) : ""}
                  </div>`;
                })
                .join("")
            : `<div class="empty"><div class="big">📝</div>Lists are empty. Add shopping, to-dos or chores when you are ready.</div>`
        }
      </section>`
    );
  }

  function calendarsView() {
    const view = state.settings.calendarView === "stack" ? "stack" : "single";
    const selected =
      state.calendars.find((c) => c.id === state.settings.selectedCal) || state.calendars[0];
    const show = view === "stack" ? state.calendars : selected ? [selected] : [];

    return shell(
      "Calendars",
      `
      <div class="help">
        <strong>Where to find the embed link</strong>
        <ol>
          <li>On a computer, open Google Calendar.</li>
          <li>Click the gear, then Settings.</li>
          <li>On the left, under Settings for my calendars, click the calendar.</li>
          <li>Scroll to Integrate calendar. Copy the Embed code, or the Public URL to this calendar.</li>
        </ol>
        <p class="small" style="margin:8px 0 0">The calendar must be public (or have “Make available to public” on) for the embed to show here. Paste either the whole iframe code or the URL.</p>
      </div>
      <div class="row" style="margin:14px 0">
        <button class="btn" data-act="add-calendar">Add calendar</button>
        <button class="pill ${view === "single" ? "on" : ""}" data-act="cal-view" data-view="single">One at a time</button>
        <button class="pill ${view === "stack" ? "on" : ""}" data-act="cal-view" data-view="stack">All stacked</button>
      </div>
      ${
        !state.calendars.length
          ? `<div class="card empty"><div class="big">📅</div>No calendars yet. Paste a Google Calendar embed link to show it on this page.</div>`
          : `
        ${
          view === "single"
            ? `<div class="pills">${state.calendars
                .map(
                  (c) =>
                    `<button class="pill ${selected && selected.id === c.id ? "on" : ""}" data-act="select-cal" data-id="${esc(c.id)}"><span style="color:${esc(c.color)}">●</span> ${esc(c.name)}</button>`
                )
                .join("")}</div>`
            : ""
        }
        ${show
          .map(
            (c) => `
          <section class="card cal-card" style="--c:${esc(c.color)};margin-bottom:14px">
            <div class="section-head">
              <h2>${esc(c.name)}</h2>
              <div class="row">
                <button class="btn ghost sm" data-act="edit-calendar" data-id="${esc(c.id)}">Edit</button>
                <button class="btn ghost sm" data-act="delete-calendar" data-id="${esc(c.id)}">Remove</button>
              </div>
            </div>
            <iframe class="cal-frame" src="${esc(c.embed)}" title="${esc(c.name)}" loading="lazy"></iframe>
          </section>`
          )
          .join("")}`
      }`
    );
  }

  function weekDates(monday) {
    return DAYS.map((name, i) => {
      const iso = addDays(monday, i);
      return { name, iso, i };
    });
  }

  function workView() {
    const iso = todayISO();
    const monday = state.settings.weekStart || mondayOf(iso);
    state.settings.weekStart = monday;
    const days = weekDates(monday);
    const working = workingToday(iso);

    const cell = (member, day) => {
      const list = state.shifts.filter((s) => {
        if (s.memberId !== member.id) return false;
        if (s.repeat) return Number(s.dow) === day.i;
        return s.date === day.iso;
      });
      const chips = list
        .map(
          (s) =>
            `<button type="button" class="shift" style="--c:${esc(member.color)};--on:${onColor(member.color)}" data-act="edit-shift" data-id="${esc(s.id)}">
              <strong>${esc(s.start)}–${esc(s.end)}</strong><br>${esc(s.label)}${s.repeat ? " · weekly" : ""}${s.note ? `<br><span>${esc(s.note)}</span>` : ""}
            </button>`
        )
        .join("");
      return `<div class="cell">${chips}<button type="button" class="add-cell" data-act="add-shift" data-member="${esc(member.id)}" data-dow="${day.i}" data-date="${esc(day.iso)}" aria-label="Add shift for ${esc(member.name)} on ${esc(day.name)}">+</button></div>`;
    };

    const desktop = `
      <div class="week-scroll">
        <div class="week">
          <div class="hd"></div>
          ${days
            .map(
              (d) =>
                `<div class="hd ${d.iso === iso ? "today" : ""}">${esc(d.name.slice(0, 3))}<br>${esc(formatShort(d.iso))}</div>`
            )
            .join("")}
          ${state.members
            .map(
              (m) =>
                `<div class="name">${avatarHTML(m, 28)} ${esc(m.name)}</div>${days.map((d) => cell(m, d)).join("")}`
            )
            .join("")}
        </div>
      </div>`;

    const mobile = `
      <div class="week-mobile">
        ${days
          .map((d) => {
            const rows = state.members
              .map((m) => {
                const list = state.shifts.filter((s) => {
                  if (s.memberId !== m.id) return false;
                  if (s.repeat) return Number(s.dow) === d.i;
                  return s.date === d.iso;
                });
                return `<div class="item" style="border:0;align-items:flex-start">
                  ${avatarHTML(m, 32)}
                  <div class="grow">
                    <strong>${esc(m.name)}</strong>
                    ${
                      list.length
                        ? list
                            .map(
                              (s) =>
                                `<button type="button" class="shift" style="margin-top:6px;--c:${esc(m.color)};--on:${onColor(m.color)}" data-act="edit-shift" data-id="${esc(s.id)}">${esc(s.start)}–${esc(s.end)} ${esc(s.label)}${s.note ? " · " + esc(s.note) : ""}</button>`
                            )
                            .join("")
                        : `<div class="small faint">No shift</div>`
                    }
                    <button class="btn ghost sm" style="margin-top:6px" data-act="add-shift" data-member="${esc(m.id)}" data-dow="${d.i}" data-date="${esc(d.iso)}">Add</button>
                  </div>
                </div>`;
              })
              .join("");
            return `<section class="card day-card ${d.iso === iso ? "today" : ""}"><h3>${esc(d.name)} · ${esc(formatShort(d.iso))}${d.iso === iso ? " · today" : ""}</h3>${rows}</section>`;
          })
          .join("")}
      </div>`;

    return shell(
      "Work schedules",
      `
      <section class="card" style="margin-bottom:14px">
        <div class="section-head"><h2>Who is working today</h2></div>
        ${
          working.length
            ? `<div class="who-grid">${working
                .map(
                  ({ member, shifts }) =>
                    `<div class="who">${avatarHTML(member, 40)}<div><strong>${esc(member.name)}</strong><div class="small muted">${shifts
                      .map((s) => `${esc(s.start)}–${esc(s.end)} ${esc(s.label)}`)
                      .join(" · ")}</div></div></div>`
                )
                .join("")}</div>`
            : `<p class="muted" style="margin:0">No one is on a work or school shift today.</p>`
        }
      </section>
      <div class="week-nav">
        <button type="button" class="icon-btn" data-act="week-prev" aria-label="Previous week">‹</button>
        <div class="week-label">
          <h2>${esc(formatShort(monday))} – ${esc(formatShort(addDays(monday, 6)))}</h2>
          <button type="button" class="btn ghost sm" data-act="week-now">This week</button>
        </div>
        <button type="button" class="icon-btn" data-act="week-next" aria-label="Next week">›</button>
      </div>
      ${
        state.members.length
          ? desktop + mobile
          : `<div class="card empty">Add family members first.</div>`
      }
      <p class="small muted" style="margin-top:12px">Tap a shift to edit. Weekly shifts repeat every week. Use the note for another time zone, for example Europe/Brussels.</p>`
    );
  }

  function listsView() {
    const tab = state.settings.listTab || "shopping";
    const tabs = [
      ["shopping", "🛒 Shopping"],
      ["todo", "✓ To-do"],
      ["chores", "🧹 Chores"],
      ["notes", "📌 Notes"],
    ];
    let body = "";
    if (tab === "notes") {
      body = `
        <button class="btn" data-act="add-note" style="margin-bottom:12px">Add note</button>
        ${
          state.notes.length
            ? `<div class="notes">${state.notes
                .map((n) => {
                  const m = memberById(n.memberId);
                  return `<article class="note" style="background:${esc(n.color || NOTE_COLORS[0])}">
                    <p>${esc(n.text)}</p>
                    <div class="row">
                      ${m ? `<span class="small">${esc(m.name)}</span>` : `<span></span>`}
                      <div class="note-act grow">
                        <button type="button" data-act="edit-note" data-id="${esc(n.id)}">Edit</button>
                        <button type="button" data-act="delete-note" data-id="${esc(n.id)}">Delete</button>
                      </div>
                    </div>
                  </article>`;
                })
                .join("")}</div>`
            : `<div class="card empty"><div class="big">📌</div>No notes yet. Pin a reminder for the household.</div>`
        }`;
    } else {
      const items = state.items.filter((i) => i.list === tab);
      body = `
        <form class="card" data-form="add-item" style="margin-bottom:12px">
          <input type="hidden" name="list" value="${esc(tab)}" />
          <div class="field">
            <label for="item-text">New item</label>
            <input id="item-text" name="text" type="text" required maxlength="140" placeholder="${tab === "shopping" ? "Milk, rice…" : tab === "chores" ? "Take out rubbish…" : "Something to do…"}" />
          </div>
          <div class="field">
            <label for="item-who">Assigned to</label>
            ${memberOptions("", `<option value="">Anyone</option>`).replace('name="memberId"', 'id="item-who" name="assigneeId"')}
          </div>
          <button class="btn" type="submit">Add</button>
        </form>
        <section class="card">
          ${
            items.length
              ? items
                  .map((i) => {
                    const m = memberById(i.assigneeId);
                    return `<div class="item ${i.done ? "done" : ""}">
                      <input class="check" type="checkbox" ${i.done ? "checked" : ""} data-act="toggle-item" data-id="${esc(i.id)}" aria-label="Done" />
                      <div class="grow">
                        <div class="txt">${esc(i.text)}</div>
                        ${m ? `<div class="small muted">${esc(m.name)}</div>` : ""}
                      </div>
                      <button class="btn ghost sm" data-act="edit-item" data-id="${esc(i.id)}">Edit</button>
                      <button class="btn ghost sm" data-act="delete-item" data-id="${esc(i.id)}" aria-label="Delete">✕</button>
                    </div>`;
                  })
                  .join("")
              : `<div class="empty"><div class="big">✨</div>Nothing here yet.</div>`
          }
        </section>`;
    }

    return shell(
      "Lists & notes",
      `
      <div class="pills">
        ${tabs
          .map(
            ([id, label]) =>
              `<button class="pill ${tab === id ? "on" : ""}" data-act="list-tab" data-tab="${id}">${label}</button>`
          )
          .join("")}
      </div>
      ${body}`
    );
  }

  function monthTx(mk) {
    return state.tx.filter((t) => (t.date || "").startsWith(mk));
  }

  function financeView() {
    const mk = state.settings.month || monthKey();
    state.settings.month = mk;
    const rows = monthTx(mk);
    const income = rows.filter((t) => t.type === "income").reduce((a, t) => a + Number(t.amount || 0), 0);
    const expense = rows.filter((t) => t.type === "expense").reduce((a, t) => a + Number(t.amount || 0), 0);
    const byCat = {};
    for (const c of state.categories) byCat[c] = 0;
    for (const t of rows) {
      if (t.type !== "expense") continue;
      const c = t.category || "other";
      byCat[c] = (byCat[c] || 0) + Number(t.amount || 0);
    }
    const catEntries = Object.entries(byCat).filter(([, v]) => v > 0);
    const totalCat = catEntries.reduce((a, [, v]) => a + v, 0) || 1;
    let angle = 0;
    const stops = catEntries.length
      ? catEntries.map(([c, v], i) => {
          const col = PALETTE[i % PALETTE.length];
          const start = angle;
          angle += (v / totalCat) * 100;
          return `${col} ${start}% ${angle}%`;
        })
      : ["var(--line) 0 100%"];
    const budgets = state.budgets[mk] || {};

    const byMember = state.members.map((m) => {
      const spent = rows
        .filter((t) => t.type === "expense" && t.memberId === m.id)
        .reduce((a, t) => a + Number(t.amount || 0), 0);
      const got = rows
        .filter((t) => t.type === "income" && t.memberId === m.id)
        .reduce((a, t) => a + Number(t.amount || 0), 0);
      return { m, spent, got };
    });
    const maxSpent = Math.max(1, ...byMember.map((x) => x.spent));

    return shell(
      "Money",
      `
      <div class="toolbar">
        <div class="field">
          <label for="month-filter">Month</label>
          <input id="month-filter" type="month" value="${esc(mk)}" data-act="month" />
        </div>
        <button type="button" class="btn" data-act="add-tx">Add</button>
        <button type="button" class="btn secondary" data-act="export-csv">Export CSV</button>
      </div>
      <div class="stats" style="margin-bottom:14px">
        <div class="stat good"><div class="lbl">Income</div><div class="val">${esc(baht(income))}</div></div>
        <div class="stat warn"><div class="lbl">Expenses</div><div class="val">${esc(baht(expense))}</div></div>
        <div class="stat"><div class="lbl">Balance</div><div class="val">${esc(baht(income - expense))}</div></div>
      </div>
      <div class="cards-2">
        <section class="card">
          <h2>Spending by category</h2>
          ${
            catEntries.length
              ? `<div class="donut-wrap">
                  <div class="donut" style="background:conic-gradient(${stops.join(",")})" role="img" aria-label="Category spending chart"></div>
                  <div class="legend">
                    ${catEntries
                      .map(
                        ([c, v], i) =>
                          `<div><i style="background:${PALETTE[i % PALETTE.length]}"></i>${esc(c)} · ${esc(baht(v))}</div>`
                      )
                      .join("")}
                  </div>
                </div>`
              : `<div class="empty">No expenses this month.</div>`
          }
        </section>
        <section class="card">
          <h2>By family member</h2>
          ${
            byMember.every((x) => !x.spent && !x.got)
              ? `<div class="empty">No amounts tagged to a person this month.</div>`
              : byMember
                  .map(
                    (x) => `
                <div style="margin-bottom:10px">
                  <div class="row"><span>${avatarHTML(x.m, 24)} ${esc(x.m.name)}</span><span class="small muted grow right">out ${esc(baht(x.spent))} · in ${esc(baht(x.got))}</span></div>
                  <div class="bar" style="margin-top:6px"><span style="width:${(x.spent / maxSpent) * 100}%;background:${esc(x.m.color)}"></span></div>
                </div>`
                  )
                  .join("")
          }
        </section>
      </div>
      <section class="card" style="margin-top:14px">
        <div class="section-head">
          <h2>Monthly budgets</h2>
          <button class="btn ghost sm" data-act="edit-budgets">Edit</button>
        </div>
        ${state.categories
          .map((c) => {
            const cap = Number(budgets[c] || 0);
            const used = byCat[c] || 0;
            const pct = cap > 0 ? Math.min(100, (used / cap) * 100) : 0;
            const over = cap > 0 && used > cap;
            return `<div style="margin-bottom:12px">
              <div class="row"><strong>${esc(c)}</strong><span class="small muted grow right">${esc(baht(used))}${cap ? " / " + esc(baht(cap)) : " · no budget"}</span></div>
              <div class="bar ${over ? "over" : ""}" style="margin-top:6px"><span style="width:${cap ? pct : 0}%"></span></div>
            </div>`;
          })
          .join("")}
      </section>
      <section class="card" style="margin-top:14px">
        <div class="section-head">
          <h2>Transactions</h2>
          <button class="btn ghost sm" data-act="edit-categories">Categories</button>
        </div>
        ${
          rows.length
            ? rows
                .slice()
                .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
                .map((t) => {
                  const m = memberById(t.memberId);
                  const sign = t.type === "income" ? "+" : "−";
                  return `<button type="button" class="tx" data-act="edit-tx" data-id="${esc(t.id)}">
                    <div>
                      <strong>${esc(t.category || t.type)}</strong>
                      <div class="small muted">${esc(t.date)}${m ? " · " + esc(m.name) : ""}${t.note ? " · " + esc(t.note) : ""}</div>
                    </div>
                    <div class="amt ${t.type === "income" ? "in" : "out"}">${sign}${esc(baht(t.amount).replace(/^−/, ""))}</div>
                  </button>`;
                })
                .join("")
            : `<div class="empty"><div class="big">฿</div>No income or expenses this month.</div>`
        }
      </section>`
    );
  }

  function membersView() {
    return shell(
      "Family",
      `
      <div class="row" style="margin-bottom:14px">
        <button class="btn" data-act="add-member">Add member</button>
      </div>
      <div class="grid">
        ${
          state.members.length
            ? state.members
                .map(
                  (m) => `
          <section class="card member-card">
            ${avatarHTML(m, 52)}
            <div class="meta">
              <h3>${esc(m.name)}</h3>
              <div class="role">${esc(m.role)}</div>
            </div>
            <button class="btn ghost sm" data-act="edit-member" data-id="${esc(m.id)}">Edit</button>
            <button class="btn ghost sm" data-act="delete-member" data-id="${esc(m.id)}">Remove</button>
          </section>`
                )
                .join("")
            : `<div class="card empty">No family members yet.</div>`
        }
      </div>`
    );
  }

  function settingsView() {
    const theme = state.settings.theme || "system";
    return shell(
      "Settings",
      `
      <section class="card">
        <h2>Appearance</h2>
        <p class="muted small">Default follows this device. Your choice is remembered here.</p>
        <div class="pills">
          ${["system", "light", "dark"]
            .map(
              (t) =>
                `<button class="pill ${theme === t ? "on" : ""}" data-act="theme" data-theme="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`
            )
            .join("")}
        </div>
      </section>
      <section class="card" style="margin-top:14px">
        <h2>Data on this device</h2>
        <p>All family data is saved in this browser only (localStorage). It does not sync to other phones or computers unless you export a backup and import it there.</p>
        <div class="stack">
          <button class="btn secondary" data-act="export-json">Export backup</button>
          <button class="btn secondary" data-act="import-json">Import backup</button>
          <input id="import-file" type="file" accept="application/json,.json" hidden />
          <button class="btn danger" data-act="clear-data">Clear all data</button>
        </div>
      </section>`
    );
  }

  function startClock() {
    clearInterval(clockTimer);
    clockTimer = null;
    if (route !== "home" || !state.members.length) return;
    const tick = () => {
      const el = $("#live-clock");
      if (!el) return;
      const p = tzParts();
      el.textContent = `${p.hour}:${p.minute}:${p.second}`;
    };
    tick();
    clockTimer = setInterval(tick, 1000);
  }

  function render() {
    applyTheme();
    const app = $("#app");
    const views = {
      home: homeView,
      calendars: calendarsView,
      work: workView,
      lists: listsView,
      finance: financeView,
      members: membersView,
      settings: settingsView,
    };
    app.innerHTML = (views[route] || homeView)();
    startClock();
  }

  /* Forms */

  function memberForm(m) {
    const color = m?.color || PALETTE[state.members.length % PALETTE.length];
    return `
      <div class="field"><label>Name</label><input name="name" type="text" required maxlength="40" value="${esc(m?.name || "")}" /></div>
      <div class="field"><label>Role</label>
        <select name="role">${ROLES.map((r) => `<option value="${r}" ${ (m?.role || "parent") === r ? "selected" : ""}>${r}</option>`).join("")}</select>
      </div>
      <div class="field"><span class="lbl">Colour</span>${colorPicker("color", color)}</div>
      <div class="field"><label>Avatar (emoji, or blank for initial)</label><input name="avatar" type="text" maxlength="8" value="${esc(m?.avatar || "")}" /></div>`;
  }

  function addMemberFromFD(fd) {
    const name = String(fd.get("name") || "").trim();
    if (!name) return false;
    state.members.push({
      id: uid(),
      name,
      role: ROLES.includes(fd.get("role")) ? fd.get("role") : "other",
      color: fd.get("color") || PALETTE[0],
      avatar: String(fd.get("avatar") || "").trim(),
    });
    persist();
    toast("Member added");
    return true;
  }

  function shiftForm({ memberId, dow, date, shift }) {
    const s = shift || {};
    const labels = Array.from(new Set([...SHIFT_LABELS, s.label].filter(Boolean)));
    return `
      <div class="field"><label>Who</label>${memberOptions(s.memberId || memberId)}</div>
      <div class="field"><label>Day</label>
        <select name="dow">${DAYS.map((d, i) => `<option value="${i}" ${Number(s.dow ?? dow) === i ? "selected" : ""}>${d}</option>`).join("")}</select>
      </div>
      <div class="field"><label>Date (used when it does not repeat)</label>
        <input name="date" type="date" value="${esc(s.date || date || todayISO())}" />
      </div>
      <div class="row">
        <div class="field grow"><label>Start</label><input name="start" type="time" required value="${esc(s.start || "09:00")}" /></div>
        <div class="field grow"><label>End</label><input name="end" type="time" required value="${esc(s.end || "17:00")}" /></div>
      </div>
      <div class="field"><label>Label</label>
        <input name="label" type="text" list="shift-labels" maxlength="40" value="${esc(s.label || "Work")}" />
        <datalist id="shift-labels">${labels.map((l) => `<option value="${esc(l)}"></option>`).join("")}</datalist>
      </div>
      <div class="field">
        <label class="row"><input type="checkbox" name="repeat" ${s.repeat || s.repeat === undefined ? "checked" : ""} /> Repeat every week</label>
      </div>
      <div class="field"><label>Note (time zone, location…)</label>
        <input name="note" type="text" maxlength="80" placeholder="e.g. Europe/Brussels 08:00–16:00" value="${esc(s.note || "")}" />
      </div>
      ${s.id ? `<input type="hidden" name="id" value="${esc(s.id)}" />` : ""}`;
  }

  function saveShift(fd) {
    const memberId = fd.get("memberId");
    if (!memberById(memberId)) return false;
    const start = fd.get("start");
    const end = fd.get("end");
    if (!start || !end) return false;
    const repeat = fd.get("repeat") === "on";
    const dow = Number(fd.get("dow"));
    const date = String(fd.get("date") || todayISO());
    const rec = {
      id: fd.get("id") || uid(),
      memberId,
      start,
      end,
      label: String(fd.get("label") || "Work").trim() || "Work",
      repeat,
      dow: Number.isFinite(dow) ? dow : dowMonday(date),
      date: repeat ? null : date,
      note: String(fd.get("note") || "").trim(),
    };
    const i = state.shifts.findIndex((s) => s.id === rec.id);
    if (i >= 0) state.shifts[i] = rec;
    else state.shifts.push(rec);
    persist();
    toast("Shift saved");
    return true;
  }

  function txForm(t) {
    const mk = state.settings.month || monthKey();
    const today = todayISO();
    const defaultDate = today.startsWith(mk) ? today : `${mk}-01`;
    return `
      <div class="field"><label>Type</label>
        <select name="type">
          <option value="expense" ${t?.type !== "income" ? "selected" : ""}>Expense</option>
          <option value="income" ${t?.type === "income" ? "selected" : ""}>Income</option>
        </select>
      </div>
      <div class="field"><label>Date</label><input name="date" type="date" required value="${esc(t?.date || defaultDate)}" /></div>
      <div class="field"><label>Amount (THB)</label><input name="amount" type="number" required min="0" step="0.01" inputmode="decimal" value="${esc(t?.amount ?? "")}" /></div>
      <div class="field"><label>Category</label>
        <select name="category">${state.categories.map((c) => `<option value="${esc(c)}" ${ (t?.category || "groceries") === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
      </div>
      <div class="field"><label>Who paid / received</label>${memberOptions(t?.memberId, `<option value="">—</option>`)}</div>
      <div class="field"><label>Note</label><input name="note" type="text" maxlength="120" value="${esc(t?.note || "")}" /></div>
      ${t?.id ? `<input type="hidden" name="id" value="${esc(t.id)}" />` : ""}`;
  }

  function saveTx(fd) {
    const amount = Number(fd.get("amount"));
    if (!Number.isFinite(amount) || amount < 0) {
      toast("Enter a valid amount");
      return false;
    }
    const rec = {
      id: fd.get("id") || uid(),
      type: fd.get("type") === "income" ? "income" : "expense",
      date: fd.get("date") || todayISO(),
      amount,
      category: String(fd.get("category") || "other"),
      memberId: fd.get("memberId") || "",
      note: String(fd.get("note") || "").trim(),
    };
    const i = state.tx.findIndex((x) => x.id === rec.id);
    if (i >= 0) state.tx[i] = rec;
    else state.tx.push(rec);
    persist();
    toast("Saved");
    return true;
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `family-hub-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Backup downloaded");
  }

  function exportCSV() {
    const mk = state.settings.month || monthKey();
    const rows = monthTx(mk);
    const header = ["Date", "Type", "Amount", "Category", "Who", "Note"];
    const lines = [header.join(",")];
    for (const t of rows) {
      const who = memberById(t.memberId)?.name || "";
      const cells = [t.date, t.type, t.amount, t.category || "", who, t.note || ""].map((v) => {
        const s = String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      });
      lines.push(cells.join(","));
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `family-hub-${mk}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("CSV downloaded");
  }

  function importJSONFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const s = JSON.parse(reader.result);
        if (!s || typeof s !== "object" || !Array.isArray(s.members)) {
          toast("That file is not a Family Hub backup");
          return;
        }
        const d = defaultState();
        state = {
          ...d,
          ...s,
          members: s.members || [],
          calendars: s.calendars || [],
          shifts: s.shifts || [],
          items: s.items || [],
          notes: s.notes || [],
          tx: s.tx || [],
          categories: Array.isArray(s.categories) && s.categories.length ? s.categories : d.categories,
          budgets: s.budgets && typeof s.budgets === "object" ? s.budgets : {},
          settings: { ...d.settings, ...(s.settings || {}) },
        };
        persist();
        toast("Backup restored");
      } catch {
        toast("Could not read that file");
      }
    };
    reader.readAsText(file);
  }

  /* Events */

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const act = t.dataset.act;

    if (act === "nav") setRoute(t.dataset.to);
    if (act === "open-nav") {
      navOpen = true;
      render();
    }
    if (act === "close-nav") {
      navOpen = false;
      render();
    }
    if (act === "close-modal") closeModal();

    if (act === "pick-color") {
      const wrap = t.closest(".swatches");
      wrap.querySelectorAll(".swatch").forEach((s) => s.classList.remove("on"));
      t.classList.add("on");
      wrap.querySelector(`input[name="${t.dataset.name}"]`).value = t.dataset.color;
    }

    if (act === "add-member") {
      openModal({
        title: "Add family member",
        body: memberForm(null),
        onOk: (fd) => addMemberFromFD(fd),
      });
    }
    if (act === "edit-member") {
      const m = memberById(t.dataset.id);
      if (!m) return;
      openModal({
        title: "Edit member",
        body: memberForm(m),
        onOk: (fd) => {
          const name = String(fd.get("name") || "").trim();
          if (!name) return false;
          m.name = name;
          m.role = ROLES.includes(fd.get("role")) ? fd.get("role") : m.role;
          m.color = fd.get("color") || m.color;
          m.avatar = String(fd.get("avatar") || "").trim();
          persist();
          toast("Saved");
        },
      });
    }
    if (act === "delete-member") {
      const m = memberById(t.dataset.id);
      if (!m) return;
      openModal({
        title: "Remove " + m.name + "?",
        body: `<p>Their shifts, list assignments and money tags stay in the data but will no longer show a name.</p>`,
        ok: "Remove",
        danger: true,
        onOk: () => {
          state.members = state.members.filter((x) => x.id !== m.id);
          persist();
          toast("Removed");
        },
      });
    }

    if (act === "add-calendar") {
      openModal({
        title: "Add calendar",
        body: `
          <div class="field"><label>Name</label><input name="name" type="text" required maxlength="40" placeholder="Family, School…" /></div>
          <div class="field"><span class="lbl">Colour</span>${colorPicker("color", PALETTE[2])}</div>
          <div class="field"><label>Embed code or public calendar URL</label>
            <textarea name="embed" required placeholder="https://calendar.google.com/calendar/embed?src=…"></textarea>
          </div>`,
        onOk: (fd) => {
          const embed = parseCalendarSrc(fd.get("embed"));
          if (!embed) {
            toast("Use a Google Calendar embed link");
            return false;
          }
          const name = String(fd.get("name") || "").trim() || "Calendar";
          const rec = { id: uid(), name, color: fd.get("color") || PALETTE[2], embed };
          state.calendars.push(rec);
          state.settings.selectedCal = rec.id;
          persist();
          toast("Calendar added");
        },
      });
    }
    if (act === "edit-calendar") {
      const c = state.calendars.find((x) => x.id === t.dataset.id);
      if (!c) return;
      openModal({
        title: "Edit calendar",
        body: `
          <div class="field"><label>Name</label><input name="name" type="text" required maxlength="40" value="${esc(c.name)}" /></div>
          <div class="field"><span class="lbl">Colour</span>${colorPicker("color", c.color)}</div>
          <div class="field"><label>Embed code or URL</label><textarea name="embed" required>${esc(c.embed)}</textarea></div>`,
        onOk: (fd) => {
          const embed = parseCalendarSrc(fd.get("embed"));
          if (!embed) {
            toast("Use a Google Calendar embed link");
            return false;
          }
          c.name = String(fd.get("name") || "").trim() || c.name;
          c.color = fd.get("color") || c.color;
          c.embed = embed;
          persist();
          toast("Saved");
        },
      });
    }
    if (act === "delete-calendar") {
      const id = t.dataset.id;
      openModal({
        title: "Remove this calendar?",
        body: `<p>The embed will disappear from this device. You can add it again later.</p>`,
        ok: "Remove",
        danger: true,
        onOk: () => {
          state.calendars = state.calendars.filter((c) => c.id !== id);
          persist();
        },
      });
    }
    if (act === "cal-view") {
      state.settings.calendarView = t.dataset.view;
      persist();
    }
    if (act === "select-cal") {
      state.settings.selectedCal = t.dataset.id;
      persist();
    }

    if (act === "add-shift") {
      openModal({
        title: "Add shift",
        body: shiftForm({
          memberId: t.dataset.member,
          dow: Number(t.dataset.dow),
          date: t.dataset.date,
        }),
        onOk: saveShift,
      });
    }
    if (act === "edit-shift") {
      const s = state.shifts.find((x) => x.id === t.dataset.id);
      if (!s) return;
      openModal({
        title: "Edit shift",
        body:
          shiftForm({ shift: s }) +
          `<div class="field"><button type="button" class="btn danger block" data-act="delete-shift" data-id="${esc(s.id)}">Delete shift</button></div>`,
        onOk: saveShift,
      });
    }
    if (act === "delete-shift") {
      state.shifts = state.shifts.filter((s) => s.id !== t.dataset.id);
      closeModal();
      persist();
      toast("Shift deleted");
    }
    if (act === "week-prev") {
      state.settings.weekStart = addDays(state.settings.weekStart || mondayOf(todayISO()), -7);
      persist();
    }
    if (act === "week-next") {
      state.settings.weekStart = addDays(state.settings.weekStart || mondayOf(todayISO()), 7);
      persist();
    }
    if (act === "week-now") {
      state.settings.weekStart = mondayOf(todayISO());
      persist();
    }

    if (act === "list-tab") {
      state.settings.listTab = t.dataset.tab;
      persist();
    }
    if (act === "delete-item") {
      state.items = state.items.filter((i) => i.id !== t.dataset.id);
      persist();
    }
    if (act === "edit-item") {
      const item = state.items.find((i) => i.id === t.dataset.id);
      if (!item) return;
      openModal({
        title: "Edit item",
        body: `
          <div class="field"><label>Text</label><input name="text" type="text" required maxlength="140" value="${esc(item.text)}" /></div>
          <div class="field"><label>Assigned to</label>${memberOptions(item.assigneeId, `<option value="">Anyone</option>`).replace('name="memberId"', 'name="assigneeId"')}</div>`,
        onOk: (fd) => {
          const text = String(fd.get("text") || "").trim();
          if (!text) return false;
          item.text = text;
          item.assigneeId = fd.get("assigneeId") || "";
          persist();
        },
      });
    }
    if (act === "add-note") {
      openModal({
        title: "New note",
        body: `
          <div class="field"><label>Note</label><textarea name="text" required maxlength="400"></textarea></div>
          <div class="field"><label>By</label>${memberOptions("", `<option value="">—</option>`)}</div>`,
        onOk: (fd) => {
          const text = String(fd.get("text") || "").trim();
          if (!text) return false;
          state.notes.unshift({
            id: uid(),
            text,
            memberId: fd.get("memberId") || "",
            color: NOTE_COLORS[state.notes.length % NOTE_COLORS.length],
          });
          persist();
        },
      });
    }
    if (act === "edit-note") {
      const n = state.notes.find((x) => x.id === t.dataset.id);
      if (!n) return;
      openModal({
        title: "Edit note",
        body: `
          <div class="field"><label>Note</label><textarea name="text" required maxlength="400">${esc(n.text)}</textarea></div>
          <div class="field"><label>By</label>${memberOptions(n.memberId, `<option value="">—</option>`)}</div>`,
        onOk: (fd) => {
          const text = String(fd.get("text") || "").trim();
          if (!text) return false;
          n.text = text;
          n.memberId = fd.get("memberId") || "";
          persist();
        },
      });
    }
    if (act === "delete-note") {
      state.notes = state.notes.filter((n) => n.id !== t.dataset.id);
      persist();
    }

    if (act === "add-tx") {
      openModal({ title: "Add income or expense", body: txForm(null), onOk: saveTx });
    }
    if (act === "edit-tx") {
      const rec = state.tx.find((x) => x.id === t.dataset.id);
      if (!rec) return;
      openModal({
        title: "Edit",
        body:
          txForm(rec) +
          `<div class="field"><button type="button" class="btn danger block" data-act="delete-tx" data-id="${esc(rec.id)}">Delete</button></div>`,
        onOk: saveTx,
      });
    }
    if (act === "delete-tx") {
      state.tx = state.tx.filter((x) => x.id !== t.dataset.id);
      closeModal();
      persist();
      toast("Deleted");
    }
    if (act === "edit-budgets") {
      const mk = state.settings.month || monthKey();
      const b = state.budgets[mk] || {};
      openModal({
        title: "Budgets for " + mk,
        body: state.categories
          .map(
            (c) =>
              `<div class="field"><label>${esc(c)} (THB)</label><input name="${esc(c)}" type="number" min="0" step="1" value="${esc(b[c] || "")}" placeholder="No budget" /></div>`
          )
          .join(""),
        onOk: (fd) => {
          const next = {};
          for (const c of state.categories) {
            const v = Number(fd.get(c));
            if (Number.isFinite(v) && v > 0) next[c] = v;
          }
          state.budgets[mk] = next;
          persist();
          toast("Budgets saved");
        },
      });
    }
    if (act === "edit-categories") {
      openModal({
        title: "Categories",
        body: `
          <p class="small muted">One per line. Existing transactions keep the old name until you edit them.</p>
          <div class="field"><textarea name="cats" rows="8">${esc(state.categories.join("\n"))}</textarea></div>`,
        onOk: (fd) => {
          const cats = String(fd.get("cats") || "")
            .split(/\n+/)
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
          const uniq = [...new Set(cats)];
          if (!uniq.length) {
            toast("Keep at least one category");
            return false;
          }
          state.categories = uniq;
          persist();
        },
      });
    }
    if (act === "export-csv") exportCSV();
    if (act === "export-json") exportJSON();
    if (act === "import-json") $("#import-file")?.click();
    if (act === "clear-data") {
      openModal({
        title: "Clear all data?",
        body: `<p>This removes members, calendars, shifts, lists, notes and money from this browser. Export a backup first if you may need it.</p>`,
        ok: "Clear everything",
        danger: true,
        onOk: () => {
          state = defaultState();
          persist();
          toast("All data cleared");
        },
      });
    }
    if (act === "theme") {
      state.settings.theme = t.dataset.theme;
      persist();
    }
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.act === "month") {
      state.settings.month = t.value || monthKey();
      persist();
    }
    if (t.dataset.act === "toggle-item") {
      const item = state.items.find((i) => i.id === t.dataset.id);
      if (item) {
        item.done = t.checked;
        persist();
      }
    }
    if (t.id === "import-file" && t.files && t.files[0]) {
      importJSONFile(t.files[0]);
      t.value = "";
    }
  });

  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.form === "first-member") {
      e.preventDefault();
      addMemberFromFD(new FormData(form));
    }
    if (form.dataset.form === "add-item") {
      e.preventDefault();
      const fd = new FormData(form);
      const text = String(fd.get("text") || "").trim();
      if (!text) return;
      state.items.unshift({
        id: uid(),
        list: fd.get("list") || "todo",
        text,
        done: false,
        assigneeId: fd.get("assigneeId") || "",
      });
      persist();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if ($("#modal").open) closeModal();
      else if (navOpen) {
        navOpen = false;
        render();
      }
    }
  });

  $("#modal").addEventListener("click", (e) => {
    if (e.target === $("#modal")) closeModal();
  });

  window.addEventListener("hashchange", () => {
    readHash();
    navOpen = false;
    render();
  });

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (state.settings.theme === "system") applyTheme();
  });

  readHash();
  applyTheme();
  render();
})();
