// Lectura de notificaciones bancarias. Sin dependencias de React Native para poder probarla sola.
//
// Un movimiento solo se registra si el texto dice que la operacion YA ocurrio. Traer un monto no
// basta: las promociones tambien lo traen. Lo dudoso no se registra ni se pierde: pasa a la lista
// de avisos por revisar.

export interface NotificationData {
  title?: string;
  text: string;
  bigText?: string;
  app?: string;
  time?: number | string;
}

export type MovementType = 'gasto' | 'ingreso' | 'pago_tarjeta';

export type NotificationStatus = 'ready' | 'missing_amount' | 'promotion' | 'doubtful';

export interface ParsedNotification {
  status: NotificationStatus;
  // Lo que dice el texto, haya o no un monto
  evidence: Evidence['status'];
  statusText: string;
  amount: number | null;
  type: MovementType;
  cardLast4: string | null;
  bankName: string;
  origin: string;
  merchant: string | null;
  // Concepto con el que se guarda: el comercio o un texto corto
  note: string;
  originalText: string;
  isTransfer: boolean;
  isRefund: boolean;
}

export type Bank = 'Google Pay' | 'Lulo Bank' | 'Nequi' | 'BBVA';

const PACKAGES: Record<string, Bank> = {
  'com.google.android.apps.walletnfcrel': 'Google Pay',
  'com.google.android.apps.nfc.payment': 'Google Pay',
  'co.com.lulobank.production': 'Lulo Bank',
  'com.nequi.mobileapp': 'Nequi',
  'com.bancomer.mbanking': 'BBVA',
};

const ORIGINS: Record<Bank, string> = {
  'Google Pay': 'automático_google_pay',
  'Lulo Bank': 'automático_lulobank',
  Nequi: 'automático_nequi',
  BBVA: 'automático_bbva',
};

// Solo cuenta la app que envia el aviso. Mirar tambien el titulo dejaba pasar correos y anuncios
// de otras apps que nombran al banco.
export const bankOf = (data: Pick<NotificationData, 'app'>): Bank | null =>
  PACKAGES[(data.app || '').trim().toLowerCase()] ?? null;

export const bankFromOrigin = (origin: string): Bank | null =>
  (Object.keys(ORIGINS) as Bank[]).find((bank) => ORIGINS[bank] === origin) ?? null;

const AMOUNT = String.raw`(?:mx\s*\$|cop\s*\$?|mxn\s*\$?|\$)\s*[\d.,]*\d`;

export const parseSmartAmount = (rawText: string): number | null => {
  const match = rawText?.match(/(?:\$|COP\s*|MXN\s*)\s*([\d.,]+)/i);
  if (!match) return null;
  const raw = match[1].replace(/[.,]+$/, '');
  if (!raw) return null;

  const lastDot = raw.lastIndexOf('.');
  const lastComma = raw.lastIndexOf(',');
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // El ultimo separador es el decimal: 1.500,50 o 1,500.50
    normalized =
      lastComma > lastDot ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '');
  } else {
    const separator = lastDot >= 0 ? '.' : ',';
    const parts = raw.split(separator);
    // Varios separadores, o tres cifras tras el unico, son miles: 1.000.000 o 10.000
    const thousands = parts.length > 2 || (parts.length === 2 && parts[1].length === 3);
    normalized = thousands ? parts.join('') : parts.join('.');
  }

  const amount = parseFloat(normalized);
  return amount > 0 ? Number(amount.toFixed(2)) : null;
};

export const extractCardLast4 = (text: string): string | null => {
  const patterns = [
    /(?:[•·*]{1,4}|x{2,4})\s*(\d{4})\b/i,
    /\b(?:termina(?:ci[oó]n|da)?(?:\s+en)?|tarjeta(?:\s+de\s+(?:cr[eé]dito|d[eé]bito))?|tc|tdc|cta|cuenta)\s+(?:terminada\s+en\s+|no\.?\s+|num\.?\s+)?[*•·x]*\s*(\d{4})\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return match[1];
  }
  return null;
};

const any = (...sources: string[]) => new RegExp(sources.join('|'), 'i');

