/**
 * ASHTAPOR WORLD ATLAS — APPLICATION ENGINE
 * Handles:
 * - Many-to-many linking between Map Pins (linkedDates[]) & Calendar Pins (linkedMapPins[])
 * - Dockable / Pinnable Unified Campaign Journal (overlay or side-by-side docked on desktop)
 * - Larger, comfortable reading/typing typography & expanded Notes/Lore textareas
 * - Draggable personal map pins & unified 6 one-word categories
 * - LocalStorage persistence + Unified JSON Export/Import
 */

const STORAGE_KEYS = {
  MAP_PINS: "ashtapor_atlas_personal_map_pins_v1",
  CALENDAR_PINS: "ashtapor_atlas_personal_calendar_notes_v1",
  ACTIVE_MAP: "ashtapor_atlas_active_map_v1",
  ACTIVE_VIEW: "ashtapor_atlas_active_view_v1",
  JOURNAL_DOCKED: "ashtapor_atlas_journal_docked_v1"
};

// Unified 6 One-Word Categories shared identically between Maps & Calendar
const PIN_CATEGORIES = {
  Location: { label: "Location", icon: "🏰", color: "#f59e0b" },
  NPC: { label: "NPC", icon: "👤", color: "#a855f7" },
  Quest: { label: "Quest", icon: "📜", color: "#38bdf8" },
  Encounter: { label: "Encounter", icon: "⚡", color: "#ef4444" },
  Trade: { label: "Trade", icon: "💰", color: "#10b981" },
  Note: { label: "Note", icon: "📌", color: "#e2e8f0" }
};

const LEGACY_CATEGORY_MAP = {
  Town: "Location",
  Dungeon: "Encounter",
  Shop: "Trade",
  Session: "Note",
  Travel: "Location"
};

function normalizeCategory(rawCat) {
  if (!rawCat) return "Note";
  if (PIN_CATEGORIES[rawCat]) return rawCat;
  return LEGACY_CATEGORY_MAP[rawCat] || "Note";
}

// Normalize map pin to always use linkedDates: Array<{ year, monthId, day }>
function normalizeMapPinRecord(pin) {
  const dates = [];
  if (Array.isArray(pin.linkedDates)) {
    pin.linkedDates.forEach((d) => {
      if (d && d.year && d.monthId && d.day) {
        dates.push({ year: Number(d.year), monthId: Number(d.monthId), day: Number(d.day) });
      }
    });
  } else if (pin.linkedDate && pin.linkedDate.year && pin.linkedDate.monthId && pin.linkedDate.day) {
    dates.push({
      year: Number(pin.linkedDate.year),
      monthId: Number(pin.linkedDate.monthId),
      day: Number(pin.linkedDate.day)
    });
  }

  return {
    ...pin,
    category: normalizeCategory(pin.category),
    linkedDates: dates
  };
}

// Normalize calendar pin to always use linkedMapPins: Array<{ mapId, pinId }>
function normalizeCalendarPinRecord(item) {
  const links = [];
  if (Array.isArray(item.linkedMapPins)) {
    item.linkedMapPins.forEach((lk) => {
      if (lk && lk.mapId) {
        links.push({ mapId: String(lk.mapId), pinId: lk.pinId ? String(lk.pinId) : "" });
      }
    });
  } else if (item.mapId) {
    links.push({ mapId: String(item.mapId), pinId: item.targetPinId ? String(item.targetPinId) : "" });
  }

  return {
    ...item,
    category: normalizeCategory(item.category || item.tag),
    linkedMapPins: links
  };
}

const CONFIG = window.ASHTAPOR_ATLAS_CONFIG;

// Application State
let activeView = "maps";
let activeMapId = "durin";
let mapInstance = null;
let imageOverlay = null;
let isDropMode = false;
let pendingCoords = null;
let editingPinId = null;
let leafletMarkers = {};
let pendingFocusPinId = null;
let pendingEditMapPinId = null;

// Draft state for many-to-many linking inside modals
let draftMapPinDates = []; // Array<{ year, monthId, day }>
let draftCalendarMapLinks = []; // Array<{ mapId, pinId }>

// Pre-filled draft when jumping from Calendar -> "Place New Pin on Map"
let pendingMapPinDraft = null;

// Unified Journal State
let isJournalOpen = false;
let isJournalDocked = false;
let journalSourceFilter = "all"; // "all" | "maps" | "calendar"
let journalSortMode = "default"; // "default" | "date" | "name" | "type"
let sidebarMapScope = "all"; // "current" | "all"

// Active category filters on Map Canvas
let visibleCategories = new Set(Object.keys(PIN_CATEGORIES));

// Personal User Data (stored in localStorage)
let personalMapPins = [];
let personalCalendarPins = {}; // Key: "YEAR-MONTHID-DAY" -> Array<CalendarPin>

// Calendar State
let selectedYear = CONFIG.defaultCalendarYear || 299;
let focusedDateKey = null;
let activeModalDate = null;
let editingCalendarPinId = null;

// =========================================================
// INITIALIZATION
// =========================================================
window.addEventListener("DOMContentLoaded", () => {
  loadUserStorage();
  populateMapDropdowns();
  populateDateDropdowns();
  renderCategoryFilterPills();

  const urlParams = new URLSearchParams(window.location.search);
  const requestedMap = urlParams.get("map");
  const requestedView = urlParams.get("view");
  const requestedYear = parseInt(urlParams.get("year") || "", 10);

  if (!isNaN(requestedYear) && requestedYear >= 1) {
    selectedYear = requestedYear;
  }

  if (requestedMap && CONFIG.maps[requestedMap]) {
    activeMapId = requestedMap;
  } else {
    const savedMap = localStorage.getItem(STORAGE_KEYS.ACTIVE_MAP);
    if (savedMap && CONFIG.maps[savedMap]) activeMapId = savedMap;
  }

  setupMapViewer();
  renderCalendar();

  const savedView = requestedView || localStorage.getItem(STORAGE_KEYS.ACTIVE_VIEW) || "maps";
  switchView(savedView === "calendar" ? "calendar" : "maps");

  // Restore docked journal state on desktop if user previously pinned it
  const savedDocked = localStorage.getItem(STORAGE_KEYS.JOURNAL_DOCKED) === "true";
  if (savedDocked && window.innerWidth >= 1024) {
    isJournalDocked = true;
    isJournalOpen = true;
    applyJournalLayoutClasses();
  }
});

window.addEventListener("resize", () => {
  if (isJournalDocked && window.innerWidth < 1024) {
    isJournalDocked = false;
    applyJournalLayoutClasses();
  }
});

function loadUserStorage() {
  try {
    const rawPins = localStorage.getItem(STORAGE_KEYS.MAP_PINS);
    if (rawPins) {
      const parsed = JSON.parse(rawPins);
      personalMapPins = Array.isArray(parsed) ? parsed.map(normalizeMapPinRecord) : [];
    }
  } catch (err) {
    console.warn("Could not load personal map pins:", err);
    personalMapPins = [];
  }

  try {
    const rawCal = localStorage.getItem(STORAGE_KEYS.CALENDAR_PINS);
    if (rawCal) {
      const parsed = JSON.parse(rawCal);
      if (parsed && typeof parsed === "object") {
        Object.keys(parsed).forEach((dateKey) => {
          if (Array.isArray(parsed[dateKey])) {
            parsed[dateKey] = parsed[dateKey].map(normalizeCalendarPinRecord);
          }
        });
        personalCalendarPins = parsed;
      }
    }
  } catch (err) {
    console.warn("Could not load personal calendar pins:", err);
    personalCalendarPins = {};
  }
}

function saveMapPinsToStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.MAP_PINS, JSON.stringify(personalMapPins));
  } catch (err) {
    console.warn("Failed to save map pins:", err);
  }
  updateHeaderJournalCount();
  renderCalendar();
  renderSidebarPins();
}

function saveCalendarPinsToStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.CALENDAR_PINS, JSON.stringify(personalCalendarPins));
  } catch (err) {
    console.warn("Failed to save calendar pins:", err);
  }
  updateHeaderJournalCount();
  renderAllMapPins();
  renderCalendar();
  renderSidebarPins();
}

function findMonthById(monthId) {
  for (const season of CONFIG.calendar.seasons) {
    const found = season.months.find((m) => m.id === monthId);
    if (found) return found;
  }
  return null;
}

function formatLinkedDateLabel(linkedDate) {
  if (!linkedDate || !linkedDate.year || !linkedDate.monthId || !linkedDate.day) return "";
  const monthObj = findMonthById(Number(linkedDate.monthId));
  const monthName = monthObj ? monthObj.name : `Month ${linkedDate.monthId}`;
  return `${monthName} ${linkedDate.day}, Year ${linkedDate.year} PS`;
}

