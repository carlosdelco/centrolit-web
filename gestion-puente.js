'use strict';
// Puente entre lo que ya tiene esta app (pedidos del Cotizador, Pedidos_Lineas, recetas) y los núcleos
// de Gestión de la socia (inventario, ciclo del pedido). Todo lo "nuestro" que los núcleos no saben vive
// aquí, para no tocar sus ficheros:
//
//  1. Clave del pedido: los núcleos usan `codigo_pedido` como clave. Aquí la clave interna es el
//     `origen_oferta` (lo que ya guardan Pedidos_Lineas y las reservas); el código real de planta
//     (P358…) es solo un dato visible que puede cambiar sin romper nada.
//  2. Revisión de inventario de un pedido: productos terminados (resolverBom) + MATERIA PRIMA de lo que
//     hay que fabricar (recetas → kg de acero, poliol, isocianato… contra existencias).
//  3. Órdenes que ya existen no se vuelven a proponer (la revisión se puede repetir sin duplicar).
//  4. Catálogo inicial de artículos a partir de los productos y las recetas.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./gestion/comun'), require('./gestion/inventario-core'), require('./gestion/ciclo-core'), require('./bom-engine'), require('./pedidos-util'));
  } else root.GestionPuente = factory(root.Comun, root.InventarioCore, root.CicloCore, root.BomEngine, root.PedidosUtil);
})(typeof self !== 'undefined' ? self : this, function (C, INV, CY, BOM, PU) {
  const ABIERTA_OP = ['pendiente', 'en_proceso'];
  const ABIERTA_OC = ['por_aprobar', 'enviada', 'confirmada', 'parcial'];
  const unidadNorm = (u) => { const x = C.norm(u).replace('²', '2'); return x === 'm' ? 'ml' : x === 'mts' ? 'ml' : x; };
  const PLANTA_A_LINEA = { centrolam: 'centrolam', paneles: 'paneles', plasticorp: 'plasticorp' };

  // ---------- Pedidos de esta app → forma que esperan los núcleos ----------
  /** Un pedido de Pedidos (fila unificada) con su lista de líneas. Solo los que tienen BOM sirven. */
  function pedidosConBom(datos) {
    const filas = PU.unificarPedidos(datos || {});
    const porRef = new Map();
    (datos?.lineas || []).forEach((l) => {
      const k = String(l.pedido_ref ?? '').trim();
      if (!porRef.has(k)) porRef.set(k, []);
      porRef.get(k).push(l);
    });
    return filas.map((f) => {
      const ref = String(f.ref ?? '').trim();
      const lineas = porRef.get(ref) || (f.alt ? porRef.get(String(f.alt).trim()) : null) || [];
      return { ref, etiqueta: `${f.conCodigo && f.pedido ? f.pedido + ' · ' : ''}${ref} · ${f.cliente || 'sin cliente'}`, fila: f, lineas, pedido: pedidoParaGestion(f) };
    }).filter((p) => p.ref && p.lineas.some((l) => ['material', 'lamina', 'fijacion', 'flashing'].includes(l.tipo)));
  }

  function pedidoParaGestion(f, { fechaRequerida = '' } = {}) {
    const r = f._raw || {};
    const g = (...ks) => { for (const k of ks) if (r[k] != null && r[k] !== '') return r[k]; return ''; };
    return {
      codigo_pedido: String(f.ref ?? '').trim(),
      codigo_visible: f.conCodigo ? f.pedido || '' : '',
      cliente: f.cliente || '',
      tipo_obra: g('tipo_obra', 'tipoobra'),
      ciudad_obra: g('ciudad_obra', 'ciudadobra'),
      incluye_montaje: g('incluye_montaje', 'incluyemontaje'),
      registrado_por: g('registrado_por', 'registradopor'),
      fecha_requerida: C.aFecha(fechaRequerida),
    };
  }

  const lineaDeItem = (item) => PLANTA_A_LINEA[C.norm(item.planta)] || '';

  // ---------- Órdenes ya abiertas: no se repiten ----------
  const metrosOp = (o) => C.num(o.metros) || C.num(o.cantidad_laminas) * C.num(o.largo_m);
  const pendienteOc = (o) => Math.max(0, C.r2(C.num(o.cantidad) - C.num(o.recibido)));

  // Resta de lo propuesto lo que ya hay en órdenes abiertas (misma clave). Devuelve lo que SÍ falta pedir.
  function descontarOrdenes(propuestas, existentes, clave, cantExistente, cantPropuesta, escalar) {
    const pool = new Map();
    existentes.forEach((o) => pool.set(clave(o), (pool.get(clave(o)) || 0) + cantExistente(o)));
    const out = [];
    propuestas.forEach((p) => {
      const k = clave(p), ya = pool.get(k) || 0, pide = cantPropuesta(p);
      const usar = Math.min(ya, pide);
      pool.set(k, ya - usar);
      const resto = C.r2(pide - usar);
      if (resto > 1e-9) out.push(usar > 0 ? escalar(p, resto) : p);
    });
    return out;
  }

  /**
   * Revisión de inventario de UN pedido. No escribe nada: devuelve lo que se propone.
   * @param p  { ref, pedido, lineas }  (uno de pedidosConBom)
   * @param ctx { items, movs, ops, ocs, recetas, anchos, usuario, fecha, fechaRequerida }
   */
  function planPedido(p, ctx) {
    const { items = [], movs = [], ops = [], ocs = [], recetas = [], anchos = {}, usuario = '', fecha, fechaRequerida = '' } = ctx;
    const ref = p.ref;
    const pedido = { ...p.pedido, fecha_requerida: C.aFecha(fechaRequerida) };
    // El despiece (cantidad x largo) solo sirve cuando el artículo se lleva en ml o por lámina. Si el
    // artículo se lleva en m2 (Standing Seam), manda la línea de material, que ya viene en m2.
    const lineas = p.lineas
      .filter((l) => {
        if (l.tipo !== 'lamina') return true;
        const it = INV.articuloDeLinea(l, items);
        return !(it && unidadNorm(it.unidad) === 'm2');
      })
      .map((l) => ({ ...l, pedido_ref: ref }));
    const fh = (fecha ? C.aFecha(fecha) : C.aFecha(new Date())) + 'T12:00:00.000Z';
    const fechaMov = C.aFecha(fh);

    // 1) Productos terminados y accesorios del BOM (núcleo de la socia).
    const { plan, avisos } = CY.alGanarPedido(pedido, { lineas, items, movs, usuario, fecha_hora: fh, lineaProduccion: lineaDeItem });
    // Artículos que se llevan en m2 (Standing Seam): el núcleo no calcula "metros" para ellos (queda 0) y
    // la orden saldría sin cantidad. Se anota el faltante tal cual, en la unidad del artículo, y se avisa en la nota.
    plan.ordenesProduccion.forEach((o) => {
      if (C.num(o.metros) > 0) return;
      const falta = plan.resumen.filter((x) => x.accion === 'produccion' && items.find((i) => i.codigo === x.codigo)?.descripcion === o.producto).reduce((t, x) => t + C.num(x.falta), 0);
      if (falta > 0) { o.metros = C.r2(falta); o.nota = `${o.nota || ''} · cantidad en m² (artículo medido por superficie)`.trim(); }
    });
    const opsAbiertas = ops.filter((o) => o.pedido_ref === ref && ABIERTA_OP.includes(o.estado));
    const ocsAbiertas = ocs.filter((o) => o.pedido_ref === ref && ABIERTA_OC.includes(o.estado));

    const ordenesProduccion = descontarOrdenes(plan.ordenesProduccion, opsAbiertas, (o) => C.norm(o.producto), metrosOp, (o) => C.num(o.metros),
      (o, resto) => ({ ...o, metros: resto, cantidad_laminas: o.cantidad_laminas ? Math.ceil(C.num(o.cantidad_laminas) * resto / (C.num(o.metros) || 1)) : '', nota: `${o.nota || ''} (descontando órdenes ya abiertas)`.trim() }));
    const ocProductos = descontarOrdenes(plan.ordenesCompra, ocsAbiertas, (o) => o.codigo, pendienteOc, (o) => C.num(o.cantidad), (o, resto) => ({ ...o, cantidad: resto }));

    const productos = plan.resumen.map((x) => {
      if (x.accion !== 'produccion' && x.accion !== 'compra') return x;
      const it = items.find((i) => i.codigo === x.codigo) || {};
      const enOrden = x.accion === 'produccion'
        ? opsAbiertas.filter((o) => C.norm(o.producto) === C.norm(it.descripcion)).reduce((s, o) => s + metrosOp(o), 0)
        : ocsAbiertas.filter((o) => o.codigo === x.codigo).reduce((s, o) => s + pendienteOc(o), 0);
      return { ...x, enOrden: C.r2(Math.min(enOrden, C.num(x.falta))), faltaNeta: Math.max(0, C.r2(C.num(x.falta) - enOrden)) };
    });

    // 2) Materia prima de lo que HAY QUE FABRICAR (la parte que el stock de terminados no cubre).
    const lineasFabricar = plan.resumen
      .filter((x) => x.accion === 'produccion' && C.num(x.falta) > 0)
      .map((x) => {
        const it = items.find((i) => i.codigo === x.codigo) || {};
        return { tipo: 'material', producto: it.descripcion || '', codigo: '', descripcion: it.descripcion || '', cantidad: C.num(x.falta), unidad: unidadNorm(it.unidad) === 'm2' ? 'm2' : 'ml' };
      });
    const bom = BOM.calcularMateriales({ lineas: lineasFabricar, recetas, anchos });
    const ex = INV.existencias(movs);
    const reservado = INV.reservadoPara(movs, ref);
    const usado = {};
    plan.reservas.forEach((r) => { usado[r.codigo] = (usado[r.codigo] || 0) + C.num(r.cantidad); });
    const reservasMP = [], propuestasMP = [], materiaPrima = [], sinArticulo = [], unidadDistinta = [];
    bom.materiales.forEach((m) => {
      const base = { material: m.material, necesita: m.cantidad, unidad: m.unidad, receta: m.estado };
      const item = INV.articuloDeLinea({ producto: m.material, descripcion: m.material, codigo: '' }, items);
      if (!item || item.tipo === 'ensamblado') { sinArticulo.push(m); materiaPrima.push({ ...base, estado: 'sin_articulo' }); return; }
      if (C.norm(item.unidad) !== C.norm(m.unidad)) { unidadDistinta.push({ ...m, codigo: item.codigo, unidadArticulo: item.unidad }); materiaPrima.push({ ...base, codigo: item.codigo, estado: 'unidad_distinta', unidadArticulo: item.unidad }); return; }
      const tiene = reservado[item.codigo] || 0;
      const falta0 = Math.max(0, C.r2(m.cantidad - tiene));
      const disp = Math.max(0, (ex[item.codigo]?.disponible || 0) - (usado[item.codigo] || 0));
      const reservar = C.r2(Math.min(falta0, disp));
      const falta = C.r2(falta0 - reservar);
      if (reservar > 0) {
        usado[item.codigo] = (usado[item.codigo] || 0) + reservar;
        reservasMP.push({ id: '', fecha: fechaMov, codigo: item.codigo, tipo: 'reserva', cantidad: reservar, pedido_ref: ref, documento: 'BOM', usuario, nota: `Materia prima para fabricar (${m.detalle.map((d) => d.producto).join(', ')})` });
      }
      if (falta > 0) {
        propuestasMP.push({ id: '', fecha: fechaMov, codigo: item.codigo, descripcion: item.descripcion, cantidad: falta, unidad: item.unidad, pedido_ref: ref, proveedor: '', fecha_requerida: C.aFecha(fechaRequerida) || '', fecha_recibida: '', estado: 'por_aprobar', creado_por: usuario });
      }
      materiaPrima.push({ ...base, estado: 'ok', codigo: item.codigo, descripcion: item.descripcion, yaReservado: tiene, reservar, falta, accion: falta > 0 ? 'compra' : 'reservado' });
    });
    // Una compra ya abierta para este pedido (aunque aún esté "por aprobar") cuenta como pedida.
    const ocMP = descontarOrdenes(propuestasMP, ocsAbiertas, (o) => o.codigo, pendienteOc, (o) => C.num(o.cantidad), (o, resto) => ({ ...o, cantidad: resto }));
    materiaPrima.forEach((x) => {
      if (x.accion !== 'compra') return;
      const ya = ocsAbiertas.filter((o) => o.codigo === x.codigo).reduce((s, o) => s + pendienteOc(o), 0);
      x.enOrden = C.r2(Math.min(ya, x.falta));
      x.faltaNeta = Math.max(0, C.r2(x.falta - ya));
    });

    const reservas = [...plan.reservas, ...reservasMP];
    const ordenesCompra = [...ocProductos, ...ocMP];
    return {
      ref, productos, materiaPrima, sinCatalogo: plan.sinCatalogo, sinArticulo, unidadDistinta,
      pendientesReceta: bom.pendientes, sinReceta: bom.sinReceta,
      reservas, ordenesProduccion, ordenesCompra, avisos,
      recetaPorConfirmar: materiaPrima.some((x) => x.receta === 'por_confirmar'),
      hayAlgo: reservas.length + ordenesProduccion.length + ordenesCompra.length > 0,
      incompleto: plan.sinCatalogo.length + sinArticulo.length + unidadDistinta.length > 0,
    };
  }

  // ---------- Catálogo inicial desde productos y recetas ----------
  const slug = (s, n) => C.norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').toUpperCase().slice(0, n);
  const PREFIJO_CATEGORIA = { acero: 'ACE', aislante: 'AIS', poliuretano: 'PU', perfil: 'PER' };
  /**
   * Artículos que faltan en el catálogo: un "ensamblado" por producto vendible (lo que fabricamos) y una
   * "materia prima" por material distinto de las recetas. NO inventa existencias (quedan en 0) ni mínimos.
   */
  function articulosDesdeCatalogo({ productos = [], recetas = [], items = [] } = {}) {
    const existe = (desc) => !!INV.articuloDeLinea({ producto: desc, descripcion: desc, codigo: '' }, items);
    const codigos = new Set(items.map((i) => i.codigo));
    const nuevoCodigo = (base) => { let c = base, k = 2; while (codigos.has(c)) c = `${base}-${k++}`; codigos.add(c); return c; };
    const nuevos = [];
    productos.filter((p) => p.producto && (p.precio_efectivo != null || p.precio_bcv != null)).forEach((p) => {
      if (existe(p.producto)) return;
      const esMl = Number(p.ancho_util) > 0;
      nuevos.push({ codigo: nuevoCodigo('PT-' + slug(p.producto, 22)), descripcion: p.producto, unidad: esMl ? 'ml' : 'm2', tipo: 'ensamblado', planta: /standing/i.test(p.categoria || '') ? 'Centrolam' : 'Paneles', minimo: 0, optimo: 0, maximo: 0, merma_pct: 0, ubicacion: '', equivalencias_json: null });
    });
    const cuenta = {};
    items.forEach((i) => { const k = /^([A-Z]+)-(\d+)$/.exec(i.codigo); if (k) cuenta[k[1]] = Math.max(cuenta[k[1]] || 0, Number(k[2])); });
    const vistos = new Set();
    recetas.filter((r) => r.material).forEach((r) => {
      const k = C.norm(r.material) + '|' + unidadNorm(r.unidad);
      if (vistos.has(k)) return;
      vistos.add(k);
      if (existe(r.material)) return;
      const pre = PREFIJO_CATEGORIA[C.norm(r.categoria)] || 'MP';
      cuenta[pre] = (cuenta[pre] || 0) + 1;
      nuevos.push({ codigo: nuevoCodigo(`${pre}-${String(cuenta[pre]).padStart(3, '0')}`), descripcion: r.material, unidad: r.unidad || 'unid', tipo: 'materia_prima', planta: '', minimo: 0, optimo: 0, maximo: 0, merma_pct: 0, ubicacion: '', equivalencias_json: null });
    });
    return nuevos;
  }

  /** Texto TSV/CSV pegado desde Excel → filas (tabulador, ; o , según lo que traiga la primera línea). */
  function filasDesdeTexto(texto) {
    const lineas = String(texto || '').split(/\r?\n/).filter((l) => l.trim());
    if (!lineas.length) return [];
    const sep = lineas[0].includes('\t') ? '\t' : lineas[0].includes(';') ? ';' : ',';
    return lineas.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')));
  }

  return { ABIERTA_OP, ABIERTA_OC, pedidosConBom, pedidoParaGestion, planPedido, articulosDesdeCatalogo, filasDesdeTexto, unidadNorm };
});
