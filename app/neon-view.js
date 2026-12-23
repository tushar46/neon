const $ = (id) => document.getElementById(id),
  all = (q) => document.querySelectorAll(q);
const line = new Line($("line"));
pilot.level((value) => {
  if (current.voice && !current.muted) line.hear(value);
});
let modeChosen = false;
let current = {},
  toastTimer,
  lab = false,
  dictating = false;
const stopMicCheck = microphoneCheck(
  $("checkMic"),
  $("micLevel"),
  $("micResult"),
  () => current.micDevice,
  refreshMicrophones,
);
let inputList = 0;
async function refreshMicrophones() {
  const id = ++inputList;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    if (id !== inputList) return;
    const picker = $("micInput");
    const options = [new Option("System default", "")];
    for (const device of devices) {
      if (
        device.kind !== "audioinput" ||
        !device.deviceId ||
        device.deviceId === "default"
      )
        continue;
      options.push(
        new Option(
          device.label || "Microphone " + options.length,
          device.deviceId,
        ),
      );
    }
    const selected = current.micDevice || "";
    if (!options.some((option) => option.value === selected))
      options.push(new Option("Selected input unavailable", selected));
    picker.replaceChildren(...options);
    picker.value = selected;
  } catch {
    // A first mic test may be needed before the device list is available.
  }
}
$("micInput").onchange = async () => {
  const picker = $("micInput");
  picker.disabled = true;
  $("micResult").textContent = "";
  if (!(await action("micDevice", picker.value))) await action("state");
  refreshMicrophones();
};
navigator.mediaDevices?.addEventListener("devicechange", () => {
  if (!$("settings").hidden) refreshMicrophones();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopMicCheck();
});
window.addEventListener("pagehide", () => stopMicCheck());
function tab(id) {
  if (id !== "settings") stopMicCheck();
  else refreshMicrophones();
  for (const s of all("section")) s.hidden = s.id !== id;
  for (const b of all("nav button[data-tab]")) {
    const here = b.dataset.tab === (id === "guide" ? "home" : id);
    b.classList.toggle("selected", here);
    if (here) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  if (id === "history") paintCommands();
}
function part(id) {
  if (id !== "voice") stopMicCheck();
  for (const p of all(".part")) p.hidden = p.id !== "part-" + id;
  for (const b of all("[data-part]"))
    b.setAttribute("aria-pressed", String(b.dataset.part === id));
}
function toast(msg) {
  $("toast").hidden = false;
  $("toast").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4500);
}
function mode() {
  const live = $("mode").value === "live";
  $("modeInfo").textContent = live
    ? "Say “Hey Neon”, wait for the chime, then talk. Your AI hears you and sees the screen, which can cost money."
    : "Only built-in commands run, and no audio leaves this PC. It rests after 30 seconds of silence.";
}
function paintUpdate(d) {
  const { phase, version, percent } = d.update || {};
  const button = $("upgrade");
  const labels = {
    checking: "Checking…",
    available: "Update now",
    ready: "Restart now",
    downloading: "Downloading " + percent + "%",
    installing: "Restarting…",
    waiting: "Restart now",
    manual: "Open the download page ↗",
    retry: "Retry install",
    offline: "Retry check",
  };
  const label = labels[phase] || "Check for updates";
  const downloading = phase === "downloading";
  const box = $("updates");
  box.dataset.phase = phase || "idle";
  // With an update in hand the round button only opens the card.
  button.setAttribute("aria-label", version ? "Update to " + version : label);
  button.disabled = ["checking", "downloading", "installing"].includes(phase);
  button.classList.toggle("new", !!version && !button.disabled);
  const titles = {
    current: "Up to date",
    offline: "Could not connect",
    retry: "Update failed",
    waiting: "Ready to restart",
    available: "Neon " + version + " is here",
    ready: "Neon " + version + " is ready",
    manual: "Neon " + version + " is here",
    checking: "Checking for updates…",
    installing: "Restarting Neon…",
    downloading: "Downloading update",
  };
  const hints = {
    available: "Neon restarts once and keeps your settings.",
    ready: "It installs when you are away, or when you close Neon.",
    current: "Click to check again.",
    waiting: "End your session first, then restart.",
    downloading: "You can keep working.",
    offline: "Check your connection and click to retry.",
    retry: "Check your connection and try again.",
    manual: "This copy of Neon can’t update itself.",
  };
  $("release").textContent = titles[phase] || label;
  $("updatePercent").textContent = downloading ? percent + "%" : "";
  $("updateBar").hidden = !downloading;
  $("updateBar").value = percent || 0;
  $("updateHint").textContent = version
    ? hints[phase] || ""
    : "Neon " + d.version + (hints[phase] ? " · " + hints[phase] : "");
  const news = d.update?.news || [];
  $("updateNews").hidden = !news.length;
  if (news.length) newsList($("updateNews"), news, news.length > 1);
  $("updateNow").hidden = !version || button.disabled;
  $("updateNow").textContent = label;
  $("autoInstall").checked = d.autoInstall;
  $("autoInstall").parentElement.hidden = !d.packaged || !d.daily;
  // Once after an update.
  if (d.unread?.length && !shownNews && !dialog.open) {
    shownNews = true;
    openNews(d.unread, "New in Neon " + d.version);
  }
  $("versionInfo").textContent = "This is Neon " + d.version + ".";
  $("daily").checked = d.daily && d.packaged;
  $("daily").parentElement.hidden = !d.packaged;
}
// The points of one or more releases, newest first. Always plain text.
function newsList(box, news, names) {
  const make = (tag, text) =>
    Object.assign(document.createElement(tag), { textContent: text });
  const key = JSON.stringify(news.map(({ version }) => version)) + !!names;
  // A redraw while someone reads would jump back to the top.
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(
    ...news.flatMap(({ version, title, points }) => {
      const list = document.createElement("ul");
      for (const { name, text } of points) {
        const item = document.createElement("li");
        if (name) item.append(make("b", name));
        if (text) item.append(make("span", text));
        list.append(item);
      }
      return names
        ? [make("h3", "Neon " + version + (title ? ": " + title : "")), list]
        : [list];
    }),
  );
}
const newsDialog = $("newsDialog");
let shownNews = false;
function openNews(news, title) {
  if (newsDialog.open || !news?.length) return;
  $("newsTitle").textContent = title;
  newsList($("newsList"), news, news.length > 1);
  newsDialog.showModal();
  $("newsList").scrollTop = 0;
}
$("showNews").onclick = () => openNews(current?.news, "What’s new in Neon");
$("newsClose").onclick = () => newsDialog.close();
newsDialog.onclose = () => current?.unread && action("seen");
const installUpdate = () => action("install", current?.update?.version);
$("updateNow").onclick = installUpdate;
// With an update in hand the round button opens the card, where its news and
// the install button are. Otherwise it looks for one.
$("upgrade").onclick = () => {
  if (!current?.update?.version) return action("scan");
  $("updateNow").focus();
};
$("autoInstall").onchange = () =>
  action("autoInstall", $("autoInstall").checked);