// Dicen que la operacion ya ocurrio
const DONE_OUT = any(
  String.raw`\b(?:tienes|tuviste|se\s+(?:realiz[oó]|registr[oó]|hizo|aplic[oó]))\s+una?\s+(?:nuev[oa]\s+)?(?:cargo|compra|retiro|pago|transferencia)\b`,
  String.raw`\bse\s+(?:te\s+)?carg[oó](?![a-záéíóú])`,
  String.raw`\b(?:realizaste|hiciste|pagaste|compraste|enviaste|transferiste|retiraste|sacaste)\b`,
  String.raw`\b(?:compra|cargo|pago|retiro|env[ií]o|transferencia)\b[^.!?]{0,60}\b(?:aprobad[oa]|realizad[oa]|exitos[oa]|enviad[oa])\b`
);
const DONE_IN = any(
  String.raw`\brecibiste\b`,
  String.raw`\bte\s+(?:enviaron|transfirieron|depositaron|abonaron|devolvieron|reembolsaron|envi[oó]|transfiri[oó]|deposit[oó]|lleg[oó])(?![a-záéíóú])`,
  String.raw`\b(?:tienes|tuviste|se\s+(?:realiz[oó]|registr[oó]|hizo|aplic[oó]))\s+una?\s+(?:nuev[oa]\s+)?(?:abono|dep[oó]sito|reembolso|devoluci[oó]n)`,
  String.raw`\b(?:transferencia|dep[oó]sito|abono|n[oó]mina|pago)\b[^.!?]{0,40}\b(?:recibid[oa]|acreditad[oa])\b`
);
// Una operacion con su monto, sin decir que se completo
const NAMED_OUT = any(
  String.raw`\b(?:compra|cargo|pago|retiro|transferencia|env[ií]o(?:\s+de\s+plata)?)\s+(?:de|por)\s+${AMOUNT}`
);
const NAMED_IN = any(
  String.raw`\b(?:abono|dep[oó]sito|reembolso|devoluci[oó]n)\s+(?:de|por)\s+${AMOUNT}`
);
const NOTICE_START =
  /(?:^|·\s*)(?:cargo|pago|retiro|transferencia|env[ií]o|abono|dep[oó]sito|reembolso|devoluci[oó]n)\b/i;
// Google Wallet: "MX$85.00 with Nu Mastercard Gold ••6102"
const WALLET_PURCHASE = new RegExp(String.raw`${AMOUNT}\s+(?:with|con)\s+.{2,60}?[•·*]{2,4}\s*\d{4}`, 'i');

const CARD_PAYMENT = any(
  String.raw`\b(?:pago|abono|pagaste|abonaste)\s+(?:a|de|en|para)?\s*(?:tu|la|su)?\s*(?:tarjeta\s+de\s+cr[eé]dito|tdc)\b`
);

// La operacion no se completo o aun no ocurre
const NOT_DONE = any(
  String.raw`\brechaz`,
  String.raw`\bdeclin`,
  String.raw`\bno\s+(?:se\s+)?(?:pudo|pudimos|realiz|complet|proces|autoriz|fue)`,
  String.raw`\bcancelad`,
  String.raw`\bprogramad`,
  String.raw`\bpendiente`,
  String.raw`\bpr[oó]xim`,
  String.raw`\bvence`,
  String.raw`\bfecha\s+l[ií]mite`,
  String.raw`\bpago\s+m[ií]nimo`,
  String.raw`\bc[oó]digo\b`,
  String.raw`\brecuerda\b`
);

const PROMOTION = any(
  String.raw`\best[aá]s\s+a\s+tiempo`,
  String.raw`\bestren`,
  String.raw`\baprovech`,
  String.raw`\bpromoci`,
  String.raw`\bdescuento`,
  String.raw`\boferta`,
  String.raw`\bgana(?:r|s)?\b`,
  String.raw`\bsorteo`,
  String.raw`\bparticipa`,
  String.raw`\bsolicit`,
  String.raw`\bcontrat`,
  String.raw`\bpre\s?-?(?:aprobad|autorizad)`,
  String.raw`\baumento`,
  String.raw`\baument[ae]`,
  String.raw`\bl[ií]nea\s+de\s+cr[eé]dito`,
  String.raw`\bpr[eé]stamo`,
  String.raw`\bcr[eé]dito\s+(?:personal|disponible|de\s+n[oó]mina)`,
  String.raw`\bhasta\s+(?:por\s+)?${AMOUNT}`,
  String.raw`\bbeneficio`,
  String.raw`\bcup[oó]n`,
  String.raw`\binvit`,
  String.raw`\bconoce\b`,
  String.raw`\bobt[eé]n`,
  String.raw`\bpuedes\b`,
  String.raw`\bte\s+prestamos`,
  String.raw`\bmeses\s+sin\s+intereses`,
  String.raw`\bconfirma\s+antes`,
  String.raw`\brecibe\b`
);

export type Evidence = { status: 'ready' | 'promotion' | 'doubtful'; direction: 'gasto' | 'ingreso' };

const REFUND = /\b(?:devoluci|reembols|devuelt|devolvieron)/i;

