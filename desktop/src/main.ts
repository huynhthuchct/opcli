import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, Tray } from "electron";
import { execFileSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { OpenProjectClient } from "../../dist/api/openproject.js";
import { getConfigPath, loadConfig, saveConfig } from "../../dist/config/store.js";
import type { OpcliConfig } from "../../dist/config/store.js";
import { formatTrackedDuration, parseTaskIdFromBranch, secondsBetween } from "./shared/repo-time.js";
import { periodRange } from "./shared/activity.js";
import { formatWeeklySummary, shouldRemindMissingLogtime, weeklySummary } from "./shared/reminders.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const plannerPath = path.join(os.homedir(), ".opcli", "desktop.json");
const taskRepositoriesPath = path.join(os.homedir(), ".opcli", "task-repositories.json");
const repoTimePath = path.join(os.homedir(), ".opcli", "repo-time.json");
const settingsPath = path.join(os.homedir(), ".opcli", "desktop-settings.json");
let activeConfig: OpcliConfig | null = null;
let client: InstanceType<typeof OpenProjectClient> | null = null;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

type DesktopSettings = { email: string; remindersEnabled: boolean; weeklySummaryEnabled: boolean; lastReminderDate?: string; lastSummaryWeek?: string };

function readSettings(): DesktopSettings {
  try { return { email: "", remindersEnabled: true, weeklySummaryEnabled: true, ...JSON.parse(fs.readFileSync(settingsPath, "utf8")) }; }
  catch { return { email: "", remindersEnabled: true, weeklySummaryEnabled: true }; }
}

function writeSettings(value: DesktopSettings) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(value, null, 2));
}

function getClient() {
  if (!client) throw new Error("Not connected. Please log in first.");
  return client;
}

function withApi<T>(action: () => Promise<T>) {
  return action().then((data) => ({ ok: true, data })).catch((error: unknown) => {
    console.error("opcli desktop API error:", error);
    return { ok: false, error: error instanceof Error ? error.message : "Unexpected error" };
  });
}

function withTimeout<T>(promise: Promise<T>, fallback: T, milliseconds = 4000): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), milliseconds))]);
}

function dateString(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function rangeFor(view: "week" | "month", anchor = new Date()) {
  const date = new Date(anchor);
  if (view === "month") {
    return { from: dateString(new Date(date.getFullYear(), date.getMonth(), 1)), to: dateString(new Date(date.getFullYear(), date.getMonth() + 1, 0)) };
  }
  const day = date.getDay() || 7;
  return { from: dateString(new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 1)), to: dateString(new Date(date.getFullYear(), date.getMonth(), date.getDate() - day + 7)) };
}

function readPlanner() {
  try {
    return JSON.parse(fs.readFileSync(plannerPath, "utf8"));
  } catch {
    return { blocks: [], reminder: { expectedHours: 8, enabled: true } };
  }
}

function writePlanner(value: unknown) {
  fs.mkdirSync(path.dirname(plannerPath), { recursive: true });
  fs.writeFileSync(plannerPath, JSON.stringify(value, null, 2));
}

type AttachedRepository = { path: string; name: string; branch: string };
type RepoTimeRecord = { startedAt: string; lastSyncAt?: string; syncedFingerprint?: string };
type RepoTimeStatus = AttachedRepository & { currentBranch: string; taskId: number | null; branchMatches: boolean; dirty: boolean; unsynced: boolean; oldestUncommittedAt?: string; trackedSeconds: number; trackedLabel: string; fingerprint: string };

function readTaskRepositories(): Record<string, AttachedRepository[]> {
  try {
    return JSON.parse(fs.readFileSync(taskRepositoriesPath, "utf8"));
  } catch {
    return {};
  }
}

function writeTaskRepositories(value: Record<string, AttachedRepository[]>) {
  fs.mkdirSync(path.dirname(taskRepositoriesPath), { recursive: true });
  fs.writeFileSync(taskRepositoriesPath, JSON.stringify(value, null, 2));
}

function readRepoTime(): Record<string, RepoTimeRecord> {
  try { return JSON.parse(fs.readFileSync(repoTimePath, "utf8")); } catch { return {}; }
}

function writeRepoTime(value: Record<string, RepoTimeRecord>) {
  fs.mkdirSync(path.dirname(repoTimePath), { recursive: true });
  fs.writeFileSync(repoTimePath, JSON.stringify(value, null, 2));
}

function gitValue(repositoryPath: string, args: string[]): string {
  return execFileSync("git", ["-C", repositoryPath, ...args], { encoding: "utf8" }).trim();
}

