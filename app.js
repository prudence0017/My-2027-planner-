const KEY = "thesteward.v1";
const roles = [
  "Spiritual life",
  "Personal development",
  "Pastor / department leadership",
  "Family & friends",
  "Professional / pharmacy",
  "Forex & church finance",
  "Exercise & wellbeing"
];
const quarterNames = ["January – March", "April – June", "July – September", "October – December"];
let selectedDate = dateKey(new Date());
let selectedQuarter = 1;
let dataLoadError = false;

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
      big: [...priorities, "", "", ""].slice(0, 3),
      reviewWin: "",
      reviewMiss: "",
      reviewLearn: "",
      ...savedDay
    }];
  }));
  normalized.tasks = Array.isArray(saved.tasks) ? saved.tasks : [];
  normalized.habits = Array.isArray(saved.habits) ? saved.habits : [];
  normalized.journal = Array.isArray(saved.journal) ? saved.journal : [];
  normalized.quarters = base.quarters.map((quarter) => ({
    ...quarter,
    ...(Array.isArray(saved.quarters)
      ? saved.quarters.find((savedQuarter) => savedQuarter.id === quarter.id) || {}
      : {})
  }));
  normalized.compass = { ...base.compass, ...(saved.compass || {}) };
  normalized.weeks = saved.weeks && typeof saved.weeks === "object" ? saved.weeks : {};

  if (saved.weekly && !Object.keys(normalized.weeks).length) {
    const key = weekKey(dateKey(new Date()));
    normalized.weeks[key] = {
      roles: saved.weekly,
      win: saved.weekWin || "",
      change: saved.weekChange || ""
    };
  }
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
      reviewLearn: ""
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

function renderToday() {
  const current = day();
  const date = dateFromKey(selectedDate);
  el("todayDate").textContent = date.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  }).toUpperCase();
  el("selectedDate").value = selectedDate;
  el("intention").value = current.intention;
  el("avoid").value = current.avoid;
  el("reviewWin").value = current.reviewWin;
  el("reviewMiss").value = current.reviewMiss;
  el("reviewLearn").value = current.reviewLearn;
  el("bigThree").innerHTML = current.big.map((value, index) => `
    <div class="priority-row">
      <b>0${index + 1}</b>
      <input data-big="${index}" value="${escapeHtml(value)}" placeholder="Important outcome ${index + 1}" aria-label="Important outcome ${index + 1}">
    </div>`).join("");
  document.querySelectorAll("[data-big]").forEach((input) => {
    input.addEventListener("change", (event) => {
      current.big[Number(event.target.dataset.big)] = event.target.value;
      persist();
    });
  });

  const tasks = data.tasks.filter((task) => task.date === selectedDate);
  el("taskList").innerHTML = tasks.length ? tasks.map((task) => `
    <div class="task-row">
      <input type="checkbox" data-task="${escapeHtml(task.id)}" ${task.done ? "checked" : ""} aria-label="Mark ${escapeHtml(task.text)} complete">
      <div class="task-main ${task.done ? "done" : ""}">${escapeHtml(task.text)}<span class="task-meta">${escapeHtml(task.role)}</span></div>
      <button class="delete-btn" data-delete-task="${escapeHtml(task.id)}" aria-label="Delete task">×</button>
    </div>`).join("") : '<p class="muted small">No tasks yet. Add one meaningful next action.</p>';

  document.querySelectorAll("[data-task]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const task = data.tasks.find((item) => item.id === checkbox.dataset.task);
      if (!task) return;
      task.done = checkbox.checked;
      persist();
      renderToday();
      renderProgress();
    });
  });
  document.querySelectorAll("[data-delete-task]").forEach((button) => {
    button.addEventListener("click", () => {
      data.tasks = data.tasks.filter((task) => task.id !== button.dataset.deleteTask);
      persist();
      renderToday();
    });
  });
}

function getWeek() {
  if (!data.weeks[weekKey(selectedDate)]) {
    data.weeks[weekKey(selectedDate)] = { roles: {}, win: "", change: "" };
  }
  return data.weeks[weekKey(selectedDate)];
}

