'use strict';
// RRHH (confidencial, solo Dirección y con contraseña): cuadrillas por obra (cambian de una obra a otra),
// horas por persona y proyecto (modificables), pago de nómina y comisiones de ventas por conversión.
// Tarifas, porcentajes y recargos los define Dirección; nada queda fijo en el código.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.RrhhCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const ROLES = { direccion: 'Dirección', coordinacion_ventas: 'Coordinación de ventas', gerente_planta: 'Gerente de planta', inventario: 'Inventario y almacén', mantenimiento: 'Mantenimiento', calidad: 'Calidad', it: 'IT', supervisor: 'Supervisor de obra', techador: 'Techador / montador', ayudante: 'Ayudante', operador: 'Operador de máquina', chofer: 'Chofer', vendedor: 'Ventas', administrativo: 'Administración' };

  // ---- Cuadrillas por obra ----
  // asignaciones: [{ id, obra_id, persona_id, rol, desde, hasta }]
  function cuadrillaDe(obraId, asignaciones, fecha) {
    const F = fecha && C.aFecha(fecha);
    return asignaciones.filter((a) => a.obra_id === obraId && (!F || ((!a.desde || a.desde <= F) && (!a.hasta || a.hasta >= F))));
  }
  function validarAsignacion(a, asignaciones = []) {
    const e = [];
    if (!a.obra_id) e.push('Elija la obra.');
    if (!a.persona_id) e.push('Elija la persona.');
    if (a.hasta && a.desde && a.hasta < a.desde) e.push('La fecha de fin es anterior al inicio.');
    const choque = asignaciones.find((x) => x.persona_id === a.persona_id && x.obra_id !== a.obra_id && x.id !== a.id && (!x.hasta || !a.desde || x.hasta >= a.desde) && (!a.hasta || !x.desde || a.hasta >= x.desde));
    if (choque) e.push(`Esa persona ya está en ${choque.obra_id} en esas fechas: cierre esa asignación o ajuste las fechas.`);
    return e;
  }

  // ---- Horas ----
  // horas: [{ id, fecha, persona_id, proyecto (obra_id u OP o 'Planta'), horas, horas_extra, nota }]
  function validarHoras(h, { asignaciones = [] } = {}) {
    const e = [];
    if (!h.persona_id) e.push('Elija la persona.');
    if (!C.aFecha(h.fecha)) e.push('Falta la fecha.');
    if (!h.proyecto) e.push('Indique la obra o el proyecto.');
    const t = C.num(h.horas) + C.num(h.horas_extra);
    if (!(t > 0)) e.push('Indique las horas.');
    if (t > 16) e.push('Más de 16 horas en un día: revise el dato.');
    if (String(h.proyecto).startsWith('OB-') && !cuadrillaDe(h.proyecto, asignaciones, h.fecha).some((a) => a.persona_id === h.persona_id)) e.push(`Esa persona no figura en la cuadrilla de ${h.proyecto} ese día.`);
    return e;
  }

  /**
   * Nómina del período. personal: [{ id, nombre, rol, tarifa_hora_usd }]
   * config: { recargo_extra_pct (p. ej. 50) }
   */
  function nomina({ personal = [], horas = [], desde, hasta, recargo_extra_pct = 50 } = {}) {
    const H = horas.filter((h) => C.enPeriodo(h.fecha, desde, hasta));
    const filas = personal.map((p) => {
      const mias = H.filter((h) => h.persona_id === p.id);
      const normales = C.r2(mias.reduce((s, h) => s + C.num(h.horas), 0));
      const extra = C.r2(mias.reduce((s, h) => s + C.num(h.horas_extra), 0));
      const t = C.num(p.tarifa_hora_usd);
      const pago = C.r2(normales * t + extra * t * (1 + C.num(recargo_extra_pct) / 100));
      const porProyecto = {};
      mias.forEach((h) => { porProyecto[h.proyecto] = C.r2((porProyecto[h.proyecto] || 0) + C.num(h.horas) * t + C.num(h.horas_extra) * t * (1 + C.num(recargo_extra_pct) / 100)); });
      return { persona: p, normales, extra, pago, porProyecto, sinTarifa: !t && (normales + extra) > 0 };
    }).filter((f) => f.normales + f.extra > 0);
    const porProyecto = {};
    filas.forEach((f) => Object.entries(f.porProyecto).forEach(([k, v]) => { porProyecto[k] = C.r2((porProyecto[k] || 0) + v); }));
    return { filas, total: C.r2(filas.reduce((s, f) => s + f.pago, 0)), porProyecto, sinTarifa: filas.filter((f) => f.sinTarifa).map((f) => f.persona.nombre) };
  }

  /**
   * Comisiones de ventas por conversión. Cuenta lo COBRADO en el período (no lo vendido).
   * reglas: { [vendedor]: { pct, bono_pct, umbral_conversion } }  (las define Dirección, por persona)
   * cobros: [{ pedido_ref, fecha, monto_usd }]
   */
  function comisiones({ ofertas = [], pedidos = [], cobros = [], reglas = {}, desde, hasta } = {}) {
    const vendedores = [...new Set([...ofertas.map((o) => o.comercial), ...Object.keys(reglas)].filter(Boolean))];
    return vendedores.map((v) => {
      const O = ofertas.filter((o) => o.comercial === v && C.enPeriodo(o.fecha_cierre || o.fecha, desde, hasta));
      const ganadas = O.filter((o) => o.estado === 'ganada').length, cerradas = O.filter((o) => ['ganada', 'perdida'].includes(o.estado)).length;
      const conversion = C.pct(ganadas, cerradas);
      const misPedidos = new Set(pedidos.filter((p) => p.registrado_por === v).map((p) => p.codigo_pedido));
      const cobrado = C.r2(cobros.filter((c) => misPedidos.has(c.pedido_ref) && C.enPeriodo(c.fecha, desde, hasta)).reduce((s, c) => s + C.num(c.monto_usd), 0));
      const r = reglas[v] || {};
      const base = C.r2(cobrado * C.num(r.pct) / 100);
      const bono = conversion != null && C.num(r.umbral_conversion) > 0 && conversion >= C.num(r.umbral_conversion) ? C.r2(cobrado * C.num(r.bono_pct) / 100) : 0;
      return { vendedor: v, ofertasCerradas: cerradas, ganadas, conversion, cobrado, pct: C.num(r.pct), comision: base, bono, total: C.r2(base + bono), sinRegla: !reglas[v] };
    });
  }
  // Directorio de personal: función, fecha de ingreso y horario (visible al área RRHH y normativa).
  function validarPersona(p) {
    const e = [];
    if (!String(p.nombre || '').trim()) e.push('Falta el nombre y apellido.');
    if (!ROLES[p.rol] && !String(p.funcion || '').trim()) e.push('Indique la función.');
    if (p.fecha_ingreso && !C.aFecha(p.fecha_ingreso)) e.push('La fecha de ingreso no es válida.');
    return e;
  }
  function antiguedad(fechaIngreso, hoy) {
    if (!C.aFecha(fechaIngreso)) return '';
    const d = C.difDias(C.aFecha(hoy || new Date()), C.aFecha(fechaIngreso));
    const dias = Math.abs(d);
    const a = Math.floor(dias / 365.25), m = Math.floor((dias - a * 365.25) / 30.44);
    return a ? `${a} año${a > 1 ? 's' : ''}${m ? ` y ${m} mes${m > 1 ? 'es' : ''}` : ''}` : m ? `${m} mes${m === 1 ? '' : 'es'}` : 'menos de 1 mes';
  }
  return { validarPersona, antiguedad, ROLES, cuadrillaDe, validarAsignacion, validarHoras, nomina, comisiones };
});
