'use strict';

const starterThoughts = [
  'Show up for the next small step.',
  'Consistency grows one day at a time.',
  'A lighter day still counts.',
  'Make room for recovery as well as effort.',
  'Pay attention to what you can do a little better today.',
];
const thoughtsPanel = document.querySelector('#daily-thought');
const thoughtsForm = document.querySelector('#thought-settings');
const quoteDay = '2026-01-01';

function thoughtAt(date, quotes, offset = 0) {
  const day = Math.round((Date.parse(date) - Date.parse(quoteDay)) / 86400000);
  const index = (((day + offset) % quotes.length) + quotes.length) % quotes.length;
  const order = Array.from(quotes.keys());
  let state = quotes.join('\n').split('').reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 2166136261);
  for (let cursor = order.length - 1; cursor > 0; cursor--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const swap = state % (cursor + 1);
    [order[cursor], order[swap]] = [order[swap], order[cursor]];
  }
  return quotes[order[index]];
}

function savedThoughts() {
  return progress.thoughts?.length ? progress.thoughts : starterThoughts;
}

const thoughtBrowseKey = 'form-thought-browse-v1';
const nextThought = thoughtsPanel.querySelector('[data-next-thought]');
let thoughtBrowse = {};

try {
  thoughtBrowse = JSON.parse(localStorage.getItem(thoughtBrowseKey) ?? '{}') ?? {};
} catch {
  // Browsing thoughts still works for the open page.
}

function showDailyThought() {
  const today = dateKey(new Date());
  if (thoughtBrowse.date !== today || !Number.isSafeInteger(thoughtBrowse.offset) || thoughtBrowse.offset < 0) {
    thoughtBrowse = {date: today, offset: 0};
  }
  const quotes = savedThoughts();
  thoughtsPanel.hidden = currentView() !== 'overview';
  nextThought.disabled = quotes.length < 2;
  thoughtsPanel.querySelector('blockquote').textContent = thoughtAt(today, quotes, thoughtBrowse.offset);
}

function storeThoughtBrowse() {
  try {
    localStorage.setItem(thoughtBrowseKey, JSON.stringify(thoughtBrowse));
  } catch {
    // The selection remains available for the open page.
  }
}

nextThought.onclick = () => {
  showDailyThought();
  thoughtBrowse.offset = (thoughtBrowse.offset + 1) % savedThoughts().length;
  storeThoughtBrowse();
  showDailyThought();
};

function fillThoughtSettings() {
  thoughtsForm.elements.quotes.value = (progress.thoughts ?? []).join('\n');
  thoughtsForm.elements.time.value = progress.reminderTime || '08:00';
}

function thoughtsFromText(text) {
  return [...new Set(text.split(/\r?\n/)
    .map(line => line.trim().replace(/^\d+\s*[.)]\s+/, '').trim())
    .filter(Boolean))];
}

const thoughtFile = document.querySelector('#thought-file');
const thoughtFileStatus = document.querySelector('#thought-file-status');
thoughtsForm.querySelector('[data-import-thoughts]').onclick = () => thoughtFile.click();
thoughtFile.onchange = async () => {
  const file = thoughtFile.files[0];
  thoughtFile.value = '';
  if (!file) return;
  if (file.size > 1024 * 1024) {
    thoughtFileStatus.textContent = 'Choose a text file under 1 MB.';
    return;
  }
  try {
    const quotes = thoughtsFromText(await file.text());
    if (!quotes.length || quotes.length > 500 || quotes.some(quote => quote.length > 500)) {
      thoughtFileStatus.textContent = 'Choose a text file with 1 to 500 thoughts, up to 500 characters each.';
      return;
    }
    thoughtsForm.elements.quotes.value = quotes.join('\n');
    thoughtFileStatus.textContent = quotes.length + ' thoughts loaded. Tap Save thoughts to use them.';
  } catch {
    thoughtFileStatus.textContent = 'This text file could not be read.';
  }
};

function saveThoughtSettings() {
  const thoughts = thoughtsFromText(thoughtsForm.elements.quotes.value);
  if (thoughts.length > 500 || thoughts.some(quote => quote.length > 500)) {
    announce('Use up to 500 thoughts, with 500 characters or fewer per line.');
    return false;
  }
  const time = thoughtsForm.elements.time.value;
  const changed = JSON.stringify(thoughts) !== JSON.stringify(progress.thoughts ?? []);
  if (!saveProgress({...progress, thoughts, reminderTime: time}, 'Thoughts and reminder time saved.')) return false;
  if (changed) {
    thoughtBrowse = {};
    storeThoughtBrowse();
  }
  showDailyThought();
  return true;
}

function calendarEscape(value) {
  return value.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll(';', '\\;').replaceAll(',', '\\,');
}

function foldCalendarLine(line) {
  const encoder = new TextEncoder();
  const lines = [''];
  let width = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (width + size > 75) {
      lines.push(' ');
      width = 1;
    }
    lines[lines.length - 1] += char;
    width += size;
  }
  return lines.join('\r\n');
}

function makeReminderCalendar(now, time, quotes) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Form//Daily Thoughts//EN', 'CALSCALE:GREGORIAN'];
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const today = dateKey(now);
  const [hours, minutes] = time.split(':').map(Number);
  const first = new Date(now);
  first.setHours(hours, minutes, 0, 0);
  const start = first <= now ? shiftPlanDate(today, 1) : today;
  for (let index = 0; index < 100; index++) {
    const day = shiftPlanDate(start, index);
    const dateTime = day.replaceAll('-', '') + 'T' + time.replace(':', '') + '00';
    const quote = calendarEscape(thoughtAt(day, quotes));
    lines.push('BEGIN:VEVENT', 'UID:form-thought-' + day + '@form-journal', 'DTSTAMP:' + stamp,
      'DTSTART:' + dateTime, 'DURATION:PT5M', 'TRANSP:TRANSPARENT', 'SUMMARY:Form · ' + quote,
      'DESCRIPTION:' + quote, 'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY',
      'DESCRIPTION:' + quote, 'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].map(foldCalendarLine).join('\r\n');
}

thoughtsPanel.querySelector('[data-thoughts]').onclick = () => {
  fillThoughtSettings();
  thoughtFileStatus.textContent = '';
  document.querySelector('#thought-dialog').showModal();
};
thoughtsForm.querySelector('[data-close]').onclick = () => document.querySelector('#thought-dialog').close();
thoughtsForm.onsubmit = event => {
  event.preventDefault();
  if (!saveThoughtSettings()) return;
  if (event.submitter?.value === 'download') {
    const file = new Blob([makeReminderCalendar(new Date(), progress.reminderTime, savedThoughts())], {type: 'text/calendar;charset=utf-8'});
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'form-daily-reminders.ics';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    announce('Calendar file downloaded. Open it in Calendar to add alerts.');
  } else document.querySelector('#thought-dialog').close();
};
window.addEventListener('hashchange', showDailyThought);
window.addEventListener('focus', showDailyThought);
document.addEventListener('visibilitychange', () => { if (!document.hidden) showDailyThought(); });
showDailyThought();
