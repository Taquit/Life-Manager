// Dias "AAAA-MM-DD" y meses "AAAA-MM" en la hora del telefono. toISOString daria el dia en UTC,
// que por la noche ya es el siguiente.

export const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const pad = (value: number) => String(value).padStart(2, '0');

export const localDay = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const localMonth = (date: Date = new Date()): string => localDay(date).substring(0, 7);

// Mediodia: sumar o restar dias no cruza un cambio de horario
export const dayToDate = (day: string): Date => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, 12);
};

export const addDays = (day: string, count: number): string => {
  const date = dayToDate(day);
  date.setDate(date.getDate() + count);
  return localDay(date);
};

export const addMonths = (month: string, count: number): string => {
  const [year, m] = month.split('-').map(Number);
  const total = year * 12 + (m - 1) + count;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
};

export const daysInMonth = (month: string): number => {
  const [year, m] = month.split('-').map(Number);
  return new Date(year, m, 0).getDate();
};

// El dia 31 en un mes mas corto es su ultimo dia
export const dayInMonth = (month: string, day: number): string =>
  `${month}-${pad(Math.min(day, daysInMonth(month)))}`;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const monthLabel = (month: string): string => {
  const [year, m] = month.split('-').map(Number);
  return `${capitalize(MONTH_NAMES[m - 1])} ${year}`;
};

// "15 de diciembre", con el año solo si no es el actual
export const dayLabel = (day: string, today: string = localDay()): string => {
  const [year, month, date] = day.split('-');
  const label = `${Number(date)} de ${MONTH_NAMES[Number(month) - 1]}`;
  return year === today.substring(0, 4) ? label : `${label} de ${year}`;
};

export const relativeDayLabel = (day: string, today: string = localDay()): string => {
  if (day === today) return 'Hoy';
  if (day === addDays(today, -1)) return 'Ayer';
  if (day === addDays(today, 1)) return 'Mañana';
  return dayLabel(day, today);
};
