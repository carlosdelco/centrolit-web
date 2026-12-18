'use strict';
// Instalación: empieza cuando Producción entrega el material en obra. Lleva cuadrilla, días estimados y
// reales, fecha requerida, riesgos de seguridad y temas de calidad. Al terminar se genera la
// VALUACIÓN, con el mismo formato que usa hoy el grupo (ver «VALUACION NITROVEN SOLUTIONS»):
// secciones (techo, pantallas, fletes y montajes…) con partidas de cantidad presupuestada, cantidad
// ejecutada en cada valuación, precio US$ y totales; luego anticipos y «por cancelar».
//
// Regla: ninguna valuación sale al cliente sin la revisión de Alberto del Corral Y de Violeta Chang.
// Este núcleo solo cambia el estado a «aprobada»; el envío lo hace una persona (no se manda nada solo).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.InstalacionCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const ESTADOS_OBRA = { programada: 'Programada', en_curso: 'En curso', pausada: 'Pausada', terminada: 'Terminada', valuada: 'Valuada', cerrada: 'Cerrada' };
  const REVISORES_VALUACION = ['alberto', 'violeta']; // claves de Personal; se cruzan con el correo real en la app
  const ESTADOS_VAL = { borrador: 'Borrador', en_revision: 'En revisión de Dirección', aprobada: 'Aprobada', devuelta: 'Devuelta con observaciones', enviada: 'Enviada al cliente' };
  const NIVELES_RIESGO = ['bajo', 'medio', 'alto'];

  // Crea la obra a partir del pedido y de la entrega de producción.
  function obraDesdeEntrega(pedido, entrega = {}) {
    return {
      id: '', pedido_ref: pedido.codigo_pedido || pedido.origen_oferta || '', cliente: pedido.cliente || '',
      obra: pedido.tipo_obra ? `${pedido.tipo_obra} · ${pedido.ciudad_obra || ''}`.trim() : pedido.direccion_obra || '',
      direccion: pedido.direccion_obra || '', cuadrilla: '', supervisor: '', comercial: pedido.registrado_por || '',
      fecha_entrega_material: C.aFecha(entrega.fecha || ''), fecha_inicio: '', dias_estimados: '', fecha_requerida: C.aFecha(entrega.fecha_requerida || ''),
      fecha_fin: '', riesgos_json: [], calidad_json: [], estado: 'programada', valuacion_id: '',
    };
  }

  // Días hábiles (lunes a sábado, como se trabaja en obra) entre inicio y fin, ambos incluidos.
  function diasObra(desde, hasta, diasLaborables = [1, 2, 3, 4, 5, 6]) {
    if (!desde || !hasta) return null;
    let k = 0;
    for (let f = C.aFecha(desde); f <= C.aFecha(hasta); f = C.sumarDias(f, 1)) if (diasLaborables.includes(C.diaSemana(f))) k++;
    return k;
  }
  function fechaFinEstimada(obra, diasLaborables = [1, 2, 3, 4, 5, 6]) {
    if (!obra.fecha_inicio || !C.num(obra.dias_estimados)) return '';
    let f = C.aFecha(obra.fecha_inicio), k = diasLaborables.includes(C.diaSemana(f)) ? 1 : 0;
    while (k < C.num(obra.dias_estimados)) {
      f = C.sumarDias(f, 1);
      if (diasLaborables.includes(C.diaSemana(f))) k++;
    }
    return f;
  }
  function estadoPlazo(obra, hoy) {
    const H = C.aFecha(hoy || new Date());
    const fin = obra.fecha_fin || (['terminada', 'valuada', 'cerrada'].includes(obra.estado) ? '' : fechaFinEstimada(obra));
    if (!obra.fecha_requerida || !fin) return { estado: 'sin_dato', dias: null };
    const d = C.difDias(fin, obra.fecha_requerida);
    if (obra.fecha_fin) return { estado: d > 0 ? 'entregada_tarde' : 'a_tiempo', dias: d };
    if (H > obra.fecha_requerida) return { estado: 'vencida', dias: C.difDias(H, obra.fecha_requerida) };
    return { estado: d > 0 ? 'en_riesgo' : 'en_plazo', dias: d };
  }

  // ---- Valuación ----
  // partida: { seccion, descripcion, unidad, presupuestada, ejecutadas:[v1, v2…] (acumulado de cada
  //            valuación), precio, detalle }
  function calcularValuacion({ partidas = [], anticipos = [], numero = 1 } = {}) {
    const secciones = [];
    let presupuestado = 0, ejecutadoAcum = 0, ejecutadoEsta = 0;
    const filas = partidas.map((p) => {
      const ej = (p.ejecutadas || []).map(C.num);
      const acum = ej.slice(0, numero).reduce((a, b) => Math.max(a, b), 0); // cantidades acumuladas
      const anterior = numero > 1 ? ej.slice(0, numero - 1).reduce((a, b) => Math.max(a, b), 0) : 0;
      const totalPres = C.r2(C.num(p.presupuestada) * C.num(p.precio));
      const totalAcum = C.r2(acum * C.num(p.precio));
      const totalEsta = C.r2((acum - anterior) * C.num(p.precio));
      presupuestado += totalPres; ejecutadoAcum += totalAcum; ejecutadoEsta += totalEsta;
      if (p.seccion && !secciones.includes(p.seccion)) secciones.push(p.seccion);
      const exceso = acum > C.num(p.presupuestada);
      return { ...p, cantidadAcumulada: acum, totalPresupuestado: totalPres, totalAcumulado: totalAcum, totalEstaValuacion: totalEsta, exceso };
    });
    const totalAnticipos = C.r2(anticipos.reduce((s, a) => s + C.num(a.monto != null ? a.monto : a), 0));
    return {
      filas, secciones, numero,
      totalPresupuestado: C.r2(presupuestado),
      totalEjecutado: C.r2(ejecutadoAcum),
      totalEstaValuacion: C.r2(ejecutadoEsta),
      totalAnticipos,
      porCancelar: C.r2(ejecutadoAcum - totalAnticipos),
      adicionales: filas.filter((f) => f.exceso).map((f) => f.descripcion),
    };
  }

  // Editar la valuación desde el sistema (como una oferta). Cualquier cambio la devuelve a revisión:
  // las aprobaciones anteriores dejan de valer.
  function editarPartidas(valuacion, partidas, { usuario } = {}) {
    if (!REVISORES_VALUACION.includes(C.norm(usuario))) throw new Error('Solo Alberto y Violeta pueden modificar valuaciones.');
    if (valuacion.estado === 'enviada') throw new Error('La valuación ya fue enviada; haga una nueva valuación.');
    const limpias = partidas.filter((p) => String(p.descripcion || '').trim()).map((p) => ({ ...p, presupuestada: C.num(p.presupuestada), precio: C.num(p.precio), ejecutadas: (p.ejecutadas || []).map(C.num) }));
    return { ...valuacion, partidas: limpias, estado: 'en_revision', revision_json: {}, modificada_por: usuario };
  }

  // ---- Parte diario de obra (desde el teléfono o por correo) ----
  const CAMPOS_PARTE = ['obra', 'fecha', 'cuadrilla', 'personas', 'horas', 'avance', 'incidencias', 'material_faltante'];
  function validarParte(p, obras = []) {
    const e = [];
    if (!obras.some((o) => o.id === p.obra_id)) e.push('Elija la obra.');
    if (!C.aFecha(p.fecha)) e.push('Falta la fecha.');
    if (!(C.num(p.personas) > 0)) e.push('Indique cuántas personas trabajaron.');
    if (!String(p.avance || '').trim()) e.push('Describa el avance del día.');
    return e;
  }
  /**
   * Lee un correo con el formato acordado (una línea «Campo: valor» por dato) y lo convierte en parte.
   * Así el jefe de cuadrilla puede mandar el parte por correo a partes@… y el sistema lo carga solo.
   *   Obra: OB-2026-0019 · Fecha: 08/12/2026 · Personas: 5 · Horas: 8 · Avance: 120 m2 de cubierta
   *   Incidencias: … · Material faltante: …
   */
  function leerParteCorreo(texto, { remitente = '', obras = [] } = {}) {
    const p = { origen: 'correo', remitente };
    const map = { obra: 'obra_id', fecha: 'fecha', cuadrilla: 'cuadrilla', personas: 'personas', horas: 'horas', avance: 'avance', incidencias: 'incidencias', 'material faltante': 'material_faltante', m2: 'm2_dia' };
    String(texto || '').split(/\r?\n/).forEach((l) => {
      const m = l.match(/^\s*([A-Za-zÁÉÍÓÚáéíóúñ0-9 ]+?)\s*:\s*(.+)$/);
      if (!m) return;
      const k = map[C.norm(m[1])];
      if (k) p[k] = m[2].trim();
    });
    if (p.fecha && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(p.fecha)) { const [d, mm, a] = p.fecha.split('/'); p.fecha = `${a}-${mm.padStart(2, '0')}-${d.padStart(2, '0')}`; }
    if (p.obra_id) { const o = obras.find((x) => C.norm(x.id) === C.norm(p.obra_id) || C.norm(x.pedido_ref) === C.norm(p.obra_id)); if (o) p.obra_id = o.id; }
    ['personas', 'horas', 'm2_dia'].forEach((k) => { if (p[k] != null) p[k] = C.num(p[k]); });
    return { parte: p, errores: validarParte(p, obras) };
  }

  // Flujo de revisión: cada revisor aprueba o devuelve. Solo con ambas aprobaciones queda «aprobada».
  function revisar(valuacion, revisor, decision, comentario = '', fecha) {
    const quien = C.norm(revisor);
    if (!REVISORES_VALUACION.includes(quien)) throw new Error('Solo Alberto del Corral y Violeta Chang pueden revisar valuaciones.');
    if (!['aprobar', 'devolver'].includes(decision)) throw new Error('Decisión inválida.');
    if (valuacion.estado === 'enviada') throw new Error('La valuación ya fue enviada al cliente.');
    const rev = { ...(valuacion.revision_json || {}) };
    rev[quien] = { decision, comentario, fecha: C.aFecha(fecha || new Date()) };
    let estado = 'en_revision';
    if (decision === 'devolver') estado = 'devuelta';
    else if (REVISORES_VALUACION.every((r) => rev[r]?.decision === 'aprobar')) estado = 'aprobada';
    return { ...valuacion, revision_json: rev, estado };
  }
  // Marca la valuación como enviada SOLO si está aprobada por ambos. El envío real (correo) lo hace una
  // persona; la app no manda correos sin consentimiento.
  function marcarEnviada(valuacion, fecha) {
    if (valuacion.estado !== 'aprobada') throw new Error('No se puede enviar: falta la aprobación de Alberto y de Violeta.');
    return { ...valuacion, estado: 'enviada', enviada_en: C.aFecha(fecha || new Date()) };
  }

  /**
   * KPIs de instalación.
   *  - días reales vs planificados
   *  - incidencias en obra del año, obras realizadas
   *  - entregas perfectas (0 incidencias, 0 retraso) y cuadrilla responsable
   *  - cuadrilla con más dificultades (incidencias + retrasos)
   */
  function kpis({ obras = [], incidencias = [], anio, hoy } = {}) {
    const A = String(anio || C.anio(hoy || new Date()));
    const terminadas = obras.filter((o) => o.fecha_fin && C.anio(o.fecha_fin) === A);
    const incObra = incidencias.filter((i) => i.tipo === 'interna_instalacion' && C.anio(i.fecha) === A);
    const incDe = (o) => incObra.filter((i) => i.obra_id === o.id || (i.pedido_ref && i.pedido_ref === o.pedido_ref)).length;
    const filas = terminadas.map((o) => {
      const reales = diasObra(o.fecha_inicio, o.fecha_fin);
      const plan = C.num(o.dias_estimados) || null;
      const tarde = o.fecha_requerida && C.aFecha(o.fecha_fin) > C.aFecha(o.fecha_requerida);
      const inc = incDe(o);
      return { obra: o, reales, plan, desvio: reales != null && plan ? reales - plan : null, tarde, inc, perfecta: !tarde && inc === 0 };
    });
    const cuadrillas = {};
    filas.forEach((f) => {
      const c = f.obra.cuadrilla || 'Sin cuadrilla';
      const x = (cuadrillas[c] = cuadrillas[c] || { obras: 0, perfectas: 0, incidencias: 0, retrasos: 0, diasReales: 0, diasPlan: 0 });
      x.obras++; x.perfectas += f.perfecta ? 1 : 0; x.incidencias += f.inc; x.retrasos += f.tarde ? 1 : 0;
      x.diasReales += f.reales || 0; x.diasPlan += f.plan || 0;
    });
    const ranking = Object.entries(cuadrillas).map(([nombre, x]) => ({ nombre, ...x, dificultad: x.incidencias + x.retrasos }));
    const mejor = ranking.slice().sort((a, b) => b.perfectas - a.perfectas || a.dificultad - b.dificultad)[0] || null;
    const peor = ranking.slice().sort((a, b) => b.dificultad - a.dificultad || a.perfectas - b.perfectas)[0] || null;
    const conDatos = filas.filter((f) => f.reales != null && f.plan);
    return {
      anio: A,
      obrasRealizadas: terminadas.length,
      obrasEnCurso: obras.filter((o) => ['programada', 'en_curso', 'pausada'].includes(o.estado)).length,
      diasReales: conDatos.reduce((s, f) => s + f.reales, 0),
      diasPlanificados: conDatos.reduce((s, f) => s + f.plan, 0),
      desvioMedioDias: conDatos.length ? C.r2(conDatos.reduce((s, f) => s + f.desvio, 0) / conDatos.length) : null,
      incidenciasAnio: incObra.length,
      entregasPerfectas: filas.filter((f) => f.perfecta).length,
      pctPerfectas: C.pct(filas.filter((f) => f.perfecta).length, filas.length),
      cuadrillas: ranking,
      cuadrillaDestacada: mejor && mejor.perfectas > 0 ? mejor.nombre : null,
      cuadrillaConMasDificultades: peor && peor.dificultad > 0 ? peor.nombre : null,
      detalle: filas,
    };
  }

  return { editarPartidas, CAMPOS_PARTE, validarParte, leerParteCorreo, ESTADOS_OBRA, ESTADOS_VAL, REVISORES_VALUACION, NIVELES_RIESGO, obraDesdeEntrega, diasObra, fechaFinEstimada, estadoPlazo, calcularValuacion, revisar, marcarEnviada, kpis };
});
