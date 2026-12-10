// Lee los operadores de texto que genera PDFKit sin agregar un lector de PDF a las pruebas.
const { inflateSync } = require('node:zlib');

const cp1252 = new TextDecoder('windows-1252');
const utf16 = new TextDecoder('utf-16be');

function readObjects(buffer) {
  const raw = buffer.toString('latin1');
  const objects = new Map();
  for (const object of raw.matchAll(
    /^(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj\b/gm,
  )) {
    const [, id, body] = object;
    const stream = /\r?\nstream\r?\n/.exec(body);
    if (!stream) {
      objects.set(id, { body });
      continue;
    }
    const header = body.slice(0, stream.index);
    if (/\/Subtype\s*\/Image/.test(header)) continue;
    const start =
      object.index +
      object[0].indexOf('\n') +
      1 +
      stream.index +
      stream[0].length;
    const end = buffer.indexOf('endstream', start);
    const data = buffer.subarray(start, end);
    const decoded = /\/FlateDecode/.test(header) ? inflateSync(data) : data;
    objects.set(id, { stream: decoded.toString('latin1') });
  }
  return objects;
}

function readGlyphs(cmap) {
  const glyphs = new Map();
  for (const [, first, , chars] of cmap.matchAll(
    /<([\da-f]+)> <([\da-f]+)> \[(.+)\]/gi,
  )) {
    const firstId = Number.parseInt(first, 16);
    for (const [index, [, hex]] of [
      ...chars.matchAll(/<([\da-f ]*)>/gi),
    ].entries()) {
      glyphs.set(
        firstId + index,
        utf16.decode(Buffer.from(hex.replaceAll(' ', ''), 'hex')),
      );
    }
  }
  return glyphs;
}

/** PDFKit escribe los textos de cada página en un flujo de contenido. */
function pdfPages(buffer) {
  const objects = readObjects(buffer);
  const fonts = new Map();
  for (const { body } of objects.values()) {
    for (const [, font, id] of (body ?? '').matchAll(/\/(F\d+) (\d+) 0 R/g)) {
      const fontObject = objects.get(id)?.body ?? '';
      const cmapId = /\/ToUnicode (\d+) 0 R/.exec(fontObject)?.[1];
      const cmap = objects.get(cmapId)?.stream;
      if (cmap) fonts.set(font, readGlyphs(cmap));
    }
  }

  const pages = [];
  for (const { stream } of objects.values()) {
    if (!stream) continue;
    const lines = [];
    let glyphs;
    for (const [, font, fragments] of stream.matchAll(
      /\/(F\d+) [\d.]+ Tf|\[(.*?)\]\s*TJ/g,
    )) {
      if (font) {
        glyphs = fonts.get(font);
        continue;
      }
      const text = [...fragments.matchAll(/<([\da-f]*)>/gi)]
        .map(([, hex]) =>
          glyphs
            ? (hex.match(/.{4}/g) ?? [])
                .map((code) => glyphs.get(Number.parseInt(code, 16)))
                .join('')
            : cp1252.decode(Buffer.from(hex, 'hex')),
        )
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
