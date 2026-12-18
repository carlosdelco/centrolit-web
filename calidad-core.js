'use strict';
// Calidad: incidencias internas (inventario y producto, producción, instalación) y externas
// (reclamaciones post venta). Cada incidencia interna nace de un registro del sistema (pedido, orden de
// producción u obra) y hereda sus datos: cliente, obra, producto, planta, proveedor, cuadrilla.
// Las externas pueden buscar el pedido en el histórico por nombre de cliente o cargarse a mano (no hay
// histórico de años anteriores).
// También arma la evidencia que pide ISO 9001:2015 (no conformidades, acciones correctivas, eficacia,
// satisfacción del cliente, proveedores).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./comun'));
  else root.CalidadCore = factory(root.Comun);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const TIPOS = {
    interna_inventario: { l: 'Interna · Inventario y producto', origen: 'pedido' },
    interna_produccion: { l: 'Interna · Producción', origen: 'op' },
    interna_instalacion: { l: 'Interna · Instalación', origen: 'obra' },
    externa_postventa: { l: 'Externa · Reclamación post venta', origen: 'cliente' },
  };
  const ESTADOS = { abierta: 'Abierta', analisis: 'En análisis de causa', accion: 'Acción correctiva en curso', verificacion: 'Verificando eficacia', cerrada: 'Cerrada' };
  const SEVERIDAD = { baja: 'Baja', media: 'Media', alta: 'Alta' };
  // Causa de la incidencia (además del tipo): permite ver dónde se repiten los errores.
  const CAUSAS = {
    carga_descarga: 'Error humano de carga o descarga',
    corte: 'Error en corte',
    ensamblado: 'Error en ensamblado',
    pintura_color: 'Pintado en color equivocado',
    transporte: 'Incidencia de transporte',
    compra_erronea: 'Orden de compra errónea (se compró otro material)',
    producto_incorrecto: 'Se entregó el producto incorrecto',
    ingenieria: 'Cotización o diseño incorrecto desde ingeniería',
    materia_prima: 'Materia prima defectuosa del proveedor',
    equipo: 'Falla de máquina o molde',
    instalacion: 'Error de instalación en obra',
    otra: 'Otra',
  };

  // Hereda el contexto del registro de origen. `datos` = { pedidos, ops, obras, lineas }.
  function contexto({ tipo, pedido_ref, op_id, obra_id }, datos = {}) {
    const ops = datos.ops || [], obras = datos.obras || [], pedidos = datos.pedidos || [], lineas = datos.lineas || [];
    const op = op_id ? ops.find((o) => o.id === op_id) : null;
    const obra = obra_id ? obras.find((o) => o.id === obra_id) : null;
    const ref = pedido_ref || op?.pedido_ref || obra?.pedido_ref || '';
    const ped = pedidos.find((p) => (p.codigo_pedido || p.origen_oferta) === ref) || null;
    const lineasPed = lineas.filter((l) => l.pedido_ref === ref && ['material', 'lamina'].includes(l.tipo));
    const planta = op ? ({ plasticorp: 'Plasticorp', paneles: 'Paneles', centrolam: 'Centrolam' }[op.linea] || op.linea) : ped ? ({ P: 'Paneles', S: 'Centrolam', V: 'Varios' }[String(ped.codigo_pedido || '').charAt(0)] || ped.planta_sugerida || '') : '';
    return {
      tipo, pedido_ref: ref, op_id: op?.id || '', obra_id: obra?.id || '',
      cliente: ped?.cliente || op?.cliente || obra?.cliente || '',
      obra: obra?.obra || op?.obra || (ped ? [ped.tipo_obra, ped.ciudad_obra].filter(Boolean).join(' · ') : ''),
      producto: op?.producto || lineasPed[0]?.producto || ped?.resumen_material || '',
      planta, cuadrilla: obra?.cuadrilla || '', proveedor: '',
      encontrado: !!(ped || op || obra),
    };
  }

  // Para reclamaciones externas: pedidos del histórico cuyo cliente se parezca al nombre buscado.
  function buscarPedidosPorCliente(nombre, pedidos) {
    const q = C.norm(nombre).replace(/[.,]/g, '').replace(/\b(c ?a|s ?a|srl)\b/g, '').trim();
    if (q.length < 3) return [];
    return pedidos
      .filter((p) => C.norm(p.cliente).replace(/[.,]/g, '').includes(q))
      .sort((a, b) => String(b.fecha_creacion || '').localeCompare(String(a.fecha_creacion || '')));
  }

  function validar(inc) {
    const err = [];
    if (!TIPOS[inc.tipo]) err.push('Elija el tipo de incidencia.');
    if (!String(inc.descripcion || '').trim()) err.push('Describa qué pasó.');
    if (!CAUSAS[inc.causa]) err.push('Elija la causa (corte, transporte, ingeniería…).');
    if (inc.tipo === 'interna_produccion' && !inc.op_id && !inc.pedido_ref) err.push('Indique la orden de producción o el pedido.');
    if (inc.tipo === 'interna_instalacion' && !inc.obra_id && !inc.pedido_ref) err.push('Indique la obra o el pedido.');
    if (inc.tipo === 'externa_postventa' && !inc.cliente) err.push('Indique el cliente.');
    if (inc.estado === 'cerrada' && !String(inc.causa_raiz || '').trim()) err.push('Para cerrar hace falta la causa raíz.');
    if (inc.estado === 'cerrada' && !String(inc.eficacia || '').trim()) err.push('Para cerrar hace falta verificar la eficacia de la acción (ISO 9001, 10.2).');
    return err;
  }

  const diasAbierta = (i, hoy) => C.difDias(i.cerrada_en || hoy, i.fecha);

  /**
   * KPIs de calidad para el tablero de Dirección (Alberto y Violeta).
   */
  function kpis({ incidencias = [], desde, hasta, hoy } = {}) {
    const H = C.aFecha(hoy || new Date());
    const L = incidencias.filter((i) => C.enPeriodo(i.fecha, desde, hasta));
    const internas = L.filter((i) => i.tipo.startsWith('interna'));
    const externas = L.filter((i) => i.tipo === 'externa_postventa');
    const cerradas = L.filter((i) => i.estado === 'cerrada' && i.cerrada_en);
    const vencidas = L.filter((i) => i.estado !== 'cerrada' && i.fecha_compromiso && C.aFecha(i.fecha_compromiso) < H);
    return {
      total: L.length,
      internas: internas.length,
      externas: externas.length,
      abiertas: L.filter((i) => i.estado !== 'cerrada').length,
      vencidas: vencidas.length,
      impactoUsd: C.r2(L.reduce((s, i) => s + C.num(i.impacto_usd), 0)),
      impactoInternasUsd: C.r2(internas.reduce((s, i) => s + C.num(i.impacto_usd), 0)),
      impactoExternasUsd: C.r2(externas.reduce((s, i) => s + C.num(i.impacto_usd), 0)),
      diasMediosCierre: cerradas.length ? C.r2(cerradas.reduce((s, i) => s + diasAbierta(i, H), 0) / cerradas.length) : null,
      porTipo: C.contarPor(L, (i) => TIPOS[i.tipo]?.l || i.tipo),
      porCausa: C.contarPor(L, (i) => CAUSAS[i.causa] || 'Sin causa'),
      impactoPorCausa: C.sumarPor(L, (i) => CAUSAS[i.causa] || 'Sin causa', 'impacto_usd'),
      porEquipo: C.contarPor(L.filter((i) => i.equipo), 'equipo'),
      porProducto: C.contarPor(L, 'producto'),
      porPlanta: C.contarPor(L, 'planta'),
      porProveedor: C.contarPor(L.filter((i) => i.proveedor), 'proveedor'),
      porCuadrilla: C.contarPor(L.filter((i) => i.cuadrilla), 'cuadrilla'),
      impactoPorPlanta: C.sumarPor(L, 'planta', 'impacto_usd'),
      impactoPorProducto: C.sumarPor(L, 'producto', 'impacto_usd'),
      porMes: C.contarPor(L, (i) => C.mes(i.fecha)),
    };
  }

  /**
   * Evidencia para la certificación ISO 9001:2015 a partir de las incidencias.
   * Devuelve, por requisito, cuántos registros hay y qué falta para que sirvan de evidencia.
   */
  function evidenciaIso({ incidencias = [], encuestas = [], desde, hasta } = {}) {
    const L = incidencias.filter((i) => C.enPeriodo(i.fecha, desde, hasta));
    const cerradas = L.filter((i) => i.estado === 'cerrada');
    const sinCausa = cerradas.filter((i) => !String(i.causa_raiz || '').trim());
    const sinEficacia = cerradas.filter((i) => !String(i.eficacia || '').trim());
    const prov = L.filter((i) => i.proveedor);
    const respuestas = encuestas.filter((e) => e.nps !== '' && e.nps != null && C.enPeriodo(e.fecha_respuesta, desde, hasta));
    return [
      { clausula: '8.7', titulo: 'Control de las salidas no conformes', registros: L.filter((i) => i.tipo === 'interna_produccion' || i.tipo === 'interna_inventario').length, falta: [] },
      { clausula: '10.2', titulo: 'No conformidad y acción correctiva', registros: cerradas.length, falta: [...sinCausa.map((i) => `${i.id}: sin causa raíz`), ...sinEficacia.map((i) => `${i.id}: sin verificación de eficacia`)] },
      { clausula: '8.4', titulo: 'Control de proveedores externos', registros: prov.length, falta: [] },
      { clausula: '9.1.2', titulo: 'Satisfacción del cliente', registros: respuestas.length + L.filter((i) => i.tipo === 'externa_postventa').length, falta: respuestas.length ? [] : ['Aún no hay encuestas NPS respondidas en el periodo.'] },
      { clausula: '9.1.3', titulo: 'Análisis y evaluación (indicadores)', registros: L.length ? 1 : 0, falta: L.length ? [] : ['Sin datos de incidencias en el periodo.'] },
    ];
  }

  return { TIPOS, ESTADOS, SEVERIDAD, CAUSAS, contexto, buscarPedidosPorCliente, validar, diasAbierta, kpis, evidenciaIso };
});
