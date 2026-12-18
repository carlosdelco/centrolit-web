'use strict';
// Cierre semanal de KPIs para el tablero de Dirección.
//   · Viernes 9:30 a. m. (hora de Venezuela): aviso a todos — «actualice sus datos para el cierre».
//   · Viernes 2:00 p. m.: fecha límite de carga.
//   · Viernes 6:00 p. m.: se CONGELAN los KPIs de la semana (Kpi_Semanales, solo se anexan).
// Con las semanas cerradas se calcula la media de cada mes para comparar avances o retrasos por área.
// Venezuela está en UTC−4 todo el año (sin horario de verano).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.CierreCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const UTC_VE = -4;
  const HORARIO = { recordatorio: '09:30', limite: '14:00', cierre: '18:00' };

  // Instante UTC (ISO) de una hora local de Venezuela en una fecha.
  const instanteVE = (fecha, hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return new Date(Date.parse(fecha + 'T00:00:00Z') + ((h - UTC_VE) * 60 + m) * 60000).toISOString();
  };
  // Fecha local de Venezuela de un instante.
  const fechaVE = (iso) => new Date(Date.parse(iso) + UTC_VE * 3600000).toISOString().slice(0, 10);

  // Viernes que cierra la semana a la que pertenece el instante (si ya pasó el cierre del viernes, el
  // siguiente).
  function viernesDeCierre(ahoraIso) {
    const f = fechaVE(ahoraIso);
    let d = (5 - C.diaSemana(f) + 7) % 7;
    let v = C.sumarDias(f, d);
    if (d === 0 && ahoraIso >= instanteVE(v, HORARIO.cierre)) v = C.sumarDias(v, 7);
    return v;
  }
  // Etiqueta de semana: año ISO y número de semana del viernes de cierre (p. ej. 2026-S50).
  function etiquetaSemana(viernes) {
    const d = new Date(Date.parse(viernes + 'T00:00:00Z'));
    const jueves = new Date(d); jueves.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3);
    const ini = new Date(Date.UTC(jueves.getUTCFullYear(), 0, 4));
    const n = 1 + Math.round(((jueves - ini) / 86400000 - 3 + ((ini.getUTCDay() + 6) % 7)) / 7);
    return `${jueves.getUTCFullYear()}-S${String(n).padStart(2, '0')}`;
  }

  /**
   * Estado del cierre en un momento dado.
   * fase: 'abierta' (antes del aviso) · 'aviso' (entre 9:30 y 14:00: cargar datos) ·
   *       'revision' (14:00–18:00: Dirección revisa) · 'cerrada' (tras las 18:00, ya congelada)
   */
  function estado(ahoraIso, cerradas = []) {
    const v = viernesDeCierre(ahoraIso);
    const t = { recordatorio: instanteVE(v, HORARIO.recordatorio), limite: instanteVE(v, HORARIO.limite), cierre: instanteVE(v, HORARIO.cierre) };
    const sem = etiquetaSemana(v);
    const fase = ahoraIso < t.recordatorio ? 'abierta' : ahoraIso < t.limite ? 'aviso' : 'revision';
    const anterior = etiquetaSemana(C.sumarDias(v, -7));
    return { semana: sem, viernes: v, ...t, fase, anteriorCerrada: cerradas.includes(anterior), semanaAnterior: anterior };
  }

  // Texto del aviso de los viernes (para la bandeja de avisos de la app y, si se conecta, WhatsApp).
  const textoAviso = (semana) => `Cierre de la semana ${semana}: actualice hoy sus datos (pedidos, partes de producción, obras, incidencias, inventario y leads) antes de las 2:00 p. m. A las 6:00 p. m. se congelan los KPIs para Dirección.`;

  // Congela los KPIs: kpisPorArea = { produccion: { retrasos: 1, metros: 1053 }, calidad: {...} }
  function congelar(kpisPorArea, { semana, usuario, ahoraIso, yaCerradas = [] } = {}) {
    if (yaCerradas.some((r) => r.semana === semana)) throw new Error(`La semana ${semana} ya está cerrada; sus KPIs no se modifican.`);
    const filas = [];
    Object.entries(kpisPorArea).forEach(([area, obj]) =>
      Object.entries(obj).forEach(([kpi, valor]) => {
        if (typeof valor === 'number' && Number.isFinite(valor)) filas.push({ semana, cerrado_en: ahoraIso || new Date().toISOString(), area, kpi, valor: C.r2(valor), cerrado_por: usuario || 'sistema' });
      }));
    return filas;
  }

  // Media mensual de cada KPI a partir de las semanas cerradas (la semana cuenta en el mes de su viernes).
  function mediasMensuales(filas) {
    const acc = {};
    filas.forEach((f) => {
      const mes = C.mes(f.cerrado_en ? fechaVE(f.cerrado_en) : f.semana);
      const k = `${mes}|${f.area}|${f.kpi}`;
      (acc[k] = acc[k] || { mes, area: f.area, kpi: f.kpi, suma: 0, n: 0 });
      acc[k].suma += C.num(f.valor); acc[k].n++;
    });
    return Object.values(acc).map((x) => ({ mes: x.mes, area: x.area, kpi: x.kpi, media: C.r2(x.suma / x.n), semanas: x.n })).sort((a, b) => a.mes.localeCompare(b.mes));
  }

  // Serie semanal de un KPI (para gráficos) y variación contra la semana anterior.
  function serie(filas, area, kpi) {
    const xs = filas.filter((f) => f.area === area && f.kpi === kpi).sort((a, b) => a.semana.localeCompare(b.semana)).map((f) => ({ semana: f.semana, valor: C.num(f.valor) }));
    const u = xs[xs.length - 1], p = xs[xs.length - 2];
    return { puntos: xs, ultimo: u ? u.valor : null, variacion: u && p ? C.r2(u.valor - p.valor) : null };
  }

  return { HORARIO, UTC_VE, instanteVE, fechaVE, viernesDeCierre, etiquetaSemana, estado, textoAviso, congelar, mediasMensuales, serie };
});