function inspectRepository(repository: AttachedRepository, taskId: number): RepoTimeStatus {
  const currentBranch = gitValue(repository.path, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const branchTaskId = parseTaskIdFromBranch(currentBranch);
  const branchMatches = branchTaskId === taskId;
  const records = readRepoTime();
  const key = `${taskId}:${repository.path}`;
  const now = new Date().toISOString();
  let record = records[key];
  const statusOutput = gitValue(repository.path, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
  const files = statusOutput.split("\0").filter(Boolean).map((entry) => entry.slice(3)).filter(Boolean);
  const fileDetails = files.map((file) => {
    try {
      const stat = fs.statSync(path.join(repository.path, file));
      return { file, time: Math.min(stat.birthtimeMs || stat.mtimeMs, stat.mtimeMs) };
    } catch { return null; }
  }).filter(Boolean) as Array<{ file: string; time: number }>;
  const oldest = fileDetails.sort((a, b) => a.time - b.time)[0]?.time;
  const oldestUncommittedAt = oldest ? new Date(oldest).toISOString() : undefined;
  const fingerprint = `${currentBranch}|${fileDetails.map((item) => `${item.file}:${item.time}`).join("|")}`;
  if (!record && oldestUncommittedAt) record = { startedAt: oldestUncommittedAt };
  if (record && oldestUncommittedAt && Date.parse(oldestUncommittedAt) < Date.parse(record.startedAt)) record.startedAt = oldestUncommittedAt;
  if (record) { records[key] = record; writeRepoTime(records); }
  const trackedSeconds = branchMatches && record ? secondsBetween(record.startedAt, now) : 0;
  const unsynced = branchMatches && Boolean(record && (!record.lastSyncAt || (files.length > 0 && fingerprint !== record.syncedFingerprint)));
  return { ...repository, currentBranch, taskId: branchTaskId, branchMatches, dirty: Boolean(files.length), unsynced, oldestUncommittedAt, trackedSeconds, trackedLabel: formatTrackedDuration(trackedSeconds), fingerprint };
}

function inspectTaskRepositories(taskId: number): RepoTimeStatus[] {
  const repositories = readTaskRepositories()[String(taskId)] || [];
  return repositories.flatMap((repository) => {
    try { return [inspectRepository(repository, taskId)]; } catch { return [{ ...repository, currentBranch: "Unavailable", taskId: null, branchMatches: false, dirty: false, unsynced: false, trackedSeconds: 0, trackedLabel: "0m", fingerprint: "" }]; }
  });
}

function repositoryInfo(repositoryPath: string): AttachedRepository {
  let branch = "";
  try {
    branch = execFileSync("git", ["-C", repositoryPath, "branch", "--show-current"], { encoding: "utf8" }).trim();
  } catch {
    // A selected directory can be a parent/worktree without a checked-out branch.
  }
  return { path: repositoryPath, name: path.basename(repositoryPath), branch };
}

async function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: "#101316",
    webPreferences: { contextIsolation: true, nodeIntegration: false, preload: path.join(here, "preload.cjs") },
  });
  mainWindow = window;
  await window.loadFile(path.join(here, "../src/renderer/index.html"));
  window.on("close", (event) => { if (!isQuitting) { event.preventDefault(); window.hide(); } });
  window.on("closed", () => { if (mainWindow === window) mainWindow = null; });
  return window;
}

function showMainWindow() {
  if (!mainWindow) void createWindow();
  else { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
}

function weekKey(date: Date) {
  const day = date.getDay() || 7;
  const monday = new Date(date);
  monday.setDate(monday.getDate() - day + 1);
  return dateString(monday);
}

async function runBackgroundChecks() {
  if (!client) return;
  const now = new Date();
  const range = rangeFor("week", now);
  try {
    const entries = await getClient().getTimeEntries(range.from, range.to);
    let settings = readSettings();
    const summaryEntries = entries.map((entry) => ({ spentOn: entry.spentOn, hours: entry.hours }));
    if (settings.remindersEnabled && shouldRemindMissingLogtime(now, summaryEntries, settings.lastReminderDate || null)) {
      new Notification({ title: "opcli — Log time", body: "Bạn chưa logtime hôm nay. Hãy ghi lại thời gian làm việc trước khi kết thúc ngày." }).show();
      settings = { ...settings, lastReminderDate: dateString(now) };
    }
    if (settings.weeklySummaryEnabled && now.getDay() === 0 && settings.lastSummaryWeek !== weekKey(now)) {
      const summary = weeklySummary(summaryEntries, now);
      new Notification({ title: "opcli — Weekly summary", body: formatWeeklySummary(summary) }).show();
      settings = { ...settings, lastSummaryWeek: weekKey(now) };
    }
    writeSettings(settings);
  } catch (error) {
    console.error("opcli background reminder error:", error);
  }
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromDataURL("data:image/svg+xml;charset=utf-8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='18' height='18'><rect x='1' y='1' width='16' height='16' rx='5' fill='#9fe3cf'/><circle cx='9' cy='9' r='4' fill='#101316'/></svg>"));
  tray = new Tray(icon);
  tray.setToolTip("opcli desk — time tracking");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open opcli desk", click: showMainWindow },
    { label: "Check reminders now", click: () => void runBackgroundChecks() },
    { type: "separator" },
    { label: "Quit", click: () => { isQuitting = true; app.quit(); } },
  ]));
  tray.on("click", showMainWindow);
}

