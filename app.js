const KEY = "thesteward.v1";
const quarterNames = ["January – March", "April – June", "July – September", "October – December"];
let selectedDate = dateKey(new Date());
let selectedQuarter = 1;
let taskFilter = "todo";
let dataLoadError = false;
let focusSeconds = 25 * 60;
let focusInterval = null;
let editingTaskId = "";

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isDateKey(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function dateFromKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function weekKey(key) {
  const monday = dateFromKey(key);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return dateKey(monday);
}

function blank() {
  return {
    days: {},
    tasks: [],
    brainDump: [],
    quarters: [1, 2, 3, 4].map((id) => ({
      id,
      theme: ["Foundation", "Development", "Expansion", "Consolidation"][id - 1],
      goal: "",
      measure: "",
      lead: "",
      milestones: ""
    })),
    weeks: {},
    habits: [],
    journal: [],
    compass: { mission: "", values: "", vision: "" }
  };
}

function normalize(saved) {
  const base = blank();
  const normalized = { ...base, ...saved };
  const savedDays = saved.days && typeof saved.days === "object" ? saved.days : {};
  normalized.days = Object.fromEntries(Object.entries(savedDays).map(([key, value]) => {
    const savedDay = value && typeof value === "object" ? value : {};
    const priorities = Array.isArray(savedDay.big) ? savedDay.big.slice(0, 3) : [];
    return [key, {
      intention: "",
      avoid: "",
      reviewWin: "",
      reviewMiss: "",
      reviewLearn: "",
      ...savedDay,
      big: [...priorities, "", "", ""].slice(0, 3),
      unlockItemId: typeof savedDay.unlockItemId === "string" ? savedDay.unlockItemId : "",
      unlockTaskId: typeof savedDay.unlockTaskId === "string" ? savedDay.unlockTaskId : "",
      energyPeak: typeof savedDay.energyPeak === "string" ? savedDay.energyPeak : "09:00",
      bufferMinutes: [10, 15, 20].includes(savedDay.bufferMinutes) ? savedDay.bufferMinutes : 15,
      schedule: Array.isArray(savedDay.schedule) ? savedDay.schedule : null
    }];
  }));
  normalized.tasks = Array.isArray(saved.tasks) ? saved.tasks.map((task) => {
    const status = ["todo", "in-progress", "done"].includes(task.status)
      ? task.status
      : task.done ? "done" : "todo";
    return { ...task, status, done: status === "done" };
  }) : [];
  normalized.brainDump = Array.isArray(saved.brainDump) ? saved.brainDump : [];
  normalized.habits = Array.isArray(saved.habits) ? saved.habits : [];
  normalized.journal = Array.isArray(saved.journal) ? saved.journal : [];
  normalized.quarters = base.quarters.map((quarter) => ({
    ...quarter,
    ...(Array.isArray(saved.quarters)
      ? saved.quarters.find((savedQuarter) => savedQuarter.id === quarter.id) || {}
      : {})
  }));
  normalized.quarters.forEach((quarter) => {
    const typed = (quarter.quests || []).map((quest) => quest.text).filter(Boolean);
    if (typed.length) quarter.goal = [quarter.goal, ...typed].filter(Boolean).join("\n");
    delete quarter.quests;
  });
  normalized.compass = { ...base.compass, ...(saved.compass || {}) };
  normalized.weeks = saved.weeks && typeof saved.weeks === "object" ? saved.weeks : {};

  if (saved.weekly && !Object.keys(normalized.weeks).length) {
    const key = weekKey(dateKey(new Date()));
    normalized.weeks[key] = {
      roles: saved.weekly,
      win: saved.weekWin || "",
      change: saved.weekChange || "",
      tasks: []
    };
  }
  Object.values(normalized.weeks).forEach((week) => {
    week.roles = week.roles && typeof week.roles === "object" ? week.roles : {};
    week.tasks = Array.isArray(week.tasks) ? week.tasks : [];
    week.top3 = Array.isArray(week.top3) ? week.top3 : [];
  });
  return normalized;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("Invalid saved planner data");
    return normalize(saved);
  } catch (error) {
    console.error("Could not read saved planner data.", error);
    dataLoadError = true;
    try {
      localStorage.setItem(`${KEY}.unreadable`, localStorage.getItem(KEY));
    } catch (copyError) {
      console.error("Could not keep a copy of the unreadable data.", copyError);
    }
    return blank();
  }
}

let data = load();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error("Could not save planner data.", error);
    toast("Could not save. Check your device storage.");
    return false;
  }
}

function toast(message) {
  const element = el("toast");
  element.textContent = message;
  element.classList.add("show");
  window.setTimeout(() => element.classList.remove("show"), 2200);
}

function day(key = selectedDate) {
  if (!data.days[key]) {
    data.days[key] = {
      intention: "",
      avoid: "",
      big: ["", "", ""],
      reviewWin: "",
      reviewMiss: "",
      reviewLearn: "",
      unlockItemId: "",
      unlockTaskId: "",
      energyPeak: "09:00",
      bufferMinutes: 15,
      schedule: null
    };
  }
  return data.days[key];
}

function el(id) {
  return document.getElementById(id);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function createId() {
  return globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function renderBackupReminder() {
  const hasContent = data.tasks.length || data.habits.length || data.journal.length;
  const since = data.lastBackup || data.backupSince;
  const age = since ? (dateFromKey(dateKey(new Date())) - dateFromKey(since)) / 86400000 : 0;
  el("backupReminder").hidden = !(hasContent && age >= 14);
}

function shiftWeek(key, weeks) {
  const monday = dateFromKey(weekKey(key));
  monday.setDate(monday.getDate() + weeks * 7);
  return dateKey(monday);
}

function focusMinutes(keys) {
  return Math.floor(keys.reduce((total, key) => total + (data.days[key]?.focusSeconds || 0), 0) / 60);
}

function weekDays(key) {
  const monday = dateFromKey(weekKey(key));
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(date.getDate() + index);
    return dateKey(date);
  });
}

// Set in last week's review, so they are this week's priorities.
function renderMorning() {
  const top3 = data.weeks[shiftWeek(selectedDate, -1)]?.top3 || [];
  el("weekTop3").innerHTML = top3.length
    ? top3.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
    : '<li class="muted">Set these in your weekly review.</li>';
  el("mainThing").value = day().big[0];
  renderFocusTotals();
}

function renderFocusTotals() {
  el("focusTotals").textContent = `${focusMinutes([selectedDate])} min this day · ${focusMinutes(weekDays(selectedDate))} min this week`;
}

function renderWeekEvidence() {
  const days = weekDays(selectedDate);
  const done = data.tasks.filter((task) => days.includes(task.date) && task.status === "done").length;
  el("weekEvidence").textContent = `This week: ${done} ${done === 1 ? "task" : "tasks"} done, ${focusMinutes(days)} minutes of focus logged.`;
}

