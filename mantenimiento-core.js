'use strict';
// Mantenimiento: ficha de cada máquina y plan preventivo. Por defecto cada máquina tiene una revisión
// MENSUAL, una TRIMESTRAL y revisiones MANUALES (a demanda). Las máquinas se clasifican por operación:
// manual, semiautomática o automática (cambia la lista de chequeo).
// El plan se cruza con Calidad: si una máquina acumula incidencias de producción, se adelanta su
// revisión y se propone un correctivo.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.MantenimientoCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const OPERACION = { manual: 'Manual', semiautomatica: 'Semiautomática', automatica: 'Automática', molde: 'Molde (parte de la línea)' };
  const TIPOS_OT = { mensual: 'Revisión mensual', trimestral: 'Revisión trimestral', manual: 'Revisión manual (a demanda)', correctivo: 'Correctivo' };
  const FRECUENCIA_DIAS = { mensual: 30, trimestral: 91 };

  const CHEQUEO = {
    comun: ['Limpieza general y retiro de rebabas', 'Ajuste de tornillería y bases', 'Estado de guardas y paradas de emergencia', 'Lubricación de puntos indicados por el fabricante'],
    manual: ['Desgaste de cuchillas y herramientas de corte', 'Holguras en manivelas y guías'],
    semiautomatica: ['Rodillos y alineación de la lámina', 'Cilindros hidráulicos o neumáticos: fugas y presión', 'Sensores de fin de carrera'],
    automatica: ['Tablero eléctrico: aprietes, temperatura y protecciones', 'Variadores, encoders y calibración del corte', 'Respaldo de parámetros del controlador (PLC)', 'Prueba de producción y medida de tolerancias'],
    molde: ['Limpieza de cavidades y respiraderos de vapor', 'Fisuras, golpes o deformación en el molde', 'Cierre y ajuste de las dos mitades', 'Estado del desmoldante y de los expulsores'],
    trimestral: ['Revisión de motores y reductores (ruido, temperatura, aceite)', 'Medición de aislamiento eléctrico', 'Cambio de filtros y aceite según horas de uso'],
  };
  function listaChequeo(equipo, tipo) {
    if (equipo.operacion === 'molde') return [...CHEQUEO.molde, ...(tipo === 'trimestral' ? ['Medición de dimensiones de la pieza contra la medida nominal'] : [])];
    return [...CHEQUEO.comun, ...(CHEQUEO[equipo.operacion] || []), ...(tipo === 'trimestral' ? CHEQUEO.trimestral : [])];
  }

  const ultima = (ordenes, equipo, tipo) =>
    ordenes.filter((o) => o.equipo === equipo && o.tipo === tipo && o.fecha_realizada).map((o) => C.aFecha(o.fecha_realizada)).sort().pop() || '';

  /**
   * Plan de mantenimiento: qué toca, cuándo y con qué prioridad.
   * @returns [{ equipo, tipo, fecha, vencida, prioridad, motivo, chequeo }]
   */
  function plan({ equipos = [], ordenes = [], incidencias = [], hoy, horizonteDias = 60, ventanaIncidenciasDias = 90 } = {}) {
    const H = C.aFecha(hoy || new Date());
    const limite = C.sumarDias(H, horizonteDias);
    const out = [];
    equipos.forEach((e) => {
      const incs = incidencias.filter((i) => i.equipo === e.codigo && C.difDias(H, i.fecha) <= ventanaIncidenciasDias);
      ['mensual', 'trimestral'].forEach((tipo) => {
        const yaProgramada = ordenes.find((o) => o.equipo === e.codigo && o.tipo === tipo && !o.fecha_realizada && !['anulada', 'incumplida'].includes(o.estado));
        const base = ultima(ordenes, e.codigo, tipo) || C.aFecha(e.fecha_alta) || H;
        let fecha = yaProgramada ? C.aFecha(yaProgramada.fecha_programada) : C.sumarDias(base, FRECUENCIA_DIAS[tipo]);
        let motivo = yaProgramada ? 'Programada' : ultima(ordenes, e.codigo, tipo) ? `Última: ${ultima(ordenes, e.codigo, tipo)}` : 'Sin historial: primera revisión';
        if (tipo === 'trimestral' && incs.length >= 2 && fecha > H) {
          fecha = H;
          motivo = `Adelantada: ${incs.length} incidencias de calidad en ${ventanaIncidenciasDias} días`;
        }
        if (fecha <= limite) {
          const crit = C.norm(e.criticidad);
          const prioridad = fecha < H || incs.length >= 2 || crit === 'alta' ? 'alta' : crit === 'media' || incs.length === 1 ? 'media' : 'baja';
          out.push({ equipo: e, tipo, fecha, vencida: fecha < H, prioridad, motivo, chequeo: listaChequeo(e, tipo) });
        }
      });
      incs
        .filter((i) => i.estado !== 'cerrada' && !ordenes.some((o) => o.incidencia_ref === i.id))
        .forEach((i) => out.push({ equipo: e, tipo: 'correctivo', fecha: H, vencida: false, prioridad: 'alta', motivo: `Incidencia ${i.id}: ${String(i.descripcion || '').slice(0, 80)}`, incidencia: i.id, chequeo: listaChequeo(e, 'manual') }));
    });
    const orden = { alta: 0, media: 1, baja: 2 };
    return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || orden[a.prioridad] - orden[b.prioridad]);
  }

  // Clasificación de cada intervención (la carga el responsable de mantenimiento).
  const MOTIVOS = { averia: 'Incidencia o avería', emergencia: 'Emergencia', preventivo: 'Prevención (plan)', mejora: 'Mejora' };
  const NATURALEZA = { mecanica: 'Mecánica', electrica: 'Eléctrica', humana: 'Humana (operación)' };
  const SIGUIENTE_PASO = { estandar: 'Mantenimiento estándar', cambio_pieza: 'Cambio de pieza', reemplazo: 'Reemplazo de máquina', formacion: 'Formación del personal' };
  function validarOrden(o) {
    const e = [];
    if (!o.equipo) e.push('Elija la máquina o el molde.');
    if (!MOTIVOS[o.motivo]) e.push('Indique el motivo.');
    if (o.motivo !== 'preventivo' && !NATURALEZA[o.naturaleza]) e.push('Indique si la falla es mecánica, eléctrica o humana.');
    if (o.motivo !== 'preventivo' && !String(o.hallazgos || '').trim()) e.push('Describa qué falló.');
    if (o.estado === 'hecha' && !SIGUIENTE_PASO[o.siguiente_paso]) e.push('Indique el siguiente paso.');
    return e;
  }

  // ---- Mantenimientos programados: guardar, reprogramar (máx. 30 días), incumplidos y cierre ----
  const MAX_REPROGRAMACION_DIAS = 30;
  /** Convierte lo que toca del plan en órdenes pendientes guardadas (sin duplicar). */
  function programar({ equipos = [], ordenes = [], incidencias = [], hoy } = {}) {
    return plan({ equipos, ordenes, incidencias, hoy })
      .filter((p) => p.motivo !== 'Programada' && !ordenes.some((o) => o.equipo === p.equipo.codigo && o.tipo === p.tipo && o.estado === 'pendiente' && (!p.incidencia || o.incidencia_ref === p.incidencia)))
      .map((p) => { const H = C.aFecha(hoy || new Date()); const f = p.fecha < H ? H : p.fecha; return { id: '', equipo: p.equipo.codigo, tipo: p.tipo, motivo: p.tipo === 'correctivo' ? 'averia' : 'preventivo', fecha_programada: f, fecha_original: f, prioridad: p.prioridad, nota: p.motivo, incidencia_ref: p.incidencia || '', estado: 'pendiente' }; });
  }
  /**
   * Pendientes cuya fecha ya pasó: quedan como «incumplida» y nace una nueva orden «fuera de plazo» para hoy.
   * @returns {{ incumplidas: string[], nuevas: object[] }}
   */
  function revisarVencidas(ordenes = [], hoy) {
    const H = C.aFecha(hoy || new Date());
    const venc = ordenes.filter((o) => o.estado === 'pendiente' && C.aFecha(o.fecha_programada) && C.aFecha(o.fecha_programada) < H);
    return {
      incumplidas: venc.map((o) => o.id),
      nuevas: venc.map((o) => ({ id: '', equipo: o.equipo, tipo: o.tipo, motivo: o.motivo, fecha_programada: H, fecha_original: H, prioridad: 'alta', fuera_plazo: true, origen: o.id, nota: `Fuera de plazo: ${o.id} no se hizo el ${o.fecha_programada}`, incidencia_ref: o.incidencia_ref || '', estado: 'pendiente' })),
    };
  }
  const editableSinDireccion = (o, hoy) => o.estado === 'pendiente' && C.aFecha(o.fecha_programada) >= C.aFecha(hoy);
  /** Cambiar la fecha: hasta 30 días desde la fecha original; lo vencido o incumplido solo lo cambia Dirección. */
  function reprogramar(o, nuevaFecha, { hoy, esDireccion = false } = {}) {
    const F = C.aFecha(nuevaFecha);
    if (!F) throw new Error('Fecha no válida.');
    if (!esDireccion && !editableSinDireccion(o, hoy)) throw new Error('Este mantenimiento ya venció: solo Dirección puede modificarlo.');
    if (Math.abs(C.difDias(F, o.fecha_original || o.fecha_programada)) > MAX_REPROGRAMACION_DIAS) throw new Error(`Solo se puede mover hasta ${MAX_REPROGRAMACION_DIAS} días desde la fecha original (${o.fecha_original || o.fecha_programada}).`);
    if (F < C.aFecha(hoy) && !esDireccion) throw new Error('No se puede programar en una fecha pasada.');
    return { ...o, fecha_programada: F, fecha_original: o.fecha_original || o.fecha_programada };
  }
  /** Cerrar (hecha) o modificar una intervención. Lo vencido/incumplido solo lo modifica Dirección. */
  function actualizarOrden(o, cambios, { hoy, esDireccion = false } = {}) {
    if (!esDireccion && (o.estado === 'incumplida' || (o.estado === 'pendiente' && C.aFecha(o.fecha_programada) < C.aFecha(hoy)))) throw new Error('Este mantenimiento ya venció: solo Dirección puede modificarlo.');
    const n = { ...o, ...cambios };
    if (n.estado === 'hecha' && !n.fecha_realizada) n.fecha_realizada = C.aFecha(hoy);
    const err = validarOrden({ ...n, motivo: n.motivo || (n.tipo === 'correctivo' ? 'averia' : 'preventivo') });
    if (err.length) throw new Error(err.join(' '));
    return n;
  }

  function kpis({ equipos = [], ordenes = [], desde, hasta, hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    const L = ordenes.filter((o) => C.enPeriodo(o.fecha_programada || o.fecha_realizada, desde, hasta));
    const prev = L.filter((o) => ['mensual', 'trimestral'].includes(o.tipo));
    const prevATiempo = prev.filter((o) => o.fecha_realizada && C.aFecha(o.fecha_realizada) <= C.aFecha(o.fecha_programada));
    const prevVencidas = prev.filter((o) => !o.fecha_realizada && C.aFecha(o.fecha_programada) < H);
    const corr = L.filter((o) => o.tipo === 'correctivo');
    return {
      equipos: equipos.length,
      preventivos: prev.length,
      cumplimientoPreventivo: C.pct(prevATiempo.length, prev.filter((o) => o.fecha_realizada || C.aFecha(o.fecha_programada) < H).length),
      preventivosVencidos: prevVencidas.length,
      correctivos: corr.length,
      horasParada: C.r2(L.reduce((s, o) => s + C.num(o.horas_parada), 0)),
      paradaPorEquipo: C.sumarPor(L, 'equipo', 'horas_parada'),
      correctivosPorEquipo: C.contarPor(corr, 'equipo'),
      porMotivo: C.contarPor(L.filter((o) => o.motivo), (o) => MOTIVOS[o.motivo]),
      porNaturaleza: C.contarPor(L.filter((o) => o.naturaleza), (o) => NATURALEZA[o.naturaleza]),
      porSiguientePaso: C.contarPor(L.filter((o) => o.siguiente_paso), (o) => SIGUIENTE_PASO[o.siguiente_paso]),
      // Confidencial (solo Dirección): costo de las fallas por máquina.
      impactoUsd: C.r2(L.reduce((s, o) => s + C.num(o.impacto_usd), 0)),
      impactoPorEquipo: C.sumarPor(L.filter((o) => C.num(o.impacto_usd) > 0), 'equipo', 'impacto_usd'),
    };
  }

  return { MAX_REPROGRAMACION_DIAS, programar, revisarVencidas, reprogramar, actualizarOrden, MOTIVOS, NATURALEZA, SIGUIENTE_PASO, validarOrden, OPERACION, TIPOS_OT, FRECUENCIA_DIAS, listaChequeo, plan, kpis };
});
