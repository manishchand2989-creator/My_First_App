'use strict';

const progressKey = 'form-progress-v1';
let progress = {weights: [], plans: [], height: ''};
let editingPlan;
const workoutDates = new Map();
let selectedPlanWeek;
let draftDate = dateKey(new Date());

function loadProgress() {
  try {
    progress = {...progress, ...JSON.parse(localStorage.getItem(progressKey) ?? '{}')};
  } catch {
    announce('Your saved progress could not be loaded.');
  }
}
loadProgress();

function saveProgress(next, message) {
  try {
    localStorage.setItem(progressKey, JSON.stringify(next));
  } catch {
    announce('Could not save your changes. Check that browser storage is available.');
    return false;
  }
  progress = next;
  announce(message);
  return true;
}

document.addEventListener('workspace-render', event => {
  if (event.detail === 'progress') showProgress();
  if (event.detail === 'plans') showPlans();
  if (event.detail === 'wellness') showWellness();
});
window.addEventListener('hashchange', () => { if (currentView() !== 'plans') editingPlan = undefined; });
window.addEventListener('storage', event => {
  if (event.key === progressKey) {
    loadProgress();
    render();
  }
});

function heading(label, title, description) {
  return `<header class="workspace-head"><p class="eyebrow accent">${label}</p><h1>${title}</h1><p>${description}</p></header>`;
}

function showProgress() {
  workspaceView.innerHTML = heading('PROGRESS', 'Body weight', 'Log weigh-ins over time and see how your weight changes.') + `
    <article class="card workspace-card">
      <h2>Log a weigh-in</h2>
      <form class="workspace-form" id="weight-form">
        <div class="inline-fields">
          <label>Date<input name="date" type="date" required></label>
          <label>Weight (kg)<input name="kg" type="number" step="any" min="1" max="700" required></label>
        </div>
        <button class="primary">Save weight</button>
      </form>
    </article>
    <article class="card workspace-card">
      <h2>Weight history</h2><p id="weight-trend"></p>
      <canvas class="chart" role="img" hidden></canvas>
      <div id="weight-history"></div>
    </article>
    <article class="card workspace-card">
      <h2>BMI calculator</h2>
      <form class="workspace-form" id="bmi-form">
        <div class="inline-fields">
          <label>Height (cm)<input name="height" type="number" step="any" min="20" max="300" required></label>
          <label>Current weight (kg)<input name="kg" type="number" step="any" min="1" max="700" required></label>
          <label>Age in years (optional)<input name="age" type="number" step="1" min="0" max="125"></label>
          <label>Goal weight (kg, optional)<input name="goalKg" type="number" step="any" min="1" max="700"></label>
        </div>
        <button class="outline">Calculate BMI</button>
      </form>
      <div class="bmi-feedback" aria-live="polite" hidden>
        <p id="bmi-result"></p>
        <p id="bmi-context"></p>
        <p id="bmi-reference" hidden></p>
        <p id="bmi-goal-result" hidden></p>
        <p id="bmi-goal-distance" hidden></p>
      </div>
      <small>BMI is a screening measure. It cannot distinguish muscle from fat. Use it alongside other health information when deciding whether to change your weight.</small>
      <small><a class="bmi-source" id="bmi-source" href="https://www.cdc.gov/bmi/about/index.html" target="_blank" rel="noopener">CDC BMI guidance</a></small>
    </article>`;

  const weights = [...progress.weights].sort((a, b) => a.date.localeCompare(b.date));
  const latest = weights.at(-1);
  const weightForm = workspaceView.querySelector('#weight-form');
  weightForm.elements.date.value = draftDate;
  weightForm.elements.date.max = dateKey(new Date());
  weightForm.addEventListener('submit', event => {
    event.preventDefault();
    const {date, kg} = Object.fromEntries(new FormData(weightForm));
    draftDate = date;
    const updated = [...weights.filter(entry => entry.date !== date), {date, kg: Number(kg)}];
    if (saveProgress({...progress, weights: updated}, 'Weight saved.')) showProgress();
  });

  const bmiForm = workspaceView.querySelector('#bmi-form');
  bmiForm.elements.height.value = progress.height;
  bmiForm.elements.kg.value = latest?.kg ?? '';
  bmiForm.elements.age.value = progress.bmiAge ?? '';
  bmiForm.elements.goalKg.value = progress.bmiGoalKg ?? '';
  if (latest && progress.height) showBmiFeedback(latest.kg, progress.height, progress.bmiAge ?? '', progress.bmiGoalKg ?? '');
  bmiForm.addEventListener('submit', event => {
    event.preventDefault();
    const {height, kg, age, goalKg} = Object.fromEntries(new FormData(bmiForm));
    const bmiAge = age === '' ? '' : Number(age);
    const bmiGoalKg = goalKg === '' ? '' : Number(goalKg);
    saveProgress({...progress, height, bmiAge, bmiGoalKg}, 'BMI settings saved.');
    showBmiFeedback(Number(kg), Number(height), bmiAge, bmiGoalKg);
  });

  const trend = workspaceView.querySelector('#weight-trend');
  if (!latest) {
    trend.textContent = 'Your weigh-ins will appear here.';
    return;
  }
  const first = weights[0];
  const change = Math.round((latest.kg - first.kg) * 100) / 100;
  const signed = (change > 0 ? '+' : '') + number.format(change);
  trend.textContent = 'Latest: ' + number.format(latest.kg) + ' kg' + (weights.length > 1
    ? ' · ' + signed + ' kg since ' + formatDay(first.date) : ' · Add another weigh-in to see a trend.');
  if (weights.length > 1) drawWeightChart(weights, trend.textContent);
  const history = workspaceView.querySelector('#weight-history');
  [...weights].reverse().forEach(entry => {
    const row = document.createElement('div');
    row.className = 'entry';
    row.innerHTML = '<div class="entry-info"><strong></strong><small></small></div><button class="outline">Edit</button><button class="outline">Delete</button>';
    row.querySelector('strong').textContent = number.format(entry.kg) + ' kg';
    row.querySelector('small').textContent = formatDay(entry.date);
    const [edit, remove] = row.querySelectorAll('button');
    edit.onclick = () => {
      weightForm.elements.date.value = entry.date;
      weightForm.elements.kg.value = entry.kg;
      weightForm.elements.kg.focus();
    };
    remove.onclick = () => {
      if (confirm('Delete this weigh-in?') && saveProgress({...progress, weights: weights.filter(item => item.date !== entry.date)}, 'Weigh-in deleted.')) showProgress();
    };
    history.append(row);
  });
}

