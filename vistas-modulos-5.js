'use strict';
// Pantallas del bloque 7 (reorganización del menú): Ventas con leads, ofertas y pedidos filtrables y dibujos;
// Marketing y post venta juntos; Compras con órdenes por enviar; Calidad y Mantenimiento modificables;
// seguridad en obra; RRHH y normativa (personal, recordatorios y nómina confidencial); IT con Accesos.
(function (root) {
  const C = root.Comun, V = root.VistasModulos, AC = root.AccesoCore, CY = root.CicloCore, CAL = root.CalidadCore, MAN = root.MantenimientoCore,
    RH = root.RrhhCore, AV = root.AvisosCore;
  const esc = V.esc;
  const fnum = (x, d = 0) => (x == null || x === '' || Number.isNaN(x) ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const usd = (x, d = 0) => (x == null || x === '' ? '—' : 'US$ ' + fnum(x, d));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const pill = (t, tono = '') => `<span class="mpill ${tono}">${esc(t)}</span>`;
  const kpi = (l, v, sub = '', tono = '') => `<div class="mk ${tono}"><div class="mk-l">${esc(l)}</div><div class="mk-v num">${v}</div>${sub ? `<div class="mk-s">${esc(sub)}</div>` : ''}</div>`;
  const seccion = (t, cuerpo, extra = '') => `<section class="card msec"><div class="msec-h"><h3>${esc(t)}</h3>${extra}</div>${cuerpo}</section>`;
  const on = (el, s, ev, fn) => el.querySelectorAll(s).forEach((x) => x.addEventListener(ev, fn));
  function tabla(cols, filas, vacio = 'Sin registros.') {
    if (!filas.length) return `<div class="mvacio">${esc(vacio)}</div>`;
    return `<div class="tablewrap"><table class="mtab"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'r' : ''}">${c.th || esc(c.l)}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${cols.map((c) => `<td class="${c.num ? 'r num' : ''}">${c.html ? c.html(f) : esc(c.v ? c.v(f) : f[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const CONF = '<span class="mconf">Confidencial · solo Dirección</span>';
  const nombre = (S, id) => (S.usuarios.find((u) => u.id === id) || (S.personal || []).find((p) => p.id === id) || {}).nombre || id || '—';
  const sigId = (lista, pref, hoy) => C.siguienteId(pref, lista.map((x) => x.id), hoy);
  const bloque = (titulo, sub = '') => { const d = document.createElement('div'); d.className = 'mbloque'; d.innerHTML = `<h2>${esc(titulo)}</h2>${sub ? `<p class="mhint">${esc(sub)}</p>` : ''}`; return d; };

  // =================================================================== VENTAS
  function vistaVentas(el, S, ctx) {
    el.innerHTML = '';
    // 1. Leads: única entrada (briefing y calificación). Se pinta en su sitio y se oculta lo que es de Marketing,
    //    para que los botones de cada parte sigan funcionando.
    const leads = bloque('Leads', 'Todos los contactos nuevos entran aquí: por la web, el correo, WhatsApp, ferias o el teléfono.');
    const lc = document.createElement('div');
    leads.appendChild(lc);
    V.vistaMarketing3(lc, S, ctx);
    const quiero = ['Calificar leads', 'Nuevo lead con briefing'];
    lc.querySelectorAll('.mkrow').forEach((n) => { if (!n.closest('section')) n.style.display = 'none'; });
    lc.querySelectorAll('section.msec').forEach((sec) => {
      const t = sec.querySelector('h3')?.textContent || '';
      if (!quiero.includes(t)) { sec.style.display = 'none'; return; }
      if (t === 'Calificar leads') { sec.querySelector('h3').textContent = 'Leads: calificar y dar seguimiento'; return; }
      // El formulario queda plegado para que la lista de leads esté a la vista.
      const abierto = !!S._leadAbierto;
      const h = sec.querySelector('.msec-h');
      [...sec.children].forEach((n) => { if (n !== h) n.style.display = abierto ? '' : 'none'; });
      h.insertAdjacentHTML('beforeend', `<button class="btn ld-tog">${abierto ? 'Ocultar' : 'Añadir lead'}</button>`);
      h.querySelector('.ld-tog').addEventListener('click', () => { S._leadAbierto = !abierto; ctx.refrescar(); });
    });
    lc.querySelectorAll('.mgrid2').forEach((g) => { if (![...g.querySelectorAll('section.msec')].some((x) => x.style.display !== 'none')) g.style.display = 'none'; });
    el.appendChild(leads);
    // 2. Ofertas, pedidos, clientes e indicadores (con filtros).
    const vb = bloque('Ofertas, pedidos y clientes');
    const v = document.createElement('div');
    V.vistaVentas3(v, S, ctx);
    vb.appendChild(v);
    el.appendChild(vb);
    // 3. Dibujos para las ofertas.
    if (AC.puede(ctx.yo(), 'planos') || AC.puede(ctx.yo(), 'ventas')) {
      const db = bloque('Dibujos para ofertas', 'Visualizador de cubiertas y planos o fotos que mandan los clientes. Al integrar con Centrolit Gestión, irá dentro del cotizador de cada oferta.');
      const d = document.createElement('div');
      V.vistaPlanos(d, S, ctx);
      db.appendChild(d);
      el.appendChild(db);
    }
  }

  // =================================================================== MARKETING Y POST VENTA
  function vistaMarketingPostventa(el, S, ctx) {
    el.innerHTML = '';
    const yo = ctx.yo();
    if (AC.puede(yo, 'marketing')) {
      const b = bloque('Marketing', 'Los leads se cargan y califican en Ventas.');
      const c = document.createElement('div');
      b.appendChild(c);
      el.appendChild(b);
      V.vistaMarketing3(c, S, ctx);
      const ml = c.querySelector('#mk-leads'); if (ml) ml.style.display = 'none';
      c.querySelectorAll('section.msec').forEach((sec) => { if ((sec.querySelector('h3')?.textContent || '') === 'Nuevo lead con briefing') sec.style.display = 'none'; });
    }
    if (AC.puede(yo, 'postventa')) {
      const b = bloque('Post venta');
      const d = document.createElement('div');
      V.vistaPostventa(d, S, ctx);
      b.appendChild(d);
      const R = (S.recordatoriosPV || []).slice().sort((a, c) => String(a.fecha).localeCompare(c.fecha));
      const r = document.createElement('div');
      r.innerHTML = seccion('Recordatorios de post venta (añadidos a mano)', tabla([
        { l: 'Fecha', html: (x) => `${fecha(x.fecha)} ${x.estado === 'pendiente' && x.fecha < ctx.hoy ? pill('atrasado', 'rojo') : x.estado === 'pendiente' && x.fecha === ctx.hoy ? pill('hoy', 'ambar') : ''}` },
        { l: 'Cliente', k: 'cliente' }, { l: 'Pedido', v: (x) => x.pedido_ref || '—' }, { l: 'Qué hacer', k: 'motivo' }, { l: 'Responsable', v: (x) => nombre(S, x.responsable) },
        { l: 'Estado', html: (x) => (x.estado === 'hecho' ? pill('Hecho', 'verde') : pill('Pendiente', 'ambar')) },
        { l: '', html: (x) => (x.estado === 'pendiente' && ctx.puedeEditar('postventa') ? `<button class="btn pv-ok" data-id="${x.id}">Hecho</button>` : '') },
      ], R, 'Sin recordatorios manuales.') + (ctx.puedeEditar('postventa') ? `<div class="mform"><label>Fecha <input id="pv-f" type="date" value="${ctx.hoy}"></label><label>Cliente <input id="pv-c" list="pv-clientes"></label><datalist id="pv-clientes">${S.clientes.map((c) => `<option value="${esc(c.nombre)}">`).join('')}</datalist><label>Pedido <input id="pv-p" style="width:110px"></label><label class="grow">Qué hacer <input id="pv-m" placeholder="Ej.: llamar para revisar la cumbrera tras las lluvias"></label><button class="btn" id="pv-add">Añadir recordatorio</button></div>` : ''));
      b.appendChild(r);
      el.appendChild(b);
      r.querySelector('#pv-add')?.addEventListener('click', () => {
        const g = (id) => r.querySelector(id).value.trim();
        if (!g('#pv-c') || !g('#pv-m')) return ctx.toast('Indique el cliente y qué hacer.');
        ctx.guardar('recordatoriosPV', { id: sigId(S.recordatoriosPV || [], 'RP', ctx.hoy), fecha: g('#pv-f'), cliente: g('#pv-c'), pedido_ref: g('#pv-p'), motivo: g('#pv-m'), responsable: ctx.usuario, estado: 'pendiente' });
        ctx.refrescar();
      });
      on(r, '.pv-ok', 'click', (e) => { const x = S.recordatoriosPV.find((y) => y.id === e.target.dataset.id); x.estado = 'hecho'; x.hecho_en = ctx.hoy; (S.avisos || []).filter((a) => a.ref === x.id).forEach((a) => { a.estado = 'resuelto'; }); ctx.audit({ accion: 'editar', area: 'postventa', tabla: 'Postventa_Recordatorios', ref: x.id, detalle: 'Hecho' }); ctx.refrescar(); });
    }
  }

  // =================================================================== COMPRAS Y PROVEEDORES
  async function prepararCorreoOC(S, ctx, id) {
    const oc = S.ordenesCompra.find((o) => o.id === id);
    const provs = S.proveedores.filter((p) => !oc.proveedor || p.nombre === oc.proveedor);
    const r = await ctx.formulario(`Orden de compra ${oc.id}`, [
      { id: 'proveedor', l: 'Proveedor', opciones: Object.fromEntries((provs.length ? provs : S.proveedores).map((p) => [p.nombre, p.nombre])), valor: oc.proveedor || '' },
      { id: 'fecha_prometida', l: 'Fecha de entrega prometida', tipo: 'date', valor: oc.fecha_requerida || '' },
    ], { texto: 'Al aceptar se muestra el borrador del correo. El sistema no lo envía: cópielo a su correo, revíselo y envíelo usted.' });
    if (!r) return;
    const prov = S.proveedores.find((p) => p.nombre === r.proveedor) || {};
    const m = CY.correoProveedor({ ...oc, fecha_requerida: r.fecha_prometida || oc.fecha_requerida }, prov, { firmante: ctx.yo().nombre });
    const ok = await ctx.formulario('Borrador para el proveedor', [{ id: 'cuerpo', l: `Para: ${m.para || '(sin correo en la ficha del proveedor)'} · Asunto: ${m.asunto}`, tipo: 'area', valor: m.cuerpo }], { aceptar: 'Ya lo envié: marcar como enviada', texto: 'Copie el texto y envíelo desde su correo. Marque como enviada solo cuando lo haya hecho.' });
    if (!ok) return;
    Object.assign(oc, { proveedor: r.proveedor, fecha_prometida: r.fecha_prometida, estado: 'enviada', enviada_en: ctx.hoy, enviada_por: ctx.usuario });
    (S.avisos || []).filter((a) => a.tipo === 'oc_creada' && a.estado !== 'resuelto' && !S.ordenesCompra.some((o) => o.pedido_ref === a.ref && o.estado === 'por_aprobar')).forEach((a) => { a.estado = 'resuelto'; });
    ctx.audit({ accion: 'editar', area: 'proveedores', tabla: 'Ordenes_Compra', ref: oc.id, detalle: `Enviada a ${r.proveedor}` });
    ctx.refrescar();
  }
  function vistaProveedores(el, S, ctx) {
    const porEnviar = S.ordenesCompra.filter((o) => o.estado === 'por_aprobar');
    const enCurso = S.ordenesCompra.filter((o) => ['enviada', 'confirmada', 'parcial'].includes(o.estado));
    const atras = CY.ocAtrasadas(S.ordenesCompra, ctx.hoy);
    el.innerHTML = `<div class="mkrow">${kpi('Órdenes por enviar', fnum(porEnviar.length), 'borrador listo', porEnviar.length ? 'warn' : '')}${kpi('En camino', fnum(enCurso.length), atras.length ? `${atras.length} atrasada(s)` : 'ninguna atrasada', atras.length ? 'warn' : '')}</div>` +
      seccion('Órdenes de compra por enviar', `<p class="mhint">Las crea el sistema cuando falta material para un pedido o cuando un artículo baja del mínimo. Revise el borrador y envíelo desde su correo.</p>` + tabla([
        { l: 'N.º', k: 'id' }, { l: 'Fecha', v: (o) => fecha(o.fecha) }, { l: 'Artículo', k: 'descripcion' }, { l: 'Cantidad', num: 1, v: (o) => `${fnum(o.cantidad)} ${o.unidad}` }, { l: 'Pedido', v: (o) => o.pedido_ref || 'Reposición' },
        { l: 'Se necesita', v: (o) => fecha(o.fecha_requerida) }, { l: 'Proveedor sugerido', v: (o) => o.proveedor || '—' },
        { l: '', html: (o) => (ctx.puedeEditar('proveedores') ? `<button class="btn primary oc-mail5" data-id="${o.id}">Preparar correo</button>` : '') },
      ], porEnviar, 'No hay órdenes por enviar.')) +
      seccion('En camino', tabla([{ l: 'N.º', k: 'id' }, { l: 'Artículo', k: 'descripcion' }, { l: 'Proveedor', v: (o) => o.proveedor || '—' }, { l: 'Llega', html: (o) => { const a = atras.find((x) => x.oc.id === o.id); return `${fecha(o.fecha_prometida || o.fecha_requerida)}${a ? ' ' + pill(`${a.dias} d de atraso`, 'rojo') : ''}`; } }, { l: 'Estado', v: (o) => CY.ESTADOS_OC[o.estado] }], enCurso, 'Nada en camino.') + '<p class="mhint">La entrada de la mercancía la da Inventarios (con documento y testigo).</p>') +
      '<div id="prov-base"></div>';
    V.vistaProveedores(el.querySelector('#prov-base'), S, ctx);
    on(el, '.oc-mail5', 'click', (e) => prepararCorreoOC(S, ctx, e.target.dataset.id));
  }

  // =================================================================== CALIDAD (modificar y resolver)
  function vistaCalidad(el, S, ctx) {
    const abiertas = S.incidencias.filter((i) => i.estado !== 'cerrada').sort((a, b) => String(b.fecha).localeCompare(a.fecha));
    const editar = ctx.puedeEditar('calidad');
    el.innerHTML = seccion('Seguimiento de incidencias abiertas', `<p class="mhint">Se pueden completar después de abrirlas, por ejemplo cuando se sabe cuánto costó el repuesto. Para darlas por resueltas hacen falta la causa raíz y la comprobación de que la acción funcionó.</p>` + tabla([
      { l: 'N.º', k: 'id' }, { l: 'Fecha', v: (i) => fecha(i.fecha) }, { l: 'Qué pasó', k: 'descripcion' }, { l: 'Causa', v: (i) => CAL.CAUSAS[i.causa] || '—' },
      { l: 'Impacto', num: 1, html: (i) => (C.num(i.impacto_usd) ? usd(i.impacto_usd) : pill('sin costo aún', 'ambar')) }, { l: 'Estado', html: (i) => pill(CAL.ESTADOS[i.estado] || i.estado, 'azul') },
      { l: '', html: (i) => (editar ? `<button class="btn cal-mod" data-id="${i.id}">Modificar</button> <button class="btn primary cal-res" data-id="${i.id}">Resuelta</button>` : '') },
    ], abiertas, 'No hay incidencias abiertas.')) + '<div id="cal-base"></div>';
    V.vistaCalidad(el.querySelector('#cal-base'), S, ctx);
    const guardar = (inc, nuevo, detalle) => {
      const err = CAL.validar(nuevo);
      if (err.length) return ctx.toast(err.join(' '));
      Object.assign(inc, nuevo);
      ctx.audit({ accion: 'editar', area: 'calidad', tabla: 'Calidad_Incidencias', ref: inc.id, detalle });
      ctx.refrescar();
    };
    on(el, '.cal-mod', 'click', async (e) => {
      const i = S.incidencias.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Modificar ${i.id}`, [
        { id: 'descripcion', l: 'Qué pasó', valor: i.descripcion }, { id: 'causa', l: 'Causa', opciones: CAL.CAUSAS, valor: i.causa },
        { id: 'severidad', l: 'Severidad', opciones: CAL.SEVERIDAD, valor: i.severidad }, { id: 'impacto_usd', l: 'Impacto US$ (repuestos, reposición, mano de obra)', tipo: 'number', valor: i.impacto_usd },
        { id: 'accion', l: 'Acción correctiva', valor: i.accion || '' }, { id: 'estado', l: 'Estado', opciones: Object.fromEntries(Object.entries(CAL.ESTADOS).filter(([k]) => k !== 'cerrada')), valor: i.estado },
      ]);
      if (!r) return;
      guardar(i, { ...i, ...r, impacto_usd: C.num(r.impacto_usd) }, `Modificada (impacto US$ ${C.num(r.impacto_usd)})`);
    });
    on(el, '.cal-res', 'click', async (e) => {
      const i = S.incidencias.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Dar por resuelta ${i.id}`, [
        { id: 'causa_raiz', l: 'Causa raíz', valor: i.causa_raiz || '' }, { id: 'accion', l: 'Acción tomada', valor: i.accion || '' },
        { id: 'eficacia', l: 'Cómo se comprobó que funcionó', valor: i.eficacia || '' }, { id: 'impacto_usd', l: 'Impacto final US$', tipo: 'number', valor: i.impacto_usd },
      ]);
      if (!r) return;
      guardar(i, { ...i, ...r, impacto_usd: C.num(r.impacto_usd), estado: 'cerrada', fecha_cierre: ctx.hoy }, 'Resuelta');
    });
  }

  // =================================================================== MANTENIMIENTO
  function vistaMantenimiento(el, S, ctx) {
    const dir = ctx.esDirector();
    const editar = ctx.puedeEditar('mantenimiento');
    const eq = (c) => (S.equipos.find((e) => e.codigo === c) || {}).nombre || c;
    const pend = S.ordenesMant.filter((o) => o.estado === 'pendiente').sort((a, b) => String(a.fecha_programada).localeCompare(b.fecha_programada));
    const incum = S.ordenesMant.filter((o) => o.estado === 'incumplida');
    const k = MAN.kpis({ equipos: S.equipos, ordenes: S.ordenesMant, hoy: ctx.hoy });
    const tipos = { mensual: 'Preventivo mensual', trimestral: 'Preventivo trimestral', correctivo: 'Correctivo', otro: 'Otro' };
    el.innerHTML =
      `<div class="mkrow">${kpi('Programados', fnum(pend.length), `${pend.filter((o) => o.fecha_programada <= C.sumarDias(ctx.hoy, 7)).length} esta semana`)}${kpi('Fuera de plazo', fnum(pend.filter((o) => o.fuera_plazo).length), 'reprogramados por incumplimiento', pend.some((o) => o.fuera_plazo) ? 'warn' : '')}${kpi('Incumplidos', fnum(incum.length), 'no se hicieron en su fecha', incum.length ? 'warn' : '')}${kpi('Cumplimiento preventivo', k.cumplimientoPreventivo == null ? '—' : fnum(k.cumplimientoPreventivo) + ' %')}</div>` +
      seccion('Mantenimientos programados', `<p class="mhint">La fecha se puede mover hasta ${MAN.MAX_REPROGRAMACION_DIAS} días desde la original. Si llega la fecha y no se hizo, queda como <b>incumplido</b> y se crea una nueva línea <b>fuera de plazo</b>. Lo vencido solo lo modifica Dirección.</p>` + tabla([
        { l: 'Fecha', html: (o) => `${fecha(o.fecha_programada)} ${o.fuera_plazo ? pill('fuera de plazo', 'rojo') : o.fecha_programada === ctx.hoy ? pill('hoy', 'ambar') : ''}${o.fecha_original && o.fecha_original !== o.fecha_programada ? `<div class="mhint" style="margin:0">original ${fecha(o.fecha_original)}</div>` : ''}` },
        { l: 'Máquina o molde', v: (o) => `${o.equipo} · ${eq(o.equipo)}` }, { l: 'Tipo', v: (o) => tipos[o.tipo] || o.tipo }, { l: 'Prioridad', html: (o) => pill(o.prioridad || 'media', o.prioridad === 'alta' ? 'rojo' : o.prioridad === 'baja' ? '' : 'ambar') }, { l: 'Nota', v: (o) => o.nota || '—' },
        { l: '', html: (o) => (editar ? `<button class="btn mt-rep" data-id="${o.id}">Cambiar fecha</button> <button class="btn primary mt-hecho" data-id="${o.id}">Hecho</button>` : '') },
      ], pend, 'No hay mantenimientos programados.') + (editar ? `<div class="mform"><label>Máquina o molde <select id="mp-eq">${S.equipos.map((e) => `<option value="${e.codigo}">${esc(e.codigo)} · ${esc(e.nombre)}</option>`).join('')}</select></label><label>Tipo <select id="mp-t">${Object.entries(tipos).map(([k2, l]) => `<option value="${k2}">${l}</option>`).join('')}</select></label><label>Fecha <input id="mp-f" type="date" value="${ctx.hoy}"></label><label class="grow">Nota <input id="mp-n" placeholder="Qué hay que hacer"></label><button class="btn" id="mp-ok">Añadir mantenimiento</button></div>` : '')) +
      (incum.length ? seccion('Incumplidos', tabla([{ l: 'N.º', k: 'id' }, { l: 'Debía hacerse', v: (o) => fecha(o.fecha_programada) }, { l: 'Máquina o molde', v: (o) => eq(o.equipo) }, { l: 'Tipo', v: (o) => tipos[o.tipo] || o.tipo }, { l: 'Reemplazado por', v: (o) => (S.ordenesMant.find((x) => x.origen === o.id) || {}).id || '—' }, { l: '', html: (o) => (dir ? `<button class="btn mt-mod" data-id="${o.id}">Modificar (Dirección)</button>` : '') }], incum)) : '') +
      '<div id="mt-v3"></div>' +
      seccion('Intervenciones realizadas', tabla([
        { l: 'Fecha', v: (o) => fecha(o.fecha_realizada) }, { l: 'Máquina o molde', v: (o) => eq(o.equipo) }, { l: 'Motivo', v: (o) => MAN.MOTIVOS[o.motivo] || tipos[o.tipo] || o.tipo }, { l: 'Falla', v: (o) => MAN.NATURALEZA[o.naturaleza] || '—' },
        { l: 'Qué se hizo / qué falló', v: (o) => o.hallazgos || '—' }, { l: 'Parada (h)', num: 1, v: (o) => fnum(o.horas_parada) }, { l: 'Siguiente paso', v: (o) => MAN.SIGUIENTE_PASO[o.siguiente_paso] || '—' },
        ...(dir ? [{ l: 'Costo', th: 'Costo US$ <span class="mconf-s">conf.</span>', num: 1, html: (o) => (C.num(o.impacto_usd) ? usd(o.impacto_usd) : pill('sin costo', 'ambar')) }] : []),
        { l: '', html: (o) => (editar ? `<button class="btn mt-mod" data-id="${o.id}">Modificar</button>` : '') },
      ], S.ordenesMant.filter((o) => o.estado === 'hecha').slice().sort((a, b) => String(b.fecha_realizada).localeCompare(a.fecha_realizada)))) +
      seccion('Máquinas y moldes', tabla([{ l: 'Código', k: 'codigo' }, { l: 'Nombre', k: 'nombre' }, { l: 'Planta', k: 'planta' }, { l: 'Operación', v: (e) => MAN.OPERACION[e.operacion] || e.operacion }, { l: 'Criticidad', k: 'criticidad' }], S.equipos));
    // Registro de averías y gráficos (pantalla anterior), pintados en su sitio, sin su tabla ni el plan antiguo.
    const cont = el.querySelector('#mt-v3');
    V.vistaMantenimiento3(cont, S, ctx);
    cont.querySelector('#mt-base')?.remove();
    cont.querySelectorAll('section.msec').forEach((sec) => { if ((sec.querySelector('h3')?.textContent || '') === 'Intervenciones') sec.style.display = 'none'; });
    const reg = cont.querySelector('section h3');
    if (reg && reg.textContent === 'Registrar intervención') reg.textContent = 'Registrar avería o intervención no programada';

    const pedir = async (o, titulo) => ctx.formulario(titulo, [
      { id: 'hallazgos', l: 'Qué se hizo / qué falló', valor: o.hallazgos || '' }, { id: 'horas_parada', l: 'Horas de máquina parada', tipo: 'number', valor: o.horas_parada ?? 0 },
      { id: 'naturaleza', l: 'Tipo de falla (si la hubo)', opciones: { '': '—', ...MAN.NATURALEZA }, valor: o.naturaleza || '' },
      { id: 'impacto_usd', l: 'Costo US$ (repuestos, servicio) — lo ve solo Dirección', tipo: 'number', valor: o.impacto_usd ?? '' },
      { id: 'siguiente_paso', l: 'Siguiente paso', opciones: MAN.SIGUIENTE_PASO, valor: o.siguiente_paso || 'estandar' },
    ]);
    on(el, '.mt-hecho', 'click', async (e) => {
      const o = S.ordenesMant.find((x) => x.id === e.target.dataset.id);
      const r = await pedir(o, `Hecho: ${o.id} · ${eq(o.equipo)}`);
      if (!r) return;
      try { Object.assign(o, MAN.actualizarOrden(o, { ...r, horas_parada: C.num(r.horas_parada), impacto_usd: C.num(r.impacto_usd), estado: 'hecha', fecha_realizada: ctx.hoy, tecnico: ctx.yo().nombre }, { hoy: ctx.hoy, esDireccion: dir })); ctx.audit({ accion: 'editar', area: 'mantenimiento', tabla: 'Mant_Ordenes', ref: o.id, detalle: 'Hecho' }); (S.avisos || []).filter((a) => a.ref === o.id).forEach((a) => { a.estado = 'resuelto'; }); ctx.refrescar(); } catch (er) { ctx.toast(er.message); }
    });
    on(el, '.mt-mod', 'click', async (e) => {
      const o = S.ordenesMant.find((x) => x.id === e.target.dataset.id);
      const r = await pedir(o, `Modificar ${o.id} · ${eq(o.equipo)}`);
      if (!r) return;
      try { Object.assign(o, MAN.actualizarOrden(o, { ...r, horas_parada: C.num(r.horas_parada), impacto_usd: C.num(r.impacto_usd) }, { hoy: ctx.hoy, esDireccion: dir })); ctx.audit({ accion: 'editar', area: 'mantenimiento', tabla: 'Mant_Ordenes', ref: o.id, detalle: 'Modificada' }); ctx.refrescar(); } catch (er) { ctx.toast(er.message); }
    });
    on(el, '.mt-rep', 'click', async (e) => {
      const o = S.ordenesMant.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Cambiar fecha · ${o.id} · ${eq(o.equipo)}`, [{ id: 'fecha', l: `Nueva fecha (hasta ${MAN.MAX_REPROGRAMACION_DIAS} días desde ${fecha(o.fecha_original || o.fecha_programada)})`, tipo: 'date', valor: o.fecha_programada }, { id: 'motivo_cambio', l: 'Motivo del cambio', valor: '' }]);
      if (!r) return;
      if (!r.motivo_cambio.trim()) return ctx.toast('Indique el motivo del cambio.');
      try { const n = MAN.reprogramar(o, r.fecha, { hoy: ctx.hoy, esDireccion: dir }); ctx.audit({ accion: 'editar', area: 'mantenimiento', tabla: 'Mant_Ordenes', ref: o.id, detalle: `Fecha ${o.fecha_programada} → ${n.fecha_programada}: ${r.motivo_cambio}` }); Object.assign(o, n); ctx.refrescar(); } catch (er) { ctx.toast(er.message); }
    });
    el.querySelector('#mp-ok')?.addEventListener('click', () => {
      const f = el.querySelector('#mp-f').value;
      if (!f || f < ctx.hoy) return ctx.toast('Elija una fecha de hoy en adelante.');
      const t = el.querySelector('#mp-t').value;
      ctx.guardar('ordenesMant', { id: sigId(S.ordenesMant, 'OT', ctx.hoy), equipo: el.querySelector('#mp-eq').value, tipo: t, motivo: t === 'correctivo' ? 'averia' : 'preventivo', fecha_programada: f, fecha_original: f, prioridad: 'media', nota: el.querySelector('#mp-n').value || 'Añadido a mano', estado: 'pendiente', manual: true });
      ctx.refrescar();
    });
  }

  // =================================================================== INSTALACIÓN (+ seguridad en obra)
  const GRAVEDAD = { leve: 'Leve (sin baja)', moderada: 'Moderada (atención médica)', grave: 'Grave (baja o lesión importante)' };
  function vistaInstalacion(el, S, ctx) {
    const v = document.createElement('div');
    V.vistaInstalacion3(v, S, ctx);
    const obras = S.obras.filter((o) => o.estado !== 'cerrada');
    const reg = S.obrasSeguridad || [];
    const editar = ctx.puedeEditar('instalacion');
    const s = document.createElement('div');
    s.innerHTML = seccion('Seguridad en obra', `<p class="mhint">Marque si hubo un incidente o accidente de seguridad en cada obra. Se puede completar o corregir después. Un incidente avisa a RRHH y normativa (registro de accidentes).</p>` + tabla([
      { l: 'Obra', v: (o) => `${o.id} · ${o.obra}` }, { l: 'Estado de la obra', v: (o) => o.estado },
      { l: 'Seguridad', html: (o) => { const L = reg.filter((r) => r.obra_id === o.id && r.hubo === 'Sí'); return L.length ? pill(`${L.length} incidente(s)${L.some((r) => r.estado !== 'cerrado') ? ' · abierto' : ''}`, L.some((r) => r.gravedad === 'grave') ? 'rojo' : 'ambar') : reg.some((r) => r.obra_id === o.id && r.hubo === 'No') ? pill('Sin incidentes', 'verde') : pill('Sin registrar', ''); } },
      { l: '', html: (o) => (editar ? `<button class="btn so-sin" data-id="${o.id}">Sin incidentes</button> <button class="btn so-add" data-id="${o.id}">Hubo incidente</button>` : '') },
    ], obras) + (reg.some((r) => r.hubo === 'Sí') ? '<h4>Incidentes registrados</h4>' + tabla([
      { l: 'Fecha', v: (r) => fecha(r.fecha) }, { l: 'Obra', k: 'obra_id' }, { l: 'Qué pasó', k: 'descripcion' }, { l: 'Gravedad', html: (r) => pill(GRAVEDAD[r.gravedad] || r.gravedad, r.gravedad === 'grave' ? 'rojo' : 'ambar') }, { l: 'Acción', v: (r) => r.accion || '—' },
      { l: 'Estado', html: (r) => pill(r.estado === 'cerrado' ? 'Cerrado' : 'Abierto', r.estado === 'cerrado' ? 'verde' : 'ambar') }, { l: '', html: (r) => (editar ? `<button class="btn so-mod" data-id="${r.id}">Modificar</button>` : '') },
    ], reg.filter((r) => r.hubo === 'Sí').slice().reverse()) : ''));
    el.innerHTML = '';
    el.appendChild(s);
    el.appendChild(v);
    const form = (r = {}) => ctx.formulario(r.id ? `Modificar incidente ${r.id}` : 'Incidente de seguridad', [
      { id: 'fecha', l: 'Fecha', tipo: 'date', valor: r.fecha || ctx.hoy }, { id: 'descripcion', l: 'Qué pasó', valor: r.descripcion || '' },
      { id: 'gravedad', l: 'Gravedad', opciones: GRAVEDAD, valor: r.gravedad || 'leve' }, { id: 'personas', l: 'Personas afectadas', valor: r.personas || '' },
      { id: 'accion', l: 'Acción tomada', valor: r.accion || '' }, { id: 'estado', l: 'Estado', opciones: { abierto: 'Abierto', cerrado: 'Cerrado' }, valor: r.estado || 'abierto' },
    ]);
    on(s, '.so-sin', 'click', (e) => { ctx.guardar('obrasSeguridad', { id: sigId(reg, 'SO', ctx.hoy), obra_id: e.target.dataset.id, fecha: ctx.hoy, hubo: 'No', estado: 'cerrado' }); ctx.refrescar(); });
    on(s, '.so-add', 'click', async (e) => {
      const r = await form();
      if (!r) return;
      if (!r.descripcion.trim()) return ctx.toast('Describa qué pasó.');
      const x = { id: sigId(reg, 'SO', ctx.hoy), obra_id: e.target.dataset.id, hubo: 'Sí', ...r };
      ctx.guardar('obrasSeguridad', x);
      ctx.avisar([AV.crear({ area: 'rrhh', tipo: 'incidente_seguridad', ref: x.id, fecha_hora: ctx.ahoraIso, titulo: `Incidente de seguridad en ${x.obra_id} (${GRAVEDAD[x.gravedad]})`, texto: `${x.descripcion}. Revisar si corresponde notificarlo (registro de accidentes ante el organismo de salud laboral).` })]);
      ctx.refrescar();
    });
    on(s, '.so-mod', 'click', async (e) => {
      const x = reg.find((y) => y.id === e.target.dataset.id);
      const r = await form(x);
      if (!r) return;
      Object.assign(x, r);
      ctx.audit({ accion: 'editar', area: 'instalacion', tabla: 'Obras_Seguridad', ref: x.id, detalle: `Gravedad ${r.gravedad} · ${r.estado}` });
      ctx.refrescar();
    });
  }

  // =================================================================== RRHH Y NORMATIVA
  function vistaRrhh(el, S, ctx) {
    const dir = ctx.esDirector();
    // Los datos del personal los cambian Dirección y Administración.
    const editar = dir || (ctx.yo().perfil === 'administracion' && ctx.puedeEditar('rrhh'));
    const P = (S.personal || []).slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
    el.innerHTML = '';
    const b1 = bloque('Personal');
    const t = document.createElement('div');
    t.innerHTML = seccion('Equipo', tabla([
      { l: 'Nombre', k: 'nombre' }, { l: 'Función', v: (p) => p.funcion || RH.ROLES[p.rol] || '—' }, { l: 'Área o planta', v: (p) => p.area || '—' },
      { l: 'Ingreso', v: (p) => fecha(p.fecha_ingreso) }, { l: 'Antigüedad', v: (p) => RH.antiguedad(p.fecha_ingreso, ctx.hoy) || '—' }, { l: 'Horario', v: (p) => p.horario || '—' },
      { l: 'Usuario del sistema', html: (p) => { const e = estadoUsuario(S, p); return e.html + (editar && e.puedePedir ? ` <button class="btn sm pe-usr" data-id="${p.id}">Pedir usuario</button>` : ''); } },
      { l: '', html: (p) => (editar ? `<button class="btn pe-mod" data-id="${p.id}">Modificar</button>` : '') },
    ], P) + (editar ? '<div class="mform"><button class="btn" id="pe-add">Dar de alta a una persona</button></div><p class="mhint">Si la persona va a usar el sistema, marque «Necesita usuario»: IT crea la cuenta con su correo de la empresa y Dirección elige a qué áreas entra.</p>' : ''));
    b1.appendChild(t);
    el.appendChild(b1);
    const b2 = bloque('Seguridad, normativa y formación');
    const s = document.createElement('div');
    V.vistaSeguridad(s, S, ctx);
    b2.appendChild(s);
    el.appendChild(b2);
    if (dir) {
      const b3 = bloque('Nómina y comisiones');
      b3.querySelector('h2').insertAdjacentHTML('beforeend', ' ' + CONF);
      const n = document.createElement('div');
      V.vistaRrhh(n, S, ctx);
      b3.appendChild(n);
      el.appendChild(b3);
    }
    const form = (p = {}) => ctx.formulario(p.id ? `Modificar · ${p.nombre}` : 'Añadir persona', [
      { id: 'nombre', l: 'Nombre y apellido', valor: p.nombre || '' }, { id: 'rol', l: 'Función', opciones: RH.ROLES, valor: p.rol || 'ayudante' },
      { id: 'funcion', l: 'Cargo exacto (opcional)', valor: p.funcion || '' }, { id: 'area', l: 'Área o planta', valor: p.area || '' },
      { id: 'fecha_ingreso', l: 'Fecha de ingreso', tipo: 'date', valor: p.fecha_ingreso || '' }, { id: 'horario', l: 'Horario (ej.: L–V 7:00–16:00)', valor: p.horario || '' },
      ...(p.id ? [] : [{ id: 'usuario', l: '¿Necesita usuario del sistema?', opciones: { No: 'No', Sí: 'Sí: avisar a IT para crear su cuenta' }, valor: 'No' }, { id: 'correo', l: 'Correo de la empresa (si ya lo tiene)', valor: '' }]),
    ]);
    on(t, '.pe-mod', 'click', async (e) => {
      const p = S.personal.find((x) => x.id === e.target.dataset.id);
      const r = await form(p);
      if (!r) return;
      const err = RH.validarPersona(r);
      if (err.length) return ctx.toast(err.join(' '));
      Object.assign(p, r);
      ctx.audit({ accion: 'editar', area: 'rrhh', tabla: 'RRHH_Personal', ref: p.id, detalle: 'Datos de la persona modificados' });
      ctx.refrescar();
    });
    t.querySelector('#pe-add')?.addEventListener('click', async () => {
      const r = await form();
      if (!r) return;
      const err = RH.validarPersona(r);
      if (err.length) return ctx.toast(err.join(' '));
      const { usuario, correo, ...datos } = r;
      const p = { id: sigId(S.personal, 'PE', ctx.hoy), ...datos, tarifa_hora_usd: '' };
      ctx.guardar('personal', p);
      if (usuario === 'Sí') pedirUsuario(S, ctx, p, correo);
      ctx.refrescar();
    });
    on(t, '.pe-usr', 'click', async (e) => {
      const p = S.personal.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Pedir usuario · ${p.nombre}`, [{ id: 'correo', l: 'Correo de la empresa (si ya lo tiene)', valor: '' }], { texto: 'IT recibe el aviso y crea la cuenta. Después Dirección elige sus accesos.', aceptar: 'Enviar a IT' });
      if (!r) return;
      pedirUsuario(S, ctx, p, r.correo);
      ctx.refrescar();
    });
  }
  // Usuario del sistema de una persona del personal: activo, esperando a IT, esperando accesos, o ninguno.
  function estadoUsuario(S, p) {
    const u = S.usuarios.find((x) => x.persona_id === p.id || x.id === p.id);
    const sol = (S.solicitudesUsuario || []).find((x) => x.persona_id === p.id && x.estado !== 'completa');
    if (sol) return { html: sol.estado === 'pendiente_it' ? pill('Esperando a IT', 'ambar') : pill('Esperando accesos de Dirección', 'ambar') };
    if (u) return { html: u.activo === 'No' ? pill('Sin acceso', 'rojo') : pill('Activo', 'verde') };
    return { html: '<span class="mhint">—</span>', puedePedir: true };
  }
  function pedirUsuario(S, ctx, persona, correo) {
    const sol = { ...AC.solicitarUsuario(persona, { correo, solicitado_por: ctx.usuario, fecha_hora: ctx.ahoraIso }), id: sigId(S.solicitudesUsuario, 'ALTA', ctx.hoy) };
    ctx.guardar('solicitudesUsuario', sol);
    ctx.avisar([AV.crear({ area: 'it', tipo: 'alta_usuario', ref: sol.id, fecha_hora: ctx.ahoraIso, titulo: `Crear usuario para ${persona.nombre}`, texto: `${persona.funcion || RH.ROLES[persona.rol] || ''}${persona.area ? ' · ' + persona.area : ''}${sol.correo ? ' · ' + sol.correo : ''}\nDado de alta en RRHH. Después Dirección elige sus accesos.` })]);
    ctx.toast(`Solicitud enviada a IT para ${persona.nombre}.`);
  }

  // =================================================================== IT (+ Accesos y registro)
  function vistaIt(el, S, ctx) {
    el.innerHTML = '';
    const sols = S.solicitudesUsuario || [];
    const perfilesOpt = { '': '— elegir —', ...Object.fromEntries(Object.entries(AC.PERFILES).map(([k2, p]) => [k2, p.l])) };
    // 1. Altas pendientes de IT (crear la cuenta con el correo de la empresa).
    const pIt = sols.filter((x) => x.estado === 'pendiente_it');
    const altas = bloque('Altas de usuario', 'RRHH da de alta a la persona → IT crea su usuario con el correo de la empresa → Dirección elige sus accesos. Hasta entonces la cuenta existe pero no entra.');
    const da = document.createElement('div');
    da.innerHTML = seccion(`Por crear (IT) · ${pIt.length}`, tabla([
      { l: 'Solicitud', k: 'id' }, { l: 'Persona', k: 'nombre' }, { l: 'Función', v: (x) => RH.ROLES[x.funcion] || x.funcion || '—' }, { l: 'Correo', v: (x) => x.correo || 'por definir' },
      { l: 'Pedido por', v: (x) => nombre(S, x.solicitado_por) }, { l: 'Fecha', v: (x) => fecha(x.solicitado_en) },
      { l: '', html: (x) => (ctx.puedeEditar('it') ? `<button class="btn al-crear" data-id="${x.id}">Crear usuario</button>` : '') },
    ], pIt, 'No hay altas pendientes.')) + (ctx.esDirector() ? '' : seccion('Esperando accesos de Dirección', tabla([{ l: 'Usuario', k: 'usuario_id' }, { l: 'Persona', k: 'nombre' }, { l: 'Correo', k: 'correo' }], sols.filter((x) => x.estado === 'pendiente_accesos'), 'Ninguno.')));
    altas.appendChild(da);
    el.appendChild(altas);
    on(da, '.al-crear', 'click', async (e) => {
      const sol = sols.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Crear usuario · ${sol.nombre}`, [{ id: 'correo', l: 'Correo de la empresa (cuenta de Google con la que entrará)', valor: sol.correo || '' }], { texto: 'La cuenta queda creada sin accesos. Dirección recibe un aviso para elegir a qué áreas entra. No se crea ninguna contraseña: entra con su cuenta de Google.', aceptar: 'Crear usuario' });
      if (!r) return;
      try {
        const x = AC.crearUsuario(sol, { usuarios: S.usuarios, por: ctx.usuario, correo: r.correo, fecha_hora: ctx.ahoraIso });
        S.usuarios.push(x.usuario);
        Object.assign(sol, x.solicitud);
        ctx.audit({ accion: 'permisos', area: 'it', tabla: 'Usuarios', ref: x.usuario.id, detalle: `Usuario creado para ${sol.nombre} (${x.usuario.correo}), sin accesos` });
        S.avisos.filter((a) => a.tipo === 'alta_usuario' && a.ref === sol.id).forEach((a) => { a.estado = 'resuelto'; });
        ctx.avisar([AV.crear({ area: 'direccion', tipo: 'accesos_usuario', ref: sol.id, fecha_hora: ctx.ahoraIso, titulo: `Elegir accesos de ${sol.nombre}`, texto: `IT creó el usuario ${x.usuario.id} (${x.usuario.correo}). Entre en IT → Accesos y registro.` })]);
        ctx.toast(`Usuario ${x.usuario.id} creado. Falta que Dirección elija sus accesos.`);
        ctx.refrescar();
      } catch (err) { ctx.toast(err.message); }
    });
    const d = document.createElement('div');
    V.vistaIt2(d, S, ctx);
    el.appendChild(d);
    if (ctx.esDirector()) {
      const b = bloque('Accesos y registro');
      b.querySelector('h2').insertAdjacentHTML('beforeend', ' ' + CONF);
      // Usuarios nuevos que esperan accesos.
      const pAc = sols.filter((x) => x.estado === 'pendiente_accesos');
      const n = document.createElement('div');
      const areasChk = (id) => Object.entries(AC.AREAS).filter(([k2]) => !AC.SOLO_DIRECCION.includes(k2)).map(([k2, l]) => `<label class="mchk"><input type="checkbox" class="ac-area" data-sol="${id}" value="${k2}"> ${esc(l)}</label>`).join('');
      n.innerHTML = seccion(`Usuarios nuevos: elegir accesos · ${pAc.length}`, pAc.length ? pAc.map((x) => `<div class="maviso"><b>${esc(x.nombre)}</b><span class="mhint" style="margin:0">${esc(x.usuario_id)} · ${esc(x.correo)} · ${esc(RH.ROLES[x.funcion] || x.funcion || '')}</span>
          <div class="mform"><label>Perfil <select class="ac-perfil" data-sol="${x.id}">${Object.entries(perfilesOpt).map(([k2, l]) => `<option value="${k2}">${esc(l)}</option>`).join('')}</select></label></div>
          <div class="mhint" style="margin:0">Y/o áreas sueltas (se suman al perfil). Sin perfil, la persona solo consulta.</div><div class="mchips">${areasChk(x.id)}</div>
          <div class="mform"><button class="btn primary ac-dar" data-id="${x.id}">Dar accesos y activar</button></div></div>`).join('') : '<div class="mvacio">Ningún usuario nuevo esperando accesos.</div>');
      b.appendChild(n);
      on(n, '.ac-dar', 'click', (e) => {
        const sol = sols.find((x) => x.id === e.target.dataset.id);
        const perfil = n.querySelector(`.ac-perfil[data-sol="${sol.id}"]`).value;
        const extra = [...n.querySelectorAll(`.ac-area[data-sol="${sol.id}"]:checked`)].map((x) => x.value);
        const areas = perfil || extra.length ? [...new Set([...(perfil ? AC.PERFILES[perfil].areas : []), ...extra])] : [];
        try {
          const i = S.usuarios.findIndex((u) => u.id === sol.usuario_id);
          const r = AC.darAccesos(ctx.yo(), S.usuarios[i], sol, { perfil: perfil || undefined, areas });
          S.usuarios[i] = r.usuario;
          Object.assign(sol, r.solicitud);
          ctx.audit({ accion: 'permisos', area: 'accesos', tabla: 'Usuarios', ref: r.usuario.id, detalle: `Accesos: ${(r.usuario.areas_json || []).join(', ')}` });
          S.avisos.filter((a) => a.tipo === 'accesos_usuario' && a.ref === sol.id).forEach((a) => { a.estado = 'resuelto'; });
          ctx.toast(`${sol.nombre} ya puede entrar al sistema.`);
          ctx.refrescar();
        } catch (err) { ctx.toast(err.message); }
      });
      const a = document.createElement('div');
      V.vistaAccesos(a, S, ctx);
      b.appendChild(a);
      el.appendChild(b);
    }
  }

  // =================================================================== NOTIFICACIONES
  function vistaNotificaciones(el, S, ctx) {
    const dir = ctx.esDirector();
    const puede = (u, a) => AC.puede(u, a);
    const f = S._nf || {};
    const L = AV.tablaGeneral(S.avisos || [], { esDireccion: dir, usuarios: S.usuarios, puede, filtros: f });
    const total = AV.tablaGeneral(S.avisos || [], { esDireccion: dir, usuarios: S.usuarios, puede });
    const areas = [...new Set(total.map((a) => a.area))];
    const opt = (o, v) => Object.entries(o).map(([k2, t]) => `<option value="${esc(k2)}"${k2 === (v || '') ? ' selected' : ''}>${esc(t)}</option>`).join('');
    el.innerHTML = '';
    const b = bloque('Todas las notificaciones', dir ? 'Usted ve todas, también las confidenciales (marcadas).' : 'Se ven todas las notificaciones del equipo, salvo las confidenciales de Dirección.');
    const d = document.createElement('div');
    d.innerHTML = seccion('Notificaciones', `<div class="mform mfiltros">
        <label>Persona <select id="nf-persona">${opt({ '': 'Todas', ...Object.fromEntries(S.usuarios.filter((u) => u.activo !== 'No').map((u) => [u.id, u.nombre])) }, f.persona)}</select></label>
        <label>Área <select id="nf-area">${opt({ '': 'Todas', ...Object.fromEntries(areas.map((a) => [a, AV.AREAS_AVISO[a] || a])) }, f.area)}</select></label>
        <label>Estado <select id="nf-estado">${opt({ '': 'Todas', abierto: 'Abiertas', resuelto: 'Resueltas' }, f.estado)}</select></label>
        <label class="grow">Buscar <input id="nf-texto" value="${esc(f.texto || '')}" placeholder="Pedido, máquina, cliente…"></label>
        <button class="btn" id="nf-limpiar">Quitar filtros</button></div>
      <p class="mhint">${L.length} de ${total.length} notificaciones · ${L.filter((a) => a.estado !== 'resuelto').length} abiertas</p>` + tabla([
      { l: 'Fecha', v: (a) => String(a.fecha_hora).slice(0, 16).replace('T', ' ') },
      { l: 'Área', html: (a) => pill(AV.AREAS_AVISO[a.area] || a.area, 'azul') + (a.confidencial ? ' <span class="mconf-s">conf.</span>' : '') },
      { l: 'Notificación', html: (a) => `<b>${esc(a.titulo)}</b>${a.texto ? `<div class="mhint" style="margin:2px 0 0">${esc(String(a.texto).split('\n')[0])}</div>` : ''}` },
      { l: 'Para', v: (a) => { const n = a.para.map((u) => u.nombre.split(' ')[0]); return n.length > 4 ? `${n.slice(0, 4).join(', ')} y ${n.length - 4} más` : n.join(', ') || '—'; } },
      { l: 'Leída por', v: (a) => (a.leido_por_json || []).map((id) => nombre(S, id).split(' ')[0]).join(', ') || '—' },
      { l: 'Estado', html: (a) => (a.estado === 'resuelto' ? pill('Resuelta', 'verde') : pill('Abierta', 'ambar')) },
      { l: '', html: (a) => (a.estado !== 'resuelto' && AC.puede(ctx.yo(), a.area) ? `<button class="btn nf-res" data-id="${a.id}">Resuelta</button>` : '') },
    ], L, 'Ninguna notificación cumple los filtros.'));
    b.appendChild(d);
    const mias = document.createElement('div');
    V.vistaAvisos(mias, S, ctx);
    const bm = bloque('Mis notificaciones');
    bm.appendChild(mias);
    el.appendChild(b);
    el.appendChild(bm);
    const leer = () => { const g = (k2) => d.querySelector('#nf-' + k2).value; S._nf = { persona: g('persona'), area: g('area'), estado: g('estado'), texto: g('texto') }; S._nfFoco = document.activeElement?.id === 'nf-texto'; ctx.refrescar(); if (S._nfFoco) setTimeout(() => { const x = document.querySelector('#nf-texto'); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); };
    d.querySelectorAll('.mfiltros select').forEach((x) => x.addEventListener('change', leer));
    d.querySelector('#nf-texto').addEventListener('input', leer);
    d.querySelector('#nf-limpiar').addEventListener('click', () => { S._nf = {}; ctx.refrescar(); });
    on(d, '.nf-res', 'click', (e) => { const a = S.avisos.find((x) => x.id === e.target.dataset.id); a.estado = 'resuelto'; a.leido_por_json = [...new Set([...(a.leido_por_json || []), ctx.usuario])]; ctx.refrescar(); });
  }

  Object.assign(root.VistasModulos, { vistaNotificaciones, vistaVentas5: vistaVentas, vistaMarketingPostventa, vistaProveedores5: vistaProveedores, vistaCalidad5: vistaCalidad, vistaMantenimiento5: vistaMantenimiento, vistaInstalacion5: vistaInstalacion, vistaRrhh5: vistaRrhh, vistaIt5: vistaIt, prepararCorreoOC, estadoUsuarioPersona: estadoUsuario });
})(typeof self !== 'undefined' ? self : this);
