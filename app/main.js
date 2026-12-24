const {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  Notification,
  ipcMain,
  screen,
  desktopCapturer,
  session,
  systemPreferences,
  safeStorage,
  clipboard,
  ClipboardItem,
  nativeImage,
  shell,
  net,
} = require("electron");
// The request must survive failed session detection. Exit before registering
// provider handlers or loading saved auto-listen preferences on any fallback.
const waylandOnly = process.env.NEON_WAYLAND_LOCAL === "1";
const linux = process.platform === "linux";
const driver = linux ? require("./linux").linux() : require("./native");
const { wayland } = driver;
if (waylandOnly && !wayland) {
  console.error("NEON_WAYLAND_LOCAL requires a niri or Sway Wayland session.");
  return app.exit(1);
}

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const {
  languageCatalog,
  languageCode,
  languageInstructions,
  spokenLanguages,
  whisperLanguage,
} = require("./languages");
const {
  LocalCommands,
  declinedAction,
  correctedLaunch,
  launchRequest,
  folders,
  programs,
  validate,
  local,
  installedApp,
  webActions,
  splitRequest,
} = require("./commands");
const {
  isWindowsApp,
  openWindowsApp,
  loadStoreApps,
  refreshApplications,
  storeId,
} = require("./windows-apps");
const Live = require("./realtime");
const { Gemini } = require("./gemini");
const LocalVision = require("./local-vision");
const MiniCPM = require("./minicpm");
const { redact } = require("./redact");
const { createPasswordScanner, within } = require("./password-mask");
// Windows only: password boxes are painted over before a frame is sent.
const passwords =
  process.platform === "win32" && !process.env.NEON_SHOW_PASSWORDS
    ? createPasswordScanner()
    : null;
// Windows only: background mode presses controls without the mouse.
const { createBackgroundClicker } = require("./background-click");
const backgroundClicks =
  process.platform === "win32" ? createBackgroundClicker() : null;
const office = /^(?:excel|winword|powerpnt|onenote)\.exe$/i;
// What the person said in this voice turn, to check that what the AI does was
// really asked for (a wake word alone once opened Zoom).
let lastHeard = { text: "", at: 0 };
// What Neon said last. A short answer to its question is a real request.
let lastReply = "";
const answering = () => /[?？]/u.test(lastReply);
function heardApp(name) {
  const heard = lastHeard.text;
  if (!heard || Date.now() - lastHeard.at > 45000) return true;
  // "Hey Neon", "hello" or a scrap asks for no app at all.
  if (idle(heard)) return answering();
  // "Open Paint" is Paint, not another app. "Command prompt kholo" is cmd:
  // the local parser knows the aliases. Anything else can need an app nobody
  // named ("make a spreadsheet"), and the AI hears names better than the
  // transcript spells them.
  let asked;
  try {
    const step =
      local(heard, config.language) ||
      launchRequest(heard, config.language)?.step;
    if (step?.action === "open") asked = step.text;
  } catch {}
  if (!asked || asked === name || !isWindowsApp(asked)) return true;
  const flat = heard.toLowerCase().replace(/[^a-z0-9]/g, "");
  return String(name)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((w) => w.length >= 3 && flat.includes(w.slice(0, 4)));
}
// Where Neon's own pointer last was in background mode, for its glide.
let neonPointer = null;
const background = () => !!backgroundClicks && config?.backgroundMode === true;
const { Vercel, CustomGateway, gatewayModels } = require("./vercel");
const { DeepSeek, deepseekModels } = require("./deepseek");
const { Claude, anthropicModels } = require("./anthropic");
const {
  ready,
  discover,
  transcribe,
  endpoint,
  usePackagedWhisper,
  useCloudSpeech,
  WhisperUnavailable,
} = require("./local-services");
// Fast cloud speech is off until someone saves a Groq key in the dashboard.
function applyCloudSpeech() {
  try {
    useCloudSpeech(
      config.groqSecret && safeStorage.isEncryptionAvailable()
        ? safeStorage.decryptString(Buffer.from(config.groqSecret, "base64"))
        : null,
    );
  } catch {
    useCloudSpeech(null);
  }
}
const { WhisperServer } = require("./whisper");
const { Subscription, Server } = require("./codex");
const { OpenRouter, OpenRouterText, catalog } = require("./openrouter");
const { OpenAI, Google } = require("./openai");
const { TrustedRouter, trustedRouterModels } = require("./trustedrouter");
const {
  takeProviderEnvironment,
  availableKey,
  fallbackProvider,
  modelSettings,
  credentials,
  readKey,
  saveConfig,
  sharesControls,
  codexModels,
  liveModels,
  slots,
} = require("./providers");
const { setOption } = require("./options");
const { checkKey, inspectServer } = require("./connections");
const { trouble, unanswered, unsure, kind: troubleKind } = require("./trouble");
const { serviceName, isLive } = require("./ai");
const { Hotkey, labels } = require("./hotkey");
const { watchDoubleSpace } = require("./double-space");
const { Island, spaceAction, haptic } = require("./island");
const { useConnectorFolder, installConnector } = require("./connector");
const codex = require("./codex");
const { OnDevice } = require("./on-device");
const { Setup } = require("./setup-window");
const { Presence } = require("./presence");
const { normalizeBaseUrl } = require("./gateway-url");
const { Updates } = require("./updates");
const { between } = require("./news");
const { permissions, requestMicrophone, OldAccess } = require("./permissions");
const { compact, BarBounds } = require("./bar-bounds");
const { Visibility, watchActiveWindow } = require("./visibility");
const {
  Guard,
  Changed,
  needsReview,
  missedClick,
  renamed,
  inBox,
} = require("./controls/guard");
const { humanPath, settleBeforeClick, wheelPath } = require("./motion");
const { Answer } = require("./controls/answer");
const { frontApp } = require("./controls/front");
const {
  browserName,
  closeTabs,
  openTab,
  openTabByKey,
  closeTabByKey,
  blankTab,
  navigateTab,
  moveTabPointer,
} = require("./browser-tabs");
const { checkOpened, knownWindow, matchesApp } = require("./open-check");
const { Desktop, tabTitle } = require("./desktop-state");
const { Journal } = require("./journal");
const { CommandLog } = require("./command-log");
// Neon's own windows are never in the list.
const ownNames = () =>
  [
    process.execPath && path.basename(process.execPath),
    app.getName?.(),
    "app.neon.desktop",
  ].filter(Boolean);
let openWindows;
const desktop = () =>
  (openWindows ??= new Desktop({
    platform: process.platform,
    self: ownNames(),
  }));
const journal = new Journal();
function rememberAction(text) {
  if (config.shareDesktop === true) journal.add(text);
}
const {
  operations,
  planWindow,
  minimizeAll,
  layoutWindow,
  apps: windowApps,
} = require("./window-control");
const { Layouts, layoutArea } = require("./layout");
const { desktopRequest: basicDesktop } = require("./desktop-voice");
const { planRequest, heading, uncertain, resumable } = require("./task-plan");
const { identify, closeVision } = require("./visual-target");
const { glide, track, pageWheel, clickReload } = require("./pointer-tracking");
const { ContextMemory } = require("./context-memory");
const memory = new ContextMemory();
const { Learning, describe: describeStep } = require("./learning");
// What worked and what failed on earlier tasks, handed to the AI next time.
const learning = new Learning();
const frontName = () => {
  try {
    return frontApp()?.id || "";
  } catch {
    return "";
  }
};
let hinted = "";
const { createActivityLog } = require("./activity-log");
let activity = () => {};
function logTask(text) {
  const asked = /password|passcode|otp|\bpin\b|card|cvv|token|secret/i.test(
    text,
  )
    ? "(private request)"
    : JSON.stringify(String(text).slice(0, 140));
  activity(
    `task ${asked} ai=${provider()} model=${modelSettings(config, providerEnv)[provider()] || ""} app=${frontName()} background=${background()}`,
  );
}
const { Attempts, Progress, semantic } = require("./evidence");
const { Studio } = require("./studio");
const attempts = new Attempts();
const modelBatches = new WeakSet();
let lastLaunch;
function rememberLaunch(name) {
  if (process.platform === "win32" && knownWindow(name)) {
    const handle = driver.active?.();
    lastLaunch = handle
      ? { handle, name, until: performance.now() + 20000 }
      : undefined;
  } else lastLaunch = undefined;
}
const studio = new Studio();
const choice = new (require("./control-choice").ControlChoice)();
const mediaControl = require("./media");
const sites = require("./sites");
const { idle, bare } = require("./spoken");
const { searchable } = require("./start-search");
// The last song asked for. "No, Ghost by Cheema Y" right after it is a new one.
let lastSong = { query: "", at: -Infinity };
const recentSong = () =>
  performance.now() - lastSong.at < 90000 ? lastSong.query : "";
// Something to pause: a player in front, or a song Neon started a while ago.
const players =
  /(?:^|[ -])(?:youtube|youtube music|netflix|prime video|amazon music|(?:jio)?hotstar|jiosaavn|soundcloud|twitch|spotify)(?:$| [-–—|:])|^(?:spotify|vlc|media ?player|movies & tv|films & tv)|[-–—] vlc media player$/iu;
const playing = () => {
  const front = desktop().cache?.list[0];
  return (
    performance.now() - lastSong.at < 3 * 3600e3 ||
    (!!front && (players.test(tabTitle(front)) || players.test(front.name)))
  );
};
// "Open YouTube", "go to amazon.in", "search YouTube for lofi". The site's own
// app wins when it is installed.
function webRequest(text) {
  const site = process.platform === "win32" && sites.request(text);
  if (!site || (!site.query && isWindowsApp(site.name))) return undefined;
  return { kind: "web", ...site };
}
function mediaTask(text) {
  if (process.platform !== "win32") return undefined;
  const task = mediaControl.mediaRequest(text, recentSong(), playing());
  // "Play Solitaire" is the game on this PC, not a song.
  return task?.op === "song" && isWindowsApp(task.query) ? undefined : task;
}
const wholeRequest = (text) =>
  choice.match(text) ||
  studio.parse(text) ||
  mediaTask(text) ||
  studio.prefer(planRequest(text) || basicDesktop(text), text) ||
  webRequest(text);
// "So, open a new tab please": the words around a request don't change it.
const desktopRequest = (text) => {
  const task = wholeRequest(text);
  if (task) return task;
  const inside = bare(text);
  return inside && inside !== text.trim() ? wholeRequest(inside) : task;
};
let planProgress,
  pendingPlan,
  memoryInput = "";
function showPlan(value) {
  planProgress = value;
  hub?.notify("sync");
}
const layouts = new Layouts();
const { TaskFiles, windowsChooser, gmailDraft } = require("./task-files");
const taskFiles = new TaskFiles((name) => app.getPath(name));
const { Numbers, numberCommand } = require("./controls/numbers");
const { platformAccess } = require("./controls/platform");
const { pointTarget } = require("./controls/map");
const { closeLabelWorker } = require("./pointing");
const { romanize } = require("./hinglish");
const { isWorkflow, managesWorkflows, workflow } = require("./workflows");
const {
  approve,
  patchMatches,
  reviewing,
  reviewCount,
} = require("./controls/review");
const { paste, settle: settleClipboard } = require("./paste");
const { portalDisplay, portalSource } = require("./gnome");
const { Login, LOGIN_FLAG } = require("./login");
const {
  pointerMode,
  movedDuringAction,
  watchSettling,
  alignWindowsPointer,
  waitForWindow,
  typeWindowsText,
  displayMoved,
} = require("./input-guard");
const { language, translate } = require("./i18n");
let locale = "en";
const tr = (text, values) =>
  translate(locale, text, values).replaceAll("Neon", "Neon");
const neon = require("./neon");
let hub;
let visibility;
// A backup AI stands in after the chosen one hits its limit, until the
// person changes their AI or keys, or Neon restarts.
let standIn = null;
const provider = () =>
  standIn || config.provider || availableKey(config, providerEnv) || "chatgpt";
let auth;
let chatAudioModels;
function rememberModels(models) {
  chatAudioModels = models.filter((m) => m.audio).map((m) => m.id);
  return models;
}
async function account(login) {
  auth?.close("Sign-in cancelled.");
  const client = (auth = new Server());
  try {
    const list = async () =>
      rememberModels(codexModels((await client.request("model/list")).data));
    if (await client.account()) return await list();
    if (!login) return [];
    const { authUrl, loginId } = await client.request("account/login/start", {
      type: "chatgpt",
    });
    const url = new URL(authUrl);
    if (url.origin !== "https://auth.openai.com")
      throw Error("Unexpected sign-in location.");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Sign-in timed out. Try again.")),
        180000,
      );
      client.onError = (message) => {
        clearTimeout(timer);
        reject(Error(message));
      };
      client.onEvent = ({ method, params }) => {
        if (method !== "account/login/completed" || params.loginId !== loginId)
          return;
        clearTimeout(timer);
        if (params.success) resolve(true);
        else reject(Error("Sign-in was cancelled."));
      };
      shell.openExternal(authUrl).catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
    return await list();
  } finally {
    client.close();
    if (auth === client) auth = null;
  }
}
const localOnlyMessage = "Try scroll, screenshot, open or label.";
const movedTargetNote = "The target moved. No further input was sent.";
function setupHandler(name, fn) {
  if (!waylandOnly) ipcMain.handle(name, fn);
}
const shortcuts = new LocalCommands();
// Keep overlay bounds and input transparency under XWayland. Hyprland handles
// actual input and capture, including native Wayland clients.
// GNOME does the same through its desktop portal.
const compositor = Boolean(driver.hypr || driver.gnome);
if (compositor) app.commandLine.appendSwitch("ozone-platform", "x11");
// Electron selects Wayland or X11 before running this file. Let the GNOME
// relaunch pass the original environment to Neon itself, once.
const relaunch =
  driver.gnome &&
  !process.argv.includes("--stop") &&
  !process.argv.some((arg) => arg.startsWith("--ozone-platform="));
const providerEnv = relaunch ? {} : takeProviderEnvironment(process.env);
const mac = process.platform === "darwin";
const tabReader =
  process.platform === "win32"
    ? require("./controls/windows").tabReader()
    : null;
let bar,
  overlay,
  presence,
  setup,
  hotkey,
  onDevice,
  live,
  voice = false,
  awaitingMic = false,
  // When the microphone was muted, or 0. Muted, nothing said leaves Neon.
  muted = 0,
  busy = false,
  epoch = 0,
  previous,
  escapeTime = 0,
  escapeTimer,
  idleTimer,
  clearMarks,
  stopActiveWatch;
// A custom port means someone runs their own speech server.
let whisper = null;
const packagedPrograms = (name) =>
  app.isPackaged
    ? path.join(process.resourcesPath, name)
    : path.join(
        __dirname,
        "../vendor",
        name,
        (mac ? "mac" : "win") + "-" + process.arch,
      );
function packagedWhisper() {
  if (linux || process.env.NEON_WHISPER_PORT) return;
  const server = new WhisperServer(packagedPrograms("whisper"));
  server.incomplete = !server.available();
  // Neon's small installers intentionally omit the optional voice pack.
  // Keep a damaged pack isolated from external services, but never advertise
  // it as ready. Preserve an explicit local-only choice even when unavailable.
  if (server.incomplete) {
    if (app.isPackaged) usePackagedWhisper(server);
    return;
  }
  whisper = server;
  usePackagedWhisper(server);
}
let config = {},
  configPath,
  shortcut,
  barReady = false,
  startedAtLogin = false;
// The notch island on a MacBook that has one. It hears everything the bar does.
let island, stopSpaceWatch;
// The steps and times of the command that is running, or the last one.
const commandLog = new CommandLog();
const ui = (name, data) => {
  island?.ui(name, data);
  if (hub) {
    if (name === "busy" && !data) hub.notify("sync");
    if (name === "busy" && data) hub.notify("busy", "Processing request");
    if (name === "review" && data)
      hub.notify("review", "Waiting for your approval");
    if (name === "reset") hub.notify("stop", "Desktop controls stopped");
    if (name === "prefs") hub.notify("prefs");
    // The dashboard plays the mute and unmute sounds.
    if (name === "muted")
      hub.notify(
        data ? "mute" : "unmute",
        data ? "Microphone muted" : "Microphone on",
      );
    if (name === "end")
      hub.notify(
        data.kind,
        {
          done: "Task complete",
          note: planProgress?.stopped
            ? "Stopped · " +
              planProgress.completed +
              "/" +
              planProgress.total +
              " confirmed"
            : /^Incomplete · \d+\/\d+ windows/.exec(data.text)?.[0] ||
              "Action unconfirmed · Check the floating bar",
          reply: "Response received",
          notice: island?.available
            ? "Check Neon at the top of the screen"
            : "Check the floating bar",
          missed: "Try again",
          paused: "Paused for review",
        }[data.kind] || "Response available",
      );
  }
  return bar && !bar.isDestroyed() && bar.webContents.send("ui", name, data);
};
// What the menu says while something happens.
let doingNow = "";
// "Notepad kholo aur usme hello likho": the parts still to do, in order.
let chain = [],
  chainTimer,
  chainId = 0,
  lastPart = "";
const status = (text, waits = false) => {
  commandLog.step(text, waits);
  hub?.notify("sync");
  // Which step this is goes on a line of its own under the words.
  const plan = planProgress?.running ? planProgress : null;
  ui("step", {
    index: plan?.index || (waits ? 0 : commandLog.snapshot()?.count || 0),
    total: plan?.total || 0,
  });
  if (plan && !text.startsWith("Window "))
    text = plan.index + "/" + plan.total + " · " + text;
  doingNow = text;
  ui("status", text);
};
// One tap on Space mutes Neon while it listens, and another unmutes it. The
// microphone stays open, so unmuting is instant, but what it hears goes
// nowhere: not to the AI, the question's answer or the island's voice.
function setMuted(on) {
  if (on && !voice) return;
  if (on === !!muted) return;
  muted = on ? performance.now() : 0;
  ui("muted", on);
  haptic();
}
// Neon's own key presses reach the same keyboard state as the person's. A
// Space that Neon sends (to pause a video, say) mustn't mute or stop it.
let ownKeysUntil = 0;
async function ownKeys(send) {
  ownKeysUntil = Infinity;
  try {
    return await send();
  } finally {
    ownKeysUntil = performance.now() + 700;
  }
}
// Show how a request ended: “done”, “reply”, “paused”, “missed” or “notice”.
// Each step shows on the dashboard and in the island.
function stepNote(text) {
  activity("note " + text);
  commandLog.step(text);
  hub?.notify("step", text);
  island?.ui("status", text);
}
// On a MacBook with a notch Neon listens and works from the island, and the
// floating bar opens only when asked for by name: its shortcut or Floating
// controls. Other Macs and Windows keep the bar.
function islandReady() {
  return !!(island?.available && config.onboarded && configured());
}
function islandListens() {
  return islandReady() && config.voice !== false && hearsDirectly();
}
// The bar makes way for the island. A bar with the keyboard waits until it
// has handed it back, or the keys would go nowhere.
function stepAside() {
  if (!bar.isDestroyed() && bar.isVisible() && !bar.isFocused()) bar.hide();
}
// The app in front keeps the keyboard while Neon listens from the island.
function listenOnIsland() {
  stepAside();
  previous = driver.active?.();
  ui("prepare");
  ui("listen");
}
function end(kind, data) {
  commandLog.end(kind, kind === "notice" ? data.text || data.title : data);
  const last = commandLog.snapshot();
  ui("end", {
    kind,
    ms: last?.done ? last.hear + last.decide + last.act : 0,
    ...(kind === "notice" ? { notice: data } : { text: data }),
  });
  // The practice in setup moves on when a request has worked.
  setup?.ended(kind);
}
// Messages reach us translated. Keep the original to tell what went wrong.
const originals = new Map();
const trace = (text, values) => {
  const out = tr(text, values);
  if (originals.size > 200) originals.clear();
  originals.set(out, text);
  return out;
};
// The request as it was typed or heard, so nobody has to repeat it.
let request = "",
  acted = false;
// What an MCP client (Claude Desktop, Claude Code, Cursor) needs to start
// Neon's MCP server: this Neon.exe running its bundled script as Node.
function mcpConfig() {
  const neon = {
    command: process.execPath,
    args: [path.join(app.getAppPath(), "app", "headless", "mcp.js")],
    env: { ELECTRON_RUN_AS_NODE: "1", ANTHROPIC_API_KEY: "sk-ant-…" },
  };
  return JSON.stringify({ mcpServers: { neon } }, null, 2);
}
function problem(message) {
  // Gateways can echo a key back in an error. Never show or log one.
  message = redact(message);
  const original = originals.get(message) || message;
  if (original === "Action cancelled") {
    if (!answered || answered.why === "stop") return;
    return end("notice", unanswered(answered.why, answered.effect, tr));
  }
  if (original === "Paused · You took control")
    return end("paused", tr("Paused. You took over."));
  // There is nothing to carry on, set up or switch to in local-only mode.
  if (waylandOnly)
    return end("notice", {
      title: tr(
        original.startsWith("Paused · ") ? "Paused" : "That didn’t work",
      ),
      text: original.startsWith("Paused · ")
        ? tr(message).replace(/^[^·]+· /, "")
        : tr(message),
      right: { label: tr("OK"), act: "dismiss" },
    });
  if (original.startsWith("Paused · ") || original === "Cancelled")
    return end("notice", {
      title: tr("Paused"),
      text: tr(message).replace(/^[^·]+· /, ""),
      left: { label: tr("Stop"), act: "dismiss" },
      right: { label: tr("Carry on"), act: "carry" },
    });
  end(
    "notice",
    trouble(message, {
      original,
      connection: provider(),
      platform: process.platform,
      tr,
    }),
  );
}
const primary = () => screen.getPrimaryDisplay();
// On GNOME the person picks which display to share.
const shared = () => {
  if (!driver.gnome) return primary();
  const display = portalDisplay(screen.getAllDisplays(), driver.portal.bounds);
  if (!display) throw Error("Can't verify the display selected in GNOME.");
  return display;
};
const apiKey = () => readKey(provider(), config, safeStorage, providerEnv);
const guard = new Guard({
  access: platformAccess(tabReader),
  bounds: () => {
    if (
      compositor ||
      (mac && !systemPreferences.isTrustedAccessibilityClient(false))
    )
      return null;
    const display = primary();
    if (mac) return display.bounds;
    if (linux && display.scaleFactor !== 1) return null;
    return linux
      ? display.bounds
      : screen.dipToScreenRect(null, display.bounds);
  },
  showLabel: mark,
  read: () => media("frame"),
  activeWindow: () => driver.active?.(),
  windowOf: (frame) => pictures.get(frame)?.window,
  front: frontApp,
  approve: async (proposal) => {
    let keyboard = false;
    const spoken = await canHearAnswer(proposal.signal);
    const display = shared();
    // With a notch the question drops from the island, unless the bar is up,
    // or was put aside for a picture and comes back for the question, or Neon
    // works on another display.
    const notch =
      island?.available &&
      !bar.isVisible() &&
      !visibility?.parked &&
      island.anchor();
    const atIsland = !!notch && notch.display.id === display.id;
    const allowed = await approve(proposal, tr, {
      locale,
      display,
      anchor: driver.gnome ? undefined : atIsland ? notch : layout.anchor(),
      island: atIsland,
      globalKeys: !driver.gnome,
      listen: spoken ? listenForAnswer : undefined,
      onEnd: (why, question) => {
        answered = { why, question, effect: proposal.kind };
      },
      onStop: () => stop(),
      onVisible: (visible) => {
        ui("review", visible);
        visibility.review(visible);
      },
      onShortcut: () => {
        keyboard = true;
      },
    });
    if (allowed && keyboard && driver.waitForApprovalRelease) {
      const origin = screen.getCursorScreenPoint();
      const window = driver.active();
      await driver.waitForApprovalRelease({
        signal: proposal.signal,
        interrupted: () =>
          bar.isDestroyed() ||
          bar.isFocused() ||
          !window ||
          driver.active() !== window ||
          movedDuringAction(
            config.pointerMode,
            origin,
            screen.getCursorScreenPoint(),
          ),
      });
    }
    // The click on Allow belongs to the review. Subsequent input still pauses.
    if (allowed && driver.gnome && !proposal.signal.aborted)
      await driver.reviewed();
    return allowed;
  },
  reviewMode,
  patchMatches: comparePatch,
});
// Neon asks before actions that pay, send, delete, move or record something,
// unless someone chose hands-free in Settings.
function reviewMode() {
  return config.reviewMode || "matters";
}
// The answer to a question is always recognized on this computer. Without a
// speech server here, people click or use the keys. It never goes to an AI.
let answer, answered;
async function canHearAnswer(signal) {
  if (!voice || !whisperLanguage(config.language)) return false;
  return Promise.race([
    ready("whisper", fetch, signal).then(
      () => true,
      () => false,
    ),
    delay(600).then(() => false),
  ]);
}
function listenForAnswer({ words, answer: reply, level }) {
  const language = languageCode(config.language);
  const heard = new Answer({
    rate: live?.rate || 24000,
    words,
    level,
    answer: reply,
    transcribe: (audio, signal) =>
      transcribe(audio, fetch, signal, language, tr),
  });
  answer = heard;
  return {
    close() {
      heard.close();
      if (answer === heard) answer = null;
    },
  };
}
const numbers = new Numbers({
  guard,
  size: () => primary().bounds,
  show: (points) => mark({ action: "numbers", points }),
  hide: clearOverlay,
  click: (step) => act([step]),
  expire: () => {
    if (!busy && !voice) globalShortcut.unregister("Escape");
    if (!busy) end("note", tr("Numbers hidden."));
  },
});
let numberedEpoch;
async function navigate(command) {
  shortcuts.reset();
  if (command === "show" && voice && !live?.speech?.recognize)
    return tr("Stop live sharing before showing numbers.");
  const token = (numberedEpoch = epoch);
  try {
    if (command === "show" || Number.isInteger(command)) visibility.park();
    return tr(await numbers.run(command));
  } finally {
    if (numberedEpoch === token) numberedEpoch = undefined;
  }
}
const permissionState = () =>
  permissions(
    process.platform,
    systemPreferences,
    driver.hypr,
    undefined,
    undefined,
    driver.gnome,
  );