function renderWeek() {
  const currentWeek = getWeek();
  const start = dateFromKey(weekKey(selectedDate));
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const format = (date) => date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  el("weekRange").textContent = `${format(start)} – ${format(end)}`;
  el("weeklyRoles").innerHTML = roles.map((role, index) => `
    <div class="role-row">
      <label>${escapeHtml(role)}<input data-role="${index}" value="${escapeHtml(currentWeek.roles[index] || "")}" placeholder="One important contribution this week…"></label>
    </div>`).join("");
  el("weekWin").value = currentWeek.win || "";
  el("weekChange").value = currentWeek.change || "";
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

function fillQuarter() {
  const quarter = data.quarters.find((item) => item.id === selectedQuarter);
  el("quarterId").value = quarter.id;
  el("quarterEditorTitle").textContent = `Q${quarter.id} · ${quarterNames[quarter.id - 1]}`;
  el("quarterTheme").value = quarter.theme;
  el("quarterGoal").value = quarter.goal;
  el("quarterMeasure").value = quarter.measure;
  el("quarterLead").value = quarter.lead;
  el("quarterMilestones").value = quarter.milestones;
}

function renderProgress() {
  el("habitList").innerHTML = data.habits.length ? data.habits.map((habit) => `
    <div class="habit-row">
      <input type="checkbox" data-habit="${escapeHtml(habit.id)}" ${habit.days?.includes(dateKey(new Date())) ? "checked" : ""} aria-label="Check off ${escapeHtml(habit.name)}">
      <div class="task-main">${escapeHtml(habit.name)}<span class="task-meta">Daily practice</span></div>
      <button class="delete-btn" data-delete-habit="${escapeHtml(habit.id)}" aria-label="Delete habit">×</button>
    </div>`).join("") : '<p class="muted small">Add the practices you want to repeat.</p>';

  document.querySelectorAll("[data-habit]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      const habit = data.habits.find((item) => item.id === checkbox.dataset.habit);
      if (!habit) return;
      habit.days = Array.isArray(habit.days) ? habit.days : [];
      const today = dateKey(new Date());
      habit.days = checkbox.checked
        ? [...new Set([...habit.days, today])]
        : habit.days.filter((key) => key !== today);
      persist();
      renderProgress();
    });
  });
  document.querySelectorAll("[data-delete-habit]").forEach((button) => {
    button.addEventListener("click", () => {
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
      </div>
      <button class="delete-btn" data-journal="${escapeHtml(entry.id)}" aria-label="Delete journal entry">×</button>
    </div>`).join("") : '<p class="muted small">Your reflections will appear here.</p>';
  document.querySelectorAll("[data-journal]").forEach((button) => {
    button.addEventListener("click", () => {
      data.journal = data.journal.filter((entry) => entry.id !== button.dataset.journal);
      persist();
      renderJournal();
    });
  });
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
  compass: renderCompass
};

function showView(name) {
  document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
  el(`view-${name}`).classList.add("active");
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("selected", button.dataset.view === name);
  });
  renderers[name]();
  window.scrollTo(0, 0);
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.view));
});

function shiftDate(amount) {
  const date = dateFromKey(selectedDate);
  date.setDate(date.getDate() + amount);
  selectedDate = dateKey(date);
  renderToday();
  renderWeek();
}

el("previousDay").addEventListener("click", () => shiftDate(-1));
el("nextDay").addEventListener("click", () => shiftDate(1));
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

el("saveAlignment").addEventListener("click", () => {
  Object.assign(day(), { intention: el("intention").value, avoid: el("avoid").value });
  if (persist()) toast("Alignment saved");
});
el("taskForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = el("taskInput").value.trim();
  if (!text) return;
  data.tasks.push({
    id: createId(),
    text,
    role: el("taskRole").value,
    date: selectedDate,
    done: false
  });
  el("taskInput").value = "";
  persist();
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
el("saveWeek").addEventListener("click", () => {
  const currentWeek = getWeek();
  document.querySelectorAll("[data-role]").forEach((input) => {
    currentWeek.roles[input.dataset.role] = input.value;
  });
  if (persist()) toast("Weekly priorities saved");
});
el("saveWeekReview").addEventListener("click", () => {
  const currentWeek = getWeek();
  currentWeek.win = el("weekWin").value;
  currentWeek.change = el("weekChange").value;
  if (persist()) toast("Weekly review saved");
});
el("quarterForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const quarter = data.quarters.find((item) => item.id === selectedQuarter);
  Object.assign(quarter, {
    theme: el("quarterTheme").value,
    goal: el("quarterGoal").value,
    measure: el("quarterMeasure").value,
    lead: el("quarterLead").value,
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

const dialog = el("backupDialog");
el("backupBtn").addEventListener("click", () => dialog.showModal());
el("closeDialog").addEventListener("click", () => dialog.close());
el("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `the-steward-backup-${dateKey(new Date())}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  data = blank();
  persist();
  window.location.reload();
});

renderToday();
renderWeek();
renderProgress();
if (dataLoadError) toast("Saved planner data could not be read. Check your browser storage before continuing.");
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Could not register the offline app shell.", error);
    });
  });
}
