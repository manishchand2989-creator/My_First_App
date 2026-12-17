'use strict';

const categories = {
  training: {
    label: 'Training', icon: '↗', action: 'Log exercise', unit: 'exercises',
    hint: 'Record sets, reps, and weight.',
    fields: [
      ['name', 'Exercise', 'text', 'e.g. Goblet squat'],
      ['sets', 'Sets', 'number', '3', 1, 1],
      ['reps', 'Reps per set', 'number', '10', 1, 1],
      ['weight', 'Weight in kg (optional)', 'number', 'Leave blank for bodyweight', 0, 'any'],
    ],
  },
  nutrition: {
    label: 'Nutrition', icon: '◉', action: 'Log food', unit: 'kcal',
    hint: 'Log meals and snacks as you go.',
    fields: [
      ['name', 'Food or meal', 'text', 'e.g. Yogurt and fruit'],
      ['portion', 'Portion (optional)', 'text', 'e.g. 1 bowl'],
      ['calories', 'Calories (optional)', 'number', 'e.g. 250', 0, 1],
    ],
  },
  hydration: {
    label: 'Hydration', icon: '♧', action: 'Log water', unit: 'mL',
    hint: 'Add a glass or enter an amount.',
    fields: [['ml', 'Water in mL', 'number', 'e.g. 500', 1, 1]],
  },
};

const dateInput = document.querySelector('#date');
const cards = document.querySelector('#cards');
const entries = document.querySelector('#entries');
const dialog = document.querySelector('#dialog');
const form = document.querySelector('#form');
const notice = document.querySelector('#notice');
const key = 'form-journal-v1';
const waterShortcutKey = 'form-water-shortcut-v1';
const defaultQuickWaterAmount = 300;
const number = new Intl.NumberFormat();
const dateLabel = new Intl.DateTimeFormat(undefined, {dateStyle: 'long'});
const timeLabel = new Intl.DateTimeFormat(undefined, {timeStyle: 'short'});
const dateTimeLabel = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
let timer;
let activeForm;
const workspaceView = document.querySelector('#workspace-view');
const workspaceLabels = {plans: 'Plans', progress: 'Progress', wellness: 'Sleep & Training'};
let records = [];
let quickWaterAmount = defaultQuickWaterAmount;

function announce(message) {
  notice.textContent = message;
  clearTimeout(timer);
  timer = setTimeout(() => { notice.textContent = ''; }, 4500);
}

try {
  const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (Array.isArray(saved)) records = saved;
} catch {
  announce('Your saved journal could not be loaded.');
}

function validQuickWaterAmount(value) {
  const ml = Number(value);
  return Number.isInteger(ml) && ml >= 1 && ml <= 10000;
}

function readQuickWaterAmount() {
  try {
    const saved = localStorage.getItem(waterShortcutKey);
    return validQuickWaterAmount(saved) ? Number(saved) : defaultQuickWaterAmount;
  } catch {
    return defaultQuickWaterAmount;
  }
}

function setQuickWaterAmount(value) {
  if (!validQuickWaterAmount(value)) return false;
  const ml = Number(value);
  try {
    localStorage.setItem(waterShortcutKey, String(ml));
  } catch {
    announce('Could not save your quick-add amount. Check that browser storage is available.');
    return false;
  }
  quickWaterAmount = ml;
  return true;
}

quickWaterAmount = readQuickWaterAmount();

function exerciseKey(name) {
  return name.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ').replace(/[‘’]/gu, "'");
}

function exerciseHistoryText(name, date, planned) {
  if (!name?.trim() || !date) return '';
  const key = exerciseKey(name);
  const unit = planned?.unit || 'reps';
  let lastDate = '';
  let entries = [];
  for (const entry of records) {
    if (entry.type !== 'training' || typeof entry.name !== 'string' || entry.date >= date || entry.date < lastDate
      || (entry.unit || 'reps') !== unit || exerciseKey(entry.name) !== key) continue;
    if (entry.date > lastDate) {
      lastDate = entry.date;
      entries = [];
    }
    entries.push(entry);
  }
  if (!lastDate || unit !== 'reps') return '';

  const weights = entries.map(entry => Number(entry.weight)).filter(weight => Number.isFinite(weight) && weight > 0);
  const day = dateLabel.format(new Date(lastDate + 'T12:00:00'));
  if (!weights.length) return 'Last session: ' + day + ' · No weight recorded';
  const max = Math.max(...weights);
  const history = 'Last session max: ' + number.format(max) + ' kg · ' + day;
  if (!planned || max < 20) return history;
  const target = /^(\d+)\s*(?:[-–—]\s*(\d+))?(?:\s+reps?)?$/i.exec((planned.target || String(planned.reps ?? '')).trim());
  const reps = Number(target?.[2] ?? target?.[1]);
  const sets = Number(planned.sets);
  const reachedTarget = entries.some(entry => Number(entry.weight) === max
    && Number(entry.reps) >= reps && Number(entry.sets) >= sets);
  return reachedTarget ? history + ' · Optional next load: ' + number.format(max + 1) + ' kg' : history;
}

