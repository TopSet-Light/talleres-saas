// Extrae el texto de un PDF generado con pdfkit (fuentes estándar) para verificar su contenido
// en las pruebas, sin agregar dependencias de lectura de PDF.
const { inflateSync } = require('node:zlib');

const cp1252 = new TextDecoder('windows-1252');

function pdfText(buffer) {
  const raw = buffer.toString('latin1');
  const lines = [];
  const streams = /stream\r?\n/g;
  let match;
  while ((match = streams.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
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
    for (const op of content.toString('latin1').matchAll(/\[(.*?)\]\s*TJ/g)) {
      const text = [...op[1].matchAll(/<([0-9a-f]*)>/g)]
        .map(([, hex]) => cp1252.decode(Buffer.from(hex, 'hex')))
        .join('');
      lines.push(text);
    }
    streams.lastIndex = end + 'endstream'.length;
  }
  return lines.join('\n');
}

module.exports = { pdfText };
