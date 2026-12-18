'use strict';
// Entrada de clientes por correo y WhatsApp hacia el CRM.
//  - Correo: respuesta automática de acuse de recibo + lead «pendiente de cualificar» con los datos que
//    se puedan leer del correo. La respuesta automática es un acuse fijo; no promete precios ni plazos.
//  - WhatsApp: asistente que pregunta nombre, profesión, estado, motivo y tipo de obra, y crea el lead
//    con el teléfono. Si la persona pide hablar con alguien, se pasa a un comercial.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'), require('./ventas-core'));
  else root.CanalesCore = factory(root.Comun, root.VentasCore);
})(typeof self !== 'undefined' ? self : this, function (C, VE) {
  const FIRMA = 'Equipo comercial · Grupo Centrolit';

  function autorespuestaCorreo({ nombre = '' } = {}) {
    return {
      asunto: 'Recibimos su mensaje · Grupo Centrolit',
      cuerpo: `Buenos días${nombre ? ' ' + nombre : ''}:\n\nGracias por escribirnos. Recibimos su mensaje y un asesor le contactará muy pronto.\n\nPara preparar su propuesta, si lo tiene a mano, responda a este correo con:\n- Nombre y apellido, y si es ingeniero, arquitecto, contratista o propietario\n- Ciudad y estado de la obra\n- Si es obra nueva, reemplazo de un techo existente o reemplazo de asbesto\n- Tipo de edificio y metros cuadrados aproximados\n- Planos o fotos, si los tiene\n\nSaludos cordiales,\n${FIRMA}\n\nEste es un mensaje automático.`,
    };
  }
  /** Lead pendiente de cualificar a partir de un correo entrante (no duplica si ya existe ese correo). */
  function leadDesdeCorreo({ de, nombre = '', asunto = '', cuerpo = '', fecha }, leads = []) {
    const correo = String(de || '').trim().toLowerCase();
    if (leads.some((l) => C.norm(l.correo) === C.norm(correo) && (l.calificacion || 'sin_revisar') === 'sin_revisar')) return { lead: null, duplicado: true };
    const texto = `${asunto}\n${cuerpo}`;
    const tel = (texto.match(/(\+?58[\s-]?)?0?4(12|14|16|24|26|22)[\s-]?\d{3}[\s-]?\d{4}/) || [])[0] || '';
    const estado_ve = VE.ESTADOS_VE.find((e) => C.norm(texto).includes(C.norm(e))) || detectarEstado(texto);
    return { lead: { id: '', fecha: C.aFecha(fecha || new Date()), canal: 'correo', nombre, correo, telefono: tel, estado_ve: estado_ve || '', interes: asunto, calificacion: 'sin_revisar', nota: cuerpo.slice(0, 500), creado_por: 'sistema' }, duplicado: false };
  }
  function detectarEstado(texto) {
    const t = C.norm(texto);
    for (const p of t.split(/[^a-z ]+/)) { const words = p.split(' '); for (let k = 4; k >= 1; k--) for (let i = 0; i + k <= words.length; i++) { const e = VE.estadoDesdeCiudad(words.slice(i, i + k).join(' ')); if (e) return e; } }
    return '';
  }

  // ---- WhatsApp ----
  const PASOS = [
    { id: 'nombre', pregunta: '¡Hola! Gracias por escribir a Grupo Centrolit. Para atenderle mejor, ¿me indica su nombre y apellido?' },
    { id: 'profesion', pregunta: 'Gracias, {nombre}. ¿Es usted ingeniero, arquitecto, contratista, propietario u otro?' },
    { id: 'estado', pregunta: '¿Desde qué estado o ciudad nos escribe? (dónde sería la obra)' },
    { id: 'motivo', pregunta: '¿Nos escribe por una obra (techo, fachada, galpón) o por compra de material? Si busca un producto en concreto o escribe en nombre de una empresa, indíquelo.' },
    { id: 'tipo_obra', pregunta: '¿Es obra nueva, reemplazo de un techo existente o reemplazo de asbesto? ¿Qué tipo de edificio es?' },
  ];
  const CIERRE = 'Perfecto, ya tenemos sus datos. Un asesor le escribirá muy pronto por este medio. Si tiene planos o fotos, puede enviarlos aquí mismo.';
  const PASAR = 'Con gusto. Un asesor le atenderá por aquí en cuanto esté disponible.';
  function profesion(t) {
    const x = C.norm(t);
    if (/\bing\b|ingenier/.test(x)) return 'ingeniero';
    if (/\barq\b|arquitect/.test(x)) return 'arquitecto';
    if (/contratist|constructor|maestro de obra/.test(x)) return 'contratista';
    if (/propietari|dueno|duena|particular/.test(x)) return 'propietario';
    return t.trim();
  }
  function tipoProyecto(t) {
    const x = C.norm(t);
    if (/asbest|amiant/.test(x)) return 'reemplazo_asbesto';
    if (/reempla|cambi|sustitu|viejo|existente/.test(x)) return 'reemplazo';
    if (/nuev|construc/.test(x)) return 'obra_nueva';
    return '';
  }
  /**
   * Avanza la conversación. estado = { paso, datos, telefono, fin } (vacío al empezar).
   * @returns {{ estado, respuesta, lead }}  lead solo al terminar o al pasar a una persona.
   */
  function whatsapp(estado, mensaje, { telefono, fecha } = {}) {
    const E = estado && estado.paso != null ? { ...estado, datos: { ...estado.datos } } : { paso: -1, datos: {}, telefono, fin: false };
    const m = String(mensaje || '').trim();
    const crearLead = (motivoFin) => ({
      id: '', fecha: C.aFecha(fecha || new Date()), canal: 'whatsapp', telefono: E.telefono, nombre: E.datos.nombre || '', rol: E.datos.profesion || '',
      estado_ve: VE.estadoDesdeCiudad(E.datos.estado) || detectarEstado(E.datos.estado || '') || '', ciudad: E.datos.estado || '', interes: [E.datos.motivo, E.datos.tipo_obra].filter(Boolean).join(' · '),
      tipo_proyecto: tipoProyecto(E.datos.tipo_obra || ''), calificacion: 'sin_revisar', nota: motivoFin, briefing_json: { ...E.datos }, creado_por: 'asistente WhatsApp',
    });
    if (E.fin) return { estado: E, respuesta: '', lead: null };
    if (/\b(asesor|persona|humano|operador|hablar con alguien)\b/i.test(m) && E.paso >= 0) { E.fin = true; return { estado: E, respuesta: PASAR, lead: crearLead('Pidió hablar con una persona') }; }
    if (E.paso >= 0) {
      const p = PASOS[E.paso];
      E.datos[p.id] = p.id === 'profesion' ? profesion(m) : m;
    }
    E.paso += 1;
    if (E.paso >= PASOS.length) { E.fin = true; return { estado: E, respuesta: CIERRE, lead: crearLead('Conversación completa') }; }
    return { estado: E, respuesta: PASOS[E.paso].pregunta.replace('{nombre}', (E.datos.nombre || '').split(' ')[0]), lead: null };
  }
  return { autorespuestaCorreo, leadDesdeCorreo, PASOS, whatsapp, profesion, tipoProyecto, detectarEstado };
});
