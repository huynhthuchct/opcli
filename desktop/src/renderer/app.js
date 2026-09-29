const $ = (selector) => document.querySelector(selector);
const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
const fmtHours = (value) => `${Number(value || 0).toFixed(1).replace(/\.0$/, "")}h`;
const loggedTimeStatus = (value) => Number(value || 0) <= 0 ? "red" : Number(value) < 8 ? "yellow" : "green";
const savedTaskFilters = (() => { try { return JSON.parse(localStorage.getItem("opcli.allTasksFilters") || "{}"); } catch { return {}; } })();
const today = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
const state = { view: "dashboard", activityView: "week", activityAnchor: today(), plannerAnchor: today(), plannerUser: localStorage.getItem("opcli.plannerUser") || "", plannerSummary: { week: { total: 0, entries: 0 }, month: { total: 0, entries: 0 } }, tasks: [], tasksLoaded: false, projects: [], entries: [], planner: { blocks: [], reminder: { expectedHours: 8, enabled: true } }, settings: { email: "", remindersEnabled: true, weeklySummaryEnabled: true }, user: null, authDraft: { url: "", username: "" }, taskPage: 1, taskSearch: savedTaskFilters.search || "", taskStatus: savedTaskFilters.status || "", taskAssignee: savedTaskFilters.assignee || "", taskFrom: savedTaskFilters.from || "", taskTo: savedTaskFilters.to || "", taskFromAuto: Boolean(savedTaskFilters.fromAuto), taskToAuto: Boolean(savedTaskFilters.toAuto) };

function resultData(result) {
  if (!result?.ok) throw new Error(result?.error || "Request failed");
  return result.data;
}

function shell(content) {
  const active = (name) => state.view === name ? "active" : "";
  return `<div class="shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">o</span><span>opcli <i>desk</i></span></div>
      <div class="workspace-label">MY WORKSPACE</div>
      <nav>
        <button class="nav-item ${active("dashboard")}" data-view="dashboard"><span>⌂</span> Overview</button>
        <button class="nav-item ${active("tasks")}" data-view="tasks"><span>▤</span> All tasks</button>
        <button class="nav-item ${active("activity")}" data-view="activity"><span>◒</span> Activity</button>
        <button class="nav-item ${active("planner")}" data-view="planner"><span>□</span> Planner</button>
        <button class="nav-item ${active("settings")}" data-view="settings"><span>⚙</span> Settings</button>
      </nav>
      <div class="sidebar-bottom"><div class="sync-dot"></div><span>OpenProject connected</span><button id="logout" class="icon-button" title="Log out">↪</button></div>
    </aside>
    <main class="main"><header class="topbar"><div><div class="eyebrow">${new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div><h1>${state.view === "dashboard" ? "Good morning" : state.view[0].toUpperCase() + state.view.slice(1)}</h1></div><div class="top-actions"><button class="ghost-button" id="quick-log">＋ Log time</button><div class="avatar">${esc((state.user?.firstName || state.user?.name || "ME").slice(0, 2).toUpperCase())}</div></div></header><div id="notice"></div>${content}</main>
  </div>`;
}

function loginView(message = "") {
  const rememberedUrl = state.authDraft.url || localStorage.getItem("opcli.openProjectUrl") || "";
  return `<div class="login-page"><div class="login-orbit orbit-a"></div><div class="login-orbit orbit-b"></div><section class="login-card"><div class="brand login-brand"><span class="brand-mark">o</span><span>opcli <i>desk</i></span></div><div class="eyebrow">OPENPROJECT TIME OS</div><h1>Make every hour<br /><em>count.</em></h1><p class="muted">Log time, plan your week, and keep work moving without leaving your desk.</p>${message ? `<div class="error-banner">${esc(message)}</div>` : ""}<form id="login-form"><label>OpenProject URL<input name="url" type="url" placeholder="https://openproject.example.com" value="${esc(rememberedUrl)}" required /></label><label>Username<input name="username" autocomplete="username" value="${esc(state.authDraft.username || "")}" required /></label><label>Password<input name="password" type="password" autocomplete="current-password" required /></label><button class="primary-button full" type="submit">Connect to OpenProject <span>→</span></button></form><p class="login-hint">Your credentials stay on this device and are used only to connect directly to OpenProject.</p></section><div class="login-aside"><div class="quote">“The smallest unit of progress<br />is a <strong>logged hour.</strong>”</div><div class="mini-chart"><div style="height:38%"></div><div style="height:64%"></div><div style="height:50%"></div><div style="height:82%"></div><div style="height:71%"></div><div style="height:94%"></div><div style="height:60%"></div></div></div></div>`;
}

function stats(entries) {
  const total = entries.reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  const todayHours = entries.filter((entry) => entry.spentOn === today()).reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  return { total, todayHours };
}

function dashboardView() {
  const { total, todayHours } = stats(state.entries);
  const active = state.tasks.filter((task) => !/closed|done|resolved/i.test(task.status));
  const target = state.schedule?.endHour - state.schedule?.startHour - 1 || 8;
  const missing = Math.max(0, target - todayHours);
  const progress = Math.min(100, Math.round(((active[0]?.doneRatio || 0) / 100) * 100));
  return `<section class="hero-grid"><div class="hero-card"><div class="hero-glow"></div><div class="eyebrow light">THIS WEEK</div><div class="hero-number">${fmtHours(total)}</div><p>logged across ${state.entries.length} time entries</p><div class="hero-footer"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><div class="spark-bars">${[44, 70, 52, 86, 62].map((height) => `<i style="height:${height}%"></i>`).join("")}</div></div></div><div class="stat-card"><div class="card-top"><span>Today</span><span class="trend">↗ on track</span></div><strong>${fmtHours(todayHours)}</strong><div class="progress"><i style="width:${Math.min(100, todayHours / target * 100)}%"></i></div><small>${missing ? `${fmtHours(missing)} remaining` : "Daily target reached"}</small></div><div class="stat-card"><div class="card-top"><span>Active tasks</span><span class="badge purple">${active.length}</span></div><strong>${active.length}</strong><small>across all projects</small><button class="text-button" data-view="tasks">View all tasks →</button></div></section><section class="content-grid"><div class="panel"><div class="panel-heading"><div><div class="eyebrow">FOCUS</div><h2>Active work</h2></div><button class="ghost-button small" data-view="tasks">See all</button></div>${active.slice(0, 4).map((task) => `<div class="task-row"><div class="task-icon">${task.subject?.slice(0, 1).toUpperCase()}</div><div class="task-copy"><strong>#${task.id} ${esc(task.subject)}</strong><span>${esc(task.assignee)} · updated ${esc((task.updatedAt || "").slice(0, 10))}</span></div><div class="task-progress"><i style="width:${task.doneRatio || 0}%"></i><span>${task.doneRatio || 0}%</span></div></div>`).join("") || `<div class="empty">No active tasks found.</div>`}</div><div class="panel recommendation"><div class="eyebrow">SMART NUDGE</div><h2>${missing ? "A little time is missing" : "You're in a good rhythm"}</h2><p>${missing ? `You have <strong>${fmtHours(missing)}</strong> to log today. Pick a task and keep your timesheet tidy.` : "Your logged time is on target. Nice work keeping the record clean."}</p><button class="primary-button" id="recommend-log">${missing ? `Log ${fmtHours(Math.min(missing, 2))} now` : "Review activity"} <span>→</span></button><div class="recommend-meta"><span class="pulse"></span> Based on your schedule</div></div></section>`;
}

