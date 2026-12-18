'use strict';
// Ventas y CRM: clientes (tipología, categoría ABC, clave, recomendado por), ofertas (ganadas / perdidas,
// motivo, competidor), contactos y los KPIs comerciales del año.
//   · Categoría ABC por facturación del año (A = el 80 % de las ventas, B = el siguiente 15 %, C = el resto).
//   · Cliente clave: categoría A o marcado a mano por Dirección.
//   · Top of mind: % de clientes clave y recurrentes contactados en los últimos 3 meses.
// Montos en US$ (moneda de las cotizaciones del grupo).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.VentasCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TIPOLOGIAS = {
    contratista: 'Contratista', constructora: 'Constructora', arquitecto: 'Arquitecto / ingeniero (prescriptor)', distribuidor: 'Distribuidor / ferretería',
    particular: 'Particular', industria: 'Otra industria', petroquimica: 'Industria petroquímica', alimentaria: 'Industria alimentaria', comercio: 'Comercio', residencial: 'Desarrollo residencial',
    educativa: 'Institución educativa', publica: 'Institución pública', agropecuario: 'Agropecuario', otro: 'Otro',
  };
  // Tipo de proyecto (se pide al ganar y en el briefing del lead).
  const TIPO_PROYECTO = { obra_nueva: 'Obra nueva (nueva construcción)', reemplazo: 'Reemplazo de techo o fachada existente', reemplazo_asbesto: 'Reemplazo de asbesto' };
  // Estados de Venezuela (para saber dónde poner el foco comercial y de marketing).
  const ESTADOS_VE = ['Amazonas', 'Anzoátegui', 'Apure', 'Aragua', 'Barinas', 'Bolívar', 'Carabobo', 'Cojedes', 'Delta Amacuro', 'Distrito Capital', 'Falcón', 'Guárico', 'La Guaira', 'Lara', 'Mérida', 'Miranda', 'Monagas', 'Nueva Esparta', 'Portuguesa', 'Sucre', 'Táchira', 'Trujillo', 'Yaracuy', 'Zulia'];
  const CIUDAD_ESTADO = {
    caracas: 'Distrito Capital', 'los teques': 'Miranda', guarenas: 'Miranda', guatire: 'Miranda', charallave: 'Miranda', 'cua': 'Miranda', 'san antonio de los altos': 'Miranda', 'la guaira': 'La Guaira', maiquetia: 'La Guaira',
    valencia: 'Carabobo', 'puerto cabello': 'Carabobo', guacara: 'Carabobo', 'san diego': 'Carabobo', naguanagua: 'Carabobo', 'los guayos': 'Carabobo', 'tocuyito': 'Carabobo',
    maracay: 'Aragua', 'la victoria': 'Aragua', turmero: 'Aragua', cagua: 'Aragua', maracaibo: 'Zulia', cabimas: 'Zulia', 'ciudad ojeda': 'Zulia', 'san francisco': 'Zulia',
    barcelona: 'Anzoátegui', 'puerto la cruz': 'Anzoátegui', lecheria: 'Anzoátegui', 'el tigre': 'Anzoátegui', anaco: 'Anzoátegui', maturin: 'Monagas', barquisimeto: 'Lara', cabudare: 'Lara', carora: 'Lara',
    'san cristobal': 'Táchira', merida: 'Mérida', 'el vigia': 'Mérida', 'puerto ordaz': 'Bolívar', 'ciudad guayana': 'Bolívar', 'ciudad bolivar': 'Bolívar', cumana: 'Sucre', carupano: 'Sucre', porlamar: 'Nueva Esparta',
    calabozo: 'Guárico', 'san juan de los morros': 'Guárico', 'valle de la pascua': 'Guárico', acarigua: 'Portuguesa', araure: 'Portuguesa', guanare: 'Portuguesa', barinas: 'Barinas', valera: 'Trujillo',
    coro: 'Falcón', 'punto fijo': 'Falcón', tucacas: 'Falcón', chichiriviche: 'Falcón', 'san felipe': 'Yaracuy', 'san carlos': 'Cojedes', tinaquillo: 'Cojedes', 'san fernando de apure': 'Apure', tucupita: 'Delta Amacuro', 'puerto ayacucho': 'Amazonas',
  };
  function estadoDesdeCiudad(ciudad) {
    const c = C.norm(ciudad);
    if (!c) return '';
    const e = ESTADOS_VE.find((x) => C.norm(x) === c);
    return e || CIUDAD_ESTADO[c] || '';
  }
  // Indicadores por estado: dónde llegan los leads, dónde se oferta y dónde se gana.
  function porEstado({ leads = [], ofertas = [], clientes = [], desde, hasta } = {}) {
    const est = (x) => x.estado_ve || estadoDesdeCiudad(x.ciudad || (clientes.find((c) => c.id === x.cliente_id) || {}).ciudad) || 'Sin estado';
    const out = {};
    const g = (e) => (out[e] = out[e] || { estado: e, leads: 0, ofertas: 0, ofertadoUsd: 0, ganadas: 0, ganadoUsd: 0 });
    leads.filter((l) => (!desde && !hasta) || C.enPeriodo(l.fecha, desde, hasta)).forEach((l) => g(est(l)).leads++);
    ofertas.filter((o) => (!desde && !hasta) || C.enPeriodo(o.fecha, desde, hasta)).forEach((o) => { const x = g(est(o)); x.ofertas++; x.ofertadoUsd += C.num(o.monto_usd); if (o.estado === 'ganada') { x.ganadas++; x.ganadoUsd += C.num(o.monto_usd); } });
    return Object.values(out).map((x) => ({ ...x, ofertadoUsd: C.r2(x.ofertadoUsd), ganadoUsd: C.r2(x.ganadoUsd), conversion: C.pct(x.ganadas, x.ofertas) })).sort((a, b) => b.leads + b.ofertas - (a.leads + a.ofertas));
  }

  const ESTADOS_OFERTA = { abierta: 'Abierta', ganada: 'Ganada', perdida: 'Perdida', anulada: 'Anulada' };
  const MOTIVOS_PERDIDA = {
    precio: 'Precio', plazo_fabricacion: 'Tiempo de fabricación', plazo_instalacion: 'Tiempo de instalación', sin_material: 'Falta de material o inventario',
    inviable: 'Proyecto técnicamente inviable', certificaciones: 'Falta de certificaciones de calidad', diseno: 'Diseño', competidor: 'Lo ganó un competidor', sin_respuesta: 'El cliente no respondió', otro: 'Otro',
  };
  const MOTIVOS_GANANCIA = {
    precio: 'Precio', diseno: 'Diseño', plazo_fabricacion: 'Tiempo de fabricación', disponibilidad: 'Disponibilidad de material o inventario',
    asesoria: 'Asesoría técnica', instalacion: 'Instalación incluida', confianza: 'Confianza / trayectoria', recomendacion: 'Recomendación', otro: 'Otro',
  };

  // Facturación por cliente a partir de los pedidos (monto_total_usd) en un periodo.
  function ventasPorCliente(pedidos, { desde, hasta } = {}) {
    const out = {};
    pedidos.filter((p) => C.enPeriodo(p.fecha_creacion, desde, hasta) && C.norm(p.estado) !== 'anulado').forEach((p) => {
      const k = C.norm(p.cliente_id || p.cliente);
      const x = (out[k] = out[k] || { cliente: p.cliente, cliente_id: p.cliente_id || '', pedidos: 0, usd: 0 });
      x.pedidos++; x.usd = C.r2(x.usd + C.num(p.monto_total_usd));
    });
    return out;
  }

  // Clasificación ABC (Pareto) por facturación.
  function clasificarAbc(ventas, { a = 0.8, b = 0.95 } = {}) {
    const lista = Object.entries(ventas).sort((x, y) => y[1].usd - x[1].usd);
    const total = lista.reduce((s, [, v]) => s + v.usd, 0);
    let acum = 0;
    const out = {};
    lista.forEach(([k, v]) => {
      const antes = total ? acum / total : 0;
      acum += v.usd;
      out[k] = antes < a ? 'A' : antes < b ? 'B' : 'C';
    });
    return out;
  }
  const claveDe = (cli) => C.norm(cli.id || cli.nombre);
  const esClave = (cli, abc) => C.norm(cli.clave) === 'si' || cli.clave === true || abc[claveDe(cli)] === 'A' || cli.categoria_abc === 'A';

  // Último contacto con cada cliente: contactos del CRM + correos (Gmail) + pedidos y ofertas.
  function ultimoContacto(cliente, { contactos = [], ofertas = [], pedidos = [], correos = [] } = {}) {
    const fechas = [];
    contactos.filter((c) => c.cliente_id === cliente.id).forEach((c) => fechas.push(C.aFecha(c.fecha)));
    ofertas.filter((o) => o.cliente_id === cliente.id || C.norm(o.cliente) === C.norm(cliente.nombre)).forEach((o) => fechas.push(C.aFecha(o.fecha)));
    pedidos.filter((p) => p.cliente_id === cliente.id || C.norm(p.cliente) === C.norm(cliente.nombre)).forEach((p) => fechas.push(C.aFecha(p.fecha_creacion)));
    const dirs = [cliente.correo, ...(cliente.correos_json || [])].map(C.norm).filter(Boolean);
    const dominios = dirs.map((d) => d.split('@')[1]).filter((d) => d && !/gmail|hotmail|yahoo|outlook/.test(d));
    correos.filter((m) => {
      const x = C.norm(m.de) + ' ' + C.norm(m.para);
      return dirs.some((d) => x.includes(d)) || dominios.some((d) => x.includes('@' + d));
    }).forEach((m) => fechas.push(C.aFecha(m.fecha)));
    return fechas.filter(Boolean).sort().pop() || '';
  }

  /**
   * KPIs comerciales del año (o del periodo).
   */
  function kpis({ clientes = [], ofertas = [], pedidos = [], contactos = [], correos = [], desde, hasta, hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    const O = ofertas.filter((o) => C.enPeriodo(o.fecha, desde, hasta));
    const cerradas = O.filter((o) => ['ganada', 'perdida'].includes(o.estado));
    const ganadas = O.filter((o) => o.estado === 'ganada');
    const perdidas = O.filter((o) => o.estado === 'perdida');
    const usdOf = O.reduce((s, o) => s + C.num(o.monto_usd), 0);
    const usdCerr = cerradas.reduce((s, o) => s + C.num(o.monto_usd), 0);
    const usdGan = ganadas.reduce((s, o) => s + C.num(o.monto_usd), 0);
    const ventas = ventasPorCliente(pedidos, { desde, hasta });
    const abc = clasificarAbc(ventas);
    const activos = Object.keys(ventas);
    const clientesInfo = clientes.map((c) => ({ ...c, _k: claveDe(c), abcCalc: abc[claveDe(c)] || (ventas[claveDe(c)] ? 'C' : '') }));
    const claves = clientesInfo.filter((c) => esClave(c, abc));
    const recurrentesIds = Object.entries(ventasPorCliente(pedidos)).filter(([, v]) => v.pedidos >= 2).map(([k]) => k);
    const pedidosClave = pedidos.filter((p) => C.enPeriodo(p.fecha_creacion, desde, hasta) && claves.some((c) => c._k === C.norm(p.cliente_id || p.cliente)));
    const abiertos = pedidos.filter((p) => !['cerrado', 'entregado', 'facturado', 'anulado'].includes(C.norm(p.estado)));
    const claveConPedidoAbierto = claves.filter((c) => abiertos.some((p) => C.norm(p.cliente_id || p.cliente) === c._k));
    const objetivoTom = clientesInfo.filter((c) => esClave(c, abc) || recurrentesIds.includes(c._k));
    const contactadosTom = objetivoTom.filter((c) => {
      const u = ultimoContacto(c, { contactos, ofertas, pedidos, correos });
      return u && C.difDias(H, u) <= 90;
    });
    const tipo = (o) => clientes.find((c) => c.id === o.cliente_id)?.tipologia;
    return {
      ofertas: O.length,
      ofertasUsd: C.r2(usdOf),
      ganadas: ganadas.length,
      perdidas: perdidas.length,
      abiertas: O.filter((o) => o.estado === 'abierta').length,
      conversionN: C.pct(ganadas.length, cerradas.length),
      conversionUsd: C.pct(usdGan, usdCerr),
      ganadoUsd: C.r2(usdGan),
      motivosPerdida: C.contarPor(perdidas, (o) => MOTIVOS_PERDIDA[o.motivo] || 'Sin motivo'),
      motivosGanancia: C.contarPor(ganadas, (o) => MOTIVOS_GANANCIA[o.motivo] || 'Sin motivo'),
      competidores: C.contarPor(perdidas.filter((o) => o.competidor), 'competidor'),
      perdidoAnteCompetidorUsd: C.r2(perdidas.filter((o) => o.competidor).reduce((s, o) => s + C.num(o.monto_usd), 0)),
      clientesActivos: activos.length,
      clientesClave: claves.length,
      clavesActivos: claves.filter((c) => activos.includes(c._k)).length,
      recurrentes: recurrentesIds.length,
      pedidosClienteClave: pedidosClave.length,
      clavesConPedidoAbierto: claveConPedidoAbierto.map((c) => c.nombre),
      porAbc: C.contarPor(activos.map((k) => ({ x: abc[k] })), 'x'),
      porTipologia: C.contarPor(clientes.filter((c) => activos.includes(claveDe(c))), (c) => TIPOLOGIAS[c.tipologia] || 'Sin tipología'),
      ofertasPorTipologia: C.contarPor(O, (o) => TIPOLOGIAS[tipo(o)] || 'Sin tipología'),
      recomendados: clientes.filter((c) => c.recomendado_por).length,
      topOfMind: C.pct(contactadosTom.length, objetivoTom.length),
      sinContactar90: objetivoTom.filter((c) => !contactadosTom.includes(c)).map((c) => c.nombre),
      abc,
    };
  }

  function validarCierre(oferta) {
    const e = [];
    if (oferta.estado === 'perdida' && !MOTIVOS_PERDIDA[oferta.motivo]) e.push('Indique por qué se perdió.');
    if (oferta.estado === 'perdida' && oferta.motivo === 'competidor' && !oferta.competidor) e.push('Indique ante qué competidor se perdió.');
    if (oferta.estado === 'ganada' && !MOTIVOS_GANANCIA[oferta.motivo]) e.push('Indique por qué se ganó.');
    if (oferta.estado === 'ganada' && !TIPO_PROYECTO[oferta.tipo_proyecto]) e.push('Indique si es obra nueva, reemplazo o reemplazo de asbesto.');
    return e;
  }

  // Ofertado vs valuado: lo que se cotizó contra lo que se está cobrando en obra (adicionales, cambios).
  // valuaciones: [{ pedido_ref, calc }] con calc = InstalacionCore.calcularValuacion(...)
  function ofertadoVsValuado({ ofertas = [], pedidos = [], valuaciones = [] } = {}) {
    return valuaciones.map(({ pedido_ref, calc, estado, numero }) => {
      const p = pedidos.find((x) => x.codigo_pedido === pedido_ref) || {};
      const o = ofertas.find((x) => x.id === p.origen_oferta || x.pedido_ref === pedido_ref) || {};
      const ofertado = C.num(o.monto_usd) || C.num(p.monto_total_usd);
      const valuado = calc.totalEjecutado;
      return { pedido_ref, cliente: p.cliente || o.cliente || '', oferta: o.id || p.origen_oferta || '', ofertado, presupuestadoObra: calc.totalPresupuestado, valuado, diferencia: C.r2(valuado - ofertado), pct: ofertado ? C.r2(((valuado - ofertado) / ofertado) * 100) : null, adicionales: calc.adicionales, estado, numero };
    });
  }

  // ---- Filtros de ofertas y pedidos ----
  const CATEGORIAS = { centrolam: 'Centrolam', paneles: 'Paneles', varios: 'Varios', plasticorp: 'Plasticorp' };
  function categoria(x, pedidos = []) {
    if (x.categoria && CATEGORIAS[x.categoria]) return x.categoria;
    const cod = x.codigo_pedido || x.pedido_ref || (pedidos.find((p) => p.origen_oferta === x.id) || {}).codigo_pedido || '';
    const l = String(cod).trim().charAt(0).toUpperCase();
    return l === 'P' && !/^P-\d{4}-/.test(cod) ? 'paneles' : l === 'S' ? 'centrolam' : l === 'V' ? 'varios' : '';
  }
  /**
   * f = { texto (cliente, número o comercial), desde, hasta, categoria, tipologia, min, max }
   * Sirve para ofertas (fecha, monto_usd) y pedidos (fecha_creacion, monto_total_usd).
   */
  function filtrar(lista, f = {}, { clientes = [], pedidos = [] } = {}) {
    const t = C.norm(f.texto);
    const cli = (x) => clientes.find((c) => (x.cliente_id && c.id === x.cliente_id) || C.norm(c.nombre) === C.norm(x.cliente)) || {};
    return lista.filter((x) => {
      const fecha = C.aFecha(x.fecha || x.fecha_creacion);
      const monto = C.num(x.monto_usd != null && x.monto_usd !== '' ? x.monto_usd : x.monto_total_usd);
      if (t && ![x.cliente, x.id, x.codigo_pedido, x.comercial, x.registrado_por, x.obra, x.tipo_obra].some((v) => C.norm(v).includes(t))) return false;
      if (f.desde && (!fecha || fecha < f.desde)) return false;
      if (f.hasta && (!fecha || fecha > f.hasta)) return false;
      if (f.categoria && categoria(x, pedidos) !== f.categoria) return false;
      if (f.tipologia && cli(x).tipologia !== f.tipologia) return false;
      if (f.min !== undefined && f.min !== '' && monto < C.num(f.min)) return false;
      if (f.max !== undefined && f.max !== '' && monto > C.num(f.max)) return false;
      return true;
    });
  }

  return { CATEGORIAS, categoria, filtrar, TIPO_PROYECTO, ESTADOS_VE, estadoDesdeCiudad, porEstado, ofertadoVsValuado, TIPOLOGIAS, ESTADOS_OFERTA, MOTIVOS_PERDIDA, MOTIVOS_GANANCIA, ventasPorCliente, clasificarAbc, esClave, ultimoContacto, kpis, validarCierre };
});
