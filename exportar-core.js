'use strict';
// Exportar a Excel (.xlsx real, sin librerías) y preparar la versión imprimible para PDF.
// Toda exportación pasa antes por AccesoCore.autorizarExportacion (contraseña + marca + registro).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExportarCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const enc = (t) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(t) : Uint8Array.from(Buffer.from(t, 'utf8')));
  const xml = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let TABLA_CRC;
  function crc32(b) {
    if (!TABLA_CRC) { TABLA_CRC = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLA_CRC[n] = c >>> 0; } }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  // ZIP sin compresión (método "store"): suficiente para un .xlsx y abre en Excel, Google Sheets y LibreOffice.
  function zip(archivos) {
    const partes = [], central = []; let off = 0;
    const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff], u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    archivos.forEach(({ nombre, datos }) => {
      const n = enc(nombre), d = typeof datos === 'string' ? enc(datos) : datos, crc = crc32(d);
      const cab = [...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0)];
      partes.push(Uint8Array.from(cab), n, d);
      central.push(Uint8Array.from([...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), n);
      off += cab.length + n.length + d.length;
    });
    const tamCentral = central.reduce((s, x) => s + x.length, 0);
    const fin = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(archivos.length), ...u16(archivos.length), ...u32(tamCentral), ...u32(off), ...u16(0)]);
    const todo = [...partes, ...central, fin], out = new Uint8Array(todo.reduce((s, x) => s + x.length, 0));
    let p = 0; todo.forEach((x) => { out.set(x, p); p += x.length; });
    return out;
  }
  const col = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

  /**
   * @param hojas [{ nombre, filas: (string|number|null)[][], negritas?: number[] (índices de fila) }]
   * @returns Uint8Array con el .xlsx
   */
  function xlsx(hojas) {
    const sheets = hojas.map((h, k) => {
      const neg = new Set(h.negritas || []);
      const filas = h.filas.map((f, r) => `<row r="${r + 1}">${(f || []).map((v, c) => {
        if (v == null || v === '') return '';
        const ref = col(c) + (r + 1), s = neg.has(r) ? ' s="1"' : '';
        return typeof v === 'number' && isFinite(v) ? `<c r="${ref}"${s}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }).join('')}</row>`).join('');
      const anchos = (h.anchos || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
      return { nombre: `xl/worksheets/sheet${k + 1}.xml`, datos: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${anchos ? `<cols>${anchos}</cols>` : ''}<sheetData>${filas}</sheetData></worksheet>` };
    });
    return zip([
      { nombre: '[Content_Types].xml', datos: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, k) => `<Override PartName="/xl/worksheets/sheet${k + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { nombre: '_rels/.rels', datos: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { nombre: 'xl/workbook.xml', datos: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, k) => `<sheet name="${xml(String(h.nombre).slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))}" sheetId="${k + 1}" r:id="rId${k + 1}"/>`).join('')}</sheets></workbook>` },
      { nombre: 'xl/_rels/workbook.xml.rels', datos: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, k) => `<Relationship Id="rId${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${k + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nombre: 'xl/styles.xml', datos: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' },
      ...sheets,
    ]);
  }

  // Valuación en filas para Excel. calc = InstalacionCore.calcularValuacion(...)
  function filasValuacion(val, calc, { obra = {}, marca = '' } = {}) {
    const f = [[marca], [], [`Valuación N.º ${val.numero || 1} · ${obra.obra || ''}`], [`Pedido ${val.pedido_ref || ''} · Cliente ${obra.cliente || ''} · Fecha ${val.fecha || ''}`], []];
    const cab = f.length;
    f.push(['Sección', 'Descripción', 'Cant. presupuestada', 'Cant. acumulada', 'Precio unitario US$', 'Total presupuestado US$', 'Esta valuación US$', 'Acumulado US$', 'Nota']);
    calc.filas.forEach((p) => f.push([p.seccion || '', p.descripcion, Number(p.presupuestada) || 0, p.cantidadAcumulada, Number(p.precio) || 0, p.totalPresupuestado, p.totalEstaValuacion, p.totalAcumulado, p.exceso ? 'Adicional: supera lo presupuestado. ' + (p.detalle || '') : p.detalle || '']));
    f.push([]);
    const tot = f.length;
    [['Total presupuestado', calc.totalPresupuestado], ['Total ejecutado (acumulado)', calc.totalEjecutado], ['Esta valuación', calc.totalEstaValuacion], ['Anticipos', calc.totalAnticipos], ['Por cancelar', calc.porCancelar]].forEach(([l, v]) => f.push(['', l, '', '', '', '', '', v]));
    return { nombre: `Valuación ${val.numero || 1}`, filas: f, negritas: [2, cab, f.length - 1], anchos: [24, 44, 12, 12, 12, 16, 16, 16, 40], _tot: tot };
  }

  // ---- PDF de etiquetas (A4, 3 × 7) sin librerías: el QR va en vectores, nítido en cualquier impresora ----
  // etiquetas: [{ matriz: boolean[][] (QrCore.generar), lineas: string[] }]
  function pdfEtiquetas(etiquetas, { titulo = 'Etiquetas', pie = '' } = {}) {
    const W = 595.28, H = 841.89, M = 24, COLS = 3, FILAS = 7, cw = (W - 2 * M) / COLS, ch = (H - 2 * M - 14) / FILAS, qr = 82;
    const txt = (t) => '(' + Array.from(String(t)).map((c) => { const k = c.charCodeAt(0); if (c === '(' || c === ')' || c === '\\') return '\\' + c; if (k < 32) return ' '; if (k < 127) return c; return k < 256 ? '\\' + k.toString(8).padStart(3, '0') : '?'; }).join('') + ')';
    const partir = (t, n) => { const out = []; let l = ''; String(t).split(/\s+/).forEach((w) => { if ((l + ' ' + w).trim().length > n) { if (l) out.push(l); l = w; } else l = (l + ' ' + w).trim(); }); if (l) out.push(l); return out; };
    const paginas = [];
    for (let i = 0; i < etiquetas.length; i += COLS * FILAS) paginas.push(etiquetas.slice(i, i + COLS * FILAS));
    if (!paginas.length) paginas.push([]);
    const contenidos = paginas.map((pag, np) => {
      let c = `BT /F1 7 Tf ${M} ${H - M + 6} Td ${txt(`${titulo} · hoja ${np + 1} de ${paginas.length}${pie ? ' · ' + pie : ''}`)} Tj ET\n0.6 G 0.5 w [3 3] 0 d\n`;
      pag.forEach((e, k) => {
        const x = M + (k % COLS) * cw, y = H - M - 14 - (Math.floor(k / COLS) + 1) * ch;
        c += `${x.toFixed(2)} ${y.toFixed(2)} ${cw.toFixed(2)} ${ch.toFixed(2)} re S\n`;
        const n = e.matriz.length, t = n + 8, mod = qr / t, qx = x + 6, qy = y + (ch - qr) / 2;
        c += '0 g\n';
        e.matriz.forEach((fila, r) => fila.forEach((on, col) => { if (on) c += `${(qx + (col + 4) * mod).toFixed(2)} ${(qy + qr - (r + 5) * mod).toFixed(2)} ${mod.toFixed(3)} ${mod.toFixed(3)} re\n`; }));
        c += 'f\n';
        let ty = y + ch - 18; const tx = qx + qr + 4;
        (e.lineas || []).forEach((l, i) => partir(l, i === 0 ? 20 : 24).forEach((p) => { if (ty > y + 6) { c += `BT /F${i === 0 ? 2 : 1} ${i === 0 ? 8 : 7} Tf ${tx.toFixed(2)} ${ty.toFixed(2)} Td ${txt(p)} Tj ET\n`; ty -= i === 0 ? 10 : 9; } }));
      });
      return c;
    });
    const objs = [];
    const add = (o) => { objs.push(o); return objs.length; };
    const cat = add(''), pages = add(''), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = contenidos.map((c) => { const cs = add(`<< /Length ${c.length} >>\nstream\n${c}endstream`); return add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cs} 0 R >>`); });
    objs[cat - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
    objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const b = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 0xff;
    return b;
  }

  // ---- Leer un .xlsx (primera hoja) sin librerías: descomprime con el navegador (o zlib en Node) ----
  async function inflar(bytes) {
    if (typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const w = ds.writable.getWriter(); w.write(bytes); w.close();
      return new Uint8Array(await new Response(ds.readable).arrayBuffer());
    }
    return new Uint8Array(require('zlib').inflateRawSync(bytes));
  }
  async function archivosZip(buf) {
    const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), out = {};
    let fin = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    if (fin < 0) throw new Error('El archivo no es un Excel (.xlsx) válido.');
    let p = dv.getUint32(fin + 16, true);
    const n = dv.getUint16(fin + 10, true);
    const dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true), ln = dv.getUint16(p + 28, true), le = dv.getUint16(p + 30, true), lc = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const nombre = dec.decode(b.subarray(p + 46, p + 46 + ln));
      const ini = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      const datos = b.subarray(ini, ini + tam);
      out[nombre] = metodo === 0 ? datos : metodo === 8 ? datos : null;
      out[nombre] && (out[nombre].metodo = metodo);
      p += 46 + ln + le + lc;
    }
    const leer = async (nombre) => { const d = out[nombre]; if (!d) return null; return new TextDecoder().decode(d.metodo === 8 ? await inflar(d) : d); };
    return { nombres: Object.keys(out), leer };
  }
  const desXml = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
  const colNum = (ref) => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  /** @returns {Promise<(string|number)[][]>} filas de la primera hoja */
  async function leerXlsx(buf) {
    const z = await archivosZip(buf);
    const ss = [];
    const sst = await z.leer('xl/sharedStrings.xml');
    if (sst) (sst.match(/<si>[\s\S]*?<\/si>/g) || []).forEach((si) => ss.push(desXml((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map((t) => t.replace(/<[^>]+>/g, '')).join(''))));
    const hoja = z.nombres.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
    const xml = await z.leer(hoja);
    if (!xml) throw new Error('El Excel no tiene hojas.');
    const filas = [];
    (xml.match(/<row[^>]*>[\s\S]*?<\/row>|<row[^>]*\/>/g) || []).forEach((row) => {
      const r = +((row.match(/<row[^>]*\br="(\d+)"/) || [])[1] || filas.length + 1) - 1;
      const f = [];
      (row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || []).forEach((c) => {
        const ref = (c.match(/\br="([A-Z]+\d+)"/) || [])[1];
        const t = (c.match(/\bt="(\w+)"/) || [])[1];
        const v = (c.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        const is = (c.match(/<is>([\s\S]*?)<\/is>/) || [])[1];
        let val = '';
        if (t === 's') val = ss[+v] ?? '';
        else if (t === 'inlineStr') val = desXml((is || '').replace(/<[^>]+>/g, ''));
        else if (t === 'str' || t === 'e') val = desXml(v || '');
        else if (t === 'b') val = v === '1';
        else if (v != null) val = Number(v);
        f[ref ? colNum(ref) : f.length] = val;
      });
      filas[r] = Array.from(f, (x) => (x === undefined ? '' : x));
    });
    return Array.from(filas, (x) => x || []);
  }

  return { xlsx, zip, crc32, filasValuacion, pdfEtiquetas, leerXlsx };
});
