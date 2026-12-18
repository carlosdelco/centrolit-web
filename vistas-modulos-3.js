'use strict';
// Pantallas del bloque 5: Inventarios completo (niveles, valor confidencial, compras, recepción, despacho,
// etiquetas QR), prioridades y cierre de producción, mantenimiento clasificado, obras (parte móvil y por
// correo, acta de entrega, valuaciones editables solo para Dirección), Avisos y Planos.
(function (root) {
  const C = root.Comun, V = root.VistasModulos, AC = root.AccesoCore, CY = root.CicloCore, AV = root.AvisosCore, QR = root.QrCore,
    INV = root.InventarioCore, PROD = root.ProduccionCore, INS = root.InstalacionCore, MAN = root.MantenimientoCore, VE = root.VentasCore,
    EX = root.ExportarCore, PL = root.PlanosCore, MKT = root.MarketingCore;
  const esc = V.esc;
  const fnum = (x, d = 0) => (x == null || x === '' || Number.isNaN(x) ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  const usd = (x, d = 2) => (x == null ? '—' : 'US$ ' + fnum(x, d));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const pill = (t, tono = '') => `<span class="mpill ${tono}">${esc(t)}</span>`;
  const kpi = (l, v, sub = '', tono = '') => `<div class="mk ${tono}"><div class="mk-l">${esc(l)}</div><div class="mk-v num">${v}</div>${sub ? `<div class="mk-s">${esc(sub)}</div>` : ''}</div>`;
  const kpis = (xs) => `<div class="mkrow">${xs.join('')}</div>`;
  const seccion = (t, cuerpo, extra = '', id = '') => `<section class="card msec"${id ? ` id="${id}"` : ''}><div class="msec-h"><h3>${esc(t)}</h3>${extra}</div>${cuerpo}</section>`;
  const on = (el, s, ev, fn) => el.querySelectorAll(s).forEach((x) => x.addEventListener(ev, fn));
  const sel = (id, opts, val, cls = '') => `<select id="${id}"${cls ? ` class="${cls}"` : ''}>${Object.entries(opts).map(([k, l]) => `<option value="${esc(k)}"${k === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  function tabla(cols, filas, vacio = 'Sin registros.') {
    if (!filas.length) return `<div class="mvacio">${esc(vacio)}</div>`;
    return `<div class="tablewrap"><table class="mtab"><thead><tr>${cols.map((c) => `<th class="${c.num ? 'r' : ''}">${c.th || esc(c.l)}</th>`).join('')}</tr></thead><tbody>${filas.map((f) => `<tr>${cols.map((c) => `<td class="${c.num ? 'r num' : ''}">${c.html ? c.html(f) : esc(c.v ? c.v(f) : f[c.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  // Etiqueta visible solo para Dirección en lo que el resto del equipo no ve.
  const conf = (ctx, clave) => (ctx.esDirector() ? `<span class="mconf" title="${esc(AC.CONFIDENCIAL[clave] || '')}">Confidencial · solo Dirección</span>` : '');
  const nombre = (S, id) => (S.usuarios.find((u) => u.id === id) || {}).nombre || id || '—';
  const usuariosOpts = (S, excluir) => ({ '': 'Elegir…', ...Object.fromEntries(S.usuarios.filter((u) => u.id !== excluir && u.activo !== 'No').map((u) => [u.id, u.nombre])) });
  const tonoStock = { bajo_minimo: 'rojo', cerca_minimo: 'ambar', sobre_maximo: 'azul', ok: 'verde' };
  const tonoOc = { por_aprobar: 'ambar', enviada: 'azul', confirmada: 'azul', parcial: 'ambar', recibida: 'verde', anulada: '' };
  const sigId = (S, tabla, pref) => C.siguienteId(pref, (S[tabla] || []).map((x) => x.id), S.__hoy || undefined);

  // =================================================================== INVENTARIOS
  function vistaInventario(el, S, ctx) {
    const dir = ctx.esDirector();
    const filas = CY.tablaStock(S.items, S.movimientos);
    const val = CY.valorInventario(filas);
    const atras = CY.ocAtrasadas(S.ordenesCompra, ctx.hoy);
    const abiertas = S.ordenesCompra.filter((o) => !['recibida', 'anulada'].includes(o.estado));
    const pedidosConReserva = S.pedidos.filter((p) => Object.values(INV.reservadoPara(S.movimientos, p.codigo_pedido)).some((q) => q > 0));
    const yo = ctx.yo();
    el.innerHTML =
      kpis([
        kpi('Artículos', fnum(filas.length)),
        kpi('Cerca o bajo el mínimo', fnum(filas.filter((f) => ['bajo_minimo', 'cerca_minimo'].includes(f.estado)).length), 'aviso enviado a Compras', filas.some((f) => f.estado === 'bajo_minimo') ? 'warn' : ''),
        kpi('Órdenes de compra abiertas', fnum(abiertas.length), atras.length ? `${atras.length} atrasada(s)` : 'ninguna atrasada', atras.length ? 'warn' : ''),
        kpi('Pedidos con material reservado', fnum(pedidosConReserva.length)),
        ...(dir ? [kpi('Valor del inventario', usd(val.totalUsd, 0), val.sinCosto ? `${val.sinCosto} artículo(s) sin costo` : 'a costo medio')] : []),
      ]) +
      seccion('Existencias', `<p class="mhint"><b>Reservado</b>: apartado para pedidos ganados. <b>Libre</b>: lo que se puede vender o usar. Cuando lo libre baja del mínimo (o queda a menos de 15 % por encima), Compras recibe un aviso con la cantidad para volver al óptimo.</p>` + tabla([
        { l: 'Código', k: 'codigo' }, { l: 'Artículo', k: 'descripcion' }, { l: 'Planta', k: 'planta' },
        { l: 'Físico', num: 1, v: (f) => fnum(f.fisico, 0) }, { l: 'Reservado', num: 1, v: (f) => fnum(f.reservado, 0) },
        { l: 'Libre', num: 1, html: (f) => `<b>${fnum(f.libre, 0)}</b> ${esc(f.unidad)}` },
        { l: 'Mínimo', num: 1, v: (f) => fnum(f.minimo) }, { l: 'Óptimo', num: 1, v: (f) => fnum(f.optimo) }, { l: 'Máximo', num: 1, v: (f) => fnum(f.maximo) },
        { l: 'Estado', html: (f) => pill(CY.ESTADOS_STOCK[f.estado], tonoStock[f.estado]) },
        ...(dir ? [{ l: 'Valor medio unit.', th: 'Valor medio unit. <span class="mconf-s">conf.</span>', num: 1, v: (f) => (f.costoMedio == null ? '—' : usd(f.costoMedio)) }, { l: 'Valor', th: 'Valor US$ <span class="mconf-s">conf.</span>', num: 1, v: (f) => (f.valor == null ? '—' : usd(f.valor, 0)) }] : []),
      ], filas) + (ctx.puedeEditar('inventario') ? `<div class="mform"><label>Artículo ${sel('nv-cod', Object.fromEntries(S.items.map((i) => [i.codigo, i.descripcion])), S.items[0]?.codigo)}</label><label>Mínimo <input id="nv-min" type="number" min="0"></label><label>Óptimo <input id="nv-opt" type="number" min="0"></label><label>Máximo <input id="nv-max" type="number" min="0"></label><button class="btn" id="nv-ok">Cambiar niveles</button></div>` : ''), dir ? conf(ctx, 'inventario.valor') : '') +
      seccion('Reserva automática de los pedidos ganados', `<p class="mhint">Al marcar una oferta como ganada, el sistema revisa solo la lista de materiales contra el inventario: reserva lo que hay, crea la orden de producción de lo que se fabrica y la orden de compra de lo que se compra, y avisa a cada área. No hace falta pulsar nada; «Volver a revisar» solo se usa si cambió el pedido.</p>` + tabla([
        { l: 'Pedido', v: (p) => `${p.codigo_pedido} · ${p.cliente}` },
        { l: 'Revisado', html: (p) => (p.revisado_en ? pill(`Automático · ${fecha(p.revisado_en)}`, 'verde') : S.movimientos.some((m) => m.pedido_ref === p.codigo_pedido && m.tipo === 'reserva') || S.ordenesProduccion.some((o) => o.pedido_ref === p.codigo_pedido) ? pill('Sí', 'verde') : pill('Pendiente', 'ambar')) },
        { l: 'Reservado', v: (p) => Object.entries(INV.reservadoPara(S.movimientos, p.codigo_pedido)).filter(([, q]) => q > 0).map(([c, q]) => `${c}: ${fnum(q)}`).join(' · ') || '—' },
        { l: 'Órdenes', v: (p) => { const op = S.ordenesProduccion.filter((o) => o.pedido_ref === p.codigo_pedido).length, oc = S.ordenesCompra.filter((o) => o.pedido_ref === p.codigo_pedido).length; return `${op} de producción · ${oc} de compra`; } },
        { l: 'Etapa', v: (p) => (S.entregas.some((e) => e.pedido_ref === p.codigo_pedido) ? 'Entregado' : S.obras.some((o) => o.pedido_ref === p.codigo_pedido && ['en_curso', 'terminada', 'valuada', 'cerrada'].includes(o.estado)) ? 'En instalación' : 'Preparando') },
        { l: '', html: (p) => (ctx.puedeEditar('inventario') && !S.entregas.some((e) => e.pedido_ref === p.codigo_pedido) ? `<button class="btn inv-rev" data-ref="${esc(p.codigo_pedido)}">Volver a revisar</button>` : '') },
      ], S.pedidos.filter((p) => !['cerrado', 'anulado'].includes(C.norm(p.estado))))) +
      seccion('Órdenes de compra', `<p class="mhint">1) El sistema la crea al faltar material. 2) Compras abre el borrador de correo, lo revisa y lo envía desde su correo. 3) Inventarios hace seguimiento y, cuando llega, da la entrada con el documento del proveedor y un testigo. Ahí se cierra la orden, se reserva para el pedido y se avisa a quien lo necesita.</p>` + tabla([
        { l: 'N.º', k: 'id' }, { l: 'Artículo', k: 'descripcion' }, { l: 'Cantidad', num: 1, v: (o) => `${fnum(o.cantidad)} ${o.unidad}` }, { l: 'Recibido', num: 1, v: (o) => fnum(C.num(o.recibido) || (o.estado === 'recibida' ? o.cantidad : 0)) },
        { l: 'Proveedor', v: (o) => o.proveedor || '—' }, { l: 'Pedido', v: (o) => o.pedido_ref || 'Reposición' },
        { l: 'Llega', html: (o) => { const a = atras.find((x) => x.oc.id === o.id); return `${fecha(o.fecha_prometida || o.fecha_requerida)}${a ? ' ' + pill(`${a.dias} d de atraso`, 'rojo') : ''}`; } },
        { l: 'Estado', html: (o) => pill(CY.ESTADOS_OC[o.estado] || o.estado, tonoOc[o.estado]) },
        { l: '', html: (o) => (o.estado === 'por_aprobar' && ctx.puedeEditar('proveedores') ? `<button class="btn oc-mail" data-id="${o.id}">Preparar correo</button>` : ['enviada', 'confirmada', 'parcial'].includes(o.estado) && ctx.puedeEditar('inventario') ? `<button class="btn primary oc-rec" data-id="${o.id}">Dar entrada</button>` : '') },
      ], S.ordenesCompra.slice().sort((a, b) => (['recibida', 'anulada'].includes(a.estado) ? 1 : 0) - (['recibida', 'anulada'].includes(b.estado) ? 1 : 0) || String(b.fecha).localeCompare(a.fecha)))) +
      seccion('Despachar un pedido (entrega)', `<p class="mhint">Así se indica que un material salió: elija el pedido, el destino y el n.º de nota de entrega. Sale del inventario lo reservado para ese pedido y se avisa a Ventas y Post venta (entrega al cliente) o a Obras (material en obra).</p>` + (pedidosConReserva.length ? `<div class="mform"><label>Pedido ${sel('dp-ped', Object.fromEntries(pedidosConReserva.map((p) => [p.codigo_pedido, `${p.codigo_pedido} · ${p.cliente}`])), pedidosConReserva[0].codigo_pedido)}</label><label>Destino ${sel('dp-dest', { cliente: 'Entrega al cliente', obra: 'A obra (instalación)' }, CY.conMontaje(pedidosConReserva[0]) ? 'obra' : 'cliente')}</label><label>N.º nota de entrega <input id="dp-doc" placeholder="NE-…"></label><label>Recibe <input id="dp-rec" placeholder="Nombre de quien recibe"></label><button class="btn primary" id="dp-ok">Despachar</button></div>` : '<div class="mvacio">No hay pedidos con material reservado.</div>')) +
      seccion('Etiquetas QR', `<p class="mhint">Una etiqueta por bulto (bobina, caja, paquete). Se imprime en papel adhesivo en cualquier impresora. Al escanearla con el teléfono se abre el alta o la salida de ese bulto, siempre con testigo.</p>
        <div class="mform"><label>Artículo ${sel('qr-cod', Object.fromEntries(S.items.map((i) => [i.codigo, i.descripcion])), S.items[0]?.codigo)}</label><label>N.º de bultos <input id="qr-n" type="number" min="1" max="60" value="4"></label><label>Cantidad por bulto <input id="qr-q" type="number" min="0" value="1"></label><button class="btn" id="qr-gen">Generar e imprimir</button></div>
        <div class="mform"><label class="grow">Escanear o escribir el código de la etiqueta <input id="qr-lee" placeholder="CTL|BOB-26|B-2026-0001"></label><button class="btn" id="qr-cam">Usar cámara</button><button class="btn primary" id="qr-usar">Registrar bulto</button></div><div id="qr-hoja"></div>`) +
      seccion('Conteos físicos', `<p class="mhint">Cuenta una persona y firma otra como testigo. Los resultados los revisa Dirección.</p>` + tabla([{ l: 'Fecha', v: (c) => fecha(c.fecha) }, { l: 'Artículo', v: (c) => (S.items.find((i) => i.codigo === c.codigo) || {}).descripcion || c.codigo }, { l: 'Contado', num: 1, v: (c) => fnum(c.cantidad_contada) }, { l: 'Contó', v: (c) => nombre(S, c.contado_por) }, { l: 'Testigo', v: (c) => nombre(S, c.testigo) }], (S.conteos || []).slice().reverse()) +
        (ctx.puedeEditar('inventario') ? `<div class="mform"><label>Artículo ${sel('ct-cod', Object.fromEntries(S.items.map((i) => [i.codigo, i.descripcion])), S.items[0]?.codigo)}</label><label>Cantidad contada <input id="ct-q" type="number" min="0"></label><label>Testigo ${sel('ct-t', usuariosOpts(S, yo.id), '')}</label><button class="btn" id="ct-ok">Registrar conteo</button></div>` : '')) +
      seccion('Últimos movimientos', tabla([{ l: 'Fecha', v: (m) => fecha(m.fecha) }, { l: 'Tipo', v: (m) => INV.TIPOS_MOV[m.tipo]?.l || m.tipo }, { l: 'Artículo', v: (m) => (S.items.find((i) => i.codigo === m.codigo) || {}).descripcion || m.codigo }, { l: 'Cantidad', num: 1, v: (m) => fnum(m.cantidad) }, { l: 'Pedido', v: (m) => m.pedido_ref || '—' }, { l: 'Documento', v: (m) => m.documento || '—' }, { l: 'Responsable', v: (m) => nombre(S, m.usuario) }, { l: 'Testigo', v: (m) => (m.testigo ? nombre(S, m.testigo) : '—') }], S.movimientos.slice(-15).reverse()));

    el.querySelector('#nv-ok')?.addEventListener('click', () => {
      const it = S.items.find((i) => i.codigo === el.querySelector('#nv-cod').value);
      const n = (id) => el.querySelector(id).value;
      const nuevo = { minimo: n('#nv-min') === '' ? it.minimo : C.num(n('#nv-min')), optimo: n('#nv-opt') === '' ? it.optimo : C.num(n('#nv-opt')), maximo: n('#nv-max') === '' ? it.maximo : C.num(n('#nv-max')) };
      if (C.num(nuevo.optimo) && (C.num(nuevo.optimo) < C.num(nuevo.minimo) || (C.num(nuevo.maximo) && C.num(nuevo.optimo) > C.num(nuevo.maximo)))) return ctx.toast('El óptimo debe estar entre el mínimo y el máximo.');
      Object.assign(it, nuevo);
      ctx.audit({ accion: 'editar', area: 'inventario', tabla: 'Inv_Items', ref: it.codigo, detalle: `Niveles mín ${nuevo.minimo} · ópt ${nuevo.optimo} · máx ${nuevo.maximo}` });
      ctx.refrescar();
    });
    on(el, '.inv-rev', 'click', (e) => ctx.revisarPedido(e.target.dataset.ref, { manual: true }));
    on(el, '.oc-mail', 'click', async (e) => {
      const oc = S.ordenesCompra.find((o) => o.id === e.target.dataset.id);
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
      ctx.audit({ accion: 'editar', area: 'proveedores', tabla: 'Ordenes_Compra', ref: oc.id, detalle: `Enviada a ${r.proveedor}` });
      ctx.refrescar();
    });
    on(el, '.oc-rec', 'click', async (e) => {
      const oc = S.ordenesCompra.find((o) => o.id === e.target.dataset.id);
      const r = await ctx.formulario(`Entrada de inventario · ${oc.id} · ${oc.descripcion}`, [
        { id: 'cantidad', l: `Cantidad recibida (${oc.unidad})`, tipo: 'number', valor: C.r2(C.num(oc.cantidad) - C.num(oc.recibido)) },
        { id: 'documento', l: 'N.º nota de entrega o factura del proveedor', valor: '' },
        { id: 'costo_unitario_usd', l: `Costo unitario US$ por ${oc.unidad} (lo ve solo Dirección)`, tipo: 'number', valor: '' },
        { id: 'testigo', l: 'Testigo (otra persona)', opciones: usuariosOpts(S, ctx.usuario), valor: '' },
        { id: 'bultos', l: 'N.º de bultos para etiquetar (opcional)', tipo: 'number', valor: '' },
      ]);
      if (!r) return;
      const res = CY.recibirOC(oc, { ...r, recibido_por: ctx.usuario, fecha: ctx.hoy }, { items: S.items, pedidos: S.pedidos, fecha_hora: ctx.ahoraIso });
      if (res.errores.length) return ctx.toast(res.errores.join(' '));
      res.movimientos.forEach((m) => ctx.guardar('movimientos', { ...m, id: sigId(S, 'movimientos', 'M') }));
      Object.assign(oc, res.oc);
      (S.avisos || []).filter((a) => a.ref === oc.id && a.tipo === 'oc_atrasada').forEach((a) => { a.estado = 'resuelto'; });
      ctx.audit({ accion: 'editar', area: 'inventario', tabla: 'Ordenes_Compra', ref: oc.id, detalle: `${CY.ESTADOS_OC[oc.estado]} · doc ${r.documento}` });
      ctx.avisar(res.avisos);
      if (C.num(r.bultos) > 0) generarEtiquetas(oc.codigo, C.num(r.bultos), C.r2(C.num(r.cantidad) / C.num(r.bultos)), 'en_almacen');
      ctx.toast(`Entrada registrada.${res.avisos.length ? ' Avisado: ' + res.avisos.map((a) => AV.AREAS_AVISO[a.area]).join(', ') + '.' : ''}`);
      ctx.refrescar();
    });
    el.querySelector('#dp-ok')?.addEventListener('click', () => {
      const p = S.pedidos.find((x) => x.codigo_pedido === el.querySelector('#dp-ped').value);
      const r = CY.despachar(p, { documento: el.querySelector('#dp-doc').value, destino: el.querySelector('#dp-dest').value, recibe: el.querySelector('#dp-rec').value, usuario: ctx.usuario, fecha_hora: ctx.ahoraIso, movs: S.movimientos, items: S.items });
      if (r.errores.length) return ctx.toast(r.errores.join(' '));
      r.movimientos.forEach((m) => ctx.guardar('movimientos', { ...m, id: sigId(S, 'movimientos', 'M') }));
      if (r.entrega.destino === 'obra') { const ob = S.obras.find((o) => o.pedido_ref === p.codigo_pedido); if (ob) ob.fecha_entrega_material = ctx.hoy; } else ctx.guardar('entregas', r.entrega);
      ctx.avisar(r.avisos);
      ctx.toast(`Despachado con nota ${r.entrega.documento}.`);
      ctx.refrescar();
    });
    const generarEtiquetas = (codigo, n, q, estado = 'impresa') => {
      const item = S.items.find((i) => i.codigo === codigo);
      const nuevas = [];
      for (let i = 0; i < Math.min(60, n); i++) { const id = C.siguienteId('B', (S.etiquetas || []).map((x) => x.id), ctx.hoy); const et = { id, codigo, bulto: id, cantidad: q, fecha: ctx.hoy, creada_por: ctx.usuario, estado }; (S.etiquetas = S.etiquetas || []).push(et); nuevas.push(et); }
      ctx.audit({ accion: 'crear', area: 'inventario', tabla: 'Inv_Etiquetas', ref: `${nuevas[0].id}…`, detalle: `${nuevas.length} etiquetas de ${codigo}` });
      const pdf = () => ({ nombre: `Etiquetas-${codigo}-${ctx.hoy}.pdf`, tipo: 'application/pdf', datos: EX.pdfEtiquetas(nuevas.map((et) => ({ matriz: QR.generar(QR.contenidoEtiqueta(codigo, et.bulto)), lineas: [item.descripcion, `${codigo} · ${et.bulto}`, `${fnum(q)} ${item.unidad} · ${fecha(ctx.hoy)}`] })), { titulo: `Etiquetas ${codigo}`, pie: 'Grupo Centrolit' }) });
      ctx.imprimir(`<div class="metq-hoja">${nuevas.map((et) => `<div class="metq">${QR.svg(QR.contenidoEtiqueta(codigo, et.bulto), { tam: 110 })}<div><b>${esc(item.descripcion)}</b><br>${esc(codigo)} · ${esc(et.bulto)}<br>${fnum(q)} ${esc(item.unidad)} · ${fecha(ctx.hoy)}</div></div>`).join('')}</div>`, `Etiquetas ${codigo}`, { pdf });
    };
    el.querySelector('#qr-gen').addEventListener('click', () => generarEtiquetas(el.querySelector('#qr-cod').value, C.num(el.querySelector('#qr-n').value) || 1, C.num(el.querySelector('#qr-q').value)));
    const usarBulto = async (texto) => {
      const d = QR.leerEtiqueta(texto);
      if (!d) return ctx.toast('Ese código no es una etiqueta de Centrolit.');
      const item = S.items.find((i) => i.codigo === d.codigo);
      if (!item) return ctx.toast(`Artículo ${d.codigo} no está en el catálogo.`);
      const et = (S.etiquetas || []).find((x) => x.bulto === d.bulto) || { cantidad: '' };
      const yaEntro = et.estado === 'en_almacen' || S.movimientos.some((m) => m.bulto === d.bulto && ['entrada', 'inicial'].includes(m.tipo));
      if (et.estado === 'salida') return ctx.toast(`El bulto ${d.bulto} ya salió del almacén.`);
      const r = await ctx.formulario(`Bulto ${d.bulto} · ${item.descripcion}`, [
        { id: 'tipo', l: 'Movimiento', opciones: yaEntro ? { salida: 'Salida (despacho o consumo)' } : { entrada: 'Alta (entrada al almacén)' }, valor: yaEntro ? 'salida' : 'entrada' },
        { id: 'cantidad', l: `Cantidad (${item.unidad})`, tipo: 'number', valor: et.cantidad },
        { id: 'pedido_ref', l: 'Pedido (en salidas)', opciones: { '': '—', ...Object.fromEntries(S.pedidos.map((p) => [p.codigo_pedido, p.codigo_pedido])) }, valor: '' },
        { id: 'documento', l: 'Documento (nota de entrega, guía, OC)', valor: '' },
        { id: 'testigo', l: 'Testigo (otra persona)', opciones: usuariosOpts(S, ctx.usuario), valor: '' },
      ]);
      if (!r) return;
      const err = [];
      if (!r.testigo) err.push('Falta el testigo.');
      if (!String(r.documento).trim()) err.push('Falta el documento.');
      if (r.tipo === 'salida' && !r.pedido_ref) err.push('Una salida necesita el pedido.');
      if (err.length) return ctx.toast(err.join(' '));
      ctx.guardar('movimientos', { id: sigId(S, 'movimientos', 'M'), fecha: ctx.hoy, codigo: item.codigo, tipo: r.tipo, cantidad: C.num(r.cantidad), pedido_ref: r.pedido_ref, documento: r.documento, usuario: ctx.usuario, testigo: r.testigo, bulto: d.bulto, nota: 'Por etiqueta QR' });
      if (et.id) et.estado = r.tipo === 'salida' ? 'salida' : 'en_almacen';
      ctx.toast('Bulto registrado.'); ctx.refrescar();
    };
    el.querySelector('#qr-usar').addEventListener('click', () => usarBulto(el.querySelector('#qr-lee').value));
    el.querySelector('#qr-cam').addEventListener('click', () => ctx.escanear((t) => usarBulto(t)));
    el.querySelector('#ct-ok')?.addEventListener('click', () => {
      const t = el.querySelector('#ct-t').value, q = el.querySelector('#ct-q').value;
      if (q === '') return ctx.toast('Indique la cantidad contada.');
      if (!t) return ctx.toast('El conteo necesita un testigo distinto de quien cuenta.');
      ctx.guardar('conteos', { id: sigId(S, 'conteos', 'CT'), fecha: ctx.hoy, codigo: el.querySelector('#ct-cod').value, cantidad_contada: C.num(q), contado_por: ctx.usuario, testigo: t });
      ctx.toast('Conteo registrado.'); ctx.refrescar();
    });
  }

  // =================================================================== PRODUCCIÓN
  function vistaProduccion(el, S, ctx) {
    const activas = S.ordenesProduccion.filter((o) => !['terminada', 'anulada'].includes(o.estado))
      .sort((a, b) => (C.num(a.prioridad) || 999) - (C.num(b.prioridad) || 999) || String(a.fecha_objetivo || '9999').localeCompare(String(b.fecha_objetivo || '9999')));
    const editar = ctx.puedeEditar('produccion');
    const pedSel = S._opPed || S.pedidos[0]?.codigo_pedido;
    const prods = CY.productosAFabricar(pedSel, { lineas: S.lineas, items: S.items, movs: S.movimientos, ops: S.ordenesProduccion });
    const unidad = (o) => ((S.items.find((i) => C.norm(i.descripcion) === C.norm(o.producto)) || {}).unidad || (o.metros ? 'ml' : 'unid'));
    const cant = (o) => (/^(ml|m)$/.test(C.norm(unidad(o))) ? C.num(o.metros) : C.num(o.cantidad_laminas));
    el.innerHTML =
      seccion('Prioridad de fabricación', `<p class="mhint">El plan de 2 semanas sigue este orden. Suba o baje un pedido con las flechas. Cuando una orden termina, márquela: entra al inventario reservada para su pedido y se avisa a Ventas (si es para entregar) o a Obras (si va a instalación).</p>` + tabla([
        { l: '#', num: 1, v: (o) => o.prioridad || '—' }, { l: 'Orden', k: 'id' }, { l: 'Pedido', v: (o) => `${o.pedido_ref} · ${o.cliente || ''}` }, { l: 'Producto', k: 'producto' },
        { l: 'Cantidad', num: 1, v: (o) => `${fnum(cant(o))} ${unidad(o)}` }, { l: 'Objetivo', v: (o) => fecha(o.fecha_objetivo) },
        { l: 'Estado', html: (o) => pill(o.estado.replace('_', ' '), o.estado === 'en_proceso' ? 'azul' : 'ambar') + (o.materiales_ok === 'No' ? ' ' + pill('sin materiales', 'rojo') : '') },
        { l: '', html: (o) => (editar ? `<button class="btn op-up" data-id="${o.id}" aria-label="Subir">↑</button> <button class="btn op-down" data-id="${o.id}" aria-label="Bajar">↓</button> <button class="btn primary op-fin" data-id="${o.id}">Terminada</button>` : '') },
      ], activas, 'No hay órdenes abiertas.')) +
      (editar ? seccion('Nueva orden de producción desde un pedido', `<div class="mform"><label>Pedido ${sel('op-ped', Object.fromEntries(S.pedidos.map((p) => [p.codigo_pedido, `${p.codigo_pedido} · ${p.cliente}`])), pedSel)}</label></div>` + tabla([
        { l: 'Producto', k: 'producto' }, { l: 'Planta', k: 'planta' }, { l: 'Pide el pedido', num: 1, v: (x) => `${fnum(x.necesita)} ${x.unidad}` }, { l: 'Reservado', num: 1, v: (x) => fnum(x.reservado) }, { l: 'Ya en órdenes', num: 1, v: (x) => fnum(x.enOrden) },
        { l: 'Por ordenar', num: 1, html: (x) => `<b>${fnum(x.porOrdenar)}</b>` },
        { l: '', html: (x) => `<input type="number" class="op-q" data-cod="${x.codigo}" value="${x.porOrdenar}" min="0" style="width:90px" aria-label="Cantidad"> <button class="btn op-crear" data-cod="${x.codigo}">Crear orden</button>` },
      ], prods, 'Este pedido no tiene productos de fabricación propia.')) : '') +
      '<div id="prod-base"></div>';
    const base = el.querySelector('#prod-base');
    V.vistaProduccion(base, S, ctx);
    const mover = (id, dir) => { CY.priorizar(S.ordenesProduccion, id, dir).forEach(({ id: i, prioridad }) => { S.ordenesProduccion.find((o) => o.id === i).prioridad = prioridad; }); ctx.audit({ accion: 'editar', area: 'produccion', tabla: 'Ordenes_Produccion', ref: id, detalle: `Prioridad ${dir}` }); ctx.refrescar(); };
    on(el, '.op-up', 'click', (e) => mover(e.target.dataset.id, 'arriba'));
    on(el, '.op-down', 'click', (e) => mover(e.target.dataset.id, 'abajo'));
    on(el, '.op-fin', 'click', async (e) => {
      const op = S.ordenesProduccion.find((o) => o.id === e.target.dataset.id);
      const r = await ctx.formulario(`Terminar ${op.id} · ${op.producto}`, [{ id: 'cantidad', l: `Cantidad terminada (${unidad(op)})`, tipo: 'number', valor: cant(op) }]);
      if (!r) return;
      const res = CY.terminarOP(op, { cantidad: r.cantidad, usuario: ctx.usuario, fecha_hora: ctx.ahoraIso, items: S.items, pedidos: S.pedidos });
      if (res.errores.length) return ctx.toast(res.errores.join(' '));
      res.movimientos.forEach((m) => ctx.guardar('movimientos', { ...m, id: sigId(S, 'movimientos', 'M') }));
      Object.assign(op, res.op);
      ctx.audit({ accion: 'editar', area: 'produccion', tabla: 'Ordenes_Produccion', ref: op.id, detalle: `Terminada: ${res.op.cantidad_terminada}` });
      if (!S.ordenesProduccion.some((o) => o.pedido_ref === op.pedido_ref && !['terminada', 'anulada'].includes(o.estado))) (S.avisos || []).filter((a) => a.tipo === 'produccion_pendiente' && a.ref === op.pedido_ref).forEach((a) => { a.estado = 'resuelto'; });
      ctx.avisar(res.avisos);
      ctx.toast(`${op.id} terminada.${res.avisos.length ? ' Avisado: ' + AV.AREAS_AVISO[res.avisos[0].area] + '.' : ''}`);
      ctx.refrescar();
    });
    el.querySelector('#op-ped')?.addEventListener('change', (e) => { S._opPed = e.target.value; ctx.refrescar(); });
    on(el, '.op-crear', 'click', (e) => {
      const x = prods.find((p) => p.codigo === e.target.dataset.cod);
      const q = C.num(el.querySelector(`.op-q[data-cod="${x.codigo}"]`).value);
      if (!(q > 0)) return ctx.toast('Indique la cantidad.');
      const p = S.pedidos.find((y) => y.codigo_pedido === pedSel);
      const item = S.items.find((i) => i.codigo === x.codigo);
      const linea = Object.keys(PROD.LINEAS).find((k) => C.norm(PROD.LINEAS[k].planta) === C.norm(item.planta)) || '';
      const ml = /^(ml|m)$/.test(C.norm(item.unidad));
      const op = { id: C.siguienteId('OP', S.ordenesProduccion.map((o) => o.id), ctx.hoy), fecha: ctx.hoy, linea, pedido_ref: pedSel, cliente: p.cliente, obra: p.tipo_obra, producto: item.descripcion, largo_m: x.linea.largo_m || '', cantidad_laminas: ml ? (x.linea.largo_m ? Math.ceil(q / C.num(x.linea.largo_m)) : '') : q, metros: ml ? q : '', fecha_objetivo: p.fecha_requerida, prioridad: activas.length + 1, estado: 'pendiente', materiales_ok: '', creado_por: ctx.usuario, nota: 'Creada desde el pedido' };
      ctx.guardar('ordenesProduccion', op);
      ctx.toast(`${op.id} creada con prioridad ${op.prioridad}.`); ctx.refrescar();
    });
  }

  // =================================================================== MANTENIMIENTO
  function vistaMantenimiento(el, S, ctx) {
    const dir = ctx.esDirector();
    const k = MAN.kpis({ equipos: S.equipos, ordenes: S.ordenesMant, hoy: ctx.hoy });
    const eq = (c) => (S.equipos.find((e) => e.codigo === c) || {}).nombre || c;
    const G = root.VistasModulos;
    const L = S.ordenesMant.filter((o) => o.motivo || o.hallazgos).slice().reverse();
    el.innerHTML =
      seccion('Registrar intervención', `<p class="mhint">Motivo, tipo de falla, qué falló y el siguiente paso. El costo (repuestos, servicio externo) lo carga mantenimiento, pero solo lo ven Alberto y Violeta.</p>
        <div class="mform"><label>Máquina o molde ${sel('mt-eq', { '': 'Elegir…', ...Object.fromEntries(S.equipos.map((e) => [e.codigo, `${e.nombre} (${e.planta})`])) }, '')}</label><label>Motivo ${sel('mt-mot', { '': 'Elegir…', ...MAN.MOTIVOS }, '')}</label><label>Tipo de falla ${sel('mt-nat', { '': '—', ...MAN.NATURALEZA }, '')}</label><label>Horas de parada <input id="mt-h" type="number" min="0" value="0"></label></div>
        <div class="mform"><label class="grow">Qué falló <input id="mt-que" placeholder="Ej.: rodamiento del rodillo 3, fusible del tablero…"></label><label>Costo US$ (confidencial) <input id="mt-usd" type="number" min="0" value="0"></label><label>Siguiente paso ${sel('mt-sig', { '': '—', ...MAN.SIGUIENTE_PASO }, '')}</label><label>Estado ${sel('mt-est', { hecha: 'Resuelta', pendiente: 'Pendiente' }, 'hecha')}</label><button class="btn primary" id="mt-ok">Registrar</button></div>`) +
      `<div class="mgrid3">${seccion('Por motivo', G.grafAnillo(k.porMotivo))}${seccion('Mecánica, eléctrica o humana', G.grafAnillo(k.porNaturaleza))}${seccion('Siguiente paso', G.grafAnillo(k.porSiguientePaso))}</div>` +
      (dir ? seccion('Costo de las fallas por máquina', `<div class="mkrow">${kpi('Costo total', usd(k.impactoUsd, 0))}</div>` + G.grafColumnas(Object.keys(k.impactoPorEquipo).map(eq), [{ nombre: 'US$', valores: Object.values(k.impactoPorEquipo) }], { fmt: (v) => 'US$ ' + fnum(v) }), conf(ctx, 'mantenimiento.impacto')) : '') +
      seccion('Intervenciones', tabla([
        { l: 'Fecha', v: (o) => fecha(o.fecha_realizada || o.fecha_programada) }, { l: 'Máquina o molde', v: (o) => eq(o.equipo) }, { l: 'Motivo', v: (o) => MAN.MOTIVOS[o.motivo] || o.tipo }, { l: 'Falla', v: (o) => MAN.NATURALEZA[o.naturaleza] || '—' },
        { l: 'Qué falló', v: (o) => o.hallazgos || '—' }, { l: 'Parada (h)', num: 1, v: (o) => fnum(o.horas_parada) }, { l: 'Siguiente paso', v: (o) => MAN.SIGUIENTE_PASO[o.siguiente_paso] || '—' },
        ...(dir ? [{ l: 'Costo', th: 'Costo US$ <span class="mconf-s">conf.</span>', num: 1, v: (o) => (C.num(o.impacto_usd) ? usd(o.impacto_usd, 0) : '—') }] : []),
      ], L)) + '<div id="mt-base"></div>';
    V.vistaMantenimiento(el.querySelector('#mt-base'), S, ctx);
    el.querySelector('#mt-ok').addEventListener('click', () => {
      const g = (id) => el.querySelector(id).value;
      const o = { id: C.siguienteId('OT', S.ordenesMant.map((x) => x.id), ctx.hoy), equipo: g('#mt-eq'), tipo: g('#mt-mot') === 'preventivo' ? 'mensual' : 'correctivo', motivo: g('#mt-mot'), naturaleza: g('#mt-nat'), hallazgos: g('#mt-que'), horas_parada: C.num(g('#mt-h')), impacto_usd: C.num(g('#mt-usd')), siguiente_paso: g('#mt-sig'), estado: g('#mt-est'), fecha_programada: ctx.hoy, fecha_realizada: g('#mt-est') === 'hecha' ? ctx.hoy : '', tecnico: ctx.yo().nombre };
      const err = MAN.validarOrden(o);
      if (err.length) return ctx.toast(err.join(' '));
      ctx.guardar('ordenesMant', o); ctx.toast(`${o.id} registrada.`); ctx.refrescar();
    });
  }

  // =================================================================== INSTALACIÓN
  function vistaInstalacion(el, S, ctx) {
    const dir = ctx.esDirector();
    const enCurso = S.obras.filter((o) => ['programada', 'en_curso', 'pausada'].includes(o.estado));
    const partes = (S.partesObra || []).slice().reverse();
    el.innerHTML =
      seccion('Parte diario de obra', `<p class="mhint">Pensado para el teléfono del jefe de cuadrilla: un minuto al final del día. También puede mandarse por correo (abajo).</p>
        <div class="mmovil"><label>Obra ${sel('po-obra', Object.fromEntries(enCurso.map((o) => [o.id, `${o.id} · ${o.obra}`])), enCurso[0]?.id)}</label><label>Fecha <input id="po-f" type="date" value="${ctx.hoy}"></label><label>Personas <input id="po-p" type="number" min="0" inputmode="numeric"></label><label>Horas trabajadas <input id="po-h" type="number" min="0" value="8" inputmode="numeric"></label><label>m² o ml del día <input id="po-m" type="number" min="0" inputmode="decimal"></label><label>Avance <textarea id="po-a" rows="2" placeholder="Qué se hizo hoy"></textarea></label><label>Incidencias <input id="po-i" placeholder="Lluvia, falta de andamio…"></label><label>Material faltante <input id="po-mf"></label><label>Foto <input id="po-foto" type="file" accept="image/*" capture="environment"></label><button class="btn primary" id="po-ok">Enviar parte</button></div>` +
        tabla([{ l: 'Fecha', v: (p) => fecha(p.fecha) }, { l: 'Obra', k: 'obra_id' }, { l: 'Personas', num: 1, v: (p) => fnum(p.personas) }, { l: 'Horas', num: 1, v: (p) => fnum(p.horas) }, { l: 'Del día', num: 1, v: (p) => fnum(p.m2_dia) }, { l: 'Avance', k: 'avance' }, { l: 'Faltante', v: (p) => p.material_faltante || '—' }, { l: 'Vía', v: (p) => (p.origen === 'correo' ? 'Correo' : 'Teléfono') }], partes.slice(0, 8), 'Sin partes cargados.')) +
      seccion('Parte por correo (alternativa al teléfono)', `<p class="mhint">Para quien no quiera usar el formulario: el jefe de cuadrilla manda un correo a una dirección de la empresa (por ejemplo partes@…) con un dato por línea, como en el ejemplo. El sistema lee ese correo y carga el parte solo, sin que nadie lo copie a mano. Abajo puede probar cómo lo lee:</p><textarea id="pc-txt" class="mtext" rows="7">Obra: ${esc(enCurso[0]?.id || 'OB-…')}\nFecha: ${ctx.hoy.split('-').reverse().join('/')}\nPersonas: 5\nHoras: 8\nM2: 140\nAvance: Cubierta del ala norte terminada, iniciando cumbreras\nMaterial faltante: 2 cajas de tornillos 10x3/4</textarea><div class="mform"><button class="btn" id="pc-ok">Leer y cargar</button></div>`) +
      seccion('Obras en curso: marcar terminada', `<p class="mhint">Así se indica que una obra se entregó: fecha de fin y n.º del acta de entrega firmada. Se avisa a Dirección (valuación final) y a Post venta.</p>` + tabla([{ l: 'Obra', v: (o) => `${o.id} · ${o.obra}` }, { l: 'Cliente', k: 'cliente' }, { l: 'Cuadrilla', v: (o) => o.cuadrilla || '—' }, { l: 'Material en obra', v: (o) => fecha(o.fecha_entrega_material) }, { l: '', html: (o) => (ctx.puedeEditar('instalacion') ? `<button class="btn primary ob-fin" data-id="${o.id}">Obra terminada</button>` : '') }], enCurso, 'No hay obras en curso.')) +
      (dir ? '<div id="ins-val"></div>' : '') + '<div id="ins-base"></div>';
    const ctx2 = Object.create(ctx); ctx2.sinValuacionBase = true;
    V.vistaInstalacion(el.querySelector('#ins-base'), S, ctx2);
    if (dir) vistaValuacion(el.querySelector('#ins-val'), S, ctx);
    const cargarParte = (p) => { ctx.guardar('partesObra', { id: C.siguienteId('PO', (S.partesObra || []).map((x) => x.id), ctx.hoy), ...p, registrado_por: ctx.usuario }); };
    el.querySelector('#po-ok')?.addEventListener('click', () => {
      const g = (id) => el.querySelector(id).value;
      const p = { obra_id: g('#po-obra'), fecha: g('#po-f'), personas: C.num(g('#po-p')), horas: C.num(g('#po-h')), m2_dia: C.num(g('#po-m')), avance: g('#po-a'), incidencias: g('#po-i'), material_faltante: g('#po-mf'), foto: el.querySelector('#po-foto').files[0]?.name || '', origen: 'movil' };
      const err = INS.validarParte(p, S.obras);
      if (err.length) return ctx.toast(err.join(' '));
      cargarParte(p); ctx.toast('Parte enviado.'); ctx.refrescar();
    });
    el.querySelector('#pc-ok').addEventListener('click', () => {
      const r = INS.leerParteCorreo(el.querySelector('#pc-txt').value, { obras: S.obras, remitente: 'obras@centrolit' });
      if (r.errores.length) return ctx.toast('El correo no se cargó: ' + r.errores.join(' '));
      cargarParte(r.parte); ctx.toast('Parte leído del correo y cargado.'); ctx.refrescar();
    });
    on(el, '.ob-fin', 'click', async (e) => {
      const ob = S.obras.find((o) => o.id === e.target.dataset.id);
      const r = await ctx.formulario(`Terminar ${ob.id} · ${ob.obra}`, [{ id: 'fecha_fin', l: 'Fecha de fin', tipo: 'date', valor: ctx.hoy }, { id: 'acta', l: 'N.º de acta de entrega firmada', valor: '' }, { id: 'recibe', l: 'Recibe por el cliente', valor: '' }]);
      if (!r) return;
      const res = CY.terminarObra(ob, { ...r, usuario: ctx.usuario, fecha_hora: ctx.ahoraIso });
      if (res.errores.length) return ctx.toast(res.errores.join(' '));
      Object.assign(ob, res.obra);
      ctx.audit({ accion: 'editar', area: 'instalacion', tabla: 'Obras', ref: ob.id, detalle: `Terminada · acta ${r.acta}` });
      ctx.avisar(res.avisos); ctx.toast('Obra terminada. Avisado a Dirección y Post venta.'); ctx.refrescar();
    });
  }

  // Valuaciones: solo Dirección. Editable, con doble aprobación y exportable a Excel y PDF.
  function vistaValuacion(el, S, ctx) {
    const Vv = S.valuacion;
    const calc = INS.calcularValuacion({ partidas: Vv.partidas, anticipos: Vv.anticipos, numero: Vv.numero });
    const obra = S.obras.find((o) => o.id === Vv.obra_id) || {};
    const rev = Vv.revision_json || {};
    const editando = !!S._valEdit;
    const filas = Vv.partidas.map((p, i) => ({ p, i, f: calc.filas[i] }));
    const inp = (i, k, v, w = 90, t = 'number') => `<input class="val-in" data-i="${i}" data-k="${k}" type="${t}" value="${esc(v ?? '')}" style="width:${w}px" aria-label="${k}">`;
    el.innerHTML = seccion(`Valuación ${Vv.id} · ${Vv.pedido_ref} · ${obra.obra || ''}`,
      tabla([
        { l: 'Sección', html: (x) => (editando ? inp(x.i, 'seccion', x.p.seccion, 150, 'text') : esc(x.p.seccion || '')) },
        { l: 'Descripción', html: (x) => (editando ? inp(x.i, 'descripcion', x.p.descripcion, 260, 'text') : esc(x.p.descripcion) + (x.f?.exceso ? ' ' + pill('adicional', 'ambar') : '')) },
        { l: 'Presupuestada', num: 1, html: (x) => (editando ? inp(x.i, 'presupuestada', x.p.presupuestada) : fnum(x.p.presupuestada, 2)) },
        { l: 'Ejecutada (acum.)', num: 1, html: (x) => (editando ? inp(x.i, 'ejecutada', (x.p.ejecutadas || [])[Vv.numero - 1]) : fnum(x.f?.cantidadAcumulada, 2)) },
        { l: 'Precio US$', num: 1, html: (x) => (editando ? inp(x.i, 'precio', x.p.precio) : fnum(x.p.precio, 2)) },
        { l: 'Total presupuestado', num: 1, v: (x) => usd(x.f?.totalPresupuestado) }, { l: 'Total ejecutado', num: 1, v: (x) => usd(x.f?.totalAcumulado) },
        { l: 'Nota', html: (x) => (editando ? inp(x.i, 'detalle', x.p.detalle, 180, 'text') : esc(x.p.detalle || '')) },
      ], filas) +
      `<div class="mval-tot"><div>Total presupuestado <b class="num">${usd(calc.totalPresupuestado)}</b></div><div>Total valuación <b class="num">${usd(calc.totalEjecutado)}</b></div><div>Anticipos <b class="num">${usd(calc.totalAnticipos)}</b></div><div class="big">Por cancelar <b class="num">${usd(calc.porCancelar)}</b></div></div>
      <div class="mform">${editando ? '<button class="btn" id="val-add">Añadir partida</button><button class="btn primary" id="val-save">Guardar cambios</button><button class="btn" id="val-cancel">Cancelar</button>' : `<button class="btn" id="val-edit" ${Vv.estado === 'enviada' ? 'disabled' : ''}>Modificar</button><button class="btn" id="val-xlsx">Exportar a Excel</button><button class="btn" id="val-pdf">Exportar a PDF</button>`}</div>
      <div class="mrev">${INS.REVISORES_VALUACION.map((r) => `<div class="mrev-p"><b>${r === 'alberto' ? 'Alberto del Corral' : 'Violeta Chang'}</b> ${rev[r] ? pill(rev[r].decision === 'aprobar' ? `Aprobó ${fecha(rev[r].fecha)}` : `Devolvió: ${rev[r].comentario || ''}`, rev[r].decision === 'aprobar' ? 'verde' : 'rojo') : pill('Pendiente', 'ambar')} ${ctx.usuario === r && Vv.estado !== 'enviada' ? `<button class="btn val-ok">Aprobar</button> <button class="btn val-dev">Devolver</button>` : ''}</div>`).join('')}
      <div>${pill(INS.ESTADOS_VAL[Vv.estado] || Vv.estado, ['aprobada', 'enviada'].includes(Vv.estado) ? 'verde' : 'ambar')} <button class="btn primary" id="val-env" ${Vv.estado === 'aprobada' ? '' : 'disabled'}>Marcar como enviada al cliente</button></div></div>
      <p class="mhint">Cualquier cambio vuelve a pedir la aprobación de los dos. El sistema no envía la valuación: se exporta y la envía una persona.</p>`, conf(ctx, 'instalacion.valuaciones'));
    const set = (cambios) => { S.valuacion = { ...S.valuacion, ...cambios }; ctx.refrescar(); };
    const leerEdicion = () => {
      const ps = Vv.partidas.map((p) => ({ ...p, ejecutadas: [...(p.ejecutadas || [])] }));
      el.querySelectorAll('.val-in').forEach((x) => { const p = ps[x.dataset.i]; if (x.dataset.k === 'ejecutada') p.ejecutadas[Vv.numero - 1] = C.num(x.value); else p[x.dataset.k] = x.value; });
      return ps;
    };
    el.querySelector('#val-edit')?.addEventListener('click', () => { S._valEdit = true; ctx.refrescar(); });
    el.querySelector('#val-cancel')?.addEventListener('click', () => { S._valEdit = false; ctx.refrescar(); });
    el.querySelector('#val-add')?.addEventListener('click', () => { const ps = leerEdicion(); ps.push({ seccion: ps[ps.length - 1]?.seccion || '', descripcion: 'Nueva partida', presupuestada: 0, ejecutadas: [0], precio: 0 }); S.valuacion = { ...Vv, partidas: ps }; ctx.refrescar(); });
    el.querySelector('#val-save')?.addEventListener('click', () => {
      try { const nv = INS.editarPartidas(Vv, leerEdicion(), { usuario: ctx.usuario }); S._valEdit = false; ctx.audit({ accion: 'editar', area: 'instalacion', tabla: 'Valuaciones', ref: Vv.id, detalle: 'Partidas modificadas; vuelve a revisión' }); set({ ...nv, anticipos: Vv.anticipos }); } catch (er) { ctx.toast(er.message); }
    });
    el.querySelector('.val-ok')?.addEventListener('click', () => { set({ ...INS.revisar(Vv, ctx.usuario, 'aprobar', '', ctx.hoy), partidas: Vv.partidas, anticipos: Vv.anticipos }); ctx.audit({ accion: 'editar', tabla: 'Valuaciones', ref: Vv.id, detalle: 'Aprobada' }); });
    el.querySelector('.val-dev')?.addEventListener('click', async () => { const r = await ctx.formulario('Devolver valuación', [{ id: 'c', l: 'Qué hay que corregir', valor: '' }]); if (!r) return; set({ ...INS.revisar(Vv, ctx.usuario, 'devolver', r.c, ctx.hoy), partidas: Vv.partidas, anticipos: Vv.anticipos }); ctx.audit({ accion: 'editar', tabla: 'Valuaciones', ref: Vv.id, detalle: 'Devuelta' }); });
    el.querySelector('#val-env')?.addEventListener('click', () => { try { set({ ...INS.marcarEnviada(Vv, ctx.hoy), partidas: Vv.partidas, anticipos: Vv.anticipos }); ctx.audit({ accion: 'editar', tabla: 'Valuaciones', ref: Vv.id, detalle: 'Marcada como enviada' }); } catch (er) { ctx.toast(er.message); } });
    const obraDatos = { obra: obra.obra, cliente: obra.cliente };
    el.querySelector('#val-xlsx')?.addEventListener('click', () => ctx.exportarArchivo('instalacion', 'Excel', (marca) => ({ nombre: `Valuacion-${Vv.id}.xlsx`, datos: EX.xlsx([EX.filasValuacion(Vv, calc, { obra: obraDatos, marca })]), tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })));
    el.querySelector('#val-pdf')?.addEventListener('click', () => ctx.exportarArchivo('instalacion', 'PDF', (marca) => {
      const h = EX.filasValuacion(Vv, calc, { obra: obraDatos, marca });
      ctx.imprimir(`<div class="mprint"><p class="mprint-marca">${esc(marca)}</p><h2>Valuación N.º ${Vv.numero} · ${esc(obra.obra || '')}</h2><p>Pedido ${esc(Vv.pedido_ref)} · Cliente ${esc(obra.cliente || '')} · ${fecha(Vv.fecha)}</p><table>${h.filas.slice(5).map((f, i) => `<tr>${f.map((c) => `<${i === 0 ? 'th' : 'td'}>${esc(typeof c === 'number' ? fnum(c, 2) : c ?? '')}</${i === 0 ? 'th' : 'td'}>`).join('')}</tr>`).join('')}</table></div>`, `Valuación ${Vv.id}`);
      return null;
    }));
  }

  // =================================================================== VENTAS: ofertado vs valuado + por estado
  function vistaVentas(el, S, ctx) {
    root.VistasModulos.vistaVentas(el, S, ctx);
    const extra = document.createElement('div');
    const pe = VE.porEstado({ leads: S.leads, ofertas: S.ofertas, clientes: S.clientes });
    let html = seccion('Por estado del país', root.VistasModulos.grafColumnas(pe.map((x) => x.estado), [{ nombre: 'Ofertas', valores: pe.map((x) => x.ofertas) }, { nombre: 'Ganadas', valores: pe.map((x) => x.ganadas) }]) + tabla([{ l: 'Estado', k: 'estado' }, { l: 'Leads', num: 1, k: 'leads' }, { l: 'Ofertas', num: 1, k: 'ofertas' }, { l: 'Ofertado', num: 1, v: (x) => usd(x.ofertadoUsd, 0) }, { l: 'Ganado', num: 1, v: (x) => usd(x.ganadoUsd, 0) }, { l: 'Conversión', num: 1, v: (x) => (x.conversion == null ? '—' : fnum(x.conversion) + ' %') }], pe));
    const tp = C.contarPor(S.ofertas.filter((o) => o.estado === 'ganada'), (o) => VE.TIPO_PROYECTO[o.tipo_proyecto] || 'Sin dato');
    html += seccion('Ganadas por tipo de proyecto', root.VistasModulos.grafAnillo(tp));
    if (ctx.esDirector()) {
      const calc = INS.calcularValuacion({ partidas: S.valuacion.partidas, anticipos: S.valuacion.anticipos, numero: S.valuacion.numero });
      const ov = VE.ofertadoVsValuado({ ofertas: S.ofertas, pedidos: S.pedidos, valuaciones: [{ pedido_ref: S.valuacion.pedido_ref, calc, estado: S.valuacion.estado, numero: S.valuacion.numero }] });
      html += seccion('Ofertado vs. valuado', `<p class="mhint">Si la obra se cobra distinto de lo ofertado (adicionales, cambios de medida), aparece aquí.</p>` + tabla([{ l: 'Pedido', v: (x) => `${x.pedido_ref} · ${x.cliente}` }, { l: 'Oferta', k: 'oferta' }, { l: 'Ofertado', num: 1, v: (x) => usd(x.ofertado, 0) }, { l: 'Valuado (acum.)', num: 1, v: (x) => usd(x.valuado, 0) }, { l: 'Diferencia', num: 1, html: (x) => pill(`${x.diferencia >= 0 ? '+' : ''}${usd(x.diferencia, 0)} (${fnum(x.pct, 1)} %)`, Math.abs(x.pct) > 5 ? 'ambar' : 'verde') }, { l: 'Adicionales', v: (x) => x.adicionales.join('; ') || '—' }], ov), conf(ctx, 'instalacion.valuaciones'));
    }
    extra.innerHTML = html;
    el.appendChild(extra);
  }

  // =================================================================== DIRECCIÓN: control confidencial
  function vistaDireccion(el, S, ctx) {
    root.VistasModulos.vistaDireccion2(el, S, ctx);
    if (!ctx.esDirector()) return;
    const al = INV.alertasControl({ movs: S.movimientos, conteos: S.conteos || [], items: S.items, desde: C.sumarDias(ctx.hoy, -30) });
    const con = INV.conciliarConteo(S.conteos || [], S.items, S.movimientos).filter((c) => c.diferencia);
    const fuga = AC.alertasFuga(S.registro);
    const d = document.createElement('div');
    d.innerHTML = seccion('Control de inventario y extracciones', `<p class="mhint">Solo para Dirección: el equipo no ve estas alertas.</p>` +
      (al.length ? `<ul class="mpend">${al.map((a) => `<li>${pill(a.nivel, a.nivel === 'alta' ? 'rojo' : a.nivel === 'media' ? 'ambar' : '')} ${esc(a.texto)}</li>`).join('')}</ul>` : '<div class="mvacio">Sin alertas de inventario en 30 días.</div>') +
      (con.length ? '<h4>Diferencias en conteos</h4>' + tabla([{ l: 'Fecha', v: (c) => fecha(c.fecha) }, { l: 'Artículo', k: 'descripcion' }, { l: 'Sistema', num: 1, v: (c) => fnum(c.cantidad_sistema) }, { l: 'Contado', num: 1, v: (c) => fnum(c.cantidad_contada) }, { l: 'Diferencia', num: 1, html: (c) => pill((c.diferencia > 0 ? '+' : '') + fnum(c.diferencia), c.alerta ? 'rojo' : 'ambar') }, { l: 'Contó / testigo', v: (c) => `${nombre(S, c.contado_por)} / ${nombre(S, c.testigo)}` }], con) : '') +
      (fuga.length ? '<h4>Exportaciones a revisar</h4>' + tabla([{ l: 'Persona', v: (f) => nombre(S, f.usuario) }, { l: 'Exportaciones', num: 1, k: 'exportaciones' }, { l: 'Fuera de horario', num: 1, k: 'fueraDeHorario' }], fuga) : ''), conf(ctx, 'direccion.control'));
    el.insertBefore(d.firstChild, el.children[1] || null);
  }

  // =================================================================== AVISOS
  function vistaAvisos(el, S, ctx) {
    const yo = ctx.yo();
    const area = S._avArea || '';
    const todos = AV.paraUsuario(S.avisos || [], yo, (u, a) => AC.puede(u, a));
    const L = todos.filter((a) => (!area || a.area === area) && (S._avVerResueltos || a.estado !== 'resuelto'));
    const areas = C.contarPor(todos.filter((a) => a.estado !== 'resuelto'), 'area');
    const dir = ctx.esDirector();
    const cfg = (k) => (S.config || []).find((c) => c.clave === k)?.valor;
    const correo = AV.correosPendientes(S.avisos || [], S.usuarios, (u, a) => AC.puede(u, a), { activado: cfg('avisos_correo') === 'Sí', dominio: cfg('dominio_correo') || 'centrolit' });
    el.innerHTML =
      seccion('Mis avisos', `<div class="mchips"><button class="mchip${!area ? ' on' : ''}" data-a="">Todas (${todos.filter((a) => a.estado !== 'resuelto').length})</button>${Object.entries(areas).map(([a, n]) => `<button class="mchip${area === a ? ' on' : ''}" data-a="${a}">${esc(AV.AREAS_AVISO[a])} (${n})</button>`).join('')}<label class="mchk"><input type="checkbox" id="av-res" ${S._avVerResueltos ? 'checked' : ''}> Ver resueltos</label></div>` +
        (L.length ? `<ul class="mavisos">${L.map((a) => `<li class="${AV.leido(a, yo.id) ? '' : 'nuevo'} ${a.estado === 'resuelto' ? 'res' : ''}"><div class="mav-h">${pill(AV.AREAS_AVISO[a.area], 'azul')} <b>${esc(a.titulo)}</b><span class="mav-f">${esc(String(a.fecha_hora).slice(0, 16).replace('T', ' '))}</span></div><div class="mav-t">${esc(a.texto).replace(/\n/g, '<br>')}</div><div class="mav-b">${AV.leido(a, yo.id) ? '' : `<button class="btn av-leido" data-id="${a.id}">Marcar leído</button>`} ${a.estado !== 'resuelto' ? `<button class="btn av-res" data-id="${a.id}">Resuelto</button>` : pill('Resuelto', 'verde')}</div></li>`).join('')}</ul>` : '<div class="mvacio">No tiene avisos pendientes.</div>')) +
      (dir ? seccion('Avisos por correo', `<p class="mhint">Además de verse aquí, cada aviso puede llegar por correo a las personas del área. Solo se escribe a direcciones de la empresa; nunca a clientes ni proveedores.</p><div class="mform"><label class="mchk"><input type="checkbox" id="av-mail" ${cfg('avisos_correo') === 'Sí' ? 'checked' : ''}> Enviar avisos por correo</label><label>Dominio de la empresa <input id="av-dom" value="${esc(cfg('dominio_correo') || 'centrolit')}"></label><button class="btn" id="av-cfg">Guardar</button></div>` + (correo.envios.length ? tabla([{ l: 'Para', v: (x) => x.para.join(', ') }, { l: 'Asunto', k: 'asunto' }], correo.envios.slice(0, 10)) : `<div class="mvacio">${esc(correo.omitidos[0] || 'Nada por enviar.')}</div>`)) : '');
    on(el, '.mchip', 'click', (e) => { S._avArea = e.target.dataset.a; ctx.refrescar(); });
    el.querySelector('#av-res').addEventListener('change', (e) => { S._avVerResueltos = e.target.checked; ctx.refrescar(); });
    const upd = (id, f) => { const i = S.avisos.findIndex((a) => a.id === id); S.avisos[i] = f(S.avisos[i]); ctx.refrescar(); };
    on(el, '.av-leido', 'click', (e) => upd(e.target.dataset.id, (a) => AV.marcarLeido(a, yo.id)));
    on(el, '.av-res', 'click', (e) => upd(e.target.dataset.id, (a) => ({ ...AV.marcarLeido(a, yo.id), estado: 'resuelto' })));
    el.querySelector('#av-cfg')?.addEventListener('click', () => {
      const put = (k, v) => { S.config = (S.config || []).filter((c) => c.clave !== k).concat({ clave: k, valor: v, actualizado_por: ctx.usuario, actualizado_en: ctx.ahoraIso }); };
      put('avisos_correo', el.querySelector('#av-mail').checked ? 'Sí' : 'No'); put('dominio_correo', el.querySelector('#av-dom').value.trim());
      ctx.audit({ accion: 'editar', area: 'direccion', tabla: 'Config', ref: 'avisos_correo', detalle: el.querySelector('#av-mail').checked ? 'Avisos por correo activados' : 'Avisos por correo desactivados' });
      ctx.refrescar();
    });
  }

  // =================================================================== PLANOS Y DIBUJOS
  function vistaPlanos(el, S, ctx) {
    const p = S._plano || { ...PL.PARAMETROS_INICIALES };
    const g = PL.geometria(p);
    const editar = ctx.puedeEditar('planos');
    el.innerHTML =
      seccion('Visualizador de cubiertas (casos básicos)', `<p class="mhint">Para mostrarle al cliente una idea rápida: tipo de edificio, aguas, pendiente y colores. Es una imagen orientativa, no un plano de construcción: las medidas finales las confirma el equipo técnico.</p>
        <div class="mplano"><div class="mplano-f">
          <label>Tipo de edificio ${sel('pl-tipo', PL.TIPOS, p.tipo)}</label>
          <label>Aguas ${sel('pl-aguas', PL.AGUAS, String(p.aguas))}</label>
          <label>Largo (m) <input id="pl-largo" type="number" min="3" max="200" value="${p.largo}"></label>
          <label>Ancho (m) <input id="pl-ancho" type="number" min="3" max="120" value="${p.ancho}"></label>
          <label>Altura de paredes (m) <input id="pl-alto" type="number" min="2" max="30" value="${p.alto}"></label>
          <label>Pendiente (°) <input id="pl-pend" type="number" min="3" max="45" value="${p.pendiente}"></label>
          <label>Color de la cubierta ${sel('pl-ccub', PL.COLORES, p.colorCubierta)}</label>
          <label>Color de las paredes ${sel('pl-cpar', PL.COLORES_PARED, p.colorPared)}</label>
          <label>Cliente u obra <input id="pl-cli" value="${esc(p.cliente || '')}"></label>
          <div class="mform"><button class="btn primary" id="pl-ver">Actualizar</button>${editar ? '<button class="btn" id="pl-guardar">Guardar en solicitudes</button>' : ''}<button class="btn" id="pl-imp">Imprimir para el cliente</button></div>
        </div><div class="mplano-v" id="pl-svg">${PL.dibujar(p)}</div></div>
        ${kpis([kpi('Área en planta', `${fnum(g.areaPlanta, 0)} m²`), kpi('Área de cubierta', `${fnum(g.areaCubierta, 0)} m²`, 'con la pendiente'), kpi('Largo de faldón', `${fnum(g.faldon, 2)} m`), kpi('Cumbrera', `${fnum(g.cumbrera, 1)} ml`), kpi('Altura en cumbrera', `${fnum(g.alturaCumbrera, 2)} m`)])}
        <p class="mhint">Las cantidades de láminas, paneles y accesorios no se calculan aquí: salen de la cotización con las medidas confirmadas.</p>`) +
      seccion('Solicitudes de dibujo y lectura de planos', `<p class="mhint">Cada plano o foto que manda un cliente queda aquí con su responsable y estado. <b>Lectura automática:</b> se puede añadir una función que lea el plano o la foto con inteligencia artificial y proponga medidas y tipo de cubierta para que el técnico las confirme. Es viable; no viene en esta versión porque necesita una clave de servicio de pago por uso.</p>` + tabla([
        { l: 'N.º', k: 'id' }, { l: 'Fecha', v: (x) => fecha(x.fecha) }, { l: 'Cliente', k: 'cliente' }, { l: 'Pedido / oferta', v: (x) => x.pedido_ref || x.oferta_ref || '—' }, { l: 'Tipo', v: (x) => PL.TIPOS[x.tipo_edificio] || '—' }, { l: 'Archivos', v: (x) => (x.archivos_json || []).join(', ') || '—' }, { l: 'Responsable', v: (x) => nombre(S, x.responsable) }, { l: 'Estado', html: (x) => pill(PL.ESTADOS[x.estado] || x.estado, x.estado === 'listo' ? 'verde' : 'ambar') },
        { l: '', html: (x) => (x.parametros_json ? `<button class="btn pl-abrir" data-id="${x.id}">Ver dibujo</button>` : '') },
      ], (S.planos || []).slice().reverse()) + (editar ? `<div class="mform"><label>Cliente <input id="ps-cli"></label><label>Oferta o pedido <input id="ps-ref"></label><label>Plano o foto del cliente <input id="ps-arch" type="file" accept="image/*,.pdf,.dwg" multiple></label><label>Responsable ${sel('ps-resp', usuariosOpts(S), ctx.usuario)}</label><button class="btn" id="ps-ok">Registrar solicitud</button></div>` : ''));
    const leer = () => { const v = (id) => el.querySelector(id).value; return { tipo: v('#pl-tipo'), aguas: C.num(v('#pl-aguas')), largo: C.num(v('#pl-largo')), ancho: C.num(v('#pl-ancho')), alto: C.num(v('#pl-alto')), pendiente: C.num(v('#pl-pend')), colorCubierta: v('#pl-ccub'), colorPared: v('#pl-cpar'), cliente: v('#pl-cli') }; };
    el.querySelector('#pl-ver').addEventListener('click', () => { S._plano = leer(); ctx.refrescar(); });
    el.querySelectorAll('.mplano-f select').forEach((s) => s.addEventListener('change', () => { S._plano = leer(); ctx.refrescar(); }));
    el.querySelector('#pl-imp').addEventListener('click', () => { const q = leer(); const gg = PL.geometria(q); ctx.imprimir(`<div class="mprint"><h2>Propuesta visual · ${esc(q.cliente || PL.TIPOS[q.tipo])}</h2>${PL.dibujar(q)}<p>${esc(PL.TIPOS[q.tipo])} · ${esc(PL.AGUAS[q.aguas])} · ${fnum(q.largo)} × ${fnum(q.ancho)} m · pendiente ${fnum(q.pendiente)}° · cubierta ${esc(PL.COLORES[q.colorCubierta])}. Área de cubierta aproximada ${fnum(gg.areaCubierta, 0)} m².</p><p class="mprint-marca">Imagen orientativa. Medidas y materiales a confirmar en la cotización. Grupo Centrolit.</p></div>`, 'Propuesta visual'); });
    el.querySelector('#pl-guardar')?.addEventListener('click', () => { const q = leer(); ctx.guardar('planos', { id: C.siguienteId('PL', (S.planos || []).map((x) => x.id), ctx.hoy), fecha: ctx.hoy, cliente: q.cliente, tipo_edificio: q.tipo, parametros_json: q, estado: 'listo', responsable: ctx.usuario, archivos_json: [] }); ctx.toast('Dibujo guardado.'); ctx.refrescar(); });
    on(el, '.pl-abrir', 'click', (e) => { S._plano = { ...(S.planos.find((x) => x.id === e.target.dataset.id).parametros_json) }; ctx.refrescar(); el.scrollIntoView(); });
    el.querySelector('#ps-ok')?.addEventListener('click', () => {
      const cli = el.querySelector('#ps-cli').value.trim();
      if (!cli) return ctx.toast('Indique el cliente.');
      const arch = [...el.querySelector('#ps-arch').files].map((f) => f.name);
      ctx.guardar('planos', { id: C.siguienteId('PL', (S.planos || []).map((x) => x.id), ctx.hoy), fecha: ctx.hoy, cliente: cli, oferta_ref: el.querySelector('#ps-ref').value.trim(), archivos_json: arch, estado: 'por_revisar', responsable: el.querySelector('#ps-resp').value || ctx.usuario });
      ctx.toast('Solicitud registrada.'); ctx.refrescar();
    });
  }

  // =================================================================== MARKETING: estados del país + briefing
  function vistaMarketing(el, S, ctx) {
    root.VistasModulos.vistaMarketing2(el, S, ctx);
    const A = C.anio(ctx.hoy);
    const pe = VE.porEstado({ leads: S.leads, ofertas: S.ofertas, clientes: S.clientes, desde: `${A}-01-01`, hasta: ctx.hoy });
    const opc = (c) => (c.id === 'tipologia' ? VE.TIPOLOGIAS : c.id === 'tipo_proyecto' ? VE.TIPO_PROYECTO : c.id === 'estado_ve' ? Object.fromEntries(VE.ESTADOS_VE.map((x) => [x, x])) : c.opciones);
    const campo = (c) => { const o = opc(c); return `<label>${esc(c.l)}${c.clave ? ' *' : ''}${o ? `<select data-b="${c.id}"><option value="">—</option>${Object.entries(o).map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('')}</select>` : `<input data-b="${c.id}" type="${c.tipo || 'text'}">`}</label>`; };
    const d = document.createElement('div');
    d.innerHTML = seccion('Dónde están los clientes: leads y ofertas por estado', `<p class="mhint">Para decidir dónde poner el foco: ferias, talleres, pauta y visitas. Año ${A}.</p>` + root.VistasModulos.grafColumnas(pe.map((x) => x.estado), [{ nombre: 'Leads', valores: pe.map((x) => x.leads) }, { nombre: 'Ofertas', valores: pe.map((x) => x.ofertas) }, { nombre: 'Ganadas', valores: pe.map((x) => x.ganadas) }]) +
      tabla([{ l: 'Estado', k: 'estado' }, { l: 'Leads', num: 1, k: 'leads' }, { l: 'Ofertas', num: 1, k: 'ofertas' }, { l: 'Ganadas', num: 1, k: 'ganadas' }, { l: 'Conversión', num: 1, v: (x) => (x.conversion == null ? '—' : fnum(x.conversion) + ' %') }], pe)) +
      ((ctx.puedeEditar('ventas') || ctx.puedeEditar('marketing')) ? seccion('Nuevo lead con briefing', `<p class="mhint">Las preguntas de la guía de briefing. Con * las que deciden si el lead está cualificado; el sistema sugiere la calificación y la persona la confirma.</p>${MKT.BRIEFING.map((g) => `<h4 class="mbrief-g">${esc(g.grupo)}</h4><div class="mform mbrief">${g.campos.map(campo).join('')}</div>`).join('')}<div class="mform"><label class="grow">Interés (en palabras del cliente) <input data-b="interes"></label><button class="btn primary" id="bf-ok">Guardar lead</button></div><div id="bf-res" class="mhint"></div>`) : '');
    el.appendChild(d);
    const ciudad = d.querySelector('[data-b="ciudad"]');
    ciudad?.addEventListener('change', () => { const e = VE.estadoDesdeCiudad(ciudad.value); const sE = d.querySelector('[data-b="estado_ve"]'); if (e && !sE.value) sE.value = e; });
    d.querySelector('#bf-ok')?.addEventListener('click', () => {
      const b = {}; d.querySelectorAll('[data-b]').forEach((x) => { b[x.dataset.b] = x.value.trim(); });
      if (!b.nombre && !b.empresa) return ctx.toast('Indique al menos el nombre o la empresa.');
      const ev = MKT.evaluarBriefing(b);
      const lead = { id: C.siguienteId('L', S.leads.map((x) => x.id), ctx.hoy), fecha: ctx.hoy, canal: b.canal || 'otro', empresa: b.empresa, nombre: b.nombre, telefono: b.telefono, correo: b.correo, ciudad: b.ciudad, estado_ve: b.estado_ve, tipologia: b.tipologia, tipo_proyecto: b.tipo_proyecto, interes: b.interes, briefing_json: b, comercial: ctx.usuario, calificacion: ev.sugerida, creado_por: ctx.usuario };
      ctx.guardar('leads', lead);
      S._leadAbierto = false;
      ctx.toast(`Lead ${lead.id} guardado como «${MKT.CALIFICACION[ev.sugerida]}».${ev.faltan.length ? ' Falta: ' + ev.faltan.join(', ') + '.' : ''}`);
      ctx.refrescar();
    });
  }

  Object.assign(root.VistasModulos, { vistaMarketing3: vistaMarketing, vistaInventario3: vistaInventario, vistaProduccion3: vistaProduccion, vistaMantenimiento3: vistaMantenimiento, vistaInstalacion3: vistaInstalacion, vistaVentas3: vistaVentas, vistaDireccion3: vistaDireccion, vistaAvisos, vistaPlanos });
})(typeof self !== 'undefined' ? self : this);
