'use strict';
// Inventario: existencias, revisión de un pedido contra el inventario (reservar / fabricar / comprar),
// compras y producción, movimientos con control antirrobo, y alta del catálogo. Los datos viven en un
// Sheet APARTE ("Gestión", gestionFileId): el acceso lo decide Drive, no esta pantalla.
// La lógica está en src/shared/gestion/* (núcleos de la socia) y src/shared/gestion-puente.js (nuestro
// puente con pedidos y recetas); aquí solo se pinta y se llama a opts.api.

const Inventario = (() => {
  const C = window.Comun, INV = window.InventarioCore, CY = window.CicloCore, GP = window.GestionPuente;
  let root, res = null, opts = {};
  let vista = 'existencias';
  const S = { filtro: 'todos', q: '', sel: null, ocForm: null, plan: null, planRef: '', fechaReq: '', previa: null, previaCat: null, ocupado: false };

  const hoy = () => new Date().toISOString().slice(0, 10);
  const n = (x, d = 2) => (x == null || x === '' ? '—' : Number(x).toLocaleString('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: d }));
  const fecha = (f) => (f ? C.aFecha(f).split('-').reverse().join('/') : '—');
  const D = () => (res && res.ok ? res.data : { items: [], movimientos: [], conteos: [], ordenesCompra: [], ordenesProduccion: [] });
  const pill = (t, c = '') => `<span class="pill ${c}">${esc(t)}</span>`;
  const usuario = () => opts.email || '';

  const TABS = [['existencias', 'Existencias'], ['pedido', 'Revisar un pedido'], ['compras', 'Compras y producción'], ['movimientos', 'Movimientos y control'], ['catalogo', 'Catálogo y carga inicial']];
  const ESTADO_PILL = { bajo_minimo: 'red', cerca_minimo: 'amber', sobre_maximo: 'amber', ok: 'ok' };

  const recetas = () => (opts.precios && opts.precios.ok ? opts.precios.data.recetas || [] : []);
  const productos = () => (opts.precios && opts.precios.ok ? opts.precios.data.productos || [] : []);
  const anchos = () => Object.fromEntries(productos().filter((p) => p.ancho_util).map((p) => [p.producto, p.ancho_util]));
  const pedidosBom = () => GP.pedidosConBom(opts.pedidos && opts.pedidos.ok ? opts.pedidos.data : {});

  // ---------- Operaciones (todas recargan y repintan) ----------
  async function recargar() {
    res = await opts.api.recargar();
    pintar();
  }
  async function operar(fn, okMsg) {
    if (S.ocupado) return;
    S.ocupado = true;
    try {
      const r = await fn();
      if (r && r.demo) toast('Modo demo: el cambio se ve en esta sesión, pero no se guarda.');
      else if (okMsg) toast(okMsg);
      res = await opts.api.recargar();
      return true;
    } catch (e) {
      toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
      return false;
    } finally {
      S.ocupado = false;
      pintar();
    }
  }

  // ---------- Pestaña: Existencias ----------
  function vExistencias() {
    const d = D();
    const filas = CY.tablaStock(d.items, d.movimientos);
    const k = INV.kpis(d.items, d.movimientos, d.ordenesCompra);
    const q = C.norm(S.q);
    const vis = filas.filter((f) => (S.filtro === 'todos' || (S.filtro === 'bajo' && ['bajo_minimo', 'cerca_minimo'].includes(f.estado)) || (S.filtro === 'sintipo' && !f.tipo)) && (!q || C.norm(f.codigo + ' ' + f.descripcion).includes(q)));
    const sel = S.sel ? d.items.find((i) => i.codigo === S.sel) : null;
    return `
      <div class="stats-ped" style="grid-template-columns:repeat(5,1fr)">
        <div class="stat-ped"><div class="n">${k.articulos}</div><div class="l">Artículos</div></div>
        <div class="stat-ped"><div class="n">${k.bajoMinimo}</div><div class="l">Bajo el mínimo</div></div>
        <div class="stat-ped"><div class="n">${k.reservasActivas}</div><div class="l">Con reservas</div></div>
        <div class="stat-ped"><div class="n">${k.ocAbiertas}</div><div class="l">Órdenes de compra abiertas</div></div>
        <div class="stat-ped"><div class="n">${k.sinTipo}</div><div class="l">Sin tipo (completar)</div></div>
      </div>
      <div class="toolbar-ped">
        <div class="chips-ped">${[['todos', 'Todos'], ['bajo', 'Reponer'], ['sintipo', 'Sin tipo']].map(([id, l]) => `<button class="chip-ped" data-act="filtro" data-id="${id}" aria-pressed="${S.filtro === id}">${l}</button>`).join('')}</div>
        <input class="search-ped" id="invQ" type="search" placeholder="Buscar por código o artículo…" value="${esc(S.q)}">
      </div>
      ${d.items.length ? `<div class="card"><div class="tablewrap"><table class="tabla-ped ped-tabla"><thead><tr><th>Código</th><th>Artículo</th><th>Tipo</th><th>Planta</th><th class="r">Físico</th><th class="r">Reservado</th><th class="r">Disponible</th><th class="r">Mínimo</th><th>Estado</th></tr></thead><tbody>
        ${vis.map((f) => `<tr data-act="selItem" data-id="${esc(f.codigo)}" class="${S.sel === f.codigo ? 'sel' : ''}"><td class="mono">${esc(f.codigo)}</td><td>${esc(f.descripcion)}</td><td>${esc(INV.TIPOS_ITEM[f.tipo] || 'Sin tipo')}</td><td>${esc(f.planta || '—')}</td><td class="r">${n(f.fisico)} ${esc(f.unidad)}</td><td class="r">${n(f.reservado)}</td><td class="r"><b>${n(f.libre)}</b></td><td class="r">${n(f.minimo)}</td><td>${pill(CY.ESTADOS_STOCK[f.estado], ESTADO_PILL[f.estado])}</td></tr>`).join('') || '<tr><td colspan="9" class="hint">Nada con ese filtro.</td></tr>'}
      </tbody></table></div></div>` : vacioCatalogo()}
      ${sel ? formItem(sel) : ''}`;
  }
  const vacioCatalogo = () => `<div class="card ofe-vacio"><h2><span class="dot"></span>Todavía no hay artículos</h2><p class="hint">Crea el catálogo desde tus productos y recetas, o pega la lista de existencias desde Excel, en la pestaña <b>Catálogo y carga inicial</b>.</p><div class="btnrow"><button class="btn" data-act="tab" data-id="catalogo">Ir a Catálogo y carga inicial</button></div></div>`;

  function formItem(i) {
    const eq = Array.isArray(i.equivalencias_json) ? i.equivalencias_json.join('; ') : '';
    return `<div class="card"><h2><span class="dot"></span>${esc(i.codigo)} · ${esc(i.descripcion)}</h2>
      <div class="row2">
        <div><label>Tipo</label><select class="ln-in" id="itTipo"><option value="">— elegir —</option>${Object.entries(INV.TIPOS_ITEM).map(([k, l]) => `<option value="${k}"${i.tipo === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div><label>Planta</label><input class="ln-in" id="itPlanta" type="text" value="${esc(i.planta)}"></div>
      </div>
      <div class="row2"><div><label>Mínimo (${esc(i.unidad)})</label><input class="ln-in" id="itMin" type="number" value="${esc(i.minimo)}"></div><div><label>Óptimo</label><input class="ln-in" id="itOpt" type="number" value="${esc(i.optimo)}"></div></div>
      <div class="row2"><div><label>Máximo</label><input class="ln-in" id="itMax" type="number" value="${esc(i.maximo)}"></div><div><label>Merma admitida en conteo (%)</label><input class="ln-in" id="itMerma" type="number" value="${esc(i.merma_pct)}"></div></div>
      <label>Otros nombres con que aparece en recetas o pedidos (separados por ;)</label><input class="ln-in" id="itEq" type="text" value="${esc(eq)}">
      <div class="hint">Si el nombre de la receta o del pedido no coincide con la descripción del artículo, escríbelo aquí para que la revisión de pedidos lo encuentre.</div>
      <div class="btnrow"><button class="btn" data-act="guardarItem" data-id="${esc(i.codigo)}" data-v="${esc(i.version)}">Guardar</button><button class="btn secondary" data-act="cerrarItem">Cerrar</button></div></div>`;
  }

  // ---------- Pestaña: Revisar un pedido ----------
  function vPedido() {
    const ps = pedidosBom();
    const d = D();
    if (!d.items.length) return vacioCatalogo();
    if (!ps.length) return '<div class="card ofe-vacio"><h2><span class="dot"></span>No hay pedidos con lista de materiales</h2><p class="hint">Los pedidos aparecen aquí cuando una oferta ganada trae su lista de materiales (Pedidos → Materiales del pedido).</p></div>';
    const plan = S.plan && S.planRef === (ps.find((p) => p.ref === S.planRef) || {}).ref ? S.plan : null;
    return `<div class="card"><h2><span class="dot"></span>Reservar materiales para un pedido</h2>
      <p class="hint" style="margin-bottom:10px">Se compara la lista de materiales del pedido con el inventario: lo que hay se <b>reserva</b>; lo que falta y fabricamos genera una <b>orden de producción</b> (y se calcula la materia prima con las recetas); lo que falta y compramos genera una <b>orden de compra</b>. Antes de guardar nada verás el detalle, y repetirlo no duplica órdenes.</p>
      <div class="row2"><div><label>Pedido</label><select class="ln-in" id="invPed">${ps.map((p) => `<option value="${esc(p.ref)}"${S.planRef === p.ref ? ' selected' : ''}>${esc(p.etiqueta)}</option>`).join('')}</select></div>
      <div><label>Fecha requerida (opcional)</label><input class="ln-in" id="invFecha" type="date" value="${esc(S.fechaReq)}"></div></div>
      <div class="btnrow"><button class="btn" data-act="revisar">Revisar inventario</button></div></div>
      ${plan ? htmlPlan(plan) : ''}`;
  }

  const ACC = { reservado: ['Reservar', 'ok'], produccion: ['Fabricar', 'amber'], compra: ['Comprar', 'red'] };
  function htmlPlan(p) {
    const prod = p.productos.map((x) => {
      if (x.estado === 'sin_catalogo') return `<tr><td>${esc(x.linea.descripcion || x.linea.producto)}</td><td colspan="6" class="hint">No está en el catálogo de inventario</td><td>${pill('Dar de alta', 'red')}</td></tr>`;
      const [l, c] = ACC[x.accion] || ['', ''];
      return `<tr><td>${esc(x.linea.descripcion || x.linea.producto)}</td><td class="mono">${esc(x.codigo)}</td><td class="r">${n(x.necesita)}</td><td class="r">${n(x.yaReservado)}</td><td class="r">${n(x.reservar)}</td><td class="r">${n(x.falta)}</td><td class="r">${x.enOrden ? n(x.enOrden) : '—'}</td><td>${pill(l, c)}${x.enOrden ? ' ' + pill('ya en orden', 'muted') : ''}</td></tr>`;
    }).join('');
    const mp = p.materiaPrima.map((x) => {
      if (x.estado === 'sin_articulo') return `<tr><td>${esc(x.material)}</td><td colspan="5" class="hint">Sin artículo en el catálogo (créalo o escribe este nombre en «otros nombres» de un artículo)</td><td class="r">${n(x.necesita)} ${esc(x.unidad)}</td><td>${pill('Dar de alta', 'red')}</td></tr>`;
      if (x.estado === 'unidad_distinta') return `<tr><td>${esc(x.material)}</td><td class="mono">${esc(x.codigo)}</td><td colspan="4" class="hint">La receta usa «${esc(x.unidad)}» y el artículo «${esc(x.unidadArticulo)}»: no se convierte solo.</td><td class="r">${n(x.necesita)} ${esc(x.unidad)}</td><td>${pill('Revisar unidad', 'red')}</td></tr>`;
      const [l, c] = ACC[x.accion] || ['', ''];
      return `<tr><td>${esc(x.material)}</td><td class="mono">${esc(x.codigo)}</td><td class="r">${n(x.necesita)} ${esc(x.unidad)}</td><td class="r">${n(x.yaReservado)}</td><td class="r">${n(x.reservar)}</td><td class="r">${n(x.falta)}</td><td class="r">${x.enOrden ? n(x.enOrden) : '—'}</td><td>${pill(l, c)}${x.enOrden ? ' ' + pill('ya pedido', 'muted') : ''}</td></tr>`;
    }).join('');
    const avisos = [];
    if (p.recetaPorConfirmar) avisos.push('Las recetas usadas están <b>por confirmar</b> con la empresa: la materia prima es orientativa.');
    if (p.sinReceta.length) avisos.push(`Sin receta (no se calcula su materia prima): ${p.sinReceta.map(esc).join(', ')}.`);
    if (p.pendientesReceta.length) avisos.push(`${p.pendientesReceta.length} material(es) de receta sin cantidad física todavía (solo costo): ${[...new Set(p.pendientesReceta.map((x) => esc(x.material)))].join(', ')}.`);
    if (p.sinCatalogo.length) avisos.push(`${p.sinCatalogo.length} línea(s) del pedido no están en el catálogo (p. ej. tornillos o flashings): hasta darlas de alta no se reservan ni se piden.`);
    const th = '<th>Línea</th><th>Artículo</th><th class="r">Necesita</th><th class="r">Ya reservado</th><th class="r">Reservar ahora</th><th class="r">Falta</th><th class="r">Ya en orden</th><th>Acción</th>';
    const nRes = p.reservas.length, nOp = p.ordenesProduccion.length, nOc = p.ordenesCompra.length;
    return `<div class="card"><h2><span class="dot"></span>Productos terminados y accesorios</h2><div class="tablewrap"><table class="tabla-ped ped-tabla"><thead><tr>${th}</tr></thead><tbody>${prod || '<tr><td colspan="8" class="hint">Sin líneas de materiales.</td></tr>'}</tbody></table></div></div>
      <div class="card"><h2><span class="dot"></span>Materia prima de lo que hay que fabricar</h2>${mp ? `<div class="tablewrap"><table class="tabla-ped ped-tabla"><thead><tr>${th.replace('Línea', 'Material')}</tr></thead><tbody>${mp}</tbody></table></div>` : '<p class="hint">No hay nada que fabricar para este pedido (o ya está todo en orden), así que no hace falta materia prima nueva.</p>'}
      ${avisos.length ? `<div class="ped-aviso">${avisos.join('<br>')}</div>` : ''}</div>
      <div class="card"><div class="btnrow"><button class="btn" data-act="confirmarPlan" ${p.hayAlgo ? '' : 'disabled'}>Confirmar: ${nRes} reserva(s), ${nOp} orden(es) de producción, ${nOc} de compra</button></div>
      ${p.hayAlgo ? '' : '<div class="hint">No hay nada nuevo que guardar: todo lo posible ya está reservado u ordenado.</div>'}
      ${p.avisos.length ? `<div class="hint" style="margin-top:8px">${p.avisos.map((a) => esc(a.titulo)).join('<br>')}</div>` : ''}</div>`;
  }

  // ---------- Pestaña: Compras y producción ----------
  function vCompras() {
    const d = D();
    const ocs = d.ordenesCompra.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    const hoyS = hoy();
    const atras = new Set(CY.ocAtrasadas(d.ordenesCompra, hoyS).map((x) => x.oc.id));
    const filaOc = (o) => {
      const abierta = !['recibida', 'anulada'].includes(o.estado);
      const f = S.ocForm && S.ocForm.id === o.id ? formOc(o) : '';
      return `<tr><td class="mono">${esc(o.id)}</td><td>${esc(o.descripcion)}</td><td class="r">${n(o.cantidad)} ${esc(o.unidad)}</td><td>${esc(o.pedido_ref || '—')}</td><td>${esc(o.proveedor || '—')}</td><td>${fecha(o.fecha_prometida || o.fecha_requerida)}</td><td>${pill(CY.ESTADOS_OC[o.estado] || o.estado, o.estado === 'recibida' ? 'ok' : o.estado === 'anulada' ? 'muted' : atras.has(o.id) ? 'red' : 'amber')}${atras.has(o.id) ? ' ' + pill('atrasada', 'red') : ''}</td>
        <td>${abierta ? `${o.estado === 'por_aprobar' ? `<button class="btn secondary small" data-act="ocEnviar" data-id="${esc(o.id)}">Marcar enviada</button> ` : ''}<button class="btn secondary small" data-act="ocRecibir" data-id="${esc(o.id)}">Recibir</button> <button class="btn secondary small" data-act="ocAnular" data-id="${esc(o.id)}" data-v="${esc(o.version)}">Anular</button>` : ''}</td></tr>${f ? `<tr><td colspan="8">${f}</td></tr>` : ''}`;
    };
    const ops = d.ordenesProduccion.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    return `<div class="card"><h2><span class="dot"></span>Órdenes de compra</h2>
      <p class="hint" style="margin-bottom:8px">Compras revisa y envía cada orden desde su propio correo: la app no escribe a proveedores. Al recibir mercancía se da la entrada al inventario y, si la orden era para un pedido, se reserva para él.</p>
      ${ocs.length ? `<div class="tablewrap"><table class="tabla-ped ped-tabla"><thead><tr><th>N°</th><th>Artículo</th><th class="r">Cantidad</th><th>Pedido</th><th>Proveedor</th><th>Fecha</th><th>Estado</th><th></th></tr></thead><tbody>${ocs.map(filaOc).join('')}</tbody></table></div>` : '<p class="hint">Sin órdenes de compra. Se crean al revisar un pedido.</p>'}</div>
      <div class="card"><h2><span class="dot"></span>Órdenes de producción propuestas</h2>
      <p class="hint" style="margin-bottom:8px">Por ahora solo se listan; su seguimiento (prioridad, plan, cierre) llega con la siguiente fase de Producción.</p>
      ${ops.length ? `<div class="tablewrap"><table class="tabla-ped ped-tabla"><thead><tr><th>N°</th><th>Pedido</th><th>Cliente</th><th>Producto</th><th class="r">Metros</th><th class="r">Láminas</th><th>Objetivo</th><th>Estado</th></tr></thead><tbody>${ops.map((o) => `<tr><td class="mono">${esc(o.id)}</td><td>${esc(o.pedido_ref)}</td><td>${esc(o.cliente)}</td><td>${esc(o.producto)}</td><td class="r">${n(o.metros)}</td><td class="r">${o.cantidad_laminas ? n(o.cantidad_laminas) : '—'}</td><td>${fecha(o.fecha_objetivo)}</td><td>${pill(o.estado, o.estado === 'terminada' ? 'ok' : 'amber')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Sin órdenes de producción.</p>'}</div>`;
  }
  function formOc(o) {
    const f = S.ocForm;
    if (f.tipo === 'enviar') return `<div class="row2"><div><label>Proveedor</label><input class="ln-in" id="ocProv" type="text" value="${esc(o.proveedor)}"></div><div><label>Fecha prometida</label><input class="ln-in" id="ocProm" type="date" value="${esc(C.aFecha(o.fecha_prometida))}"></div></div><div class="btnrow"><button class="btn small" data-act="ocEnviarOk" data-id="${esc(o.id)}" data-v="${esc(o.version)}">Guardar como enviada</button><button class="btn secondary small" data-act="ocCancelar">Cancelar</button></div>`;
    const pend = Math.max(0, C.r2(C.num(o.cantidad) - C.num(o.recibido)));
    return `<div class="row2"><div><label>Cantidad recibida (${esc(o.unidad)})</label><input class="ln-in" id="rcCant" type="number" value="${pend}"></div><div><label>Documento del proveedor (factura o nota de entrega)</label><input class="ln-in" id="rcDoc" type="text"></div></div>
      <div class="row2"><div><label>Testigo (otra persona que vio la recepción)</label><input class="ln-in" id="rcTest" type="text" placeholder="correo o nombre"></div><div></div></div>
      <div class="btnrow"><button class="btn small" data-act="ocRecibirOk" data-id="${esc(o.id)}" data-v="${esc(o.version)}">Dar entrada al inventario</button><button class="btn secondary small" data-act="ocCancelar">Cancelar</button></div>`;
  }

  // ---------- Pestaña: Movimientos y control ----------
  function vMovimientos() {
    const d = D();
    if (!d.items.length) return vacioCatalogo();
    const al = INV.alertasControl({ movs: d.movimientos, conteos: d.conteos, items: d.items, desde: C.sumarDias(hoy(), -30) });
    const conteos = INV.conciliarConteo(d.conteos, d.items, d.movimientos).slice(-10).reverse();
    const ultimos = d.movimientos.slice(-40).reverse();
    const opItems = d.items.map((i) => `<option value="${esc(i.codigo)}">${esc(i.codigo)} · ${esc(i.descripcion)}</option>`).join('');
    const refs = pedidosBom().map((p) => `<option value="${esc(p.ref)}">${esc(p.etiqueta)}</option>`).join('');
    return `<div class="card"><h2><span class="dot"></span>Registrar movimiento</h2>
      <p class="hint" style="margin-bottom:8px">Toda entrada o salida lleva responsable y documento; las salidas, un pedido o un motivo. Un faltante (ajuste negativo) solo lo registra Dirección. Cada movimiento queda guardado y no se edita: para corregir se registra otro.</p>
      <div class="row2"><div><label>Tipo</label><select class="ln-in" id="mvTipo"><option value="entrada">Entrada (compra o producción)</option><option value="salida">Salida / despacho</option><option value="consumo">Consumo en producción</option><option value="ajuste">Ajuste de conteo</option></select></div>
      <div><label>Artículo</label><select class="ln-in" id="mvCod">${opItems}</select></div></div>
      <div class="row2"><div><label>Cantidad</label><input class="ln-in" id="mvQ" type="number" step="any"></div><div><label>Pedido (si aplica)</label><select class="ln-in" id="mvPed"><option value="">—</option>${refs}</select></div></div>
      <div class="row2"><div><label>Documento (factura, nota de entrega, guía…)</label><input class="ln-in" id="mvDoc" type="text"></div><div><label>Motivo / nota</label><input class="ln-in" id="mvNota" type="text"></div></div>
      <div class="btnrow"><button class="btn" data-act="registrarMov">Registrar</button></div></div>
      <div class="card"><h2><span class="dot"></span>Alertas de control (30 días)</h2>${al.length ? `<ul style="padding-left:18px;font-size:13px;line-height:1.7">${al.map((a) => `<li>${pill(a.nivel, a.nivel === 'alta' ? 'red' : a.nivel === 'media' ? 'amber' : 'muted')} ${esc(a.texto)}</li>`).join('')}</ul>` : '<p class="hint">Sin alertas.</p>'}</div>
      <div class="card"><h2><span class="dot"></span>Conteo físico</h2>
      <div class="row2"><div><label>Artículo</label><select class="ln-in" id="ctCod">${opItems}</select></div><div><label>Cantidad contada</label><input class="ln-in" id="ctQ" type="number" step="any"></div></div>
      <div class="row2"><div><label>Testigo (otra persona)</label><input class="ln-in" id="ctTest" type="text"></div><div></div></div>
      <div class="btnrow"><button class="btn" data-act="registrarConteo">Registrar conteo</button></div>
      ${conteos.length ? `<div class="tablewrap" style="margin-top:10px"><table class="tabla-ped ped-tabla"><thead><tr><th>Fecha</th><th>Artículo</th><th class="r">Sistema</th><th class="r">Contado</th><th class="r">Diferencia</th><th>Contó</th><th>Testigo</th></tr></thead><tbody>${conteos.map((c) => `<tr><td>${fecha(c.fecha)}</td><td>${esc(c.descripcion || c.codigo)}</td><td class="r">${n(c.cantidad_sistema)}</td><td class="r">${n(c.cantidad_contada)}</td><td class="r">${c.diferencia ? pill((c.diferencia > 0 ? '+' : '') + n(c.diferencia), c.alerta ? 'red' : 'amber') : pill('0', 'ok')}</td><td>${esc(c.contado_por)}</td><td>${esc(c.testigo)}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>
      <div class="card"><h2><span class="dot"></span>Últimos movimientos</h2>${ultimos.length ? `<div class="tablewrap"><table class="tabla-ped ped-tabla"><thead><tr><th>N°</th><th>Fecha</th><th>Artículo</th><th>Tipo</th><th class="r">Cantidad</th><th>Pedido</th><th>Documento</th><th>Responsable</th></tr></thead><tbody>${ultimos.map((m) => `<tr><td class="mono">${esc(m.id)}</td><td>${fecha(m.fecha)}</td><td>${esc((d.items.find((i) => i.codigo === m.codigo) || {}).descripcion || m.codigo)}</td><td>${esc((INV.TIPOS_MOV[m.tipo] || {}).l || m.tipo)}</td><td class="r">${n(m.cantidad)}</td><td>${esc(m.pedido_ref || '—')}</td><td>${esc(m.documento)}</td><td>${esc(m.usuario)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">Sin movimientos.</p>'}</div>`;
  }

  // ---------- Pestaña: Catálogo y carga inicial ----------
  function vCatalogo() {
    const d = D();
    const nuevosCat = S.previaCat;
    const imp = S.previa;
    return `<div class="card"><h2><span class="dot"></span>Crear el catálogo desde tus productos y recetas</h2>
      <p class="hint" style="margin-bottom:8px">Da de alta un artículo «fabricación propia» por cada producto de la lista de precios y uno de «materia prima» por cada material de las recetas (acero, poliestireno, poliol, isocianato…). Las existencias quedan en 0: se cargan abajo o con movimientos. No se pisa nada de lo que ya exista.</p>
      <div class="btnrow"><button class="btn secondary" data-act="previaCatalogo">Ver qué se crearía</button></div>
      ${nuevosCat ? (nuevosCat.length ? `<div class="tablewrap" style="margin-top:10px"><table class="tabla-ped ped-tabla"><thead><tr><th>Código</th><th>Artículo</th><th>Unidad</th><th>Tipo</th></tr></thead><tbody>${nuevosCat.map((i) => `<tr><td class="mono">${esc(i.codigo)}</td><td>${esc(i.descripcion)}</td><td>${esc(i.unidad)}</td><td>${esc(INV.TIPOS_ITEM[i.tipo])}</td></tr>`).join('')}</tbody></table></div><div class="btnrow"><button class="btn" data-act="crearCatalogo">Crear ${nuevosCat.length} artículo(s)</button></div>` : '<p class="hint" style="margin-top:8px">No falta ningún artículo: el catálogo ya cubre los productos y las recetas.</p>') : ''}</div>
      <div class="card"><h2><span class="dot"></span>Carga inicial desde Excel</h2>
      <p class="hint" style="margin-bottom:8px">Copia en Excel las filas (con la fila de encabezados) y pégalas aquí. Columnas reconocidas: <b>Código · Descripción · Unidad · Existencia · Tipo</b> (materia prima, ensamblado o reventa) <b>· Mínimo · Máximo · Planta</b>. Los artículos que ya existen no se tocan.</p>
      <textarea class="ln-in" id="impTxt" rows="6" placeholder="Código&#9;Descripción&#9;Unidad&#9;Existencia&#9;Tipo&#9;Mínimo">${esc(S._impTxt || '')}</textarea>
      <div class="btnrow"><button class="btn secondary" data-act="previaExcel">Revisar</button></div>
      ${imp ? `<div class="ped-aviso" style="background:var(--surface-2);color:inherit">${imp.nuevos.length} artículo(s) nuevo(s) con ${imp.movimientos.length} existencia(s) inicial(es)${imp.repetidos.length ? `; ${imp.repetidos.length} ya existían (${imp.repetidos.slice(0, 6).map(esc).join(', ')}${imp.repetidos.length > 6 ? '…' : ''})` : ''}${imp.sinTipo.length ? `; <b>${imp.sinTipo.length} sin tipo</b> (podrás completarlo en Existencias)` : ''}.${imp.avisos.length ? '<br>' + imp.avisos.slice(0, 5).map(esc).join('<br>') : ''}</div>${imp.nuevos.length ? `<div class="btnrow"><button class="btn" data-act="importarExcel">Importar ${imp.nuevos.length} artículo(s)</button></div>` : ''}` : ''}</div>
      <div class="card"><h2><span class="dot"></span>Dar de alta un artículo</h2>
      <div class="row2"><div><label>Código</label><input class="ln-in" id="alCod" type="text"></div><div><label>Descripción</label><input class="ln-in" id="alDesc" type="text"></div></div>
      <div class="row2"><div><label>Unidad (ml, kg, pza, unid…)</label><input class="ln-in" id="alUni" type="text"></div><div><label>Tipo</label><select class="ln-in" id="alTipo"><option value="">— elegir —</option>${Object.entries(INV.TIPOS_ITEM).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div></div>
      <div class="row2"><div><label>Planta</label><input class="ln-in" id="alPlanta" type="text"></div><div><label>Mínimo / Óptimo / Máximo</label><div style="display:flex;gap:6px"><input class="ln-in" id="alMin" type="number" placeholder="mín"><input class="ln-in" id="alOpt" type="number" placeholder="ópt"><input class="ln-in" id="alMax" type="number" placeholder="máx"></div></div></div>
      <div class="btnrow"><button class="btn" data-act="altaItem">Dar de alta</button></div></div>
      <div class="hint">${d.items.length} artículo(s) en el catálogo.</div>`;
  }

  // ---------- Pintado ----------
  function pintar() {
    if (!root) return;
    if (!res || !res.ok) { root.innerHTML = bloqueError(res || { error: 'Sin datos' }, true); return; }
    const cuerpo = { existencias: vExistencias, pedido: vPedido, compras: vCompras, movimientos: vMovimientos, catalogo: vCatalogo }[vista]();
    root.innerHTML = `<div class="toolbar-ped"><div class="chips-ped">${TABS.map(([id, l]) => `<button class="chip-ped" data-act="tab" data-id="${id}" aria-pressed="${vista === id}">${l}</button>`).join('')}</div></div>${cuerpo}`;
  }

  // ---------- Eventos ----------
  const val = (id) => (root.querySelector('#' + id) || {}).value || '';
  async function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act, id = el.dataset.id, ver = el.dataset.v;
    const d = D();
    const api = opts.api;
    if (act === 'refrescar') return;
    if (act === 'tab') { vista = id; return pintar(); }
    if (act === 'filtro') { S.filtro = id; return pintar(); }
    if (act === 'selItem') { S.sel = S.sel === id ? null : id; return pintar(); }
    if (act === 'cerrarItem') { S.sel = null; return pintar(); }
    if (act === 'guardarItem') {
      const eq = val('itEq').split(';').map((x) => x.trim()).filter(Boolean);
      const cambios = { tipo: val('itTipo'), planta: val('itPlanta'), minimo: C.num(val('itMin')), optimo: C.num(val('itOpt')), maximo: C.num(val('itMax')), merma_pct: C.num(val('itMerma')), equivalencias_json: eq.length ? eq : '' };
      return operar(() => api.actualizar('Inv_Items', id, cambios, ver), 'Artículo actualizado.');
    }
    if (act === 'revisar') {
      S.planRef = val('invPed'); S.fechaReq = val('invFecha');
      const p = pedidosBom().find((x) => x.ref === S.planRef);
      if (!p) return toast('Elige un pedido.', 'error');
      S.plan = GP.planPedido(p, { items: d.items, movs: d.movimientos, ops: d.ordenesProduccion, ocs: d.ordenesCompra, recetas: recetas(), anchos: anchos(), usuario: usuario(), fecha: hoy(), fechaRequerida: S.fechaReq });
      return pintar();
    }
    if (act === 'confirmarPlan') {
      const p = S.plan; if (!p || !p.hayAlgo) return;
      const ok = await operar(() => api.aplicar({ movimientos: p.reservas, ordenesProduccion: p.ordenesProduccion, ordenesCompra: p.ordenesCompra }), `Pedido ${p.ref}: ${p.reservas.length} reserva(s), ${p.ordenesProduccion.length} orden(es) de producción y ${p.ordenesCompra.length} de compra guardadas.`);
      if (ok) {
        const ped = pedidosBom().find((x) => x.ref === p.ref); const dd = D();
        if (ped) S.plan = GP.planPedido(ped, { items: dd.items, movs: dd.movimientos, ops: dd.ordenesProduccion, ocs: dd.ordenesCompra, recetas: recetas(), anchos: anchos(), usuario: usuario(), fecha: hoy(), fechaRequerida: S.fechaReq });
        pintar();
      }
      return;
    }
    if (act === 'ocEnviar') { S.ocForm = { id, tipo: 'enviar' }; return pintar(); }
    if (act === 'ocRecibir') { S.ocForm = { id, tipo: 'recibir' }; return pintar(); }
    if (act === 'ocCancelar') { S.ocForm = null; return pintar(); }
    if (act === 'ocEnviarOk') {
      S.ocForm = null;
      return operar(() => api.actualizar('Ordenes_Compra', id, { estado: 'enviada', proveedor: val('ocProv'), fecha_prometida: val('ocProm'), enviada_en: hoy(), enviada_por: usuario() }, ver), 'Orden marcada como enviada.');
    }
    if (act === 'ocAnular') {
      if (!window.confirm('¿Anular esta orden de compra?')) return;
      return operar(() => api.actualizar('Ordenes_Compra', id, { estado: 'anulada' }, ver), 'Orden anulada.');
    }
    if (act === 'ocRecibirOk') {
      const rec = { cantidad: C.num(val('rcCant')), documento: val('rcDoc'), testigo: val('rcTest'), fecha: hoy() };
      const ok = await operar(() => api.recibirOc(id, rec, ver), 'Recepción registrada: entrada al inventario hecha.');
      if (ok) S.ocForm = null;
      return pintar();
    }
    if (act === 'registrarMov') {
      const m = { codigo: val('mvCod'), tipo: val('mvTipo'), cantidad: C.num(val('mvQ')), pedido_ref: val('mvPed'), documento: val('mvDoc'), nota: val('mvNota'), usuario: usuario(), fecha: hoy() };
      return operar(() => api.agregar('Inv_Movimientos', [m], opts.esDireccion ? usuario() : ''), 'Movimiento registrado.');
    }
    if (act === 'registrarConteo') {
      const c = { codigo: val('ctCod'), cantidad_contada: C.num(val('ctQ')), contado_por: usuario(), testigo: val('ctTest'), fecha: hoy() };
      return operar(() => api.agregar('Inv_Conteos', [c]), 'Conteo registrado.');
    }
    if (act === 'previaCatalogo') { S.previaCat = GP.articulosDesdeCatalogo({ productos: productos(), recetas: recetas(), items: d.items }); return pintar(); }
    if (act === 'crearCatalogo') {
      const lista = S.previaCat || [];
      S.previaCat = null;
      return operar(async () => { let r; for (let i = 0; i < lista.length; i += 400) r = await api.agregar('Inv_Items', lista.slice(i, i + 400)); return r; }, `${lista.length} artículo(s) creados en el catálogo.`);
    }
    if (act === 'previaExcel') {
      S.previa = INV.previsualizarImportacion(GP.filasDesdeTexto(val('impTxt')), d.items, { fecha: hoy(), usuario: usuario() });
      S._impTxt = val('impTxt');
      return pintar();
    }
    if (act === 'importarExcel') {
      const r = S.previa; S.previa = null;
      return operar(async () => {
        let x;
        for (let i = 0; i < r.nuevos.length; i += 400) x = await api.agregar('Inv_Items', r.nuevos.slice(i, i + 400));
        for (let i = 0; i < r.movimientos.length; i += 400) x = await api.agregar('Inv_Movimientos', r.movimientos.slice(i, i + 400).map((m) => ({ ...m, usuario: usuario(), documento: 'Excel carga inicial' })));
        return x;
      }, `${r.nuevos.length} artículo(s) importados.`);
    }
    if (act === 'altaItem') {
      let it;
      try {
        it = INV.nuevoArticulo({ codigo: val('alCod'), descripcion: val('alDesc'), unidad: val('alUni'), tipo: val('alTipo'), planta: val('alPlanta'), minimo: val('alMin'), optimo: val('alOpt'), maximo: val('alMax') }, d.items);
      } catch (err) { return toast(err.message, 'error'); }
      return operar(() => api.agregar('Inv_Items', [it]), 'Artículo dado de alta.');
    }
  }

  function mount(el, gestionRes, o) {
    root = el; res = gestionRes; opts = o || {};
    if (!root.dataset.invWired) {
      root.dataset.invWired = '1';
      root.addEventListener('click', onClick);
      root.addEventListener('input', (e) => {
        if (e.target.id === 'invQ') { S.q = e.target.value; const pos = e.target.selectionStart; pintar(); const q = root.querySelector('#invQ'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }
      });
    }
    pintar();
  }

  return { mount };
})();