// Decide si el texto describe una operacion realizada
export const classifyText = (text: string): Evidence => {
  const position = (pattern: RegExp) => {
    const index = text.search(pattern);
    return index < 0 ? Infinity : index;
  };
  const doneOut = position(DONE_OUT);
  const doneIn = position(DONE_IN);
  const wallet = position(WALLET_PURCHASE);
  const namedOut = Math.min(position(NAMED_OUT), position(CARD_PAYMENT));
  const namedIn = position(NAMED_IN);

  const done = Math.min(doneOut, doneIn, wallet) < Infinity;
  const named = Math.min(namedOut, namedIn) < Infinity;
  // Manda la primera operacion que se nombra; "transferencia recibida" es un ingreso aunque
  // "transferencia de $" tambien encaje como gasto
  const income = done
    ? doneIn <= Math.min(doneOut, wallet)
    : named && namedIn < namedOut;
  const direction = income || REFUND.test(text) ? 'ingreso' : 'gasto';

  const promotion = PROMOTION.test(text);
  if (NOT_DONE.test(text)) return { status: promotion && !done ? 'promotion' : 'doubtful', direction };
  // Con los digitos de la cuenta es un aviso de esa cuenta, aunque al final anuncie algo
  if (done && (!promotion || extractCardLast4(text))) return { status: 'ready', direction };
  // "Pago por $500" es un aviso; "Compra por $500 y..." o "haz una transferencia de $500" puede ser
  // una invitacion. Sin decir que se completo, hace falta la cuenta o que el aviso empiece asi
  const isNotice = extractCardLast4(text) !== null || NOTICE_START.test(text);
  if (named && isNotice && !promotion) return { status: 'ready', direction };
  return { status: promotion ? 'promotion' : 'doubtful', direction };
};

const NOT_A_NAME =
  /^(?:tu|tus|su|sus|la|el|los|las|un|una|mi|cuenta|tarjeta|plata|dinero|l[ií]nea|meses|nuestr|cr[eé]dito|d[eé]bito|google|bbva|nequi|lulo)\b/i;

const cleanName = (value: string | undefined): string | null => {
  const name = value?.trim().replace(/[\s.,;:]+$/, '');
  return name && name.length >= 2 && !NOT_A_NAME.test(name) ? name : null;
};

const extractMerchant = (bank: Bank | null, title: string, text: string, isTransfer: boolean) => {
  if (bank === 'Google Pay') {
    // Google Wallet pone el comercio en el titulo
    return /google|wallet|\bpay\b|pago|payment|compra/i.test(title) ? null : cleanName(title);
  }
  if (isTransfer) {
    const person = text.match(
      /\b(?:de|a|por)\s+((?:[A-ZÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ.\-]*)(?:\s+[A-ZÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ.\-]*){0,5})/
    );
    return cleanName(person?.[1]);
  }
  const place = text.match(
    /\ben\s+([^\n,;$]{2,40}?)(?=\s+(?:por|con|el|a\s+las|desde|de\s+\$)(?:\s|$)|[.,;$\n](?:\s|$)|\s*\$|$)/i
  );
  return cleanName(place?.[1]);
};

export const parseNotification = (
  data: NotificationData,
  bank: Bank | null = bankOf(data)
): ParsedNotification => {
  const title = (data.title || '').trim();
  const shortText = (data.text || '').trim();
  const bigText = (data.bigText || '').trim();
  const text = bigText.length > shortText.length ? bigText : shortText;
  const originalText = [title, text].filter(Boolean).join(' · ');

  const amount = parseSmartAmount(text) ?? parseSmartAmount(title);
  const cardLast4 = extractCardLast4(text) ?? extractCardLast4(title);
  const { status: evidence, direction } = classifyText(originalText);

  const isRefund = REFUND.test(originalText);
  const isCardPayment =
    !isRefund && CARD_PAYMENT.test(originalText) && !/\bcompra|\bcon\s+tu\s+tarjeta/i.test(originalText);
  const isTransfer =
    !isRefund &&
    !isCardPayment &&
    /\btransfer|\bspei\b|\benviaste\b|\bte\s+envi|\brecibiste\b|\benv[ií]o\b/i.test(originalText);
  const type: MovementType = isCardPayment ? 'pago_tarjeta' : direction;

  const merchant = isCardPayment ? null : extractMerchant(bank, title, text, isTransfer);
  const kind = isCardPayment
    ? 'Pago de tarjeta'
    : isRefund
    ? 'Devolución'
    : isTransfer
    ? 'Transferencia'
    : type === 'ingreso'
    ? 'Abono'
    : bank === 'Google Pay'
    ? 'Compra'
    : 'Cargo';
  const bankName = bank ?? 'General';
  const note =
    merchant ?? [kind, bank, cardLast4 && `••${cardLast4}`].filter(Boolean).join(' ');

  const status: NotificationStatus = amount ? evidence : 'missing_amount';
  const statusText = {
    ready: 'Operación realizada',
    missing_amount: 'Sin monto',
    promotion: 'Parece una promoción',
    doubtful: 'No confirma que la operación se haya realizado',
  }[status];

  return {
    status,
    evidence,
    statusText,
    amount,
    type,
    cardLast4,
    bankName,
    origin: bank ? ORIGINS[bank] : 'automático',
    merchant,
    note,
    originalText,
    isTransfer,
    isRefund,
  };
};
