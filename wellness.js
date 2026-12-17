'use strict';

const sleepMinute = 60 * 1000;
const sleepDay = 24 * 60 * sleepMinute;
const sleepTypes = new Set([
  'HKCategoryValueSleepAnalysisAsleep', 'HKCategoryValueSleepAnalysisAsleepUnspecified',
  'HKCategoryValueSleepAnalysisAsleepCore', 'HKCategoryValueSleepAnalysisAsleepDeep',
  'HKCategoryValueSleepAnalysisAsleepREM', '1', '3', '4', '5',
]);

function wellnessDate(today, daysAgo) {
  const date = new Date(today + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date.toISOString().slice(0, 10);
}

function appleSleepTime(value) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\s*([+-]\d{2}):?(\d{2})|(Z))$/.exec(value ?? '');
  if (!match) return null;
  const zone = match[5] || match[3] + ':' + match[4];
  const time = Date.parse(match[1] + 'T' + match[2] + zone);
  return Number.isFinite(time) ? {time, date: match[1]} : null;
}

function readSleepRecord(tag) {
  if (!tag.includes('HKCategoryTypeIdentifierSleepAnalysis')) return null;
  const attributes = Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map(([, key, double, single]) => [key, double ?? single]));
  if (attributes.type !== 'HKCategoryTypeIdentifierSleepAnalysis' || !sleepTypes.has(attributes.value)) return null;
  const start = appleSleepTime(attributes.startDate);
  const end = appleSleepTime(attributes.endDate);
  if (!start || !end || end.time <= start.time || end.time - start.time > sleepDay) return null;
  return {start: start.time, end: end.time, date: end.date};
}

function appleSleepByDay(segments) {
  const durations = new Map();
  let end = -Infinity;
  let wakeDate;
  let total = 0;
  // Group stages from one sleep session across midnight. Sum only the union of
  // asleep intervals, even when Apple Health includes two sources for the same night.
  for (const segment of segments.sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (segment.start - end > 90 * sleepMinute) {
      if (wakeDate) durations.set(wakeDate, (durations.get(wakeDate) ?? 0) + total);
      total = 0;
    }
    if (segment.end <= end) continue;
    total += segment.end - Math.max(segment.start, end);
    end = segment.end;
    wakeDate = segment.date;
  }
  if (wakeDate) durations.set(wakeDate, (durations.get(wakeDate) ?? 0) + total);
  return [...durations].map(([date, duration]) => ({
    date,
    minutes: Math.min(1440, Math.round(duration / sleepMinute)),
    source: 'apple',
  })).filter(entry => entry.minutes > 0);
}

async function appleSleepXml(stream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const segments = [];
  let buffer = '';
  let foundHealthData = false;
  let closedHealthData = false;
  try {
    let chunk;
    do {
      chunk = await reader.read();
      buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, {stream: true});
      if (!foundHealthData) foundHealthData = /<HealthData(?:\s|>)/.test(buffer);
      if (!closedHealthData) closedHealthData = /<\/HealthData\s*>/.test(buffer);
      let cursor = 0;
      for (const record of buffer.matchAll(/<Record\s+[^>]*>/g)) {
        const segment = readSleepRecord(record[0]);
        if (segment) segments.push(segment);
        cursor = record.index + record[0].length;
      }
      // Keep an incomplete record tag and a prefix that may straddle a stream chunk.
      const lastOpen = buffer.lastIndexOf('<');
      if (lastOpen >= cursor && buffer.indexOf('>', lastOpen) === -1) {
        buffer = buffer.slice(lastOpen);
        if (buffer.length > 64 * 1024) throw new Error('The Apple Health XML contains an unusually large tag.');
      } else {
        buffer = buffer.slice(-16);
      }
    } while (!chunk.done);
  } finally {
    reader.releaseLock();
  }
  if (!foundHealthData) throw new Error('Choose an Apple Health export.zip or export.xml file.');
  if (!closedHealthData) throw new Error('This Apple Health export is incomplete. Export it again.');
  return appleSleepByDay(segments);
}

const zipEndMagic = 0x06054b50;
const zipDirectoryMagic = 0x02014b50;
const zipEntryMagic = 0x04034b50;
const zipMaxDirectory = 20 * 1024 * 1024;

