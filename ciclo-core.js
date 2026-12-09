'use strict';
// Ciclo del pedido entre Ventas, Inventarios, Compras, Producción y Obras. Cada paso devuelve los
// movimientos a guardar y los AVISOS para el área que debe actuar. Nada se envía a terceros.
//
//  1. Pedido ganado  -> revisión automática del inventario (reservas, órdenes de producción y de compra).
//  2. Orden de compra -> Compras revisa el borrador de correo y lo envía al proveedor (persona, no sistema).
//  3. Llega la mercancía -> Inventarios da la entrada (documento + testigo). Se cierra la OC, se reserva
//     para el pedido y se avisa: a Producción si hay que transformarlo; a Ventas u Obras si va directo.
//  4. Producción marca la orden terminada -> entra al inventario reservado para el pedido y se avisa a
//     Ventas (entrega) u Obras (instalación).
//  5. Despacho -> nota de entrega: sale del inventario y queda la entrega (cliente u obra).
//  6. Obra terminada -> acta de entrega; aviso a Dirección (valuación final) y a Post venta.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'), require('./inventario-core'), require('./avisos-core'));
  else root.CicloCore = factory(root.Comun, root.InventarioCore, root.AvisosCore);
})(typeof self !== 'undefined' ? self : this, function (C, INV, AV) {
  const conMontaje = (p) => /^s/i.test(String(p?.incluye_montaje || ''));
  const itemDeOp = (op, items) => items.find((i) => i.codigo === op.codigo) || items.find((i) => C.norm(i.descripcion) === C.norm(op.producto));

  // ---------- Stock: tabla completa ----------
  // Costo medio ponderado de las entradas con costo (carga inicial y compras / producción valorada).
  function costoMedio(movs, codigo) {
    let q = 0, v = 0;
    movs.filter((m) => m.codigo === codigo && ['inicial', 'entrada'].includes(m.tipo) && C.num(m.costo_unitario_usd) > 0)
      .forEach((m) => { q += C.num(m.cantidad); v += C.num(m.cantidad) * C.num(m.costo_unitario_usd); });
    return q > 0 ? C.r2(v / q) : null;
  }
  function estadoStock(item, libre, fisico, margen = 0.15) {
    const min = C.num(item.minimo), max = C.num(item.maximo);
    if (min > 0 && libre < min) return 'bajo_minimo';
    if (min > 0 && libre <= min * (1 + margen)) return 'cerca_minimo';
    if (max > 0 && fisico > max) return 'sobre_maximo';
    return 'ok';
  }
  const ESTADOS_STOCK = { bajo_minimo: 'Bajo el mínimo', cerca_minimo: 'Cerca del mínimo', sobre_maximo: 'Sobre el máximo', ok: 'Normal' };
  function tablaStock(items, movs, { margen = 0.15 } = {}) {
    const ex = INV.existencias(movs);
    return items.map((i) => {
      const e = ex[i.codigo] || { fisico: 0, reservado: 0, disponible: 0 };
      const cm = costoMedio(movs, i.codigo);
      const optimo = C.num(i.optimo) || C.r2((C.num(i.minimo) + C.num(i.maximo)) / 2);
      return { ...i, fisico: e.fisico, reservado: e.reservado, libre: e.disponible, optimo, estado: estadoStock(i, e.disponible, e.fisico, margen), costoMedio: cm, valor: cm == null ? null : C.r2(e.fisico * cm), sugerido: Math.max(0, C.r2(optimo - e.disponible)) };
    });
  }
  function valorInventario(filas) {
    const conValor = filas.filter((f) => f.valor != null);
    return { totalUsd: C.r2(conValor.reduce((s, f) => s + f.valor, 0)), sinCosto: filas.filter((f) => f.valor == null && f.fisico > 0).length, porPlanta: C.sumarPor(conValor, (f) => f.planta || '—', (f) => f.valor) };
  }
  function avisosStock(items, movs, { fecha_hora } = {}) {
    return tablaStock(items, movs).filter((f) => ['bajo_minimo', 'cerca_minimo'].includes(f.estado)).map((f) => AV.crear({
      area: 'proveedores', tipo: 'stock_minimo', ref: f.codigo, fecha_hora,
      titulo: `${f.descripcion}: ${ESTADOS_STOCK[f.estado].toLowerCase()}`,
      texto: `Libre ${f.libre} ${f.unidad} (mínimo ${C.num(f.minimo)}, óptimo ${f.optimo}). Revisar compra de ${f.sugerido} ${f.unidad} para volver al óptimo.`,
    }));
  }

  // ---------- 1. Pedido ganado: revisión automática ----------
  function alGanarPedido(pedido, { lineas, items, movs, usuario, fecha_hora, lineaProduccion } = {}) {
    const ref = pedido.codigo_pedido;
    const plan = INV.resolverBom(ref, lineas.filter((l) => l.pedido_ref === ref), items, movs, { fecha: C.aFecha(fecha_hora), usuario, fechaRequerida: pedido.fecha_requerida, cliente: pedido.cliente, obra: pedido.tipo_obra, lineaProduccion });
    const avisos = [];
    if (plan.ordenesProduccion.length) avisos.push(AV.crear({ area: 'produccion', tipo: 'produccion_pendiente', ref, fecha_hora, titulo: `${ref}: ${plan.ordenesProduccion.length} producto(s) por fabricar`, texto: plan.ordenesProduccion.map((o) => `${o.producto}: ${o.nota}`).join('\n') + `\nFecha requerida: ${pedido.fecha_requerida || '—'}` }));
    if (plan.ordenesCompra.length) avisos.push(AV.crear({ area: 'proveedores', tipo: 'oc_creada', ref, fecha_hora, titulo: `${ref}: ${plan.ordenesCompra.length} orden(es) de compra por enviar`, texto: plan.ordenesCompra.map((o) => `${o.descripcion}: ${o.cantidad} ${o.unidad}`).join('\n') }));
    if (plan.completo) avisos.push(AV.crear({ area: conMontaje(pedido) ? 'instalacion' : 'ventas', tipo: 'material_disponible', ref, fecha_hora, titulo: `${ref}: todo el material está en inventario y reservado`, texto: conMontaje(pedido) ? 'Puede programarse la obra.' : 'Puede coordinarse la entrega con el cliente.' }));
    return { plan, avisos };
  }

  // ---------- 2. Orden de compra ----------
  const ESTADOS_OC = { por_aprobar: 'Por enviar', enviada: 'Enviada al proveedor', confirmada: 'Confirmada por el proveedor', parcial: 'Recibida en parte', recibida: 'Recibida (cerrada)', anulada: 'Anulada' };
  // Borrador de correo. Lo revisa y lo envía una persona de Compras desde su propio correo.
  function correoProveedor(oc, proveedor = {}, { firmante = '', empresa = 'Grupo Centrolit' } = {}) {
    return {
      para: proveedor.correo || '', asunto: `Orden de compra ${oc.id} · ${empresa}`,
      cuerpo: `Buenos días${proveedor.contacto ? ', ' + proveedor.contacto : ''}:\n\nLe enviamos la orden de compra ${oc.id}:\n\n- ${oc.descripcion} (${oc.codigo}): ${oc.cantidad} ${oc.unidad}\n- Fecha requerida: ${oc.fecha_requerida || 'a convenir'}\n- Entrega en: ${oc.lugar_entrega || 'nuestro depósito'}\n\nPor favor confírmenos disponibilidad, precio y fecha de entrega respondiendo a este correo.\n\nSaludos cordiales,\n${firmante}\n${empresa}`,
    };
  }
  function ocAtrasadas(ocs, hoy) {
    return ocs.filter((o) => ['enviada', 'confirmada', 'parcial'].includes(o.estado) && C.aFecha(o.fecha_prometida || o.fecha_requerida) && C.aFecha(o.fecha_prometida || o.fecha_requerida) < hoy)
      .map((o) => ({ oc: o, dias: Math.abs(C.difDias(o.fecha_prometida || o.fecha_requerida, hoy)) }));
  }

  // ---------- 3. Recepción (entrada de inventario) ----------
  /**
   * @param rec { cantidad, costo_unitario_usd, documento, recibido_por, testigo, fecha, bultos? }
   * @returns {{ movimientos, oc, avisos, errores }}
   */
  function recibirOC(oc, rec, { items = [], pedidos = [], fecha_hora } = {}) {
    const errores = [];
    const q = C.num(rec.cantidad);
    if (!(q > 0)) errores.push('Indique la cantidad recibida.');
    if (!String(rec.documento || '').trim()) errores.push('Falta el documento del proveedor (nota de entrega o factura).');
    if (!rec.recibido_por) errores.push('Falta quién recibe.');
    if (!rec.testigo || C.norm(rec.testigo) === C.norm(rec.recibido_por)) errores.push('El testigo debe ser otra persona.');
    if (['recibida', 'anulada'].includes(oc.estado)) errores.push(`La orden ${oc.id} ya está ${ESTADOS_OC[oc.estado].toLowerCase()}.`);
    if (errores.length) return { movimientos: [], oc, avisos: [], errores };
    const fecha = C.aFecha(rec.fecha || fecha_hora);
    const recibidoTotal = C.r2(C.num(oc.recibido) + q);
    const completa = recibidoTotal >= C.num(oc.cantidad) - 1e-9;
    const base = { fecha, codigo: oc.codigo, cantidad: q, usuario: rec.recibido_por, testigo: rec.testigo, documento: rec.documento, oc_ref: oc.id };
    const movimientos = [{ ...base, id: '', tipo: 'entrada', costo_unitario_usd: rec.costo_unitario_usd || '', nota: `Recepción ${oc.id}${rec.bultos ? ' · bultos ' + rec.bultos : ''}` }];
    const avisos = [];
    const pedido = pedidos.find((p) => p.codigo_pedido === oc.pedido_ref);
    if (pedido) {
      movimientos.push({ ...base, id: '', tipo: 'reserva', pedido_ref: pedido.codigo_pedido, nota: `Reserva al recibir ${oc.id}` });
      const item = items.find((i) => i.codigo === oc.codigo) || {};
      const transformar = item.tipo === 'materia_prima';
      const area = transformar ? 'produccion' : conMontaje(pedido) ? 'instalacion' : 'ventas';
      avisos.push(AV.crear({
        area, tipo: 'material_disponible', ref: `${pedido.codigo_pedido}/${oc.id}`, fecha_hora,
        titulo: `${pedido.codigo_pedido}: llegó ${item.descripcion || oc.descripcion}`,
        texto: `${q} ${oc.unidad} recibidos (${completa ? 'orden completa' : 'parcial: faltan ' + C.r2(C.num(oc.cantidad) - recibidoTotal)}). ` + (transformar ? 'Ya puede fabricarse la orden de producción de este pedido.' : conMontaje(pedido) ? 'Material reservado para la obra.' : 'Material reservado: puede coordinarse la entrega con el cliente.'),
      }));
    }
    return { movimientos, oc: { ...oc, recibido: recibidoTotal, estado: completa ? 'recibida' : 'parcial', fecha_recibida: completa ? fecha : oc.fecha_recibida || '', documento_recepcion: rec.documento }, avisos, errores };
  }

  // ---------- 4. Producción ----------
  // Productos de un pedido que se fabrican y cuánto falta (para crear la orden desde el pedido).
  function productosAFabricar(pedidoRef, { lineas = [], items = [], movs = [], ops = [] } = {}) {
    const res = INV.reservadoPara(movs, pedidoRef);
    return lineas.filter((l) => l.pedido_ref === pedidoRef).map((l) => ({ l, item: INV.articuloDeLinea(l, items) }))
      .filter((x) => x.item && x.item.tipo === 'ensamblado')
      .map(({ l, item }) => {
        const necesita = INV.cantidadLinea(l, item);
        const enOrden = ops.filter((o) => o.pedido_ref === pedidoRef && itemDeOp(o, items)?.codigo === item.codigo && o.estado !== 'anulada').reduce((s, o) => s + C.num(/^(ml|m)$/.test(C.norm(item.unidad)) ? o.metros : o.cantidad_laminas), 0);
        return { codigo: item.codigo, producto: item.descripcion, unidad: item.unidad, planta: item.planta, necesita, reservado: res[item.codigo] || 0, enOrden, porOrdenar: Math.max(0, C.r2(necesita - (res[item.codigo] || 0) - enOrden)), linea: l };
      });
  }
  // Orden de prioridad: 1 = primero. Mover arriba/abajo reescribe los números de toda la lista.
  function priorizar(ops, id, dir) {
    const lista = ops.filter((o) => !['terminada', 'anulada'].includes(o.estado)).slice()
      .sort((a, b) => (C.num(a.prioridad) || 999) - (C.num(b.prioridad) || 999) || String(a.fecha_objetivo || '9999').localeCompare(String(b.fecha_objetivo || '9999')));
    const i = lista.findIndex((o) => o.id === id), j = i + (dir === 'arriba' ? -1 : 1);
    if (i >= 0 && j >= 0 && j < lista.length) [lista[i], lista[j]] = [lista[j], lista[i]];
    return lista.map((o, k) => ({ id: o.id, prioridad: k + 1 }));
  }
  function terminarOP(op, { cantidad, usuario, fecha_hora, items = [], pedidos = [] } = {}) {
    const errores = [];
    if (['terminada', 'anulada'].includes(op.estado)) errores.push(`La orden ${op.id} ya está ${op.estado}.`);
    const item = itemDeOp(op, items);
    if (!item) errores.push(`El producto «${op.producto}» no está en el catálogo de inventario.`);
    const q = C.num(cantidad) || (item && /^(ml|m)$/.test(C.norm(item.unidad)) ? C.num(op.metros) : C.num(op.cantidad_laminas));
    if (!(q > 0)) errores.push('Indique la cantidad terminada.');
    if (errores.length) return { errores, movimientos: [], op, avisos: [] };
    const fecha = C.aFecha(fecha_hora);
    const pedido = pedidos.find((p) => p.codigo_pedido === op.pedido_ref);
    const movimientos = [{ id: '', fecha, codigo: item.codigo, tipo: 'entrada', cantidad: q, usuario, documento: op.id, nota: `Producción terminada ${op.id}` }];
    const avisos = [];
    if (pedido) {
      movimientos.push({ id: '', fecha, codigo: item.codigo, tipo: 'reserva', cantidad: q, pedido_ref: pedido.codigo_pedido, usuario, documento: op.id, nota: `Reserva de producción ${op.id}` });
      avisos.push(AV.crear({ area: conMontaje(pedido) ? 'instalacion' : 'ventas', tipo: 'produccion_terminada', ref: `${pedido.codigo_pedido}/${op.id}`, fecha_hora, titulo: `${pedido.codigo_pedido}: ${op.producto} terminado`, texto: `${q} ${item.unidad} listos en ${item.planta || 'planta'}. ` + (conMontaje(pedido) ? 'Coordinar el traslado a obra y la cuadrilla.' : 'Coordinar la entrega con el cliente.') }));
    }
    return { errores, movimientos, op: { ...op, estado: 'terminada', fecha_real: fecha, cantidad_terminada: q, terminada_por: usuario }, avisos };
  }

  // ---------- 5. Despacho ----------
  function despachar(pedido, { documento, destino = 'cliente', recibe = '', usuario, fecha_hora, movs = [], items = [] } = {}) {
    const errores = [];
    if (!String(documento || '').trim()) errores.push('Falta el número de la nota de entrega.');
    const res = INV.reservadoPara(movs, pedido.codigo_pedido);
    const lineas = Object.entries(res).filter(([, q]) => q > 0);
    if (!lineas.length) errores.push('Este pedido no tiene material reservado para despachar.');
    if (errores.length) return { errores, movimientos: [], entrega: null, avisos: [] };
    const fecha = C.aFecha(fecha_hora);
    const movimientos = lineas.map(([codigo, q]) => ({ id: '', fecha, codigo, tipo: 'salida', cantidad: q, pedido_ref: pedido.codigo_pedido, usuario, documento, nota: destino === 'obra' ? 'Despacho a obra' : 'Entrega al cliente' }));
    const entrega = { pedido_ref: pedido.codigo_pedido, cliente: pedido.cliente, comercial: pedido.registrado_por, fecha_entrega: fecha, destino, documento, contacto: recibe, despachado_por: usuario, detalle: lineas.map(([c, q]) => `${items.find((i) => i.codigo === c)?.descripcion || c}: ${q}`).join('; ') };
    const avisos = destino === 'obra'
      ? [AV.crear({ area: 'instalacion', tipo: 'material_en_obra', ref: pedido.codigo_pedido, fecha_hora, titulo: `${pedido.codigo_pedido}: material despachado a obra`, texto: `Nota de entrega ${documento}. ${entrega.detalle}` })]
      : [AV.crear({ area: 'ventas', tipo: 'entregado', ref: pedido.codigo_pedido, fecha_hora, titulo: `${pedido.codigo_pedido}: entregado a ${pedido.cliente}`, texto: `Nota de entrega ${documento}${recibe ? ', recibió ' + recibe : ''}.` }),
        AV.crear({ area: 'postventa', tipo: 'entregado', ref: pedido.codigo_pedido, fecha_hora, titulo: `${pedido.codigo_pedido}: pedir valoración al cliente`, texto: 'Entrega hecha: toca la encuesta de satisfacción.' })];
    return { errores, movimientos, entrega, avisos };
  }

  // ---------- 6. Obra terminada ----------
  function terminarObra(obra, { fecha_fin, acta, recibe, usuario, fecha_hora } = {}) {
    const errores = [];
    if (!fecha_fin) errores.push('Falta la fecha de fin.');
    if (!String(acta || '').trim()) errores.push('Falta el n.º de acta de entrega (o la foto del acta firmada).');
    if (['terminada', 'valuada', 'cerrada'].includes(obra.estado)) errores.push('La obra ya figura como terminada.');
    if (errores.length) return { errores, obra, avisos: [] };
    return {
      errores, obra: { ...obra, estado: 'terminada', fecha_fin, acta_entrega: acta, recibe_cliente: recibe || '', terminada_por: usuario },
      avisos: [AV.crear({ area: 'direccion', tipo: 'valuacion_revisar', ref: obra.id, fecha_hora, titulo: `${obra.id}: obra terminada, preparar valuación final`, texto: `${obra.obra || ''} · acta ${acta}` }),
        AV.crear({ area: 'postventa', tipo: 'obra_terminada', ref: obra.id, fecha_hora, titulo: `${obra.pedido_ref}: obra entregada`, texto: 'Toca la encuesta de satisfacción y la reseña de Google.' })],
    };
  }

  return { ESTADOS_STOCK, ESTADOS_OC, conMontaje, costoMedio, estadoStock, tablaStock, valorInventario, avisosStock, alGanarPedido, correoProveedor, ocAtrasadas, recibirOC, productosAFabricar, priorizar, terminarOP, despachar, terminarObra };
});