function adultBmiCategory(bmi) {
  if (bmi < 18.5) return 'Underweight range';
  if (bmi < 25) return 'Healthy-weight range';
  if (bmi < 30) return 'Overweight range';
  return 'Obesity range';
}

function formattedBmi(bmi, adult) {
  const rounded = bmi.toFixed(1);
  if (adult && adultBmiCategory(bmi) !== adultBmiCategory(Number(rounded))) {
    return 'just below ' + rounded;
  }
  return rounded;
}

function showBmiFeedback(kg, height, age, goalKg) {
  const heightSquared = height ** 2;
  const bmi = kg * 10000 / heightSquared;
  const adult = age !== '' && age >= 20;
  const child = age !== '' && age >= 2 && age < 20;
  const reference = workspaceView.querySelector('#bmi-reference');
  const source = workspaceView.querySelector('#bmi-source');
  workspaceView.querySelector('.bmi-feedback').hidden = false;
  workspaceView.querySelector('#bmi-result').textContent = 'BMI: ' + formattedBmi(bmi, adult);

  let context;
  if (adult) {
    context = adultBmiCategory(bmi) + ' under the CDC adult BMI screening ranges.';
    const lower = number.format(Number((18.5 * heightSquared / 10000).toFixed(1)));
    const upper = number.format(Number((25 * heightSquared / 10000).toFixed(1)));
    reference.textContent = 'At this height, the adult healthy-weight BMI range corresponds to roughly ' + lower + '–' + upper + ' kg.';
    source.href = 'https://www.cdc.gov/bmi/adult-calculator/bmi-categories.html';
    source.textContent = 'CDC adult BMI ranges';
  } else {
    if (age === '') context = 'Add your age to see which BMI guidance applies.';
    else if (child) context = 'For ages 2–19, BMI is interpreted using age- and sex-specific growth chart percentiles.';
    else context = 'For children under 2, growth is assessed using other measurements.';
    source.href = child
      ? 'https://www.cdc.gov/bmi/child-teen-calculator/bmi-categories.html'
      : 'https://www.cdc.gov/bmi/about/index.html';
    source.textContent = child ? 'CDC child and teen BMI guidance' : 'CDC BMI guidance';
  }
  workspaceView.querySelector('#bmi-context').textContent = context;
  reference.hidden = !adult;

  const goal = workspaceView.querySelector('#bmi-goal-result');
  const distance = workspaceView.querySelector('#bmi-goal-distance');
  goal.hidden = distance.hidden = goalKg === '';
  if (goalKg === '') return;
  const goalBmi = goalKg * 10000 / heightSquared;
  const comparison = goalBmi < 18.5 ? 'below' : goalBmi < 25 ? 'within' : 'above';
  goal.textContent = 'Goal BMI: ' + formattedBmi(goalBmi, adult)
    + (adult ? ' · ' + comparison + ' the adult healthy-weight BMI range' : '');

  const difference = kg - goalKg;
  const absolute = Math.abs(difference);
  const delta = absolute < 0.1 ? 'less than 0.1' : number.format(Number(absolute.toFixed(1)));
  distance.textContent = difference === 0 ? 'Your entered weight matches your goal.'
    : 'Your entered weight is ' + delta + ' kg ' + (difference > 0 ? 'above' : 'below') + ' your goal.';
}

