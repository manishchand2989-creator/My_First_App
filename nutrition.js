'use strict';

const foods = [
  [/^(a |an )?(banana|bananas)$/, 'medium banana', 118, 105, 1, 27, 0],
  [/^(apple|apples)$/, 'medium apple', 182, 95, 0, 25, 0],
  [/^(egg|eggs|boiled egg|boiled eggs)$/, 'large egg', 50, 78, 6, 1, 5],
  [/^(chicken breast|grilled chicken breast|cooked chicken breast)$/, '100 g cooked chicken breast', 100, 165, 31, 0, 4],
  [/^(rice|white rice|cooked rice|cooked white rice)$/, '100 g cooked white rice', 100, 130, 3, 28, 0],
  [/^(brown rice|cooked brown rice)$/, '100 g cooked brown rice', 100, 123, 3, 26, 1],
  [/^(pasta|cooked pasta|spaghetti)$/, '100 g cooked pasta', 100, 158, 6, 31, 1],
  [/^(oatmeal|porridge|cooked oats)$/, '100 g oatmeal cooked with water', 100, 71, 3, 12, 2],
  [/^(greek yogurt|plain greek yogurt)$/, '100 g plain nonfat Greek yogurt', 100, 59, 10, 4, 0],
  [/^(salmon|cooked salmon|grilled salmon)$/, '100 g cooked salmon', 100, 206, 22, 0, 12],
  [/^(avocado|avocados)$/, 'medium avocado (edible portion)', 150, 240, 3, 13, 22],
  [/^(bread|white bread|toast)$/, 'slice of white bread', 28, 75, 3, 14, 1],
  [/^(peanut butter)$/, 'tablespoon of peanut butter', 16, 94, 4, 3, 8],
  [/^(pizza|cheese pizza)$/, 'slice of cheese pizza', 107, 285, 12, 36, 10],
  [/^(broccoli|cooked broccoli)$/, '100 g cooked broccoli', 100, 35, 2, 7, 0],
  [/^(lentils|cooked lentils)$/, '100 g cooked lentils', 100, 116, 9, 20, 0],
  [/^(cheddar|cheddar cheese)$/, '28 g cheddar', 28, 114, 7, 1, 9],
  [/^(olive oil)$/, 'tablespoon olive oil', 14, 119, 0, 0, 14],
];

function localNutrition(name, portion) {
  const parts = name.toLowerCase().split(/\s*(?:,|\+|\band\b)\s*/).filter(Boolean);
  if (!parts.length) return null;
  const totals = [0, 0, 0, 0];
  const assumptions = [];
  for (const part of parts) {
    const quantity = parts.length === 1 && portion ? portion.toLowerCase() : part;
    const pattern = /^(\d+(?:\.\d+)?|\.\d+)\s*(kg\b|grams?\b|g\b|oz\b|slices?\b|tbsp\b|tablespoons?\b|servings?\b)?\s*/;
    const match = pattern.exec(quantity);
    if (parts.length === 1 && portion && !match) return null;
    if (parts.length === 1 && portion && quantity.slice(match[0].length).trim()) return null;
    const foodName = part.replace(pattern, '').trim();
    const food = foods.find(([pattern]) => pattern.test(foodName));
    if (!food) return null;
    const [, label, grams, ...nutrients] = food;
    const count = match ? Number(match[1]) : 1;
    const unit = match?.[2];
    if (!Number.isFinite(count) || count <= 0 || count > 10000) return null;
    if (unit?.startsWith('slice') && !label.startsWith('slice')) return null;
    if (/^(tbsp|tablespoon)/.test(unit ?? '') && !label.startsWith('tablespoon')) return null;
    const factor = unit === 'kg' ? count * 1000 / grams
      : unit === 'oz' ? count * 28.35 / grams
      : /^(grams?|g)$/.test(unit ?? '') ? count / grams
      : count;
    if (factor * grams > 10000) return null;
    nutrients.forEach((value, index) => { totals[index] += value * factor; });
    assumptions.push((Math.round(factor * grams) + ' g ' + label.replace(/^\d+ g /, '')));
  }
  const [calories, protein, carbs, fat] = totals.map(Math.round);
  return {calories, protein, carbs, fat, assumptions: assumptions.join(' + '), source: 'Food reference'};
}

document.addEventListener('entry-form', event => {
  const box = document.querySelector('#estimate');
  const {type, record} = event.detail;
  box.replaceChildren();
  box.savedEstimate = record?.estimate;
  if (type !== 'nutrition') return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'outline';
  button.textContent = 'Estimate calories and macros';
  const result = document.createElement('p');
  result.className = 'estimate-result';
  result.setAttribute('role', 'status');
  result.textContent = 'Include amounts for a better estimate, e.g. 150 g chicken breast + 100 g rice.';
  const show = value => {
    result.textContent = '≈ ' + value.calories + ' kcal · ' + value.protein + ' g protein · '
      + value.carbs + ' g carbs · ' + value.fat + ' g fat. ' + value.source + ' estimate for ' + value.assumptions + '.';
  };
  if (record?.estimate) show(record.estimate);
  button.onclick = async () => {
    const name = form.elements.name.value.trim();
    const portion = form.elements.portion.value.trim();
    if (!name) {
      result.textContent = 'Enter a food or meal first.';
      form.elements.name.focus();
      return;
    }
    button.disabled = true;
    result.textContent = 'Estimating…';
    let estimate;
    const endpoint = document.querySelector('meta[name=form-nutrition-api]')?.content;
    try {
      const response = endpoint && await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({name, portion}),
        signal: AbortSignal.timeout(18000),
      });
      if (response?.ok) estimate = await response.json();
    } catch {
      // The reference estimate is available even if the API is unreachable.
    }
    if (!button.isConnected || !dialog.open) return;
    button.disabled = false;
    if (name !== form.elements.name.value.trim() || portion !== form.elements.portion.value.trim()) {
      result.textContent = 'Food or portion changed. Tap Estimate again.';
      return;
    }
    estimate ??= localNutrition(name, portion);
    if (!estimate) {
      result.textContent = 'No estimate available for this meal. Try naming the ingredients and their amounts, or enter calories from the label.';
      return;
    }
    box.savedEstimate = {...estimate, name, portion};
    form.elements.calories.value = estimate.calories;
    show(estimate);
  };
  box.append(button, result);
});
