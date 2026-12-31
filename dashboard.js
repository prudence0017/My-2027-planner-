/* Overview: execution figures, goal forecasts and guardrails.
   Reads the planner's own records; its settings live in data.dash. */
const YEAR_START = "2027-01-01";
const YEAR_END = "2027-12-31";
const QUARTER_END = "2027-03-31";
const DAY_CHOICES = {
  daily: ["Every day", [0, 1, 2, 3, 4, 5, 6]],
  monthu: ["Monday to Thursday", [1, 2, 3, 4]],
  monthusat: ["Mon to Thu and Saturday", [1, 2, 3, 4, 6]],
  weekdays: ["Monday to Friday", [1, 2, 3, 4, 5]]
};

function dash() {
  const saved = data.dash && typeof data.dash === "object" ? data.dash : {};
  ["goals", "antiGoals", "antiHabits", "counters"].forEach((key) => {
    if (!Array.isArray(saved[key])) saved[key] = [];
  });
  data.dash = saved;
  return saved;
}

function keysBetween(start, end) {
  const keys = [];
  for (const date = dateFromKey(start); dateKey(date) <= end; date.setDate(date.getDate() + 1)) keys.push(dateKey(date));
  return keys;
}

// Chance of at least `need` successes in `tries`, with the rate learned from the log.
// The starting assumption is 6 days in 10, weighted like five logged days.
function chance(need, tries, hits, misses) {
  if (need <= 0) return 1;
  if (need > tries) return 0;
  const a = 3 + hits;
  const b = 2 + misses;
  let probability = 1; // probability of exactly zero successes, built up term by term
  for (let i = 0; i < tries; i += 1) probability *= (b + i) / (a + b + i);
  let total = 0;
  for (let k = 0; k <= tries; k += 1) {
    if (k >= need) total += probability;
    probability *= ((tries - k) / (k + 1)) * ((k + a) / (tries - k - 1 + b));
  }
  return Math.min(1, total);
}

function goalFigures(goal, today) {
  const habits = goal.habits.map((name) => data.habits.find((habit) => habit.name === name));
  const done = (key) => habits.every((habit) => habit?.days?.includes(key));
  const weekdays = (DAY_CHOICES[goal.days] || DAY_CHOICES.daily)[1];
  let hits = 0;
  let misses = 0;
  let left = 0;
  keysBetween(YEAR_START, QUARTER_END).forEach((key) => {
    if (!weekdays.includes(dateFromKey(key).getDay())) return;
    if (key <= today && done(key)) hits += 1;
    else if (key < today) misses += 1;
    else left += 1;
  });
  const need = goal.target - hits;
  return { hits, misses, left, need, probability: chance(need, left, hits, misses), missing: habits.some((habit) => !habit) };
}

function periodFigures(keys, weekStarts) {
  const inPeriod = new Set(keys);
  const dated = data.tasks.filter((task) => inPeriod.has(task.date));
  const listed = weekStarts.flatMap((key) => data.weeks[key]?.tasks || []);
  const total = dated.length + listed.length;
  const done = dated.filter((task) => task.status === "done").length + listed.filter((task) => task.done).length;
  return {
    total,
    done,
    rate: total ? Math.round(done / total * 100) : 0,
    checks: data.habits.reduce((sum, habit) => sum + (habit.days || []).filter((key) => inPeriod.has(key)).length, 0),
    focus: focusMinutes(keys)
  };
}

