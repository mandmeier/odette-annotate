const STORAGE_KEY = "odette-annotate-v2";
const YEAR_MIN = 1920;
const YEAR_MAX = 2026;
const YEAR_DEFAULT = 1960;

const els = {
  gate: document.getElementById("annotator-gate"),
  viewer: document.getElementById("viewer"),
  annotator: document.getElementById("annotator"),
  formAnnotator: document.getElementById("form_annotator"),
  form: document.getElementById("annotate-form"),
  photo: document.getElementById("photo"),
  photoId: document.getElementById("photo_id"),
  counter: document.getElementById("counter"),
  progress: document.getElementById("progress"),
  wer: document.getElementById("wer"),
  wann: document.getElementById("wann"),
  wo: document.getElementById("wo"),
  prev: document.getElementById("prev"),
  next: document.getElementById("next"),
  skip: document.getElementById("skip"),
  exportBtn: document.getElementById("export"),
  status: document.getElementById("save-status"),
  whoami: document.getElementById("whoami"),
  selectedTags: document.getElementById("selected-tags"),
  tagEmpty: document.getElementById("tag-empty"),
  tagHint: document.getElementById("tag-hint"),
  tagLibrary: document.getElementById("tag-library"),
  tagInput: document.getElementById("tag-input"),
  tagAddBtn: document.getElementById("tag-add-btn"),
  year: document.getElementById("year"),
  yearValue: document.getElementById("year-value"),
  yearUnknown: document.getElementById("year-unknown"),
};

/** @type {{id:string,file:string,hint_wer:string,hint_wann:string,hint_wo:string,status:string}[]} */
let photos = [];
let index = 0;
let annotator = "";
/** @type {string[]} ordered left → right for current photo */
let selectedPeople = [];
/** @type {string[]} reusable library */
let tagLibrary = ["?"];

function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function personKey() {
  return annotator.trim().toLowerCase();
}

function entryKey(photoId) {
  return `${personKey()}::${photoId}`;
}

function normalizeTag(raw) {
  return String(raw || "")
    .trim()
    .replace(/\s+/g, " ");
}

function cleanNameToken(raw) {
  let t = normalizeTag(raw);
  if (!t) return null;
  t = t.replace(/^\([^)]*\)\s*/g, "").replace(/\s*\([^)]*\)\s*$/g, "").trim();
  if (!t) return null;
  if (/^rest\b/i.test(t) || /^unbekannt$/i.test(t) || /^inconnu$/i.test(t)) return null;
  return t;
}

function splitNames(text) {
  if (!text) return [];
  return text
    .split(/[,;|/]+/)
    .map(cleanNameToken)
    .filter(Boolean);
}

const TAGS_VERSION = 2; // bump to reset auto-seeded libraries

function seedLibrary() {
  const store = loadStore();
  if (store.tagsVersion !== TAGS_VERSION) {
    store.tags = [];
    store.tagsVersion = TAGS_VERSION;
    saveStore(store);
  }
  const names = new Set(["?", "Odette"]);
  for (const n of store.tags || []) {
    const t = normalizeTag(n);
    if (t) names.add(t);
  }
  tagLibrary = [...names].sort((a, b) => {
    if (a === "?") return -1;
    if (b === "?") return 1;
    if (a === "Odette") return -1;
    if (b === "Odette") return 1;
    return a.localeCompare(b, "fr", { sensitivity: "base" });
  });
}

function persistLibrary() {
  const store = loadStore();
  store.tagsVersion = TAGS_VERSION;
  store.tags = tagLibrary.filter((t) => t !== "?" && t !== "Odette");
  saveStore(store);
}

function ensureInLibrary(name) {
  const t = normalizeTag(name);
  if (!t) return null;
  if (!tagLibrary.some((x) => x.toLowerCase() === t.toLowerCase())) {
    tagLibrary.push(t);
  tagLibrary.sort((a, b) => {
      if (a === "?") return -1;
      if (b === "?") return 1;
      if (a === "Odette") return -1;
      if (b === "Odette") return 1;
      return a.localeCompare(b, "fr", { sensitivity: "base" });
    });
    persistLibrary();
  } else {
    const existing = tagLibrary.find((x) => x.toLowerCase() === t.toLowerCase());
    return existing;
  }
  return tagLibrary.find((x) => x.toLowerCase() === t.toLowerCase()) || t;
}