ipcMain.handle("auth:status", () => withApi(async () => {
  const config = loadConfig();
  if (!config) return { authenticated: false, url: "", username: "" };
  activeConfig = config;
  client = new OpenProjectClient(config);
  try {
    const me = await client.getMe();
    void runBackgroundChecks();
    return { authenticated: true, url: config.url, username: config.username, me };
  } catch {
    return { authenticated: false, url: config.url, username: config.username };
  }
}));

ipcMain.handle("auth:login", (_event, input: { url: string; username: string; password: string }) => withApi(async () => {
  const session = await OpenProjectClient.login(input.url.trim(), input.username.trim(), input.password);
  const config: OpcliConfig = { ...input, url: input.url.trim(), username: input.username.trim(), session };
  saveConfig(config);
  activeConfig = config;
  client = new OpenProjectClient(config);
  void runBackgroundChecks();
  return { authenticated: true, username: config.username };
}));

ipcMain.handle("auth:logout", () => {
  activeConfig = null;
  client = null;
  return { ok: true };
});

ipcMain.handle("data:dashboard", () => withApi(async () => {
  const api = getClient();
  const today = dateString(new Date());
  const week = rangeFor("week");
  const [tasks, entries] = await Promise.all([api.listWorkPackages({ assignee: "all" }), api.getTimeEntries(week.from, week.to)]);
  return { tasks, entries, today, schedule: activeConfig?.schedule || { startHour: 8, endHour: 17, lunchStart: "12:00", lunchEnd: "13:00" } };
}));

ipcMain.handle("data:activity", (_event, input: { view: "week" | "month"; anchor?: string }) => withApi(async () => {
  const range = periodRange(input.view, input.anchor || dateString(new Date()));
  return { ...range, entries: await getClient().getTimeEntries(range.from, range.to) };
}));