const login = new Login({ app });
const metrics = require("./analytics").analytics({
  version: require("../package.json").version,
  platform: process.platform,
  save: (analytics) => write({ ...config, analytics }),
  active: () =>
    !!(
      busy ||
      voice ||
      hub?.occupied() ||
      ((hub?.window.isFocused() || bar?.isFocused()) &&
        require("electron").powerMonitor.getSystemIdleTime() < 60)
    ),
});
const updates = new Updates({
  tr,
  app,
  shell,
  Notification,
  busy: () => busy || voice || reviewing() || hub?.occupied(),
  // The new version picks up where this one stops: Hey Neon keeps listening.
  beforeRestart: () => {
    write({
      ...config,
      resume: {
        at: Date.now(),
        wake: hub?.waking() || undefined,
        bar: !bar.isDestroyed() && bar.isVisible(),
      },
    });
    stop();
  },
  // The bar asks, so the answer is one of its two buttons.
  ask: async ({ title, text, action }) => {
    await show();
    confirmUpdate?.(false);
    return new Promise((resolve) => {
      confirmUpdate = resolve;
      end("notice", {
        title,
        text,
        ...(action && { left: { label: tr("Later"), act: "dismiss" } }),
        right: action
          ? { label: action, act: "update" }
          : { label: tr("OK"), act: "dismiss" },
      });
    });
  },
  progress: (text, percent) => {
    updateProgress = text;
    if (percent !== undefined)
      ui("update", { title: text, text: tr("You can keep working."), percent });
    refreshSettings();
  },
});
let updateProgress = "";
updates.changed = () => hub?.notify("updates");
updates.downloaded = () => metrics.send("update_downloaded");
updates.announce = ({ version, news }) => {
  if (!Notification.isSupported()) return;
  const names = (news?.[0]?.points || []).map(({ text }) => text).slice(0, 3);
  const notice = new Notification({
    title: "Neon " + version + " is available",
    body: names.length ? names.join(" · ") : "Open Neon to review the update.",
  });
  notice.on("click", () => hub?.show());
  notice.show();
};
function scheduleUpdates() {
  updates.schedule(config.automaticUpdates !== false, () => updates.scan(true));
}
// The notes that ship with Neon, and the ones this person has not read yet.
const shipped = require("./news.json");
let unread = null;
function findUnread() {
  const version = app.getVersion();
  if (config.seenVersion === version) return;
  // A first start has nothing to compare with.
  if (!config.onboarded) return markRead();
  unread = config.seenVersion
    ? between(shipped, config.seenVersion, version)
    : shipped.filter((entry) => entry.version === version);
  if (!unread.length) markRead();
}
function markRead() {
  unread = null;
  write({ ...config, seenVersion: app.getVersion() });
}
// Name GitHub before the first daily check. The bar shows this only when it
// has nothing else to say, so it comes back until someone answers.
function tellAboutUpdates() {
  if (hub) return;
  if (waylandOnly || !config.onboarded || setup?.active) return;
  if (!updates.shouldTell(config.automaticUpdates)) return;
  ui("offer", {
    title: tr("Neon checks for updates"),
    text: tr(
      "Once a day, it asks GitHub if there’s a new version. GitHub sees your internet address, but nothing you say or do.",
    ),
    left: { label: tr("Turn off"), act: "daily:off" },
    right: { label: tr("Keep on"), act: "daily:on" },
  });
}
async function checkForUpdates() {
  if (hub) {
    hub.show();
    return updates.scan();
  }
  await updates.check();
}
function write(next) {
  fs.writeFileSync(configPath, JSON.stringify(next), { mode: 0o600 });
  if (
    standIn &&
    (next.provider !== config.provider ||
      Object.values(slots).some((slot) => next[slot] !== config[slot]))
  )
    standIn = null;
  config = next;
}
// The text of a setting's window never decides more than that setting.
function change(name, value) {
  const next = setOption(config, name, value);
  // Sharing names is a choice for the current AI. Voice off means off.
  if (name === "voice" && !value) next.autoListen = false;
  if (name === "autoListen" && value && config.voice === false)
    throw Error("Turn on Voice first.");
  write(next);
  if (name === "automaticUpdates") scheduleUpdates();
  if (name === "show") applyPresence();
  // These shape a session, so the next request starts a new one.
  if (
    [
      "language",
      "preferences",
      "speed",
      "localVoice",
      "voice",
      "reviewMode",
      "guide",
    ].includes(name)
  )
    stop();
  refreshSettings();
  return settings();
}
function settings() {
  if (waylandOnly)
    return {
      wayland: true,
      locale,
      platform: process.platform,
      language: languageCode(config.language),
      languages: languageCatalog(),
    };
  // A broken autostart path must not stop the rest of Settings from loading.
  const loginStatus = login.status();
  const connection = provider();
  return {
    version: app.getVersion(),
    packaged: app.isPackaged,
    automaticUpdates: config.automaticUpdates === true,
    updateProgress,
    provider: connection,
    configured: configured(),
    chatAudioModels,
    model: modelSettings(config, providerEnv)[connection] || chosen,
    models: modelSettings(config, providerEnv),
    locale,
    credentials: credentials(config, providerEnv),
    customBaseUrl: config.customBaseUrl || "",
    // Who turns speech into text: this computer or the AI itself.
    hears: hearsDirectly() ? "ai" : "here",
    language: languageCode(config.language),
    languages: languageCatalog(),
    preferences: config.preferences || "",
    slow: !!config.slow,
    guide: !!config.guide,
    overlayColor: config.overlayColor || "blue",
    reviewMode: reviewMode(),
    shareControls: sharesControls(config, provider()),
    // Only these desktops can name their buttons.
    controlNames: !driver.hypr && !driver.gnome,
    pointerMode: pointerMode(config.pointerMode),
    speed: config.speed || "",
    shortcut,
    shortcutKeys: labels(shortcut),
    shortcutFixed: !!driver.gnome,
    show: config.show || "both",
    startAtLogin: loginStatus.enabled,
    startAtLoginAvailable: loginStatus.available,
    startAtLoginError: loginStatus.error,
    startedAtLogin,
    voice: config.voice !== false,
    autoListen: !!config.autoListen,
    packagedVoice: !!whisper,
    onboarded: !!config.onboarded,
    setupStep: config.setupStep || "",
    platform: process.platform,
    hypr: !!driver.hypr,
    gnome: !!driver.gnome,
    permissions: permissionState(),
  };
}
function hearsDirectly() {
  const id = provider();
  return (
    isLive(id) ||
    (id === "openrouter" && !!config.routerAudio) ||
    (id === "chatgpt" && !config.localVoice)
  );
}
function refreshSettings() {
  if (waylandOnly) return;
  const data = settings();
  ui("prefs", data);
  setup?.send("prefs", data);
}
// Handlers answer only Neon's own bar and setup window, never a frame
// inside them.
const ours = (event) =>
  setup?.owns(event) ||
  (bar &&
    !bar.isDestroyed() &&
    event.sender === bar.webContents &&
    event.senderFrame === bar.webContents.mainFrame);
function handle(name, fn) {
  setupHandler(name, (event, ...args) => {
    if (!ours(event)) throw Error("Unknown window.");
    return fn(...args);
  });
}
handle("set", change);
handle("account", (login) => account(login === true));
handle("checkUpdates", checkForUpdates);
handle("startAtLogin", (enabled) => {
  if (typeof enabled !== "boolean") throw Error("Choose on or off.");
  login.set(enabled);
  refreshSettings();
  return settings();
});
handle("openLink", (address) => {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || url.username || url.password)
    throw Error("Neon only opens secure web addresses.");
  return shell.openExternal(url.href);
});
handle("openSetup", (step) => setup.open(step));
// Setup reports where it is. Once somebody reaches the practice, Neon is
// ready to use, so closing the window there doesn't start it over next time.
const onboard = (next) => ({
  ...next,
  onboarded: true,
  reviewMode: next.reviewMode || reviewMode(),
});
function remember(step) {
  const next = setOption(config, "setupStep", step);
  write(["practice", "ready"].includes(step) ? onboard(next) : next);
  presence?.refresh();
}
handle("setup", async (action, value) => {
  if (action === "begin") return setup.begin();
  if (action === "card") return setup.card;
  if (action === "helperKind") return setup.kind;
  if (action === "helper" && ["ctl", "scr"].includes(value))
    return setup.showHelper(value);
  if (action === "listen") {
    if (!whisperLanguage(config.language)) throw Error("Typing only.");
    await ready("whisper");
    // Loading takes a moment. Never listen once they've left that screen.
    if (setup.step !== "voice") return;
    setup.startTrial();
    bar.showInactive();
    return ui("listen");
  }
  if (action === "quiet") return setup.stopTrial();
  if (action === "showBar") return show();
  if (action === "finish") {
    const next = onboard(config);
    delete next.setupStep;
    write(next);
    setup.close();
    refreshSettings();
    // They’ve read enough for now. Mention update checks next time.
    updates.later = true;
    return show();
  }
});
// ChatGPT's own sign-in program. People who already have one keep it.
handle("connector", async () => {
  try {
    return void codex.command();
  } catch {
    let last = 0;
    await installConnector({
      progress: (done, total) => {
        if (done < total && Date.now() - last < 150) return;
        last = Date.now();
        setup.send("connector", { done, total });
      },
    }).catch((error) => {
      throw Error(
        {
          space: "There isn’t enough free space for the ChatGPT connector.",
          changed:
            "The ChatGPT connector didn’t arrive intact, so Neon threw it away. Try again.",
        }[error.kind] ||
          "The ChatGPT connector couldn’t be downloaded. Check your internet connection.",
      );
    });
  }
});
handle("onDevice", (action) => {
  if (action === "download") onDevice.download();
  else if (action === "cancel") onDevice.cancel();
  return onDevice.state();
});
handle("shortcut", async (action, value) => {
  if (action === "record") hotkey.pause();
  else if (action === "cancel") hotkey.resume();
  else if (action === "change") {
    const result = await hotkey.change(value);
    if (result.value) {
      shortcut = result.value;
      write({ ...config, shortcut });
      hub?.notify("sync");
      refreshSettings();
    }
    return result.error ? { ...result, keys: labels(value) } : result;
  }
});
// Connect only after the service accepted the key. Until then, the AI that
// worked before stays in place.
handle("connect", async (choice) => {
  const { connection, model, key = "", address } = choice || {};
  if (typeof key !== "string" || typeof model !== "string")
    throw Error("Choose a model first.");
  const same = connection === provider() && config.provider;
  const prefs = {
    ...config,
    provider: connection,
    model,
    key: key.trim(),
    baseUrl: address ?? config.customBaseUrl,
    preferences: config.preferences || "",
    reviewMode: reviewMode(),
    // A new AI never inherits permission to listen or to read names.
    autoListen: same ? config.autoListen : false,
    shareControls: same ? config.shareControls : false,
  };
  // Check the form first, so a key is only ever sent to its own service.
  const next = saveConfig(config, prefs, safeStorage, providerEnv);
  const secret = readKey(connection, next, safeStorage, providerEnv);
  if (slots[connection] && connection !== "custom" && (key || !same))
    await checkKey(connection, model, secret).catch((error) => {
      throw error.text ? Error(tr(error.text, error.values)) : error;
    });
  // Speech stays here whenever Neon brings its own speech server.
  next.routerAudio =
    connection === "openrouter" &&
    !whisper &&
    !!routerList?.find((m) => m.id === model)?.audio;
  next.onboarded = !!config.onboarded;
  if (!same) {
    next.shareDesktop = false;
    journal.clear();
  }
  const before = reviewMode();
  write(next);
  chosen = "";
  stop();
  refreshSettings();
  // “Never ask” was a choice for the AI they had. Say that it ended.
  if (next.reviewMode !== before)
    end("notice", {
      title: tr("Neon asks again"),
      text: tr(
        "You switched AI, so it checks with you before anything that matters.",
      ),
      left: { label: tr("Change"), act: "settings", page: "ask" },
      right: { label: tr("OK"), act: "dismiss" },
    });
  return settings();
});
handle("forgetKey", () => {
  const slot = slots[provider()];
  if (!slot) return settings();
  const next = { ...config, autoListen: false };
  delete next[slot];
  write(next);
  stop();
  refreshSettings();
  return settings();
});
handle("inspectServer", (address, key) =>
  inspectServer(
    address,
    typeof key === "string" && key ? key.trim() : readSavedServerKey(address),
  ).catch((error) => {
    throw error.text ? Error(tr(error.text, error.values)) : error;
  }),
);
// A saved key belongs to one address and is never sent to another.
function readSavedServerKey(address) {
  const next = { ...config, customBaseUrl: normalizeBaseUrl(address) };
  return readKey("custom", next, safeStorage, providerEnv) || "";
}
let routerList;
// Everything the current service offers, for people who want another model.
handle("models", async () => {
  const id = provider();
  const list = {
    openrouter: async () => (routerList = await catalog()),
    trustedrouter: trustedRouterModels,
    vercel: gatewayModels,
    deepseek: async () =>
      deepseekModels(readKey("deepseek", config, safeStorage, providerEnv)),
    anthropic: async () =>
      anthropicModels(readKey("anthropic", config, safeStorage, providerEnv)),
    chatgpt: () => account(false),
    ollama: async () =>
      (await discover("ollama", fetch, false)).models.map((id) => ({ id })),
    custom: async () =>
      (
        await inspectServer(
          config.customBaseUrl,
          readSavedServerKey(config.customBaseUrl),
        )
      ).models.filter((m) => m.sees !== false),
  }[id];
  return list ? (await list()).map((m) => ({ id: m.id })) : [];
});
const openMicrophone = () => {
  if (process.platform === "win32")
    return shell.openExternal("ms-settings:privacy-microphone");
  if (mac)
    return shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
    );
};
const oldAccess =
  mac && app.isPackaged
    ? new OldAccess(path.join(process.resourcesPath, "../Info.plist"))
    : null;
handle("permissions", async (action) => {
  // Only for something that's off, and only after a press on its button.
  const off = { input: "allow", screen: "allow", mic: "settings" }[action];
  const cleared =
    off && oldAccess && permissionState()[action] === off
      ? await oldAccess.clear(action)
      : false;
  if (action === "input" && mac) {
    systemPreferences.isTrustedAccessibilityClient(true);
    if (!systemPreferences.isTrustedAccessibilityClient(false))
      shell.openExternal(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
      );
  }
  if (action === "input" && driver.gnome) await testSharing();
  if (action === "screen" && mac)
    shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    );
  // Ask with the system's own prompt. A “no” comes back as the new state.
  if (action === "askMic" && mac)
    await requestMicrophone(systemPreferences, null).catch(() => {});
  if (action === "mic" && mac)
    // With the old entry gone, macOS can ask again in its own window.
    await requestMicrophone(
      systemPreferences,
      cleared && permissionState().mic === "allow" ? null : openMicrophone,
    ).catch(() => {});
  if (action === "mic" && process.platform === "win32")
    shell.openExternal("ms-settings:privacy-microphone");
  if (action === "help" && linux)
    shell.openExternal(
      "https://github.com/" +
        /github\.com\/([^/]+\/[^/.]+)/.exec(
          require("../package.json").repository.url,
        )[1] +
        "#readme",
    );
  return permissionState();
});
// One check for everything. The picture is measured here and then dropped.
handle("testAccess", async () => {
  if (driver.gnome) await testSharing();
  const frame = await media("frame");
  const image = nativeImage.createFromDataURL(frame);
  if (image.isEmpty()) throw Error("Neon couldn’t see the screen.");
  if (!busy && !voice) ui("release");
  const state = permissionState();
  if (config.voice !== false && !hearsDirectly() && !linux)
    await ready("whisper");
  refreshSettings();
  return state;
});
// What Neon's pointer says it is about to press.
const aimName = ({ target }) =>
  typeof target === "string" ? redact(target).slice(0, 40) : undefined;
const layout = new BarBounds({ low: process.platform === "win32" });
function position(size) {
  const bounds = bar.getBounds();
  const next = layout.fit(screen, bounds, size);
  if (Object.keys(next).some((key) => next[key] !== bounds[key]))
    bar.setBounds(next);
  // macOS draws the shadow from the shape of the window's contents.
  if (mac) bar.invalidateShadow();
}
// The icon, the shortcut and a second launch all lead here.
function open() {
  if (waylandOnly || config.onboarded) return show();
  if (setup.active) return setup.returnToWindow();
  return setup.open(config.setupStep || "welcome");
}
// What the menu says. Trouble comes first, with the way to fix it.
function presenceState() {
  const state = {
    tr,
    keys: labels(shortcut),
    busy: busy || reviewing(),
    listening: waylandOnly || config.voice === false ? undefined : voice,
    updates: !waylandOnly,
    settings: !waylandOnly,
    text: tr("Ready"),
  };
  if (waylandOnly) return state;
  const off = (text, label, id) =>
    Object.assign(state, { kind: "warn", text: tr(text), fix: { id, label } });
  const { mic, input, screen } = permissionState();
  if (reviewing())
    Object.assign(state, { kind: "warn", text: tr("Waiting for you") });
  else if (busy)
    Object.assign(state, { kind: "busy", text: doingNow || tr("Working") });
  else if (voice) Object.assign(state, { kind: "busy", text: tr("Listening") });
  else if (!config.onboarded)
    off("Setup isn’t finished", tr("Finish setup"), "setup");
  else if (config.voice !== false && ["settings", "restricted"].includes(mic)) {
    off("Microphone is off", tr("Turn on microphone"), "mic");
    state.listening = undefined;
  } else if (mac && (input !== "ready" || screen !== "ready"))
    off("Some access is off", tr("Turn on access"), "access");
  return state;
}
function applyPresence() {
  presence.apply(config.show || "both");
  // The dashboard itself owns the sole Windows taskbar preview.
  if (process.platform === "win32" && hub && !hub.window.isDestroyed())
    hub.window.setSkipTaskbar(config.show === "bar");
}
function choose(id) {
  if (id === "stop") return stop();
  if (id === "quit") return app.quit();
  if (id === "updates") return checkForUpdates();
  if (id === "setup") return open();
  if (id === "access") return setup.open("access");
  if (id === "mic") return openMicrophone();
  if (id === "show") return open();
  if (id === "listen" && islandListens()) return listenOnIsland();
  show();
  if (id === "listen") ui("listen");
  if (id === "settings") ui("open", "main");
}
async function show() {
  if (!bar || bar.isDestroyed()) return;
  if (visibility) visibility.parked = false;
  if (!bar.isFocused()) {
    if (waylandOnly) {
      if (busy) stop();
      const { signal } = guard;
      const target = await wayland.target(signal).catch((error) => ({ error }));
      if (signal.aborted || bar.isDestroyed()) return;
      previous = target;
    } else previous = driver.active?.();
  }
  bar.show();
  bar.focus();
  ui("focus");
  if (waylandOnly && previous?.error) problem(previous.error.message);
  tellAboutUpdates();
}
// The bar stays above other windows, so it would cover GNOME's dialog.
async function share() {
  if (!driver.gnome) return;
  const token = epoch;
  if (!driver.ready() && bar.isVisible()) {
    visibility.parked = true;
    bar.hide();
  }
  try {
    await driver.open();
  } finally {
    // After Stop, the bar may be hidden for the next request instead.
    if (token === epoch) visibility.restore();
  }
}
// Checking the permission isn't a reason to keep sharing.
async function testSharing() {
  const token = epoch;
  try {
    await share();
    await capture();
  } finally {
    if (token === epoch) {
      if (!busy && !voice) driver.close();
      show();
    }
  }
}
async function release() {
  await share();
  if (!bar || bar.isDestroyed()) return;
  if (!bar.isFocused()) {
    if (driver.gnome) await driver.release();
    return;
  }
  if (driver.hypr) {
    await driver.release();
    return;
  }
  if (linux) {
    bar.hide();
    bar.showInactive();
    if (driver.gnome) await driver.release();
    return;
  }
  bar.blur();
  if (previous) driver.focus?.(previous);
}
function watchEscape() {
  if (!globalShortcut.isRegistered("Escape"))
    globalShortcut.register("Escape", () => {
      const now = Date.now();
      if (now - escapeTime < 1000) {
        stop();
        bar.hide();
      } else {
        stop();
        watchEscape();
        clearTimeout(escapeTimer);
        escapeTimer = setTimeout(() => {
          if (!busy && !voice && !numbers.active)
            globalShortcut.unregister("Escape");
        }, 1050);
        end("note", tr("Stopped. Press Esc again to hide."));
      }
      escapeTime = now;
    });
}
function clearOverlay() {
  clearTimeout(clearMarks);
  if (overlay && !overlay.isDestroyed()) {
    overlay.hide();
    overlay.webContents.send("clear");
  }
}
function cancel() {
  attempts.clear();
  failing = { why: "", times: 0 };
  if (planProgress) showPlan(null);
  memoryInput = "";
  // Whisper interrupts at speech onset, before we know the next command.
  guard.reset(numbers.active || !!choice.task);
  disarm();
  epoch++;
  ui("cancel");
  if (!numbers.active) clearOverlay();
}
function stop(message = "") {
  choice.clear();
  lastLaunch = undefined;
  pendingPlan = null;
  tabReader?.cancel();
  dropChain();
  numbers.clear();
  shortcuts.reset();
  clearTimeout(idleTimer);
  clearTimeout(escapeTimer);
  cancel();
  live?.close();
  live = null;
  // Ends GNOME's screen sharing. Only a new command or voice session opens it.
  driver.close?.();
  // Release the OCR pool with the session; a new one is built on demand.
  closeLabelWorker();
  closeVision();
  const listened = voice;
  commandLog.end(
    !message
      ? "stopped"
      : /^(?:Paused|Cancelled|Action cancelled)/.test(
            originals.get(message) || message,
          )
        ? "paused"
        : "failed",
    redact(message),
  );
  voice = busy = false;
  awaitingMic = false;
  muted = 0;
  // The dashboard plays the closing chime and listens for Hey Neon again.
  if (listened) {
    hub?.notify("ended", "Voice session ended");
    haptic();
  }
  visibility?.restore();
  presence?.setToolTip("Neon");
  globalShortcut.unregister("Escape");
  ui("reset");
  if (message) {
    const original = originals.get(message) || message;
    activity("stopped: " + original);
    // Only a real failure is a lesson. Taking over, limits and lost
    // connections say nothing about how to do the task.
    learning.end(
      troubleKind(original, provider()) === "other" &&
        !/^(?:Paused · You took control|Cancelled|No action taken)/.test(
          original,
        )
        ? "failed"
        : "stopped",
      original,
    );
  } else learning.end("stopped");
  if (message && !switchAfterLimit(message)) problem(message);
}
// Which AIs this request already tried, so a switch never goes round in circles.
let switched = { request: "", tried: [] };
function switchAfterLimit(message) {
  if (config.autoSwitch === false || !request) return false;
  const from = provider();
  const original = originals.get(message) || message;
  if (troubleKind(original, from) !== "limit") return false;
  // The carry-on request after a switch is still the same task.
  if (!switched.request || !request.endsWith(switched.request))
    switched = { request, tried: [] };
  switched.tried.push(from);
  const next = fallbackProvider(from, config, providerEnv, switched.tried);
  if (!next) return false;
  standIn = next;
  const task = request;
  const carry = acted;
  const note = tr("{from} hit its limit. Switched to {to}.", {
    from: serviceName(from),
    to: serviceName(next),
  });
  const token = epoch;
  setImmediate(() => status(note));
  // Long enough to read the note before the new AI starts.
  setTimeout(() => {
    if (token !== epoch || busy) return;
    run(
      carry
        ? "Carry on with this request. Part of it may already be done, so look at the screen first: " +
            task
        : task,
    );
  });
  return true;
}
function listeningTip() {
  return liveModels[provider()] || provider() === "minicpm"
    ? tr("Neon · Sharing screen and microphone")
    : tr("Neon · Listening");
}
function finish(message, kind = "done") {
  choice.finish();
  // Hands-free: the model already heard that nothing changed and answered.
  if (planProgress?.stopped && /^Stopped at/.test(message)) kind = "note";
  else if (
    attempts.unknown ||
    (guard.unverifiedClick && reviewMode() === "never")
  ) {
    kind = "note";
    message =
      "I couldn't confirm the last action. Check the result before trying again.";
  } else if (
    guard.unverifiedClick ||
    (guard.unverified && reviewMode() !== "never")
  ) {
    kind = "notice";
    message = unsure(tr);
  }
  attempts.clear();
  failing = { why: "", times: 0 };
  activity("finished " + kind + ": " + String(message || "").slice(0, 200));
  learning.end(kind === "done" ? "done" : "stopped");
  if (memoryInput && kind === "done" && !uncertain(message))
    studio.learn(memoryInput);
  if (memoryInput) memory.record(memoryInput, message, kind);
  memoryInput = "";
  guard.reset(numbers.active || !!choice.task);
  visibility?.restore();
  presence?.setToolTip(voice ? listeningTip() : "Neon");
  disarm();
  busy = false;
  end(kind, message);
  if (kind === "reply" || kind === "done") hub?.speakReply(message);
  // The next part of "X kholo aur usme Y" starts once this part is done. A
  // question, a note or a problem stops the rest.
  const carryOn = kind === "done" && !message.includes("?");
  if (chain.length && carryOn && !voice) {
    scheduleNext(lastPart, 250);
  } else if (chain.length) dropChain();
  ui("busy", false);
  if (!voice) {
    if (!numbers.active && !chainTimer) globalShortcut.unregister("Escape");
    ui("release");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      live?.close();
      live = null;
    }, 90000);
  }
}
// Only monitor physical input while a model is deciding what to do.
const cursor = () =>
  compositor ? driver.cursor() : screen.getCursorScreenPoint();
