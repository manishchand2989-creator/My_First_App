'use strict';

const exportButton = document.querySelector('#export-journal');
const importButton = document.querySelector('#import-journal');
const backupFile = document.querySelector('#backup-file');

exportButton.onclick = () => {
  const blob = new Blob([JSON.stringify({version: 1, records, progress}, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'form-backup-' + dateKey(new Date()) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

const isDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isId = value => typeof value === 'string' && value.length > 0;
const isText = value => typeof value === 'string';
const nonnegative = value => (typeof value === 'number' || typeof value === 'string')
  && Number.isFinite(Number(value)) && Number(value) >= 0;
const positive = value => nonnegative(value) && Number(value) > 0;
const exerciseValid = entry => isText(entry?.name) && positive(entry.sets) && positive(entry.reps) && nonnegative(entry.weight);
const nutritionValid = entry => isText(entry.name) && isText(entry.portion) && nonnegative(entry.calories)
  && (!entry.estimate || ['calories', 'protein', 'carbs', 'fat'].every(field => nonnegative(entry.estimate[field])));
const recordValid = entry => isId(entry?.id) && isDate(entry.date)
  && (entry.type === 'training' && exerciseValid(entry)
      || entry.type === 'nutrition' && nutritionValid(entry)
      || entry.type === 'hydration' && positive(entry.ml));
const planValid = plan => isId(plan?.id) && isText(plan.title) && (plan.date === '' || isDate(plan.date))
  && Array.isArray(plan.exercises) && plan.exercises.every(exercise => exerciseValid(exercise) && isId(exercise.id));

function mergeBackup(saved, incoming, field) {
  return [...new Map([...incoming, ...saved].map(item => [item[field], item])).values()];
}

importButton.onclick = () => backupFile.click();
backupFile.onchange = async () => {
  const file = backupFile.files[0];
  backupFile.value = '';
  if (!file) return;
  let backup;
  try {
    backup = JSON.parse(await file.text());
    const data = backup?.progress;
    if (backup?.version !== 1 || !Array.isArray(backup.records) || !backup.records.every(recordValid)
      || !Array.isArray(data?.weights) || !data.weights.every(entry => isDate(entry?.date) && positive(entry.kg))
      || !Array.isArray(data.plans) || !data.plans.every(planValid) || !nonnegative(data.height)
      || (data.thoughts !== undefined && (!Array.isArray(data.thoughts) || data.thoughts.length > 500
        || !data.thoughts.every(quote => typeof quote === 'string' && quote.length <= 500)))
      || (data.reminderTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.reminderTime))) {
      throw new Error('Invalid backup');
    }
  } catch {
    announce('Choose a valid Form backup file.');
    return;
  }
  const nextRecords = mergeBackup(records, backup.records, 'id');
  const nextProgress = {
    weights: mergeBackup(progress.weights, backup.progress.weights, 'date'),
    plans: mergeBackup(progress.plans, backup.progress.plans, 'id'),
    height: progress.height || backup.progress.height,
    thoughts: progress.thoughts ?? backup.progress.thoughts,
    reminderTime: progress.reminderTime ?? backup.progress.reminderTime,
  };
  if (saveProgress(nextProgress, 'Progress imported.')) {
    persist(nextRecords, 'Journal backup imported.');
    showDailyThought();
  }
};
