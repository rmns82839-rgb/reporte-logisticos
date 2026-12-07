// ============================================================
// Reporte Logísticos — sin base de datos, todo en memoria/localStorage
// Cada auxiliar (o doctor escrito a mano) guarda su propio set de
// horas, tubos y papelería, aislado del resto.
// ============================================================

const AUXILIARES = [
  "Cristian", "Iván", "Brenda", "Jonathan", "Marlio",
  "Milena", "Luis", "Edison", "Lizeth"
];

// Fotos de perfil (subidas desde el chat) para el selector "¿A quién le
// está recibiendo?" — se cargan una vez al abrir la app, en segundo plano.
let auxProfilePhotos = {};
function auxPhoneByName(name) {
  const lab = window.ReporteSync && window.ReporteSync.AUXILIARES_LAB;
  if (!lab) return null;
  const found = Object.entries(lab).find(([, info]) => info.name === name);
  return found ? found[0] : null;
}
function auxAvatarHtml(name) {
  const phone = auxPhoneByName(name);
  const foto = phone && auxProfilePhotos[phone];
  if (foto) return `<img src="${foto}" class="round-avatar-img" alt="">`;
  return `<span class="avatar" style="background:${avatarColor(name)}">${initials(name)}</span>`;
}
async function loadAuxProfilePhotos() {
  if (!window.ReporteSync || !window.ReporteSync.getAllProfilePhotos) return;
  auxProfilePhotos = await window.ReporteSync.getAllProfilePhotos();
  renderAux();
}

// Emoji cuadrado por compañía: se usa aparte de los emojis circulares de los
// tubos para que no se confundan visualmente en el texto plano de WhatsApp
// (ej: 🔴 Rojo tubo vs 🟥 VIP compañía).
const COMPANIES = [
  { key: "vip",    label: "VIP",    css: "c-vip",    emoji: "🟥" },
  { key: "fsfb",   label: "FSFB",   css: "c-fsfb",   emoji: "🟦" },
  { key: "poliza", label: "Poliza", css: "c-poliza", emoji: "🟨" },
];

const TUBOS = [
  { key: "Amarillo",     emoji: "🟡" },
  { key: "Lila",         emoji: "🟣" },
  { key: "Azul",         emoji: "🔵" },
  { key: "Rojo",         emoji: "🔴" },
  { key: "Verde",        emoji: "🟢" },
  { key: "Transparente", emoji: "⚪" },
  { key: "Orina",        emoji: "💧" },
  { key: "Orina 24h",    emoji: "🕐" },
  { key: "Saliva",       emoji: "💦" },
  { key: "Materia fecal",emoji: "💩" },
  { key: "Laminas",      emoji: "🩸" },
  { key: "Hisopo nasal", emoji: "👃" },
  { key: "Azul rey",     emoji: "👑" },
];

// (los 10 tipos de tubo ahora se muestran todos juntos dentro del modal
// de cada compañía, sin dividir en dos grupos)

// División de las 13 franjas fijas de horas para los dos acordeones
const HOURS_SPLIT = 7; // 5:00 AM .. 8:00 AM = 7 franjas; el resto va al segundo grupo

const STORAGE_KEY = "reporte_logisticos_state_v5";
const INSTALL_DISMISS_KEY = "reporte_logisticos_install_dismissed_v1";

function buildFixedHours() {
  const list = [];
  let h = 5, m = 0;
  for (let i = 0; i < 13; i++) {
    list.push({ time: formatTime(h, m), selected: false, company: "vip", cancelled: false, pickup: null, cancelReported: false, count: 1 });
    m += 30;
    if (m >= 60) { m = 0; h += 1; }
  }
  return list;
}

