'use strict';

function installImportControls(container) {
  const button = document.createElement('button');
  button.className = 'outline';
  button.textContent = 'Import workout PDF';
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = '.pdf,application/pdf';
  file.hidden = true;
  button.onclick = () => file.click();
  file.onchange = async () => {
    const picked = file.files[0];
    file.value = '';
    if (!picked) return;
    button.disabled = true;
    button.textContent = 'Reading PDF…';
    try {
      const program = await readWorkoutPDF(picked);
      if (button.isConnected) showImportPreview(program);
    } catch (error) {
      announce(error.message || 'This PDF could not be read.');
    } finally {
      button.disabled = false;
      button.textContent = 'Import workout PDF';
    }
  };
  container.append(button, file);
}

function showImportPreview(program) {
  const modal = document.querySelector('#import-dialog');
  const review = modal.querySelector('form');
  review.innerHTML = `<div class="dialog-head"><h2 id="import-title">Review workout import</h2><button class="outline" type="button" data-close aria-label="Close">×</button></div>
    <div class="inline-fields"><label>Day 1 date<input name="start" type="date" required></label>
    <label>Weeks<input name="weeks" type="number" step="1" min="1" max="52" required></label></div>
    <p id="import-summary" aria-live="polite"></p>
    <div id="import-days"></div>
    <details><summary>Program notes and progression</summary><label>Program notes<textarea name="notes" rows="5"></textarea></label><div id="import-phases"></div></details>
    <button class="primary save" type="submit">Save scheduled workouts</button>`;
  const start = review.elements.start;
  const weeks = review.elements.weeks;
  start.value = dateKey(new Date());
  weeks.value = program.weeks;
  const minWeeks = Math.max(...program.days.map(day => day.week));
  weeks.min = minWeeks;
  if (minWeeks > 1) weeks.max = minWeeks;
  review.elements.notes.value = program.notes;

  function updateSummary() {
    if (!start.validity.valid || !weeks.validity.valid) return;
    const updated = buildImportedPlans({...program, weeks: Number(weeks.value)}, start.value);
    const dates = updated.map(plan => plan.date).sort();
    review.querySelector('#import-summary').textContent = updated.length + ' scheduled days · '
      + formatDay(dates[0]) + ' through ' + formatDay(dates.at(-1))
      + '. Edits to a repeating day apply to each week. You can edit an individual date after saving.';
  }
  start.oninput = weeks.oninput = updateSummary;
  updateSummary();
  const dayList = review.querySelector('#import-days');
  const phaseList = review.querySelector('#import-phases');
  const bind = (root, item) => {
    root.querySelectorAll('input,textarea').forEach(input => {
      input.value = item[input.name];
      input.oninput = () => { item[input.name] = input.value; };
    });
  };
  program.days.forEach(day => {
    const group = document.createElement('details');
    group.className = 'plan-exercise';
    group.innerHTML = '<summary></summary><label>Workout name<input name="title" required maxlength="160"></label>';
    const label = 'Week ' + day.week + ', Day ' + day.day + ' · ';
    group.querySelector('summary').textContent = label + day.title;
    bind(group, day);
    group.querySelector('input').addEventListener('input', () => { group.querySelector('summary').textContent = label + day.title; });
    day.exercises.forEach(exercise => {
      const editor = document.createElement('div');
      editor.className = 'plan-exercise';
      editor.innerHTML = `<label>Exercise name<input name="name" required maxlength="160"></label>
        <div class="inline-fields"><label>Sets<input name="sets" type="number" min="1" step="1" required></label>
        <label>Reps, time, or steps<input name="target" required pattern=".*[0-9].*"></label>
        <label>Target weight<input name="weightTarget"></label><label>Rest<input name="rest"></label></div>
        <label>Exercise notes<textarea name="notes" rows="2"></textarea></label>`;
      bind(editor, exercise);
      group.append(editor);
    });
    dayList.append(group);
  });
  program.phases.forEach(phase => {
    const editor = document.createElement('div');
    editor.className = 'plan-exercise';
    editor.innerHTML = '<label>Phase and week range<input name="label" required></label><label>Training adjustments<textarea name="training" rows="3"></textarea></label><label>Cardio and targets<textarea name="cardio" rows="3"></textarea></label>';
    bind(editor, phase);
    phaseList.append(editor);
  });
  review.addEventListener('invalid', event => {
    let details = event.target.closest('details');
    while (details) {
      details.open = true;
      details = details.parentElement.closest('details');
    }
  }, true);
  review.querySelector('[data-close]').onclick = () => modal.close();
  review.onsubmit = event => {
    event.preventDefault();
    program.notes = review.elements.notes.value;
    program.weeks = Number(weeks.value);
    const existing = new Set(progress.plans.map(plan => plan.id));
    const newPlans = buildImportedPlans(program, start.value).filter(plan => !existing.has(plan.id));
    if (!newPlans.length) {
      announce('This PDF and start date are already in your plans.');
      modal.close();
      return;
    }
    if (saveProgress({...progress, plans: [...progress.plans, ...newPlans]}, newPlans.length + ' workout days added.')) {
      selectedPlanWeek = start.value + '/1';
      modal.close();
      showPlans();
    }
  };
  modal.showModal();
}