$("daily").onchange = () => action("daily", $("daily").checked);
const asks = {
  all: "Clicks and keys",
  clicks: "Clicks",
  never: "Only the risky ones",
  matters: "Sensitive actions",
};
const themeNames = { dark: "Dark", light: "Light" };
const seconds = (ms) => (Math.max(0, ms) / 1000).toFixed(1) + " s";
// Commands of this session, newest last. The app keeps none of it on disk.
const commands = new Map();
let opened = 0,
  onlyBad = false,
  heardAt = 0,
  restTimer,
  clockTimer;
const bad = (c) =>
  c.done && ["failed", "notice", "note", "paused", "missed"].includes(c.state);
const took = (c) => c.hear + c.decide + c.act;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const sample = [
  ["Hears you", "Until your last word"],
  ["Decides", "Simple things need no AI"],
  ["Does it", "Step by step, on your PC"],
  ["Checks it", "And tells you if it isn't sure"],
];
function paintFacts(d) {
  const say = (id, text) => ($(id).querySelector("b").textContent = text || "");
  say("factWake", d.wake === "off" ? "Turn on" : "On");
  say("factMouse", d.backgroundMode ? "Stays yours" : "Shows you the way");
  $("factAds").hidden = d.skipAds === undefined;
  say("factAds", d.skipAds ? "Skipped for you" : "Not skipped");
  say("factAsk", asks[d.review]);
  say("factBar", d.barVisible ? "On" : "Off");
}
// What Neon is doing, in one word for the line and the headline.
function phaseOf(d, { listening }) {
  const c = d.command;
  if (d.startingMic || lab) return "thinking";
  if (c && !c.done && (d.active || c.steps.length)) {
    if (c.steps.length) return "doing";
    return d.voice && performance.now() - heardAt < 700
      ? "listening"
      : "thinking";
  }
  if (c?.done && !bad(c) && c.state !== "stopped" && fresh(c)) return "done";
  return listening && !d.muted ? "listening" : "idle";
}
// A result stays on Home for a few seconds.
const fresh = (c) => Date.now() - (c.from + took(c)) < 8000;
const wants = { failed: 1, notice: 1, paused: 1, missed: 1, note: 1 };
function paintHome(d, sound) {
  const c = d.command,
    { wake, listening } = sound;
  if (d.kind === "heard") heardAt = performance.now();
  if (c) commands.set(c.id, c);
  if (commands.size > 60) commands.delete(commands.keys().next().value);
  const phase = phaseOf(d, sound);
  const step = c?.steps.at(-1);
  const trouble = c?.done && wants[c.state] && fresh(c);
  const total =
    d.planProgress?.total || Math.max(3, Math.min(8, (c?.count || 0) + 1));
  line.show(
    phase,
    phase === "doing"
      ? {
          total,
          done: d.planProgress
            ? d.planProgress.completed || 0
            : Math.min(c.count, total - 1) - 1,
        }
      : undefined,
  );
  $("line").setAttribute(
    "aria-label",
    {
      idle: "Neon is resting",
      listening: "The line follows your voice",
      thinking: "The line coils while Neon thinks",
      doing: "The line fills up step by step",
      done: "The line is a tick",
    }[phase],
  );
  const wakes = d.wake === "awake" ? "Go ahead" : "Say “Hey Neon”";
  const headline = d.startingMic
    ? "Starting voice"
    : d.muted
      ? "Muted"
      : lab
        ? "Testing Neon lab"
        : trouble
          ? {
              paused: "Paused",
              missed: "Didn’t catch that",
              note: "Please check this",
            }[c.state] || "That didn’t work"
          : {
              idle: wake ? wakes : "Ready when you are",
              listening: "Listening",
              thinking: "Got it",
              doing: capital(step?.name || "Working"),
              done:
                c?.state === "done" && c.result && c.result !== "Done"
                  ? c.result.slice(0, 90)
                  : c?.state === "reply"
                    ? "Here you go"
                    : "Done",
            }[phase];
  const said = c?.text ? "“" + c.text + "”" : "";
  const sub = d.startingMic
    ? "Wait for the microphone to turn on."
    : d.muted
      ? "Nothing you say reaches the AI. Tap Space once to unmute."
      : trouble
        ? c.result || said
        : phase === "done"
          ? (c.state === "reply" ? c.result + " " : "") +
            "Took " +
            seconds(took(c)) +
            "."
          : phase === "listening"
            ? (c && !c.done && said) || "Go ahead, in English, Hindi or both."
            : phase === "idle"
              ? wake
                ? "Speak in English, Hindi or both. Neon does it on your PC."
                : "Press the mic or type. English, Hindi or both."
              : said;
  if ($("state").textContent !== headline) $("state").textContent = headline;
  if ($("hint").textContent !== sub) $("hint").textContent = sub;
  $("status").textContent = d.startingMic
    ? "Microphone starting"
    : d.muted
      ? "Microphone muted"
      : listening
        ? "Microphone on"
        : wake
          ? "Listening for Hey Neon on this PC"
          : phase === "doing" || phase === "thinking"
            ? d.backgroundMode
              ? "Working in the background"
              : "Working"
            : "Ready";
  $("dot").className = trouble ? "warn" : phase;
  $("stop").hidden = !(d.active || wake || listening || lab || d.startingMic);
  paintFlow(c, phase);
  // Come back to rest once the result has been read.
  clearTimeout(restTimer);
  if (c?.done && fresh(c))
    restTimer = setTimeout(() => paintHome(current, current.sound), 8100);
  else if (phase === "listening" && c && !c.done)
    restTimer = setTimeout(() => paintHome(current, current.sound), 750);
  d.sound = sound;
  clearInterval(clockTimer);
  if (c && !c.done && !document.hidden && ["doing", "thinking"].includes(phase))
    clockTimer = setInterval(tickClock, 200);
  if (!$("history").hidden) paintCommands();
}
function tickClock() {
  const c = current.command;
  if (!c || c.done || document.hidden) return clearInterval(clockTimer);
  $("clock").textContent = seconds(Date.now() - c.from);
}
let flowKey;
function paintFlow(c, phase) {
  const running = c && !c.done;
  $("panelTitle").textContent = !c
    ? "How a command runs"
    : running
      ? "Happening now"
      : "What Neon did";
  $("clock").textContent = !c || running ? "" : seconds(took(c));
  $("after").hidden = !c?.done || !c.text || c.text === "A private request";
  const key = c
    ? [c.id, c.state, c.count, c.text, c.done, phase === "listening"].join("/")
    : "none";
  if (key === flowKey) return;
  flowKey = key;
  const list = $("flow");
  list.replaceChildren();
  const add = (name, how, time, state) => {
    const item = node(list, "li", "", state);
    node(item, "i");
    const about = node(item, "div");
    node(about, "b", capital(name));
    if (how) node(about, "small", how);
    node(item, "time", time);
  };
  if (!c) {
    for (const [name, how] of sample) add(name, how, "", "ok");
    return;
  }
  const decided = c.steps.length || c.done;
  add(
    phase === "listening"
      ? "Hearing you"
      : c.hear || c.from !== c.at
        ? "Heard you"
        : "You asked",
    c.text,
    c.hear ? seconds(c.hear) : "",
    c.text ? "ok" : "now",
  );
  if (c.decide > 80 || !decided)
    add(
      decided ? "Decided what to do" : "Deciding what to do",
      "",
      decided ? seconds(c.decide) : "",
      decided ? "ok" : phase === "listening" ? "" : "now",
    );
  if (c.count > c.steps.length)
    add(c.count - c.steps.length + " earlier steps", "", "", "ok");
  c.steps.forEach((step, i) => {
    const last = i === c.steps.length - 1;
    add(
      step.name,
      "",
      step.ms == null ? "" : seconds(step.ms),
      last && running ? "now" : last && bad(c) ? "bad" : "ok",
    );
  });
  if (c.done && bad(c)) add(c.result || "Stopped", "", "", "bad");
  list.lastChild.scrollIntoView({ block: "nearest" });
}
const reasons = {
  failed: "This one did not work. Try it again, or say it another way.",
  notice: "Neon stopped here and needs you.",
  note: "Neon did it but could not be sure of the result. Have a look.",
  paused: "It paused because you took over, or the screen changed.",
  missed: "Neon did not hear a clear command.",
  stopped: "You stopped it.",
  reply: "Your AI answered this one.",
  done: "Finished.",
};
function paintCommands() {
  const list = $("commands");
  const rows = [...commands.values()]
    .filter((c) => c.text || c.steps.length)
    .filter((c) => !onlyBad || bad(c))
    .reverse();
  $("noCommands").hidden = !!rows.length;
  $("noCommands").textContent = onlyBad
    ? "Nothing needs a look."
    : "Nothing yet. Say or type a command and it shows up here.";
  const most = Math.max(4000, ...rows.map(took));
  const key = JSON.stringify([rows, opened, onlyBad]);
  if (list.dataset.key === key) return;
  list.dataset.key = key;
  list.replaceChildren();
  for (const c of rows) {
    const item = node(list, "li");
    const row = node(item, "button", "", "command");
    row.setAttribute("aria-expanded", String(opened === c.id));
    row.onclick = () => {
      opened = opened === c.id ? 0 : c.id;
      paintCommands();
    };
    node(
      row,
      "time",
      new Date(c.at).toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    );
    const about = node(row, "span", "", "what");
    node(about, "b", capital(c.text || "Voice command"));
    node(
      about,
      "small",
      c.done ? c.result || "Done" : "Working on it",
      bad(c) ? "bad" : "",
    );
    const chart = node(row, "svg", "", "chart");
    let x = 0;
    for (const name of ["hear", "decide", "act"]) {
      const wide = (c[name] / most) * 300;
      if (wide < 1) continue;
      const bar = node(chart, "rect", "", name);
      for (const [k, v] of Object.entries({
        x,
        y: 0,
        width: Math.max(8, wide - 3),
        height: 8,
        rx: 4,
      }))
        bar.setAttribute(k, v);
      x += Math.max(11, wide);
    }
    node(row, "b", c.done ? seconds(took(c)) : "…", "total");
    if (opened !== c.id) continue;
    const more = node(item, "div", "", "more");
    const text = node(more, "div");
    node(
      text,
      "small",
      (c.hear ? "Hearing " + seconds(c.hear) + ", deciding " : "Deciding ") +
        seconds(c.decide) +
        ", doing " +
        seconds(c.act),
    );
    node(text, "p", reasons[c.state] || "Still running.");
    const steps = node(text, "ol");
    for (const step of c.steps)
      node(
        steps,
        "li",
        capital(step.name) + (step.ms ? " · " + seconds(step.ms) : ""),
      );
    if (!c.text || c.text === "A private request") continue;
    const pair = node(more, "div", "", "pair");
    control(pair, "Do it again", () => action("send", c.text));
    control(pair, "Change the words", () => rewrite(c.text));
  }
}
function rewrite(text) {
  tab("home");
  $("prompt").value = text;
  $("prompt").focus();
  $("prompt").select();
}
$("again").onclick = () => action("send", current.command.text);
$("wrong").onclick = () => rewrite(current.command.text);
for (const b of all("[data-show]"))
  b.onclick = () => {
    onlyBad = b.dataset.show === "bad";
    for (const other of all("[data-show]"))
      other.setAttribute("aria-pressed", String(other === b));
    paintCommands();
  };
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && current.sound) paintHome(current, current.sound);
});
function paint(d) {
  paintUpdate(d);
  if (d.studio) paintTasks(d.studio);
  $("routine").checked = d.review === "never";
  $("routine").disabled = !!d.active;
  $("spaceCard").hidden = !d.spaceSupported;
  $("macBarHint").hidden = d.macBarShortcut === undefined;
  if (d.macBarShortcut !== undefined)
    $("macBarHint").textContent = d.macBarShortcut
      ? "Control + Space (⌃ Space) shows or hides the floating bar. Double Space works separately."
      : "Control + Space is busy. Check Keyboard Shortcuts → Input Sources in macOS, then restart Neon. " +
        (d.shortcut
          ? "Current shortcut · " + d.shortcut
          : "Use Floating bar on Home.");
  $("desktopCard").hidden = d.provider === "minicpm";
  $("pointerCard").hidden = d.smartMouse === undefined;
  $("backgroundRow").hidden = d.backgroundMode === undefined;
  $("adsRow").hidden = d.skipAds === undefined;
  $("learningInfo").textContent = d.learned
    ? "Neon has learned from " +
      d.learned +
      (d.learned === 1 ? " task" : " tasks") +
      " so far."
    : "Nothing learned yet. Neon starts with your next task.";
  for (const id of [
    "spaceShortcuts",
    "shareDesktop",
    "smartMouse",
    "backgroundMode",
    "skipAds",
    "learning",
    "rememberChats",
  ]) {
    $(id).disabled = !!d.active;
    $(id).checked = !!d[id];
  }
  $("rememberChats").disabled = !!d.active || !d.canRemember;
  $("groqStatus").textContent = d.groq
    ? "On · Voice goes to Groq for fast speech recognition."
    : "Off · Speech is recognized on this computer.";
  $("forgetGroq").hidden = !d.groq;
  if (typeof d.mcp === "string") $("mcpConfig").textContent = d.mcp;
  $("mcpCard").hidden = typeof d.mcp !== "string";
  $("saveGroq").disabled = $("forgetGroq").disabled = !!d.active;
  $("forgetMemory").disabled = !!d.active;
  $("memoryInfo").textContent =
    (d.canRemember ? "" : "Device encryption unavailable. Session only. ") +
    (d.memoryCount || 0) +
    " / 16 entries · Try “What did I ask last?”";
  $("chooseFile").disabled = !!d.active;
  $("forgetFile").disabled = !!d.active;
  $("showFile").disabled = !!d.active;
  $("showFile").hidden = $("forgetFile").hidden = !d.taskFile;
  $("taskFile").textContent =
    d.taskFile ||
    "Saved screenshots and chosen files appear here until you clear them or quit.";
  $("routineInfo").textContent =
    d.review === "never"
      ? "Hands-free is on. Screenshot-only matches still require confirmation. Press Esc to stop."
      : "Neon asks before some actions. Press Esc to stop.";
  $("analyticsCard").hidden = !d.analyticsSupported;
  $("analytics").checked = !!d.analyticsEnabled;
  current = d;
  if (d.kind === "micInput") {
    tab("settings");
    part("voice");
  }
  const names = {
    gemini: "Gemini Live",
    api: "OpenAI Realtime",
    openai: "OpenAI",
    chatgpt: "ChatGPT via Codex",
    google: "Google Gemini",
    routerlive: "Gemini via OpenRouter",
    custom: "Custom endpoint",
    local: "No AI connected yet",
  };
  $("provider").textContent = names[d.provider] || d.provider;
  $("detail").textContent = d.configured
    ? (d.model || "Default model") +
      " · " +
      (d.direct
        ? "Direct voice available"
        : "Text and screenshots · Local dictation")
    : "Built-in commands work without one. Add an AI for everything else.";
  $("hotkey").textContent = d.shortcut ? "Shortcut: " + d.shortcut + "." : "";
  $("barToggle").setAttribute("aria-pressed", String(!!d.barVisible));
  $("barToggle").textContent = d.barVisible ? "Hide" : "Show";
  $("review").textContent = asks[d.review] || "Choose";
  paintFacts(d);
  // Hey Neon and local dictation use Windows speech; the lab test needs
  // the developer's Python environment.
  for (const el of all("[data-windows]")) el.hidden = d.windows === false;
  $("demo").hidden = !d.lab;
  if (typeof d.sound === "boolean") $("sound").checked = d.sound;
  // With a live voice model, Hey Neon should start the AI by default.
  if (
    !modeChosen &&
    d.direct &&
    $("mode").value !== "live" &&
    d.wake === "off"
  ) {
    $("mode").value = "live";
    mode();
  }
  for (const b of all("[data-theme]"))
    b.setAttribute("aria-pressed", String(d.theme === b.dataset.theme));
  $("flip").title = "Theme: " + (themeNames[d.theme] || "Same as Windows");
  $("flip").setAttribute("aria-label", $("flip").title);
  if (d.kind === "lab") lab = true;
  if (d.kind === "dictating") dictating = true;
  if (["stop", "error", "done", "dictated"].includes(d.kind)) {
    lab = false;
    dictating = false;
  }
  const wake = d.wake !== "off",
    listening = d.voice || dictating || d.wake === "awake";
  const occupied = !!(d.active || wake || listening || d.startingMic);
  if (occupied) stopMicCheck();
  $("checkMic").disabled = occupied;
  $("micInput").disabled = occupied;
  $("checkMic").title = occupied
    ? "Stop listening and finish the current task first."
    : "";
  $("chatAudioOption").hidden = d.provider !== "chatgpt";
  $("chatAudio").disabled = occupied;
  $("chatAudio").checked = !!d.chatAudio;
  $("chatAudioHint").textContent =
    d.voiceEnabled === false
      ? "Enable Voice in Settings first."
      : d.chatAudio
        ? "Voice requests send audio and screen images to ChatGPT. Neon selects an audio-capable model for the mic."
        : "Direct audio is off. Turning it on sends microphone audio to ChatGPT during voice requests." +
          (d.packagedSpeech
            ? ""
            : " This build has no bundled Whisper. You can still type.");
  paintHome(d, { wake, listening });
  const micModel =
    d.provider === "chatgpt" &&
    d.direct &&
    (d.chatAudioModels?.includes(d.model) ? d.model : d.chatAudioModels?.[0]);
  $("mic").title = micModel
    ? "Start voice and share screen with " + micModel
    : d.direct
      ? "Start AI voice and share screen"
      : "Dictate one English command";
  if (micModel && micModel !== d.model)
    $("detail").textContent = "Text: " + d.model + " · Voice: " + micModel;
  for (const b of all(".pill[data-start]"))
    b.textContent = wake ? "Turn off" : "Turn on";
  $("mode").disabled = wake;
  $("liveReplies").checked = d.liveReplies !== false;
  if (d.kind === "heard") return;
  if (d.text) {
    const message =
      d.kind === "done" && d.text === "Done" ? "Task completed ✓" : d.text;
    const row = document.createElement("div"),
      time = document.createElement("time");
    row.textContent = message;
    row.className = d.kind;
    time.textContent = new Date().toLocaleTimeString("en-GB");
    row.append(time);
    $("feed").prepend(row);
    if ($("feed").children.length > 60) $("feed").lastChild.remove();
    if (d.kind === "error" || d.text.startsWith("Try open")) toast(d.text);
  }
}
async function action(op, data) {
  if (op !== "state") stopMicCheck();
  try {
    const d = await pilot.send(op, data);
    if (typeof d === "string") {
      toast(d);
      return false;
    }
    if (d) paint(d);
    return true;
  } catch {
    toast("Could not complete that action. Check Settings.");
    return false;
  }
}
pilot.watch(paint);
$("chatAudio").onchange = async () => {
  if (!(await action("chatAudio", $("chatAudio").checked)))
    await action("state");
};
$("routine").onchange = async () => {
  await action("routine", $("routine").checked);
  await action("state");
};
for (const id of ["chooseFile", "showFile", "forgetFile"])
  $(id).onclick = () => action(id);