function formatTime(h, m) {
  const period = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m.toString().padStart(2, "0")} ${period}`;
}

function emptyTubeState() {
  const t = {};
  TUBOS.forEach(tb => {
    t[tb.key] = { vip: 0, fsfb: 0, poliza: 0 };
  });
  return t;
}

function mergeTubeCounts(a, b) {
  const merged = emptyTubeState();
  TUBOS.forEach(tb => {
    merged[tb.key].vip = (a[tb.key]?.vip || 0) + (b[tb.key]?.vip || 0);
    merged[tb.key].fsfb = (a[tb.key]?.fsfb || 0) + (b[tb.key]?.fsfb || 0);
    merged[tb.key].poliza = (a[tb.key]?.poliza || 0) + (b[tb.key]?.poliza || 0);
  });
  return merged;
}

// ---------------- Estado: uno por auxiliar ----------------
function localDateKey(d) {
  d = d || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

let extraIdCounter = 0;
function nextExtraId() {
  extraIdCounter += 1;
  return "e" + Date.now() + "_" + extraIdCounter;
}

let customTubeIdCounter = 0;
function nextCustomTubeId() {
  customTubeIdCounter += 1;
  return "ct" + Date.now() + "_" + customTubeIdCounter;
}

function freshAuxData() {
  return {
    activeDate: localDateKey(),
    hours: buildFixedHours(),
    extras: [],
    tubes: emptyTubeState(),
    tubesReported: emptyTubeState(), // acumulado de recogidas ya enviadas hoy
    customTubes: [], // "Otro" tubo/objeto escrito a mano, por compañía: {id, company, label, qty, pickup}
    papeleria: [],
    pickupsToday: { date: localDateKey(), count: 0 },
    pickupLog: [], // historial de lo enviado, para poder deshacer la última recogida
    sentReports: [], // texto exacto de cada reporte copiado/enviado (para consultar después)
  };
}

function freshState() {
  return {
    auxIndex: null,   // número (índice en AUXILIARES) | "custom" | null
    customName: "",
    byAux: {},        // clave -> freshAuxData()
  };
}

let state = loadState() || freshState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed.byAux || typeof parsed.byAux !== "object") return null;
    if (typeof parsed.customName !== "string") parsed.customName = "";
    if (typeof parsed.auxIndex !== "number" && parsed.auxIndex !== "custom") parsed.auxIndex = null;

    Object.keys(parsed.byAux).forEach(key => {
      const d = parsed.byAux[key];
      if (!d || !d.tubes || !d.hours) { delete parsed.byAux[key]; return; }
      TUBOS.forEach(tb => {
        if (!d.tubes[tb.key]) d.tubes[tb.key] = { vip: 0, fsfb: 0, poliza: 0 };
      });
      if (!d.tubesReported) d.tubesReported = emptyTubeState();
      TUBOS.forEach(tb => {
        if (!d.tubesReported[tb.key]) d.tubesReported[tb.key] = { vip: 0, fsfb: 0, poliza: 0 };
      });
      if (typeof d.otrosDetalle === "string") delete d.otrosDetalle; // "Otros" ya no existe como tipo de tubo
      if (!Array.isArray(d.customTubes)) d.customTubes = [];
      d.customTubes.forEach(c => {
        if (typeof c.pickup === "undefined") c.pickup = null;
        if (typeof c.qty !== "number" || c.qty < 1) c.qty = 1;
        if (!c.id) c.id = nextCustomTubeId();
      });
      if (!Array.isArray(d.extras)) d.extras = [];
      if (!Array.isArray(d.papeleria)) d.papeleria = [];
      d.papeleria.forEach(p => { if (typeof p.pickup === "undefined") p.pickup = null; });
      if (!Array.isArray(d.hours) || d.hours.some(h => typeof h.selected === "undefined")) {
        delete parsed.byAux[key];
        return;
      }
      d.hours.forEach(h => {
        if (typeof h.cancelled !== "boolean") h.cancelled = false;
        if (typeof h.pickup === "undefined") h.pickup = null;
        if (typeof h.cancelReported !== "boolean") h.cancelReported = false;
        if (typeof h.count !== "number" || h.count < 1) h.count = 1;
      });
      d.extras.forEach(e => {
        if (typeof e.pickup === "undefined") e.pickup = null;
        if (!e.id) e.id = nextExtraId();
      });
      if (!d.pickupsToday || typeof d.pickupsToday.count !== "number") {
        d.pickupsToday = { date: localDateKey(), count: 0 };
      }
      if (!Array.isArray(d.pickupLog)) d.pickupLog = [];
      if (!Array.isArray(d.sentReports)) d.sentReports = [];
      if (typeof d.activeDate !== "string") d.activeDate = localDateKey();
    });
    return parsed;
  } catch (e) {
    return null;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) { /* almacenamiento no disponible, seguimos sin persistir */ }
  pushCoordinatorSync();
}

// Manda un resumen liviano del auxiliar activo al panel de coordinador
// (si sync.js cargó y ya sabe quién es este logístico). Si algo de esto
// no está disponible, simplemente no hace nada — la app sigue 100% local.
function pushCoordinatorSync() {
  if (!window.ReporteSync) return;
  const auxKey = currentAuxKey();
  if (!auxKey) return;
  const data = state.byAux[auxKey];
  if (!data) return;

  const patientTotal = data.hours.filter(h => h.selected).reduce((sum, h) => sum + (h.count || 1), 0)
    + data.extras.filter(e => e.company && e.time).length;

  let tubeTotal = 0;
  TUBOS.forEach(tb => {
    const c = data.tubes[tb.key];
    const r = data.tubesReported[tb.key];
    tubeTotal += c.vip + c.fsfb + c.poliza + r.vip + r.fsfb + r.poliza;
  });

  window.ReporteSync.syncAux(auxKey, currentAuxName(), {
    patientTotal,
    tubeTotal,
    pickupsToday: data.pickupsToday ? data.pickupsToday.count : 0,
  });
}

function currentAuxKey() {
  if (state.auxIndex === "custom") return "custom";
  if (typeof state.auxIndex === "number") return "fixed:" + AUXILIARES[state.auxIndex];
  return null;
}

function currentAuxName() {
  if (state.auxIndex === "custom") return (state.customName || "").trim() || "(sin nombre)";
  if (typeof state.auxIndex === "number") return AUXILIARES[state.auxIndex];
  return "(sin seleccionar)";
}

// Devuelve (y crea si hace falta) los datos del auxiliar activo.
// Si no hay auxiliar seleccionado, entrega un set vacío sin persistirlo.
// Si los datos guardados son de un día anterior, se reinician solos para
// que nunca se mezclen horas/tubos de ayer con los de hoy.
let dayResetHappened = false;
function currentData() {
  const key = currentAuxKey();
  if (!key) return freshAuxData();
  if (!state.byAux[key]) state.byAux[key] = freshAuxData();
  const data = state.byAux[key];
  const today = localDateKey();
  if (data.activeDate !== today) {
    state.byAux[key] = freshAuxData();
    dayResetHappened = true;
    saveState();
    return state.byAux[key];
  }
  return data;
}

function ensurePickupsToday(data) {
  const today = localDateKey();
  if (!data.pickupsToday || data.pickupsToday.date !== today) {
    data.pickupsToday = { date: today, count: 0 };
  }
}

// Se llama al copiar/enviar el reporte: todo lo que esté marcado como
// recibido pero que aún no pertenezca a ninguna recogida pasa a formar
// la siguiente (1ra, 2da, 3ra... del día), y los cancelados pendientes
// quedan marcados como ya informados. Así el próximo reporte que se
// envíe no repite lo que ya se mandó en este. Queda un registro de todo
// lo que cambió para poder deshacerlo con "Deshacer última recogida".
function registerSendBatch(data) {
  ensurePickupsToday(data);

  const hourIndices = [];
  data.hours.forEach((h, i) => { if (h.selected && !h.pickup) hourIndices.push(i); });
  const extraIds = [];
  data.extras.forEach(e => { if (e.company && e.time && !e.pickup) extraIds.push(e.id); });
  const papeleriaIndices = [];
  data.papeleria.forEach((p, i) => { if (p.tipo && p.tipo.trim() && !p.pickup) papeleriaIndices.push(i); });
  const customTubeIndices = [];
  data.customTubes.forEach((c, i) => { if (!c.pickup) customTubeIndices.push(i); });

  let pickupNum = null;
  if (hourIndices.length > 0 || extraIds.length > 0 || papeleriaIndices.length > 0 || customTubeIndices.length > 0) {
    data.pickupsToday.count += 1;
    pickupNum = data.pickupsToday.count;
    hourIndices.forEach(i => { data.hours[i].pickup = pickupNum; });
    data.extras.forEach(e => { if (extraIds.includes(e.id)) e.pickup = pickupNum; });
    papeleriaIndices.forEach(i => { data.papeleria[i].pickup = pickupNum; });
    customTubeIndices.forEach(i => { data.customTubes[i].pickup = pickupNum; });
  }

  const cancelledHourIndices = [];
  data.hours.forEach((h, i) => {
    if (h.cancelled && !h.cancelReported) {
      h.cancelReported = true;
      cancelledHourIndices.push(i);
    }
  });

  // los tubos de esta recogida pasan al acumulado del día y el contador
  // visible se reinicia en 0 para la siguiente recogida
  const tubeDelta = {};
  let tubesNonZero = false;
  TUBOS.forEach(tb => {
    const c = data.tubes[tb.key];
    tubeDelta[tb.key] = { vip: c.vip, fsfb: c.fsfb, poliza: c.poliza };
    if (c.vip || c.fsfb || c.poliza) tubesNonZero = true;
    const r = data.tubesReported[tb.key];
    r.vip += c.vip;
    r.fsfb += c.fsfb;
    r.poliza += c.poliza;
  });
  data.tubes = emptyTubeState();

  if (hourIndices.length > 0 || extraIds.length > 0 || cancelledHourIndices.length > 0 || tubesNonZero || papeleriaIndices.length > 0 || customTubeIndices.length > 0) {
    if (!Array.isArray(data.pickupLog)) data.pickupLog = [];
    const patientCount = hourIndices.reduce((sum, i) => sum + ((data.hours[i] && data.hours[i].count) || 1), 0) + extraIds.length;
    let tubeCount = 0;
    TUBOS.forEach(tb => { const d = tubeDelta[tb.key]; tubeCount += d.vip + d.fsfb + d.poliza; });
    customTubeIndices.forEach(i => { if (data.customTubes[i]) tubeCount += data.customTubes[i].qty || 0; });
    data.pickupLog.push({
      pickupNum, hourIndices, extraIds, cancelledHourIndices, tubeDelta, papeleriaIndices, customTubeIndices,
      sentAt: Date.now(), patientCount, tubeCount,
    });
  }

  return { pickupNum, hourIndices, extraIds, tubeDelta };
}

// Cuenta pacientes/tubos de la recogida que se acaba de registrar, para
// mandarlo al historial de la Red de logísticos.
function pickupEventCounts(data, batch) {
  const patientCount = batch.hourIndices.reduce((sum, i) => sum + ((data.hours[i] && data.hours[i].count) || 1), 0)
    + batch.extraIds.length;
  let tubeCount = 0;
  TUBOS.forEach(tb => {
    const d = batch.tubeDelta[tb.key];
    if (d) tubeCount += d.vip + d.fsfb + d.poliza;
  });
  return { patientCount, tubeCount };
}

// Revierte exactamente lo que registró el último envío/copia: desasigna
// el número de recogida de esas horas, regresa los tubos de esa recogida
// al contador visible (restándolos del acumulado), y desmarca los
// cancelados que se habían dado por informados. Devuelve true si deshizo algo.
function undoLastPickup(data) {
  if (!Array.isArray(data.pickupLog) || data.pickupLog.length === 0) return false;
  const last = data.pickupLog.pop();

  last.hourIndices.forEach(i => {
    if (data.hours[i]) data.hours[i].pickup = null;
  });
  last.extraIds.forEach(id => {
    const e = data.extras.find(x => x.id === id);
    if (e) e.pickup = null;
  });
  last.cancelledHourIndices.forEach(i => {
    if (data.hours[i]) data.hours[i].cancelReported = false;
  });
  (last.papeleriaIndices || []).forEach(i => {
    if (data.papeleria[i]) data.papeleria[i].pickup = null;
  });
  (last.customTubeIndices || []).forEach(i => {
    if (data.customTubes[i]) data.customTubes[i].pickup = null;
  });

  TUBOS.forEach(tb => {
    const d = last.tubeDelta[tb.key];
    if (!d) return;
    data.tubesReported[tb.key].vip -= d.vip;
    data.tubesReported[tb.key].fsfb -= d.fsfb;
    data.tubesReported[tb.key].poliza -= d.poliza;
    data.tubes[tb.key].vip += d.vip;
    data.tubes[tb.key].fsfb += d.fsfb;
    data.tubes[tb.key].poliza += d.poliza;
  });

  if (typeof last.pickupNum === "number" && data.pickupsToday.count === last.pickupNum) {
    data.pickupsToday.count -= 1;
  }
  return true;
}

// Antes de copiar/enviar: si hay horas nuevas marcadas como recibidas pero
// no se ha registrado ningún tubo, algo probablemente quedó a medias —
// se bloquea el envío y se pide completar o marcar la hora como cancelada.
function validateBeforeSend(data) {
  const pendingReceived = data.hours.filter(h => h.selected && !h.pickup)
    .concat(data.extras.filter(e => e.company && e.time && !e.pickup));

  const totalTubes = TUBOS.reduce((sum, tb) => {
    const c = data.tubes[tb.key];
    return sum + c.vip + c.fsfb + c.poliza;
  }, 0) + data.customTubes.filter(c => !c.pickup).reduce((sum, c) => sum + (c.qty || 0), 0);

  if (pendingReceived.length === 0 && totalTubes === 0) {
    return "No hay nada nuevo que enviar — marca al menos una hora o cuenta algún tubo antes de enviar.";
  }

  if (pendingReceived.length === 0 && totalTubes > 0) {
    return "Tienes tubos contados pero ninguna hora marcada como recibida. Marca al menos una hora, o borra esos tubos si fue un error.";
  }

  if (totalTubes === 0) {
    return "Registra al menos un tubo antes de enviar, o marca esa hora como cancelada (✕).";
  }

  // Por compañía, en las dos direcciones: mínimo tantos tubos como
  // pacientes (2 horas de VIP piden al menos 2 tubos de VIP), Y ningún
  // tubo puede quedar sin al menos una hora que lo respalde. Los
  // cancelados no cuentan como pacientes — nunca entran a pendingReceived.
  const patientsByCompany = { vip: 0, fsfb: 0, poliza: 0 };
  pendingReceived.forEach(p => { patientsByCompany[p.company] += (p.count || 1); });

  const tubesByCompany = { vip: 0, fsfb: 0, poliza: 0 };
  TUBOS.forEach(tb => {
    const c = data.tubes[tb.key];
    tubesByCompany.vip += c.vip;
    tubesByCompany.fsfb += c.fsfb;
    tubesByCompany.poliza += c.poliza;
  });
  data.customTubes.forEach(c => { if (!c.pickup) tubesByCompany[c.company] += c.qty || 0; });

  const problems = [];
  ["vip", "fsfb", "poliza"].forEach(company => {
    const patients = patientsByCompany[company];
    const tubes = tubesByCompany[company];
    if (tubes > 0 && patients === 0) {
      problems.push(`${companyLabel(company).toUpperCase()}: ${tubes} tubo${tubes > 1 ? "s" : ""} pero ningún paciente`);
    } else if (patients > tubes) {
      problems.push(`${companyLabel(company).toUpperCase()}: ${patients} paciente${patients > 1 ? "s" : ""} pero solo ${tubes} tubo${tubes !== 1 ? "s" : ""}`);
    }
  });

  if (problems.length > 0) {
    return `Revisa antes de enviar — ${problems.join(" · ")}.`;
  }

  return null;
}

// ---------------- Efecto ripple (delegado, cubre botones creados dinámicamente) ----------------
const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function spawnRipple(el, x, y) {
  if (prefersReducedMotion) return;
  const rect = el.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 1.5;
  const ripple = document.createElement("span");
  ripple.className = "ripple";
  ripple.style.width = ripple.style.height = size + "px";
  ripple.style.left = (x - rect.left - size / 2) + "px";
  ripple.style.top = (y - rect.top - size / 2) + "px";
  el.appendChild(ripple);
  ripple.addEventListener("animationend", () => ripple.remove());
  setTimeout(() => ripple.remove(), 700);
}

document.addEventListener("pointerdown", (e) => {
  const el = e.target.closest(".btn, .icon-btn, .aux-chip, .step-btn, .cancel-btn, .ghost-btn, .del-btn, .aux-other-btn, .place-action, .btn-secondary-sm, .status-btn, .history-copy-btn");
  if (!el || el.disabled) return;
  spawnRipple(el, e.clientX, e.clientY);
});

// Pequeño "kick" de escala para dar feedback físico al marcar/cancelar algo.
// Como cada render reconstruye el DOM desde cero, guardamos cuál fue la
// última hora/tubo tocado y le aplicamos la animación justo en su recreación.
let lastToggledHourIndex = null;
let lastToggledTube = null; // { key, company }

// ---------------- DOM refs ----------------
const auxGrid = document.getElementById("auxGrid");
const auxHero = document.getElementById("auxHero");
const auxOtherBtn = document.getElementById("auxOtherBtn");
const auxOtherWrap = document.getElementById("auxOtherWrap");
const auxOtherInput = document.getElementById("auxOtherInput");

const pickupSummary = document.getElementById("pickupSummary");
const undoPickupBtn = document.getElementById("undoPickupBtn");
const undoConfirmModal = document.getElementById("undoConfirmModal");
const undoConfirmClose = document.getElementById("undoConfirmClose");
const undoConfirmBtn = document.getElementById("undoConfirmBtn");
const undoCancelBtn = document.getElementById("undoCancelBtn");
const hourCompanyCountVip = document.getElementById("hourCompanyCountVip");
const hourCompanyCountFsfb = document.getElementById("hourCompanyCountFsfb");
const hourCompanyCountPoliza = document.getElementById("hourCompanyCountPoliza");
const hourChipsGrid = document.getElementById("hourChipsGrid");
const hourChipsBadge = document.getElementById("hourChipsBadge");
const hourCompanyExtraList = document.getElementById("hourCompanyExtraList");
const hourCompanyAddExtraBtn = document.getElementById("hourCompanyAddExtraBtn");
const tubeCompanyBadge = document.getElementById("tubeCompanyBadge");

const tubeCompanyBtnVip = document.getElementById("tubeCompanyBtnVip");
const tubeCompanyBtnFsfb = document.getElementById("tubeCompanyBtnFsfb");
const tubeCompanyBtnPoliza = document.getElementById("tubeCompanyBtnPoliza");
const tubeCompanyCountVip = document.getElementById("tubeCompanyCountVip");
const tubeCompanyCountFsfb = document.getElementById("tubeCompanyCountFsfb");
const tubeCompanyCountPoliza = document.getElementById("tubeCompanyCountPoliza");
const tubeCompanyModal = document.getElementById("tubeCompanyModal");
const tubeCompanyModalTitle = document.getElementById("tubeCompanyModalTitle");
const tubeCompanyModalClose = document.getElementById("tubeCompanyModalClose");
const tubeCompanyModalDone = document.getElementById("tubeCompanyModalDone");
const tubeCompanyWarning = document.getElementById("tubeCompanyWarning");
const tubeCompanyGrid = document.getElementById("tubeCompanyGrid");
const tubeCompanyCustomList = document.getElementById("tubeCompanyCustomList");
const tubeCompanyAddOtroBtn = document.getElementById("tubeCompanyAddOtroBtn");
const customTubeModal = document.getElementById("customTubeModal");
const customTubeModalClose = document.getElementById("customTubeModalClose");
const customTubeLabelInput = document.getElementById("customTubeLabelInput");
const customTubeQtyMinus = document.getElementById("customTubeQtyMinus");
const customTubeQtyValue = document.getElementById("customTubeQtyValue");
const customTubeQtyPlus = document.getElementById("customTubeQtyPlus");
const customTubeAddBtn = document.getElementById("customTubeAddBtn");
const tubeCompanyPapeleriaWrap = document.getElementById("tubeCompanyPapeleriaWrap");

const papeleriaList = document.getElementById("papeleriaList");
const addPapeleriaBtn = document.getElementById("addPapeleriaBtn");

const preview = document.getElementById("preview");
const copyBtn = document.getElementById("copyBtn");
const sendBtn = document.getElementById("sendBtn");
const installBtn = document.getElementById("installBtn");
const installModal = document.getElementById("installModal");
const installModalAndroid = document.getElementById("installModalAndroid");
const installModalIOS = document.getElementById("installModalIOS");
const installConfirmBtn = document.getElementById("installConfirmBtn");
const installModalClose = document.getElementById("installModalClose");
const installModalDismiss = document.getElementById("installModalDismiss");
const resetBtn = document.getElementById("resetBtn");
const toast = document.getElementById("toast");
const statsStrip = document.getElementById("statsStrip");

const assignmentBanner = document.getElementById("assignmentBanner");
const assignmentBannerTime = document.getElementById("assignmentBannerTime");
const assignmentBannerText = document.getElementById("assignmentBannerText");
const assignmentBannerMaps = document.getElementById("assignmentBannerMaps");
const assignmentBannerWaze = document.getElementById("assignmentBannerWaze");
const assignmentBannerDoneBtn = document.getElementById("assignmentBannerDoneBtn");

const welcomeStrip = document.getElementById("welcomeStrip");
const welcomeAvatar = document.getElementById("welcomeAvatar");
const welcomeGreeting = document.getElementById("welcomeGreeting");

const networkBtn = document.getElementById("networkBtn");
const networkModal = document.getElementById("networkModal");
const networkModalClose = document.getElementById("networkModalClose");
const networkContent = document.getElementById("networkContent");

const summaryBtn = document.getElementById("summaryBtn");
const summaryModal = document.getElementById("summaryModal");
const summaryModalClose = document.getElementById("summaryModalClose");
const summaryContent = document.getElementById("summaryContent");

const historyBtn = document.getElementById("historyBtn");
const historyModal = document.getElementById("historyModal");
const historyModalClose = document.getElementById("historyModalClose");
const historyContent = document.getElementById("historyContent");

const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importFile = document.getElementById("importFile");

// ---------------- Render: Auxiliares ----------------
const AUX_COLORS = ["#4A8DFB", "#F1453B", "#FFB020", "#1FD290", "#C58CF0", "#3FAFA6", "#F0C33C", "#E29A3E", "#8C9BFF"];
function avatarColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AUX_COLORS[Math.abs(hash) % AUX_COLORS.length];
}

function initials(name) {
  return name.slice(0, 2).toUpperCase();
}

let lastSelectedAux = null; // recuerda el chip recién tocado para el efecto "pop"

function selectAux(i) {
  // Efecto cinematográfico: el chip elegido se queda nítido y al frente,
  // los demás se desenfocan (glassmorphism) y se apagan — luego, cuando
  // termina la transición, recién se pasa al avatar grande.
  const chips = auxGrid.querySelectorAll(".aux-chip");
  chips.forEach((chip, idx) => {
    chip.classList.toggle("aux-chip-focus", idx === i);
    chip.classList.toggle("aux-chip-blur", idx !== i);
  });

  state.auxIndex = i;
  lastSelectedAux = i;
  saveState();

  setTimeout(() => { renderAll(); }, 850);
}

function renderAux() {
  const hasFixedSelection = typeof state.auxIndex === "number";

  if (hasFixedSelection) {
    const name = AUXILIARES[state.auxIndex];
    const heroFoto = (() => {
      const phone = auxPhoneByName(name);
      return phone && auxProfilePhotos[phone];
    })();
    auxHero.innerHTML = `
      <div class="aux-hero-card">
        ${heroFoto
          ? `<img src="${heroFoto}" class="round-avatar-img aux-hero-avatar-img" alt="">`
          : `<span class="aux-hero-avatar" style="--hero-color:${avatarColor(name)}">${initials(name)}</span>`}
        <span class="aux-hero-name">${name}</span>
        <button id="auxChangeBtn" type="button" class="aux-hero-change">🔄 Cambiar auxiliar</button>
      </div>`;
    document.getElementById("auxChangeBtn").addEventListener("click", () => {
      state.auxIndex = null;
      saveState();
      renderAll();
    });
    auxHero.hidden = false;
    auxGrid.hidden = true;
    auxOtherBtn.hidden = true;
  } else {
    auxHero.hidden = true;
    auxHero.innerHTML = "";
    auxGrid.hidden = false;
    auxOtherBtn.hidden = false;
  }

  auxGrid.innerHTML = "";
  AUXILIARES.forEach((name, i) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "aux-chip" + (state.auxIndex === i ? " active" : "") + (i === lastSelectedAux ? " pop" : "");
    chip.innerHTML = `${auxAvatarHtml(name)}<span>${name}</span>`;
    chip.addEventListener("click", () => selectAux(i));
    auxGrid.appendChild(chip);
  });

  const otherActive = state.auxIndex === "custom";
  auxOtherBtn.classList.toggle("active", otherActive);
  auxOtherBtn.setAttribute("aria-pressed", String(otherActive));
  auxOtherWrap.hidden = !otherActive;
  if (auxOtherInput.value !== (state.customName || "")) {
    auxOtherInput.value = state.customName || "";
  }
  lastSelectedAux = null;
}

auxOtherBtn.addEventListener("click", () => {
  state.auxIndex = "custom";
  saveState();
  renderAll();
  auxOtherInput.focus();
});

auxOtherInput.addEventListener("input", () => {
  state.customName = auxOtherInput.value;
  saveState();
  renderPreview();
});

// ---------------- Colores/etiquetas por compañía (compartidos por horas y tubos) ----------------

// ---------------- Render: Horas fijas (dos acordeones) ----------------

// Convierte "5:00 AM" -> 300 (minutos desde medianoche), para poder
// comparar contra la hora actual y resaltar la franja "en curso".
function timeToMinutes(timeStr) {
  const m = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const period = m[3].toUpperCase();
  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return h * 60 + min;
}

// Índice de la franja que corresponde a la hora del reloj en este momento
// (-1 si el reloj está fuera del rango de horas fijas, ej. de noche).
function findCurrentSlotIndex(hours) {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i < hours.length; i++) {
    const start = timeToMinutes(hours[i].time);
    const end = i + 1 < hours.length ? timeToMinutes(hours[i + 1].time) : start + 30;
    if (start !== null && nowMin >= start && nowMin < end) return i;
  }
  return -1;
}

let openCompany = null; // "vip" | "fsfb" | "poliza" | null mientras el modal está abierto

// Pacientes pendientes (sin enviar) para una compañía: horas marcadas +
// horas extraordinarias.
function sumCompanyPatients(data, company) {
  let n = 0;
  data.hours.forEach(h => {
    if (h.selected && h.company === company && !h.pickup) n += h.count || 1;
  });
  data.extras.forEach(e => {
    if (e.company === company && e.time && !e.pickup) n += 1;
  });
  return n;
}

// Botones de compañía: pacientes (horas) y tubos, juntos. Más abajo
// también maneja el aviso de recogida y "deshacer", que son del
// auxiliar completo (no de una sola compañía).
function renderCompanyButtons() {
  const data = currentData();
  hourCompanyCountVip.textContent = sumCompanyPatients(data, "vip");
  hourCompanyCountFsfb.textContent = sumCompanyPatients(data, "fsfb");
  hourCompanyCountPoliza.textContent = sumCompanyPatients(data, "poliza");
  tubeCompanyCountVip.textContent = sumCompanyTubes(data, "vip");
  tubeCompanyCountFsfb.textContent = sumCompanyTubes(data, "fsfb");
  tubeCompanyCountPoliza.textContent = sumCompanyTubes(data, "poliza");

  ensurePickupsToday(data);
  renderPickupSummary(data);
  undoPickupBtn.hidden = !(Array.isArray(data.pickupLog) && data.pickupLog.length > 0);
}

// Un renglón por cada recogida ya enviada hoy (hora, pacientes, tubos),
// más una línea avisando que lo nuevo será la siguiente — mucho más
// claro que dos frases sueltas.
function ordinalEs(n) {
  return `${n}ª`;
}

function renderPickupSummary(data) {
  const log = Array.isArray(data.pickupLog) ? data.pickupLog : [];
  if (log.length === 0) {
    pickupSummary.hidden = true;
    pickupSummary.innerHTML = "";
    return;
  }
  pickupSummary.hidden = false;

  const rows = log.map((p, idx) => {
    const d = p.sentAt ? new Date(p.sentAt) : null;
    const timeLabel = d ? formatTime(d.getHours(), d.getMinutes()) : "";
    return `
      <div class="pickup-summary-row">
        <span class="pickup-summary-label">✅ ${ordinalEs(idx + 1)} recogida${timeLabel ? " — " + timeLabel : ""}</span>
        <span class="pickup-summary-nums">👥 ${p.patientCount || 0} · 🧪 ${p.tubeCount || 0}</span>
      </div>`;
  });

  const pendingNew = data.hours.filter(h => h.selected && !h.pickup).length
    + data.extras.filter(e => e.company && e.time && !e.pickup).length;
  const nextLine = pendingNew > 0
    ? `<div class="pickup-summary-next">🕓 Lo nuevo que marques será la ${ordinalEs(log.length + 1)} recogida</div>`
    : "";

  pickupSummary.innerHTML = rows.join("") + nextLine;
}

// Chips de horas: las 13 franjas fijas en un solo grupo, una compañía a
// la vez. Toque normal marca recibido; el ✕ de la esquina cancela; si ya
// la tiene otra compañía, se ve apagada y avisa en vez de cambiarla.
function renderHourChips(company) {
  tubeCompanyWarning.hidden = true;
  const data = currentData();
  const currentIdx = findCurrentSlotIndex(data.hours);
  hourChipsGrid.innerHTML = "";
  let countMine = 0;

  data.hours.forEach((slot, i) => {
    const ownedByOther = (slot.selected || slot.cancelled) && slot.company && slot.company !== company;
    const isMine = slot.company === company;
    if (isMine && slot.selected) countMine++;

    const wrap = document.createElement("div");
    wrap.className = "hour-chip-wrap"
      + (isMine && slot.selected ? " is-set" : "")
      + (isMine && slot.cancelled ? " is-cancelled" : "")
      + (isMine && slot.pickup ? " is-reported" : "")
      + (i === currentIdx ? " is-now" : "")
      + (i === lastToggledHourIndex ? " pop" : "")
      + (ownedByOther ? " locked" : "");
    wrap.style.setProperty("--co-color", `var(--${company})`);

    const ownerLabel = ownedByOther ? (TUBE_COMPANY_META[slot.company]?.label || slot.company) : null;
    function tryClaim(action) {
      if (ownedByOther) {
        showToast(`Esta hora ya está marcada para ${ownerLabel}. Quítala ahí primero.`, 3200);
        return;
      }
      action();
    }

    const chipBtn = document.createElement("button");
    chipBtn.type = "button";
    chipBtn.className = "hour-chip";
    chipBtn.textContent = slot.time;
    chipBtn.title = ownedByOther ? `Tomada por ${ownerLabel}` : (isMine && slot.selected ? "Recibido — toca para deshacer" : "Marcar como recibido");
    chipBtn.addEventListener("click", () => tryClaim(() => {
      const nowSelected = !(isMine && slot.selected);
      data.hours[i].selected = nowSelected;
      data.hours[i].company = company;
      if (nowSelected) data.hours[i].cancelled = false;
      lastToggledHourIndex = i;
      saveState();
      renderCompanyButtons();
      renderHourChips(company);
      renderPreview();
    }));

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "hour-chip-cancel";
    cancelBtn.textContent = "✕";
    cancelBtn.title = ownedByOther ? `Tomada por ${ownerLabel}` : (isMine && slot.cancelled ? "Cancelado — toca para deshacer" : "Marcar como cancelado");
    cancelBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      tryClaim(() => {
        const nowCancelled = !(isMine && slot.cancelled);
        data.hours[i].cancelled = nowCancelled;
        data.hours[i].company = company;
        if (nowCancelled) data.hours[i].selected = false;
        lastToggledHourIndex = i;
        saveState();
        renderCompanyButtons();
        renderHourChips(company);
        renderPreview();
      });
    });

    wrap.appendChild(chipBtn);
    wrap.appendChild(cancelBtn);

    if (isMine && slot.pickup) {
      const badge = document.createElement("span");
      badge.className = "hour-chip-count is-sent";
      badge.textContent = `R${slot.pickup}`;
      badge.title = `Ya se envió en la recogida ${slot.pickup}`;
      wrap.appendChild(badge);
    } else if (isMine && (slot.selected || slot.cancelled)) {
      const badge = document.createElement("button");
      badge.type = "button";
      badge.className = "hour-chip-count" + (slot.count > 1 ? " active" : "");
      badge.textContent = `×${slot.count || 1}`;
      badge.title = "Toca para sumar otro paciente a esta misma hora (×2, ×3)";
      badge.addEventListener("click", (e) => {
        e.stopPropagation();
        const current = data.hours[i].count || 1;
        data.hours[i].count = current >= 3 ? 1 : current + 1;
        lastToggledHourIndex = i;
        saveState();
        renderCompanyButtons();
        renderHourChips(company);
        renderPreview();
      });
      wrap.appendChild(badge);
    }

    hourChipsGrid.appendChild(wrap);
  });

  lastToggledHourIndex = null;
  hourChipsBadge.textContent = `${countMine}/${data.hours.length}`;
  renderHourCompanyExtras(company);
}

function renderHourCompanyExtras(company) {
  const data = currentData();
  hourCompanyExtraList.innerHTML = "";
  data.extras.forEach((extra, i) => {
    if (extra.company !== company) return;
    const row = document.createElement("div");
    row.className = "extra-row";

    const timeInput = document.createElement("input");
    timeInput.type = "time";
    timeInput.value = extra.time || "";
    timeInput.addEventListener("change", () => {
      data.extras[i].time = timeInput.value;
      saveState();
      renderPreview();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "del-btn";
    delBtn.title = "Eliminar";
    delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M6 7h12l-1 14H7L6 7zm3-4h6l1 2h4v2H2V5h4l1-2z"/></svg>`;
    delBtn.addEventListener("click", () => {
      data.extras.splice(i, 1);
      saveState();
      renderCompanyButtons();
      renderHourCompanyExtras(company);
      renderPreview();
    });

    row.appendChild(timeInput);
    row.appendChild(delBtn);
    hourCompanyExtraList.appendChild(row);
  });
}