function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

function selectedDate() {
  return new Date(dateInput.value + 'T12:00:00');
}

function currentView() {
  const view = location.hash.slice(1);
  return (Object.hasOwn(categories, view) || Object.hasOwn(workspaceLabels, view)) ? view : 'overview';
}

function render() {
  const view = currentView();
  document.querySelector('#crumb').textContent = categories[view]?.label ?? workspaceLabels[view] ?? 'Overview';
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === '#' + view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const workspace = Object.hasOwn(workspaceLabels, view);
  document.querySelector('#journal').hidden = workspace;
  workspaceView.hidden = !workspace;
  document.querySelector('#today').hidden = workspace;
  if (workspace) {
    document.dispatchEvent(new CustomEvent('workspace-render', {detail: view}));
    return;
  }
  document.querySelector('#day-title').textContent = dateInput.value === dateKey(new Date())
    ? (view === 'overview' ? 'Today’s overview' : 'Today’s ' + categories[view].label.toLowerCase())
    : dateLabel.format(selectedDate());
  const daily = records.filter(record => record.date === dateInput.value);
  const types = view === 'overview' ? Object.keys(categories) : [view];

  cards.innerHTML = types.map(type => {
    const category = categories[type];
    const group = daily.filter(record => record.type === type);
    const total = type === 'training' ? group.length : group.reduce(
      (sum, record) => sum + Number(record[type === 'nutrition' ? 'calories' : 'ml'] || 0), 0);
    const unit = type === 'training' && total === 1 ? 'exercise' : category.unit;
    const hint = type === 'nutrition' && group.length
      ? group.length + (group.length === 1 ? ' food entry' : ' food entries') : category.hint;
    return `<article class="card ${type}">
      <div class="card-top"><span class="icon" aria-hidden="true">${category.icon}</span>${category.label}</div>
      <div class="metric">${number.format(total)}<span>${unit}</span></div>
      <p>${hint}</p>
      <div class="card-actions"><button class="card-button" data-add="${type}">＋ ${category.action}</button>
      ${type === 'hydration' ? `<button class="card-button" data-glass>＋ ${number.format(quickWaterAmount)} mL</button>` : ''}</div>
      ${type === 'hydration' ? `<details class="water-shortcut">
        <summary>Quick-add amount</summary>
        <form class="water-shortcut-form">
          <label>Amount (mL)<input name="quickWater" type="number" min="1" max="10000" step="1" value="${quickWaterAmount}" required></label>
          <button class="outline" type="submit">Save amount</button>
        </form>
      </details>` : ''}
    </article>`;
  }).join('');

  entries.replaceChildren();
  const visible = daily.filter(record => types.includes(record.type)).reverse();
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Nothing logged for this day yet. Add an entry above to get started.';
    entries.append(empty);
  }
  visible.forEach(renderEntry);
}

function renderEntry(record) {
  const category = categories[record.type];
  const row = document.createElement('article');
  row.className = 'entry ' + record.type;
  row.innerHTML = '<span class="icon" aria-hidden="true"></span><div class="entry-info"><strong></strong><small></small></div><button class="outline" type="button">Edit</button><button class="outline" type="button">Delete</button>';
  row.querySelector('.icon').textContent = category.icon;
  row.querySelector('strong').textContent = record.type === 'hydration' ? 'Water' : record.name;
  let details;
  if (record.type === 'training') {
    details = record.sets + ' sets × ' + record.reps + ' ' + (record.unit || 'reps');
    if (record.weight !== '') details += ' · ' + record.weight + ' kg';
  } else if (record.type === 'nutrition') {
    details = [record.portion, record.calories === '' ? '' : record.calories + ' kcal'].filter(Boolean).join(' · ') || 'Food entry';
  } else {
    details = number.format(record.ml) + ' mL';
    const loggedAt = new Date(record.loggedAt);
    if (record.loggedAt && Number.isFinite(loggedAt.getTime())) {
      const formatter = dateKey(loggedAt) === record.date ? timeLabel : dateTimeLabel;
      details += ' · Logged ' + formatter.format(loggedAt);
    }
  }
  if (record.estimate) {
    const {protein, carbs, fat} = record.estimate;
    details += ' · Est. ' + protein + ' g protein, ' + carbs + ' g carbs, ' + fat + ' g fat';
  }
  row.querySelector('small').textContent = details;
  const [edit, remove] = row.querySelectorAll('button');
  edit.addEventListener('click', () => openForm(record.type, record));
  remove.addEventListener('click', () => {
    if (confirm('Delete this entry?')) {
      persist(records.filter(item => item.id !== record.id), 'Entry deleted.');
    }
  });
  entries.append(row);
}

