// Guía de exámenes ESPECIALES — mismos campos que tenías en RutaLab
// (tabla examenes_especiales): nombre, tubo, ayuno, preparación,
// "preguntar al paciente" (indicación de dosis) y tiempo crítico.
// Es una lista fija: para agregar o corregir uno, edita este bloque
// (o pásame las filas y las cargo yo).
//   alias      → otras formas de escribirlo en la planilla (lo usa el buscador
//                y el aviso automático en la tarjeta del paciente)
//   pendiente  → true = falta completarlo con los datos de RutaLab
(function () {
  window.EXAMENES_ESPECIALES = [
    {
      nombre: "Litio",
      alias: ["litio sérico", "litemia"],
      tubo: "",
      ayuno: false, ayuno_horas: null,
      preparacion: "Pasar a las 6 AM. El paciente debe tomar sus medicamentos ese día. Diligenciar la ficha de toxicología y el consentimiento.",
      indicacion_dosis: "Preguntar la dosis de litio.",
      tiempo_critico: "",
      pendiente: true,
    },
    {
      nombre: "Ácido valproico",
      alias: ["valproato", "acido valproico"],
      tubo: "",
      ayuno: false, ayuno_horas: null,
      preparacion: "Pasar a las 6 AM. El paciente debe tomar sus medicamentos ese día. Diligenciar la ficha de toxicología y el consentimiento.",
      indicacion_dosis: "Preguntar la dosis de ácido valproico.",
      tiempo_critico: "",
      pendiente: true,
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
