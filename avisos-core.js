'use strict';
// Avisos (notificaciones) del sistema. Cada aviso va a un ÁREA; lo ven en pantalla todas las personas que
// tienen esa área en sus permisos, y cada una filtra los suyos por área. Además se prepara un correo interno.
// Regla de seguridad: el correo solo sale a direcciones de la empresa y solo si Dirección activó los avisos
// por correo. El sistema nunca escribe a clientes ni a proveedores por su cuenta.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.AvisosCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const AREAS_AVISO = {
    proveedores: 'Compras', inventario: 'Inventarios', produccion: 'Producción', ventas: 'Ventas',
    instalacion: 'Obras', postventa: 'Post venta', mantenimiento: 'Mantenimiento', calidad: 'Calidad', direccion: 'Dirección', rrhh: 'RRHH y normativa', marketing: 'Marketing', it: 'IT',
  };
  const TIPOS = {
    stock_minimo: 'Stock cerca o bajo el mínimo', oc_creada: 'Orden de compra por enviar', oc_atrasada: 'Orden de compra atrasada',
    material_disponible: 'Material disponible', produccion_pendiente: 'Fabricar para un pedido', produccion_terminada: 'Producción terminada',
    entregado: 'Pedido entregado', material_en_obra: 'Material en obra', obra_terminada: 'Obra terminada',
    valuacion_revisar: 'Valuación por revisar', alerta_direccion: 'Alerta para Dirección',
    alta_usuario: 'Crear usuario del sistema', accesos_usuario: 'Elegir accesos de un usuario nuevo',
  };

  function crear({ area, tipo, titulo, texto = '', ref = '', fecha_hora, origen = 'sistema' }) {
    if (!AREAS_AVISO[area]) throw new Error(`Área de aviso desconocida: ${area}`);
    return { id: '', fecha_hora: fecha_hora || new Date().toISOString(), area, tipo, titulo, texto, ref, origen, leido_por_json: [], estado: 'abierto', correo: 'pendiente' };
  }
  // No repetir el mismo aviso (mismo tipo, misma referencia y área) mientras siga abierto.
  function nuevos(existentes, candidatos) {
    const abiertos = new Set((existentes || []).filter((a) => a.estado !== 'resuelto').map((a) => `${a.tipo}|${a.ref}|${a.area}`));
    return candidatos.filter((a) => { const k = `${a.tipo}|${a.ref}|${a.area}`; if (abiertos.has(k)) return false; abiertos.add(k); return true; });
  }
  // permisos: función (usuario, area) => boolean (AccesoCore.puede).
  function paraUsuario(avisos, usuario, puede, { area = '' } = {}) {
    return (avisos || []).filter((a) => puede(usuario, a.area === 'proveedores' ? 'proveedores' : a.area) && (!area || a.area === area))
      .sort((a, b) => String(b.fecha_hora).localeCompare(String(a.fecha_hora)));
  }
  const leido = (a, usuarioId) => (a.leido_por_json || []).includes(usuarioId);
  const marcarLeido = (a, usuarioId) => (leido(a, usuarioId) ? a : { ...a, leido_por_json: [...(a.leido_por_json || []), usuarioId] });

  /**
   * Correos internos a enviar. Lo ejecuta un disparador de Apps Script cada 15 minutos.
   * @returns {{envios: {aviso_id, para: string[], asunto, cuerpo}[], omitidos: string[]}}
   */
  function correosPendientes(avisos, usuarios, puede, { activado = false, dominio = '' } = {}) {
    const envios = [], omitidos = [];
    if (!activado) return { envios, omitidos: ['Avisos por correo desactivados por Dirección.'] };
    const interno = (c) => !!c && (!dominio || C.norm(c).endsWith('@' + C.norm(dominio)));
    (avisos || []).filter((a) => a.correo === 'pendiente').forEach((a) => {
      const para = (usuarios || []).filter((u) => u.activo !== 'No' && u.correo && puede(u, a.area) && !['alberto', 'violeta'].includes(u.id)).map((u) => u.correo);
      const ok = para.filter(interno);
      para.filter((c) => !interno(c)).forEach((c) => omitidos.push(`${c}: no es una dirección de la empresa`));
      if (ok.length) envios.push({ aviso_id: a.id, para: ok, asunto: `[Centrolit Gestión · ${AREAS_AVISO[a.area]}] ${a.titulo}`, cuerpo: `${a.texto}\n\nReferencia: ${a.ref || '—'}\nVer en el sistema: pestaña Avisos.\n\nMensaje automático interno. No responder.` });
    });
    return { envios, omitidos };
  }

  function resumen(avisos, usuario, puede) {
    const mios = paraUsuario(avisos, usuario, puede).filter((a) => a.estado !== 'resuelto');
    return { total: mios.length, sinLeer: mios.filter((a) => !leido(a, usuario.id)).length, porArea: C.contarPor(mios, (a) => AREAS_AVISO[a.area]) };
  }

  // Confidenciales: los que van a Dirección o tocan datos reservados (valuaciones, control, exportaciones).
  const TIPOS_CONFIDENCIALES = ['alerta_direccion', 'valuacion_revisar'];
  const esConfidencial = (a) => a.confidencial === true || a.area === 'direccion' || TIPOS_CONFIDENCIALES.includes(a.tipo);
  /** Personas a las que va un aviso: quienes tienen su área. */
  const destinatarios = (a, usuarios, puede) => (usuarios || []).filter((u) => u.activo !== 'No' && puede(u, a.area));
  /**
   * Tabla general de notificaciones. Dirección ve todas; el resto, todas las no confidenciales.
   * filtros: { persona (id), area, estado ('abierto'|'resuelto'|''), texto }
   */
  function tablaGeneral(avisos, { esDireccion = false, usuarios = [], puede, filtros = {} } = {}) {
    const t = C.norm(filtros.texto);
    return (avisos || [])
      .filter((a) => esDireccion || !esConfidencial(a))
      .map((a) => ({ ...a, confidencial: esConfidencial(a), para: destinatarios(a, usuarios, puede) }))
      .filter((a) => !filtros.persona || a.para.some((u) => u.id === filtros.persona))
      .filter((a) => !filtros.area || a.area === filtros.area)
      .filter((a) => !filtros.estado || (filtros.estado === 'resuelto' ? a.estado === 'resuelto' : a.estado !== 'resuelto'))
      .filter((a) => !t || C.norm(`${a.titulo} ${a.texto} ${a.ref}`).includes(t))
      .sort((x, y) => String(y.fecha_hora).localeCompare(String(x.fecha_hora)));
  }

  return { esConfidencial, destinatarios, tablaGeneral, AREAS_AVISO, TIPOS, crear, nuevos, paraUsuario, leido, marcarLeido, correosPendientes, resumen };
});
