'use strict';
// Shell de la versión web: Cotizador (todo el equipo) + Cuadro de Mando (solo Dirección, según
// acceso a la hoja de KPIs). Sin proceso principal: login, lectura de Sheets y caché viven aquí
// mismo, en el navegador. El PDF y el Excel de la oferta se generan 100% en el navegador
// (window.print() y un XML descargado por Blob) — ver src/renderer/cotizador.js.

const WebApp = (() => {
  // Menú agrupado (igual que escritorio). modulo: true = pantallas de la socia (src/renderer/modulos.js).
  const NAV = [
    { grupo: 'Comercial' },
    { id: 'cotizador', icono: '🧮', texto: 'Cotizador' },
    { id: 'calculadora', icono: '📐', texto: 'Calculadora' },
    { id: 'ofertas', icono: '📨', texto: 'Ofertas' },
    { id: 'pedidos', icono: '📦', texto: 'Pedidos' },
    { id: 'clientes', icono: '👤', texto: 'Clientes' },
    { id: 'ventas', icono: '💼', texto: 'Ventas y CRM', modulo: true },
    { id: 'marketing', icono: '📣', texto: 'Marketing y post venta', modulo: true },
    { grupo: 'Operaciones' },
    { id: 'produccion', icono: '🏭', texto: 'Producción' },
    { id: 'inventario', icono: '🏬', texto: 'Inventario', modulo: true },
    { id: 'proveedores', icono: '🛒', texto: 'Compras y proveedores', modulo: true },
    { id: 'instalacion', icono: '🏗️', texto: 'Instalación', modulo: true },
    { id: 'calidad', icono: '✅', texto: 'Calidad', modulo: true },
    { id: 'mantenimiento', icono: '🔧', texto: 'Mantenimiento', modulo: true },
    { grupo: 'Equipo y soporte' },
    { id: 'personal', icono: '🧑‍🔧', texto: 'Personal' },
    { id: 'rrhh', icono: '🦺', texto: 'RRHH y normativa', modulo: true },
    { id: 'it', icono: '💻', texto: 'IT', modulo: true },
    { id: 'avisos', icono: '🔔', texto: 'Notificaciones', modulo: true },
    { id: 'flujo', icono: '🔀', texto: 'Flujo del pedido', modulo: true },
    { grupo: 'Dirección', soloAcceso: true },
    { id: 'direccion', icono: '🧭', texto: 'Dirección', modulo: true, soloAcceso: true },
    { id: 'finanzas', icono: '💰', texto: 'Finanzas', modulo: true, soloAcceso: true },
    { id: 'dashboard', icono: '📊', texto: 'Cuadro de Mando', soloAcceso: true },
    { grupo: '' },
    { id: 'ajustes', icono: '⚙️', texto: 'Ajustes' },
  ];
  const IDS = NAV.filter((n) => n.id).map((n) => n.id);
  const MODULOS = NAV.filter((n) => n.modulo).map((n) => n.id);
  const root = document.getElementById('root');
  // Versión de ESTA copia de la web (la pone scripts/build-web.js al publicar).
  const WEB_VERSION = window.CENTROLIT_WEB_CONFIG?.webVersion || { version: 'sin versión', built: '' };

  // Compara esta copia con la última publicada: version.json se pide SIEMPRE sin caché (el resto de
  // ficheros los puede servir la caché del navegador hasta 10 min, por eso a veces se ve una versión
  // vieja aunque ya se haya publicado la nueva). true = hay una más nueva, false = al día, null = no
  // se pudo comprobar. Si hay una nueva, muestra el aviso con el botón de recargar.
  async function comprobarVersion() {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return null;
      const v = await r.json();
      const nueva = !!v.version && v.version !== WEB_VERSION.version;
      const aviso = document.getElementById('avisoVersion');
      if (aviso) {
        aviso.hidden = !nueva;
        if (nueva) {
          aviso.innerHTML = `Hay una versión nueva de la web (${esc(v.version)}); estás usando ${esc(WEB_VERSION.version)}. <button type="button" class="btn small" id="btnRecargarWeb">Recargar ahora</button>`;
          aviso.onclick = (e) => { if (e.target.id === 'btnRecargarWeb') location.replace(location.pathname + '?r=' + Date.now()); };
        }
      }
      return nueva;
    } catch {
      return null;
    }
  }
  const views = {};
  let vista = 'cotizador';
  let cfg = { demo: false, preciosFileId: '', kpisFileId: '', pedidosFileId: '', statusPedidosFileId: '', personalFileId: '', gestionFileId: '' };
  let empresa = {};
  let acceso = null, precios = null, kpis = null, pedidos = null, ofertas = null, partes = null, personal = null, modulos = null;

  function cfgLoad() {
    // Por defecto del build (config/app.config.json, vía scripts/build-web.js): así nadie tiene
    // que pegar el enlace del Sheet a mano. Lo guardado en localStorage (si alguien lo cambió en
    // Ajustes) tiene prioridad — pero solo si de verdad apunta a OTRO fichero. Una cadena vacía
    // guardada de una visita anterior (p. ej. antes de que existiera este valor por defecto) no
    // debe tapar el default para siempre.
    const porDefecto = {
      demo: false,
      preciosFileId: window.CENTROLIT_WEB_CONFIG?.preciosFileId || '',
      kpisFileId: window.CENTROLIT_WEB_CONFIG?.kpisFileId || '',
      pedidosFileId: window.CENTROLIT_WEB_CONFIG?.pedidosFileId || '',
      statusPedidosFileId: window.CENTROLIT_WEB_CONFIG?.statusPedidosFileId || '',
      personalFileId: window.CENTROLIT_WEB_CONFIG?.personalFileId || '',
      gestionFileId: window.CENTROLIT_WEB_CONFIG?.gestionFileId || '',
    };
    let guardado = {};
    try { guardado = JSON.parse(localStorage.getItem('centrolit.web.cfg') || '{}'); } catch { guardado = {}; }
    if (!guardado.preciosFileId) delete guardado.preciosFileId;
    if (!guardado.kpisFileId) delete guardado.kpisFileId;
    if (!guardado.pedidosFileId) delete guardado.pedidosFileId;
    if (!guardado.statusPedidosFileId) delete guardado.statusPedidosFileId;
    if (!guardado.personalFileId) delete guardado.personalFileId;
    if (!guardado.gestionFileId) delete guardado.gestionFileId;
    cfg = { ...porDefecto, ...guardado };
  }
  function cfgSave(patch) {
    cfg = { ...cfg, ...patch };
    try { localStorage.setItem('centrolit.web.cfg', JSON.stringify(cfg)); } catch { /* localStorage no disponible */ }
  }

  async function boot() {
    cfgLoad();
    try { empresa = await fetch('empresa.json').then((r) => r.json()); } catch { empresa = {}; }
    if (!cfg.demo && !(await WebAuth.restoreSilent())) return pantallaLogin();
    await cargarTodo(false);
    shell();
  }

  function pantallaLogin() {
    root.innerHTML = `<div class="login"><div class="login-box">
      <img src="assets/logo.png" alt="Centrolit">
      <h2>Cotizador y Cuadro de Mando</h2>
      <p>Inicia sesión con tu cuenta de Google del Grupo para leer la lista de precios y, si eres de Dirección, el Cuadro de Mando.</p>
      <button class="btn" id="btnLogin" ${WebAuth.isConfigured() ? '' : 'disabled'}>Iniciar sesión con Google</button>
      <button class="btn secondary" id="btnDemo">Probar con datos de demostración</button>
      ${WebAuth.isConfigured() ? '' : '<div class="login-note"><strong>Esta instancia aún no tiene configurado el inicio de sesión con Google.</strong> Mientras tanto puedes usar el modo demo.</div>'}
      <div class="login-note">Esta app pide permiso para leer y registrar en hojas de Google Sheets, y leer el fichero de estado de pedidos en Drive. El acceso a los datos lo decide Google Drive, no esta app, y no se guarda tu contraseña.</div>
      <div class="login-note">Versión web: ${esc(WEB_VERSION.version)}</div>
    </div></div>`;
    document.getElementById('btnDemo').onclick = () => { cfgSave({ demo: true }); boot(); };
    document.getElementById('btnLogin').onclick = async (e) => {
      e.target.disabled = true;
      e.target.textContent = 'Conectando…';
      try {
        await WebAuth.signIn();
        cfgSave({ demo: false });
        boot();
      } catch (err) {
        toast(err.message, 'error');
        e.target.disabled = false;
        e.target.textContent = 'Iniciar sesión con Google';
      }
    };
  }

  async function cargarTodo(refresh) {
    [precios, acceso, pedidos, ofertas, partes, personal, modulos] = await Promise.all([
      WebData.getPrecios({ fileId: cfg.preciosFileId, demoMode: cfg.demo, refresh }),
      WebData.accesoKpis(cfg.kpisFileId, cfg.demo),
      WebData.getPedidos(cfg.pedidosFileId, cfg.statusPedidosFileId, 'Pedidos', cfg.demo),
      WebData.getOfertas(cfg.pedidosFileId, cfg.demo),
      WebData.getPartes(cfg.pedidosFileId, cfg.demo),
      WebData.getPersonal({ fileId: cfg.personalFileId, demoMode: cfg.demo, refresh }),
      WebData.getModulos(cfg.gestionFileId, cfg.demo),
    ]);
    kpis = acceso.visible ? await WebData.getKpis({ fileId: cfg.kpisFileId, demoMode: cfg.demo, refresh }) : null;
    if (!cfg.demo && precios?.code === 'no_session') return pantallaLogin();
  }

  function shell() {
    const email = WebAuth.current()?.email;
    root.innerHTML = `<div class="app">
      <nav class="sidebar">
        <div class="brand"><img src="assets/logo.png" alt=""><div><div class="t1">Grupo Centrolit</div><div class="t2">Cotizador y Mando (web)</div></div></div>
        <div class="nav-lista">${NAV.filter((n) => !n.soloAcceso || acceso.visible).map((n) => (n.id ? `<button class="navitem" data-v="${n.id}"><span class="ico">${n.icono}</span>${n.texto}</button>` : `<div class="nav-grupo">${esc(n.grupo)}</div>`)).join('')}</div>
        <div class="sidebar-foot">${cfg.demo ? 'Modo demo' : esc(email || '')}<br>Web ${esc(WEB_VERSION.version)}</div>
      </nav>
      <div class="main"><div class="aviso-version" id="avisoVersion" hidden></div><div class="topbar"><div><h1 id="tTitulo"></h1><div class="sub" id="tSub"></div></div><div class="right" id="tRight"></div></div>
      <div class="content">${IDS.map((id, i) => `<div id="v-${id}"${i ? ' hidden' : ''}></div>`).join('')}</div></div></div>`;
    for (const id of IDS) views[id] = document.getElementById('v-' + id);

    root.querySelector('.sidebar').onclick = (e) => {
      const b = e.target.closest('[data-v]');
      if (b) mostrar(b.dataset.v);
    };
    document.getElementById('tRight').onclick = (e) => e.target.closest('[data-act="refrescar"]') && refrescar();
    for (const v of ['cotizador', 'calculadora', 'ofertas', 'pedidos', 'clientes', 'produccion', 'personal', 'dashboard']) {
      views[v].onclick = (e) => e.target.closest('[data-act="refrescar"]') && refrescar();
    }

    montarModulos();
    if (NAV.find((n) => n.id === vista)?.soloAcceso && !acceso.visible) vista = 'cotizador';
    mostrar(vista);
    comprobarVersion();
    if (!window.__vigilaVersion) {
      window.__vigilaVersion = true;
      document.addEventListener('visibilitychange', () => { if (!document.hidden) comprobarVersion(); });
    }
  }

  // Opciones del módulo Pedidos: recetas y catálogo (para el requerimiento de materiales) y cómo
  // guardar las líneas editadas — escritorio (IPC) y web (Sheets API directo) difieren solo aquí.
  function opcionesPedidos() {
    const d = precios && precios.ok ? precios.data : null;
    return {
      recetas: d ? d.recetas || [] : [],
      productos: d ? d.productos.map((p) => p.producto) : [],
      anchos: d ? Object.fromEntries(d.productos.filter((p) => p.ancho_util).map((p) => [p.producto, p.ancho_util])) : {},
      demo: !!cfg.demo,
      guardarLineas: (ref, lineas) => WebData.guardarLineas(ref, lineas, cfg.pedidosFileId, cfg.demo),
      actualizarPedido: (ref, cambios) => WebData.actualizarPedido(ref, cambios, cfg.pedidosFileId, 'Pedidos', cfg.demo),
      imprimir: async () => { window.print(); },
      logoSrc: 'assets/logo.png',
      empresa,
      get partes() { return partes && partes.ok ? partes.data : []; },
      nuevoParte,
      verParte,
    };
  }

  // Partes de producción (pestaña Producción). Los productos son los de paneles (planta de Paneles);
  // la lista de pedidos sirve para autocompletar cliente, producto y ficha técnica.
  function opcionesPartes() {
    const d = precios && precios.ok ? precios.data : null;
    const prods = d ? d.productos : [];
    const paneles = prods.filter((p) => p.categoria === 'Paneles y Láminas');
    return {
      recetas: d ? d.recetas || [] : [],
      productos: (paneles.length ? paneles : prods).map((p) => p.producto),
      demo: !!cfg.demo,
      pedidos: typeof Pedidos.paraPartes === 'function' ? Pedidos.paraPartes() : [],
      guardar: (parte, numero) => WebData.guardarParte(parte, numero, cfg.pedidosFileId, cfg.demo),
      estado: (numero, est) => WebData.estadoParte(numero, est, cfg.pedidosFileId, cfg.demo),
      recargar: async () => { partes = await WebData.getPartes(cfg.pedidosFileId, cfg.demo); return partes; },
      refrescar: () => refrescar(),
      montarPlan: (el) => Modulos.montar('produccion', el),
      alMostrarPlan: () => Modulos.alMostrar('produccion'),
      imprimir: async () => { window.print(); },
      logoSrc: 'assets/logo.png',
      empresa: empresa,
    };
  }

  // Módulos de Gestión (pantallas de la socia, Sheet de Gestión aparte): misma pantalla que el escritorio.
  function opcionesModulos() {
    return {
      email: WebAuth.current()?.email || (cfg.demo ? 'demo@centrolit.com.ve' : ''),
      esDireccion: !!(acceso && acceso.visible),
      demo: !!cfg.demo,
      pedidos: () => pedidos,
      ofertas: () => ofertas,
      personal: () => personal,
      precios: () => precios,
      api: { cargar: () => WebData.getModulos(cfg.gestionFileId, cfg.demo), sincronizar: (lote) => WebData.sincronizarModulos(lote, cfg.gestionFileId, cfg.demo) },
      ofertaGanada: (id) => WebData.ofertaGanada(id, cfg.pedidosFileId, cfg.demo),
      ofertaPerdida: (id, motivo, nota) => WebData.ofertaPerdida(id, motivo, nota, cfg.pedidosFileId, cfg.demo),
      alCambiarOfertas: async () => { ofertas = await WebData.getOfertas(cfg.pedidosFileId, cfg.demo); await opcionesOfertas().alCambiar(); Ofertas.mount(views.ofertas, ofertas, opcionesOfertas()); },
    };
  }

  function nuevoParte(prefill) { mostrar('produccion'); Produccion.mostrarPartes(); Partes.nuevo(prefill); }
  function verParte(numero) { mostrar('produccion'); Produccion.mostrarPartes(); Partes.ver(numero); }


  // Opciones del módulo Ofertas (mismo comportamiento que en escritorio, vía Sheets API directo). Al ganar
  // una oferta se registra un pedido, así que se recarga la lista de Pedidos y lo que se deriva de ella.
  function opcionesOfertas() {
    return {
      logoSrc: 'assets/logo.png',
      accion: {
        ganada: (id) => WebData.ofertaGanada(id, cfg.pedidosFileId, cfg.demo),
        perdida: (id, motivo, nota) => WebData.ofertaPerdida(id, motivo, nota, cfg.pedidosFileId, cfg.demo),
        reabrir: (id) => WebData.ofertaReabrir(id, cfg.pedidosFileId, cfg.demo),
      },
      recargar: async () => { ofertas = await WebData.getOfertas(cfg.pedidosFileId, cfg.demo); return ofertas; },
      alCambiar: async () => {
        pedidos = await WebData.getPedidos(cfg.pedidosFileId, cfg.statusPedidosFileId, 'Pedidos', cfg.demo);
        Pedidos.mount(views.pedidos, pedidos, opcionesPedidos());
        Clientes.mount(views.clientes, pedidos);
        Produccion.mount(views.produccion, pedidos, partes, opcionesPartes());
        Modulos.actualizarDatosApp();
      },
      irAPedidos: () => mostrar('pedidos'),
    };
  }

  // Lo llama el Cotizador al enviar una oferta: recarga la lista y la abre en la pestaña Ofertas.
  async function ofertaEnviada(id) {
    ofertas = await WebData.getOfertas(cfg.pedidosFileId, cfg.demo);
    Ofertas.mount(views.ofertas, ofertas, opcionesOfertas());
    mostrar('ofertas');
    Ofertas.abrir(id);
  }

  function montarModulos() {
    if (precios.ok) Cotizador.mount(views.cotizador, { precios, acceso, empresa, logoSrc: 'assets/logo.png', email: WebAuth.current()?.email, pedidosFileId: cfg.pedidosFileId, demo: cfg.demo, alEnviarOferta: ofertaEnviada });
    else views.cotizador.innerHTML = bloqueError(precios, true);
    Calculadora.mount(views.calculadora, { precios, refrescar, irACotizador: (datos) => { mostrar('cotizador'); Cotizador.aplicarCalculoExterno(datos); } });
    Ofertas.mount(views.ofertas, ofertas, opcionesOfertas());
    Pedidos.mount(views.pedidos, pedidos, opcionesPedidos());
    Clientes.mount(views.clientes, pedidos);
    Produccion.mount(views.produccion, pedidos, partes, opcionesPartes());
    Modulos.cargar(modulos, opcionesModulos());
    MODULOS.forEach((id) => { if (views[id]) Modulos.montar(id, views[id]); });
    Personal.mount(views.personal, personal);
    if (acceso.visible && kpis) Dashboard.mount(views.dashboard, kpis);
    montarAjustes();
  }

  function montarAjustes() {
    views.ajustes.innerHTML = `<div class="narrow">
      <div class="card"><h2><span class="dot"></span>Cuenta de Google</h2>
        <dl class="kv">
          <dt>Modo</dt><dd>${cfg.demo ? 'Demostración' : WebAuth.current() ? 'Conectado a Google' : 'Sin sesión'}</dd>
          <dt>Cuenta</dt><dd>${esc(WebAuth.current()?.email || '—')}</dd>
        </dl>
        <div class="btnrow" style="margin-top:14px">
          ${WebAuth.current()
            ? '<button class="btn secondary" data-act="signout">Cerrar sesión</button>'
            : `<button class="btn" data-act="signin" ${WebAuth.isConfigured() ? '' : 'disabled'}>Iniciar sesión con Google</button>`}
          ${cfg.demo ? '<button class="btn secondary" data-act="salir-demo">Salir del modo demo</button>' : '<button class="btn secondary" data-act="demo">Usar modo demo</button>'}
        </div>
      </div>
      <div class="card"><h2><span class="dot"></span>Ficheros de Google Sheets</h2>
        <label>Lista de precios (Cotizador)</label>
        <input type="text" id="urlPrecios" placeholder="Pega el enlace de la hoja de Google" value="${esc(cfg.preciosFileId ? 'https://docs.google.com/spreadsheets/d/' + cfg.preciosFileId : '')}">
        <label>KPIs (Cuadro de Mando — solo Dirección)</label>
        <input type="text" id="urlKpis" placeholder="Pega el enlace de la hoja de Google" value="${esc(cfg.kpisFileId ? 'https://docs.google.com/spreadsheets/d/' + cfg.kpisFileId : '')}">
        <label>Pedidos (registro de "Pasar a pedido")</label>
        <input type="text" id="urlPedidos" placeholder="Pega el enlace de la hoja de Google" value="${esc(cfg.pedidosFileId ? 'https://docs.google.com/spreadsheets/d/' + cfg.pedidosFileId : '')}">
        <label>Estado real de pedidos (STATUS PEDIDOS.xlsx en Drive)</label>
        <input type="text" id="urlStatusPedidos" placeholder="Pega el enlace del fichero en Drive" value="${esc(cfg.statusPedidosFileId ? 'https://drive.google.com/file/d/' + cfg.statusPedidosFileId : '')}">
        <label>Personal (nombre y cargo)</label>
        <input type="text" id="urlPersonal" placeholder="Pega el enlace de la hoja de Google" value="${esc(cfg.personalFileId ? 'https://docs.google.com/spreadsheets/d/' + cfg.personalFileId : '')}">
        <label>Gestión (inventario, compras, producción, instalación, calidad, mantenimiento, CRM…)</label>
        <input type="text" id="urlGestion" placeholder="Pega el enlace de la hoja de Google" value="${esc(cfg.gestionFileId ? 'https://docs.google.com/spreadsheets/d/' + cfg.gestionFileId : '')}">
        <div class="hint">Precios, KPIs y Personal deben ser hojas nativas de Google Sheets (ver docs/HOJAS-GOOGLE.md). El fichero de estado de pedidos es la excepción: es el .xlsx real del equipo tal cual vive en Drive. Si tu cuenta no tiene permiso sobre la hoja de KPIs, el Cuadro de Mando no aparece.</div>
        <div class="btnrow" style="margin-top:12px"><button class="btn" data-act="guardar">Guardar enlaces</button></div>
      </div>
      <div class="card"><h2><span class="dot"></span>Acerca de</h2>
        <dl class="kv">
          <dt>Versión de la web</dt><dd>${esc(WEB_VERSION.version)}</dd>
          <dt>Publicada</dt><dd>${WEB_VERSION.built ? esc(new Date(WEB_VERSION.built).toLocaleString('es-VE')) : '—'}</dd>
        </dl>
        <div class="btnrow" style="margin-top:12px"><button class="btn secondary" data-act="buscar-version">Buscar actualización</button></div>
        <div class="hint" id="resultadoVersion">Si la versión publicada es más nueva que esta, aparecerá un aviso arriba para recargar.</div>
      </div>
    </div>`;
    views.ajustes.onclick = async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'buscar-version') {
        const r = await comprobarVersion();
        const el = views.ajustes.querySelector('#resultadoVersion');
        if (el) el.textContent = r === null ? 'No se pudo comprobar (¿sin conexión?).' : r ? 'Hay una versión más nueva publicada: recarga la página (aviso arriba).' : 'Esta es la versión publicada más reciente.';
        return;
      }
      try {
        if (act === 'signin') { await WebAuth.signIn(); cfgSave({ demo: false }); }
        if (act === 'signout') WebAuth.signOut();
        if (act === 'demo') cfgSave({ demo: true });
        if (act === 'salir-demo') cfgSave({ demo: false });
        if (act === 'guardar') {
          const extraer = (url) => {
            url = url.trim();
            const m = url.match(/\/d\/([a-zA-Z0-9_-]{20,})/) || url.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
            return m ? m[1] : /^[a-zA-Z0-9_-]{20,}$/.test(url) ? url : '';
          };
          const urlPrecios = views.ajustes.querySelector('#urlPrecios').value;
          const urlKpis = views.ajustes.querySelector('#urlKpis').value;
          const urlPedidos = views.ajustes.querySelector('#urlPedidos').value;
          const urlStatusPedidos = views.ajustes.querySelector('#urlStatusPedidos').value;
          const urlPersonal = views.ajustes.querySelector('#urlPersonal').value;
          const urlGestion = views.ajustes.querySelector('#urlGestion').value;
          const idGestion = extraer(urlGestion);
          if (urlGestion.trim() && !idGestion) return toast('El enlace de Gestión no parece válido.', 'error');
          const idPrecios = extraer(urlPrecios);
          const idKpis = extraer(urlKpis);
          const idPedidos = extraer(urlPedidos);
          const idStatusPedidos = extraer(urlStatusPedidos);
          const idPersonal = extraer(urlPersonal);
          if (urlPrecios.trim() && !idPrecios) return toast('El enlace de precios no parece válido.', 'error');
          if (urlKpis.trim() && !idKpis) return toast('El enlace de KPIs no parece válido.', 'error');
          if (urlPedidos.trim() && !idPedidos) return toast('El enlace de Pedidos no parece válido.', 'error');
          if (urlStatusPedidos.trim() && !idStatusPedidos) return toast('El enlace del fichero de estado de pedidos no parece válido.', 'error');
          if (urlPersonal.trim() && !idPersonal) return toast('El enlace del fichero de Personal no parece válido.', 'error');
          cfgSave({ preciosFileId: idPrecios, kpisFileId: idKpis, pedidosFileId: idPedidos, statusPedidosFileId: idStatusPedidos, personalFileId: idPersonal, gestionFileId: idGestion });
          toast('Guardado.');
        }
        if (!cfg.demo && !WebAuth.current()) return pantallaLogin();
        await cargarTodo(false);
        shell();
      } catch (err) {
        toast(err.message, 'error');
      }
    };
  }

  function mostrar(id) {
    vista = id;
    for (const [k, el] of Object.entries(views)) el.hidden = k !== id;
    root.querySelectorAll('.navitem').forEach((b) => b.classList.toggle('active', b.dataset.v === id));
    const titulos = {
      cotizador: ['Cotizador', 'Genera la propuesta técnico-comercial y expórtala a PDF o Excel.', precios && estadoDatos(precios, 'Precios')],
      calculadora: ['Calculadora', 'Láminas, correas y tornillos (Standing Seam) — herramienta aparte del Cotizador para comparar.', ''],
      ofertas: ['Ofertas', 'Ofertas enviadas desde el Cotizador: márcalas como ganadas (pasan a Pedidos) o perdidas.', ofertas && estadoDatos(ofertas, 'Ofertas')],
      pedidos: ['Pedidos', 'Pedidos reales (STATUS PEDIDOS.xlsx) y ofertas pasadas a pedido desde el Cotizador.', pedidos && estadoDatos(pedidos, 'Pedidos')],
      clientes: ['Clientes', 'Derivado de los pedidos reales, con datos de contacto cuando vienen del Cotizador.', pedidos && estadoDatos(pedidos, 'Pedidos')],
      produccion: ['Producción', 'Partes de producción, plan y órdenes de producción, y estado de fabricación/montaje.', partes && estadoDatos(partes, 'Partes')],
      personal: ['Personal', 'Nombre y cargo del equipo de planta e instalación.', personal && estadoDatos(personal, 'Personal')],
      dashboard: ['Cuadro de Mando', 'Última semana cargada por área — solo Dirección.', kpis && estadoDatos(kpis, 'KPIs')],
      ajustes: ['Ajustes', 'Cuenta de Google y ficheros de datos.', ''],
    };
    const [t, s, pill] = titulos[id] || [...(Modulos.titulos[id] || [id, '']), modulos && estadoDatos(modulos, 'Gestión')];
    document.getElementById('tTitulo').textContent = t;
    document.getElementById('tSub').textContent = s;
    if (MODULOS.includes(id)) Modulos.alMostrar(id);
    document.getElementById('tRight').innerHTML = id === 'ajustes' ? '' : `${pill || ''}<button class="btn secondary small" data-act="refrescar">↻ Refrescar</button>`;
  }

  async function refrescar() {
    const btn = document.querySelector('#tRight [data-act="refrescar"]');
    if (btn) { btn.disabled = true; btn.textContent = 'Actualizando…'; }
    await cargarTodo(true);
    if (!cfg.demo && !WebAuth.current()) return pantallaLogin();
    montarModulos();
    const teniaNav = !!root.querySelector('[data-v="dashboard"]');
    if (teniaNav !== !!acceso.visible) return shell();
    mostrar(vista);
    const msg = precios?.ok && !precios.stale ? 'Datos actualizados.' : precios?.ok ? 'Sin conexión: se muestran los últimos datos guardados.' : '';
    if (msg) toast(msg);
  }

  return { boot };
})();

WebApp.boot().catch((e) => {
  document.getElementById('root').innerHTML = `<div class="empty-state"><h3>Error al iniciar</h3><p>${esc(e.message)}</p></div>`;
});