const routineSteps = [["prayer", "Prayer"], ["learning", "Learning or reading"], ["planning", "Planning or execution"]];
let routineInterval = null;

function setRoutine(key, step, done) {
  day(key).routine = { ...day(key).routine, [step]: done };
  // The routine's Prayer tick and the "Morning prayer" habit are the same thing.
  const habit = step === "prayer" && data.habits.find((item) => item.name === "Morning prayer");
  if (habit) habit.days = done ? [...new Set([...(habit.days || []), key])] : (habit.days || []).filter((value) => value !== key);
  persist();
}

function matchRoutine(habit, key) {
  if (habit.name === "Morning prayer") day(key).routine = { ...day(key).routine, prayer: habit.days.includes(key) };
}

function routineLabel(step) {
  if (data.routineTimer?.step !== step) return "Start 20 min";
  const seconds = Math.max(0, Math.ceil((data.routineTimer.endsAt - Date.now()) / 1000));
  return `Stop ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function renderRoutine() {
  const prayer = data.habits.find((item) => item.name === "Morning prayer");
  if (prayer?.days?.includes(selectedDate) && !day().routine?.prayer) day().routine = { ...day().routine, prayer: true };
  const complete = new Set(Object.keys(data.days).filter((key) => routineSteps.every(([step]) => data.days[key].routine?.[step])));
  const streak = habitStreak(complete);
  el("routineStreak").textContent = streak ? `${streak}-day streak` : "Finish all three to start a streak.";
  el("routineList").innerHTML = routineSteps.map(([step, name]) => `
    <div class="routine-row">
      <label><input type="checkbox" data-routine="${step}" ${day().routine?.[step] ? "checked" : ""}><span>${name}</span></label>
      <button type="button" class="secondary-button" data-routine-timer="${step}">${routineLabel(step)}</button>
    </div>`).join("");
}

// Ticks the step when its 20 minutes are up, even if the app was closed.
function tickRoutine() {
  const timer = data.routineTimer;
  if (!timer) {
    window.clearInterval(routineInterval);
    routineInterval = null;
    return;
  }
  if (Date.now() >= timer.endsAt) {
    delete data.routineTimer;
    setRoutine(timer.date, timer.step, true);
    chime();
    syncWakeLock();
    toast("20 minutes done. On to the next.");
    renderRoutine();
    return;
  }
  const button = document.querySelector(`[data-routine-timer="${timer.step}"]`);
  if (button) button.textContent = routineLabel(timer.step);
}

function startRoutineTicking() {
  if (!routineInterval) routineInterval = window.setInterval(tickRoutine, 500);
}

let audioContext = null;
let wakeLock = null;

// Browsers only allow sound that was set up by a tap.
function prepareChime() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  audioContext = audioContext || new Audio();
  audioContext.resume();
}

function chime() {
  navigator.vibrate?.([300, 150, 300]);
  if (!audioContext) return;
  [0, 0.4, 0.8].forEach((delay) => {
    const tone = audioContext.createOscillator();
    const volume = audioContext.createGain();
    const start = audioContext.currentTime + delay;
    tone.frequency.value = 660;
    volume.gain.setValueAtTime(0.25, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
    tone.connect(volume).connect(audioContext.destination);
    tone.start(start);
    tone.stop(start + 0.35);
  });
}

async function syncWakeLock() {
  const running = Boolean(data.routineTimer || data.sprint);
  try {
    if (running && (!wakeLock || wakeLock.released) && document.visibilityState === "visible") {
      wakeLock = await navigator.wakeLock?.request("screen");
    } else if (!running && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (error) {
    console.error("Could not keep the screen on.", error);
  }
}

// An app left open overnight should move on to the new day.
let knownToday = dateKey(new Date());
function refreshDay() {
  const today = dateKey(new Date());
  if (today === knownToday) return;
  if (selectedDate === knownToday) selectedDate = today;
  knownToday = today;
  renderToday();
  renderWeek();
  renderProgress();
}

function renderToday() {
  renderRoutine();
  renderBackupReminder();
  const current = day();
  const date = dateFromKey(selectedDate);
  const hour = new Date().getHours();
  el("greetingDay").textContent = hour < 12 ? "GOOD MORNING" : hour < 17 ? "GOOD AFTERNOON" : "GOOD EVENING";
  el("todayDate").textContent = date.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).toUpperCase();
  el("selectedDate").value = selectedDate;
  el("jumpToday").hidden = selectedDate === dateKey(new Date());
  el("reviewWin").value = current.reviewWin;
  el("reviewMiss").value = current.reviewMiss;
  el("reviewLearn").value = current.reviewLearn;
  el("energyPeak").value = current.energyPeak;
  el("scheduleBuffer").value = String(current.bufferMinutes);
  renderDateStrip();
  renderMorning();
  const allTasks = data.tasks.filter((task) => task.date === selectedDate);
  renderCarryovers();
  const counts = {
    todo: allTasks.filter((task) => task.status === "todo").length,
    doing: allTasks.filter((task) => task.status === "in-progress").length,
    done: allTasks.filter((task) => task.status === "done").length
  };
  el("filterTodoCount").textContent = counts.todo;
  el("filterDoingCount").textContent = counts.doing;
  el("filterDoneCount").textContent = counts.done;
  const totalDone = counts.todo + counts.doing + counts.done;
  const progress = totalDone ? Math.round(counts.done / totalDone * 100) : 0;
  el("dayScore").textContent = totalDone ? `${progress}%` : "—";
  if (!totalDone) el("progressNote").textContent = "A clear slate. Add one small win.";
  else if (progress === 100) el("progressNote").textContent = "All done. Take a breath.";
  else if (progress > 0) el("progressNote").textContent = "Keep your pace. One step at a time.";
  else el("progressNote").textContent = "Start with one small win.";
  el("dayScore").parentElement.setAttribute("aria-label", totalDone ? `Daily completion progress: ${progress}%` : "No tasks today");
  el("progressRingFill").style.strokeDashoffset = String(264 - (264 * progress / 100));

  const visibleTasks = allTasks
    .filter((task) => taskFilter === "all" || task.status === taskFilter)
    .sort((a, b) => (a.dueTime || "99:99").localeCompare(b.dueTime || "99:99"));
  el("taskList").innerHTML = visibleTasks.length ? visibleTasks.map((task) => `
    <article class="task-card ${task.status === "done" ? "task-card--done" : ""}">
      <time class="task-time">${escapeHtml(formatTaskTime(task.dueTime))}</time>
      <div class="task-card-body">
        <div class="task-card-title">${escapeHtml(task.text)}</div>
        ${task.description ? `<p>${escapeHtml(task.description)}</p>` : ""}
        <div class="task-card-meta">
          ${task.project ? `<span class="project-tag">▣ ${escapeHtml(task.project)}</span>` : task.role && task.role !== "Personal" ? `<span class="project-tag">${escapeHtml(task.role)}</span>` : ""}
          ${task.priority && task.priority !== "medium" ? `<span class="priority-tag priority-tag--${escapeHtml(task.priority)}">${escapeHtml(task.priority)}</span>` : ""}
          ${(Array.isArray(task.tags) ? task.tags : []).slice(0, 2).map((tag) => `<span class="task-tag">${escapeHtml(tag)}</span>`).join("")}
        </div>
      </div>
      <button class="task-status task-status--${escapeHtml(task.status)}" data-cycle-status="${escapeHtml(task.id)}" type="button" aria-label="Status: ${task.status === "done" ? "done" : task.status === "in-progress" ? "in progress" : "to do"}. Tap to change ${escapeHtml(task.text)}" title="Tap to change task status">
        ${task.status === "done" ? "✓" : task.status === "in-progress" ? "•••" : "○"}
      </button>
      <details class="task-more">
        <summary aria-label="More actions for ${escapeHtml(task.text)}" title="More task actions">···</summary>
        <div class="task-more-menu">
          <button data-edit-task="${escapeHtml(task.id)}" type="button">Edit task</button>
          <button class="delete-btn task-delete" data-delete-task="${escapeHtml(task.id)}" type="button">Delete task</button>
        </div>
      </details>
    </article>`).join("") : `<div class="empty-tasks"><span>✦</span><strong>${emptyTaskTitle()}</strong><small>${emptyTaskCopy()}</small><button type="button" class="secondary-button empty-add-task">Add a task</button></div>`;

  document.querySelectorAll("[data-task-filter]").forEach((button) => {
    button.classList.toggle("active", button.dataset.taskFilter === taskFilter);
    button.setAttribute("aria-selected", String(button.dataset.taskFilter === taskFilter));
  });
  document.querySelectorAll("[data-cycle-status]").forEach((button) => {
    button.addEventListener("click", () => {
      const task = data.tasks.find((item) => item.id === button.dataset.cycleStatus);
      if (!task) return;
      const sequence = ["todo", "in-progress", "done"];
      task.status = sequence[(sequence.indexOf(task.status) + 1) % sequence.length];
      task.done = task.status === "done";
      current.schedule = null;
      persist();
      renderToday();
    });
  });
  document.querySelectorAll("[data-edit-task]").forEach((button) => {
    button.addEventListener("click", () => openEditDialog(button.dataset.editTask));
  });
  document.querySelectorAll("[data-delete-task]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!window.confirm("Delete this task?")) return;
      data.tasks = data.tasks.filter((task) => task.id !== button.dataset.deleteTask);
      current.schedule = null;
      persist();
      renderToday();
    });
  });
  document.querySelectorAll(".empty-add-task").forEach((button) => button.addEventListener("click", openTaskDialog));
  renderBrainBoard();
  renderSchedule();
  if (typeof renderHomeDash === "function") renderHomeDash();
}

function renderDateStrip() {
  const selected = dateFromKey(selectedDate);
  const start = new Date(selected);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  el("dateStrip").innerHTML = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = dateKey(date);
    const selectedClass = key === selectedDate ? "active" : "";
    return `<button type="button" class="date-chip ${selectedClass}" data-date="${key}">
      <span>${date.toLocaleDateString(undefined, { weekday: "short" })}</span><b>${date.getDate()}</b>
    </button>`;
  }).join("");
  document.querySelectorAll("[data-date]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedDate = button.dataset.date;
      taskFilter = "todo";
      renderToday();
      renderWeek();
    });
  });
}

function renderCarryovers() {
  const carryovers = data.tasks
    .filter((task) => isDateKey(task.date) && task.date < selectedDate && task.status !== "done")
    .sort((a, b) => b.date.localeCompare(a.date) || (a.dueTime || "").localeCompare(b.dueTime || ""));
  el("carryoverPanel").hidden = carryovers.length === 0;
  el("carryoverCount").textContent = String(carryovers.length);
  el("carryoverMore").hidden = carryovers.length <= 5;
  el("carryoverMore").textContent = carryovers.length > 5
    ? `Showing the 5 most recent. Search to find the other ${carryovers.length - 5}.`
    : "";
  el("carryoverList").innerHTML = carryovers.slice(0, 5).map((task) => `
    <div class="carryover-row">
      <div><strong>${escapeHtml(task.text)}</strong><small>${escapeHtml(dateFromKey(task.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</small></div>
      <button class="text-button" type="button" data-carryover="${escapeHtml(task.id)}">Move here</button>
    </div>`).join("");
  document.querySelectorAll("[data-carryover]").forEach((button) => {
    button.addEventListener("click", () => {
      const task = data.tasks.find((item) => item.id === button.dataset.carryover);
      if (!task || task.status === "done") return;
      const previousDate = task.date;
      task.date = selectedDate;
      if (data.days[previousDate]) data.days[previousDate].schedule = null;
      day().schedule = null;
      if (persist()) {
        renderToday();
        toast("Moved to this day");
      }
    });
  });
}

function renderTaskSearch() {
  const query = el("taskSearch").value.trim().toLocaleLowerCase();
  const matches = query ? data.tasks.filter((task) => isDateKey(task.date) && [
    task.text, task.description, task.project, task.role,
    ...(Array.isArray(task.tags) ? task.tags : [])
  ].some((value) => String(value || "").toLocaleLowerCase().includes(query)))
    .sort((a, b) => b.date.localeCompare(a.date) || (a.dueTime || "").localeCompare(b.dueTime || ""))
    .slice(0, 30) : [];
  el("taskSearchResults").innerHTML = !query ? '<p class="muted small">Search across every day, including task details.</p>'
    : matches.length ? matches.map((task) => `
      <button class="task-search-result" type="button" data-open-task-date="${escapeHtml(task.date)}">
        <span><strong>${escapeHtml(task.text)}</strong><small>${escapeHtml(dateFromKey(task.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))}${task.project ? ` · ${escapeHtml(task.project)}` : ""}</small></span>
        <span class="task-search-status ${task.status === "done" ? "is-done" : ""}">${task.status === "done" ? "Done" : task.status === "in-progress" ? "In progress" : "To do"}</span>
      </button>`).join("")
      : '<p class="muted small">No matching tasks yet.</p>';
  document.querySelectorAll("[data-open-task-date]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedDate = button.dataset.openTaskDate;
      taskFilter = "all";
      showView("today");
    });
  });
}

function formatTaskTime(value) {
  if (!value) return "Anytime";
  const [hours, minutes] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit"
  });
}

function emptyTaskTitle() {
  return taskFilter === "todo" ? "A little breathing room" :
    taskFilter === "in-progress" ? "Nothing in progress yet" :
    taskFilter === "done" ? "Your wins will show up here" : "Your day is wide open";
}

function emptyTaskCopy() {
  return taskFilter === "done" ? "Finish one thing and give yourself credit." :
    taskFilter === "in-progress" ? "Pick a task and tap its status to get moving." :
    "Add your next meaningful action whenever you're ready.";
}

function dailyProgress() {
  const tasks = data.tasks.filter((task) => task.date === selectedDate);
  if (!tasks.length) return 0;
  return Math.round(tasks.filter((task) => task.done).length / tasks.length * 100);
}

function renderBrainBoard() {
  const buckets = [
    { id: "inbox", title: "Sort me", note: "Choose where it belongs." },
    { id: "today", title: "Today", note: "Protect a little time for it." },
    { id: "week", title: "This week", note: "Not now, but soon." },
    { id: "delegate", title: "Delegate", note: "It doesn't all have to be you." },
    { id: "delete", title: "Delete", note: "Let it go. Restore anytime." }
  ];
  const bucketButtons = (item) => `
    <div class="brain-actions" aria-label="Sort ${escapeHtml(item.text)}">
      <button type="button" class="${item.bucket === "today" ? "chosen" : ""}" data-brain-sort="today" data-brain-id="${escapeHtml(item.id)}">Today</button>
      <button type="button" class="${item.bucket === "week" ? "chosen" : ""}" data-brain-sort="week" data-brain-id="${escapeHtml(item.id)}">Week</button>
      <button type="button" class="${item.bucket === "delegate" ? "chosen" : ""}" data-brain-sort="delegate" data-brain-id="${escapeHtml(item.id)}">Delegate</button>
      <button type="button" class="delete-sort ${item.bucket === "delete" ? "chosen" : ""}" data-brain-sort="delete" data-brain-id="${escapeHtml(item.id)}">Delete</button>
    </div>`;
  const card = (item) => `
    <article class="brain-card">
      <div class="brain-card-title">${escapeHtml(item.text)}</div>
      ${item.bucket === "delete" ? `
        <button type="button" class="text-button" data-brain-sort="inbox" data-brain-id="${escapeHtml(item.id)}">Undo delete</button>` : `
        ${item.bucket === "inbox" ? bucketButtons(item) : bucketButtons(item)}
        ${item.bucket === "inbox" ? "" : `
          <div class="brain-card-actions">
            ${item.bucket === "today" ? `<button type="button" class="brain-commit" data-promote-day="${escapeHtml(item.id)}">Add to today's list</button>` : ""}
            ${item.bucket === "week" ? `<button type="button" class="brain-commit" data-promote-week="${escapeHtml(item.id)}">Add to this week's list</button>` : ""}
            ${item.bucket === "delegate" ? `<button type="button" class="brain-commit" data-mark-delegated="${escapeHtml(item.id)}">${item.handedOff ? "Handed off ✓" : "Mark handed off"}</button>` : ""}
          </div>`}`}
    </article>`;
  el("brainBoard").innerHTML = buckets.map((bucket) => {
    const items = data.brainDump.filter((item) => (item.bucket || "inbox") === bucket.id);
    return `<section class="brain-lane brain-lane--${bucket.id}">
      <div class="brain-lane-heading"><div><h3>${bucket.title}</h3><span>${bucket.note}</span></div><b>${items.length}</b></div>
      <div class="brain-lane-items">${items.length ? items.map(card).join("") : `<p class="brain-empty">${bucket.id === "inbox" ? "Clear head, clear runway. ✨" : "Nothing here right now."}</p>`}</div>
    </section>`;
  }).join("");

  document.querySelectorAll("[data-brain-sort]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = data.brainDump.find((entry) => entry.id === button.dataset.brainId);
      if (!item) return;
      item.bucket = button.dataset.brainSort;
      persist();
      renderBrainBoard();
    });
  });
  document.querySelectorAll("[data-promote-day]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = data.brainDump.find((entry) => entry.id === button.dataset.promoteDay);
      if (!item) return;
      const task = { id: createId(), text: item.text, role: "Personal", date: selectedDate, done: false, status: "todo", duration: 45 };
      data.tasks.push(task);
      data.brainDump = data.brainDump.filter((entry) => entry.id !== item.id);
      persist();
      renderToday();
      toast("Added to today's list");
    });
  });
  document.querySelectorAll("[data-promote-week]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = data.brainDump.find((entry) => entry.id === button.dataset.promoteWeek);
      if (!item) return;
      const week = getWeek();
      week.tasks.push({ id: createId(), text: item.text, done: false });
      data.brainDump = data.brainDump.filter((entry) => entry.id !== item.id);
      persist();
      renderBrainBoard();
      toast("Added to this week's list");
    });
  });
  document.querySelectorAll("[data-mark-delegated]").forEach((button) => {
    button.addEventListener("click", () => {
      const item = data.brainDump.find((entry) => entry.id === button.dataset.markDelegated);
      if (!item) return;
      item.handedOff = !item.handedOff;
      persist();
      renderBrainBoard();
    });
  });
}

function formatClock(totalMinutes) {
  const hour = Math.floor(totalMinutes / 60) % 24;
  const minute = totalMinutes % 60;
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit"
  });
}

function renderSchedule() {
  const schedule = day().schedule;
  if (!Array.isArray(schedule) || !schedule.length) {
    el("scheduleList").innerHTML = '<p class="brain-empty">Your blocks will show up here when you build your day.</p>';
    return;
  }
  el("scheduleList").innerHTML = schedule.map((block) => `
    <div class="schedule-block ${block.type === "buffer" ? "schedule-buffer" : ""}">
      <time>${formatClock(block.start)}<span>${formatClock(block.end)}</span></time>
      <div><strong>${escapeHtml(block.text)}</strong><small>${block.type === "buffer" ? "Take a breath · buffer" : `${block.duration} min${block.fixed ? " · set time" : ""}${block.deep ? " · deep work first" : ""}${block.overlap ? " · overlaps another task" : ""}`}</small></div>
    </div>`).join("");
}

function buildSchedule() {
  const openTasks = data.tasks.filter((task) => task.date === selectedDate && !task.done);
  if (!openTasks.length) {
    toast("Add a task first, then we'll make it fit.");
    return;
  }
  day().energyPeak = el("energyPeak").value || "09:00";
  day().bufferMinutes = Number(el("scheduleBuffer").value) || 15;
  const toMinutes = (value) => value.split(":").map(Number).reduce((hours, minutes) => hours * 60 + minutes);
  const buffer = day().bufferMinutes;
  const lengthOf = (task) => Math.max(1, Number(task.duration) || 45);
  // Tasks with a set time stay where they are; the rest fill the gaps.
  const fixed = openTasks.filter((task) => task.dueTime).map((task) => {
    const start = toMinutes(task.dueTime);
    return { type: "task", text: task.text, start, end: start + lengthOf(task), duration: lengthOf(task), fixed: true };
  });
  const flexible = openTasks.filter((task) => !task.dueTime)
    .sort((a, b) => Number(b.priority === "high") - Number(a.priority === "high"));
  const blocks = [...fixed].sort((a, b) => a.start - b.start);
  let time = toMinutes(day().energyPeak);
  let deep = true;
  flexible.forEach((task) => {
    let remaining = lengthOf(task);
    while (remaining > 0) {
      const duration = Math.ceil(remaining / Math.ceil(remaining / 90));
      let clash;
      while ((clash = blocks.find((block) => time < block.end + buffer && time + duration + buffer > block.start))) {
        time = clash.end + buffer;
      }
      blocks.push({ type: "task", text: task.text, start: time, end: time + duration, duration, deep });
      deep = false;
      time += duration + buffer;
      remaining -= duration;
    }
  });
  blocks.sort((a, b) => a.start - b.start);
  const schedule = [];
  let busyUntil = 0;
  blocks.forEach((block) => {
    const rest = Math.min(buffer, block.start - busyUntil);
    if (schedule.length && rest > 0) {
      schedule.push({ type: "buffer", text: "Reset & stretch", start: busyUntil, end: busyUntil + rest, duration: rest });
    }
    if (block.start < busyUntil) block.overlap = true;
    schedule.push(block);
    busyUntil = Math.max(busyUntil, block.end);
  });
  day().schedule = schedule;
  persist();
  renderSchedule();
  toast("Your day has a shape. Leave room to breathe.");
}

function getWeek() {
  if (!data.weeks[weekKey(selectedDate)]) {
    data.weeks[weekKey(selectedDate)] = { roles: {}, win: "", change: "", tasks: [], top3: [] };
  }
  const week = data.weeks[weekKey(selectedDate)];
  week.tasks = Array.isArray(week.tasks) ? week.tasks : [];
  week.top3 = Array.isArray(week.top3) ? week.top3 : [];
  return week;
}

function renderWeek() {
  const currentWeek = getWeek();
  const start = dateFromKey(weekKey(selectedDate));
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const format = (date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  el("weekRange").textContent = `${format(start)} – ${format(end)}`;
  el("weekDone").value = currentWeek.done || currentWeek.win || "";
  el("weekStuck").value = currentWeek.stuck || currentWeek.change || "";
  el("weekNext").value = currentWeek.next ?? currentWeek.top3.join("\n");
  el("weekTaskCount").textContent = `${currentWeek.tasks.filter((task) => !task.done).length} LEFT`;
  el("weekTaskList").innerHTML = currentWeek.tasks.length ? currentWeek.tasks.map((task) => `
    <div class="task-row">
      <input type="checkbox" data-week-task="${escapeHtml(task.id)}" ${task.done ? "checked" : ""} aria-label="Mark ${escapeHtml(task.text)} complete">
      <div class="task-main ${task.done ? "done" : ""}">${escapeHtml(task.text)}<span class="task-meta">This week's next action</span></div>
      <button class="delete-btn" data-delete-week-task="${escapeHtml(task.id)}" aria-label="Remove weekly task">×</button>
    </div>`).join("") : '<p class="muted small">A lighter week starts with a short list. Move something here from your brain dump.</p>';
  document.querySelectorAll("[data-week-task]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const task = currentWeek.tasks.find((item) => item.id === checkbox.dataset.weekTask);
      if (!task) return;
      task.done = checkbox.checked;
      persist();
      renderWeek();
    });
  });
  document.querySelectorAll("[data-delete-week-task]").forEach((button) => {
    button.addEventListener("click", () => {
      currentWeek.tasks = currentWeek.tasks.filter((task) => task.id !== button.dataset.deleteWeekTask);
      persist();
      renderWeek();
    });
  });
  renderWeeklyReview(currentWeek);
  renderWeekEvidence();
}

function escapeCalendarText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldCalendarLine(line) {
  const encoder = new TextEncoder();
  const parts = [];
  let part = "";
  let bytes = 0;
  for (const character of line) {
    const characterBytes = encoder.encode(character).length;
    if (bytes + characterBytes > 75) {
      parts.push(part);
      part = ` ${character}`;
      bytes = characterBytes + 1;
    } else {
      part += character;
      bytes += characterBytes;
    }
  }
  parts.push(part);
  return parts.join("\r\n");
}

function calendarDate(date) {
  return `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
}

function exportWeekCalendar() {
  const startKey = weekKey(selectedDate);
  const endDate = dateFromKey(startKey);
  endDate.setDate(endDate.getDate() + 6);
  const endKey = dateKey(endDate);
  const tasks = data.tasks.filter((task) =>
    isDateKey(task.date) && task.date >= startKey && task.date <= endKey && task.status !== "done"
  );
  if (!tasks.length) {
    toast("No unfinished tasks to export this week");
    return;
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const events = tasks.map((task) => {
    const uid = `${encodeURIComponent(String(task.id || createId()))}@my-2027-planner`;
    const lines = [
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `SUMMARY:${escapeCalendarText(task.text)}`
    ];
    if (task.dueTime) {
      const start = dateFromKey(task.date);
      const [hours, minutes] = task.dueTime.split(":").map(Number);
      start.setHours(hours, minutes, 0, 0);
      const finish = new Date(start.getTime() + (Number(task.duration) || 45) * 60000);
      lines.push(`DTSTART:${calendarDate(start)}T${String(start.getHours()).padStart(2, "0")}${String(start.getMinutes()).padStart(2, "0")}00`);
      lines.push(`DTEND:${calendarDate(finish)}T${String(finish.getHours()).padStart(2, "0")}${String(finish.getMinutes()).padStart(2, "0")}00`);
    } else {
      const start = dateFromKey(task.date);
      const finish = new Date(start);
      finish.setDate(finish.getDate() + 1);
      lines.push(`DTSTART;VALUE=DATE:${calendarDate(start)}`);
      lines.push(`DTEND;VALUE=DATE:${calendarDate(finish)}`);
    }
    const description = [task.description, task.project && `Project: ${task.project}`]
      .filter(Boolean)
      .join("\n");
    if (description) lines.push(`DESCRIPTION:${escapeCalendarText(description)}`);
    lines.push("END:VEVENT");
    return lines.map(foldCalendarLine).join("\r\n");
  });
  const calendar = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//My 2027 Planner//Calendar Export//EN",
    "CALSCALE:GREGORIAN"
  ].map(foldCalendarLine).concat(events, foldCalendarLine("END:VCALENDAR")).join("\r\n");
  const url = URL.createObjectURL(new Blob([calendar], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `planner-week-${startKey}.ics`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} exported`);
}

function renderWeeklyReview(week) {
  const result = el("weeklyReviewResult");
  if (!week.top3.length) {
    result.innerHTML = "";
    return;
  }
  result.innerHTML = `
    <p class="eyebrow">YOUR NEXT WEEK, IN THREE MOVES</p>
    <ol>${week.top3.map((priority) => `<li>${escapeHtml(priority)}</li>`).join("")}</ol>
    <button class="secondary-button" id="useReviewPriorities" type="button">Add these to next week's list</button>`;
  el("useReviewPriorities").addEventListener("click", () => {
    const monday = dateFromKey(weekKey(selectedDate));
    monday.setDate(monday.getDate() + 7);
    const key = dateKey(monday);
    data.weeks[key] = data.weeks[key] || { roles: {}, win: "", change: "", tasks: [], top3: [] };
    const next = data.weeks[key];
    week.top3.forEach((text) => {
      if (!next.tasks.some((task) => task.text === text)) next.tasks.push({ id: createId(), text, done: false });
    });
    if (persist()) toast("Added to next week's list");
    renderMorning();
  });
}

function renderQuarters() {
  el("quarterCards").innerHTML = data.quarters.map((quarter) => `
    <button class="quarter-card ${quarter.id === selectedQuarter ? "active" : ""}" data-quarter="${quarter.id}" type="button">
      <strong>Q${quarter.id}</strong><span>${quarterNames[quarter.id - 1]}</span>
      <p>${escapeHtml(quarter.theme || "Set a theme")}</p>
    </button>`).join("");
  document.querySelectorAll("[data-quarter]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedQuarter = Number(button.dataset.quarter);
      renderQuarters();
      fillQuarter();
    });
  });
  fillQuarter();
}

// Every objective in full; tapping one opens it in the editor below.
function renderOverview() {
  el("quarterOverview").innerHTML = data.quarters.map((quarter) => `
    <button type="button" class="overview-item" data-overview="${quarter.id}">
      <strong>Q${quarter.id} · ${quarterNames[quarter.id - 1]}</strong>
      <span>${escapeHtml(quarter.goal.trim() || "No objective yet")}</span>
    </button>`).join("");
}

function fitTextareas() {
  document.querySelectorAll("#quarterForm textarea").forEach((field) => {
    if (!field.offsetParent) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight + 2}px`;
  });
}

function fillQuarter() {
  const quarter = data.quarters.find((item) => item.id === selectedQuarter);
  el("quarterId").value = quarter.id;
  el("quarterEditorTitle").textContent = `Q${quarter.id} · ${quarterNames[quarter.id - 1]}`;
  el("quarterTheme").value = quarter.theme;
  el("quarterGoal").value = quarter.goal;
  el("quarterMeasure").value = quarter.measure;
  el("quarterMilestones").value = quarter.milestones;
  renderOverview();
  fitTextareas();
  const today = dateFromKey(dateKey(new Date()));
  const start = new Date(2027, (quarter.id - 1) * 3, 1);
  const end = new Date(2027, quarter.id * 3, 0);
  el("quarterClock").textContent = today < start
    ? `STARTS IN ${Math.round((start - today) / 86400000)} DAYS`
    : today > end ? "QUARTER COMPLETE"
      : `WEEK ${Math.floor(Math.round((today - start) / 86400000) / 7) + 1} · ${Math.round((end - today) / 86400000)} DAYS LEFT`;
}

function daysAgo(count) {
  const date = new Date();
  date.setDate(date.getDate() - count);
  return date;
}

// An unticked today doesn't break a streak until the day is over.
function habitStreak(done) {
  let offset = done.has(dateKey(new Date())) ? 0 : 1;
  let streak = 0;
  while (done.has(dateKey(daysAgo(offset + streak)))) streak += 1;
  return streak;
}

function renderProgress() {
  const week = Array.from({ length: 7 }, (_, index) => daysAgo(6 - index));
  el("habitList").innerHTML = data.habits.length ? data.habits.map((habit) => {
    const done = new Set(habit.days || []);
    const streak = habitStreak(done);
    return `
    <div class="habit-item">
      <div class="habit-row">
        <input type="checkbox" data-habit="${escapeHtml(habit.id)}" ${done.has(dateKey(new Date())) ? "checked" : ""} aria-label="Check off ${escapeHtml(habit.name)}">
        <div class="task-main">${escapeHtml(habit.name)}<span class="task-meta">${streak ? `${streak}-day streak` : "Start a new streak today"} · ${week.filter((date) => done.has(dateKey(date))).length} of last 7</span></div>
        <button class="delete-btn" data-delete-habit="${escapeHtml(habit.id)}" aria-label="Delete habit">×</button>
      </div>
      <div class="habit-week">${week.map((date) => `
        <button type="button" class="${done.has(dateKey(date)) ? "on" : ""}" data-habit-day="${dateKey(date)}" data-habit-id="${escapeHtml(habit.id)}" aria-pressed="${done.has(dateKey(date))}" aria-label="${escapeHtml(habit.name)}, ${date.toDateString()}">${date.toLocaleDateString(undefined, { weekday: "narrow" })}<b>${date.getDate()}</b></button>`).join("")}
      </div>
    </div>`;
  }).join("") : '<p class="muted small">Add the practices you want to repeat.</p>';

  document.querySelectorAll("[data-habit-day]").forEach((button) => {
    button.addEventListener("click", () => {
      const habit = data.habits.find((item) => item.id === button.dataset.habitId);
      if (!habit) return;
      const key = button.dataset.habitDay;
      const days = Array.isArray(habit.days) ? habit.days : [];
      habit.days = days.includes(key) ? days.filter((value) => value !== key) : [...days, key];
      matchRoutine(habit, key);
      persist();
      renderProgress();
    });
  });
  document.querySelectorAll("[data-habit]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const habit = data.habits.find((item) => item.id === checkbox.dataset.habit);
      if (!habit) return;
      habit.days = Array.isArray(habit.days) ? habit.days : [];
      const today = dateKey(new Date());
      habit.days = checkbox.checked
        ? [...new Set([...habit.days, today])]
        : habit.days.filter((key) => key !== today);
      matchRoutine(habit, today);
      persist();
      renderProgress();
    });
  });
  document.querySelectorAll("[data-delete-habit]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!window.confirm("Delete this habit and its history?")) return;
      data.habits = data.habits.filter((habit) => habit.id !== button.dataset.deleteHabit);
      persist();
      renderProgress();
    });
  });
  const today = dateKey(new Date());
  const completed = data.habits.filter((habit) => habit.days?.includes(today)).length;
  const percentage = data.habits.length ? Math.round(completed / data.habits.length * 100) : 0;
  el("progressBar").style.width = `${percentage}%`;
  el("progressSummary").textContent = data.habits.length
    ? `${percentage}% of today's practices completed`
    : "Start with one honest action.";
  el("progressDetail").textContent = `${completed} of ${data.habits.length} habits checked today. This is a snapshot, not a judgement.`;
}

function renderJournal() {
  el("journalList").innerHTML = data.journal.length ? data.journal.slice().reverse().map((entry) => `
    <div class="journal-entry">
      <div><strong>${escapeHtml(entry.title || entry.type)}</strong>
        <span class="task-meta">${escapeHtml(entry.type)} · ${escapeHtml(entry.date)}</span>
        <p>${escapeHtml(entry.body)}</p>
        ${entry.audioId ? `<audio controls preload="metadata" data-audio="${escapeHtml(entry.audioId)}"></audio>` : ""}
      </div>
      <button class="delete-btn" data-journal="${escapeHtml(entry.id)}" aria-label="Delete journal entry">×</button>
    </div>`).join("") : '<p class="muted small">Your reflections will appear here.</p>';
  document.querySelectorAll("[data-journal]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!window.confirm("Delete this journal entry?")) return;
      const audioId = data.journal.find((entry) => entry.id === button.dataset.journal)?.audioId;
      if (audioId) deleteAudio(audioId).catch((error) => console.error("Could not delete the recording.", error));
      data.journal = data.journal.filter((entry) => entry.id !== button.dataset.journal);
      persist();
      renderJournal();
    });
  });
  if (typeof loadRecordings === "function") loadRecordings();
}

