// Guía de exámenes para el logístico (solo lectura): catálogo clasificado
// por los auxiliares + guía de exámenes especiales.
(function () {
  var modal = document.getElementById("guiaLogModal");
  if (!modal) return;
  var openBtn = document.getElementById("guiaLogOpenBtn");
  var closeBtns = [document.getElementById("guiaLogClose"), document.getElementById("guiaLogBack")];
  var search = document.getElementById("guiaLogSearch");
  var colorSel = document.getElementById("guiaLogColor");
  var tabs = modal.querySelectorAll("[data-guia-tab]");
  var listEl = document.getElementById("guiaLogList");
  var espEl = document.getElementById("guiaLogEspeciales");
  var tab = "catalogo";
  var catalogo = null, loading = false;

  var TUBOS = [
    ["Amarillo", "🟡"], ["Lila", "🟣"], ["Azul", "🔵"], ["Rojo", "🔴"], ["Verde", "🟢"], ["Azul rey", "👑"],
    ["Transparente", "⚪"], ["Orina", "💧"], ["Orina 24h", "🕐"], ["Saliva", "💦"], ["Materia fecal", "💩"],
    ["Laminas", "🩸"], ["Hisopo nasal", "👃"],
  ];
  colorSel.innerHTML = '<option value="">🎨 Todos los colores</option>' +
    TUBOS.map(function (t) { return '<option value="' + t[0] + '">' + t[1] + " " + t[0] + "</option>"; }).join("") +
    '<option value="__sin__">❓ Sin clasificar</option>';

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(t) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function emoji(tubo) { var h = TUBOS.filter(function (t) { return t[0] === tubo; })[0]; return h ? h[1] : "❓"; }
  function comoSeToma(ex) {
    if ((ex.cantidadTubos || 1) > 1) return "se toman 2 tubos";
    if (ex.grupo && ex.capacidadGrupo >= 5) return "hasta " + ex.capacidadGrupo + " exámenes por tubo";
    if (ex.grupo && ex.capacidadGrupo === 2) return "hasta 2 exámenes por tubo";
    return "va solo en su tubo";
  }

  function render() {
    var showEsp = tab === "especiales";
    espEl.hidden = !showEsp;
    listEl.hidden = showEsp;
    search.placeholder = showEsp ? "Buscar examen especial…" : "Buscar por nombre, código o color…";
    colorSel.hidden = showEsp;
    tabs.forEach(function (b) { b.classList.toggle("active", b.dataset.guiaTab === tab); });
    if (showEsp) { window.renderExamenesEspeciales(espEl, search.value); return; }
    if (catalogo === null) { listEl.innerHTML = '<p class="card-hint">Cargando guía…</p>'; return; }
    var term = norm(search.value), color = colorSel.value;
    var rows = catalogo.filter(function (ex) {
      var hay = norm([ex.nombre, ex.codigo, ex.tubo, comoSeToma(ex)].join(" "));
      var okTerm = !term || hay.indexOf(term) !== -1;
      var okColor = !color || (color === "__sin__" ? !ex.tubo : ex.tubo === color);
      return okTerm && okColor;
    });
    if (rows.length === 0) { listEl.innerHTML = '<p class="card-hint">Sin resultados.</p>'; return; }
    listEl.innerHTML = rows.slice(0, 150).map(function (ex) {
      return '<div class="guia-row"><div class="guia-row-main">' +
        '<span class="guia-name">' + esc(ex.nombre) + "</span>" +
        (ex.codigo ? '<span class="guia-code">#' + esc(ex.codigo) + "</span>" : "") +
        (ex.descripcion ? '<span class="guia-desc">' + esc(ex.descripcion) + "</span>" : "") +
        '</div><div class="guia-tubo">' + (ex.tubo ? emoji(ex.tubo) + " " + esc(ex.tubo) + "<small>" + esc(comoSeToma(ex)) + (ex.cubrirLuz ? " · 🌑 cubrir de la luz" : "") + "</small>" : "❓ Sin clasificar") + "</div></div>";
    }).join("") + (rows.length > 150 ? '<p class="card-hint">Mostrando 150 de ' + rows.length + ". Usa el buscador para acotar.</p>" : "");
  }

  function load() {
    if (catalogo !== null || loading || !window.ReporteSync || !window.ReporteSync.getExamCatalog) return;
    loading = true;
    window.withBusy(window.ReporteSync.getExamCatalog(), "Cargando guía de exámenes…").then(function (list) {
      list.sort(function (a, b) { return String(a.nombre || "").localeCompare(String(b.nombre || "")); });
      catalogo = list; loading = false; render();
    }).catch(function () { loading = false; catalogo = []; render(); });
  }

  openBtn.addEventListener("click", function () { modal.hidden = false; render(); load(); });
  closeBtns.forEach(function (b) { b.addEventListener("click", function () { modal.hidden = true; }); });
  modal.addEventListener("click", function (e) { if (e.target === modal) modal.hidden = true; });
  search.addEventListener("input", render);
  colorSel.addEventListener("change", render);
  tabs.forEach(function (b) { b.addEventListener("click", function () { tab = b.dataset.guiaTab; render(); }); });
})();