function persist(next, message) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    announce('Could not save your entry. Check that browser storage is available.');
    return false;
  }
  records = next;
  render();
  announce(message);
  return true;
}

function openForm(type, record, planned) {
  const entryDate = planned?.date ?? record?.date ?? dateInput.value;
  activeForm = {type, date: entryDate, id: record?.id ?? planned?.id, unit: record?.unit ?? planned?.unit};
  document.querySelector('#dialog-title').textContent = record ? 'Edit entry' : categories[type].action;
  document.querySelector('#form-date').textContent = dateLabel.format(new Date(entryDate + 'T12:00:00'));
  const fields = document.querySelector('#fields');
  fields.replaceChildren();
  categories[type].fields.forEach(([name, title, type, placeholder, min, step]) => {
    if (name === 'reps' && activeForm.unit && activeForm.unit !== 'reps') {
      title = 'Actual ' + activeForm.unit + ' per set';
      placeholder = planned?.target ?? '';
      if (activeForm.unit !== 'steps') step = 'any';
    }
    if (name === 'weight' && planned?.weightTarget) placeholder = 'Target: ' + planned.weightTarget;
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement('input');
    Object.assign(input, {name, type, placeholder, required: !title.includes('(optional)'), value: record?.[name] ?? (name === 'reps' && planned?.target ? '' : planned?.[name]) ?? ''});
    if (type === 'number') Object.assign(input, {min, step});
    else input.maxLength = 100;
    label.append(input);
    fields.append(label);
  });
  if (type === 'training') {
    const history = document.createElement('small');
    history.className = 'exercise-history';
    history.setAttribute('aria-live', 'polite');
    const name = form.elements.name;
    function showHistory() {
      const matchesPlan = planned && exerciseKey(name.value) === exerciseKey(planned.name);
      history.textContent = exerciseHistoryText(name.value, entryDate, matchesPlan ? planned : activeForm);
      history.hidden = !history.textContent;
    }
    name.addEventListener('input', showHistory);
    fields.append(history);
    showHistory();
  }
  document.dispatchEvent(new CustomEvent('entry-form', {detail: {type, record}}));
  dialog.showModal();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const values = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
  if ('name' in values && !values.name) {
    announce('Enter a name before saving.');
    form.elements.name.focus();
    return;
  }
  const estimate = document.querySelector('#estimate').savedEstimate;
  const record = {...values, ...activeForm, id: activeForm.id ?? crypto.randomUUID()};
  if (estimate && estimate.name === values.name && estimate.portion === values.portion && String(estimate.calories) === values.calories) record.estimate = estimate;
  const existing = records.find(item => item.id === record.id);
  if (record.type === 'hydration') record.loggedAt = existing ? existing.loggedAt : new Date().toISOString();
  const next = existing ? records.map(item => item.id === record.id ? record : item) : [...records, record];
  if (persist(next, 'Entry saved.')) dialog.close();
});

document.querySelector('.close').addEventListener('click', () => dialog.close());
document.addEventListener('click', event => {
  const add = event.target.closest('[data-add]');
  if (add) openForm(add.dataset.add);
  if (event.target.closest('[data-glass]')) {
    const record = {
      type: 'hydration', date: dateInput.value, id: crypto.randomUUID(),
      ml: quickWaterAmount, loggedAt: new Date().toISOString(),
    };
    persist([...records, record], 'Added ' + number.format(record.ml) + ' mL of water.');
  }
});
cards.addEventListener('submit', event => {
  if (!event.target.matches('.water-shortcut-form')) return;
  event.preventDefault();
  if (setQuickWaterAmount(event.target.elements.quickWater.value)) {
    render();
    cards.querySelector('[data-glass]')?.focus();
    announce('Quick-add set to ' + number.format(quickWaterAmount) + ' mL.');
  }
});

function moveDay(offset) {
  const date = selectedDate();
  date.setDate(date.getDate() + offset);
  dateInput.value = dateKey(date);
  render();
}
function goToday() {
  dateInput.value = dateKey(new Date());
  render();
}

document.querySelector('#prev').addEventListener('click', () => moveDay(-1));
document.querySelector('#next').addEventListener('click', () => moveDay(1));
document.querySelector('#today').addEventListener('click', goToday);
dateInput.addEventListener('change', () => dateInput.value ? render() : goToday());
window.addEventListener('hashchange', render);
window.addEventListener('storage', event => {
  if (event.key === waterShortcutKey || event.key === null) quickWaterAmount = readQuickWaterAmount();
  if (event.key === key || event.key === null) {
    records = JSON.parse(localStorage.getItem(key) ?? '[]');
  }
  if (event.key === key || event.key === waterShortcutKey || event.key === null) render();
});
goToday();
