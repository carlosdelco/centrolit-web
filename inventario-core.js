'use strict';
// Inventarios: catálogo de artículos, libro de movimientos (existencia en la nube) y el paso clave del
// flujo: el BOM de un pedido se contrasta con el inventario.
//   - Si hay existencia disponible -> se RESERVA para ese pedido.
//   - Si falta y el artículo es un ENSAMBLADO (lo fabricamos: lámina, panel, anime) -> ORDEN DE PRODUCCIÓN.
//   - Si falta y es MATERIA PRIMA o artículo de reventa (bobina, tornillo, poliol…) -> ORDEN DE COMPRA.
// La carga inicial llega desde un Excel (importarExcel) y queda como movimientos tipo 'inicial'.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.InventarioCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TIPOS_ITEM = {
    materia_prima: 'Materia prima',
    ensamblado: 'Ensamblado (fabricación propia)',
    reventa: 'Reventa / accesorio',
  };
  // Signo de cada movimiento sobre la existencia física.
  const TIPOS_MOV = {
    inicial: { l: 'Carga inicial', fisico: +1 },
    entrada: { l: 'Entrada (compra o producción)', fisico: +1 },
    salida: { l: 'Salida / despacho', fisico: -1 },
    consumo: { l: 'Consumo en producción', fisico: -1 },
    ajuste: { l: 'Ajuste de conteo', fisico: +1 }, // cantidad con signo
    reserva: { l: 'Reserva para pedido', fisico: 0 },
    liberacion: { l: 'Liberación de reserva', fisico: 0 },
  };

  // Encabezados que aceptamos en el Excel de carga inicial (sin tildes, minúsculas).
  const SINONIMOS = {
    codigo: ['codigo', 'cod', 'cod.', 'sku', 'referencia', 'ref'],
    descripcion: ['descripcion', 'producto', 'articulo', 'material', 'nombre'],
    unidad: ['unidad', 'und', 'um', 'u.m.', 'unidad de medida'],
    existencia: ['existencia', 'cantidad', 'stock', 'inventario', 'disponible', 'saldo'],
    tipo: ['tipo', 'clase', 'categoria'],
    planta: ['planta', 'almacen', 'deposito', 'sede'],
    minimo: ['minimo', 'min', 'stock minimo'],
    maximo: ['maximo', 'max', 'stock maximo'],
    merma_pct: ['merma', 'merma %', 'merma_pct', '% merma', 'desperdicio'],
    ubicacion: ['ubicacion', 'pasillo', 'estante'],
  };
  function tipoItemDesdeTexto(t) {
    const x = C.norm(t);
    if (!x) return '';
    if (/ensambl|fabric|terminad|propi/.test(x)) return 'ensamblado';
    if (/materia|prima|insumo|bobina|quimic/.test(x)) return 'materia_prima';
    if (/reventa|accesori|comprad/.test(x)) return 'reventa';
    return '';
  }

  /**
   * Convierte las filas de la primera hoja del Excel (ExcelJS o Sheets) en artículos + movimientos
   * iniciales. No inventa nada: si falta el tipo, lo marca para que alguien lo complete.
   * @returns {{items, movimientos, avisos: string[]}}
   */
  function importarExcel(filas, { fecha, usuario } = {}) {
    const avisos = [];
    const iCab = filas.findIndex((f) => (f || []).some((c) => SINONIMOS.codigo.includes(C.norm(c)) || SINONIMOS.descripcion.includes(C.norm(c))));
    if (iCab < 0) return { items: [], movimientos: [], avisos: ['No se encontró la fila de encabezados (debe tener al menos «Código» o «Descripción»).'] };
    const cab = filas[iCab].map(C.norm);
    const col = {};
    Object.entries(SINONIMOS).forEach(([k, alias]) => {
      const j = cab.findIndex((c) => alias.includes(c));
      if (j >= 0) col[k] = j;
    });
    if (col.existencia == null) avisos.push('No hay columna de existencia/cantidad: los artículos entran con existencia 0.');
    const f0 = C.aFecha(fecha || new Date());
    const items = [], movimientos = [], vistos = new Set();
    filas.slice(iCab + 1).forEach((f, k) => {
      const get = (c) => (col[c] == null ? '' : f[col[c]]);
      const desc = String(get('descripcion') || '').trim();
      let codigo = String(get('codigo') || '').trim();
      if (!desc && !codigo) return;
      if (!codigo) codigo = 'SC-' + C.norm(desc).replace(/[^a-z0-9]+/g, '-').slice(0, 28);
      if (vistos.has(codigo)) { avisos.push(`Código repetido en la fila ${iCab + k + 2}: ${codigo}. Se sumó a la existencia del primero.`); }
      const tipo = tipoItemDesdeTexto(get('tipo'));
      if (!tipo) avisos.push(`Fila ${iCab + k + 2} (${codigo}): falta el tipo (materia prima, ensamblado o reventa).`);
      if (!vistos.has(codigo)) {
        items.push({
          codigo, descripcion: desc || codigo, unidad: String(get('unidad') || 'unid').trim(), tipo, planta: String(get('planta') || '').trim(),
          minimo: C.num(get('minimo')), maximo: C.num(get('maximo')), merma_pct: C.num(get('merma_pct')), ubicacion: String(get('ubicacion') || '').trim(), equivalencias_json: null,
        });
        vistos.add(codigo);
      }
      const q = C.num(get('existencia'));
      if (q) movimientos.push({ id: '', fecha: f0, codigo, tipo: 'inicial', cantidad: q, pedido_ref: '', documento: 'Excel carga inicial', usuario: usuario || '', nota: '' });
    });
    return { items, movimientos, avisos };
  }

  // Existencia por artículo a partir del libro. Reservado = reservas - liberaciones - salidas del mismo
  // pedido (al despachar, la reserva se consume sola).
  function existencias(movs) {
    const out = {};
    const reservasPed = {}; // codigo|pedido -> reservado vivo
    const get = (c) => (out[c] = out[c] || { fisico: 0, reservado: 0, disponible: 0 });
    movs.forEach((m) => {
      const t = TIPOS_MOV[m.tipo];
      if (!t) return;
      const e = get(m.codigo);
      const q = C.num(m.cantidad);
      e.fisico += t.fisico * q;
      const k = m.codigo + '|' + (m.pedido_ref || '');
      if (m.tipo === 'reserva') reservasPed[k] = (reservasPed[k] || 0) + q;
      if (m.tipo === 'liberacion') reservasPed[k] = Math.max(0, (reservasPed[k] || 0) - q);
      if ((m.tipo === 'salida' || m.tipo === 'consumo') && m.pedido_ref) reservasPed[k] = Math.max(0, (reservasPed[k] || 0) - q);
    });
    Object.entries(reservasPed).forEach(([k, q]) => {
      const codigo = k.split('|')[0];
      get(codigo).reservado += q;
    });
    Object.values(out).forEach((e) => {
      e.fisico = C.r2(e.fisico);
      e.reservado = C.r2(e.reservado);
      e.disponible = C.r2(e.fisico - e.reservado);
    });
    return out;
  }
  function reservadoPara(movs, pedidoRef) {
    const r = {};
    movs.filter((m) => m.pedido_ref === pedidoRef).forEach((m) => {
      const q = C.num(m.cantidad);
      if (m.tipo === 'reserva') r[m.codigo] = (r[m.codigo] || 0) + q;
      if (['liberacion', 'salida', 'consumo'].includes(m.tipo)) r[m.codigo] = Math.max(0, (r[m.codigo] || 0) - q);
    });
    return r;
  }

  // Busca el artículo del catálogo que corresponde a una línea del BOM: por código, por equivalencias
  // declaradas en el artículo o por descripción/producto normalizados.
  function articuloDeLinea(linea, items) {
    const cod = String(linea.codigo || '').trim();
    if (cod) {
      const x = items.find((i) => i.codigo === cod);
      if (x) return x;
    }
    const claves = [linea.producto, linea.descripcion].map(C.norm).filter(Boolean);
    return (
      items.find((i) => claves.includes(C.norm(i.descripcion)) || claves.includes(C.norm(i.codigo))) ||
      items.find((i) => (i.equivalencias_json || []).some((e) => claves.includes(C.norm(e)))) ||
      null
    );
  }

  // Cantidad que pide una línea del BOM en la unidad del artículo. Las láminas vienen como "cantidad x
  // largo": si el artículo se lleva en ml/m, se convierte; si se lleva por lámina, va tal cual.
  function cantidadLinea(linea, item) {
    const q = C.num(linea.cantidad);
    const u = C.norm(item ? item.unidad : linea.unidad);
    if (linea.tipo === 'lamina' && /^(ml|m)$/.test(u)) return C.r2(q * C.num(linea.largo_m));
    return q;
  }

  /**
   * Contrasta el BOM de un pedido con el inventario y propone movimientos y órdenes.
   * No escribe nada: devuelve el plan para que la persona lo confirme (o la app lo guarde).
   * @param {string} pedidoRef
   * @param {Array} lineas  líneas del BOM (Pedidos_Lineas): tipo material|lamina|fijacion|flashing
   * @param {Array} items   catálogo
   * @param {Array} movs    libro de movimientos
   * @param {object} ctx    { fecha, usuario, fechaRequerida, cliente, obra, lineaProduccion(item, linea) }
   */
  function resolverBom(pedidoRef, lineas, items, movs, ctx = {}) {
    const fecha = C.aFecha(ctx.fecha || new Date());
    const exist = existencias(movs);
    const yaReservado = reservadoPara(movs, pedidoRef);
    const usadoAhora = {};
    const reservas = [], ordenesProduccion = [], ordenesCompra = [], sinCatalogo = [], resumen = [];

    lineas
      .filter((l) => ['material', 'lamina', 'fijacion', 'flashing'].includes(l.tipo))
      .forEach((l) => {
        const item = articuloDeLinea(l, items);
        if (!item) {
          sinCatalogo.push(l);
          resumen.push({ linea: l, estado: 'sin_catalogo' });
          return;
        }
        // Las líneas 'material' de paneles/láminas y su despiece 'lamina' describen lo mismo: si el
        // pedido trae despiece, la línea material de ese producto solo informa (no se duplica).
        if (l.tipo === 'material' && lineas.some((o) => o.tipo === 'lamina' && C.norm(o.producto) === C.norm(l.producto))) return;
        const necesita = cantidadLinea(l, item);
        const tiene = yaReservado[item.codigo] || 0;
        const falta0 = Math.max(0, C.r2(necesita - tiene));
        const disp = Math.max(0, (exist[item.codigo]?.disponible || 0) - (usadoAhora[item.codigo] || 0));
        const reservar = C.r2(Math.min(falta0, disp));
        const falta = C.r2(falta0 - reservar);
        if (reservar > 0) {
          usadoAhora[item.codigo] = (usadoAhora[item.codigo] || 0) + reservar;
          reservas.push({ id: '', fecha, codigo: item.codigo, tipo: 'reserva', cantidad: reservar, pedido_ref: pedidoRef, documento: 'BOM', usuario: ctx.usuario || '', nota: l.descripcion || '' });
        }
        if (falta > 0) {
          if (item.tipo === 'ensamblado') {
            const linea = ctx.lineaProduccion ? ctx.lineaProduccion(item, l) : '';
            const cantLam = l.tipo === 'lamina' ? Math.ceil(falta / (/^(ml|m)$/.test(C.norm(item.unidad)) ? C.num(l.largo_m) || 1 : 1)) : '';
            ordenesProduccion.push({
              id: '', fecha, linea, pedido_ref: pedidoRef, cliente: ctx.cliente || '', obra: ctx.obra || '', producto: item.descripcion, tipo_panel: l.tipo_panel || '',
              largo_m: l.largo_m || '', ancho_m: l.ancho_m || '', espesor_mm: l.espesor_mm || '', cantidad_laminas: cantLam,
              metros: /^(ml|m)$/.test(C.norm(item.unidad)) ? falta : C.r2(C.num(cantLam) * C.num(l.largo_m)),
              fecha_objetivo: C.aFecha(ctx.fechaRequerida) || '', fecha_estimada: '', fecha_real: '', estado: 'pendiente', materiales_ok: '', creado_por: ctx.usuario || '', nota: `Faltante del BOM: ${falta} ${item.unidad}`,
            });
          } else {
            ordenesCompra.push({
              id: '', fecha, codigo: item.codigo, descripcion: item.descripcion, cantidad: falta, unidad: item.unidad, pedido_ref: pedidoRef, proveedor: '',
              fecha_requerida: C.aFecha(ctx.fechaRequerida) || '', fecha_recibida: '', estado: 'por_aprobar', creado_por: ctx.usuario || '',
            });
          }
        }
        resumen.push({ linea: l, codigo: item.codigo, necesita, yaReservado: tiene, reservar, falta, accion: falta <= 0 ? 'reservado' : item.tipo === 'ensamblado' ? 'produccion' : 'compra' });
      });
    return { reservas, ordenesProduccion, ordenesCompra, sinCatalogo, resumen, completo: !ordenesProduccion.length && !ordenesCompra.length && !sinCatalogo.length };
  }

  // Artículos por debajo del mínimo (sugerencia de reposición hasta el máximo).
  function alertasMinimos(items, movs) {
    const ex = existencias(movs);
    return items
      .filter((i) => C.num(i.minimo) > 0)
      .map((i) => ({ item: i, disponible: ex[i.codigo]?.disponible || 0 }))
      .filter((x) => x.disponible < C.num(x.item.minimo))
      .map((x) => ({ ...x, sugerido: C.r2(Math.max(C.num(x.item.maximo), C.num(x.item.minimo)) - x.disponible) }));
  }

  function kpis(items, movs, ordenesCompra = []) {
    const ex = existencias(movs);
    const bajoMin = alertasMinimos(items, movs).length;
    return {
      articulos: items.length,
      sinTipo: items.filter((i) => !i.tipo).length,
      bajoMinimo: bajoMin,
      reservasActivas: Object.values(ex).filter((e) => e.reservado > 0).length,
      negativos: Object.values(ex).filter((e) => e.fisico < 0).length,
      ocAbiertas: ordenesCompra.filter((o) => !['recibida', 'anulada'].includes(o.estado)).length,
    };
  }


  // ---- Control antirrobo de entradas y salidas ----
  // Cada movimiento físico necesita responsable y documento; las salidas, además, un pedido o un motivo;
  // los ajustes negativos (faltantes) requieren aprobación de Dirección. Todo movimiento se anota también
  // en el registro inmodificable (AccesoCore.anotar).
  const DOCUMENTOS = { entrada: 'N.º de factura, guía o orden de compra / producción', salida: 'N.º de nota de entrega o guía de despacho', consumo: 'N.º de orden de producción', ajuste: 'Acta de conteo' };
  function validarMovimiento(m, { aprobadoPor } = {}) {
    const err = [];
    if (!TIPOS_MOV[m.tipo]) err.push('Tipo de movimiento inválido.');
    if (!m.codigo) err.push('Falta el artículo.');
    if (!C.num(m.cantidad)) err.push('La cantidad no puede ser 0.');
    if (!String(m.usuario || '').trim()) err.push('Falta el responsable del movimiento.');
    if (['entrada', 'salida', 'consumo', 'ajuste'].includes(m.tipo) && !String(m.documento || '').trim()) err.push(`Falta el documento: ${DOCUMENTOS[m.tipo]}.`);
    if (m.tipo === 'salida' && !m.pedido_ref && !String(m.nota || '').trim()) err.push('Toda salida debe ir a un pedido o explicar el motivo.');
    if (['reserva', 'liberacion'].includes(m.tipo) && !m.pedido_ref) err.push('Las reservas se hacen siempre para un pedido.');
    if (m.tipo === 'ajuste' && C.num(m.cantidad) < 0 && !aprobadoPor) err.push('Un ajuste negativo (faltante) necesita la aprobación de Alberto o Violeta.');
    return err;
  }

  // Conteo físico (inventario cíclico): compara lo contado con el sistema. Una diferencia que supera la
  // merma admitida del artículo es una alerta, no un ajuste automático.
  function conciliarConteo(conteos, items, movs) {
    const ex = existencias(movs);
    return conteos.map((c) => {
      const item = items.find((i) => i.codigo === c.codigo) || {};
      const sistema = ex[c.codigo]?.fisico || 0;
      const dif = C.r2(C.num(c.cantidad_contada) - sistema);
      const tolerancia = Math.abs(sistema) * (C.num(item.merma_pct) / 100);
      return { ...c, descripcion: item.descripcion, unidad: item.unidad, cantidad_sistema: sistema, diferencia: dif, alerta: dif < 0 && Math.abs(dif) > tolerancia, sobrante: dif > tolerancia };
    });
  }

  // Señales de posible robo o descontrol para la revisión semanal.
  function alertasControl({ movs = [], conteos = [], items = [], desde } = {}) {
    const L = movs.filter((m) => !desde || C.aFecha(m.fecha) >= C.aFecha(desde));
    const out = [];
    L.filter((m) => m.tipo === 'salida' && !m.pedido_ref).forEach((m) => out.push({ nivel: 'alta', texto: `Salida sin pedido: ${m.cantidad} de ${m.codigo} (${m.usuario || 'sin responsable'})`, ref: m.id }));
    L.filter((m) => ['entrada', 'salida', 'consumo'].includes(m.tipo) && !m.documento).forEach((m) => out.push({ nivel: 'media', texto: `${TIPOS_MOV[m.tipo].l} sin documento: ${m.codigo}`, ref: m.id }));
    L.filter((m) => m.tipo === 'ajuste' && C.num(m.cantidad) < 0).forEach((m) => out.push({ nivel: 'alta', texto: `Ajuste negativo de ${Math.abs(C.num(m.cantidad))} en ${m.codigo}`, ref: m.id }));
    L.filter((m) => ['salida', 'ajuste'].includes(m.tipo) && m.fecha && [0, 6].includes(C.diaSemana(m.fecha))).forEach((m) => out.push({ nivel: 'media', texto: `Movimiento en fin de semana: ${TIPOS_MOV[m.tipo].l} de ${m.codigo}`, ref: m.id }));
    L.filter((m) => m.registrado_en && m.fecha && C.difDias(m.registrado_en, m.fecha) > 2).forEach((m) => out.push({ nivel: 'baja', texto: `Cargado ${C.difDias(m.registrado_en, m.fecha)} días tarde: ${m.codigo}`, ref: m.id }));
    conciliarConteo(conteos.filter((c) => !desde || C.aFecha(c.fecha) >= C.aFecha(desde)), items, movs).filter((c) => c.alerta).forEach((c) => out.push({ nivel: 'alta', texto: `Faltante en conteo: ${Math.abs(c.diferencia)} ${c.unidad || ''} de ${c.descripcion || c.codigo}`, ref: c.id }));
    conteos.filter((c) => c.contado_por && c.contado_por === c.testigo).forEach((c) => out.push({ nivel: 'media', texto: `Conteo sin testigo independiente: ${c.codigo}`, ref: c.id }));
    const orden = { alta: 0, media: 1, baja: 2 };
    return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  }

  // ---- Alta de artículos (a mano o desde Excel) ----
  function nuevoArticulo(d, items = []) {
    const e = [];
    const codigo = String(d.codigo || '').trim().toUpperCase();
    if (!codigo) e.push('Falta el código.');
    else if (items.some((i) => C.norm(i.codigo) === C.norm(codigo))) e.push(`Ya existe un artículo con el código ${codigo}.`);
    if (!String(d.descripcion || '').trim()) e.push('Falta la descripción.');
    if (!String(d.unidad || '').trim()) e.push('Falta la unidad (ml, kg, pza, unid…).');
    if (!TIPOS_ITEM[d.tipo]) e.push('Elija el tipo (materia prima, fabricación propia o reventa).');
    const [mi, op, ma] = [C.num(d.minimo), C.num(d.optimo), C.num(d.maximo)];
    if (ma && mi > ma) e.push('El mínimo no puede ser mayor que el máximo.');
    if (op && ((mi && op < mi) || (ma && op > ma))) e.push('El óptimo debe estar entre el mínimo y el máximo.');
    if (e.length) throw new Error(e.join(' '));
    return { codigo, descripcion: String(d.descripcion).trim(), unidad: String(d.unidad).trim(), tipo: d.tipo, planta: String(d.planta || '').trim(), minimo: mi, optimo: op, maximo: ma, merma_pct: C.num(d.merma_pct), ubicacion: String(d.ubicacion || '').trim(), equivalencias_json: d.equivalencias ? String(d.equivalencias).split(';').map((x) => x.trim()).filter(Boolean) : null };
  }
  /** Lee un Excel y separa artículos nuevos de los que ya existen (que no se tocan). */
  function previsualizarImportacion(filas, items = [], opts = {}) {
    const r = importarExcel(filas, opts);
    const existe = (c) => items.some((i) => C.norm(i.codigo) === C.norm(c));
    const nuevos = r.items.filter((i) => !existe(i.codigo));
    const repetidos = r.items.filter((i) => existe(i.codigo)).map((i) => i.codigo);
    const sinTipo = nuevos.filter((i) => !i.tipo).map((i) => i.codigo);
    return { nuevos, repetidos, sinTipo, movimientos: r.movimientos.filter((m) => nuevos.some((i) => i.codigo === m.codigo)), avisos: r.avisos };
  }

  return { nuevoArticulo, previsualizarImportacion, DOCUMENTOS, validarMovimiento, conciliarConteo, alertasControl, TIPOS_ITEM, TIPOS_MOV, importarExcel, existencias, reservadoPara, articuloDeLinea, cantidadLinea, resolverBom, alertasMinimos, kpis };
});
