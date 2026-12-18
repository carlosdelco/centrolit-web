'use strict';
// Pantallas nuevas y ampliadas: gráficos, Dirección con cierre semanal, reunión semanal, Ventas/CRM,
// Proveedores, Finanzas (con contraseña), Accesos y registro, Marketing e IT ampliados.
(function (root) {
  const C = root.Comun, V = root.VistasModulos, AC = root.AccesoCore, CI = root.CierreCore, VE = root.VentasCore, PR = root.ProveedoresCore,
    FI = root.FinanzasCore, MKT = root.MarketingCore, IT = root.ItCore, FL = root.FlujoCore, CAL = root.CalidadCore, PROD = root.ProduccionCore,
    INS = root.InstalacionCore, PV = root.PostventaCore, INV = root.InventarioCore;
  const esc = V.esc;
  const fnum = (x, d = 0) => (x == null || x === '' || Number.isNaN(x) ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const usd = (x) => (x == null ? '—' : 'US$ ' + fnum(x, 0));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const pill = (t, tono = '') => `<span class="mpill ${tono}">${esc(t)}</span>`;
  const kpi = (l, v, sub = '', tono = '', grande = false) => `<div class="mk ${tono} ${grande ? 'grande' : ''}"><div class="mk-l">${esc(l)}</div><div class="mk-v num">${v}</div>${sub ? `<div class="mk-s">${sub}</div>` : ''}</div>`;
  const kpis = (xs) => `<div class="mkrow">${xs.join('')}</div>`;
  const seccion = (t, cuerpo, extra = '') => `<section class="card msec"><div class="msec-h"><h3>${esc(t)}</h3>${extra}</div>${cuerpo}</section>`;
  const on = (el, s, ev, fn) => el.querySelectorAll(s).forEach((x) => x.addEventListener(ev, fn));
  const PALETA = ['#2E8B45', '#1B2A3A', '#C97A24', '#5C8DB8', '#8E6BB0', '#B3261E', '#6B7C85'];
  function tabla(cols, filas, vacio = 'Sin registros.') {
    if (!filas.length) return `<div class="mvacio">${esc(vacio)}</div>`;
    return `<div class="tablewrap"><table class="mtab"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'r' : ''}">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${cols.map((c) => `<td class="${c.num ? 'r num' : ''}">${c.html ? c.html(f) : esc(c.v ? c.v(f) : f[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  // ---------- Gráficos SVG (sin librerías) ----------
  // Columnas: etiquetas en X, una o varias series. series = [{ nombre, valores: [] }]
  function grafColumnas(etiquetas, series, { alto = 190, fmt = (v) => fnum(v), apilado = false } = {}) {
    if (!etiquetas.length) return '<div class="mvacio">Sin datos.</div>';
    const W = Math.max(320, etiquetas.length * (apilado ? 48 : 22 * series.length + 26)), H = alto, pad = { l: 44, r: 8, t: 10, b: 34 };
    const tot = etiquetas.map((_, i) => (apilado ? series.reduce((s, se) => s + (C.num(se.valores[i]) || 0), 0) : Math.max(...series.map((se) => C.num(se.valores[i]) || 0))));
    const max = Math.max(1, ...tot);
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
    const bw = (W - pad.l - pad.r) / etiquetas.length;
    const ticks = [0, max / 2, max];
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="mgraf" role="img" aria-label="Gráfico de columnas">`;
    ticks.forEach((t) => (svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" class="mg-grid"/><text x="${pad.l - 6}" y="${y(t) + 4}" class="mg-ax" text-anchor="end">${esc(fmt(t))}</text>`));
    etiquetas.forEach((e, i) => {
      let base = 0;
      series.forEach((se, k) => {
        const v = C.num(se.valores[i]) || 0;
        const w = apilado ? bw * 0.6 : (bw * 0.75) / series.length;
        const x = pad.l + i * bw + (apilado ? bw * 0.2 : bw * 0.125 + k * w);
        const y0 = apilado ? y(base + v) : y(v), h = apilado ? y(base) - y(base + v) : y(0) - y(v);
        if (v) svg += `<rect x="${x}" y="${y0}" width="${Math.max(2, w - 2)}" height="${Math.max(0, h)}" fill="${PALETA[k % PALETA.length]}" rx="2"><title>${esc(se.nombre)} · ${esc(e)}: ${esc(fmt(v))}</title></rect>`;
        base += v;
      });
      svg += `<text x="${pad.l + i * bw + bw / 2}" y="${H - 14}" class="mg-ax" text-anchor="middle">${esc(String(e).slice(0, 10))}</text>`;
    });
    svg += '</svg>';
    const ley = series.length > 1 ? `<div class="mg-ley">${series.map((s, k) => `<span><i style="background:${PALETA[k % PALETA.length]}"></i>${esc(s.nombre)}</span>`).join('')}</div>` : '';
    return `<div class="mgraf-w">${svg}</div>${ley}`;
  }
  // Línea: puntos = [{ x: etiqueta, y }], puede llevar línea de media (media).
  function grafLinea(series, { alto = 170, fmt = (v) => fnum(v), media } = {}) {
    const etiquetas = series[0]?.puntos.map((p) => p.x) || [];
    if (!etiquetas.length) return '<div class="mvacio">Sin datos.</div>';
    const W = Math.max(320, etiquetas.length * 70), H = alto, pad = { l: 44, r: 12, t: 10, b: 30 };
    const max = Math.max(1, ...series.flatMap((s) => s.puntos.map((p) => C.num(p.y))), media || 0);
    const x = (i) => pad.l + (etiquetas.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (etiquetas.length - 1));
    const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
    let svg = `<svg viewBox="0 0 ${W} ${H}" class="mgraf" role="img" aria-label="Gráfico de líneas">`;
    [0, max / 2, max].forEach((t) => (svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" class="mg-grid"/><text x="${pad.l - 6}" y="${y(t) + 4}" class="mg-ax" text-anchor="end">${esc(fmt(t))}</text>`));
    if (media != null) svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(media)}" y2="${y(media)}" class="mg-media"/><text x="${W - pad.r}" y="${y(media) - 4}" class="mg-ax" text-anchor="end">media ${esc(fmt(media))}</text>`;
    series.forEach((s, k) => {
      const col = PALETA[k % PALETA.length];
      svg += `<polyline fill="none" stroke="${col}" stroke-width="2.5" points="${s.puntos.map((p, i) => `${x(i)},${y(C.num(p.y))}`).join(' ')}"/>`;
      s.puntos.forEach((p, i) => (svg += `<circle cx="${x(i)}" cy="${y(C.num(p.y))}" r="3.5" fill="${col}"><title>${esc(s.nombre)} · ${esc(p.x)}: ${esc(fmt(p.y))}</title></circle>`));
    });
    etiquetas.forEach((e, i) => (svg += `<text x="${x(i)}" y="${H - 10}" class="mg-ax" text-anchor="middle">${esc(e)}</text>`));
    svg += '</svg>';
    const ley = series.length > 1 ? `<div class="mg-ley">${series.map((s, k) => `<span><i style="background:${PALETA[k % PALETA.length]}"></i>${esc(s.nombre)}</span>`).join('')}</div>` : '';
    return `<div class="mgraf-w">${svg}</div>${ley}`;
  }
  // Anillo para repartos (p. ej. motivos de pérdida).
  function grafAnillo(obj, { fmt = (v) => fnum(v) } = {}) {
    const e = Object.entries(obj).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!e.length) return '<div class="mvacio">Sin datos.</div>';
    const tot = e.reduce((s, [, v]) => s + v, 0);
    let a0 = -Math.PI / 2, svg = '<svg viewBox="0 0 120 120" class="manillo" role="img" aria-label="Gráfico de anillo">';
    e.forEach(([k, v], i) => {
      const a1 = a0 + (v / tot) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a, r) => `${60 + r * Math.cos(a)},${60 + r * Math.sin(a)}`;
      svg += e.length === 1 ? `<circle cx="60" cy="60" r="44" fill="none" stroke="${PALETA[0]}" stroke-width="22"/>` : `<path d="M${p(a0, 55)} A55 55 0 ${large} 1 ${p(a1, 55)} L${p(a1, 33)} A33 33 0 ${large} 0 ${p(a0, 33)} Z" fill="${PALETA[i % PALETA.length]}"><title>${esc(k)}: ${esc(fmt(v))}</title></path>`;
      a0 = a1;
    });
    svg += `<text x="60" y="64" text-anchor="middle" class="mg-tot">${esc(fmt(tot))}</text></svg>`;
    return `<div class="manillo-w">${svg}<div class="mg-ley col">${e.map(([k, v], i) => `<span><i style="background:${PALETA[i % PALETA.length]}"></i>${esc(k)} · <b>${esc(fmt(v))}</b></span>`).join('')}</div></div>`;
  }
  const nombre = (S, id) => (S.usuarios || []).find((u) => u.id === id)?.nombre || (id ? id.charAt(0).toUpperCase() + id.slice(1) : '—');

  // ======================= DIRECCIÓN (con cierre semanal) =======================
  function vistaDireccion(el, S, ctx) {
    const est = CI.estado(ctx.ahoraIso, [...new Set(S.kpiSemanales.map((k) => k.semana))]);
    const medias = CI.mediasMensuales(S.kpiSemanales);
    const cal = CAL.kpis({ incidencias: S.incidencias, hoy: ctx.hoy });
    const ve = VE.kpis({ clientes: S.clientes, ofertas: S.ofertas, pedidos: S.pedidos, contactos: S.contactos, correos: S.correos, desde: C.anio(ctx.hoy) + '-01-01', hasta: ctx.hoy, hoy: ctx.hoy });
    const pr = PROD.kpis({ ops: S.ordenesProduccion, registros: S.registros, incidencias: S.incidencias, desde: C.sumarDias(ctx.hoy, -60), hasta: ctx.hoy, hoy: ctx.hoy });
    const pv = PV.kpis({ encuestas: S.encuestas, seguimientos: S.seguimientos, hoy: ctx.hoy });
    const val = S.valuacion;
    const pend = [];
    if (['en_revision', 'borrador'].includes(val.estado)) pend.push(`Valuación ${val.id} (${val.pedido_ref}) espera su revisión.`);
    S.incidencias.filter((i) => i.tipo === 'externa_postventa' && i.estado !== 'cerrada').forEach((i) => pend.push(`Reclamación de ${i.cliente}: ${i.descripcion}`));
    INV.alertasControl({ movs: S.movimientos, conteos: S.conteos, items: S.items, desde: C.sumarDias(ctx.hoy, -14) }).filter((a) => a.nivel === 'alta').forEach((a) => pend.push(`Inventario: ${a.texto}`));
    if (ve.clavesConPedidoAbierto.length) pend.push(`Clientes clave con pedido abierto: ${ve.clavesConPedidoAbierto.join(', ')}.`);
    const fases = { abierta: ['Semana en curso', ''], aviso: ['Hoy es cierre: cargar datos antes de las 2:00 p. m.', 'ambar'], revision: ['Carga cerrada: revisión de Dirección hasta las 6:00 p. m.', 'azul'] };
    const semanas = [...new Set(S.kpiSemanales.map((k) => k.semana))].sort();
    const serieDe = (a, k) => ({ nombre: k, puntos: semanas.map((s) => ({ x: s.slice(5), y: S.kpiSemanales.find((f) => f.semana === s && f.area === a && f.kpi === k)?.valor || 0 })) });
    const mediaDe = (a, k) => { const m = medias.filter((x) => x.area === a && x.kpi === k).pop(); return m ? m.media : null; };
    const GRAF = [['produccion', 'metros', 'Producción · metros por semana'], ['calidad', 'incidencias', 'Calidad · incidencias por semana'], ['ventas', 'ganadoUsd', 'Ventas · US$ ganados por semana'], ['marketing', 'leads', 'Marketing · leads por semana']];
    el.innerHTML =
      `<div class="mcierre ${fases[est.fase][1]}"><b>Cierre ${esc(est.semana)}</b> · viernes ${fecha(est.viernes)} · ${esc(fases[est.fase][0])}<span class="mhint"> Aviso a todos el viernes 9:30 a. m. · límite de carga 2:00 p. m. · KPIs congelados a las 6:00 p. m. (hora de Venezuela)</span>${ctx.puedeEditar('direccion') ? '<button class="btn sm" id="dir-cerrar">Congelar KPIs de esta semana (demo)</button>' : ''}</div>` +
      seccion('Pendiente de su decisión', pend.length ? `<ul class="mpend">${pend.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<div class="mvacio">Nada pendiente.</div>') +
      kpis([kpi('Reclamaciones del periodo', fnum(cal.total), `${cal.internas} internas · ${cal.externas} externas`, '', true), kpi('Impacto calidad', usd(cal.impactoUsd), '', cal.impactoUsd ? 'warn' : ''), kpi('Conversión ofertas', ve.conversionN == null ? '—' : fnum(ve.conversionN) + ' %', `${fnum(ve.conversionUsd)} % en US$`), kpi('Clientes activos en el año', fnum(ve.clientesActivos), `${ve.clavesActivos} clave · ${ve.recurrentes} recurrentes`), kpi('Retrasos de producción', fnum(pr.retrasos), '', pr.retrasos ? 'warn' : ''), kpi('NPS', pv.nps == null ? '—' : fnum(pv.nps))]) +
      `<div class="mgrid2">${GRAF.map(([a, k, t]) => seccion(t, grafLinea([serieDe(a, k)], { media: mediaDe(a, k), fmt: k.includes('Usd') ? (v) => fnum(v / 1000, 1) + 'k' : (v) => fnum(v) }), `<span class="mhint">media del mes: <b>${fnum(mediaDe(a, k))}</b></span>`)).join('')}</div>` +
      seccion('Medias mensuales (de las semanas cerradas)', tabla([{ l: 'Mes', k: 'mes' }, { l: 'Área', v: (m) => ({ produccion: 'Producción', calidad: 'Calidad', ventas: 'Ventas', marketing: 'Marketing', instalacion: 'Instalación' }[m.area] || m.area) }, { l: 'Indicador', v: (m) => ({ metros: 'Metros producidos', retrasos: 'Órdenes con retraso', incidencias: 'Incidencias', impactoUsd: 'Impacto de calidad (US$)', ofertas: 'Ofertas emitidas', ganadoUsd: 'Ventas ganadas (US$)', leads: 'Leads', obrasEnCurso: 'Obras en curso' }[m.kpi] || m.kpi) }, { l: 'Media semanal', num: 1, v: (m) => fnum(m.media, 1) }, { l: 'Semanas', num: 1, v: (m) => m.semanas }], medias.slice().reverse())) +
      `<div class="mgrid2">${seccion('Calidad por planta', grafAnillo(cal.porPlanta))}${seccion('Calidad por causa', grafAnillo(cal.porCausa))}${seccion('Por proveedor', grafAnillo(cal.porProveedor))}${seccion('Por cuadrilla', grafAnillo(cal.porCuadrilla))}</div>`;
    el.querySelector('#dir-cerrar')?.addEventListener('click', () => {
      try {
        const filas = CI.congelar({ produccion: { metros: pr.metros, retrasos: pr.retrasos }, calidad: { incidencias: cal.total, impactoUsd: cal.impactoUsd }, ventas: { ofertas: ve.ofertas, ganadoUsd: ve.ganadoUsd }, marketing: { leads: S.leads.length } }, { semana: est.semana, usuario: ctx.usuario, ahoraIso: est.cierre, yaCerradas: S.kpiSemanales });
        S.kpiSemanales.push(...filas);
        ctx.audit({ accion: 'crear', area: 'direccion', tabla: 'Kpi_Semanales', ref: est.semana, detalle: `${filas.length} KPIs congelados` });
        ctx.toast(`Semana ${est.semana} cerrada: ${filas.length} KPIs congelados.`);
        ctx.refrescar();
      } catch (e) { ctx.toast(e.message); }
    });
  }

  // ======================= FLUJO + REUNIÓN SEMANAL =======================
  function vistaFlujo(el, S, ctx) {
    const lunes = C.sumarDias(ctx.hoy, -((C.diaSemana(ctx.hoy) + 6) % 7));
    const r = FL.resumenSemana({ desde: lunes, hasta: C.sumarDias(lunes, 6), ofertas: S.ofertas, pedidos: S.pedidos, ordenesProduccion: S.ordenesProduccion, obras: S.obras, entregas: S.entregas, incidencias: S.incidencias, ordenesMant: S.ordenesMant, actividades: S.actividades });
    const bloque = (t, xs, vacio) => `<div class="mreu-b"><h4>${esc(t)} <span class="mpill">${xs.length}</span></h4>${xs.length ? `<ul>${xs.map((x) => `<li><b>${esc(x.ref)}</b> ${esc(x.cliente || x.texto || '')}${x.objetivo ? ` <span class="mhint">· objetivo ${fecha(x.objetivo)}</span>` : ''}${x.estado ? ' ' + pill(CAL.ESTADOS[x.estado] || x.estado, x.estado === 'cerrada' ? 'verde' : 'ambar') : ''}</li>`).join('')}</ul>` : `<div class="mvacio">${esc(vacio)}</div>`}</div>`;
    el.innerHTML = seccion(`Reunión semanal · semana del ${fecha(lunes)}`, `<p class="mhint">Lo que cada responsable comenta el lunes. Sin montos ni datos confidenciales.</p><div class="mreu">${bloque('Pedidos ganados', r.ganados, 'Ninguno esta semana.')}${bloque('Producciones en proceso', r.produccionesEnProceso, 'Ninguna.')}${bloque('Obras en proceso', r.obrasEnProceso, 'Ninguna.')}${bloque('Entregas de la semana', r.entregas, 'Ninguna.')}${bloque('Incidencias', r.incidencias, 'Ninguna.')}${bloque('Actividades clave', r.actividades, 'Ninguna.')}</div>`) + '<div id="flujo-base"></div>';
    V.vistaFlujo(el.querySelector('#flujo-base'), S, ctx);
  }

  // ======================= VENTAS / CRM =======================
  function vistaVentas(el, S, ctx) {
    const A = C.anio(ctx.hoy);
    const k = VE.kpis({ clientes: S.clientes, ofertas: S.ofertas, pedidos: S.pedidos, contactos: S.contactos, correos: S.correos, desde: A + '-01-01', hasta: A + '-12-31', hoy: ctx.hoy });
    const meses = [...new Set(S.ofertas.map((o) => C.mes(o.fecha)))].sort();
    const fv = S._fv || {};
    const ofs = VE.filtrar(S.ofertas, fv, { clientes: S.clientes, pedidos: S.pedidos });
    const peds = VE.filtrar(S.pedidos, fv, { clientes: S.clientes, pedidos: S.pedidos });
    const tipoDe = (x) => (S.clientes.find((c) => (x.cliente_id && c.id === x.cliente_id) || C.norm(c.nombre) === C.norm(x.cliente)) || {}).tipologia;
    el.innerHTML =
      kpis([kpi('Ofertas en el año', fnum(k.ofertas), `${usd(k.ofertasUsd)} ofertados`, '', true), kpi('Conversión (n.º)', k.conversionN == null ? '—' : fnum(k.conversionN) + ' %', `${k.ganadas} ganadas · ${k.perdidas} perdidas · ${k.abiertas} abiertas`), kpi('Conversión (US$)', k.conversionUsd == null ? '—' : fnum(k.conversionUsd) + ' %', `${usd(k.ganadoUsd)} ganados`), kpi('Clientes activos', fnum(k.clientesActivos), `${k.clavesActivos} clave · ${k.recurrentes} recurrentes (2+ pedidos)`), kpi('Pedidos de clientes clave', fnum(k.pedidosClienteClave)), kpi('Top of mind', k.topOfMind == null ? '—' : fnum(k.topOfMind) + ' %', 'clave y recurrentes contactados en 3 meses', k.topOfMind < 80 ? 'warn' : ''), kpi('Perdido ante competidores', usd(k.perdidoAnteCompetidorUsd), Object.keys(k.competidores).join(', ') || '')]) +
      (k.clavesConPedidoAbierto.length ? `<div class="mcierre azul">Clientes clave con pedido abierto: <b>${esc(k.clavesConPedidoAbierto.join(', '))}</b></div>` : '') +
      (k.sinContactar90.length ? `<div class="mcierre ambar">Sin contacto en 3 meses (clave o recurrentes): <b>${esc(k.sinContactar90.join(', '))}</b></div>` : '') +
      seccion('Ofertas por mes', grafColumnas(meses, [{ nombre: 'Ganadas', valores: meses.map((m) => S.ofertas.filter((o) => C.mes(o.fecha) === m && o.estado === 'ganada').length) }, { nombre: 'Perdidas', valores: meses.map((m) => S.ofertas.filter((o) => C.mes(o.fecha) === m && o.estado === 'perdida').length) }, { nombre: 'Abiertas', valores: meses.map((m) => S.ofertas.filter((o) => C.mes(o.fecha) === m && o.estado === 'abierta').length) }], { apilado: true })) +
      `<div class="mgrid2">${seccion('Por qué perdemos', grafAnillo(k.motivosPerdida))}${seccion('Por qué ganamos', grafAnillo(k.motivosGanancia))}${seccion('Clientes activos por categoría ABC', grafAnillo(k.porAbc))}${seccion('Clientes activos por tipología', grafAnillo(k.porTipologia))}</div>` +
      seccion('Buscar ofertas y pedidos', `<div class="mform mfiltros">
        <label class="grow">Cliente, número u obra <input id="fv-texto" value="${esc(fv.texto || '')}" placeholder="Escriba para buscar"></label>
        <label>Desde <input id="fv-desde" type="date" value="${esc(fv.desde || '')}"></label><label>Hasta <input id="fv-hasta" type="date" value="${esc(fv.hasta || '')}"></label>
        <label>Categoría <select id="fv-categoria"><option value="">Todas</option>${Object.entries(VE.CATEGORIAS).map(([k2, t]) => `<option value="${k2}"${fv.categoria === k2 ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label>Tipología <select id="fv-tipologia"><option value="">Todas</option>${Object.entries(VE.TIPOLOGIAS).map(([k2, t]) => `<option value="${k2}"${fv.tipologia === k2 ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label>Importe mayor a (US$) <input id="fv-min" type="number" min="0" value="${esc(fv.min ?? '')}" style="width:110px"></label><label>Menor a (US$) <input id="fv-max" type="number" min="0" value="${esc(fv.max ?? '')}" style="width:110px"></label>
        <button class="btn" id="fv-limpiar">Quitar filtros</button></div>
        <p class="mhint">${ofs.length} de ${S.ofertas.length} ofertas · ${peds.length} de ${S.pedidos.length} pedidos${Object.values(fv).some((v) => v !== '' && v != null) ? ' (filtrado)' : ''}</p>`) +
      seccion('Ofertas', tabla([
        { l: 'N.º', k: 'id' }, { l: 'Fecha', v: (o) => fecha(o.fecha) }, { l: 'Cliente', k: 'cliente' }, { l: 'Comercial', v: (o) => nombre(S, o.comercial) }, { l: 'US$', num: 1, v: (o) => fnum(o.monto_usd) },
        { l: 'Estado', html: (o) => pill(VE.ESTADOS_OFERTA[o.estado], o.estado === 'ganada' ? 'verde' : o.estado === 'perdida' ? 'rojo' : 'azul') },
        { l: 'Categoría', v: (o) => VE.CATEGORIAS[VE.categoria(o, S.pedidos)] || '—' }, { l: 'Tipología', v: (o) => VE.TIPOLOGIAS[tipoDe(o)] || '—' },
        { l: 'Motivo', v: (o) => (o.estado === 'perdida' ? VE.MOTIVOS_PERDIDA[o.motivo] : VE.MOTIVOS_GANANCIA[o.motivo]) || '—' }, { l: 'Competidor', v: (o) => o.competidor || '—' },
        { l: '', html: (o) => (o.estado === 'abierta' && ctx.puedeEditar('ventas') ? `<button class="btn sm ve-g" data-id="${o.id}">Ganada</button> <button class="btn sm ve-p" data-id="${o.id}">Perdida</button>` : '') },
      ], ofs.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)), 'Ninguna oferta cumple los filtros.')) +
      seccion('Pedidos', tabla([
        { l: 'Pedido', k: 'codigo_pedido' }, { l: 'Fecha', v: (p) => fecha(p.fecha_creacion) }, { l: 'Cliente', k: 'cliente' }, { l: 'Obra', v: (p) => p.tipo_obra || p.obra || '—' },
        { l: 'Categoría', v: (p) => VE.CATEGORIAS[VE.categoria(p)] || '—' }, { l: 'Tipología', v: (p) => VE.TIPOLOGIAS[tipoDe(p)] || '—' }, { l: 'US$', num: 1, v: (p) => fnum(p.monto_total_usd) },
        { l: 'Montaje', v: (p) => (/^s/i.test(p.incluye_montaje || '') ? 'Sí' : 'No') }, { l: 'Requerido', v: (p) => fecha(p.fecha_requerida) },
        { l: 'Etapa', html: (p) => { const e = S.entregas.some((x) => x.pedido_ref === p.codigo_pedido) ? ['Entregado', 'verde'] : S.obras.some((o) => o.pedido_ref === p.codigo_pedido && ['en_curso', 'terminada', 'valuada', 'cerrada'].includes(o.estado)) ? ['En instalación', 'azul'] : S.ordenesProduccion.some((o) => o.pedido_ref === p.codigo_pedido && !['terminada', 'anulada'].includes(o.estado)) ? ['En producción', 'ambar'] : ['Preparando', '']; return pill(e[0], e[1]); } },
        { l: 'Comercial', v: (p) => nombre(S, p.registrado_por) }, { l: 'Oferta', v: (p) => p.origen_oferta || '—' },
      ], peds.slice().sort((a, b) => String(b.fecha_creacion).localeCompare(String(a.fecha_creacion))), 'Ningún pedido cumple los filtros.')) +
      seccion('Clientes (CRM)', tabla([
        { l: 'Cliente', k: 'nombre' }, { l: 'Tipología', v: (c) => VE.TIPOLOGIAS[c.tipologia] }, { l: 'ABC', html: (c) => pill(k.abc[C.norm(c.id)] || '—', k.abc[C.norm(c.id)] === 'A' ? 'verde' : '') }, { l: 'Clave', html: (c) => (VE.esClave(c, k.abc) ? pill('Clave', 'verde') : '—') },
        { l: 'Recomendado por', v: (c) => c.recomendado_por || '—' }, { l: 'Comercial', v: (c) => nombre(S, c.comercial) },
        { l: 'Último contacto', html: (c) => { const u = VE.ultimoContacto(c, { contactos: S.contactos, ofertas: S.ofertas, pedidos: S.pedidos, correos: S.correos }); const d = u ? C.difDias(ctx.hoy, u) : null; return `${fecha(u)} ${d != null && d > 90 ? pill(`${d} días`, 'ambar') : ''}`; } },
      ], S.clientes));
    const leerFiltros = () => { const g = (k2) => el.querySelector('#fv-' + k2).value; S._fv = { texto: g('texto'), desde: g('desde'), hasta: g('hasta'), categoria: g('categoria'), tipologia: g('tipologia'), min: g('min'), max: g('max') }; ctx.refrescar(); setTimeout(() => { const x = document.querySelector('#fv-texto'); if (x && S._fvFoco) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); };
    el.querySelectorAll('.mfiltros input, .mfiltros select').forEach((x) => x.addEventListener(x.id === 'fv-texto' ? 'input' : 'change', () => { S._fvFoco = x.id === 'fv-texto'; leerFiltros(); }));
    el.querySelector('#fv-limpiar').addEventListener('click', () => { S._fv = {}; ctx.refrescar(); });
    const cerrar = async (id, estado) => {
      const o = S.ofertas.find((x) => x.id === id);
      const opts = estado === 'ganada' ? VE.MOTIVOS_GANANCIA : VE.MOTIVOS_PERDIDA;
      const r = await ctx.formulario(`${estado === 'ganada' ? 'Oferta ganada' : 'Oferta perdida'} · ${o.id} · ${o.cliente}`, [
        { id: 'motivo', l: estado === 'ganada' ? '¿Por qué se ganó?' : '¿Por qué se perdió?', opciones: opts },
        { id: 'competidor', l: 'Competidor (si lo ganó otro)', valor: o.competidor || '' },
        { id: 'tipo_proyecto', l: 'Tipo de proyecto', opciones: { '': '—', ...VE.TIPO_PROYECTO }, valor: o.tipo_proyecto || '' },
        { id: 'estado_ve', l: 'Estado del país', opciones: { '': '—', ...Object.fromEntries(VE.ESTADOS_VE.map((x) => [x, x])) }, valor: o.estado_ve || VE.estadoDesdeCiudad(o.ciudad || (S.clientes.find((c) => c.id === o.cliente_id) || {}).ciudad) || '' },
      ]);
      if (!r) return;
      const nuevo = { ...o, estado, ...r, competidor: r.motivo === 'competidor' ? r.competidor : '', fecha_cierre: ctx.hoy };
      const err = VE.validarCierre(nuevo);
      if (err.length) return ctx.toast(err.join(' '));
      Object.assign(o, nuevo);
      ctx.audit({ accion: 'editar', area: 'ventas', tabla: 'Ofertas', ref: id, detalle: `${VE.ESTADOS_OFERTA[estado]}: ${opts[r.motivo]}` });
      if (estado === 'ganada' && ctx.ganarOferta) ctx.ganarOferta(o); else ctx.refrescar();
    };
    on(el, '.ve-g', 'click', (e) => cerrar(e.target.dataset.id, 'ganada'));
    on(el, '.ve-p', 'click', (e) => cerrar(e.target.dataset.id, 'perdida'));
  }

  // ======================= PROVEEDORES =======================
  function vistaProveedores(el, S, ctx) {
    const ev = S.proveedores.map((p) => ({ p, e: PR.evaluar(p, { ordenesCompra: S.ordenesCompra, incidencias: S.incidencias }) }));
    el.innerHTML =
      kpis([kpi('Proveedores', fnum(S.proveedores.length)), kpi('Críticos', fnum(ev.filter((x) => x.e.nivel === 'Crítico').length), '', ev.some((x) => x.e.nivel === 'Crítico') ? 'warn' : ''), kpi('A vigilar', fnum(ev.filter((x) => x.e.nivel === 'Vigilar').length)), kpi('Incidencias atribuidas', fnum(ev.reduce((s, x) => s + x.e.incidencias, 0)), usd(ev.reduce((s, x) => s + x.e.impactoUsd, 0)))]) +
      seccion('Puntaje por proveedor', grafColumnas(ev.map((x) => x.p.nombre), [{ nombre: 'Puntaje', valores: ev.map((x) => x.e.puntaje) }])) +
      seccion('Proveedores', tabla([
        { l: 'Proveedor', k: 'x', v: (x) => x.p.nombre }, { l: 'Suministra', v: (x) => (x.p.productos_json || []).map((c) => PR.CATEGORIAS[c] || c).join(', ') }, { l: 'Ciudad', v: (x) => x.p.ciudad }, { l: 'Pago', v: (x) => x.p.condiciones_pago },
        { l: 'Plazo pactado', num: 1, v: (x) => (x.e.plazoPactado ? `${x.e.plazoPactado} d` : '—') }, { l: 'Plazo real', num: 1, v: (x) => (x.e.plazoReal != null ? `${fnum(x.e.plazoReal, 1)} d` : '—') },
        { l: 'A tiempo', num: 1, v: (x) => (x.e.pctATiempo == null ? '—' : fnum(x.e.pctATiempo) + ' %') }, { l: 'Incidencias', num: 1, v: (x) => fnum(x.e.incidencias) },
        { l: 'Evaluación', html: (x) => pill(`${x.e.puntaje} · ${x.e.nivel}`, x.e.nivel === 'Confiable' ? 'verde' : x.e.nivel === 'Vigilar' ? 'ambar' : 'rojo') },
      ], ev)) +
      seccion('Órdenes de compra', tabla([{ l: 'N.º', k: 'id' }, { l: 'Fecha', v: (o) => fecha(o.fecha) }, { l: 'Proveedor', k: 'proveedor' }, { l: 'Artículo', k: 'descripcion' }, { l: 'Cantidad', num: 1, v: (o) => `${fnum(o.cantidad)} ${o.unidad}` }, { l: 'Requerida', v: (o) => fecha(o.fecha_requerida) }, { l: 'Recibida', v: (o) => fecha(o.fecha_recibida) }], S.ordenesCompra));
  }

  // ======================= FINANZAS (con contraseña) =======================
  function vistaFinanzas(el, S, ctx) {
    if (!S._finanzasAbierta) {
      const guardada = (S.config || []).find((c) => c.clave === 'clave_finanzas')?.valor;
      el.innerHTML = seccion('Finanzas · confidencial', `<p>Área solo para Dirección. Introduzca la contraseña de la pantalla de Finanzas.</p>${guardada ? '<div class="mform"><label>Contraseña <input id="fi-clave" type="password" autocomplete="off"></label><button class="btn primary" id="fi-ok">Entrar</button></div>' : '<p class="mhint">Aún no hay contraseña: defínala en <b>Accesos y registro → Contraseñas</b>.</p>'}`, '<span class="mconf">Confidencial · solo Dirección</span>');
      const entrar = () => {
        if (!AC.comprobarClave(el.querySelector('#fi-clave').value, guardada, 'finanzas')) return ctx.toast('Contraseña incorrecta.');
        S._finanzasAbierta = true; ctx.refrescar();
      };
      el.querySelector('#fi-ok')?.addEventListener('click', entrar);
      el.querySelector('#fi-clave')?.addEventListener('keydown', (e) => e.key === 'Enter' && entrar());
      return;
    }
    const k = FI.kpis({ ofertas: S.ofertas, pedidos: S.pedidos, ordenesProduccion: S.ordenesProduccion, obras: S.obras, entregas: S.entregas, anio: C.anio(ctx.hoy) });
    const meses = Object.keys(k.porMes).sort();
    el.innerHTML =
      kpis([kpi('Margen medio', k.margenPct == null ? '—' : fnum(k.margenPct, 1) + ' %', `${usd(k.margenUsd)} sobre pedidos con costo`, '', true), kpi('Ventas del año', usd(k.ventasUsd)), kpi('Ticket medio', usd(k.ticketMedioUsd), `${k.pedidos} pedidos`), kpi('Obras terminadas', fnum(k.obras)), kpi('Producciones entregadas', fnum(k.producciones)), kpi('Entregas de material', fnum(k.entregasMaterial)), kpi('Clientes facturados', fnum(k.clientesFacturados))]) +
      (k.pedidosSinCosto ? `<div class="mcierre ambar">${k.pedidosSinCosto} pedido(s) sin costo cargado quedan fuera del margen.</div>` : '') +
      seccion('Ventas y margen por mes (US$)', grafColumnas(meses, [{ nombre: 'Ventas', valores: meses.map((m) => k.porMes[m].ventas) }, { nombre: 'Margen', valores: meses.map((m) => k.porMes[m].margen) }], { fmt: (v) => fnum(v / 1000, 0) + 'k' })) +
      seccion('Margen por planta (US$)', grafAnillo(k.margenPorPlanta, { fmt: (v) => fnum(v / 1000, 1) + 'k' }), '<button class="btn sm" id="fi-salir">Cerrar finanzas</button>');
    el.querySelector('#fi-salir').addEventListener('click', () => { S._finanzasAbierta = false; ctx.refrescar(); });
  }

  // ======================= ACCESOS Y REGISTRO =======================
  function vistaAccesos(el, S, ctx) {
    const ver = AC.verificarRegistro(S.registro);
    const fuga = AC.alertasFuga(S.registro);
    const yo = ctx.yo();
    el.innerHTML =
      kpis([kpi('Personas con acceso', fnum(S.usuarios.filter((u) => u.activo !== 'No').length)), kpi('Entradas en el registro', fnum(S.registro.length)), kpi('Integridad del registro', ver.ok ? 'Íntegro' : 'ALTERADO', ver.ok ? 'cadena de huellas verificada' : esc(ver.motivo), ver.ok ? '' : 'warn'), kpi('Alertas de posible fuga', fnum(fuga.length), '', fuga.length ? 'warn' : '')]) +
      seccion('Qué ve cada persona', `<p class="mhint">Solo Alberto del Corral y Violeta Chang cambian estos permisos. Finanzas y este panel nunca se pueden dar a otros perfiles.</p>` + tabla([
        { l: 'Persona', k: 'nombre' }, { l: 'Perfil', html: (u) => `<select class="ac-perfil" data-id="${u.id}" ${AC.esDirector(yo) ? '' : 'disabled'}>${Object.entries(AC.PERFILES).map(([k2, p]) => `<option value="${k2}"${k2 === u.perfil ? ' selected' : ''}>${esc(p.l)}</option>`).join('')}</select>` },
        { l: 'Áreas que ve', html: (u) => AC.permisos(u).areas.map((a) => pill(AC.AREAS[a], a === 'finanzas' ? 'rojo' : '')).join(' ') },
        { l: 'KPIs', v: (u) => (AC.permisos(u).kpis ? AC.permisos(u).kpis.join(', ') : 'Todos los de sus áreas') },
        { l: 'Activo', html: (u) => `<input type="checkbox" class="ac-act" data-id="${u.id}" ${u.activo !== 'No' ? 'checked' : ''} ${AC.esDirector(yo) && !AC.esDirector(u) ? '' : 'disabled'} aria-label="Activo">` },
      ], S.usuarios)) +
      (fuga.length ? seccion('Alertas de posible fuga', tabla([{ l: 'Persona', v: (f) => nombre(S, f.usuario) }, { l: 'Exportaciones', num: 1, k: 'exportaciones' }, { l: 'Fuera de horario', num: 1, k: 'fueraDeHorario' }], fuga)) : '') +
      seccion('Contraseñas', `<p class="mhint">Las contraseñas no están en el programa: las define Dirección aquí y solo se guarda una huella cifrada (nadie puede leerlas, ni siquiera en la hoja de cálculo). Mínimo 10 caracteres con letras y números.</p>` + tabla([
        { l: 'Uso', v: (u) => AC.USOS_CLAVE[u] }, { l: 'Estado', html: (u) => { const c = (S.config || []).find((x) => x.clave === 'clave_' + u); return c ? pill(`Definida por ${nombre(S, c.actualizado_por)} · ${fecha(c.actualizado_en)}`, 'verde') : pill('Sin definir', 'ambar'); } },
        { l: '', html: (u) => `<input type="password" class="ac-clave" data-uso="${u}" placeholder="Nueva contraseña" autocomplete="new-password" aria-label="Nueva contraseña"> <button class="btn ac-clave-ok" data-uso="${u}">Guardar</button>` },
      ], Object.keys(AC.USOS_CLAVE)), '<span class="mconf">Confidencial · solo Dirección</span>') +
      seccion('Qué es confidencial', `<p class="mhint">Estos datos solo los ven Alberto y Violeta, aunque otra persona tenga el área. En cada pantalla aparecen marcados para que no sea sorpresa que otros no los vean.</p><ul class="mpend">${Object.values(AC.CONFIDENCIAL).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`) +
      seccion('Registro de cambios y extracciones (últimas 40 entradas)', tabla([{ l: 'N.º', num: 1, k: 'n' }, { l: 'Fecha y hora', v: (e) => e.fecha_hora.replace('T', ' ').slice(0, 16) }, { l: 'Persona', v: (e) => nombre(S, e.usuario) }, { l: 'Acción', v: (e) => AC.ACCIONES_REGISTRO[e.accion] || e.accion }, { l: 'Área / tabla', v: (e) => [e.area, e.tabla].filter(Boolean).join(' · ') }, { l: 'Referencia', k: 'ref' }, { l: 'Detalle', k: 'detalle' }, { l: 'Huella', html: (e) => `<code>${esc(e.huella.slice(0, 10))}…</code>` }], S.registro.filter((e) => AC.ACCIONES_REGISTRO[e.accion]).slice(-40).reverse(), 'Aún no hay movimientos en esta sesión: cree, edite o exporte algo y aparecerá aquí.'), '<button class="btn sm" id="ac-test">Probar: alterar una entrada</button>');
    on(el, '.ac-perfil', 'change', (e) => {
      const u = S.usuarios.find((x) => x.id === e.target.dataset.id);
      try { Object.assign(u, AC.asignar(yo, u, { perfil: e.target.value })); ctx.audit({ accion: 'permisos', area: 'accesos', tabla: 'Usuarios', ref: u.id, detalle: 'Perfil → ' + e.target.value }); ctx.refrescar(); } catch (er) { ctx.toast(er.message); }
    });
    on(el, '.ac-act', 'change', (e) => {
      const u = S.usuarios.find((x) => x.id === e.target.dataset.id);
      try { Object.assign(u, AC.asignar(yo, u, { activo: e.target.checked })); ctx.audit({ accion: 'permisos', area: 'accesos', tabla: 'Usuarios', ref: u.id, detalle: e.target.checked ? 'Reactivado' : 'Desactivado (sin acceso)' }); ctx.refrescar(); } catch (er) { ctx.toast(er.message); }
    });
    on(el, '.ac-clave-ok', 'click', (e) => {
      const uso = e.target.dataset.uso, inp = el.querySelector(`.ac-clave[data-uso="${uso}"]`);
      try {
        const r = AC.definirClave(yo, uso, inp.value, { registro: S.registro, fecha_hora: ctx.ahoraIso });
        S.config = (S.config || []).filter((c) => c.clave !== r.fila.clave).concat(r.fila); S.registro.push(r.entrada);
        inp.value = ''; ctx.toast('Contraseña guardada (solo su huella).'); ctx.refrescar();
      } catch (er) { ctx.toast(er.message); }
    });
    el.querySelector('#ac-test').addEventListener('click', () => {
      if (!S.registro.length) return ctx.toast('Primero genere alguna entrada.');
      const copia = S.registro.map((x) => ({ ...x }));
      copia[0].detalle += ' (modificado a mano)';
      const r = AC.verificarRegistro(copia);
      ctx.toast(`Simulación: si alguien edita la entrada 1, la verificación dice: ${r.motivo}`);
    });
  }

  // ======================= MARKETING (reorganizado) =======================
  function vistaMarketing(el, S, ctx) {
    const A = C.anio(ctx.hoy);
    const desde = C.sumarDias(ctx.hoy, -60);
    const k = MKT.kpis({ leads: S.leads, metricas: S.metricas, desde, hasta: ctx.hoy });
    const p = MKT.posicionamiento({ metricas: S.metricas, actividades: S.actividades, anio: A });
    const ve = VE.kpis({ clientes: S.clientes, ofertas: S.ofertas, pedidos: S.pedidos, desde: A + '-01-01', hasta: ctx.hoy, hoy: ctx.hoy });
    const sitios = Object.keys(p.webPorSitioUltimoMes);
    const mesesWeb = Object.keys(p.webPorMes).sort();
    const cuentas = Object.keys(p.engagement);
    const sub = `cualificados <b>${k.cualificados}</b> · no cualificados <b>${k.noCualificados}</b> · no contesta <b>${k.noContesta}</b> · inválidos <b>${k.invalidos}</b> · sin revisar <b>${k.sinRevisar}</b>`;
    el.innerHTML =
      kpis([kpi('Leads (últimos 60 días)', fnum(k.leads), sub, '', true), kpi('Tráfico web del mes', fnum(p.webTotalUltimoMes), sitios.map((s) => `${esc(s)} <b>${fnum(p.webPorSitioUltimoMes[s])}</b>`).join(' · '), '', true), kpi('Ferias en el año', fnum(p.ferias)), kpi('Talleres a prescriptores', fnum(p.talleres), `${fnum(p.asistentesTalleres)} asistentes`), kpi('Perdido ante competidores', fnum(Object.values(ve.competidores).reduce((s, x) => s + x, 0)), Object.entries(ve.competidores).map(([c, n]) => `${esc(c)}: ${n}`).join(' · ')), kpi('Inversión en anuncios', usd(k.inversionAdsUsd), k.costoPorLeadAds == null ? '' : `costo por lead ${usd(k.costoPorLeadAds)}`)]) +
      `<div class="mgrid2">${seccion('Tráfico web por sitio y mes', grafColumnas(mesesWeb, sitios.map((s) => ({ nombre: s, valores: mesesWeb.map((m) => p.webPorMes[m][s] || 0) })), { apilado: true }))}${seccion('Engagement semanal en Instagram (interacciones / alcance)', grafLinea(cuentas.map((c) => ({ nombre: c, puntos: p.semanas.map((s) => ({ x: s.slice(5), y: p.engagement[c][s]?.tasa || 0 })) })), { fmt: (v) => fnum(v, 1) + ' %' }))}</div>` +
      `<div class="mgrid2">${seccion('Leads por canal', grafAnillo(k.porCanal))}${seccion('Talleres por público', grafAnillo(p.talleresPorPublico))}</div>` +
      seccion('Cuentas de Instagram (última semana)', tabla([{ l: 'Cuenta', k: 'c' }, { l: 'Seguidores', num: 1, v: (x) => fnum(x.s.seguidores) }, { l: 'Alcance', num: 1, v: (x) => fnum(x.s.alcance) }, { l: 'Interacciones', num: 1, v: (x) => fnum(x.s.interacciones) }, { l: 'Engagement', num: 1, v: (x) => (x.s.tasa == null ? '—' : fnum(x.s.tasa, 1) + ' %') }], cuentas.map((c) => ({ c, s: p.engagement[c][p.semanas[p.semanas.length - 1]] || {} })))) +
      seccion('Ferias y talleres', tabla([{ l: 'Fecha', v: (a) => fecha(a.fecha) }, { l: 'Tipo', v: (a) => MKT.TIPOS_ACTIVIDAD[a.tipo] }, { l: 'Tema', k: 'tema' }, { l: 'Lugar', k: 'lugar' }, { l: 'Público objetivo', v: (a) => MKT.PUBLICOS[a.publico] || '—' }, { l: 'Asistentes', num: 1, v: (a) => fnum(a.asistentes) }, { l: 'Leads', num: 1, v: (a) => fnum(a.leads) }], S.actividades.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))) +
        (ctx.puedeEditar('marketing') ? `<div class="mform"><label>Fecha <input id="mk-f" type="date" value="${ctx.hoy}"></label><label>Tipo <select id="mk-t">${Object.entries(MKT.TIPOS_ACTIVIDAD).map(([k2, t]) => `<option value="${k2}">${t}</option>`).join('')}</select></label><label class="grow">Tema <input id="mk-tema"></label><label>Lugar <input id="mk-l"></label><label>Público <select id="mk-p">${Object.entries(MKT.PUBLICOS).map(([k2, t]) => `<option value="${k2}">${t}</option>`).join('')}</select></label><button class="btn" id="mk-add">Añadir</button></div>` : '')) +
      '<div id="mk-leads"></div>';
    // Tabla de calificación de leads de la vista base
    const tmp = document.createElement('div');
    V.vistaMarketing(tmp, S, ctx);
    const secs = tmp.querySelectorAll('section');
    const ultima = secs[secs.length - 1];
    if (ultima) el.querySelector('#mk-leads').appendChild(ultima);
    on(el, '.mk-cal', 'change', (e) => { S.leads.find((l) => l.id === e.target.dataset.id).calificacion = e.target.value; ctx.audit({ accion: 'editar', area: 'marketing', tabla: 'Mkt_Leads', ref: e.target.dataset.id, detalle: 'Calificación → ' + e.target.value }); ctx.refrescar(); });
    el.querySelector('#mk-add')?.addEventListener('click', () => {
      const tema = el.querySelector('#mk-tema').value.trim();
      if (!tema) return ctx.toast('Indique el tema.');
      ctx.guardar('actividades', { id: C.siguienteId('AC', S.actividades.map((a) => a.id), ctx.hoy), fecha: el.querySelector('#mk-f').value, tipo: el.querySelector('#mk-t').value, tema, lugar: el.querySelector('#mk-l').value, publico: el.querySelector('#mk-p').value });
      ctx.refrescar();
    });
  }

  // ======================= IT (personas con nombre + estaciones) =======================
  function vistaIt(el, S, ctx) {
    const est = IT.evaluarEstaciones(S.estaciones, { hoy: ctx.hoy, esperadas: S.estacionesEsperadas });
    const tmp = document.createElement('div');
    const S2 = { ...S, ordenesProduccion: S.ordenesProduccion, leads: S.leads };
    V.vistaIt(tmp, S2, ctx);
    tmp.querySelectorAll('td').forEach((td) => {
      const u = (S.usuarios || []).find((x) => x.id === td.textContent.trim());
      if (u) td.textContent = u.nombre;
    });
    el.innerHTML = kpis([kpi('Estaciones de trabajo', fnum(est.length)), kpi('En riesgo', fnum(est.filter((e) => e.estado === 'riesgo').length), '', est.some((e) => e.estado === 'riesgo') ? 'warn' : ''), kpi('A revisar', fnum(est.filter((e) => e.estado === 'revisar').length)), kpi('Al día', fnum(est.filter((e) => e.estado === 'ok').length))]) +
      seccion('Estaciones de trabajo (reporte semanal)', tabla([{ l: 'Equipo', k: 'equipo' }, { l: 'Usuario', v: (e) => nombre(S, e.usuario) }, { l: 'Último reporte', v: (e) => fecha(e.fecha) }, { l: 'Antivirus', v: (e) => e.antivirus || '—' }, { l: 'Actualizaciones pendientes', num: 1, v: (e) => fnum(e.actualizaciones_pendientes) }, { l: 'Disco libre', num: 1, v: (e) => (e.disco_libre_pct === '' || e.disco_libre_pct == null ? '—' : e.disco_libre_pct + ' %') }, { l: 'Estado', html: (e) => pill(e.estado === 'ok' ? 'Al día' : e.estado === 'riesgo' ? 'Riesgo' : 'Revisar', e.estado === 'ok' ? 'verde' : e.estado === 'riesgo' ? 'rojo' : 'ambar') }, { l: 'Hallazgos', html: (e) => e.hallazgos.map((h) => pill(h.texto, h.nivel === 'alta' ? 'rojo' : 'ambar')).join(' ') || '—' }], est)) +
      tmp.innerHTML;
    on(el, '.it-est', 'change', (e) => { S.seguridad = { ...(S.seguridad || {}), [e.target.dataset.id]: { estado: e.target.value } }; ctx.refrescar(); });
  }

  Object.assign(root.VistasModulos, { grafColumnas, grafLinea, grafAnillo, vistaDireccion2: vistaDireccion, vistaFlujo2: vistaFlujo, vistaVentas, vistaProveedores, vistaFinanzas, vistaAccesos, vistaMarketing2: vistaMarketing, vistaIt2: vistaIt, nombre });
})(typeof self !== 'undefined' ? self : this);
