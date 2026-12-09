// Extrae el texto de un PDF generado con pdfkit (fuentes estándar) para verificar su contenido
// en las pruebas, sin agregar dependencias de lectura de PDF.
const { inflateSync } = require('node:zlib');

const cp1252 = new TextDecoder('windows-1252');

/** Texto de cada flujo de contenido que tiene texto: en pdfkit, uno por página. */
function pdfPages(buffer) {
  const raw = buffer.toString('latin1');
  const pages = [];
  const streams = /stream\r?\n/g;
  let match;
  while ((match = streams.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    streams.lastIndex = end + 'endstream'.length;
    const header = raw.slice(raw.lastIndexOf('<<', match.index), match.index);
    let content = buffer.subarray(start, end);
    if (/\/Subtype\s*\/Image/.test(header)) continue;
    if (/\/FlateDecode/.test(header)) {
      try {
        content = inflateSync(content);
      } catch {
        continue;
      }
    }
    const lines = [];
    for (const op of content.toString('latin1').matchAll(/\[(.*?)\]\s*TJ/g)) {
      const text = [...op[1].matchAll(/<([0-9a-f]*)>/g)]
        .map(([, hex]) => cp1252.decode(Buffer.from(hex, 'hex')))
        .join('');
      lines.push(text);
    }
    if (lines.length) pages.push(lines.join('\n'));
  }
  return pages;
}

function pdfText(buffer) {
  return pdfPages(buffer).join('\n');
}

module.exports = { pdfPages, pdfText };