function minutesLabel(minutes) {
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

function percentLabel(probability) {
  return probability > 0.99 ? ">99%" : probability < 0.01 ? "<1%" : `${Math.round(probability * 100)}%`;
}

// Home: today's ticks, slips and a short forecast.
function renderHomeDash() {
  const settings = dash();
  const today = dateKey(new Date());
  const future = selectedDate > today;
  const names = [...new Set(settings.goals.flatMap((goal) => goal.habits).concat(data.habits.map((habit) => habit.name)))]
    .filter((name) => name !== "Morning prayer");
  el("dashToday").innerHTML = names.map((name) => {
    const habit = data.habits.find((item) => item.name === name);
    return habit ? `<label class="dash-check"><input type="checkbox" data-dash-habit="${escapeHtml(habit.id)}" ${habit.days?.includes(selectedDate) ? "checked" : ""} ${future ? "disabled" : ""}><span>${escapeHtml(name)}</span></label>` : "";
  }).join("") || '<p class="muted small">Your habits appear here. Open the full overview to load your setup file.</p>';
  el("dashSlips").innerHTML = settings.antiHabits.length ? '<p class="eyebrow dash-sub">SLIPPED? TAP IT</p>' + settings.antiHabits.map((item, index) => {
    const slipped = (item.slips || []).includes(selectedDate);
    return `<button type="button" class="dash-chip" data-slip="${index}" aria-pressed="${slipped}" ${future ? "disabled" : ""}>${escapeHtml(item.name)}</button>`;
  }).join("") : "";
  el("dashSummary").innerHTML = settings.goals.length ? settings.goals.map((goal) => {
    const figures = goalFigures(goal, today);
    return `<div class="dash-line dash-row"><span>${escapeHtml(goal.name)}</span><strong>${figures.need <= 0 ? "Done" : percentLabel(figures.probability)}</strong></div>`;
  }).join("") + (today < YEAR_START ? '<p class="muted small">Starting estimates until you log real days.</p>' : "")
    : '<p class="muted small">No goals yet.</p>';
}

function renderDashboard() {
  const settings = dash();
  const today = dateKey(new Date());
  const thisWeek = weekDays(today);
  const yearKeys = today < YEAR_START ? [] : keysBetween(YEAR_START, today < YEAR_END ? today : YEAR_END);
  const week = periodFigures(thisWeek, [weekKey(today)]);
  const year = periodFigures(yearKeys, [...new Set(yearKeys.map(weekKey))].filter((key) => key >= YEAR_START));
  const priorities = data.weeks[shiftWeek(today, -1)]?.top3 || [];
  const yearShare = Math.round(yearKeys.length / 365 * 100);
  const goalNames = [...new Set(settings.goals.flatMap((goal) => goal.habits))];

  const tile = (label, value, note) => `<div class="dash-tile"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
  const tiles = (figures) => `<div class="dash-tiles">
    ${tile("Tasks done", `${figures.done}/${figures.total}`, `${figures.rate}% complete`)}
    ${tile("Habit check-ins", figures.checks, "all habits")}
    ${tile("Focus time", minutesLabel(figures.focus), "logged")}
  </div>`;

  el("dashForecast").innerHTML = settings.goals.length ? settings.goals.map((goal, index) => {
    const figures = goalFigures(goal, today);
    const percent = percentLabel(figures.probability);
    const [verdict, tone] = figures.need <= 0 ? ["Done", "good"] : !(figures.hits + figures.misses) ? ["Starting estimate", "warn"] : figures.probability >= 0.7 ? ["On course", "good"] : figures.probability >= 0.35 ? ["Could go either way", "warn"] : ["Unlikely at this pace", "bad"];
    const detail = figures.missing ? "A habit for this goal was deleted. Remove the goal and add it again."
      : figures.need <= 0 ? "Target reached."
        : figures.need > figures.left ? "The target can no longer be reached this quarter."
          : `Need ${figures.need} of the ${figures.left} chances left.`;
    return `<div class="dash-goal">
      <div class="dash-line"><strong>${escapeHtml(goal.name)}</strong><button type="button" class="delete-btn" data-remove="goals" data-index="${index}" aria-label="Remove goal">×</button></div>
      <div class="dash-line"><b class="dash-percent ${tone}">${percent}</b><span class="dash-verdict ${tone}">${verdict}</span></div>
      <div class="dash-bar"><i style="width:${Math.min(100, figures.hits / goal.target * 100)}%"></i></div>
      <small class="muted">${figures.hits} of ${goal.target} days. ${detail}</small>
    </div>`;
  }).join("") : '<p class="muted small">No goals yet.</p>';
  el("dashForecastNote").textContent = today < YEAR_START
    ? "Starting estimates. They assume you show up about 6 days in 10 and change once you log real days from 1 January."
    : "Worked out from your ticks so far. A past day left unticked counts as missed.";
  el("dashHabitChoice").innerHTML = data.habits.map((habit) => `<option>${escapeHtml(habit.name)}</option>`).join("");

  el("dashCounters").innerHTML = settings.counters.map((counter, index) => `
    <div class="dash-line dash-row"><div><strong>${escapeHtml(counter.name)}</strong><small class="muted">${counter.have} of ${counter.target}</small></div>
      <div class="dash-steps"><button type="button" data-count="${index}" data-step="-1" aria-label="One fewer">−</button><button type="button" data-count="${index}" data-step="1" aria-label="One more">+</button></div></div>`).join("");

  el("dashAntiGoals").innerHTML = settings.antiGoals.length ? settings.antiGoals.map((item, index) => `
    <div class="dash-goal">
      <div class="dash-line"><strong>${escapeHtml(item.text)}</strong><button type="button" class="delete-btn" data-remove="antiGoals" data-index="${index}" aria-label="Remove anti-goal">×</button></div>
      ${item.guard ? `<small class="muted">Guardrail: ${escapeHtml(item.guard)}</small>` : ""}
      <button type="button" class="dash-status ${item.broken ? "bad" : "good"}" data-broken="${index}">${item.broken ? "Broken · tap when back on track" : "Holding · tap if broken"}</button>
    </div>`).join("") : '<p class="muted small">What must 2027 not turn into?</p>';

  el("dashAntiHabits").innerHTML = settings.antiHabits.length ? settings.antiHabits.map((item, index) => {
    const slips = [...(item.slips || [])].sort();
    const last = slips.at(-1);
    const recent = slips.filter((key) => (dateFromKey(today) - dateFromKey(key)) / 86400000 < 7).length;
    const note = !last ? "No slips logged" : last === today ? `Slipped today · ${recent} in 7 days`
      : `${Math.round((dateFromKey(today) - dateFromKey(last)) / 86400000)} days since the last · ${recent} in 7 days`;
    return `<div class="dash-line dash-row"><div><strong>${escapeHtml(item.name)}</strong><small class="muted">${note}</small></div>
      <div class="dash-steps"><button type="button" data-slip="${index}" aria-pressed="${last === today}">${last === today ? "Undo" : "Slipped"}</button><button type="button" class="delete-btn" data-remove="antiHabits" data-index="${index}" aria-label="Remove anti-habit">×</button></div></div>`;
  }).join("") : '<p class="muted small">Name the habits that pull you off course.</p>';

  el("dashWeek").innerHTML = tiles(week) + `<p class="eyebrow dash-sub">THIS WEEK'S TOP 3</p>` + (priorities.length
    ? `<ol class="morning-top3">${priorities.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>`
    : '<p class="muted small">Set these in last week\'s review on the Week screen.</p>');

  const months = Array.from({ length: 12 }, (_, month) => {
    const keys = keysBetween(dateKey(new Date(2027, month, 1)), dateKey(new Date(2027, month + 1, 0)));
    const inMonth = new Set(keys);
    const weeks = [...new Set(keys.map(weekKey))].filter((key) => key.slice(0, 7) === keys[0].slice(0, 7));
    const done = data.tasks.filter((task) => inMonth.has(task.date) && task.status === "done").length
      + weeks.flatMap((key) => data.weeks[key]?.tasks || []).filter((task) => task.done).length;
    return { name: dateFromKey(keys[0]).toLocaleDateString(undefined, { month: "short" }), keys, done };
  });
  const most = Math.max(1, ...months.map((month) => month.done));
  const tracked = goalNames.length ? data.habits.filter((habit) => goalNames.includes(habit.name)) : data.habits;
  el("dashYear").innerHTML = `
    <p class="muted small">${today < YEAR_START ? "2027 has not started yet." : `${yearShare}% of 2027 has passed.`}</p>
    <div class="dash-bar"><i style="width:${yearShare}%"></i></div>
    ${tiles(year)}
    <p class="eyebrow dash-sub">TASKS COMPLETED BY MONTH</p>
    <div class="dash-chart">${months.map((month) => `<div><span><i style="height:${month.done / most * 100}%"></i></span><b>${month.name.slice(0, 1)}</b><small>${month.done}</small></div>`).join("")}</div>
    <p class="eyebrow dash-sub">EVERY DAY OF 2027</p>
    <p class="muted small">Darker means more of your tracked habits done.</p>
    <div class="dash-months">${months.map((month) => `<div><b>${month.name}</b>${"<span></span>".repeat((dateFromKey(month.keys[0]).getDay() + 6) % 7)}${month.keys.map((key) => {
      const count = tracked.filter((habit) => habit.days?.includes(key)).length;
      const level = !count ? 0 : Math.ceil(count / tracked.length * 3);
      return `<i class="level-${level}${key === today ? " today" : ""}" title="${key}: ${count} done"></i>`;
    }).join("")}</div>`).join("")}</div>`;

  el("dashQuarters").innerHTML = data.quarters.map((quarter) => `
    <div class="dash-goal"><strong>Q${quarter.id} · ${escapeHtml(quarter.theme || quarterNames[quarter.id - 1])}</strong>
      <p class="dash-text">${escapeHtml(quarter.goal.trim() || "No objective yet")}</p>
      ${quarter.milestones.trim() ? `<details><summary>Milestones</summary><p class="dash-text">${escapeHtml(quarter.milestones.trim())}</p></details>` : ""}
    </div>`).join("");
}

