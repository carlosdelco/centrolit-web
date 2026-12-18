'use strict';
// Recordatorios periódicos: el sistema NO vigila sensores; avisa cuándo toca revisar algo y deja constancia
// de quién lo hizo. Tres grupos: seguridad industrial, normativa (leyes y certificaciones) y formación.
// Las referencias legales son sugerencias de revisión: confirmar siempre con el asesor legal o de SSL.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'), require('./avisos-core'));
  else root.RecordatoriosCore = factory(root.Comun, root.AvisosCore);
})(typeof self !== 'undefined' ? self : this, function (C, AV) {
  const GRUPOS = { seguridad: 'Seguridad industrial', normativa: 'Normativa y certificaciones', formacion: 'Formación del equipo' };
  // area = quién recibe el aviso.  cada = días entre revisiones.
  const RECORDATORIOS = [
    { id: 'seg-almacenes', grupo: 'seguridad', area: 'rrhh', cada: 30, titulo: 'Revisión de almacenes', texto: 'Estibas y alturas de apilado, pasillos libres, señalización, salidas de emergencia y extintores (presión y vencimiento).' },
    { id: 'seg-fugas', grupo: 'seguridad', area: 'rrhh', cada: 15, titulo: 'Revisión de fugas', texto: 'Agua, aire comprimido, gas, aceite hidráulico de las máquinas y químicos (poliol, isocianato, pinturas).' },
    { id: 'seg-plantas', grupo: 'seguridad', area: 'mantenimiento', cada: 7, titulo: 'Plantas eléctricas', texto: 'Arranque de prueba, nivel de combustible y aceite, batería y transferencia. Anotar horas de uso.' },
    { id: 'seg-plagas', grupo: 'seguridad', area: 'rrhh', cada: 90, titulo: 'Control de plagas', texto: 'Fumigación de almacenes, oficinas y comedor. Guardar el certificado del servicio.' },
    { id: 'seg-goteras', grupo: 'seguridad', area: 'rrhh', cada: 30, titulo: 'Goteras y techos propios', texto: 'Revisar techos de plantas y almacenes, sobre todo antes y durante las lluvias: el material almacenado no debe mojarse.' },
    { id: 'seg-limpieza-alm', grupo: 'seguridad', area: 'inventario', cada: 7, titulo: 'Limpieza de almacenes', texto: 'Orden y limpieza de almacenes y patios; retirar desperdicios y retazos.' },
    { id: 'seg-limpieza-est', grupo: 'seguridad', area: 'rrhh', cada: 7, titulo: 'Limpieza de estaciones de trabajo', texto: 'Puestos de máquina y de oficina limpios y ordenados al cierre de la semana.' },
    { id: 'seg-epp', grupo: 'seguridad', area: 'rrhh', cada: 30, titulo: 'Equipos de protección personal', texto: 'Cascos, guantes, lentes, botas, arneses y líneas de vida de las cuadrillas: estado y reposición.' },
    { id: 'seg-botiquin', grupo: 'seguridad', area: 'rrhh', cada: 30, titulo: 'Botiquines y extintores', texto: 'Botiquín completo en cada planta y vehículo; extintores cargados y vigentes.' },
    { id: 'nor-lopcymat', grupo: 'normativa', area: 'direccion', cada: 90, titulo: 'Seguridad y salud laboral (LOPCYMAT)', texto: 'Revisar el Programa de Seguridad y Salud en el Trabajo, el Comité y los delegados de prevención, y el registro de accidentes ante INPSASEL. Confirmar vigencia con el asesor de SSL.' },
    { id: 'nor-lottt', grupo: 'normativa', area: 'rrhh', cada: 30, titulo: 'Cumplimiento laboral (LOTTT)', texto: 'Jornadas y horas extra dentro de los límites, vacaciones, utilidades y prestaciones al día. Confirmar con el asesor laboral.' },
    { id: 'nor-aportes', grupo: 'normativa', area: 'rrhh', cada: 30, titulo: 'Aportes de seguridad social', texto: 'IVSS, vivienda (FAOV/BANAVIH) e INCES declarados y pagados en el mes.' },
    { id: 'nor-iso', grupo: 'normativa', area: 'calidad', cada: 182, titulo: 'Certificación de calidad (ISO 9001)', texto: 'Auditoría interna, revisión por la dirección y evidencias de incidencias cerradas. Ver opciones de certificación (por ejemplo, FONDONORMA o un certificador internacional).' },
    { id: 'nor-producto', grupo: 'normativa', area: 'calidad', cada: 365, titulo: 'Normas de producto (COVENIN / NORVEN)', texto: 'Revisar qué normas técnicas aplican a láminas, paneles y anime y si conviene certificarlas.' },
    { id: 'nor-permisos', grupo: 'normativa', area: 'direccion', cada: 365, titulo: 'Permisos de funcionamiento', texto: 'Bomberos, permisos municipales y ambientales (desechos) de cada planta vigentes.' },
    { id: 'for-seguridad', grupo: 'formacion', area: 'rrhh', cada: 90, titulo: 'Formación en seguridad industrial', texto: 'Trabajo en altura, uso de EPP, manejo de cargas y de químicos, respuesta a emergencias.' },
    { id: 'for-recursos', grupo: 'formacion', area: 'rrhh', cada: 182, titulo: 'Uso óptimo de recursos', texto: 'Electricidad (horas con servicio), merma de material, combustible y tiempos de máquina.' },
    { id: 'for-equipos', grupo: 'formacion', area: 'mantenimiento', cada: 182, titulo: 'Cuidado de máquinas y moldes', texto: 'Operación correcta, limpieza entre ciclos, qué revisar antes de arrancar y cuándo avisar.' },
    { id: 'for-inventarios', grupo: 'formacion', area: 'inventario', cada: 182, titulo: 'Inventarios y etiquetas QR', texto: 'Entradas y salidas con documento y testigo, conteos, etiquetado y almacenamiento.' },
    { id: 'for-estaciones', grupo: 'formacion', area: 'rrhh', cada: 182, titulo: 'Orden en estaciones de trabajo', texto: 'Método 5S: clasificar, ordenar, limpiar, estandarizar y mantener.' },
    { id: 'for-clientes', grupo: 'formacion', area: 'ventas', cada: 182, titulo: 'Trato al cliente', texto: 'Atención por teléfono, WhatsApp, correo y en obra; tiempos de respuesta y cómo manejar un reclamo.' },
    { id: 'for-ia-datos', grupo: 'formacion', area: 'rrhh', cada: 182, titulo: 'Uso responsable de la IA y de los datos', texto: 'Qué datos de la empresa no se comparten fuera, revisar siempre lo que propone la IA, contraseñas y exportaciones.' },
  ];

  /** Estado de cada recordatorio según la última vez que se hizo. hechos: [{ recordatorio_id, fecha }] */
  // extra: recordatorios añadidos a mano por el equipo [{ id, grupo, area, cada, titulo, texto, desde? }]
  function estado({ hechos = [], hoy, anticipo = 3, extra = [] } = {}) {
    const H = C.aFecha(hoy || new Date());
    return RECORDATORIOS.concat(extra.filter((x) => x.activo !== 'No')).map((r) => {
      const ult = hechos.filter((h) => h.recordatorio_id === r.id).map((h) => C.aFecha(h.fecha)).sort().pop() || '';
      const proxima = ult ? (C.num(r.cada) > 0 ? C.sumarDias(ult, r.cada) : '') : C.aFecha(r.desde) || H;
      if (!proxima) return { ...r, ultima: ult, proxima: '', dias: null, situacion: 'hecho' };
      const dias = C.difDias(proxima, H);
      return { ...r, ultima: ult, proxima, dias, situacion: dias < 0 ? 'vencido' : dias <= anticipo ? 'toca' : 'al_dia' };
    });
  }
  function avisos({ hechos, hoy, fecha_hora, extra = [] } = {}) {
    return estado({ hechos, hoy, extra }).filter((r) => ['vencido', 'toca'].includes(r.situacion)).map((r) => AV.crear({
      area: r.area, tipo: `recordatorio_${r.grupo}`, ref: `${r.id}@${r.proxima}`, fecha_hora,
      titulo: `${GRUPOS[r.grupo]}: ${r.titulo}${r.situacion === 'vencido' ? ` (vencido hace ${-r.dias} d)` : ''}`, texto: r.texto,
    }));
  }
  /** Recordatorio añadido a mano. cada = 0 → una sola vez (en la fecha «desde»). */
  function nuevo({ titulo, grupo, area, cada, desde, texto = '' } = {}, existentes = []) {
    const e = [];
    if (!String(titulo || '').trim()) e.push('Falta el título.');
    if (!GRUPOS[grupo]) e.push('Elija el grupo.');
    if (!AV.AREAS_AVISO[area]) e.push('Elija a qué área avisa.');
    if (!(C.num(cada) >= 0)) e.push('Indique cada cuántos días (0 = una sola vez).');
    if (!C.aFecha(desde)) e.push('Indique la primera fecha.');
    if (e.length) throw new Error(e.join(' '));
    return { id: `man-${existentes.length + 1}-${Date.now().toString(36)}`, titulo: titulo.trim(), grupo, area, cada: C.num(cada), desde: C.aFecha(desde), texto, manual: true, activo: 'Sí' };
  }
  function marcarHecho(id, { fecha, responsable, nota = '', evidencia = '' } = {}, extra = []) {
    if (!RECORDATORIOS.concat(extra).some((r) => r.id === id)) throw new Error('Recordatorio desconocido.');
    if (!responsable) throw new Error('Falta quién lo hizo.');
    return { recordatorio_id: id, fecha: C.aFecha(fecha || new Date()), responsable, nota, evidencia };
  }
  return { GRUPOS, RECORDATORIOS, estado, avisos, nuevo, marcarHecho };
});
