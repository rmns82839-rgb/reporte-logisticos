// Guía de exámenes ESPECIALES — mismos campos que tenías en RutaLab
// (tabla examenes_especiales): nombre, tubo, ayuno, preparación,
// "preguntar al paciente" (indicación de dosis) y tiempo crítico.
// Es una lista fija: para agregar o corregir uno, edita este bloque
// (o pásame las filas y las cargo yo).
//   alias      → otras formas de escribirlo en la planilla (lo usa el buscador
//                y el aviso automático en la tarjeta del paciente)
(function () {
  window.EXAMENES_ESPECIALES = [
    {
      nombre: "Ácido Valproico (Valproemia)",
      alias: ["valproato", "acido valproico", "valproemia", "valproico"],
      tubo: "Amarillo",
      ayuno: true, ayuno_horas: 6,
      preparacion: "Tomar la muestra ANTES de la dosis matutina. Usualmente 10-12 horas después de la última dosis nocturna. Indicar la hora exacta de la última toma al momento de la toma.",
      indicacion_dosis: "Preguntar al paciente: dosis actual (mg), frecuencia de toma y hora exacta de la última dosis",
      tiempo_critico: "Nivel valle: 10-12 horas después de la última dosis",
    },
    {
      nombre: "Litio (Litemia)",
      alias: ["litio", "litemia", "litio serico"],
      tubo: "Amarillo",
      ayuno: false, ayuno_horas: null,
      preparacion: "NO se requiere ayuno estricto, pero el tiempo es CRÍTICO. Tomar exactamente 12 horas después de la última dosis. Si la última dosis fue a las 8:00 p.m., la muestra debe tomarse a las 8:00 a.m. del día siguiente.",
      indicacion_dosis: "Preguntar al paciente: dosis actual (mg), frecuencia de toma y hora exacta de la última dosis",
      tiempo_critico: "EXACTAMENTE 12 horas después de la última dosis — más importante que el ayuno",
    },
  ];

  var EMOJI_TUBO = { amarillo: "🟡", lila: "🟣", morado: "🟣", azul: "🔵", rojo: "🔴", verde: "🟢", "azul rey": "👑", transparente: "⚪", orina: "💧", "orina 24h": "🕐", saliva: "💦", "materia fecal": "💩", laminas: "🩸" };

  function esc(t) {
    return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function norm(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  // Exámenes especiales que aparecen nombrados en un texto (ej. los exámenes
  // de un paciente) — para avisar automáticamente en su tarjeta.
  window.especialesParaTexto = function (texto) {
    var t = norm(texto);
    if (!t) return [];
    return window.EXAMENES_ESPECIALES.filter(function (e) {
      return [e.nombre].concat(e.alias || []).some(function (n) { n = norm(n); return n && t.indexOf(n) !== -1; });
    });
  };

  function cardHtml(e) {
    var emo = EMOJI_TUBO[norm(e.tubo)] || "🧪";
    return '<div class="especial-card">' +
      '<div class="especial-title">' + emo + " " + esc(e.nombre) + "</div>" +
      '<div class="especial-chips">' +
        (e.tubo ? '<span class="especial-chip">' + emo + " " + esc(e.tubo) + "</span>" : "") +
        (e.ayuno ? '<span class="especial-chip warn">🍽️ Ayuno ' + esc(e.ayuno_horas || "") + "h</span>" : '<span class="especial-chip ok">✓ Sin ayuno</span>') +
      "</div>" +
      (e.preparacion ? '<div class="especial-line"><b>📋 Preparación:</b> ' + esc(e.preparacion) + "</div>" : "") +
      (e.indicacion_dosis ? '<div class="especial-line dosis"><b>💊 Preguntar al paciente:</b> ' + esc(e.indicacion_dosis) + "</div>" : "") +
      (e.tiempo_critico ? '<div class="especial-line critico"><b>⏰ Tiempo crítico:</b> ' + esc(e.tiempo_critico) + "</div>" : "") +
      (e.pendiente ? '<div class="especial-pend">Datos básicos tomados de la planilla; falta completar con tu tabla de RutaLab.</div>' : "") +
      "</div>";
  }

  // Dibuja la lista (con filtro de texto opcional) dentro de `container`.
  window.renderExamenesEspeciales = function (container, term) {
    var q = norm(term);
    var items = window.EXAMENES_ESPECIALES.filter(function (e) {
      return !q || norm([e.nombre].concat(e.alias || []).join(" ")).indexOf(q) !== -1;
    });
    container.innerHTML = items.length ? items.map(cardHtml).join("") : '<p class="card-hint">Sin resultados.</p>';
  };
  window.especialCardHtml = cardHtml;
})();
