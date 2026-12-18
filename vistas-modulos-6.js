'use strict';
// Pantallas del bloque 8: alta de artículos de inventario (a mano o desde Excel) y tráfico web por sitio
// con el estado de las conexiones (Google Analytics, Search Console, Instagram).
(function (root) {
  const C = root.Comun, V = root.VistasModulos, AC = root.AccesoCore, INV = root.InventarioCore, EX = root.ExportarCore, CX = root.ConectoresCore;
  const esc = V.esc;
  const fnum = (x, d = 0) => (x == null || x === '' || Number.isNaN(x) ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const pill = (t, tono = '') => `<span class="mpill ${tono}">${esc(t)}</span>`;
  const kpi = (l, v, sub = '', tono = '') => `<div class="mk ${tono}"><div class="mk-l">${esc(l)}</div><div class="mk-v num">${v}</div>${sub ? `<div class="mk-s">${esc(sub)}</div>` : ''}</div>`;
  const seccion = (t, cuerpo, extra = '') => `<section class="card msec"><div class="msec-h"><h3>${esc(t)}</h3>${extra}</div>${cuerpo}</section>`;
  const on = (el, s, ev, fn) => el.querySelectorAll(s).forEach((x) => x.addEventListener(ev, fn));
  function tabla(cols, filas, vacio = 'Sin registros.') {
    if (!filas.length) return `<div class="mvacio">${esc(vacio)}</div>`;
    return `<div class="tablewrap"><table class="mtab"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'r' : ''}">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${filas.map((f, i) => `<tr>${cols.map((c) => `<td class="${c.num ? 'r num' : ''}">${c.html ? c.html(f, i) : esc(c.v ? c.v(f, i) : f[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  const bloque = (titulo, sub = '') => { const d = document.createElement('div'); d.className = 'mbloque'; d.innerHTML = `<h2>${esc(titulo)}</h2>${sub ? `<p class="mhint">${esc(sub)}</p>` : ''}`; return d; };
  const optHtml = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${esc(k)}"${k === (v || '') ? ' selected' : ''}>${esc(t)}</option>`).join('');

  // CSV o texto pegado desde Excel (tabuladores, punto y coma o comas) → filas.
  function leerTexto(t) {
    const lineas = String(t || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
    if (!lineas.length) return [];
    const sep = lineas[0].includes('\t') ? '\t' : lineas[0].includes(';') ? ';' : ',';
    return lineas.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')));
  }

  // =================================================================== INVENTARIOS + ALTA DE ARTÍCULOS
  function vistaInventario(el, S, ctx) {
    el.innerHTML = '';
    const base = document.createElement('div');
    V.vistaInventario3(base, S, ctx);
    el.appendChild(base);
    if (!ctx.puedeEditar('inventario')) return;
    const b = bloque('Alta de artículos', 'Para materiales o productos que todavía no están en el sistema. Uno a uno, o varios a la vez desde un Excel. Los códigos que ya existen no se tocan.');
    const d = document.createElement('div');
    const imp = S._impInv;
    const tipos = { '': '— elegir —', ...INV.TIPOS_ITEM };
    d.innerHTML = seccion('Nuevo artículo', `<div class="mform">
        <label>Código <input id="na-codigo" placeholder="ej.: TOR-AUTO-1"></label>
        <label class="grow">Descripción <input id="na-descripcion" placeholder="ej.: Tornillo autoperforante 1/4 x 1"></label>
        <label>Unidad <input id="na-unidad" placeholder="unid, ml, kg…" style="width:90px"></label>
        <label>Tipo <select id="na-tipo">${optHtml(tipos)}</select></label>
        <label>Planta <input id="na-planta" placeholder="Centrolam, Paneles…" style="width:120px"></label>
        <label>Mínimo <input id="na-minimo" type="number" min="0" style="width:80px"></label>
        <label>Óptimo <input id="na-optimo" type="number" min="0" style="width:80px"></label>
        <label>Máximo <input id="na-maximo" type="number" min="0" style="width:80px"></label>
        <label>Existencia inicial <input id="na-inicial" type="number" min="0" style="width:90px"></label>
        <label>Contado por (testigo) <input id="na-testigo" placeholder="si hay existencia"></label>
        <button class="btn primary" id="na-ok">Dar de alta</button></div>
        <p class="mhint">Si entra con existencia, se anota como carga inicial con quien la contó de testigo.</p>`)
      + seccion('Varios artículos desde Excel', `<div class="mform">
        <label>Archivo Excel (.xlsx) o CSV <input type="file" id="na-file" accept=".xlsx,.csv,.txt"></label>
        <button class="btn" id="na-plantilla">Descargar plantilla</button></div>
        <details><summary class="mhint" style="cursor:pointer">…o pegue aquí las filas copiadas del Excel</summary><textarea id="na-pegar" class="mtext" rows="5" placeholder="Código	Descripción	Unidad	Tipo	Mínimo	Máximo	Existencia"></textarea><div class="mform"><button class="btn" id="na-leer">Revisar filas</button></div></details>
        <p class="mhint">Se reconocen columnas como Código, Descripción, Unidad, Tipo, Planta, Mínimo, Máximo, Existencia. Antes de crear nada verá la lista para revisarla.</p>`
        + (imp ? vistaPrevia(imp, tipos) : ''));
    b.appendChild(d);
    el.appendChild(b);

    const v = (id) => d.querySelector('#na-' + id).value;
    d.querySelector('#na-ok').addEventListener('click', () => {
      try {
        const it = INV.nuevoArticulo({ codigo: v('codigo'), descripcion: v('descripcion'), unidad: v('unidad'), tipo: v('tipo'), planta: v('planta'), minimo: v('minimo'), optimo: v('optimo'), maximo: v('maximo') }, S.items);
        const ini = C.num(v('inicial'));
        if (ini > 0 && !v('testigo').trim()) throw new Error('Indique quién contó la existencia inicial (testigo).');
        crear(S, ctx, [it], ini > 0 ? [{ codigo: it.codigo, cantidad: ini, testigo: v('testigo').trim() }] : [], 'a mano');
        ctx.toast(`Artículo ${it.codigo} creado.`);
        ctx.refrescar();
      } catch (e) { ctx.toast(e.message); }
    });
    d.querySelector('#na-plantilla').addEventListener('click', () => {
      const filas = [['Código', 'Descripción', 'Unidad', 'Tipo', 'Planta', 'Mínimo', 'Máximo', 'Existencia'], ['TOR-AUTO-1', 'Tornillo autoperforante 1/4 x 1', 'unid', 'Reventa', 'Centrolit', 500, 3000, 1200]];
      ctx.descargar('plantilla-articulos.xlsx', EX.xlsx([{ nombre: 'Articulos', filas, negritas: [1] }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    });
    const previsualizar = (filas, origen) => {
      const p = INV.previsualizarImportacion(filas, S.items, { fecha: ctx.hoy, usuario: ctx.usuario });
      S._impInv = { ...p, origen };
      ctx.refrescar();
    };
    d.querySelector('#na-file').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const filas = /\.xlsx$/i.test(f.name) ? await EX.leerXlsx(await f.arrayBuffer()) : leerTexto(await f.text());
        previsualizar(filas, f.name);
      } catch (err) { ctx.toast('No se pudo leer el archivo: ' + err.message); }
    });
    d.querySelector('#na-leer').addEventListener('click', () => previsualizar(leerTexto(d.querySelector('#na-pegar').value), 'filas pegadas'));
    d.querySelector('#na-cancelar')?.addEventListener('click', () => { S._impInv = null; ctx.refrescar(); });
    on(d, '.na-tipo', 'change', (e) => { imp.nuevos[+e.target.dataset.i].tipo = e.target.value; });
    d.querySelector('#na-crear')?.addEventListener('click', () => {
      const faltan = imp.nuevos.filter((i) => !i.tipo);
      if (faltan.length) return ctx.toast(`Falta el tipo en ${faltan.length} artículo(s): ${faltan.slice(0, 5).map((i) => i.codigo).join(', ')}.`);
      const testigo = d.querySelector('#na-imp-testigo')?.value.trim() || '';
      const conExist = imp.movimientos.filter((m) => C.num(m.cantidad) > 0);
      if (conExist.length && !testigo) return ctx.toast('Indique quién contó las existencias iniciales (testigo).');
      crear(S, ctx, imp.nuevos, conExist.map((m) => ({ codigo: m.codigo, cantidad: C.num(m.cantidad), testigo })), imp.origen);
      ctx.toast(`${imp.nuevos.length} artículo(s) creados desde ${imp.origen}.`);
      S._impInv = null;
      ctx.refrescar();
    });
  }
  function vistaPrevia(imp, tipos) {
    const conExist = imp.movimientos.filter((m) => C.num(m.cantidad) > 0);
    const ex = (c) => (imp.movimientos.find((m) => m.codigo === c) || {}).cantidad;
    return `<div class="mborr"><b>Revisión de ${esc(imp.origen)}</b>: ${imp.nuevos.length} nuevo(s)${imp.repetidos.length ? ` · ${imp.repetidos.length} ya existen y no se tocan (${esc(imp.repetidos.slice(0, 6).join(', '))}${imp.repetidos.length > 6 ? '…' : ''})` : ''}
      ${imp.avisos.length ? `<ul class="mchk" style="display:block!important">${imp.avisos.slice(0, 8).map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}</div>`
      + tabla([
        { l: 'Código', k: 'codigo' }, { l: 'Descripción', k: 'descripcion' }, { l: 'Unidad', k: 'unidad' },
        { l: 'Tipo', html: (i, n) => `<select class="na-tipo" data-i="${n}">${optHtml(tipos, i.tipo)}</select>` },
        { l: 'Planta', v: (i) => i.planta || '—' }, { l: 'Mín.', num: true, v: (i) => fnum(i.minimo) }, { l: 'Máx.', num: true, v: (i) => fnum(i.maximo) }, { l: 'Existencia', num: true, v: (i) => fnum(ex(i.codigo)) },
      ], imp.nuevos, 'No hay artículos nuevos en el archivo.')
      + (imp.nuevos.length ? `<div class="mform">${conExist.length ? '<label>Contado por (testigo) <input id="na-imp-testigo"></label>' : ''}<button class="btn primary" id="na-crear">Crear ${imp.nuevos.length} artículo(s)</button><button class="btn" id="na-cancelar">Descartar</button></div>` : '<div class="mform"><button class="btn" id="na-cancelar">Cerrar</button></div>');
  }
  function crear(S, ctx, items, iniciales, origen) {
    items.forEach((it) => { S.items.push({ ...it, alta_por: ctx.usuario, alta_en: ctx.hoy }); });
    ctx.audit({ accion: items.length > 1 || origen !== 'a mano' ? 'importar' : 'crear', area: 'inventario', tabla: 'Inv_Items', ref: items.map((i) => i.codigo).slice(0, 5).join(', '), detalle: `${items.length} artículo(s) nuevo(s) · ${origen}` });
    iniciales.forEach((m) => ctx.guardar('movimientos', { id: C.siguienteId('M', S.movimientos.map((x) => x.id), ctx.hoy), fecha: ctx.hoy, codigo: m.codigo, tipo: 'inicial', cantidad: m.cantidad, pedido_ref: '', documento: 'Alta de artículo', usuario: ctx.usuario, testigo: m.testigo, nota: `Carga inicial (${origen})`, registrado_en: ctx.hoy }));
  }

  // =================================================================== MARKETING: TRÁFICO WEB POR SITIO
  function vistaMarketing(el, S, ctx) {
    el.innerHTML = '';
    const sitios = [...CX.SITIOS_BASE, ...(S.sitiosMkt || [])];
    const est = CX.estado({ sitios, conexiones: S.conexionesMkt || {}, metricas: S.metricas || [], hoy: ctx.hoy });
    const editar = ctx.esDirector() || ctx.puedeEditar('marketing');
    const b = bloque('Tráfico web por sitio', 'Cada web del grupo con sus visitas, de dónde vienen y cuántos formularios llegan. Al conectar Google Analytics y Search Console de un sitio, las cifras se leen solas cada semana.');
    const d = document.createElement('div');
    d.innerHTML = `<div class="mgrid3">${est.map((s) => {
      const r = CX.resumenSitio(S.metricas || [], s.id);
      const u = r.ultimo;
      const enCurso = u && u.mes === String(ctx.hoy).slice(0, 7);
      const fuentes = u ? Object.entries(u.fuentes).sort((a, b2) => b2[1] - a[1]) : [];
      const tot = fuentes.reduce((x, f) => x + f[1], 0);
      return `<section class="card msec"><div class="msec-h"><h3>${esc(s.nombre)}</h3>${s.conectado ? pill(s.alDia ? 'Conectado' : 'Conectado · sin lectura reciente', s.alDia ? 'verde' : 'ambar') : pill('Sin conectar', '')}</div>
        <div class="mhint" style="margin-top:-6px">${esc(s.dominio || '')}${u ? ` · ${esc(u.mes)}${enCurso ? ' (mes en curso)' : ''}` : ''}${s.datosEjemplo ? ' · datos de ejemplo' : ''}</div>
        ${u ? `<div class="mkrow">${kpi('Visitas', fnum(u.sesiones), enCurso ? 'hasta hoy' : r.variacion == null ? '' : `${r.variacion > 0 ? '+' : ''}${fnum(r.variacion, 1)} % vs. mes anterior`)}${u.formularios ? kpi('Formularios', fnum(u.formularios), `${fnum((u.formularios / (u.sesiones || 1)) * 100, 1)} % de las visitas`) : ''}${u.clics ? kpi('Clics desde Google', fnum(u.clics), u.posicion ? `posición media ${fnum(u.posicion, 1)}` : '') : ''}</div>
          ${tot ? `<div class="mbars">${fuentes.map(([f, n]) => `<div class="mbar"><span>${esc(f)}</span><div class="mbar-t"><span style="width:${Math.round((n / tot) * 100)}%"></span></div><span class="mbar-v">${Math.round((n / tot) * 100)} %</span></div>`).join('')}</div>` : `<p class="mhint">${s.conectado ? 'Las fuentes de tráfico aparecerán con la próxima lectura.' : 'Cifra cargada a mano. Conecte Google Analytics para ver de dónde vienen las visitas.'}</p>`}`
        : '<div class="mvacio">Todavía sin datos.</div>'}</section>`;
    }).join('')}</div>`
      + `<section class="card msec"><div class="msec-h"><h3>Conexiones</h3>${editar ? '<button class="btn" id="cx-add">Añadir sitio</button>' : ''}</div>
        <p class="mhint">El sistema no guarda contraseñas de estas herramientas. Una tarea de Google (Apps Script) con permiso de solo lectura consulta cada lunes Google Analytics 4, Search Console e Instagram y escribe los resultados en la hoja Mkt_Metricas; la pantalla los muestra sola. Para conectar un sitio basta con dar el número de propiedad de Analytics (y, si se quiere, el de Search Console).</p>`
      + tabla([
        { l: 'Sitio', html: (s) => `<b>${esc(s.nombre)}</b><div class="mhint" style="margin:0">${esc(s.dominio || '')}</div>` },
        { l: 'Google Analytics 4', v: (s) => s.ga4 || '—' }, { l: 'Search Console', v: (s) => s.gsc || '—' },
        { l: 'Estado', html: (s) => (s.conectado ? (s.alDia ? pill('Al día', 'verde') : pill('Esperando primera lectura', 'ambar')) : pill('Sin conectar · cifras a mano', '')) },
        { l: 'Última lectura', v: (s) => fecha(s.ultima) },
        { l: '', html: (s) => (editar ? `<button class="btn sm cx-con" data-id="${esc(s.id)}">${s.conectado ? 'Cambiar' : 'Conectar'}</button>${s.conectado ? ` <button class="btn sm cx-quitar" data-id="${esc(s.id)}">Desconectar</button>` : ''}` : '') },
      ], est) + `<p class="mhint">Instagram: las cuentas del grupo se leen con la misma tarea (clave de Meta guardada en las propiedades del script, nunca en la hoja ni en el código). Los resultados ya se ven en «Redes».</p></section>`;
    b.appendChild(d);
    el.appendChild(b);
    const resto = document.createElement('div');
    V.vistaMarketingPostventa(resto, S, ctx);
    el.appendChild(resto);

    on(d, '.cx-con', 'click', async (e) => {
      const s = est.find((x) => x.id === e.target.dataset.id);
      const r = await ctx.formulario(`Conectar · ${s.nombre}`, [
        { id: 'ga4', l: 'Número de propiedad de Google Analytics 4 (Administrar → Detalles de la propiedad)', valor: s.ga4 || '' },
        { id: 'gsc', l: 'Search Console (opcional, p. ej. sc-domain:' + (s.dominio || 'dominio.com.ve') + ')', valor: s.gsc || '' },
      ], { texto: 'Solo lectura. La cuenta de Google de la empresa que ejecuta la tarea debe tener acceso de lector a la propiedad. No se publica ni se cambia nada en las herramientas.', aceptar: 'Guardar conexión' });
      if (!r) return;
      if (!/^\d{6,}/.test(String(r.ga4).trim())) return ctx.toast('El número de propiedad de Analytics son solo cifras (ej.: 412345678).');
      S.conexionesMkt[s.id] = { ga4: r.ga4.trim(), gsc: r.gsc.trim() };
      ctx.audit({ accion: 'editar', area: 'marketing', tabla: 'Conexiones', ref: s.id, detalle: `Conexión de ${s.nombre}: GA4 ${r.ga4.trim()}${r.gsc ? ' · GSC' : ''}` });
      ctx.toast(`${s.nombre} conectado. Los datos aparecerán con la próxima lectura semanal.`);
      ctx.refrescar();
    });
    on(d, '.cx-quitar', 'click', (e) => {
      delete S.conexionesMkt[e.target.dataset.id];
      ctx.audit({ accion: 'editar', area: 'marketing', tabla: 'Conexiones', ref: e.target.dataset.id, detalle: 'Conexión quitada' });
      ctx.refrescar();
    });
    d.querySelector('#cx-add')?.addEventListener('click', async () => {
      const r = await ctx.formulario('Añadir sitio', [{ id: 'nombre', l: 'Nombre (ej.: Web del grupo)', valor: '' }, { id: 'dominio', l: 'Dominio (ej.: grupocentrolit.com)', valor: '' }], { aceptar: 'Añadir' });
      if (!r || !r.nombre.trim()) return;
      const id = C.norm(r.nombre).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (sitios.some((s) => s.id === id)) return ctx.toast('Ese sitio ya está en la lista.');
      S.sitiosMkt.push({ id, nombre: r.nombre.trim(), dominio: r.dominio.trim() });
      ctx.audit({ accion: 'crear', area: 'marketing', tabla: 'Conexiones', ref: id, detalle: `Sitio ${r.nombre.trim()}` });
      ctx.refrescar();
    });
  }

  Object.assign(root.VistasModulos, { vistaInventario6: vistaInventario, vistaMarketing6: vistaMarketing, leerTextoTabla: leerTexto });
})(typeof self !== 'undefined' ? self : this);
