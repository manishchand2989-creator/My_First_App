'use strict';

function shiftPlanDate(date, offset) {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

function hasPlanLogs(plan, date) {
  return plan.exercises.some(exercise => records.some(record =>
    record.id === [plan.id, exercise.id, date].join('/')));
}

function proposeReschedule(plan) {
  const today = dateKey(new Date());
  const original = plan.date || today;
  if (original > today || hasPlanLogs(plan, original)) return null;

  const onDate = new Map();
  for (const item of progress.plans) {
    if (!item.date || item.id === plan.id) continue;
    if (!onDate.has(item.date)) onDate.set(item.date, []);
    onDate.get(item.date).push(item);
  }

  const moves = new Map();
  let next = shiftPlanDate(today, 1);
  while (onDate.get(next)?.some(item => hasPlanLogs(item, next))) next = shiftPlanDate(next, 1);
  moves.set(plan.id, {date: next, missedOn: original});
  let displaced = onDate.get(next) ?? [];
  while (displaced.length) {
    next = shiftPlanDate(next, 1);
    while (onDate.get(next)?.some(item => hasPlanLogs(item, next))) next = shiftPlanDate(next, 1);
    for (const item of displaced) moves.set(item.id, {date: next});
    displaced = onDate.get(next) ?? [];
  }
  return moves;
}

function markMissed(plan) {
  const moves = proposeReschedule(plan);
  if (!moves) return;
  const destination = moves.get(plan.id).date;
  const displaced = moves.size - 1;
  const message = 'Move ' + plan.title + ' to ' + formatDay(destination) + '?'
    + (displaced ? '\n' + displaced + ' scheduled ' + (displaced === 1 ? 'workout will' : 'workouts will') + ' also move to make room.' : '');
  if (!confirm(message)) return;
  const updated = progress.plans.map(item => moves.has(item.id) ? {...item, ...moves.get(item.id)} : item);
  if (saveProgress({...progress, plans: updated}, 'Workout moved to ' + formatDay(destination) + '.')) {
    for (const id of moves.keys()) workoutDates.delete(id);
    editingPlan = undefined;
    showPlans();
  }
}
