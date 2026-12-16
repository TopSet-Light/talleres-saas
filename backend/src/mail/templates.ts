/** Nombre del producto en asuntos y plantillas (igual al que muestra la interfaz). */
export const PRODUCT_NAME = 'Tsgarage';

export interface EmailContent {
  /** Título visible dentro del correo. */
  title: string;
  /** Saludo, por ejemplo «Hola Ana:». */
  greeting: string;
  /** Párrafos previos al botón. Texto plano: se escapa al armar el HTML. */
  intro: string[];
  action: { label: string; url: string };
  /** Aclaraciones posteriores al botón (vencimiento, qué hacer si no fue un pedido propio). */
  notes: string[];
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const paragraph = (text: string) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:22px;color:#0f172a">${escapeHtml(text)}</p>`;

const note = (text: string) =>
  `<p style="margin:0 0 12px;font-size:13px;line-height:19px;color:#475569">${escapeHtml(text)}</p>`;

/**
 * Arma la versión en texto y la HTML del mismo mensaje. Los datos del taller o de las personas
 * se escapan siempre; el enlace se muestra también como texto por si el cliente de correo
 * bloquea el botón. Estilos en línea: muchos clientes de correo ignoran las hojas de estilo.
 */
export function renderEmail(content: EmailContent) {
  const text = [
    content.greeting,
    '',
    ...content.intro.flatMap((line) => [line, '']),
    `${content.action.label}: ${content.action.url}`,
    '',
    ...content.notes,
    '',
    `— ${PRODUCT_NAME}`,
  ].join('\n');

  const url = escapeHtml(content.action.url);
  const html = `<!DOCTYPE html>
<html lang="es-AR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(content.title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px">
<tr><td style="padding:20px 28px;border-bottom:1px solid #e2e8f0">
<span style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:8px;background:#1d4ed8;color:#ffffff;font-weight:700;text-align:center">T</span>
<span style="margin-left:8px;font-size:16px;font-weight:700;color:#0f172a;vertical-align:middle">${PRODUCT_NAME}</span>
</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 20px;font-size:20px;line-height:28px;color:#0f172a">${escapeHtml(content.title)}</h1>
${paragraph(content.greeting)}
${content.intro.map(paragraph).join('\n')}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:8px;background:#1d4ed8">
<a href="${url}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${escapeHtml(content.action.label)}</a>
</td></tr></table>
${content.notes.map(note).join('\n')}
<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#64748b">Si el botón no funciona, copiá este enlace en el navegador:<br><a href="${url}" style="color:#1d4ed8;word-break:break-all">${url}</a></p>
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e2e8f0;font-size:12px;line-height:18px;color:#64748b">
Este es un correo automático de ${PRODUCT_NAME}. No respondas a este mensaje.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return { text, html };
}
