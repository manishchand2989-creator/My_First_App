# Form Fitness Journal

Form tracks exercises, workout plans, meals, water, and weigh-ins. It includes a weight history chart, BMI calculator, and built-in nutrition estimates for common foods.

## Publish from GitHub

1. Create a repository named `form` and initialize it with a README so it has a `main` branch. For the simplest GitHub Pages setup, choose a public repository. The repository contains app code. Your journal entries are stored in the browser you use.
2. Unzip the Form source bundle. Upload the **contents** of the extracted folder to the top level of the repository. Open **Add file → Upload files** in GitHub and commit the upload. Check that `index.html` is visible beside `README.md`.
3. Open **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**, select **main** and **/ (root)**, then save.
4. When GitHub finishes deployment, use **Visit site** in Pages settings. The address for a repository named `form` typically looks like `https://YOUR-USERNAME.github.io/form/`.

## Add Form to your iPhone

1. Open the published address in **Safari** while online.
2. Tap **Share → Add to Home Screen**, turn on **Open as Web App** if the option appears, then tap **Add**.
3. Open **Form** from its new icon while online once so it can cache the app. After setup, you can log entries offline.

Your entries stay in the app on that device. Use **Journal backup → Export backup** and save the JSON file in Files to keep a copy. To move from a preview or another browser, export a backup there, open Form from the new Home Screen icon, and use **Import backup**. Import keeps existing entries when an ID or weigh-in date overlaps. Keep backup files private.

## Optional OpenAI estimates

GitHub Pages serves the static app and its built-in nutrition estimates. To use OpenAI, run the included Python server on a host that can run Python, with the key provided through its server-side secret settings as `OPENAI_API_KEY`. Never commit the key or put it in JavaScript. Enable the endpoint by adding this tag to the HTML head when serving through that backend:

```html
<meta name="form-nutrition-api" content="./api/nutrition">
```

Run `python3 tools/server.py` for local testing on port 3000. Use an authenticated host for the server before making the API-enabled version reachable online. OpenAI estimates send the food description and portion to the API when you tap Estimate. For offline use, Form falls back to its built-in food estimates.

## Update an existing Form installation

1. From the existing Form Home Screen icon, export a backup under **Journal backup**. Save that file privately.
2. Extract this release. In the **same GitHub repository and publishing branch**, upload the extracted files and folders over your current files. Keep `index.html` at the repository root and keep both `.mjs` files inside `vendor/build/`.
3. After the Pages deployment finishes, reopen Form online using the same Home Screen icon. If the Plans tab still looks like the previous version, close and reopen Form after the new page has loaded.
4. Open **Plans → Import workout PDF**. Choose a PDF with selectable text and tables headed `Week 1, Day 1 — Workout Name` and columns Exercise, Sets, Reps, Target Weight, Rest, and Notes. For the example 12-week plan, choose **December 10, 2026** as Day 1. Review the parsed days and progression notes, make any changes, then save. Use the week selector and **Edit plan** to change an individual scheduled session.

Form reads PDF files on your device. Scan-only PDFs and arbitrary table layouts are outside this import format. The app preserves rep ranges, timed and step targets, load ranges, rest, and exercise and phase notes. For the source plan it applies explicitly listed later-phase treadmill durations. Conditional changes such as a fatigue-based deload and changes to working weights remain visible as guidance so you can decide when to make them.

## Missed workouts and daily reminders

Open **Plans** and tap **Missed** on a workout due today or earlier with no linked logs. Review the confirmation before moving it. Form moves it to tomorrow and shifts pending workouts to make room. If a day is occupied by a workout with linked logs, Form moves around it. A workout with linked logs keeps its scheduled date.

From **Overview → Thoughts & reminders**, paste one thought per line, then save. Form shows one thought per day in shuffled order and cycles through the whole list before repeating. The starter thoughts appear until you add your own. The backup includes your custom thoughts and reminder time.

To get alerts when Form is closed, choose a time and select **Download calendar reminders**. Import the .ics file into Apple Calendar or iCloud Calendar on a Mac, then let that calendar sync to your iPhone. Use a separate calendar called Form Reminders if you want to delete or replace the batch easily. The file schedules alerts for the next 100 days. Generate a fresh file when you change the thoughts or time, or when the batch ends. GitHub Pages hosts Form's files and has no push-notification server.

Use **Plans → Undo last Missed** to restore the most recent move and all dates it shifted, even after reopening Form. Form preserves logs and checks for later schedule changes before restoring. Moves made with older versions have no undo record.

Under **Overview → Thoughts & reminders**, use **Import thoughts (.txt)** for a plain text list with one thought per line. Numbered lists work too. Review the list and tap **Save thoughts**. The quotes are saved in your journal on your device.

## Completion, exercise history, and sleep

Use **Plans → Complete workout** on a workout you finished. Form counts its completion in **Sleep & Training** even if you have no exercise entries. For a strength exercise, the Plans row and logging form show the max weight you actually logged on the most recent prior day with a matching exercise name. An optional 1 kg increase is shown for supported rep targets when the previous max was at least 20 kg and the previous sets and reps met the current target.

Open **Sleep & Training → Import or enter sleep** to add sleep. On the iPhone, open **Apple Health**, tap your profile picture, then **Export All Health Data**. Save the ZIP to Files and select it in Form. If your browser requests XML, unzip the export and select `export.xml`. Form reads asleep intervals and stores daily totals in the browser. The trends show sleep duration, consistency, and workouts completed over four weeks. Repeat the export and import for newer nights. You can also enter sleep manually.

The **Hydration** tab has a configurable quick-add starting at **300 mL**. New water entries show the time you logged them. On the Overview, tap the arrow beside **Thought of the day** to browse the shuffled list. Your daily pick resets when the date changes.

## BMI and weight goals

In **Progress → BMI calculator**, enter your height, current weight, and age in years. You can also set a goal weight to see its BMI and how far it is from your current weight. Form remembers your height, age, and goal. The latest weigh-in fills the current weight field when available.

From age 20 onward, Form compares current BMI and goal BMI with the CDC adult screening categories. For ages 2–19, BMI interpretation uses age- and sex-specific growth charts. BMI is one screening measure and does not directly measure body fat or muscle. Any reference weight range is calculated from the adult BMI cutoffs and your height. You choose your own goal.