// =========================================================
// VIEW SWITCHER & DEEP LINKS
// =========================================================
function switchView(viewName) {
  activeView = viewName;
  localStorage.setItem(STORAGE_KEYS.ACTIVE_VIEW, viewName);

  const mapsEl = document.getElementById("view-maps");
  const calEl = document.getElementById("view-calendar");
  const btnMaps = document.getElementById("tab-btn-maps");
  const btnCal = document.getElementById("tab-btn-calendar");

  if (viewName === "maps") {
    mapsEl.classList.remove("hidden");
    mapsEl.classList.add("flex");
    calEl.classList.add("hidden");
    calEl.classList.remove("flex");

    btnMaps.className = "px-3.5 py-1.5 rounded-md font-bold transition flex items-center gap-1.5 bg-amber-500 text-slate-950 shadow-sm cursor-pointer";
    btnCal.className = "px-3.5 py-1.5 rounded-md font-semibold transition flex items-center gap-1.5 text-slate-400 hover:text-slate-100 cursor-pointer";

    if (mapInstance) {
      setTimeout(() => mapInstance.invalidateSize(), 60);
    }
  } else {
    calEl.classList.remove("hidden");
    calEl.classList.add("flex");
    mapsEl.classList.add("hidden");
    mapsEl.classList.remove("flex");

    btnCal.className = "px-3.5 py-1.5 rounded-md font-bold transition flex items-center gap-1.5 bg-amber-500 text-slate-950 shadow-sm cursor-pointer";
    btnMaps.className = "px-3.5 py-1.5 rounded-md font-semibold transition flex items-center gap-1.5 text-slate-400 hover:text-slate-100 cursor-pointer";
  }

  updateHeaderJournalCount();
  renderSidebarPins();
}

function copyShareableLink() {
  try {
    const url = new URL(window.location.href.split("?")[0]);
    if (activeView === "calendar") {
      url.searchParams.set("view", "calendar");
      url.searchParams.set("year", String(selectedYear));
    } else {
      url.searchParams.set("view", "maps");
      url.searchParams.set("map", activeMapId);
    }

    navigator.clipboard.writeText(url.toString()).then(() => {
      const label = document.getElementById("copy-link-label");
      if (label) {
        label.innerText = "Copied!";
        setTimeout(() => {
          label.innerText = "Copy Link";
        }, 1500);
      }
    });
  } catch (err) {
    console.warn("Could not copy link:", err);
  }
}

// =========================================================
// MAP VIEWER & MANY-TO-MANY PIN MANAGEMENT
// =========================================================
function populateMapDropdowns() {
  const mapOptionsHtml = Object.values(CONFIG.maps)
    .map((m) => `<option value="${m.id}">${m.icon} ${m.name}</option>`)
    .join("");

  const mainDropdown = document.getElementById("map-select-dropdown");
  if (mainDropdown) {
    mainDropdown.innerHTML = mapOptionsHtml;
  }

  const calMapLinkDropdown = document.getElementById("cal-pin-map-link");
  if (calMapLinkDropdown) {
    calMapLinkDropdown.innerHTML = `<option value="">Select Map...</option>` + mapOptionsHtml;
  }
}

function populateDateDropdowns() {
  const monthSelect = document.getElementById("pin-date-month");
  if (monthSelect) {
    const allMonths = [];
    CONFIG.calendar.seasons.forEach((s) => {
      s.months.forEach((m) => allMonths.push(m));
    });
    monthSelect.innerHTML = allMonths
      .map((m) => `<option value="${m.id}">${m.id}. ${m.name}</option>`)
      .join("");
  }

  const daySelect = document.getElementById("pin-date-day");
  if (daySelect) {
    const days = [];
    for (let d = 1; d <= 20; d++) {
      days.push(`<option value="${d}">${d}</option>`);
    }
    daySelect.innerHTML = days.join("");
  }
}

function renderMapPinDraftDateChips() {
  const container = document.getElementById("pin-linked-dates-chips");
  if (!container) return;

  if (draftMapPinDates.length === 0) {
    container.innerHTML = `<span class="text-xs text-slate-500 italic">No dates linked yet.</span>`;
    return;
  }

  container.innerHTML = draftMapPinDates
    .map((d, idx) => {
      const label = formatLinkedDateLabel(d);
      return `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-950/80 text-sky-200 border border-sky-700/60 text-xs font-medium">
          <span>📅 ${escapeHtml(label)}</span>
          <button
            type="button"
            onclick="removeDateFromMapPinDraft(${idx})"
            class="text-sky-400 hover:text-rose-400 font-bold cursor-pointer"
            title="Remove linked date"
          >
            ✕
          </button>
        </span>
      `;
    })
    .join("");
}

function addDateToMapPinDraft() {
  const year = Math.max(1, parseInt(document.getElementById("pin-date-year").value, 10) || 299);
  const monthId = parseInt(document.getElementById("pin-date-month").value, 10) || 1;
  const day = parseInt(document.getElementById("pin-date-day").value, 10) || 1;

  const alreadyExists = draftMapPinDates.some(
    (d) => d.year === year && d.monthId === monthId && d.day === day
  );
  if (!alreadyExists) {
    draftMapPinDates.push({ year, monthId, day });
    draftMapPinDates.sort((a, b) => a.year - b.year || a.monthId - b.monthId || a.day - b.day);
  }
  renderMapPinDraftDateChips();
}

function removeDateFromMapPinDraft(index) {
  draftMapPinDates.splice(index, 1);
  renderMapPinDraftDateChips();
}

function renderCategoryFilterPills() {
  const container = document.getElementById("map-category-pills");
  if (!container) return;

  const pillsHtml = Object.entries(PIN_CATEGORIES)
    .map(([key, cat]) => {
      const isActive = visibleCategories.has(key);
      return `
        <button
          type="button"
          onclick="toggleCategoryFilter('${key}')"
          class="px-2.5 py-1 rounded-md text-xs font-semibold border transition flex items-center gap-1 shrink-0 cursor-pointer ${
            isActive
              ? "bg-slate-800 text-slate-100 border-slate-600 shadow-sm"
              : "bg-slate-950/60 text-slate-500 border-slate-800/80 opacity-60 hover:opacity-90"
          }"
          title="Toggle ${cat.label} pins"
        >
          <span>${cat.icon}</span>
          <span class="hidden lg:inline">${cat.label}</span>
        </button>
      `;
    })
    .join("");

  container.innerHTML = pillsHtml;
}

function toggleCategoryFilter(catKey) {
  if (visibleCategories.has(catKey)) {
    visibleCategories.delete(catKey);
  } else {
    visibleCategories.add(catKey);
  }
  renderCategoryFilterPills();
  renderAllMapPins();
}

function switchMap(newMapId) {
  if (!CONFIG.maps[newMapId]) return;
  activeMapId = newMapId;
  localStorage.setItem(STORAGE_KEYS.ACTIVE_MAP, newMapId);
  if (isDropMode) togglePinDropMode();
  setupMapViewer();
}

function setupMapViewer() {
  const mapCfg = CONFIG.maps[activeMapId] || Object.values(CONFIG.maps)[0];
  if (!mapCfg) return;

  const dropdown = document.getElementById("map-select-dropdown");
  if (dropdown) dropdown.value = mapCfg.id;

  const badge = document.getElementById("header-map-badge");
  if (badge) badge.innerText = mapCfg.type;

  const container = document.getElementById("map-container");
  const img = new Image();
  img.src = mapCfg.file;

  img.onload = function () {
    const w = img.naturalWidth || 2048;
    const h = img.naturalHeight || 1536;
    const bounds = [[0, 0], [h, w]];

    if (!mapInstance) {
      mapInstance = L.map("map-container", {
        crs: L.CRS.Simple,
        minZoom: -3,
        maxZoom: 2,
        zoomSnap: 0.1,
        zoomDelta: 0.25,
        wheelPxPerZoomLevel: 120,
        attributionControl: false
      });
      mapInstance.on("click", onMapClick);
    } else if (imageOverlay) {
      mapInstance.removeLayer(imageOverlay);
    }

    imageOverlay = L.imageOverlay(mapCfg.file, bounds).addTo(mapInstance);

    const paddedBounds = [[-h * 0.25, -w * 0.25], [h * 1.25, w * 1.25]];
    mapInstance.setMaxBounds(paddedBounds);
    mapInstance.fitBounds(bounds, { animate: false, padding: [20, 20] });
    mapInstance.panTo([h / 2, w / 2], { animate: false });

    renderAllMapPins();

    if (pendingFocusPinId && leafletMarkers[pendingFocusPinId]) {
      const targetMarker = leafletMarkers[pendingFocusPinId];
      const latLng = targetMarker.getLatLng();
      mapInstance.setView(latLng, 0.5, { animate: true });
      targetMarker.openPopup();
      pendingFocusPinId = null;
    }

    if (pendingEditMapPinId) {
      const idToEdit = pendingEditMapPinId;
      pendingEditMapPinId = null;
      openEditPinModal(idToEdit);
    }

    if (pendingMapPinDraft && !isDropMode) {
      togglePinDropMode();
    }
  };

  img.onerror = function () {
    if (mapInstance) {
      mapInstance.remove();
      mapInstance = null;
      imageOverlay = null;
    }
    container.innerHTML = `
      <div class="h-full w-full flex flex-col items-center justify-center p-6 text-center text-slate-400">
        <div class="text-4xl mb-3">🗺️</div>
        <h2 class="text-lg font-serif-title text-amber-400 font-bold mb-1">${mapCfg.name} Image Not Uploaded Yet</h2>
        <p class="text-sm text-slate-300 max-w-md">
          Upload <code class="text-amber-300 font-mono-math">${mapCfg.file}</code> to your GitHub repository to view this map.
        </p>
      </div>
    `;
    updateHeaderJournalCount();
    renderSidebarPins();
  };
}

