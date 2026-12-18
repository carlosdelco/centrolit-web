'use strict';
// Generador de códigos QR sin librerías ni internet (modo bytes, corrección de errores M, versiones 1 a 10:
// hasta 213 caracteres). Sirve para imprimir etiquetas de inventario en cualquier impresora.
// Basado en el estándar ISO/IEC 18004; mismo algoritmo que el generador de referencia de Nayuki.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QrCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const ECC_POR_BLOQUE = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  const BLOQUES = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

  const bit = (x, i) => ((x >>> i) & 1) !== 0;
  function modulosBrutos(v) {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  const capacidadDatos = (v) => Math.floor(modulosBrutos(v) / 8) - ECC_POR_BLOQUE[v] * BLOQUES[v];
  function posAlineacion(v) {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2, paso = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6];
    for (let p = v * 4 + 10; r.length < n; p -= paso) r.splice(1, 0, p);
    return r;
  }
  function mul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; }
    return z & 0xff;
  }
  function divisor(grado) {
    const r = new Array(grado).fill(0); r[grado - 1] = 1; let raiz = 1;
    for (let i = 0; i < grado; i++) {
      for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], raiz); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      raiz = mul(raiz, 2);
    }
    return r;
  }
  function resto(datos, div) {
    const r = div.map(() => 0);
    for (const b of datos) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
    return r;
  }
  function utf8(t) { return typeof TextEncoder !== 'undefined' ? Array.from(new TextEncoder().encode(t)) : Array.from(Buffer.from(t, 'utf8')); }

  /** @returns {boolean[][]} matriz [fila][columna], true = módulo negro */
  function generar(texto) {
    const bytes = utf8(String(texto));
    let v = 1;
    for (; v <= 10; v++) if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= capacidadDatos(v) * 8) break;
    if (v > 10) throw new Error('Texto demasiado largo para la etiqueta (máx. ~200 caracteres).');
    const cap = capacidadDatos(v) * 8, bits = [];
    const poner = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    poner(4, 4); poner(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => poner(b, 8));
    poner(0, Math.min(4, cap - bits.length));
    poner(0, (8 - (bits.length % 8)) % 8);
    for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) poner(p, 8);
    const datos = [];
    for (let i = 0; i < bits.length; i += 8) datos.push(parseInt(bits.slice(i, i + 8).join(''), 2));

    // Bloques con corrección de errores, intercalados.
    const nb = BLOQUES[v], ecc = ECC_POR_BLOQUE[v], brutos = Math.floor(modulosBrutos(v) / 8);
    const cortos = nb - (brutos % nb), largoCorto = Math.floor(brutos / nb), div = divisor(ecc), bloques = [];
    for (let i = 0, k = 0; i < nb; i++) {
      const d = datos.slice(k, k + largoCorto - ecc + (i < cortos ? 0 : 1)); k += d.length;
      const e = resto(d, div); if (i < cortos) d.push(0); bloques.push(d.concat(e));
    }
    const cw = [];
    for (let i = 0; i < bloques[0].length; i++) bloques.forEach((b, j) => { if (i !== largoCorto - ecc || j >= cortos) cw.push(b[i]); });

    const n = v * 4 + 17;
    const M = Array.from({ length: n }, () => new Array(n).fill(false));
    const F = Array.from({ length: n }, () => new Array(n).fill(false));
    const fijo = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
    for (let i = 0; i < n; i++) { fijo(6, i, i % 2 === 0); fijo(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < n && y >= 0 && y < n) fijo(x, y, dist !== 2 && dist !== 4);
      }
    });
    const al = posAlineacion(v), u = al.length - 1;
    al.forEach((a, i) => al.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === u) || (i === u && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) fijo(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const formato = (mask) => {
      const d = (0 << 3) | mask; let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) fijo(8, i, bit(b, i));
      fijo(8, 7, bit(b, 6)); fijo(8, 8, bit(b, 7)); fijo(7, 8, bit(b, 8));
      for (let i = 9; i < 15; i++) fijo(14 - i, 8, bit(b, i));
      for (let i = 0; i < 8; i++) fijo(n - 1 - i, 8, bit(b, i));
      for (let i = 8; i < 15; i++) fijo(8, n - 15 + i, bit(b, i));
      fijo(8, n - 8, true);
    };
    formato(0);
    if (v >= 7) {
      let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), c = Math.floor(i / 3); fijo(a, c, bit(b, i)); fijo(c, a, bit(b, i)); }
    }
    // Datos en zigzag.
    let i = 0;
    for (let der = n - 1; der >= 1; der -= 2) {
      if (der === 6) der = 5;
      for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
        const x = der - j, arriba = ((der + 1) & 2) === 0, y = arriba ? n - 1 - vert : vert;
        if (!F[y][x] && i < cw.length * 8) { M[y][x] = bit(cw[i >>> 3], 7 - (i & 7)); i++; }
      }
    }
    const MASCARAS = [
      (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3),
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
    ];
    const aplicar = (m) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!F[y][x] && MASCARAS[m](x, y) === 0) M[y][x] = !M[y][x]; };
    const penal = () => {
      let p = 0, negros = 0;
      for (let a = 0; a < n; a++) {
        for (const fila of [true, false]) {
          let run = 1;
          for (let b = 1; b < n; b++) {
            const c = fila ? M[a][b] : M[b][a], ant = fila ? M[a][b - 1] : M[b - 1][a];
            if (c === ant) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1;
          }
        }
      }
      for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
      M.forEach((f) => f.forEach((c) => { if (c) negros++; }));
      return p + Math.floor(Math.abs(negros * 20 - n * n * 10) / (n * n)) * 10;
    };
    let mejor = 0, minimo = Infinity;
    for (let m = 0; m < 8; m++) { aplicar(m); formato(m); const s = penal(); if (s < minimo) { minimo = s; mejor = m; } aplicar(m); }
    aplicar(mejor); formato(mejor);
    return M;
  }

  /** SVG listo para imprimir, con margen blanco de 4 módulos. */
  function svg(texto, { tam = 160 } = {}) {
    const M = generar(texto), n = M.length, t = n + 8;
    let d = '';
    M.forEach((f, y) => f.forEach((c, x) => { if (c) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${tam}" height="${tam}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  // Contenido de la etiqueta: corto y sin datos sensibles. CTL|<código>|<bulto>
  const contenidoEtiqueta = (codigo, bulto) => `CTL|${codigo}|${bulto}`;
  function leerEtiqueta(t) {
    const p = String(t || '').trim().split('|');
    return p[0] === 'CTL' && p.length >= 3 ? { codigo: p[1], bulto: p[2] } : null;
  }

  return { generar, svg, contenidoEtiqueta, leerEtiqueta };
});
