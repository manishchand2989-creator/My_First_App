'use strict';

function textLines(items) {
  const lines = [];
  for (const item of items.filter(item => item.str?.trim()).sort((a, b) => b.transform[5] - a.transform[5])) {
    const y = item.transform[5];
    if (!lines.length || Math.abs(lines.at(-1).y - y) > 2) lines.push({y, items: []});
    lines.at(-1).items.push({x: item.transform[4], text: item.str.trim()});
  }
  return lines.map(line => line.items.sort((a, b) => a.x - b.x));
}

const joinText = values => values.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

function columnsAt(line, headings) {
  const positions = headings.map(heading => line.find(item => item.text.startsWith(heading))?.x);
  return positions.every(Number.isFinite) ? positions : null;
}

function readColumns(line, positions) {
  const columns = positions.map(() => []);
  for (const item of line) {
    const column = positions.findLastIndex(position => item.x >= position - 3);
    if (column >= 0) columns[column].push(item.text);
  }
  return columns.map(joinText);
}

function parseWorkoutPages(pages) {
  const program = {days: [], phases: [], notes: '', weeks: 1};
  const intro = [];
  let day, exercise, phase, positions;
  let section = 'intro';
  for (const page of pages) {
    for (const line of page) {
      const text = joinText(line.map(item => item.text));
      if (/\bPage \d+ of \d+$/i.test(text)) continue;
      const heading = /^Week\s+(\d+),?\s+Day\s+(\d+)\s*[—–-]\s*(.+)$/i.exec(text);
      if (heading) {
        section = 'days';
        day = {week: Number(heading[1]), day: Number(heading[2]), title: heading[3], exercises: []};
        program.days.push(day);
        positions = exercise = undefined;
        continue;
      }
      if (/Phase Progression Rules/i.test(text)) {
        section = 'phases';
        positions = undefined;
        continue;
      }
      if (section === 'intro') {
        intro.push(text);
        const weeks = /\b(\d{1,2})\s+Weeks\b/i.exec(text);
        if (weeks && /Duration|Repeat/i.test(text)) program.weeks = Number(weeks[1]);
        continue;
      }
      const header = columnsAt(line, section === 'days'
        ? ['Exercise', 'Sets', 'Reps', 'Target', 'Rest', 'Notes']
        : ['Phase', 'Training Adjustment', 'Cardio']);
      if (header) {
        positions = header;
        continue;
      }
      if (!positions) continue;
      const cells = readColumns(line, positions);
      if (section === 'days') {
        const [name, sets, reps, weight, rest, notes] = cells;
        if (name && /^\d+$/.test(sets) && reps) {
          exercise = {name, sets, target: reps, weightTarget: weight, rest, notes};
          day.exercises.push(exercise);
        } else if (exercise && !sets) {
          for (const [field, value] of Object.entries({name, target: reps, weightTarget: weight, rest, notes})) {
            exercise[field] = joinText([exercise[field], value]);
          }
        } else if (text) throw new Error('An exercise row could not be read. Check the PDF table.');
      } else {
        const [label, training, cardio] = cells;
        if (/^Phase\s+\d+$/i.test(label)) {
          phase = {label, training, cardio};
          program.phases.push(phase);
        } else if (phase) {
          phase.label = joinText([phase.label, label]);
          phase.training = joinText([phase.training, training]);
          phase.cardio = joinText([phase.cardio, cardio]);
        }
      }
    }
  }
  if (!program.days.length || program.days.some(day => !day.exercises.length)) {
    throw new Error('No complete workout tables found. Use a selectable-text PDF with Week / Day headings and six exercise columns.');
  }
  const slots = new Set(program.days.map(day => day.week + ':' + day.day));
  if (slots.size !== program.days.length || program.days.some(day => day.day < 1 || day.day > 7 || day.week < 1 || day.week > 52)) {
    throw new Error('Check the PDF for repeated or invalid week and day headings.');
  }
  program.weeks = Math.max(program.weeks, ...program.days.map(day => day.week));
  program.notes = intro.join('\n');
  return program;
}

async function readWorkoutPDF(file) {
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose a PDF under 12 MB.');
  const bytes = await file.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  const pdfjs = await import('./vendor/build/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/build/pdf.worker.min.mjs', location.href).href;
  const task = pdfjs.getDocument({data: bytes, isEvalSupported: false, useSystemFonts: false, disableFontFace: true});
  task.onPassword = () => { void task.destroy(); };
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 60) throw new Error('Choose a PDF with 60 pages or fewer.');
    const pages = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      pages.push(textLines((await page.getTextContent()).items));
    }
    return {...parseWorkoutPages(pages), hash};
  } finally {
    await task.destroy();
  }
}

function importDate(start, week, day) {
  const date = new Date(start + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + (week - 1) * 7 + day - 1);
  return date.toISOString().slice(0, 10);
}

function measureOf(target) {
  if (/\bmin/i.test(target)) return 'minutes';
  if (/\bsec/i.test(target)) return 'seconds';
  if (/\bstep/i.test(target)) return 'steps';
  return 'reps';
}

function firstNumber(value) {
  return value.match(/[0-9][0-9,]*(?:\.\d+)?/)?.[0].replaceAll(',', '') ?? '';
}

function phaseForWeek(phases, week) {
  return phases.find(phase => {
    const range = /Weeks?\s*(\d+)\s*[–—-]\s*(\d+)/i.exec(phase.label);
    return range && week >= Number(range[1]) && week <= Number(range[2]);
  });
}

function buildImportedPlans(program, start) {
  const template = program.days.every(day => day.week === 1);
  const plans = [];
  for (let week = 1; week <= program.weeks; week++) {
    for (const day of program.days.filter(day => template || day.week === week)) {
      const date = importDate(start, week, day.day);
      const phase = phaseForWeek(program.phases, week);
      plans.push({
        id: 'pdf-' + program.hash + '-' + start + '-' + week + '-' + day.day,
        title: day.title,
        date,
        imported: {week, day: day.day, start, notes: program.notes, phase},
        exercises: day.exercises.map((exercise, index) => {
          let target = exercise.target;
          if (phase && measureOf(target) === 'minutes') {
            const minutes = /finisher/i.test(exercise.name)
              ? /\b\d+\s*[×x]\s*(\d+)\s*m\s+finishers/i.exec(phase.cardio)
              : day.day === 2 ? /\bDay 2\s*\(\s*(\d+)\s*m\b/i.exec(phase.cardio) : null;
            if (minutes && week > 4) target = minutes[1] + ' min';
          }
          return {
            ...exercise, target, id: String(index + 1), reps: firstNumber(target),
            weight: '',
            unit: measureOf(target),
          };
        }),
      });
    }
  }
  return plans;
}
