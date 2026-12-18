'use strict';
// Producción: órdenes por línea, capacidad diaria (horas con electricidad), plan de 2 semanas, fecha
// estimada de entrega y KPIs.
//
// Capacidad: cada línea tiene un rendimiento (unidades por hora) y unas horas por día por defecto.
// El cálculo es automático, pero cualquier día se puede corregir a mano (Prod_Capacidad): en Venezuela
// las horas con energía eléctrica son las que mandan. Un día corregido a 0 horas no produce.
//
// Los rendimientos de partida son PROVISIONALES: deben calibrarse con los partes de producción reales
// (kpis.rendimientoReal() los calcula a partir de Prod_Registros).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.ProduccionCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const LINEAS = {
    plasticorp: {
      nombre: 'Plasticorp · moldeadora de láminas de anime', planta: 'Plasticorp', unidad: 'lamina',
      rendimiento_h: 0, horas_dia: 8, dias_laborables: [1, 2, 3, 4, 5],
      campos: ['tipo_panel', 'largo_m', 'ancho_m', 'espesor_mm', 'cantidad_laminas'],
      ayuda: 'Indique medidas, el panel al que va destinada la lámina y el número de láminas.',
    },
    plasticorp_moldeados: {
      nombre: 'Plasticorp · moldeadora de productos minoristas', planta: 'Plasticorp', unidad: 'pieza',
      rendimiento_h: 0, horas_dia: 8, dias_laborables: [1, 2, 3, 4, 5],
      campos: ['molde', 'producto', 'cantidad_laminas'],
      ayuda: 'Elija el molde (bolas por diámetro, renos, chimeneas, trineos…) y la cantidad de piezas.',
    },
    paneles: {
      nombre: 'Paneles · paneles termoacústicos', planta: 'Paneles', unidad: 'ml',
      rendimiento_h: 0, horas_dia: 8, dias_laborables: [1, 2, 3, 4, 5],
      campos: ['tipo_panel', 'largo_m', 'ancho_m', 'espesor_mm', 'cantidad_laminas'],
      ayuda: 'Indique medidas, el tipo de panel que se fabrica y el número de láminas.',
    },
    centrolam: {
      nombre: 'Centrolam · láminas corrugadas y otros', planta: 'Centrolam', unidad: 'ml',
      rendimiento_h: 0, horas_dia: 8, dias_laborables: [1, 2, 3, 4, 5],
      campos: ['producto', 'largo_m', 'cantidad_laminas'],
      ayuda: 'Indique el producto, el largo y el número de láminas.',
    },
  };
  // Moldes de la moldeadora de productos minoristas de Plasticorp. Cada molde es también un equipo en
  // Mantenimiento (parte de la línea), así sus incidencias se cruzan con el plan.
  const MOLDES = {
    'MOL-BOLA-05': 'Bolas Ø 5 cm', 'MOL-BOLA-07': 'Bolas Ø 7 cm', 'MOL-BOLA-10': 'Bolas Ø 10 cm', 'MOL-BOLA-15': 'Bolas Ø 15 cm', 'MOL-BOLA-20': 'Bolas Ø 20 cm',
    'MOL-RENO': 'Renos', 'MOL-CHIMENEA': 'Chimeneas', 'MOL-TRINEO': 'Trineos', 'MOL-OTRO': 'Otros moldes',
  };
  const ESTADOS = { pendiente: 'Pendiente', en_proceso: 'En proceso', terminada: 'Terminada', entregada: 'Entregada', anulada: 'Anulada' };

  // Unidades a fabricar de una orden en la unidad de su línea.
  function cantidadOrden(op, linea) {
    const L = LINEAS[linea || op.linea] || {};
    const cant = C.num(op.cantidad_laminas);
    if (L.unidad === 'lamina' || L.unidad === 'pieza') return cant;
    const metros = C.num(op.metros) || cant * C.num(op.largo_m);
    return C.r2(metros);
  }
  const metrosOrden = (op) => C.r2(C.num(op.metros) || C.num(op.cantidad_laminas) * C.num(op.largo_m));

  // Horas disponibles un día en una línea: corrección manual si existe, si no la de por defecto.
  function horasDia(lineaId, fecha, capacidad = [], config = LINEAS) {
    const f = C.aFecha(fecha);
    const manual = capacidad.filter((c) => c.linea === lineaId && C.aFecha(c.fecha) === f).pop();
    if (manual) return Math.max(0, C.num(manual.horas));
    const L = config[lineaId];
    if (!L) return 0;
    return L.dias_laborables.includes(C.diaSemana(f)) ? L.horas_dia : 0;
  }

  /**
   * Plan de producción por línea en un horizonte (por defecto 14 días). Ordena por fecha objetivo
   * (la más urgente primero) y reparte las horas disponibles día a día.
   * Una orden sin materiales confirmados (materiales_ok = 'No') no se programa: queda bloqueada.
   * @returns {{dias: [{fecha, linea, horas, usadas, asignaciones:[{op, horas, cantidad}]}],
   *            ordenes: [{op, horasNecesarias, fechaEstimada, retrasoDias, bloqueada, motivo, fueraDeHorizonte}]}}
   */
  function planificar(ops, { desde, dias = 14, capacidad = [], config = LINEAS, maxDiasBusqueda = 120 } = {}) {
    const inicio = C.aFecha(desde || new Date());
    const activas = ops.filter((o) => ['pendiente', 'en_proceso'].includes(o.estado || 'pendiente'));
    const plan = [], resultado = [];
    const porLinea = {};
    activas.forEach((o) => (porLinea[o.linea] = porLinea[o.linea] || []).push(o));

    Object.entries(porLinea).forEach(([lineaId, lista]) => {
      const L = config[lineaId];
      const cola = lista
        .slice()
        .sort((a, b) => (C.num(a.prioridad) || 999) - (C.num(b.prioridad) || 999) || (C.aFecha(a.fecha_objetivo) || '9999').localeCompare(C.aFecha(b.fecha_objetivo) || '9999') || String(a.id).localeCompare(String(b.id)));
      const restante = new Map();
      cola.forEach((o) => {
        const q = C.num(o.pendiente != null ? o.pendiente : cantidadOrden(o, lineaId));
        const rend = C.num(L?.rendimiento_h);
        restante.set(o, { q, horas: rend > 0 ? q / rend : null });
      });
      // Órdenes sin rendimiento configurado o bloqueadas por materiales: no se pueden programar.
      cola.forEach((o) => {
        const r = restante.get(o);
        if (!L) resultado.push({ op: o, bloqueada: true, motivo: 'Línea desconocida' });
        else if (r.horas == null) resultado.push({ op: o, bloqueada: true, motivo: 'Falta el rendimiento por hora de la línea (Ajustes de producción)' });
        else if (C.norm(o.materiales_ok) === 'no') resultado.push({ op: o, bloqueada: true, motivo: 'Materiales sin confirmar en inventario' });
      });
      const programables = cola.filter((o) => !resultado.some((x) => x.op === o));
      let k = 0;
      let f = inicio;
      for (let d = 0; d < maxDiasBusqueda && k < programables.length; d++, f = C.sumarDias(inicio, d)) {
        let libres = horasDia(lineaId, f, capacidad, config);
        const dia = { fecha: f, linea: lineaId, horas: libres, usadas: 0, asignaciones: [] };
        while (libres > 1e-9 && k < programables.length) {
          const o = programables[k];
          const r = restante.get(o);
          const h = Math.min(libres, r.horas);
          r.horas -= h;
          libres -= h;
          dia.usadas = C.r2(dia.usadas + h);
          dia.asignaciones.push({ op: o.id, horas: C.r2(h), cantidad: C.r2(h * L.rendimiento_h) });
          if (r.horas <= 1e-9) {
            const retraso = o.fecha_objetivo ? C.difDias(f, o.fecha_objetivo) : null;
            resultado.push({ op: o, horasNecesarias: C.r2(r.q / L.rendimiento_h), fechaEstimada: f, retrasoDias: retraso != null ? Math.max(0, retraso) : null, bloqueada: false, fueraDeHorizonte: C.difDias(f, inicio) >= dias });
            k++;
          }
        }
        if (d < dias) plan.push(dia);
      }
      programables.slice(k).forEach((o) => resultado.push({ op: o, bloqueada: true, motivo: `No cabe en ${maxDiasBusqueda} días con la capacidad actual` }));
    });
    return { desde: inicio, dias: plan, ordenes: resultado };
  }

  // Lo que falta por fabricar de una orden, descontando los registros de producción ya hechos.
  function pendienteDeOrden(op, registros) {
    const L = LINEAS[op.linea] || {};
    const hecho = registros.filter((r) => r.op_id === op.id).reduce((s, r) => s + (L.unidad !== 'ml' ? C.num(r.cantidad_laminas) : C.num(r.metros)), 0);
    return Math.max(0, C.r2(cantidadOrden(op) - hecho));
  }

  // Rendimiento real (unidades por hora) de cada línea según los registros — para calibrar LINEAS.
  function rendimientoReal(registros) {
    const out = {};
    Object.keys(LINEAS).forEach((id) => {
      const rs = registros.filter((r) => r.linea === id && C.num(r.horas) > 0);
      const horas = rs.reduce((s, r) => s + C.num(r.horas), 0);
      const q = rs.reduce((s, r) => s + (LINEAS[id].unidad !== 'ml' ? C.num(r.cantidad_laminas) : C.num(r.metros)), 0);
      out[id] = horas > 0 ? C.r2(q / horas) : null;
    });
    return out;
  }

  /**
   * KPIs de producción de un periodo.
   *  - retrasos: órdenes entregadas después de la fecha objetivo (o abiertas que ya la pasaron)
   *  - láminas y metros fabricados por planta, días y horas de producción
   *  - incidencias de calidad de producción
   *  - entregas perfectas: entregadas a tiempo y sin incidencias
   */
  function kpis({ ops = [], registros = [], incidencias = [], desde, hasta, hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    const regs = registros.filter((r) => C.enPeriodo(r.fecha, desde, hasta));
    const porPlanta = {};
    regs.forEach((r) => {
      const p = LINEAS[r.linea]?.planta || r.linea;
      porPlanta[p] = porPlanta[p] || { laminas: 0, piezas: 0, metros: 0, horas: 0, dias: new Set() };
      if (LINEAS[r.linea]?.unidad === 'pieza') porPlanta[p].piezas += C.num(r.cantidad_laminas); else porPlanta[p].laminas += C.num(r.cantidad_laminas);
      porPlanta[p].metros += C.num(r.metros);
      porPlanta[p].horas += C.num(r.horas);
      porPlanta[p].dias.add(C.aFecha(r.fecha));
    });
    const plantas = Object.fromEntries(Object.entries(porPlanta).map(([p, x]) => [p, { laminas: C.r2(x.laminas), piezas: C.r2(x.piezas), metros: C.r2(x.metros), horas: C.r2(x.horas), dias: x.dias.size }]));
    const entregadas = ops.filter((o) => o.fecha_real && C.enPeriodo(o.fecha_real, desde, hasta));
    const tarde = (o) => o.fecha_objetivo && C.aFecha(o.fecha_real) > C.aFecha(o.fecha_objetivo);
    const abiertasVencidas = ops.filter((o) => ['pendiente', 'en_proceso'].includes(o.estado) && o.fecha_objetivo && C.aFecha(o.fecha_objetivo) < H);
    const incProd = incidencias.filter((i) => i.tipo === 'interna_produccion' && C.enPeriodo(i.fecha, desde, hasta));
    const conIncidencia = new Set(incProd.map((i) => i.op_id || i.pedido_ref));
    const perfectas = entregadas.filter((o) => !tarde(o) && !conIncidencia.has(o.id) && !conIncidencia.has(o.pedido_ref));
    return {
      retrasosEntregados: entregadas.filter(tarde).length,
      abiertasVencidas: abiertasVencidas.length,
      retrasos: entregadas.filter(tarde).length + abiertasVencidas.length,
      laminas: C.r2(Object.values(plantas).reduce((s, x) => s + x.laminas, 0)),
      piezas: C.r2(Object.values(plantas).reduce((s, x) => s + x.piezas, 0)),
      metros: C.r2(Object.values(plantas).reduce((s, x) => s + x.metros, 0)),
      porPlanta: plantas,
      diasProduccion: new Set(regs.map((r) => C.aFecha(r.fecha))).size,
      horasProduccion: C.r2(regs.reduce((s, r) => s + C.num(r.horas), 0)),
      incidencias: incProd.length,
      entregadas: entregadas.length,
      entregasPerfectas: perfectas.length,
      pctPerfectas: C.pct(perfectas.length, entregadas.length),
    };
  }

  return { LINEAS, MOLDES, ESTADOS, cantidadOrden, metrosOrden, horasDia, planificar, pendienteDeOrden, rendimientoReal, kpis };
});
