import type { Context } from "hono";

// Las fechas de calendario viajan como "YYYY-MM-DD" y los meses como "YYYY-MM": se comparan como
// texto y no dependen de la zona horaria de la Lambda (UTC).

export const DEFAULT_TIMEZONE = "America/Mexico_City";

const validZones = new Map<string, boolean>();

export function isValidTimezone(zone: string): boolean {
  let valid = validZones.get(zone);
  if (valid === undefined) {
    // Solo nombres IANA: PostgreSQL interpreta los desfases como "+05:00" con el signo invertido
    valid = /^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(zone);
    if (valid) {
      try {
        new Intl.DateTimeFormat("en-CA", { timeZone: zone });
      } catch {
        valid = false;
      }
    }
    if (validZones.size < 1000) validZones.set(zone, valid);
  }
  return valid;
}

// Zona horaria del telefono, que la app envia en cada peticion
export function requestTimezone(c: Context<any>): string {
  const zone = c.req.header("X-Timezone")?.trim();
  return zone && isValidTimezone(zone) ? zone : DEFAULT_TIMEZONE;
}

export function localDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export const isMonth = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export const monthOf = (date: string): string => date.substring(0, 7);

function monthIndex(month: string): number {
  return Number(month.substring(0, 4)) * 12 + Number(month.substring(5, 7)) - 1;
}

export function addMonths(month: string, count: number): string {
  const index = monthIndex(month) + count;
  const year = Math.floor(index / 12);
  return `${String(year).padStart(4, "0")}-${String(index - year * 12 + 1).padStart(2, "0")}`;
}

export const monthsBetween = (from: string, to: string): number => monthIndex(to) - monthIndex(from);

// Dia `day` de ese mes, o el ultimo si no existe (31 en febrero)
export function dayInMonth(month: string, day: number): string {
  const lastDay = new Date(
    Date.UTC(Number(month.substring(0, 4)), Number(month.substring(5, 7)), 0)
  ).getUTCDate();
  return `${month}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}
