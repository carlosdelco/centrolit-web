'use strict';
// Finanzas (CONFIDENCIAL · solo Dirección y con contraseña de pantalla): margen medio, ticket medio y
// volumen del año. Los costos salen del BOM valorizado (costo del material + mano de obra + flete) que se
// guarda en cada pedido como costo_total_usd; si un pedido no lo tiene, queda fuera del margen y se avisa.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.FinanzasCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  // El costo sale de la oferta que originó el pedido (la oferta ya trae costos y márgenes). Si la oferta
  // no lo tiene, se usa el costo cargado en el pedido. Devuelve también de dónde salió cada costo.
  function costoDePedido(p, ofertas = []) {
    const o = ofertas.find((x) => x.id && (x.id === p.origen_oferta || x.pedido_ref === p.codigo_pedido));
    if (o && C.num(o.costo_usd) > 0) return { costo: C.num(o.costo_usd), fuente: 'oferta', oferta: o.id };
    if (o && C.num(o.margen_pct) > 0 && C.num(p.monto_total_usd) > 0) return { costo: C.r2(C.num(p.monto_total_usd) * (1 - C.num(o.margen_pct) / 100)), fuente: 'oferta (margen)', oferta: o.id };
    if (C.num(p.costo_total_usd) > 0) return { costo: C.num(p.costo_total_usd), fuente: 'pedido' };
    return { costo: 0, fuente: '' };
  }
  function kpis({ pedidos: pedidos0 = [], ofertas = [], ordenesProduccion = [], obras = [], entregas = [], facturas = [], anio } = {}) {
    const A = String(anio || C.anio(new Date()));
    const pedidos = pedidos0.map((p) => { const c = costoDePedido(p, ofertas); return { ...p, costo_total_usd: c.costo || '', fuente_costo: c.fuente }; });
    const P = pedidos.filter((p) => C.anio(p.fecha_creacion) === A && C.norm(p.estado) !== 'anulado');
    const conCosto = P.filter((p) => C.num(p.costo_total_usd) > 0 && C.num(p.monto_total_usd) > 0);
    const venta = conCosto.reduce((s, p) => s + C.num(p.monto_total_usd), 0);
    const costo = conCosto.reduce((s, p) => s + C.num(p.costo_total_usd), 0);
    const totalVentas = P.reduce((s, p) => s + C.num(p.monto_total_usd), 0);
    const F = facturas.filter((f) => C.anio(f.fecha) === A);
    const porMes = {};
    P.forEach((p) => {
      const m = C.mes(p.fecha_creacion);
      const x = (porMes[m] = porMes[m] || { ventas: 0, margen: 0 });
      x.ventas = C.r2(x.ventas + C.num(p.monto_total_usd));
      if (C.num(p.costo_total_usd) > 0) x.margen = C.r2(x.margen + C.num(p.monto_total_usd) - C.num(p.costo_total_usd));
    });
    return {
      anio: A,
      ventasUsd: C.r2(totalVentas),
      margenUsd: C.r2(venta - costo),
      margenPct: C.pct(venta - costo, venta),
      ticketMedioUsd: P.length ? C.r2(totalVentas / P.length) : null,
      pedidos: P.length,
      pedidosSinCosto: P.length - conCosto.length,
      costosDesdeOferta: conCosto.filter((p) => String(p.fuente_costo).startsWith('oferta')).length,
      obras: obras.filter((o) => o.fecha_fin && C.anio(o.fecha_fin) === A).length,
      producciones: ordenesProduccion.filter((o) => o.fecha_real && C.anio(o.fecha_real) === A).length,
      entregasMaterial: entregas.filter((e) => C.anio(e.fecha_entrega) === A).length,
      clientesFacturados: new Set((F.length ? F : P).map((x) => C.norm(x.cliente))).size,
      porMes,
      margenPorPlanta: C.sumarPor(conCosto, (p) => ({ P: 'Paneles', S: 'Centrolam', V: 'Varios' }[String(p.codigo_pedido).charAt(0)] || 'Otro'), (p) => C.num(p.monto_total_usd) - C.num(p.costo_total_usd)),
    };
  }
  return { kpis, costoDePedido };
});