function renderCompass() {
  el("mission").value = data.compass.mission;
  el("values").value = data.compass.values;
  el("vision").value = data.compass.vision;
}

const renderers = {
  today: renderToday,
  week: renderWeek,
  quarter: renderQuarters,
  progress: renderProgress,
  journal: renderJournal,
  compass: renderCompass,
  more: renderTaskSearch
};

function showView(name) {
  if (name === "today") renderMorning();
  document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
  el(`view-${name}`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("selected", button.dataset.view === name);
  });
  renderers[name]();
  window.scrollTo(0, 0);
  if (name === "quarter") fitTextareas();
}

function setTaskDialogMode(editing) {
  el("taskDialogTitle").textContent = editing ? "Edit task" : "Add new task";
  el("taskSubmit").textContent = editing ? "Save changes" : "Create task ✦";
}

function openEditDialog(id) {
  const task = data.tasks.find((item) => item.id === id);
  if (!task) return;
  openTaskDialog();
  editingTaskId = id;
  setTaskDialogMode(true);
  el("taskInput").value = task.text;
  el("taskDueDate").value = task.date;
  el("taskDueTime").value = task.dueTime || "";
  el("taskPriority").value = task.priority || "medium";
  el("taskDescription").value = task.description || "";
  el("taskRole").value = task.role || "Personal";
  el("taskDuration").value = String(task.duration || 45);
  el("taskProject").value = task.project || "";
  el("taskTags").value = (task.tags || []).join(", ");
}

