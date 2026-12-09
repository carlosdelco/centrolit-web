'use strict';
// Utilidades compartidas por los núcleos de los módulos nuevos (inventario, producción, instalación,
// calidad, mantenimiento, post venta, marketing, IT). Funciones puras, sin DOM ni red.
// Mismo patrón UMD que bom-engine.js / partes-core.js: require() en Node/tests, global en navegador.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Comun = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const n = (v) => {
    const x = typeof v === 'string' ? parseFloat(v.replace(/\./g, '').replace(',', '.')) : parseFloat(v);
    return Number.isFinite(x) ? x : 0;
  };
  // Acepta números "8.750,00" y "1.500" (estilo venezolano) y "8750.00". Un solo punto seguido de
  // 1, 2 o más de 3 decimales se toma como decimal (lo que entrega Sheets con UNFORMATTED_VALUE).
  const num = (v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    const s = String(v ?? '').trim();
    if (!s) return 0;
    if (s.includes(',')) return n(s);
    if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) return n(s); // "1.500" = mil quinientos
    const x = parseFloat(s);
    return Number.isFinite(x) ? x : 0;
  };
  const r2 = (x) => Math.round(x * 100) / 100;
  const norm = (s) =>
    String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

  // Fechas como 'AAAA-MM-DD' (sin hora): evita los desfases de zona horaria al sumar días.
  const DIA = 86400000;
  const aFecha = (d) => {
    if (!d) return '';
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    if (typeof d === 'number') return new Date(Date.UTC(1899, 11, 30) + d * DIA).toISOString().slice(0, 10); // serial de Sheets/Excel
    const x = new Date(d);
    return isNaN(x) ? '' : x.toISOString().slice(0, 10);
  };
  const ms = (f) => Date.parse(aFecha(f) + 'T00:00:00Z');
  const sumarDias = (f, k) => new Date(ms(f) + k * DIA).toISOString().slice(0, 10);
  const difDias = (a, b) => Math.round((ms(a) - ms(b)) / DIA); // a - b
  const diaSemana = (f) => new Date(ms(f)).getUTCDay(); // 0 domingo … 6 sábado
  const mes = (f) => aFecha(f).slice(0, 7);
  const anio = (f) => aFecha(f).slice(0, 4);

  const enPeriodo = (f, desde, hasta) => {
    const x = aFecha(f);
    if (!x) return false;
    return (!desde || x >= aFecha(desde)) && (!hasta || x <= aFecha(hasta));
  };

  function contarPor(lista, clave) {
    const out = {};
    lista.forEach((x) => {
      const k = (typeof clave === 'function' ? clave(x) : x[clave]) || 'Sin dato';
      out[k] = (out[k] || 0) + 1;
    });
    return out;
  }
  function sumarPor(lista, clave, valor) {
    const out = {};
    lista.forEach((x) => {
      const k = (typeof clave === 'function' ? clave(x) : x[clave]) || 'Sin dato';
      out[k] = r2((out[k] || 0) + num(typeof valor === 'function' ? valor(x) : x[valor]));
    });
    return out;
  }
  const pct = (a, b) => (b > 0 ? r2((a / b) * 100) : null);

  // Id corto y legible: prefijo + año + correlativo (ej. OP-2026-0007), a partir de los ya existentes.
  function siguienteId(prefijo, existentes, fecha) {
    const y = anio(fecha || new Date());
    const re = new RegExp(`^${prefijo}-${y}-(\\d+)$`);
    const max = existentes.reduce((m, id) => {
      const k = re.exec(String(id || ''));
      return k ? Math.max(m, parseInt(k[1], 10)) : m;
    }, 0);
    return `${prefijo}-${y}-${String(max + 1).padStart(4, '0')}`;
  }

  // Filas de Sheets <-> objetos. Las columnas *_json se guardan como texto JSON.
  function aFila(obj, columnas) {
    return columnas.map((c) => {
      const v = obj[c];
      if (c.endsWith('_json')) return v == null || v === '' ? '' : typeof v === 'string' ? v : JSON.stringify(v);
      if (typeof v === 'boolean') return v ? 'Sí' : 'No';
      return v ?? '';
    });
  }
  function deFila(fila, columnas) {
    const o = {};
    columnas.forEach((c, i) => {
      let v = fila[i] ?? '';
      if (c.endsWith('_json')) {
        try { v = v ? JSON.parse(v) : null; } catch { v = null; }
      }
      o[c] = v;
    });
    return o;
  }

  return { n, num, r2, norm, aFecha, sumarDias, difDias, diaSemana, mes, anio, enPeriodo, contarPor, sumarPor, pct, siguienteId, aFila, deFila, DIA };
});
