'use strict';
// Post venta (Marketing): avisos de seguimiento que se generan solos a partir del flujo.
//   1. Al entregar producto u obra: pedir valoración NPS y reseña en Google.
//   2. A los 3 meses de la entrega: el comercial contacta al cliente. Se le prepara un BORRADOR de correo
//      para que lo revise y lo envíe desde su buzón (la app nunca envía correos sola).
//   3. Tras cerrar una incidencia de calidad con el cliente: llamada de seguimiento.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.PostventaCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TIPOS = {
    valoracion: { l: 'Pedir valoración NPS y reseña en Google', dias: 0 },
    seguimiento_90: { l: 'Contacto comercial a los 3 meses', dias: 90 },
    post_incidencia: { l: 'Seguimiento tras cierre de incidencia', dias: 7 },
  };

  /**
   * Avisos pendientes a partir de las entregas (pedidos entregados u obras terminadas) y de las
   * incidencias cerradas. No duplica los que ya existen en Postventa_Seguimientos.
   * entregas: [{ pedido_ref, cliente, comercial, fecha_entrega, correo, contacto }]
   */
  function generarAvisos({ entregas = [], incidencias = [], existentes = [], hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    const ya = new Set(existentes.map((s) => `${s.tipo}|${s.pedido_ref || ''}|${s.incidencia_ref || ''}`));
    const out = [];
    const add = (a) => {
      const k = `${a.tipo}|${a.pedido_ref || ''}|${a.incidencia_ref || ''}`;
      if (!ya.has(k)) { ya.add(k); out.push(a); }
    };
    entregas.forEach((e) => {
      if (!e.fecha_entrega) return;
      ['valoracion', 'seguimiento_90'].forEach((tipo) => {
        const debida = C.sumarDias(e.fecha_entrega, TIPOS[tipo].dias);
        if (debida <= C.sumarDias(H, 7)) add({ id: '', tipo, pedido_ref: e.pedido_ref, incidencia_ref: '', cliente: e.cliente, comercial: e.comercial || '', fecha_debida: debida, fecha_hecha: '', resultado: '', borrador: tipo === 'seguimiento_90' ? borradorSeguimiento(e) : tipo === 'valoracion' ? borradorValoracion(e) : null });
      });
    });
    incidencias
      .filter((i) => i.estado === 'cerrada' && i.cerrada_en && i.cliente)
      .forEach((i) => {
        const debida = C.sumarDias(i.cerrada_en, TIPOS.post_incidencia.dias);
        if (debida <= C.sumarDias(H, 7)) add({ id: '', tipo: 'post_incidencia', pedido_ref: i.pedido_ref || '', incidencia_ref: i.id, cliente: i.cliente, comercial: '', fecha_debida: debida, fecha_hecha: '', resultado: '', borrador: borradorPostIncidencia(i) });
      });
    return out.sort((a, b) => a.fecha_debida.localeCompare(b.fecha_debida));
  }

  const saludo = (e) => (e.contacto ? `Estimado/a ${e.contacto}:` : 'Estimados señores:');

  function borradorValoracion(e) {
    return {
      asunto: `¿Cómo fue su experiencia con Grupo Centrolit? · ${e.cliente}`,
      cuerpo: `${saludo(e)}\n\nGracias por confiar en Grupo Centrolit para su proyecto. Su opinión nos ayuda a mejorar.\n\n¿Qué tan probable es que nos recomiende a un colega? Responda con un número del 0 al 10: [ENLACE ENCUESTA NPS]\n\nSi quedó satisfecho, le agradeceríamos una reseña en Google: [ENLACE RESEÑA GOOGLE]\n\nQuedamos a su orden.\n\nGrupo Centrolit`,
    };
  }
  function borradorSeguimiento(e) {
    return {
      asunto: `Seguimiento de su proyecto · ${e.cliente}`,
      cuerpo: `${saludo(e)}\n\nHan pasado tres meses desde la entrega de su pedido ${e.pedido_ref}. Queremos confirmar que todo se mantiene en perfecto estado y que el resultado cumple con lo que usted esperaba.\n\nSi tiene alguna observación o un nuevo proyecto en planos, con gusto le atendemos.\n\nSaludos cordiales,\n\n[NOMBRE DEL COMERCIAL]\nGrupo Centrolit · 0241-814.59.73`,
    };
  }
  function borradorPostIncidencia(i) {
    return {
      asunto: `Seguimiento de su caso ${i.id}`,
      cuerpo: `Estimados señores de ${i.cliente}:\n\nHace unos días cerramos su caso ${i.id}. Queremos confirmar que la solución aplicada resolvió la situación por completo.\n\nCualquier comentario adicional será bien recibido.\n\nGrupo Centrolit · Calidad`,
    };
  }

  // NPS = % promotores (9-10) - % detractores (0-6).
  function nps(respuestas) {
    const v = respuestas.map((r) => (typeof r === 'object' ? r.nps : r)).filter((x) => x !== '' && x != null).map(C.num);
    if (!v.length) return { nps: null, respuestas: 0, promotores: 0, pasivos: 0, detractores: 0 };
    const p = v.filter((x) => x >= 9).length, d = v.filter((x) => x <= 6).length;
    return { nps: Math.round(((p - d) / v.length) * 100), respuestas: v.length, promotores: p, pasivos: v.length - p - d, detractores: d };
  }

  function kpis({ encuestas = [], seguimientos = [], desde, hasta, hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    const env = encuestas.filter((e) => C.enPeriodo(e.fecha_envio, desde, hasta));
    const resp = env.filter((e) => e.fecha_respuesta);
    const seg = seguimientos.filter((s) => C.enPeriodo(s.fecha_debida, desde, hasta));
    const hechos = seg.filter((s) => s.fecha_hecha);
    const aTiempo = hechos.filter((s) => C.aFecha(s.fecha_hecha) <= C.sumarDias(s.fecha_debida, 3));
    return {
      ...nps(resp),
      encuestasEnviadas: env.length,
      tasaRespuesta: C.pct(resp.length, env.length),
      resenasGoogle: env.filter((e) => C.norm(e.resena_google) === 'si' || e.resena_google === true).length,
      seguimientosDebidos: seg.length,
      seguimientosHechos: hechos.length,
      seguimientosATiempo: C.pct(aTiempo.length, hechos.length),
      seguimientosAtrasados: seg.filter((s) => !s.fecha_hecha && C.aFecha(s.fecha_debida) < H).length,
    };
  }

  return { TIPOS, generarAvisos, borradorValoracion, borradorSeguimiento, borradorPostIncidencia, nps, kpis };
});