hourCompanyAddExtraBtn.addEventListener("click", () => {
  if (!openCompany) return;
  const data = currentData();
  data.extras.push({ time: "", company: openCompany, pickup: null, id: nextExtraId() });
  saveState();
  renderHourCompanyExtras(openCompany);
});

function renderHours() {
  renderCompanyButtons();
  if (openCompany) {
    renderHourChips(openCompany);
    renderTubeCompanyGrid(openCompany);
  }
}

function renderExtras() {
  renderHours();
}

// ---------------- Render: Tubos (dos acordeones) ----------------
// Toque normal = suma/resta de a 1 (preciso). Mantener presionado = repite
// solo, cada vez más rápido, para contar cantidades grandes sin tocar
// muchas veces. Mientras se mantiene presionado se actualiza el número
// directamente en el DOM (sin reconstruir la lista) para no perder el
// botón que se está tocando; el guardado y el re-render completo (con el
// "pop" de feedback) ocurren al soltar.
// Burbuja flotante que muestra el número grande ARRIBA del dedo mientras
// se mantiene presionado, para que el dedo nunca tape el conteo.
let holdBubble = null;

function showHoldBubble(btn, text) {
  if (!holdBubble) {
    holdBubble = document.createElement("div");
    holdBubble.className = "hold-bubble";
    document.body.appendChild(holdBubble);
  }
  const rect = btn.getBoundingClientRect();
  holdBubble.style.left = (rect.left + rect.width / 2) + "px";
  holdBubble.style.top = rect.top + "px";
  holdBubble.textContent = text;
  holdBubble.classList.add("show");
}

function updateHoldBubble(text) {
  if (holdBubble && holdBubble.classList.contains("show")) {
    holdBubble.textContent = text;
  }
}

function hideHoldBubble() {
  if (holdBubble) holdBubble.classList.remove("show");
}

function bindHoldStepper(btn, step, getCount, setCount, valueEl, totalEl, getTotal, onRelease) {
  let holdTimeout = null;
  let holdInterval = null;
  let changed = false;

  function tick() {
    setCount(Math.max(0, getCount() + step));
    valueEl.textContent = getCount();
    if (totalEl) totalEl.textContent = `Total: ${getTotal()}`;
    updateHoldBubble(String(getCount()));
    changed = true;
  }

  function start(e) {
    e.preventDefault();
    // "captura" el puntero: el mantener-presionado no se corta si el
    // dedo/mouse se mueve un poco fuera del botón mientras se sostiene
    try { btn.setPointerCapture(e.pointerId); } catch (err) { /* no soportado, sigue igual */ }
    tick();
    showHoldBubble(btn, String(getCount()));
    holdTimeout = setTimeout(() => {
      holdInterval = setInterval(tick, 100);
    }, 420);
  }

  function stop() {
    clearTimeout(holdTimeout);
    clearInterval(holdInterval);
    holdTimeout = null;
    holdInterval = null;
    hideHoldBubble();
    if (changed) {
      changed = false;
      onRelease();
    }
  }

  btn.addEventListener("pointerdown", start);
  btn.addEventListener("pointerup", stop);
  btn.addEventListener("pointercancel", stop);
}

const TUBE_COMPANY_META = {
  vip:    { label: "VIP",    emoji: "🔴" },
  fsfb:   { label: "FSFB",   emoji: "🔵" },
  poliza: { label: "Poliza", emoji: "🟡" },
};

function sumCompanyTubes(data, company) {
  let n = 0;
  TUBOS.forEach(tb => { n += data.tubes[tb.key][company] || 0; });
  (data.customTubes || []).forEach(c => { if (c.company === company && !c.pickup) n += c.qty || 0; });
  return n;
}

// Cuadrícula de los 10 tipos de tubo, con un solo contador cada uno,
// escogida para la compañía que se abrió (VIP, FSFB o Poliza).
function renderTubeCompanyGrid(company) {
  tubeCompanyWarning.hidden = true;
  const data = currentData();
  const meta = TUBE_COMPANY_META[company];
  tubeCompanyModalTitle.textContent = `${meta.emoji} ${meta.label}`;
  tubeCompanyModal.classList.remove("co-vip", "co-fsfb", "co-poliza");
  tubeCompanyModal.classList.add(`co-${company}`);
  tubeCompanyPapeleriaWrap.hidden = company !== "poliza";
  if (company === "poliza") renderPapeleria();
  tubeCompanyBadge.textContent = sumCompanyTubes(data, company);
  tubeCompanyGrid.innerHTML = "";

  TUBOS.forEach(tb => {
    const counts = data.tubes[tb.key];
    const qty = counts[company] || 0;
    const active = qty > 0;

    const tile = document.createElement("div");
    tile.className = "tube-co-tile" + (active ? " active" : "")
      + (lastToggledTube && lastToggledTube.key === tb.key && lastToggledTube.company === company ? " pop" : "");
    tile.style.setProperty("--co-color", `var(--${company})`);
    tile.innerHTML = `
      ${active ? `<div class="tube-co-badge">${qty}</div>` : ""}
      <div class="tube-co-emoji">${tb.emoji}</div>
      <div class="tube-co-label">${tb.key}</div>
      <div class="tube-co-controls">
        <button type="button" class="tube-co-step minus">−</button>
        <span class="tube-co-value">${qty}</span>
        <button type="button" class="tube-co-step plus">+</button>
      </div>`;

    const valueEl = tile.querySelector(".tube-co-value");
    const onRelease = () => {
      lastToggledTube = { key: tb.key, company };
      saveState();
      renderCompanyButtons();
      renderTubeCompanyGrid(company);
      renderPreview();
    };

    bindHoldStepper(
      tile.querySelector(".minus"), -1,
      () => counts[company], (v) => { counts[company] = v; },
      valueEl, null, () => counts[company], onRelease
    );
    bindHoldStepper(
      tile.querySelector(".plus"), 1,
      () => counts[company], (v) => { counts[company] = v; },
      valueEl, null, () => counts[company], onRelease
    );

    tubeCompanyGrid.appendChild(tile);
  });

  lastToggledTube = null;
  renderTubeCompanyCustomList(company);
}

function escapeHtmlTube(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Lista de "otros" que se agregaron a mano para esta compañía (texto libre
// + cantidad) — se muestran debajo de la cuadrícula fija de tubos.
function renderTubeCompanyCustomList(company) {
  const data = currentData();
  const items = data.customTubes.filter(c => c.company === company);
  if (items.length === 0) {
    tubeCompanyCustomList.innerHTML = "";
    return;
  }
  tubeCompanyCustomList.innerHTML = items.map(c => `
    <div class="tube-custom-row">
      <span class="tube-custom-label">${escapeHtmlTube(c.label)} ×${c.qty}</span>
      <button type="button" class="del-btn tube-custom-del" data-id="${c.id}" title="Eliminar">
        <svg viewBox="0 0 24 24" width="15" height="15"><path fill="currentColor" d="M6 7h12l-1 14H7L6 7zm3-4h6l1 2h4v2H2V5h4l1-2z"/></svg>
      </button>
    </div>
  `).join("");

  tubeCompanyCustomList.querySelectorAll(".tube-custom-del").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      data.customTubes = data.customTubes.filter(c => c.id !== id);
      saveState();
      renderCompanyButtons();
      renderTubeCompanyCustomList(company);
      renderPreview();
    });
  });
}

// ---------------- Sub-modal "Otro": texto libre + cantidad, por compañía ----------------
let customTubeQty = 1;
let customTubeTargetCompany = null;

function openCustomTubeModal(company) {
  customTubeTargetCompany = company;
  customTubeLabelInput.value = "";
  customTubeQty = 1;
  customTubeQtyValue.textContent = "1";
  customTubeModal.hidden = false;
  customTubeLabelInput.focus();
}

function closeCustomTubeModal() {
  customTubeModal.hidden = true;
  customTubeTargetCompany = null;
}

tubeCompanyAddOtroBtn.addEventListener("click", () => {
  if (openCompany) openCustomTubeModal(openCompany);
});
customTubeModalClose.addEventListener("click", closeCustomTubeModal);
customTubeModal.addEventListener("click", (e) => {
  if (e.target === customTubeModal) closeCustomTubeModal();
});
customTubeQtyMinus.addEventListener("click", () => {
  customTubeQty = Math.max(1, customTubeQty - 1);
  customTubeQtyValue.textContent = customTubeQty;
});
customTubeQtyPlus.addEventListener("click", () => {
  customTubeQty += 1;
  customTubeQtyValue.textContent = customTubeQty;
});
customTubeAddBtn.addEventListener("click", () => {
  const label = customTubeLabelInput.value.trim();
  if (!label) { customTubeLabelInput.focus(); return; }
  const data = currentData();
  if (!Array.isArray(data.customTubes)) data.customTubes = [];
  data.customTubes.push({
    id: nextCustomTubeId(),
    company: customTubeTargetCompany,
    label,
    qty: customTubeQty,
    pickup: null,
  });
  saveState();
  const company = customTubeTargetCompany;
  closeCustomTubeModal();
  renderCompanyButtons();
  renderTubeCompanyCustomList(company);
  renderPreview();
});
customTubeLabelInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") customTubeAddBtn.click();
});

// Si esta compañía tiene menos tubos pendientes que pacientes pendientes,
// devuelve el mensaje de aviso; si está bien, devuelve null. Los
// cancelados no cuentan como pacientes aquí.
function checkCompanyShortfall(data, company) {
  const pendingReceived = data.hours.filter(h => h.selected && !h.pickup && h.company === company)
    .concat(data.extras.filter(e => e.company === company && e.time && !e.pickup));

  const patientCount = pendingReceived.reduce((sum, p) => sum + (p.count || 1), 0);

  let tubeCount = 0;
  TUBOS.forEach(tb => { tubeCount += data.tubes[tb.key][company] || 0; });
  data.customTubes.forEach(c => { if (!c.pickup && c.company === company) tubeCount += c.qty || 0; });

  if (patientCount === 0 && tubeCount === 0) return null;

  if (tubeCount > 0 && patientCount === 0) {
    return `Tienes ${tubeCount} tubo${tubeCount > 1 ? "s" : ""} contado${tubeCount > 1 ? "s" : ""} pero ninguna hora marcada como recibida — marca al menos una antes de salir.`;
  }

  if (tubeCount < patientCount) {
    const faltan = patientCount - tubeCount;
    return `Te faltan tubos: ${patientCount} paciente${patientCount > 1 ? "s" : ""} pero solo ${tubeCount} tubo${tubeCount !== 1 ? "s" : ""} — agrega ${faltan} más antes de salir.`;
  }
  return null;
}

function openTubeCompanyModal(company) {
  openCompany = company;
  tubeCompanyWarning.hidden = true;
  renderHourChips(company);
  renderTubeCompanyGrid(company);
  tubeCompanyModal.hidden = false;
}

function closeTubeCompanyModal() {
  tubeCompanyModal.hidden = true;
  tubeCompanyWarning.hidden = true;
  openCompany = null;
}

tubeCompanyBtnVip.addEventListener("click", () => openTubeCompanyModal("vip"));
tubeCompanyBtnFsfb.addEventListener("click", () => openTubeCompanyModal("fsfb"));
tubeCompanyBtnPoliza.addEventListener("click", () => openTubeCompanyModal("poliza"));
tubeCompanyModalClose.addEventListener("click", closeTubeCompanyModal);
tubeCompanyModalDone.addEventListener("click", () => {
  const data = currentData();
  const warning = checkCompanyShortfall(data, openCompany);
  if (warning) {
    tubeCompanyWarning.textContent = `⚠️ ${warning}`;
    tubeCompanyWarning.hidden = false;
    return;
  }
  closeTubeCompanyModal();
});
tubeCompanyModal.addEventListener("click", (e) => {
  if (e.target === tubeCompanyModal) closeTubeCompanyModal();
});

function renderTubes() {
  renderHours();
}