// Adds what is missing from a setup file. Nothing already in the planner is replaced.
function mergeSetup(setup) {
  if (!setup || setup.dashboardSetup !== 1) throw new Error("Not a dashboard setup file.");
  const settings = dash();
  (setup.habits || []).forEach((name) => {
    if (!data.habits.some((habit) => habit.name === name)) data.habits.push({ id: createId(), name: String(name), days: [] });
  });
  const addNew = (list, items, field) => (items || []).forEach((item) => {
    if (!list.some((existing) => existing[field] === item[field])) list.push(item);
  });
  addNew(settings.goals, (setup.goals || []).map((goal) => ({ name: String(goal.name), habits: goal.habits.map(String), days: goal.days, target: Math.max(1, Number(goal.target) || 1) })), "name");
  addNew(settings.counters, (setup.counters || []).map((counter) => ({ name: String(counter.name), have: 0, target: Math.max(1, Number(counter.target) || 1) })), "name");
  addNew(settings.antiGoals, (setup.antiGoals || []).map((item) => ({ text: String(item.text), guard: String(item.guard || ""), broken: false })), "text");
  addNew(settings.antiHabits, (setup.antiHabits || []).map((name) => ({ name: String(name), slips: [] })), "name");
}

function saveDashboard() {
  persist();
  renderDashboard();
}

