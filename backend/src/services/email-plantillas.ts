/**
 * Plantillas de correo con la marca de PilotOS.
 *
 * Marca: fondo #05070B, panel #171717, amarillo #FFB703 solo como acento y
 * llamada a la acción (PilotOS_Branding_Final_v4/BRAND_GUIDE.md). El logo tiene
 * el texto en blanco, así que necesita fondo oscuro: toda la cabecera lo es.
 *
 * HTML de correo, no de web: tablas y estilos en línea, porque Gmail y Outlook
 * ignoran casi todo lo demás. Siempre se manda también la versión en texto
 * plano, para clientes que no pintan HTML.
 */

const AMARILLO = '#FFB703';
const NEGRO = '#05070B';
const PANEL = '#171717';
const LINEA = '#2A2A2A';
const GRIS = '#9A9A9A';
const FUENTE = "Montserrat, 'Segoe UI', Arial, sans-serif";

export interface CorreoPlantilla {
    asunto: string;
    /** Versión en texto plano. */
    cuerpo: string;
    html: string;
}

export function urlApp(): string {
    return (process.env.APP_URL || 'https://pilotos.nexostudios.digital').replace(/\/+$/, '');
}

/** Los nombres los escribe el usuario: nunca van al HTML sin escapar. */
export function escaparHtml(texto: string): string {
    return texto
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parrafo(html: string): string {
    return `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#E8E8E8;">${html}</p>`;
}

function boton(texto: string, url: string): string {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;"><tr>
<td bgcolor="${AMARILLO}" style="border-radius:10px;"><a href="${url}" style="display:inline-block;padding:14px 28px;font-family:${FUENTE};font-size:15px;font-weight:700;color:${NEGRO};text-decoration:none;">${texto}</a></td>
</tr></table>`;
}

function pasos(lista: string[]): string {
    const filas = lista.map((p, i) => `<tr>
<td width="36" valign="top" style="padding:0 0 12px;"><div style="width:26px;height:26px;border-radius:13px;background:${AMARILLO};color:${NEGRO};font-family:${FUENTE};font-size:13px;font-weight:700;line-height:26px;text-align:center;">${i + 1}</div></td>
<td valign="top" style="padding:2px 0 12px;font-family:${FUENTE};font-size:15px;line-height:22px;color:#E8E8E8;">${p}</td>
</tr>`).join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 8px;">${filas}</table>`;
}

/** Lista de lo que hace PilotOS: título en blanco y una línea de explicación (2026-12-01). */
function ventajas(lista: { titulo: string; texto: string }[]): string {
    const filas = lista.map((v) => `<tr>
<td width="28" valign="top" style="padding:2px 0 14px;font-family:${FUENTE};font-size:16px;line-height:22px;color:${AMARILLO};">&#10003;</td>
<td valign="top" style="padding:0 0 14px;font-family:${FUENTE};font-size:15px;line-height:22px;color:#E8E8E8;"><strong style="color:#FFFFFF;">${v.titulo}</strong><br>${v.texto}</td>
</tr>`).join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 8px;">${filas}</table>`;
}

function subtitulo(texto: string): string {
    return `<h2 style="margin:8px 0 14px;font-family:${FUENTE};font-size:17px;line-height:24px;color:${AMARILLO};">${texto}</h2>`;
}

function marco(titulo: string, contenido: string, pie: string): string {
    return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${escaparHtml(titulo)}</title></head>
<body style="margin:0;padding:0;background:${NEGRO};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${NEGRO}" style="background:${NEGRO};">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
    <tr><td align="center" bgcolor="${NEGRO}" style="padding:8px 0 24px;">
      <img src="${urlApp()}/branding/pilotos/logo-full.png" width="220" alt="PilotOS · Gestión inteligente para flotas" style="display:block;border:0;width:220px;max-width:100%;height:auto;">
    </td></tr>
    <tr><td bgcolor="${PANEL}" style="background:${PANEL};border:1px solid ${LINEA};border-top:3px solid ${AMARILLO};border-radius:14px;padding:32px 28px;font-family:${FUENTE};">
      <h1 style="margin:0 0 20px;font-family:${FUENTE};font-size:22px;line-height:30px;color:#FFFFFF;">${titulo}</h1>
      ${contenido}
    </td></tr>
    <tr><td align="center" style="padding:20px 8px 0;font-family:${FUENTE};font-size:12px;line-height:18px;color:${GRIS};">
      ${pie}<br>PilotOS by NexOS · Gestión inteligente para flotas
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

/** Código para ACTIVAR la cuenta (fijar la primera contraseña). */
export function plantillaCodigoActivacion(codigo: string, minutos: number): CorreoPlantilla {
    const html = marco(
        'Activa tu cuenta de PilotOS',
        parrafo('Estás activando tu cuenta y eligiendo tu primera contraseña. Escribe este código en la pantalla de PilotOS:')
        + `<div style="margin:0 0 20px;padding:18px 0;background:${NEGRO};border:1px solid ${LINEA};border-radius:12px;text-align:center;font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:${AMARILLO};">${escaparHtml(codigo)}</div>`
        + parrafo(`Caduca en <strong style="color:#FFFFFF;">${minutos} minutos</strong> y solo se puede usar una vez.`)
        + `<p style="margin:0;padding:14px 16px;background:${NEGRO};border-left:3px solid ${AMARILLO};border-radius:6px;font-size:13px;line-height:20px;color:${GRIS};">Si no has sido tú, <strong style="color:#FFFFFF;">no uses este código</strong> y avisa a tu responsable: alguien que conoce tu teléfono está intentando activar tu cuenta.</p>`,
        'Has recibido este correo porque alguien pidió activar una cuenta de PilotOS con tu teléfono.',
    );
    return {
        asunto: 'Tu código para activar tu cuenta de PilotOS',
        cuerpo: [
            'Estás activando tu cuenta de PilotOS y eligiendo tu primera contraseña.',
            '',
            `Tu código es: ${codigo}`,
            '',
            `Caduca en ${minutos} minutos y solo se puede usar una vez.`,
            'Si no has sido tú, NO uses este código y avisa a tu responsable:',
            'alguien que conoce tu teléfono está intentando activar tu cuenta.',
            '',
            '— PilotOS',
        ].join('\n'),
        html,
    };
}

const PASOS_ENTRADA = [
    'Abre PilotOS desde el botón de arriba (o desde tu navegador, en el móvil).',
    'Escribe <strong style="color:#FFFFFF;">tu número de teléfono</strong>.',
    'Si es tu primera vez, te enviaremos <strong style="color:#FFFFFF;">un código a este correo</strong>. Escríbelo y elige tu contraseña.',
];

const PASOS_ENTRADA_TEXTO = [
    '1. Abre PilotOS en tu navegador.',
    '2. Escribe tu número de teléfono.',
    '3. Si es tu primera vez, te enviaremos un código a este correo. Escríbelo y elige tu contraseña.',
];

/**
 * Lo que PilotOS hace por el dueño (2026-12-01, pedido por Alberto: que la
 * bienvenida explique qué puede hacer y lo fácil que es). Mensaje de NexOS:
 * lo hace solo y tú supervisas. Todo lo que dice funciona hoy; no se inventan
 * cifras de ahorro.
 */
const VENTAJAS_PATRON = [
    { titulo: 'El parte del día, en un minuto desde el móvil', texto: 'Haces la foto al ticket del taxímetro y PilotOS lo lee solo.' },
    { titulo: 'Tus números claros, sin hacer cuentas', texto: 'Bruto, combustible, tu reparto, gastos y lo que te queda de beneficio, de un vistazo.' },
    { titulo: 'La ITV y los mantenimientos, vigilados', texto: 'Subes la foto del papel y PilotOS te avisa cuando toca.' },
    { titulo: 'Si tienes asalariado', texto: 'Ves lo que genera y lo que le corresponde, y te avisa si un parte no cuadra.' },
    { titulo: 'También por WhatsApp', texto: 'Mándale a GlorIA la foto de una factura y se apunta sola.' },
];

const PRIMEROS_PASOS_PATRON = [
    'Entra y elige tu contraseña.',
    'Añade tus gastos fijos (autónomo, seguro, gestoría…) en <strong style="color:#FFFFFF;">Gastos</strong>.',
    'Sube la foto de tu ITV en <strong style="color:#FFFFFF;">Mantenimientos</strong>.',
];

const PRIMEROS_PASOS_PATRON_TEXTO = [
    '1. Entra y elige tu contraseña.',
    '2. Añade tus gastos fijos (autónomo, seguro, gestoría…) en Gastos.',
    '3. Sube la foto de tu ITV en Mantenimientos.',
];

const PASOS_PARTE_ASALARIADO = [
    'Al acabar el turno, abre PilotOS en el móvil.',
    'Haz la foto al ticket del taxímetro: PilotOS lo lee solo.',
    'Revisa y envía. Tu responsable lo ve al momento.',
];

/** Bienvenida al propietario al terminar su alta. */
export function plantillaBienvenidaPatron(datos: {
    nombre: string;
    telefono: string;
    asalariados: string[];
}): CorreoPlantilla {
    const url = urlApp();
    const nombre = datos.nombre.trim() || 'propietario';
    const equipo = datos.asalariados.length > 0
        ? parrafo(`Has dado de alta a <strong style="color:#FFFFFF;">${datos.asalariados.map(escaparHtml).join(', ')}</strong>. Cada uno recibirá su propio correo de bienvenida y entrará con su teléfono.`)
        : '';
    const html = marco(
        `Bienvenido a PilotOS, ${escaparHtml(nombre)}`,
        parrafo('Tu cuenta y tu vehículo ya están creados. PilotOS hace el trabajo de papeles y cuentas por ti; tú solo lo supervisas.')
        + boton('Entrar en PilotOS', `${url}/login`)
        + parrafo(`Tu teléfono de acceso es <strong style="color:#FFFFFF;">${escaparHtml(datos.telefono)}</strong>. Así entras:`)
        + pasos(PASOS_ENTRADA)
        + equipo
        + subtitulo('Lo que PilotOS hace por ti')
        + ventajas(VENTAJAS_PATRON)
        + subtitulo('Para empezar, 5 minutos')
        + pasos(PRIMEROS_PASOS_PATRON),
        'Has recibido este correo porque se ha creado una cuenta de PilotOS con este email.',
    );
    return {
        asunto: 'Bienvenido a PilotOS',
        cuerpo: [
            `Bienvenido a PilotOS, ${nombre}.`,
            '',
            'Tu cuenta y tu vehículo ya están creados.',
            `Tu teléfono de acceso es ${datos.telefono}. Así entras en ${url}/login :`,
            ...PASOS_ENTRADA_TEXTO,
            ...(datos.asalariados.length > 0
                ? ['', `Has dado de alta a ${datos.asalariados.join(', ')}. Cada uno recibirá su propio correo de bienvenida.`]
                : []),
            '',
            'LO QUE PILOTOS HACE POR TI',
            ...VENTAJAS_PATRON.map((v) => `- ${v.titulo}. ${v.texto}`),
            '',
            'PARA EMPEZAR, 5 MINUTOS',
            ...PRIMEROS_PASOS_PATRON_TEXTO,
            '',
            '— PilotOS',
        ].join('\n'),
        html,
    };
}

/** Bienvenida a un conductor asalariado cuando su responsable lo da de alta. */
export function plantillaBienvenidaAsalariado(datos: {
    nombre: string;
    telefono: string;
    responsable: string;
}): CorreoPlantilla {
    const url = urlApp();
    const nombre = datos.nombre.trim() || 'conductor';
    const responsable = datos.responsable.trim() || 'Tu responsable';
    const html = marco(
        `Hola ${escaparHtml(nombre)}, ya tienes cuenta en PilotOS`,
        parrafo(`<strong style="color:#FFFFFF;">${escaparHtml(responsable)}</strong> te ha dado de alta como conductor. Con PilotOS registras tus partes diarios desde el móvil, de forma rápida.`)
        + boton('Entrar en PilotOS', `${url}/login`)
        + parrafo(`Tu teléfono de acceso es <strong style="color:#FFFFFF;">${escaparHtml(datos.telefono)}</strong>. Así entras:`)
        + pasos(PASOS_ENTRADA)
        + subtitulo('Así de fácil es tu parte')
        + pasos(PASOS_PARTE_ASALARIADO)
        + `<p style="margin:0;font-size:13px;line-height:20px;color:${GRIS};">Si no esperabas este correo, ignóralo o avisa a ${escaparHtml(responsable)}.</p>`,
        'Has recibido este correo porque te han dado de alta en PilotOS con este email.',
    );
    return {
        asunto: `${responsable} te ha dado de alta en PilotOS`,
        cuerpo: [
            `Hola ${nombre},`,
            '',
            `${responsable} te ha dado de alta como conductor en PilotOS.`,
            `Tu teléfono de acceso es ${datos.telefono}. Así entras en ${url}/login :`,
            ...PASOS_ENTRADA_TEXTO,
            '',
            'ASÍ DE FÁCIL ES TU PARTE',
            ...PASOS_PARTE_ASALARIADO.map((p, i) => `${i + 1}. ${p}`),
            '',
            `Si no esperabas este correo, ignóralo o avisa a ${responsable}.`,
            '',
            '— PilotOS',
        ].join('\n'),
        html,
    };
}

// ─── Recordatorio de primeros pasos (2026-12-01) ─────────────────────────────
// A los 3 días del alta, solo con lo que el dueño todavía no ha hecho. Si ya lo
// ha hecho todo, no se manda nada (ver recordatorioPrimerosPasos.service.ts).

export type PasoPendiente = 'parte' | 'fijos' | 'itv';

const PASOS_PENDIENTES: Record<PasoPendiente, { titulo: string; texto: string; textoPlano: string }> = {
    parte: {
        titulo: 'Haz tu primer parte',
        texto: 'Desde el móvil, al acabar el turno: la foto al ticket del taxímetro y PilotOS lo lee solo.',
        textoPlano: 'Haz tu primer parte: desde el móvil, al acabar el turno, la foto al ticket del taxímetro y PilotOS lo lee solo.',
    },
    fijos: {
        titulo: 'Añade tus gastos fijos',
        texto: 'Autónomo, seguro, gestoría, la cuota del coche… En <strong style="color:#FFFFFF;">Gastos → Fijos</strong>. Sin ellos, tu beneficio sale más alto de lo que es.',
        textoPlano: 'Añade tus gastos fijos (autónomo, seguro, gestoría, la cuota del coche…) en Gastos > Fijos. Sin ellos, tu beneficio sale más alto de lo que es.',
    },
    itv: {
        titulo: 'Sube la foto de tu ITV',
        texto: 'En <strong style="color:#FFFFFF;">Mantenimientos</strong>, pulsa «Subir foto» en la ITV. PilotOS calcula la próxima y te avisa cuando toque.',
        textoPlano: 'Sube la foto de tu ITV: en Mantenimientos, pulsa «Subir foto» en la ITV. PilotOS calcula la próxima y te avisa cuando toque.',
    },
};

export function plantillaRecordatorioPrimerosPasos(datos: { nombre: string; pendientes: PasoPendiente[] }): CorreoPlantilla {
    const url = urlApp();
    const nombre = datos.nombre.trim() || 'propietario';
    const lista = datos.pendientes.map((p) => PASOS_PENDIENTES[p]);
    const cuantos = lista.length === 1 ? 'Te queda una cosa' : `Te quedan ${lista.length} cosas`;
    const html = marco(
        `${escaparHtml(nombre)}, tu PilotOS está casi listo`,
        parrafo(`${cuantos} para que PilotOS trabaje por ti. Son cinco minutos:`)
        + ventajas(lista.map((p) => ({ titulo: p.titulo, texto: p.texto })))
        + boton('Entrar en PilotOS', `${url}/login`)
        + `<p style="margin:0;font-size:13px;line-height:20px;color:${GRIS};">Entras con tu teléfono. Si no recuerdas la contraseña, en la pantalla de entrada pulsa «He olvidado mi contraseña».</p>`,
        'Te escribimos una sola vez, unos días después de darte de alta en PilotOS.',
    );
    return {
        asunto: 'Tu PilotOS está casi listo',
        cuerpo: [
            `Hola ${nombre},`,
            '',
            `${cuantos} para que PilotOS trabaje por ti. Son cinco minutos:`,
            '',
            ...lista.map((p) => `- ${p.textoPlano}`),
            '',
            `Entra en ${url}/login con tu teléfono.`,
            '',
            '— PilotOS',
        ].join('\n'),
        html,
    };
}

// ─── PilotOS Partners (DT-041) ───────────────────────────────────────────────
// Se escribe a la persona que lleva la asociación, de tú, como el resto de
// correos de PilotOS. Una sola cuenta por asociación.

function codigoDestacado(codigo: string): string {
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 20px;"><tr>
<td align="center" style="padding:18px 12px;border:1px dashed ${AMARILLO};border-radius:12px;background:${NEGRO};">
<div style="font-family:${FUENTE};font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${GRIS};">Código de la asociación</div>
<div style="margin-top:6px;font-family:${FUENTE};font-size:26px;font-weight:700;letter-spacing:2px;color:${AMARILLO};">${escaparHtml(codigo)}</div>
</td></tr></table>`;
}

/** Bienvenida a una asociación recién dada de alta como partner, con el enlace para crear su acceso. */
export function plantillaInvitacionPartner(datos: {
    nombre: string;
    codigo: string;
    enlaceAcceso: string;
    diasValidez: number;
}): CorreoPlantilla {
    const url = urlApp();
    const enlaceSocios = `${url}/onboarding?ref=${encodeURIComponent(datos.codigo)}`;
    const nombre = datos.nombre.trim();
    const html = marco(
        `${escaparHtml(nombre)} ya es partner de PilotOS`,
        parrafo('Tu asociación ya está dada de alta en <strong style="color:#FFFFFF;">PilotOS Partners</strong>. Desde hoy, cada socio que empiece a usar PilotOS con el código de la asociación queda vinculado a ella, y la asociación cobra una comisión por cada mes que ese socio paga.')
        + codigoDestacado(datos.codigo)
        + parrafo('Compártelo con tus socios. Lo más cómodo es mandarles este enlace, que ya lleva el código puesto:')
        + parrafo(`<a href="${enlaceSocios}" style="color:${AMARILLO};word-break:break-all;">${escaparHtml(enlaceSocios)}</a>`)
        + parrafo('Usar el código no cambia lo que paga el socio.')
        + `<div style="height:1px;background:${LINEA};margin:8px 0 24px;"></div>`
        + parrafo('<strong style="color:#FFFFFF;">El panel de la asociación</strong><br>La asociación tiene un panel propio dentro de PilotOS para seguirlo de cerca: socios dados de alta, cuántos pagan cada mes, el tramo de comisión en el que está y sus liquidaciones.')
        + parrafo('Para entrar, crea primero el usuario y la contraseña de la asociación:')
        + boton('Crear usuario y contraseña', datos.enlaceAcceso)
        + pasos([
            'Pulsa el botón y elige un usuario y una contraseña.',
            `Después entrarás siempre desde <a href="${url}/partners" style="color:${AMARILLO};">${escaparHtml(url.replace(/^https?:\/\//, ''))}/partners</a>.`,
            'Es una sola cuenta para toda la asociación: compártela con quien lleve las cuentas.',
        ])
        + parrafo(`<span style="color:${GRIS};font-size:13px;">El enlace para crear el acceso caduca en ${datos.diasValidez} días. Si caduca, pide uno nuevo en la página de entrada con «He olvidado mi contraseña».</span>`),
        `Has recibido este correo porque NexOS ha dado de alta a ${escaparHtml(nombre)} como partner de PilotOS.`,
    );
    return {
        asunto: `${nombre} ya es partner de PilotOS`,
        cuerpo: [
            `${nombre} ya es partner de PilotOS.`,
            '',
            'Tu asociación ya está dada de alta en PilotOS Partners. Cada socio que empiece a usar PilotOS con el código de la asociación queda vinculado a ella, y la asociación cobra una comisión por cada mes que ese socio paga.',
            '',
            `Código de la asociación: ${datos.codigo}`,
            '',
            'Compártelo con tus socios. Lo más cómodo es mandarles este enlace, que ya lleva el código puesto:',
            enlaceSocios,
            'Usar el código no cambia lo que paga el socio.',
            '',
            'EL PANEL DE LA ASOCIACIÓN',
            'La asociación tiene un panel propio dentro de PilotOS: socios dados de alta, cuántos pagan cada mes, el tramo de comisión y sus liquidaciones.',
            '',
            'Crea el usuario y la contraseña de la asociación aquí:',
            datos.enlaceAcceso,
            '',
            `Después entrarás siempre desde ${url}/partners`,
            'Es una sola cuenta para toda la asociación: compártela con quien lleve las cuentas.',
            `El enlace caduca en ${datos.diasValidez} días. Si caduca, pide uno nuevo con «He olvidado mi contraseña».`,
            '',
            '— PilotOS',
        ].join('\n'),
        html,
    };
}

/** Enlace para poner una contraseña nueva a la cuenta de una asociación. */
export function plantillaRecuperacionPartner(datos: {
    nombre: string;
    usuario: string;
    enlace: string;
    minutos: number;
}): CorreoPlantilla {
    const nombre = datos.nombre.trim();
    const html = marco(
        'Nueva contraseña de PilotOS Partners',
        parrafo(`Se ha pedido una contraseña nueva para la cuenta de <strong style="color:#FFFFFF;">${escaparHtml(nombre)}</strong>. El usuario de la asociación es <strong style="color:#FFFFFF;">${escaparHtml(datos.usuario)}</strong>.`)
        + boton('Poner contraseña nueva', datos.enlace)
        + parrafo(`<span style="color:${GRIS};font-size:13px;">El enlace caduca en ${datos.minutos} minutos y solo sirve una vez. Al cambiarla se cierra la sesión en todos los dispositivos.</span>`)
        + parrafo(`<span style="color:${GRIS};font-size:13px;">Si nadie de la asociación lo ha pedido, ignora este correo: la contraseña no cambia.</span>`),
        'Has recibido este correo porque alguien ha pedido cambiar la contraseña de esta cuenta de PilotOS Partners.',
    );
    return {
        asunto: 'Nueva contraseña de PilotOS Partners',
        cuerpo: [
            `Se ha pedido una contraseña nueva para la cuenta de ${nombre}.`,
            `Usuario de la asociación: ${datos.usuario}`,
            '',
            'Pon la contraseña nueva aquí:',
            datos.enlace,
            '',
            `El enlace caduca en ${datos.minutos} minutos y solo sirve una vez.`,
            'Si nadie de la asociación lo ha pedido, ignora este correo: la contraseña no cambia.',
            '',
            '— PilotOS',
        ].join('\n'),
        html,
    };
}