{
function tasksView() {
  return `<section class="page-heading"><div><div class="eyebrow">OPENPROJECT</div><h2>Every task, one place</h2></div><button class="primary-button" id="new-task">＋ New task</button></section><div class="toolbar"><input id="task-search" class="search" placeholder="Search by title or ID…" /><select id="status-filter"><option value="">All statuses</option><option>New</option><option>In progress</option><option>Closed</option></select></div><div class="panel table-panel"><div class="table-head"><span>Task</span><span>Status</span><span>Assignee</span><span>Updated</span><span>Progress</span><span></span></div><div id="task-list">${taskRows(state.tasks)}</div></div>`;
}

function taskRows(tasks) { return tasks.map((task) => `<div class="table-row"><div class="task-copy"><strong>#${task.id} ${esc(task.subject)}</strong><span>${esc(task.priority)}</span></div><span><b class="status-dot ${/progress/i.test(task.status) ? "blue" : /closed|done/i.test(task.status) ? "green" : "yellow"}></b>${esc(task.status)}</span><span>${esc(task.assignee)}</span><span>${esc((task.updatedAt || "").slice(0, 10))}</span><span class="row-progress"><i style="width:${task.doneRatio || 0}%"></i>${task.doneRatio || 0}%</span><button class="row-action" data-log-task="${task.id}">Log</button></div>`).join("") || `<div class="empty">No tasks match this search.</div>`; }

}

// Task table v2: fixed columns, client-side filters, and bounded pagination.
function tasksView() {
  const assignees = [...new Set(state.tasks.map((task) => task.assignee).filter(Boolean))].sort();
  const statuses = [...new Set(state.tasks.map((task) => task.status).filter(Boolean))].sort();
  return `<section class="page-heading"><div><div class="eyebrow">OPENPROJECT</div><h2>Every task, one place</h2></div><button class="primary-button" id="new-task">＋ New task</button></section><div class="toolbar task-filters"><input id="task-search" class="search" value="${esc(state.taskSearch)}" placeholder="Search by title or ID…" /><select id="status-filter"><option value="">All statuses</option>${statuses.map((status) => `<option value="${esc(status)}" ${status === state.taskStatus ? "selected" : ""}>${esc(status)}</option>`).join("")}</select><select id="assignee-filter"><option value="" ${state.taskAssignee ? "" : "selected"}>All users</option>${assignees.map((assignee) => `<option value="${esc(assignee)}" ${assignee === state.taskAssignee ? "selected" : ""}>${esc(assignee)}</option>`).join("")}</select><label class="date-filter">From<input id="task-from" type="date" value="${state.taskFrom}" /></label><label class="date-filter">To<input id="task-to" type="date" value="${state.taskTo}" /></label></div><div class="panel table-panel"><div class="table-head"><span>Task</span><span>Status</span><span>Assignee</span><span>Updated</span><span>Progress</span><span>Action</span></div><div id="task-list">${renderTaskTable()}</div></div>`;
}
function taskRows(tasks) { return tasks.map((task) => `<div class="table-row"><div class="task-copy"><strong>#${task.id} ${esc(task.subject)}</strong><span>${esc(task.priority)}</span></div><span class="cell-status"><b class="status-dot ${/progress/i.test(task.status) ? "blue" : /closed|done/i.test(task.status) ? "green" : "yellow"}></b>${esc(task.status)}</span><span class="cell-truncate">${esc(task.assignee)}</span><span>${esc((task.updatedAt || "").slice(0, 10))}</span><span class="row-progress"><i style="width:${task.doneRatio || 0}%"></i>${task.doneRatio || 0}%</span><button class="row-action" data-log-task="${task.id}">Log</button></div>`).join("") || `<div class="empty">No tasks match these filters.</div>`; }
function filteredTasks() { return state.tasks.filter((task) => (!state.taskSearch || `${task.id} ${task.subject}`.toLowerCase().includes(state.taskSearch.toLowerCase())) && (!state.taskStatus || task.status === state.taskStatus) && (!state.taskAssignee || task.assignee === state.taskAssignee) && (!state.taskFrom || (task.updatedAt || "").slice(0, 10) >= state.taskFrom) && (!state.taskTo || (task.updatedAt || "").slice(0, 10) <= state.taskTo)); }
function renderTaskTable() { const all = filteredTasks(); const pageCount = Math.max(1, Math.ceil(all.length / 10)); state.taskPage = Math.max(1, Math.min(state.taskPage, pageCount)); const rows = taskRows(all.slice((state.taskPage - 1) * 10, state.taskPage * 10)); return `${rows}<div class="pagination"><span>${all.length ? `${(state.taskPage - 1) * 10 + 1}–${Math.min(state.taskPage * 10, all.length)} of ${all.length}` : "0 tasks"}</span><div><button class="page-button" data-task-page="prev" ${state.taskPage <= 1 ? "disabled" : ""}>←</button><span class="page-number">Page ${state.taskPage} / ${pageCount}</span><button class="page-button" data-task-page="next" ${state.taskPage >= pageCount ? "disabled" : ""}>→</button></div></div>`; }

taskRows = (tasks) => tasks.map((task) => {
  const status = String(task.status || "Unknown").trim() || "Unknown";
  return `<div class="table-row"><div class="task-copy"><strong>#${task.id} ${esc(task.subject)}</strong><span>${esc(task.priority)}</span></div><div class="cell-status"><b class="status-dot ${/progress/i.test(status) ? "blue" : /closed|done/i.test(status) ? "green" : "yellow"}></b>${esc(status)}</div><div class="cell-truncate">${esc(task.assignee || "Unassigned")}</div><div>${esc((task.updatedAt || "").slice(0, 10))}</div><div class="row-progress"><i style="width:${task.doneRatio || 0}%"></i>${task.doneRatio || 0}%</div><button class="row-action" data-log-task="${task.id}">Log</button></div>`;
}).join("") || `<div class="empty">No tasks match these filters.</div>`;