renderers.overview = renderDashboard;

function toggleSlip(index, key) {
  const item = dash().antiHabits[index];
  item.slips = item.slips || [];
  item.slips = item.slips.includes(key) ? item.slips.filter((value) => value !== key) : [...item.slips, key];
}

el("homeTicks").addEventListener("change", (event) => {
  const habit = data.habits.find((item) => item.id === event.target.dataset.dashHabit);
  if (!habit) return;
  habit.days = (habit.days || []).filter((key) => key !== selectedDate);
  if (event.target.checked) habit.days.push(selectedDate);
  persist();
  renderHomeDash();
});
el("homeTicks").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-slip]");
  if (!chip) return;
  toggleSlip(Number(chip.dataset.slip), selectedDate);
  persist();
  renderHomeDash();
});

el("view-overview").addEventListener("change", async (event) => {
  const target = event.target;
  if (target.id !== "dashSetupFile" || !target.files[0]) return;
  try {
    mergeSetup(JSON.parse(await target.files[0].text()));
    saveDashboard();
    toast("Setup added. Your entries are unchanged.");
  } catch (error) {
    console.error("Could not load the setup file.", error);
    toast("That is not a dashboard setup file");
  }
  target.value = "";
});

el("view-overview").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const settings = dash();
  const { remove, index, broken, slip, count, step } = button.dataset;
  if (remove) {
    if (!window.confirm("Remove this from your Overview?")) return;
    settings[remove].splice(Number(index), 1);
  } else if (broken) {
    settings.antiGoals[broken].broken = !settings.antiGoals[broken].broken;
  } else if (slip) {
    toggleSlip(Number(slip), dateKey(new Date()));
  } else if (count) {
    settings.counters[count].have = Math.max(0, settings.counters[count].have + Number(step));
  } else return;
  saveDashboard();
});

el("dashGoalForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const habit = el("dashHabitChoice").value;
  const target = Math.round(Number(el("dashTarget").value));
  if (!habit || !(target > 0)) {
    toast("Add a habit first, then choose a target");
    return;
  }
  dash().goals.push({ name: habit, habits: [habit], days: el("dashDays").value, target });
  event.target.reset();
  saveDashboard();
});
el("dashAntiGoalForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = el("dashAntiGoal").value.trim();
  if (!text) return;
  dash().antiGoals.push({ text, guard: el("dashGuard").value.trim(), broken: false });
  event.target.reset();
  saveDashboard();
});
el("dashAntiHabitForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = el("dashAntiHabit").value.trim();
  if (!name) return;
  dash().antiHabits.push({ name, slips: [] });
  event.target.reset();
  saveDashboard();
});
renderHomeDash();