async function appleSleepZip(file) {
  const tailOffset = Math.max(0, file.size - (22 + 65535));
  const tail = new DataView(await file.slice(tailOffset).arrayBuffer());
  let end = tail.byteLength - 22;
  for (; end >= 0; end--) {
    if (tail.getUint32(end, true) === zipEndMagic &&
      end + 22 + tail.getUint16(end + 20, true) === tail.byteLength) break;
  }
  const manual = 'Unzip the Apple Health file and select export.xml.';
  if (end < 0 || tail.getUint16(end + 4, true) || tail.getUint16(end + 6, true)) throw new Error(manual);
  const directorySize = tail.getUint32(end + 12, true);
  const directoryOffset = tail.getUint32(end + 16, true);
  if (directorySize > zipMaxDirectory || directoryOffset + directorySize > tailOffset + end) throw new Error(manual);
  const directory = new DataView(await file.slice(directoryOffset, directoryOffset + directorySize).arrayBuffer());
  const decoder = new TextDecoder();
  const isAppleXml = /(?:^|\/)export\.xml$/i;
  for (let cursor = 0; cursor + 46 <= directory.byteLength;) {
    if (directory.getUint32(cursor, true) !== zipDirectoryMagic) throw new Error(manual);
    const nameSize = directory.getUint16(cursor + 28, true);
    const next = cursor + 46 + nameSize + directory.getUint16(cursor + 30, true) + directory.getUint16(cursor + 32, true);
    if (next > directory.byteLength) throw new Error(manual);
    const name = decoder.decode(new Uint8Array(directory.buffer, cursor + 46, nameSize));
    if (isAppleXml.test(name)) {
      const flags = directory.getUint16(cursor + 8, true);
      const method = directory.getUint16(cursor + 10, true);
      const size = directory.getUint32(cursor + 20, true);
      const offset = directory.getUint32(cursor + 42, true);
      if (flags & 1 || offset + 30 > directoryOffset || ![0, 8].includes(method)) throw new Error(manual);
      const header = new DataView(await file.slice(offset, offset + 30).arrayBuffer());
      if (header.getUint32(0, true) !== zipEntryMagic) throw new Error(manual);
      const data = offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      if (data + size > directoryOffset) throw new Error(manual);
      const compressed = file.slice(data, data + size).stream();
      if (method === 0) return compressed;
      try {
        return compressed.pipeThrough(new DecompressionStream('deflate-raw'));
      } catch {
        throw new Error(manual);
      }
    }
    cursor = next;
  }
  throw new Error('No export.xml was found in this ZIP. Select an Apple Health export.');
}

async function readAppleSleepFile(file) {
  const stream = /\.zip$/i.test(file.name) ? await appleSleepZip(file) : file.stream();
  return appleSleepXml(stream);
}

function formatSleepDuration(minutes) {
  const rounded = Math.round(minutes);
  return Math.floor(rounded / 60) + ' h ' + rounded % 60 + ' min';
}

function sleepAverage(entries) {
  return entries.reduce((sum, entry) => sum + entry.minutes, 0) / entries.length;
}

function trainingCounts(today, days) {
  const first = wellnessDate(today, days - 1);
  let completed = 0;
  let due = 0;
  let completedDue = 0;
  for (const plan of progress.plans) {
    if (isRestPlan(plan)) continue;
    const dates = plan.completedDates ?? [];
    completed += dates.filter(date => date >= first && date <= today).length;
    if (plan.date && plan.date >= first && plan.date <= today) {
      due++;
      if (dates.includes(plan.date)) completedDue++;
    }
  }
  return {completed, due, completedDue};
}