function formatDay(date) {
  return dateLabel.format(new Date(date + 'T12:00:00'));
}

function drawWeightChart(weights, summary) {
  const chart = workspaceView.querySelector('canvas');
  chart.hidden = false;
  chart.setAttribute('aria-label', 'Weight over time. ' + summary);
  const plot = () => {
    const width = chart.clientWidth;
    const height = chart.clientHeight;
    if (!width || !height) return;
    const pixelRatio = devicePixelRatio || 1;
    chart.width = width * pixelRatio;
    chart.height = height * pixelRatio;
    const context = chart.getContext('2d');
    context.scale(pixelRatio, pixelRatio);
    const values = weights.map(entry => entry.kg);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const padding = Math.max((max - min) * .15, .5);
    const low = min - padding;
    const high = max + padding;
    const days = weights.map(entry => Date.parse(entry.date));
    const totalTime = days.at(-1) - days[0];
    const points = weights.map((entry, index) => [
      51 + (days[index] - days[0]) / totalTime * (width - 63),
      12 + (high - entry.kg) / (high - low) * (height - 38),
    ]);
    context.font = '12px system-ui';
    context.fillStyle = '#bcb0cb';
    context.strokeStyle = '#383046';
    for (const fraction of [0, .5, 1]) {
      const y = 12 + fraction * (height - 38);
      context.fillText((high - fraction * (high - low)).toFixed(1), 0, y + 4);
      context.beginPath();
      context.moveTo(48, y);
      context.lineTo(width, y);
      context.stroke();
    }
    context.fillText(weights[0].date, 48, height - 4);
    context.textAlign = 'right';
    context.fillText(weights.at(-1).date, width, height - 4);
    context.strokeStyle = '#dcb0ff';
    context.fillStyle = '#dcb0ff';
    context.lineWidth = 2;
    context.beginPath();
    points.forEach(([x, y], index) => index ? context.lineTo(x, y) : context.moveTo(x, y));
    context.stroke();
    points.forEach(([x, y]) => {
      context.beginPath();
      context.arc(x, y, 3.5, 0, Math.PI * 2);
      context.fill();
    });
  };
  const observer = new ResizeObserver(() => {
    if (chart.isConnected) plot();
    else observer.disconnect();
  });
  observer.observe(chart);
  plot();
}