let monitor,
  // A click on the bar leaves a hand on the mouse. It may still drift away
  // from the button before the model has decided anything.
  settleUntil = 0;
const settleAfterBarClick = () => {
  settleUntil = performance.now() + 350;
};
function disarm() {
  clearInterval(monitor);
  monitor = null;
}
// The activity log says what looked like the person taking over.
function tookOver(why) {
  const held = driver.typingWith?.();
  why ??= held
    ? held + " was pressed"
    : bar.isFocused()
      ? "Neon's bar was clicked"
      : "the mouse moved";
  activity("took over: " + why);
  return Error("Paused · You took control");
}
function arm() {
  disarm();
  const moved = watchSettling(config.pointerMode, settleUntil);
  let reading = false;
  const id = (monitor = setInterval(
    async () => {
      if (reading) return;
      reading = true;
      let current;
      try {
        current = await cursor();
      } catch (e) {
        if (id === monitor) stop(e.message);
        return;
      } finally {
        reading = false;
      }
      if (id !== monitor) return;
      if (bar.isDestroyed()) return disarm();
      if (
        (!background() && moved(current)) ||
        driver.typing() ||
        bar.isFocused()
      ) {
        tookOver();
        live?.interrupt();
        finish(tr("Paused. You took over."), "paused");
      }
    },
    driver.hypr ? 140 : 45,
  ));
}
let requestId = 0;
const requests = new Map();
// Only the bar captures the screen. No other window may hand in a picture.
ipcMain.on("result", (event, id, value, error) => {
  if (ours(event)) requests.get(id)?.(value, error);
});
async function capture() {
  const output = await driver.monitor();
  const shot = await driver.screenshot(output.name);
  const img = driver.gnome
    ? nativeImage.createFromBitmap(shot.image, {
        width: shot.width,
        height: shot.height,
      })
    : nativeImage.createFromBuffer(shot);
  if (img.isEmpty()) throw Error("No screen image from the desktop.");
  return img;
}
// What was true while a recent picture was taken: where our own pointer was,
// so before/after comparisons leave it out, and which window was in front, so
// keys chosen from that picture never go to another one.
const pictures = new Map();
function pointerArea() {
  if (compositor) return null;
  const p = screen.getCursorScreenPoint(),
    b = primary().bounds;
  // An arrow pointer extends right and down from its tip. Allow large sizes.
  return {
    left: ((p.x - 8 - b.x) * 1000) / b.width,
    top: ((p.y - 8 - b.y) * 1000) / b.height,
    right: ((p.x + 44 - b.x) * 1000) / b.width,
    bottom: ((p.y + 60 - b.y) * 1000) / b.height,
  };
}
// Neon's own bar or dashboard in front says nothing about the task.
const pictured = () =>
  process.platform === "win32" && !BrowserWindow?.getFocusedWindow()
    ? driver.active()
    : undefined;
// A declaration, because the guard is created before this line runs.
function comparePatch(a, b, step) {
  return patchMatches(a, b, step, [
    ...(pictures.get(a)?.pointer || []),
    ...(pictures.get(b)?.pointer || []),
  ]);
}
async function media(kind, arg) {
  if (kind !== "frame") return grab(kind, arg);
  const before = pointerArea(),
    window = pictured();
  const frame = await grab(kind, arg);
  if (typeof frame === "string") {
    const after = pictured();
    pictures.delete(frame);
    pictures.set(frame, {
      pointer: [before, pointerArea()].filter(Boolean),
      window: !window || !after || window === after ? after : "another",
    });
    while (pictures.size > 24) pictures.delete(pictures.keys().next().value);
  }
  return frame;
}
async function grab(kind, arg) {
  if (driver.gnome && kind === "record") shared();
  if (compositor && kind !== "record") {
    let img = await capture();
    const { width, height } = img.getSize();
    if (kind === "crop") {
      const x = Math.floor((width * arg.x) / 1000),
        y = Math.floor((height * arg.y) / 1000);
      return img
        .crop({
          x,
          y,
          width: Math.max(1, Math.floor((width * arg.w) / 1000)),
          height: Math.max(1, Math.floor((height * arg.h) / 1000)),
        })
        .toDataURL();
    }
    if (Math.max(width, height) > 1440)
      img = img.resize(width >= height ? { width: 1440 } : { height: 1440 });
    return "data:image/jpeg;base64," + img.toJPEG(78).toString("base64");
  }
  // Find password boxes first, so none can reach the picture that leaves.
  const hide =
    passwords && (kind === "frame" || kind === "crop")
      ? within(await passwords.scan(), kind === "crop" ? arg : undefined)
      : [];
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const timer = setTimeout(
      () => requests.get(id)?.(null, "Screen capture timed out."),
      25000,
    );
    requests.set(id, (value, error) => {
      clearTimeout(timer);
      requests.delete(id);
      if (error) reject(Error(error));
      else resolve(value);
    });
    ui("media", {
      id,
      kind,
      arg,
      fresh: driver.gnome && kind === "record",
      hide,
    });
  });
}
function mark(s) {
  if (!overlay || overlay.isDestroyed()) return;
  if (!overlay.isVisible()) overlay.setBounds(shared().bounds);
  overlay.showInactive();
  overlay.webContents.send("mark", {
    ...s,
    color: config.overlayColor || "blue",
    circle: !!config.guide,
  });
  clearTimeout(clearMarks);
  if (s.action !== "numbers") clearMarks = setTimeout(clearOverlay, 7000);
}
// Windows: Neon's own launcher first, then the closest installed app, then
// the app's website, then Windows search. Resolves to how it was opened when
// that wasn't the app's own launcher.
async function openProgram(name, check = async () => {}) {
  if (process.platform !== "win32" || folders.includes(name))
    return openProgramDirect(name);
  const known = isWindowsApp(name) || Object.hasOwn(programs, name);
  const near = known ? undefined : installedApp(name);
  const site =
    !known && !near ? sites.page(name) || sites.address(name) : undefined;
  if (site) {
    await openWebPage(site);
    activity("opened the website " + site);
    return "web";
  }
  try {
    await openProgramDirect(near || name);
    return near ? "closest" : undefined;
  } catch (error) {
    if (/^(?:Paused|Cancelled)/.test(String(error?.message))) throw error;
    activity("open " + name + " failed: " + String(error?.message || error));
    const url = sites.webVersion(name);
    if (url) {
      await openWebPage(url);
      activity("opened the website " + url);
      return "web";
    }
    if (!searchable(name)) throw error;
    await openFromSearch(name, check);
    return "search";
  }
}
// Win+S, the name, Enter: Windows search opens its best match.
const searchHost =
  /^(?:search(?:host|app|ui)|startmenuexperiencehost|shellexperiencehost)\.exe$/i;
