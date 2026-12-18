'use strict';
// Visualizador de cubiertas para casos básicos: edificio sencillo en perspectiva isométrica con 1, 2 o 4
// aguas, pendiente y colores. Calcula solo geometría (áreas, faldón, cumbrera); las cantidades de
// material se definen en la cotización. Es una imagen orientativa, no un plano de construcción.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlanosCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const TIPOS = { galpon: 'Galpón industrial', agro: 'Galpón agropecuario', casa: 'Casa', edificio: 'Edificio', comercial: 'Centro comercial', cancha: 'Cancha techada' };
  const AGUAS = { 1: 'Una agua', 2: 'Dos aguas', 4: 'Cuatro aguas' };
  const COLORES = { galvalume: 'Galvalume (plateado)', blanco: 'Blanco', rojo: 'Rojo teja', verde: 'Verde', azul: 'Azul', arena: 'Arena', antracita: 'Antracita' };
  const HEX = { galvalume: '#B9C0C6', blanco: '#ECEDE9', rojo: '#A8402F', verde: '#2F6E43', azul: '#2C4F82', arena: '#C9B58C', antracita: '#3C4146', crema: '#E9DFC8', gris: '#A9AEB1', ladrillo: '#B0674A' };
  const COLORES_PARED = { blanco: 'Blanco', crema: 'Crema', gris: 'Gris', ladrillo: 'Ladrillo', galvalume: 'Metálico (plateado)', azul: 'Azul', verde: 'Verde' };
  const ESTADOS = { por_revisar: 'Por revisar', en_dibujo: 'En dibujo', listo: 'Listo', enviado: 'Enviado al cliente' };
  const PARAMETROS_INICIALES = { tipo: 'galpon', aguas: 2, largo: 40, ancho: 20, alto: 7, pendiente: 12, colorCubierta: 'galvalume', colorPared: 'blanco', cliente: '' };

  const rad = (g) => (g * Math.PI) / 180;
  const r2 = (x) => Math.round(x * 100) / 100;
  function geometria(p) {
    const L = +p.largo || 0, W = +p.ancho || 0, H = +p.alto || 0, t = rad(Math.min(45, Math.max(1, +p.pendiente || 0))), a = +p.aguas;
    const planta = L * W;
    if (a === 1) return { areaPlanta: r2(planta), areaCubierta: r2(L * (W / Math.cos(t))), faldon: r2(W / Math.cos(t)), cumbrera: 0, alturaCumbrera: r2(H + W * Math.tan(t)) };
    const f = W / 2 / Math.cos(t);
    if (a === 4) return { areaPlanta: r2(planta), areaCubierta: r2(planta / Math.cos(t)), faldon: r2(f), cumbrera: r2(Math.max(0, L - W)), alturaCumbrera: r2(H + (Math.min(L, W) / 2) * Math.tan(t)) };
    return { areaPlanta: r2(planta), areaCubierta: r2(2 * L * f), faldon: r2(f), cumbrera: r2(L), alturaCumbrera: r2(H + (W / 2) * Math.tan(t)) };
  }

  function tono(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /** SVG del edificio. Ejes: x = largo, y = ancho, z = altura. Se ven las caras y = ancho y x = largo. */
  function dibujar(p, { ancho: VW = 620, alto: VH = 400 } = {}) {
    const L = Math.max(3, +p.largo || 3), W = Math.max(3, +p.ancho || 3), H = Math.max(2, +p.alto || 2), a = +p.aguas || 2;
    const t = Math.tan(rad(Math.min(45, Math.max(1, +p.pendiente || 1))));
    const rise = a === 1 ? W * t : (Math.min(a === 4 ? Math.min(L, W) : W, W) / 2) * t;
    const c30 = Math.cos(Math.PI / 6), s30 = 0.5;
    const pr = (x, y, z) => [(x - y) * c30, (x + y) * s30 - z];
    // Encuadre.
    const pts = [[0, 0, 0], [L, 0, 0], [0, W, 0], [L, W, 0], [0, 0, H + rise], [L, W, H + rise], [L, 0, H + rise], [0, W, H + rise]].map((q) => pr(...q));
    const minX = Math.min(...pts.map((q) => q[0])), maxX = Math.max(...pts.map((q) => q[0])), minY = Math.min(...pts.map((q) => q[1])), maxY = Math.max(...pts.map((q) => q[1]));
    const esc_ = Math.min((VW - 60) / (maxX - minX), (VH - 70) / (maxY - minY));
    const ox = (VW - (maxX - minX) * esc_) / 2 - minX * esc_, oy = (VH - 30 - (maxY - minY) * esc_) / 2 - minY * esc_ + 10;
    const P = (x, y, z) => { const [u, v] = pr(x, y, z); return `${(ox + u * esc_).toFixed(1)},${(oy + v * esc_).toFixed(1)}`; };
    const poly = (ps, fill, extra = '') => `<polygon points="${ps.map((q) => P(...q)).join(' ')}" fill="${fill}" stroke="#2b2f33" stroke-width="0.8" stroke-linejoin="round" ${extra}/>`;
    const line = (p1, p2, col = '#00000033', w = 0.7) => `<line x1="${P(...p1).split(',')[0]}" y1="${P(...p1).split(',')[1]}" x2="${P(...p2).split(',')[0]}" y2="${P(...p2).split(',')[1]}" stroke="${col}" stroke-width="${w}"/>`;
    const cub = HEX[p.colorCubierta] || HEX.galvalume, par = HEX[p.colorPared] || HEX.blanco;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" class="mplano-svg" role="img" aria-label="Vista de la cubierta">`;
    s += `<rect width="${VW}" height="${VH}" fill="#F4F6F5"/>`;
    s += poly([[-2, -2, 0], [L + 3, -2, 0], [L + 3, W + 3, 0], [-2, W + 3, 0]], '#DCE3DD', 'stroke="none"');
    const agro = p.tipo === 'agro', zPared = agro ? H * 0.3 : H;
    // Paredes visibles: frente (y = W) y lado (x = L).
    const ladoAlto = a === 1 ? [[L, W, 0], [L, 0, 0], [L, 0, zPared + (agro ? 0 : rise)], [L, W, zPared]] : [[L, W, 0], [L, 0, 0], [L, 0, zPared], [L, W, zPared]];
    s += poly([[0, W, 0], [L, W, 0], [L, W, zPared], [0, W, zPared]], tono(par, -0.04));
    s += poly(ladoAlto, tono(par, -0.2));
    if (agro) { // columnas
      const n = Math.max(2, Math.round(L / 6));
      for (let i = 0; i <= n; i++) s += line([(L * i) / n, W, 0], [(L * i) / n, W, H], '#5d646a', 2);
      for (let i = 0; i <= 2; i++) s += line([L, (W * i) / 2, 0], [L, (W * i) / 2, H + (a === 1 ? (W - (W * i) / 2) * t : 0)], '#5d646a', 2);
    }
    if (a === 2 && !agro) s += poly([[L, 0, H], [L, W, H], [L, W / 2, H + rise]], tono(par, -0.2));
    if (a === 2 && agro) s += poly([[L, 0, H], [L, W, H], [L, W / 2, H + rise]], tono(par, -0.2), 'fill-opacity="0.85"');
    // Detalles de fachada según el tipo.
    const fx = (x0, x1, z0, z1, col) => poly([[x0, W, z0], [x1, W, z0], [x1, W, z1], [x0, W, z1]], col, 'stroke-width="0.5"');
    if (!agro) {
      if (p.tipo === 'galpon' || p.tipo === 'cancha') s += fx(L * 0.4, L * 0.6, 0, Math.min(H * 0.75, 6), '#7d868d');
      if (p.tipo === 'casa') { s += fx(L * 0.45, L * 0.55, 0, Math.min(2.1, H * 0.7), '#6b4a34'); s += fx(L * 0.15, L * 0.3, H * 0.35, H * 0.7, '#9fc3d6'); s += fx(L * 0.7, L * 0.85, H * 0.35, H * 0.7, '#9fc3d6'); }
      if (p.tipo === 'edificio') { const pisos = Math.max(1, Math.floor(H / 3)); const vent = Math.max(2, Math.round(L / 4)); for (let k = 0; k < pisos; k++) for (let i = 0; i < vent; i++) s += fx(L * (i + 0.2) / vent, L * (i + 0.8) / vent, k * 3 + 0.9, k * 3 + 2.3, '#9fc3d6'); }
      if (p.tipo === 'comercial') { s += fx(L * 0.05, L * 0.95, 0.3, Math.min(H * 0.55, 4), '#a9cbe0'); s += fx(L * 0.3, L * 0.7, Math.min(H * 0.62, 4.6), Math.min(H * 0.85, 6), '#1b2a3a'); }
    }
    // Cubierta.
    const nerv = (p0, p1, q0, q1, n) => { let o = ''; for (let i = 1; i < n; i++) { const f = i / n; o += line(p0.map((v, k) => v + (p1[k] - v) * f), q0.map((v, k) => v + (q1[k] - v) * f)); } return o; };
    const nn = Math.min(80, Math.max(6, Math.round(L / 0.9)));
    if (a === 1) {
      const R = [[0, 0, H + rise], [L, 0, H + rise], [L, W, H], [0, W, H]];
      s += poly(R, tono(cub, 0.05)) + nerv(R[0], R[1], R[3], R[2], nn);
    } else if (a === 2) {
      s += poly([[0, 0, H], [L, 0, H], [L, W / 2, H + rise], [0, W / 2, H + rise]], tono(cub, -0.15));
      const F = [[0, W / 2, H + rise], [L, W / 2, H + rise], [L, W, H], [0, W, H]];
      s += poly(F, tono(cub, 0.08)) + nerv(F[0], F[1], F[3], F[2], nn);
      s += line([0, W / 2, H + rise], [L, W / 2, H + rise], '#2b2f33', 1.6);
    } else {
      const h = Math.min(L, W) / 2, x0 = L >= W ? h : L / 2, x1 = L >= W ? L - h : L / 2, y0 = L >= W ? W / 2 : h, y1 = L >= W ? W / 2 : W - h;
      s += poly([[0, 0, H], [L, 0, H], [x1, y0, H + rise], [x0, y0, H + rise]], tono(cub, -0.15));
      s += poly([[0, 0, H], [0, W, H], [x0, y1, H + rise], [x0, y0, H + rise]], tono(cub, -0.1));
      const F = [[x0, y1, H + rise], [x1, y1, H + rise], [L, W, H], [0, W, H]];
      s += poly(F, tono(cub, 0.08)) + nerv(F[0], F[1], F[3], F[2], Math.max(4, Math.round(nn * 0.8)));
      s += poly([[L, 0, H], [L, W, H], [x1, y1, H + rise], [x1, y0, H + rise]], tono(cub, -0.25));
    }
    const g = geometria(p);
    s += `<text x="${VW / 2}" y="${VH - 10}" text-anchor="middle" font-family="Manrope, Arial, sans-serif" font-size="12" fill="#4a5258">${TIPOS[p.tipo] || ''} · ${AGUAS[a]} · ${L} × ${W} m · pendiente ${p.pendiente}° · cubierta ≈ ${Math.round(g.areaCubierta)} m²</text>`;
    return s + '</svg>';
  }

  return { TIPOS, AGUAS, COLORES, COLORES_PARED, ESTADOS, HEX, PARAMETROS_INICIALES, geometria, dibujar };
});