function openTaskDialog() {
  editingTaskId = "";
  setTaskDialogMode(false);
  const form = el("taskForm");
  form.reset();
  el("taskForm").querySelector(".task-optional-fields").open = false;
  el("taskDueDate").value = selectedDate;
  el("taskDueTime").value = "";
  el("taskDialog").showModal();
  window.setTimeout(() => el("taskInput").focus(), 50);
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});
document.querySelectorAll("[data-open-view]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.openView));
});

el("openDatePicker").addEventListener("click", () => {
  const picker = el("selectedDate");
  if (typeof picker.showPicker === "function") picker.showPicker();
  else picker.click();
});
el("jumpToday").addEventListener("click", () => {
  selectedDate = dateKey(new Date());
  renderToday();
  renderWeek();
});
el("selectedDate").addEventListener("change", (event) => {
  if (!event.target.value) return;
  selectedDate = event.target.value;
  renderToday();
  renderWeek();
});

el("brainDumpForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const lines = el("brainDumpInput").value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) {
    toast("Drop in a thought or task first.");
    return;
  }
  data.brainDump.push(...lines.map((text) => ({
    id: createId(),
    text: text.slice(0, 240),
    bucket: "inbox"
  })));
  el("brainDumpInput").value = "";
  persist();
  renderBrainBoard();
  toast(`${lines.length} ${lines.length === 1 ? "thing" : "things"} out of your head`);
});

