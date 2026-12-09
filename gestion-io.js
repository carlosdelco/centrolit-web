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

  return { PERMITIDAS, EDITABLES, LISTAS, crearIo, crearGestion, letra };
});