function getEntry(photoId) {
  const store = loadStore();
  return store.entries?.[entryKey(photoId)] || null;
}

function setEntry(photoId, data) {
  const store = loadStore();
  store.annotator = annotator;
  store.index = index;
  store.tagsVersion = TAGS_VERSION;
  store.tags = tagLibrary.filter((t) => t !== "?" && t !== "Odette");
  store.entries = store.entries || {};
  store.entries[entryKey(photoId)] = {
    photo_id: photoId,
    annotator,
    wer: data.wer || "",
    wann: data.wann || "",
    wo: data.wo || "",
    updated_at: new Date().toISOString(),
  };
  saveStore(store);
}

function filledCount() {
  const store = loadStore();
  const prefix = `${personKey()}::`;
  let n = 0;
  for (const [k, v] of Object.entries(store.entries || {})) {
    if (!k.startsWith(prefix)) continue;
    if ((v.wer || v.wann || v.wo || "").trim()) n += 1;
  }
  return n;
}

function syncHiddenFields() {
  els.wer.value = selectedPeople.join(", ");
  els.wann.value = els.yearUnknown.checked ? "" : String(els.year.value);
}

/** @type {number | null} */
let dragFromIndex = null;
/** @type {number | null} */
let activeInsertAt = null;

function moveToInsert(from, insertAt) {
  if (!Number.isFinite(from) || !Number.isFinite(insertAt)) return false;
  let to = insertAt;
  if (to > from) to -= 1;
  if (to === from || to < 0 || to >= selectedPeople.length) return false;
  const [item] = selectedPeople.splice(from, 1);
  selectedPeople.splice(to, 0, item);
  return true;
}

function clearInsertHighlight() {
  activeInsertAt = null;
  els.selectedTags.querySelectorAll(".drop-slot.active").forEach((el) => {
    el.classList.remove("active");
  });
}

function setInsertHighlight(insertAt) {
  if (activeInsertAt === insertAt) return;
  clearInsertHighlight();
  activeInsertAt = insertAt;
  const slot = els.selectedTags.querySelector(`.drop-slot[data-insert="${insertAt}"]`);
  if (slot) slot.classList.add("active");
}

/** Nearest gap index (0..n) for pointer position among selected chips. */
function insertionIndexFromPoint(clientX, clientY) {
  const chips = [...els.selectedTags.querySelectorAll(".chip.selected")];
  if (!chips.length) return 0;

  /** @type {{ insertAt: number, x: number, y: number }[]} */
  const slots = [];
  for (let i = 0; i < chips.length; i++) {
    const r = chips[i].getBoundingClientRect();
    slots.push({ insertAt: i, x: r.left, y: r.top + r.height / 2 });
  }
  const last = chips[chips.length - 1].getBoundingClientRect();
  slots.push({ insertAt: chips.length, x: last.right, y: last.top + last.height / 2 });

  let best = slots[0];
  let bestDist = Infinity;
  for (const slot of slots) {
    const dx = clientX - slot.x;
    const dy = (clientY - slot.y) * 0.35; // prefer horizontal snap
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = slot;
    }
  }
  return best.insertAt;
}

function endDragSession() {
  dragFromIndex = null;
  els.selectedTags.classList.remove("is-dragging");
  els.selectedTags.querySelectorAll(".chip.selected.dragging").forEach((el) => {
    el.classList.remove("dragging");
  });
  clearInsertHighlight();
}