el("openTaskDialog").addEventListener("click", openTaskDialog);
el("backupNow").addEventListener("click", () => el("exportBtn").click());
document.querySelectorAll("[data-task-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    taskFilter = button.dataset.taskFilter;
    renderToday();
  });
});
el("viewAllTasks").addEventListener("click", () => {
  taskFilter = "all";
  renderToday();
});
el("closeTaskDialog").addEventListener("click", () => el("taskDialog").close());
el("openBackupFromMore").addEventListener("click", () => el("backupDialog").showModal());
el("taskSearch").addEventListener("input", renderTaskSearch);
function paintFocusClock() {
  const minutes = Math.floor(focusSeconds / 60);
  const seconds = focusSeconds % 60;
  el("focusClock").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  el("focusStart").textContent = focusInterval ? "Pause my sprint" : "Start a focus sprint";
}

function addFocus(key, seconds) {
  day(key).focusSeconds = (day(key).focusSeconds || 0) + seconds;
}

// Stops the running sprint and logs the time actually spent.
function settleSprint() {
  const sprint = data.sprint;
  if (focusInterval) window.clearInterval(focusInterval);
  focusInterval = null;
  if (!sprint) return;
  focusSeconds = Math.max(0, Math.ceil((sprint.endsAt - Date.now()) / 1000));
  addFocus(sprint.date, sprint.length - focusSeconds);
  delete data.sprint;
  persist();
  syncWakeLock();
  renderFocusTotals();
}

