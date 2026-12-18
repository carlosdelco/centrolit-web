'use strict';
// Proveedores: CRM de compras. Datos de contacto, productos que suministran, órdenes de compra, plazos
// reales y las incidencias de calidad atribuidas a cada uno, con una calificación para elegir mejor.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.ProveedoresCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const CATEGORIAS = {
    bobinas: 'Bobinas y láminas de acero', quimicos: 'Químicos (poliol, isocianato, adhesivos)', eps: 'Materia prima de EPS (perla de poliestireno)',
    fijaciones: 'Tornillería y fijaciones', pintura: 'Pintura y recubrimientos', transporte: 'Transporte y fletes', repuestos: 'Repuestos y mantenimiento',
    traslucidas: 'Láminas traslúcidas y accesorios', servicios: 'Servicios', otro: 'Otro',
  };

  // Evaluación del proveedor: entregas a tiempo, incidencias e impacto. Puntaje 0–100.
  function evaluar(proveedor, { ordenesCompra = [], incidencias = [], desde, hasta } = {}) {
    const nombre = C.norm(proveedor.nombre);
    const ocs = ordenesCompra.filter((o) => C.norm(o.proveedor) === nombre && C.enPeriodo(o.fecha, desde, hasta));
    const recibidas = ocs.filter((o) => o.fecha_recibida);
    const aTiempo = recibidas.filter((o) => !o.fecha_requerida || C.aFecha(o.fecha_recibida) <= C.aFecha(o.fecha_requerida));
    const plazoReal = recibidas.length ? C.r2(recibidas.reduce((s, o) => s + C.difDias(o.fecha_recibida, o.fecha), 0) / recibidas.length) : null;
    const incs = incidencias.filter((i) => C.norm(i.proveedor) === nombre && C.enPeriodo(i.fecha, desde, hasta));
    const impacto = C.r2(incs.reduce((s, i) => s + C.num(i.impacto_usd), 0));
    const pctATiempo = C.pct(aTiempo.length, recibidas.length);
    let puntaje = 100;
    if (pctATiempo != null) puntaje -= Math.round((100 - pctATiempo) * 0.5);
    puntaje -= Math.min(40, incs.length * 10);
    return { ordenes: ocs.length, recibidas: recibidas.length, pctATiempo, plazoReal, plazoPactado: C.num(proveedor.plazo_entrega_dias) || null, incidencias: incs.length, impactoUsd: impacto, puntaje: Math.max(0, puntaje), nivel: puntaje >= 85 ? 'Confiable' : puntaje >= 65 ? 'Vigilar' : 'Crítico' };
  }

  // Proveedores que suministran un artículo o categoría (para la orden de compra).
  const paraProducto = (proveedores, texto) => {
    const q = C.norm(texto);
    return proveedores.filter((p) => (p.productos_json || []).some((x) => C.norm(x).includes(q) || q.includes(C.norm(x)) || C.norm(CATEGORIAS[x] || '').includes(q)));
  };

  return { CATEGORIAS, evaluar, paraProducto };
});
