'use strict';
// Almacén de datos de los módulos nuevos. La lógica no sabe dónde viven los datos: recibe un objeto
// `io` con tres funciones. Hoy se conecta a Google Sheets (una pestaña por tabla, igual que
// Pedidos_Lineas y Partes_Produccion); mañana puede ser otra base de datos sin tocar los núcleos.
//
//   io.leer(tabla)               -> Promise<Array<Array>>   filas SIN cabecera
//   io.anexar(tabla, filas)      -> Promise<void>           agrega al final (crea la pestaña si falta)
//   io.reemplazar(tabla, i, fila)-> Promise<void>           sustituye la fila i (0 = primera de datos)
//
// Regla de diseño: los movimientos de inventario son un LIBRO (solo se anexan, nunca se editan), así dos
// personas pueden reservar a la vez sin pisarse. Las demás tablas (órdenes, obras, incidencias…) se
// editan por id, comprobando `version` para no sobrescribir el cambio de otro.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.AlmacenCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TABLAS = {
    Inv_Items: ['codigo', 'descripcion', 'unidad', 'tipo', 'planta', 'minimo', 'optimo', 'maximo', 'merma_pct', 'ubicacion', 'equivalencias_json', 'version'],
    Inv_Movimientos: ['id', 'fecha', 'codigo', 'tipo', 'cantidad', 'pedido_ref', 'documento', 'usuario', 'testigo', 'costo_unitario_usd', 'oc_ref', 'bulto', 'nota', 'registrado_en'],
    Ordenes_Compra: ['id', 'fecha', 'codigo', 'descripcion', 'cantidad', 'unidad', 'pedido_ref', 'proveedor', 'fecha_requerida', 'fecha_prometida', 'enviada_en', 'enviada_por', 'recibido', 'documento_recepcion', 'fecha_recibida', 'estado', 'creado_por', 'version'],
    Ordenes_Produccion: ['id', 'fecha', 'linea', 'pedido_ref', 'cliente', 'obra', 'producto', 'tipo_panel', 'largo_m', 'ancho_m', 'espesor_mm', 'cantidad_laminas', 'molde', 'metros', 'fecha_objetivo', 'prioridad', 'fecha_estimada', 'fecha_real', 'estado', 'materiales_ok', 'cantidad_terminada', 'terminada_por', 'creado_por', 'nota', 'version'],
    Prod_Registros: ['id', 'fecha', 'linea', 'op_id', 'horas', 'cantidad_laminas', 'metros', 'operador', 'nota', 'registrado_en'],
    Prod_Capacidad: ['fecha', 'linea', 'horas', 'motivo', 'usuario'],
    Obras: ['id', 'pedido_ref', 'cliente', 'obra', 'direccion', 'cuadrilla', 'supervisor', 'comercial', 'fecha_entrega_material', 'fecha_inicio', 'dias_estimados', 'fecha_requerida', 'fecha_fin', 'riesgos_json', 'calidad_json', 'estado', 'valuacion_id', 'version'],
    Valuaciones: ['id', 'obra_id', 'pedido_ref', 'numero', 'fecha', 'periodo_desde', 'periodo_hasta', 'partidas_json', 'anticipo_pct', 'agente_retencion', 'subtotal', 'amortizacion', 'base', 'iva', 'retencion_iva', 'total', 'estado', 'revision_json', 'enviada_en', 'version'],
    Calidad_Incidencias: ['id', 'fecha', 'tipo', 'pedido_ref', 'op_id', 'obra_id', 'cliente', 'obra', 'producto', 'planta', 'proveedor', 'cuadrilla', 'equipo', 'causa', 'descripcion', 'severidad', 'impacto_usd', 'causa_raiz', 'accion_inmediata', 'accion_correctiva', 'responsable', 'fecha_compromiso', 'estado', 'eficacia', 'cerrada_en', 'creado_por', 'version'],
    Inv_Conteos: ['id', 'fecha', 'codigo', 'cantidad_contada', 'cantidad_sistema', 'diferencia', 'contado_por', 'testigo', 'nota'],
    Mant_Equipos: ['codigo', 'nombre', 'planta', 'linea', 'operacion', 'criticidad', 'fecha_alta', 'equipo_padre', 'notas', 'version'],
    Avisos: ['id', 'fecha_hora', 'area', 'tipo', 'titulo', 'texto', 'ref', 'origen', 'leido_por_json', 'estado', 'correo'],
    Inv_Etiquetas: ['id', 'codigo', 'bulto', 'cantidad', 'fecha', 'creada_por', 'estado'],
    Planos: ['id', 'fecha', 'cliente', 'pedido_ref', 'oferta_ref', 'tipo_edificio', 'archivos_json', 'parametros_json', 'estado', 'responsable', 'nota', 'version'],
    Config: ['clave', 'valor', 'actualizado_por', 'actualizado_en'],
    Mant_Ordenes: ['id', 'equipo', 'tipo', 'fecha_programada', 'fecha_realizada', 'tecnico', 'horas_parada', 'motivo', 'naturaleza', 'hallazgos', 'impacto_usd', 'siguiente_paso', 'incidencia_ref', 'estado', 'version'],
    Postventa_Encuestas: ['id', 'pedido_ref', 'cliente', 'fecha_envio', 'fecha_respuesta', 'nps', 'resena_google', 'comentario'],
    Postventa_Seguimientos: ['id', 'tipo', 'pedido_ref', 'incidencia_ref', 'cliente', 'comercial', 'fecha_debida', 'fecha_hecha', 'resultado', 'version'],
    Mkt_Leads: ['id', 'fecha', 'canal', 'empresa', 'nombre', 'telefono', 'correo', 'ciudad', 'estado_ve', 'tipologia', 'tipo_proyecto', 'interes', 'briefing_json', 'comercial', 'calificacion', 'oferta_ref', 'pedido_ref', 'creado_por', 'version'],
    Mkt_Metricas: ['semana', 'mes', 'canal', 'cuenta', 'seguidores', 'alcance', 'interacciones', 'publicaciones', 'sesiones_web', 'inversion_ads_usd', 'clics_ads', 'posicion_seo', 'nota'],
    Mkt_Actividades: ['id', 'fecha', 'tipo', 'tema', 'lugar', 'publico', 'asistentes', 'leads', 'nota'],
    Clientes: ['id', 'nombre', 'rif', 'tipologia', 'categoria_abc', 'clave', 'recomendado_por', 'contacto', 'telefono', 'correo', 'correos_json', 'ciudad', 'estado_ve', 'comercial', 'alta', 'nota', 'version'],
    Ofertas: ['id', 'fecha', 'cliente_id', 'cliente', 'comercial', 'monto_usd', 'costo_usd', 'margen_pct', 'tipo_proyecto', 'estado_ve', 'ciudad', 'lineas_json', 'estado', 'motivo', 'competidor', 'pedido_ref', 'lead_id', 'fecha_cierre', 'version'],
    Contactos: ['id', 'fecha', 'cliente_id', 'canal', 'comercial', 'resumen', 'origen'],
    Proveedores: ['id', 'nombre', 'rif', 'productos_json', 'contacto', 'telefono', 'correo', 'ciudad', 'condiciones_pago', 'plazo_entrega_dias', 'calificacion', 'nota', 'version'],
    Kpi_Semanales: ['semana', 'cerrado_en', 'area', 'kpi', 'valor', 'cerrado_por'],
    Usuarios: ['id', 'nombre', 'correo', 'perfil', 'areas_json', 'kpis_json', 'activo', 'version'],
    Registro_Auditoria: ['n', 'fecha_hora', 'usuario', 'accion', 'area', 'tabla', 'ref', 'detalle', 'equipo', 'huella_prev', 'huella'],
    IT_Estaciones: ['equipo', 'usuario', 'fecha', 'antivirus', 'firmas_dias', 'actualizaciones_pendientes', 'disco_libre_pct', 'ultimo_reinicio', 'software_nuevo_json', 'usb_json'],
  };

  function crearAlmacen(io, usuario) {
    async function listar(tabla) {
      const cols = TABLAS[tabla];
      if (!cols) throw new Error(`Tabla desconocida: ${tabla}`);
      const filas = await io.leer(tabla);
      return filas.filter((f) => f && f.some((c) => c !== '' && c != null)).map((f) => C.deFila(f, cols));
    }
    async function agregar(tabla, objs) {
      const cols = TABLAS[tabla];
      const lista = Array.isArray(objs) ? objs : [objs];
      if (!lista.length) return [];
      const conVersion = lista.map((o) => (cols.includes('version') ? { ...o, version: 1 } : o));
      await io.anexar(tabla, conVersion.map((o) => C.aFila(o, cols)));
      return conVersion;
    }
    // Edita por id comprobando la versión leída: si otra persona guardó antes, avisa en vez de pisar.
    async function actualizar(tabla, id, cambios, versionLeida) {
      const cols = TABLAS[tabla];
      const clave = cols[0];
      const filas = await io.leer(tabla);
      const i = filas.findIndex((f) => String(f[0]) === String(id));
      if (i < 0) throw new Error(`No existe ${id} en ${tabla}.`);
      const actual = C.deFila(filas[i], cols);
      if (versionLeida != null && C.num(actual.version) !== C.num(versionLeida)) {
        const e = new Error(`Otra persona modificó ${id} mientras lo editaba. Vuelva a abrirlo para ver los cambios.`);
        e.code = 'conflicto';
        throw e;
      }
      const nuevo = { ...actual, ...cambios, [clave]: actual[clave] };
      if (cols.includes('version')) nuevo.version = C.num(actual.version) + 1;
      await io.reemplazar(tabla, i, C.aFila(nuevo, cols));
      return nuevo;
    }
    return { listar, agregar, actualizar, usuario: usuario || '' };
  }

  // io en memoria: modo demo y pruebas.
  function ioMemoria(inicial = {}) {
    const datos = JSON.parse(JSON.stringify(inicial));
    return {
      datos,
      async leer(t) { return (datos[t] || []).map((f) => f.slice()); },
      async anexar(t, filas) { (datos[t] = datos[t] || []).push(...filas.map((f) => f.slice())); },
      async reemplazar(t, i, fila) { datos[t][i] = fila.slice(); },
    };
  }

  return { TABLAS, crearAlmacen, ioMemoria };
});