function activityPeriod(view, anchor) {
  const date = new Date(`${anchor}T12:00:00`);
  if (view === "month") {
    const first = new Date(date.getFullYear(), date.getMonth(), 1);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return { from: first, to: last, label: date.toLocaleDateString(undefined, { month: "long", year: "numeric" }) };
  }
  const day = date.getDay() || 7;
  const from = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 1);
  const to = new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 7);
  return { from, to, label: `${from.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${to.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}` };
}
const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
function activityDayMarkup(date, currentMonth = true) {
  const key = dateKey(date);
  const entries = state.entries.filter((entry) => entry.spentOn === key);
  const byTask = new Map(); entries.forEach((entry) => byTask.set(entry.workPackageId, { id: entry.workPackageId, title: entry.workPackageTitle || `#${entry.workPackageId}`, hours: (byTask.get(entry.workPackageId)?.hours || 0) + Number(entry.hours || 0) }));
  const total = entries.reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  return `<div class="activity-day ${currentMonth ? "" : "outside-month"} ${key === today() ? "today" : ""}"><div class="activity-day-head"><strong>${date.getDate()}</strong><span>${total ? fmtHours(total) : ""}</span></div>${[...byTask.values()].slice(0, 3).map((task) => `<div class="activity-task" title="${esc(task.title)}"><span>${esc(task.title)}</span><b>${fmtHours(task.hours)}</b></div>`).join("")}<button class="day-log-button" data-log-day="${key}">＋ Log time</button></div>`;
}
function activityView() {
  const period = activityPeriod(state.activityView, state.activityAnchor);
  const days = [];
  if (state.activityView === "week") for (let cursor = new Date(period.from); cursor <= period.to; cursor.setDate(cursor.getDate() + 1)) days.push(new Date(cursor));
  else {
    const cursor = new Date(period.from); cursor.setDate(cursor.getDate() - ((cursor.getDay() || 7) - 1));
    const end = new Date(period.to); end.setDate(end.getDate() + (7 - (end.getDay() || 7)));
    for (; cursor <= end; cursor.setDate(cursor.getDate() + 1)) days.push(new Date(cursor));
  }
  const grouped = new Map(); state.entries.forEach((entry) => grouped.set(entry.spentOn, (grouped.get(entry.spentOn) || 0) + Number(entry.hours || 0)));
  const total = [...grouped.values()].reduce((sum, hours) => sum + hours, 0);
  const taskCount = new Set(state.entries.map((entry) => entry.workPackageId)).size;
  const average = grouped.size ? total / grouped.size : 0;
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => `<span>${day}</span>`).join("");
  return `<section class="page-heading activity-heading"><div><div class="eyebrow">TIME INTELLIGENCE</div><h2>Your activity</h2><div class="period-label">${esc(period.label)}</div></div><div class="activity-controls"><button class="ghost-button small" data-activity-nav="prev">←</button><button class="ghost-button small" data-activity-today>Today</button><button class="ghost-button small" data-activity-nav="next">→</button><div class="segmented"><button class="${state.activityView === "week" ? "selected" : ""}" data-activity="week">Week</button><button class="${state.activityView === "month" ? "selected" : ""}" data-activity="month">Month</button></div></div></section><div class="activity-summary"><div><span>Total logged</span><strong>${fmtHours(total)}</strong></div><div><span>Time entries</span><strong>${state.entries.length}</strong></div><div><span>Logged days</span><strong>${grouped.size}</strong></div><div><span>Avg / logged day</span><strong>${fmtHours(average)}</strong></div></div><section class="panel activity-calendar-panel"><div class="calendar-weekdays">${weekdays}</div><div class="activity-calendar ${state.activityView === "week" ? "week-calendar" : "month-calendar"}">${days.map((date) => activityDayMarkup(date, state.activityView === "week" || date.getMonth() === period.from.getMonth())).join("")}</div>${!state.entries.length ? `<div class="empty">No activity in this period. Add a log from any day above.</div>` : ""}</section><section class="panel activity-focus"><div class="eyebrow">BY TASK</div><h2>Where time went</h2>${[...new Set(state.entries.map((entry) => entry.workPackageTitle))].slice(0, 5).map((title, index) => { const hours = state.entries.filter((entry) => entry.workPackageTitle === title).reduce((sum, entry) => sum + Number(entry.hours || 0), 0); return `<div class="breakdown"><span class="rank">0${index + 1}</span><span class="truncate">${esc(title || "Untitled")}</span><strong>${fmtHours(hours)}</strong></div>`; }).join("") || `<div class="empty">No tasks logged yet.</div>`}</section>`;
}

