'use strict';
// Pantallas de los módulos nuevos. Usan las clases de styles.css de Centrolit Gestión (card, kpirow,
// kcard, pill, btn, tablewrap) para verse como el resto de la app.
// Cada vista recibe:  S   = estado con las tablas (arrays de objetos)
//                     ctx = { hoy, usuario, refrescar(), guardar(tabla, obj), toast(msg) }
// En la app, ctx.guardar escribe en Sheets con AlmacenCore; en la demo, en memoria.
(function (root) {
  const C = root.Comun, INV = root.InventarioCore, PROD = root.ProduccionCore, INS = root.InstalacionCore,
    CAL = root.CalidadCore, MAN = root.MantenimientoCore, PV = root.PostventaCore, MKT = root.MarketingCore,
    IT = root.ItCore, FL = root.FlujoCore;

  // ---------- utilidades de pintura ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fnum = (x, d = 0) => (x == null || x === '' ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const usd = (x) => (x == null ? '—' : 'US$ ' + fnum(x, 2));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const pill = (t, tono = '') => `<span class="mpill ${tono}">${esc(t)}</span>`;
  const kpi = (l, v, sub = '', tono = '') => `<div class="mk ${tono}"><div class="mk-l">${esc(l)}</div><div class="mk-v num">${v}</div>${sub ? `<div class="mk-s">${esc(sub)}</div>` : ''}</div>`;
  const kpis = (xs) => `<div class="mkrow">${xs.join('')}</div>`;
  function tabla(cols, filas, vacio = 'Sin registros.') {
    if (!filas.length) return `<div class="mvacio">${esc(vacio)}</div>`;
    return `<div class="tablewrap"><table class="mtab"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'r' : ''}">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${filas
      .map((f) => `<tr>${cols.map((c) => `<td class="${c.num ? 'r num' : ''}">${c.html ? c.html(f) : esc(c.v ? c.v(f) : f[c.k])}</td>`).join('')}</tr>`)
      .join('')}</tbody></table></div>`;
  }
  function barras(obj, { valor = (v) => v, fmt = (v) => fnum(v), max } = {}) {
    const e = Object.entries(obj).filter(([, v]) => valor(v));
    if (!e.length) return '<div class="mvacio">Sin datos en el periodo.</div>';
    const M = max || Math.max(...e.map(([, v]) => valor(v)));
    return `<div class="mbars">${e.sort((a, b) => valor(b[1]) - valor(a[1])).map(([k, v]) => `<div class="mbar"><span class="mbar-l">${esc(k)}</span><span class="mbar-t"><span style="width:${Math.max(3, (valor(v) / M) * 100)}%"></span></span><span class="mbar-v num">${fmt(valor(v))}</span></div>`).join('')}</div>`;
  }
  const seccion = (t, cuerpo, extra = '') => `<section class="card msec"><div class="msec-h"><h3>${esc(t)}</h3>${extra}</div>${cuerpo}</section>`;
  const sel = (id, opts, val) => `<select id="${id}">${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}"${k === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const on = (root, sel_, ev, fn) => root.querySelectorAll(sel_).forEach((el) => el.addEventListener(ev, fn));

  const V2 = () => root.VistasModulos;
  const pedidoDe = (S, ref) => S.pedidos.find((p) => p.codigo_pedido === ref);
  const config = (S) => {
    const c = JSON.parse(JSON.stringify(PROD.LINEAS));
    Object.entries(S.configProduccion || {}).forEach(([k, v]) => c[k] && (c[k].rendimiento_h = v));
    return c;
  };

  // ======================= FLUJO =======================
  function etapas(S) {
    return S.pedidos.map((p) => {
      const ref = p.codigo_pedido;
      const ctx = {
        pedido: p,
        lineas: S.lineas.filter((l) => l.pedido_ref === ref),
        ordenesProduccion: S.ordenesProduccion.filter((o) => o.pedido_ref === ref),
        ordenesCompra: S.ordenesCompra.filter((o) => o.pedido_ref === ref),
        obra: S.obras.find((o) => o.pedido_ref === ref),
        entrega: S.entregas.find((e) => e.pedido_ref === ref),
        factura: (S.facturas || []).find((f) => f.pedido_ref === ref),
        bomResuelto: S.movimientos.some((m) => m.pedido_ref === ref && m.tipo === 'reserva') || S.ordenesProduccion.some((o) => o.pedido_ref === ref),
      };
      return { pedido: p, ...FL.etapaPedido(ctx) };
    });
  }
  function vistaFlujo(el, S, ctx) {
    const E = etapas(S);
    const emb = FL.embudo(E.map((e) => e.etapa));
    el.innerHTML =
      seccion('Trayecto de los pedidos', `<div class="mflujo">${emb.map((e) => `<div class="mflujo-p ${e.n ? 'on' : ''}"><div class="mflujo-n num">${e.n}</div><div class="mflujo-l">${esc(e.l)}</div><div class="mflujo-a">${esc(e.area)}</div></div>`).join('')}</div>`) +
      seccion('Qué toca en cada pedido', tabla([
        { l: 'Pedido', k: 'x', v: (f) => f.pedido.codigo_pedido },
        { l: 'Cliente', v: (f) => f.pedido.cliente },
        { l: 'Etapa', html: (f) => pill(FL.ETAPAS.find((e) => e.id === f.etapa).l, 'azul') },
        { l: 'Siguiente paso', v: (f) => f.siguiente },
        { l: 'Bloqueos', html: (f) => (f.bloqueos.length ? f.bloqueos.map((b) => pill(b, 'rojo')).join(' ') : '—') },
      ], E));
  }

  // ======================= INVENTARIOS =======================
  function vistaInventario(el, S, ctx) {
    const ex = INV.existencias(S.movimientos);
    const k = INV.kpis(S.items, S.movimientos, S.ordenesCompra);
    const alertas = INV.alertasMinimos(S.items, S.movimientos);
    const pendientes = S.pedidos;
    const estadoPedido = (ref) => {
      const p = pedidoDe(S, ref);
      const lineas = S.lineas.filter((l) => l.pedido_ref === ref);
      const res = S.movimientos.filter((m) => m.pedido_ref === ref && m.tipo === 'reserva').length;
      const ops = S.ordenesProduccion.filter((o) => o.pedido_ref === ref).length;
      const ocs = S.ordenesCompra.filter((o) => o.pedido_ref === ref).length;
      const obra = S.obras.find((o) => o.pedido_ref === ref);
      if (obra && ['en_curso', 'terminada', 'valuada', 'cerrada'].includes(obra.estado)) return { ok: false, texto: `Este pedido ya está en instalación (${obra.id}): el material salió del inventario y está en obra. No hay nada que reservar; cualquier faltante en obra se registra como incidencia de calidad.` };
      if (S.entregas.some((e) => e.pedido_ref === ref)) return { ok: false, texto: 'Este pedido ya fue entregado: no hay nada que reservar.' };
      if (!lineas.length) return { ok: false, texto: 'Este pedido aún no tiene su lista de materiales (BOM). Cárguela en el pedido y vuelva aquí.' };
      if (res || ops || ocs) return { ok: true, texto: `Ya se contrastó: ${res} reserva(s), ${ops} orden(es) de producción y ${ocs} de compra. Puede recalcular por si cambió el inventario; solo se propone lo que aún falta.` };
      return { ok: true, texto: 'Pendiente de contrastar.' };
    };
    el.innerHTML =
      kpis([kpi('Artículos', fnum(k.articulos)), kpi('Bajo mínimo', fnum(k.bajoMinimo), 'reponer', k.bajoMinimo ? 'warn' : ''), kpi('Con reservas', fnum(k.reservasActivas)), kpi('Órdenes de compra abiertas', fnum(k.ocAbiertas)), kpi('Sin tipo', fnum(k.sinTipo), 'completar en catálogo', k.sinTipo ? 'warn' : '')]) +
      seccion('Reservar materiales para un pedido', `
        <p class="mhint">Cuando se gana un pedido, el sistema revisa su lista de materiales (BOM) contra el inventario: lo que hay se <b>reserva</b> para ese pedido (nadie más puede usarlo); lo que falta y fabricamos genera una <b>orden de producción</b>; lo que falta y compramos genera una <b>orden de compra</b>.</p>
        <div class="mform"><label>Pedido ${sel('inv-ped', Object.fromEntries(pendientes.map((p) => [p.codigo_pedido, `${p.codigo_pedido} · ${p.cliente}`])), S._invPed || 'S-516')}</label>
        <button class="btn" id="inv-calc">Revisar inventario</button></div><div id="inv-estado" class="mhint"></div><div id="inv-res"></div>`) +
      seccion('Control de entradas y salidas (antirrobo)', (() => {
        const al = INV.alertasControl({ movs: S.movimientos, conteos: S.conteos || [], items: S.items, desde: C.sumarDias(ctx.hoy, -30) });
        const con = INV.conciliarConteo(S.conteos || [], S.items, S.movimientos);
        return `<p class="mhint">Toda entrada o salida lleva responsable y documento; las salidas, un pedido o un motivo; los faltantes solo se ajustan con aprobación de Dirección. Cada movimiento queda en el registro inmodificable.</p>` +
          (al.length ? `<ul class="mpend">${al.map((a) => `<li>${pill(a.nivel, a.nivel === 'alta' ? 'rojo' : a.nivel === 'media' ? 'ambar' : '')} ${esc(a.texto)}</li>`).join('')}</ul>` : '<div class="mvacio">Sin alertas en 30 días.</div>') +
          `<h4 style="margin:14px 0 4px">Registrar movimiento</h4><div class="mform"><label>Tipo ${sel('mv-tipo', { entrada: 'Entrada', salida: 'Salida', consumo: 'Consumo en producción', ajuste: 'Ajuste' }, 'salida')}</label><label>Artículo ${sel('mv-cod', Object.fromEntries(S.items.map((i) => [i.codigo, i.descripcion])), S.items[0]?.codigo)}</label><label>Cantidad <input id="mv-q" type="number" value="0"></label><label>Pedido ${sel('mv-ped', { '': '—', ...Object.fromEntries(S.pedidos.map((p) => [p.codigo_pedido, p.codigo_pedido])) }, '')}</label><label>Documento <input id="mv-doc" placeholder="N.º nota de entrega / guía / OC"></label><label class="grow">Motivo <input id="mv-nota"></label><button class="btn" id="mv-ok">Registrar</button></div>` +
          `<h4 style="margin:14px 0 4px">Conteos físicos</h4>` + tabla([{ l: 'Fecha', v: (c) => fecha(c.fecha) }, { l: 'Artículo', v: (c) => c.descripcion || c.codigo }, { l: 'Sistema', num: 1, v: (c) => fnum(c.cantidad_sistema) }, { l: 'Contado', num: 1, v: (c) => fnum(c.cantidad_contada) }, { l: 'Diferencia', num: 1, html: (c) => (c.diferencia ? pill((c.diferencia > 0 ? '+' : '') + fnum(c.diferencia), c.alerta ? 'rojo' : 'ambar') : pill('0', 'verde')) }, { l: 'Contó', v: (c) => c.contado_por }, { l: 'Testigo', v: (c) => c.testigo }], con, 'Sin conteos.') +
          `<div class="mform"><label>Artículo ${sel('ct-cod', Object.fromEntries(S.items.map((i) => [i.codigo, i.descripcion])), S.items[0]?.codigo)}</label><label>Cantidad contada <input id="ct-q" type="number"></label><label>Testigo <input id="ct-t" placeholder="Otra persona"></label><button class="btn" id="ct-ok">Registrar conteo</button></div>`;
      })()) +
      seccion('Existencias en la nube', tabla([
        { l: 'Código', k: 'codigo' }, { l: 'Artículo', k: 'descripcion' }, { l: 'Tipo', v: (i) => INV.TIPOS_ITEM[i.tipo] || 'Sin tipo' }, { l: 'Planta', k: 'planta' },
        { l: 'Físico', num: 1, v: (i) => fnum(ex[i.codigo]?.fisico || 0, 0) }, { l: 'Reservado', num: 1, v: (i) => fnum(ex[i.codigo]?.reservado || 0) },
        { l: 'Disponible', num: 1, html: (i) => { const d = ex[i.codigo]?.disponible || 0; return `<b>${fnum(d)}</b> ${esc(i.unidad)}`; } },
        { l: 'Mínimo', num: 1, v: (i) => fnum(i.minimo) },
      ], S.items)) +
      seccion('Reponer (bajo mínimo)', tabla([{ l: 'Artículo', v: (a) => a.item.descripcion }, { l: 'Disponible', num: 1, v: (a) => fnum(a.disponible) }, { l: 'Mínimo', num: 1, v: (a) => fnum(a.item.minimo) }, { l: 'Sugerido hasta el máximo', num: 1, v: (a) => `${fnum(a.sugerido)} ${a.item.unidad}` }], alertas, 'Nada bajo mínimo.')) +
      seccion('Órdenes de compra', tabla([{ l: 'N°', k: 'id' }, { l: 'Artículo', k: 'descripcion' }, { l: 'Cantidad', num: 1, v: (o) => `${fnum(o.cantidad)} ${o.unidad}` }, { l: 'Pedido', k: 'pedido_ref' }, { l: 'Requerida', v: (o) => fecha(o.fecha_requerida) }, { l: 'Estado', html: (o) => pill(o.estado.replace('_', ' '), o.estado === 'recibida' ? 'verde' : 'ambar') }], S.ordenesCompra, 'Sin órdenes de compra.')) +
      seccion('Carga inicial desde Excel', `<p class="mhint">Primera hoja con encabezados: <b>Código · Descripción · Unidad · Existencia · Tipo</b> (materia prima, ensamblado o reventa) · Mínimo · Máximo · Planta. Para la demo, pegue filas separadas por punto y coma:</p>
        <textarea id="inv-xls" rows="4" class="mtext">Código;Descripción;Unidad;Existencia;Tipo;Mínimo\nCUM-01;Cumbrera 2,40 mts;pza;35;Ensamblado;20</textarea><div class="mform"><button class="btn" id="inv-imp">Importar</button></div><div id="inv-imp-res"></div>`);

    function calcular() {
      const ref = el.querySelector('#inv-ped').value;
      const p = pedidoDe(S, ref);
      const lineaProd = (item) => ({ Centrolam: 'centrolam', Paneles: 'paneles', Plasticorp: 'plasticorp' }[item.planta] || '');
      const r = INV.resolverBom(ref, S.lineas.filter((l) => l.pedido_ref === ref), S.items, S.movimientos, { fecha: ctx.hoy, usuario: ctx.usuario, fechaRequerida: p.fecha_requerida, cliente: p.cliente, obra: `${p.tipo_obra} · ${p.ciudad_obra}`, lineaProduccion: lineaProd });
      const acc = { reservado: ['Reservar', 'verde'], produccion: ['Orden de producción', 'azul'], compra: ['Orden de compra', 'ambar'] };
      el.querySelector('#inv-res').innerHTML = tabla([
        { l: 'Línea del BOM', v: (x) => x.linea.descripcion || x.linea.producto }, { l: 'Artículo', v: (x) => x.codigo || 'No está en el catálogo' },
        { l: 'Necesita', num: 1, v: (x) => fnum(x.necesita, 2) }, { l: 'Ya reservado', num: 1, v: (x) => fnum(x.yaReservado) }, { l: 'Reservar ahora', num: 1, v: (x) => fnum(x.reservar, 2) }, { l: 'Falta', num: 1, v: (x) => fnum(x.falta, 2) },
        { l: 'Acción', html: (x) => (x.estado === 'sin_catalogo' ? pill('Dar de alta en catálogo', 'rojo') : pill(...acc[x.accion])) },
      ], r.resumen) + `<div class="mform"><button class="btn primary" id="inv-ok" ${r.reservas.length + r.ordenesProduccion.length + r.ordenesCompra.length ? '' : 'disabled'}>Confirmar: ${r.reservas.length} reserva(s), ${r.ordenesProduccion.length} orden(es) de producción, ${r.ordenesCompra.length} de compra</button></div>`;
      el.querySelector('#inv-ok')?.addEventListener('click', () => {
        r.reservas.forEach((m) => ctx.guardar('movimientos', { ...m, id: C.siguienteId('MV', S.movimientos.map((x) => x.id), ctx.hoy), registrado_en: ctx.hoy }));
        r.ordenesProduccion.forEach((o) => ctx.guardar('ordenesProduccion', { ...o, id: C.siguienteId('OP', S.ordenesProduccion.map((x) => x.id), ctx.hoy), materiales_ok: 'Sí' }));
        r.ordenesCompra.forEach((o) => ctx.guardar('ordenesCompra', { ...o, id: C.siguienteId('OC', S.ordenesCompra.map((x) => x.id), ctx.hoy) }));
        ctx.toast(`Pedido ${ref}: inventario reservado y órdenes creadas.`);
        ctx.refrescar();
      });
    }
    const pintarEstado = () => { const v = el.querySelector('#inv-ped').value; S._invPed = v; const e = estadoPedido(v); el.querySelector('#inv-estado').innerHTML = esc(e.texto); el.querySelector('#inv-calc').disabled = !e.ok; el.querySelector('#inv-res').innerHTML = ''; };
    el.querySelector('#inv-ped').addEventListener('change', pintarEstado);
    pintarEstado();
    el.querySelector('#inv-calc').addEventListener('click', calcular);
    el.querySelector('#mv-ok').addEventListener('click', () => {
      const m = { id: C.siguienteId('MV', S.movimientos.map((x) => x.id), ctx.hoy), fecha: ctx.hoy, codigo: el.querySelector('#mv-cod').value, tipo: el.querySelector('#mv-tipo').value, cantidad: C.num(el.querySelector('#mv-q').value), pedido_ref: el.querySelector('#mv-ped').value, documento: el.querySelector('#mv-doc').value.trim(), usuario: ctx.usuario, nota: el.querySelector('#mv-nota').value.trim(), registrado_en: ctx.hoy };
      const err = INV.validarMovimiento(m, { aprobadoPor: ctx.esDirector() ? ctx.usuario : '' });
      if (err.length) return ctx.toast(err.join(' '));
      ctx.guardar('movimientos', m);
      ctx.toast('Movimiento registrado y anotado en el registro inmodificable.');
      ctx.refrescar();
    });
    el.querySelector('#ct-ok').addEventListener('click', () => {
      const t = el.querySelector('#ct-t').value.trim();
      if (!t || C.norm(t) === C.norm(ctx.usuario)) return ctx.toast('El conteo necesita un testigo distinto de quien cuenta.');
      ctx.guardar('conteos', { id: C.siguienteId('CT', (S.conteos || []).map((x) => x.id), ctx.hoy), fecha: ctx.hoy, codigo: el.querySelector('#ct-cod').value, cantidad_contada: C.num(el.querySelector('#ct-q').value), contado_por: ctx.usuario, testigo: t });
      ctx.refrescar();
    });
    el.querySelector('#inv-imp').addEventListener('click', () => {
      const filas = el.querySelector('#inv-xls').value.split('\n').map((l) => l.split(';'));
      const r = INV.importarExcel(filas, { fecha: ctx.hoy, usuario: ctx.usuario });
      r.items.forEach((i) => { if (!S.items.some((x) => x.codigo === i.codigo)) S.items.push(i); });
      r.movimientos.forEach((m) => ctx.guardar('movimientos', { ...m, id: C.siguienteId('MV', S.movimientos.map((x) => x.id), ctx.hoy) }));
      ctx.toast(`Importados ${r.items.length} artículo(s). ${r.avisos.length ? 'Avisos: ' + r.avisos.join(' ') : ''}`);
      ctx.refrescar();
    });
  }

  // ======================= PRODUCCIÓN =======================
  function vistaProduccion(el, S, ctx) {
    const cfg = config(S);
    const lineaSel = S._lineaSel || 'centrolam';
    const ops = S.ordenesProduccion.map((o) => ({ ...o, pendiente: PROD.pendienteDeOrden(o, S.registros) }));
    const plan = PROD.planificar(ops, { desde: ctx.hoy, dias: 14, capacidad: S.capacidad, config: cfg });
    const k = PROD.kpis({ ops: S.ordenesProduccion, registros: S.registros, incidencias: S.incidencias, desde: C.sumarDias(ctx.hoy, -60), hasta: ctx.hoy, hoy: ctx.hoy });
    const diasLinea = plan.dias.filter((d) => d.linea === lineaSel);
    const fechas = Array.from({ length: 14 }, (_, i) => C.sumarDias(ctx.hoy, i));
    const res = Object.fromEntries(plan.ordenes.map((o) => [o.op.id, o]));
    const dn = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
    el.innerHTML =
      kpis([kpi('Retrasos', fnum(k.retrasos), `${k.abiertasVencidas} abiertas vencidas`, k.retrasos ? 'warn' : ''), kpi('Láminas fabricadas', fnum(k.laminas), 'últimos 60 días'), kpi('Metros fabricados', fnum(k.metros)), kpi('Días de producción', fnum(k.diasProduccion)), kpi('Horas de producción', fnum(k.horasProduccion, 1)), kpi('Incidencias', fnum(k.incidencias), '', k.incidencias ? 'warn' : ''), kpi('Entregas perfectas', k.pctPerfectas == null ? '—' : fnum(k.pctPerfectas) + ' %', `${k.entregasPerfectas} de ${k.entregadas}: a tiempo y sin incidencias`)]) +
      seccion('Por planta', V2().grafColumnas(Object.keys(k.porPlanta), [{ nombre: 'Metros', valores: Object.values(k.porPlanta).map((x) => x.metros) }, { nombre: 'Láminas', valores: Object.values(k.porPlanta).map((x) => x.laminas) }, { nombre: 'Piezas moldeadas', valores: Object.values(k.porPlanta).map((x) => x.piezas) }]) + tabla([{ l: 'Planta', k: 'p' }, { l: 'Láminas', num: 1, v: (x) => fnum(x.laminas) }, { l: 'Piezas', num: 1, v: (x) => fnum(x.piezas) }, { l: 'Metros', num: 1, v: (x) => fnum(x.metros) }, { l: 'Horas', num: 1, v: (x) => fnum(x.horas, 1) }, { l: 'Días', num: 1, v: (x) => fnum(x.dias) }], Object.entries(k.porPlanta).map(([p, x]) => ({ p, ...x })))) +
      seccion('Plan de las próximas 2 semanas', `
        <div class="mform"><label>Línea ${sel('pr-linea', Object.fromEntries(Object.entries(cfg).map(([id, L]) => [id, L.nombre])), lineaSel)}</label>
        <label>Rendimiento <input id="pr-rend" type="number" min="0" step="1" value="${cfg[lineaSel].rendimiento_h}"> ${({ lamina: 'láminas', pieza: 'piezas', ml: 'ml' })[cfg[lineaSel].unidad]}/hora</label><span class="mhint">Real según partes: ${fnum(PROD.rendimientoReal(S.registros)[lineaSel], 1)}</span></div>
        <p class="mhint">Horas con electricidad por día: se calculan solas (lunes a viernes, ${cfg[lineaSel].horas_dia} h). Cambie cualquier día si hay racionamiento; 0 = no se produce.</p>
        <div class="mcal">${fechas.map((f) => {
          const h = PROD.horasDia(lineaSel, f, S.capacidad, cfg);
          const d = diasLinea.find((x) => x.fecha === f);
          const manual = S.capacidad.some((c) => c.linea === lineaSel && c.fecha === f);
          return `<div class="mcal-d ${manual ? 'manual' : ''} ${h ? '' : 'off'}"><div class="mcal-f">${dn[C.diaSemana(f)]} ${f.slice(8)}</div><input class="pr-h num" data-f="${f}" type="number" min="0" max="24" step="0.5" value="${h}"><div class="mcal-u">${d && d.usadas ? fnum(d.usadas, 1) + ' h usadas' : '&nbsp;'}</div><div class="mcal-o">${(d?.asignaciones || []).map((a) => esc(a.op.replace('OP-2026-', '#'))).join(' ')}</div></div>`;
        }).join('')}</div>`) +
      seccion('Órdenes de producción', tabla([
        { l: 'N°', k: 'id' }, { l: 'Línea', v: (o) => cfg[o.linea]?.planta }, { l: 'Pedido · obra', v: (o) => `${o.pedido_ref} · ${o.obra}` },
        { l: 'Producto / panel / molde', v: (o) => [o.molde ? (PROD.MOLDES[o.molde] || o.molde) + ' ·' : '', o.producto, o.tipo_panel && o.tipo_panel !== o.producto ? `para ${o.tipo_panel}` : ''].filter(Boolean).join(' ') },
        { l: 'Medidas', v: (o) => [o.largo_m && `${fnum(o.largo_m, 2)} m`, o.ancho_m && `× ${fnum(o.ancho_m, 2)} m`, o.espesor_mm && `· ${o.espesor_mm} mm`].filter(Boolean).join(' ') },
        { l: 'Láminas', num: 1, v: (o) => fnum(o.cantidad_laminas) }, { l: 'Falta', num: 1, v: (o) => `${fnum(o.pendiente)} ${({ lamina: 'lám.', pieza: 'pzas', ml: 'ml' })[cfg[o.linea]?.unidad]}` },
        { l: 'Objetivo', v: (o) => fecha(o.fecha_objetivo) },
        { l: 'Estimada', html: (o) => { const r = res[o.id]; if (o.fecha_real) return `Real ${fecha(o.fecha_real)}`; if (!r) return '—'; if (r.bloqueada) return pill(r.motivo, 'rojo'); return `${fecha(r.fechaEstimada)} ${r.retrasoDias ? pill(`+${r.retrasoDias} días`, 'rojo') : pill('a tiempo', 'verde')}`; } },
        { l: 'Estado', html: (o) => pill(PROD.ESTADOS[o.estado] || o.estado, o.estado === 'entregada' ? 'verde' : '') },
        { l: '', html: (o) => (['pendiente', 'en_proceso'].includes(o.estado) ? `<button class="btn sm pr-parte" data-id="${o.id}">+ parte</button> <button class="btn sm pr-fin" data-id="${o.id}">Entregar</button>` : '') },
      ], S.ordenesProduccion.slice().sort((a, b) => String(a.fecha_objetivo).localeCompare(String(b.fecha_objetivo)))));

    el.querySelector('#pr-linea').addEventListener('change', (e) => { S._lineaSel = e.target.value; ctx.refrescar(); });
    el.querySelector('#pr-rend').addEventListener('change', (e) => { S.configProduccion[lineaSel] = C.num(e.target.value); ctx.refrescar(); });
    on(el, '.pr-h', 'change', (e) => {
      const f = e.target.dataset.f;
      S.capacidad = S.capacidad.filter((c) => !(c.linea === lineaSel && c.fecha === f));
      ctx.guardar('capacidad', { fecha: f, linea: lineaSel, horas: C.num(e.target.value), motivo: 'Ajuste manual', usuario: ctx.usuario });
      ctx.refrescar();
    });
    on(el, '.pr-parte', 'click', (e) => {
      const o = S.ordenesProduccion.find((x) => x.id === e.target.dataset.id);
      const horas = C.num(prompt(`Parte de ${o.id}: horas trabajadas hoy`, '8'));
      const lam = C.num(prompt('Láminas fabricadas', '10'));
      if (!horas && !lam) return;
      ctx.guardar('registros', { id: C.siguienteId('RP', S.registros.map((r) => r.id), ctx.hoy), fecha: ctx.hoy, linea: o.linea, op_id: o.id, horas, cantidad_laminas: lam, metros: C.r2(lam * C.num(o.largo_m)), operador: ctx.usuario, registrado_en: ctx.hoy });
      o.estado = 'en_proceso';
      ctx.refrescar();
    });
    on(el, '.pr-fin', 'click', (e) => {
      const o = S.ordenesProduccion.find((x) => x.id === e.target.dataset.id);
      o.estado = 'entregada'; o.fecha_real = ctx.hoy;
      ctx.toast(`${o.id} entregada ${o.fecha_objetivo && ctx.hoy > o.fecha_objetivo ? 'con retraso' : 'a tiempo'}.`);
      ctx.refrescar();
    });
  }

  // ======================= INSTALACIÓN =======================
  function vistaInstalacion(el, S, ctx) {
    const k = INS.kpis({ obras: S.obras, incidencias: S.incidencias, anio: C.anio(ctx.hoy), hoy: ctx.hoy });
    const V = S.valuacion;
    const calc = INS.calcularValuacion({ partidas: V.partidas, anticipos: V.anticipos, numero: V.numero });
    const est = { en_plazo: ['En plazo', 'verde'], en_riesgo: ['En riesgo', 'ambar'], vencida: ['Vencida', 'rojo'], a_tiempo: ['Entregada a tiempo', 'verde'], entregada_tarde: ['Entregada tarde', 'rojo'], sin_dato: ['Sin fechas', ''] };
    const secs = calc.secciones.map((s) => `<tr class="mval-sec"><td colspan="6">${esc(s)}</td></tr>${calc.filas.filter((f) => f.seccion === s).map((f) => `<tr><td>${esc(f.descripcion)}${f.exceso ? ' ' + pill('adicional', 'ambar') : ''}</td><td class="r num">${fnum(f.presupuestada, 2)}</td><td class="r num">${fnum(f.cantidadAcumulada, 2)}</td><td class="r num">${fnum(f.precio, 2)}</td><td class="r num">${fnum(f.totalPresupuestado, 2)}</td><td class="r num">${fnum(f.totalAcumulado, 2)}</td></tr>`).join('')}`).join('');
    const rev = V.revision_json || {};
    el.innerHTML =
      kpis([kpi('Obras realizadas', fnum(k.obrasRealizadas), `año ${k.anio}`), kpi('En curso / programadas', fnum(k.obrasEnCurso)), kpi('Días reales vs plan', `${fnum(k.diasReales)} / ${fnum(k.diasPlanificados)}`, k.desvioMedioDias == null ? '' : `desvío medio ${k.desvioMedioDias > 0 ? '+' : ''}${fnum(k.desvioMedioDias, 1)} días`, k.desvioMedioDias > 0 ? 'warn' : ''), kpi('Incidencias en obra', fnum(k.incidenciasAnio), 'en el año'), kpi('Entregas perfectas', k.pctPerfectas == null ? '—' : fnum(k.pctPerfectas) + ' %', '0 incidencias y 0 retrasos'), kpi('Cuadrilla destacada', esc(k.cuadrillaDestacada || '—')), kpi('Más dificultades', esc(k.cuadrillaConMasDificultades || '—'), '', k.cuadrillaConMasDificultades ? 'warn' : '')]) +
      seccion('Días reales vs. planificados por obra', V2().grafColumnas(k.detalle.map((d) => d.obra.id.replace('OB-2026-', '#')), [{ nombre: 'Planificados', valores: k.detalle.map((d) => d.plan) }, { nombre: 'Reales', valores: k.detalle.map((d) => d.reales) }])) +
      seccion('Obras', tabla([
        { l: 'Obra', v: (o) => `${o.id} · ${o.obra}` }, { l: 'Cliente', k: 'cliente' }, { l: 'Cuadrilla', html: (o) => esc(o.cuadrilla || '') || pill('Sin asignar', 'rojo') },
        { l: 'Material en obra', v: (o) => fecha(o.fecha_entrega_material) }, { l: 'Días est.', num: 1, v: (o) => fnum(o.dias_estimados) }, { l: 'Días reales', num: 1, v: (o) => fnum(INS.diasObra(o.fecha_inicio, o.fecha_fin)) },
        { l: 'Requerida', v: (o) => fecha(o.fecha_requerida) }, { l: 'Plazo', html: (o) => pill(...est[INS.estadoPlazo(o, ctx.hoy).estado]) },
        { l: 'Seguridad', html: (o) => (o.riesgos_json || []).map((r) => pill(`${r.nivel}: ${r.texto}`, r.nivel === 'alto' ? 'rojo' : 'ambar')).join(' ') || '—' },
        { l: 'Calidad', html: (o) => (o.calidad_json || []).map((r) => pill(r.texto, 'ambar')).join(' ') || '—' },
        { l: 'Estado', html: (o) => pill(INS.ESTADOS_OBRA[o.estado], o.estado === 'terminada' ? 'verde' : '') },
      ], S.obras)) +
      (ctx.sinValuacionBase ? '' : seccion(`Valuación ${V.id} · ${V.pedido_ref}`, `<div class="tablewrap"><table class="mtab"><thead><tr><th>Descripción</th><th class="r">Cant. presupuestada</th><th class="r">Cant. ejecutada</th><th class="r">Precio US$</th><th class="r">Total presupuestado</th><th class="r">Total ejecutado</th></tr></thead><tbody>${secs}</tbody></table></div>
        <div class="mval-tot"><div>Total presupuestado <b class="num">${usd(calc.totalPresupuestado)}</b></div><div>Total valuación <b class="num">${usd(calc.totalEjecutado)}</b></div><div>Anticipos <b class="num">${usd(calc.totalAnticipos)}</b></div><div class="big">Por cancelar <b class="num">${usd(calc.porCancelar)}</b></div></div>
        <div class="mrev">${INS.REVISORES_VALUACION.map((r) => `<div class="mrev-p"><b>${r === 'alberto' ? 'Alberto del Corral' : 'Violeta Chang'}</b> ${rev[r] ? pill(rev[r].decision === 'aprobar' ? `Aprobó ${fecha(rev[r].fecha)}` : 'Devolvió', rev[r].decision === 'aprobar' ? 'verde' : 'rojo') : pill('Pendiente', 'ambar')} ${rev[r] ? '' : `<button class="btn sm val-ok" data-r="${r}">Aprobar como ${r === 'alberto' ? 'Alberto' : 'Violeta'}</button> <button class="btn sm val-dev" data-r="${r}">Devolver</button>`}</div>`).join('')}
        <div>${pill(INS.ESTADOS_VAL[V.estado], V.estado === 'aprobada' || V.estado === 'enviada' ? 'verde' : 'ambar')} <button class="btn primary" id="val-env" ${V.estado === 'aprobada' ? '' : 'disabled'}>Marcar como enviada al cliente</button></div></div>
        <p class="mhint">La app no envía la valuación: se descarga y la envía una persona cuando ambos la aprobaron.</p>`));
    on(el, '.val-ok', 'click', (e) => { S.valuacion = { ...INS.revisar(V, e.target.dataset.r, 'aprobar', '', ctx.hoy), partidas: V.partidas, anticipos: V.anticipos }; ctx.refrescar(); });
    on(el, '.val-dev', 'click', (e) => { const c = prompt('Observación para corregir'); if (c == null) return; S.valuacion = { ...INS.revisar(V, e.target.dataset.r, 'devolver', c, ctx.hoy), partidas: V.partidas, anticipos: V.anticipos }; ctx.refrescar(); });
    el.querySelector('#val-env')?.addEventListener('click', () => { S.valuacion = { ...INS.marcarEnviada(V, ctx.hoy), partidas: V.partidas, anticipos: V.anticipos }; ctx.toast('Valuación marcada como enviada.'); ctx.refrescar(); });
  }

  // ======================= CALIDAD =======================
  function vistaCalidad(el, S, ctx) {
    const k = CAL.kpis({ incidencias: S.incidencias, hoy: ctx.hoy });
    const iso = CAL.evidenciaIso({ incidencias: S.incidencias, encuestas: S.encuestas });
    const tipo = S._calTipo || 'interna_produccion';
    const origenes = {
      interna_inventario: Object.fromEntries(S.pedidos.map((p) => [`ped:${p.codigo_pedido}`, `${p.codigo_pedido} · ${p.cliente}`])),
      interna_produccion: Object.fromEntries(S.ordenesProduccion.map((o) => [`op:${o.id}`, `${o.id} · ${o.producto} · ${o.pedido_ref}`])),
      interna_instalacion: Object.fromEntries(S.obras.map((o) => [`obra:${o.id}`, `${o.id} · ${o.obra}`])),
      externa_postventa: {},
    };
    el.innerHTML =
      kpis([kpi('Incidencias', fnum(k.total)), kpi('Internas', fnum(k.internas)), kpi('Externas (post venta)', fnum(k.externas), '', k.externas ? 'warn' : ''), kpi('Impacto', usd(k.impactoUsd), `internas ${usd(k.impactoInternasUsd)} · externas ${usd(k.impactoExternasUsd)}`), kpi('Abiertas', fnum(k.abiertas), `${k.vencidas} vencidas`, k.vencidas ? 'warn' : ''), kpi('Días medios de cierre', fnum(k.diasMediosCierre, 1))]) +
      `<div class="mgrid2">${seccion('Por causa', V2().grafAnillo(k.porCausa))}${seccion('Impacto US$ por causa', barras(k.impactoPorCausa))}${seccion('Por tipo', barras(k.porTipo))}${seccion('Por máquina o molde', barras(k.porEquipo))}${seccion('Impacto US$ por planta', barras(k.impactoPorPlanta, { fmt: (v) => fnum(v) }))}${seccion('Por producto', barras(k.porProducto))}${seccion('Por proveedor y por cuadrilla', barras({ ...Object.fromEntries(Object.entries(k.porProveedor).map(([a, b]) => ['Proveedor · ' + a, b])), ...Object.fromEntries(Object.entries(k.porCuadrilla).map(([a, b]) => ['Cuadrilla · ' + a, b])) }))}</div>` +
      seccion('Abrir incidencia', `<div class="mform">
        <label>Tipo ${sel('cal-tipo', Object.fromEntries(Object.entries(CAL.TIPOS).map(([k2, t]) => [k2, t.l])), tipo)}</label>
        ${tipo === 'externa_postventa' ? '<label>Cliente <input id="cal-cli" placeholder="Nombre del cliente"></label><button class="btn" id="cal-bus">Buscar en el histórico</button>' : `<label>Origen ${sel('cal-org', origenes[tipo], Object.keys(origenes[tipo])[0])}</label>`}
        </div><div id="cal-ctx" class="mhint"></div>
        <div class="mform"><label class="grow">Qué pasó <input id="cal-desc" placeholder="Descripción"></label><label>Severidad ${sel('cal-sev', CAL.SEVERIDAD, 'media')}</label><label>Impacto US$ <input id="cal-usd" type="number" min="0" value="0"></label><label>Causa ${sel('cal-causa', { '': 'Elegir…', ...CAL.CAUSAS }, '')}</label><label>Máquina o molde ${sel('cal-eq', { '': '—', ...Object.fromEntries(S.equipos.map((e) => [e.codigo, e.nombre])) }, '')}</label><button class="btn primary" id="cal-add">Registrar</button></div>`) +
      seccion('Incidencias', tabla([
        { l: 'N°', k: 'id' }, { l: 'Fecha', v: (i) => fecha(i.fecha) }, { l: 'Tipo', v: (i) => CAL.TIPOS[i.tipo]?.l }, { l: 'Pedido', k: 'pedido_ref' }, { l: 'Cliente', k: 'cliente' }, { l: 'Planta', k: 'planta' },
        { l: 'Causa', v: (i) => CAL.CAUSAS[i.causa] || '—' }, { l: 'Descripción', k: 'descripcion' }, { l: 'US$', num: 1, v: (i) => fnum(i.impacto_usd) }, { l: 'Estado', html: (i) => pill(CAL.ESTADOS[i.estado] || i.estado, i.estado === 'cerrada' ? 'verde' : 'ambar') },
        { l: '', html: (i) => (i.estado !== 'cerrada' ? `<button class="btn sm cal-cerrar" data-id="${i.id}">Cerrar</button>` : '') },
      ], S.incidencias.slice().sort((a, b) => b.fecha.localeCompare(a.fecha)))) +
      seccion('Evidencia para ISO 9001', tabla([{ l: 'Cláusula', k: 'clausula' }, { l: 'Requisito', k: 'titulo' }, { l: 'Registros', num: 1, v: (x) => fnum(x.registros) }, { l: 'Qué falta', html: (x) => (x.falta.length ? x.falta.map((f) => pill(f, 'ambar')).join(' ') : pill('Completo', 'verde')) }], iso));

    let contexto = null;
    const pintarCtx = () => {
      const v = el.querySelector('#cal-org')?.value || '';
      const [t, id] = v.split(':');
      contexto = CAL.contexto({ tipo, pedido_ref: t === 'ped' ? id : '', op_id: t === 'op' ? id : '', obra_id: t === 'obra' ? id : '' }, { pedidos: S.pedidos, ops: S.ordenesProduccion, obras: S.obras, lineas: S.lineas });
      el.querySelector('#cal-ctx').innerHTML = contexto.encontrado ? `Se completará solo: <b>${esc(contexto.cliente)}</b> · ${esc(contexto.obra)} · ${esc(contexto.producto)} · planta ${esc(contexto.planta)}${contexto.cuadrilla ? ' · ' + esc(contexto.cuadrilla) : ''}` : '';
    };
    el.querySelector('#cal-tipo').addEventListener('change', (e) => { S._calTipo = e.target.value; ctx.refrescar(); });
    el.querySelector('#cal-org')?.addEventListener('change', pintarCtx);
    if (tipo !== 'externa_postventa') pintarCtx();
    el.querySelector('#cal-bus')?.addEventListener('click', () => {
      const nombre = el.querySelector('#cal-cli').value;
      const r = CAL.buscarPedidosPorCliente(nombre, S.pedidos);
      contexto = r[0] ? CAL.contexto({ tipo, pedido_ref: r[0].codigo_pedido }, { pedidos: S.pedidos, lineas: S.lineas }) : { tipo, cliente: nombre, encontrado: false };
      el.querySelector('#cal-ctx').innerHTML = r.length ? `Encontrado: <b>${esc(r[0].codigo_pedido)}</b> · ${esc(r[0].cliente)} (${r.length} pedido(s))` : 'No hay pedidos de ese cliente en el sistema: se registrará a mano.';
    });
    el.querySelector('#cal-add').addEventListener('click', () => {
      const inc = { ...(contexto || { tipo, cliente: el.querySelector('#cal-cli')?.value || '' }), tipo, id: C.siguienteId('NC', S.incidencias.map((i) => i.id), ctx.hoy), fecha: ctx.hoy, descripcion: el.querySelector('#cal-desc').value, severidad: el.querySelector('#cal-sev').value, impacto_usd: C.num(el.querySelector('#cal-usd').value), causa: el.querySelector('#cal-causa').value, equipo: el.querySelector('#cal-eq').value, estado: 'abierta', creado_por: ctx.usuario };
      if (tipo === 'externa_postventa' && !inc.cliente) inc.cliente = el.querySelector('#cal-cli').value;
      const err = CAL.validar(inc);
      if (err.length) return ctx.toast(err.join(' '));
      delete inc.encontrado;
      ctx.guardar('incidencias', inc);
      ctx.toast(`Incidencia ${inc.id} registrada.`);
      ctx.refrescar();
    });
    on(el, '.cal-cerrar', 'click', (e) => {
      const i = S.incidencias.find((x) => x.id === e.target.dataset.id);
      const causa = i.causa_raiz || prompt('Causa raíz', '');
      if (!causa) return;
      const eficacia = prompt('¿Cómo se verificó que la acción funcionó?', '');
      const c = { ...i, causa_raiz: causa, eficacia, estado: 'cerrada', cerrada_en: ctx.hoy };
      const err = CAL.validar(c);
      if (err.length) return ctx.toast(err.join(' '));
      Object.assign(i, c);
      ctx.refrescar();
    });
  }

  // ======================= MANTENIMIENTO =======================
  function vistaMantenimiento(el, S, ctx) {
    const plan = MAN.plan({ equipos: S.equipos, ordenes: S.ordenesMant, incidencias: S.incidencias, hoy: ctx.hoy });
    const k = MAN.kpis({ equipos: S.equipos, ordenes: S.ordenesMant, hoy: ctx.hoy });
    el.innerHTML =
      kpis([kpi('Máquinas', fnum(k.equipos)), kpi('Cumplimiento preventivo', k.cumplimientoPreventivo == null ? '—' : fnum(k.cumplimientoPreventivo) + ' %'), kpi('Preventivos vencidos', fnum(plan.filter((p) => p.vencida).length), '', plan.some((p) => p.vencida) ? 'warn' : ''), kpi('Correctivos', fnum(k.correctivos)), kpi('Horas de parada', fnum(k.horasParada, 1))]) +
      seccion('Plan de mantenimiento (60 días)', tabla([
        { l: 'Fecha', html: (p) => `${fecha(p.fecha)} ${p.vencida ? pill('vencida', 'rojo') : ''}` }, { l: 'Máquina', v: (p) => `${p.equipo.codigo} · ${p.equipo.nombre}` }, { l: 'Planta', v: (p) => p.equipo.planta },
        { l: 'Tipo', v: (p) => MAN.TIPOS_OT[p.tipo] }, { l: 'Prioridad', html: (p) => pill(p.prioridad, p.prioridad === 'alta' ? 'rojo' : p.prioridad === 'media' ? 'ambar' : '') }, { l: 'Motivo', v: (p) => p.motivo },
        { l: '', html: (p) => `<details><summary>Chequeo (${p.chequeo.length})</summary><ul class="mchk">${p.chequeo.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></details>` },
        { l: '', html: (p) => `<button class="btn sm man-ok" data-e="${p.equipo.codigo}" data-t="${p.tipo}" data-i="${p.incidencia || ''}">Hecha hoy</button>` },
      ], plan)) +
      seccion('Horas de parada por máquina', V2().grafColumnas(Object.keys(k.paradaPorEquipo), [{ nombre: 'Horas', valores: Object.values(k.paradaPorEquipo) }])) +
      seccion('Máquinas y moldes', tabla([{ l: 'Código', k: 'codigo' }, { l: 'Nombre', k: 'nombre' }, { l: 'Planta', k: 'planta' }, { l: 'Operación', v: (e) => MAN.OPERACION[e.operacion] }, { l: 'Criticidad', k: 'criticidad' }, { l: 'Horas de parada', num: 1, v: (e) => fnum(k.paradaPorEquipo[e.codigo] || 0, 1) }], S.equipos));
    on(el, '.man-ok', 'click', (e) => {
      const h = C.num(prompt('Horas de máquina parada', '2'));
      ctx.guardar('ordenesMant', { id: C.siguienteId('OT', S.ordenesMant.map((o) => o.id), ctx.hoy), equipo: e.target.dataset.e, tipo: e.target.dataset.t, fecha_programada: ctx.hoy, fecha_realizada: ctx.hoy, tecnico: ctx.usuario, horas_parada: h, incidencia_ref: e.target.dataset.i, estado: 'hecha' });
      ctx.refrescar();
    });
  }

  // ======================= POST VENTA =======================
  function vistaPostventa(el, S, ctx) {
    const avisos = PV.generarAvisos({ entregas: S.entregas, incidencias: S.incidencias, existentes: S.seguimientos, hoy: ctx.hoy });
    const k = PV.kpis({ encuestas: S.encuestas, seguimientos: S.seguimientos, hoy: ctx.hoy });
    el.innerHTML =
      kpis([kpi('NPS', k.nps == null ? '—' : fnum(k.nps), `${k.promotores} promotores · ${k.detractores} detractores`), kpi('Tasa de respuesta', k.tasaRespuesta == null ? '—' : fnum(k.tasaRespuesta) + ' %', `${k.respuestas} de ${k.encuestasEnviadas}`), kpi('Reseñas en Google', fnum(k.resenasGoogle)), kpi('Seguimientos a tiempo', k.seguimientosATiempo == null ? '—' : fnum(k.seguimientosATiempo) + ' %'), kpi('Avisos pendientes', fnum(avisos.length), '', avisos.length ? 'warn' : '')]) +
      seccion('Avisos de seguimiento', avisos.length ? avisos.map((a, i) => `<div class="maviso"><div>${pill(PV.TIPOS[a.tipo].l, 'azul')} <b>${esc(a.cliente)}</b> · pedido ${esc(a.pedido_ref || '—')} · vence ${fecha(a.fecha_debida)} · comercial ${esc(a.comercial || '—')}</div>${a.borrador ? `<details><summary>Ver borrador de correo</summary><div class="mborr"><b>Asunto:</b> ${esc(a.borrador.asunto)}<pre>${esc(a.borrador.cuerpo)}</pre></div></details>` : ''}<button class="btn sm pv-ok" data-i="${i}">Hecho</button></div>`).join('') : '<div class="mvacio">Nada pendiente.</div>', '<span class="mhint">Los borradores no se envían solos: el comercial los revisa y los envía desde su correo.</span>');
    on(el, '.pv-ok', 'click', (e) => {
      const a = avisos[+e.target.dataset.i];
      const { borrador, ...rest } = a;
      ctx.guardar('seguimientos', { ...rest, id: C.siguienteId('SG', S.seguimientos.map((s) => s.id), ctx.hoy), fecha_hecha: ctx.hoy });
      ctx.refrescar();
    });
  }

  // ======================= MARKETING =======================
  function vistaMarketing(el, S, ctx) {
    const desde = C.sumarDias(ctx.hoy, -60);
    const k = MKT.kpis({ leads: S.leads, metricas: S.metricas, desde, hasta: ctx.hoy });
    const meses = Object.keys(k.porMesCanal).sort();
    const canales = [...new Set(meses.flatMap((m) => Object.keys(k.porMesCanal[m])))];
    el.innerHTML =
      kpis([kpi('Leads (60 días)', fnum(k.leads)), kpi('Cualificados', fnum(k.cualificados), k.pctCualificados == null ? '' : `${fnum(k.pctCualificados)} % de los revisados`), kpi('Sin revisar', fnum(k.sinRevisar), '', k.sinRevisar ? 'warn' : ''), kpi('No contesta', fnum(k.noContesta)), kpi('Contacto inválido', fnum(k.invalidos)), kpi('Lead → oferta', k.leadAOferta == null ? '—' : fnum(k.leadAOferta) + ' %'), kpi('Lead → pedido', k.leadAPedido == null ? '—' : fnum(k.leadAPedido) + ' %'), kpi('Inversión en anuncios', usd(k.inversionAdsUsd), k.costoPorLeadAds == null ? '' : `costo por lead ${usd(k.costoPorLeadAds)}`)]) +
      `<div class="mgrid2">${seccion('Leads por canal', barras(k.porCanal))}${seccion('Cualificados por canal', barras(k.cualificadosPorCanal))}</div>` +
      seccion('Leads por mes y canal', tabla([{ l: 'Canal', k: 'c' }, ...meses.map((m) => ({ l: m, num: 1, v: (f) => fnum(k.porMesCanal[m][f.c] || 0) }))], canales.map((c) => ({ c })))) +
      seccion('Redes y web', tabla([{ l: 'Canal', k: 'canal' }, { l: 'Seguidores', num: 1, v: (x) => fnum(x.actual) }, { l: 'Variación', num: 1, v: (x) => (x.variacion == null ? '—' : (x.variacion > 0 ? '+' : '') + fnum(x.variacion)) }], Object.entries(k.seguidores).map(([canal, x]) => ({ canal, ...x }))) + `<p class="mhint">Sesiones web en el periodo: <b>${fnum(k.sesionesWeb)}</b>. Estos datos se cargan cada mes (o desde Search Console, Meta y Google Ads cuando se conecten).</p>`) +
      seccion('Calificar leads', tabla([
        { l: 'Fecha', v: (l) => fecha(l.fecha) }, { l: 'Canal', v: (l) => MKT.CANALES[l.canal] }, { l: 'Empresa / nombre', v: (l) => [l.empresa, l.nombre].filter(Boolean).join(' · ') }, { l: 'Interés', k: 'interes' },
        { l: 'Contacto', html: (l) => { const r = MKT.revisarContacto(l); return `${esc(l.telefono)} ${r.telefonoOk === false ? pill('tlf inválido', 'rojo') : ''} ${esc(l.correo)} ${r.emailOk === false ? pill('email inválido', 'rojo') : ''}`; } },
        { l: 'Calificación', html: (l) => `<select class="mk-cal" data-id="${l.id}">${Object.entries(MKT.CALIFICACION).map(([k2, t]) => `<option value="${k2}"${k2 === (l.calificacion || 'sin_revisar') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` },
        { l: 'Oferta / pedido', v: (l) => [l.oferta_ref, l.pedido_ref].filter(Boolean).join(' → ') || '—' },
      ], S.leads.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))));
    on(el, '.mk-cal', 'change', (e) => { S.leads.find((l) => l.id === e.target.dataset.id).calificacion = e.target.value; ctx.refrescar(); });
  }

  // ======================= IT =======================
  function vistaIt(el, S, ctx) {
    const inf = IT.informeSemanal({ hoy: ctx.hoy, esperados: ['alberto', 'violeta', 'maria', 'luis', 'carlos', 'rafael'], tablas: { Ordenes_Produccion: S.ordenesProduccion, Prod_Registros: S.registros, Obras: S.obras, Calidad_Incidencias: S.incidencias, Inv_Movimientos: S.movimientos, Mkt_Leads: S.leads }, resultadosSeguridad: S.seguridad || {} });
    el.innerHTML =
      kpis([kpi('Personas a acompañar', fnum(inf.resumen.personasConAtencion), 'cargan poco o con errores', inf.resumen.personasConAtencion ? 'warn' : ''), kpi('Hallazgos en los datos', fnum(inf.resumen.hallazgosDatos)), kpi('Riesgos de seguridad', fnum(inf.resumen.riesgosAbiertos)), kpi('Chequeos pendientes', fnum(inf.resumen.pendientesRevision))]) +
      seccion('Calidad de los datos por persona (semana)', tabla([
        { l: 'Persona', k: 'usuario' }, { l: 'Puntaje', num: 1, html: (p) => pill(p.puntaje, p.puntaje >= 80 ? 'verde' : p.puntaje >= 60 ? 'ambar' : 'rojo') }, { l: 'Registros', num: 1, v: (p) => fnum(p.registros) },
        { l: 'Vacíos', num: 1, v: (p) => fnum(p.vacios) }, { l: 'Tardíos', num: 1, v: (p) => fnum(p.tardios) }, { l: 'Incoherentes', num: 1, v: (p) => fnum(p.incoherentes) }, { l: 'Días sin cargar', num: 1, v: (p) => (p.diasSinCargar == null ? 'Nunca' : fnum(p.diasSinCargar)) },
        { l: 'Detalle', html: (p) => (p.hallazgos.length ? `<details><summary>${p.hallazgos.length}</summary><ul class="mchk">${p.hallazgos.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></details>` : '—') },
      ], inf.auditoria.personas)) +
      seccion('Chequeo semanal de seguridad', tabla([{ l: 'Área', k: 'area' }, { l: 'Qué se revisa', k: 'texto' }, { l: 'Estado', html: (s) => `<select class="it-est" data-id="${s.id}">${['pendiente', 'ok', 'riesgo'].map((x) => `<option${x === s.estado ? ' selected' : ''}>${x}</option>`).join('')}</select>` }], inf.seguridad), '<span class="mhint">La revisión de código (dependencias, secretos, errores) la hace una tarea semanal sobre el repositorio.</span>');
    on(el, '.it-est', 'change', (e) => { S.seguridad = { ...(S.seguridad || {}), [e.target.dataset.id]: { estado: e.target.value } }; ctx.refrescar(); });
  }

  // ======================= DIRECCIÓN =======================
  function vistaDireccion(el, S, ctx) {
    const cal = CAL.kpis({ incidencias: S.incidencias, hoy: ctx.hoy });
    const pr = PROD.kpis({ ops: S.ordenesProduccion, registros: S.registros, incidencias: S.incidencias, desde: C.sumarDias(ctx.hoy, -60), hasta: ctx.hoy, hoy: ctx.hoy });
    const ins = INS.kpis({ obras: S.obras, incidencias: S.incidencias, anio: C.anio(ctx.hoy) });
    const pv = PV.kpis({ encuestas: S.encuestas, seguimientos: S.seguimientos, hoy: ctx.hoy });
    const val = S.valuacion;
    const pend = [];
    if (val.estado === 'en_revision' || val.estado === 'borrador') pend.push(`Valuación ${val.id} (${val.pedido_ref}) espera su revisión.`);
    S.incidencias.filter((i) => i.tipo === 'externa_postventa' && i.estado !== 'cerrada').forEach((i) => pend.push(`Reclamación de ${i.cliente}: ${i.descripcion}`));
    S.incidencias.filter((i) => i.estado !== 'cerrada' && i.fecha_compromiso && i.fecha_compromiso < ctx.hoy).forEach((i) => pend.push(`${i.id} vencida desde ${fecha(i.fecha_compromiso)} (${i.responsable})`));
    el.innerHTML =
      seccion('Para Alberto y Violeta', pend.length ? `<ul class="mpend">${pend.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<div class="mvacio">Nada pendiente.</div>') +
      kpis([kpi('Reclamaciones totales', fnum(cal.total), `${cal.internas} internas · ${cal.externas} externas`), kpi('Impacto calidad', usd(cal.impactoUsd), '', cal.impactoUsd ? 'warn' : ''), kpi('Retrasos de producción', fnum(pr.retrasos), '', pr.retrasos ? 'warn' : ''), kpi('Entregas perfectas (producción)', pr.pctPerfectas == null ? '—' : fnum(pr.pctPerfectas) + ' %'), kpi('Obras realizadas', fnum(ins.obrasRealizadas)), kpi('NPS', pv.nps == null ? '—' : fnum(pv.nps))]) +
      `<div class="mgrid2">${seccion('Calidad por planta', barras(cal.porPlanta))}${seccion('Impacto US$ por producto', barras(cal.impactoPorProducto))}${seccion('Por proveedor', barras(cal.porProveedor))}${seccion('Por cuadrilla', barras(cal.porCuadrilla))}</div>`;
  }

  root.VistasModulos = { vistaFlujo, vistaInventario, vistaProduccion, vistaInstalacion, vistaCalidad, vistaMantenimiento, vistaPostventa, vistaMarketing, vistaIt, vistaDireccion, esc, etapas };
})(typeof self !== 'undefined' ? self : this);