ipcMain.handle("data:tasks", (_event, input?: { search?: string; assignee?: string }) => withApi(async () => {
  const api = getClient();
  const tasks = await api.listWorkPackages({ assignee: input?.assignee || "all", search: input?.search });
  return tasks.map((task) => ({ ...task, loggedTime: undefined }));
}));
ipcMain.handle("data:task-times", () => withApi(async () => {
  const api = getClient();
  const now = new Date();
  const from = dateString(new Date(now.getFullYear(), 0, 1));
  const to = dateString(now);
  const entries = await api.getTimeEntries(from, to, { team: true });
  const totals = entries.reduce<Record<number, number>>((result, entry) => {
    result[entry.workPackageId] = Math.round(((result[entry.workPackageId] || 0) + entry.hours) * 100) / 100;
    return result;
  }, {});
  return totals;
}));
ipcMain.handle("data:task-detail", (_event, taskId: number) => withApi(async () => {
  const api = getClient();
  const now = new Date();
  const from = dateString(new Date(now.getFullYear(), 0, 1));
  const to = dateString(now);
  const task = await api.getWorkPackage(Number(taskId));
  const [activities, relations, entries] = await Promise.all([
    withTimeout(api.getActivities(Number(taskId)), [], 4000),
    withTimeout(api.getRelations(Number(taskId)), [], 4000),
    withTimeout(api.getTimeEntries(from, to, { team: true, workPackageId: Number(taskId) }), [], 4000),
  ]);
  return { task: { ...task, loggedTime: entries.reduce((sum, entry) => sum + entry.hours, 0) }, activities, relations, entries, repositories: readTaskRepositories()[String(taskId)] || [], repoTime: inspectTaskRepositories(Number(taskId)) };
}));
ipcMain.handle("task:update", (_event, input: { taskId: number; assignee?: string; startDate?: string; dueDate?: string; percentageDone?: number; comment?: string }) => withApi(async () => {
  const api = getClient();
  const task = await api.getWorkPackage(Number(input.taskId));
  let assignee: string | null | undefined;
  if (input.assignee !== undefined) {
    const value = input.assignee.trim();
    if (!value || /^unassigned$/i.test(value)) assignee = null;
    else if (/^\/api\/v3\/users\//.test(value)) assignee = value;
    else {
      const users = await api.searchUsers(value);
      if (!users.length) throw new Error(`No OpenProject user found for "${value}".`);
      if (users.length > 1) throw new Error(`Multiple OpenProject users found for "${value}".`);
      assignee = `/api/v3/users/${users[0].id}`;
    }
  }
  const percentageDone = input.percentageDone === undefined ? undefined : Math.max(0, Math.min(100, Math.round(Number(input.percentageDone))));
  await api.updateWorkPackage(task.id, task.lockVersion, {
    assignee,
    startDate: input.startDate ?? task.startDate,
    dueDate: input.dueDate ?? task.dueDate,
    percentageDone,
  });
  if (input.comment?.trim()) await api.addComment(task.id, input.comment.trim());
  return api.getWorkPackage(task.id);
}));
ipcMain.handle("repo:pick", async () => {
  const result = await dialog.showOpenDialog({ title: "Attach repositories", properties: ["openDirectory", "multiSelections"] });
  return { ok: true, data: result.canceled ? [] : result.filePaths.map(repositoryInfo) };
});
ipcMain.handle("repo:set", (_event, input: { taskId: number; repositories: AttachedRepository[] }) => {
  const mappings = readTaskRepositories();
  mappings[String(input.taskId)] = input.repositories;
  writeTaskRepositories(mappings);
  return { ok: true, data: input.repositories };
});
ipcMain.handle("repo:status", (_event, taskId: number) => ({ ok: true, data: inspectTaskRepositories(Number(taskId)) }));
ipcMain.handle("repo:sync", (_event, input: { taskId: number; repositoryPath: string }) => withApi(async () => {
  const repository = (readTaskRepositories()[String(input.taskId)] || []).find((candidate) => candidate.path === input.repositoryPath);
  if (!repository) throw new Error("Repository is not attached to this task.");
  const status = inspectRepository(repository, Number(input.taskId));
  if (!status.branchMatches) throw new Error(`Current branch "${status.currentBranch}" does not match task op-${input.taskId}.`);
  const records = readRepoTime();
  const key = `${input.taskId}:${repository.path}`;
  const record = records[key] || { startedAt: status.oldestUncommittedAt || new Date().toISOString() };
  const now = new Date().toISOString();
  const seconds = secondsBetween(record.lastSyncAt || record.startedAt, now);
  const hours = Math.round(seconds / 360) / 10;
  if (seconds > 0 && hours <= 0) throw new Error("Local time is less than 0.1h; keep working before syncing.");
  if (hours > 0) await getClient().logTime(Number(input.taskId), hours, dateString(new Date()), `Auto time sync · ${repository.name} · ${status.currentBranch}`);
  records[key] = { ...record, lastSyncAt: now, syncedFingerprint: status.fingerprint };
  writeRepoTime(records);
  return inspectRepository(repository, Number(input.taskId));
}));
ipcMain.handle("data:projects", () => withApi(() => getClient().listProjects()));
ipcMain.handle("data:notifications", () => withApi(() => getClient().getNotifications({ pageSize: 20 })));
ipcMain.handle("time:log", (_event, input: { taskId: number; hours: number; spentOn: string; comment: string }) => withApi(() => getClient().logTime(input.taskId, input.hours, input.spentOn, input.comment)));
ipcMain.handle("time:update", (_event, input: { id: number; hours: number; spentOn: string; comment: string }) => withApi(() => getClient().updateTimeEntry(input.id, { hours: input.hours, spentOn: input.spentOn, comment: input.comment })));
ipcMain.handle("time:delete", (_event, id: number) => withApi(() => getClient().deleteTimeEntry(Number(id))));

ipcMain.handle("task:create", (_event, input: { subject: string; description: string; projectId: number; assigneeMe: boolean }) => withApi(async () => {
  const projects = await getClient().listProjects();
  const project = projects.find((item) => item.id === input.projectId);
  if (!project) throw new Error("Project not found");
  const assignee = input.assigneeMe ? `/api/v3/users/${(await getClient().getMe()).id}` : undefined;
  return getClient().createWorkPackage({ subject: input.subject, description: input.description, project: project.href, assignee });
}));

ipcMain.handle("planner:load", () => ({ ok: true, data: readPlanner() }));
ipcMain.handle("planner:save", (_event, value: unknown) => { writePlanner(value); return { ok: true }; });
ipcMain.handle("settings:load", () => ({ ok: true, data: readSettings() }));
ipcMain.handle("settings:save", (_event, input: Partial<DesktopSettings>) => {
  const current = readSettings();
  const next = { ...current, email: String(input.email || "").trim(), remindersEnabled: input.remindersEnabled !== false, weeklySummaryEnabled: input.weeklySummaryEnabled !== false };
  writeSettings(next);
  return { ok: true, data: next };
});

app.whenReady().then(() => {
  createTray();
  void createWindow();
  setInterval(() => void runBackgroundChecks(), 5 * 60 * 1000);
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) void createWindow(); });
});
app.on("before-quit", () => { isQuitting = true; });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });

void getConfigPath;
