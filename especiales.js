// Guía de exámenes ESPECIALES (los que piden algo más que "pinchar y listo":
// medicamentos, horarios, fichas, consentimientos, cuidados de la muestra).
// Es una lista fija editable acá mismo: cada entrada se muestra tal cual
// en la app del auxiliar y del logístico. Para agregar uno, copia un bloque.
//   nombre      → cómo se llama
//   alias       → otras formas de escribirlo en la planilla (para el buscador)
//   tubo        → texto libre del tubo/muestra
//   pasos       → qué hacer, en orden
//   alertas     → cosas que NO se pueden olvidar
//   pendiente   → true = falta completar con la guía completa de RutaLab
(function () {
  window.EXAMENES_ESPECIALES = [
    {
      nombre: "Litio",
      alias: ["litio sérico", "litemia"],
      tubo: "",
      pasos: [
        "Pasar a las 6 AM.",
        "El paciente debe tomar sus medicamentos ese día.",
        "Preguntar la dosis de litio.",
        "Diligenciar la ficha de toxicología y el consentimiento.",
      ],
      alertas: [],
      pendiente: true,
    },
    {
      nombre: "Ácido valproico",
      alias: ["valproato", "acido valproico"],
      tubo: "",
      pasos: [
        "Pasar a las 6 AM.",
        "El paciente debe tomar sus medicamentos ese día.",
        "Preguntar la dosis de ácido valproico.",
        "Diligenciar la ficha de toxicología y el consentimiento.",
      ],
      alertas: [],
      pendiente: true,
    },
  ];

  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function norm(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  // Dibuja la lista (con filtro de texto opcional) dentro de `container`.
  window.renderExamenesEspeciales = function (container, term) {
    var q = norm(term);
    var items = window.EXAMENES_ESPECIALES.filter(function (e) {
      return !q || norm([e.nombre].concat(e.alias || []).join(" ")).indexOf(q) !== -1;
    });
    if (items.length === 0) {
      container.innerHTML = '<p class="card-hint">Sin resultados.</p>';
      return;
    }
    container.innerHTML = items.map(function (e) {
      return '<div class="especial-card">' +
        '<div class="especial-title">⚠️ ' + esc(e.nombre) + '</div>' +
        (e.tubo ? '<div class="especial-tubo">🧪 ' + esc(e.tubo) + '</div>' : '') +
        (e.pasos && e.pasos.length ? '<ol class="especial-pasos">' + e.pasos.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ol>' : '') +
        (e.alertas && e.alertas.length ? '<div class="especial-alertas">' + e.alertas.map(function (a) { return '<div>🚨 ' + esc(a) + '</div>'; }).join('') + '</div>' : '') +
        (e.pendiente ? '<div class="especial-pend">Información tomada de la planilla; falta completarla con la guía de RutaLab.</div>' : '') +
        '</div>';
    }).join('');
  };
})();
