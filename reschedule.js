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

function hasPlanActivity(plan, date) {
  return isWorkoutCompleted(plan, date) || hasPlanLogs(plan, date);
}

function proposeReschedule(plan) {
  const today = dateKey(new Date());
  const original = plan.date || today;
  if (original > today || hasPlanActivity(plan, original)) return null;

  const onDate = new Map();
  for (const item of progress.plans) {
    if (!item.date || item.id === plan.id) continue;
    if (!onDate.has(item.date)) onDate.set(item.date, []);
    onDate.get(item.date).push(item);
  }

  const moves = new Map();
  let next = shiftPlanDate(today, 1);
  while (onDate.get(next)?.some(item => hasPlanActivity(item, next))) next = shiftPlanDate(next, 1);
  moves.set(plan.id, {date: next, missedOn: original});
  let displaced = onDate.get(next) ?? [];
  while (displaced.length) {
    next = shiftPlanDate(next, 1);
    while (onDate.get(next)?.some(item => hasPlanActivity(item, next))) next = shiftPlanDate(next, 1);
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
  const previous = progress.plans.filter(item => moves.has(item.id)).map(item => ({
    id: item.id, date: item.date, missedOn: item.missedOn, movedTo: moves.get(item.id).date,
  }));
  const originalDates = new Set(previous.map(item => item.date).filter(Boolean));
  const neighbors = progress.plans.filter(item => originalDates.has(item.date) && !moves.has(item.id))
    .map(item => item.id);
  const lastScheduleMove = {previous, neighbors};
  if (saveProgress({...progress, plans: updated, lastScheduleMove}, 'Workout moved to ' + formatDay(destination) + '.')) {
    for (const id of moves.keys()) workoutDates.delete(id);
    editingPlan = undefined;
    showPlans();
  }
}

function showRescheduleUndo(container) {
  const move = progress.lastScheduleMove;
  if (!move) return;

  const restore = new Map(move.previous.map(item => [item.id, item]));
  const allowed = new Set([...restore.keys(), ...move.neighbors]);
  const dates = new Set(move.previous.map(item => item.date).filter(Boolean));
  const button = document.createElement('button');
  button.className = 'outline';
  button.textContent = 'Undo last Missed';
  button.onclick = () => {
    const changed = move.previous.some(item => {
      const current = progress.plans.find(plan => plan.id === item.id);
      return !current || current.date !== item.movedTo || hasPlanActivity(current, current.date);
    });
    const occupied = progress.plans.some(plan => dates.has(plan.date) && !allowed.has(plan.id));
    if (changed || occupied) {
      announce('This move can no longer be undone automatically. Use Edit plan to adjust the dates.');
      return;
    }
    const plans = progress.plans.map(plan => {
      const original = restore.get(plan.id);
      return original ? {...plan, date: original.date, missedOn: original.missedOn} : plan;
    });
    if (saveProgress({...progress, plans, lastScheduleMove: null}, 'Original workout dates restored.')) {
      for (const id of restore.keys()) workoutDates.delete(id);
      editingPlan = undefined;
      showPlans();
    }
  };
  container.append(button);
}
