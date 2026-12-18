'use strict';
// Conexión de los núcleos de Gestión (inventario, órdenes de compra y de producción) con Google Sheets.
// Misma idea que ofertas-core / partes-core: UNA lógica compartida entre escritorio y web; lo único que
// cambia es el objeto `sheets` que habla con la API (escritorio: src/main/google-api.js; web: fetch).
//
//   sheets = {
//     leerTodo(tab)            -> Promise<Array<Array>>  TODAS las filas, cabecera incluida ([] si la pestaña no existe)
//     asegurar(tab, cabecera)  -> Promise<void>          crea la pestaña con su cabecera si falta
//     anexar(tab, filas)       -> Promise<void>          agrega filas al final
//     escribir(rango, filas)   -> Promise<void>          sobrescribe un rango (p. ej. "Inv_Items!A5:L5")
//   }
//
// Los datos viven en un Sheet APARTE del de Pedidos ("Gestión"): el acceso lo decide Drive, no esta app.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./gestion/comun'), require('./gestion/almacen-core'), require('./gestion/inventario-core'), require('./gestion/ciclo-core'));
  else root.GestionIo = factory(root.Comun, root.AlmacenCore, root.InventarioCore, root.CicloCore);
})(typeof self !== 'undefined' ? self : this, function (C, A, INV, CY) {
  // Fase 1: solo estas pestañas. El resto de TABLAS de AlmacenCore (calidad, mantenimiento, finanzas…)
  // queda cerrado hasta que su módulo se conecte (mínimo privilegio también en el código).
  const PERMITIDAS = ['Inv_Items', 'Inv_Movimientos', 'Inv_Conteos', 'Ordenes_Compra', 'Ordenes_Produccion'];
  const PREFIJOS = { Inv_Movimientos: 'MV', Inv_Conteos: 'CT', Ordenes_Compra: 'OC', Ordenes_Produccion: 'OP' };
  // Campos que se pueden cambiar después de crear la fila (el resto es histórico).
  const EDITABLES = {
    Inv_Items: ['descripcion', 'tipo', 'planta', 'minimo', 'optimo', 'maximo', 'merma_pct', 'ubicacion', 'equivalencias_json'],
    Ordenes_Compra: ['proveedor', 'fecha_requerida', 'fecha_prometida', 'estado', 'enviada_en', 'enviada_por'],
  };
  const LISTAS = { items: 'Inv_Items', movimientos: 'Inv_Movimientos', conteos: 'Inv_Conteos', ordenesCompra: 'Ordenes_Compra', ordenesProduccion: 'Ordenes_Produccion' };

  const letra = (i) => {
    let s = '';
    for (let k = i + 1; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s;
    return s;
  };
  // Texto acotado; los números deben ser finitos. La escritura es RAW: nada se interpreta como fórmula.
  const celda = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : '';
    return String(v ?? '').slice(0, 5000);
  };

  function crearIo(sheets, TABLAS = A.TABLAS) {
    const ok = (t) => {
      if (!PERMITIDAS.includes(t) || !TABLAS[t]) throw new Error(`Tabla no permitida: ${t}`);
    };
    return {
      async leer(t) { ok(t); return (await sheets.leerTodo(t)).slice(1); },
      async anexar(t, filas) { ok(t); await sheets.asegurar(t, TABLAS[t]); await sheets.anexar(t, filas.map((f) => f.map(celda))); },
      async reemplazar(t, i, fila) {
        ok(t);
        const n = i + 2; // fila 1 = cabecera
        await sheets.escribir(`${t}!A${n}:${letra(TABLAS[t].length - 1)}${n}`, [fila.map(celda)]);
      },
    };
  }

  function limpiar(o) {
    const r = {};
    Object.entries(o || {}).forEach(([k, v]) => { r[k] = typeof v === 'string' ? v.trim().slice(0, 2000) : v; });
    return r;
  }

  /**
   * @param io        {leer, anexar, reemplazar} (crearIo(...) o AlmacenCore.ioMemoria(...))
   * @param usuario   correo de quien está conectado (responsable por defecto de cada movimiento)
   */
  function crearGestion(io, usuario) {
    const alm = A.crearAlmacen(io, usuario);
    const permitida = (t) => { if (!PERMITIDAS.includes(t)) throw new Error(`Tabla no permitida: ${t}`); return A.TABLAS[t]; };

    async function listar() {
      const out = {};
      await Promise.all(Object.entries(LISTAS).map(async ([k, t]) => { out[k] = await alm.listar(t); }));
      return out;
    }

    async function agregar(tabla, objs, opts = {}) {
      const cols = permitida(tabla);
      let lista = (Array.isArray(objs) ? objs : [objs]).map(limpiar);
      if (!lista.length) return [];
      if (lista.length > 500) throw new Error('Demasiados registros de una vez (máximo 500).');
      const ahora = new Date().toISOString();
      const hoy = ahora.slice(0, 10);
      if (cols[0] === 'id') {
        const existentes = (await alm.listar(tabla)).map((x) => x.id);
        lista = lista.map((o) => {
          if (o.id) return o;
          const id = C.siguienteId(PREFIJOS[tabla], existentes, o.fecha || hoy);
          existentes.push(id);
          return { ...o, id };
        });
      }
      if (tabla === 'Inv_Movimientos') {
        lista = lista.map((m) => ({ ...m, fecha: C.aFecha(m.fecha) || hoy, usuario: m.usuario || usuario || '', registrado_en: ahora }));
        lista.forEach((m) => {
          const err = INV.validarMovimiento(m, { aprobadoPor: opts.aprobadoPor });
          if (err.length) throw new Error(err.join(' '));
        });
      }
      if (tabla === 'Inv_Items') {
        const ex = await alm.listar(tabla);
        const vistos = new Set(ex.map((i) => C.norm(i.codigo)));
        lista = lista.map((i) => {
          const codigo = String(i.codigo || '').trim().toUpperCase();
          if (!codigo || !String(i.descripcion || '').trim()) throw new Error('Cada artículo necesita código y descripción.');
          if (vistos.has(C.norm(codigo))) throw new Error(`Ya existe un artículo con el código ${codigo}.`);
          vistos.add(C.norm(codigo));
          return { ...i, codigo };
        });
      }
      if (tabla === 'Inv_Conteos') {
        lista = lista.map((c) => ({ ...c, fecha: C.aFecha(c.fecha) || hoy, contado_por: c.contado_por || usuario || '' }));
        lista.forEach((c) => {
          if (!String(c.codigo || '').trim()) throw new Error('Falta el artículo del conteo.');
          if (!String(c.testigo || '').trim() || C.norm(c.testigo) === C.norm(c.contado_por)) throw new Error('El conteo necesita un testigo distinto de quien cuenta.');
        });
      }
      if (tabla === 'Ordenes_Compra' || tabla === 'Ordenes_Produccion') {
        lista = lista.map((o) => ({ ...o, fecha: C.aFecha(o.fecha) || hoy, creado_por: o.creado_por || usuario || '' }));
      }
      return alm.agregar(tabla, lista);
    }

    async function actualizar(tabla, id, cambios, version) {
      permitida(tabla);
      const campos = EDITABLES[tabla];
      if (!campos) throw new Error('Esta tabla no se edita desde aquí.');
      const limpio = {};
      Object.entries(limpiar(cambios)).forEach(([k, v]) => { if (campos.includes(k)) limpio[k] = v; });
      if (!Object.keys(limpio).length) throw new Error('No hay cambios que guardar.');
      if (tabla === 'Ordenes_Compra' && limpio.estado && !CY.ESTADOS_OC[limpio.estado]) throw new Error('Estado de la orden de compra inválido.');
      return alm.actualizar(tabla, id, limpio, version);
    }

    /** Aplica de una vez lo que propone una revisión de inventario: reservas, órdenes de producción y de compra. */
    async function aplicar({ movimientos = [], ordenesProduccion = [], ordenesCompra = [] } = {}) {
      const r = {};
      if (movimientos.length) r.movimientos = await agregar('Inv_Movimientos', movimientos);
      if (ordenesProduccion.length) r.ordenesProduccion = await agregar('Ordenes_Produccion', ordenesProduccion);
      if (ordenesCompra.length) r.ordenesCompra = await agregar('Ordenes_Compra', ordenesCompra);
      return r;
    }

    /** Llegada de mercancía: entrada de inventario (+ reserva para el pedido) y cierre/avance de la OC. */
    async function recibirOc(id, rec, version) {
      const { ordenesCompra, items } = await listar();
      const oc = ordenesCompra.find((o) => o.id === id);
      if (!oc) throw new Error(`No existe la orden ${id}.`);
      if (version != null && C.num(oc.version) !== C.num(version)) {
        const e = new Error(`Otra persona modificó ${id} mientras la editaba. Vuelva a abrirla.`);
        e.code = 'conflicto';
        throw e;
      }
      const pedidos = oc.pedido_ref ? [{ codigo_pedido: oc.pedido_ref, incluye_montaje: '' }] : [];
      const r = CY.recibirOC(oc, { ...rec, recibido_por: rec.recibido_por || usuario || '' }, { items, pedidos, fecha_hora: new Date().toISOString() });
      if (r.errores.length) throw new Error(r.errores.join(' '));
      await agregar('Inv_Movimientos', r.movimientos);
      await alm.actualizar('Ordenes_Compra', id, { recibido: r.oc.recibido, estado: r.oc.estado, fecha_recibida: r.oc.fecha_recibida, documento_recepcion: r.oc.documento_recepcion }, oc.version);
      return { oc: r.oc, avisos: r.avisos };
    }

    return { listar, agregar, actualizar, aplicar, recibirOc };
  }

  // =====================================================================================================
  // MÓDULOS COMPLETOS (pantallas de la socia: inventario, producción, instalación, calidad, mantenimiento,
  // ventas/CRM, marketing y post venta, compras, RRHH y normativa, IT, avisos).
  //
  // Sus pantallas trabajan sobre un estado en memoria `S` y casi nunca llaman a "guardar": cambian los
  // objetos y repintan. Por eso aquí la persistencia es por DIFERENCIAS: al cargar se guarda la fila cruda
  // de cada registro; al sincronizar se manda lo nuevo (se anexa) y lo cambiado (se reescribe SU fila solo
  // si nadie la tocó desde que se leyó: si cambió, se informa el conflicto y no se pisa).
  //
  // ESQUEMA: clave de S -> { tab, cols, clave, libro, omitir }
  //   libro   = solo se anexa (movimientos, conteos, registros…): una edición posterior se rechaza.
  //   omitir  = campos CONFIDENCIALES (solo Dirección) que nunca se escriben en este Sheet compartido:
  //             costos/valor del inventario, tarifas de nómina, impacto US$ de fallas de máquina.
  //   Toda pestaña lleva al final `extra_json`: cualquier campo que una pantalla añada y no esté en las
  //   columnas se guarda ahí (no se pierde nada aunque las pantallas evolucionen).
  // Lo que NO está en ESQUEMA vive solo en memoria (pedidos/ofertas/líneas vienen de nuestras hojas;
  // valuaciones, horas y nómina, finanzas, accesos y registro necesitan un Sheet aparte de Dirección).
  // =====================================================================================================
  const T = A.TABLAS;
  const ESQUEMA = {
    items: { tab: 'Inv_Items', cols: T.Inv_Items, clave: ['codigo'] },
    movimientos: { tab: 'Inv_Movimientos', cols: T.Inv_Movimientos, clave: ['id'], libro: true, omitir: ['costo_unitario_usd'] },
    conteos: { tab: 'Inv_Conteos', cols: T.Inv_Conteos, clave: ['id'], libro: true },
    etiquetas: { tab: 'Inv_Etiquetas', cols: T.Inv_Etiquetas, clave: ['id'] },
    ordenesCompra: { tab: 'Ordenes_Compra', cols: T.Ordenes_Compra, clave: ['id'] },
    ordenesProduccion: { tab: 'Ordenes_Produccion', cols: T.Ordenes_Produccion, clave: ['id'] },
    registros: { tab: 'Prod_Registros', cols: T.Prod_Registros, clave: ['id'], libro: true },
    capacidad: { tab: 'Prod_Capacidad', cols: T.Prod_Capacidad, clave: ['fecha', 'linea'] },
    obras: { tab: 'Obras', cols: T.Obras, clave: ['id'] },
    partesObra: { tab: 'Obras_Partes', cols: ['id', 'obra_id', 'fecha', 'personas', 'horas', 'm2_dia', 'avance', 'incidencias', 'material_faltante', 'origen', 'registrado_por'], clave: ['id'] },
    obrasSeguridad: { tab: 'Obras_Seguridad', cols: ['id', 'obra_id', 'fecha', 'hubo', 'estado'], clave: ['id'] },
    entregas: { tab: 'Entregas', cols: ['pedido_ref', 'cliente', 'comercial', 'fecha_entrega', 'contacto'], clave: ['pedido_ref'] },
    incidencias: { tab: 'Calidad_Incidencias', cols: T.Calidad_Incidencias, clave: ['id'] },
    equipos: { tab: 'Mant_Equipos', cols: T.Mant_Equipos, clave: ['codigo'] },
    ordenesMant: { tab: 'Mant_Ordenes', cols: T.Mant_Ordenes, clave: ['id'], omitir: ['impacto_usd'] },
    encuestas: { tab: 'Postventa_Encuestas', cols: T.Postventa_Encuestas, clave: ['id'] },
    seguimientos: { tab: 'Postventa_Seguimientos', cols: T.Postventa_Seguimientos, clave: ['id'] },
    recordatoriosPV: { tab: 'Postventa_Recordatorios', cols: ['id', 'fecha', 'cliente', 'pedido_ref', 'motivo', 'responsable', 'estado'], clave: ['id'] },
    leads: { tab: 'Mkt_Leads', cols: T.Mkt_Leads, clave: ['id'] },
    metricas: { tab: 'Mkt_Metricas', cols: T.Mkt_Metricas, clave: ['semana', 'mes', 'canal', 'cuenta'] },
    actividades: { tab: 'Mkt_Actividades', cols: T.Mkt_Actividades, clave: ['id'] },
    clientes: { tab: 'Clientes', cols: T.Clientes, clave: ['id'] },
    contactos: { tab: 'Contactos', cols: T.Contactos, clave: ['id'], libro: true },
    ofertasCierre: { tab: 'Ofertas_Cierre', cols: ['id', 'motivo', 'competidor', 'tipo_proyecto', 'estado_ve', 'categoria', 'fecha_cierre'], clave: ['id'] },
    proveedores: { tab: 'Proveedores', cols: T.Proveedores, clave: ['id'] },
    planos: { tab: 'Planos', cols: T.Planos, clave: ['id'] },
    kpiSemanales: { tab: 'Kpi_Semanales', cols: T.Kpi_Semanales, clave: ['semana', 'area', 'kpi'], libro: true },
    avisos: { tab: 'Avisos', cols: T.Avisos, clave: ['id'] },
    personal: { tab: 'RRHH_Personal', cols: ['id', 'nombre', 'rol', 'funcion', 'area', 'fecha_ingreso', 'horario'], clave: ['id'], omitir: ['tarifa_hora_usd'] },
    asignaciones: { tab: 'RRHH_Asignaciones', cols: ['id', 'obra_id', 'persona_id', 'rol', 'desde', 'hasta'], clave: ['id'] },
    recordatoriosHechos: { tab: 'Recordatorios_Hechos', cols: ['recordatorio_id', 'fecha', 'responsable', 'nota', 'evidencia'], clave: ['recordatorio_id', 'fecha'], libro: true },
    recordatoriosExtra: { tab: 'Recordatorios', cols: ['id', 'titulo', 'grupo', 'area', 'cada', 'desde', 'texto', 'manual', 'activo'], clave: ['id'] },
    solicitudesUsuario: { tab: 'Usuarios_Altas', cols: ['id', 'fecha', 'nombre', 'correo', 'perfil', 'estado', 'solicitado_por'], clave: ['id'] },
    estaciones: { tab: 'IT_Estaciones', cols: T.IT_Estaciones, clave: ['equipo', 'fecha'] },
    // Ajustes de los módulos (rendimiento por hora de cada línea, conexiones de marketing…): clave → JSON.
    ajustes: { tab: 'Gestion_Ajustes', cols: ['clave', 'valor_json', 'actualizado_por', 'actualizado_en'], clave: ['clave'] },
  };
  Object.values(ESQUEMA).forEach((e) => { if (!e.cols.includes('extra_json')) e.cols = [...e.cols, 'extra_json']; });
  const ESQUEMA_POR_TAB = Object.fromEntries(Object.entries(ESQUEMA).map(([k, e]) => [e.tab, { ...e, s: k }]));

  const claveDe = (e, o) => e.clave.map((c) => String(o?.[c] ?? '').trim()).join('|');
  // Fila cruda comparable: todo a texto, sin espacios finales ni celdas vacías al final.
  const firma = (fila) => {
    const a = (fila || []).map((v) => String(v ?? '').trim());
    while (a.length && a[a.length - 1] === '') a.pop();
    return JSON.stringify(a);
  };

  /** Fila de Sheets (con su cabecera) -> objeto. *_json se parsea; extra_json se mezcla en el objeto. */
  function deFilaModulo(fila, cab) {
    const o = {};
    let extra = null;
    cab.forEach((c, i) => {
      if (!c) return;
      let v = fila[i] ?? '';
      if (c === 'extra_json') { try { extra = v ? JSON.parse(v) : null; } catch { extra = null; } return; }
      if (c.endsWith('_json')) { try { v = v === '' ? null : typeof v === 'string' ? JSON.parse(v) : v; } catch { /* texto suelto: se deja tal cual */ } }
      o[c] = v;
    });
    if (extra && typeof extra === 'object' && !Array.isArray(extra)) Object.entries(extra).forEach(([k, v]) => { if (!(k in o)) o[k] = v; });
    return o;
  }

  /** Objeto -> fila en el orden de `cab`. Campos internos (_x), funciones y confidenciales no se escriben. */
  function aFilaModulo(obj, cab, e) {
    const omitir = new Set(e.omitir || []);
    const enCab = new Set(cab);
    return cab.map((c) => {
      if (c === 'extra_json') {
        const extra = {};
        Object.entries(obj || {}).forEach(([k, v]) => {
          if (enCab.has(k) || k.startsWith('_') || omitir.has(k) || typeof v === 'function' || v === undefined) return;
          extra[k] = v;
        });
        return Object.keys(extra).length ? celda(JSON.stringify(extra)) : '';
      }
      if (omitir.has(c)) return '';
      const v = obj?.[c];
      if (v == null) return '';
      if (typeof v === 'object') return celda(JSON.stringify(v));
      if (typeof v === 'boolean') return v ? 'Sí' : 'No';
      return celda(v);
    });
  }

  // io en memoria con la misma interfaz que Sheets (modo demo y pruebas): { tab: [[cabecera], ...filas] }.
  function sheetsMemoria(store = {}) {
    const parse = (rango) => { const m = /^(.+)!A(\d+):[A-Z]+(\d+)$/.exec(rango); return m ? { tab: m[1], fila: Number(m[2]) } : null; };
    return {
      store,
      titulos: async () => Object.keys(store),
      leerVarias: async (tabs) => Object.fromEntries(tabs.map((t) => [t, JSON.parse(JSON.stringify(store[t] || []))])),
      asegurar: async (t, cab) => { if (!store[t]) store[t] = [cab.slice()]; },
      anexar: async (t, filas) => {
        const st = (store[t] = store[t] || []);
        const desde = st.length + 1;
        st.push(...filas.map((f) => f.slice()));
        return `${t}!A${desde}:${letra(Math.max(0, (st[0] || []).length - 1))}${st.length}`;
      },
      escribirVarios: async (datos) => {
        datos.forEach(({ range, values }) => {
          const p = parse(range);
          if (!p) throw new Error('Rango inválido: ' + range);
          values.forEach((f, k) => { store[p.tab][p.fila - 1 + k] = f.slice(); });
        });
      },
    };
  }

  /**
   * @param sheets { titulos(), leerVarias(tabs), asegurar(tab, cab), anexar(tab, filas), escribirVarios([{range, values}]) }
   */
  function crearModulos(sheets) {
    async function leer(tabs) {
      const existen = new Set(await sheets.titulos());
      const pedir = tabs.filter((t) => existen.has(t));
      const raw = pedir.length ? await sheets.leerVarias(pedir) : {};
      return Object.fromEntries(tabs.map((t) => [t, raw[t] || []]));
    }

    /** Todas las pestañas del ESQUEMA: { tab: { cab, filas } } (las que no existen, vacías). */
    async function cargar() {
      const raw = await leer(Object.values(ESQUEMA).map((e) => e.tab));
      const out = {};
      Object.entries(raw).forEach(([t, filas]) => {
        out[t] = { cab: (filas[0] || []).map((c) => String(c ?? '').trim()), filas: filas.slice(1) };
      });
      return out;
    }

    /**
     * lote: [{ tab, nuevos: [obj], editados: [{ fila, antes, obj }] }]   (fila = índice 0 en los datos, sin cabecera)
     * Devuelve { anexados, editados, conflictos: [{tab, clave, motivo}], filas: {tab: [{clave, fila}]}, cabs: {tab: cabecera} }.
     */
    async function sincronizar(lote) {
      if (!Array.isArray(lote)) throw new Error('Lote inválido.');
      const res = { anexados: 0, editados: 0, conflictos: [], filas: {}, cabs: {} };
      const tabs = [...new Set(lote.map((x) => x && x.tab))];
      tabs.forEach((t) => { if (!ESQUEMA_POR_TAB[t]) throw new Error(`Tabla no permitida: ${t}`); });
      const actual = await leer(tabs);
      const escrituras = [];
      for (const t of tabs) {
        const e = ESQUEMA_POR_TAB[t];
        const items = lote.filter((x) => x.tab === t);
        const nuevos = items.flatMap((x) => x.nuevos || []);
        const editados = items.flatMap((x) => x.editados || []);
        if (nuevos.length + editados.length > 2000) throw new Error('Demasiados cambios de una vez.');
        let cab = (actual[t][0] || []).map((c) => String(c ?? '').trim());
        const filas = actual[t].slice(1);
        if (!cab.length) {
          await sheets.asegurar(t, e.cols);
          cab = e.cols.slice();
        } else if (e.cols.some((c) => !cab.includes(c))) {
          // Pestaña creada antes con menos columnas: se completan al final (las filas viejas quedan igual).
          cab = [...cab, ...e.cols.filter((c) => !cab.includes(c))];
          escrituras.push({ range: `${t}!A1:${letra(cab.length - 1)}1`, values: [cab] });
        }
        const ultima = letra(cab.length - 1);
        for (const ed of editados) {
          const k = claveDe(e, ed.obj);
          if (e.libro) { res.conflictos.push({ tab: t, clave: k, motivo: 'Este registro es un libro: no se edita, se anota uno nuevo.' }); continue; }
          const i = Number(ed.fila);
          if (!Number.isInteger(i) || i < 0 || i >= filas.length || firma(filas[i]) !== firma(ed.antes)) {
            res.conflictos.push({ tab: t, clave: k, motivo: 'Otra persona lo cambió mientras lo editaba.' });
            continue;
          }
          escrituras.push({ range: `${t}!A${i + 2}:${ultima}${i + 2}`, values: [aFilaModulo(ed.obj, cab, e)] });
          res.editados++;
        }
        const existentes = new Set(filas.map((f) => claveDe(e, deFilaModulo(f, cab))));
        const anexar = [];
        for (const o of nuevos) {
          const k = claveDe(e, o);
          if (!k.replace(/\|/g, '')) { res.conflictos.push({ tab: t, clave: '', motivo: 'Registro sin identificador.' }); continue; }
          if (existentes.has(k)) { res.conflictos.push({ tab: t, clave: k, motivo: 'Ya existe un registro con ese identificador (lo creó otra persona a la vez).' }); continue; }
          existentes.add(k);
          anexar.push({ clave: k, fila: aFilaModulo(o, cab, e) });
        }
        res.cabs[t] = cab;
        if (anexar.length) {
          // La API devuelve el rango escrito ("Tab!A12:K14"): así se sabe en qué fila quedó cada registro
          // nuevo y se puede editar después sin volver a leer todo. Si no lo da, la app recarga.
          const rango = await sheets.anexar(t, anexar.map((x) => x.fila));
          const m = /!A(\d+)/.exec(String(rango || ''));
          res.filas[t] = anexar.map((x, k) => ({ clave: x.clave, fila: m ? Number(m[1]) - 2 + k : null }));
          res.anexados += anexar.length;
        }
      }
      if (escrituras.length) await sheets.escribirVarios(escrituras);
      return res;
    }

    return { cargar, sincronizar };
  }

  // Modo demo: una "hoja" en memoria con los datos de ejemplo (data/demo/modulos.json). Lo que no va al
  // Sheet compartido (pedidos/ofertas de ejemplo de la socia, valuación, horas, nómina…) va en `memoria`.
  const AJUSTES_CLAVES = ['configProduccion', 'conexionesMkt', 'sitiosMkt', 'seguridad', 'estacionesEsperadas'];
  function demoModulos(d) {
    const store = {};
    Object.entries(ESQUEMA).forEach(([k, e]) => {
      const lista = k === 'ajustes'
        ? AJUSTES_CLAVES.filter((c) => d[c] != null).map((c) => ({ clave: c, valor_json: d[c] }))
        : d[k] || [];
      if (lista.length) store[e.tab] = [e.cols.slice(), ...lista.map((o) => aFilaModulo(o, e.cols, e))];
    });
    const memoria = {};
    ['pedidos', 'lineas', 'ofertas', 'usuarios', 'valuacion', 'horas', 'cobros', 'rrhhConfig', 'correos', 'HOY'].forEach((c) => { if (d[c] != null) memoria[c] = d[c]; });
    return { sheets: sheetsMemoria(store), memoria };
  }

  return { PERMITIDAS, EDITABLES, LISTAS, crearIo, crearGestion, letra, ESQUEMA, AJUSTES_CLAVES, demoModulos, ESQUEMA_POR_TAB, claveDe, firma, deFilaModulo, aFilaModulo, sheetsMemoria, crearModulos };
});