async function openFromSearch(name, check) {
  activity("open " + name + " through Windows search");
  stepNote("Searching Windows for " + name);
  const before = driver.active();
  const wasIn = frontApp()?.id || "";
  await check();
  // Win+S closes a search that is open already.
  let box = searchHost.test(wasIn) ? before : 0;
  for (let turn = 0; turn < 2 && !box; turn++) {
    await check();
    await ownKeys(() => driver.press("meta+s"));
    for (let i = 0; i < 20 && !box; i++) {
      await delay(100);
      const now = driver.active();
      const id = now && now !== before && frontApp()?.id;
      // Never type the name into another window that came to the front.
      if (id === undefined || (id && searchHost.test(id))) box = now;
    }
  }
  if (!box) throw Error("Windows search didn't open.");
  await delay(350);
  await ownKeys(() =>
    typeWindowsText(name, driver, check, delay, driver.active()),
  );
  // Results appear as you type. Give the best match a moment to settle.
  await delay(1100);
  await check();
  const search = driver.active();
  await ownKeys(() => driver.press("enter"));
  for (let i = 0; i < 40; i++) {
    await delay(150);
    const now = driver.active();
    if (!now || now === search) continue;
    const id = frontApp()?.id || "";
    if (searchHost.test(id)) continue;
    // The search closed and the window from before is back: nothing opened,
    // unless it is a Settings page, which reuses the open window.
    if (
      now === before &&
      !/^(?:systemsettings|applicationframehost)\.exe$/i.test(id)
    ) {
      if (i < 20) continue;
      throw Error("Windows search found no app called " + name + ".");
    }
    // Without a match, Windows looks the words up on the web instead.
    if (/^msedge\.exe$/i.test(id) && !/\b(?:edge|browser)\b/i.test(name))
      throw Error(
        "There is no app called " +
          name +
          " on this PC, so Windows searched the web for it.",
      );
    activity("opened " + name + " from Windows search");
    return;
  }
  const escape = globalShortcut.isRegistered("Escape");
  if (escape) globalShortcut.unregister("Escape");
  try {
    await ownKeys(() => driver.press("escape"));
  } finally {
    if (escape && (busy || voice)) watchEscape();
  }
  throw Error("Windows search found nothing to open for " + name + ".");
}
async function openProgramDirect(name) {
  if (process.platform === "win32" && name === "chrome")
    return neon.startChrome();
  if (folders.includes(name)) {
    const error = await shell.openPath(app.getPath(name));
    if (error) throw Error("Could not open the " + name + " folder.");
    return;
  }
  if (linux) return driver.launch(name);
  if (
    process.platform === "win32" &&
    isWindowsApp(name) &&
    !Object.hasOwn(programs, name)
  )
    return openWindowsApp(name);
  const target = mac
    ? programs[name]?.[0] || windowApps[name]?.[1]
    : programs[name]?.[1];
  if (!target) throw Error("Could not open that app.");
  if (mac) await promisify(execFile)("/usr/bin/open", ["-a", target]);
  else if (target.endsWith(".exe"))
    await new Promise((resolve, reject) => {
      const child = require("node:child_process").spawn(target, [], {
        detached: true,
        stdio: "ignore",
      });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
  else await shell.openExternal(target);
}
const appTitles = {
  vscode: "VS Code",
  cmd: "Command Prompt",
  powershell: "PowerShell",
  androidstudio: "Android Studio",
  files: "File Explorer",
  taskmanager: "Task Manager",
  snippingtool: "Snipping Tool",
  powerpoint: "PowerPoint",
  onenote: "OneNote",
  vlc: "VLC",
};
const appTitle = (name) =>
  Object.hasOwn(appTitles, name) ? appTitles[name] : sites.label(name);
// What the bar says while something happens. Never the words being typed.
function doing({ action, text }) {
  if (action === "layout") return "Arranging windows";
  if (operations.includes(action))
    return action.replace("_", " ") + " · " + text;
  if (action === "gmail_compose") return "Opening Gmail";
  if (action === "select_file") return "Selecting file";
  if (action === "close_tab") return "Closing browser tab";
  if (action === "new_tab") return "Opening a browser tab";
  if (action === "browser_reload") return "Checking the browser Reload button";
  if (action === "minimize_all") return "Minimizing app windows";
  if (action === "play_song") return "Playing " + text;
  if (action === "web_search") return "Searching the web";
  if (action === "save_screenshot") return "Saving screenshot";
  if (action === "attach_file") return "Checking attachment";
  if (action === "focus") return tr("Switching to {name}", { name: text });
  if (action === "open") return tr("Opening {name}", { name: appTitle(text) });
  return tr(
    {
      move: "Moving the mouse",
      click: "Clicking",
      double_click: "Clicking",
      right_click: "Clicking",
      type: "Typing",
      press: "Pressing keys",
      scroll: "Scrolling",
      copy_region: "Taking a screenshot",
      record: "Recording",
    }[action] || "Working",
  );
}
// Connections report these steps in English. Anything else is a reply that
// is still being written.
const steps = {
  "Transcribing locally…": "Working",
  "Looking…": "Looking at your screen",
  "Thinking…": "Thinking",
  "Thinking locally…": "Thinking",
  "Checking…": "Checking the result",
  "Connecting to ChatGPT…": "Connecting to ChatGPT",
};
function progress(text) {
  if (text === "Listening…") return ui("listening");
  if (Object.hasOwn(steps, text)) return status(tr(steps[text]), true);
  ui("answering", text);
}
let executing;
// What a live voice session does by itself the moment the person stops talking,
// with no AI round trip: "go back", "next tab", "minimize this window", "open
// Notepad". One word alone ("cut", "save") can come from a video playing
// nearby, and "open the sky" names no app, so the AI hears those too.
const instantSteps = [
  "press",
  "minimize_window",
  "maximize_window",
  "restore_window",
  "snap_left",
  "snap_right",
  "right_click",
  "double_click",
  "copy_region",
];
function spokenDesktop(text) {
  const direct = desktopRequest(text);
  if (direct) return direct;
  const step = shortcuts.peek(text, config.language);
  if (step?.action === "scroll") return { kind: "scroll", dy: step.dy };
  if (process.platform !== "win32" || !step || config.guide) return;
  const known =
    step.action === "open"
      ? isWindowsApp(step.text) ||
        Object.hasOwn(programs, step.text) ||
        folders.includes(step.text)
      : (instantSteps.includes(step.action) ||
          // Only this tab. "Close all tabs" may go on: "except this one".
          (step.action === "close_tab" && step.text === "current")) &&
        bare(text).includes(" ");
  if (known) return { kind: "step", step };
}
async function performDesktop(task) {
  const token = epoch;
  if (!choice.accept(task))
    return "That selection expired. Which control should I use?";
  if (task.kind === "media") return performMedia(task);
  if (task.kind === "step") {
    const { step } = task;
    // Which app or key, but never the words that are typed.
    activity(
      `did ${step.action}${step.text && step.action !== "type" ? " " + step.text : ""}`,
    );
    const result = await act([{ ...step }], true);
    if (token !== epoch) throw Error("Cancelled");
    if (result) return result;
    return step.action === "open" ? "Opened " + appTitle(step.text) : "Done";
  }
  if (task.kind === "web") {
    acted = true;
    activity("web " + task.name);
    await openWebPage(task.url);
    rememberAction("Opened " + task.title);
    return "Opened " + task.title;
  }
  if (task.kind === "studio") {
    memoryInput = "";
    pendingPlan = null;
    if (task.op === "history")
      return (
        memory.search(task.text) ||
        "I don't have a recent conversation about that."
      );
    if (task.op === "pin") {
      const text = memory.previous("answer");
      if (!text) return "I don't have an answer to save.";
      return studio.command({ op: "remember", name: task.name, text });
    }
    if (task.op === "run") task = studio.routine(task.name);
    else if (task.also) {
      const foreground = studio.foreground(task.also);
      await studio.command(task);
      if (token !== epoch) throw Error("Cancelled");
      const result = await performDesktop(foreground);
      return result + " Background research started in Tasks.";
    } else return studio.command(task);
  }
  if (task.kind === "resume") {
    const saved = pendingPlan;
    pendingPlan = null;
    if (!saved || saved.until < performance.now())
      return "There is no safe step to resume. What should I do next?";
    task = saved.task;
  } else pendingPlan = null;
  if (
    ["recall", "answer", "previous_app", "repeat_layout"].includes(task.kind)
  ) {
    const value = memory.previous(task.kind);
    memoryInput = "";
    if (!value) return "I don't have that in recent memory. What should I use?";
    if (task.kind === "recall" || task.kind === "answer") return value;
    task =
      task.kind === "previous_app"
        ? { kind: "local", step: { action: "open", text: value } }
        : value;
  }
  if (task.kind !== "plan") return performSingle(task);
  const { signal } = guard;
  const { steps } = task;
  const total = steps.length;
  let index = task.start || 0;
  const timeline = new Progress(steps, index);
  const current = () => {
    signal.throwIfAborted();
    if (token !== epoch) throw Error("Cancelled");
  };
  try {
    for (; index < total; index++) {
      current();
      const step = steps[index];
      const title = heading(step);
      showPlan({ ...timeline.mark(index, "running"), title });
      status(title);
      let result;
      try {
        result = await performSingle(step);
      } catch (error) {
        current();
        // Only retry a lookup known to have failed before input. Never
        // replay a click, new window, launch, file action or scroll.
        if (
          step.kind !== "local" ||
          !resumable(step) ||
          !/^No matching window is open\./.test(error.message)
        )
          throw error;
        const origin = await cursor();
        stepNote("Waiting for the requested window");
        await delay(360);
        current();
        if (
          driver.pressing?.() ||
          driver.typing() ||
          movedDuringAction(
            pointerMode(config.pointerMode),
            origin,
            await cursor(),
          )
        )
          throw tookOver();
        current();
        result = await performSingle(step);
      }
      current();
      if (guard.unverified || guard.unverifiedClick || uncertain(result))
        throw Error(result || "Could not confirm this step.");
      timeline.mark(index, "verified");
    }
    showPlan({
      ...timeline.mark(total - 1, "verified"),
      title: "All steps complete",
      completed: total,
    });
    return "Completed " + total + " steps.";
  } catch (error) {
    if (token !== epoch || signal.aborted) throw error;
    showPlan({
      ...timeline.mark(
        index,
        guard.unverified || guard.unverifiedClick ? "unknown" : "blocked",
      ),
      title: heading(steps[index]),
      completed: index,
      stopped: true,
    });
    if (stoppedByPerson(error)) throw error;
    const safe =
      resumable(steps[index]) && !guard.unverified && !guard.unverifiedClick;
    if (safe)
      pendingPlan = {
        task: { ...task, start: index },
        until: performance.now() + 120000,
      };
    return (
      "Stopped at " +
      (index + 1) +
      "/" +
      total +
      " · " +
      heading(steps[index]) +
      ". " +
      (error.message || "Check the screen.") +
      (safe ? " Say “resume plan” within two minutes." : "")
    );
  }
}
async function performSingle(task) {
  const token = epoch;
  shortcuts.reset();
  numbers.clear();
  if (task.kind === "clarify") return task.message;
  if (task.kind === "blank") {
    await performSingle({
      kind: "local",
      step: { action: "open", text: task.app },
    });
    if (token !== epoch) throw Error("Cancelled");
    // Notepad comes back with the notes from last time. Leave those alone.
    const [front] = await desktop().fresh();
    if (token !== epoch) throw Error("Cancelled");
    if (!/^untitled(?: |$)/i.test(front?.title || "")) {
      // Windows 11's Notepad opens another tab. The older one would ask to
      // save first, so it gets another window.
      if (/\\WindowsApps\\/i.test(frontApp()?.executable || ""))
        await act(
          [{ action: "press", text: "primary+n", effect: "none" }],
          true,
        );
      else {
        const before = driver.active();
        await openProgramDirect(task.app);
        for (let i = 0; i < 30 && driver.active() === before; i++) {
          await delay(100);
          if (token !== epoch) throw Error("Cancelled");
        }
        if (driver.active() === before)
          throw Error("A blank " + appTitle(task.app) + " didn't open.");
        await delay(200);
      }
    }
    return "Opened a blank " + appTitle(task.app);
  }
  if (task.kind === "calculation") {
    // Compute locally. Do not use the current contents of a calculator
    // window, which may contain unfinished work from another calculation.
    const answer = task.expression + " = " + task.result;
    if (task.show) {
      const result = await performSingle({
        kind: "local",
        step: { action: "open", text: "calculator" },
      });
      if (uncertain(result)) return answer + ". " + result;
    }
    return answer;
  }
  if (task.kind === "local") {
    const step = { ...task.step };
    if (step.action === "scroll")
      return performSingle({ kind: "scroll", dy: step.dy });
    const result = await act([step], true);
    if (step.action === "open" && result) throw Error(result);
    if (token === epoch) shortcuts.completed(step);
    return result || tr("Done");
  }
  if (task.kind === "new_tab" || task.kind === "minimize_all") {
    acted = true;
    return runBatch(
      [
        {
          action: task.kind,
          browser: task.browser,
          destination: task.destination,
        },
      ],
      true,
    );
  }
  if (task.kind === "browser_control") {
    if (!browserName(frontApp()?.id)) return "Which browser should I use?";
    if (task.op === "reload") {
      acted = true;
      if (process.platform !== "win32")
        return runBatch([{ action: "browser_reload" }], true);
      // The same as the button, also when Chrome hides its toolbar.
      return (
        (await runBatch(
          [{ action: "press", text: "f5", effect: "none" }],
          true,
        )) || "Page reloaded"
      );
    }
    if (!["play", "pause", "mute", "unmute"].includes(task.op))
      return "Which player control should I use?";
    task = {
      kind: "target",
      gesture: "click",
      label: task.op,
      goal: true,
      media: true,
    };
  }
  if (task.kind === "scroll") {
    const step = {
      action: "scroll",
      dy:
        task.pages == null
          ? task.dy
          : pageWheel(
              task.pages,
              Math.max(
                120,
                (driver.activeHeight?.() || primary().workArea.height) -
                  (browserName(frontApp()?.id) ? 130 : 0),
              ),
            ),
    };
    if (planProgress?.running) {
      const expected = guard.activeWindow();
      acted = true;
      const feedback = await runBatch([step], false, async (item, check) => {
        const frame = await guard.read();
        await check();
        if (!frame || (expected && expected !== guard.activeWindow()))
          throw Error("Could not confirm the scroll window.");
        await guard.observe(frame);
        return item;
      });
      return guard.unverified || !feedback?.startsWith("The screen changed.")
        ? "No visible scroll."
        : tr("Done");
    }
    const result = await act([step], true);
    if (token === epoch && result !== movedTargetNote)
      shortcuts.completed(step);
    return result || tr("Done");
  }
  if (task.kind === "target") {
    // Resolve a unique accessible name locally. Never fall back to a blind
    // click at the old cursor position when that name is missing.
    const hover = task.gesture === "move";
    const step = {
      action: hover ? "click" : task.gesture,
      target: task.label,
      goal: !!task.goal,
    };
    validate([step]);
    if (!step.target) throw Error("Name the control to click.");
    // Only a user-originated hover may be resolved by name. Tool moves
    // still require validated coordinates.
    if (hover) step.action = "move";
    acted = true;
    // Someone who asks for the same click again saw what the first one did.
    guard.retry = null;
    try {
      const expected = guard.activeWindow();
      let satisfied = false;
      const result = await runBatch([step], false, async (item, check) => {
        const found = await identify(
          guard,
          task,
          item,
          check,
          config.smartMouse !== false,
          stepNote,
          expected,
        );
        satisfied = found === null && (task.desired != null || task.media);
        if (hover && found) return { ...found, namedHover: true };
        return found;
      });
      if (satisfied && task.media)
        return "The player is already in that state.";
      if (satisfied) return task.desired ? "Already on." : "Already off.";
      if (hover) return result || "Pointer placed on the requested control.";
      if (guard.unverified || guard.unverifiedClick)
        return "I couldn't confirm a visible change after the click.";
      if (result === renamed) return result;
      if (result === inBox) return tr("Done");
      if (result && !result.startsWith("The screen changed."))
        return "I couldn't verify that control. Which button should I use?";
      return tr("Done");
    } catch (error) {
      if (stoppedByPerson(error)) throw error;
      activity("not clicked: " + String(error?.message || error));
      if (
        error.code === "AMBIGUOUS_CONTROL" &&
        token === epoch &&
        !planProgress?.running
      ) {
        if (choice.offer(task, error.choices)) return error.message;
      }
      if (error.code === "STALE_CONTROL_CHOICES")
        return "The controls changed. Which one should I use?";
      if (task.media) {
        // The page hides its player. The sound itself can still go off.
        if (process.platform === "win32" && /mute$/.test(task.label))
          return performMedia({
            kind: "media",
            op: "volume",
            mute: task.label === "mute",
          });
        return "I couldn't verify that player control. Can you show the video controls?";
      }
      return "I couldn't verify that control. Which button should I use?";
    }
  }
  acted = true;
  return runBatch([{ action: "layout", task }], true);
}
const pointing = ["label", "line", "box", "wait"];
async function act(steps, localOnly = false, expectedWindow) {
  validate(steps);
  // Guide mode: Neon shows the way and the person does the clicking.
  if (config.guide && !steps.every((s) => pointing.includes(s.action)))
    return guideRefusal;
  if (!steps.every((s) => ["label", "line", "box", "wait"].includes(s.action)))
    acted = true;
  return runBatch(steps, localOnly, undefined, expectedWindow);
}
// A workflow resolves names as the desktop changes. Keep ownership of the
// desktop and the expected pointer for the entire sequence, including waits.
// Windows' own media controls and main volume, through app/media.ps1.
function mediaHelper(args) {
  const { SystemRoot = "C:\\Windows" } = process.env;
  const file = path
    .join(__dirname, "media.ps1")
    .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
  return new Promise((resolve) => {
    require("node:child_process").execFile(
      path.join(
        SystemRoot,
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        file,
        ...args,
      ],
      { windowsHide: true, timeout: 12000 },
      (error, stdout) =>
        resolve(
          String(stdout || "")
            .trim()
            .split(/\r?\n/)
            .pop() || "",
        ),
    );
  });
}
// The top YouTube result for a song or video, played straight away.
async function playOnYouTube(query) {
  const token = epoch;
  lastSong = { query, at: performance.now() };
  const search = sites.results("youtube", query);
  let url = search;
  try {
    const res = await net.fetch(search, {
      headers: { "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(6000),
    });
    const html = res.ok ? await res.text() : "";
    const id = mediaControl.firstVideo(html);
    if (id) url = "https://www.youtube.com/watch?v=" + id;
    activity(
      `song "${query}": ${id ? `top result "${mediaControl.firstTitle(html)}"` : "no result found"}`,
    );
  } catch (error) {
    activity(`song "${query}": ${String(error?.message || error)}`);
  }
  if (token !== epoch) throw Error("Cancelled");
  // Before the page: the first notes in the microphone can end this turn.
  watchAds();
  await openWebPage(url, () => {
    // What plays in another tab stops first, or two songs play at once. The
    // Stop key never starts anything, unlike Play/Pause.
    driver.key?.(0xb2, true);
    driver.key?.(0xb2, false);
  });
  rememberAction(`Played ${query} on YouTube`);
  return url !== search;
}
// The tab that has it open already, else a new Chrome tab, else the default
// browser. Resolves once the page is on screen, so "Opened" is true.
async function openWebPage(url, beforeNewTab) {
  const token = epoch;
  const front = async () =>
    (await desktop().fresh()).find((w) => browserName(w.app));
  const start = await front();
  const old = start ? tabTitle(start) : "";
  const reused = await reusePage(url, true).catch((error) => {
    if (token === epoch)
      activity("reusing the tab failed: " + String(error?.message || error));
    return false;
  });
  if (token !== epoch) throw Error("Cancelled");
  if (!reused) {
    beforeNewTab?.();
    await neon.startChrome(["--new-tab", url]).catch(async (error) => {
      activity("Chrome didn't start: " + String(error?.message || error));
      await shell.openExternal(url);
    });
  }
  if (process.platform !== "win32" || reused === "focused") return;
  // A new page first shows no title, or its address. Chrome can also open it
  // behind the app in front. Give it a few seconds, then carry on anyway.
  for (let i = 0, raised = false, moved = false; i < 24; i++) {
    await delay(150);
    if (token !== epoch) throw Error("Cancelled");
    const win = await front();
    if (token !== epoch) throw Error("Cancelled");
    const inFront = !!browserName(frontApp()?.id);
    if (win && !inFront && i >= 5 && !raised) {
      raised = true;
      await desktop().focus(win);
      continue;
    }
    const title = win ? tabTitle(win) : "";
    // The same search again ends on the same title, with a blank in between.
    if (title !== old) moved = true;
    if (
      inFront &&
      moved &&
      title &&
      !/^(?:new tab|untitled|loading.*|about:blank|\S+\.\S+)$/iu.test(title)
    )
      break;
  }
}
async function performMedia(task) {
  acted = true;
  activity("media " + task.op);
  if (task.op === "song") {
    const name = mediaControl.display(task.query);
    stepNote(`Finding “${name}” on YouTube`);
    return (await playOnYouTube(task.query))
      ? `Playing “${name}” on YouTube`
      : `Opened YouTube results for “${name}”`;
  }
  if (task.op === "volume") {
    const args = ["-Do", "volume"];
    if (task.set != null) args.push("-Set", String(task.set));
    if (task.change) args.push("-Change", String(task.change));
    if (task.mute != null) args.push("-Mute", task.mute ? "on" : "off");
    const out = await mediaHelper(args);
    const m = /^VOLUME (\d+) MUTED (\w+)/.exec(out);
    if (!m) return "Windows didn't let Neon change the volume.";
    return m[2] === "True" ? "Sound muted" : `Volume ${m[1]}%`;
  }
  if (task.op === "play" || task.op === "pause") {
    const out = await mediaHelper(["-Do", task.op]);
    const m = /^MEDIA (\w+)/.exec(out);
    if (m) return m[1] === "Playing" ? "Playing" : "Paused";
    // No player told Windows about itself. The media key still works.
    driver.key?.(0xb3, true);
    driver.key?.(0xb3, false);
    return task.op === "play" ? "Pressed play" : "Pressed pause";
  }
  if (task.op === "skip_ad") {
    watchAds();
    const skipped =
      backgroundClicks?.ready &&
      (await backgroundClicks.skipAd().catch(() => null));
    if (skipped) return "Skipped the ad";
    return adTimer
      ? "No Skip button yet. I'll press it the moment it shows."
      : "I don't see a Skip button.";
  }
  if (task.op === "next" || task.op === "previous") {
    const out = await mediaHelper(["-Do", task.op]);
    if (!/^MEDIA /.test(out)) {
      const vk = task.op === "next" ? 0xb0 : 0xb1;
      driver.key?.(vk, true);
      driver.key?.(vk, false);
    }
    return task.op === "next" ? "Next track" : "Previous track";
  }
  if (task.op === "brightness") {
    const args = ["-Do", "brightness"];
    if (task.set != null) args.push("-Set", String(task.set));
    if (task.change) args.push("-Change", String(task.change));
    const m = /^BRIGHTNESS (\d+)/.exec(await mediaHelper(args));
    return m
      ? `Brightness ${m[1]}%`
      : "This screen doesn't let Windows change its brightness. Use the monitor's own buttons.";
  }
  if (task.op === "theme") {
    const out = await mediaHelper([
      "-Do",
      "theme",
      "-Set",
      task.dark ? "1" : "0",
    ]);
    if (!/^THEME /.test(out))
      return "Windows didn't let Neon change the theme.";
    return task.dark ? "Dark mode on" : "Light mode on";
  }
  if (task.op === "lock") {
    require("koffi").load("user32.dll").func("int LockWorkStation()")();
    return "Locked the PC";
  }
  if (task.op === "seek") {
    const { key, times } = mediaControl.seekKeys(task.seconds, frontName());
    const steps = Array.from({ length: Math.min(times, 30) }, () => ({
      action: "press",
      text: key,
    }));
    await runBatch(steps, true);
    const n = Math.abs(task.seconds);
    return task.seconds > 0 ? `Forward ${n} seconds` : `Back ${n} seconds`;
  }
  return "Which media control should I use?";
}
// YouTube ads: while a YouTube window is in front and Neon isn't busy, press
// its Skip button the moment one appears. Ads that can't be skipped play out.
let adTimer = null,
  adChecking = false;
function watchAds() {
  if (
    process.platform !== "win32" ||
    !backgroundClicks ||
    config.skipAds === false ||
    adTimer
  )
    return;
  backgroundClicks.warm();
  adTimer = setInterval(async () => {
    if (config.skipAds === false) return stopAds();
    if (adChecking || busy || reviewing() || !backgroundClicks.ready) return;
    adChecking = true;
    try {
      const skipped = await backgroundClicks.skipAd();
      if (skipped) {
        activity("skipped a YouTube ad");
        hub?.notify("step", "Skipped an ad");
      }
    } catch {
    } finally {
      adChecking = false;
    }
  }, 1500);
}
function stopAds() {
  clearInterval(adTimer);
  adTimer = null;
}
async function runBatch(steps, localOnly, resolveStep, expectedWindow) {
  if (executing === epoch || reviewing())
    throw Error("Paused · Another action is pending.");
  const token = (executing = epoch);
  try {
    return await execute(steps, localOnly, resolveStep, expectedWindow);
  } finally {
    if (executing === token) executing = undefined;
  }
}
async function keyboardTarget(signal, expected, check) {
  signal.throwIfAborted();
  let target;
  if (process.platform === "win32")
    target = await waitForWindow(driver.active, expected, check, delay);
  else if (driver.keyboardTarget) target = await driver.keyboardTarget(signal);
  else return null;
  signal.throwIfAborted();
  if (!target) throw new Changed(tr("Paused · The target changed. Ask again."));
  return target;
}
// Voice turns have no typed task line. Record what was heard once.
let loggedHeard = "";
function logHeard() {
  if (
    !lastHeard.text ||
    Date.now() - lastHeard.at > 45000 ||
    lastHeard.text === loggedHeard
  )
    return;
  loggedHeard = lastHeard.text;
  activity(`heard "${lastHeard.text.slice(0, 200)}" ai=${provider()}`);
}
async function execute(steps, localOnly, resolveStep, expectedWindow) {
  disarm();
  if (!localOnly) logHeard();
  if (!localOnly) shortcuts.reset();
  const token = epoch;
  const { signal } = guard;
  const bounds = compositor ? await driver.monitor() : primary().bounds;
  const mode = pointerMode(config.pointerMode);
  let last = await cursor(),
    // Neon moved the pointer for a step and hasn't used it yet.
    aiming = false,
    result = "";
  const check = async (reviewed = false) => {
    if (token !== epoch) throw Error("Cancelled");
    const current = await cursor();
    if (reviewed) last = current;
    if (token !== epoch) throw Error("Cancelled");
    // In background mode the mouse belongs to the person. Typing still
    // pauses, since Neon's keys go to the same window.
    // It never decides where a click lands while Neon has the pointer.
    if (background()) {
      if (!aiming) last = current;
    } else if (movedDuringAction(mode, last, current))
      throw tookOver(
        `the mouse moved from ${last.x},${last.y} to ${current.x},${current.y}`,
      );
    if (bar.isFocused() || driver.typing()) throw tookOver();
    return current;
  };
  // After one out-of-date look, the retried step is shown to the person.
  let askNext = false;
  let retryClick;
  let retriedIndex = -1;
  for (let index = 0; index < steps.length; index++) {
    const step = steps[index];
    let approved = false;
    let s = retryClick || step;
    const retargeted = !!retryClick;
    retryClick = null;
    let inputSent = false;
    let claimed = false;
    aiming = false;
    const claim = (item) => {
      if (!modelBatches.has(steps) || claimed) return;
      claimed = attempts.claim(item ? { ...s, target: item.name } : s);
    };
    let home, wheelTarget, wheelOrigin;
    const wheelPoint = (logical) =>
      driver.pointerPosition?.() ?? screen.dipToScreenPoint(logical);
    const wheelMoved = (point) =>
      wheelTarget && (point.x !== wheelTarget.x || point.y !== wheelTarget.y);
    const putBack = async () => {
      if (!home) return;
      const origin = home;
      home = null;
      const point = await cursor();
      // Never pull the cursor back after a takeover, drag, Stop or new turn.
      if (
        token !== epoch ||
        signal.aborted ||
        driver.pressing?.() ||
        driver.typing() ||
        (!background() && (point.x !== last.x || point.y !== last.y))
      )
        return;
      if (wheelTarget && wheelMoved(wheelPoint(point))) return;
      // In background mode the hand may have gone on moving meanwhile.
      const back = {
        x: origin.x + point.x - last.x,
        y: origin.y + point.y - last.y,
      };
      await driver.move(
        wheelOrigin ?? (mac ? back : screen.dipToScreenPoint(back)),
      );
      last = back;
      aiming = false;
    };
    try {
      stepNote(
        doing(step) + (step.target ? " · " + step.target.slice(0, 40) : ""),
      );
      if (resolveStep && !retargeted) {
        await check();
        s = await resolveStep(step, check);
        await check();
        if (!s) continue;
        validate([s]);
      }
      if (
        !localOnly &&
        s.action === "press" &&
        /^(?:primary|ctrl)\+w$/.test(s.text) &&
        browserName(frontApp()?.id)
      )
        s = { action: "close_tab", text: "current", effect: s.effect };
      if (
        !localOnly &&
        s.action === "press" &&
        /^(?:primary|ctrl)\+t$/.test(s.text) &&
        browserName(frontApp()?.id)
      )
        s = { action: "new_tab" };
      const a = s.action;
      if (
        process.platform === "win32" &&
        s.text === "active" &&
        operations.includes(a) &&
        lastLaunch &&
        performance.now() < lastLaunch.until &&
        /(?:^|\s)(?:it|isko|isse|ise|usko|isey|इसे|इसको|उसको|उसे)(?:\s|$)/iu.test(
          memoryInput || request,
        )
      ) {
        if (
          driver.active() !== lastLaunch.handle ||
          !matchesApp(
            lastLaunch.name,
            frontApp("win32", !!storeId(lastLaunch.name)),
          )
        )
          throw Error(
            "The last app is no longer in front. Which window should I use?",
          );
      }
      if (["new_tab", "minimize_all", ...webActions].includes(a)) claim();
      if (a === "layout") {
        await check();
        if (mac && !systemPreferences.isTrustedAccessibilityClient(false))
          throw Error("Allow Accessibility in Settings to arrange apps.");
        status(doing(s));
        const single = !planProgress?.running && s.task.kind === "workspace";
        const total = single ? s.task.slots.length : 0;
        try {
          const outcome = await layouts.run(s.task, {
            check: async () => {
              await check();
              if (driver.pressing?.())
                throw tookOver("a mouse button was pressed");
            },
            find: layoutWindow,
            progress: (i, n, name) => {
              const label = "Window " + i + "/" + n + " · " + name;
              if (single) {
                showPlan({
                  index: i,
                  total: n,
                  completed: i - 1,
                  title: label,
                  running: true,
                });
              }
              stepNote(label);
              status(label);
            },
            group: (name) => layoutWindow(name, process.platform, true),
            open: openProgram,
            area: (n) => layoutArea(screen, n),
          });
          if (single && token === epoch)
            showPlan({
              title: outcome,
              index: total,
              total,
              completed: total,
              outcome: "verified",
            });
          return outcome;
        } catch (error) {
          if (!single || token !== epoch || stoppedByPerson(error)) throw error;
          const count = Number(
            /^Incomplete · (\d+)\//.exec(error.message)?.[1] || 0,
          );
          showPlan({
            index: Math.min(count + 1, total),
            total,
            completed: count,
            title: count
              ? "Windows identified · Layout incomplete"
              : "Layout not confirmed",
            stopped: true,
            outcome: count ? "partial" : "blocked",
          });
          return /^Incomplete/.test(error.message)
            ? error.message
            : "Incomplete · " + error.message;
        }
      }
      if (a === "minimize_all") {
        status(doing(s));
        const ensure = async () => {
          await check();
          if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
        };
        if (mac) {
          if (!systemPreferences.isTrustedAccessibilityClient(false))
            throw Error("Allow Accessibility in Settings to minimize apps.");
          return await require("./mac-layout").minimizeMacWindows(
            desktop(),
            ensure,
          );
        }
        return await minimizeAll({ check: ensure });
      }
      let launched = false;
      if (a === "new_tab") {
        await check();
        tabReader?.prepare();
        const front = browserName(frontApp()?.id);
        if (!front || (s.browser && front !== s.browser)) {
          const supported = (win) =>
            browserName(win.app) ||
            (mac &&
              {
                "google chrome": "chrome",
                "microsoft edge": "edge",
                "brave browser": "brave",
                firefox: "firefox",
                safari: "safari",
              }[win.app]);
          const previous = (await desktop().fresh()).find(
            (win) =>
              supported(win) && (!s.browser || supported(win) === s.browser),
          );
          await check();
          if (previous) {
            if (!(await desktop().focus(previous)))
              throw Error("Bring the browser to the front to open a tab.");
          } else {
            const target = s.browser || (mac ? "safari" : "chrome");
            await openProgram(target === "safari" ? "browser" : target);
            launched = true;
            for (
              let i = 0;
              i < 35 && browserName(frontApp()?.id) !== target;
              i++
            ) {
              await delay(150);
              await check();
            }
            if (browserName(frontApp()?.id) !== target)
              throw Error(
                "I couldn't verify the requested browser. Open it and try again.",
              );
          }
        }
      }
      const tabAction =
        a === "close_tab" || a === "new_tab" || a === "browser_reload";
      // "Close the Chrome tab" while Neon or another app is in front: bring
      // the browser forward first, so the tab closes and never the window.
      if (tabAction && process.platform === "win32") {
        const front = browserName(frontApp()?.id);
        if (!front || (s.browser && s.browser !== front))
          for (const name of s.browser
            ? [s.browser]
            : ["chrome", "edge", "brave", "firefox"]) {
            const win = await desktop().findApp(name);
            if (token !== epoch) throw Error("Cancelled");
            if (win && (await desktop().focus(win))) {
              activity("brought " + name + " to the front for a tab action");
              await delay(300);
              break;
            }
          }
      }
      const tabWindow = tabAction && driver.active?.();
      const browser = tabAction && browserName(frontApp()?.id);
      if (tabAction && (!browser || (s.browser && s.browser !== browser)))
        throw Error("Bring the requested browser window to the front.");
      const inspectNext = () => {
        if (index < steps.length - 1)
          result +=
            " Remaining actions were skipped. Inspect the new screen and continue the requested task.";
      };
      if (token !== epoch) throw Error("Cancelled");
      if (webActions.includes(a)) {
        await check();
        status(doing(s));
        inputSent = true;
        if (a === "play_song") {
          result =
            (await performMedia({ kind: "media", op: "song", query: s.text })) +
            ". Nothing more to click or type for it.";
        } else {
          const { engine, query } = sites.searchFor(s.text);
          await openWebPage(sites.results(engine, query));
          result = `Opened ${sites.label(engine)} results for “${query}”.`;
          rememberAction(result);
        }
        guard.unverified = guard.unverifiedClick = false;
        inspectNext();
        break;
      }
      // A model's click lands on the control it meant, not a few pixels off.
      if (
        !localOnly &&
        !retargeted &&
        a.includes("click") &&
        (s.x != null || s.target)
      ) {
        // A zoom-confirmed label has no native control to snap to. Do not
        // shift it to a neighbouring control with a similar name.
        if (!(resolveStep && s.visualOnly)) s = await guard.aim(s);
        if (token !== epoch) throw Error("Cancelled");
      }
      const pointerInput = a.includes("click") || a === "scroll";
      const scopedWheel =
        a === "scroll" && process.platform === "win32" && !!driver.scrollPoint;
      const wheelWindow = scopedWheel && driver.active();
      let observed;
      if (!["label", "line", "box", "open", "record"].includes(a))
        observed = await check();
      status(doing(s));
      const windowAction = operations.includes(a)
        ? planWindow(
            s.text,
            a,
            process.platform === "win32"
              ? screen.dipToScreenRect(null, primary().workArea)
              : primary().workArea,
          )
        : null;
      // An approval can move the pointer away from the intended click.
      if ((!localOnly || hub) && a.includes("click") && s.x == null) {
        const x = ((last.x - bounds.x) * 1000) / bounds.width,
          y = ((last.y - bounds.y) * 1000) / bounds.height;
        if (!(x >= 0 && y >= 0 && x < 1000 && y < 1000))
          throw Error("Pointer outside the primary display.");
        s = { ...s, x, y };
        // For a local "click here", bind the control at the original
        // pointer instead of guessing where it went after a layout shift.
        if (localOnly && reviewMode() === "never") {
          const frame = await guard.read();
          signal.throwIfAborted();
          await guard.observe(frame);
        }
      }
      // Bind each key step before review. An earlier click may legitimately
      // select a window, but approval must never transfer to another one.
      const keys = a === "type" || a === "press";
      const observedWindow = guard.observation?.window;
      const target = keys
        ? await keyboardTarget(signal, expectedWindow || observedWindow, check)
        : null;
      if (expectedWindow && target !== expectedWindow)
        throw tookOver("another window came to the front");
      if (keys && observedWindow && target !== observedWindow)
        throw new Changed();
      let field =
        keys && process.platform === "win32" ? driver.focusedControl?.() : null;
      const checkKeys = async () => {
        if (
          target &&
          process.platform !== "win32" &&
          (await keyboardTarget(signal)) !== target
        )
          throw new Changed(tr("Paused · The target changed. Ask again."));
        // A focus lookup can itself await a helper. Check takeover again.
        await check();
        if (process.platform === "win32") {
          if (!driver.active())
            await waitForWindow(driver.active, target, check, delay);
          if (driver.active() !== target)
            throw new Changed(tr("Paused · The target changed. Ask again."));
          // Office moves focus as you type: Excel opens its cell editor on
          // the first key. The same Office window, with no takeover (checked
          // above), is still the right place. Anywhere else a focus change
          // stops typing.
          const now = field && driver.focusedControl();
          if (now && now !== field) {
            if (!office.test(String(frontApp()?.id)))
              throw new Changed(tr("Paused · The target changed. Ask again."));
            activity("focus moved inside Office while typing");
            field = now;
          }
        }
      };
      let before =
        localOnly &&
        !(
          hub &&
          [
            "type",
            "press",
            "click",
            "right_click",
            "double_click",
            "record",
            "copy_region",
            "save_screenshot",
            "close_window",
            "close_tab",
          ].includes(a)
        )
          ? {}
          : await guard.before(s, check, {
              retargeted,
              claim,
              // Hands-free, a label read twice from the picture is as good as
              // the AI's own point. Paying and erasing still ask.
              requireReview:
                (reviewMode() !== "never" &&
                  (s.visualOnly === true || !!resolveStep)) ||
                askNext,
              usePointer:
                process.platform === "win32" ||
                (mac &&
                  !!resolveStep &&
                  config.smartMouse !== false &&
                  !!s.target),
            });
      if (token !== epoch) throw Error("Cancelled");
      approved = !!before.reviewed;
      // The guard looked again and found the named control somewhere else.
      if (before.step) s = before.step;
      const hover = !!resolveStep && a === "move" && s.namedHover === true;
      if (hover) before = await guard.bindHover(s);
      if (!a.includes("click")) claim();
      const verify = async () => {
        if (localOnly) return;
        if (token !== epoch) throw Error("Cancelled");
        const feedback = await guard.after(
          s,
          index < steps.length - 1 || !!planProgress?.running,
        );
        if (feedback === inBox) activity("the cursor is in the text box");
        if (feedback) result = [result, feedback].filter(Boolean).join(" ");
      };
      if (tabAction) {
        const ensure = async () => {
          signal.throwIfAborted();
          const point = await check();
          if (
            browserName(frontApp()?.id) !== browser ||
            (tabWindow && driver.active() !== tabWindow)
          )
            throw Error("Browser focus changed. Stopped.");
          if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
          return point;
        };
        if (process.platform === "win32") {
          const title = async () => {
            const win = (await desktop().fresh()).find((w) =>
              browserName(w.app),
            );
            return win ? tabTitle(win) : "";
          };
          const press = (chord) => () => {
            inputSent = true;
            return ownKeys(() => driver.press(chord, signal));
          };
          const url =
            s.destination &&
            require("./browser-voice").destinationURL(s.destination);
          let done;
          if (a === "close_tab" && s.text === "current")
            done = await closeTabByKey({
              check: ensure,
              title,
              press: press("primary+w"),
              gone: () => tabWindow && !driver.isWindow(tabWindow),
            });
          else if (
            // "Close the YouTube tab" with YouTube in front is this tab.
            a === "close_tab" &&
            s.text.startsWith("title:") &&
            (await title())
              .toLowerCase()
              .includes(s.text.slice(6).trim().toLowerCase())
          )
            done = await closeTabByKey({
              check: ensure,
              title,
              press: press("primary+w"),
              gone: () => tabWindow && !driver.isWindow(tabWindow),
            });
          else if (a === "new_tab" && url && browser === "chrome") {
            await ensure();
            inputSent = true;
            await openWebPage(url);
            done = s.destination.query
              ? "Search opened in a new tab"
              : "Site opened in a new tab";
          } else if (a === "new_tab" && !s.destination)
            // A browser that just started shows an empty tab already.
            done =
              launched && blankTab.test(await title())
                ? "New tab opened"
                : await openTabByKey({
                    check: ensure,
                    title,
                    press: press("primary+t"),
                  });
          if (done) {
            result = done;
            rememberAction(result);
            inspectNext();
            break;
          }
        }
        const access = mac ? platformAccess() : null;
        const tabHome = last;
        try {
          // The floating bar can cover + or a tab's close control before
          // the first hit test, long before move() gets a point to check.
          if (visibility.park()) await delay(40);
          const context = {
            reader: tabReader || {
              read: (probe, header) =>
                access.run("tabs", { probe, header, signal }),
            },
            check: ensure,
            // A narrow or covered tab shows no close button.
            press:
              process.platform === "win32"
                ? (chord) => {
                    inputSent = true;
                    return ownKeys(() => driver.press(chord, signal));
                  }
                : undefined,
            windowClosed: () => tabWindow && !driver.isWindow(tabWindow),
            progress: (n, total) => {
              if (n > 1) live?.typingPause?.(1000);
              status("Closing tab " + n + " / " + total);
            },
            move: async ([x, y]) => {
              const end = mac ? { x, y } : screen.screenToDipPoint({ x, y });
              if (visibility.park(end)) await delay(35);
              await moveTabPointer(last, end, ensure, (p) => {
                last = p;
                driver.move(mac ? p : screen.dipToScreenPoint(p));
              });
            },
            click: async ([x, y]) => {
              const at = await ensure();
              if (!mac) {
                alignWindowsPointer(last, at, screen, driver.move, mode);
                driver.move({ x, y });
              }
              inputSent = true;
              driver.click(last, "left", 1);
            },
          };
          if (a === "browser_reload") result = await clickReload(context);
          else if (a === "new_tab") {
            if (s.destination) {
              context.opened = async (view) => {
                let field;
                const bound = async () => {
                  await ensure();
                  if (!mac && (!field || driver.focusedControl() !== field))
                    throw Error(
                      "The address field changed. Navigation stopped.",
                    );
                };
                return navigateTab(view, s.destination, {
                  reader: context.reader,
                  check: ensure,
                  type: (url) =>
                    ownKeys(async () => {
                      if (!mac) field = driver.focusedControl();
                      for (let i = 0; i < url.length; i += 16) {
                        await bound();
                        driver.type(url.slice(i, i + 16));
                      }
                    }),
                  enter: () =>
                    ownKeys(async () => {
                      await bound();
                      driver.press("enter");
                    }),
                });
              };
            }
            if (launched) {
              await delay(220);
              await ensure();
              const first = await context.reader.read();
              await ensure();
              if (
                first?.tabs?.length === 1 &&
                first.tabs[0].selected &&
                /^(?:new tab|नया टैब|start page|about:blank)$/iu.test(
                  first.tabs[0].name,
                )
              )
                return context.opened
                  ? await context.opened(first)
                  : "New tab opened";
            }
            result = await openTab(context).catch(async (error) => {
              const url =
                process.platform === "win32" &&
                !inputSent &&
                /New tab button|browser tabs/.test(error.message) &&
                s.destination &&
                require("./browser-voice").destinationURL(s.destination);
              if (!url) throw error;
              activity("New tab button not found, opening the page in Chrome");
              await openWebPage(url);
              return s.destination.query
                ? "Search opened in a new tab"
                : "Site opened in a new tab";
            });
          } else result = await closeTabs(s, context);
        } finally {
          access?.close();
          if (config.smartMouse !== false && last !== tabHome) {
            home = tabHome;
            await putBack().catch(() => {});
          }
        }
        rememberAction(result);
        inspectNext();
        break;
      }
      if (windowAction) {
        inputSent = true;
        result = await windowAction(
          check,
          process.platform === "win32"
            ? (point) => {
                last = screen.screenToDipPoint(point);
                driver.move(point);
              }
            : undefined,
        );
        rememberAction(`${result} (${s.text})`);
        if (index < steps.length - 1) await verify();
        if (guard.unverified) break;
        continue;
      }
      if (a === "save_screenshot") {
        taskFiles.current = null;
        if (visibility.park()) await delay(80);
        await check();
        const image = await media("crop", { x: 0, y: 0, w: 1000, h: 1000 });
        await check();
        let directory;
        if (s.text === "choose") {
          const picked = await dialog.showOpenDialog({
            title: "Where should Neon save the screenshot?",
            properties: ["openDirectory", "createDirectory"],
          });
          if (picked.canceled || !picked.filePaths[0])
            throw Error("Save cancelled.");
          directory = picked.filePaths[0];
          await check(true);
        }
        const file = await taskFiles.save(image, s.text, signal, directory);
        result =
          "Screenshot saved in " +
          (directory ? "chosen folder" : s.text || "Pictures/Neon") +
          ": " +
          file;
        stepNote(result);
        if (directory) {
          inspectNext();
          break;
        }
        continue;
      }
      if (a === "select_file") {
        const file = await taskFiles.select(
          s.text,
          async () => {
            const picked = await dialog.showOpenDialog({
              title: "Choose a file for Neon",
              properties: ["openFile"],
            });
            return picked.canceled ? null : picked.filePaths[0];
          },
          signal,
        );
        result = "File selected: " + file;
        stepNote(result);
        inspectNext();
        break;
      }
      if (a === "gmail_compose") {
        await check();
        inputSent = true;
        const mail = gmailDraft(s);
        await openWebPage(mail.url);
        result = mail.note;
        await delay(850);
        await verify();
        inspectNext();
        break;
      }
      if (a === "attach_file") {
        const selected = taskFiles.current;
        const file = await taskFiles.verified(selected);
        if (process.platform !== "win32")
          throw Error("Choose the selected file in the browser upload dialog.");
        const attach = windowsChooser();
        // Hands-free attaches straight away. Other modes confirm first.
        if (reviewMode() !== "never") {
          const { response } = await dialog.showMessageBox({
            type: "question",
            title: "Neon",
            message: "Attach this file to the current browser page?",
            detail:
              file +
              "\n\nCheck the site and recipient before uploading. A website may receive the file immediately.",
            buttons: ["Cancel", "Attach file"],
            cancelId: 0,
            defaultId: 0,
            noLink: true,
          });
          if (response !== 1) throw Error("Action cancelled");
          await delay(150);
        }
        await check(true);
        await taskFiles.verified(selected);
        inputSent = true;
        await attach(file, signal);
        result =
          "File picker submitted. Verify the file name and wait for upload completion before sending.";
        await verify();
        inspectNext();
        break;
      }
      if (before.pressed) {
        inputSent = true;
        await delay(55);
        await verify();
        if (guard.unverified) break;
        continue;
      }
      if (["label", "box", "line"].includes(a)) {
        mark(s);
        continue;
      }
      if (a === "copy_region") {
        const data = await media("crop", s);
        await check();
        const prefix = "data:image/png;base64,";
        if (!data.startsWith(prefix)) throw Error("Expected a PNG screenshot");
        const image = new Blob(
          [Buffer.from(data.slice(prefix.length), "base64")],
          {
            type: "image/png",
          },
        );
        await clipboard.write([new ClipboardItem({ "image/png": image })]);
        result = localOnly ? tr("Screenshot copied") : "Screenshot copied";
        continue;
      }
      if (a === "record") {
        ui("record", s.seconds);
        const data = await media("record", s.seconds);
        if (token !== epoch) return;
        const file = path.join(
          app.getPath("videos"),
          "Neon-" + Date.now() + ".webm",
        );
        await fs.promises.writeFile(file, Buffer.from(data));
        result = localOnly
          ? tr(mac ? "Saved to Movies" : "Saved to Videos")
          : "Saved " + path.basename(file);
        continue;
      }
      if (a === "open" && !localOnly && !heardApp(s.text)) {
        activity(
          `blocked open ${s.text}: not in what was heard "${lastHeard.text.slice(0, 120)}"`,
        );
        return `Nothing was opened: the user did not name ${s.text}. They said "${lastHeard.text.slice(0, 120)}". Ask what they want instead of guessing.`;
      }
      if (a === "open") {
        // Already open: switch to it instead of opening a second copy. On a
        // Mac, opening an app that runs already does this by itself.
        const open =
          process.platform === "win32" && !folders.includes(s.text)
            ? await desktop().findApp(s.text)
            : null;
        if (token !== epoch) throw Error("Cancelled");
        const switched = open && (await desktop().focus(open));
        if (token !== epoch) throw Error("Cancelled");
        if (open && !switched)
          throw Error(
            "The app is already open but could not be brought to the front.",
          );
        if (switched) {
          rememberLaunch(s.text);
          layouts.opened(s.text);
          memory.opened(s.text);
          rememberAction(`Switched to ${s.text}, which was already open`);
          if (!localOnly)
            result = [
              result,
              `${s.text} was already open, so Neon switched to it instead of opening another.`,
            ]
              .filter(Boolean)
              .join(" ");
          await delay(150);
          // The foreground handle was verified. Further clicks need a
          // fresh image, even when switching to the already-active window.
          if (!localOnly && !resolveStep) {
            inspectNext();
            break;
          }
          await verify();
          if (guard.unverified) break;
          continue;
        }
        const before = frontApp();
        const how = await openProgram(s.text, check);
        if (how === "web" && !localOnly)
          result = [
            result,
            `${appTitle(s.text)} opened as a website in the browser.`,
          ]
            .filter(Boolean)
            .join(" ");
        // Say so when another app came to the front instead of this one.
        const opened = await checkOpened(s.text, {
          front: frontApp,
          before,
          self: ownNames(),
          timeout:
            s.text === "androidstudio"
              ? 18000
              : s.text === "vscode"
                ? 10000
                : isWindowsApp(s.text)
                  ? 6000
                  : 2500,
          signal,
        });
        if (token !== epoch) throw Error("Cancelled");
        if (
          !opened &&
          process.platform === "win32" &&
          isWindowsApp(s.text) &&
          knownWindow(s.text)
        ) {
          return (
            "Could not verify that " +
            s.text +
            " is in front. Is the requested window visible?"
          );
        }
        if (opened?.ok === false) {
          const values = { name: s.text, found: opened.found };
          const note = localOnly
            ? tr("{found} opened instead of {name}", values)
            : "Another application is in front. Inspect the new screen before continuing. Leave unrelated windows alone.";
          result = [result, note].filter(Boolean).join(" ");
        }
        if (opened?.ok) {
          rememberLaunch(s.text);
          layouts.opened(s.text);
          memory.opened(s.text);
        } else if (!opened && planProgress?.running && !how) {
          throw Error("Could not verify the foreground app.");
        }
        rememberAction(
          opened?.ok === false
            ? `Tried to open ${s.text}, but ${opened.found} came to the front`
            : `Opened ${s.text}`,
        );
        if (!localOnly) await delay(s.text === "vscode" ? 500 : 220);
        if (!localOnly && !resolveStep) {
          inspectNext();
          break;
        }
        await verify();
        if (opened?.ok === false) {
          inspectNext();
          break;
        }
        if (guard.unverified) break;
        continue;
      }
      if (a === "focus") {
        const win = await desktop().findWindow(s.text);
        if (token !== epoch) throw Error("Cancelled");
        if (!win)
          throw Error(
            "No unique matching window. Use a more specific window title.",
          );
        if (!(await desktop().focus(win)))
          throw Error(
            "The window did not come to the front. Click it instead.",
          );
        rememberAction(
          `Switched to ${win.name}${win.title && win.title !== win.name ? ": " + win.title : ""}`,
        );
        await delay(150);
        if (!localOnly && !resolveStep) {
          inspectNext();
          break;
        }
        await verify();
        if (guard.unverified) break;
        continue;
      }
      if (a === "wait") {
        await delay(400);
        continue;
      }
      if (mac && !systemPreferences.isTrustedAccessibilityClient(false))
        throw Error("Allow Accessibility in Settings to control apps.");
      // Background mode: a plain click first tries to press the control
      // through Windows itself, leaving the person's mouse where it is.
      // Web pages: a press through Windows doesn't put the cursor in a box
      // (Gmail's Subject, YouTube's search), so browsers get real clicks.
      const quiet =
        a === "click" &&
        s.x != null &&
        background() &&
        !!backgroundClicks?.ready &&
        !browserName(frontApp()?.id) &&
        // A click that puts the cursor in a box for typing next must be a
        // real one: a press through Windows doesn't move keyboard focus.
        !["type", "press"].includes(steps[index + 1]?.action) &&
        !(localOnly && !before.frame);
      const quietPoint = quiet && {
        x:
          bounds.x +
          Math.min(bounds.width - 1, Math.round((s.x * bounds.width) / 1000)),
        y:
          bounds.y +
          Math.min(bounds.height - 1, Math.round((s.y * bounds.height) / 1000)),
      };
      if (s.x != null && (a === "move" || pointerInput) && !quiet) {
        const aimPoint = (s) => ({
          x:
            bounds.x +
            Math.min(bounds.width - 1, Math.round((s.x * bounds.width) / 1000)),
          y:
            bounds.y +
            Math.min(
              bounds.height - 1,
              Math.round((s.y * bounds.height) / 1000),
            ),
        });
        const p = aimPoint(s);
        const start = last;
        aiming = true;
        const windows = process.platform === "win32";
        const smart =
          (windows || mac) &&
          config.smartMouse !== false &&
          a.includes("click") &&
          (p.x !== start.x || p.y !== start.y);
        if ((windows || mac) && driver.pressing?.())
          throw tookOver("a mouse button was pressed");
        if (
          (windows || mac) &&
          (hover ||
            (config.smartMouse !== false &&
              resolveStep &&
              !retargeted &&
              before.target &&
              a.includes("click") &&
              !localOnly))
        ) {
          // Only glide to a verified control. Re-evaluate the same identity
          // after each move, even if a tooltip or layout shift covered it.
          const locked = guard.observation?.window;
          const ensure = async () => {
            signal.throwIfAborted();
            const current = await check();
            if (driver.pressing?.())
              throw tookOver("a mouse button was pressed");
            if (locked && guard.activeWindow() !== locked)
              throw tookOver("another window came to the front");
            return current;
          };
          if (!hover) home = start;
          const updated = await track(guard, before, s, {
            check: ensure,
            point: () => (windows ? screen.dipToScreenPoint(last) : undefined),
            travel: async (step) => {
              const end = aimPoint(step);
              if (visibility.park(end)) await delay(35);
              await glide(last, end, {
                slow: !!config.slow,
                check: ensure,
                move: async (point) => {
                  last = point;
                  await driver.move(
                    mac ? point : screen.dipToScreenPoint(point),
                  );
                },
              });
              const at = await ensure();
              if (windows)
                alignWindowsPointer(last, at, screen, driver.move, mode);
            },
          });
          s = updated.step;
          before = updated.before;
          if (hover) {
            await guard.recheck(
              before,
              s,
              windows ? screen.dipToScreenPoint(last) : undefined,
            );
            const at = await ensure();
            if (at.x !== last.x || at.y !== last.y) throw tookOver();
            if (!planProgress?.running && token === epoch)
              choice.remember(before.target, at);
          }
        } else if (smart) {
          // Animate only the overlay. The physical pointer stays with the user
          // until the verified click and skips intermediate hover targets.
          if (overlay && !overlay.isDestroyed() && !overlay.isVisible()) {
            const path = humanPath(start, p, {
              slow: !!config.slow,
              bounds,
            }).map((point) => ({
              x: point.x - bounds.x,
              y: point.y - bounds.y,
            }));
            const duration = config.slow
              ? 440
              : Math.round(
                  Math.min(
                    230,
                    90 + Math.hypot(p.x - start.x, p.y - start.y) * 0.16,
                  ),
                );
            mark({ action: "pointer", path, duration, name: aimName(s) });
            try {
              await delay(duration);
            } finally {
              if (token === epoch) clearOverlay();
            }
            await delay(25);
          }
          await check();
          if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
          home = start;
          last = p;
          await driver.move(mac ? p : screen.dipToScreenPoint(p));
        } else {
          // On Windows the pointer travels like a hand: curved, eased, timed by
          // distance, with a small corrected overshoot on long moves.
          const frames = config.slow ? 16 : 1;
          const route = windows
            ? humanPath(start, p, { slow: !!config.slow, bounds })
            : Array.from({ length: frames }, (_, i) => ({
                x: Math.round(start.x + ((p.x - start.x) * (i + 1)) / frames),
                y: Math.round(start.y + ((p.y - start.y) * (i + 1)) / frames),
                t: i * 12,
              }));
          const started = performance.now();
          for (const point of route) {
            const wait = started + point.t - performance.now();
            if (wait > 0) await delay(wait);
            await check();
            last = { x: point.x, y: point.y };
            await driver.move(
              mac || compositor ? last : screen.dipToScreenPoint(last),
            );
          }
        }
        if (a.includes("click") && !before.target)
          await delay(smart ? 25 : windows ? settleBeforeClick() : 15);
        if (
          a.includes("click") ||
          (a === "scroll" && process.platform === "win32")
        )
          observed = await check();
      }
      if (scopedWheel && s.x == null) {
        // Windows routes wheel events to the window under the pointer.
        // Keep a user's chosen pane, but never scroll a background app.
        const point = wheelPoint(observed);
        const header = browserName(frontApp()?.id)
          ? Math.round(
              132 * (screen.getDisplayNearestPoint(observed).scaleFactor || 1),
            )
          : 0;
        const target = driver.scrollPoint(wheelWindow, point, header);
        if (!target) throw new Changed("Could not confirm the scroll window.");
        if (target.x !== point.x || target.y !== point.y) {
          if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
          home = observed;
          // Move to a representable logical pixel. On scaled monitors a
          // physical midpoint can otherwise read back one pixel away.
          last = screen.screenToDipPoint(target);
          const aligned = screen.dipToScreenPoint(last);
          if (
            driver.active() !== wheelWindow ||
            driver.pointerWindow(aligned) !== wheelWindow
          )
            throw new Changed("Could not confirm the scroll window.");
          wheelOrigin = point;
          wheelTarget = aligned;
          await driver.move(aligned);
          // Allow Windows to deliver WM_MOUSEMOVE before the wheel tick.
          await delay(45);
          observed = await check();
          // Electron rounds logical points differently across displays.
          // Only adopt that rounding if Win32 confirms the exact pixel.
          if (wheelMoved(wheelPoint(observed))) throw tookOver();
          last = observed;
        }
      }
      if (pointerInput) {
        if (visibility.park(last)) {
          await delay(35);
          observed = await check();
        }
        if (home && driver.pressing?.())
          throw tookOver("a mouse button was pressed");
        // A hand that rests on the mouse nudges it by a pixel or two. That is
        // no takeover: the pointer goes back to the exact place.
        if (process.platform === "win32")
          alignWindowsPointer(last, observed, screen, driver.move, mode);
        else if (home && (observed.x !== last.x || observed.y !== last.y))
          throw tookOver();
      }
      if (quiet) {
        const physical = screen.dipToScreenPoint(quietPoint);
        await guard.recheck(before, s, physical);
        await check();
        if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
        claim(before.target?.control);
        // A press that never answered may still have happened.
        inputSent = true;
        const pressed = await backgroundClicks
          .press(physical, signal)
          .catch((error) => {
            if (signal.aborted) throw error;
            activity("background press failed: " + String(error?.message));
            return false;
          });
        if (token !== epoch) throw Error("Cancelled");
        if (!pressed) {
          // Windows can't press this control. Click it the usual way and
          // hand the pointer straight back.
          inputSent = false;
          home = await cursor();
          last = quietPoint;
          await driver.move(physical);
          alignWindowsPointer(last, await cursor(), screen, driver.move, mode);
          if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
          inputSent = true;
          await driver.click(last, "left", 1);
          await delay(35);
          await putBack();
          if (token !== epoch) throw Error("Cancelled");
        }
        if (overlay && !overlay.isDestroyed()) {
          const alreadyVisible = overlay.isVisible();
          // The real mouse stays put, so show Neon's own pointer gliding to
          // the control it pressed.
          const from = neonPointer || last;
          if (!alreadyVisible && from) {
            const path = humanPath(from, quietPoint, {
              slow: !!config.slow,
              bounds,
            }).map((point) => ({
              x: point.x - bounds.x,
              y: point.y - bounds.y,
            }));
            const duration = config.slow ? 380 : 220;
            mark({ action: "pointer", path, duration, name: aimName(s) });
            await delay(duration);
            if (token !== epoch) throw Error("Cancelled");
          }
          neonPointer = quietPoint;
          const pulse = {
            action: "pulse",
            x: quietPoint.x - bounds.x,
            y: quietPoint.y - bounds.y,
          };
          if (alreadyVisible) overlay.webContents.send("mark", pulse);
          else mark(pulse);
          await delay(340);
          if (token !== epoch) throw Error("Cancelled");
          if (!alreadyVisible) clearOverlay();
          await delay(35);
        }
      } else if (a.includes("click")) {
        if (!localOnly || before.frame) {
          const clickPoint =
            process.platform === "win32"
              ? screen.dipToScreenPoint(last)
              : undefined;
          await guard.recheck(before, s, clickPoint);
          const current = await check();
          if (process.platform === "win32")
            alignWindowsPointer(last, current, screen, driver.move, mode);
          else if (home && (current.x !== last.x || current.y !== last.y))
            throw tookOver();
        }
        if (driver.pressing?.()) throw tookOver("a mouse button was pressed");
        claim(before.target?.control);
        inputSent = true;
        guard.clickedAt =
          process.platform === "win32" ? screen.dipToScreenPoint(last) : null;
        await driver.click(
          last,
          a === "right_click" ? "right" : "left",
          a === "double_click" ? 2 : 1,
        );
        const clicked = last;
        if (home) {
          await delay(35);
          await putBack();
          if (token !== epoch) throw Error("Cancelled");
        }
        aiming = false;
        if (
          (process.platform === "win32" || mac) &&
          overlay &&
          !overlay.isDestroyed()
        ) {
          const alreadyVisible = overlay.isVisible();
          const pulse = {
            action: "pulse",
            x: clicked.x - bounds.x,
            y: clicked.y - bounds.y,
          };
          if (alreadyVisible) overlay.webContents.send("mark", pulse);
          else mark(pulse);
          // Long enough to see the ring, gone before the next screenshot.
          await delay(340);
          if (token !== epoch) throw Error("Cancelled");
          if (!alreadyVisible) clearOverlay();
          await delay(35);
        }
      }
      if (a === "scroll") {
        const wheel =
          process.platform === "win32" && config.slow
            ? wheelPath(s.dy)
            : [{ dy: s.dy }];
        for (const tick of wheel) {
          if (tick.delay) await delay(tick.delay);
          const point = await check();
          const physical = scopedWheel && wheelPoint(point);
          if (
            scopedWheel &&
            (!wheelWindow ||
              driver.active() !== wheelWindow ||
              wheelMoved(physical) ||
              driver.pointerWindow(physical) !== wheelWindow ||
              driver.pressing?.())
          )
            throw new Changed("Could not confirm the scroll window.");
          await driver.scroll(tick.dy);
        }
        if (home) {
          // Keep the pointer over the intended pane until the browser has
          // dispatched the wheel event. Never repeat an unverified scroll.
          await delay(80);
          await putBack();
        }
      }
      if (a === "press") {
        // Copy and paste keys work with what the person copied.
        if (
          /^(?:primary|ctrl|shift)\+(?:shift\+)?(?:[cvx]|insert)$/i.test(s.text)
        )
          await settleClipboard();
        await checkKeys();
        // Otherwise our global stop shortcut intercepts Escape before it
        // reaches the active app (e.g. leaving a text box in Excalidraw).
        const sendEscape =
          s.text.trim().toLowerCase() === "escape" &&
          globalShortcut.isRegistered("Escape");
        if (sendEscape) globalShortcut.unregister("Escape");
        inputSent = true;
        try {
          await ownKeys(() => driver.press(s.text, signal));
        } finally {
          if (sendEscape && token === epoch && (busy || voice)) watchEscape();
        }
        if (
          steps[index + 1]?.action === "type" &&
          /^(?:(?:primary|ctrl)\+l|alt\+d)$/i.test(s.text) &&
          (await addressBarOpen(check)) === false
        )
          throw Error("The address bar did not open. Nothing was typed");
      }
      if (a === "type" && driver.gnome && !(await driver.typable(s.text)))
        // Terminals paste from the selection, other apps from the clipboard.
        await paste(s.text, {
          places: [clipboard, clipboard.selection],
          ClipboardItem,
          signal,
          beforeSend: async () => {
            await delay(60);
            await checkKeys();
          },
          send: async () => {
            inputSent = true;
            await driver.paste();
            await delay(250);
          },
        });
      else if (a === "type" && process.platform === "win32") {
        // Background mode fills an empty text box in one go, without the
        // keyboard, so the person can keep typing elsewhere.
        await checkKeys();
        // Web pages often ignore a value set from outside, so browsers
        // always get real keys.
        const filled =
          background() &&
          backgroundClicks?.ready &&
          !browserName(frontApp()?.id)
            ? await backgroundClicks.fill(s.text, signal)
            : null;
        if (token !== epoch) throw Error("Cancelled");
        // Everywhere else the whole text goes in at once through the
        // clipboard (put back afterwards): no letter can be lost when an app
        // moves focus or shows suggestions mid-word, and Hindi and emoji
        // arrive exactly. The keyboard is the fallback.
        let pasted = false;
        if (!filled && [...s.text].length > 1) {
          let sent = false;
          try {
            await paste(s.text, {
              places: [clipboard],
              ClipboardItem,
              signal,
              hold: 3000,
              beforeSend: async () => {
                await delay(40);
                await checkKeys();
              },
              send: async () => {
                sent = inputSent = true;
                await ownKeys(() => driver.press("primary+v", signal));
                await delay(200);
              },
            });
            pasted = true;
          } catch (error) {
            if (sent) pasted = true;
            else if (
              signal.aborted ||
              error instanceof Changed ||
              /^(?:Paused|Cancelled)/.test(String(error?.message))
            )
              throw error;
            activity("paste failed, typing instead: " + String(error?.message));
          }
          if (token !== epoch) throw Error("Cancelled");
        }
        activity(
          `type ${[...s.text].length} characters ${filled ? "filled in the background" : pasted ? "pasted" : "with the keyboard"} window=${String(target)} field=${String(field)}`,
        );
        inputSent = true;
        if (!filled && !pasted)
          await ownKeys(() =>
            typeWindowsText(
              s.text,
              driver,
              checkKeys,
              (ms) => {
                if (!localOnly && token === epoch) live?.typingPause?.(ms);
                return delay(ms);
              },
              target,
            ),
          );
      } else if (a === "type") {
        for (const chunk of linux && !driver.gnome
          ? [s.text]
          : s.text.match(/.{1,60}/gsu)) {
          await checkKeys();
          inputSent = true;
          await ownKeys(() => driver.type(chunk, signal));
          await delay(12);
        }
      }
      if (a === "type") guard.wrote(s.text);
      if (!localOnly) learning.step(s, before?.target?.control?.name);
      activity(
        "step " +
          (describeStep(s, before?.target?.control?.name) || a) +
          (localOnly ? " (instant)" : ""),
      );
      // The click pulse already waited for a paint. For a named control,
      // after() also polls for the requested state. Avoid a second fixed
      // wait before starting those checks.
      if (
        !localOnly &&
        !(resolveStep && inputSent && before.target && a.includes("click"))
      )
        await delay(config.slow ? 250 : 55);
      await verify();
      changedStreak = 0;
      askNext = false;
      if (guard.unverified) break;
    } catch (error) {
      if (claimed && token === epoch && !signal.aborted) {
        // Nothing was sent, so the step may run again. A send or a payment
        // that may have gone through stops all further input.
        if (!inputSent) attempts.release();
        else if (attempts.grave || strict()) attempts.unknown = true;
      }
      if (home && !stoppedByPerson(error)) await putBack().catch(() => {});
      if (
        inputSent &&
        s.action.includes("click") &&
        !localOnly &&
        (!resolveStep || planProgress?.running) &&
        !stoppedByPerson(error) &&
        token === epoch &&
        !signal.aborted
      ) {
        // A failed visual verification cannot tell us whether the native
        // click succeeded. Block this attempt from being replayed.
        guard.uncertainClick();
        return "The click may have been sent but its result could not be confirmed. Do not repeat it. Inspect the new screenshot before continuing.";
      }
      if (s?.action === "close_tab") {
        if (localOnly || stoppedByPerson(error) || reviewMode() !== "never")
          throw error;
        return (
          "The close_tab step did not work: " +
          error.message +
          " Look at the new screenshot only. Stop here and do not retry or dismiss dialogs."
        );
      }
      if (
        error?.changed &&
        !approved &&
        !error.reviewed &&
        !inputSent &&
        reviewMode() === "never" &&
        token === epoch &&
        !signal.aborted &&
        s?.action.includes("click") &&
        retriedIndex !== index
      ) {
        retriedIndex = index;
        stepNote("Finding the control again");
        retryClick = await guard.refind(s, check);
        if (retryClick) {
          index--;
          continue;
        }
      }
      // A saved sequence has no model to read recovery instructions.
      // It must not report completion if this step could not be verified.
      if (resolveStep && reviewMode() === "never") {
        if (error?.changed)
          throw Error("Could not verify the workflow target.");
        throw error;
      }
      if (localOnly && error?.changed && reviewMode() === "never")
        return movedTargetNote;
      const next = await recoverChange(error, step, {
        localOnly,
        token,
        asked: askNext,
        approved: approved || error?.reviewed === true,
        remaining: index < steps.length - 1,
      });
      if (next === "ask") {
        askNext = true;
        index--;
        continue;
      }
      if (typeof next !== "string") throw error;
      result = [result, next].filter(Boolean).join(" ");
      break;
    }
  }
  return result;
}
// The person pressed Stop or Esc, cancelled a picker, or moved the mouse or
// typed. That always ends the task, even hands-free.
function stoppedByPerson(error) {
  return (
    error?.name === "AbortError" ||
    /^(?:Cancelled|Action cancelled|Save cancelled|File selection cancelled|Paused · You took control)/.test(
      String(error?.message ?? ""),
    )
  );
}
const fixItYourself =
  " Look at the new screenshot. Check the target, wait for loading if needed and fix it another way using a visible control. Do not ask the user to approve a routine retry. If the target is ambiguous or progress is still blocked, ask one specific question. Never repeat an action whose outcome is uncertain.";
// The person checks every action, or every click, before it happens.
const strict = () => ["all", "clicks"].includes(reviewMode());
// The same failure again and again helps nobody. After three in a row the AI
// is told to stop and say what is in the way. After five, Neon says it.
let failing = { why: "", times: 0 };
function keepsFailing(output) {
  const why =
    /^(?:That request|The \w+ step) did not work: (.{1,160}?)\.(?: |$)/
      .exec(output || "")?.[1]
      ?.replace(/\d+/g, "#");
  failing = why
    ? { why, times: failing.why === why ? failing.times + 1 : 1 }
    : { why: "", times: 0 };
  if (failing.times < 3) return output;
  activity(`the same failure ${failing.times} times: ${why}`);
  if (failing.times >= 5) {
    const message = "I got stuck: " + why + ". Tell me another way to do it.";
    // After this result is back with the AI, end the turn.
    const token = epoch;
    setImmediate(() => {
      if (token !== epoch) return;
      live?.interrupt?.();
      finish(message, "note");
    });
  }
  return (
    output.replace(fixItYourself, "") +
    ` The same thing failed ${failing.times} times in a row. Stop: do not call desktop again for this. Tell the user in one short sentence what is in the way and ask what to do.`
  );
}
// Hands-free: a step that failed goes back to the model with the reason, so
// it can correct itself instead of the person getting a pause to click.
function failedStep(step, error) {
  const why = String(error?.message || "Unknown error")
    .replace(/^Paused · /, "")
    .slice(0, 200);
  return (
    "The " + step.action + " step did not work: " + why + "." + fixItYourself
  );
}
// The screen moved on between the model's look and the input. Nothing was
// sent, so don't stop the person with a pause. Tell the model what happened;
// it gets a fresh screenshot with the result and looks again. If that keeps
// happening, show the person the current screen and ask once.
let changedStreak = 0;
async function recoverChange(
  error,
  step,
  { localOnly, token, asked, approved, remaining },
) {
  if (localOnly || token !== epoch || guard.signal.aborted) return null;
  const handsFree = reviewMode() === "never";
  const skipped = remaining ? " Remaining actions were skipped." : "";
  // Hands-free, or asked only about what matters: nothing was sent, so the
  // model looks again and tries another way. Nobody is asked to click anything.
  if (
    (handsFree || reviewMode() === "matters") &&
    typeof error?.recover === "string"
  ) {
    stepNote("Looking at the screen again");
    return error.recover + skipped;
  }
  if (!error?.changed) {
    if (!handsFree || stoppedByPerson(error)) return null;
    activity(
      "error in " + step?.action + ": " + String(error?.message || error),
    );
    stepNote("Something went wrong · fixing it");
    return failedStep(step, error) + skipped;
  }
  // Someone who reviews every action, or who approved this one, hears about
  // a change. The retried step shown after an out-of-date look is the
  // exception: it reports back instead of stopping a second time.
  if (reviewMode() === "all" || (approved && !asked)) return null;
  changedStreak++;
  const click = step.action.includes("click") && step.x != null;
  if (!handsFree && click && !asked && changedStreak >= 2) {
    const frame = await media("frame").catch(() => null);
    if (frame && token === epoch && !guard.signal.aborted) {
      await guard.observe(frame);
      stepNote("Screen changed · asking with a fresh picture");
      return "ask";
    }
  }
  activity(
    "changed during " + step?.action + ": " + String(error?.message || ""),
  );
  stepNote("Screen changed · looking again");
  const what =
    step.action === "type"
      ? "The active window changed while typing, so typing stopped. Some of the text may already be there."
      : step.action === "press"
        ? "The active window changed, so the key was not sent."
        : missedClick;
  return (
    what +
    (click
      ? " Locate the intended control again in the new screenshot. Use its current label and center. Never guess or reuse stale coordinates. Continue the task only once it is clearly identified."
      : " Look at the new screenshot and continue only if it is still needed.") +
    skipped
  );
}
const guideRefusal =
  "Nothing was clicked or typed: Guide mode is on. Point at the control with box and label steps instead, and explain in one short sentence what the user should do next.";
const guideMode =
  "Guide mode. Never click, type, press keys, scroll, open or close anything. Show the user the way instead: draw a box around the control to use, add a short label next to it saying what to do, and use a line to connect steps when helpful. Give one step at a time and wait for the user to do it before showing the next.";
const handsFree =
  "Hands-free mode. Carry out the user's requested steps without routine approval questions or narration. If a step fails, inspect the new screenshot and try a different visible control when safe. Never guess another app, site, file or window. If the goal is ambiguous, a required detail is missing or you remain blocked, ask one short question that will let you continue. Stop at once when the user says stop, presses Esc or takes over the mouse or keyboard.";
// Hinglish is shown in Latin letters, even when speech comes back in Devanagari.
const latin = (text) =>
  languageCode(config.language) === "hi-Latn" ? romanize(text) : text;
// The model ChatGPT picked when nobody chose one.
let chosen = "";
function configured() {
  return Boolean(config.provider || availableKey(config, providerEnv));
}
function connect(voiceSession = false) {
  if (waylandOnly) throw Error(tr(localOnlyMessage));
  if (!configured())
    throw Error(
      tr(
        "Choose a connection in Settings and save before sharing your screen.",
      ),
    );
  clearTimeout(idleTimer);
  // A prewarmed text thread cannot accept audio just because the mic was clicked.
  if (
    live &&
    voiceSession &&
    provider() === "chatgpt" &&
    !config.localVoice &&
    !live.hasAudio
  ) {
    live.close();
    live = null;
  }
  if (live) return live;
  const mode = provider();
  const key = apiKey();
  if (slots[mode] && mode !== "custom" && !key)
    throw Error("Check your " + serviceName(mode) + " API key.");
  const Client = {
    chatgpt: Subscription,
    openai: OpenAI,
    google: Google,
    api: Live,
    gemini: Gemini,
    routerlive: Gemini,
    here: LocalVision,
    ollama: LocalVision,
    studio: LocalVision,
    minicpm: MiniCPM,
    openrouter: config.routerAudio ? OpenRouter : OpenRouterText,
    trustedrouter: TrustedRouter,
    vercel: Vercel,
    deepseek: DeepSeek,
    anthropic: Claude,
    custom: CustomGateway,
  }[mode];
  let settled;
  function prepare() {
    if (process.platform === "win32") refreshApplications();
    tabReader?.prepare();
    if (!reviewing() && visibility.park()) {
      presence?.setToolTip(voice ? listeningTip() : tr("Neon · Working"));
      settled = delay(55);
    }
  }
  return (live = new Client(key, {
    prepare,
    voiceSession,
    catalog: mode === "chatgpt" ? rememberModels : undefined,
    tr: trace,
    provider: mode,
    model: modelSettings(config, providerEnv)[mode],
    ...(mode === "custom" ? { baseUrl: config.customBaseUrl } : {}),
    ...(mode === "here" ? { server: () => onDevice.start() } : {}),
    speed: config.speed,
    selected: (model) => {
      chosen = model;
      refreshSettings();
    },
    audioEnabled: !!config.routerAudio,
    localVoice: mode === "chatgpt" && !!config.localVoice,
    language: languageCode(config.language),
    // What Google's speech recognition should expect to hear.
    languages: spokenLanguages(
      config.language,
      app.getPreferredSystemLanguages?.(),
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    ),
    preferences: [
      languageInstructions(config.language),
      !linux &&
        Client === Gemini &&
        "For short spoken requests to open a new tab, scroll, control a video, hover on a named button, minimize windows, arrange apps or websites, swap sides or undo a layout, call desktop once with a wait step. Neon resolves supported commands locally from the final transcript. A hover only moves the pointer. Never turn it into a click. For multi-step work check one result before acting on the next. Do not announce success before the desktop result. If the result is uncertain, say so and never repeat an uncertain click.",
      config.guide ? guideMode : reviewMode() === "never" && handsFree,
      config.preferences,
    ]
      .filter(Boolean)
      .join("\n"),
    cancel,
    shortcuts,
    desktopRequest: spokenDesktop,
    performDesktop: (task) => {
      logHeard();
      return performDesktop(task);
    },
    prepareTabs: () => tabReader?.prepare(),
    activeTarget:
      process.platform === "win32"
        ? (name) => {
            if (name === "active") return driver.active();
            if (!knownWindow(name)) return undefined;
            return matchesApp(name, frontApp("win32", !!storeId(name)))
              ? driver.active()
              : null;
          }
        : undefined,
    workflow: (text) => {
      request = text;
      memoryInput = text;
      acted = false;
      learning.begin(text, frontName());
      logTask(text);
      if (isWorkflow(text)) return runWorkflow(text, true);
      const task = desktopRequest(text);
      if (task) return performDesktop(task);
    },
    // Window titles and recent actions require their own permission.
    observe: async (frame, share = true) => {
      const names = share && sharesControls(config, provider());
      const includeDesktop =
        frame &&
        share &&
        config.shareDesktop === true &&
        provider() !== "minicpm";
      const [windows, controls] = await Promise.all([
        includeDesktop ? desktop().describe() : "",
        guard.observe(frame, names),
      ]);
      // What Neon learned from earlier, similar tasks, once per request.
      let lesson = "";
      if (share && request && hinted !== request) {
        hinted = request;
        lesson = learning.hint(request, frontName());
        if (lesson) activity("using what Neon learned from similar tasks");
      }
      if (!includeDesktop || !config.shareDesktop)
        return [lesson, controls].filter(Boolean).join("\n");
      return [lesson, journal.describe(), windows, controls, memory.describe()]
        .filter(Boolean)
        .join("\n");
    },
    point: (text) => guard.point(text, config.language),
    partial: (text) => ui("partial", latin(text)),
    // A new voice request. What was heard before belongs to the last one.
    turnStarted: () => {
      lastHeard = { text: "", at: 0 };
      commandLog.turn();
      // "Pause" depends on what is in front. Look while the person talks.
      if (process.platform === "win32") desktop().list({ fresh: true });
      // "Click on Save" needs the reader. Its start takes a while.
      tabReader?.prepare();
    },
    heard: (text) => {
      if (!voice || reviewing()) return;
      lastHeard = { text: String(text || ""), at: Date.now() };
      memoryInput = text;
      const words = latin(text).slice(-160);
      commandLog.heard(latin(text));
      ui("heard", words);
      hub?.notify("heard", words);
    },
    playAudio: (chunk) => {
      if (voice && config.liveReplies !== false && !reviewing())
        ui("voiceAudio", chunk);
    },
    stopAudio: () => ui("silence"),
    liveFeedback: () => voice && config.liveReplies !== false && !reviewing(),
    acknowledge: () => {
      if (voice && config.liveReplies !== false) hub?.acknowledge();
    },
    numbers: (text) => {
      const command = numberCommand(text, numbers.active, config.language);
      if (command !== undefined) return navigate(command);
      numbers.clear();
    },
    act: async (steps, localOnly) => {
      const token = epoch;
      // "Now", "Any on": noise or a piece of a sentence is not a request, and
      // acting on it clicks things nobody asked for.
      if (
        voice &&
        idle(lastHeard.text) &&
        !answering() &&
        !steps.every((s) => s?.action === "wait")
      ) {
        activity(`ignored a scrap: heard "${lastHeard.text.slice(0, 80)}"`);
        return `Nothing was done: only "${lastHeard.text.trim().slice(0, 80)}" was heard, which asks for nothing. Do not call desktop. If this cut into a task you were doing, ask "Should I go on?" in the user's language. Otherwise just say "Yes?" and listen.`;
      }
      try {
        validate(steps);
        modelBatches.add(steps);
        if (attempts.unknown)
          throw Error("Previous action unconfirmed. Do not repeat it.");
        attempts.grave = false;
        for (const step of steps) {
          if (semantic(step.target)) step.goal = true;
        }
        const output = await act(
          steps,
          !!localOnly && !steps.some((s) => needsReview(s)),
        );
        // One click without a visible effect must not end the whole task: the
        // AI looks again and tries another way, and the guard refuses the same
        // input. A send, payment or delete that can't be confirmed does end it.
        if (
          token === epoch &&
          (attempts.grave || strict()) &&
          (guard.unverifiedClick ||
            (guard.unverified &&
              steps.some((s) => s.action === "type" || s.effect === "send")) ||
            /do not (?:retry|repeat)|could not be confirmed/i.test(output))
        )
          attempts.unknown = true;
        return token === epoch ? keepsFailing(output) : output;
      } catch (error) {
        // Hands-free: a request the desktop couldn't carry out (an unknown
        // app, a bad step) goes back to the model to correct, not to a pause.
        if (
          reviewMode() !== "never" ||
          token !== epoch ||
          guard.signal.aborted ||
          stoppedByPerson(error) ||
          /^Paused · Another action/.test(String(error?.message ?? ""))
        )
          throw error;
        activity("error: " + String(error?.message || error));
        stepNote("Something went wrong · fixing it");
        return keepsFailing(
          "That request did not work: " +
            String(error?.message || "Unknown error")
              .replace(/^Paused · /, "")
              .slice(0, 200) +
            "." +
            fixItYourself,
        );
      }
    },
    // After doing something, a few words are enough. An answer stays open.
    done: (message, outcome) => {
      if (message !== "Listening…") lastReply = message;
      if (message.startsWith("Paused · ")) return stop(message);
      return finish(
        latin(tr(message)),
        /^Stopped at |^Incomplete|^No visible|^No action taken|couldn't confirm|could not verify|unconfirmed/i.test(
          message,
        )
          ? "note"
          : outcome ||
              (acted && message.length <= 48 && !/[\n?]/.test(message)
                ? "done"
                : "reply"),
      );
    },
    missed: () => finish(tr("Didn’t catch that. Try again?"), "missed"),
    // The service hung up while nothing was going on. The next request opens
    // a new connection, so there is nothing to tell.
    asleep: () => (live = null),
    note: (text) => activity(redact(text)),
    preview: () => visibility?.restore(),
    error: stop,
    status: (text) => {
      busy = true;
      ui("busy", true);
      watchEscape();
      progress(latin(text));
    },
    frame: async (background = false) => {
      const token = epoch;
      // Keep the sharing indicator and Stop button visible between commands.
      if (background !== true) prepare();
      await settled;
      if (token !== epoch || reviewing()) return "";
      const count = reviewCount();
      const frame =
        (background !== true && guard.takeFrame()) || (await media("frame"));
      return token === epoch && count === reviewCount() && !reviewing()
        ? frame
        : "";
    },
    arm,
  }));
}
ipcMain.handle("settings", (event) => {
  if (!ours(event)) throw Error("Unknown window.");
  return settings();
});
const links = {
  openai: "https://platform.openai.com/api-keys",
  google: "https://aistudio.google.com/apikey",
  openrouter: "https://openrouter.ai/settings/keys",
  vercel:
    "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys",
  deepseek: "https://platform.deepseek.com/api_keys",
  anthropic: "https://platform.claude.com/settings/keys",
  trustedrouter: "https://trustedrouter.com/console/api-keys",
  voiceGuide:
    "https://github.com/" +
    /github\.com\/([^/]+\/[^/.]+)/.exec(
      require("../package.json").repository.url,
    )[1] +
    "#readme",
};
handle("getKey", (id) => {
  if (Object.hasOwn(links, id)) return shell.openExternal(links[id]);
});
ipcMain.on("resize", (event, width, height) => {
  if (
    !bar ||
    bar.isDestroyed() ||
    event.sender !== bar.webContents ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  )
    return;
  position({ width, height });
});
// The bar follows the pointer that holds its mark.
ipcMain.on("drag", (event, x, y) => {
  if (
    !bar ||
    bar.isDestroyed() ||
    event.sender !== bar.webContents ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  )
    return;
  const { width, height } = layout.last || bar.getBounds();
  bar.setBounds(
    layout.fit(screen, { x: Math.round(x), y: Math.round(y), width, height }),
  );
});
const inputIssues = {
  "mic-denied":
    "Allow microphone access for desktop apps in system privacy settings.",
  "mic-missing": "Reconnect your microphone or choose another input in Voice.",
  "mic-busy": "Close other apps using the microphone or choose another input.",
  "mic-timeout":
    "Microphone access timed out. Check the device and privacy settings.",
  "mic-unavailable": "Check your audio input and try the microphone test.",
  microphone:
    "The microphone stopped sending audio. Check your input and try again.",
};
ipcMain.on("stop", (event, reason) => {
  if (setup?.trial) return setup.failedTrial();
  if (
    event.sender === bar?.webContents &&
    typeof reason === "string" &&
    Object.hasOwn(inputIssues, reason)
  ) {
    stop();
    end("notice", {
      title: "Microphone unavailable",
      text: inputIssues[reason],
      left: { label: tr("Try again"), act: "listen" },
      right: { label: "Check input", act: "micInput" },
    });
    hub?.notify("error", inputIssues[reason]);
    return;
  }
  stop();
});
ipcMain.on("quit", (event) => {
  if (event.sender === bar?.webContents) app.quit();
});
ipcMain.on("hide", (event) => {
  if (!ours(event)) return;
  stop();
  if (!bar.isDestroyed()) bar.hide();
});
// Only the bar's microphone speaks to the AI.
const { loudness } = require("./wave");
let lastMeter = 0;
ipcMain.on("audio", (event, bytes) => {
  if (!bar || bar.isDestroyed() || event.sender !== bar.webContents) return;
  if (setup?.trial) return setup.audio(bytes);
  if (!voice || bytes?.byteLength !== (live?.rate || 24000) / 25) return;
  if (awaitingMic) {
    awaitingMic = false;
    hub?.notify(
      "voice",
      live?.sessionModel
        ? "Listening with " + live.sessionModel
        : "Listening session started",
    );
    haptic();
  }
  if (muted) {
    // A second of silence lets the AI end a turn cut off mid-word. After
    // that nothing is sent until Neon is unmuted.
    if (!reviewing() && performance.now() - muted < 1000)
      live?.audio(new Uint8Array(bytes?.byteLength || 0));
    return;
  }
  const volume = loudness(bytes);
  if (volume > 0.4) commandLog.sound();
  // Only send a meter reading to the visible dashboard, never the samples.
  if (hub && performance.now() - lastMeter >= 80) {
    lastMeter = performance.now();
    if (
      !hub.window.isDestroyed() &&
      hub.window.isVisible() &&
      !hub.window.isMinimized()
    )
      hub.window.webContents.send("neon:level", volume);
  }
  // While a question is open, nothing said reaches the AI.
  if (reviewing()) answer?.audio(bytes);
  else {
    live?.audio(bytes);
    island?.level(bytes);
  }
});
ipcMain.handle("voice", async (event, automatic = false) => {
  if (event.sender !== bar?.webContents) return;
  // Trying the voice in setup uses the same microphone, and nothing else.
  if (setup?.trial) {
    if (mac) {
      const { trial } = setup;
      const allowed = await requestMicrophone(systemPreferences, null).then(
        () => true,
        () => false,
      );
      if (setup.trial !== trial) return;
      if (!allowed) return setup.failedTrial("microphone");
    }
    return { capture: false, rate: 16000, micDevice: config.micDevice };
  }
  const requested = epoch;
  try {
    return await startListening(requested, automatic === true);
  } catch (error) {
    if (requested === epoch) stop(error.message);
  }
});
async function startListening(requested, automatic) {
  dropChain();
  if (waylandOnly) throw Error(localOnlyMessage);
  if (config.voice === false) return;
  if (!configured()) {
    setup.open("ai");
    return;
  }
  if (!hearsDirectly() && !whisperLanguage(config.language))
    throw Error(
      "Neon can’t turn this language into text on this computer yet. Type instead, or choose another language.",
    );
  if (mac)
    await requestMicrophone(systemPreferences, null).catch((error) => {
      // Opening at login shouldn't greet anyone with a problem.
      if (automatic) return Promise.reject(Error("Cancelled"));
      throw error;
    });
  if (requested !== epoch) return;
  request = "";
  // Compile the read-only helper while voice is connecting. No tab or
  // window is inspected until the user actually requests a tab action.
  tabReader?.prepare();
  const client = connect(true);
  if (requested !== epoch) return;
  if (!client.speech?.recognize) numbers.clear();
  if (client.voiceReady) {
    watchEscape();
    busy = true;
    ui("busy", true);
    status(
      hearsDirectly()
        ? tr("Connecting to {service}", { service: serviceName(provider()) })
        : tr("Starting voice…"),
    );
    try {
      await client.voiceReady();
    } catch (error) {
      if (requested !== epoch) return;
      if (!(error instanceof WhisperUnavailable)) throw error;
      stop();
      end("notice", {
        title: tr("Voice couldn’t start"),
        text: tr(error.text, { url: endpoint("whisper") }),
        left: { label: tr("Type instead"), act: "dismiss" },
        right: { label: tr("Try again"), act: "listen" },
      });
      return;
    }
    busy = false;
  }
  if (requested !== epoch) return;
  const target = previous;
  try {
    await release();
  } catch (e) {
    // Stop closes the GNOME session that release() was waiting for.
    if (requested === epoch) throw e;
  }
  if (requested !== epoch) return;
  // Windows can leave the bar focused after blur and SetForegroundWindow.
  // Yield once before listening; a later refocus must still interrupt the turn.
  if (
    process.platform === "win32" &&
    !bar.isDestroyed() &&
    bar.isVisible() &&
    bar.isFocused()
  ) {
    bar.hide();
    if (requested !== epoch || bar.isDestroyed()) return;
    bar.showInactive();
    const current = await waitForWindow(
      driver.active,
      target,
      () => {
        if (requested !== epoch || bar.isDestroyed()) throw Error("Cancelled");
      },
      delay,
    );
    if (requested !== epoch || bar.isDestroyed()) return;
    if (!target || bar.isFocused() || current !== target) {
      stop("Paused · Click the window you want to use, then try again.");
      return;
    }
  }
  voice = true;
  muted = 0;
  // Started from the bar on a Mac with a notch: the island takes over now
  // the bar has handed the keyboard back.
  if (islandReady()) stepAside();
  awaitingMic = true;
  metrics.send("voice_started", provider());
  ui("busy", false);
  presence?.setToolTip(listeningTip());
  watchEscape();
  return {
    capture: !compositor,
    rate: client.rate || 24000,
    micDevice: config.micDevice,
  };
}
// Prepare the local CLI during typing. No microphone, frames or prompt are sent.
ipcMain.on("warm", (event) => {
  if (
    !ours(event) ||
    waylandOnly ||
    !configured() ||
    provider() !== "chatgpt" ||
    live ||
    busy ||
    voice
  )
    return;
  try {
    const candidate = connect();
    const report = candidate.error;
    candidate.error = (message) => {
      if (busy || voice) report(message);
      else if (live === candidate) {
        live = null;
      }
    };
    idleTimer = setTimeout(() => {
      if (live === candidate) {
        candidate.close();
        live = null;
      }
    }, 90000);
  } catch {
    // Reported when they send the request.
  }
});
function runWorkflow(input, voice, failed) {
  shortcuts.reset();
  numbers.clear();
  return workflow(input, {
    directory: app.getPath("userData"),
    voice,
    guard,
    run: (steps, resolveStep) => {
      // The bar can retain focus on Windows when no other window is open.
      // Pure labels use the same validated path as a direct overlay command.
      // Even one non-label step requires takeover checks from the start.
      if (steps.every((step) => step.action === "label")) return act(steps);
      return runBatch(steps, false, resolveStep);
    },
  }).catch((error) => {
    failed?.();
    return error.message;
  });
}
// Only direct bar submissions can run these commands. Never fall through
// to model requests, numbered controls or the normal desktop driver.
async function waylandCommand(event, input) {
  if (!bar?.isFocused() || event.sender !== bar.webContents) return;
  const step = shortcuts.match(input, config.language);
  if (!["scroll", "copy_region", "open", "label"].includes(step?.action))
    return end("note", tr(localOnlyMessage));
  cancel();
  const token = epoch;
  busy = true;
  ui("busy", true);
  try {
    validate([step]);
    if (step.action === "open" || step.action === "label") {
      bar.hide();
      if (step.action === "open") await openProgram(step.text);
      else mark(step);
    } else {
      if (previous?.error) throw previous.error;
      if (!previous) throw Error("Focus a window before opening Neon.");
      await wayland.send(step, previous, guard.signal, () => {
        if (!bar.isFocused() || !previous)
          throw Error("Paused · The target changed. Ask again.");
        bar.hide();
      });
    }
    if (token !== epoch) return;
    shortcuts.completed(step);
    finish(tr(step.action === "copy_region" ? "Screenshot copied" : "Done"));
  } catch (e) {
    if (token === epoch) stop(e.message);
  }
}
async function waitInputRelease(token) {
  const origin = screen.getCursorScreenPoint();
  const window = driver.active?.();
  await driver.waitForEnterRelease({
    signal: guard.signal,
    interrupted: () =>
      token !== epoch ||
      bar?.isDestroyed() ||
      bar?.isFocused() ||
      !window ||
      driver.active?.() !== window ||
      movedDuringAction(
        config.pointerMode,
        origin,
        screen.getCursorScreenPoint(),
      ),
  });
}
ipcMain.on("command", (event, input) => {
  if (event.sender !== bar?.webContents || typeof input !== "string") return;
  if (!input.trim()) return;
  if (waylandOnly) return waylandCommand(event, input);
  request = input;
  settleAfterBarClick();
  return submitBar(input).catch((err) => {
    console.error("Command failed", err?.name);
    stop("Command failed. Try again.");
  });
});
async function submitBar(input) {
  if (hub && (await hub.web(input))) return;
  return run(input);
}
// Buttons in the bar only name a step. They never carry a request or approve.
let confirmUpdate;
ipcMain.on("next", (event, act) => {
  if (event.sender !== bar?.webContents || typeof act !== "string") return;
  const answer = confirmUpdate;
  confirmUpdate = null;
  answer?.(act === "update");
  if (waylandOnly) return;
  if (act === "daily:later") return void (updates.later = true);
  if (act === "daily:on" || act === "daily:off") {
    // An old message must not undo a choice made in Settings since.
    if (typeof config.automaticUpdates !== "boolean")
      change("automaticUpdates", act === "daily:on");
    return;
  }
  if (act.startsWith("setup:")) return setup.open(act.slice(6));
  if (act === "micInput" && hub) {
    stop();
    hub.show();
    hub.notify("micInput");
    return;
  }
  if (act === "listen") return ui("listen");
  if (act !== "retry" && act !== "carry") return;
  // The microphone may still be streaming after a manual pause. Relinquish
  // focus from the Carry on button and listen for a fresh voice instruction.
  if (!request && voice) {
    if (busy || reviewing()) return;
    const token = epoch;
    return release()
      .then(() => {
        if (token !== epoch || !voice || busy) return;
        if (bar.isFocused()) {
          bar.hide();
          bar.showInactive();
        }
        ui("listening");
        ui("partial", "Listening — repeat your request");
      })
      .catch((e) => {
        if (token === epoch) stop(e.message);
      });
  }
  if (!request) return ui("listen");
  const local =
    shortcuts.match(request, config.language) || isWorkflow(request);
  settleAfterBarClick();
  run(
    act === "retry" || local
      ? request
      : "Carry on with this request. Part of it may already be done, so look at the screen first: " +
          request,
  );
});
// Windows: a Chrome window already showing the site gets the new address in
// that tab, or just comes to the front ("focused") when only the site was asked
// for. False means open a new tab as usual. `inTurn`: part of the running
// request, not one of its own.
// Browsers offer a shortcut to the page first. One that is still loading
// passes Ctrl+L on late, and an address typed before that is lost in the page.
// False when the address bar stays away, null when nobody can tell.
async function addressBarOpen(check) {
  const browser = process.platform === "win32" && browserName(frontApp()?.id);
  if (!browser || browser === "firefox") return null;
  // The reader itself can need seconds to start. Don't add them here.
  if (tabReader.ready?.() === false) {
    tabReader.prepare();
    return null;
  }
  const started = performance.now();
  let open = null;
  for (let i = 0; i < 30 && performance.now() - started < 4000; i++) {
    if (i) await delay(100);
    const view = await tabReader.read("address");
    await check();
    if (view) open = !!view.address;
    if (open) break;
  }
  const ms = Math.round(performance.now() - started);
  if (!open || ms > 400) activity(`address bar open=${open} after ${ms} ms`);
  return open;
}
async function reusePage(url, inTurn = false) {
  if (
    process.platform !== "win32" ||
    reviewing() ||
    (!inTurn && (busy || voice))
  )
    return false;
  const { pathname, search } = new URL(url);
  // Google Maps doesn't belong in the tab of a Google search.
  if (!/^\/(?:results|search|watch)?$/.test(pathname)) return false;
  const token = epoch;
  const win = await desktop().findSite(url);
  if (token !== epoch) throw Error("Cancelled");
  if (!win) return false;
  const handle = () => {
    const active = driver.active();
    return active ? String(require("koffi").address(active)) : "";
  };
  // "Open YouTube" with a video in front means the start page. That gets its
  // own tab, so what plays now goes on.
  const start = pathname === "/" && !search;
  if (start && / [-–—] /.test(tabTitle(win)) && handle() === win.id)
    return false;
  const focused = await desktop().focus(win);
  if (token !== epoch) throw Error("Cancelled");
  if (!focused) throw Error("The browser window did not come to the front.");
  const target = driver.active();
  if (handle() !== win.id) throw Error("Window changed");
  rememberAction("Switched to " + new URL(url).hostname);
  // Only the site was asked for: what plays there now stays.
  if (start) return "focused";
  // The address bar can't be reached while a video fills the screen.
  const full = driver.activeHeight?.() >= primary().bounds.height;
  const steps = [
    ...(full ? [{ action: "press", text: "escape", effect: "none" }] : []),
    { action: "press", text: "primary+l", effect: "none" },
    { action: "type", text: url, effect: "none" },
    { action: "press", text: "enter", effect: "none" },
  ];
  // The last look was at another window. These keys go to this one.
  if (inTurn) await guard.observe(null);
  // Once input has started, cancellation must never open another tab.
  const result = await (executing === epoch
    ? execute(steps, true, undefined, target)
    : act(steps, true, target));
  if (token !== epoch) throw Error("Cancelled");
  if (result) throw Error(result);
  return "navigated";
}
function dropChain() {
  clearTimeout(chainTimer);
  chainTimer = null;
  chain = [];
  chainId++;
}
function scheduleNext(after, ms) {
  const id = chainId;
  const next = chain.shift();
  chainTimer = setTimeout(async () => {
    chainTimer = null;
    if (id !== chainId || busy || voice) return;
    try {
      await continueChain(next, after, id);
    } catch {
      if (id === chainId) stop("Could not continue this command.");
    } finally {
      if (!chainTimer && !numbers.active && !busy && !voice)
        globalShortcut.unregister("Escape");
    }
  }, ms);
}
// A site goes straight to Chrome. Anything else runs as a command that knows
// what was just done.
async function continueChain(text, after, id) {
  // "Open WhatsApp and search Savi": inside WhatsApp, not on the site that was
  // searched a minute ago.
  const app = local(after, config.language);
  const inside =
    app?.action === "open" && !browserName(frontApp()?.id) ? app.text : "";
  const handled = hub && (await hub.web(text, true, !!inside));
  if (id !== chainId || busy || voice) return;
  if (handled) {
    if (handled !== "opened") return dropChain();
    if (chain.length) scheduleNext(text, 1500);
    return;
  }
  return run(text, after);
}
function queueFollowUp(input) {
  const later = neon.followUp.exec(input.trim());
  if (
    !later ||
    (!busy && !chainTimer) ||
    voice ||
    reviewing() ||
    chain.length >= 20
  )
    return false;
  chain.push(later[1]);
  stepNote(tr("Next: {text}", { text: later[1] }));
  return true;
}
function directOpen(text) {
  if (process.platform !== "win32" || isWorkflow(text)) return false;
  // Keep foreground permission through the first launch of a plan too.
  // Minimizing the dashboard first can activate an unrelated window.
  const task = desktopRequest(text);
  if (task)
    return (
      task.kind === "plan" &&
      task.steps[0]?.kind === "local" &&
      task.steps[0].step?.action === "open"
    );
  return local(splitRequest(text)[0], config.language)?.action === "open";
}
async function run(input, after) {
  if (process.platform === "win32") refreshApplications();
  if (
    !isWorkflow(input) &&
    declinedAction(correctedLaunch(input, config.language))
  ) {
    dropChain();
    if (!busy) finish("No action taken.", "note");
    return;
  }
  if (after === undefined) {
    if (queueFollowUp(input)) return;
    dropChain();
  }
  // Do the first part now when it is a command of its own, and the rest after.
  let desktopIntent = !isWorkflow(input) && desktopRequest(input);
  if (!desktopIntent && !isWorkflow(input)) {
    input = correctedLaunch(input, config.language);
    const [head, rest] = splitRequest(input);
    const firstTask = rest && desktopRequest(head);
    if (rest && (firstTask || local(head, config.language))) {
      desktopIntent = firstTask;
      input = head;
      chain.unshift(rest);
    }
  }
  lastPart = input;
  if (declinedAction(input)) {
    dropChain();
    finish("No action taken.", "note");
    return;
  }
  acted = false;
  changedStreak = 0;
  const command = numberCommand(
    neon.translateCommand(input),
    numbers.active,
    config.language,
  );
  if (command === undefined) numbers.clear();
  const step =
    command === undefined
      ? shortcuts.match(input, config.language)
      : { action: "numbers", command };
  const target = !step && pointTarget(input, config.language);
  const saved = isWorkflow(input);
  // File operations stay local on GNOME. Replay still requests sharing.
  const localWorkflow = driver.gnome && saved && managesWorkflows(input);
  if (!desktopIntent && !saved && !step && !configured() && !target) {
    ui("draft", input);
    setup.open("ai");
    return;
  }
  if (live) live.interrupt();
  else cancel();
  memoryInput = request = input;
  if (after === undefined) {
    learning.begin(input, frontName());
    logTask(input);
    commandLog.begin(input);
  }
  if (desktopIntent?.kind !== "resume") pendingPlan = null;
  metrics.send(
    "command_started",
    desktopIntent || saved || step || !configured() ? "local" : provider(),
  );
  watchEscape();
  clearTimeout(idleTimer);
  const token = epoch;
  busy = true;
  ui("busy", true);
  try {
    // Only grant a release window to Enter already held at submission.
    // A button submit or a later keypress must use the normal input guard.
    const enterHeld = driver.enterHeld?.();
    // Wayland has no local control map. Don't open GNOME's screen-sharing
    // dialog just to report that a number command has no matching control.
    if (!localWorkflow && (command === undefined || !compositor))
      await release();
    if (token !== epoch) return;
    if (enterHeld) {
      await waitInputRelease(token);
      if (token !== epoch) return;
    }

    if (desktopIntent) {
      await delay(35);
      if (token !== epoch) return;
      const message = await performDesktop(desktopIntent);
      if (token === epoch)
        finish(
          message,
          (["recall", "answer"].includes(desktopIntent.kind) ||
            (desktopIntent.kind === "studio" &&
              desktopIntent.op !== "run" &&
              !desktopIntent.also)) &&
            !message.startsWith("I don't have")
            ? "reply"
            : uncertain(message) || desktopIntent.kind === "clarify"
              ? "note"
              : "done",
        );
    } else if (saved) {
      await delay(35);
      if (token !== epoch) return;
      const { signal } = guard;
      let kind = "done";
      const result = await runWorkflow(input, false, () => (kind = "reply"));
      if (token !== epoch || signal.aborted) return;
      // Taking over pauses a workflow like any other request.
      if (result.startsWith("Paused · ")) stop(result);
      else finish(tr(result), kind);
    } else if (step) {
      if (!["label", "open", "record"].includes(step.action)) await delay(35);
      if (token !== epoch) return;
      const previousLaunch =
        after && process.platform === "win32" && local(after, config.language);
      // A queued "move it left" still refers to the app we just opened,
      // even if another window appears between the two commands.
      const refersToLaunch =
        previousLaunch?.action === "open" &&
        operations.includes(step.action) &&
        step.text === "active";
      const bound =
        refersToLaunch ||
        (previousLaunch?.action === "open" &&
          isWindowsApp(previousLaunch.text) &&
          ["press", "type", "click", "double_click", "right_click"].includes(
            step.action,
          ));
      if (bound) {
        const current = await checkOpened(previousLaunch.text, {
          front: frontApp,
          timeout: 0,
          signal: guard.signal,
        });
        if (!current?.ok)
          return finish(
            "Which window should I use? The requested app is no longer in front.",
            "reply",
          );
        if (refersToLaunch) step.text = previousLaunch.text;
      }
      const result =
        step.action === "numbers"
          ? await navigate(step.command)
          : await act(
              [step],
              true,
              bound && ["type", "press"].includes(step.action)
                ? driver.active()
                : undefined,
            );
      if (token === epoch) {
        if (result !== movedTargetNote) shortcuts.completed(step);
        const done = tr("Done");
        // Advice about the numbers isn't a success. It goes in the bar.
        // So is another app opening in place of the one asked for.
        const note =
          result === movedTargetNote ||
          (step.action === "open" && !!result) ||
          (step.action === "numbers" && result && result !== done);
        finish(result || done, note ? "note" : "done");
      }
    } else {
      if (target) {
        arm();
        status(tr("Looking at your screen"));
      }
      if (await guard.point(input, config.language)) {
        if (token === epoch) finish(tr("Marked"));
        return;
      }
      if (token !== epoch) return;
      if (!configured()) {
        finish(tr("Couldn’t find that on your screen."), "reply");
        return;
      }
      const client = connect();
      const opened = after && local(after, config.language);
      const request = client.ask(
        after
          ? `Already done: "${after}". It is on the screen now.${
              opened?.action === "open"
                ? ` Do the next part inside ${appTitle(opened.text)}, not in another app or on the web. If it is still loading, wait and look again.`
                : ""
            } Next: ${input}`
          : input,
      );
      // Realtime starts its own epoch synchronously inside ask().
      const requestEpoch = epoch;
      await request.catch((e) => {
        if (requestEpoch === epoch) client.fail(e.message);
      });
    }
  } catch (e) {
    if (token === epoch) {
      if (e?.changed && reviewMode() === "never")
        finish(movedTargetNote, "note");
      else stop(e.message);
    }
  }
}
function windowFor(file, options) {
  const win = new BrowserWindow({
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false,
    },
    ...options,
  });
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, file + ".html"));
  return win;
}
function cleanup() {
  studio.close();
  stopSpaceWatch?.();
  dropChain();
  numbers.clear();
  guard.reset();
  epoch++;
  disarm();
  stopActiveWatch?.();
  stopActiveWatch = null;
  clearTimeout(idleTimer);
  clearTimeout(escapeTimer);
  clearTimeout(clearMarks);
  updates.schedule(false);
  driver.close?.();
  closeLabelWorker();
  closeVision();
  live?.close();
  live = null;
  auth?.close();
  auth = null;
  whisper?.close();
  onDevice?.close();
  setup?.close();
}
if (relaunch) {
  app.relaunch({
    // An AppImage unmounts its own executable when it exits.
    execPath: process.env.APPIMAGE || process.execPath,
    args: [...process.argv.slice(1), "--ozone-platform=x11"],
  });
  app.exit();
} else if (
  !app.requestSingleInstanceLock({ waylandOnly }) ||
  process.argv.includes("--stop")
)
  app.quit();