function renderSelectedTags() {
  els.selectedTags.replaceChildren();
  els.tagEmpty.hidden = selectedPeople.length > 0;
  els.tagHint.hidden = selectedPeople.length < 2;

  const appendSlot = (insertAt) => {
    const slot = document.createElement("span");
    slot.className = "drop-slot";
    slot.dataset.insert = String(insertAt);
    slot.setAttribute("aria-hidden", "true");
    els.selectedTags.append(slot);
  };

  selectedPeople.forEach((name, i) => {
    appendSlot(i);

    const chip = document.createElement("span");
    chip.className = "chip selected" + (name === "?" ? " unknown" : "");
    chip.draggable = true;
    chip.dataset.index = String(i);
    chip.title = "Glisser vers un espace entre les noms";
    chip.append(document.createTextNode(name));

    const x = document.createElement("button");
    x.type = "button";
    x.className = "x";
    x.setAttribute("aria-label", `Retirer ${name}`);
    x.draggable = false;
    x.textContent = "×";
    x.addEventListener("click", (e) => {
      e.stopPropagation();
      selectedPeople.splice(i, 1);
      renderSelectedTags();
      renderLibrary();
      syncHiddenFields();
    });
    x.addEventListener("pointerdown", (e) => e.stopPropagation());
    chip.append(x);

    chip.addEventListener("dragstart", (e) => {
      if (e.target.closest(".x")) {
        e.preventDefault();
        return;
      }
      dragFromIndex = i;
      chip.classList.add("dragging");
      els.selectedTags.classList.add("is-dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(i));
      // Allow gap hit-testing under the cursor
      requestAnimationFrame(() => setInsertHighlight(i));
    });

    chip.addEventListener("dragend", () => endDragSession());

    // Touch / pointer reorder (phones)
    chip.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest(".x")) return;
      if (e.pointerType === "mouse") return;
      const from = i;
      const startX = e.clientX;
      const startY = e.clientY;
      let moved = false;
      let insertAt = from;
      chip.setPointerCapture(e.pointerId);
      chip.classList.add("dragging");
      els.selectedTags.classList.add("is-dragging");
      dragFromIndex = from;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && dx * dx + dy * dy < 36) return;
        moved = true;
        insertAt = insertionIndexFromPoint(ev.clientX, ev.clientY);
        setInsertHighlight(insertAt);
      };

      const onUp = (ev) => {
        chip.releasePointerCapture(ev.pointerId);
        chip.removeEventListener("pointermove", onMove);
        chip.removeEventListener("pointerup", onUp);
        chip.removeEventListener("pointercancel", onUp);
        const target = insertAt;
        endDragSession();
        if (!moved) return;
        if (moveToInsert(from, target)) renderSelectedTags();
      };

      chip.addEventListener("pointermove", onMove);
      chip.addEventListener("pointerup", onUp);
      chip.addEventListener("pointercancel", onUp);
    });

    els.selectedTags.append(chip);
  });

  appendSlot(selectedPeople.length);
  syncHiddenFields();
}

// Container-level HTML5 DnD: snap to gaps
els.selectedTags.addEventListener("dragover", (e) => {
  if (dragFromIndex == null) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  setInsertHighlight(insertionIndexFromPoint(e.clientX, e.clientY));
});

els.selectedTags.addEventListener("drop", (e) => {
  if (dragFromIndex == null) return;
  e.preventDefault();
  const from = Number(e.dataTransfer.getData("text/plain"));
  const insertAt = activeInsertAt ?? insertionIndexFromPoint(e.clientX, e.clientY);
  endDragSession();
  if (moveToInsert(from, insertAt)) renderSelectedTags();
});

els.selectedTags.addEventListener("dragleave", (e) => {
  if (!els.selectedTags.contains(e.relatedTarget)) clearInsertHighlight();
});


function isPersonSelected(name) {
  if (name === "?") return false;
  const key = name.toLowerCase();
  return selectedPeople.some((p) => p !== "?" && p.toLowerCase() === key);
}

function addPersonToPhoto(name) {
  const t = normalizeTag(name);
  if (!t) return false;
  if (t !== "?" && isPersonSelected(t)) return false;
  selectedPeople.push(t);
  renderSelectedTags();
  renderLibrary();
  return true;
}

