'use strict';
// El trayecto de un pedido, de punta a punta, para que el sistema avise qué toca y quién lo tiene:
//   lead → oferta → pedido → BOM → inventario (reserva) / producción / compra → instalación (si aplica)
//   → entrega (obra o producto) → facturación → cierre.
// La etapa se DEDUCE de los datos que ya existen (no se escribe a mano), así no hay dos verdades.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.FlujoCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const ETAPAS = [
    { id: 'lead', l: 'Lead', area: 'Marketing' },
    { id: 'oferta', l: 'Oferta', area: 'Ventas' },
    { id: 'pedido', l: 'Pedido', area: 'Ventas' },
    { id: 'bom', l: 'Materiales (BOM)', area: 'Ventas' },
    { id: 'abastecimiento', l: 'Inventario / compras', area: 'Inventarios' },
    { id: 'produccion', l: 'Producción', area: 'Producción' },
    { id: 'instalacion', l: 'Instalación', area: 'Obras' },
    { id: 'entrega', l: 'Entrega', area: 'Operaciones' },
    { id: 'facturacion', l: 'Facturación', area: 'Administración' },
    { id: 'cierre', l: 'Cierre', area: 'Administración' },
  ];
  // Días máximos razonables en cada etapa antes de avisar (ajustables).
  const UMBRAL_DIAS = { lead: 2, oferta: 7, pedido: 2, bom: 2, abastecimiento: 5, produccion: 15, instalacion: 20, entrega: 3, facturacion: 3, cierre: 15 };

  const si = (v) => v === true || ['si', 'sí', 'yes', 'true', '1'].includes(C.norm(v));

  /**
   * Etapa actual de un pedido a partir de sus datos relacionados.
   * ctx = { pedido, lineas, reservas, ordenesProduccion, ordenesCompra, obra, entrega, factura }
   */
  function etapaPedido(ctx) {
    const { pedido, lineas = [], ordenesProduccion = [], ordenesCompra = [], obra, entrega, factura } = ctx;
    if (!pedido) return { etapa: 'oferta', siguiente: 'Convertir la oferta ganada en pedido', bloqueos: [] };
    const bloqueos = [];
    const conMontaje = si(pedido.incluye_montaje);
    if (factura && factura.cerrada) return { etapa: 'cierre', siguiente: 'Pedido cerrado', bloqueos };
    if (factura) return { etapa: 'cierre', siguiente: 'Confirmar cobro y cerrar el pedido', bloqueos };
    if (entrega && (!conMontaje || (obra && ['terminada', 'valuada', 'cerrada'].includes(obra.estado)))) {
      if (conMontaje && obra && obra.estado !== 'valuada' && obra.estado !== 'cerrada') return { etapa: 'facturacion', siguiente: 'Preparar la valuación para revisión de Dirección', bloqueos };
      return { etapa: 'facturacion', siguiente: 'Emitir nota de entrega / factura (suministro, montaje y flete por separado)', bloqueos };
    }
    if (obra && ['programada', 'en_curso', 'pausada'].includes(obra.estado)) {
      if (!obra.cuadrilla) bloqueos.push('Obra sin cuadrilla asignada');
      return { etapa: 'instalacion', siguiente: obra.estado === 'programada' ? 'Iniciar la instalación' : 'Terminar la instalación', bloqueos };
    }
    if (!lineas.length) return { etapa: 'bom', siguiente: 'Cargar los materiales del pedido (BOM)', bloqueos };
    const opAbiertas = ordenesProduccion.filter((o) => ['pendiente', 'en_proceso'].includes(o.estado));
    const ocAbiertas = ordenesCompra.filter((o) => !['recibida', 'anulada'].includes(o.estado));
    if (ocAbiertas.length) {
      bloqueos.push(...ocAbiertas.map((o) => `Compra pendiente: ${o.descripcion} (${o.cantidad} ${o.unidad})`));
      return { etapa: 'abastecimiento', siguiente: 'Recibir las compras pendientes', bloqueos };
    }
    if (opAbiertas.length) return { etapa: 'produccion', siguiente: `Terminar ${opAbiertas.length} orden(es) de producción`, bloqueos };
    if (!ctx.bomResuelto) return { etapa: 'abastecimiento', siguiente: 'Contrastar el BOM con inventario (reservar / producir / comprar)', bloqueos };
    if (conMontaje && !obra) return { etapa: 'instalacion', siguiente: 'Entregar material en obra y abrir la instalación', bloqueos };
    return { etapa: 'entrega', siguiente: conMontaje ? 'Registrar la entrega de la obra' : 'Despachar o entregar el producto', bloqueos };
  }

  // Pedidos que llevan demasiado tiempo en la misma etapa.
  function estancados(items, hoy, umbral = UMBRAL_DIAS) {
    const H = C.aFecha(hoy || new Date());
    return items
      .filter((x) => x.desde && C.difDias(H, x.desde) > (umbral[x.etapa] || 7))
      .map((x) => ({ ...x, dias: C.difDias(H, x.desde), area: ETAPAS.find((e) => e.id === x.etapa)?.area }));
  }

  // Embudo: cuántos pedidos hay en cada etapa.
  const embudo = (etapas) => ETAPAS.map((e) => ({ ...e, n: etapas.filter((x) => x === e.id).length }));


  /**
   * Resumen para la reunión semanal (datos de seguimiento, sin montos ni información confidencial):
   * pedidos ganados, obras y producciones en proceso, entregas de la semana, incidencias y actividades clave.
   */
  function resumenSemana({ desde, hasta, ofertas = [], pedidos = [], ordenesProduccion = [], obras = [], entregas = [], incidencias = [], ordenesMant = [], actividades = [] } = {}) {
    const en = (f) => C.enPeriodo(f, desde, hasta);
    return {
      ganados: [...ofertas.filter((o) => o.estado === 'ganada' && en(o.fecha_cierre || o.fecha)).map((o) => ({ ref: o.pedido_ref || o.id, cliente: o.cliente })),
        ...pedidos.filter((p) => en(p.fecha_creacion) && !ofertas.some((o) => o.pedido_ref === p.codigo_pedido)).map((p) => ({ ref: p.codigo_pedido, cliente: p.cliente }))],
      produccionesEnProceso: ordenesProduccion.filter((o) => ['pendiente', 'en_proceso'].includes(o.estado)).map((o) => ({ ref: o.id, texto: `${o.producto} · ${o.obra}`, objetivo: o.fecha_objetivo })),
      obrasEnProceso: obras.filter((o) => ['programada', 'en_curso', 'pausada'].includes(o.estado)).map((o) => ({ ref: o.id, texto: `${o.obra} · ${o.cuadrilla || 'sin cuadrilla'}`, objetivo: o.fecha_requerida })),
      entregas: [...entregas.filter((e) => en(e.fecha_entrega)).map((e) => ({ ref: e.pedido_ref, texto: e.cliente })), ...ordenesProduccion.filter((o) => en(o.fecha_real)).map((o) => ({ ref: o.id, texto: `${o.producto} · ${o.obra}` }))],
      incidencias: incidencias.filter((i) => en(i.fecha) || (i.estado !== 'cerrada')).map((i) => ({ ref: i.id, texto: i.descripcion, estado: i.estado })),
      actividades: [...ordenesMant.filter((o) => en(o.fecha_programada) || en(o.fecha_realizada)).map((o) => ({ ref: o.id, texto: `Mantenimiento ${o.tipo} · ${o.equipo}` })), ...actividades.filter((a) => en(a.fecha)).map((a) => ({ ref: a.id, texto: `${a.tipo === 'feria' ? 'Feria' : a.tipo === 'taller' ? 'Taller' : 'Actividad'}: ${a.tema} · ${a.lugar}` }))],
    };
  }

  return { resumenSemana, ETAPAS, UMBRAL_DIAS, etapaPedido, estancados, embudo };
});