function plannerView() {
  const weekStart = plannerWeekStart(state.plannerAnchor);
  const monday = new Date(`${weekStart}T12:00:00`);
  const days = [...Array(5)].map((_, index) => { const date = new Date(monday); date.setDate(date.getDate() + index); return date; });
  const weekEnd = new Date(monday); weekEnd.setDate(weekEnd.getDate() + 4);
  const weekLabel = `${monday.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${weekEnd.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
  const monthLabel = monday.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const blocks = state.planner.blocks || [];
  const plannerUsers = [...new Set(state.tasks.map((task) => task.assignee).filter((assignee) => assignee && assignee !== "Unassigned"))].sort();
  const plannerTasksForDate = (date) => state.tasks.filter((task) => (!state.plannerUser || task.assignee === state.plannerUser) && !/closed|done|resolved/i.test(task.status || "") && (task.startDate || task.dueDate) && (date >= (task.startDate || task.dueDate) && date <= (task.dueDate || task.startDate)));
  const weekSummary = state.plannerSummary.week;
  const monthSummary = state.plannerSummary.month;
  return `<section class="page-heading planner-heading"><div><div class="eyebrow">PERSONAL PLAN</div><h2>Shape your week</h2><div class="period-label">${esc(weekLabel)}</div></div><div class="planner-controls"><select id="planner-user"><option value="">All users</option>${plannerUsers.map((user) => `<option value="${esc(user)}" ${user === state.plannerUser ? "selected" : ""}>${esc(user)}</option>`).join("")}</select><button class="ghost-button small" data-planner-nav="prev">←</button><button class="ghost-button small" data-planner-today>Today</button><button class="ghost-button small" data-planner-nav="next">→</button><button class="primary-button" id="new-block">＋ Add focus block</button></div></section><div class="planner-summary"><div><span>Week logged</span><strong>${fmtHours(weekSummary.total)}</strong><small>${weekSummary.entries} entries · ${esc(weekLabel)}</small></div><div><span>Month logged</span><strong>${fmtHours(monthSummary.total)}</strong><small>${monthSummary.entries} entries · ${esc(monthLabel)}</small></div></div><div class="planner-tip"><span>✦</span> Tasks are shown on each planned day from their OpenProject start/due dates. Drag focus blocks to move them.</div><div class="planner"><div class="time-axis">${[8, 10, 12, 14, 16].map((hour) => `<span>${String(hour).padStart(2, "0")}:00</span>`).join("")}</div>${days.map((day) => { const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`; const dayTasks = plannerTasksForDate(date); return `<div class="day-column" data-date="${date}"><div class="day-label ${date === today() ? "today" : ""}">${day.toLocaleDateString(undefined, { weekday: "short" })}<b>${day.getDate()}</b></div><div class="day-grid">${[...Array(5)].map((_, hour) => `<i style="top:${hour * 25}%"></i>`).join("")}<div class="planner-task-list">${dayTasks.slice(0, 4).map((task) => `<button class="planner-task" data-planner-task="${task.id}" data-tooltip="${esc(task.subject)}"><span class="planner-task-dot"></span><strong>#${task.id} ${esc(task.subject)}</strong><small>${esc(task.status || "Task")} · ${Number(task.doneRatio || 0)}%</small></button>`).join("")}${dayTasks.length > 4 ? `<span class="planner-more">+${dayTasks.length - 4} more</span>` : ""}</div>${blocks.filter((block) => block.date === date).map((block) => `<div class="plan-block" draggable="true" data-block="${block.id}" style="top:${Math.max(0, (block.start - 480) / 600 * 100)}%;height:${Math.max(5, (block.end - block.start) / 600 * 100)}%"><strong>${esc(block.title)}</strong><small>${String(Math.floor(block.start / 60)).padStart(2, "0")}:${String(block.start % 60).padStart(2, "0")} – ${String(Math.floor(block.end / 60)).padStart(2, "0")}:${String(block.end % 60).padStart(2, "0")}</small><span class="resize-handle"></span></div>`).join("")}</div></div>`; }).join("")}</div>`;
}

function settingsView() {
  return `<section class="page-heading"><div><div class="eyebrow">PREFERENCES</div><h2>Settings</h2></div></section><section class="panel settings-panel"><form id="settings-form"><div class="eyebrow">REMINDERS</div><label>Email<input name="email" type="email" value="${esc(state.settings.email || "")}" placeholder="you@company.com" /><small class="muted">Email dùng cho cấu hình reminder/weekly summary sau này.</small></label><label class="check"><input name="remindersEnabled" type="checkbox" ${state.settings.remindersEnabled ? "checked" : ""} /> Nhắc nếu sau 17:00 chưa logtime hôm nay</label><label class="check"><input name="weeklySummaryEnabled" type="checkbox" ${state.settings.weeklySummaryEnabled ? "checked" : ""} /> Summary cuối tuần</label><button class="primary-button" type="submit">Save settings <span>→</span></button></form></section>`;
}

async function render() {
  const app = $("#app");
  if (state.view === "login") { app.innerHTML = loginView(); bindLogin(); return; }
  let content = state.view === "dashboard" ? dashboardView() : state.view === "tasks" ? tasksViewV3() : state.view === "activity" ? activityView() : state.view === "settings" ? settingsView() : plannerView();
  app.innerHTML = shell(content); bindShellV3();
}

function bindLogin() {
  const urlInput = $("#login-form input[name=url]");
  urlInput.addEventListener("input", () => { state.authDraft.url = urlInput.value; localStorage.setItem("opcli.openProjectUrl", urlInput.value); });
  $("#login-form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const button = event.currentTarget.querySelector("button"); localStorage.setItem("opcli.openProjectUrl", form.get("url")); button.disabled = true; button.innerHTML = "Connecting…"; try { const data = resultData(await window.opcli.login({ url: form.get("url"), username: form.get("username"), password: form.get("password") })); state.user = data; state.view = "dashboard"; await loadData(); await render(); } catch (error) { $(".login-card").insertAdjacentHTML("beforeend", `<div class="error-banner">${esc(error.message)}</div>`); button.disabled = false; button.innerHTML = "Connect to OpenProject <span>→</span>"; } });
}

async function loadData() { const data = resultData(await window.opcli.dashboard()); Object.assign(state, data); state.tasks = data.tasks || []; state.entries = data.entries || []; state.projects = resultData(await window.opcli.projects()); state.planner = resultData(await window.opcli.plannerLoad()); state.settings = resultData(await window.opcli.settingsLoad()); }
async function loadSettings() { state.settings = resultData(await window.opcli.settingsLoad()); }
async function loadTasks(options = {}) { state.tasks = resultData(await window.opcli.tasks(options)); state.tasksLoaded = true; state.taskPage = 1; state.taskTimesLoading = true; void loadTaskTimes(); }
async function loadTaskTimes() {
  try {
    const totals = resultData(await window.opcli.taskTimes());
    state.tasks = state.tasks.map((task) => ({ ...task, loggedTime: Number(totals[task.id] || 0) }));
    state.taskTimesLoading = false;
    if (state.view === "tasks" && $("#task-table-content")) {
      $("#task-table-content").innerHTML = renderTaskTableV3();
      bindTaskActionsV3();
    }
  } catch (error) {
    state.taskTimesLoading = false;
    if (state.view === "tasks") notice(error.message, "error");
  }
}
async function loadActivity() { const data = resultData(await window.opcli.activity({ view: state.activityView, anchor: state.activityAnchor })); state.entries = data.entries || []; state.activityRange = data; }
function plannerWeekStart(anchor) { const date = new Date(`${anchor}T12:00:00`); const day = date.getDay() || 7; date.setDate(date.getDate() - day + 1); return dateKey(date); }
function plannerSummary(entries) { return { total: entries.reduce((sum, entry) => sum + Number(entry.hours || 0), 0), entries: entries.length }; }
async function loadPlannerSummary() {
  const [week, month] = await Promise.all([
    window.opcli.activity({ view: "week", anchor: state.plannerAnchor }),
    window.opcli.activity({ view: "month", anchor: state.plannerAnchor }),
  ]);
  state.plannerSummary = { week: plannerSummary(resultData(week).entries || []), month: plannerSummary(resultData(month).entries || []) };
}
function notice(message, type = "success") { $("#notice").innerHTML = `<div class="notice ${type}">${esc(message)}</div>`; setTimeout(() => { const node = $("#notice .notice"); if (node) node.remove(); }, 3500); }
function saveTaskFilters() { localStorage.setItem("opcli.allTasksFilters", JSON.stringify({ search: state.taskSearch, status: state.taskStatus, assignee: state.taskAssignee, from: state.taskFrom, to: state.taskTo, fromAuto: state.taskFromAuto, toAuto: state.taskToAuto })); }

{
function bindShell() {
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", async () => { state.view = button.dataset.view; if (state.view === "tasks") await loadTasks(); if (state.view === "activity") await loadActivity(); await render(); }));
  $("#logout").addEventListener("click", async () => { await window.opcli.logout(); state.view = "login"; await render(); });
  $("#quick-log")?.addEventListener("click", () => openLogModal());
  $("#recommend-log")?.addEventListener("click", () => state.view === "dashboard" ? openLogModal() : null);
  $("#new-task")?.addEventListener("click", () => openTaskModal());
  $("#refresh-tasks")?.addEventListener("click", async (event) => { const button = event.currentTarget; button.disabled = true; button.textContent = "Refreshing…"; try { const [tasksResult, totalsResult] = await Promise.all([window.opcli.tasks({ assignee: state.taskAssignee || "all" }), window.opcli.taskTimes()]); const tasks = resultData(tasksResult); const totals = resultData(totalsResult); state.tasks = tasks.map((task) => ({ ...task, loggedTime: Number(totals[task.id] || 0) })); state.tasksLoaded = true; state.taskTimesLoading = false; state.taskPage = 1; await render(); notice("All tasks refreshed from OpenProject."); } catch (error) { button.disabled = false; button.textContent = "↻ Refresh"; notice(error.message, "error"); } });
  $("#new-block")?.addEventListener("click", () => { const date = new Date(); const monday = (date.getDay() || 7) - 1; date.setDate(date.getDate() - monday); state.planner.blocks.push({ id: crypto.randomUUID(), date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`, start: 540, end: 630, title: "Focus block" }); void savePlanner(); void render(); });
  document.querySelectorAll("[data-activity]").forEach((button) => button.addEventListener("click", async () => { state.activityView = button.dataset.activity; await loadActivity(); await render(); }));
  document.querySelectorAll("[data-activity-nav]").forEach((button) => button.addEventListener("click", async () => { const anchor = new Date(`${state.activityAnchor}T12:00:00`); if (state.activityView === "week") anchor.setDate(anchor.getDate() + (button.dataset.activityNav === "next" ? 7 : -7)); else anchor.setMonth(anchor.getMonth() + (button.dataset.activityNav === "next" ? 1 : -1), 1); state.activityAnchor = dateKey(anchor); await loadActivity(); await render(); }));
  $("[data-activity-today]")?.addEventListener("click", async () => { state.activityAnchor = today(); await loadActivity(); await render(); });
  document.querySelectorAll("[data-log-day]").forEach((button) => button.addEventListener("click", () => openLogModalForActivity(undefined, button.dataset.logDay)));
  $("#task-search")?.addEventListener("input", async (event) => { const tasks = resultData(await window.opcli.tasks({ search: event.target.value })); $("#task-list").innerHTML = taskRows(tasks); });
  document.querySelectorAll("[data-log-task]").forEach((button) => button.addEventListener("click", () => openLogModal(Number(button.dataset.logTask))));
  bindPlannerDrag();
}

}

function bindTaskActions() { document.querySelectorAll("[data-log-task]").forEach((button) => button.addEventListener("click", () => openLogModal(Number(button.dataset.logTask)))); document.querySelectorAll("[data-task-page]").forEach((button) => button.addEventListener("click", () => { state.taskPage += button.dataset.taskPage === "next" ? 1 : -1; $("#task-list").innerHTML = renderTaskTable(); bindTaskActions(); })); }

// The task list uses a real table so every header and value shares the same
// column definition. The previous div/grid renderer could drift when long
// OpenProject values were returned.
function taskTableRow(task) {
  const status = String(task.status || "Unknown").trim() || "Unknown";
  const statusClass = /progress/i.test(status) ? "blue" : /closed|done|resolved/i.test(status) ? "green" : "yellow";
  const created = String(task.createdAt || "").slice(0, 10) || "—";
  const updated = String(task.updatedAt || "").slice(0, 10) || "—";
  const progress = Math.max(0, Math.min(100, Number(task.doneRatio || 0)));
  const hasLogged = task.loggedTime !== undefined && !state.taskTimesLoading;
  const logged = Number(task.loggedTime || 0);
  const loggedMarkup = hasLogged ? `<span class="logged-time-value"><b class="logged-dot ${loggedTimeStatus(logged)}" title="${logged <= 0 ? "No logged time" : logged < 8 ? "Below 8h" : "8h or more"}"></b>${fmtHours(logged)}</span>` : `<span class="logged-time-loading">Loading…</span>`;
  return `<tr><td class="task-cell"><strong>#${task.id} ${esc(task.subject || "Untitled")}</strong><span>${esc(task.priority || "—")}</span></td><td><span class="status-value"><b class="status-dot ${statusClass}"></b>${esc(status)}</span></td><td class="assignee-cell" title="${esc(task.assignee || "Unassigned")}">${esc(task.assignee || "Unassigned")}</td><td class="date-cell">${esc(created)}</td><td class="date-cell">${esc(updated)}</td><td class="logged-cell">${loggedMarkup}</td><td><div class="progress-value"><i style="width:${progress}%"></i><span>${progress}%</span></div></td><td><div class="row-actions"><button class="row-action" data-view-task="${task.id}">View</button><button class="row-action" data-log-task="${task.id}">Log</button></div></td></tr>`;
}

function renderTaskTableV3() {
  const all = filteredTasks();
  const pageCount = Math.max(1, Math.ceil(all.length / 10));
  state.taskPage = Math.max(1, Math.min(state.taskPage, pageCount));
  const page = all.slice((state.taskPage - 1) * 10, state.taskPage * 10);
  const rows = page.map(taskTableRow).join("") || `<tr><td colspan="8" class="empty">No tasks match these filters.</td></tr>`;
  return `<div class="table-scroll"><table class="tasks-table"><thead><tr><th>Task</th><th>Status</th><th>Assignee</th><th>Created</th><th>Updated</th><th>Logged time</th><th>Progress</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div><div class="pagination"><span>${all.length ? `${(state.taskPage - 1) * 10 + 1}–${Math.min(state.taskPage * 10, all.length)} of ${all.length}` : "0 tasks"}</span><div><button class="page-button" data-task-page="prev" ${state.taskPage <= 1 ? "disabled" : ""}>←</button><span class="page-number">Page ${state.taskPage} / ${pageCount}</span><button class="page-button" data-task-page="next" ${state.taskPage >= pageCount ? "disabled" : ""}>→</button></div></div>`;
}

function tasksViewV3() {
  const assignees = [...new Set(state.tasks.map((task) => task.assignee).filter(Boolean))].sort();
  const statuses = [...new Set(state.tasks.map((task) => task.status).filter(Boolean))].sort();
  return `<section class="page-heading"><div><div class="eyebrow">OPENPROJECT</div><h2>Every task, one place</h2></div><div class="task-heading-actions"><button class="ghost-button" id="refresh-tasks">↻ Refresh</button><button class="primary-button" id="new-task">＋ New task</button></div></section><div class="toolbar task-filters"><input id="task-search" class="search" value="${esc(state.taskSearch)}" placeholder="Search by title or ID…" /><select id="status-filter"><option value="">All statuses</option>${statuses.map((status) => `<option value="${esc(status)}" ${status === state.taskStatus ? "selected" : ""}>${esc(status)}</option>`).join("")}</select><select id="assignee-filter"><option value="" ${state.taskAssignee ? "" : "selected"}>All users</option>${assignees.map((assignee) => `<option value="${esc(assignee)}" ${assignee === state.taskAssignee ? "selected" : ""}>${esc(assignee)}</option>`).join("")}</select><label class="date-filter"><span>From</span><input id="task-from" type="date" value="${state.taskFrom}" /><span class="date-option"><input id="task-from-auto" type="checkbox" ${state.taskFromAuto ? "checked" : ""} /> Auto-fill</span></label><label class="date-filter"><span>To</span><input id="task-to" type="date" value="${state.taskTo}" /><span class="date-option"><input id="task-to-auto" type="checkbox" ${state.taskToAuto ? "checked" : ""} /> Auto-fill</span></label></div><div class="panel table-panel task-table-panel"><div id="task-table-content">${renderTaskTableV3()}</div></div>`;
}

function bindTaskActionsV3() {
  document.querySelectorAll("[data-view-task]").forEach((button) => button.addEventListener("click", () => openTaskDetail(Number(button.dataset.viewTask))));
  document.querySelectorAll("[data-log-task]").forEach((button) => button.addEventListener("click", () => openLogModal(Number(button.dataset.logTask))));
  document.querySelectorAll("[data-task-page]").forEach((button) => button.addEventListener("click", () => {
    state.taskPage += button.dataset.taskPage === "next" ? 1 : -1;
    $("#task-table-content").innerHTML = renderTaskTableV3();
    bindTaskActionsV3();
  }));
}

function bindShellV3() {
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", async () => { state.view = button.dataset.view; if (state.view === "tasks" && !state.tasksLoaded) await loadTasks({ assignee: state.taskAssignee || "all", search: state.taskSearch || undefined }); if (state.view === "activity") await loadActivity(); if (state.view === "planner") await loadPlannerSummary(); if (state.view === "settings") await loadSettings(); await render(); }));
  $("#logout").addEventListener("click", async () => { await window.opcli.logout(); state.view = "login"; await render(); });
  $("#quick-log")?.addEventListener("click", () => openLogModal());
  $("#recommend-log")?.addEventListener("click", () => openLogModal());
  $("#new-task")?.addEventListener("click", () => openTaskModal());
  $("#settings-form")?.addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const button = event.currentTarget.querySelector("button[type=submit]"); button.disabled = true; try { state.settings = resultData(await window.opcli.settingsSave({ email: form.get("email") || "", remindersEnabled: form.get("remindersEnabled") === "on", weeklySummaryEnabled: form.get("weeklySummaryEnabled") === "on" })); notice("Settings saved."); } catch (error) { notice(error.message, "error"); } finally { button.disabled = false; } });
  const refreshActivity = async () => {
    await render();
    try { await loadActivity(); } catch (error) { state.entries = []; await render(); notice(error.message, "error"); return; }
    await render();
  };
  document.querySelectorAll("[data-activity]").forEach((button) => button.addEventListener("click", async () => { state.activityView = button.dataset.activity; await refreshActivity(); }));
  document.querySelectorAll("[data-activity-nav]").forEach((button) => button.addEventListener("click", async () => {
    const anchor = new Date(`${state.activityAnchor}T12:00:00`);
    const direction = button.dataset.activityNav === "next" ? 1 : -1;
    if (state.activityView === "week") anchor.setDate(anchor.getDate() + direction * 7);
    else anchor.setMonth(anchor.getMonth() + direction, 1);
    state.activityAnchor = dateKey(anchor);
    await refreshActivity();
  }));
  $("[data-activity-today]")?.addEventListener("click", async () => {
    state.activityAnchor = today();
    await refreshActivity();
  });
  document.querySelectorAll("[data-planner-nav]").forEach((button) => button.addEventListener("click", async () => {
    const anchor = new Date(`${plannerWeekStart(state.plannerAnchor)}T12:00:00`);
    anchor.setDate(anchor.getDate() + (button.dataset.plannerNav === "next" ? 7 : -7));
    state.plannerAnchor = dateKey(anchor);
    await loadPlannerSummary();
    await render();
  }));
  $("[data-planner-today]")?.addEventListener("click", async () => { state.plannerAnchor = today(); await loadPlannerSummary(); await render(); });
  $("#planner-user")?.addEventListener("change", async (event) => { state.plannerUser = event.target.value; localStorage.setItem("opcli.plannerUser", state.plannerUser); await render(); });
  document.querySelectorAll("[data-log-day]").forEach((button) => button.addEventListener("click", () => openLogModalForActivity(undefined, button.dataset.logDay)));
  $("#refresh-tasks")?.addEventListener("click", async (event) => { const button = event.currentTarget; button.disabled = true; button.textContent = "Refreshing…"; try { const [tasksResult, totalsResult] = await Promise.all([window.opcli.tasks({ assignee: state.taskAssignee || "all", search: state.taskSearch || undefined }), window.opcli.taskTimes()]); const tasks = resultData(tasksResult); const totals = resultData(totalsResult); state.tasks = tasks.map((task) => ({ ...task, loggedTime: Number(totals[task.id] || 0) })); state.tasksLoaded = true; state.taskTimesLoading = false; state.taskPage = 1; await render(); notice("All tasks refreshed from OpenProject."); } catch (error) { button.disabled = false; button.textContent = "↻ Refresh"; notice(error.message, "error"); } });
  const refreshTaskTable = () => { state.taskPage = 1; $("#task-table-content").innerHTML = renderTaskTableV3(); bindTaskActionsV3(); };
  $("#task-search")?.addEventListener("input", (event) => { state.taskSearch = event.target.value; saveTaskFilters(); refreshTaskTable(); });
  $("#status-filter")?.addEventListener("change", (event) => { state.taskStatus = event.target.value; saveTaskFilters(); refreshTaskTable(); });
  $("#assignee-filter")?.addEventListener("change", async (event) => { state.taskAssignee = event.target.value; saveTaskFilters(); await loadTasks({ assignee: state.taskAssignee || "all", search: state.taskSearch || undefined }); await render(); });
  $("#task-from")?.addEventListener("change", (event) => { state.taskFrom = event.target.value; state.taskFromAuto = false; saveTaskFilters(); refreshTaskTable(); });
  $("#task-to")?.addEventListener("change", (event) => { state.taskTo = event.target.value; state.taskToAuto = false; saveTaskFilters(); refreshTaskTable(); });
  $("#task-from-auto")?.addEventListener("change", (event) => { state.taskFromAuto = event.target.checked; state.taskFrom = event.target.checked ? today() : ""; saveTaskFilters(); refreshTaskTable(); });
  $("#task-to-auto")?.addEventListener("change", (event) => { state.taskToAuto = event.target.checked; state.taskTo = event.target.checked ? today() : ""; saveTaskFilters(); refreshTaskTable(); });
  document.querySelectorAll("[data-planner-task]").forEach((button) => button.addEventListener("click", () => openTaskDetail(Number(button.dataset.plannerTask))));
  bindTaskActionsV3();
  bindPlannerDrag();
}
function bindShell() {
  document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", async () => { state.view = button.dataset.view; if (state.view === "tasks") await loadTasks(); if (state.view === "activity") await loadActivity(); await render(); }));
  $("#logout").addEventListener("click", async () => { await window.opcli.logout(); state.view = "login"; await render(); });
  $("#quick-log")?.addEventListener("click", () => openLogModal());
  $("#recommend-log")?.addEventListener("click", () => state.view === "dashboard" ? openLogModal() : null);
  $("#new-task")?.addEventListener("click", () => openTaskModal());
  $("#new-block")?.addEventListener("click", () => { const date = new Date(); const monday = (date.getDay() || 7) - 1; date.setDate(date.getDate() - monday); state.planner.blocks.push({ id: crypto.randomUUID(), date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`, start: 540, end: 630, title: "Focus block" }); void savePlanner(); void render(); });
  document.querySelectorAll("[data-activity]").forEach((button) => button.addEventListener("click", async () => { state.activityView = button.dataset.activity; await loadActivity(); await render(); }));
  const refreshTaskTable = () => { state.taskPage = 1; $("#task-list").innerHTML = renderTaskTable(); bindTaskActions(); };
  $("#task-search")?.addEventListener("input", (event) => { state.taskSearch = event.target.value; refreshTaskTable(); });
  $("#status-filter")?.addEventListener("change", (event) => { state.taskStatus = event.target.value; refreshTaskTable(); });
  $("#assignee-filter")?.addEventListener("change", (event) => { state.taskAssignee = event.target.value; refreshTaskTable(); });
  $("#task-from")?.addEventListener("change", (event) => { state.taskFrom = event.target.value; refreshTaskTable(); });
  $("#task-to")?.addEventListener("change", (event) => { state.taskTo = event.target.value; refreshTaskTable(); });
  bindTaskActions();
  bindPlannerDrag();
}

function modal(content) { const node = document.createElement("div"); node.className = "modal-backdrop"; node.innerHTML = `<div class="modal">${content}</div>`; document.body.appendChild(node); node.addEventListener("click", (event) => { if (event.target === node || event.target.closest("[data-close]")) node.remove(); }); return node; }
function repositoryList(repositories, taskId, repoTime = []) {
  return repositories.length ? repositories.map((repository, index) => { const status = repoTime.find((item) => item.path === repository.path); const mismatch = status && status.branchMatches === false; return `<div class="repo-chip"><span class="repo-dot ${mismatch ? "mismatch" : status?.unsynced ? "unsynced" : "synced"}" title="${mismatch ? `Branch must be op-${taskId}` : status?.unsynced ? "Unsynced local time" : "Synced"}"></span><div><strong>${esc(repository.name)} <small>${esc(status?.currentBranch || repository.branch || "")}</small></strong><span>${esc(repository.path)} · ${esc(status?.trackedLabel || "0m")}${mismatch ? ` · expected op-${taskId}` : ""}${status?.oldestUncommittedAt ? ` · since ${esc(status.oldestUncommittedAt.slice(0, 16).replace("T", " "))}` : ""}</span></div>${status?.unsynced && !mismatch ? `<button class="row-action repo-sync" data-repo-sync="${esc(repository.path)}">Sync time</button>` : ""}<button class="icon-button repo-remove" data-repo-index="${index}" data-repo-task="${taskId}" title="Remove repository">×</button></div>`; }).join("") : `<p class="muted">No repositories attached yet.</p>`;
}
function bindRepositoryActions(node, taskId, repositories, repoTime) {
  node.querySelector("#add-repositories")?.addEventListener("click", async () => {
    const picked = resultData(await window.opcli.pickRepositories());
    const merged = [...repositories, ...picked.filter((candidate) => !repositories.some((current) => current.path === candidate.path))];
    resultData(await window.opcli.saveTaskRepositories({ taskId, repositories: merged }));
    repositories.splice(0, repositories.length, ...merged);
    const nextStatus = resultData(await window.opcli.repoStatus(taskId));
    node.querySelector("#task-repositories").innerHTML = repositoryList(repositories, taskId, nextStatus);
    bindRepositoryActions(node, taskId, repositories, nextStatus);
  });
  node.querySelectorAll("[data-repo-index]").forEach((button) => button.addEventListener("click", async () => {
    const next = repositories.filter((_, index) => index !== Number(button.dataset.repoIndex));
    resultData(await window.opcli.saveTaskRepositories({ taskId, repositories: next }));
    repositories.splice(0, repositories.length, ...next);
    const nextStatus = resultData(await window.opcli.repoStatus(taskId));
    node.querySelector("#task-repositories").innerHTML = repositoryList(repositories, taskId, nextStatus);
    bindRepositoryActions(node, taskId, repositories, nextStatus);
  }));
  node.querySelectorAll("[data-repo-sync]").forEach((button) => button.addEventListener("click", async () => {
    button.disabled = true; button.textContent = "Syncing…";
    try { resultData(await window.opcli.syncRepoTime({ taskId, repositoryPath: button.dataset.repoSync })); node.remove(); openTaskDetail(taskId); } catch (error) { button.disabled = false; button.textContent = "Sync time"; node.querySelector("#task-repositories").insertAdjacentHTML("beforebegin", `<div class="error-banner">${esc(error.message)}</div>`); }
  }));
}
function timeEntriesSection(entries) {
  return `<div class="detail-section time-entry-section"><div class="repo-heading"><div><div class="eyebrow">TIME ENTRIES</div><span class="muted">${entries.length} entries · edit or remove directly on OpenProject</span></div></div>${entries.length ? `<div class="time-entry-list">${entries.map((entry) => `<div class="time-entry-row"><div><strong>${fmtHours(entry.hours)}</strong><span>${esc(entry.spentOn)} · ${esc(entry.user || "You")}</span>${entry.comment ? `<p>${esc(entry.comment)}</p>` : ""}</div><div class="row-actions"><button class="row-action" data-edit-time="${entry.id}">Edit</button><button class="row-action danger" data-delete-time="${entry.id}">Delete</button></div></div>`).join("")}</div>` : `<p class="muted">No time entries for this task.</p>`}</div>`;
}
function bindTimeEntryActions(node, taskId, entries) {
  node.querySelectorAll("[data-edit-time]").forEach((button) => button.addEventListener("click", () => openEditTimeEntry(entries.find((entry) => entry.id === Number(button.dataset.editTime)), taskId, node)));
  node.querySelectorAll("[data-delete-time]").forEach((button) => button.addEventListener("click", async () => {
    if (!window.confirm("Delete this time entry from OpenProject?")) return;
    button.disabled = true;
    button.textContent = "Deleting…";
    try {
      resultData(await window.opcli.deleteTimeEntry(Number(button.dataset.deleteTime)));
      node.remove();
      notice("Time entry deleted from OpenProject.");
    } catch (error) {
      button.disabled = false;
      button.textContent = "Delete";
      node.querySelector(".time-entry-section")?.insertAdjacentHTML("afterbegin", `<div class="error-banner">${esc(error.message)}</div>`);
    }
  }));
}
function openEditTimeEntry(entry, taskId, detailNode) {
  if (!entry) return;
  const editNode = modal(`<button class="modal-close" data-close>×</button><div class="eyebrow">TIME ENTRY #${entry.id}</div><h2>Edit logged time</h2><form id="edit-time-form"><div class="form-grid"><label>Hours<input name="hours" type="number" min="0.25" step="0.25" value="${Number(entry.hours || 0)}" required /></label><label>Date<input name="spentOn" type="date" value="${esc(entry.spentOn)}" required /></label></div><label>Note<textarea name="comment">${esc(entry.comment || "")}</textarea></label><div class="detail-footer"><button class="ghost-button" type="button" data-close>Cancel</button><button class="primary-button" type="submit">Save changes <span>→</span></button></div></form>`);
  editNode.querySelector("form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      resultData(await window.opcli.updateTimeEntry({ id: entry.id, hours: Number(form.get("hours")), spentOn: form.get("spentOn"), comment: form.get("comment") || "" }));
      editNode.remove();
      entry.hours = Number(form.get("hours"));
      entry.spentOn = form.get("spentOn");
      entry.comment = form.get("comment") || "";
      const timeSection = detailNode.querySelector(".time-entry-section");
      if (timeSection) timeSection.outerHTML = timeEntriesSection(entries);
      detailNode.querySelector(".detail-stats > div:nth-child(2) strong").textContent = fmtHours(entries.reduce((sum, item) => sum + Number(item.hours || 0), 0));
      bindTimeEntryActions(detailNode, taskId, entries);
      notice("Time entry updated on OpenProject.");
    } catch (error) {
      button.disabled = false;
      button.textContent = "Save changes →";
      editNode.querySelector("form")?.insertAdjacentHTML("afterbegin", `<div class="error-banner">${esc(error.message)}</div>`);
    }
  });
}
async function openTaskDetail(taskId) {
  const localTask = state.tasks.find((task) => task.id === taskId) || { id: taskId, subject: "Task", status: "Unknown", assignee: "Unassigned", priority: "—", loggedTime: 0, doneRatio: 0, updatedAt: "" };
  const node = modal(`<button class="modal-close" data-close>×</button><div class="eyebrow">TASK #${localTask.id}</div><h2 class="detail-title">${esc(localTask.subject)}</h2><div class="detail-meta"><span class="detail-badge">${esc(localTask.status)}</span><span>${esc(localTask.assignee || "Unassigned")}</span><span>${esc(localTask.priority || "—")}</span></div><div class="detail-stats"><div><span>Progress</span><strong>${Number(localTask.doneRatio || 0)}%</strong></div><div><span>Logged time</span><strong>${fmtHours(localTask.loggedTime || 0)}</strong></div><div><span>Updated</span><strong>${esc((localTask.updatedAt || "").slice(0, 10) || "—")}</strong></div></div><div class="detail-loading">Loading description and activity…</div>`);
  try {
    const data = resultData(await window.opcli.taskDetail(taskId));
    const task = data.task;
    const entries = data.entries || [];
    const repositories = data.repositories || [];
    const repoTime = data.repoTime || [];
    node.querySelector(".modal").innerHTML = `<button class="modal-close" data-close>×</button><div class="eyebrow">TASK #${task.id}</div><h2 class="detail-title">${esc(task.subject)}</h2><div class="detail-meta"><span class="detail-badge">${esc(task.status)}</span><span>${esc(task.assignee || "Unassigned")}</span><span>${esc(task.priority || "—")}</span></div><div class="detail-stats"><div><span>Progress</span><strong>${Number(task.doneRatio || 0)}%</strong></div><div><span>Logged time</span><strong>${fmtHours(task.loggedTime || 0)}</strong></div><div><span>Updated</span><strong>${esc((task.updatedAt || "").slice(0, 10) || "—")}</strong></div></div><div class="detail-section"><div class="eyebrow">EDIT TASK ON OPENPROJECT</div><form id="detail-edit-form" class="detail-edit-form"><label>Assignee<input name="assignee" value="${esc(task.assignee === "Unassigned" ? "" : task.assignee || "")}" placeholder="Username or email" /></label><div class="form-grid"><label>Start<input name="startDate" type="date" value="${esc(task.startDate || "")}" /></label><label>Due<input name="dueDate" type="date" value="${esc(task.dueDate || "")}" /></label></div><label>Progress <output id="progress-output">${Number(task.doneRatio || 0)}%</output><input name="percentageDone" type="range" min="0" max="100" step="1" value="${Number(task.doneRatio || 0)}" /></label><label>Comment activity<textarea name="comment" placeholder="Add a comment to the OpenProject activity stream…"></textarea></label><button class="primary-button" type="submit">Save changes <span>→</span></button></form></div><div class="detail-section"><div class="eyebrow">DESCRIPTION</div><p class="detail-description">${esc(task.description || "No description")}</p></div><div class="detail-section"><div class="eyebrow">DATES</div><p class="detail-description">Start: ${esc(task.startDate || "—")} · Due: ${esc(task.dueDate || "—")}</p></div><div class="detail-section repo-section"><div class="repo-heading"><div class="eyebrow">REPOSITORIES</div><button class="ghost-button small" id="add-repositories">＋ Add repositories</button></div><div id="task-repositories">${repositoryList(repositories, task.id, repoTime)}</div></div>${timeEntriesSection(entries)}<div class="detail-section"><div class="eyebrow">ACTIVITY</div>${(data.activities || []).slice(0, 8).map((activity) => `<div class="detail-activity"><strong>${esc(activity.user)}</strong><span>${esc((activity.createdAt || "").slice(0, 10))}</span><p>${esc(activity.comment || activity.details?.join("; ") || activity.type || "Updated task")}</p></div>`).join("") || `<p class="muted">No activity yet.</p>`}</div><div class="detail-footer"><button class="ghost-button" data-close>Close</button><button class="primary-button" data-detail-log="${task.id}">Log time <span>→</span></button></div>`;
    const progressInput = node.querySelector("[name=percentageDone]");
    progressInput?.addEventListener("input", (event) => { node.querySelector("#progress-output").value = `${event.target.value}%`; });
    node.querySelector("#detail-edit-form")?.addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const button = event.currentTarget.querySelector("button[type=submit]"); button.disabled = true; button.textContent = "Saving…"; try { resultData(await window.opcli.updateTask({ taskId: task.id, assignee: form.get("assignee"), startDate: form.get("startDate"), dueDate: form.get("dueDate"), percentageDone: Number(form.get("percentageDone")), comment: form.get("comment") || "" })); node.remove(); await openTaskDetail(task.id); notice("Task updated on OpenProject."); } catch (error) { node.querySelector("#detail-edit-form").insertAdjacentHTML("afterbegin", `<div class="error-banner">${esc(error.message)}</div>`); button.disabled = false; button.textContent = "Save changes →"; } });
    bindRepositoryActions(node, task.id, repositories, repoTime);
    bindTimeEntryActions(node, task.id, entries);
    node.querySelector("[data-detail-log]")?.addEventListener("click", () => { node.remove(); openLogModal(task.id); });
  } catch (error) {
    node.querySelector(".modal").innerHTML = `<button class="modal-close" data-close>×</button><div class="error-banner">${esc(error.message)}</div>`;
  }
}
function openLogModal(taskId = state.tasks[0]?.id) { const options = state.tasks.map((task) => `<option value="${task.id}" ${task.id === taskId ? "selected" : ""}>#${task.id} ${esc(task.subject)}</option>`).join(""); const node = modal(`<button class="modal-close" data-close>×</button><div class="eyebrow">TIMESHEET</div><h2>Log time</h2><form id="log-form"><label>Task<select name="taskId">${options}</select></label><div class="form-grid"><label>Hours<input name="hours" type="number" min="0.25" step="0.25" value="1" required /></label><label>Date<div class="modal-date-control"><input id="log-date" name="spentOn" type="date" value="${today()}" required /><span class="date-option"><input id="log-date-auto" type="checkbox" checked /> Auto-fill today</span></div></label></div><label>Note<textarea name="comment" placeholder="What did you work on?"></textarea></label><button class="primary-button full" type="submit">Save time <span>→</span></button></form>`); node.querySelector("#log-date-auto").addEventListener("change", (event) => { node.querySelector("#log-date").value = event.target.checked ? today() : ""; node.querySelector("#log-date").required = event.target.checked; }); node.querySelector("form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); const button = event.currentTarget.querySelector("button[type=submit]"); button.disabled = true; button.textContent = "Saving…"; try { resultData(await window.opcli.logTime({ taskId: Number(form.get("taskId")), hours: Number(form.get("hours")), spentOn: form.get("spentOn"), comment: form.get("comment") || "" })); node.remove(); if (state.view !== "tasks") { await loadData(); await render(); } notice("Time logged on OpenProject. Click Refresh in All Tasks to reload totals."); } catch (error) { node.querySelector("form").insertAdjacentHTML("afterbegin", `<div class="error-banner">${esc(error.message)}</div>`); button.disabled = false; button.textContent = "Save time →"; } }); }
function openTaskModal() { const projectOptions = state.projects.map((project) => `<option value="${project.id}">${esc(project.name)}</option>`).join(""); const node = modal(`<button class="modal-close" data-close>×</button><div class="eyebrow">OPENPROJECT</div><h2>Create task</h2><form id="task-form"><label>Subject<input name="subject" placeholder="What needs to move forward?" required /></label><label>Project<select name="projectId" required>${projectOptions}</select></label><label>Description<textarea name="description" placeholder="Add context for the team…"></textarea></label><label class="check"><input name="assigneeMe" type="checkbox" checked /> Assign to me</label><button class="primary-button full" type="submit">Create task <span>→</span></button></form>`); node.querySelector("form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { resultData(await window.opcli.createTask({ subject: form.get("subject"), description: form.get("description") || "", projectId: Number(form.get("projectId")), assigneeMe: form.get("assigneeMe") === "on" })); node.remove(); await loadData(); await render(); notice("Task created in OpenProject."); } catch (error) { node.querySelector("form").insertAdjacentHTML("afterbegin", `<div class="error-banner">${esc(error.message)}</div>`); } }); }
async function savePlanner() { await window.opcli.plannerSave(state.planner); }
function bindPlannerDrag() {
  document.querySelectorAll(".plan-block").forEach((block) => block.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    const item = state.planner.blocks.find((candidate) => candidate.id === event.currentTarget.dataset.block);
    const grid = event.currentTarget.closest(".day-grid");
    if (!item || !grid) return;
    const startY = event.clientY;
    const startValue = item.start;
    const endValue = item.end;
    const resizing = Boolean(event.target.closest(".resize-handle"));
    const move = (moveEvent) => {
      const minutesPerPixel = 600 / grid.getBoundingClientRect().height;
      const delta = Math.round((moveEvent.clientY - startY) * minutesPerPixel / 15) * 15;
      if (resizing) item.end = Math.max(startValue + 15, Math.min(1080, endValue + delta));
      else { item.start = Math.max(480, Math.min(1065, startValue + delta)); item.end = Math.max(item.start + 15, endValue + delta); }
      event.currentTarget.style.top = `${(item.start - 480) / 600 * 100}%`;
      event.currentTarget.style.height = `${Math.max(5, (item.end - item.start) / 600 * 100)}%`;
    };
    const up = async () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); await savePlanner(); await render(); };
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", up, { once: true });
  }));
}

function openLogModalForActivity(taskId = state.tasks[0]?.id, spentOn = today()) {
  const options = state.tasks.map((task) => `<option value="${task.id}" ${task.id === taskId ? "selected" : ""}>#${task.id} ${esc(task.subject)}</option>`).join("");
  const node = modal(`<button class="modal-close" data-close>×</button><div class="eyebrow">TIMESHEET</div><h2>Log time</h2><form id="log-form"><label>Task<select name="taskId">${options}</select></label><div class="form-grid"><label>Hours<input name="hours" type="number" min="0.25" step="0.25" value="1" required /></label><label>Date<div class="modal-date-control"><input id="log-date" name="spentOn" type="date" value="${spentOn}" required /><span class="date-option"><input id="log-date-auto" type="checkbox" ${spentOn === today() ? "checked" : ""} /> Auto-fill today</span></div></label></div><label>Note<textarea name="comment" placeholder="What did you work on?"></textarea></label><button class="primary-button full" type="submit">Save time <span>→</span></button></form>`);
  node.querySelector("#log-date-auto").addEventListener("change", (event) => { node.querySelector("#log-date").value = event.target.checked ? today() : ""; node.querySelector("#log-date").required = event.target.checked; });
  node.querySelector("form").addEventListener("submit", async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { resultData(await window.opcli.logTime({ taskId: Number(form.get("taskId")), hours: Number(form.get("hours")), spentOn: form.get("spentOn"), comment: form.get("comment") || "" })); node.remove(); if (state.view === "activity") await loadActivity(); else await loadData(); await render(); notice("Time logged successfully."); } catch (error) { node.querySelector("form").insertAdjacentHTML("afterbegin", `<div class="error-banner">${esc(error.message)}</div>`); } });
}

async function init() { try { const auth = resultData(await window.opcli.authStatus()); state.authDraft = { url: auth.url || "", username: auth.username || "" }; if (!auth.authenticated) { state.view = "login"; await render(); return; } state.user = auth.me; state.view = "dashboard"; await render(); try { await loadData(); await render(); } catch (error) { notice(error.message, "error"); } } catch (error) { state.view = "login"; await render(); } }
init();
