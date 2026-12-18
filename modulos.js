'use strict';
// Módulos de Gestión de la socia (src/shared/gestion/vistas-modulos*.js) dentro de esta app.
//
// Sus pantallas son funciones `vista(el, S, ctx)`: pintan a partir de un estado en memoria `S` y usan
// `ctx` para guardar, refrescar, pedir datos en una ventana, imprimir… Aquí se arma ese `S` con NUESTROS
// datos y se implementa `ctx`; sus ficheros no se tocan (ver src/shared/gestion/ORIGEN.md).
//
//  - Datos propios de los módulos (inventario, órdenes, obras, calidad, mantenimiento, leads…): Sheet de
//    Gestión, una pestaña por tabla (src/shared/gestion-io.js > ESQUEMA). Se guardan por DIFERENCIAS: tras
//    cada acción se compara `S` con lo leído y se anexa lo nuevo / se reescribe lo cambiado.
//  - Pedidos, líneas de materiales y ofertas: los de esta app (Pedidos / Ofertas), solo lectura aquí. Ganar
//    una oferta usa nuestro flujo (Ofertas → Ganada → Pedidos); perderla, también.
//  - Revisar el inventario de un pedido: GestionPuente.planPedido (nuestras recetas + no duplica órdenes).
//  - Acceso: lo decide Drive. "Dirección" = quien tiene acceso al fichero de KPIs. Sin contraseñas en la app.
//  - Confidencial (valuaciones, nómina, finanzas, accesos y registro): sin Sheet de Dirección todavía, así que
//    fuera del modo demo esas partes no se muestran (o se muestran sin guardar).
const Modulos = (() => {
  const C = window.Comun, GIO = window.GestionIo, GP = window.GestionPuente, PU = window.PedidosUtil;
  const V = () => window.VistasModulos;
  const AC = () => window.AccesoCore;

  // Área -> pantalla de la socia (la versión más completa de cada una).
  const AREAS = {
    avisos: 'vistaNotificaciones', direccion: 'vistaDireccion3', flujo: 'vistaFlujo2', ventas: 'vistaVentas5',
    marketing: 'vistaMarketing6', inventario: 'vistaInventario6', proveedores: 'vistaProveedores5', produccion: 'vistaProduccion3',
    instalacion: 'vistaInstalacion5', calidad: 'vistaCalidad5', mantenimiento: 'vistaMantenimiento5', rrhh: 'vistaRrhh5',
    finanzas: 'vistaFinanzas', it: 'vistaIt5',
  };
  // Áreas con partes confidenciales sin Sheet de Dirección: fuera del demo se pintan "como no Dirección".
  const SIN_CONFIDENCIAL = ['rrhh', 'it', 'instalacion', 'ventas'];
  // Sus pantallas esperan siempre una valuación: sin datos, una vacía (no se muestra ni se guarda).
  const VALUACION_VACIA = { id: '', obra_id: '', pedido_ref: '', numero: 0, fecha: '', estado: '', revision_json: null, partidas: [], anticipos: [] };
  const LISTAS = ['pedidos', 'lineas', 'items', 'movimientos', 'ordenesProduccion', 'registros', 'capacidad', 'obras', 'incidencias', 'equipos', 'ordenesMant',
    'encuestas', 'entregas', 'seguimientos', 'leads', 'metricas', 'usuarios', 'clientes', 'ofertas', 'contactos', 'correos', 'proveedores', 'ordenesCompra',
    'conteos', 'actividades', 'estaciones', 'kpiSemanales', 'registro', 'partesObra', 'planos', 'personal', 'asignaciones', 'horas', 'cobros', 'facturas',
    'recordatoriosHechos', 'recordatoriosPV', 'obrasSeguridad', 'recordatoriosExtra', 'avisos', 'config', 'etiquetas', 'solicitudesUsuario', 'sitiosMkt',
    'estacionesEsperadas', 'ofertasCierre'];
  const CAMPOS_CIERRE = ['motivo', 'competidor', 'tipo_proyecto', 'estado_ve', 'categoria', 'fecha_cierre'];
  // Motivos de pérdida de sus pantallas -> los de nuestra pestaña Ofertas.
  const MOTIVO_NUESTRO = { precio: 'precio', plazo_fabricacion: 'plazo', plazo_instalacion: 'plazo', competidor: 'competencia', sin_respuesta: 'sin_respuesta' };

  let S = null, opts = null, carga = null, yo = null, hoy = '';
  let snap = {}, cab = {}, estadoOferta = new Map();
  const montados = new Map(); // area -> elemento
  let timer = null, cola = Promise.resolve();

  const hoyCaracas = () => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch { return new Date().toISOString().slice(0, 10); }
  };
  const slug = (s) => C.norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const listo = () => !!(window.VistasModulos && window.AccesoCore && GIO && GIO.ESQUEMA);

  // ------------------------------------------------------------------ datos -> S
  function pedidosNuestros() {
    const res = opts.pedidos && opts.pedidos();
    if (!res || !res.ok) return { pedidos: [], lineas: [] };
    const filas = PU.unificarPedidos(res.data || {});
    const pedidos = filas.filter((f) => String(f.ref ?? '').trim()).map((f) => {
      const r = f._raw || {};
      const g = (...ks) => { for (const k of ks) if (r[k] != null && r[k] !== '') return r[k]; for (const k of ks) if (f[k] != null && f[k] !== '') return f[k]; return ''; };
      return {
        codigo_pedido: String(f.ref).trim(), codigo_visible: f.conCodigo ? f.pedido || '' : '', origen_oferta: r.origen_oferta || '',
        cliente: f.cliente || '', tipo_obra: g('tipo_obra'), ciudad_obra: g('ciudad_obra', 'ciudad'), incluye_montaje: g('incluye_montaje') || 'No',
        monto_total_usd: C.num(g('monto_total_usd', 'monto_usd', 'monto')), registrado_por: g('registrado_por'),
        fecha_creacion: C.aFecha(g('fecha', 'fecha_creacion', 'fecha_pedido')) || '', fecha_requerida: C.aFecha(g('fecha_requerida')) || '',
        planta: f.planta || '', producto: f.tipoProducto || '',
      };
    });
    const refs = new Map();
    filas.forEach((f) => { if (f.alt) refs.set(String(f.alt).trim(), String(f.ref).trim()); });
    const lineas = (res.data.lineas || []).filter((l) => ['material', 'lamina', 'fijacion', 'flashing', 'partida'].includes(l.tipo))
      .map((l) => ({ ...l, pedido_ref: refs.get(String(l.pedido_ref).trim()) || String(l.pedido_ref ?? '').trim() }));
    return { pedidos, lineas };
  }

  function ofertasNuestras() {
    const res = opts.ofertas && opts.ofertas();
    if (!res || !res.ok) return [];
    return (res.data || []).map((o) => ({
      id: o.id, fecha: C.aFecha(o.fecha) || '', cliente: o.cliente || '', comercial: o.vendedor || '', monto_usd: C.num(o.montoUsd),
      estado: o.estado === 'pendiente' ? 'abierta' : o.estado, ciudad: o.ciudadObra || '', obra: o.tipoObra || '',
      motivo: o.estado === 'perdida' ? ({ precio: 'precio', plazo: 'plazo_fabricacion', competencia: 'competidor', sin_respuesta: 'sin_respuesta' }[o.motivoPerdida] || 'otro') : '',
      fecha_cierre: o.cerradoEn ? C.aFecha(o.cerradoEn) : '', pedido_ref: o.estado === 'ganada' ? o.id : '', _nuestra: true,
    }));
  }

  function usuariosDesdePersonal() {
    const res = opts.personal && opts.personal();
    const lista = res && res.ok ? res.data || [] : [];
    return lista.filter((p) => p.nombre).map((p) => ({ id: 'pe-' + slug(p.nombre), nombre: p.nombre, correo: '', perfil: '', activo: 'Sí', cargo: p.cargo || '', sede: p.sede || '' }));
  }

  function construir() {
    const prev = S || {};
    const n = {};
    LISTAS.forEach((k) => { n[k] = []; });
    Object.assign(n, { valuacion: null, configProduccion: {}, conexionesMkt: {}, rrhhConfig: {}, seguridad: {}, sitiosMkt: [], estacionesEsperadas: [] });
    // Estado de pantalla (filtros, pestañas abiertas…) se conserva entre recargas.
    Object.keys(prev).forEach((k) => { if (k.startsWith('_')) n[k] = prev[k]; });
    snap = {};
    cab = {};
    estadoOferta = new Map();
    const tablas = carga && carga.ok ? carga.data || {} : {};
    Object.entries(GIO.ESQUEMA).forEach(([k, e]) => {
      const t = tablas[e.tab] || { cab: [], filas: [] };
      cab[e.tab] = t.cab.length ? t.cab.slice() : e.cols.slice();
      snap[k] = new Map();
      const objs = t.filas.map((f, i) => {
        const o = GIO.deFilaModulo(f, t.cab);
        registrar(k, o, i, f);
        return o;
      });
      if (k === 'ajustes') objs.forEach((o) => { if (o.clave) n[o.clave] = o.valor_json ?? n[o.clave]; });
      else n[k] = objs;
    });
    // Datos de esta app.
    const { pedidos, lineas } = pedidosNuestros();
    n.pedidos = pedidos;
    n.lineas = lineas;
    n.ofertas = ofertasNuestras();
    // Modo demo: ejemplos de la socia que no viven en un Sheet (pedidos/ofertas suyos, valuación, horas…).
    const mem = carga && carga.memoria;
    if (mem) {
      ['pedidos', 'lineas', 'ofertas'].forEach((k) => { n[k] = [...n[k], ...(mem[k] || [])]; });
      ['valuacion', 'horas', 'cobros', 'rrhhConfig', 'correos'].forEach((k) => { if (mem[k] != null) n[k] = JSON.parse(JSON.stringify(mem[k])); });
    }
    if (!n.valuacion) n.valuacion = JSON.parse(JSON.stringify(VALUACION_VACIA));
    // Cierre de ofertas (motivo, competidor, tipología…): pestaña propia superpuesta a nuestras ofertas.
    const cierre = new Map((n.ofertasCierre || []).map((x) => [String(x.id), x]));
    n.ofertas.forEach((o) => {
      const c = cierre.get(String(o.id));
      if (c) CAMPOS_CIERRE.forEach((f) => { if (c[f] != null && c[f] !== '') o[f] = c[f]; });
      estadoOferta.set(String(o.id), o.estado);
    });
    // Personas: quien entra + nuestro listado de Personal (para elegir responsable, testigo, técnico…).
    const pers = usuariosDesdePersonal();
    yo = {
      id: opts.email || 'usuario', nombre: opts.email || 'Usuario', correo: opts.email || '', activo: 'Sí',
      perfil: opts.esDireccion ? 'direccion' : 'administracion',
      areas_json: Object.keys(AC().AREAS).filter((a) => opts.esDireccion || !AC().SOLO_DIRECCION.includes(a)),
    };
    // Demo: quien prueba actúa como el primer director de los datos de ejemplo, porque su código reconoce a los
    // revisores de valuaciones por clave fija ('alberto', 'violeta'). Con cuentas reales eso no coincide nunca
    // (limitación conocida: valuaciones quedan para el Sheet de Dirección).
    if (opts.demo && mem && (mem.usuarios || []).some((u) => u.id === 'alberto')) {
      yo = { ...mem.usuarios.find((u) => u.id === 'alberto'), perfil: 'direccion', areas_json: yo.areas_json };
      n.usuarios = [...mem.usuarios, ...pers.filter((p) => !mem.usuarios.some((u) => C.norm(u.nombre) === C.norm(p.nombre)))];
    } else n.usuarios = [yo, ...(mem && mem.usuarios ? mem.usuarios : []), ...pers.filter((p) => !(mem && mem.usuarios || []).some((u) => C.norm(u.nombre) === C.norm(p.nombre)))];
    // RRHH: si la pestaña aún está vacía, se parte de nuestro listado de Personal (solo nombre, cargo y sede;
    // se guarda en el Sheet solo cuando alguien lo modifica).
    if (!n.personal.length) {
      n.personal = pers.map((p) => ({ id: p.id, nombre: p.nombre, rol: '', funcion: p.cargo, area: p.sede, fecha_ingreso: '', horario: '' }));
      n.personal.forEach((o) => registrar('personal', o, null, null));
    }
    // Clientes: los de la pestaña + los que salen de pedidos y ofertas (sin datos inventados).
    const vistos = new Set(n.clientes.map((c) => C.norm(c.nombre)));
    [...n.pedidos, ...n.ofertas].forEach((x) => {
      const nom = String(x.cliente || '').trim();
      if (!nom || vistos.has(C.norm(nom))) return;
      vistos.add(C.norm(nom));
      const c = { id: 'CL-' + slug(nom).toUpperCase(), nombre: nom, ciudad: x.ciudad_obra || x.ciudad || '', comercial: x.registrado_por || x.comercial || '' };
      n.clientes.push(c);
      registrar('clientes', c, null, null);
    });
    const idCliente = new Map(n.clientes.map((c) => [C.norm(c.nombre), c.id]));
    [...n.pedidos, ...n.ofertas].forEach((x) => { if (!x.cliente_id) x.cliente_id = idCliente.get(C.norm(x.cliente)) || ''; });
    // La configuración de ajustes se compara como un registro por clave.
    listaAjustes(n).forEach((o) => { if (!snap.ajustes.has(o.clave)) registrar('ajustes', o, null, null); });
    S = n;
  }

  // Lo que hay en `S` para cada tabla del ESQUEMA (dos son "virtuales": ajustes y cierre de ofertas).
  function listaAjustes(s) {
    return GIO.AJUSTES_CLAVES.map((c) => ({ clave: c, valor_json: s[c] ?? null }));
  }
  function lista(k) {
    if (k === 'ajustes') return listaAjustes(S).map((o) => ({ ...o, actualizado_por: '', actualizado_en: '' }));
    if (k === 'ofertasCierre') {
      return (S.ofertas || []).filter((o) => o._nuestra && CAMPOS_CIERRE.some((f) => o[f])).map((o) => {
        const r = { id: o.id };
        CAMPOS_CIERRE.forEach((f) => { r[f] = o[f] || ''; });
        return r;
      });
    }
    return Array.isArray(S[k]) ? S[k] : [];
  }
  const cabCompleta = (e) => [...cab[e.tab], ...e.cols.filter((c) => !cab[e.tab].includes(c))];
  const sig = (k, o) => {
    const e = GIO.ESQUEMA[k];
    const x = k === 'ajustes' ? { ...o, actualizado_por: '', actualizado_en: '' } : o;
    return GIO.firma(GIO.aFilaModulo(x, cabCompleta(e), e));
  };
  function registrar(k, o, fila, antes) {
    const e = GIO.ESQUEMA[k];
    const clave = GIO.claveDe(e, o);
    if (!clave.replace(/\|/g, '')) return;
    snap[k].set(clave, { fila, antes, sig: sig(k, o) });
  }

  // ------------------------------------------------------------------ S -> Sheet (por diferencias)
  function diferencias() {
    const lote = [], pendientes = [];
    Object.entries(GIO.ESQUEMA).forEach(([k, e]) => {
      const nuevos = [], editados = [];
      const vistos = new Set();
      lista(k).forEach((o) => {
        const clave = GIO.claveDe(e, o);
        if (!clave.replace(/\|/g, '') || vistos.has(clave)) return;
        vistos.add(clave);
        const s = snap[k].get(clave);
        const ahora = sig(k, o);
        if (s && s.sig === ahora) return;
        const obj = k === 'ajustes' ? { ...o, actualizado_por: opts.email || '', actualizado_en: new Date().toISOString() } : o;
        if (!s || s.fila == null) nuevos.push(obj); else editados.push({ fila: s.fila, antes: s.antes, obj });
        pendientes.push({ k, clave, ahora, previo: s });
      });
      if (nuevos.length || editados.length) lote.push({ tab: e.tab, nuevos: JSON.parse(JSON.stringify(nuevos)), editados: JSON.parse(JSON.stringify(editados)) });
    });
    return { lote, pendientes };
  }

  // Ofertas que una pantalla de la socia marcó como perdidas: se registran en NUESTRA pestaña Ofertas.
  async function ofertasPerdidas() {
    const cambios = (S.ofertas || []).filter((o) => o._nuestra && o.estado === 'perdida' && estadoOferta.get(String(o.id)) === 'abierta');
    for (const o of cambios) {
      estadoOferta.set(String(o.id), 'perdida');
      try {
        const motivo = MOTIVO_NUESTRO[o.motivo] || 'otro';
        const etiqueta = (window.VentasCore && VentasCore.MOTIVOS_PERDIDA[o.motivo]) || o.motivo || '';
        const nota = [motivo === 'otro' ? etiqueta : '', o.competidor ? 'Competidor: ' + o.competidor : ''].filter(Boolean).join(' · ') || etiqueta;
        await opts.ofertaPerdida(o.id, motivo, nota);
        if (opts.alCambiarOfertas) await opts.alCambiarOfertas();
      } catch (err) {
        estadoOferta.set(String(o.id), 'abierta');
        toast('No se pudo marcar la oferta como perdida: ' + err.message, 'error');
      }
    }
  }

  function programarGuardado(silencioso) {
    clearTimeout(timer);
    timer = setTimeout(() => { cola = cola.then(() => guardar(silencioso)).catch(() => {}); }, 350);
  }

  async function guardar(silencioso) {
    if (!S) return;
    await ofertasPerdidas();
    const { lote, pendientes } = diferencias();
    if (!lote.length) return;
    if (!carga || !carga.ok) {
      if (!silencioso) toast('Este cambio NO se guardó: no hay acceso al fichero de Gestión (ver aviso arriba).', 'error');
      return;
    }
    // Se marcan como enviados ya, para no reenviarlos si hay otra acción mientras dura la llamada.
    pendientes.forEach((p) => snap[p.k].set(p.clave, { ...(p.previo || { fila: null, antes: null }), sig: p.ahora, enviando: true }));
    let r;
    try {
      r = await opts.api.sincronizar(lote);
    } catch (err) {
      r = { ok: false, error: err.message };
    }
    if (!r || !r.ok) {
      pendientes.forEach((p) => { if (p.previo) snap[p.k].set(p.clave, p.previo); else snap[p.k].delete(p.clave); });
      toast('No se pudo guardar en el fichero de Gestión: ' + ((r && r.error) || 'error desconocido') + '. Se reintentará con el próximo cambio.', 'error');
      return;
    }
    const d = r.data || {};
    Object.entries(d.cabs || {}).forEach(([t, c]) => { cab[t] = c.slice(); });
    // Filas exactas de lo escrito: la próxima edición se compara contra esto.
    pendientes.forEach((p) => {
      const e = GIO.ESQUEMA[p.k];
      const o = lista(p.k).find((x) => GIO.claveDe(e, x) === p.clave);
      if (!o) return;
      const obj = p.k === 'ajustes' ? { ...o, actualizado_por: opts.email || '', actualizado_en: '' } : o;
      const fila = GIO.aFilaModulo(obj, cab[e.tab], e);
      const nueva = (d.filas && d.filas[e.tab] || []).find((x) => x.clave === p.clave);
      const pos = p.previo && p.previo.fila != null ? p.previo.fila : nueva ? nueva.fila : null;
      snap[p.k].set(p.clave, { fila: pos, antes: fila, sig: p.ahora });
    });
    if ((d.conflictos || []).length) {
      if (!silencioso) toast(`${d.conflictos.length} cambio(s) no se guardaron: ${d.conflictos[0].motivo} Se recargan los datos.`, 'error');
      await recargar();
      return;
    }
    const sinFila = pendientes.some((p) => !snap[p.k].get(p.clave) || snap[p.k].get(p.clave).fila == null);
    if (sinFila && !carga.demo) await recargar();
  }

  async function recargar() {
    const r = await opts.api.cargar();
    if (r && r.ok) carga = { ...r, memoria: carga && carga.memoria ? carga.memoria : r.memoria };
    construir();
    pintarVisibles();
  }

  // ------------------------------------------------------------------ tareas al cargar (como su demo)
  // Mantenimiento al día (vencidos → incumplidos, programar lo que toca) y avisos (stock, compras
  // atrasadas, recordatorios). Solo al cargar o refrescar, no en cada repintado.
  function tareasAlCargar() {
    const MAN = window.MantenimientoCore, RE = window.RecordatoriosCore, CY = window.CicloCore, AV = window.AvisosCore;
    const ahora = new Date().toISOString();
    try {
      const rv = MAN.revisarVencidas(S.ordenesMant, hoy);
      rv.incumplidas.forEach((id) => { const o = S.ordenesMant.find((x) => x.id === id); if (o) o.estado = 'incumplida'; });
      rv.nuevas.forEach((o) => S.ordenesMant.push({ ...o, id: C.siguienteId('OT', S.ordenesMant.map((x) => x.id), hoy) }));
      MAN.programar({ equipos: S.equipos, ordenes: S.ordenesMant, incidencias: S.incidencias, hoy }).forEach((o) => S.ordenesMant.push({ ...o, id: C.siguienteId('OT', S.ordenesMant.map((x) => x.id), hoy) }));
      const tocaMant = S.ordenesMant.filter((o) => o.estado === 'pendiente' && !o.fuera_plazo && o.fecha_programada <= C.sumarDias(hoy, 2));
      const mantAvisos = [...(tocaMant.length ? [AV.crear({ area: 'mantenimiento', tipo: 'mantenimiento', ref: `dia@${hoy}`, fecha_hora: ahora, titulo: `${tocaMant.length} mantenimiento(s) para hoy y los próximos 2 días`, texto: tocaMant.slice(0, 12).map((o) => `${o.fecha_programada} · ${o.equipo} · ${o.tipo}`).join('\n') + (tocaMant.length > 12 ? `\n… y ${tocaMant.length - 12} más` : '') })] : []),
        ...S.ordenesMant.filter((o) => o.estado === 'pendiente' && o.fuera_plazo).map((o) => AV.crear({ area: 'mantenimiento', tipo: 'mantenimiento', ref: o.id, fecha_hora: ahora, titulo: `Fuera de plazo: mantenimiento de ${o.equipo}`, texto: o.nota || '' }))];
      const pvAvisos = (S.recordatoriosPV || []).filter((r) => r.estado === 'pendiente' && r.fecha <= hoy).map((r) => AV.crear({ area: 'postventa', tipo: 'recordatorio_postventa', ref: r.id, fecha_hora: ahora, titulo: `${r.cliente}: ${r.motivo}`, texto: r.pedido_ref ? `Pedido ${r.pedido_ref}` : '' }));
      ctx.avisar([...mantAvisos, ...pvAvisos, ...RE.avisos({ hechos: S.recordatoriosHechos || [], hoy, fecha_hora: ahora, extra: S.recordatoriosExtra || [] }), ...CY.avisosStock(S.items, S.movimientos, { fecha_hora: ahora }),
        ...CY.ocAtrasadas(S.ordenesCompra, hoy).map(({ oc, dias }) => AV.crear({ area: 'inventario', tipo: 'oc_atrasada', ref: oc.id, fecha_hora: ahora, titulo: `${oc.id} atrasada ${dias} día(s)`, texto: `${oc.descripcion} de ${oc.proveedor || 'proveedor'}: llamar para confirmar fecha.` }))]);
      const bajos = new Set(CY.tablaStock(S.items, S.movimientos).filter((f) => ['bajo_minimo', 'cerca_minimo'].includes(f.estado)).map((f) => f.codigo));
      S.avisos.filter((a) => a.tipo === 'stock_minimo' && a.estado !== 'resuelto' && !bajos.has(a.ref)).forEach((a) => { a.estado = 'resuelto'; });
    } catch (err) {
      console.error('Tareas de Gestión al cargar:', err);
    }
  }

  // ------------------------------------------------------------------ ctx (lo que usan sus pantallas)
  async function descargar(nombre, datos, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([datos], { type: tipo }));
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  const ctx = {
    get hoy() { return hoy; },
    get ahoraIso() { return new Date().toISOString(); },
    get usuario() { return (yo && yo.id) || ''; },
    yo: () => yo,
    esDirector: () => !!(opts && opts.esDireccion),
    puedeEditar: () => true, // el acceso lo decide Drive: quien abre el fichero de Gestión puede trabajar en él
    audit: (x) => { try { S.registro.push(AC().anotar(S.registro, { usuario: ctx.usuario, equipo: opts.demo ? 'demo' : 'app', ...x })); } catch { /* registro solo en memoria */ } },
    guardar(t, obj) {
      (S[t] = S[t] || []).push(obj);
      programarGuardado();
    },
    refrescar() {
      pintarVisibles();
      programarGuardado();
    },
    descargar,
    avisar(lista) {
      const AV = window.AvisosCore;
      AV.nuevos(S.avisos, lista || []).forEach((a) => S.avisos.push({ ...a, id: C.siguienteId('AV', S.avisos.map((x) => x.id), hoy) }));
    },
    // Revisión de inventario de un pedido: NUESTRO puente (recetas + no duplica órdenes ya abiertas).
    revisarPedido(ref, { manual = false } = {}) {
      const res = opts.pedidos && opts.pedidos();
      let p = res && res.ok ? GP.pedidosConBom(res.data).find((x) => x.ref === ref) : null;
      if (!p) {
        const ped = S.pedidos.find((x) => x.codigo_pedido === ref);
        const lineas = S.lineas.filter((l) => l.pedido_ref === ref);
        if (!ped || !lineas.length) return ctx.toast(`El pedido ${ref} no tiene lista de materiales: cárguela en Pedidos.`);
        p = { ref, pedido: { ...ped }, lineas };
      }
      const precios = opts.precios && opts.precios();
      const d = precios && precios.ok ? precios.data : null;
      const ped = S.pedidos.find((x) => x.codigo_pedido === ref) || {};
      const plan = GP.planPedido(p, {
        items: S.items, movs: S.movimientos, ops: S.ordenesProduccion, ocs: S.ordenesCompra,
        recetas: d ? d.recetas || [] : [], anchos: d ? Object.fromEntries(d.productos.filter((x) => x.ancho_util).map((x) => [x.producto, x.ancho_util])) : {},
        usuario: ctx.usuario, fecha: hoy, fechaRequerida: ped.fecha_requerida || '',
      });
      plan.reservas.forEach((m) => S.movimientos.push({ ...m, id: C.siguienteId('MV', S.movimientos.map((x) => x.id), hoy), fecha: hoy, usuario: ctx.usuario, registrado_en: ctx.ahoraIso }));
      plan.ordenesProduccion.forEach((o) => S.ordenesProduccion.push({ ...o, id: C.siguienteId('OP', S.ordenesProduccion.map((x) => x.id), hoy), fecha: hoy, creado_por: ctx.usuario, prioridad: S.ordenesProduccion.filter((x) => !['terminada', 'anulada'].includes(x.estado)).length + 1 }));
      plan.ordenesCompra.forEach((o) => S.ordenesCompra.push({ ...o, id: C.siguienteId('OC', S.ordenesCompra.map((x) => x.id), hoy), fecha: hoy, creado_por: ctx.usuario }));
      ped.revisado_en = hoy;
      ctx.avisar(plan.avisos);
      const faltan = [plan.sinCatalogo.length ? `${plan.sinCatalogo.length} línea(s) sin artículo en el catálogo` : '', plan.sinArticulo.length ? `${plan.sinArticulo.length} materia(s) prima(s) sin artículo` : '', plan.unidadDistinta.length ? `${plan.unidadDistinta.length} con unidad distinta a la del catálogo` : ''].filter(Boolean).join(', ');
      ctx.toast(`${manual ? 'Revisado' : 'Inventario revisado'}: ${plan.reservas.length} reserva(s), ${plan.ordenesProduccion.length} orden(es) de producción, ${plan.ordenesCompra.length} de compra.${plan.hayAlgo ? '' : ' Nada nuevo: ya estaba cubierto o en órdenes abiertas.'}${faltan ? ' Atención: ' + faltan + '.' : ''}${plan.recetaPorConfirmar ? ' Recetas por confirmar.' : ''}`);
      ctx.refrescar();
    },
    // Oferta ganada → nuestro flujo (Ofertas → Ganada → Pedidos).
    async ganarOferta(o) {
      if (!o._nuestra) { ctx.toast('Esta oferta es de ejemplo: en la app real se gana desde la pestaña Ofertas.'); ctx.refrescar(); return; }
      try {
        const r = await opts.ofertaGanada(o.id);
        estadoOferta.set(String(o.id), 'ganada');
        o.pedido_ref = o.id;
        ctx.toast(r && r.yaGanada ? 'La oferta ya estaba ganada.' : 'Oferta ganada: el pedido quedó registrado en Pedidos. Revise su inventario desde Inventario → Revisar pedido.');
        if (opts.alCambiarOfertas) await opts.alCambiarOfertas();
      } catch (err) {
        o.estado = 'abierta';
        ctx.toast('No se pudo registrar como ganada: ' + err.message);
      }
      ctx.refrescar();
    },
    // Formulario en ventana (igual que su demo).
    formulario(titulo, campos, { texto = '', aceptar = 'Aceptar' } = {}) {
      const e = V().esc;
      return new Promise((resolve) => {
        const d = document.createElement('div');
        d.className = 'mmodal';
        d.innerHTML = `<div class="mmodal-c" role="dialog" aria-modal="true" aria-label="${e(titulo)}"><h3>${e(titulo)}</h3>${texto ? `<p class="mhint">${e(texto)}</p>` : ''}${campos.map((c) => `<label>${e(c.l)}${c.opciones ? `<select data-id="${c.id}">${Object.entries(c.opciones).map(([k, l]) => `<option value="${e(k)}"${String(k) === String(c.valor ?? '') ? ' selected' : ''}>${e(l)}</option>`).join('')}</select>` : c.tipo === 'area' ? `<textarea data-id="${c.id}" rows="12" class="mtext">${e(c.valor ?? '')}</textarea>` : `<input data-id="${c.id}" type="${c.tipo || 'text'}" value="${e(c.valor ?? '')}" autocomplete="off">`}</label>`).join('')}<div class="mform"><button class="btn primary" data-ok>${e(aceptar)}</button><button class="btn secondary" data-no>Cancelar</button></div></div>`;
        document.body.appendChild(d);
        const fin = (v) => { d.remove(); resolve(v); };
        d.querySelector('[data-no]').onclick = () => fin(null);
        d.querySelector('[data-ok]').onclick = () => { const r = {}; d.querySelectorAll('[data-id]').forEach((x) => { r[x.dataset.id] = x.value; }); fin(r); };
        d.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') fin(null); });
        (d.querySelector('input,select,textarea') || d.querySelector('[data-ok]')).focus();
      });
    },
    // Vista para imprimir o guardar como PDF (etiquetas, informes).
    imprimir(html, titulo, { pdf } = {}) {
      const e = V().esc;
      let z = document.getElementById('zona-impresion');
      if (!z) { z = document.createElement('div'); z.id = 'zona-impresion'; document.body.appendChild(z); }
      z.innerHTML = `<div class="mimp-barra"><b>${e(titulo || '')}</b> <button class="btn" id="imp-ok">Imprimir / PDF</button>${pdf ? ' <button class="btn secondary" id="imp-pdf">Descargar PDF</button>' : ''} <button class="btn secondary" id="imp-x">Cerrar</button></div>${html}`;
      document.body.classList.add('imprimiendo');
      z.querySelector('#imp-ok').onclick = async () => {
        if (opts.imprimir) { try { await opts.imprimir(String(titulo || 'documento').replace(/[^\w\- ]+/g, '').slice(0, 60) || 'documento'); } catch (err) { toast(err.message, 'error'); } } else window.print();
      };
      z.querySelector('#imp-pdf')?.addEventListener('click', async () => { const f = pdf(); await descargar(f.nombre, f.datos, f.tipo); });
      z.querySelector('#imp-x').onclick = () => { document.body.classList.remove('imprimiendo'); z.innerHTML = ''; };
    },
    // Exportar: sin contraseña (el acceso a los datos lo decide Drive). El archivo lleva quién y cuándo.
    async exportarArchivo(area, formato, crear) {
      const marca = `Exportado por ${ctx.usuario || 'usuario'} el ${new Date().toLocaleString('es-VE')} · Grupo Centrolit · uso interno`;
      const f = crear(marca);
      if (f) await descargar(f.nombre, f.datos, f.tipo);
      ctx.audit({ accion: 'exportar', area, detalle: formato });
    },
    // Lector de QR con la cámara (si el navegador lo permite); si no, se escribe el código.
    async escanear(alLeer) {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices) return ctx.toast('Este equipo no lee QR con la cámara: escriba el código o use un lector USB.');
      try {
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const d = document.createElement('div');
        d.className = 'mmodal';
        d.innerHTML = '<div class="mmodal-c"><h3>Apunte a la etiqueta</h3><video autoplay playsinline style="width:100%;border-radius:8px"></video><div class="mform"><button class="btn secondary" data-no>Cancelar</button></div></div>';
        document.body.appendChild(d);
        const v = d.querySelector('video');
        v.srcObject = st;
        let vivo = true;
        const parar = () => { vivo = false; st.getTracks().forEach((t) => t.stop()); d.remove(); };
        d.querySelector('[data-no]').onclick = parar;
        const ciclo = async () => { if (!vivo) return; try { const r = await det.detect(v); if (r[0]) { parar(); return alLeer(r[0].rawValue); } } catch { /* sigue */ } requestAnimationFrame(ciclo); };
        ciclo();
      } catch (err) { ctx.toast('No se pudo abrir la cámara: ' + err.message); }
    },
    toast(msg) { toast(msg); },
  };

  // ------------------------------------------------------------------ pintar
  function aviso() {
    if (!carga) return '';
    if (!carga.ok) return `<div class="mcierre ambar"><b>No se pudo leer el fichero de Gestión.</b>&nbsp;${esc(carga.error || '')} Puedes mirar, pero lo que hagas aquí <b>no se guardará</b>.</div>`;
    if (carga.demo) return '<div class="mcierre azul">Modo demo: datos de ejemplo. Los cambios se guardan solo mientras la app esté abierta.</div>';
    return '';
  }

  function pintarArea(area) {
    const el = montados.get(area);
    if (!el || !S) return;
    const fn = V()[AREAS[area]];
    const sc = el.closest('.content');
    const top = sc ? sc.scrollTop : 0;
    el.innerHTML = `${aviso()}<div class="mod-cuerpo"></div>${area === 'inventario' ? '<div class="mod-extra"></div>' : ''}`;
    const c = el.querySelector(':scope > .mod-cuerpo');
    // Partes confidenciales sin Sheet de Dirección: fuera del demo se pinta como "no Dirección".
    const cx = SIN_CONFIDENCIAL.includes(area) && !(carga && carga.demo) ? Object.assign(Object.create(ctx), { esDirector: () => false }) : ctx;
    if (area === 'finanzas') S._finanzasAbierta = true; // la entrada la decide Drive (acceso a KPIs), no una contraseña
    try {
      fn(c, S, cx);
    } catch (err) {
      console.error(err);
      c.innerHTML = `<div class="card msec"><b>Error en la pantalla:</b> ${esc(err.message)}</div>`;
    }
    if (area === 'instalacion' && !(carga && carga.demo) && opts.esDireccion) c.insertAdjacentHTML('afterbegin', '<div class="mcierre ambar">Las <b>valuaciones de obra</b> son confidenciales y todavía no tienen un fichero solo de Dirección donde guardarse: se activan cuando exista.</div>');
    if (area === 'rrhh' && !(carga && carga.demo) && opts.esDireccion) c.insertAdjacentHTML('beforeend', '<div class="mcierre ambar"><b>Nómina y comisiones</b> son confidenciales: se activan cuando exista un fichero solo de Dirección.</div>');
    if (area === 'finanzas' && !(carga && carga.demo)) c.insertAdjacentHTML('afterbegin', '<div class="mcierre ambar">Los costos de los pedidos todavía no están en ningún fichero: el margen aparece cuando se carguen (fichero solo de Dirección).</div>');
    if (area === 'inventario') pintarExtraInventario(el.querySelector('.mod-extra'));
    if (sc) sc.scrollTop = top;
  }

  // Inventario: crear el catálogo desde nuestros productos y recetas (no inventa existencias).
  function pintarExtraInventario(box) {
    if (!box) return;
    box.innerHTML = '<section class="card msec"><div class="msec-h"><h3>Catálogo desde productos y recetas (Centrolit)</h3></div><p class="mhint">Crea un artículo por cada producto con precio (lo que fabricamos) y uno por cada materia prima de las recetas. Las existencias quedan en 0: se cargan después con una entrada o desde Excel.</p><div class="mform"><button class="btn" id="mod-cat">Ver qué se crearía</button></div></section>';
    box.querySelector('#mod-cat').onclick = async () => {
      const precios = opts.precios && opts.precios();
      const d = precios && precios.ok ? precios.data : null;
      if (!d) return ctx.toast('No hay lista de precios cargada.');
      const nuevos = GP.articulosDesdeCatalogo({ productos: d.productos || [], recetas: d.recetas || [], items: S.items });
      if (!nuevos.length) return ctx.toast('El catálogo ya tiene todos los productos y materias primas.');
      const r = await ctx.formulario(`Crear ${nuevos.length} artículo(s)`, [{ id: 'lista', l: 'Se crearán (código · descripción · unidad)', tipo: 'area', valor: nuevos.map((x) => `${x.codigo} · ${x.descripcion} · ${x.unidad}`).join('\n') }], { aceptar: 'Crear' });
      if (!r) return;
      nuevos.forEach((x) => S.items.push({ ...x, version: 1 }));
      ctx.toast(`${nuevos.length} artículo(s) creados.`);
      ctx.refrescar();
    };
  }

  function visible(el) { return !!el && el.isConnected && !el.closest('[hidden]'); }
  function pintarVisibles() { montados.forEach((el, area) => { if (visible(el)) pintarArea(area); }); }

  // ------------------------------------------------------------------ API pública
  /**
   * opts: { email, esDireccion, demo, pedidos(), ofertas(), personal(), precios(),
   *         api: { cargar(), sincronizar(lote) }, ofertaGanada(id), ofertaPerdida(id, motivo, nota), alCambiarOfertas(), imprimir(nombre) }
   */
  function cargar(res, o) {
    opts = o;
    carga = res;
    hoy = hoyCaracas();
    if (!listo()) return;
    construir();
    tareasAlCargar();
    programarGuardado(true);
  }
  // Pedidos/ofertas cambiaron fuera (p. ej. una oferta ganada en la pestaña Ofertas).
  function actualizarDatosApp() {
    if (!S || !opts) return;
    // Solo lo que viene de nuestras hojas (pedidos, líneas, ofertas); lo de Gestión se queda como está.
    const cierre = new Map((S.ofertas || []).filter((o) => o._nuestra).map((o) => [String(o.id), o]));
    const { pedidos, lineas } = pedidosNuestros();
    const mem = carga && carga.memoria;
    const revisado = new Map(S.pedidos.map((p) => [p.codigo_pedido, p.revisado_en]));
    S.pedidos = [...pedidos, ...(mem && mem.pedidos ? S.pedidos.filter((p) => mem.pedidos.some((m) => m.codigo_pedido === p.codigo_pedido)) : [])];
    S.pedidos.forEach((p) => { if (revisado.get(p.codigo_pedido)) p.revisado_en = revisado.get(p.codigo_pedido); });
    S.lineas = [...lineas, ...(mem && mem.lineas ? mem.lineas : [])];
    S.ofertas = [...ofertasNuestras().map((o) => {
      const v = cierre.get(String(o.id));
      if (v) CAMPOS_CIERRE.forEach((f) => { if (v[f] && !o[f]) o[f] = v[f]; });
      estadoOferta.set(String(o.id), o.estado);
      return o;
    }), ...S.ofertas.filter((o) => !o._nuestra)];
    const idCliente = new Map(S.clientes.map((c) => [C.norm(c.nombre), c.id]));
    [...S.pedidos, ...S.ofertas].forEach((x) => { if (!x.cliente_id) x.cliente_id = idCliente.get(C.norm(x.cliente)) || ''; });
    pintarVisibles();
  }
  function montar(area, el) {
    if (!AREAS[area] || !el) return;
    montados.set(area, el);
    if (!listo()) { el.innerHTML = '<div class="empty-state"><h3>Módulo no disponible</h3><p>No se cargaron los ficheros de los módulos.</p></div>'; return; }
    pintarArea(area);
  }
  function alMostrar(area) { if (montados.has(area)) pintarArea(area); }
  const titulos = {
    avisos: ['Notificaciones', 'Avisos de todas las áreas: compras atrasadas, stock bajo mínimo, mantenimientos, post venta…'],
    direccion: ['Dirección', 'Lo que Dirección debe ver y decidir · KPIs semanales y medias del mes.'],
    flujo: ['Flujo del pedido', 'Lead → oferta → pedido → materiales → inventario/producción → instalación → entrega → facturación.'],
    ventas: ['Ventas y CRM', 'Leads, ofertas y pedidos con filtros, clientes, estados del país y dibujos para ofertas.'],
    marketing: ['Marketing y post venta', 'Tráfico web, Instagram, ferias · valoraciones, reseñas y seguimiento.'],
    inventario: ['Inventario', 'Existencias, reservas, recepción, despacho, etiquetas QR y alta de artículos.'],
    proveedores: ['Compras y proveedores', 'Órdenes de compra por enviar y en camino, proveedores y su desempeño.'],
    instalacion: ['Instalación', 'Parte diario de obra, seguridad en obra y obras terminadas.'],
    calidad: ['Calidad', 'Incidencias: abrir, completar y resolver · causas, impacto y evidencia ISO.'],
    mantenimiento: ['Mantenimiento', 'Programados, incumplidos, averías e intervenciones por máquina y molde.'],
    rrhh: ['RRHH y normativa', 'Personal, seguridad industrial, normativa y formación.'],
    finanzas: ['Finanzas', 'Confidencial · solo Dirección.'],
    it: ['IT', 'Altas de usuario, estaciones y calidad de los datos.'],
  };
  const resumen = () => carga;
  return { AREAS, titulos, cargar, montar, alMostrar, actualizarDatosApp, resumen, get S() { return S; }, ctx };
})();