function isRestPlan(plan) {
  return /^\s*(?:(?:full\s+)?rest(?:\s+day)?|active\s+recovery|recovery\s+day)\s*(?:$|[(:–—])/i.test(plan.title);
}

function isWorkoutCompleted(plan, date) {
  return plan.completedDates?.includes(date) ?? false;
}

function showPlans() {
  workspaceView.innerHTML = heading('TRAINING', 'Workout plans', 'Schedule routines and mark workouts complete as you finish them.') + `
    <div class="workspace-actions" id="plan-actions"><button class="primary" data-new-plan>＋ New plan</button></div>
    <div id="plan-editor"></div><div id="plan-list"></div>`;
  workspaceView.querySelector('[data-new-plan]').onclick = () => {
    editingPlan = {title: '', date: '', exercises: []};
    showPlanEditor();
    workspaceView.querySelector('#plan-editor input').focus();
  };
  installImportControls(workspaceView.querySelector('#plan-actions'));
  showRescheduleUndo(workspaceView.querySelector('#plan-actions'));
  const list = workspaceView.querySelector('#plan-list');
  const weekKey = plan => plan.imported.start + '/' + plan.imported.week;
  const imported = progress.plans.filter(plan => plan.imported).sort((a, b) => a.date.localeCompare(b.date));
  if (imported.length) {
    const weeks = new Map(imported.map(plan => [weekKey(plan), plan]));
    const today = dateKey(new Date());
    if (!weeks.has(selectedPlanWeek)) selectedPlanWeek = weekKey(imported.find(plan => plan.date >= today) ?? imported.at(-1));
    const label = document.createElement('label');
    label.textContent = 'Imported workout week';
    const select = document.createElement('select');
    for (const [key, plan] of weeks) {
      select.add(new Option('Week ' + plan.imported.week + ' · ' + formatDay(importDate(plan.imported.start, plan.imported.week, 1)), key));
    }
    select.value = selectedPlanWeek;
    select.onchange = () => { selectedPlanWeek = select.value; showPlans(); };
    label.append(select);
    workspaceView.querySelector('#plan-actions').append(label);
  }
  list.style.marginTop = '14px';
  if (!progress.plans.length) list.innerHTML = '<p class="empty">No workout plans yet. Add one to get started.</p>';
  progress.plans.filter(plan => !plan.imported || weekKey(plan) === selectedPlanWeek).forEach(plan => {
    const card = document.createElement('article');
    card.className = 'card workspace-card';
    card.innerHTML = `<h2></h2><div class="workspace-actions">
      <label class="plan-date">Workout date<input type="date" required></label>
      <button class="outline" type="button" data-complete>Complete workout</button>
      <button class="outline" data-missed>Missed</button><button class="outline" data-edit>Edit plan</button><button class="outline" data-delete>Delete plan</button>
      </div><small class="completion-status" role="status" hidden></small><div class="plan-items"></div>`;
    card.querySelector('h2').textContent = plan.title;
    if (plan.imported) {
      const details = document.createElement('details');
      details.className = 'plan-exercise';
      details.innerHTML = '<summary>Week and progression notes</summary><p></p><details><summary>Program notes</summary><p></p></details>';
      const {week, day, notes, phase} = plan.imported;
      const [current, program] = details.querySelectorAll('p');
      current.textContent = ['Week ' + week + ', Day ' + day, phase?.label, phase?.training, phase?.cardio, plan.planNotes].filter(Boolean).join(' · ');
      program.textContent = notes;
      card.querySelector('.plan-items').before(details);
    }
    const date = card.querySelector('input');
    date.value = workoutDates.get(plan.id) ?? (plan.date || dateKey(new Date()));
    const complete = card.querySelector('[data-complete]');
    const completedStatus = card.querySelector('.completion-status');
    const missed = card.querySelector('[data-missed]');
    if (plan.missedOn) {
      const status = document.createElement('small');
      status.className = 'move-status';
      status.textContent = 'Missed ' + formatDay(plan.missedOn) + ' · Rescheduled to ' + formatDay(plan.date);
      card.querySelector('.workspace-actions').after(status);
    }
    card.querySelector('[data-edit]').onclick = () => {
      editingPlan = plan;
      showPlanEditor();
      workspaceView.querySelector('#plan-editor input').focus();
    };
    card.querySelector('[data-delete]').onclick = () => {
      const message = plan.completedDates?.length ? 'Delete this plan and its workout completion history?' : 'Delete this plan?';
      if (confirm(message) && saveProgress({...progress, plans: progress.plans.filter(item => item.id !== plan.id)}, 'Workout plan deleted.')) {
        editingPlan = undefined;
        showPlans();
      }
    };
    function showWorkoutActions() {
      const today = dateKey(new Date());
      const scheduled = plan.date || today;
      const completed = isWorkoutCompleted(plan, date.value);
      complete.hidden = !date.value || date.value > today || isRestPlan(plan);
      complete.textContent = completed ? 'Undo completion' : 'Complete workout';
      completedStatus.hidden = !completed;
      completedStatus.textContent = completed ? 'Workout completed on ' + formatDay(date.value) + '.' : '';
      missed.hidden = date.value !== scheduled || scheduled > today || hasPlanActivity(plan, scheduled);
    }
    complete.onclick = () => {
      const day = date.value;
      const current = progress.plans.find(item => item.id === plan.id);
      if (!current || !day || day > dateKey(new Date()) || isRestPlan(current)) return;
      const completed = isWorkoutCompleted(current, day);
      const completedDates = completed
        ? current.completedDates.filter(item => item !== day)
        : [...(current.completedDates ?? []), day].sort();
      const updated = {...current, completedDates};
      const plans = progress.plans.map(item => item.id === current.id ? updated : item);
      if (saveProgress({...progress, plans}, completed ? 'Workout completion undone.' : 'Workout completed.')) {
        plan = updated;
        showWorkoutActions();
      }
    };
    missed.onclick = () => markMissed(plan);
    const items = card.querySelector('.plan-items');
    function showExercises() {
      items.replaceChildren();
      plan.exercises.forEach(exercise => {
        const id = [plan.id, exercise.id, date.value].join('/');
        const entry = records.find(item => item.id === id);
        const row = document.createElement('div');
        row.className = 'entry';
        row.innerHTML = '<div class="entry-info"><strong></strong><small></small></div><button class="outline"></button>';
        row.querySelector('strong').textContent = exercise.name;
        const target = exercise.target ? exercise.target + (exercise.unit === 'reps' && !/reps/i.test(exercise.target) ? ' reps' : '') : exercise.reps + ' reps';
        const load = exercise.weightTarget || (exercise.weight === '' ? '' : exercise.weight + ' kg');
        row.querySelector('small').textContent = [exercise.sets + ' sets × ' + target, load,
          exercise.rest && 'Rest ' + exercise.rest, exercise.notes, entry && 'Logged'].filter(Boolean).join(' · ');
        const history = exerciseHistoryText(exercise.name, date.value, exercise);
        if (history) {
          const previous = document.createElement('small');
          previous.className = 'exercise-history';
          previous.textContent = history;
          row.querySelector('.entry-info').append(previous);
        }
        const log = row.querySelector('button');
        log.textContent = entry ? 'Edit log' : 'Log exercise';
        log.disabled = !date.value || date.value > dateKey(new Date());
        log.onclick = () => openForm('training', entry, {...exercise, id, date: date.value});
        items.append(row);
      });
      if (date.value > dateKey(new Date())) {
        const hint = document.createElement('small');
        hint.textContent = 'You can log this workout on its scheduled day, or choose today to train early.';
        items.prepend(hint);
      }
    }
    date.onchange = () => {
      workoutDates.set(plan.id, date.value);
      showWorkoutActions();
      showExercises();
    };
    showWorkoutActions();
    showExercises();
    list.append(card);
  });
  if (editingPlan) showPlanEditor();
}

function showPlanEditor() {
  const editor = workspaceView.querySelector('#plan-editor');
  editor.innerHTML = `<article class="card workspace-card">
    <h2>${editingPlan.id ? 'Edit workout plan' : 'New workout plan'}</h2>
    <form class="workspace-form">
      <div class="inline-fields">
        <label>Plan name<input name="title" maxlength="100" placeholder="e.g. Full body A" required></label>
        <label>Schedule for (optional)<input name="date" type="date"></label>
      </div>
      ${editingPlan.imported ? '<label>Notes for this workout<textarea name="planNotes" rows="3"></textarea></label>' : ''}
      <div class="plan-rows"></div>
      <div class="workspace-actions"><button class="outline" type="button" data-more>＋ Add exercise</button>
      <button class="primary">Save plan</button><button class="outline" type="button" data-cancel>Cancel</button></div>
    </form>
  </article>`;
  const planForm = editor.querySelector('form');
  planForm.elements.title.value = editingPlan.title;
  planForm.elements.date.value = editingPlan.date;
  planForm.elements.date.required = Boolean(editingPlan.imported);
  if (editingPlan.imported) planForm.elements.planNotes.value = editingPlan.planNotes ?? '';
  const rows = editor.querySelector('.plan-rows');
  function addRow(exercise = {}) {
    const row = document.createElement('div');
    row.className = 'plan-exercise';
    row.dataset.id = exercise.id ?? crypto.randomUUID();
    row.innerHTML = `<div class="inline-fields">
      <label>Exercise name<input name="name" maxlength="100" required></label>
      <label>Sets<input name="sets" type="number" min="1" step="1" required></label>
      ${editingPlan.imported ? `<label>Reps, time, or steps<input name="target" required pattern=".*[0-9].*"></label>
      <label>Target weight<input name="weightTarget"></label>
      <label>Rest<input name="rest"></label>
      <label>Exercise notes<textarea name="notes" rows="2"></textarea></label>` : `
      <label>Reps<input name="reps" type="number" min="1" step="1" required></label>
      <label>Weight (kg)<input name="weight" type="number" min="0" step="any"></label>`}
      <button class="outline" type="button">Remove</button>
    </div>`;
    row.querySelectorAll('input,textarea').forEach(input => { input.value = exercise[input.name] ?? ''; });
    row.querySelector('button').onclick = () => {
      if (rows.children.length === 1) {
        announce('Keep at least one exercise in the plan.');
        return;
      }
      row.remove();
    };
    rows.append(row);
    return row;
  }
  if (editingPlan.exercises.length) editingPlan.exercises.forEach(addRow);
  else addRow();
  editor.querySelector('[data-more]').onclick = () => addRow().querySelector('input').focus();
  editor.querySelector('[data-cancel]').onclick = () => { editingPlan = undefined; showPlans(); };
  planForm.onsubmit = event => {
    event.preventDefault();
    const title = planForm.elements.title.value.trim();
    const exercises = [...rows.children].map(row => ({
      id: row.dataset.id,
      ...Object.fromEntries([...row.querySelectorAll('input,textarea')].map(input => [input.name, input.value.trim()])),
    }));
    if (!title || exercises.some(exercise => !exercise.name)) {
      announce('Enter a plan name and a name for each exercise.');
      return;
    }
    if (editingPlan.imported) exercises.forEach(exercise => Object.assign(exercise, {
      reps: firstNumber(exercise.target), unit: measureOf(exercise.target), weight: '',
    }));
    const plan = {...editingPlan, id: editingPlan.id ?? crypto.randomUUID(), title, date: planForm.elements.date.value, exercises};
    if (editingPlan.imported) plan.planNotes = planForm.elements.planNotes.value.trim();
    const updated = editingPlan.id ? progress.plans.map(item => item.id === plan.id ? plan : item) : [...progress.plans, plan];
    if (saveProgress({...progress, plans: updated}, 'Workout plan saved.')) {
      workoutDates.delete(plan.id);
      editingPlan = undefined;
      showPlans();
    }
  };
}

render();

let lastPlansDay = dateKey(new Date());
function refreshPlanDay() {
  const today = dateKey(new Date());
  if (today !== lastPlansDay && currentView() === 'plans' && !editingPlan && !document.querySelector('dialog[open]')) {
    showPlans();
    lastPlansDay = today;
  }
}
window.addEventListener('focus', refreshPlanDay);
document.addEventListener('visibilitychange', refreshPlanDay);
setInterval(refreshPlanDay, 60000);
