/**
 * Longueur et coût d'un SMS, calculés comme les opérateurs : un message en
 * alphabet GSM 03.38 tient en 160 caractères (153 par SMS quand il en faut
 * plusieurs) ; un seul caractère hors de cet alphabet fait passer tout le
 * message en Unicode, 70 caractères (67 par SMS concaténé).
 */

/** Alphabet GSM de base : chaque caractère compte pour un. */
const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
/** Extension GSM : ces caractères existent mais comptent pour deux. */
const GSM_EXTENDED = "^{}\\[~]|€\f";
const BASIC = new Set(GSM_BASIC);
const EXTENDED = new Set(GSM_EXTENDED);

export type SmsEncoding = "gsm" | "unicode";
export interface SmsLength {
  encoding: SmsEncoding;
  /** Unités facturées : caractères GSM (l'extension compte double) ou unités UTF-16. */
  units: number;
  segments: number;
  /** Capacité d'un SMS pour ce message : 160/153 en GSM, 70/67 en Unicode. */
  perSegment: number;
  /** Ce qu'il reste avant de passer au SMS suivant. */
  remaining: number;
  /** Caractères qui imposent l'Unicode, sans doublon, dans l'ordre d'apparition. */
  unicodeChars: string[];
}

export function smsLength(text: string): SmsLength {
  const unicodeChars: string[] = [];
  let gsmUnits = 0;
  for (const char of text) {
    if (BASIC.has(char)) gsmUnits += 1;
    else if (EXTENDED.has(char)) gsmUnits += 2;
    else if (!unicodeChars.includes(char)) unicodeChars.push(char);
  }
  const encoding: SmsEncoding = unicodeChars.length ? "unicode" : "gsm";
  // En Unicode, un émoji hors du plan de base occupe deux unités UTF-16.
  const units = encoding === "gsm" ? gsmUnits : text.length;
  const single = encoding === "gsm" ? 160 : 70;
  const multi = encoding === "gsm" ? 153 : 67;
  const segments = units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi);
  const perSegment = segments > 1 ? multi : single;
  const remaining = segments === 0 ? single : segments * perSegment - units;
  return { encoding, units, segments, perSegment, remaining, unicodeChars };
}

/**
 * Équivalents GSM des caractères courants en français : l'apostrophe
 * typographique, les guillemets, les voyelles à accent circonflexe…
 * Les accents é, è, à, ù et É existent en GSM et sont gardés.
 */
const REPLACEMENTS: Record<string, string> = {
  "’": "'",
  "‘": "'",
  "“": '"',
  "”": '"',
  "«": '"',
  "»": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  " ": " ",
  " ": " ",
  â: "a",
  ê: "e",
  ë: "e",
  î: "i",
  ï: "i",
  ô: "o",
  û: "u",
  ç: "c",
  œ: "oe",
  Œ: "OE",
  À: "A",
  Â: "A",
  È: "E",
  Ê: "E",
  Î: "I",
  Ô: "O",
  Û: "U",
  Ù: "U",
};

/** Ce qu'un remplacement automatique changerait, et ce qui resterait en Unicode. */
export function gsmReplacement(text: string) {
  // « Partez » s'écrit avec des espaces intérieures : "Partez" n'en garde pas.
  const quoted = text.replace(/«[\s  ]*/g, '"').replace(/[\s  ]*»/g, '"');
  let replaced = "";
  for (const char of quoted) replaced += REPLACEMENTS[char] ?? char;
  return { text: replaced, changed: replaced !== text, remaining: smsLength(replaced).unicodeChars };
}

/* --------------------------------------------------- champs personnalisés */

export interface SmsPlaceholder {
  /** Clé écrite entre accolades dans le message : {prenom}. */
  key: string;
  label: string;
  /** Valeur d'exemple pour l'aperçu. */
  example: string;
  /** Longueur maximale retenue par le serveur, au-delà de laquelle il tronque. */
  maxLength: number;
}

const TOKEN = /\{([a-z_]+)\}/gi;

/** Les clés écrites entre accolades, dans l'ordre et sans doublon. */
export function placeholdersIn(text: string) {
  return [...new Set([...text.matchAll(TOKEN)].map((match) => match[1].toLowerCase()))];
}

/** Clés inconnues du serveur : elles partiraient telles quelles, accolades comprises. */
export function unknownPlaceholders(text: string, known: SmsPlaceholder[]) {
  const keys = new Set(known.map((item) => item.key));
  return placeholdersIn(text).filter((key) => !keys.has(key));
}

/** Remplace les champs par des valeurs ; un champ inconnu reste visible. */
export function renderSms(text: string, values: Record<string, string>) {
  return text.replace(TOKEN, (raw, key: string) => values[key.toLowerCase()] ?? raw);
}

/**
 * Longueur la plus défavorable : chaque champ remplacé par une valeur de sa
 * longueur maximale. Le coût réel dépend des prénoms et ne peut que baisser.
 */
export function worstCaseLength(text: string, placeholders: SmsPlaceholder[], suffix = "") {
  const longest = Object.fromEntries(placeholders.map((item) => [item.key, "a".repeat(item.maxLength)]));
  return smsLength(withOptOut(renderSms(text, longest), suffix));
}

/** Le message tel qu'il part : texte, puis la mention de désinscription ajoutée par le serveur. */
export function withOptOut(text: string, suffix: string) {
  return suffix ? `${text.trimEnd()}${suffix}` : text;
}
