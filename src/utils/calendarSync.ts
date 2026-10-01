import moment from 'moment-jalaali';
import { toEnglishDigits } from './format';

export interface CalendarEventData {
  id: string;
  title: string;
  description: string;
  location?: string;
  startDate: string; // Jalali or ISO or Date
  endDate?: string;
  allDay?: boolean;
  recurrenceRule?: string; // e.g. RRULE:FREQ=MONTHLY
  category?: 'contract_expiry' | 'rent_due' | 'cheque_due' | 'general';
}

/**
 * Parses Jalali YYYY/MM/DD (or YYYY-MM-DD or English digits) into a standard Gregorian Date object.
 */
export function jalaliToGregorianDate(jalaliDateStr: string, defaultHour = 9, defaultMinute = 0): Date {
  if (!jalaliDateStr) return new Date();
  
  const clean = toEnglishDigits(jalaliDateStr).trim();
  const parts = clean.split(/[/ -]/).map(p => parseInt(p, 10));

  if (parts.length >= 3 && parts[0] > 1300 && parts[0] < 1500) {
    const [jy, jm, jd] = parts;
    const m = moment(`${jy}/${jm}/${jd}`, 'jYYYY/jM/jD');
    if (m.isValid()) {
      const d = m.toDate();
      d.setHours(defaultHour, defaultMinute, 0, 0);
      return d;
    }
  }

  // Fallback to standard date
  const parsed = new Date(jalaliDateStr);
  if (!isNaN(parsed.getTime())) {
    parsed.setHours(defaultHour, defaultMinute, 0, 0);
    return parsed;
  }

  return new Date();
}

/**
 * Formats a Date to Google Calendar compact format: YYYYMMDDTHHmmSSZ or YYYYMMDD
 */
function formatForGoogleCalendar(date: Date, allDay = false): string {
  if (allDay) {
    return date.toISOString().replace(/[-:]/g, '').split('T')[0];
  }
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Formats a Date to Outlook Web Calendar ISO format
 */
function formatForOutlook(date: Date): string {
  return date.toISOString();
}

/**
 * Generates direct URL to open Google Calendar with pre-populated event details.
 */
export function createGoogleCalendarUrl(event: {
  title: string;
  description?: string;
  location?: string;
  jalaliDate: string;
  allDay?: boolean;
  durationHours?: number;
  recurrence?: 'none' | 'monthly';
}): string {
  const start = jalaliToGregorianDate(event.jalaliDate, 10, 0);
  const end = new Date(start.getTime() + (event.durationHours || 1) * 3600 * 1000);

  const datesParam = `${formatForGoogleCalendar(start, event.allDay)}/${formatForGoogleCalendar(end, event.allDay)}`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: datesParam,
    details: event.description || '',
    location: event.location || ''
  });

  if (event.recurrence === 'monthly') {
    params.set('recur', 'RRULE:FREQ=MONTHLY');
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Generates direct URL to open Outlook Web Calendar (outlook.live.com / office.com) with event details.
 */
export function createOutlookCalendarUrl(event: {
  title: string;
  description?: string;
  location?: string;
  jalaliDate: string;
  durationHours?: number;
}): string {
  const start = jalaliToGregorianDate(event.jalaliDate, 10, 0);
  const end = new Date(start.getTime() + (event.durationHours || 1) * 3600 * 1000);

  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: event.title,
    startdt: formatForOutlook(start),
    enddt: formatForOutlook(end),
    body: event.description || '',
    location: event.location || ''
  });

  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

/**
 * Formats a date for iCalendar RFC 5545 format: YYYYMMDDTHHMMSSZ
 */
function formatICSDate(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Escapes characters for iCalendar format
 */
function escapeICS(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Generates an RFC 5545 standard .ics file content for one or multiple events.
 */
export function generateICSContent(events: {
  id: string;
  title: string;
  description?: string;
  location?: string;
  jalaliDate: string;
  allDay?: boolean;
  recurrence?: 'none' | 'monthly';
}[]): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RealEstate Faraz ERP//Calendar Sync//FA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:رویدادها و سررسیدهای املاک'
  ];

  events.forEach((ev) => {
    const start = jalaliToGregorianDate(ev.jalaliDate, 10, 0);
    const end = new Date(start.getTime() + 3600 * 1000);
    const now = new Date();

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@realestate-faraz.ir`);
    lines.push(`DTSTAMP:${formatICSDate(now)}`);
    lines.push(`DTSTART:${formatICSDate(start)}`);
    lines.push(`DTEND:${formatICSDate(end)}`);
    lines.push(`SUMMARY:${escapeICS(ev.title)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeICS(ev.description)}`);
    if (ev.location) lines.push(`LOCATION:${escapeICS(ev.location)}`);
    if (ev.recurrence === 'monthly') {
      lines.push('RRULE:FREQ=MONTHLY');
    }
    // Set 1 day before reminder
    lines.push('BEGIN:VALARM');
    lines.push('TRIGGER:-P1D');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:یادآوری: ${escapeICS(ev.title)}`);
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Triggers a browser download of an .ics calendar file.
 */
export function downloadICSFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
