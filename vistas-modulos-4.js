'use strict';
// Pantallas del bloque 6: Seguridad, normativa y formación (recordatorios); RRHH confidencial (cuadrillas,
// horas, nómina y comisiones); simulador de entrada de clientes por correo y WhatsApp.
(function (root) {
  const C = root.Comun, V = root.VistasModulos, AC = root.AccesoCore, RE = root.RecordatoriosCore, RH = root.RrhhCore, CA = root.CanalesCore,
    VE = root.VentasCore, MKT = root.MarketingCore, EX = root.ExportarCore;
  const esc = V.esc;
  const fnum = (x, d = 0) => (x == null || x === '' || Number.isNaN(x) ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const usd = (x, d = 2) => (x == null ? '—' : 'US$ ' + fnum(x, d));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const pill = (t, tono = '') => `<span class="mpill ${tono}">${esc(t)}</span>`;
  const kpi = (l, v, sub = '', tono = '') => `<div class="mk ${tono}"><div class="mk-l">${esc(l)}</div><div class="mk-v num">${v}</div>${sub ? `<div class="mk-s">${esc(sub)}</div>` : ''}</div>`;
  const seccion = (t, cuerpo, extra = '') => `<section class="card msec"><div class="msec-h"><h3>${esc(t)}</h3>${extra}</div>${cuerpo}</section>`;
  const on = (el, s, ev, fn) => el.querySelectorAll(s).forEach((x) => x.addEventListener(ev, fn));
  const sel = (id, opts, val) => `<select id="${id}">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}"${k === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  function tabla(cols, filas, vacio = 'Sin registros.') {
    if (!filas.length) return `<div class="mvacio">${esc(vacio)}</div>`;
    return `<div class="tablewrap"><table class="mtab"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'r' : ''}">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${cols.map((c) => `<td class="${c.num ? 'r num' : ''}">${c.html ? c.html(f) : esc(c.v ? c.v(f) : f[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const nombre = (S, id) => (S.usuarios.find((u) => u.id === id) || (S.personal || []).find((p) => p.id === id) || {}).nombre || id || '—';
  const CONF = '<span class="mconf">Confidencial · solo Dirección</span>';
  const tonoSit = { vencido: 'rojo', toca: 'ambar', al_dia: 'verde', hecho: 'verde' }, txtSit = { vencido: 'Vencido', toca: 'Toca ya', al_dia: 'Al día', hecho: 'Hecho' };

  // =================================================================== SEGURIDAD, NORMATIVA Y FORMACIÓN
  function vistaSeguridad(el, S, ctx) {
    const est = RE.estado({ hechos: S.recordatoriosHechos || [], hoy: ctx.hoy, extra: S.recordatoriosExtra || [] });
    const grupo = S._segGrupo || 'seguridad';
    const L = est.filter((r) => r.grupo === grupo);
    const n = (g, sit) => est.filter((r) => r.grupo === g && r.situacion === sit).length;
    el.innerHTML =
      `<div class="mkrow">${Object.entries(RE.GRUPOS).map(([g, l]) => kpi(l, `${n(g, 'vencido') + n(g, 'toca')}`, 'pendientes de revisar', n(g, 'vencido') ? 'warn' : '')).join('')}</div>` +
      seccion('Qué toca revisar', `<p class="mhint">El sistema no vigila: recuerda. Cuando toca una revisión, el área responsable recibe un aviso; al hacerla se marca aquí con quién la hizo y una nota. Las referencias legales son una guía para revisar con el asesor, no un dictamen.</p><div class="mchips">${Object.entries(RE.GRUPOS).map(([g, l]) => `<button class="mchip${g === grupo ? ' on' : ''}" data-g="${g}">${esc(l)}</button>`).join('')}</div>` +
        tabla([
          { l: 'Revisión', html: (r) => `<b>${esc(r.titulo)}</b><div class="mhint" style="margin:2px 0 0">${esc(r.texto)}</div>` },
          { l: 'Cada', v: (r) => (!C.num(r.cada) ? 'una vez' : r.cada >= 365 ? 'año' : r.cada >= 180 ? '6 meses' : r.cada >= 90 ? '3 meses' : r.cada >= 30 ? 'mes' : r.cada >= 14 ? '15 días' : 'semana') },
          { l: 'Avisa a', v: (r) => root.AvisosCore.AREAS_AVISO[r.area] },
          { l: 'Última', v: (r) => fecha(r.ultima) }, { l: 'Próxima', v: (r) => fecha(r.proxima) },
          { l: 'Estado', html: (r) => pill(txtSit[r.situacion], tonoSit[r.situacion]) },
          { l: '', html: (r) => (ctx.puedeEditar('rrhh') ? `<button class="btn re-ok" data-id="${r.id}">Hecho</button>` : '') },
        ], L) + (ctx.puedeEditar('rrhh') ? `<div class="mform"><label class="grow">Nuevo recordatorio <input id="rn-t" placeholder="Ej.: renovar permiso de bomberos de Paneles"></label><label>Grupo <select id="rn-g">${Object.entries(RE.GRUPOS).map(([k, l]) => `<option value="${k}"${k === grupo ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label>Avisa a <select id="rn-a">${Object.entries(root.AvisosCore.AREAS_AVISO).map(([k, l]) => `<option value="${k}"${k === 'rrhh' ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label><label>Primera fecha <input id="rn-d" type="date" value="${ctx.hoy}"></label><label>Cada (días, 0 = una vez) <input id="rn-c" type="number" min="0" value="30" style="width:90px"></label><button class="btn" id="rn-ok">Añadir</button></div>` : '')) +
      seccion('Últimas revisiones hechas', tabla([{ l: 'Fecha', v: (h) => fecha(h.fecha) }, { l: 'Revisión', v: (h) => (RE.RECORDATORIOS.find((r) => r.id === h.recordatorio_id) || {}).titulo }, { l: 'Responsable', v: (h) => nombre(S, h.responsable) }, { l: 'Nota', v: (h) => h.nota || '—' }], (S.recordatoriosHechos || []).slice(-12).reverse(), 'Aún no hay revisiones registradas.'));
    on(el, '.mchip', 'click', (e) => { S._segGrupo = e.target.dataset.g; ctx.refrescar(); });
    el.querySelector('#rn-ok')?.addEventListener('click', () => {
      try {
        const g = (id) => el.querySelector(id).value;
        const r = RE.nuevo({ titulo: g('#rn-t'), grupo: g('#rn-g'), area: g('#rn-a'), desde: g('#rn-d'), cada: g('#rn-c') }, S.recordatoriosExtra || []);
        (S.recordatoriosExtra = S.recordatoriosExtra || []).push(r);
        ctx.audit({ accion: 'crear', area: 'rrhh', tabla: 'Recordatorios', ref: r.id, detalle: r.titulo });
        S._segGrupo = r.grupo; ctx.refrescar();
      } catch (er) { ctx.toast(er.message); }
    });
    on(el, '.re-ok', 'click', async (e) => {
      const r0 = RE.RECORDATORIOS.concat(S.recordatoriosExtra || []).find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Hecho: ${r0.titulo}`, [{ id: 'fecha', l: 'Fecha', tipo: 'date', valor: ctx.hoy }, { id: 'nota', l: 'Qué se encontró o se hizo', valor: '' }, { id: 'evidencia', l: 'Evidencia (n.º de certificado, foto, acta)', valor: '' }]);
      if (!r) return;
      const h = RE.marcarHecho(r0.id, { ...r, responsable: ctx.usuario }, S.recordatoriosExtra || []);
      (S.recordatoriosHechos = S.recordatoriosHechos || []).push(h);
      (S.avisos || []).filter((a) => String(a.ref).startsWith(r0.id + '@') && a.estado !== 'resuelto').forEach((a) => { a.estado = 'resuelto'; });
      ctx.audit({ accion: 'crear', area: 'rrhh', tabla: 'Recordatorios_Hechos', ref: r0.id, detalle: r.nota });
      ctx.refrescar();
    });
  }

  // =================================================================== RRHH (confidencial, con contraseña)
  function vistaRrhh(el, S, ctx) {
    if (!S._rrhhAbierta) {
      const guardada = (S.config || []).find((c) => c.clave === 'clave_rrhh')?.valor;
      el.innerHTML = seccion('RRHH · nómina y comisiones', `<p>Área confidencial. Introduzca la contraseña de RRHH.</p>${guardada ? '<div class="mform"><label>Contraseña <input id="rh-clave" type="password" autocomplete="off"></label><button class="btn primary" id="rh-ok">Entrar</button></div>' : '<p class="mhint">Aún no hay contraseña: defínala en <b>Accesos y registro → Contraseñas</b>.</p>'}`, CONF);
      const entrar = () => { if (!AC.comprobarClave(el.querySelector('#rh-clave').value, guardada, 'rrhh')) return ctx.toast('Contraseña incorrecta.'); S._rrhhAbierta = true; ctx.refrescar(); };
      el.querySelector('#rh-ok')?.addEventListener('click', entrar);
      el.querySelector('#rh-clave')?.addEventListener('keydown', (e) => e.key === 'Enter' && entrar());
      return;
    }
    const per = S._rhPer || { desde: C.sumarDias(ctx.hoy, -13), hasta: ctx.hoy };
    const cfg = S.rrhhConfig || { recargo_extra_pct: 50, reglas: {} };
    const nom = RH.nomina({ personal: S.personal, horas: S.horas, desde: per.desde, hasta: per.hasta, recargo_extra_pct: cfg.recargo_extra_pct });
    const com = RH.comisiones({ ofertas: S.ofertas, pedidos: S.pedidos, cobros: S.cobros, reglas: cfg.reglas, desde: per.desde.slice(0, 7) + '-01', hasta: per.hasta });
    const obras = S.obras.filter((o) => !['cerrada'].includes(o.estado));
    const proyectos = { Planta: 'Planta', ...Object.fromEntries(obras.map((o) => [o.id, `${o.id} · ${o.obra}`])) };
    const personasOpts = { '': 'Elegir…', ...Object.fromEntries(S.personal.map((p) => [p.id, `${p.nombre} (${RH.ROLES[p.rol] || p.rol})`])) };
    el.innerHTML =
      `<div class="mform"><label>Desde <input id="rh-d" type="date" value="${per.desde}"></label><label>Hasta <input id="rh-h" type="date" value="${per.hasta}"></label><button class="btn" id="rh-per">Cambiar período</button><button class="btn" id="rh-xlsx">Exportar nómina a Excel</button><button class="btn" id="rh-cerrar">Cerrar RRHH</button> ${CONF}</div>` +
      `<div class="mkrow">${kpi('Nómina del período', usd(nom.total, 0), `${nom.filas.length} personas`)}${kpi('Comisiones del mes', usd(com.reduce((s, c) => s + c.total, 0), 0), 'sobre lo cobrado')}${kpi('Recargo hora extra', `${fnum(cfg.recargo_extra_pct)} %`, 'lo define Dirección')}</div>` +
      seccion('Cuadrillas por obra', `<p class="mhint">La cuadrilla cambia de una obra a otra: cada persona se asigna a una obra con fechas. Las horas de obra solo se aceptan de quien está en esa cuadrilla.</p>` + tabla([
        { l: 'Obra', v: (a) => proyectos[a.obra_id] || a.obra_id }, { l: 'Persona', v: (a) => nombre(S, a.persona_id) }, { l: 'Rol', v: (a) => RH.ROLES[a.rol] || a.rol }, { l: 'Desde', v: (a) => fecha(a.desde) }, { l: 'Hasta', v: (a) => (a.hasta ? fecha(a.hasta) : 'en curso') },
        { l: '', html: (a) => (a.hasta ? '' : `<button class="btn rh-fin" data-id="${a.id}">Sacar de la obra</button>`) },
      ], S.asignaciones || []) + `<div class="mform"><label>Obra ${sel('as-obra', Object.fromEntries(obras.map((o) => [o.id, `${o.id} · ${o.obra}`])), obras[0]?.id)}</label><label>Persona ${sel('as-p', personasOpts, '')}</label><label>Rol ${sel('as-rol', RH.ROLES, 'techador')}</label><label>Desde <input id="as-d" type="date" value="${ctx.hoy}"></label><button class="btn" id="as-ok">Asignar</button></div>`) +
      seccion('Horas por persona y proyecto', tabla([
        { l: 'Fecha', v: (h) => fecha(h.fecha) }, { l: 'Persona', v: (h) => nombre(S, h.persona_id) }, { l: 'Proyecto', v: (h) => proyectos[h.proyecto] || h.proyecto }, { l: 'Horas', num: 1, v: (h) => fnum(h.horas, 1) }, { l: 'Extra', num: 1, v: (h) => fnum(h.horas_extra, 1) }, { l: 'Nota', v: (h) => h.nota || '' },
        { l: '', html: (h) => `<button class="btn rh-ed" data-id="${h.id}">Modificar</button>` },
      ], (S.horas || []).filter((h) => C.enPeriodo(h.fecha, per.desde, per.hasta)).slice().reverse()) + `<div class="mform"><label>Fecha <input id="hr-f" type="date" value="${ctx.hoy}"></label><label>Persona ${sel('hr-p', personasOpts, '')}</label><label>Proyecto ${sel('hr-pr', proyectos, 'Planta')}</label><label>Horas <input id="hr-h" type="number" min="0" step="0.5" value="8"></label><label>Extra <input id="hr-e" type="number" min="0" step="0.5" value="0"></label><button class="btn primary" id="hr-ok">Cargar horas</button></div>`) +
      seccion('Pago de nómina del período', tabla([
        { l: 'Persona', v: (f) => f.persona.nombre }, { l: 'Rol', v: (f) => RH.ROLES[f.persona.rol] || f.persona.rol }, { l: 'Tarifa/h', num: 1, html: (f) => `<input type="number" class="rh-tar" data-id="${f.persona.id}" value="${f.persona.tarifa_hora_usd || ''}" min="0" step="0.1" style="width:80px" aria-label="Tarifa por hora">` },
        { l: 'Horas', num: 1, v: (f) => fnum(f.normales, 1) }, { l: 'Extra', num: 1, v: (f) => fnum(f.extra, 1) }, { l: 'Por proyecto', v: (f) => Object.entries(f.porProyecto).map(([k, v]) => `${k}: ${usd(v, 0)}`).join(' · ') }, { l: 'A pagar', num: 1, html: (f) => `<b>${usd(f.pago)}</b>` },
      ], nom.filas, 'Sin horas en el período.') + `<div class="mform"><label>Recargo hora extra % <input id="rh-rec" type="number" min="0" value="${cfg.recargo_extra_pct}"></label><button class="btn" id="rh-guardar-tar">Guardar tarifas y recargo</button></div>` + (nom.sinTarifa.length ? `<p class="mhint">${pill('Sin tarifa', 'ambar')} ${esc(nom.sinTarifa.join(', '))}</p>` : '')) +
      seccion('Comisiones de ventas (por conversión, sobre lo cobrado)', `<p class="mhint">La comisión cuenta cuando el cliente paga. Cada vendedor tiene su porcentaje y, si su conversión llega al umbral, un bono adicional. Lo ajusta Dirección.</p>` + tabla([
        { l: 'Vendedor', v: (c) => nombre(S, c.vendedor) }, { l: 'Ofertas cerradas', num: 1, k: 'ofertasCerradas' }, { l: 'Ganadas', num: 1, k: 'ganadas' }, { l: 'Conversión', num: 1, v: (c) => (c.conversion == null ? '—' : fnum(c.conversion) + ' %') }, { l: 'Cobrado', num: 1, v: (c) => usd(c.cobrado, 0) },
        { l: '% comisión', num: 1, html: (c) => `<input type="number" class="rh-pct" data-v="${c.vendedor}" value="${(cfg.reglas[c.vendedor] || {}).pct ?? ''}" min="0" step="0.1" style="width:64px" aria-label="Porcentaje">` },
        { l: 'Bono % si conv. ≥', num: 1, html: (c) => `<input type="number" class="rh-bono" data-v="${c.vendedor}" value="${(cfg.reglas[c.vendedor] || {}).bono_pct ?? ''}" min="0" step="0.1" style="width:56px" aria-label="Bono"> / <input type="number" class="rh-umb" data-v="${c.vendedor}" value="${(cfg.reglas[c.vendedor] || {}).umbral_conversion ?? ''}" min="0" max="100" style="width:56px" aria-label="Umbral"> %` },
        { l: 'Comisión', num: 1, v: (c) => usd(c.comision, 0) }, { l: 'Bono', num: 1, v: (c) => usd(c.bono, 0) }, { l: 'Total', num: 1, html: (c) => `<b>${usd(c.total, 0)}</b>` },
      ], com) + '<div class="mform"><button class="btn" id="rh-guardar-com">Guardar porcentajes</button></div>');

    el.querySelector('#rh-cerrar').addEventListener('click', () => { S._rrhhAbierta = false; ctx.refrescar(); });
    el.querySelector('#rh-per').addEventListener('click', () => { S._rhPer = { desde: el.querySelector('#rh-d').value, hasta: el.querySelector('#rh-h').value }; ctx.refrescar(); });
    el.querySelector('#as-ok').addEventListener('click', () => {
      const a = { id: C.siguienteId('AS', (S.asignaciones || []).map((x) => x.id), ctx.hoy), obra_id: el.querySelector('#as-obra').value, persona_id: el.querySelector('#as-p').value, rol: el.querySelector('#as-rol').value, desde: el.querySelector('#as-d').value };
      const err = RH.validarAsignacion(a, S.asignaciones || []);
      if (err.length) return ctx.toast(err.join(' '));
      ctx.guardar('asignaciones', a); ctx.refrescar();
    });
    on(el, '.rh-fin', 'click', (e) => { const a = S.asignaciones.find((x) => x.id === e.target.dataset.id); a.hasta = ctx.hoy; ctx.audit({ accion: 'editar', area: 'rrhh', tabla: 'RRHH_Asignaciones', ref: a.id, detalle: `Sale de ${a.obra_id}` }); ctx.refrescar(); });
    el.querySelector('#hr-ok').addEventListener('click', () => {
      const h = { id: C.siguienteId('HR', (S.horas || []).map((x) => x.id), ctx.hoy), fecha: el.querySelector('#hr-f').value, persona_id: el.querySelector('#hr-p').value, proyecto: el.querySelector('#hr-pr').value, horas: C.num(el.querySelector('#hr-h').value), horas_extra: C.num(el.querySelector('#hr-e').value), cargado_por: ctx.usuario };
      const err = RH.validarHoras(h, { asignaciones: S.asignaciones || [] });
      if (err.length) return ctx.toast(err.join(' '));
      ctx.guardar('horas', h); ctx.refrescar();
    });
    on(el, '.rh-ed', 'click', async (e) => {
      const h = S.horas.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Modificar horas · ${nombre(S, h.persona_id)} · ${fecha(h.fecha)}`, [{ id: 'proyecto', l: 'Proyecto', opciones: proyectos, valor: h.proyecto }, { id: 'horas', l: 'Horas', tipo: 'number', valor: h.horas }, { id: 'horas_extra', l: 'Horas extra', tipo: 'number', valor: h.horas_extra }, { id: 'nota', l: 'Motivo del cambio', valor: '' }]);
      if (!r) return;
      const nuevo = { ...h, proyecto: r.proyecto, horas: C.num(r.horas), horas_extra: C.num(r.horas_extra), nota: r.nota };
      const err = RH.validarHoras(nuevo, { asignaciones: S.asignaciones || [] });
      if (err.length) return ctx.toast(err.join(' '));
      if (!r.nota.trim()) return ctx.toast('Indique el motivo del cambio.');
      ctx.audit({ accion: 'editar', area: 'rrhh', tabla: 'RRHH_Horas', ref: h.id, detalle: `${h.proyecto} ${h.horas}+${h.horas_extra} → ${nuevo.proyecto} ${nuevo.horas}+${nuevo.horas_extra}: ${r.nota}` });
      Object.assign(h, nuevo); ctx.refrescar();
    });
    el.querySelector('#rh-guardar-tar').addEventListener('click', () => {
      el.querySelectorAll('.rh-tar').forEach((x) => { const p = S.personal.find((y) => y.id === x.dataset.id); if (String(p.tarifa_hora_usd ?? '') !== x.value) { p.tarifa_hora_usd = C.num(x.value); ctx.audit({ accion: 'editar', area: 'rrhh', tabla: 'RRHH_Personal', ref: p.id, detalle: 'Tarifa por hora modificada' }); } });
      S.rrhhConfig = { ...cfg, recargo_extra_pct: C.num(el.querySelector('#rh-rec').value) };
      ctx.refrescar();
    });
    el.querySelector('#rh-guardar-com').addEventListener('click', () => {
      const reglas = { ...cfg.reglas };
      el.querySelectorAll('.rh-pct').forEach((x) => { const v = x.dataset.v; reglas[v] = { pct: C.num(x.value), bono_pct: C.num(el.querySelector(`.rh-bono[data-v="${v}"]`).value), umbral_conversion: C.num(el.querySelector(`.rh-umb[data-v="${v}"]`).value) }; });
      S.rrhhConfig = { ...cfg, reglas };
      ctx.audit({ accion: 'editar', area: 'rrhh', tabla: 'Config', ref: 'comisiones', detalle: 'Porcentajes de comisión modificados' });
      ctx.refrescar();
    });
    el.querySelector('#rh-xlsx').addEventListener('click', () => ctx.exportarArchivo('rrhh', 'Excel', (marca) => ({
      nombre: `Nomina-${per.desde}-a-${per.hasta}.xlsx`, tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      datos: EX.xlsx([
        { nombre: 'Nómina', filas: [[marca], [`Nómina del ${fecha(per.desde)} al ${fecha(per.hasta)} · recargo extra ${cfg.recargo_extra_pct} %`], ['Persona', 'Rol', 'Tarifa/h US$', 'Horas', 'Horas extra', 'A pagar US$', 'Detalle por proyecto'], ...nom.filas.map((f) => [f.persona.nombre, RH.ROLES[f.persona.rol] || f.persona.rol, C.num(f.persona.tarifa_hora_usd), f.normales, f.extra, f.pago, Object.entries(f.porProyecto).map(([k, v]) => `${k}: ${v}`).join('; ')]), [], ['Total', '', '', '', '', nom.total]], negritas: [2], anchos: [28, 20, 12, 10, 10, 14, 50] },
        { nombre: 'Comisiones', filas: [[marca], ['Vendedor', 'Ofertas cerradas', 'Ganadas', 'Conversión %', 'Cobrado US$', '% comisión', 'Comisión US$', 'Bono US$', 'Total US$'], ...com.map((c) => [nombre(S, c.vendedor), c.ofertasCerradas, c.ganadas, c.conversion, c.cobrado, c.pct, c.comision, c.bono, c.total])], negritas: [1], anchos: [24, 14, 10, 12, 14, 12, 14, 12, 12] },
      ]),
    })));
  }

  // =================================================================== MARKETING: entrada por correo y WhatsApp
  function vistaMarketing(el, S, ctx) {
    V.vistaMarketing3(el, S, ctx);
    const chat = S._wa || { estado: null, mensajes: [{ de: 'cliente', t: 'Buenas tardes, quisiera información' }] };
    if (!chat.estado) { const r = CA.whatsapp(null, chat.mensajes[0].t, { telefono: '0414-5551234', fecha: ctx.hoy }); chat.estado = r.estado; chat.mensajes.push({ de: 'sistema', t: r.respuesta }); S._wa = chat; }
    const auto = CA.autorespuestaCorreo({ nombre: 'Sr. Pérez' });
    const d = document.createElement('div');
    d.innerHTML = seccion('Entrada de clientes por WhatsApp y correo (simulador)', `<p class="mhint">Así respondería el asistente de WhatsApp. Pregunta lo básico y deja el contacto en el CRM como «Sin revisar» (pendiente de cualificar) con su teléfono. Si el cliente pide hablar con una persona, pasa a un comercial.</p>
      <div class="mwa"><div class="mwa-c">${chat.mensajes.map((m) => `<div class="mwa-m ${m.de}">${esc(m.t)}</div>`).join('')}</div>${chat.estado.fin ? '<div class="mform"><button class="btn" id="wa-reset">Nueva conversación</button></div>' : '<div class="mform"><label class="grow">Mensaje del cliente <input id="wa-in" placeholder="Escriba como si fuera el cliente"></label><button class="btn primary" id="wa-ok">Enviar</button></div>'}</div>
      <h4 style="margin:16px 0 4px">Respuesta automática por correo</h4><p class="mhint">Llega al instante a quien escriba a la dirección comercial; el contacto queda en el CRM como pendiente de cualificar.</p><pre class="mpre">${esc(`Asunto: ${auto.asunto}\n\n${auto.cuerpo}`)}</pre>`);
    el.appendChild(d);
    const enviar = () => {
      const t = d.querySelector('#wa-in').value.trim(); if (!t) return;
      chat.mensajes.push({ de: 'cliente', t });
      const r = CA.whatsapp(chat.estado, t, { telefono: '0414-5551234', fecha: ctx.hoy });
      chat.estado = r.estado; chat.mensajes.push({ de: 'sistema', t: r.respuesta });
      if (r.lead) { ctx.guardar('leads', { ...r.lead, id: C.siguienteId('L', S.leads.map((x) => x.id), ctx.hoy) }); ctx.toast('Lead creado en el CRM como «Sin revisar».'); }
      ctx.refrescar();
      setTimeout(() => document.querySelector('#wa-in')?.focus(), 0);
    };
    d.querySelector('#wa-ok')?.addEventListener('click', enviar);
    d.querySelector('#wa-in')?.addEventListener('keydown', (e) => e.key === 'Enter' && enviar());
    d.querySelector('#wa-reset')?.addEventListener('click', () => { S._wa = null; ctx.refrescar(); });
  }

  Object.assign(root.VistasModulos, { vistaSeguridad, vistaRrhh, vistaMarketing4: vistaMarketing });
})(typeof self !== 'undefined' ? self : this);