function zoomToNative() {
  if (mapInstance && imageOverlay) {
    const center = imageOverlay.getBounds().getCenter();
    mapInstance.setView(center, 0, { animate: true });
  }
}

function togglePinDropMode() {
  if (!mapInstance) return;
  isDropMode = !isDropMode;

  const btn = document.getElementById("btn-drop-mode");
  const text = document.getElementById("drop-mode-text");
  const icon = document.getElementById("drop-mode-icon");

  if (isDropMode) {
    btn.className = "px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold transition flex items-center gap-1.5 shadow animate-pulse cursor-pointer";
    text.innerText = pendingMapPinDraft ? `Click Map for "${pendingMapPinDraft.title}"` : "Click Map to Place Pin";
    icon.innerText = "🎯";
    mapInstance.getContainer().style.cursor = "crosshair";
  } else {
    btn.className = "px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition flex items-center gap-1.5 shadow cursor-pointer";
    text.innerText = "+ Drop Pin";
    icon.innerText = "📍";
    mapInstance.getContainer().style.cursor = "";
    pendingMapPinDraft = null;
  }
}

function onMapClick(e) {
  if (!isDropMode) return;
  pendingCoords = [Math.round(e.latlng.lat * 10) / 10, Math.round(e.latlng.lng * 10) / 10];
  const draftToApply = pendingMapPinDraft;
  togglePinDropMode();
  openCreatePinModal(draftToApply);
}