function showWellness() {
  const today = dateKey(new Date());
  const sleep = progress.sleep ?? [];
  const inRange = (first, last) => sleep.filter(entry => entry.date >= first && entry.date <= last);
  const current = inRange(wellnessDate(today, 27), today);
  const previous = inRange(wellnessDate(today, 55), wellnessDate(today, 28));
  const {completed, due, completedDue} = trainingCounts(today, 28);
  const average = sleepAverage(current);
  const consistent = current.filter(entry => Math.abs(entry.minutes - average) <= 60).length;

  workspaceView.innerHTML = heading('TRENDS', 'Sleep &amp; Training', 'Review your sleep and completed workouts over the last 28 days.') + `
    <div class="cards wellness-metrics">
      <article class="card"><h2>Average sleep</h2><p class="metric" id="sleep-average"></p><small id="sleep-coverage"></small></article>
      <article class="card"><h2>Sleep consistency</h2><p class="metric" id="sleep-consistency"></p><small id="sleep-consistency-details"></small></article>
      <article class="card"><h2>Workouts completed</h2><p class="metric" id="wellness-completions"></p><small id="wellness-schedule"></small></article>
    </div>
    <article class="card workspace-card">
      <h2>Weekly trends</h2>
      <ul class="wellness-weeks" id="wellness-weeks"></ul>
    </article>
    <article class="card workspace-card">
      <h2>Sleep data</h2>
      <p>In Apple Health, tap your profile picture, then <strong>Export All Health Data</strong>. Save the ZIP to Files and select it here.</p>
      <p>Form reads sleep from the selected file on this device.</p>
      <details>
        <summary>Import or enter sleep</summary>
        <p><label>Apple Health ZIP or XML <input type="file" id="apple-sleep-file" accept=".zip,.xml,application/zip,application/xml,text/xml"></label></p>
        <p id="apple-sleep-status" role="status"></p>
        <form class="workspace-form" id="wellness-sleep-form">
          <div class="inline-fields">
            <label>Wake date<input name="date" type="date" required></label>
            <label>Hours slept<input name="hours" type="number" step="any" min="0.1" max="24" placeholder="7.5" required></label>
          </div>
          <button class="primary">Save sleep</button>
        </form>
      </details>
      <ul class="wellness-nights" id="sleep-history"></ul>
    </article>`;

  workspaceView.querySelector('#sleep-average').textContent = current.length ? formatSleepDuration(average) : '—';
  let coverage = current.length + ' of 28 nights recorded';
  if (current.length >= 3 && previous.length >= 3) {
    const change = Math.round(average - sleepAverage(previous));
    coverage += change === 0 ? ' · No change from prior 28 days'
      : ' · ' + formatSleepDuration(Math.abs(change)) + (change > 0 ? ' more' : ' less') + ' than prior 28 days';
  }
  workspaceView.querySelector('#sleep-coverage').textContent = coverage;
  workspaceView.querySelector('#sleep-consistency').textContent = current.length >= 3
    ? Math.round(100 * consistent / current.length) + '%' : '—';
  workspaceView.querySelector('#sleep-consistency-details').textContent = current.length >= 3
    ? 'Nights within one hour of your average' : 'Record at least 3 nights';
  workspaceView.querySelector('#wellness-completions').textContent = String(completed);
  workspaceView.querySelector('#wellness-schedule').textContent = due
    ? completedDue + ' of ' + due + ' scheduled workouts completed'
    : 'Mark workouts complete in Plans';
  const weeks = workspaceView.querySelector('#wellness-weeks');
  for (let week = 0; week < 4; week++) {
    const end = wellnessDate(today, week * 7);
    const start = wellnessDate(end, 6);
    const entries = inRange(start, end);
    const workouts = trainingCounts(end, 7).completed;
    const row = document.createElement('li');
    row.className = 'entry';
    row.innerHTML = '<div class="entry-info"><strong></strong><small></small></div>';
    row.querySelector('strong').textContent = formatDay(start) + ' – ' + formatDay(end);
    row.querySelector('small').textContent = (entries.length ? formatSleepDuration(sleepAverage(entries)) + ' average across '
      + entries.length + (entries.length === 1 ? ' night' : ' nights') : 'No sleep recorded')
      + ' · ' + workouts + (workouts === 1 ? ' workout' : ' workouts');
    weeks.append(row);
  }

  const fileInput = workspaceView.querySelector('#apple-sleep-file');
  const status = workspaceView.querySelector('#apple-sleep-status');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    fileInput.disabled = true;
    status.textContent = 'Reading sleep data from your file…';
    try {
      const incoming = await readAppleSleepFile(file);
      if (!incoming.length) {
        status.textContent = 'This Apple Health export contains no recorded asleep time.';
        return;
      }
      const merged = new Map((progress.sleep ?? []).map(entry => [entry.date, entry]));
      let imported = 0;
      for (const entry of incoming) {
        if (entry.date > dateKey(new Date()) || merged.get(entry.date)?.source === 'manual') continue;
        merged.set(entry.date, entry);
        imported++;
      }
      if (!imported) {
        status.textContent = 'Existing manual entries cover the eligible nights in this export.';
        return;
      }
      if (saveProgress({...progress, sleep: [...merged.values()]}, 'Imported sleep for ' + imported + (imported === 1 ? ' night.' : ' nights.'))
        && currentView() === 'wellness') showWellness();
    } catch (error) {
      status.textContent = error.message || 'This Apple Health file could not be read.';
    } finally {
      fileInput.disabled = false;
    }
  });

  const sleepForm = workspaceView.querySelector('#wellness-sleep-form');
  sleepForm.elements.date.value = sleepForm.elements.date.max = today;
  sleepForm.addEventListener('submit', event => {
    event.preventDefault();
    const date = sleepForm.elements.date.value;
    const minutes = Math.round(Number(sleepForm.elements.hours.value) * 60);
    const updated = (progress.sleep ?? []).filter(entry => entry.date !== date);
    if (saveProgress({...progress, sleep: [...updated, {date, minutes, source: 'manual'}]}, 'Sleep saved.')) showWellness();
  });

  const history = workspaceView.querySelector('#sleep-history');
  const newest = [...sleep].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
  for (const entry of newest) {
    const row = document.createElement('li');
    row.className = 'entry';
    row.innerHTML = '<div class="entry-info"><strong></strong><small></small></div><button class="outline" type="button">Edit</button><button class="outline" type="button">Delete</button>';
    row.querySelector('strong').textContent = formatDay(entry.date);
    row.querySelector('small').textContent = formatSleepDuration(entry.minutes) + ' · ' + (entry.source === 'apple' ? 'Apple Health' : 'Manual');
    const [edit, remove] = row.querySelectorAll('button');
    edit.addEventListener('click', () => {
      sleepForm.closest('details').open = true;
      sleepForm.elements.date.value = entry.date;
      sleepForm.elements.hours.value = String(entry.minutes / 60);
      sleepForm.elements.hours.focus();
    });
    remove.addEventListener('click', () => {
      if (!confirm('Delete the sleep entry for ' + formatDay(entry.date) + '?')) return;
      const updated = (progress.sleep ?? []).filter(item => item.date !== entry.date);
      if (saveProgress({...progress, sleep: updated}, 'Sleep entry deleted.')) showWellness();
    });
    history.append(row);
  }
}