function renderLibrary() {
  els.tagLibrary.replaceChildren();
  for (const name of tagLibrary) {
    const btn = document.createElement("button");
    btn.type = "button";
    const used = isPersonSelected(name);
    btn.className = "chip" + (name === "?" ? " unknown" : "") + (used ? " used" : "");
    btn.textContent = name === "?" ? "?" : name;
    btn.disabled = used;
    btn.title = used
      ? "Déjà dans la photo"
      : "Ajouter (gauche → droite)";
    btn.addEventListener("click", () => {
      addPersonToPhoto(name);
    });
    els.tagLibrary.append(btn);
  }
}

function setYearUI({ year, unknown }) {
  const isUnknown = Boolean(unknown) || year == null || year === "";
  els.yearUnknown.checked = isUnknown;
  const y = Number(year);
  const clamped = Number.isFinite(y)
    ? Math.min(YEAR_MAX, Math.max(YEAR_MIN, y))
    : YEAR_DEFAULT;
  // Keep slider usable even when Inconnu is on — moving it clears Inconnu.
  els.year.disabled = false;
  els.year.value = String(clamped);
  els.yearValue.textContent = isUnknown ? "—" : String(clamped);
  els.year.classList.toggle("unknown", isUnknown);
  syncHiddenFields();
}

