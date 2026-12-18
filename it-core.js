'use strict';
// IT: revisión semanal.
//   1. Calidad de los datos por persona: el sistema solo funciona si la gente carga bien y a tiempo.
//      Detecta campos obligatorios vacíos, cargas tardías, registros incoherentes e inactividad.
//   2. Lista de chequeo de seguridad (dependencias, secretos en el código, permisos de Drive, sesiones,
//      respaldos). La parte de código (malware, errores, dependencias vulnerables) la ejecuta una tarea
//      programada semanal con acceso al repositorio; aquí queda el formato del informe.
// El informe señala personas para ACOMPAÑARLAS, no para sancionar: el objetivo es que carguen bien.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.ItCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  // Reglas por tabla: quién la carga (campo usuario), fecha del hecho, fecha de carga, obligatorios
  // y coherencia.
  const REGLAS = {
    Ordenes_Produccion: {
      usuario: 'creado_por', obligatorios: ['linea', 'pedido_ref', 'fecha_objetivo', 'cantidad_laminas'],
      coherencia: [(o) => (o.estado === 'terminada' || o.estado === 'entregada') && !o.fecha_real ? 'Terminada sin fecha real' : null,
        (o) => o.fecha_real && o.fecha && C.aFecha(o.fecha_real) < C.aFecha(o.fecha) ? 'Fecha real anterior a la creación' : null],
    },
    Prod_Registros: {
      usuario: 'operador', obligatorios: ['linea', 'op_id', 'horas'], fechaHecho: 'fecha', fechaCarga: 'registrado_en',
      coherencia: [(r) => C.num(r.horas) > 24 ? 'Más de 24 horas en un día' : null, (r) => C.num(r.horas) > 0 && !C.num(r.metros) && !C.num(r.cantidad_laminas) ? 'Horas sin producción registrada' : null],
    },
    Obras: {
      usuario: 'supervisor', obligatorios: ['pedido_ref', 'cuadrilla', 'fecha_requerida', 'dias_estimados'],
      coherencia: [(o) => ['terminada', 'valuada', 'cerrada'].includes(o.estado) && !o.fecha_fin ? 'Terminada sin fecha de fin' : null,
        (o) => o.estado === 'en_curso' && !o.fecha_inicio ? 'En curso sin fecha de inicio' : null],
    },
    Calidad_Incidencias: {
      usuario: 'creado_por', obligatorios: ['tipo', 'descripcion', 'severidad'],
      coherencia: [(i) => i.estado === 'cerrada' && !i.causa_raiz ? 'Cerrada sin causa raíz' : null, (i) => i.estado !== 'cerrada' && !i.responsable ? 'Abierta sin responsable' : null],
    },
    Inv_Movimientos: {
      usuario: 'usuario', obligatorios: ['codigo', 'tipo', 'cantidad'], fechaHecho: 'fecha', fechaCarga: 'registrado_en',
      coherencia: [(m) => m.tipo === 'reserva' && !m.pedido_ref ? 'Reserva sin pedido' : null, (m) => C.num(m.cantidad) === 0 ? 'Movimiento con cantidad 0' : null],
    },
    Mkt_Leads: {
      usuario: 'creado_por', obligatorios: ['canal', 'fecha'],
      coherencia: [(l) => !l.telefono && !l.correo ? 'Lead sin teléfono ni correo' : null, (l) => !l.calificacion || l.calificacion === 'sin_revisar' ? 'Lead sin calificar' : null],
    },
  };

  /**
   * Auditoría de la calidad de los datos por persona.
   * @param {object} tablas  { Ordenes_Produccion: [...], Obras: [...], ... }
   * @returns {{ personas: [{usuario, registros, vacios, tardios, incoherentes, ultimaCarga, diasSinCargar, puntaje, hallazgos[]}], atencion: [...] }}
   */
  function auditarDatos(tablas, { hoy, diasCargaTardia = 3, diasInactividad = 7, esperados = [] } = {}) {
    const H = C.aFecha(hoy || new Date());
    const P = {};
    const persona = (u) => (P[u] = P[u] || { usuario: u, registros: 0, vacios: 0, tardios: 0, incoherentes: 0, ultimaCarga: '', hallazgos: [] });
    Object.entries(REGLAS).forEach(([tabla, R]) => {
      (tablas[tabla] || []).forEach((r) => {
        const u = String(r[R.usuario] || '').trim() || 'Sin usuario';
        const p = persona(u);
        p.registros++;
        const id = r.id || r.codigo || '';
        const faltan = R.obligatorios.filter((c) => r[c] === '' || r[c] == null);
        if (faltan.length) { p.vacios++; p.hallazgos.push(`${tabla} ${id}: falta ${faltan.join(', ')}`); }
        (R.coherencia || []).forEach((fn) => {
          const m = fn(r);
          if (m) { p.incoherentes++; p.hallazgos.push(`${tabla} ${id}: ${m}`); }
        });
        const carga = C.aFecha(r[R.fechaCarga || 'registrado_en'] || r.fecha);
        if (R.fechaHecho && r[R.fechaHecho] && r[R.fechaCarga] && C.difDias(r[R.fechaCarga], r[R.fechaHecho]) > diasCargaTardia) {
          p.tardios++; p.hallazgos.push(`${tabla} ${id}: cargado ${C.difDias(r[R.fechaCarga], r[R.fechaHecho])} días después`);
        }
        if (carga && carga > p.ultimaCarga) p.ultimaCarga = carga;
      });
    });
    esperados.forEach((u) => persona(u));
    const personas = Object.values(P).map((p) => {
      const dias = p.ultimaCarga ? C.difDias(H, p.ultimaCarga) : null;
      const malos = p.vacios + p.tardios + p.incoherentes;
      const base = p.registros ? Math.max(0, 100 - Math.round((malos / p.registros) * 100)) : 0;
      const puntaje = dias != null && dias > diasInactividad ? Math.min(base, 60) : p.registros ? base : 0;
      return { ...p, diasSinCargar: dias, puntaje };
    }).sort((a, b) => a.puntaje - b.puntaje);
    return { personas, atencion: personas.filter((p) => p.puntaje < 80 || p.diasSinCargar == null || p.diasSinCargar > diasInactividad) };
  }

  const CHEQUEO_SEGURIDAD = [
    { id: 'deps', area: 'Código', texto: 'Dependencias con vulnerabilidades conocidas (npm audit) y librerías desactualizadas.' },
    { id: 'secretos', area: 'Código', texto: 'Claves, tokens o contraseñas escritas en el código o en ficheros de configuración publicados.' },
    { id: 'errores', area: 'Código', texto: 'Pruebas automáticas en verde y errores nuevos registrados por la app en la semana.' },
    { id: 'malware', area: 'Equipos', texto: 'Antivirus activo y actualizado en los equipos de oficina y planta; descargas sospechosas.' },
    { id: 'drive', area: 'Datos', texto: 'Ficheros del grupo compartidos con «cualquiera con el enlace» o con correos externos.' },
    { id: 'accesos', area: 'Cuentas', texto: 'Personas que ya no trabajan en el grupo y siguen con acceso; cuentas sin verificación en dos pasos.' },
    { id: 'respaldo', area: 'Datos', texto: 'Copia semanal de las hojas de Pedidos, Inventario y Calidad descargada y guardada aparte.' },
  ];

  function informeSemanal({ tablas, hoy, esperados, resultadosSeguridad = {} } = {}) {
    const auditoria = auditarDatos(tablas, { hoy, esperados });
    const seguridad = CHEQUEO_SEGURIDAD.map((c) => ({ ...c, estado: resultadosSeguridad[c.id]?.estado || 'pendiente', nota: resultadosSeguridad[c.id]?.nota || '' }));
    return {
      semana: C.aFecha(hoy || new Date()),
      auditoria,
      seguridad,
      resumen: {
        personasConAtencion: auditoria.atencion.length,
        hallazgosDatos: auditoria.personas.reduce((s, p) => s + p.hallazgos.length, 0),
        riesgosAbiertos: seguridad.filter((s) => s.estado === 'riesgo').length,
        pendientesRevision: seguridad.filter((s) => s.estado === 'pendiente').length,
      },
    };
  }


  // ---- Estaciones de trabajo (unas 10 PC de oficina y planta) ----
  // Cada PC ejecuta una vez por semana un pequeño script (PowerShell) que lee el estado de Windows
  // Defender, actualizaciones, disco, último reinicio, programas instalados nuevos y memorias USB usadas,
  // y lo anota en la pestaña IT_Estaciones. Aquí se evalúa.
  function evaluarEstaciones(reportes, { hoy, esperadas = [], diasSinReporte = 8 } = {}) {
    const H = C.aFecha(hoy || new Date());
    const ultimo = {};
    reportes.forEach((r) => { if (!ultimo[r.equipo] || C.aFecha(r.fecha) > C.aFecha(ultimo[r.equipo].fecha)) ultimo[r.equipo] = r; });
    esperadas.forEach((e) => (ultimo[e] = ultimo[e] || { equipo: e, fecha: '' }));
    return Object.values(ultimo).map((r) => {
      const h = [];
      const dias = r.fecha ? C.difDias(H, r.fecha) : null;
      if (dias == null || dias > diasSinReporte) h.push({ nivel: 'alta', texto: dias == null ? 'Nunca envió reporte' : `Sin reporte hace ${dias} días` });
      if (r.fecha) {
        if (C.norm(r.antivirus) !== 'activo') h.push({ nivel: 'alta', texto: 'Antivirus desactivado' });
        if (C.num(r.firmas_dias) > 7) h.push({ nivel: 'media', texto: `Firmas del antivirus con ${r.firmas_dias} días` });
        if (C.num(r.actualizaciones_pendientes) > 0) h.push({ nivel: 'media', texto: `${r.actualizaciones_pendientes} actualizaciones de Windows pendientes` });
        if (r.disco_libre_pct !== '' && C.num(r.disco_libre_pct) < 10) h.push({ nivel: 'media', texto: `Disco casi lleno (${r.disco_libre_pct} % libre)` });
        (r.software_nuevo_json || []).forEach((sw) => h.push({ nivel: 'media', texto: `Programa nuevo instalado: ${sw}` }));
        (r.usb_json || []).forEach((u) => h.push({ nivel: 'alta', texto: `Memoria USB conectada: ${u}` }));
      }
      const nivel = h.some((x) => x.nivel === 'alta') ? 'riesgo' : h.length ? 'revisar' : 'ok';
      return { ...r, diasSinReporte: dias, hallazgos: h, estado: nivel };
    }).sort((a, b) => ({ riesgo: 0, revisar: 1, ok: 2 }[a.estado] - { riesgo: 0, revisar: 1, ok: 2 }[b.estado]));
  }

  return { evaluarEstaciones, REGLAS, CHEQUEO_SEGURIDAD, auditarDatos, informeSemanal };
});
