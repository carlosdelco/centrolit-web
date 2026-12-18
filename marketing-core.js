'use strict';
// Marketing: leads por canal y mes, calificación, conversión a oferta y pedido, y métricas de
// posicionamiento (redes, web, ads, SEO) que hoy se cargan a mano cada mes.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.MarketingCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const CANALES = {
    web: 'Formulario web', feria: 'Feria', taller: 'Taller a prescriptores', whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn',
    google_ads: 'Google Ads', referido: 'Referido', telefono: 'Teléfono', visita: 'Visita / feria', otro: 'Otro',
  };
  const CALIFICACION = {
    sin_revisar: 'Sin revisar', cualificado: 'Cualificado', no_cualificado: 'No cualificado', no_contesta: 'No contesta', invalido: 'Email o teléfono inválido',
  };

  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(e || '').trim());
  // Teléfonos venezolanos: 04xx / 02xx + 7 dígitos (11 en total), admite +58 y separadores.
  function telefonoOk(t) {
    let d = String(t || '').replace(/\D/g, '');
    if (d.startsWith('58')) d = '0' + d.slice(2);
    return /^0(4(12|14|16|24|26|22)|2\d{2})\d{7}$/.test(d);
  }
  // Sugiere 'invalido' si no hay ningún medio de contacto válido (la persona decide).
  function revisarContacto(lead) {
    const e = String(lead.correo || '').trim(), t = String(lead.telefono || '').trim();
    const eOk = e ? emailOk(e) : null, tOk = t ? telefonoOk(t) : null;
    return { emailOk: eOk, telefonoOk: tOk, sugerirInvalido: eOk !== true && tOk !== true };
  }

  // ---- Briefing de entrada del lead ----
  // Las mismas preguntas de la guía de briefing. Las marcadas «clave» deciden si el lead está cualificado.
  const BRIEFING = [
    { grupo: 'Contacto', campos: [
      { id: 'nombre', l: 'Nombre y apellido', clave: true }, { id: 'empresa', l: 'Empresa (si aplica)' },
      { id: 'rol', l: 'Rol en el proyecto', opciones: { propietario: 'Propietario / gerente', arquitecto: 'Arquitecto', ingeniero: 'Ingeniero', compras: 'Compras', contratista: 'Contratista / constructor', otro: 'Otro' }, clave: true },
      { id: 'telefono', l: 'Teléfono / WhatsApp' }, { id: 'correo', l: 'Correo' },
      { id: 'canal', l: '¿Cómo nos conoció?', opciones: CANALES }, { id: 'recomendado_por', l: 'Recomendado por' },
    ] },
    { grupo: 'Ubicación', campos: [{ id: 'ciudad', l: 'Ciudad o municipio' }, { id: 'estado_ve', l: 'Estado', clave: true }] },
    { grupo: 'Proyecto', campos: [
      { id: 'tipologia', l: 'Tipo de cliente', clave: true }, { id: 'tipo_proyecto', l: 'Obra nueva, reemplazo o reemplazo de asbesto', clave: true },
      { id: 'uso', l: 'Uso del edificio', opciones: { industrial: 'Galpón industrial', agro: 'Agropecuario', frio: 'Cava o cuarto frío', comercial: 'Comercial', residencial: 'Vivienda', educativo: 'Educativo / deportivo', otro: 'Otro' } },
      { id: 'solucion', l: 'Qué necesita', opciones: { techo: 'Techo', fachada: 'Fachada / cerramiento', panel: 'Panel aislante (térmico / acústico)', anime: 'Anime (EPS)', varios: 'Varios' } },
      { id: 'm2', l: 'Superficie aproximada (m²)', tipo: 'number', clave: true }, { id: 'estructura', l: 'Estructura', opciones: { metalica: 'Metálica', concreto: 'Concreto', madera: 'Madera', no_hay: 'Aún no existe', no_sabe: 'No sabe' } },
      { id: 'planos', l: '¿Tiene planos o fotos?', opciones: { si: 'Sí, los envía', no: 'No', visita: 'Requiere visita' } },
      { id: 'instalacion', l: '¿Necesita instalación?', opciones: { si: 'Sí', no: 'No, solo suministro', no_sabe: 'Por definir' } },
      { id: 'normativa', l: 'Normativa o requisito especial', opciones: { ninguna: 'Ninguna conocida', alimentaria: 'Industria alimentaria (sanitaria)', petroquimica: 'Petroquímica (seguridad, corrosión)', fuego: 'Resistencia al fuego', otra: 'Otra' } },
    ] },
    { grupo: 'Decisión', campos: [
      { id: 'plazo', l: '¿Para cuándo lo necesita?', opciones: { urgente: 'Menos de 1 mes', '1_3': 'De 1 a 3 meses', mas_3: 'Más de 3 meses', sin_fecha: 'Sin fecha' }, clave: true },
      { id: 'presupuesto', l: 'Presupuesto', opciones: { aprobado: 'Aprobado', en_proceso: 'En aprobación', no: 'No tiene aún' } },
      { id: 'decide', l: '¿Quién decide la compra?', opciones: { el: 'La persona que contacta', otro: 'Otra persona', comite: 'Junta o comité' } },
      { id: 'competencia', l: '¿Está cotizando con otros?', opciones: { si: 'Sí', no: 'No', no_dice: 'No lo dice' } },
      { id: 'siguiente', l: 'Siguiente paso acordado', opciones: { cotizar: 'Cotizar', visita: 'Visita técnica', ficha: 'Enviar fichas técnicas', llamar: 'Volver a llamar' } },
    ] },
  ];
  /** Revisa el briefing: qué falta y una calificación sugerida (la persona decide). */
  function evaluarBriefing(b = {}) {
    const claves = BRIEFING.flatMap((g) => g.campos).filter((c) => c.clave);
    const faltan = claves.filter((c) => !String(b[c.id] ?? '').trim()).map((c) => c.l);
    const contacto = revisarContacto(b);
    let sugerida = 'sin_revisar';
    if (contacto.sugerirInvalido && (b.telefono || b.correo)) sugerida = 'invalido';
    else if (!faltan.length && ['urgente', '1_3'].includes(b.plazo) && C.num(b.m2) > 0) sugerida = 'cualificado';
    else if (b.plazo === 'sin_fecha' || b.presupuesto === 'no') sugerida = 'no_cualificado';
    return { faltan, sugerida, completo: !faltan.length, contacto };
  }

  function kpis({ leads = [], metricas = [], desde, hasta } = {}) {
    const L = leads.filter((l) => C.enPeriodo(l.fecha, desde, hasta));
    const calif = (k) => L.filter((l) => (l.calificacion || 'sin_revisar') === k).length;
    const revisados = L.length - calif('sin_revisar');
    const conOferta = L.filter((l) => l.oferta_ref).length;
    const conPedido = L.filter((l) => l.pedido_ref).length;
    const porMesCanal = {};
    L.forEach((l) => {
      const m = C.mes(l.fecha);
      porMesCanal[m] = porMesCanal[m] || {};
      const c = CANALES[l.canal] || l.canal || 'Otro';
      porMesCanal[m][c] = (porMesCanal[m][c] || 0) + 1;
    });
    const M = metricas.filter((m) => (!desde || m.mes >= C.mes(desde)) && (!hasta || m.mes <= C.mes(hasta)));
    const inversion = C.r2(M.reduce((s, m) => s + C.num(m.inversion_ads_usd), 0));
    const leadsAds = L.filter((l) => l.canal === 'google_ads' || /ads/i.test(l.canal)).length;
    const seguidores = {};
    M.forEach((m) => {
      if (C.num(m.seguidores)) (seguidores[m.canal] = seguidores[m.canal] || []).push({ mes: m.mes, n: C.num(m.seguidores) });
    });
    const crecimiento = Object.fromEntries(Object.entries(seguidores).map(([c, xs]) => {
      xs.sort((a, b) => a.mes.localeCompare(b.mes));
      return [c, { actual: xs[xs.length - 1].n, variacion: xs.length > 1 ? xs[xs.length - 1].n - xs[0].n : null }];
    }));
    return {
      leads: L.length,
      cualificados: calif('cualificado'),
      noCualificados: calif('no_cualificado'),
      noContesta: calif('no_contesta'),
      invalidos: calif('invalido'),
      sinRevisar: calif('sin_revisar'),
      pctCualificados: C.pct(calif('cualificado'), revisados),
      leadAOferta: C.pct(conOferta, L.length),
      leadAPedido: C.pct(conPedido, L.length),
      porCanal: C.contarPor(L, (l) => CANALES[l.canal] || l.canal),
      cualificadosPorCanal: C.contarPor(L.filter((l) => l.calificacion === 'cualificado'), (l) => CANALES[l.canal] || l.canal),
      porMesCanal,
      inversionAdsUsd: inversion,
      costoPorLeadAds: leadsAds ? C.r2(inversion / leadsAds) : null,
      sesionesWeb: M.filter((m) => m.canal === 'web').reduce((s, m) => s + C.num(m.sesiones_web), 0),
      seguidores: crecimiento,
    };
  }


  // ---- Posicionamiento: web por sitio, redes por cuenta (semanal), ferias y talleres ----
  const SITIOS = { centrolit: 'centrolit.com.ve', centrolam: 'centrolam.com.ve', plasticorp: 'plasticorp.com.ve', grupo: 'Web del grupo (nueva)' };
  const CUENTAS = { grupocentrolit: '@grupocentrolit', centrolam_ca: '@centrolam_ca', centrolitoriente: '@centrolitoriente', 'plasticorp.ca': '@plasticorp.ca' };
  const PUBLICOS = { arquitecto: 'Arquitectos', ingeniero: 'Ingenieros', estudiante: 'Estudiantes', constructor: 'Constructores', otro: 'Otro' };
  const TIPOS_ACTIVIDAD = { feria: 'Feria', taller: 'Taller a prescriptores', visita: 'Visita técnica', evento: 'Evento' };

  function posicionamiento({ metricas = [], actividades = [], anio, semanas = 8 } = {}) {
    const A = String(anio || new Date().getFullYear());
    const web = metricas.filter((m) => SITIOS[m.cuenta] || m.canal === 'web');
    const porMesSitio = {};
    web.forEach((m) => {
      const mes = m.mes || C.mes(m.semana);
      porMesSitio[mes] = porMesSitio[mes] || {};
      const k = SITIOS[m.cuenta] || m.cuenta || 'web';
      porMesSitio[mes][k] = (porMesSitio[mes][k] || 0) + C.num(m.sesiones_web);
    });
    const meses = Object.keys(porMesSitio).sort();
    const ultimoMes = meses[meses.length - 1];
    const ig = metricas.filter((m) => CUENTAS[m.cuenta] && m.semana);
    const semanasLista = [...new Set(ig.map((m) => m.semana))].sort().slice(-semanas);
    const engagement = {};
    ig.filter((m) => semanasLista.includes(m.semana)).forEach((m) => {
      const c = CUENTAS[m.cuenta];
      engagement[c] = engagement[c] || {};
      engagement[c][m.semana] = { seguidores: C.num(m.seguidores), alcance: C.num(m.alcance), interacciones: C.num(m.interacciones), tasa: C.num(m.alcance) ? C.r2((C.num(m.interacciones) / C.num(m.alcance)) * 100) : null };
    });
    const act = actividades.filter((a) => C.anio(a.fecha) === A);
    return {
      webTotalUltimoMes: ultimoMes ? Object.values(porMesSitio[ultimoMes]).reduce((s, x) => s + x, 0) : 0,
      webPorSitioUltimoMes: ultimoMes ? porMesSitio[ultimoMes] : {},
      webPorMes: porMesSitio,
      ultimoMes,
      semanas: semanasLista,
      engagement,
      ferias: act.filter((a) => a.tipo === 'feria').length,
      talleres: act.filter((a) => a.tipo === 'taller').length,
      talleresPorPublico: C.contarPor(act.filter((a) => a.tipo === 'taller'), (a) => PUBLICOS[a.publico] || a.publico),
      asistentesTalleres: act.filter((a) => a.tipo === 'taller').reduce((s, a) => s + C.num(a.asistentes), 0),
      leadsDeActividades: act.reduce((s, a) => s + C.num(a.leads), 0),
    };
  }

  return { BRIEFING, evaluarBriefing, SITIOS, CUENTAS, PUBLICOS, TIPOS_ACTIVIDAD, posicionamiento, CANALES, CALIFICACION, emailOk, telefonoOk, revisarContacto, kpis };
});
