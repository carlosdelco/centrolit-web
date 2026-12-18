'use strict';
// Conexiones de Marketing: tráfico de cada web (Google Analytics 4 y Search Console) e Instagram (Meta).
// El sistema NO guarda contraseñas de esas herramientas: un disparador de Apps Script con permiso de solo
// lectura las consulta cada semana y escribe en la hoja Mkt_Metricas. Estas funciones convierten lo que
// devuelve cada herramienta en filas de esa hoja, y dicen qué sitio está conectado y al día.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.ConectoresCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const HERRAMIENTAS = { ga4: 'Google Analytics 4', gsc: 'Search Console', meta: 'Instagram (Meta)' };
  // Sitios del grupo. Se pueden añadir más desde la pantalla (se guardan en Config).
  const SITIOS_BASE = [
    { id: 'centrolit', nombre: 'Centrolit', dominio: 'centrolit.com.ve' },
    { id: 'centrolam', nombre: 'Centrolam', dominio: 'centrolam.com.ve' },
    { id: 'plasticorp', nombre: 'Plasticorp', dominio: 'plasticorp.com.ve' },
  ];
  const FUENTES_TRAFICO = { organico: 'Búsqueda orgánica', directo: 'Directo', redes: 'Redes sociales', pagado: 'Publicidad', referido: 'Otras webs', otro: 'Otro' };
  // Canal de GA4 (sessionDefaultChannelGroup) → nuestras fuentes.
  function fuenteDeCanal(canal) {
    const c = C.norm(canal);
    if (/organic search/.test(c)) return 'organico';
    if (/direct/.test(c)) return 'directo';
    if (/social/.test(c)) return 'redes';
    if (/paid|display|cross-network/.test(c)) return 'pagado';
    if (/referral/.test(c)) return 'referido';
    return 'otro';
  }

  /**
   * GA4 runReport con dimensiones [sessionDefaultChannelGroup] y métricas [sessions, totalUsers, conversions?]
   * para un mes. Devuelve UNA fila de Mkt_Metricas para ese sitio y mes.
   */
  function desdeGA4(resp, { sitio, mes }) {
    const mh = (resp.metricHeaders || []).map((h) => h.name);
    const iS = mh.indexOf('sessions'), iU = mh.indexOf('totalUsers'), iK = mh.findIndex((n) => /conversions|keyEvents/.test(n));
    const fila = { mes, canal: 'web', cuenta: sitio, origen: 'ga4', sesiones_web: 0, usuarios_web: 0, formularios_web: 0 };
    Object.keys(FUENTES_TRAFICO).forEach((k) => { fila['fuente_' + k] = 0; });
    (resp.rows || []).forEach((r) => {
      const ses = C.num(r.metricValues?.[iS]?.value);
      fila.sesiones_web += ses;
      if (iU >= 0) fila.usuarios_web += C.num(r.metricValues[iU]?.value);
      if (iK >= 0) fila.formularios_web += C.num(r.metricValues[iK]?.value);
      fila['fuente_' + fuenteDeCanal(r.dimensionValues?.[0]?.value)] += ses;
    });
    return fila;
  }
  /** Search Console searchanalytics.query sin dimensiones: clics, impresiones y posición media del mes. */
  function desdeSearchConsole(resp, { sitio, mes }) {
    const r = (resp.rows || [])[0] || {};
    return { mes, canal: 'web', cuenta: sitio, origen: 'gsc', clics_busqueda: C.num(r.clicks), impresiones_busqueda: C.num(r.impressions), posicion_seo: r.position != null ? C.r2(r.position) : '' };
  }
  /** Instagram Graph API: followers_count y /insights (reach, total_interactions) de la semana. */
  function desdeInstagram(cuenta, insights, { semana }) {
    const val = (n) => { const m = (insights.data || []).find((d) => d.name === n); return m ? C.num(m.total_value?.value ?? (m.values || []).reduce((s, v) => s + C.num(v.value), 0)) : 0; };
    return { semana, canal: 'instagram', cuenta: cuenta.id, origen: 'meta', seguidores: C.num(cuenta.followers_count), alcance: val('reach'), interacciones: val('total_interactions'), publicaciones: C.num(cuenta.media_count_semana) };
  }

  /** Qué está conectado y si los datos están al día (lectura de hace menos de 8 días). */
  function estado({ sitios = SITIOS_BASE, conexiones = {}, metricas = [], hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    return sitios.map((s) => {
      const cx = conexiones[s.id] || {};
      const filas = metricas.filter((m) => m.cuenta === s.id && (m.canal === 'web' || m.sesiones_web != null));
      const leidas = filas.map((m) => m.leido_en || '').filter(Boolean).sort();
      const ultima = leidas[leidas.length - 1] || '';
      const conectado = !!cx.ga4;
      return { ...s, ga4: cx.ga4 || '', gsc: cx.gsc || '', conectado, ultima, alDia: conectado && ultima && C.difDias(H, ultima) <= 8, conDatos: filas.length > 0, datosEjemplo: filas.some((m) => m.ejemplo) };
    });
  }

  /** Resumen por sitio del último mes con datos y su variación frente al anterior. */
  function resumenSitio(metricas, sitio) {
    const F = metricas.filter((m) => m.cuenta === sitio && m.canal === 'web' && m.mes).sort((a, b) => a.mes.localeCompare(b.mes));
    const porMes = {};
    F.forEach((m) => { const x = (porMes[m.mes] = porMes[m.mes] || { sesiones: 0, usuarios: 0, formularios: 0, clics: 0, impresiones: 0, posicion: '', fuentes: {} }); x.sesiones += C.num(m.sesiones_web); x.usuarios += C.num(m.usuarios_web); x.formularios += C.num(m.formularios_web); x.clics += C.num(m.clics_busqueda); x.impresiones += C.num(m.impresiones_busqueda); if (m.posicion_seo !== '' && m.posicion_seo != null) x.posicion = C.num(m.posicion_seo); Object.keys(FUENTES_TRAFICO).forEach((k) => { if (m['fuente_' + k]) x.fuentes[FUENTES_TRAFICO[k]] = (x.fuentes[FUENTES_TRAFICO[k]] || 0) + C.num(m['fuente_' + k]); }); });
    const meses = Object.keys(porMes).sort();
    const u = meses[meses.length - 1], a = meses[meses.length - 2];
    return { meses, porMes, ultimo: u ? { mes: u, ...porMes[u] } : null, variacion: u && a && porMes[a].sesiones ? C.r2(((porMes[u].sesiones - porMes[a].sesiones) / porMes[a].sesiones) * 100) : null };
  }

  return { HERRAMIENTAS, SITIOS_BASE, FUENTES_TRAFICO, fuenteDeCanal, desdeGA4, desdeSearchConsole, desdeInstagram, estado, resumenSitio };
});