// ---------------- Render: Papelería para doctores ----------------
function renderPapeleria() {
  const data = currentData();
  papeleriaList.innerHTML = "";
  data.papeleria.forEach((item, i) => {
    const row = document.createElement("div");
    row.className = "papeleria-row";

    const tipoInput = document.createElement("input");
    tipoInput.type = "text";
    tipoInput.setAttribute("list", "papeleriaSugerencias");
    tipoInput.placeholder = "Tipo de documento (ej: Electrocardiograma)";
    tipoInput.value = item.tipo || "";
    tipoInput.addEventListener("input", () => {
      data.papeleria[i].tipo = tipoInput.value;
      saveState();
      renderPreview();
    });

    const subRow = document.createElement("div");
    subRow.className = "papeleria-sub";

    const doctorInput = document.createElement("input");
    doctorInput.type = "text";
    doctorInput.placeholder = "Doctor(a) que entrega";
    doctorInput.value = item.doctor || "";
    doctorInput.addEventListener("input", () => {
      data.papeleria[i].doctor = doctorInput.value;
      saveState();
      renderPreview();
    });

    const qtyWrap = document.createElement("div");
    qtyWrap.className = "stepper-controls";
    qtyWrap.innerHTML = `
      <button type="button" class="step-btn minus">–</button>
      <span class="step-value">${item.cantidad || 1}</span>
      <button type="button" class="step-btn plus">+</button>`;
    qtyWrap.querySelector(".minus").addEventListener("click", () => {
      data.papeleria[i].cantidad = Math.max(1, (data.papeleria[i].cantidad || 1) - 1);
      saveState(); renderPapeleria(); renderPreview();
    });
    qtyWrap.querySelector(".plus").addEventListener("click", () => {
      data.papeleria[i].cantidad = (data.papeleria[i].cantidad || 1) + 1;
      saveState(); renderPapeleria(); renderPreview();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "del-btn";
    delBtn.title = "Eliminar";
    delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M6 7h12l-1 14H7L6 7zm3-4h6l1 2h4v2H2V5h4l1-2z"/></svg>`;
    delBtn.addEventListener("click", () => {
      data.papeleria.splice(i, 1);
      saveState(); renderPapeleria(); renderPreview();
    });

    subRow.appendChild(doctorInput);
    subRow.appendChild(qtyWrap);
    subRow.appendChild(delBtn);

    row.appendChild(tipoInput);
    row.appendChild(subRow);
    papeleriaList.appendChild(row);
  });
}

addPapeleriaBtn.addEventListener("click", () => {
  const data = currentData();
  data.papeleria.push({ tipo: "", doctor: "", cantidad: 1, pickup: null });
  saveState();
  renderPapeleria();
});

// ---------------- Mensaje / preview ----------------
function companyLabel(key) {
  const found = COMPANIES.find(c => c.key === key);
  return found ? found.label : key;
}

function companyEmoji(key) {
  const found = COMPANIES.find(c => c.key === key);
  return found ? found.emoji : "";
}

function todayLabel() {
  const raw = new Date().toLocaleDateString("es-CO", {
    weekday: "long", day: "numeric", month: "long",
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

// Hora exacta (solo hora y minutos, hora de Colombia), en el mismo
// formato "6:45 AM" que ya usa el resto de la app.
function nowTimeLabel() {
  const now = new Date();
  return formatTime(now.getHours(), now.getMinutes());
}

function buildMessage(data, opts) {
  opts = opts || {};
  const forSend = !!opts.forSend;
  data = data || currentData();
  const auxName = currentAuxName();

  // en la vista previa del día se suman los tubos ya enviados en recogidas
  // pasadas + lo que llevas contado ahora; al enviar, solo se reporta lo
  // que llevas contado en este momento (la recogida actual)
  const tubesSource = forSend ? data.tubes : mergeTubeCounts(data.tubesReported, data.tubes);

  const relevantHours = forSend
    ? data.hours.filter(h => h.selected && !h.pickup)
    : data.hours.filter(h => h.selected);
  const relevantExtras = forSend
    ? data.extras.filter(e => e.company && e.time && !e.pickup)
    : data.extras.filter(e => e.company && e.time);
  const relevantCancelled = forSend
    ? data.hours.filter(h => h.cancelled && !h.cancelReported)
    : data.hours.filter(h => h.cancelled);
  const relevantCustomTubes = forSend
    ? data.customTubes.filter(c => !c.pickup)
    : data.customTubes.slice();

  const lines = [];
  lines.push("📋 *Reporte de recepción de muestras*");
  lines.push(`📅 ${todayLabel()} — 🕐 ${nowTimeLabel()}`);
  lines.push(`👤 Auxiliar: ${auxName}`);
  lines.push("⏰ *Horas:*");

  const hourLine = h => Array.from({ length: h.count > 1 ? h.count : 1 }, () =>
    `• ${h.time} — ${companyEmoji(h.company)} ${companyLabel(h.company).toUpperCase()}`
  );

  if (relevantHours.length === 0 && relevantExtras.length === 0) {
    lines.push(forSend ? "• Nada nuevo por reportar" : "• Sin horas marcadas");
  } else if (forSend) {
    // reporte de una sola recogida (la actual): lista simple, sin agrupar
    relevantHours.forEach(h => {
      hourLine(h).forEach(l => lines.push(l));
    });
    relevantExtras.forEach(e => {
      lines.push(`• ${formatExtraTime(e.time)} — ${companyEmoji(e.company)} ${companyLabel(e.company).toUpperCase()} (extra)`);
    });
  } else {
    // vista previa completa del día: agrupar por número de recogida;
    // lo marcado pero aún no enviado queda como "pendiente"
    const groups = {};
    const pendingLines = [];

    relevantHours.forEach(h => {
      const linesForHour = hourLine(h);
      if (h.pickup) { (groups[h.pickup] = groups[h.pickup] || []).push(...linesForHour); }
      else pendingLines.push(...linesForHour);
    });
    relevantExtras.forEach(e => {
      const line = `• ${formatExtraTime(e.time)} — ${companyEmoji(e.company)} ${companyLabel(e.company).toUpperCase()} (extra)`;
      if (e.pickup) { (groups[e.pickup] = groups[e.pickup] || []).push(line); }
      else pendingLines.push(line);
    });

    const pickupNums = Object.keys(groups).map(Number).sort((a, b) => a - b);
    const multiPickup = pickupNums.length > 1 || (pickupNums.length >= 1 && pendingLines.length > 0);

    if (!multiPickup) {
      const only = pickupNums.length ? groups[pickupNums[0]] : [];
      [...only, ...pendingLines].forEach(l => lines.push(l));
    } else {
      pickupNums.forEach(num => {
        lines.push(`🔁 *Recogida ${num}:*`);
        groups[num].forEach(l => lines.push(l));
      });
      if (pendingLines.length) {
        const nextNum = (pickupNums[pickupNums.length - 1] || 0) + 1;
        lines.push(`🕓 *Sin enviar aún (será la recogida ${nextNum}):*`);
        pendingLines.forEach(l => lines.push(l));
      }
    }
  }

  if (relevantCancelled.length > 0) {
    lines.push("❌ *Cancelados:*");
    relevantCancelled.forEach(h => {
      const times = h.count > 1 ? h.count : 1;
      for (let k = 0; k < times; k++) {
        lines.push(`• ${h.time} — ${companyEmoji(h.company)} ${companyLabel(h.company).toUpperCase()}`);
      }
    });
  }

  lines.push("🧪 *Tubos recibidos:*");
  const tubesWithTotal = TUBOS.map(tb => {
    const c = tubesSource[tb.key];
    return { ...tb, total: c.vip + c.fsfb + c.poliza };
  }).filter(tb => tb.total > 0);

  if (tubesWithTotal.length === 0 && relevantCustomTubes.length === 0) {
    lines.push("• Sin tubos registrados");
  } else {
    tubesWithTotal.forEach(tb => {
      lines.push(`${tb.emoji} ${tb.key}: ${tb.total}`);
    });
    const customByLabel = {};
    relevantCustomTubes.forEach(c => { customByLabel[c.label] = (customByLabel[c.label] || 0) + c.qty; });
    Object.entries(customByLabel).forEach(([label, qty]) => {
      lines.push(`📝 ${label}: ${qty}`);
    });
  }

  const patientTotals = { vip: 0, fsfb: 0, poliza: 0 };
  relevantHours.forEach(h => { patientTotals[h.company] += (h.count || 1); });
  relevantExtras.forEach(e => patientTotals[e.company]++);

  const tubeTotals = { vip: 0, fsfb: 0, poliza: 0 };
  TUBOS.forEach(tb => {
    const c = tubesSource[tb.key];
    tubeTotals.vip += c.vip;
    tubeTotals.fsfb += c.fsfb;
    tubeTotals.poliza += c.poliza;
  });
  relevantCustomTubes.forEach(c => { tubeTotals[c.company] += c.qty; });

  const patientLine = COMPANIES
    .filter(c => patientTotals[c.key] > 0)
    .map(c => `${c.emoji} ${c.label}: ${patientTotals[c.key]}`)
    .join("\n");

  const tubeBlocks = COMPANIES
    .filter(c => tubeTotals[c.key] > 0)
    .map(c => {
      const fixedDetail = TUBOS
        .filter(tb => tubesSource[tb.key][c.key] > 0)
        .map(tb => `   ${tb.emoji} ${tb.key}: ${tubesSource[tb.key][c.key]}`);
      const customDetail = relevantCustomTubes
        .filter(ct => ct.company === c.key)
        .map(ct => `   📝 ${ct.label}: ${ct.qty}`);
      const detail = [...fixedDetail, ...customDetail].join("\n");
      return `${c.emoji} ${c.label} — Total: ${tubeTotals[c.key]}\n${detail}`;
    });

  lines.push("📊 *Totales por compañía:*");
  lines.push("👥 Pacientes:");
  lines.push(patientLine || "• sin datos");
  lines.push("🧪 Tubos:");
  lines.push(tubeBlocks.length ? tubeBlocks.join("\n") : "• sin datos");

  const papeleriaItems = forSend
    ? data.papeleria.filter(p => p.tipo && p.tipo.trim() && !p.pickup)
    : data.papeleria.filter(p => p.tipo && p.tipo.trim());
  if (papeleriaItems.length > 0) {
    lines.push("📄 *Papelería recibida de doctores:*");
    papeleriaItems.forEach(p => {
      const doc = p.doctor && p.doctor.trim() ? ` — de ${p.doctor.trim()}` : "";
      lines.push(`• ${p.tipo.trim()} x${p.cantidad || 1}${doc}`);
    });
  }

  return lines.join("\n");
}

function formatExtraTime(t) {
  if (!t) return "--:--";
  const [hStr, mStr] = t.split(":");
  let h = parseInt(hStr, 10);
  const period = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${period}`;
}

function computeCounts() {
  const data = currentData();
  const markedHours = data.hours.filter(h => h.selected);
  const markedExtras = data.extras.filter(e => e.company && e.time);
  const patientTotal = markedHours.reduce((sum, h) => sum + (h.count || 1), 0) + markedExtras.length;

  let tubeTotal = 0;
  TUBOS.forEach(tb => {
    const current = data.tubes[tb.key];
    const reported = data.tubesReported[tb.key];
    tubeTotal += current.vip + current.fsfb + current.poliza + reported.vip + reported.fsfb + reported.poliza;
  });
  data.customTubes.forEach(c => { tubeTotal += c.qty || 0; });

  return { patientTotal, tubeTotal };
}

// Nombre legible para una clave de auxiliar guardada (usada en el resumen del día)
function labelForAuxKey(key) {
  if (key === "custom") return "Otro / doctor";
  if (key.startsWith("fixed:")) return key.slice(6);
  return key;
}

// Suma pacientes y tubos de TODOS los auxiliares con datos de HOY.
// Si un auxiliar no se ha abierto hoy, sus datos guardados son de un día
// anterior y todavía no se reiniciaron (el reinicio es perezoso, ocurre
// al entrar a esa persona) — por eso aquí se filtran explícitamente por
// activeDate, para no sumar números viejos por accidente.
function buildDailySummary() {
  const today = localDateKey();
  const rows = [];
  let grandPatients = 0;
  let grandTubes = 0;

  Object.keys(state.byAux).forEach(key => {
    const d = state.byAux[key];
    if (!d || d.activeDate !== today) return;

    const patientTotal = d.hours.filter(h => h.selected).reduce((sum, h) => sum + (h.count || 1), 0)
      + d.extras.filter(e => e.company && e.time).length;

    let tubeTotal = 0;
    TUBOS.forEach(tb => {
      const c = d.tubes[tb.key];
      const r = d.tubesReported[tb.key];
      tubeTotal += c.vip + c.fsfb + c.poliza + r.vip + r.fsfb + r.poliza;
    });
    (d.customTubes || []).forEach(c => { tubeTotal += c.qty || 0; });

    if (patientTotal === 0 && tubeTotal === 0) return;

    rows.push({ name: labelForAuxKey(key), patientTotal, tubeTotal });
    grandPatients += patientTotal;
    grandTubes += tubeTotal;
  });

  rows.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { rows, grandPatients, grandTubes };
}

function renderSummaryModal() {
  const { rows, grandPatients, grandTubes } = buildDailySummary();

  if (rows.length === 0) {
    summaryContent.innerHTML = `<p class="summary-empty">Todavía no hay datos registrados hoy.</p>`;
    return;
  }

  const rowsHtml = rows.map(r => `
    <div class="summary-row">
      <span class="summary-name">${r.name}</span>
      <span class="summary-nums">👥 ${r.patientTotal} · 🧪 ${r.tubeTotal}</span>
    </div>`).join("");

  summaryContent.innerHTML = rowsHtml + `
    <div class="summary-row summary-total">
      <span class="summary-name">Total del día</span>
      <span class="summary-nums">👥 ${grandPatients} · 🧪 ${grandTubes}</span>
    </div>`;
}

function formatHistoryTime(ts) {
  return new Date(ts).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
}

// Se arma con el DOM (no innerHTML con texto interpolado) porque el
// reporte puede incluir texto libre que escribió el usuario (nombre de
// "Otro" auxiliar, doctor de papelería, detalle de "Otros" tubo, etc.)
function renderHistoryModal() {
  const data = currentData();
  historyContent.innerHTML = "";
  const reports = data.sentReports || [];

  if (reports.length === 0) {
    const p = document.createElement("p");
    p.className = "summary-empty";
    p.textContent = `Todavía no se ha copiado ni enviado nada hoy para ${currentAuxName()}.`;
    historyContent.appendChild(p);
    return;
  }

  reports.forEach(r => {
    const item = document.createElement("div");
    item.className = "history-item";

    const head = document.createElement("div");
    head.className = "history-item-head";

    const time = document.createElement("span");
    time.className = "history-time";
    time.textContent = "🕓 " + formatHistoryTime(r.sentAt);

    const copyAgainBtn = document.createElement("button");
    copyAgainBtn.type = "button";
    copyAgainBtn.className = "history-copy-btn";
    copyAgainBtn.textContent = "Copiar de nuevo";
    copyAgainBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(r.text);
      } catch (e) {
        const ta = document.createElement("textarea");
        ta.value = r.text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      buzz(90);
      showToast("Reporte copiado");
    });

    head.appendChild(time);
    head.appendChild(copyAgainBtn);

    const pre = document.createElement("pre");
    pre.className = "history-text";
    pre.textContent = r.text;

    item.appendChild(head);
    item.appendChild(pre);
    historyContent.appendChild(item);
  });
}

let lastStats = { patientTotal: -1, tubeTotal: -1 };

function renderStats() {
  const { patientTotal, tubeTotal } = computeCounts();
  const paxChanged = patientTotal !== lastStats.patientTotal && lastStats.patientTotal !== -1;
  const tubeChanged = tubeTotal !== lastStats.tubeTotal && lastStats.tubeTotal !== -1;

  statsStrip.innerHTML = `
    <div class="stat-chip stat-pax">
      <span class="stat-icon">👥</span>
      <div>
        <div class="stat-value${paxChanged ? " bump" : ""}">${patientTotal}</div>
        <div class="stat-label">Pacientes</div>
      </div>
    </div>
    <div class="stat-chip stat-tubes">
      <span class="stat-icon">🧪</span>
      <div>
        <div class="stat-value${tubeChanged ? " bump" : ""}">${tubeTotal}</div>
        <div class="stat-label">Tubos</div>
      </div>
    </div>`;

  lastStats = { patientTotal, tubeTotal };
}

function renderPreview() {
  const data = currentData();
  const hasData = state.auxIndex !== null
    || data.hours.some(h => h.selected)
    || data.extras.some(e => e.company && e.time)
    || Object.values(data.tubes).some(c => c.vip + c.fsfb + c.poliza > 0)
    || data.customTubes.length > 0
    || data.papeleria.some(p => p.tipo && p.tipo.trim());

  preview.textContent = buildMessage();
  preview.classList.toggle("is-empty", !hasData);
  renderStats();
}

// ---------------- Acciones ----------------
function showToast(msg, duration) {
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove("show"), duration || 1800);
}

// Vibración corta de confirmación. Solo funciona en Android/Chrome — iOS
// Safari no soporta la API de vibración, así que ahí simplemente no pasa nada.
function buzz(pattern) {
  if (navigator.vibrate) {
    try { navigator.vibrate(pattern || 120); } catch (e) {}
  }
}

// Guarda el texto exacto que se copió/envió, para poder consultarlo o
// volver a copiarlo después desde "Historial de reportes". Se guardan
// como máximo los últimos 30 por auxiliar para no crecer sin límite.
function logSentReport(data, text) {
  if (!Array.isArray(data.sentReports)) data.sentReports = [];
  data.sentReports.unshift({ text, sentAt: Date.now() });
  if (data.sentReports.length > 30) data.sentReports.length = 30;
}

copyBtn.addEventListener("click", async () => {
  const data = currentData();
  const warning = validateBeforeSend(data);
  if (warning) { showToast(warning, 3400); return; }
  const text = buildMessage(data, { forSend: true });
  logSentReport(data, text);
  const batch = registerSendBatch(data);
  saveState();
  renderAll();
  if (batch.pickupNum && window.ReporteSync) {
    window.ReporteSync.logPickupEvent(currentAuxKey(), currentAuxName(), pickupEventCounts(data, batch));
  }
  try {
    await navigator.clipboard.writeText(text);
    buzz(90);
    showToast("Reporte copiado");
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    buzz(90);
    showToast("Reporte copiado");
  }
});

sendBtn.addEventListener("click", () => {
  const data = currentData();
  const warning = validateBeforeSend(data);
  if (warning) { showToast(warning, 3400); return; }
  const text = buildMessage(data, { forSend: true });
  logSentReport(data, text);
  const batch = registerSendBatch(data);
  saveState();
  renderAll();
  if (batch.pickupNum && window.ReporteSync) {
    window.ReporteSync.logPickupEvent(currentAuxKey(), currentAuxName(), pickupEventCounts(data, batch));
  }
  if (currentAssignment && currentAssignment.auxName === currentAuxName() && window.ReporteSync) {
    window.ReporteSync.markAssignmentDone(currentAssignment.id);
    assignmentBanner.hidden = true;
  }
  buzz([80, 60, 80]);
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, "_blank");
});

resetBtn.addEventListener("click", () => {
  if (!confirm("¿Borrar TODOS los datos de este auxiliar (horas, tubos, papelería, historial de hoy)? No se puede deshacer.")) return;
  const key = currentAuxKey();
  if (key) delete state.byAux[key];
  state.auxIndex = null;
  state.customName = "";
  saveState();
  renderAll();
});

undoPickupBtn.addEventListener("click", () => {
  undoConfirmModal.hidden = false;
});
function closeUndoConfirmModal() {
  undoConfirmModal.hidden = true;
}
undoConfirmClose.addEventListener("click", closeUndoConfirmModal);
undoCancelBtn.addEventListener("click", closeUndoConfirmModal);
undoConfirmModal.addEventListener("click", (e) => {
  if (e.target === undoConfirmModal) closeUndoConfirmModal();
});
undoConfirmBtn.addEventListener("click", () => {
  const data = currentData();
  const undone = undoLastPickup(data);
  saveState();
  closeUndoConfirmModal();
  renderAll();
  if (undone) showToast("Última recogida deshecha");
});

// ---------------- Init ----------------
function renderAll() {
  renderAux();
  renderHours();
  renderExtras();
  renderTubes();
  renderPapeleria();
  renderPreview();
  startHandoffListener();
  if (dayResetHappened) {
    dayResetHappened = false;
    showToast("🗓️ Nuevo día — se reinició el reporte de " + currentAuxName(), 3200);
  }
}

renderAll();

// ---------------- Título del topbar: carrusel automático si no cabe ----------------
// Si "Reporte Logísticos" no entra completo (celular angosto, o los 4
// botones del topbar dejan poco espacio), en vez de cortarlo con "..."
// lo desliza de a poco para que se alcance a leer completo.
function setupTitleMarquee() {
  const h1 = document.querySelector(".topbar h1");
  const track = document.getElementById("titleTrack");
  if (!h1 || !track) return;
  track.classList.remove("marquee");
  track.style.removeProperty("--marquee-distance");
  const overflow = track.scrollWidth - h1.clientWidth;
  if (overflow > 4) {
    track.style.setProperty("--marquee-distance", `-${overflow + 6}px`);
    track.classList.add("marquee");
  }
}
window.addEventListener("load", () => {
  setupTitleMarquee();
  setTimeout(setupTitleMarquee, 400); // reintenta tras cargar la fuente Sora
});
window.addEventListener("resize", setupTitleMarquee);

// Refresca la marca de "hora actual" cada minuto, aunque el usuario no
// toque nada — así no se queda pegada en una franja vieja si la app se
// deja abierta un rato.
setInterval(() => { renderHours(); }, 60000);

// ---------------- PWA: service worker ----------------
// Banner "Hay una versión nueva": avisa cuando ya se descargó un update en
// segundo plano, en vez de dejar que la próxima recarga (o dos) la traiga
// sin avisar y alguien reporte un bug que ya estaba arreglado.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").then((reg) => {
      if (reg.waiting) mostrarBannerActualizacion(reg);
      reg.addEventListener("updatefound", () => {
        const nuevo = reg.installing;
        if (!nuevo) return;
        nuevo.addEventListener("statechange", () => {
          if (nuevo.state === "installed" && navigator.serviceWorker.controller) {
            mostrarBannerActualizacion(reg);
          }
        });
      });
    }).catch(() => {});
  });

  let recargandoPorActualizacion = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (recargandoPorActualizacion) return;
    recargandoPorActualizacion = true;
    window.location.reload();
  });
}

function mostrarBannerActualizacion(reg) {
  if (document.getElementById("appUpdateBanner")) return;
  const banner = document.createElement("div");
  banner.id = "appUpdateBanner";
  banner.className = "app-update-banner";
  banner.innerHTML = `<span>🔄 Hay una versión nueva de la app</span><button type="button">Actualizar</button>`;
  document.body.appendChild(banner);
  banner.querySelector("button").addEventListener("click", () => {
    if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
  });
}

// ---------------- PWA: instalación (botón + modal) ----------------
let deferredInstallPrompt = null;

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
}

function openInstallModal() {
  if (deferredInstallPrompt) {
    installModalAndroid.hidden = false;
    installModalIOS.hidden = true;
  } else {
    installModalAndroid.hidden = true;
    installModalIOS.hidden = false;
  }
  installModal.hidden = false;
}

function closeInstallModal(dismissForGood) {
  installModal.hidden = true;
  if (dismissForGood) {
    try { localStorage.setItem(INSTALL_DISMISS_KEY, "1"); } catch (e) {}
  }
}

if (!isStandalone()) {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    installBtn.hidden = false;
    maybeAutoShowInstall();
  });

  if (isIOS()) {
    installBtn.hidden = false;
    maybeAutoShowInstall();
  }
}

function maybeAutoShowInstall() {
  let dismissed = false;
  try { dismissed = !!localStorage.getItem(INSTALL_DISMISS_KEY); } catch (e) {}
  if (dismissed || isStandalone()) return;
  setTimeout(() => {
    if (!isStandalone()) openInstallModal();
  }, 1400);
}

installBtn.addEventListener("click", openInstallModal);

installConfirmBtn.addEventListener("click", async () => {
  if (!deferredInstallPrompt) { closeInstallModal(false); return; }
  deferredInstallPrompt.prompt();
  try { await deferredInstallPrompt.userChoice; } catch (e) {}
  deferredInstallPrompt = null;
  closeInstallModal(true);
  installBtn.hidden = true;
});

installModalClose.addEventListener("click", () => closeInstallModal(true));
installModalDismiss.addEventListener("click", () => closeInstallModal(true));
installModal.addEventListener("click", (e) => {
  if (e.target === installModal) closeInstallModal(true);
});

window.addEventListener("appinstalled", () => {
  installBtn.hidden = true;
  closeInstallModal(true);
});

// ---------------- Aviso antes de perder datos sin enviar ----------------
function hasUnsentData(data) {
  const pendingHours = data.hours.some(h => (h.selected && !h.pickup) || (h.cancelled && !h.cancelReported));
  const pendingExtras = data.extras.some(e => e.company && e.time && !e.pickup);
  const pendingTubes = TUBOS.some(tb => {
    const c = data.tubes[tb.key];
    return c.vip > 0 || c.fsfb > 0 || c.poliza > 0;
  });
  const pendingPapeleria = data.papeleria.some(p => p.tipo && p.tipo.trim() && !p.pickup);
  const pendingCustomTubes = data.customTubes.some(c => !c.pickup);
  return pendingHours || pendingExtras || pendingTubes || pendingPapeleria || pendingCustomTubes;
}

function anyUnsentDataToday() {
  const today = localDateKey();
  return Object.values(state.byAux).some(d => d.activeDate === today && hasUnsentData(d));
}

window.addEventListener("beforeunload", (e) => {
  if (anyUnsentDataToday()) {
    e.preventDefault();
    e.returnValue = "";
  }
});

// ---------------- Resumen del día ----------------
summaryBtn.addEventListener("click", () => {
  renderSummaryModal();
  summaryModal.hidden = false;
});
summaryModalClose.addEventListener("click", () => { summaryModal.hidden = true; });
summaryModal.addEventListener("click", (e) => {
  if (e.target === summaryModal) summaryModal.hidden = true;
});

historyBtn.addEventListener("click", () => {
  renderHistoryModal();
  historyModal.hidden = false;
});
historyModalClose.addEventListener("click", () => { historyModal.hidden = true; });
historyModal.addEventListener("click", (e) => {
  if (e.target === historyModal) historyModal.hidden = true;
});

// ---------------- Aviso de asignación del coordinador ----------------
// Muestra un aviso arriba de la app cuando el coordinador le asigna a
// este logístico una dirección/auxiliar. Se actualiza solo, sin recargar.
let currentAssignment = null;

function renderAssignmentBanner(list) {
  if (!list) return;
  const pending = list
    .filter(a => a.status !== "hecha")
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

  const a = pending[0] || null;
  currentAssignment = a;

  if (!a) {
    assignmentBanner.hidden = true;
    return;
  }

  assignmentBanner.hidden = false;
  assignmentBannerText.textContent = `Ve donde ${a.auxName}${a.hora ? " (" + a.hora + ")" : ""} — ${a.address}${a.solicitud ? " · N° " + a.solicitud : ""}${a.note ? " · " + a.note : ""}`;
  assignmentBannerTime.textContent = a.createdAt?.toMillis
    ? new Date(a.createdAt.toMillis()).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" })
    : "";

  const q = encodeURIComponent(a.address);
  assignmentBannerMaps.href = `https://www.google.com/maps/search/?api=1&query=${q}`;
  assignmentBannerWaze.href = `https://waze.com/ul?q=${q}&navigate=yes`;

  if (a.status === "pendiente" && window.ReporteSync) {
    window.ReporteSync.markAssignmentSeen(a.id);
  }
}

function startAssignmentListener() {
  if (!window.ReporteSync || !window.ReporteSync.getMyIdentity()) return;
  window.ReporteSync.listenMyAssignments(renderAssignmentBanner);
}

assignmentBannerDoneBtn.addEventListener("click", () => {
  if (!currentAssignment || !window.ReporteSync) return;
  window.ReporteSync.markAssignmentDone(currentAssignment.id);
  assignmentBanner.hidden = true;
  showToast("Asignación marcada como hecha");
});

// ---------------- Entrega del auxiliar (módulo de auxiliares) ----------------
// Se re-suscribe solo cuando cambia el auxiliar activo (no en cada
// renderAll). Al importar, cada paciente entregado se agrega como un
// "extra" (con la hora actual) y sus tubos se suman a la recogida
// pendiente — el logístico solo revisa y envía, como quedamos.
const handoffBanner = document.getElementById("handoffBanner");
const handoffBannerText = document.getElementById("handoffBannerText");
const handoffBannerImportBtn = document.getElementById("handoffBannerImportBtn");

let currentHandoffDocs = [];
let stopHandoffListener = null;
let handoffListenerAuxName = null;

function startHandoffListener() {
  if (!window.ReporteSync) return;
  const auxName = currentAuxName();
  if (auxName === handoffListenerAuxName) return;
  startRouteListener(auxName);
  if (stopHandoffListener) { stopHandoffListener(); stopHandoffListener = null; }
  handoffListenerAuxName = auxName;

  if (auxName === "(sin seleccionar)" || auxName === "(sin nombre)") {
    currentHandoffDocs = [];
    handoffBanner.hidden = true;
    return;
  }
  const myIdentity = window.ReporteSync.getMyIdentity();
  if (!myIdentity) { currentHandoffDocs = []; handoffBanner.hidden = true; return; }
  stopHandoffListener = window.ReporteSync.listenAuxiliarHandoffs(auxName, myIdentity.phone, (docs, meta) => {
    renderHandoffBanner(docs);
    // Sin señal / reconectando (ej. saliendo del ascensor): se avisa en vez
    // de dejar la pantalla quieta, hasta que llegue la respuesta del servidor.
    const sync = !!(meta && meta.fromCache) && navigator.onLine !== false;
    if (sync && !handoffSyncBusy && window.showBusy) { handoffSyncBusy = true; window.showBusy("Recibiendo entregas…"); }
    if (!sync && handoffSyncBusy && window.hideBusy) { handoffSyncBusy = false; window.hideBusy(); }
  });
}

// IDs ya importados (se guardan localmente) — si el "claimed" tarda en
// llegar de Firebase, el banner no vuelve a ofrecer lo mismo ni se importa
// dos veces.
const IMPORTED_HANDOFFS_KEY = "importedHandoffIds";
function loadImportedHandoffIds() {
  try { return new Set(JSON.parse(localStorage.getItem(IMPORTED_HANDOFFS_KEY) || "[]")); }
  catch (e) { return new Set(); }
}
function rememberImportedHandoffIds(ids) {
  try {
    const set = loadImportedHandoffIds();
    ids.forEach(id => set.add(id));
    localStorage.setItem(IMPORTED_HANDOFFS_KEY, JSON.stringify([...set].slice(-400)));
  } catch (e) {}
}
// Entregas repetidas del mismo paciente (por toques repetidos en
// "entregar") se juntan en una sola; todas se marcan reclamadas al importar.
function dedupeHandoffDocs(docs) {
  const done = loadImportedHandoffIds();
  const seen = new Map();
  (docs || []).forEach(d => {
    if (done.has(d.id)) return;
    const key = [d.patientName, d.company, d.time, d.cancelled ? 1 : 0, JSON.stringify(d.tubes || {})].join("|");
    if (!seen.has(key)) seen.set(key, { ...d, _allIds: [d.id] });
    else seen.get(key)._allIds.push(d.id);
  });
  return [...seen.values()];
}

let handoffImporting = false;
let handoffSyncBusy = false;

function renderHandoffBanner(docs) {
  const rawIds = (docs || []).map(d => d.id);
  currentHandoffDocs = dedupeHandoffDocs(docs);
  // Si lo único que quedaba eran duplicados ya importados, ciérralos en Firebase.
  if (currentHandoffDocs.length === 0 && rawIds.length > 0 && window.ReporteSync) {
    rawIds.forEach(id => window.ReporteSync.claimAuxiliarHandoff(id));
  }
  if (currentHandoffDocs.length === 0) { handoffBanner.hidden = true; return; }

  let vipPatients = 0, fsfbPatients = 0, cancelados = 0, tubeTotal = 0;
  currentHandoffDocs.forEach(d => {
    if (d.company === "fsfb") fsfbPatients++; else vipPatients++;
    if (d.cancelled) cancelados++;
    if (d.tubes) Object.values(d.tubes).forEach(q => { tubeTotal += q || 0; });
  });

  const totalPatients = currentHandoffDocs.length;
  const completados = totalPatients - cancelados;
  handoffBannerText.textContent =
    `${currentAuxName()} te entregó ${totalPatients} paciente${totalPatients !== 1 ? "s" : ""} `
    + `(${vipPatients} VIP, ${fsfbPatients} FSFB — ${completados} completado${completados !== 1 ? "s" : ""}, ${cancelados} cancelado${cancelados !== 1 ? "s" : ""}) `
    + `y ${tubeTotal} tubo${tubeTotal !== 1 ? "s" : ""}. `
    + `Tócalo para marcar las horas reales de tu recogida actual.`;
  handoffBanner.hidden = false;
}

// Los "extras" guardan la hora en formato 24h (mismo que <input type="time">);
function timeLabelToMinutes(label) {
  const m = String(label || "").match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  const period = m[3].toUpperCase();
  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return h * 60 + min;
}

// Marca la franja de hora fija más cercana a la que trae el paciente del
// auxiliar, como si el logístico la hubiera tocado a mano — nada de
// "extras". Si ya está tomada por la misma compañía, suma ×N en vez de
// pisarla; si está tomada por otra compañía, busca la siguiente más
// cercana libre. Solo si de verdad no queda ninguna, avisa que no cupo.
function claimHourSlotForHandoff(data, company, timeLabel, cancelled) {
  const targetMin = timeLabelToMinutes(timeLabel);
  if (targetMin === null) return false;

  const candidates = data.hours
    .map((h, i) => ({ i, diff: Math.abs((timeLabelToMinutes(h.time) ?? 0) - targetMin) }))
    .sort((a, b) => a.diff - b.diff);

  for (const c of candidates) {
    const h = data.hours[c.i];
    const free = !h.selected && !h.cancelled;
    if (free) {
      h.company = company;
      if (cancelled) h.cancelled = true;
      else h.selected = true;
      return true;
    }
    if (!cancelled && h.selected && h.company === company) {
      h.count = (h.count || 1) + 1;
      return true;
    }
  }
  return false;
}

handoffBannerImportBtn.addEventListener("click", () => {
  if (handoffImporting || currentHandoffDocs.length === 0) return;
  handoffImporting = true;                 // candado contra toques repetidos
  const data = currentData();
  const docsToClaim = currentHandoffDocs.slice();
  currentHandoffDocs = [];
  handoffBanner.hidden = true;             // se oculta al instante
  let sinCupo = 0;

  docsToClaim.forEach(d => {
    const ok = claimHourSlotForHandoff(data, d.company, d.time, !!d.cancelled);
    if (!ok) sinCupo++;
    Object.keys(d.tubes || {}).forEach(key => {
      if (!data.tubes[key]) return;
      data.tubes[key][d.company] = (data.tubes[key][d.company] || 0) + (d.tubes[key] || 0);
    });
  });

  const allIds = [];
  docsToClaim.forEach(d => (d._allIds || [d.id]).forEach(id => allIds.push(id)));
  rememberImportedHandoffIds(allIds);

  saveState();
  renderAll();
  showToast(
    sinCupo > 0
      ? `✅ Entrega importada — ${sinCupo} paciente${sinCupo !== 1 ? "s" : ""} no encontró franja libre, revisa las horas`
      : "✅ Entrega importada a tu recogida actual",
    3200
  );

  // En segundo plano y en paralelo: no frena nada.
  if (window.ReporteSync) {
    (window.withBusy ? window.withBusy : (x) => x)(Promise.all(allIds.map(id => window.ReporteSync.claimAuxiliarHandoff(id))), "Cerrando la entrega…")
      .catch(() => {})
      .finally(() => { handoffImporting = false; });
  } else {
    handoffImporting = false;
  }
});

// ---------------- Ruta del auxiliar en vivo (solo lectura) ----------------
// El auxiliar publica su ruta (auxiliarStatus) cada vez que cambia algo;
// acá se lee en tiempo real: etapa de cada paciente, direcciones, tubos,
// novedades y un estimado de cuánto le falta según su propio historial.
const auxRouteBar = document.getElementById("auxRouteBar");
const auxRouteOpenTitle = document.getElementById("auxRouteOpenTitle");
const auxRouteOpenSub = document.getElementById("auxRouteOpenSub");
const auxRouteModal = document.getElementById("auxRouteModal");
const auxRouteTitle = document.getElementById("auxRouteTitle");
const auxRouteLive = document.getElementById("auxRouteLive");
const auxRouteSummary = document.getElementById("auxRouteSummary");
const auxRouteList = document.getElementById("auxRouteList");
const auxRouteActions = document.getElementById("auxRouteActions");
const auxRouteNow = document.getElementById("auxRouteNow");
const auxRouteHero = document.getElementById("auxRouteHero");
const auxRouteNovedades = document.getElementById("auxRouteNovedades");
const auxRouteTimeline = document.getElementById("auxRouteTimeline");
const auxRouteTubos = document.getElementById("auxRouteTubos");
const TUBO_COLOR = {
  "Amarillo": ["🟡", "#e8b923"], "Lila": ["🟣", "#9b6fd6"], "Azul": ["🔵", "#3b82f6"], "Rojo": ["🔴", "#e5484d"],
  "Verde": ["🟢", "#16a34a"], "Azul rey": ["👑", "#1e3a8a"], "Transparente": ["⚪", "#9ca3af"], "Orina": ["💧", "#f97316"],
  "Orina 24h": ["🕐", "#84cc16"], "Saliva": ["💦", "#67c9d6"], "Materia fecal": ["💩", "#8b5e3c"], "Laminas": ["🩸", "#e07a9e"],
  "Hisopo nasal": ["👃", "#94a3b8"],
};
let stopPedidoListener = null;
let pedidoData = null;
const avisosEnviados = {};   // pacienteId -> hora en que se avisó

let stopRouteListener = null;
let routeListenerAux = null;
let routeData = null;        // último documento auxiliarStatus
let routeReceivedAt = 0;     // cuándo llegó (en este celular)
let etaModel = null;
let routeTicker = null;

function escRoute(t) {
  return String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function auxPhoneByName(name) {
  const map = (window.ReporteSync && window.ReporteSync.AUXILIARES_LAB) || {};
  const hit = Object.entries(map).find(([, info]) => info.name === name);
  return hit ? hit[0] : null;
}

function startRouteListener(auxName) {
  if (auxName === routeListenerAux) return;
  if (stopRouteListener) { stopRouteListener(); stopRouteListener = null; }
  routeListenerAux = auxName;
  routeData = null; etaModel = null; pedidoData = null;
  if (stopPedidoListener) { stopPedidoListener(); stopPedidoListener = null; }
  const phone = auxPhoneByName(auxName);
  if (!phone || !window.ReporteSync || !window.ReporteSync.listenAuxiliarRoute) {
    auxRouteBar.hidden = true;
    return;
  }
  auxRouteBar.hidden = false;
  const me = window.ReporteSync.getMyIdentity && window.ReporteSync.getMyIdentity();
  if (me && window.ReporteSync.listenSignal) {
    stopPedidoListener = window.ReporteSync.listenSignal("pedido", phone, me.phone, (d) => {
      pedidoData = d;
      if (!auxRouteModal.hidden) renderRouteModal();
    });
  }
  auxRouteOpenTitle.textContent = `🗺️ Ruta de ${auxName}`;
  auxRouteOpenSub.textContent = "Conectando…";
  stopRouteListener = window.ReporteSync.listenAuxiliarRoute(phone, (data, meta) => {
    routeData = data;
    if (!(meta && meta.fromCache && !data)) routeReceivedAt = Date.now();
    renderRouteBarSummary();
    if (!auxRouteModal.hidden) renderRouteModal();
  });
  // El historial (para estimar tiempos) se lee una sola vez por auxiliar.
  window.ReporteSync.getAuxiliarHistorySample(phone).then(hist => {
    etaModel = buildEtaModel(hist);
    renderRouteBarSummary();
    if (!auxRouteModal.hidden) renderRouteModal();
  });
}

function median(arr) {
  const a = arr.slice().sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function buildEtaModel(hist) {
  const ok = (hist || []).filter(h => h.estado === "listo" && h.duracionTotalMin > 0 && h.duracionTotalMin < 240);
  if (ok.length === 0) return null;
  const totTubes = ok.reduce((s, h) => s + (h.tubosTotal || 0), 0);
  const totExams = ok.reduce((s, h) => s + (h.examenesCount || 0), 0);
  return { visits: ok, tubesPerExam: totExams > 0 ? totTubes / totExams : null };
}

// Minutos esperados con esa cantidad de tubos: visitas con tubos iguales
// (±1); si hay pocas, se abre a ±2; si no, el promedio general.
function estimateMinutes(tubes) {
  if (!etaModel) return null;
  if (tubes != null && tubes > 0) {
    for (const tol of [1, 2]) {
      const near = etaModel.visits.filter(h => Math.abs((h.tubosTotal || 0) - tubes) <= tol).map(h => h.duracionTotalMin);
      if (near.length >= 3) return { min: Math.round(median(near)), n: near.length };
    }
  }
  const all = etaModel.visits.map(h => h.duracionTotalMin);
  return { min: Math.round(median(all)), n: all.length };
}

function routeStage(p) {
  if (p.estado === "cancelado") return { key: "cancelado", icon: "❌", label: "Cancelado" };
  if (p.estado === "listo" || p.horaSalida) return { key: "listo", icon: "✅", label: "Terminó" };
  if (p.horaToma) return { key: "toma", icon: "🩸", label: "Muestra tomada" };
  if (p.arriboPaciente) return { key: "paciente", icon: "🚪", label: "Con el paciente" };
  if (p.arriboSitio) return { key: "arribo", icon: "📍", label: "Llegó al sitio" };
  return { key: "pendiente", icon: "⏳", label: "Pendiente" };
}

function nowMinutesLocal() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function minToClock(mins) {
  const t = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60), m = t % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function routeTubes(p) {
  if (p.tubosTotal > 0) return { n: p.tubosTotal, est: false };
  if (etaModel && etaModel.tubesPerExam && p.examenesCount > 0) {
    return { n: Math.max(1, Math.round(p.examenesCount * etaModel.tubesPerExam)), est: true };
  }
  return null;
}

function routeAnalysis() {
  const pats = (routeData && routeData.patients) || [];
  let remaining = 0, hasEta = false;
  const nowM = nowMinutesLocal();
  const rows = pats.map(p => {
    const stage = routeStage(p);
    const tubes = routeTubes(p);
    const est = (stage.key === "pendiente" || stage.key === "arribo" || stage.key === "paciente" || stage.key === "toma")
      ? estimateMinutes(tubes ? tubes.n : null) : null;
    let left = null;
    if (est) {
      left = est.min;
      const t0 = timeLabelToMinutes(p.arriboSitio);
      if (stage.key !== "pendiente" && t0 !== null) {
        let el = nowM - t0; if (el < 0) el += 1440;
        left = Math.max(2, est.min - el);
      }
      remaining += left; hasEta = true;
    }
    return { p, stage, tubes, est, left };
  });
  return { rows, remaining, hasEta };
}

function renderRouteBarSummary() {
  if (!routeData) {
    auxRouteOpenSub.textContent = routeListenerAux && auxPhoneByName(routeListenerAux) ? "Aún no publica su ruta de hoy" : "";
    return;
  }
  const { rows } = routeAnalysis();
  const total = rows.length;
  const done = rows.filter(r => r.stage.key === "listo" || r.stage.key === "cancelado").length;
  const live = rows.find(r => ["arribo", "paciente", "toma"].includes(r.stage.key));
  auxRouteOpenSub.textContent = `${done}/${total} listos` + (live ? ` · ${live.stage.icon} ${live.stage.label}: ${(live.p.nombre || "").split(" ")[0]}` : "");
}

function renderRouteModal() {
  auxRouteTitle.textContent = `🗺️ Ruta de ${routeListenerAux || "auxiliar"}`;
  if (!routeData) {
    auxRouteLive.textContent = "Todavía no hay ruta publicada hoy.";
    auxRouteSummary.innerHTML = "";
    auxRouteList.innerHTML = "";
    return;
  }
  const secs = Math.max(0, Math.round((Date.now() - routeReceivedAt) / 1000));
  const upd = routeData.updatedAt && routeData.updatedAt.toDate ? routeData.updatedAt.toDate() : null;
  const ago = upd ? Math.max(0, Math.round((Date.now() - upd.getTime()) / 60000)) : null;
  auxRouteLive.textContent = ago != null
    ? `🟢 En vivo · última actualización del auxiliar hace ${ago < 1 ? "menos de 1" : ago} min`
    : `🟢 En vivo · recibido hace ${secs}s`;

  const { rows, remaining, hasEta } = routeAnalysis();
  const tl = buildTimeline(rows);
  renderRouteHero(rows, tl);
  renderRouteTiempos(rows, remaining, hasEta);
  renderRouteActions(rows);
  renderRouteNow(rows, tl);
  renderRouteNovedades(rows);
  renderRouteTubos(rows);
  renderRouteTimeline(rows, tl);
  auxRouteList.innerHTML = rows.map((r, i) => {
    const p = r.p;
    const q = encodeURIComponent((p.direccion || "").replace(/\s+/g, " ").trim() + ", Bogotá, Colombia");
    const tag = p.tomaTipo ? ` <span class="aux-route-tag">${p.tomaTipo === "pre" ? "PRE" : "POST"}</span>` : "";
    const times = [
      p.arriboSitio ? `📍 ${escRoute(p.arriboSitio)}` : "",
      p.arriboPaciente ? `🚪 ${escRoute(p.arriboPaciente)}` : "",
      p.horaToma ? `🩸 ${escRoute(p.horaToma)}` : "",
      p.horaSalida ? `🚶 ${escRoute(p.horaSalida)}` : "",
    ].filter(Boolean).join(" · ");
    const extra = [];
    if (r.tubes) extra.push(`🧪 ${r.tubes.est ? "≈" : ""}${r.tubes.n} tubo${r.tubes.n !== 1 ? "s" : ""}${r.tubes.est ? " (estimado)" : ""}`);
    if (p.examenesCount) extra.push(`${p.examenesCount} examen${p.examenesCount !== 1 ? "es" : ""}`);
    if (r.est) extra.push(`⏱️ ≈${r.stage.key === "pendiente" ? r.est.min : Math.round(r.left)} min${r.stage.key === "pendiente" ? "" : " restantes"}`);
    return `
      <div class="aux-route-row stage-${r.stage.key}">
        <div class="aux-route-row-head">
          <span class="aux-route-num">${i + 1}</span>
          <span class="aux-route-name">${escRoute(p.nombre || "(sin nombre)")}${tag}</span>
          <span class="aux-route-hora">${escRoute(p.hora || "")}</span>
        </div>
        <div class="aux-route-stage">${r.stage.icon} ${r.stage.label}${p.estado === "cancelado" && p.motivoCancelacion ? ` — ${escRoute(p.motivoCancelacion)}` : ""}</div>
        ${times ? `<div class="aux-route-times">${times}</div>` : ""}
        <div class="aux-route-meta">${escRoute(p.tipoCliente || "")}${extra.length ? " · " + extra.join(" · ") : ""}</div>
        ${p.direccion ? `<div class="aux-route-addr">📍 ${escRoute(p.direccion)}</div>
        <div class="aux-route-links">
          <a href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener">🗺️ Maps</a>
          <a href="https://waze.com/ul?q=${q}&navigate=yes" target="_blank" rel="noopener">🚗 Waze</a>
        </div>` : ""}
        ${p.novedades ? `<div class="aux-route-novedad">📝 ${escRoute(p.novedades)}</div>` : ""}
        ${p.entregado ? `<div class="aux-route-entregado">📦 ${escRoute(entregaTexto(p))}</div>` : ""}
        ${(r.stage.key !== "listo" && r.stage.key !== "cancelado" && p.direccion) ? `
          <button type="button" class="aux-route-voy" data-pid="${escRoute(p.id)}" data-nombre="${escRoute(p.nombre || "")}" data-dir="${escRoute(p.direccion)}">
            ${avisosEnviados[p.id] ? `🏍️ Avisado ${escRoute(avisosEnviados[p.id])} ✓ (tocar para reenviar)` : "🏍️ Voy para allá (avisar al auxiliar)"}
          </button>` : ""}
      </div>`;
  }).join("");
}

function entregaTexto(p) {
  const myPhone = (window.ReporteSync.getMyIdentity && window.ReporteSync.getMyIdentity() || {}).phone;
  if (p.entregadoAPhone && p.entregadoAPhone === myPhone) return "Te entregó las muestras a ti";
  if (p.entregadoA) return `Muestras entregadas a ${p.entregadoA}`;
  return "Ya entregó las muestras";
}

// ---- Proceso del servicio: ahora / novedades / línea de tiempo ----
const FASES = [
  { key: "viaje",    label: "Desplazamiento",     color: "#64748b", icon: "🏍️" },
  { key: "entrada",  label: "Llegada al paciente", color: "#f5a524", icon: "📍" },
  { key: "atencion", label: "Atención",            color: "#10b981", icon: "🩸" },
  { key: "cierre",   label: "Cierre y salida",     color: "#8b5cf6", icon: "🚶" },
];

function shortName(n) { return String(n || "").trim().split(/\s+/).slice(0, 2).join(" "); }
function mapsQ(dir) { return encodeURIComponent((dir || "").replace(/\s+/g, " ").trim() + ", Bogotá, Colombia"); }

// Tramos de tiempo de cada visita: viaje (salida anterior → arribo), llegada
// (arribo sitio → arribo paciente), atención (→ toma) y cierre (→ salida).
function buildTimeline(rows) {
  const nowM = nowMinutesLocal();
  const T = (l) => { const v = timeLabelToMinutes(l); return v === null ? null : v; };
  const vis = rows.map((r, idx) => ({ r, idx, a: T(r.p.arriboSitio), b: T(r.p.arriboPaciente), c: T(r.p.horaToma), d: T(r.p.horaSalida) }))
    .filter(v => v.a !== null).sort((x, y) => x.a - y.a);
  const bars = [];
  const totals = { viaje: 0, entrada: 0, atencion: 0, cierre: 0 };
  const travelGaps = [];
  let prev = null;
  vis.forEach(v => {
    const segs = [];
    const done = v.r.stage.key === "listo" || v.r.stage.key === "cancelado";
    const add = (key, s, e, open) => {
      if (s === null || e === null || e < s) return;
      segs.push({ key, s, e, open: !!open });
      totals[key] += e - s;
    };
    if (prev && prev.d !== null && v.a >= prev.d) { add("viaje", prev.d, v.a); travelGaps.push(v.a - prev.d); }
    add("entrada", v.a, v.b !== null ? v.b : (done ? v.d : nowM), v.b === null && !done);
    if (v.b !== null) add("atencion", v.b, v.c !== null ? v.c : (done ? v.d : nowM), v.c === null && !done);
    if (v.c !== null) add("cierre", v.c, v.d !== null ? v.d : nowM, v.d === null && !done);
    bars.push({ v, segs });
    prev = v;
  });
  // ¿Va en camino? (terminó el último y aún no llega al siguiente)
  let enCamino = null;
  const last = vis[vis.length - 1];
  const sigue = rows.find(r => r.stage.key === "pendiente");
  if (last && last.d !== null && last.r.stage.key !== "pendiente" && sigue) {
    enCamino = { desde: last.d, hacia: sigue, origen: last.r, open: { key: "viaje", s: last.d, e: nowM, open: true } };
    totals.viaje += Math.max(0, nowM - last.d);
  }
  return { bars, totals, travelGaps, enCamino, vis, nowM };
}

function fmtMin(m) { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }

function renderRouteNow(rows, tl) {
  const nowM = tl.nowM;
  const activo = rows.find(r => ["arribo", "paciente", "toma"].includes(r.stage.key));
  const avgViaje = tl.travelGaps.length ? tl.travelGaps.reduce((s, x) => s + x, 0) / tl.travelGaps.length : null;
  const sinTerminar = rows.some(r => r.stage.key !== "listo" && r.stage.key !== "cancelado");
  let html = "";
  if (activo) {
    const p = activo.p;
    const el = (l) => { const t = timeLabelToMinutes(l); return t === null ? "" : ` (lleva ${fmtMin(Math.max(0, nowM - t))})`; };
    const txt = activo.stage.key === "arribo"
      ? `📍 Llegó al sitio a las <b>${escRoute(p.arriboSitio)}</b>${el(p.arriboSitio)} — todavía no está con el paciente`
      : activo.stage.key === "paciente"
        ? `🚪 Con el paciente desde las <b>${escRoute(p.arriboPaciente)}</b>${el(p.arriboPaciente)}`
        : `🩸 Muestra tomada a las <b>${escRoute(p.horaToma)}</b> — cerrando la visita${el(p.horaToma)}`;
    const cur = { arribo: 0, paciente: 1, toma: 2 }[activo.stage.key];
    const pasos = [
      ["📍", "Llegó al sitio", p.arriboSitio],
      ["🚪", "Con el paciente", p.arriboPaciente],
      ["🩸", "Tomó la muestra", p.horaToma],
      ["✅", "Saliendo", p.horaSalida]
    ];
    const stepper = pasos.map((x, i) => `<div class="st ${i < cur ? "done" : i === cur ? "cur" : "next"}"><span class="st-ic">${i < cur ? "✔" : x[0]}</span><span class="st-lb">${x[1]}</span><span class="st-tm">${x[2] ? escRoute(x[2]) : "—"}</span></div>`).join("");
    html = `<div class="now-title">🔴 AHORA · ${escRoute(shortName(p.nombre))}</div><div class="now-text">${txt}</div><div class="stepper">${stepper}</div>`;
  } else if (tl.enCamino) {
    const e = tl.enCamino, p = e.hacia.p;
    const eta = avgViaje !== null ? Math.max(0, Math.round(e.desde + avgViaje - nowM)) : null;
    const llega = avgViaje !== null ? minToClock(e.desde + avgViaje) : null;
    const dirUrl = e.origen.p.direccion && p.direccion
      ? `https://www.google.com/maps/dir/?api=1&origin=${mapsQ(e.origen.p.direccion)}&destination=${mapsQ(p.direccion)}&travelmode=driving` : "";
    html = `<div class="now-title">AHORA · 🏍️ En camino</div>
      <div class="now-text">Salió de <b>${escRoute(shortName(e.origen.p.nombre))}</b> a las <b>${minToClock(e.desde)}</b> (lleva ${fmtMin(Math.max(0, nowM - e.desde))}) rumbo a <b>${escRoute(shortName(p.nombre))}</b>.</div>
      <div class="now-sub">${avgViaje !== null
        ? `Trayecto típico hoy ≈ ${fmtMin(avgViaje)} → llegada aprox. <b>${llega}</b>${eta === 0 ? " (ya debería estar llegando)" : ""}.`
        : "Aún no hay trayectos previos hoy para estimar."}</div>
      ${dirUrl ? `<a class="now-link" href="${dirUrl}" target="_blank" rel="noopener">🗺️ Ver el trayecto en Google Maps</a>` : ""}`;
  } else if (!sinTerminar && rows.length) {
    html = `<div class="now-title">AHORA</div><div class="now-text">✅ Ruta terminada.</div>`;
  } else {
    html = `<div class="now-title">AHORA</div><div class="now-text">⏳ Aún no ha llegado al primer paciente.</div>`;
  }
  const heroNow = document.getElementById("heroNow");
  if (heroNow) { heroNow.innerHTML = html; auxRouteNow.innerHTML = ""; auxRouteNow.style.display = "none"; }
  else { auxRouteNow.style.display = ""; auxRouteNow.innerHTML = html; }
}

function renderRouteNovedades(rows) {
  const items = rows.filter(r => (r.p.novedades || "").trim() || (r.p.estado === "cancelado" && r.p.motivoCancelacion));
  if (!items.length) { auxRouteNovedades.innerHTML = ""; return; }
  auxRouteNovedades.innerHTML = `<div class="aux-route-novpanel"><div class="nov-title">📝 Novedades en vivo</div>` +
    items.map(r => `<div class="nov-item"><b>${escRoute(shortName(r.p.nombre))}:</b> ${r.p.estado === "cancelado" && r.p.motivoCancelacion ? `❌ ${escRoute(r.p.motivoCancelacion)}` : ""}${(r.p.novedades || "").trim() ? ` ${escRoute(r.p.novedades.trim())}` : ""}</div>`).join("") + `</div>`;
}

function renderRouteTimeline(rows, tl) {
  if (!tl.bars.length) {
    auxRouteTimeline.innerHTML = '<p class="card-hint" style="text-align:center;">La gráfica aparece cuando marque el primer arribo.</p>';
    return;
  }
  const clock = (m) => (m === null || m === undefined) ? "—" : minToClock(m);
  const cards = tl.bars.map((b, i) => {
    const v = b.v, p = v.r.p;
    const get = (k) => b.segs.find(x => x.key === k);
    const viaje = get("viaje");
    const phases = ["entrada", "atencion", "cierre"].map(k => get(k)).filter(Boolean);
    const total = phases.reduce((sum, x) => sum + (x.e - x.s), 0);
    const barHtml = phases.length
      ? phases.map(x => {
          const f = FASES.find(y => y.key === x.key); const m = x.e - x.s;
          return `<span class="pc-seg${x.open ? " open" : ""}" style="flex:${Math.max(m, 2)} 1 0;background:${f.color}" title="${f.label}"><b>${m}</b><small>min</small></span>`;
        }).join("")
      : `<span class="pc-seg" style="flex:1;background:#64748b"><b>0</b><small>min</small></span>`;
    const cell = (icon, label, val, color) => `<div class="pc-cell" style="border-top-color:${color}"><span class="pc-cell-l">${icon} ${label}</span><span class="pc-cell-t">${clock(val)}</span></div>`;
    return `<div class="pc">
      <div class="pc-head"><span class="pc-num">${i + 1}</span><span class="pc-name">${escRoute(p.nombre || "(sin nombre)")}</span><span class="pc-cita">${escRoute(p.hora || "")}</span></div>
      ${viaje ? `<div class="pc-viaje">🏍️ Viaje <b>${viaje.e - viaje.s} min</b> · salió a las ${clock(viaje.s)}</div>` : ""}
      <div class="pc-bar">${barHtml}</div>
      <div class="pc-grid">
        ${cell("📍", "Arribo", v.a, FASES[1].color)}
        ${cell("🚪", "Paciente", v.b, FASES[2].color)}
        ${cell("🩸", "Toma", v.c, FASES[3].color)}
        ${cell("🚶", "Salida", v.d, "#64748b")}
      </div>
      <div class="pc-total">⏱️ En el paciente: <b>${fmtMin(total)}</b>${phases.some(x => x.open) ? " · en curso" : ""}</div>
    </div>`;
  }).join("") + (tl.enCamino ? `<div class="pc pc-camino">
      <div class="pc-head"><span class="pc-num">→</span><span class="pc-name">${escRoute(tl.enCamino.hacia.p.nombre || "")}</span><span class="pc-cita">${escRoute(tl.enCamino.hacia.p.hora || "")}</span></div>
      <div class="pc-viaje">🏍️ En camino desde las <b>${clock(tl.enCamino.open.s)}</b> · lleva <b>${tl.enCamino.open.e - tl.enCamino.open.s} min</b></div></div>` : "");

  // dona: en qué se va el tiempo
  const tot = FASES.reduce((s, f) => s + tl.totals[f.key], 0) || 1;
  const R = 15.9155; let acc = 0;
  const arcs = FASES.map(f => {
    const share = tl.totals[f.key] / tot * 100;
    const el = `<circle class="don-arc" r="${R}" cx="21" cy="21" fill="none" stroke="${f.color}" stroke-width="6" stroke-dasharray="${share.toFixed(2)} ${(100 - share).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"/>`;
    acc += share; return el;
  }).join("");
  const legend = FASES.map(f => `<div class="don-leg"><i style="background:${f.color}"></i><span>${f.icon} ${f.label}</span><b>${fmtMin(tl.totals[f.key])} · ${Math.round(tl.totals[f.key] / tot * 100)}%</b></div>`).join("");

  auxRouteTimeline.innerHTML = `
    <div class="tl-title" style="margin:6px 2px;">📊 Paciente por paciente</div>
    <div class="pc-list">${cards}</div>
    <div class="tl-legend">${FASES.map(f => `<span><i style="background:${f.color}"></i>${f.label}</span>`).join("")}</div>
    <div class="tl-box don-box">
      <div class="tl-title">🍩 ¿En qué se va el tiempo?</div>
      <div class="don-wrap"><svg viewBox="0 0 42 42" class="don-svg" role="img" aria-label="Distribución del tiempo">${arcs}<text x="21" y="21.8" text-anchor="middle" class="don-center">${fmtMin(tot)}</text></svg>
      <div class="don-legend">${legend}</div></div>
    </div>`;
}

// Tubos de los pacientes terminados, agrupados por quién los tiene:
// cada logístico que los recibió, o todavía el auxiliar.
function renderRouteTubos(rows) {
  const myPhone = (window.ReporteSync.getMyIdentity && window.ReporteSync.getMyIdentity() || {}).phone;
  const groups = new Map();
  const grp = (id, titulo, cls, orden) => { if (!groups.has(id)) groups.set(id, { titulo, cls, orden, tubos: {}, pacientes: 0, sinDetalle: 0 }); return groups.get(id); };
  rows.filter(r => r.stage.key === "listo").forEach(r => {
    const p = r.p;
    let g;
    if (!p.entregado) g = grp("aux", `${routeListenerAux || "Auxiliar"} · aún los tiene`, "wait", 3);
    else if (p.entregadoAPhone && p.entregadoAPhone === myPhone) g = grp("yo", "Entregados a ti", "mine", 1);
    else g = grp("l_" + (p.entregadoAPhone || p.entregadoA || "x"), p.entregadoA ? `Entregados a ${p.entregadoA}` : "Entregados (logístico sin registrar)", "other", 2);
    g.pacientes++;
    const keys = Object.keys(p.tubos || {});
    if (keys.length) keys.forEach(k => { g.tubos[k] = (g.tubos[k] || 0) + p.tubos[k]; });
    else if (p.tubosTotal > 0) g.sinDetalle += p.tubosTotal;
  });
  if (!groups.size) { auxRouteTubos.innerHTML = ""; return; }
  const orden = Object.keys(TUBO_COLOR);
  const html = [...groups.values()].sort((a, b) => a.orden - b.orden).map(g => {
    const total = Object.values(g.tubos).reduce((s, n) => s + n, 0) + g.sinDetalle;
    const chips = Object.keys(g.tubos).sort((a, b) => orden.indexOf(a) - orden.indexOf(b)).map(k => {
      const [emo, col] = TUBO_COLOR[k] || ["🧪", "#94a3b8"];
      return `<div class="tb-chip" style="border-color:${col}"><span class="tb-dot" style="background:${col}"></span><span class="tb-name">${emo} ${escRoute(k)}</span><b class="tb-n">${g.tubos[k]}</b></div>`;
    }).join("") + (g.sinDetalle ? `<div class="tb-chip"><span class="tb-dot" style="background:#94a3b8"></span><span class="tb-name">🧪 Sin detalle de color</span><b class="tb-n">${g.sinDetalle}</b></div>` : "");
    return `<div class="tb-group ${g.cls}">
      <div class="tb-head"><span class="tb-title">${escRoute(g.titulo)}</span><span class="tb-total"><b>${total}</b> tubo${total !== 1 ? "s" : ""} · ${g.pacientes} paciente${g.pacientes !== 1 ? "s" : ""}</span></div>
      <div class="tb-grid">${chips || '<span class="card-hint">Sin tubos registrados</span>'}</div></div>`;
  }).join("");
  auxRouteTubos.innerHTML = `<div class="tl-title" style="margin:6px 2px;">🧪 Tubos de los pacientes terminados</div>${html}`;
}

const STAGE_COLOR = { listo: "#10b981", cancelado: "#ef4444", toma: "#8b5cf6", paciente: "#4f9dff", arribo: "#f5a524", pendiente: "#64748b" };

// Lo PRIMERO que ve el logístico: progreso grande en tiempo real.
function renderRouteHero(rows, tl) {
  const total = rows.length || 1;
  const n = (k) => rows.filter(r => r.stage.key === k).length;
  const listo = n("listo"), cancel = n("cancelado");
  const enCurso = rows.filter(r => ["arribo", "paciente", "toma"].includes(r.stage.key)).length;
  const pend = n("pendiente");
  const done = listo + cancel;
  const pct = Math.round(done / total * 100);
  const R = 15.9155;
  const share = (x) => x / total * 100;
  let acc = 0;
  const arc = (x, color) => {
    const sh = share(x); if (sh <= 0) return "";
    const el = `<circle r="${R}" cx="21" cy="21" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="butt" stroke-dasharray="${sh.toFixed(2)} ${(100 - sh).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"/>`;
    acc += sh; return el;
  };
  const ring = `<svg viewBox="0 0 42 42" class="hero-ring" role="img" aria-label="Progreso de la ruta">
      <circle r="${R}" cx="21" cy="21" fill="none" stroke="rgba(148,163,184,.22)" stroke-width="5"/>
      ${arc(listo, STAGE_COLOR.listo)}${arc(cancel, STAGE_COLOR.cancelado)}${arc(enCurso, STAGE_COLOR.paciente)}
      <text x="21" y="20.5" text-anchor="middle" class="hero-big">${done}/${rows.length}</text>
      <text x="21" y="26" text-anchor="middle" class="hero-small">${pct}% de la ruta</text></svg>`;
  const first = tl.vis[0], last = tl.vis[tl.vis.length - 1];
  const todos = rows.length > 0 && done === rows.length;
  let tiempoTxt = "⏳ Aún no empieza";
  if (first) {
    const fin = todos && last && last.d !== null ? last.d : tl.nowM;
    tiempoTxt = `${todos ? "🏁 Terminó" : "🕒 Lleva"} <b>${fmtMin(Math.max(0, fin - first.a))}</b> en ruta · desde ${minToClock(first.a)}`;
  }
  const pill = (icon, label, cnt, color) => `<div class="hero-pill" style="border-color:${color}"><i style="background:${color}"></i><b>${cnt}</b><span>${icon} ${label}</span></div>`;
  const seg = rows.map((r, i) => `<span class="hero-seg${["arribo", "paciente", "toma"].includes(r.stage.key) ? " live" : ""}" style="background:${STAGE_COLOR[r.stage.key]}" title="${escRoute(r.p.nombre || "")} — ${r.stage.label}">${i + 1}</span>`).join("");
  const live = rows.find(r => ["arribo", "paciente", "toma"].includes(r.stage.key));
  auxRouteHero.innerHTML = `
    <div class="hero-main">${ring}
      <div class="hero-pills">
        ${pill("✅", "Terminados", listo, STAGE_COLOR.listo)}
        ${pill(live ? live.stage.icon : "🏃", "En curso", enCurso, STAGE_COLOR.paciente)}
        ${pill("⏳", "Pendientes", pend, STAGE_COLOR.pendiente)}
        ${pill("❌", "Cancelados", cancel, STAGE_COLOR.cancelado)}
      </div>
    </div>
    <div class="hero-bar">${seg}</div>
    <div class="hero-time">${tiempoTxt}</div>
    <div id="heroNow" class="hero-now"></div>`;
}

// Estimado por la app vs real vs promedio, con colores.
function renderRouteTiempos(rows, remaining, hasEta) {
  const T = (l) => { const v = timeLabelToMinutes(l); return v === null ? null : v; };
  let realDone = 0, estSame = 0, nDone = 0, estTotal = 0, anyEst = false;
  rows.forEach(r => {
    if (r.stage.key === "cancelado") return;
    const tubes = r.tubes ? r.tubes.n : null;
    const est = estimateMinutes(tubes);
    if (est) { estTotal += est.min; anyEst = true; }
    if (r.stage.key === "listo") {
      const a = T(r.p.arriboSitio), d = T(r.p.horaSalida);
      if (a !== null && d !== null && d >= a) {
        realDone += d - a; nDone++;
        if (est) estSame += est.min;
      }
    }
  });
  const pendientes = rows.filter(r => !["listo", "cancelado"].includes(r.stage.key)).length;
  const histAvg = etaModel ? etaModel.visits.reduce((s, h) => s + h.duracionTotalMin, 0) / etaModel.visits.length : null;
  const avgHoy = nDone ? realDone / nDone : null;
  const diff = nDone && estSame ? realDone - estSame : null;
  // verde: igual o más rápido · ámbar: hasta 20 % más lento · rojo: más
  const tone = (real, ref) => real === null || ref === null || !ref ? "info" : real <= ref * 1.02 ? "ok" : real <= ref * 1.2 ? "warn" : "bad";
  const card = (cls, icon, label, big, sub) => `<div class="tm-card ${cls}"><span class="tm-l">${icon} ${label}</span><b class="tm-v">${big}</b><span class="tm-s">${sub || "&nbsp;"}</span></div>`;
  const allDone = rows.length > 0 && pendientes === 0;
  const last = rows.map(r => T(r.p.horaSalida)).filter(v => v !== null).sort((a, b) => b - a)[0];
  const termina = allDone ? (last !== undefined ? `Terminó ${minToClock(last)}` : "Terminó") : (hasEta ? minToClock(nowMinutesLocal() + remaining) : "—");
  auxRouteSummary.innerHTML = `
    ${card("info", "⏱️", "Estimado por la app", anyEst ? `≈${Math.round(estTotal)} min` : "—", anyEst ? "toda la ruta, según tubos" : "sin historial aún")}
    ${card(tone(realDone, estSame || null), "✅", "Real (ya hecho)", nDone ? `${Math.round(realDone)} min` : "0 min", nDone ? `${nDone} paciente${nDone !== 1 ? "s" : ""} terminado${nDone !== 1 ? "s" : ""}` : "nada terminado")}
    ${card(diff === null ? "info" : tone(realDone, estSame), diff !== null && diff <= 0 ? "🟢" : "🔴", "Real vs estimado", diff === null ? "—" : `${diff > 0 ? "+" : ""}${Math.round(diff)} min`, diff === null ? "" : diff <= 0 ? "más rápido que lo estimado" : "más lento que lo estimado")}
    ${card(pendientes === 0 ? "ok" : "info", "⏳", "Por hacer", pendientes === 0 ? "0 min" : (hasEta ? `≈${Math.round(remaining)} min` : "—"), pendientes === 0 ? "ruta completa" : `${pendientes} paciente${pendientes !== 1 ? "s" : ""} por atender`)}
    ${card(allDone ? "ok" : "info", "🏁", allDone ? "Finalizó" : "Termina aprox.", termina.replace("Terminó ", ""), allDone ? "hora de la última salida" : "")}
    ${card(avgHoy !== null && histAvg ? tone(avgHoy, histAvg) : "info", "📈", "Promedio por paciente", avgHoy !== null ? `${Math.round(avgHoy)} min hoy` : "—", histAvg ? `histórico: ${Math.round(histAvg)} min` : "sin histórico")}
    <p class="aux-route-note">${anyEst ? `Estimado con ${etaModel.visits.length} visitas pasadas de este auxiliar según los tubos de cada paciente. Solo cuenta el tiempo en el paciente (arribo → salida), no el desplazamiento. 🟢 igual o más rápido · 🟠 hasta 20 % más lento · 🔴 más lento.` : "Sin historial suficiente todavía para estimar tiempos."}</p>`;
}

function renderRouteActions(rows) {
  // Solo se pueden pedir muestras de pacientes terminados que NO se han entregado ya.
  const pendientes = rows.filter(r => r.stage.key === "listo" && !r.p.entregado);
  const entregados = rows.filter(r => r.p.entregado);
  const yaEntregados = entregados.length;
  const activo = pedidoData && pedidoData.status === "activo" && pendientes.length > 0;
  const myPhone = (window.ReporteSync.getMyIdentity && window.ReporteSync.getMyIdentity() || {}).phone;
  const aMi = entregados.filter(r => r.p.entregadoAPhone && r.p.entregadoAPhone === myPhone).length;
  const aOtros = {};
  entregados.forEach(r => {
    if (r.p.entregadoAPhone !== myPhone) { const n = r.p.entregadoA || "otro logístico"; aOtros[n] = (aOtros[n] || 0) + 1; }
  });
  const otrosTxt = Object.entries(aOtros).map(([n, c]) => `${c} a ${n}`).join(", ");
  let html;
  if (activo) {
    html = `<div class="aux-route-pedido ok">📦 Pedido enviado — esperando que ${escRoute(routeListenerAux || "el auxiliar")} te entregue las muestras.</div>`;
  } else if (pendientes.length === 0) {
    html = `<div class="aux-route-pedido">${yaEntregados > 0
      ? `✅ Todo lo terminado ya se entregó: ${[aMi ? `${aMi} a ti` : "", otrosTxt].filter(Boolean).join(" · ") || `${yaEntregados} paciente${yaEntregados !== 1 ? "s" : ""}`}.`
      : "Aún no hay pacientes terminados para pedir."}</div>`;
  } else {
    html = `<button type="button" id="auxRoutePedirBtn" class="aux-route-pedir">📦 Pedir muestras (${pendientes.length} listo${pendientes.length !== 1 ? "s" : ""} sin entregar)</button>`;
  }
  auxRouteActions.innerHTML = html;
  const btn = document.getElementById("auxRoutePedirBtn");
  if (btn) btn.addEventListener("click", () => enviarSenal("pedido", btn, {
    pacienteIds: pendientes.map(r => r.p.id),
    nombres: pendientes.map(r => r.p.nombre || ""),
    cantidad: pendientes.length,
  }, "📦 Pedido enviado"));
}

function enviarSenal(kind, btn, extra, okTexto, onOk) {
  const me = window.ReporteSync.getMyIdentity && window.ReporteSync.getMyIdentity();
  const phone = auxPhoneByName(routeListenerAux);
  if (!me || !phone) { showToast("Primero inicia sesión y elige el auxiliar", 2800); return; }
  if (btn) btn.disabled = true;
  const p = window.ReporteSync.sendLogisticoSignal(kind, { phone, name: routeListenerAux }, { phone: me.phone, name: me.name }, extra);
  (window.withBusy ? window.withBusy(p, "Avisando al auxiliar…") : p).then(() => {
    showToast(okTexto, 2400);
    if (onOk) onOk();
  }).catch(() => showToast("No se pudo enviar el aviso — revisa tu conexión", 3200))
    .finally(() => { if (btn) btn.disabled = false; renderRouteModal(); });
}

auxRouteList.addEventListener("click", (e) => {
  const b = e.target.closest(".aux-route-voy");
  if (!b) return;
  const pid = b.dataset.pid;
  enviarSenal("aviso", b, { pacienteId: pid, patientName: b.dataset.nombre, address: b.dataset.dir },
    `🏍️ Le avisé a ${routeListenerAux} que vas para allá`,
    () => { const d = new Date(); avisosEnviados[pid] = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`; });
});

document.getElementById("auxRouteOpenBtn").addEventListener("click", () => {
  auxRouteModal.hidden = false;
  renderRouteModal();
  clearInterval(routeTicker);
  routeTicker = setInterval(() => { if (!auxRouteModal.hidden) renderRouteModal(); }, 20000);
});
function closeRouteModal() { auxRouteModal.hidden = true; clearInterval(routeTicker); }
document.getElementById("auxRouteModalClose").addEventListener("click", closeRouteModal);
document.getElementById("auxRouteBackBtn").addEventListener("click", closeRouteModal);
auxRouteModal.addEventListener("click", (e) => { if (e.target === auxRouteModal) closeRouteModal(); });

// ---------------- Saludo con avatar del logístico ----------------
function renderWelcomeStrip() {
  if (!window.ReporteSync) { welcomeStrip.hidden = true; return; }
  const me = window.ReporteSync.getMyIdentity();
  if (!me) { welcomeStrip.hidden = true; return; }
  welcomeStrip.hidden = false;
  welcomeAvatar.style.background = avatarColor(me.name);
  welcomeAvatar.textContent = initials(me.name);
  welcomeGreeting.textContent = `¡Hola, ${me.name}! 👋`;
}

const welcomeLogoutBtn = document.getElementById("welcomeLogoutBtn");
welcomeLogoutBtn.addEventListener("click", () => {
  if (window.ReporteSync) window.ReporteSync.logout();
  try { localStorage.removeItem(ROLE_KEY); } catch (e) {}
  window.location.reload();
});

window.addEventListener("load", () => {
  renderWelcomeStrip();
  setTimeout(startAssignmentListener, 800);
  setTimeout(startHandoffListener, 800);
  setTimeout(loadAuxProfilePhotos, 800);
});

// ---------------- Red de logísticos: quién le recibe a quién, en vivo ----------------
let networkUnsub = null;

function networkTimeAgo(ts) {
  if (!ts || typeof ts.toMillis !== "function") return "sin datos";
  const min = Math.floor((Date.now() - ts.toMillis()) / 60000);
  if (min < 1) return "justo ahora";
  if (min === 1) return "hace 1 min";
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h`;
}

function escapeHtmlNet(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Agrupa por auxiliar y numera las recogidas en orden real de llegada
// (sin importar de qué celular vinieron) — así se ve "Recogida 1 = Ferney,
// Recogida 2 = Giovanni" tal cual pasó, con la dirección de la asignación.
function renderPickupHistory(events) {
  if (events === null) {
    networkContent.innerHTML = '<p class="summary-empty">No se pudo cargar la Red — revisa tu conexión a internet o inténtalo de nuevo en un momento.</p>';
    return;
  }
  if (events.length === 0) {
    networkContent.innerHTML = '<p class="summary-empty">Todavía no hay recogidas registradas hoy.</p>';
    return;
  }
  events.sort((a, b) => (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0));

  const byAux = {};
  events.forEach(ev => {
    const key = ev.auxKey || ev.auxName;
    (byAux[key] = byAux[key] || { auxName: ev.auxName, list: [] }).list.push(ev);
  });

  networkContent.innerHTML = Object.values(byAux).map(group => `
    <div class="network-aux-group">
      <div class="network-aux-name">${escapeHtmlNet(group.auxName)}</div>
      ${group.list.map((ev, i) => `
        <div class="network-item">
          <div class="network-item-top">
            <span>Recogida ${i + 1} — ${escapeHtmlNet(ev.logisticoName || "?")}</span>
            <span class="network-item-time">${networkTimeAgo(ev.createdAt)}</span>
          </div>
          <div class="network-item-nums">
            <span>👥 ${ev.patientCount || 0} pacientes</span>
            <span>🧪 ${ev.tubeCount || 0} tubos</span>
            <span class="network-item-loc">📍 ${ev.address ? escapeHtmlNet(ev.address) : "Sin asignación"}</span>
          </div>
        </div>
      `).join("")}
    </div>
  `).join("");
}

const networkCoordinatorsEl = document.getElementById("networkCoordinators");
const networkAssignmentsEl = document.getElementById("networkAssignments");
let assignmentsUnsub = null;

function renderNetworkCoordinators(assignments) {
  if (assignments === null) {
    networkCoordinatorsEl.innerHTML = '<p class="summary-empty">No se pudo cargar.</p>';
    return;
  }
  const names = [...new Set(assignments.map(a => a.createdBy).filter(Boolean))];
  if (names.length === 0) {
    networkCoordinatorsEl.innerHTML = '<p class="summary-empty">Nadie ha asignado nada hoy.</p>';
    return;
  }
  networkCoordinatorsEl.innerHTML = names.map(n => `<span class="coord-chip">👤 ${escapeHtmlNet(n)}</span>`).join("");
}

function renderNetworkAssignments(assignments) {
  if (assignments === null) {
    networkAssignmentsEl.innerHTML = '<p class="summary-empty">No se pudo cargar — revisa tu conexión o inténtalo de nuevo.</p>';
    return;
  }
  if (assignments.length === 0) {
    networkAssignmentsEl.innerHTML = '<p class="summary-empty">Sin asignaciones todavía.</p>';
    return;
  }
  const sorted = [...assignments].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  networkAssignmentsEl.innerHTML = sorted.map(d => `
    <div class="assign-item">
      <div class="assign-item-top">
        <span>${escapeHtmlNet(d.logisticoName || "?")} → ${escapeHtmlNet(d.auxName || "?")}${d.hora ? " · 🕐 " + escapeHtmlNet(d.hora) : ""}</span>
        <span class="assign-badge assign-badge-${d.status}">${
          d.status === "pendiente" ? "Pendiente" : d.status === "vista" ? "Vista" : "Hecha"
        }</span>
      </div>
      <div class="assign-item-addr">📍 ${escapeHtmlNet(d.address || "")}${d.solicitud ? " · N° " + escapeHtmlNet(d.solicitud) : ""}${d.note ? " · " + escapeHtmlNet(d.note) : ""} — asignó ${escapeHtmlNet(d.createdBy || "?")}</div>
    </div>
  `).join("");
}

networkBtn.addEventListener("click", () => {
  networkModal.hidden = false;
  networkContent.innerHTML = '<p class="summary-empty">Cargando...</p>';
  networkAssignmentsEl.innerHTML = '<p class="summary-empty">Cargando...</p>';
  networkCoordinatorsEl.innerHTML = '<p class="summary-empty">Cargando...</p>';
  if (!window.ReporteSync) {
    networkContent.innerHTML = '<p class="summary-empty">No se pudo conectar.</p>';
    networkAssignmentsEl.innerHTML = "";
    networkCoordinatorsEl.innerHTML = "";
    return;
  }
  if (networkUnsub) networkUnsub();
  if (assignmentsUnsub) assignmentsUnsub();
  networkUnsub = window.ReporteSync.listenPickupHistory(renderPickupHistory);
  assignmentsUnsub = window.ReporteSync.listenAllAssignments((docs) => {
    renderNetworkCoordinators(docs);
    renderNetworkAssignments(docs);
  });

  setTimeout(() => {
    if (networkContent.innerHTML.includes("Cargando...")) {
      networkContent.innerHTML = '<p class="summary-empty">Está tardando más de lo normal. Cierra e inténtalo de nuevo — puede ser conexión o permisos de Firestore.</p>';
    }
    if (networkAssignmentsEl.innerHTML.includes("Cargando...")) {
      networkAssignmentsEl.innerHTML = '<p class="summary-empty">Está tardando más de lo normal.</p>';
    }
    if (networkCoordinatorsEl.innerHTML.includes("Cargando...")) {
      networkCoordinatorsEl.innerHTML = "";
    }
  }, 7000);
});

function closeNetworkModal() {
  networkModal.hidden = true;
  if (networkUnsub) { networkUnsub(); networkUnsub = null; }
  if (assignmentsUnsub) { assignmentsUnsub(); assignmentsUnsub = null; }
}
networkModalClose.addEventListener("click", closeNetworkModal);
networkModal.addEventListener("click", (e) => {
  if (e.target === networkModal) closeNetworkModal();
});

// ---------------- Puerta de entrada: ¿logístico o auxiliar? ----------------
// Obligatoria al abrir la app (no se puede saltar). Guarda el rol y el
// celular para no volver a preguntar en visitas futuras del mismo
// dispositivo. Si eligen auxiliar, se manda a auxiliar.html.
const ROLE_KEY = "reporte_logisticos_role_v1";

const roleGateScreen = document.getElementById("roleGateScreen");
const roleGateChoice = document.getElementById("roleGateChoice");
const roleGateLogistico = document.getElementById("roleGateLogistico");
const roleGateAuxiliar = document.getElementById("roleGateAuxiliar");
const roleGatePhoneWrap = document.getElementById("roleGatePhoneWrap");
const roleGateRoleLabel = document.getElementById("roleGateRoleLabel");
const roleGatePhoneInput = document.getElementById("roleGatePhoneInput");
const roleGateError = document.getElementById("roleGateError");
const roleGateEnterBtn = document.getElementById("roleGateEnterBtn");
const roleGateBackBtn = document.getElementById("roleGateBackBtn");

let roleGateChosen = null;

function showRoleGateStep(step) {
  roleGateChoice.hidden = step !== "choice";
  roleGatePhoneWrap.hidden = step !== "phone";
  roleGateError.hidden = true;
}

roleGateLogistico.addEventListener("click", () => {
  roleGateChosen = "logistico";
  roleGateRoleLabel.textContent = "Escribe tu número de celular de logístico.";
  roleGatePhoneInput.value = "";
  showRoleGateStep("phone");
  roleGatePhoneInput.focus();
});

roleGateAuxiliar.addEventListener("click", () => {
  roleGateChosen = "auxiliar";
  roleGateRoleLabel.textContent = "Escribe tu número de celular de auxiliar de laboratorio.";
  roleGatePhoneInput.value = "";
  showRoleGateStep("phone");
  roleGatePhoneInput.focus();
});

roleGateBackBtn.addEventListener("click", () => {
  roleGateChosen = null;
  showRoleGateStep("choice");
});

roleGatePhoneInput.addEventListener("input", () => { roleGateError.hidden = true; });
roleGatePhoneInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") roleGateEnterBtn.click();
});

roleGateEnterBtn.addEventListener("click", () => {
  const val = roleGatePhoneInput.value.trim();
  if (!val) { roleGatePhoneInput.focus(); return; }

  if (!window.ReporteSync) {
    roleGateError.textContent = "No se pudo conectar. Espera un momento e intenta de nuevo.";
    roleGateError.hidden = false;
    return;
  }

  if (roleGateChosen === "logistico") {
    const person = window.ReporteSync.loginWithPhone(val);
    if (!person) {
      roleGateError.textContent = "Ese número no está en la lista de logísticos.";
      roleGateError.hidden = false;
      return;
    }
    try { localStorage.setItem(ROLE_KEY, "logistico"); } catch (e) {}
    roleGateScreen.hidden = true;
    pushCoordinatorSync();
    startAssignmentListener();
    startHandoffListener();
    renderWelcomeStrip();
    showToast(`¡Listo, ${person.name}! 👋`, 2400);
  } else if (roleGateChosen === "auxiliar") {
    const person = window.ReporteSync.loginAuxiliarWithPhone(val);
    if (!person) {
      roleGateError.textContent = "Ese número no está en la lista de auxiliares.";
      roleGateError.hidden = false;
      return;
    }
    try { localStorage.setItem(ROLE_KEY, "auxiliar"); } catch (e) {}
    window.location.href = "auxiliar.html";
  }
});

function initRoleGate() {
  if (!window.ReporteSync) { setTimeout(initRoleGate, 200); return; }

  let role = null;
  try { role = localStorage.getItem(ROLE_KEY); } catch (e) {}

  if (role === "auxiliar" && window.ReporteSync.getMyAuxiliarIdentity()) {
    window.location.href = "auxiliar.html";
    return;
  }
  if (role === "logistico" && window.ReporteSync.getMyIdentity()) {
    roleGateScreen.hidden = true;
    return;
  }
  showRoleGateStep("choice");
  roleGateScreen.hidden = false;
}

window.addEventListener("load", () => {
  setTimeout(initRoleGate, 250);
});

// ---------------- Respaldo: exportar / restaurar ----------------
exportBtn.addEventListener("click", () => {
  try {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reporte-logisticos-respaldo-${localDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("Respaldo descargado");
  } catch (e) {
    showToast("No se pudo exportar el respaldo");
  }
});

importBtn.addEventListener("click", () => {
  importFile.value = "";
  importFile.click();
});

importFile.addEventListener("change", () => {
  const file = importFile.files && importFile.files[0];
  if (!file) return;

  if (!confirm("¿Restaurar este respaldo? Se reemplazarán todos los datos actuales de la app.")) {
    importFile.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed || typeof parsed !== "object" || typeof parsed.byAux !== "object") {
        showToast("Ese archivo no parece ser un respaldo válido");
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      state = loadState() || freshState();
      renderAll();
      showToast("Respaldo restaurado");
    } catch (e) {
      showToast("No se pudo leer el archivo de respaldo");
    }
  };
  reader.onerror = () => showToast("No se pudo leer el archivo de respaldo");
  reader.readAsText(file);
});