$("analytics").onchange = async () => {
  const box = $("analytics");
  box.disabled = true;
  try {
    if (!(await action("analytics", box.checked))) await action("state");
  } finally {
    box.checked = !!current.analyticsEnabled;
    box.disabled = false;
  }
};
pilot.transcript((s) => {
  tab("home");
  $("prompt").value = s;
  $("prompt").focus();
});
for (const b of all("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
for (const b of all("[data-part]")) b.onclick = () => part(b.dataset.part);
for (const b of all("[data-goto]"))
  b.onclick = () => {
    tab("settings");
    part(b.dataset.goto);
  };
for (const b of all("[data-op]")) b.onclick = () => action(b.dataset.op);
for (const b of all("[data-theme]"))
  b.onclick = () => action("theme", b.dataset.theme);
// Dark, light, then whatever Windows uses.
$("flip").onclick = () => {
  const order = ["dark", "light", "system"];
  action("theme", order[(order.indexOf(current.theme) + 1) % order.length]);
};
function effects(value) {
  line.effects = value;
  line.slow = 0;
  line.wake();
  for (const b of all("[data-effects]"))
    b.setAttribute("aria-pressed", String(b.dataset.effects === value));
}
for (const b of all("[data-effects]"))
  b.onclick = () => {
    localStorage.setItem("effects", b.dataset.effects);
    effects(b.dataset.effects);
  };
const savedEffects = localStorage.getItem("effects");
effects(["full", "light"].includes(savedEffects) ? savedEffects : "auto");
for (const b of all("[data-text]"))
  b.onclick = () => {
    tab("home");
    $("prompt").value = b.dataset.text;
    $("prompt").focus();
  };
const dialog = document.querySelector("dialog");
for (const b of all("[data-start]"))
  b.onclick = () => {
    if (current.wake !== "off") return action("stop");
    if ($("mode").value === "live" && !current.direct) {
      toast("Choose an AI with live voice first.");
      tab("settings");
      part("ai");
      return;
    }
    $("consent").textContent =
      $("mode").value === "live"
        ? "Windows listens locally. Hey Neon followed by a listed shortcut runs it automatically. Nearby voices can trigger actions. Hey Neon alone starts sharing microphone audio and the primary display with your AI provider. Usage may cost money."
        : "Your mic stays on locally until Stop. After “Hey Neon”, recognized app and navigation commands run automatically. Nearby voices can trigger actions. Say “go to sleep” for standby.";
    dialog.showModal();
  };
$("cancel").onclick = () => dialog.close();
$("allow").onclick = () => {
  dialog.close();
  tab("home");
  action("wake", $("mode").value);
};
$("mode").onchange = () => {
  modeChosen = true;
  mode();
};
$("sound").onchange = () => action("sound", $("sound").checked);
mode();
$("speak").onchange = () => action("speak", $("speak").checked);
$("forgetLearning").onclick = async () => {
  if (await action("forgetLearning"))
    toast("Neon forgot everything it learned from your tasks.");
};
$("forgetMemory").onclick = async () => {
  if (await action("forgetMemory"))
    toast("Conversation memory, routines and preferences cleared.");
};
for (const id of [
  "spaceShortcuts",
  "shareDesktop",
  "smartMouse",
  "backgroundMode",
  "skipAds",
  "learning",
  "rememberChats",
])
  $(id).onchange = async () => {
    if (!(await action(id, $(id).checked))) $(id).checked = !!current[id];
  };
$("saveGroq").onclick = async () => {
  const key = $("groqKey").value.trim();
  if (!key) return toast("Paste a Groq API key first.");
  if (await action("groqKey", key)) {
    $("groqKey").value = "";
    toast("Fast cloud speech is on.");
  }
};
$("forgetGroq").onclick = async () => {
  if (await action("forgetGroq"))
    toast("Groq key removed. Speech stays on this computer.");
};
$("liveReplies").onchange = () =>
  action("liveReplies", $("liveReplies").checked);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText("http://localhost:11434/v1");
    toast("Copied http://localhost:11434/v1");
  } catch {
    toast("http://localhost:11434/v1");
  }
};
$("clear").onclick = () => {
  $("feed").replaceChildren();
  commands.clear();
  opened = 0;
  paintCommands();
};
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const v = $("prompt").value;
  if (v.trim() && (await action("send", v)) && $("prompt").value === v)
    $("prompt").value = "";
};
document.onkeydown = (e) => {
  if (e.key === "Escape" && !dialog.open && !newsDialog.open) action("stop");
};
const studioAction = (op, data = {}) => action("studio", { op, ...data });
function jobHint() {
  const reminder = $("jobKind").value === "remind";
  $("jobTopic").placeholder = reminder
    ? "What should I remind you about?"
    : "What should I look up?";
  $("taskHelp").textContent = reminder
    ? "Choose a local time. Keep Neon open for notifications."
    : "Only the topic goes to Wikipedia and Wikidata. Leave the time blank to start now. Keep Neon open for scheduled tasks.";
  $("jobAdd").textContent = reminder
    ? "Set reminder"
    : $("jobAt").value
      ? "Schedule"
      : "Research now";
}
$("jobKind").onchange = $("jobAt").oninput = jobHint;
jobHint();
$("jobAdd").onclick = async () => {
  const when = $("jobAt").value;
  const at = when ? new Date(when).getTime() : undefined;
  if (when && !Number.isFinite(at)) return toast("Choose a valid time.");
  if (
    await studioAction($("jobKind").value, { text: $("jobTopic").value, at })
  ) {
    $("jobAt").value = $("jobTopic").value = "";
    jobHint();
  }
};
for (const [button, op, name, text] of [
  ["savePhrase", "save", "phrase", "steps"],
  ["saveFact", "remember", "factKey", "factText"],
]) {
  $(button).onclick = async () => {
    if (await studioAction(op, { name: $(name).value, text: $(text).value }))
      $(name).value = $(text).value = "";
  };
}
function node(parent, tag, text, style) {
  const el = ["svg", "rect"].includes(tag)
    ? document.createElementNS("http://www.w3.org/2000/svg", tag)
    : document.createElement(tag);
  if (style) el.setAttribute("class", style);
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}
function control(parent, title, fn) {
  const btn = node(parent, "button", title, "pill");
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await fn();
    } finally {
      btn.disabled = false;
    }
  };
}
function renderJob(el, j) {
  const { id, status } = j;
  const expanded = el.querySelector("details")?.open;
  el.replaceChildren();
  const line = node(el, "div", "", "fields");
  node(line, "b", j.text);
  node(
    line,
    "span",
    status === "working" ? "Checking sources · " + j.checked + "/2" : status,
    "jobState",
  );
  node(
    el,
    "small",
    (j.type === "remind" ? "Reminder" : "Research") +
      " · " +
      new Date(j.at).toLocaleString(),
  );
  if (j.items.length) {
    const details = node(el, "details");
    details.open = !!expanded;
    node(details, "summary", j.items.length + " source excerpts");
    for (const item of j.items) {
      node(details, "b", item.title + " · " + item.source);
      node(details, "p", item.body);
      node(details, "small", item.url);
    }
  }
  const buttons = node(el, "div", "", "fields");
  if (["ready", "partial"].includes(status)) {
    control(buttons, "Save report", () => studioAction("report", { id }));
    control(buttons, "Save slides", () => studioAction("slides", { id }));
  }
  if (
    j.type === "research" &&
    ["partial", "unavailable", "interrupted", "missed"].includes(status)
  )
    control(buttons, "Try again", () => studioAction("retry", { id }));
  control(
    buttons,
    ["working", "scheduled"].includes(status) ? "Cancel" : "Remove",
    () => studioAction("remove", { id }),
  );
  if (j.document) {
    node(el, "p", "Saved in Documents · " + j.document.name);
    const row = node(el, "div", "", "fields");
    const to = node(row, "input");
    to.type = "email";
    to.placeholder = "Recipient for attached file";
    to.setAttribute("aria-label", "Email recipient");
    control(row, "Save email draft", () =>
      studioAction("draft", { id, to: to.value.trim() }),
    );
    node(
      el,
      "small",
      j.email
        ? "Unsent in Documents · " + j.email
        : "Saves an unsent .eml file in Documents. Review it in your mail app.",
    );
  }
}
let savedKey;
function paintTasks(data) {
  const { jobs, routines, facts, suggestions } = data;
  $("taskStorage").textContent = data.storageError
    ? "Device storage unavailable. New changes only last for this session."
    : data.persist
      ? "Saved on this device with encryption. Exported files in Documents are separate."
      : "Session only. Device encryption unavailable.";
  const count = jobs.filter((j) =>
    ["working", "due", "missed", "interrupted"].includes(j.status),
  ).length;
  $("taskCount").hidden = !count;
  $("taskCount").textContent = count;
  // Repaint individual jobs. Other tasks may finish while a recipient is being typed.
  const list = $("jobList");
  for (const el of Array.from(list.children))
    if (!jobs.some((j) => j.id === el.dataset.job)) el.remove();
  jobs.forEach((job, i) => {
    let el = list.children[i];
    if (el?.dataset.job !== job.id) {
      el = document.createElement("div");
      el.dataset.job = job.id;
      list.insertBefore(el, list.children[i] || null);
    }
    const key = [job.status, job.checked, job.document?.name, job.email].join(
      "/",
    );
    if (el.dataset.key !== key) {
      renderJob(el, job);
      el.dataset.key = key;
    }
  });
  const key = JSON.stringify([routines, facts, suggestions]);
  if (key === savedKey) return;
  savedKey = key;
  $("suggested").replaceChildren();
  for (const text of suggestions)
    control($("suggested"), "Use repeated command · " + text, () => {
      $("steps").value = text;
      $("phrase").focus();
    });
  for (const [container, items, routine] of [
    ["savedPhrases", routines, true],
    ["savedFacts", facts, false],
  ]) {
    const area = $(container);
    area.replaceChildren();
    for (const { name, text } of items) {
      const row = node(area, "div", "", "savedRow");
      const title = node(row, "div");
      node(title, "b", name);
      node(title, "p", text);
      if (routine)
        control(row, "Run", () => action("send", "run routine " + name));
      control(row, "Edit", () => {
        $(routine ? "phrase" : "factKey").value = name;
        $(routine ? "steps" : "factText").value = text;
        $(routine ? "steps" : "factText").focus();
      });
      control(row, "Remove", () =>
        studioAction(routine ? "deleteRoutine" : "deleteFact", { name }),
      );
    }
  }
}
$("copyMcp").onclick = async () => {
  if (await action("copyMcp")) toast("MCP config copied");
};
action("state");
