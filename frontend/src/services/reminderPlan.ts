import type { Card, Service } from '../types';
import { addDays, addMonths, dayInMonth, localDay, localMonth } from '../utils/dates';

// Decide que recordatorios programar. Sin dependencias de React Native para poder probarlo solo.

export interface ReminderSettings {
  enabled: boolean;
  // Claves de los servicios y tarjetas silenciados: "service:12", "card:3"
  muted: string[];
}

export interface PlannedReminder {
  day: string;
  title: string;
  body: string;
  url: string;
}

interface Due {
  name: string;
  day: string;
  url: string;
  // Falso cuando no se sabe si ya se pago: no se avisa de que vencio
  tracksPayment: boolean;
}

export const REMINDER_HOUR = 9;
const DAYS_BEFORE = 3;
const HORIZON_DAYS = 60;

const serviceDues = (service: Service, until: string): Due[] => {
  const days = service.pendingPeriods.map((period) => period.dueDate);
  if (service.next?.dueDate && service.payDay !== null) {
    let { period } = service.next;
    while (dayInMonth(period, service.payDay) <= until) {
      days.push(dayInMonth(period, service.payDay));
      period = addMonths(period, Math.max(1, service.frequencyMonths));
    }
  }
  return days
    .filter((day): day is string => day !== null)
    .map((day) => ({
      name: service.name,
      day,
      url: `/(tabs)/servicios?pay=${service.id}`,
      tracksPayment: true,
    }));
};

const cardDues = (card: Card, today: string): Due[] => {
  if (card.type !== 'credito' || !card.payDay) return [];
  const due = (day: string, tracksPayment: boolean): Due => ({
    name: `Tarjeta ${card.alias || card.banco}`,
    day,
    url: `/(tabs)/cards/${card.id}`,
    tracksPayment,
  });
  const { statement } = card;
  if (statement) {
    const dues = [];
    if (statement.due > 0) dues.push(due(statement.payDate, true));
    if (statement.accruing > 0) dues.push(due(statement.nextPayDate, true));
    return dues;
  }
  // Sin la deuda inicial no se sabe cuanto se debe: solo se recuerda el dia de pago
  const month = localMonth(new Date(`${today}T12:00:00`));
  return [0, 1, 2].map((i) => due(dayInMonth(addMonths(month, i), card.payDay!), false));
};

export const planReminders = (
  services: Service[],
  cards: Card[],
  settings: ReminderSettings,
  now: Date = new Date()
): PlannedReminder[] => {
  if (!settings.enabled) return [];
  const today = localDay(now);
  const until = addDays(today, HORIZON_DAYS);
  const first = now.getHours() < REMINDER_HOUR ? today : addDays(today, 1);

  const dues = [
    ...services
      .filter((service) => !settings.muted.includes(`service:${service.id}`))
      .flatMap((service) => serviceDues(service, until)),
    ...cards
      .filter((card) => !settings.muted.includes(`card:${card.id}`))
      .flatMap((card) => cardDues(card, today)),
  ];

  // Un solo aviso por dia, aunque venzan varios pagos
  const byDay = new Map<string, { when: string; due: Due }[]>();
  const add = (day: string, when: string, due: Due) => {
    if (day < first || day > until) return;
    byDay.set(day, [...(byDay.get(day) ?? []), { when, due }]);
  };
  for (const due of dues) {
    add(addDays(due.day, -DAYS_BEFORE), `Vence en ${DAYS_BEFORE} días`, due);
    add(due.day, 'Vence hoy', due);
    if (due.tracksPayment) add(addDays(due.day, 1), 'Venció ayer', due);
  }

  // Sin montos: el aviso se ve con el telefono bloqueado
  return [...byDay]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, entries]) => {
      if (entries.length === 1) {
        const [{ when, due }] = entries;
        return { day, title: due.name, body: when, url: due.url };
      }
      const lines = [...new Set(entries.map((entry) => entry.when))].map(
        (when) =>
          `${when}: ${entries.filter((e) => e.when === when).map((e) => e.due.name).join(', ')}`
      );
      const onlyCards = entries.every((entry) => entry.due.url.includes('/cards/'));
      return {
        day,
        title: `${entries.length} pagos por revisar`,
        body: lines.join('. '),
        url: onlyCards ? '/(tabs)/cards' : '/(tabs)/servicios',
      };
    });
};
