import { addDays, format, parseISO } from 'date-fns';

const escapeText = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
const compact = (date: string) => date.replaceAll('-', '');

/** Evento de dia inteiro, da ida à volta, sem dizer para onde. */
export function buildCalendarFile(event: {
  uid: string;
  start: string;
  end: string;
  title: string;
  description: string;
}): Blob {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const lines = [
    ...['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bordo//Destino Lacrado//PT', 'BEGIN:VEVENT'],
    `UID:${event.uid}@bordo`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(event.start)}`,
    // No formato do calendário, o fim é o dia seguinte ao último
    `DTEND;VALUE=DATE:${format(addDays(parseISO(event.end), 1), 'yyyyMMdd')}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    ...['END:VEVENT', 'END:VCALENDAR', ''],
  ];
  return new Blob([lines.join('\r\n')], { type: 'text/calendar' });
}