function render() {
  if (!photos.length) return;
  const p = photos[index];
  els.photo.src = `photos/${p.file}`;
  els.photo.alt = `Photo ${p.id}`;
  els.photoId.value = p.id;
  els.formAnnotator.value = annotator;
  els.whoami.textContent = annotator ? `Annoté par : ${annotator}` : "";
  els.counter.textContent = `${index + 1} / ${photos.length}`;
  els.progress.textContent = `${filledCount()} sur ${photos.length} avec tes notes`;

  const saved = getEntry(p.id);
  if (saved) {
    const seen = new Set();
    selectedPeople = splitNames(saved.wer).filter((n) => {
      if (n === "?") return true;
      const key = n.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (saved.wann) setYearUI({ year: saved.wann, unknown: false });
    else setYearUI({ year: null, unknown: true });
    els.wo.value = saved.wo || "";
  } else {
    selectedPeople = [];
    setYearUI({ year: null, unknown: true });
    els.wo.value = "";
  }

  renderSelectedTags();
  renderLibrary();

  const store = loadStore();
  store.index = index;
  store.annotator = annotator;
  store.tagsVersion = TAGS_VERSION;
  store.tags = tagLibrary.filter((t) => t !== "?" && t !== "Odette");
  saveStore(store);

  const url = new URL(location.href);
  url.searchParams.set("i", String(index + 1));
  if (annotator) url.searchParams.set("name", annotator);
  history.replaceState(null, "", url);
}

function go(delta) {
  if (!photos.length) return;
  index = (index + delta + photos.length) % photos.length;
  render();
  els.tagInput.focus();
}

function flash(msg) {
  els.status.textContent = msg;
  clearTimeout(flash._t);
  flash._t = setTimeout(() => {
    els.status.textContent = "";
  }, 2500);
}

// Google Form → linked Sheet (Responses tab)
const GOOGLE_FORM = {
  action:
    "https://docs.google.com/forms/d/e/1FAIpQLScc1G_x51VRK30FHTcs8-HswGth7cwinoIB1AQpWXaY4Nq9TA/formResponse",
  entries: {
    photo_id: "1589420135",
    annotator: "728280168",
    wer: "629536482",
    wann: "1192238366",
    wo: "1967287718",
  },
};

async function submitToGoogleSheet(payload) {
  const body = new URLSearchParams();
  for (const [key, entryId] of Object.entries(GOOGLE_FORM.entries)) {
    body.set(`entry.${entryId}`, payload[key] ?? "");
  }
  try {
    // Google Forms rejects CORS reads; no-cors still delivers the row.
    await fetch(GOOGLE_FORM.action, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    return true;
  } catch {
    return false;
  }
}

function currentPayload() {
  syncHiddenFields();
  return {
    photo_id: photos[index].id,
    annotator,
    wer: els.wer.value.trim(),
    wann: els.wann.value.trim(),
    wo: els.wo.value.trim(),
  };
}

function addTagFromInput() {
  const name = ensureInLibrary(els.tagInput.value);
  if (!name) return;
  if (name !== "?" && isPersonSelected(name)) {
    flash("Cette personne est déjà dans la photo.");
    els.tagInput.focus();
    return;
  }
  addPersonToPhoto(name);
  els.tagInput.value = "";
  els.tagInput.focus();
}

async function saveCurrent({ advance }) {
  if (!annotator.trim()) {
    flash("Entre d’abord ton nom.");
    els.annotator.focus();
    return;
  }
  const payload = currentPayload();
  setEntry(payload.photo_id, payload);

  const ok = await submitToGoogleSheet(payload);
  flash(ok ? "Enregistré." : "Sauvé en local (réessaie / CSV).");

  if (advance) go(1);
  else render();
}

function unlockViewer() {
  annotator = els.annotator.value.trim();
  if (!annotator) return;
  els.formAnnotator.value = annotator;
  els.gate.hidden = true;
  els.viewer.hidden = false;
  const store = loadStore();
  if (typeof store.index === "number" && store.annotator === annotator) {
    index = Math.min(Math.max(store.index, 0), photos.length - 1);
  }
  render();
  els.tagInput.focus();
}

function exportCsv() {
  const store = loadStore();
  const prefix = `${personKey()}::`;
  const rows = [["photo_id", "annotator", "wer", "wann", "wo", "updated_at"]];
  for (const [k, v] of Object.entries(store.entries || {})) {
    if (!k.startsWith(prefix)) continue;
    rows.push([
      v.photo_id,
      v.annotator,
      v.wer,
      v.wann,
      v.wo,
      v.updated_at || "",
    ]);
  }
  const csv = rows
    .map((r) =>
      r
        .map((cell) => {
          const s = String(cell ?? "");
          return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
        })
        .join(",")
    )
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  const safe = annotator.replace(/[^\w\-]+/g, "_") || "annotator";
  a.href = URL.createObjectURL(blob);
  a.download = `odette-annotate-${safe}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function readQuery() {
  const q = new URLSearchParams(location.search);
  const name = q.get("name");
  const i = Number(q.get("i"));
  if (name) {
    els.annotator.value = name;
  } else {
    const store = loadStore();
    if (store.annotator) els.annotator.value = store.annotator;
  }
  if (Number.isFinite(i) && i >= 1) index = i - 1;
}

els.prev.addEventListener("click", () => go(-1));
els.next.addEventListener("click", () => go(1));
els.skip.addEventListener("click", () => go(1));
els.exportBtn.addEventListener("click", exportCsv);
els.tagAddBtn.addEventListener("click", addTagFromInput);
els.tagInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addTagFromInput();
  }
});

els.year.addEventListener("input", () => {
  els.yearUnknown.checked = false;
  els.year.classList.remove("unknown");
  els.yearValue.textContent = els.year.value;
  syncHiddenFields();
});

els.yearUnknown.addEventListener("change", () => {
  if (els.yearUnknown.checked) {
    els.yearValue.textContent = "—";
    els.year.classList.add("unknown");
  } else {
    els.yearValue.textContent = els.year.value;
    els.year.classList.remove("unknown");
  }
  syncHiddenFields();
});

els.annotator.addEventListener("change", unlockViewer);
els.annotator.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    unlockViewer();
  }
});

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  await saveCurrent({ advance: true });
});

document.addEventListener("keydown", (e) => {
  if (els.viewer.hidden) return;
  const tag = document.activeElement?.tagName;
  const id = document.activeElement?.id;
  if (tag === "INPUT" || tag === "TEXTAREA") {
    if (id === "tag-input") return;
    if (e.key === "Enter" && !e.shiftKey && tag === "INPUT" && id !== "year") {
      e.preventDefault();
      saveCurrent({ advance: true });
    }
    return;
  }
  if (e.key === "ArrowLeft") go(-1);
  if (e.key === "ArrowRight") go(1);
});

const photosRes = await fetch("photos.json");
photos = await photosRes.json();
seedLibrary();
readQuery();
if (els.annotator.value.trim()) unlockViewer();
else els.annotator.focus();