function openCreatePinModal(prefillDraft = null) {
  editingPinId = null;
  const mapCfg = CONFIG.maps[activeMapId];
  document.getElementById("modal-title").innerHTML = `<span>📍</span> Place Pin on ${mapCfg.name}`;
  document.getElementById("modal-map-indicator").innerText = `Map: ${mapCfg.name} (${mapCfg.type})`;

  document.getElementById("pin-title-input").value = prefillDraft?.title || "";
  document.getElementById("pin-category-select").value = normalizeCategory(prefillDraft?.category || "Location");
  document.getElementById("pin-notes-input").value = prefillDraft?.notes || "";

  document.getElementById("pin-date-year").value = prefillDraft?.linkedDate?.year || selectedYear;
  document.getElementById("pin-date-month").value = String(prefillDraft?.linkedDate?.monthId || 1);
  document.getElementById("pin-date-day").value = String(prefillDraft?.linkedDate?.day || 1);

  draftMapPinDates = prefillDraft?.linkedDate ? [{ ...prefillDraft.linkedDate }] : [];
  renderMapPinDraftDateChips();

  const modal = document.getElementById("pin-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
  setTimeout(() => document.getElementById("pin-title-input").focus(), 40);
}

function openEditPinModal(id) {
  const pin = personalMapPins.find((p) => p.id === id);
  if (!pin) return;

  editingPinId = id;
  pendingCoords = [pin.lat, pin.lng];
  const mapCfg = CONFIG.maps[pin.mapId] || CONFIG.maps[activeMapId];

  document.getElementById("modal-title").innerHTML = `<span>✏️</span> Edit Pin`;
  document.getElementById("modal-map-indicator").innerText = `Map: ${mapCfg.name}`;
  document.getElementById("pin-title-input").value = pin.title;
  document.getElementById("pin-category-select").value = normalizeCategory(pin.category);
  document.getElementById("pin-notes-input").value = pin.notes || "";

  document.getElementById("pin-date-year").value = selectedYear;
  document.getElementById("pin-date-month").value = "1";
  document.getElementById("pin-date-day").value = "1";

  draftMapPinDates = Array.isArray(pin.linkedDates) ? pin.linkedDates.map((d) => ({ ...d })) : [];
  renderMapPinDraftDateChips();

  const modal = document.getElementById("pin-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closePinModal() {
  const modal = document.getElementById("pin-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  pendingCoords = null;
  editingPinId = null;
  draftMapPinDates = [];
}

function submitPinModal() {
  const title = document.getElementById("pin-title-input").value.trim();
  const category = normalizeCategory(document.getElementById("pin-category-select").value);
  const notes = document.getElementById("pin-notes-input").value.trim();

  if (!title || !pendingCoords) return;

  const savedDates = draftMapPinDates.map((d) => ({ ...d }));

  if (editingPinId) {
    const idx = personalMapPins.findIndex((p) => p.id === editingPinId);
    if (idx !== -1) {
      personalMapPins[idx] = {
        ...personalMapPins[idx],
        title,
        category,
        notes,
        linkedDates: savedDates,
        updatedAt: Date.now()
      };
    }
  } else {
    personalMapPins.push({
      id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mapId: activeMapId,
      lat: pendingCoords[0],
      lng: pendingCoords[1],
      title,
      category,
      notes,
      linkedDates: savedDates,
      createdAt: Date.now()
    });
  }

  saveMapPinsToStorage();
  renderAllMapPins();
  closePinModal();
}

function deletePersonalMapPin(id) {
  if (!confirm("Delete this personal pin from your map?")) return;
  personalMapPins = personalMapPins.filter((p) => p.id !== id);
  saveMapPinsToStorage();
  renderAllMapPins();
}

function getPinsForMap(targetMapId) {
  const official = (CONFIG.officialMapPins || [])
    .filter((p) => p.mapId === targetMapId)
    .map((p) => ({ ...normalizeMapPinRecord(p), isOfficial: true }));

  const personal = personalMapPins
    .filter((p) => p.mapId === targetMapId)
    .map((p) => ({ ...normalizeMapPinRecord(p), isOfficial: false }));

  return [...official, ...personal];
}

function getAllCombinedMapPins() {
  const official = (CONFIG.officialMapPins || []).map((p) => ({
    ...normalizeMapPinRecord(p),
    isOfficial: true
  }));
  const personal = personalMapPins.map((p) => ({
    ...normalizeMapPinRecord(p),
    isOfficial: false
  }));
  return [...official, ...personal];
}

// Find all Calendar Pins that link to a specific Map Pin ID (Many-to-Many)
function getCalendarPinsLinkedToMapPin(mapPinId) {
  const results = [];
  Object.entries(personalCalendarPins).forEach(([dateKey, list]) => {
    const [yStr, mStr, dStr] = dateKey.split("-");
    const year = parseInt(yStr, 10);
    const monthId = parseInt(mStr, 10);
    const day = parseInt(dStr, 10);

    list.forEach((cp) => {
      const normalized = normalizeCalendarPinRecord(cp);
      const matchesPin = normalized.linkedMapPins.some((lk) => lk.pinId === mapPinId);
      if (matchesPin) {
        results.push({
          year,
          monthId,
          day,
          dateKey,
          label: formatLinkedDateLabel({ year, monthId, day }),
          pin: normalized
        });
      }
    });
  });
  results.sort((a, b) => a.year - b.year || a.monthId - b.monthId || a.day - b.day);
  return results;
}

function jumpFromMapToDate(year, monthId, day) {
  selectedYear = Number(year);
  focusedDateKey = makeDateKey(selectedYear, Number(monthId), Number(day));
  switchView("calendar");
  renderCalendar();

  setTimeout(() => {
    const targetCell = document.querySelector(`[data-date-key="${focusedDateKey}"]`);
    if (targetCell) {
      targetCell.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, 60);
}

function createPinMarkerIcon(categoryKey, isOfficial) {
  const cat = PIN_CATEGORIES[normalizeCategory(categoryKey)] || PIN_CATEGORIES.Note;
  const officialBadge = isOfficial
    ? `<span style="position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:9999px;background:#fbbf24;border:1.5px solid #090d16;" title="World Lore"></span>`
    : "";

  return L.divIcon({
    className: "custom-map-marker",
    html: `
      <div
        class="pin-pulse"
        style="
          position: relative;
          width: 34px;
          height: 34px;
          border-radius: 9999px;
          background-color: #141824;
          border: 2.5px solid ${cat.color};
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.85);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 16px;
          line-height: 1;
          cursor: pointer;
        "
      >
        <span>${cat.icon}</span>
        ${officialBadge}
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -19]
  });
}

function renderAllMapPins() {
  if (!mapInstance) return;

  Object.values(leafletMarkers).forEach((marker) => mapInstance.removeLayer(marker));
  leafletMarkers = {};

  const pins = getPinsForMap(activeMapId);

  pins.forEach((pin) => {
    const normCat = normalizeCategory(pin.category);
    if (!visibleCategories.has(normCat)) return;

    const cat = PIN_CATEGORIES[normCat] || PIN_CATEGORIES.Note;
    const icon = createPinMarkerIcon(normCat, pin.isOfficial);
    const marker = L.marker([pin.lat, pin.lng], {
      icon,
      draggable: !pin.isOfficial
    }).addTo(mapInstance);

    if (!pin.isOfficial) {
      marker.on("dragend", (event) => {
        const newLatLng = event.target.getLatLng();
        const idx = personalMapPins.findIndex((item) => item.id === pin.id);
        if (idx !== -1) {
          personalMapPins[idx].lat = Math.round(newLatLng.lat * 10) / 10;
          personalMapPins[idx].lng = Math.round(newLatLng.lng * 10) / 10;
          personalMapPins[idx].updatedAt = Date.now();
          saveMapPinsToStorage();
        }
      });
    }

    // 1. Direct Dates Attached to Map Pin (Many-to-Many)
    const directDates = Array.isArray(pin.linkedDates) ? pin.linkedDates : [];
    const directDatesHtml =
      directDates.length > 0
        ? `<div class="space-y-1">
            <div class="text-[10px] font-bold uppercase tracking-wider text-sky-400">Linked Dates</div>
            <div class="flex flex-wrap gap-1">
              ${directDates
                .map((d) => {
                  const lbl = formatLinkedDateLabel(d);
                  return `<button type="button" onclick="jumpFromMapToDate(${d.year}, ${d.monthId}, ${d.day})" class="text-left text-xs px-2 py-1 rounded bg-sky-950/80 hover:bg-sky-900 text-sky-200 border border-sky-700/60 font-medium transition cursor-pointer">📅 ${escapeHtml(lbl)} →</button>`;
                })
                .join("")}
            </div>
          </div>`
        : "";

    // 2. Calendar Events Linked to this Map Pin from the Calendar Tab
    const reverseLinkedEvents = getCalendarPinsLinkedToMapPin(pin.id);
    const reverseEventsHtml =
      reverseLinkedEvents.length > 0
        ? `<div class="space-y-1 pt-0.5">
            <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-400">Linked Calendar Events</div>
            ${reverseLinkedEvents
              .map(
                (ev) => `
                <button
                  type="button"
                  onclick="jumpFromMapToDate(${ev.year}, ${ev.monthId}, ${ev.day})"
                  class="w-full text-left text-xs px-2 py-1 rounded bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-200 border border-emerald-700/50 transition cursor-pointer flex items-center justify-between gap-1.5"
                >
                  <span class="truncate">📅 ${escapeHtml(ev.pin.title)}</span>
                  <span class="font-mono-math text-[11px] text-emerald-400 shrink-0">${escapeHtml(ev.label)} →</span>
                </button>
              `
              )
              .join("")}
          </div>`
        : "";

    const actionsHtml = pin.isOfficial
      ? `<span class="text-xs text-amber-400/90 font-semibold">World Lore</span>`
      : `
        <div class="flex items-center gap-3">
          <button type="button" onclick="openEditPinModal('${pin.id}')" class="text-amber-400 hover:underline font-semibold cursor-pointer">Edit</button>
          <button type="button" onclick="deletePersonalMapPin('${pin.id}')" class="text-rose-400 hover:underline font-semibold cursor-pointer">Delete</button>
        </div>
      `;

    const popupHtml = `
      <div class="p-2.5 flex flex-col gap-2.5 min-w-[260px] max-w-[330px] text-sm select-text">
        <div class="border-b border-slate-800 pb-2">
          <span class="text-[10px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
            pin.isOfficial
              ? "bg-amber-950 text-amber-300 border border-amber-700"
              : "bg-slate-800 text-slate-300 border border-slate-700"
          }">
            ${pin.isOfficial ? "👑 World Lore" : "📌 My Pin"}
          </span>
          <h4 class="font-bold text-base text-slate-100 font-serif-title mt-1.5 leading-snug">${escapeHtml(pin.title)}</h4>
          <span class="text-xs text-slate-400 font-medium">${cat.icon} ${cat.label}</span>
        </div>

        <p class="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto custom-scrollbar">${
          pin.notes ? escapeHtml(pin.notes) : '<span class="italic text-slate-500">No notes added.</span>'
        }</p>

        ${directDatesHtml}
        ${reverseEventsHtml}

        <div class="flex items-center justify-between pt-2 border-t border-slate-800 text-xs text-slate-400">
          <span>${pin.isOfficial ? "Locked" : "Drag pin to move"}</span>
          ${actionsHtml}
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml);
    leafletMarkers[pin.id] = marker;
  });

  updateHeaderJournalCount();
  renderSidebarPins();
}

// =========================================================
// DYNAMIC ASHTAPOR CALENDAR
// =========================================================
function changeCalendarYear(delta) {
  selectedYear = Math.max(1, selectedYear + delta);
  focusedDateKey = null;
  renderCalendar();
}

function jumpToCampaignStart() {
  const milestones = CONFIG.campaignMilestones || [];
  const target = milestones.find((m) => m.id === "campaign-3-start") || milestones[0];
  if (!target) return;

  selectedYear = target.year;
  focusedDateKey = null;
  renderCalendar();

  setTimeout(() => {
    const milestoneCell = document.querySelector(".cell.campaign-milestone-day");
    if (milestoneCell) {
      milestoneCell.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, 50);
}

function scrollToSeason(seasonDomId) {
  const el = document.getElementById(seasonDomId);
  if (el) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function makeDateKey(year, monthId, day) {
  return `${year}-${monthId}-${day}`;
}

function getMilestonesForDate(year, monthId, day) {
  return (CONFIG.campaignMilestones || []).filter(
    (m) => m.year === year && m.monthId === monthId && m.day === day
  );
}

function getMapPinsLinkedToDate(year, monthId, day) {
  return getAllCombinedMapPins().filter((p) =>
    Array.isArray(p.linkedDates) &&
    p.linkedDates.some(
      (d) =>
        Number(d.year) === Number(year) &&
        Number(d.monthId) === Number(monthId) &&
        Number(d.day) === Number(day)
    )
  );
}

function renderCalendar() {
  const mount = document.getElementById("calendar-mount");
  const yearDisplay = document.getElementById("calendar-year-display");
  const heroTitle = document.getElementById("calendar-hero-title");
  if (!mount) return;

  if (yearDisplay) yearDisplay.innerText = selectedYear;
  if (heroTitle) heroTitle.innerText = `Ashtapor — Year ${selectedYear} PS`;

  mount.innerHTML = "";
  const daysOfWeek = CONFIG.calendar.daysOfWeek;
  let cumulativeDay = 0;

  CONFIG.calendar.seasons.forEach((season, sIdx) => {
    const seasonSec = document.createElement("div");
    seasonSec.className = "season-container";
    seasonSec.id = `season-${sIdx}`;

    seasonSec.innerHTML = `
      <div class="season-heading">
        ${season.name}
        <span>${season.monthsRange} · ${season.theme}</span>
      </div>
    `;

    season.months.forEach((month) => {
      const card = document.createElement("div");
      card.className = "month-card";

      const startWeekday = cumulativeDay % 6;
      let gridHtml = daysOfWeek.map((dayName) => `<div class="col-header">${dayName}</div>`).join("");

      for (let i = 0; i < startWeekday; i++) {
        gridHtml += `<div class="cell empty"></div>`;
      }

      for (let day = 1; day <= 20; day++) {
        const weekdayIdx = (startWeekday + day - 1) % 6;
        const weekdayName = daysOfWeek[weekdayIdx];
        const dateKey = makeDateKey(selectedYear, month.id, day);

        const milestones = getMilestonesForDate(selectedYear, month.id, day);
        const hasMilestone = milestones.length > 0;
        const isFocused = focusedDateKey === dateKey;
        const recurringEvt = month.events[day];
        const yearSpecificEvts = (CONFIG.officialYearEvents && CONFIG.officialYearEvents[dateKey]) || [];
        const userPins = personalCalendarPins[dateKey] || [];
        const linkedMapPins = getMapPinsLinkedToDate(selectedYear, month.id, day);

        let badgeHtml = "";
        const tags = [];

        if (hasMilestone) {
          badgeHtml = `<span class="badge" title="${escapeHtml(milestones[0].label)}">${milestones[0].icon || "🚩"}</span>`;
          milestones.forEach((ms) => {
            tags.push(`<div class="event-tag event-holiday font-bold">${ms.icon || "🚩"} ${escapeHtml(ms.label)}</div>`);
          });
        } else if (recurringEvt && recurringEvt.icon) {
          badgeHtml = `<span class="badge">${recurringEvt.icon}</span>`;
        } else if (userPins.length > 0) {
          const firstCat = PIN_CATEGORIES[normalizeCategory(userPins[0].category)] || PIN_CATEGORIES.Note;
          badgeHtml = `<span class="badge" title="${userPins.length} pinned item(s)">${firstCat.icon}</span>`;
        } else if (linkedMapPins.length > 0) {
          badgeHtml = `<span class="badge" title="Linked map pin">🗺️</span>`;
        }

        if (recurringEvt) {
          tags.push(`<div class="event-tag event-${recurringEvt.type}">${escapeHtml(recurringEvt.label)}</div>`);
        } else if (weekdayIdx === 5) {
          tags.push(`<div class="event-tag event-sanctus">Sanctus Blessing</div>`);
        }

        yearSpecificEvts.forEach((yEvt) => {
          tags.push(`<div class="event-tag event-${yEvt.type || "holiday"}">${escapeHtml(yEvt.label)}</div>`);
        });

        userPins.forEach((uPin) => {
          const cat = PIN_CATEGORIES[normalizeCategory(uPin.category)] || PIN_CATEGORIES.Note;
          tags.push(`<div class="event-tag event-personal">${cat.icon} ${escapeHtml(uPin.title)}</div>`);
        });

        linkedMapPins.forEach((mPin) => {
          const cat = PIN_CATEGORIES[normalizeCategory(mPin.category)] || PIN_CATEGORIES.Note;
          tags.push(`<div class="event-tag event-map-linked">${cat.icon} ${escapeHtml(mPin.title)}</div>`);
        });

        const cellClasses = [
          "cell",
          hasMilestone ? "campaign-milestone-day" : "",
          isFocused ? "focused-calendar-day" : ""
        ]
          .filter(Boolean)
          .join(" ");

        gridHtml += `
          <div
            class="${cellClasses}"
            data-date-key="${dateKey}"
            onclick="openCalendarDayModal(${selectedYear}, ${month.id}, '${month.name}', '${weekdayName}', '${season.name}', ${day})"
            title="Click to inspect or drop a pin on ${month.name} ${day}, Year ${selectedYear} PS"
          >
            <div class="cell-top">
              <span class="day-num">${day}</span>
              ${badgeHtml}
            </div>
            <div class="cell-events-stack">
              ${tags.join("")}
            </div>
          </div>
        `;
      }

      const totalFilled = startWeekday + 20;
      const trailingEmpty = (6 - (totalFilled % 6)) % 6;
      for (let i = 0; i < trailingEmpty; i++) {
        gridHtml += `<div class="cell empty"></div>`;
      }

      card.innerHTML = `
        <div class="month-header">
          <div class="month-title">${month.id}. ${month.name} (${month.synonym})</div>
          <div class="month-meta">${month.importance} Cycle · 20 Days</div>
        </div>
        <div class="calendar-grid">${gridHtml}</div>
      `;

      seasonSec.appendChild(card);
      cumulativeDay += 20;
    });

    mount.appendChild(seasonSec);
  });
}

function populateCalendarMapPinOptions(selectedMapId, preselectedPinId = "") {
  const pinSelect = document.getElementById("cal-pin-target-pin");
  if (!pinSelect) return;

  if (!selectedMapId || !CONFIG.maps[selectedMapId]) {
    pinSelect.innerHTML = `<option value="">Entire Map</option>`;
    pinSelect.disabled = true;
    return;
  }

  const pinsOnMap = getPinsForMap(selectedMapId);
  pinSelect.disabled = false;
  pinSelect.innerHTML =
    `<option value="">Entire Map</option>` +
    pinsOnMap
      .map((p) => {
        const cat = PIN_CATEGORIES[normalizeCategory(p.category)] || PIN_CATEGORIES.Note;
        return `<option value="${p.id}">${cat.icon} ${escapeHtml(p.title)}</option>`;
      })
      .join("");

  if (preselectedPinId) {
    pinSelect.value = preselectedPinId;
  }
}

function formatMapPinLinkLabel(linkObj) {
  const mapCfg = CONFIG.maps[linkObj.mapId];
  const mapName = mapCfg ? mapCfg.name : linkObj.mapId;
  if (!linkObj.pinId) return mapName;

  const pinObj = getPinsForMap(linkObj.mapId).find((p) => p.id === linkObj.pinId);
  return pinObj ? `${mapName} → ${pinObj.title}` : mapName;
}

function renderCalendarDraftMapLinksChips() {
  const container = document.getElementById("cal-linked-map-pins-chips");
  if (!container) return;

  if (draftCalendarMapLinks.length === 0) {
    container.innerHTML = `<span class="text-xs text-slate-500 italic">No maps or pins linked yet.</span>`;
    return;
  }

  container.innerHTML = draftCalendarMapLinks
    .map((lk, idx) => {
      const label = formatMapPinLinkLabel(lk);
      return `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 border border-amber-500/40 text-xs font-medium">
          <span>🗺️ ${escapeHtml(label)}</span>
          <button
            type="button"
            onclick="removeMapPinFromCalendarDraft(${idx})"
            class="text-amber-400 hover:text-rose-400 font-bold cursor-pointer"
            title="Remove linked map pin"
          >
            ✕
          </button>
        </span>
      `;
    })
    .join("");
}

function addMapPinToCalendarDraft() {
  const mapId = document.getElementById("cal-pin-map-link").value;
  if (!mapId) return;
  const pinId = document.getElementById("cal-pin-target-pin").value || "";

  const alreadyExists = draftCalendarMapLinks.some(
    (lk) => lk.mapId === mapId && lk.pinId === pinId
  );
  if (!alreadyExists) {
    draftCalendarMapLinks.push({ mapId, pinId });
  }
  renderCalendarDraftMapLinksChips();
}

function removeMapPinFromCalendarDraft(index) {
  draftCalendarMapLinks.splice(index, 1);
  renderCalendarDraftMapLinksChips();
}

function resetCalendarPinForm() {
  editingCalendarPinId = null;
  draftCalendarMapLinks = [];
  document.getElementById("cal-form-heading").innerHTML = `<span>📍</span><span>Drop Pin on This Date</span>`;
  document.getElementById("cal-cancel-edit-btn").classList.add("hidden");
  document.getElementById("cal-submit-btn").innerText = "+ Save Pin";
  document.getElementById("cal-pin-title").value = "";
  document.getElementById("cal-pin-category").value = "Note";
  document.getElementById("cal-pin-map-link").value = "";
  populateCalendarMapPinOptions("");
  renderCalendarDraftMapLinksChips();
  document.getElementById("cal-pin-body").value = "";
}

function startEditCalendarPin(dateKey, pinId) {
  const list = personalCalendarPins[dateKey] || [];
  const rawTarget = list.find((p) => p.id === pinId);
  if (!rawTarget) return;

  const target = normalizeCalendarPinRecord(rawTarget);
  editingCalendarPinId = pinId;
  draftCalendarMapLinks = target.linkedMapPins.map((lk) => ({ ...lk }));

  document.getElementById("cal-form-heading").innerHTML = `<span>✏️</span><span>Edit Date Pin</span>`;
  document.getElementById("cal-cancel-edit-btn").classList.remove("hidden");
  document.getElementById("cal-submit-btn").innerText = "Save Changes";
  document.getElementById("cal-pin-title").value = target.title;
  document.getElementById("cal-pin-category").value = normalizeCategory(target.category);
  document.getElementById("cal-pin-map-link").value = "";
  populateCalendarMapPinOptions("");
  renderCalendarDraftMapLinksChips();
  document.getElementById("cal-pin-body").value = target.body || "";
  document.getElementById("cal-pin-title").focus();
}

function startPlaceMapPinFromCalendar() {
  if (!activeModalDate) return;
  const title = document.getElementById("cal-pin-title").value.trim() || "New Landmark";
  const category = normalizeCategory(document.getElementById("cal-pin-category").value);
  const chosenMapId =
    document.getElementById("cal-pin-map-link").value ||
    draftCalendarMapLinks[0]?.mapId ||
    activeMapId ||
    "durin";
  const notes = document.getElementById("cal-pin-body").value.trim();

  pendingMapPinDraft = {
    title,
    category,
    notes,
    linkedDate: {
      year: activeModalDate.year,
      monthId: activeModalDate.monthId,
      day: activeModalDate.day
    }
  };

  closeCalendarDayModal();

  if (chosenMapId !== activeMapId) {
    switchMap(chosenMapId);
    switchView("maps");
  } else {
    switchView("maps");
    if (!isDropMode) {
      togglePinDropMode();
    }
  }
}

function openCalendarDayModal(year, monthId, monthName, weekdayName, seasonName, day) {
  activeModalDate = { year, monthId, monthName, weekdayName, seasonName, day };

  document.getElementById("cal-modal-date-title").innerText = `${monthName} ${day}, Year ${year} PS`;
  document.getElementById("cal-modal-date-subtitle").innerText = `${weekdayName} · ${seasonName}`;
  resetCalendarPinForm();

  renderCalendarDayModalBody();

  const modal = document.getElementById("calendar-day-modal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}

function closeCalendarDayModal() {
  const modal = document.getElementById("calendar-day-modal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
  activeModalDate = null;
  editingCalendarPinId = null;
  draftCalendarMapLinks = [];
}

function jumpFromCalendarToMap(mapId, targetPinId = "", openEditAfter = false) {
  if (!mapId || !CONFIG.maps[mapId]) return;
  closeCalendarDayModal();
  pendingFocusPinId = targetPinId || null;
  pendingEditMapPinId = openEditAfter && targetPinId ? targetPinId : null;

  if (mapId === activeMapId && mapInstance) {
    switchView("maps");
    if (pendingFocusPinId && leafletMarkers[pendingFocusPinId]) {
      const m = leafletMarkers[pendingFocusPinId];
      mapInstance.setView(m.getLatLng(), 0.5, { animate: true });
      m.openPopup();
      pendingFocusPinId = null;
    }
    if (pendingEditMapPinId) {
      const id = pendingEditMapPinId;
      pendingEditMapPinId = null;
      openEditPinModal(id);
    }
  } else {
    switchMap(mapId);
    switchView("maps");
  }
}

function renderCalendarDayModalBody() {
  if (!activeModalDate) return;
  const { year, monthId, weekdayName, day } = activeModalDate;
  const dateKey = makeDateKey(year, monthId, day);
  const monthObj = findMonthById(monthId);

  // 1. Official Events & Milestones
  const officialList = document.getElementById("cal-modal-official-list");
  const officialItems = [];

  const milestones = getMilestonesForDate(year, monthId, day);
  milestones.forEach((ms) => {
    officialItems.push(`
      <div class="p-2.5 rounded-lg bg-amber-950/50 border border-amber-500/50 text-amber-200 flex items-center gap-2 text-sm">
        <span>${ms.icon || "🚩"}</span>
        <span class="font-bold">${escapeHtml(ms.label)}</span>
      </div>
    `);
  });

  const recurringEvt = monthObj?.events?.[day];
  if (recurringEvt) {
    officialItems.push(`
      <div class="p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 flex items-center gap-2 text-sm">
        <span>${recurringEvt.icon || "✨"}</span>
        <span class="font-semibold">${escapeHtml(recurringEvt.label)}</span>
      </div>
    `);
  }

  if (weekdayName === "Sanctus") {
    officialItems.push(`
      <div class="p-2.5 rounded-lg bg-blue-950/30 border border-blue-800/50 text-blue-300 flex items-center gap-2 text-sm">
        <span>🕊️</span>
        <span>Sanctus Blessing (6th Day of the Week)</span>
      </div>
    `);
  }

  const yearSpecific = (CONFIG.officialYearEvents && CONFIG.officialYearEvents[dateKey]) || [];
  yearSpecific.forEach((evt) => {
    officialItems.push(`
      <div class="p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 flex items-center gap-2 text-sm">
        <span>${evt.icon || "📜"}</span>
        <span class="font-semibold">${escapeHtml(evt.label)}</span>
      </div>
    `);
  });

  officialList.innerHTML =
    officialItems.length > 0
      ? officialItems.join("")
      : `<div class="text-slate-500 italic text-xs">No scheduled holidays or celestial events on this date.</div>`;

  // 2. Personal Calendar Pins + Map Pins linked to this date
  const personalList = document.getElementById("cal-modal-personal-list");
  const calPins = (personalCalendarPins[dateKey] || []).map(normalizeCalendarPinRecord);
  const linkedMapPins = getMapPinsLinkedToDate(year, monthId, day);

  if (calPins.length === 0 && linkedMapPins.length === 0) {
    personalList.innerHTML = `<div class="text-slate-500 italic text-xs">No personal pins dropped on this date yet.</div>`;
    return;
  }

  const htmlBlocks = [];

  calPins.forEach((p) => {
    const cat = PIN_CATEGORIES[normalizeCategory(p.category)] || PIN_CATEGORIES.Note;
    const linksHtml =
      p.linkedMapPins.length > 0
        ? `<div class="flex flex-wrap gap-1.5 pt-1">
            ${p.linkedMapPins
              .map((lk) => {
                const lbl = formatMapPinLinkLabel(lk);
                return `<button type="button" onclick="jumpFromCalendarToMap('${lk.mapId}', '${lk.pinId || ""}')" class="text-xs px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold transition cursor-pointer">🗺️ ${escapeHtml(lbl)} →</button>`;
              })
              .join("")}
          </div>`
        : "";

    htmlBlocks.push(`
      <div class="p-3 rounded-xl bg-emerald-950/25 border border-emerald-700/40 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 font-bold">
              ${cat.icon} ${cat.label}
            </span>
            <span class="font-bold text-base text-slate-100">${escapeHtml(p.title)}</span>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onclick="startEditCalendarPin('${dateKey}', '${p.id}')"
              class="text-xs text-amber-400 hover:underline font-semibold cursor-pointer"
            >
              Edit
            </button>
            <button
              type="button"
              onclick="deleteCalendarDayPin('${dateKey}', '${p.id}')"
              class="text-slate-400 hover:text-rose-400 text-sm px-1 cursor-pointer"
              title="Delete pin"
            >
              ✕
            </button>
          </div>
        </div>
        ${p.body ? `<p class="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed select-text">${escapeHtml(p.body)}</p>` : ""}
        ${linksHtml}
      </div>
    `);
  });

  linkedMapPins.forEach((mp) => {
    const cat = PIN_CATEGORIES[normalizeCategory(mp.category)] || PIN_CATEGORIES.Note;
    const mapCfg = CONFIG.maps[mp.mapId];
    const mapName = mapCfg ? mapCfg.name : mp.mapId;
    const editMapPinBtn = !mp.isOfficial
      ? `<button type="button" onclick="jumpFromCalendarToMap('${mp.mapId}', '${mp.id}', true)" class="text-xs text-amber-400 hover:underline font-semibold cursor-pointer">Edit Map Pin</button>`
      : "";

    htmlBlocks.push(`
      <div class="p-3 rounded-xl bg-amber-950/25 border border-amber-700/40 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs px-2 py-0.5 rounded bg-amber-900/60 text-amber-300 font-bold">
              ${cat.icon} ${cat.label}
            </span>
            <span class="font-bold text-base text-slate-100">${escapeHtml(mp.title)}</span>
          </div>
          <div class="flex items-center gap-2.5 shrink-0">
            ${editMapPinBtn}
            <span class="text-xs text-amber-400/80 font-mono-math">Map Pin</span>
          </div>
        </div>
        ${mp.notes ? `<p class="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed select-text">${escapeHtml(mp.notes)}</p>` : ""}
        <div>
          <button
            type="button"
            onclick="jumpFromCalendarToMap('${mp.mapId}', '${mp.id}')"
            class="text-xs px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold transition cursor-pointer"
          >
            🗺️ Open on ${escapeHtml(mapName)} →
          </button>
        </div>
      </div>
    `);
  });

  personalList.innerHTML = htmlBlocks.join("");
}

function submitCalendarDayPin() {
  if (!activeModalDate) return;
  const title = document.getElementById("cal-pin-title").value.trim();
  const category = normalizeCategory(document.getElementById("cal-pin-category").value);
  const body = document.getElementById("cal-pin-body").value.trim();

  if (!title) return;

  // If user selected a map in the dropdown and forgot to click "+ Link Pin", include it automatically
  const pendingDropdownMap = document.getElementById("cal-pin-map-link").value;
  const pendingDropdownPin = document.getElementById("cal-pin-target-pin").value || "";
  const finalLinks = draftCalendarMapLinks.map((lk) => ({ ...lk }));
  if (
    pendingDropdownMap &&
    !finalLinks.some((lk) => lk.mapId === pendingDropdownMap && lk.pinId === pendingDropdownPin)
  ) {
    finalLinks.push({ mapId: pendingDropdownMap, pinId: pendingDropdownPin });
  }

  const dateKey = makeDateKey(activeModalDate.year, activeModalDate.monthId, activeModalDate.day);
  if (!personalCalendarPins[dateKey]) {
    personalCalendarPins[dateKey] = [];
  }

  if (editingCalendarPinId) {
    const idx = personalCalendarPins[dateKey].findIndex((p) => p.id === editingCalendarPinId);
    if (idx !== -1) {
      personalCalendarPins[dateKey][idx] = {
        ...personalCalendarPins[dateKey][idx],
        title,
        category,
        linkedMapPins: finalLinks,
        body,
        updatedAt: Date.now()
      };
    }
  } else {
    personalCalendarPins[dateKey].push({
      id: `cal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      category,
      linkedMapPins: finalLinks,
      body,
      createdAt: Date.now()
    });
  }

  resetCalendarPinForm();
  saveCalendarPinsToStorage();
  renderCalendarDayModalBody();
}

function deleteCalendarDayPin(dateKey, pinId) {
  if (!personalCalendarPins[dateKey]) return;
  personalCalendarPins[dateKey] = personalCalendarPins[dateKey].filter((p) => p.id !== pinId);
  if (personalCalendarPins[dateKey].length === 0) {
    delete personalCalendarPins[dateKey];
  }
  if (editingCalendarPinId === pinId) {
    resetCalendarPinForm();
  }
  saveCalendarPinsToStorage();
  renderCalendarDayModalBody();
}

// =========================================================
// UNIFIED DOCKABLE CAMPAIGN JOURNAL (OVERLAY OR PINNED SIDE)
// =========================================================
function applyJournalLayoutClasses() {
  const sb = document.getElementById("pin-sidebar");
  const dockBtn = document.getElementById("btn-dock-journal");
  const dockLabel = document.getElementById("dock-journal-label");
  if (!sb) return;

  if (!isJournalOpen) {
    sb.classList.add("translate-x-full", "absolute");
    sb.classList.remove("relative", "translate-x-0");
  } else if (isJournalDocked && window.innerWidth >= 1024) {
    sb.classList.remove("translate-x-full", "absolute");
    sb.classList.add("relative", "translate-x-0");
  } else {
    sb.classList.remove("translate-x-full", "relative");
    sb.classList.add("absolute", "translate-x-0");
  }

  if (dockBtn && dockLabel) {
    if (isJournalDocked) {
      dockBtn.className = "hidden lg:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 border border-amber-400 text-xs font-bold transition cursor-pointer";
      dockLabel.innerText = "Unpin";
    } else {
      dockBtn.className = "hidden lg:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-xs font-semibold transition cursor-pointer";
      dockLabel.innerText = "Pin Side";
    }
  }

  if (mapInstance && activeView === "maps") {
    setTimeout(() => mapInstance.invalidateSize(), 220);
  }
}

function toggleSidebar() {
  isJournalOpen = !isJournalOpen;
  if (!isJournalOpen && isJournalDocked) {
    isJournalDocked = false;
    localStorage.setItem(STORAGE_KEYS.JOURNAL_DOCKED, "false");
  }
  applyJournalLayoutClasses();
  if (isJournalOpen) {
    renderSidebarPins();
  }
}

function toggleJournalDock() {
  isJournalDocked = !isJournalDocked;
  if (isJournalDocked) {
    isJournalOpen = true;
  }
  localStorage.setItem(STORAGE_KEYS.JOURNAL_DOCKED, String(isJournalDocked));
  applyJournalLayoutClasses();
  renderSidebarPins();
}

function setJournalSourceFilter(source) {
  journalSourceFilter = source;
  ["all", "maps", "calendar"].forEach((key) => {
    const btn = document.getElementById(`journal-source-${key}`);
    if (!btn) return;
    if (key === source) {
      btn.className = "flex-1 py-1.5 rounded-md font-bold bg-amber-500 text-slate-950 transition cursor-pointer";
    } else {
      btn.className = "flex-1 py-1.5 rounded-md font-semibold text-slate-400 hover:text-slate-200 transition cursor-pointer";
    }
  });

  const mapScopeRow = document.getElementById("sidebar-map-scope-row");
  if (mapScopeRow) {
    if (source === "calendar") {
      mapScopeRow.classList.add("hidden");
    } else {
      mapScopeRow.classList.remove("hidden");
    }
  }

  renderSidebarPins();
}

function setJournalSortMode(mode) {
  journalSortMode = mode;
  renderSidebarPins();
}

function setSidebarMapScope(scope) {
  sidebarMapScope = scope;
  const btnCur = document.getElementById("sidebar-btn-current-map");
  const btnAll = document.getElementById("sidebar-btn-all-maps");

  if (scope === "current") {
    btnCur.className = "flex-1 py-1.5 rounded-md font-bold bg-slate-800 text-amber-300 transition cursor-pointer";
    btnAll.className = "flex-1 py-1.5 rounded-md font-semibold text-slate-400 hover:text-slate-200 transition cursor-pointer";
  } else {
    btnAll.className = "flex-1 py-1.5 rounded-md font-bold bg-slate-800 text-amber-300 transition cursor-pointer";
    btnCur.className = "flex-1 py-1.5 rounded-md font-semibold text-slate-400 hover:text-slate-200 transition cursor-pointer";
  }

  renderSidebarPins();
}

function getAllCalendarJournalItems() {
  const items = [];
  Object.entries(personalCalendarPins).forEach(([dateKey, pinList]) => {
    const [yStr, mStr, dStr] = dateKey.split("-");
    const year = parseInt(yStr, 10);
    const monthId = parseInt(mStr, 10);
    const day = parseInt(dStr, 10);
    const monthObj = findMonthById(monthId);
    const monthName = monthObj ? monthObj.name : `Month ${monthId}`;

    pinList.forEach((rawPin) => {
      const p = normalizeCalendarPinRecord(rawPin);
      items.push({
        source: "calendar",
        id: p.id,
        title: p.title,
        category: normalizeCategory(p.category),
        notes: p.body || "",
        isOfficial: false,
        year,
        monthId,
        monthName,
        day,
        dateKey,
        dateLabel: `${monthName} ${day}, Year ${year} PS`,
        sortDateValue: year * 10000 + monthId * 100 + day,
        linkedMapPins: p.linkedMapPins
      });
    });
  });
  return items;
}

function updateHeaderJournalCount() {
  const totalMapCount = getAllCombinedMapPins().length;
  const totalCalCount = getAllCalendarJournalItems().length;
  const combinedTotal = totalMapCount + totalCalCount;

  const headerBadge = document.getElementById("header-pin-count");
  if (headerBadge) headerBadge.innerText = combinedTotal;

  const allTabCount = document.getElementById("journal-count-all");
  const mapsTabCount = document.getElementById("journal-count-maps");
  const calTabCount = document.getElementById("journal-count-calendar");
  if (allTabCount) allTabCount.innerText = combinedTotal;
  if (mapsTabCount) mapsTabCount.innerText = totalMapCount;
  if (calTabCount) calTabCount.innerText = totalCalCount;
}

function renderSidebarPins() {
  const container = document.getElementById("sidebar-pins-list");
  if (!container) return;

  updateHeaderJournalCount();

  const query = (document.getElementById("sidebar-search-input")?.value || "").toLowerCase();
  const scopeFilter = document.getElementById("sidebar-scope-filter")?.value || "all";

  // 1. Gather Map Items
  const rawMapPins =
    journalSourceFilter === "calendar"
      ? []
      : sidebarMapScope === "all"
      ? getAllCombinedMapPins()
      : getPinsForMap(activeMapId);

  const mapItems = rawMapPins.map((p) => {
    const mapCfg = CONFIG.maps[p.mapId];
    const dates = Array.isArray(p.linkedDates) ? p.linkedDates : [];
    const sortedDates = [...dates].sort((a, b) => a.year - b.year || a.monthId - b.monthId || a.day - b.day);
    const earliest = sortedDates[0];
    const sortDateValue = earliest
      ? Number(earliest.year) * 10000 + Number(earliest.monthId) * 100 + Number(earliest.day)
      : Number.MAX_SAFE_INTEGER;

    return {
      source: "map",
      id: p.id,
      title: p.title,
      category: normalizeCategory(p.category),
      notes: p.notes || "",
      isOfficial: Boolean(p.isOfficial),
      mapId: p.mapId,
      mapName: mapCfg ? mapCfg.name : p.mapId,
      lat: p.lat,
      lng: p.lng,
      linkedDates: sortedDates,
      dateLabels: sortedDates.map(formatLinkedDateLabel),
      sortDateValue
    };
  });

  // 2. Gather Calendar Items
  const calItems = journalSourceFilter === "maps" ? [] : getAllCalendarJournalItems();

  // 3. Combine & Filter
  let combined = [...mapItems, ...calItems].filter((item) => {
    if (scopeFilter === "official" && !item.isOfficial) return false;
    if (scopeFilter === "personal" && item.isOfficial) return false;

    if (!query) return true;
    const extraDates = item.dateLabels ? item.dateLabels.join(" ") : item.dateLabel || "";
    const extraMaps = item.linkedMapPins
      ? item.linkedMapPins.map(formatMapPinLinkLabel).join(" ")
      : item.mapName || "";
    const haystack = [item.title, item.notes, item.category, extraMaps, extraDates]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });

  // 4. Apply Multi-Mode Sort
  if (journalSortMode === "name") {
    combined.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  } else if (journalSortMode === "type") {
    combined.sort(
      (a, b) =>
        a.category.localeCompare(b.category, undefined, { sensitivity: "base" }) ||
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
    );
  } else if (journalSortMode === "date") {
    combined.sort(
      (a, b) =>
        a.sortDateValue - b.sortDateValue ||
        a.title.localeCompare(b.title, undefined, { sensitivity: "base" })
    );
  } else {
    combined.sort((a, b) => {
      if (a.source !== b.source) return a.source === "map" ? -1 : 1;
      if (a.source === "calendar" && b.source === "calendar") {
        return a.sortDateValue - b.sortDateValue;
      }
      return 0;
    });
  }

  if (combined.length === 0) {
    container.innerHTML = `<div class="text-slate-500 italic text-center py-10 text-sm">No matching entries in your Campaign Journal.</div>`;
    return;
  }

  container.innerHTML = "";
  combined.forEach((item) => {
    const cat = PIN_CATEGORIES[item.category] || PIN_CATEGORIES.Note;
    const card = document.createElement("div");
    card.className = "bg-slate-900/90 p-3.5 rounded-xl border border-slate-800 hover:border-slate-700 flex flex-col gap-2 transition cursor-pointer";

    if (item.source === "map") {
      const dateBadges =
        item.dateLabels.length > 0
          ? `<div class="flex flex-wrap gap-1">${item.dateLabels
              .map(
                (lbl) =>
                  `<span class="text-xs px-2 py-0.5 rounded bg-sky-950/70 text-sky-300 border border-sky-800/60 font-mono-math">📅 ${escapeHtml(lbl)}</span>`
              )
              .join("")}</div>`
          : "";

      card.innerHTML = `
        <div class="flex items-start justify-between gap-1.5">
          <div class="flex items-center gap-2 min-w-0">
            <span class="text-lg shrink-0">${cat.icon}</span>
            <div class="min-w-0">
              <h4 class="font-bold text-sm text-slate-100 font-serif-title truncate">${escapeHtml(item.title)}</h4>
              <span class="text-xs text-slate-400 block truncate">
                ${cat.label} · 🗺️ ${escapeHtml(item.mapName)} · ${item.isOfficial ? "👑 World Lore" : "📌 My Pin"}
              </span>
            </div>
          </div>
          ${
            item.isOfficial
              ? ""
              : `<button type="button" onclick="event.stopPropagation(); deletePersonalMapPin('${item.id}')" class="text-slate-500 hover:text-rose-400 text-sm px-1 shrink-0 cursor-pointer">✕</button>`
          }
        </div>
        ${item.notes ? `<p class="text-sm text-slate-300 line-clamp-3 leading-relaxed">${escapeHtml(item.notes)}</p>` : ""}
        ${dateBadges}
        <div class="flex items-center justify-end text-xs text-amber-400 font-semibold pt-1.5 border-t border-slate-800/60">
          <span>Open on Map →</span>
        </div>
      `;

      card.onclick = () => {
        if (item.mapId !== activeMapId) {
          pendingFocusPinId = item.id;
          switchMap(item.mapId);
          switchView("maps");
        } else {
          switchView("maps");
          if (mapInstance) {
            mapInstance.setView([item.lat, item.lng], 0.5, { animate: true });
            if (leafletMarkers[item.id]) leafletMarkers[item.id].openPopup();
          }
        }
        if (!isJournalDocked && window.innerWidth < 1024) toggleSidebar();
      };
    } else {
      const mapBadges =
        item.linkedMapPins.length > 0
          ? `<div class="flex flex-wrap gap-1">${item.linkedMapPins
              .map(
                (lk) =>
                  `<span class="text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">🗺️ ${escapeHtml(formatMapPinLinkLabel(lk))}</span>`
              )
              .join("")}</div>`
          : "";

      card.innerHTML = `
        <div class="flex items-center justify-between gap-1.5">
          <span class="text-xs font-mono-math text-amber-400 font-bold">
            📅 ${escapeHtml(item.dateLabel)}
          </span>
          <span class="text-xs px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
            ${cat.icon} ${cat.label}
          </span>
        </div>
        <h4 class="font-bold text-sm text-slate-100">${escapeHtml(item.title)}</h4>
        ${item.notes ? `<p class="text-sm text-slate-300 line-clamp-3 leading-relaxed">${escapeHtml(item.notes)}</p>` : ""}
        ${mapBadges}
        <div class="flex items-center justify-end text-xs text-emerald-300 font-semibold pt-1.5 border-t border-slate-800/60">
          <span>Jump to Date →</span>
        </div>
      `;

      card.onclick = () => {
        selectedYear = item.year;
        focusedDateKey = item.dateKey;
        switchView("calendar");
        renderCalendar();
        setTimeout(() => {
          const targetCell = document.querySelector(`[data-date-key="${item.dateKey}"]`);
          if (targetCell) targetCell.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
        if (!isJournalDocked && window.innerWidth < 1024) toggleSidebar();
      };
    }

    container.appendChild(card);
  });
}

// =========================================================
// UNIFIED JSON EXPORT & IMPORT (MAPS + CALENDAR)
// =========================================================
function exportAtlasBackup() {
  const payload = {
    app: "Ashtapor World Atlas",
    version: 2,
    exportedAt: new Date().toISOString(),
    mapPins: personalMapPins,
    calendarNotes: personalCalendarPins
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(payload, null, 2));
  const link = document.createElement("a");
  link.setAttribute("href", dataStr);
  link.setAttribute("download", `ashtapor-world-atlas-backup-${new Date().toISOString().slice(0, 10)}.json`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function importAtlasBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Invalid JSON structure");
      }

      if (Array.isArray(parsed.mapPins)) {
        const existingIds = new Set(personalMapPins.map((p) => p.id));
        parsed.mapPins.forEach((pin) => {
          if (pin && pin.id && !existingIds.has(pin.id)) {
            personalMapPins.push(normalizeMapPinRecord(pin));
          }
        });
      }

      if (parsed.calendarNotes && typeof parsed.calendarNotes === "object") {
        Object.entries(parsed.calendarNotes).forEach(([dateKey, pinList]) => {
          if (!Array.isArray(pinList)) return;
          if (!personalCalendarPins[dateKey]) personalCalendarPins[dateKey] = [];
          const existingPinIds = new Set(personalCalendarPins[dateKey].map((p) => p.id));
          pinList.forEach((p) => {
            if (p && p.id && !existingPinIds.has(p.id)) {
              personalCalendarPins[dateKey].push(normalizeCalendarPinRecord(p));
            }
          });
        });
      }

      saveMapPinsToStorage();
      saveCalendarPinsToStorage();
      renderAllMapPins();
      alert("Ashtapor World Atlas backup imported and merged successfully!");
    } catch (err) {
      alert("Could not import JSON file. Please make sure it is a valid Ashtapor World Atlas backup.");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
