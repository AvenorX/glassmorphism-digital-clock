(() => {
  "use strict";

  // ----- Constants & storage keys -----
  const STORAGE_KEYS = {
    is24h: "glassClock24h",
    theme: "glassClockTheme",
    accent: "glassClockAccent",
    timezone: "glassClockTimezone"
  };

  const VALID_THEMES = new Set(["dark", "light"]);
  const VALID_ACCENTS = new Set(["rose", "cyan", "mint", "amber", "violet"]);

  const STORAGE_FALLBACK_ABBR = {
    "Asia/Kolkata": "IST",
    "Asia/Calcutta": "IST",
    "Asia/Dubai": "GST",
    "Asia/Singapore": "SGT",
    "Asia/Tokyo": "JST",
    "Australia/Sydney": "AEST",
    "Europe/London": "GMT",
    "Europe/Paris": "CET"
  };

  // ----- DOM references -----
  const $ = (id) => document.getElementById(id);
  const rootEl = document.documentElement;
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const hoursEl = $("hours");
  const minutesEl = $("minutes");
  const secondsEl = $("seconds");
  const periodEl = $("period");
  const dateEl = $("date");
  const greetingEl = $("greeting");
  const tzSelectEl = $("timezoneSelect");
  const tzMetaEl = $("tzMeta");
  const hourHand = $("hourHand");
  const minuteHand = $("minuteHand");
  const secondHand = $("secondHand");
  const btn12 = $("btn12");
  const btn24 = $("btn24");
  const ticksEl = $("ticks");
  const accentPickerEl = $("accentPicker");
  const swatchButtons = accentPickerEl ? [...accentPickerEl.querySelectorAll(".swatch")] : [];
  const themeToggleBtn = $("themeToggle");
  const fullscreenBtn = $("fullscreenBtn");

  // ----- Storage helpers -----
  function readStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {}
  }

  // ----- Timezone helpers & formatter cache -----
  const localTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const formatterCache = new Map();

  function isValidTimeZone(tz) {
    if (!tz || tz === "local") return true;
    try {
      Intl.DateTimeFormat(undefined, { timeZone: tz });
      return true;
    } catch (_) {
      return false;
    }
  }

  function getFormatters(timeZone) {
    let cached = formatterCache.get(timeZone);
    if (cached) return cached;

    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });

    const date = new Intl.DateTimeFormat(undefined, {
      timeZone,
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });

    const tzShort = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "short"
    });

    let tzLongOffset = null;
    try {
      tzLongOffset = new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: "longOffset"
      });
    } catch (_) {
      tzLongOffset = null;
    }

    cached = { parts, date, tzShort, tzLongOffset };
    formatterCache.set(timeZone, cached);
    return cached;
  }

  function getZonedDateParts(now, timeZone) {
    const { parts } = getFormatters(timeZone);
    const list = parts.formatToParts(now);
    let year = 0;
    let month = 0;
    let day = 0;
    let hour = 0;
    let minute = 0;
    let second = 0;

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.type === "year") year = Number(p.value);
      else if (p.type === "month") month = Number(p.value);
      else if (p.type === "day") day = Number(p.value);
      else if (p.type === "hour") hour = Number(p.value) % 24;
      else if (p.type === "minute") minute = Number(p.value);
      else if (p.type === "second") second = Number(p.value);
    }

    return { year, month, day, hour, minute, second };
  }

  function formatUtcOffsetFromMinutes(totalMinutes) {
    const sign = totalMinutes >= 0 ? "+" : "-";
    const abs = Math.abs(totalMinutes);
    const hh = String(Math.floor(abs / 60)).padStart(2, "0");
    const mm = String(abs % 60).padStart(2, "0");
    return `UTC${sign}${hh}:${mm}`;
  }

  function getTimezoneMeta(now, timeZone, zonedParts) {
    const { tzShort, tzLongOffset } = getFormatters(timeZone);

    let shortName = "";
    const shortParts = tzShort.formatToParts(now);
    for (let i = 0; i < shortParts.length; i++) {
      if (shortParts[i].type === "timeZoneName") {
        shortName = shortParts[i].value;
        break;
      }
    }

    let utcOffset = "";
    if (tzLongOffset) {
      const offParts = tzLongOffset.formatToParts(now);
      for (let i = 0; i < offParts.length; i++) {
        if (offParts[i].type === "timeZoneName") {
          const val = offParts[i].value;
          if (val === "GMT") {
            utcOffset = "UTC+00:00";
          } else if (val.startsWith("GMT")) {
            utcOffset = "UTC" + val.slice(3);
          }
          break;
        }
      }
    }

    if (!utcOffset) {
      const utcAsLocal = Date.UTC(
        zonedParts.year,
        zonedParts.month - 1,
        zonedParts.day,
        zonedParts.hour,
        zonedParts.minute,
        zonedParts.second
      );
      const diffMinutes = Math.round((utcAsLocal - Math.floor(now.getTime() / 1000) * 1000) / 60000);
      utcOffset = formatUtcOffsetFromMinutes(diffMinutes);
    }

    // Some engines return "GMT+5:30" for shortName; map common zones to crisp abbreviations
    let abbr = shortName;
    if (!abbr || abbr.startsWith("GMT+") || abbr.startsWith("GMT-")) {
      abbr = STORAGE_FALLBACK_ABBR[timeZone] || timeZone.split("/").pop().replace(/_/g, " ");
    }

    if (abbr === "UTC" && utcOffset === "UTC+00:00") return "UTC+00:00";
    return abbr === utcOffset ? utcOffset : `${abbr} · ${utcOffset}`;
  }

  function getGreeting(hour) {
    if (hour >= 5 && hour < 12) return "Good Morning";
    if (hour >= 12 && hour < 17) return "Good Afternoon";
    if (hour >= 17 && hour < 21) return "Good Evening";
    return "Good Night";
  }

  // ----- State -----
  let is24h = readStorage(STORAGE_KEYS.is24h) === "true";

  const savedTheme = readStorage(STORAGE_KEYS.theme);
  let currentTheme = VALID_THEMES.has(savedTheme) ? savedTheme : "dark";

  const savedAccent = readStorage(STORAGE_KEYS.accent);
  let currentAccent = VALID_ACCENTS.has(savedAccent) ? savedAccent : "rose";

  const savedTimezone = readStorage(STORAGE_KEYS.timezone);
  let selectedTimezone = savedTimezone && isValidTimeZone(savedTimezone) ? savedTimezone : "local";

  // Ensure user's custom timezone option exists if somehow set, or keep "local"
  if (tzSelectEl) {
    const hasOption = [...tzSelectEl.options].some((opt) => opt.value === selectedTimezone);
    if (!hasOption) selectedTimezone = "local";
    tzSelectEl.value = selectedTimezone;
  }

  // ----- Render cache (prevents redundant DOM writes) -----
  let lastEpochSecond = -1;
  let lastHoursText = "";
  let lastMinutesText = "";
  let lastSecondsText = "";
  let lastPeriodText = "";
  let lastDateKey = "";
  let lastGreetingText = "";
  let lastTzMetaKey = "";
  let lastMinuteDeg = -1;
  let lastHourDeg = -1;
  let currentZonedSecond = 0;

  let rafId = 0;

  const pad = (n) => String(n).padStart(2, "0");

  // ----- Build 60 tick marks (every 5th is major) -----
  const tickFragment = document.createDocumentFragment();
  for (let i = 0; i < 60; i++) {
    const tick = document.createElement("div");
    tick.className = "tick" + (i % 5 === 0 ? " major" : "");
    tick.style.transform = `rotate(${i * 6}deg)`;
    tickFragment.appendChild(tick);
  }
  ticksEl.appendChild(tickFragment);

  // ----- Format toggle (12h / 24h) -----
  function setFormat(use24h, persist = true) {
    is24h = Boolean(use24h);
    btn12.classList.toggle("active", !is24h);
    btn24.classList.toggle("active", is24h);
    btn12.setAttribute("aria-pressed", String(!is24h));
    btn24.setAttribute("aria-pressed", String(is24h));
    periodEl.hidden = is24h;
    if (persist) writeStorage(STORAGE_KEYS.is24h, String(is24h));
    render(true);
  }

  btn12.addEventListener("click", () => setFormat(false));
  btn24.addEventListener("click", () => setFormat(true));

  // ----- Dark / Light theme toggle -----
  function setTheme(theme, persist = true) {
    currentTheme = VALID_THEMES.has(theme) ? theme : "dark";
    rootEl.dataset.theme = currentTheme;
    if (colorSchemeMeta) colorSchemeMeta.content = currentTheme;

    if (themeToggleBtn) {
      const isLight = currentTheme === "light";
      const label = isLight ? "Switch to dark mode" : "Switch to light mode";
      themeToggleBtn.setAttribute("aria-pressed", String(isLight));
      themeToggleBtn.setAttribute("aria-label", label);
      themeToggleBtn.dataset.tooltip = isLight ? "Dark mode" : "Light mode";
    }

    if (persist) writeStorage(STORAGE_KEYS.theme, currentTheme);
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener("click", () => {
      setTheme(currentTheme === "dark" ? "light" : "dark");
    });
  }

  // ----- Accent theme selector (event delegation) -----
  function setAccent(accent, persist = true) {
    currentAccent = VALID_ACCENTS.has(accent) ? accent : "rose";
    rootEl.dataset.accent = currentAccent;

    for (let i = 0; i < swatchButtons.length; i++) {
      const btn = swatchButtons[i];
      const active = btn.dataset.accent === currentAccent;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    }

    if (persist) writeStorage(STORAGE_KEYS.accent, currentAccent);
  }

  if (accentPickerEl) {
    accentPickerEl.addEventListener("click", (event) => {
      const swatch = event.target.closest(".swatch[data-accent]");
      if (!swatch) return;
      setAccent(swatch.dataset.accent);
    });
  }

  // ----- Timezone selector -----
  function setTimezone(tz, persist = true) {
    selectedTimezone = tz && isValidTimeZone(tz) ? tz : "local";
    if (tzSelectEl && tzSelectEl.value !== selectedTimezone) {
      tzSelectEl.value = selectedTimezone;
    }
    if (persist) writeStorage(STORAGE_KEYS.timezone, selectedTimezone);
    render(true);
  }

  if (tzSelectEl) {
    tzSelectEl.addEventListener("change", (event) => {
      setTimezone(event.target.value);
    });
  }

  // ----- Fullscreen toggle -----
  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function syncFullscreenButton() {
    if (!fullscreenBtn) return;
    const isFullscreen = Boolean(getFullscreenElement());
    fullscreenBtn.setAttribute("aria-pressed", String(isFullscreen));
    fullscreenBtn.setAttribute(
      "aria-label",
      isFullscreen ? "Exit fullscreen" : "Enter fullscreen"
    );
    fullscreenBtn.dataset.tooltip = isFullscreen ? "Exit fullscreen" : "Fullscreen";
  }

  function toggleFullscreen() {
    if (getFullscreenElement()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) {
        Promise.resolve(exit.call(document)).catch(() => {});
      }
      return;
    }

    const request = rootEl.requestFullscreen || rootEl.webkitRequestFullscreen;
    if (request) {
      Promise.resolve(request.call(rootEl)).catch(() => {});
    }
  }

  if (fullscreenBtn) {
    const canFullscreen = Boolean(
      document.fullscreenEnabled ||
        document.webkitFullscreenEnabled ||
        rootEl.requestFullscreen ||
        rootEl.webkitRequestFullscreen
    );
    if (!canFullscreen) {
      fullscreenBtn.hidden = true;
    } else {
      fullscreenBtn.addEventListener("click", toggleFullscreen);
      document.addEventListener("fullscreenchange", syncFullscreenButton);
      document.addEventListener("webkitfullscreenchange", syncFullscreenButton);
      syncFullscreenButton();
    }
  }

  // ----- Reduced motion preference -----
  const reducedMotionQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let prefersReducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", (event) => {
      prefersReducedMotion = event.matches;
      render(true);
    });
  }

  // ----- Render digital, greeting, timezone & analog display -----
  function render(force = false) {
    const nowMs = Date.now();
    const epochSecond = Math.floor(nowMs / 1000);
    const ms = prefersReducedMotion ? 0 : nowMs % 1000;
    const secondChanged = epochSecond !== lastEpochSecond;

    if (force || secondChanged) {
      lastEpochSecond = epochSecond;
      const now = new Date(nowMs);
      const effectiveTz = selectedTimezone === "local" ? localTimeZone : selectedTimezone;
      const zoned = getZonedDateParts(now, effectiveTz);
      currentZonedSecond = zoned.second;

      // Digital clock (only touch DOM nodes whose text actually changed)
      const displayHour = is24h ? zoned.hour : (zoned.hour % 12 || 12);
      const hoursText = pad(displayHour);
      const minutesText = pad(zoned.minute);
      const secondsText = pad(zoned.second);
      const periodText = zoned.hour >= 12 ? "PM" : "AM";

      if (hoursText !== lastHoursText) {
        lastHoursText = hoursText;
        hoursEl.textContent = hoursText;
      }
      if (minutesText !== lastMinutesText) {
        lastMinutesText = minutesText;
        minutesEl.textContent = minutesText;
      }
      if (secondsText !== lastSecondsText) {
        lastSecondsText = secondsText;
        secondsEl.textContent = secondsText;
      }
      if (periodText !== lastPeriodText) {
        lastPeriodText = periodText;
        periodEl.textContent = periodText;
      }

      // Greeting (only update when the text changes)
      const greetingText = getGreeting(zoned.hour);
      if (greetingEl && greetingText !== lastGreetingText) {
        lastGreetingText = greetingText;
        greetingEl.textContent = greetingText;
      }

      // Date (only recompute when calendar date or timezone changes)
      const dateKey = `${zoned.year}-${zoned.month}-${zoned.day}-${effectiveTz}`;
      if (dateKey !== lastDateKey) {
        lastDateKey = dateKey;
        const { date: dateFormatter } = getFormatters(effectiveTz);
        dateEl.textContent = dateFormatter.format(now);
      }

      // Timezone badge (recheck on hour/date/timezone change for DST accuracy)
      const tzMetaKey = `${dateKey}-${zoned.hour}`;
      if (tzMetaEl && tzMetaKey !== lastTzMetaKey) {
        lastTzMetaKey = tzMetaKey;
        tzMetaEl.textContent = getTimezoneMeta(now, effectiveTz, zoned);
      }

      // Minute and hour hands (only update once per second when needed)
      const minDeg = (zoned.minute + zoned.second / 60) * 6;
      const hourDeg = ((zoned.hour % 12) + zoned.minute / 60 + zoned.second / 3600) * 30;
      if (minDeg !== lastMinuteDeg) {
        lastMinuteDeg = minDeg;
        minuteHand.style.transform = `rotate(${minDeg}deg)`;
      }
      if (hourDeg !== lastHourDeg) {
        lastHourDeg = hourDeg;
        hourHand.style.transform = `rotate(${hourDeg}deg)`;
      }
    }

    // Smooth analog second hand sweep (or 1s tick when reduced motion is enabled)
    if (!prefersReducedMotion || force || secondChanged) {
      const secDeg = (currentZonedSecond + ms / 1000) * 6;
      secondHand.style.transform = `rotate(${secDeg}deg)`;
    }
  }

  // ----- Animation loop & lifecycle management -----
  function tick() {
    render(false);
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId) return;
    render(true);
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (!rafId) return;
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  });

  window.addEventListener("pagehide", stopLoop);

  // Sync theme/accent/format/timezone across tabs
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEYS.theme) setTheme(event.newValue || "dark", false);
    else if (event.key === STORAGE_KEYS.accent) setAccent(event.newValue || "rose", false);
    else if (event.key === STORAGE_KEYS.is24h) setFormat(event.newValue === "true", false);
    else if (event.key === STORAGE_KEYS.timezone) setTimezone(event.newValue || "local", false);
  });

  // ----- Initialize -----
  setTheme(currentTheme, false);
  setAccent(currentAccent, false);
  setFormat(is24h, false);
  if (!document.hidden) startLoop();
})();