function runSprint() {
  focusInterval = window.setInterval(() => {
    focusSeconds = Math.max(0, Math.ceil((data.sprint.endsAt - Date.now()) / 1000));
    if (!focusSeconds) {
      settleSprint();
      chime();
      toast("Sprint complete and logged.");
    }
    paintFocusClock();
  }, 250);
  paintFocusClock();
}

el("focusStart").addEventListener("click", () => {
  if (focusInterval) {
    settleSprint();
    paintFocusClock();
    return;
  }
  if (focusSeconds === 0) focusSeconds = 25 * 60;
  data.sprint = { endsAt: Date.now() + focusSeconds * 1000, length: focusSeconds, date: dateKey(new Date()) };
  persist();
  prepareChime();
  runSprint();
  syncWakeLock();
});
el("focusReset").addEventListener("click", () => {
  settleSprint();
  focusSeconds = 25 * 60;
  paintFocusClock();
});
el("focusAddForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const minutes = Math.round(Number(el("focusAdd").value));
  if (!(minutes > 0)) return;
  addFocus(selectedDate, minutes * 60);
  el("focusAdd").value = "";
  if (persist()) toast("Focus logged");
  renderFocusTotals();
});
el("routineList").addEventListener("change", (event) => {
  setRoutine(selectedDate, event.target.dataset.routine, event.target.checked);
  renderRoutine();
});
el("routineList").addEventListener("click", (event) => {
  const step = event.target.dataset.routineTimer;
  if (!step) return;
  if (data.routineTimer?.step === step) delete data.routineTimer;
  else data.routineTimer = { step, date: dateKey(new Date()), endsAt: Date.now() + 20 * 60 * 1000 };
  persist();
  renderRoutine();
  prepareChime();
  startRoutineTicking();
  syncWakeLock();
});
el("mainThing").addEventListener("input", (event) => {
  day().big[0] = event.target.value;
  persist();
});
el("buildSchedule").addEventListener("click", buildSchedule);
el("energyPeak").addEventListener("change", (event) => {
  day().energyPeak = event.target.value || "09:00";
  day().schedule = null;
  persist();
});
el("scheduleBuffer").addEventListener("change", (event) => {
  day().bufferMinutes = Number(event.target.value) || 15;
  day().schedule = null;
  persist();
});
el("taskForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = el("taskInput").value.trim();
  if (!text) return;
  const dueDate = el("taskDueDate").value || selectedDate;
  const tags = el("taskTags").value.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 8);
  const fields = {
    text,
    description: el("taskDescription").value.trim(),
    role: el("taskRole").value,
    date: dueDate,
    dueTime: el("taskDueTime").value,
    priority: el("taskPriority").value,
    project: el("taskProject").value.trim(),
    tags,
    duration: Number(el("taskDuration").value) || 45
  };
  const existing = data.tasks.find((item) => item.id === editingTaskId);
  if (existing) {
    if (data.days[existing.date]) data.days[existing.date].schedule = null;
    Object.assign(existing, fields);
  } else {
    data.tasks.push({ id: createId(), ...fields, done: false, status: "todo" });
  }
  selectedDate = dueDate;
  taskFilter = "todo";
  day().schedule = null;
  persist();
  el("taskDialog").close();
  renderToday();
});
el("saveReview").addEventListener("click", () => {
  Object.assign(day(), {
    reviewWin: el("reviewWin").value,
    reviewMiss: el("reviewMiss").value,
    reviewLearn: el("reviewLearn").value
  });
  if (persist()) toast("Evening review saved");
});
el("saveWeekReview").addEventListener("click", () => {
  const currentWeek = getWeek();
  currentWeek.done = el("weekDone").value.trim();
  currentWeek.stuck = el("weekStuck").value.trim();
  currentWeek.next = el("weekNext").value.trim();
  currentWeek.win = currentWeek.done;
  currentWeek.change = currentWeek.stuck;
  currentWeek.top3 = currentWeek.next.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
  if (persist()) {
    renderWeeklyReview(currentWeek);
    toast(currentWeek.top3.length ? "Your next-week priorities are ready" : "Review saved. Add a next-week priority when you're ready.");
  }
});
el("exportCalendar").addEventListener("click", exportWeekCalendar);
el("quarterForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const quarter = data.quarters.find((item) => item.id === selectedQuarter);
  Object.assign(quarter, {
    theme: el("quarterTheme").value,
    goal: el("quarterGoal").value,
    measure: el("quarterMeasure").value,
    milestones: el("quarterMilestones").value
  });
  if (persist()) {
    renderQuarters();
    toast("Quarter saved");
  }
});
el("habitForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = el("habitInput").value.trim();
  if (!name) return;
  data.habits.push({ id: createId(), name, days: [] });
  el("habitInput").value = "";
  persist();
  renderProgress();
});
el("saveJournal").addEventListener("click", () => {
  if (!el("journalBody").value.trim()) {
    toast("Write something first");
    return;
  }
  data.journal.push({
    id: createId(),
    type: el("journalType").value,
    title: el("journalTitle").value.trim(),
    body: el("journalBody").value,
    date: selectedDate
  });
  el("journalTitle").value = "";
  el("journalBody").value = "";
  persist();
  renderJournal();
  toast("Entry saved");
});
el("saveCompass").addEventListener("click", () => {
  data.compass = {
    mission: el("mission").value,
    values: el("values").value,
    vision: el("vision").value
  };
  if (persist()) toast("Compass saved");
});

