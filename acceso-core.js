'use strict';
// Acceso y trazabilidad.
//
// 1. PERFILES: Alberto del Corral y Violeta Chang (Dirección) ven todo y son los ÚNICOS que deciden qué
//    áreas y qué KPIs ve cada miembro del equipo. Nadie más puede cambiar permisos.
// 2. INICIO DE SESIÓN: cada persona entra con su cuenta de Google (la app ya lo hace). El acceso se
//    concede por correo; quitar a alguien de la lista le corta el acceso a los datos al instante, aunque
//    conserve el programa instalado: los datos viven en la nube, no en el ordenador.
// 3. EXPORTAR: toda extracción (Excel, PDF, CSV) pide la contraseña de exportación, queda registrada y
//    el archivo lleva una marca con quién lo sacó y cuándo.
// 4. REGISTRO INMODIFICABLE: cada cambio y cada extracción se anota en un registro encadenado: cada
//    entrada guarda la huella (hash) de la anterior. Si alguien borra o altera una línea, la cadena se
//    rompe y verificarRegistro() dice exactamente dónde. En Sheets, además, la pestaña Registro_Auditoria
//    queda protegida (solo la cuenta del sistema escribe) y se copia cada noche a un archivo aparte.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.AccesoCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const AREAS = {
    direccion: 'Tablero de Dirección', flujo: 'Flujo del pedido y reunión semanal', ventas: 'Ventas y CRM', inventario: 'Inventarios',
    produccion: 'Producción', instalacion: 'Instalación', calidad: 'Calidad', mantenimiento: 'Mantenimiento', proveedores: 'Compras y proveedores', planos: 'Planos y dibujos', rrhh: 'RRHH y normativa',
    postventa: 'Post venta', marketing: 'Marketing', it: 'IT', finanzas: 'Finanzas (confidencial)', accesos: 'Accesos y registro',
  };
  // Áreas que NUNCA se pueden dar a alguien que no sea de Dirección.
  const SOLO_DIRECCION = ['finanzas', 'accesos'];
  // Datos confidenciales dentro de áreas compartidas: solo Dirección los ve, aunque la persona tenga el área.
  // Las pantallas muestran a Alberto y Violeta una etiqueta «Confidencial» en cada uno.
  const CONFIDENCIAL = {
    finanzas: 'Toda el área de Finanzas', 'rrhh.nomina': 'Nómina, tarifas por hora y comisiones', accesos: 'Accesos, contraseñas y registro',
    'inventario.valor': 'Valor del inventario y valor medio unitario', 'instalacion.valuaciones': 'Valuaciones de obra',
    'mantenimiento.impacto': 'Impacto en US$ de las fallas de máquina',
    'direccion.control': 'Alertas de control de inventario y de exportaciones',
  };
  const verConfidencial = (u, clave) => esDirector(u) && !!CONFIDENCIAL[clave];
  const ACCIONES = { ver: 'Ver', editar: 'Cargar y editar', exportar: 'Exportar', aprobar: 'Aprobar' };

  // Perfiles de partida (Dirección puede cambiarlos persona por persona).
  const PERFILES = {
    direccion: { l: 'Dirección', areas: Object.keys(AREAS), acciones: ['ver', 'editar', 'exportar', 'aprobar'] },
    ventas: { l: 'Ventas y marketing', areas: ['flujo', 'ventas', 'marketing', 'postventa', 'calidad', 'planos'], acciones: ['ver', 'editar'] },
    planta: { l: 'Gerente de planta', areas: ['flujo', 'produccion', 'inventario', 'calidad', 'mantenimiento', 'planos', 'rrhh'], acciones: ['ver', 'editar'] },
    obras: { l: 'Supervisor de obras', areas: ['flujo', 'instalacion', 'calidad', 'planos'], acciones: ['ver', 'editar'] },
    inventario: { l: 'Responsable de inventario', areas: ['flujo', 'inventario', 'proveedores', 'rrhh'], acciones: ['ver', 'editar'] },
    calidad: { l: 'Responsable de calidad', areas: ['flujo', 'calidad', 'mantenimiento', 'proveedores', 'rrhh'], acciones: ['ver', 'editar'] },
    mantenimiento: { l: 'Responsable de mantenimiento', areas: ['flujo', 'mantenimiento', 'calidad', 'rrhh'], acciones: ['ver', 'editar'] },
    administracion: { l: 'Administración', areas: ['flujo', 'ventas', 'proveedores', 'postventa', 'rrhh'], acciones: ['ver', 'editar'] },
    it: { l: 'IT', areas: ['it'], acciones: ['ver', 'editar'] },
  };

  const DIRECTORES = ['alberto', 'violeta'];
  const esDirector = (u) => !!u && (u.perfil === 'direccion' || DIRECTORES.includes(C.norm(u.id)));

  // Permisos efectivos: los del perfil, más/menos lo que Dirección haya ajustado para esa persona.
  // usuario = { id, nombre, correo, perfil, areas_json?, kpis_json?, activo }
  function permisos(u) {
    if (!u || C.norm(u.activo) === 'no' || u.activo === false) return { areas: [], acciones: [], kpis: null };
    const P = PERFILES[u.perfil] || { areas: [], acciones: ['ver'] };
    let areas = Array.isArray(u.areas_json) ? u.areas_json : P.areas;
    if (!esDirector(u)) areas = areas.filter((a) => !SOLO_DIRECCION.includes(a));
    return { areas, acciones: esDirector(u) ? PERFILES.direccion.acciones : P.acciones, kpis: esDirector(u) ? null : Array.isArray(u.kpis_json) ? u.kpis_json : null };
  }
  const puede = (u, area, accion = 'ver') => {
    const p = permisos(u);
    return p.areas.includes(area) && p.acciones.includes(accion);
  };
  // KPIs visibles en un área: Dirección todo; los demás, solo los que Dirección marcó (null = los del área).
  const kpiVisible = (u, idKpi) => {
    const p = permisos(u);
    return p.kpis == null || p.kpis.includes(idKpi);
  };

  // Solo Dirección cambia permisos. Devuelve el usuario modificado o lanza error.
  function asignar(editor, usuario, { perfil, areas, kpis, activo } = {}) {
    if (!esDirector(editor)) throw new Error('Solo Alberto del Corral y Violeta Chang pueden cambiar accesos.');
    const out = { ...usuario };
    if (perfil) {
      if (!PERFILES[perfil]) throw new Error('Perfil desconocido.');
      out.perfil = perfil;
    }
    if (areas) {
      const malas = areas.filter((a) => !AREAS[a]);
      if (malas.length) throw new Error('Áreas desconocidas: ' + malas.join(', '));
      out.areas_json = esDirector(out) ? areas : areas.filter((a) => !SOLO_DIRECCION.includes(a));
    }
    if (kpis) out.kpis_json = kpis;
    if (activo != null) out.activo = activo ? 'Sí' : 'No';
    return out;
  }

  // ---- Huella SHA-256 (implementación propia: da el mismo resultado en el navegador, en la app de
  //      escritorio y en Node, sin depender de nada externo) ----
  function huellaSync(texto) {
    const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    const bytes = [];
    const s = unescape(encodeURIComponent(String(texto)));
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    const l = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (l >>> (i * 8)) & 0xff);
    const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    const W = new Array(64);
    for (let o = 0; o < bytes.length; o += 64) {
      for (let t = 0; t < 16; t++) W[t] = (bytes[o + 4 * t] << 24) | (bytes[o + 4 * t + 1] << 16) | (bytes[o + 4 * t + 2] << 8) | bytes[o + 4 * t + 3];
      for (let t = 16; t < 64; t++) {
        const s0 = r(W[t - 15], 7) ^ r(W[t - 15], 18) ^ (W[t - 15] >>> 3), s1 = r(W[t - 2], 17) ^ r(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + W[t]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, k) => (H[k] = (H[k] + v) | 0));
    }
    return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // Entrada del registro: { n, fecha_hora, usuario, accion, area, tabla, ref, detalle, equipo, huella_prev, huella }
  // Solo se registra quién CAMBIA, IMPORTA o EXTRAE información (no los inicios de sesión ni las contraseñas erradas).
  const ACCIONES_REGISTRO = { crear: 'Crear', editar: 'Modificar', anular: 'Anular', exportar: 'Exportar', importar: 'Importar', permisos: 'Cambio de permisos', clave: 'Cambio de contraseña', inventario: 'Movimiento de inventario', conteo: 'Conteo físico' };
  const canon = (e) => JSON.stringify([e.n, e.fecha_hora, e.usuario, e.accion, e.area, e.tabla, e.ref, e.detalle, e.equipo, e.huella_prev]);
  function anotar(registro, { usuario, accion, area = '', tabla = '', ref = '', detalle = '', equipo = '', fecha_hora }) {
    const prev = registro[registro.length - 1];
    const e = {
      n: (prev ? C.num(prev.n) : 0) + 1,
      fecha_hora: fecha_hora || new Date().toISOString(),
      usuario: usuario || '', accion, area, tabla, ref: String(ref || ''), detalle: typeof detalle === 'string' ? detalle : JSON.stringify(detalle), equipo,
      huella_prev: prev ? prev.huella : '0',
    };
    e.huella = huellaSync(canon(e));
    return e;
  }
  // Comprueba la cadena completa. Devuelve { ok, rota_en, motivo }.
  function verificarRegistro(registro) {
    for (let i = 0; i < registro.length; i++) {
      const e = registro[i];
      const prevH = i === 0 ? '0' : registro[i - 1].huella;
      if (C.num(e.n) !== i + 1) return { ok: false, rota_en: i + 1, motivo: `Falta o sobra una entrada (se esperaba la n.º ${i + 1}, hay la ${e.n}).` };
      if (e.huella_prev !== prevH) return { ok: false, rota_en: e.n, motivo: `La entrada ${e.n} no enlaza con la anterior: se borró o alteró algo antes de ella.` };
      if (huellaSync(canon(e)) !== e.huella) return { ok: false, rota_en: e.n, motivo: `La entrada ${e.n} fue modificada después de registrarse.` };
    }
    return { ok: true, entradas: registro.length };
  }

  // ---- Contraseñas (exportar y pantalla de Finanzas) ----
  // Nunca se guardan en el código ni en claro: Dirección las define en la pantalla de Accesos y en la
  // hoja Config se guarda solo «v1$sal$huella» (SHA-256 repetido 2.000 veces con una sal aleatoria).
  const USOS_CLAVE = { exportar: 'Contraseña para exportar', finanzas: 'Contraseña de la pantalla de Finanzas', rrhh: 'Contraseña de nómina y comisiones (RRHH)' };
  function nuevaSal() {
    const a = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a); else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  function derivar(clave, sal, uso) {
    let h = huellaSync(`${uso}:${sal}:${clave}`);
    for (let i = 0; i < 2000; i++) h = huellaSync(sal + h);
    return h;
  }
  function claveSegura(clave) {
    const c = String(clave || '');
    if (c.length < 10) return 'Mínimo 10 caracteres.';
    if (!/[A-Za-zÁÉÍÓÚáéíóúñÑ]/.test(c) || !/\d/.test(c)) return 'Debe combinar letras y números.';
    return '';
  }
  /** Solo Dirección. Devuelve la fila para la hoja Config y la entrada del registro (sin la contraseña). */
  function definirClave(editor, uso, clave, { registro = [], fecha_hora, sal } = {}) {
    if (!esDirector(editor)) throw Object.assign(new Error('Solo Alberto y Violeta pueden definir contraseñas.'), { code: 'permiso' });
    if (!USOS_CLAVE[uso]) throw new Error('Uso de contraseña desconocido.');
    const err = claveSegura(clave);
    if (err) throw Object.assign(new Error(err), { code: 'debil' });
    const s = sal || nuevaSal();
    return {
      fila: { clave: `clave_${uso}`, valor: `v1$${s}$${derivar(clave, s, uso)}`, actualizado_por: editor.id, actualizado_en: fecha_hora || new Date().toISOString() },
      entrada: anotar(registro, { usuario: editor.id, accion: 'clave', area: 'accesos', tabla: 'Config', ref: `clave_${uso}`, detalle: `${USOS_CLAVE[uso]} actualizada`, fecha_hora }),
    };
  }
  function comprobarClave(clave, guardada, uso) {
    const p = String(guardada || '').split('$');
    if (p[0] !== 'v1' || p.length !== 3) return false;
    return derivar(String(clave || ''), p[1], uso) === p[2];
  }

  // Exportar: exige permiso y contraseña; deja marca de agua y queda en el registro.
  // Un intento fallido NO se registra (solo se registra lo que realmente sale).
  function autorizarExportacion(usuario, area, clave, { claveGuardada, registro, equipo, fecha_hora, formato = '' } = {}) {
    if (!puede(usuario, area, 'exportar')) return { ok: false, motivo: 'Su perfil no permite exportar datos de esta área.', entrada: null };
    if (!claveGuardada) return { ok: false, motivo: 'Dirección aún no definió la contraseña de exportación (pantalla Accesos).', entrada: null };
    if (!comprobarClave(clave, claveGuardada, 'exportar')) return { ok: false, motivo: 'Contraseña de exportación incorrecta.', entrada: null };
    const marca = `Exportado por ${usuario.nombre || usuario.id} · ${(fecha_hora || new Date().toISOString()).slice(0, 16).replace('T', ' ')} · Confidencial Grupo Centrolit`;
    return { ok: true, marca, entrada: anotar(registro || [], { usuario: usuario.id, accion: 'exportar', area, detalle: `${formato ? formato + ' · ' : ''}${marca}`, equipo, fecha_hora }) };
  }

  // Señales para Dirección: muchas exportaciones o exportaciones fuera de horario.
  function alertasFuga(registro, { desde, horaInicio = 7, horaFin = 19 } = {}) {
    const L = registro.filter((e) => !desde || String(e.fecha_hora).slice(0, 10) >= desde);
    const porUsuario = {};
    L.filter((e) => e.accion === 'exportar').forEach((e) => {
      const p = (porUsuario[e.usuario] = porUsuario[e.usuario] || { exportaciones: 0, fueraDeHorario: 0 });
      const h = (new Date(e.fecha_hora).getUTCHours() + 20) % 24; // hora de Venezuela (UTC-4)
      p.exportaciones++; if (h < horaInicio || h >= horaFin) p.fueraDeHorario++;
    });
    return Object.entries(porUsuario).filter(([, p]) => p.exportaciones >= 5 || p.fueraDeHorario > 0).map(([usuario, p]) => ({ usuario, ...p }));
  }

  // ---- Alta de usuarios desde RRHH ----
  // 1) RRHH da de alta a la persona y marca que necesita entrar al sistema → solicitud a IT.
  // 2) IT crea la cuenta de la empresa (Google) y el usuario del sistema, inactivo y sin áreas.
  // 3) Dirección elige el perfil y las áreas, y lo activa. Hasta entonces no puede entrar.
  const correoOk = (c) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c || '').trim());
  function solicitarUsuario(persona, { correo = '', solicitado_por, fecha_hora } = {}) {
    if (!persona || !persona.id) throw new Error('Primero guarde a la persona.');
    return { id: '', persona_id: persona.id, nombre: persona.nombre, funcion: persona.funcion || persona.rol || '', correo: String(correo || '').trim(), estado: 'pendiente_it', solicitado_por, solicitado_en: fecha_hora || new Date().toISOString() };
  }
  function idUsuario(nombre, existentes = []) {
    const p = C.norm(nombre).replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
    let base = (p[0] || 'usuario') + (p[1] ? '.' + p[1] : '');
    base = base.replace(/[^a-z0-9.]/g, '');
    let id = base, n = 2;
    while (existentes.includes(id)) id = `${base}${n++}`;
    return id;
  }
  function crearUsuario(solicitud, { usuarios = [], por, correo, fecha_hora } = {}) {
    if (solicitud.estado !== 'pendiente_it') throw new Error('Esta solicitud ya fue atendida.');
    const c = String(correo || solicitud.correo || '').trim();
    if (!correoOk(c)) throw new Error('Indique el correo de la empresa de la persona (la cuenta con la que entrará).');
    if (usuarios.some((u) => C.norm(u.correo) === C.norm(c))) throw new Error('Ya existe un usuario con ese correo.');
    const usuario = { id: idUsuario(solicitud.nombre, usuarios.map((u) => u.id)), nombre: solicitud.nombre, correo: c, perfil: '', areas_json: [], activo: 'No', persona_id: solicitud.persona_id, creado_por: por, creado_en: fecha_hora || new Date().toISOString() };
    return { usuario, solicitud: { ...solicitud, correo: c, usuario_id: usuario.id, estado: 'pendiente_accesos', atendida_por: por } };
  }
  function darAccesos(editor, usuario, solicitud, { perfil, areas } = {}) {
    if (!perfil && !(areas && areas.length)) throw new Error('Elija un perfil o al menos un área.');
    const u = asignar(editor, usuario, { perfil, areas, activo: true });
    return { usuario: u, solicitud: solicitud ? { ...solicitud, estado: 'completa', accesos_por: editor.id } : null };
  }

  return { correoOk, solicitarUsuario, idUsuario, crearUsuario, darAccesos, CONFIDENCIAL, verConfidencial, USOS_CLAVE, claveSegura, definirClave, comprobarClave, AREAS, SOLO_DIRECCION, ACCIONES, PERFILES, DIRECTORES, ACCIONES_REGISTRO, esDirector, permisos, puede, kpiVisible, asignar, anotar, verificarRegistro, autorizarExportacion, huella: huellaSync, alertasFuga };
});