else
  app.whenReady().then(() => {
    if (process.platform === "win32") void loadStoreApps();
    startedAtLogin = login.launchedAtLogin();
    locale = language(app.getPreferredSystemLanguages()[0] || app.getLocale());
    configPath = path.join(app.getPath("userData"), "preferences.json");
    if (driver.gnome) {
      const file = path.join(app.getPath("userData"), "gnome-session");
      driver.portal.token = {
        load: () => {
          try {
            return fs.readFileSync(file, "utf8");
          } catch {
            return null;
          }
        },
        save: (token) => fs.writeFileSync(file, token, { mode: 0o600 }),
      };
      // GNOME has its own stop button. Stop listening too, not just sharing.
      driver.portal.ended = (message) => {
        if (busy || voice) stop(message);
      };
    }
    if (fs.existsSync(configPath)) {
      try {
        const saved = JSON.parse(fs.readFileSync(configPath, "utf8"));
        if (saved && typeof saved === "object")
          config = waylandOnly ? { language: saved.language } : saved;
      } catch {
        console.warn("Could not read preferences. Using defaults.");
      }
    }
    studio.init({
      directory: app.getPath("userData"),
      documents: () => app.getPath("documents"),
      storage: safeStorage,
      sync: () => hub?.notify("sync"),
      notify: (body) => {
        const { Notification } = require("electron");
        if (Notification.isSupported())
          new Notification({ title: "Neon", body }).show();
      },
    });
    memory.init(
      path.join(app.getPath("userData"), "neon-history.enc"),
      safeStorage,
      config.rememberChats === true,
    );
    activity = createActivityLog(
      path.join(app.getPath("userData"), "neon-activity.log"),
    );
    // Electron holds everything behind a message box until someone clicks it.
    // Write the error down instead and keep listening.
    process.on("uncaughtException", (error) => {
      activity("crash " + redact(String(error?.stack || error)).slice(0, 900));
      if (busy) stop(tr("Something went wrong. Try again."));
    });
    learning.init(
      path.join(app.getPath("userData"), "neon-learning.enc"),
      safeStorage,
      config.learning !== false,
    );
    applyCloudSpeech();
    // Compile the password finder now, so the first frame isn't slowed.
    passwords?.warm();
    if (background()) backgroundClicks.warm();
    if (config.skipAds !== false) watchAds();
    try {
      if (!waylandOnly) metrics.start(config.analytics);
    } catch {
      console.warn("Optional usage analytics unavailable.");
    }
    packagedWhisper();
    useConnectorFolder(path.join(app.getPath("userData"), "connector"));
    // Voice works with every model here. Keep the choice of anyone who made one.
    if (whisper) config = { localVoice: true, ...config };
    if (!waylandOnly)
      config = {
        slow: true,
        ...config,
        onboarded: true,
        reviewMode: config.reviewMode || "never",
      };
    session.defaultSession.setDisplayMediaRequestHandler(
      async (req, callback) => {
        if (waylandOnly || req.frame !== bar.webContents.mainFrame)
          return callback({});
        const token = epoch;
        const selected = driver.gnome && driver.portal.bounds;
        if (driver.gnome && !selected) return callback({});
        try {
          const sources = await desktopCapturer.getSources({
            types: ["screen"],
            thumbnailSize: { width: 0, height: 0 },
          });
          if (token !== epoch) return callback({});
          if (driver.gnome) {
            const source =
              selected === driver.portal.bounds &&
              portalSource(sources, screen.getAllDisplays(), selected);
            return callback(source ? { video: source } : {});
          }
          const video =
            sources.find((s) => s.display_id === String(primary().id)) ||
            (sources.length === 1 ? sources[0] : null);
          callback(video ? { video } : {});
        } catch {
          callback({});
        }
      },
    );
    // GNOME forgets skipTaskbar when a window hides, then announces that it
    // “is ready” each time it returns. A toolbar never gets that notification.
    const type = driver.gnome ? { type: "toolbar" } : {};
    overlay = windowFor("overlay", {
      focusable: false,
      ...type,
      ...primary().bounds,
    });
    overlay.setIgnoreMouseEvents(true);
    bar = windowFor("bar", {
      ...compact,
      ...(mac ? { type: "panel" } : type),
    });
    visibility = new Visibility(bar);
    if (waylandOnly)
      bar.on("blur", () => {
        previous = undefined;
      });
    bar.setBounds(layout.place(primary().workArea, null));
    if (process.platform === "win32")
      stopActiveWatch = watchActiveWindow(bar, () => {
        previous = driver.active();
      });
    if (!waylandOnly) {
      onDevice = new OnDevice({
        programs: packagedPrograms("llama"),
        folder: path.join(app.getPath("userData"), "models"),
        changed: (state) => setup?.send("onDevice", state),
      });
      setup = new Setup({
        permissions: permissionState,
        transcribe: (audio, signal) =>
          transcribe(audio, fetch, signal, languageCode(config.language), tr),
        isScroll: (text) =>
          shortcuts.match(text, config.language)?.action === "scroll",
        stopListening: () => {
          ui("reset");
          bar.hide();
        },
        showBar: show,
        remember,
      });
    }
    const toggle = (fromDashboard = false) => {
      if (bar.isDestroyed()) return;
      if (!bar.isVisible() && setup?.pressed()) return;
      if (
        bar.isVisible() &&
        (bar.isFocused() || (hub && !voice && !busy && !reviewing()))
      ) {
        if (voice || busy || reviewing() || numbers.active) stop();
        bar.hide();
      } else if (fromDashboard) {
        visibility.parked = false;
        bar.showInactive();
      } else {
        open();
      }
    };
    hotkey = new Hotkey(globalShortcut, () => {
      // Control+Space always targets the floating panel, including notch Macs.
      if (mac && !bar.isDestroyed() && !bar.isVisible() && !busy && !voice)
        island?.hide();
      toggle();
    });
    if (mac && !waylandOnly) {
      island = new Island({
        active: () => !!(busy || voice || reviewing()),
        reviewing,
        // Hidden only to click under it, the bar is still the one showing.
        barVisible: () =>
          !bar.isDestroyed() && (bar.isVisible() || !!visibility?.parked),
        close: () => {
          stop();
          if (!bar.isDestroyed()) bar.hide();
          island.hide();
        },
        // A click on the island opens Neon itself, not the bar.
        open: () => (hub ? hub.show() : show()),
        tr,
      });
      island.start();
      // The island steps aside while the bar is up.
      bar.on("show", () => island.render());
      bar.on("hide", () => island.render());
    }
    // Two quick taps on Space turn Neon on, and off again. One tap on its
    // own mutes or unmutes it while it listens.
    function updateSpaceWatch() {
      stopSpaceWatch?.();
      stopSpaceWatch = null;
      if (!driver.spaceKey || waylandOnly || !config.spaceShortcuts) return;
      stopSpaceWatch = watchDoubleSpace(
        driver.spaceKey,
        () => {
          if (
            bar.isDestroyed() ||
            performance.now() < ownKeysUntil ||
            reviewing() ||
            hub?.occupied()
          )
            return;
          const action = spaceAction({
            island: islandListens(),
            running: island ? island.running : !!(busy || voice),
            barVisible: bar.isVisible(),
            islandShown: !!island?.shown,
          });
          if (action === "stop") {
            stop();
            bar.hide();
            island?.hide();
            return;
          }
          if (setup?.pressed()) return;
          if (action === "island") return listenOnIsland();
          open();
          if (config.onboarded && isLive(provider())) ui("listen");
        },
        {
          onSingle: () => {
            if (setup?.trial || reviewing() || performance.now() < ownKeysUntil)
              return;
            if (voice) setMuted(!muted);
          },
        },
      );
    }
    updateSpaceWatch();
    // GNOME and the Wayland-only mode set their shortcut in the desktop.
    const shortcutReady =
      !driver.gnome && !waylandOnly
        ? hotkey.start(config.shortcut).then((value) => {
            shortcut = value;
            refreshSettings();
            hub?.notify("sync");
            presence.refresh();
          })
        : Promise.resolve();
    presence = new Presence({
      state: presenceState,
      choose,
      open: () => {
        // In tray-only mode there is no taskbar button to restore Neon.
        if (process.platform === "win32" && config.show === "bar" && hub)
          return hub.show();
        return show();
      },
      tr,
    });
    applyPresence();
    updates.later = true;
    // macOS activates the app on its first launch. That must not reveal a
    // login start; a later Dock click still opens the bar.
    app.on("activate", (_, visible) => {
      if (setup?.active) return visible ? undefined : setup.returnToWindow();
      if (startedAtLogin && !barReady) return;
      // With a notch, the Dock opens Neon itself; the bar waits to be asked.
      if (islandReady() && hub) return hub.show();
      open();
    });
    app.on("second-instance", (_, argv, _cwd, data) => {
      if (argv.includes("--stop")) {
        stop();
        if (!bar.isDestroyed()) bar.hide();
      } else if (argv.includes("--settings") && !waylandOnly)
        choose("settings");
      else if (
        !argv.includes(LOGIN_FLAG) &&
        Boolean(data?.waylandOnly) === waylandOnly
      )
        hub ? hub.show() : open();
    });
    function displayChanged(_event, _display, changedMetrics) {
      if (bar.isDestroyed()) return;
      if (
        displayMoved(changedMetrics) &&
        (busy || reviewing() || numbers.active || numberedEpoch === epoch)
      )
        stop(tr("Display changed. Ask again."));
      position();
    }
    screen.on("display-metrics-changed", displayChanged);
    screen.on("display-removed", displayChanged);
    if (waylandOnly) screen.on("display-added", displayChanged);
    // A login launch waits in the tray; the shortcut and tray menu still work.
    bar.once("ready-to-show", () => {
      barReady = true;
      if (startedAtLogin && waylandOnly) return;
      if (!waylandOnly) {
        // Set by an update just before it restarted Neon.
        const { resume, ...rest } = config;
        const back =
          resume && Date.now() - resume.at < 15 * 60 * 1000 ? resume : null;
        if (resume) write(rest);
        findUnread();
        hub = neon.start({
          hidden: startedAtLogin,
          resumeWake: back?.wake,
          trayOnly: process.platform === "win32" && config.show === "bar",
          toggleBar: () => toggle(true),
          studio: (data) => studio.command(data),
          personal: (text) => !!studio.parse(text),
          taskSetting: async (op, value, win) => {
            if (
              op === "micDevice" &&
              typeof value === "string" &&
              /^[a-zA-Z0-9_+./=-]{0,256}$/.test(value)
            )
              write({ ...config, micDevice: value || undefined });
            if (
              op === "chatAudio" &&
              provider() === "chatgpt" &&
              typeof value === "boolean"
            )
              change("localVoice", !value);
            if (op === "spaceShortcuts" && typeof value === "boolean") {
              write({ ...config, spaceShortcuts: value });
              updateSpaceWatch();
            }
            if (op === "smartMouse" && typeof value === "boolean")
              write({ ...config, smartMouse: value });
            if (
              op === "backgroundMode" &&
              typeof value === "boolean" &&
              backgroundClicks
            ) {
              write({ ...config, backgroundMode: value });
              if (value) backgroundClicks.warm();
              else backgroundClicks.close();
            }
            if (op === "skipAds" && typeof value === "boolean") {
              write({ ...config, skipAds: value });
              if (value) watchAds();
              else stopAds();
            }
            if (op === "learning" && typeof value === "boolean") {
              learning.set(value);
              write({ ...config, learning: value });
            }
            if (op === "forgetLearning") learning.forget();
            if (op === "rememberChats" && typeof value === "boolean") {
              memory.set(value);
              write({ ...config, rememberChats: value });
            }
            if (op === "forgetMemory") {
              lastLaunch = undefined;
              studio.forget();
              memory.set(memory.persist);
              pendingPlan = null;
              journal.clear();
              layouts.recent = [];
            }
            if (op === "shareDesktop" && typeof value === "boolean") {
              journal.clear();
              write({ ...config, shareDesktop: value });
            }
            if (op === "routine" && typeof value === "boolean")
              change("reviewMode", value ? "never" : "all");
            if (op === "groqKey") {
              const key = typeof value === "string" ? value.trim() : "";
              if (!/^gsk_[A-Za-z0-9]{20,200}$/.test(key))
                throw Object.assign(
                  Error("Use a Groq API key beginning with gsk_."),
                  { shown: true },
                );
              if (!safeStorage.isEncryptionAvailable())
                throw Object.assign(
                  Error("Unlock the system key store first."),
                  { shown: true },
                );
              write({
                ...config,
                groqSecret: safeStorage.encryptString(key).toString("base64"),
              });
              applyCloudSpeech();
            }
            if (op === "copyMcp") clipboard.writeText(mcpConfig());
            if (op === "forgetGroq") {
              const { groqSecret, ...rest } = config;
              write(rest);
              applyCloudSpeech();
            }
            if (op === "forgetFile") taskFiles.current = null;
            if (op === "showFile")
              shell.showItemInFolder(
                await taskFiles.verified(taskFiles.current),
              );
            if (op === "chooseFile") {
              taskFiles.current = null;
              const selection = await dialog.showOpenDialog(win, {
                title: "Choose a file for Neon",
                properties: ["openFile"],
              });
              if (!selection.canceled && !busy && !voice)
                await taskFiles.remember(selection.filePaths[0], guard.signal);
            }
          },
          setAnalytics: (enabled) => metrics.toggle(enabled),
          dictating: () => metrics.send("voice_started", "local"),
          liveReplies: (enabled) => {
            write({ ...config, liveReplies: enabled });
            if (!enabled) ui("silence");
          },
          webCommand: (text) => {
            metrics.send("command_started", "local");
            commandLog.begin(text);
            commandLog.step("Opening the page");
          },
          webEnded: (kind, text) => commandLog.end(kind, text),
          stop: () => {
            studio.interrupt();
            stop();
          },
          island: () => !!island?.available,
          barShown: () => !bar.isDestroyed() && bar.isVisible(),
          scan: () => updates.scan(),
          install: (version) => updates.install(version),
          daily: (enabled) => change("automaticUpdates", enabled),
          markRead,
          state: () => ({
            barVisible:
              !bar.isDestroyed() && (bar.isVisible() || !!visibility.parked),
            taskFile:
              taskFiles.current && path.basename(taskFiles.current.file),
            chatAudioModels,
            analyticsEnabled: metrics.enabled,
            analyticsSupported: !linux && require("./analytics").configured,
            update: updates.status || { phase: "idle" },
            version: updates.current,
            daily: config.automaticUpdates !== false,
            news: shipped,
            unread,
            packaged: app.isPackaged,
            configured: configured(),
            provider: configured() ? provider() : "local",
            model:
              voice && live?.sessionModel
                ? live.sessionModel
                : configured()
                  ? modelSettings(config, providerEnv)[provider()] || chosen
                  : "",
            direct: configured() && hearsDirectly() && config.voice !== false,
            chatAudio: !config.localVoice,
            voiceEnabled: config.voice !== false,
            packagedSpeech: !!whisper,
            active: !!(busy || voice || reviewing()),
            voice: !!voice,
            muted: !!muted,
            spaceShortcuts: !!config.spaceShortcuts,
            spaceSupported: !!driver.spaceKey,
            smartMouse: linux ? undefined : config.smartMouse !== false,
            backgroundMode: backgroundClicks
              ? config.backgroundMode === true
              : undefined,
            learning: config.learning !== false,
            skipAds: backgroundClicks ? config.skipAds !== false : undefined,
            learned: learning.count,
            planProgress,
            command: commandLog.snapshot(),
            studio: studio.snapshot(),
            rememberChats: memory.persist,
            canRemember: memory.available(),
            memoryCount: memory.recent().length,
            shareDesktop: !!config.shareDesktop,
            groq: !!config.groqSecret,
            mcp: mcpConfig(),
            startingMic: awaitingMic,
            micDevice: config.micDevice || "",
            liveReplies: config.liveReplies !== false,
            review: reviewMode(),
            shortcut: shortcut ? labels(shortcut).join(" + ") : "",
            macBarShortcut: mac
              ? (hotkey.extra || shortcut) === "Control+Space"
              : undefined,
          }),
          panel: async (page) => {
            if (["key", "server"].includes(page)) {
              bar.hide();
              setup.open(page);
              return;
            }
            await show();
            ui("open", page === "ai" && !configured() ? "switch" : page);
          },
          reusePage,
          dropChain,
          queueFollowUp,
          directOpen,
          installedApp: (name) => {
            if (process.platform !== "win32") return false;
            refreshApplications();
            return isWindowsApp(name);
          },
          opened: (url, where) =>
            rememberAction("Opened " + new URL(url).hostname + " in " + where),
          dispatch: async (op, text) => {
            // With a notch the island shows the request; the bar stays away.
            if (op === "voice" && islandListens()) return listenOnIsland();
            if (op === "send" && (islandReady() || directOpen(text))) {
              if (islandReady()) stepAside();
              previous = driver.active?.();
              ui("prepare");
              request = text;
              settleAfterBarClick();
              await run(text);
              return;
            }
            await show();
            ui("prepare");
            if (op === "voice") ui("listen");
            else if (op === "send") {
              request = text;
              settleAfterBarClick();
              await run(text);
            }
          },
        });
        // Keep keyboard focus on the dashboard. A background login launch
        // waits until the user actually opens or restores it.
        const revealBar = () => {
          hub.window.removeListener("show", revealBar);
          hub.window.removeListener("restore", revealBar);
          if (bar.isDestroyed() || visibility.parked || busy || reviewing())
            return;
          if (!bar.isVisible()) bar.showInactive();
          shortcutReady.then(() => {
            if (
              shortcut &&
              !bar.isDestroyed() &&
              bar.isVisible() &&
              !voice &&
              !busy
            )
              ui("barHint", labels(hotkey.extra || shortcut));
          });
        };
        hub.window.once("ready-to-show", () => {
          if (back ? back.bar : !startedAtLogin) return revealBar();
          hub.window.once("show", revealBar);
          hub.window.once("restore", revealBar);
        });
        bar.on("show", () => hub.notify("sync"));
        bar.on("hide", () => {
          ui("barHint", null);
          hub.notify("sync");
        });
        scheduleUpdates();
        return;
      }
      if (!waylandOnly && !config.onboarded)
        return setup.open(config.setupStep || "welcome");
      if (process.argv.includes("--settings") && !waylandOnly)
        return choose("settings");
      // With a notch Neon waits at the notch for double Space; the dashboard
      // has opened, and the bar waits to be asked for.
      if (!islandReady()) visibility.showOnReady(show, voice);
    });
    bar.on("closed", () => {
      cleanup();
      app.quit();
    });
  });
app.on("before-quit", () => metrics.end());
app.on("will-quit", () => {
  passwords?.close();
  backgroundClicks?.close();
  tabReader?.stop();
  cleanup();
  globalShortcut.unregisterAll();
});