function autosave(id, apply) {
  el(id).addEventListener("input", (event) => {
    apply(event.target.value, event.target);
    persist();
  });
}
["reviewWin", "reviewMiss", "reviewLearn"].forEach((id) => autosave(id, (value) => { day()[id] = value; }));
autosave("weekDone", (value) => { Object.assign(getWeek(), { done: value, win: value }); });
autosave("weekStuck", (value) => { Object.assign(getWeek(), { stuck: value, change: value }); });
autosave("weekNext", (value) => { getWeek().next = value; });
[["quarterTheme", "theme"], ["quarterGoal", "goal"], ["quarterMeasure", "measure"], ["quarterMilestones", "milestones"]]
  .forEach(([id, field]) => autosave(id, (value) => {
    data.quarters.find((item) => item.id === selectedQuarter)[field] = value;
    renderOverview();
    fitTextareas();
  }));
el("quarterOverview").addEventListener("click", (event) => {
  const item = event.target.closest("[data-overview]");
  if (!item) return;
  selectedQuarter = Number(item.dataset.overview);
  renderQuarters();
  el("quarterForm").closest(".panel").scrollIntoView({ behavior: "smooth" });
});
["mission", "values", "vision"].forEach((id) => autosave(id, (value) => { data.compass[id] = value; }));

