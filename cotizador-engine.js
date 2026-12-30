// Motor de cálculo del cotizador — funciones puras, sin DOM ni acceso a disco.
// Portado 1:1 de reference/cotizador_actual.html (función calcular()).
// Se usa tanto en el renderer (window.CotizadorEngine) como en los tests (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CotizadorEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Redondeo hacia arriba para piezas enteras (12,7 → 13) sin sumar una de más cuando la división es exacta:
  // 11.05 / 0.85 da 13.000000000000002 en coma flotante y Math.ceil devolvía 14.
  const piezasEnteras = (x) => Math.max(0, Math.ceil(x - 1e-6));
  const n = (v) => {
    const x = parseFloat(v);
    return Number.isFinite(x) ? x : 0;
  };

  // Precio por m² de un producto. En paneles/láminas el precio de lista es por metro lineal,
  // y se divide entre el ancho útil para obtener el precio por m².
  function precioM2Lista(producto, pago) {
    return producto.ancho ? producto[pago] / producto.ancho : producto[pago];
  }

  // Cálculo de material + fijaciones + remates para UN ítem (un producto + un área + un
  // perímetro de remates). Factorizado para poder sumar varios en calcularOferta() cuando hay
  // varias secciones ("aguas", techos y pantallas por separado — punto 3 del feedback comercial).
  function calcularItem(it, p) {
    const pago = it.pago;
    const area = n(it.area);
    const desperdicioPct = n(it.desperdicioPct);
    const tornillosPorM2 = n(it.tornillosPorM2);
    const rematesMl = n(it.rematesMl);
    const man = it.preciosManuales;

    // Un producto sin precio de lista para esta forma de pago (precio_efectivo/precio_bcv en
    // blanco en el Sheet — p. ej. una referencia nueva pendiente de confirmar) NO debe cotizarse
    // a US$ 0: se marca `precioFaltante` y el importe queda en 0 pero bloqueado en la UI.
    const precioFaltante = !man && !!it.producto && it.producto[pago] == null;
    const precioM2 = man ? n(man.material) : precioFaltante ? 0 : precioM2Lista(it.producto, pago);
    const areaConDesp = area * (1 + desperdicioPct / 100);
    const materialImporte = areaConDesp * precioM2;

    // Los tornillos se cuentan sobre el área neta (sin desperdicio), como en el cotizador original.
    // Cantidad manual: la cuadrilla a veces sabe la cantidad exacta por la estructura (no siempre
    // proporcional al área), así que puede fijarse directo en vez de derivarla de la tasa/m².
    const tornillosCantManual = it.tornillosCantManual;
    const tornillosCant = tornillosCantManual != null && tornillosCantManual !== ''
      ? Math.max(0, Math.round(n(tornillosCantManual)))
      : piezasEnteras(area * tornillosPorM2);
    const tornilloPrecio = man ? n(man.tornillo) : p.tornillo[pago];
    const tornillosImporte = tornillosCant * tornilloPrecio;

    // Remates/flashings se venden por PIEZA (2,40 m). Dos modos:
    // - Estimado: un perímetro en ml, redondeado hacia arriba a piezas, a un precio promedio único.
    // - Detallado: piezas concretas del catálogo real de flashings (cada código tiene su propio
    //   desarrollo y precio — no se pueden englobar en uno solo, punto 4 del feedback comercial).
    const piezaM = p.piezaRemateM || 2.4;
    const detalle = Array.isArray(it.rematesDetalle) ? it.rematesDetalle.filter((d) => n(d.piezas) > 0) : null;
    let piezasRemate, rematesMlFacturable, rematePrecio, rematesImporte;
    if (detalle && detalle.length) {
      piezasRemate = detalle.reduce((a, d) => a + n(d.piezas), 0);
      rematesMlFacturable = +(piezasRemate * piezaM).toFixed(6);
      rematesImporte = detalle.reduce((a, d) => a + n(d.piezas) * n(d.precioUnit), 0);
      rematePrecio = piezasRemate > 0 ? rematesImporte / piezasRemate : 0;
    } else {
      piezasRemate = rematesMl > 0 ? piezasEnteras(rematesMl / piezaM) : 0;
      rematesMlFacturable = +(piezasRemate * piezaM).toFixed(6);
      rematePrecio = man ? n(man.remate) : p.remate[pago];
      rematesImporte = rematesMlFacturable * rematePrecio;
    }

    return {
      nombre: it.nombre || (it.producto && it.producto.n) || '',
      area, desperdicioPct, areaConDesp, precioM2, materialImporte, precioFaltante,
      tornillosPorM2, tornillosCant, tornilloPrecio, tornillosImporte,
      rematesMl, piezasRemate, rematesMlFacturable, rematePrecio, rematesImporte,
      rematesDetalle: detalle && detalle.length ? detalle : null,
    };
  }

  // Suma varios calcularItem() en los mismos totales agregados que devuelve un ítem único, más
  // el detalle de cada sección en `secciones` para mostrarlas por separado en la oferta.
  function sumarSecciones(secciones, p) {
    const items = secciones.map((s) => calcularItem(s, p));
    const sum = (campo) => items.reduce((a, it) => a + it[campo], 0);
    const areaConDesp = sum('areaConDesp');
    const tornillosCant = sum('tornillosCant');
    const rematesMlFacturable = sum('rematesMlFacturable');
    const materialImporte = sum('materialImporte');
    const tornillosImporte = sum('tornillosImporte');
    const rematesImporte = sum('rematesImporte');
    return {
      secciones: items,
      precioFaltante: items.some((it) => it.precioFaltante),
      area: sum('area'),
      // Cada sección puede tener su propio % de desperdicio; aquí solo queda un valor de
      // referencia (el de la primera sección) — el desglose real está en cada `secciones[i]`.
      desperdicioPct: items[0] ? items[0].desperdicioPct : 0,
      areaConDesp,
      // Precios "efectivos" promedio, solo para mostrar un US$/unidad agregado — el desglose
      // real y correcto está en `secciones`, cada una con su propio precio.
      precioM2: areaConDesp > 0 ? materialImporte / areaConDesp : 0,
      materialImporte,
      tornillosPorM2: items[0] ? items[0].tornillosPorM2 : 0,
      tornillosCant,
      tornilloPrecio: tornillosCant > 0 ? tornillosImporte / tornillosCant : 0,
      tornillosImporte,
      rematesMl: sum('rematesMl'),
      piezasRemate: sum('piezasRemate'),
      rematesMlFacturable,
      rematePrecio: rematesMlFacturable > 0 ? rematesImporte / rematesMlFacturable : 0,
      rematesImporte,
      // El detalle por pieza de flashing solo se soporta en modo de un solo ítem por ahora.
      rematesDetalle: null,
    };
  }

  /**
   * @param {object} i  Entradas del formulario
   *   producto {n, ancho, efectivo, bcv}, pago 'efectivo'|'bcv', area (m²), desperdicioPct,
   *   tornillosPorM2, tornillosCantManual (opcional, sustituye area×tornillosPorM2 — cantidad real
   *   por estructura, no siempre proporcional al área), rematesMl, ivaPct, tasaBcv,
   *   preciosManuales: null | {material, tornillo, remate}
   *   secciones: null | [{nombre, producto, pago, area, desperdicioPct, tornillosPorM2, rematesMl,
   *     preciosManuales}] — techo a varias aguas, o varios techos/pantallas cotizados juntos;
   *     cuando viene informado sustituye a producto/area/rematesMl de arriba (punto 3 del feedback).
   *   partidas: null | [{descripcion, cantidad, unidad, precioUnit, costoUnit}] — líneas manuales
   *     para lo que no encaja en m²/ml (extractores eólicos, un tornillo puntual, un flashing fuera
   *     de catálogo...). Se suman al subtotal y, si hay margen activo, aparecen en margenData.filas.
   *   montaje: {incluir, m2, ml, diasGrua, precioGruaDia, andamios, supervisor}, flete: {incluir, monto},
   *   margen: null | {costoMaterial, costoTornillo, costoRemate, costoOtros}
   * @param {object} p  Parámetros de la lista de precios
   *   tornillo {efectivo, bcv}, remate {efectivo, bcv}, piezaRemateM
   */
  function calcularOferta(i, p) {
    const pago = i.pago;
    const ivaPct = n(i.ivaPct);
    const tasaBcv = n(i.tasaBcv);
    const man = i.preciosManuales;

    const multi = Array.isArray(i.secciones) && i.secciones.length > 0;
    const base = multi
      ? sumarSecciones(i.secciones.map((s) => ({ ...s, pago: s.pago || pago, preciosManuales: s.preciosManuales || man })), p)
      : calcularItem({ producto: i.producto, pago, area: i.area, desperdicioPct: i.desperdicioPct, tornillosPorM2: i.tornillosPorM2, tornillosCantManual: i.tornillosCantManual, rematesMl: i.rematesMl, rematesDetalle: i.rematesDetalle, preciosManuales: man }, p);

    const { area, desperdicioPct, areaConDesp, precioM2, materialImporte, precioFaltante, tornillosPorM2, tornillosCant, tornilloPrecio, tornillosImporte, rematesMl } = base;
    let { piezasRemate, rematesMlFacturable, rematePrecio, rematesImporte, rematesDetalle } = base;
    const secciones = multi ? base.secciones : null;

    // Remates "Detallado" (catálogo real) en modo secciones son GLOBALES, no por sección — la
    // Calculadora no asocia cada flashing a un área concreta (feedback real nov 2026: "lo que
    // aparece en la Calculadora debe ser lo mismo que en el Cotizador"). Cuando viene informado,
    // SUSTITUYE por completo el remate "Estimado" que cada sección pudiera traer (mismo criterio
    // que ya usa calcularItem() en modo de un solo ítem: detalle reemplaza, no se suma).
    if (multi && Array.isArray(i.rematesDetalle)) {
      const detalle = i.rematesDetalle.filter((d) => n(d.piezas) > 0);
      if (detalle.length) {
        const piezaM = p.piezaRemateM || 2.4;
        piezasRemate = detalle.reduce((a, d) => a + n(d.piezas), 0);
        rematesMlFacturable = +(piezasRemate * piezaM).toFixed(6);
        rematesImporte = detalle.reduce((a, d) => a + n(d.piezas) * n(d.precioUnit), 0);
        rematePrecio = piezasRemate > 0 ? rematesImporte / piezasRemate : 0;
        rematesDetalle = detalle;
      }
    }

    const incluirMontaje = !!(i.montaje && i.montaje.incluir);
    const incluirFlete = !!(i.flete && i.flete.incluir);
    const precioMontajeM2 = n(i.montaje && i.montaje.m2);
    const precioMontajeMl = n(i.montaje && i.montaje.ml);
    // Área de montaje: normalmente la misma que la de material, pero en obra a veces hay que
    // cortar una lámina para que quede a ras de la estructura y el m² real de montaje termina
    // siendo distinto del calculado por largo×ancho útil (feedback real, nov 2026). Si se informa,
    // sustituye SOLO para este cálculo — el material se sigue cobrando por el área real.
    const montajeAreaManual = i.montaje && i.montaje.areaManual;
    const areaMontaje = montajeAreaManual != null && montajeAreaManual !== '' ? n(montajeAreaManual) : areaConDesp;
    // ml de montaje de remates: igual criterio que el área de montaje de techo — el ml real
    // instalado en obra puede no coincidir con el calculado/estimado (feedback real, nov 2026:
    // "incluir ml de montaje de flashing como están los m2 de techo y pantalla"). Si se informa,
    // sustituye SOLO para este cálculo — el costo de los flashings en sí no cambia.
    const montajeRematesMlManual = i.montaje && i.montaje.rematesMlManual;
    const rematesMlParaMontaje = montajeRematesMlManual != null && montajeRematesMlManual !== '' ? n(montajeRematesMlManual) : rematesMlFacturable;
    // Partidas adicionales del montaje que no dependen del área: días de grúa (p. ej. izado en
    // standing seam), andamios especiales y supervisor fijo en obra — cada obra las tiene o no.
    const diasGrua = n(i.montaje && i.montaje.diasGrua);
    const precioGruaDia = n(i.montaje && i.montaje.precioGruaDia);
    const gruaImporte = diasGrua * precioGruaDia;
    const andamios = n(i.montaje && i.montaje.andamios);
    const supervisor = n(i.montaje && i.montaje.supervisor);
    // Montaje de techo y montaje de remates por separado (feedback real: precios y proveedores
    // distintos, se quieren ver como 2 líneas, no una sola mezclada).
    const montajeTechoImporte = incluirMontaje ? areaMontaje * precioMontajeM2 : 0;
    const montajeRematesImporte = incluirMontaje ? rematesMlParaMontaje * precioMontajeMl : 0;
    // Montaje de pantalla: línea aparte, opcional — obras con techo + pantalla a veces facturan el
    // montaje de la pantalla con su propio m² y precio, independiente del techo (feedback real,
    // nov 2026). Solo aplica si se informa un área > 0.
    const pantallaArea = n(i.montaje && i.montaje.pantallaArea);
    const pantallaPrecioM2 = n(i.montaje && i.montaje.pantallaPrecioM2);
    const montajePantallaImporte = incluirMontaje ? pantallaArea * pantallaPrecioM2 : 0;
    const montajeImporte = incluirMontaje
      ? montajeTechoImporte + montajeRematesImporte + montajePantallaImporte + gruaImporte + andamios + supervisor
      : 0;
    // Flete: lista de líneas (p. ej. "Gandola 1", "Gandola 2", "Camión 750", cada una con su
    // propia cantidad y precio — feedback real, nov 2026) en vez de un monto único. Si no se manda
    // la lista (ofertas guardadas antes de este cambio), se usa el monto único de siempre.
    const precioFlete = n(i.flete && i.flete.monto);
    const fletes = (Array.isArray(i.flete && i.flete.fletes) ? i.flete.fletes : [])
      .filter((f) => n(f.cantidad) > 0)
      .map((f) => ({
        descripcion: String(f.descripcion || '').trim(),
        cantidad: n(f.cantidad),
        precioUnit: n(f.precioUnit),
        importe: n(f.cantidad) * n(f.precioUnit),
      }));
    const fleteImporte = incluirFlete ? (fletes.length ? fletes.reduce((a, f) => a + f.importe, 0) : precioFlete) : 0;

    // Partidas adicionales: líneas manuales (cantidad × precio) para lo que no encaja en m²/ml —
    // extractores eólicos, un tipo de tornillo distinto para una conexión puntual, un flashing que
    // todavía no está en el catálogo, etc. (punto 2/3 del feedback comercial de audio).
    const partidas = (Array.isArray(i.partidas) ? i.partidas : [])
      .filter((x) => n(x.cantidad) > 0)
      .map((x) => ({
        descripcion: String(x.descripcion || '').trim(),
        cantidad: n(x.cantidad),
        unidad: String(x.unidad || '').trim(),
        precioUnit: n(x.precioUnit),
        costoUnit: n(x.costoUnit),
        importe: n(x.cantidad) * n(x.precioUnit),
      }));
    const partidasImporte = partidas.reduce((a, x) => a + x.importe, 0);

    const subtotal = materialImporte + tornillosImporte + rematesImporte + montajeImporte + fleteImporte + partidasImporte;
    // El flete no paga IVA (confirmado por el equipo comercial, sesión 2026-11-04): el IVA se
    // calcula sobre suministro + montaje + partidas, pero NO sobre el flete.
    const ivaBase = subtotal - fleteImporte;
    const iva = (ivaBase * ivaPct) / 100;
    const total = subtotal + iva;
    const totalBs = tasaBcv > 0 ? total * tasaBcv : null;

    const r = {
      area, desperdicioPct, areaConDesp, precioM2, materialImporte, precioFaltante,
      tornillosPorM2, tornillosCant, tornilloPrecio, tornillosImporte,
      rematesMl, piezasRemate, rematesMlFacturable, rematePrecio, rematesImporte, rematesDetalle,
      secciones,
      incluirMontaje, precioMontajeM2, precioMontajeMl, areaMontaje, rematesMlParaMontaje, montajeTechoImporte, montajeRematesImporte,
      pantallaArea, pantallaPrecioM2, montajePantallaImporte, montajeImporte,
      diasGrua, precioGruaDia, gruaImporte, andamios, supervisor,
      incluirFlete, precioFlete, fletes, fleteImporte,
      partidas, partidasImporte,
      subtotal, ivaBase, ivaPct, iva, total, tasaBcv, totalBs,
      incluirMargen: !!i.margen,
      margenData: null,
    };

    if (i.margen) {
      const cm = n(i.margen.costoMaterial);
      const ct = n(i.margen.costoTornillo);
      const cr = n(i.margen.costoRemate);
      const costoOtros = n(i.margen.costoOtros);
      const costoMaterialImporte = areaConDesp * cm;
      const costoTornillosImporte = tornillosCant * ct;
      const costoRematesImporte = rematesMlFacturable * cr;
      const costoPartidasImporte = partidas.reduce((a, x) => a + x.cantidad * x.costoUnit, 0);
      const costoTotal = costoMaterialImporte + costoTornillosImporte + costoRematesImporte + costoOtros + costoPartidasImporte;
      const margenUSD = subtotal - costoTotal;
      // Margen bruto = ganancia / venta.  Markup = ganancia / costo.  Son métricas distintas.
      const margenPct = subtotal > 0 ? (margenUSD / subtotal) * 100 : 0;
      const markupPct = costoTotal > 0 ? (margenUSD / costoTotal) * 100 : 0;

      const fila = (nombre, venta, costo) => {
        const m = venta - costo;
        return {
          nombre, venta, costo, margen: m,
          margenPct: venta > 0 ? (m / venta) * 100 : 0,
          markupPct: costo > 0 ? (m / costo) * 100 : 0,
        };
      };
      const nombreMaterial = multi ? `Material — ${secciones.length} sección(es)` : i.producto.n;
      const filas = [
        fila(nombreMaterial + ' (material)', materialImporte, costoMaterialImporte),
        fila('Fijaciones', tornillosImporte, costoTornillosImporte),
        fila('Remates / Flashings', rematesImporte, costoRematesImporte),
      ];
      const ventaMontajeFlete = montajeImporte + fleteImporte;
      if (costoOtros > 0 || ventaMontajeFlete > 0) {
        filas.push(fila('Montaje / Flete (venta vs. costo real)', ventaMontajeFlete, costoOtros));
      }
      for (const x of partidas) {
        filas.push(fila(x.descripcion || 'Partida adicional', x.importe, x.cantidad * x.costoUnit));
      }
      r.margenData = { filas, subtotal, costoTotal, margenUSD, margenPct, markupPct };
    }
    return r;
  }

  // Semáforo de un KPI (misma lógica que el dashboard de referencia).
  function semaforo(kpi, valor) {
    if (valor === undefined || valor === null || valor === '' || Number.isNaN(Number(valor))) return 'gray';
    if (kpi.meta === undefined || kpi.meta === null) return 'gray';
    if (kpi.metaTipo === 'max') return valor <= kpi.meta ? 'green' : valor <= kpi.meta + 1 ? 'amber' : 'red';
    if (valor >= kpi.meta) return 'green';
    if (valor >= kpi.meta * 0.9) return 'amber';
    return 'red';
  }

  // Hoja de cálculo de láminas/correas (Standing Seam y Paneles) — réplica de la pestaña real
  // "Calculo SSA", ampliada con feedback real del equipo comercial (segunda ronda): Cant Lam SÍ
  // tiene fórmula (fondo ÷ ancho útil de la lámina elegida, redondeado hacia arriba) y Tornillos/
  // clips se derivan de Cant Lam × Correas × un múltiplo por cruce — a diferencia de la primera
  // ronda, donde "se llena a mano" resultó ser cierto solo porque nadie había preguntado la
  // fórmula. `clipsPorCruce` es un parámetro AJUSTABLE (no hay un valor único confirmado todavía
  // por el equipo) — Correas sigue siendo manual: no se dio fórmula para derivarla del largo.
  function calcularLaminas(filas, opts) {
    const clipsPorCruce = n(opts && opts.clipsPorCruce);
    const rows = (Array.isArray(filas) ? filas : []).map((f) => {
      const largoLam = n(f.largoLam);
      const fondo = n(f.fondo);
      const anchoUtil = n(f.anchoUtil);
      const correas = n(f.correas);
      const cantLam = anchoUtil > 0 ? piezasEnteras(fondo / anchoUtil) : 0;
      const tornillos = cantLam > 0 && correas > 0 ? cantLam * correas * clipsPorCruce : 0;
      // Paneles (TP3/TP4/SP50/Maxipanel/R-97...) se cotizan por metro lineal; Standing Seam
      // (SSA/AASS...) por m² — confirmado por el equipo comercial (feedback Violeta, nov 2026):
      // "cuando colocamos cualquiera de las opciones de Paneles automáticamente debería sacar el
      // cálculo por metro lineal". `anchoUtilPrecio` (= ancho_util real del producto, el mismo que
      // usa la lista de precios para dividir US$/ml → US$/m²) decide si aplica: null/0 en Standing
      // Seam, que no tiene ancho_util. ml = cantidad de láminas × largo de cada una.
      const anchoUtilPrecio = n(f.anchoUtilPrecio);
      const esPanel = anchoUtilPrecio > 0;
      const ml = esPanel ? +(cantLam * largoLam).toFixed(4) : null;
      return {
        nombre: f.nombre || '',
        largoLam, fondo, anchoUtil,
        m2: +(largoLam * fondo).toFixed(4),
        esPanel, ml,
        cantLam, correas, tornillos,
      };
    });
    return {
      filas: rows,
      totalM2: rows.reduce((a, r) => a + r.m2, 0),
      totalMl: rows.reduce((a, r) => a + (r.ml || 0), 0),
      totalLam: rows.reduce((a, r) => a + r.cantLam, 0),
      totalTornillos: rows.reduce((a, r) => a + r.tornillos, 0),
    };
  }

  // Cálculo de flashings por tipo (feedback real, punto 4): piezas = longitud total ÷ largo útil
  // por pieza, redondeado hacia arriba; tornillos/remaches = piezas × un múltiplo por pieza.
  // Ambos (`largoUtilPieza`, `tornillosPorPieza`) son AJUSTABLES — el equipo dio 2,30 m como largo
  // útil (distinto del `pieza_remate_m` de 2,40 m que ya usa el Cotizador para remates estimados:
  // probablemente 2,40 es el largo de compra de la pieza y 2,30 el aprovechable tras solape, pero
  // no está confirmado, así que no se tocó el valor existente).
  function calcularFlashings(filas, opts) {
    const largoUtilPieza = n(opts && opts.largoUtilPieza) || 1;
    const tornillosPorPieza = n(opts && opts.tornillosPorPieza);
    const rows = (Array.isArray(filas) ? filas : []).map((f) => {
      const longitud = n(f.longitud);
      const piezas = longitud > 0 ? piezasEnteras(longitud / largoUtilPieza) : 0;
      return {
        nombre: f.nombre || '',
        longitud, piezas,
        tornillos: piezas * tornillosPorPieza,
      };
    });
    return {
      filas: rows,
      totalPiezas: rows.reduce((a, r) => a + r.piezas, 0),
      totalTornillos: rows.reduce((a, r) => a + r.tornillos, 0),
    };
  }

  return { calcularOferta, precioM2Lista, semaforo, piezasEnteras, calcularLaminas, calcularFlashings };
});