const dialog = el("backupDialog");
el("closeDialog").addEventListener("click", () => dialog.close());
el("exportBtn").addEventListener("click", async () => {
  let recordings;
  try {
    recordings = await recordingsForBackup();
  } catch (error) {
    console.error("Could not read recordings.", error);
    toast("Could not include recordings. Try the export again.");
    return;
  }
  const blob = new Blob([JSON.stringify({ ...data, recordings }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `the-steward-backup-${dateKey(new Date())}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  data.lastBackup = dateKey(new Date());
  persist();
  renderBackupReminder();
  toast("Backup exported");
});
el("importFile").addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    if (!imported || typeof imported !== "object" || !Array.isArray(imported.quarters) ||
        !Array.isArray(imported.tasks) || !Array.isArray(imported.habits) ||
        !Array.isArray(imported.journal)) {
      throw new Error("The selected file is not a planner backup.");
    }
    if (!window.confirm("Restore this backup? It will replace the planner data on this device.")) return;
    await restoreRecordings(imported.recordings);
    delete imported.recordings;
    data = normalize(imported);
    persist();
    window.location.reload();
  } catch (error) {
    console.error("Could not restore planner backup.", error);
    toast("That backup file is not valid");
  } finally {
    event.target.value = "";
  }
});
el("clearBtn").addEventListener("click", () => {
  if (!window.confirm("Permanently delete all The Steward data on this device? Export a backup first if you may need it.")) return;
  localStorage.removeItem(KEY);
  indexedDB.deleteDatabase("thesteward.audio");
  data = blank();
  persist();
  window.location.reload();
});

if (!data.backupSince && !dataLoadError) {
  data.backupSince = dateKey(new Date());
  persist();
}
renderToday();
renderWeek();
renderProgress();
if (data.routineTimer) {
  startRoutineTicking();
  tickRoutine();
}
// A sprint survives the app being closed.
if (data.sprint) {
  if (data.sprint.endsAt > Date.now()) runSprint();
  else settleSprint();
}
paintFocusClock();
if (dataLoadError) toast("Saved planner data could not be read. Check your browser storage before continuing.");
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  refreshDay();
  syncWakeLock();
});
window.setInterval(refreshDay, 60000);
// Asks the browser not to clear the planner when storage runs low.
navigator.storage?.persist?.().catch(() => {});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Could not register the offline app shell.", error);
    });
  });
}
