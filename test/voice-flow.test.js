// A whole voice request on Windows: Google's messages in, what Neon does to
// the desktop out. Everything between is the real app: the Gemini session,
// main.js and the request parsers. Only the network, the windows and the
// keyboard are pretended.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { dirname } = require("node:path");
const { compileFunction } = require("node:vm");
const { EventEmitter } = require("node:events");
Object.defineProperty(process, "platform", { value: "win32" });
const { Gemini } = require("../app/gemini");
const desktopState = require("../app/desktop-state");
const windowsApps = require("../app/windows-apps");
const visualTarget = require("../app/visual-target");

const real = require("node:timers/promises").setTimeout;
const settle = (ms = 30) => real(ms);

class Socket extends EventEmitter {
  readyState = 0;
  sent = [];
  send(json) {
    this.sent.push(JSON.parse(json));
  }
  message(event) {
    this.emit("message", Buffer.from(JSON.stringify(event)));
  }
  close() {
    this.readyState = 3;
  }
}
const chromeWindow = (title, id = "chrome1") => ({
  id,
  app: "chrome.exe",
  name: "Chrome",
  title: title + " - Google Chrome",
});

// `songs` maps a YouTube search to its top video.
async function desk(t, { windows = [], config = {}, songs = {} } = {}) {
  const state = {
    windows,
    active: windows[0]?.id ?? "desktop",
    x: 500,
    y: 500,
    keys: [],
    clicks: [],
    // What Neon asked permission for.
    asked: [],
    started: [],
    opened: [],
    log: [],
    ended: [],
    fetched: [],
    // What Windows' own media controls were asked, and what they answer.
    controls: [],
    player: true,
    // Whether YouTube shows its Skip button.
    skippable: false,
    scrolled: [],
    // What is on screen: a new picture every time something changed, and
    // every time it is looked at while a video plays.
    changes: 1,
    playing: false,
    // How many tabs Chrome has.
    tabs: 2,
    // How often Neon looks before the address bar is open after Ctrl+L.
    bar: false,
    late: 0,
    // Neon's control reader is still starting.
    cold: false,
    frame: () =>
      "data:image/jpeg;base64," +
      Buffer.from(
        "screen " + (state.playing ? ++state.changes : state.changes),
      ).toString("base64"),
  };
  const front = () => state.windows.find((w) => w.id === state.active);
  // What Chrome does with an address: the front tab or a new one shows it.
  const show = (url) => {
    const { hostname, pathname, searchParams } = new URL(url);
    const title = pathname.startsWith("/watch")
      ? `${state.titles?.[searchParams.get("v")] || "Video"} - YouTube`
      : hostname === "www.youtube.com"
        ? (searchParams.get("search_query") || "") + " - YouTube"
        : searchParams.get("q")
          ? searchParams.get("q") + " - Google Search"
          : hostname;
    const win = chromeWindow(title.replace(/^ - /, ""));
    state.windows = [win, ...state.windows.filter((w) => w.id !== win.id)];
    state.active = win.id;
    state.changes++;
  };
  let typed = "",
    clipboard = "";
  const driver = {
    typing: () => false,
    typingWith: () => "",
    active: () => state.active,
    activeHeight: () => 700,
    move: ({ x, y }) => Object.assign(state, { x, y }),
    click({ x, y }, button) {
      state.clicks.push([x, y, button]);
      state.onClick?.();
    },
    key: (vk, down) => down && state.keys.push("vk" + vk.toString(16)),
    isWindow: (id) => state.windows.some((w) => w.id === id),
    scroll: async (dy) => {
      state.scrolled.push(dy);
      state.changes++;
    },
    press: (key) => {
      if (key === "primary+v") return driver.type(clipboard);
      state.keys.push(key);
      state.bar = key === "primary+l";
      if (key === "enter" && typed) show(typed);
      if (key === "primary+t") {
        state.tabs++;
        front().title = "New Tab - Google Chrome";
        state.changes++;
      }
      if (key === "primary+w") {
        state.changes++;
        if (--state.tabs) front().title = "Inbox - Gmail - Google Chrome";
        else {
          state.windows = state.windows.filter((w) => w.id !== state.active);
          state.active = state.windows[0]?.id ?? "desktop";
        }
      }
      typed = "";
    },
    type: (text) => {
      state.keys.push(text);
      typed += text;
      state.changes++;
    },
  };
  const launch = (name) => {
    state.opened.push(name);
    state.windows = [
      { id: name, app: name + ".exe", name, title: name },
      ...state.windows,
    ];
    state.active = name;
    state.changes++;
  };
  const ipcMain = new EventEmitter();
  ipcMain.handle = () => {};
  const bounds = { x: 0, y: 0, width: 1000, height: 1000 };
  const filename = require.resolve("../app/main");
  const load = createRequire(filename);
  const mocks = {
    electron: {
      app: {
        requestSingleInstanceLock: () => false,
        quit() {},
        on() {},
        getName: () => "Neon",
        getPreferredSystemLanguages: () => ["en-IN"],
      },
      ipcMain,
      globalShortcut: {
        register: () => true,
        unregister() {},
        isRegistered: () => false,
      },
      safeStorage: { isEncryptionAvailable: () => false },
      shell: { openExternal: async (url) => state.opened.push(url) },
      net: {
        fetch: async (url) => {
          state.fetched.push(url);
          const query = new URL(url).searchParams.get("search_query");
          const [id, title] = songs[query.toLowerCase()] || [];
          return {
            ok: true,
            text: async () =>
              id
                ? `{"videoRenderer":{"videoId":"${id}","thumbnail":{},"title":{"runs":[{"text":"${title}"}]}}}`
                : "<html>",
          };
        },
      },
      screen: {
        getPrimaryDisplay: () => ({ bounds, workArea: bounds }),
        getCursorScreenPoint: () => ({ x: state.x, y: state.y }),
        dipToScreenPoint: (point) => point,
        dipToScreenRect: (_, rect) => rect,
      },
    },
    "node:child_process": {
      ...require("node:child_process"),
      spawn: (file) => {
        const child = Object.assign(new EventEmitter(), { unref() {} });
        launch(file.replace(/\.exe$/, ""));
        setImmediate(() => child.emit("spawn"));
        return child;
      },
      // app/media.ps1
      execFile: (file, args, options, done) => {
        const asked = args.slice(args.indexOf("-Do") + 1);
        state.controls.push(asked.join(" "));
        setImmediate(() =>
          done(
            null,
            asked[0] === "volume"
              ? `VOLUME ${asked[1] === "-Set" ? asked[2] : 50} MUTED ${asked[2] === "on" ? "True" : "False"}`
              : !state.player
                ? "NONE"
                : asked[0] === "pause"
                  ? "MEDIA Paused"
                  : "MEDIA Playing",
          ),
        );
      },
    },
    koffi: { address: (h) => h, load: () => ({ func: () => () => 0 }) },
    "./native": driver,
    "./updates": { Updates: class {} },
    "./paste": {
      settle: async () => {},
      paste: async (text, { beforeSend, send }) => {
        await beforeSend?.();
        clipboard = text;
        await send();
      },
    },
    "./background-click": {
      createBackgroundClicker: () => ({
        ready: true,
        warm() {},
        close() {},
        skipAd: async () => state.skippable && "Skip",
      }),
    },
    "./password-mask": {
      createPasswordScanner: () => null,
      within: () => false,
    },
    "./neon": {
      ...load("./neon"),
      startChrome: async (args = []) => {
        state.started.push(args);
        show(args.at(-1) || "https://www.google.com/");
      },
    },
    "./windows-apps": {
      ...windowsApps,
      refreshApplications() {},
      openWindowsApp: async (name) => launch(name),
    },
    "./desktop-state": {
      ...desktopState,
      Desktop: class {
        cache = null;
        fresh = async () => {
          const list = [
            ...state.windows.filter((w) => w.id === state.active),
            ...state.windows.filter((w) => w.id !== state.active),
          ];
          this.cache = { at: performance.now(), list };
          return list;
        };
        list = () => this.fresh();
        findSite = async (url) =>
          desktopState.findSite(await this.fresh(), url, "win32");
        findApp = async (name) =>
          desktopState.findApp(await this.fresh(), name, "win32");
        findWindow = async (words) =>
          desktopState.findWindow(await this.fresh(), words);
        focus = async (w) => {
          state.active = w.id;
          state.changes++;
          return true;
        };
        describe = async () => "";
      },
    },
    "./controls/platform": {
      platformAccess: () => ({
        close() {},
        run: async (method, { point } = {}) =>
          method === "editing" ? !!state.editing?.(point) : null,
      }),
    },
    "./controls/front": {
      frontApp: () => ({ id: front()?.app || "explorer.exe" }),
    },
    "./controls/windows": {
      tabReader: () => ({
        prepare() {},
        ready: () => !state.cold,
        // A page that is still loading lets the address bar open late.
        read: async (probe) => ({
          tabs: [],
          address:
            probe === "address" && state.bar && --state.late < 0 ? "bar" : null,
        }),
      }),
    },
    "./controls/review": {
      ...load("./controls/review"),
      patchMatches: (a, b) => a === b,
      approve: async () => true,
    },
    "./visual-target": {
      ...visualTarget,
      identify: (...args) => visualTarget.identify(...args, state.zoom),
    },
    "./gemini": {
      Gemini: class extends Gemini {
        constructor(key, callbacks) {
          super(key, callbacks, Socket);
        }
      },
    },
    "node:timers/promises": {
      setTimeout: (ms, value) => real(Math.min(ms, 1), value),
    },
  };
  const boot = compileFunction(
    readFileSync(filename, "utf8") +
      `\nconfig = { provider: "gemini", reviewMode: "never", language: "auto", ...options };
      bar = { isDestroyed: () => false, isFocused: () => false, webContents: { send() {} } };
      visibility = { park: () => false, restore() {} };
      hub = { notify() {}, acknowledge() {}, occupied: () => false };
      activity = (line) => state.log.push(line);
      finish = (message, kind) => { state.ended.push([message, kind]); busy = false; };
      stop = (message) => state.ended.push([message, "stopped"]);
      grab = async () => state.frame();
      arm = () => {};
      watchEscape = () => {};
      guard.delay = async () => {};
      guard.approve = async ({ step }) => !!state.asked.push(step.target);
      voice = true;
      return { bot: connect(true), spokenDesktop, stopAds };`,
    ["require", "process", "state", "options", "__dirname"],
    { filename },
  );
  const { bot, spokenDesktop, stopAds } = boot(
    (name) => mocks[name] ?? load(name),
    {
      platform: "win32",
      env: { GEMINI_API_KEY: "google-test" },
      argv: [],
      execPath: "C:\\Neon\\Neon.exe",
    },
    state,
    config,
    dirname(filename),
  );
  t.after(() => {
    bot.close();
    stopAds();
  });
  const ready = bot.voiceReady();
  const ws = bot.ws;
  ws.readyState = 1;
  ws.emit("open");
  ws.message({ setupComplete: {} });
  await ready;
  bot.audio(Buffer.alloc(640));
  await settle(5);
  // One thing the person says, in the pieces Google sends, and what the AI
  // makes of it: steps to run, "" for a reply without any, or nothing yet.
  let calls = 0;
  const answered = () => ws.sent.filter((m) => m.toolResponse).length;
  const say = async (text, steps) => {
    const before = answered();
    ws.message({ voiceActivity: { type: "ACTIVITY_START" } });
    for (const word of text.match(/\s*\S+/g))
      ws.message({ serverContent: { inputTranscription: { text: word } } });
    ws.message({ voiceActivity: { type: "ACTIVITY_END" } });
    if (steps) await ai(steps, before);
    else {
      if (steps === "") ws.message({ serverContent: { turnComplete: true } });
      for (let i = 0; bot.turn && i < 200; i++) await settle(15);
    }
  };
  // Steps the AI asks for, and what it hears back.
  const ai = async (steps, before = answered()) => {
    ws.message({
      toolCall: {
        functionCalls: [
          { id: "call" + ++calls, name: "desktop", args: { steps } },
        ],
      },
    });
    for (let i = 0; answered() === before && i < 200; i++) await settle(15);
    await settle(15);
    return ws.sent
      .findLast((m) => m.toolResponse)
      .toolResponse.functionResponses.at(-1).response.output;
  };
  return Object.assign(state, { bot, ws, say, ai, spokenDesktop });
}

test("a song said in a whole sentence plays at once, spelled as the AI heard it", async (t) => {
  const pc = await desk(t, {
    songs: { "ghost by cheema y": ["GhostCheema", "Ghost - Cheema Y"] },
  });
  await pc.say("So play Ghost by Chima why on YouTube in Chrome browser.", [
    { action: "play_song", text: "Ghost by Cheema Y", effect: "none" },
  ]);
  assert.deepEqual(pc.started, [
    ["--new-tab", "https://www.youtube.com/watch?v=GhostCheema"],
  ]);
  assert.deepEqual(pc.ended.at(-1), [
    "Playing “Ghost by Cheema Y” on YouTube",
    "done",
  ]);
});

// A picture the AI has seen, as Google gets one every second.
const look = (pc) => pc.bot.screen.update();

test("a wrong song is corrected in the tab that is playing", async (t) => {
  const pc = await desk(t, {
    songs: {
      goose: ["GooseSong01", "Goose"],
      "ghost by gima ashi": ["GhostGima01", "Ghost - Gima Ashi"],
    },
  });
  // The AI answered in words only. What was heard is enough.
  await pc.say("Play goose.", "");
  assert.deepEqual(pc.started, [
    ["--new-tab", "https://www.youtube.com/watch?v=GooseSong01"],
  ]);
  await pc.say("No, no, no. Ghost by Gima Ashi.", "");
  // The same tab: address bar, address, Enter. No second tab.
  assert.equal(pc.started.length, 1);
  assert.deepEqual(pc.keys.slice(-3), [
    "primary+l",
    "https://www.youtube.com/watch?v=GhostGima01",
    "enter",
  ]);
  assert.equal(pc.ended.at(-1)[0], "Playing “Ghost by Gima Ashi” on YouTube");
});

test("a no to the song that plays, then the right one, plays the right one", async (t) => {
  const pc = await desk(t, {
    songs: { "ghost by cheema y": ["GhostCheema", "Ghost - Cheema Y"] },
  });
  await pc.say(
    "I'm not tell you to play this video. I am tell said you. To play Ghost by Chima Y.",
    [{ action: "play_song", text: "Ghost by Cheema Y", effect: "none" }],
  );
  assert.deepEqual(pc.started, [
    ["--new-tab", "https://www.youtube.com/watch?v=GhostCheema"],
  ]);
  // A plain no does nothing at all.
  await pc.say("Don't play this.", [
    { action: "play_song", text: "Ghost", effect: "none" },
  ]);
  assert.equal(pc.started.length, 1);
});

test("Open YouTube works with no word from the AI, and only once", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  await pc.say("Open YouTube.");
  assert.deepEqual(pc.started, [["--new-tab", "https://www.youtube.com/"]]);
  assert.deepEqual(pc.ended.at(-1), ["Opened YouTube", "done"]);
  await pc.say("So, now open YouTube please.");
  assert.equal(pc.started.length, 1);
  assert.deepEqual(pc.ended.at(-1), ["Opened YouTube", "done"]);
  assert.deepEqual(pc.keys, []);
});

test("Open YouTube next to a video opens the start page and lets it play", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  await pc.say("Open YouTube.");
  assert.deepEqual(pc.started, [["--new-tab", "https://www.youtube.com/"]]);
  assert.deepEqual(pc.keys, []);
});

test("sites, new Google files and searches open in one step", async (t) => {
  const pc = await desk(t);
  for (const [said, url] of [
    ["Go to amazon.in", "https://www.amazon.in/"],
    ["make a google form", "https://forms.new/"],
    ["Okay, create a new Google sheet", "https://sheets.new/"],
  ]) {
    await pc.say(said);
    assert.deepEqual(pc.started.at(-1), ["--new-tab", url], said);
  }
  // The AI heard the name better than the transcript.
  await pc.say("Search YouTube for sidhu moose wala.", [
    { action: "web_search", text: "youtube: Sidhu Moosewala", effect: "none" },
  ]);
  assert.match(
    pc.started.at(-1)[1],
    /youtube\.com\/results\?search_query=Sidhu%20Moosewala$/,
  );
});

test("the wake word or a scrap never opens or clicks anything", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  for (const [said, step] of [
    ["Hey Neon", { action: "open", text: "notepad", effect: "none" }],
    ["Hey Leon.", { action: "open", text: "chrome", effect: "none" }],
    ["Now", { action: "click", x: 300, y: 300, target: "New", effect: "none" }],
    ["Any on.", { action: "press", text: "enter", effect: "none" }],
  ]) {
    await pc.say(said, [step]);
    const { output } = pc.ws.sent
      .findLast((m) => m.toolResponse)
      .toolResponse.functionResponses.at(-1).response;
    assert.match(output, /^Nothing was done: only/, said);
    pc.ws.message({ serverContent: { turnComplete: true } });
  }
  assert.deepEqual(
    [pc.opened, pc.started, pc.clicks, pc.keys],
    [[], [], [], []],
  );
});

test("the AI opens the app a task needs, or the one that was named", async (t) => {
  const pc = await desk(t);
  await pc.say("Write a short poem about rain", [
    { action: "open", text: "notepad", effect: "none" },
  ]);
  assert.deepEqual(pc.opened, ["notepad"]);
  await pc.say("Paint mein ek ghar banao", [
    { action: "open", text: "paint", effect: "none" },
  ]);
  assert.deepEqual(pc.opened, ["notepad", "paint"]);
});

test("one click without a visible change doesn't end the task", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  await pc.say("Find the newest invoice and open it", [
    { action: "click", x: 300, y: 300, effect: "none" },
  ]);
  assert.equal(pc.clicks.length, 1);
  // Nothing changed on screen. Another way is still open to the AI.
  await pc.ai([{ action: "press", text: "primary+f", effect: "none" }]);
  assert.deepEqual(pc.keys, ["primary+f"]);
});

test("Neon types and presses Enter while a video plays or prices move", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  // Every look at the screen is a different picture from now on.
  pc.playing = true;
  await pc.say("Write a nice comment under this video", [
    { action: "type", text: "Love this song", effect: "none" },
    { action: "press", text: "enter", effect: "none" },
  ]);
  assert.deepEqual(pc.keys, ["Love this song", "enter"]);
});

test("what someone asks Neon to type goes in while a video plays", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  pc.playing = true;
  await pc.say("Type hello from Neon", "");
  assert.deepEqual(pc.ended.at(-1), ["Done", "done"]);
  await pc.say("Press enter", "");
  await pc.say("Reload the page", "");
  assert.deepEqual(pc.ended.at(-1), ["Page reloaded", "done"]);
  assert.deepEqual(pc.keys, ["hello from Neon", "enter", "f5"]);
});

test("the next song goes into the tab that plays one now", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  pc.playing = true;
  await pc.say("Search YouTube for lofi beats", "");
  assert.deepEqual(pc.keys, [
    "primary+l",
    "https://www.youtube.com/results?search_query=lofi%20beats",
    "enter",
  ]);
  assert.deepEqual(pc.started, []);
});

test("a page that is still loading never swallows the next address", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("YouTube")] });
  const url = "https://www.youtube.com/results?search_query=lofi%20beats";
  pc.late = 7;
  await pc.say("Search YouTube for lofi beats", "");
  assert.deepEqual(pc.keys, ["primary+l", url, "enter"]);
  assert.equal(pc.late, -1);
  assert.deepEqual(pc.started, []);
  // It never opens. A new tab does.
  pc.keys.length = 0;
  pc.late = Infinity;
  await pc.say("Search YouTube for lofi beats", "");
  assert.deepEqual(pc.keys, ["primary+l"]);
  assert.deepEqual(pc.started, [["--new-tab", url]]);
  // Nobody waits for a reader that has yet to start.
  pc.started.length = pc.keys.length = 0;
  pc.cold = true;
  await pc.say("Search YouTube for lofi beats", "");
  assert.deepEqual(pc.keys, ["primary+l", url, "enter"]);
  assert.deepEqual(pc.started, []);
  pc.cold = false;
  // The AI hears what happened to its own steps.
  pc.keys.length = 0;
  await pc.say("Take me to the page with my orders", [
    { action: "press", text: "ctrl+l", effect: "none" },
    { action: "type", text: "example.com/orders", effect: "none" },
    { action: "press", text: "enter", effect: "none" },
  ]);
  assert.deepEqual(pc.keys, ["ctrl+l"]);
});

test("a voice turn ends when Google closed the one with the steps early", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  const { ws, bot } = pc;
  const answered = () => ws.sent.some((m) => m.toolResponse);
  ws.message({ voiceActivity: { type: "ACTIVITY_START" } });
  ws.message({
    serverContent: { inputTranscription: { text: "Write my city here" } },
  });
  ws.message({ voiceActivity: { type: "ACTIVITY_END" } });
  ws.message({
    toolCall: {
      functionCalls: [
        {
          id: "city",
          name: "desktop",
          args: { steps: [{ action: "type", text: "Pune", effect: "none" }] },
        },
      ],
    },
  });
  // The steps still wait for the last words when this comes.
  ws.message({ serverContent: { turnComplete: true } });
  for (let i = 0; !answered() && i < 200; i++) await settle(15);
  assert.deepEqual(pc.keys, ["Pune"]);
  assert.ok(bot.turn);
  // Nothing more to say.
  ws.message({ serverContent: { turnComplete: true } });
  await settle(15);
  assert.equal(bot.turn, null);
  assert.equal(pc.ended.length, 1);
});

test("keys chosen from an old picture never go to a window that came up since", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  await look(pc);
  pc.windows = [
    { id: "bank", app: "bank.exe", name: "Bank", title: "Transfer" },
    ...pc.windows,
  ];
  pc.active = "bank";
  await pc.say("Write my name in the search box", [
    { action: "type", text: "Asha", effect: "none" },
  ]);
  assert.deepEqual(pc.keys, []);
  // The answer came with a new picture. The AI has seen this window now.
  await pc.ai([{ action: "type", text: "Asha R", effect: "none" }]);
  assert.deepEqual(pc.keys, ["Asha R"]);
});

test("everyday commands run the moment they are said, whatever is said around them", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  await pc.say("Okay, now go back please.");
  assert.deepEqual(pc.keys, ["alt+left"]);
  await pc.say("Open new tab new one.");
  assert.deepEqual(pc.keys, ["alt+left", "primary+t"]);
  assert.deepEqual(pc.ended.at(-1), ["New tab opened", "done"]);
  await pc.say("So open Notepad.");
  assert.deepEqual(pc.opened, ["notepad"]);
  assert.deepEqual(pc.ended.at(-1), ["Opened Notepad", "done"]);
  // One word alone may come from a video nearby. The AI decides.
  assert.equal(pc.spokenDesktop("cut"), undefined);
  assert.equal(pc.spokenDesktop("open the sky")?.kind, undefined);
});

test("tabs close and open, and pages reload, with keys and no word from the AI", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  pc.playing = true;
  await pc.say("Close Chrome browser's tab.", "");
  assert.deepEqual(pc.keys, ["primary+w"]);
  assert.deepEqual(pc.ended.at(-1), ["Closed 1 tab", "done"]);
  await pc.say("So now reload the page.");
  assert.deepEqual(pc.keys, ["primary+w", "f5"]);
  await pc.say("Reopen the closed tab", "");
  await pc.say("Go to the bottom", "");
  assert.deepEqual(pc.keys.slice(2), ["primary+shift+t", "ctrl+end"]);
  // The last tab takes the window with it.
  pc.tabs = 1;
  await pc.say("close this tab", "");
  assert.deepEqual(pc.windows, []);
  assert.equal(pc.ended.at(-1)[1], "done");
});

test("one word controls what plays, and nothing else", async (t) => {
  const pc = await desk(t, {
    windows: [
      chromeWindow("(2) Ghost - YouTube"),
      { id: "sheet", app: "excel.exe", name: "Excel", title: "Budget" },
    ],
  });
  for (const [said, asked, answer] of [
    ["Pause", "pause", "Paused"],
    ["Resume.", "play", "Playing"],
    ["Next", "next", "Next track"],
    ["Turn off the music", "pause", "Paused"],
    ["Volume 40 percent", "volume -Set 40", "Volume 40%"],
  ]) {
    await pc.say(said);
    assert.equal(pc.controls.at(-1), asked, said);
    assert.equal(pc.ended.at(-1)[0], answer, said);
  }
  const before = pc.controls.length;
  pc.active = "sheet";
  await pc.say("Next", "");
  assert.equal(pc.controls.length, before);
});

test("Skip the ad presses YouTube's button, or waits for it", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  await pc.say("Skip the ad please");
  assert.match(pc.ended.at(-1)[0], /^No Skip button yet/);
  pc.skippable = true;
  await pc.say("ad hatao");
  assert.deepEqual(pc.ended.at(-1), ["Skipped the ad", "done"]);
});

test("a search goes to the site that was named", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  for (const [said, url] of [
    [
      "Search Amazon for running shoes",
      "https://www.amazon.in/s?k=running%20shoes",
    ],
    [
      "Google Nifty 50 today",
      "https://www.google.com/search?q=nifty%2050%20today",
    ],
    [
      "petrol pump Google Maps par dikhao",
      "https://www.google.com/maps/search/petrol%20pump",
    ],
  ]) {
    await pc.say(said, "");
    assert.equal(pc.started.at(-1).at(-1), url, said);
  }
});

test("hands-free, words read from the screen are clicked without a question", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Plan")] });
  pc.zoom = async () => ({ x: 300, y: 400 });
  await pc.say("Click on approve plan", "");
  assert.deepEqual(pc.clicks, [[300, 400, "left"]]);
  assert.deepEqual(pc.asked, []);
  // Nothing visible happened, so the person says it again. It is done again.
  await pc.say("Click on approve plan", "");
  assert.equal(pc.clicks.length, 2);
  // Paying and erasing ask in every mode.
  await pc.say("Click on delete account", "");
  assert.deepEqual(pc.asked, ["delete account"]);
});

test("a hand resting on the mouse doesn't stop a click, moving it does", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  const click = { action: "click", target: "Compose", x: 300, y: 400 };
  const { frame } = pc;
  let nudge = 1;
  pc.frame = () => {
    pc.x += nudge;
    return frame();
  };
  pc.onClick = () => pc.changes++;
  await pc.say("Click on compose", [{ ...click, effect: "none" }]);
  assert.deepEqual(pc.clicks, [[300, 400, "left"]]);
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle();
  nudge = 40;
  await pc.say("Click on compose again", [{ ...click, effect: "none" }]);
  assert.equal(pc.clicks.length, 1);
  assert.match(pc.log.join("\n"), /took over: the mouse moved from/);
});

test("in background mode the mouse can move on, and the click still lands", async (t) => {
  const pc = await desk(t, {
    windows: [chromeWindow("Inbox")],
    config: { backgroundMode: true },
  });
  const { frame } = pc;
  pc.frame = () => {
    pc.x += 40;
    return frame();
  };
  pc.onClick = () => pc.changes++;
  await pc.say("Click on compose", [
    { action: "click", target: "Compose", x: 300, y: 400, effect: "none" },
  ]);
  assert.deepEqual(pc.clicks, [[300, 400, "left"]]);
  assert.doesNotMatch(pc.log.join("\n"), /took over/);
  // Neon gives the pointer back to where the hand has it.
  assert.ok(pc.x >= 540 && pc.y === 500, `${pc.x},${pc.y}`);
});

test("a button without a name is clicked where the AI sees it", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  const click = {
    action: "click",
    target: "Compose",
    x: 300,
    y: 400,
    effect: "none",
  };
  // The AI pointed at it right away.
  await pc.say("Click on compose", [click]);
  assert.deepEqual(pc.clicks, [[300, 400, "left"]]);
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle();
  // It only talked. Neon shows it the screen and asks for the place.
  pc.onClick = () => pc.changes++;
  await pc.say("Press the settings button", "");
  assert.equal(pc.clicks.length, 1);
  assert.match(JSON.stringify(pc.ws.sent), /no control named .{0,4}settings/);
  await pc.ai([{ ...click, target: "Settings", x: 700, y: 100 }]);
  assert.deepEqual(pc.clicks.at(-1), [700, 100, "left"]);
});

// Google closes the turn that asked for the steps first, then the answer.
test("a click into a text box counts, though only the cursor blinks there", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Compose Mail - Gmail")] });
  const at = [];
  pc.editing = (point) => at.push([point.x, point.y]);
  await pc.say("Write the subject", [
    { action: "click", target: "Subject", x: 300, y: 400, effect: "none" },
    { action: "type", text: "Leave tomorrow", effect: "none" },
  ]);
  assert.deepEqual(at, [[300, 400]]);
  assert.deepEqual(pc.keys, ["Leave tomorrow"]);
  pc.ws.message({ serverContent: { turnComplete: true } });
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle();
  assert.equal(pc.bot.turn, null);
  assert.doesNotMatch(pc.ended.at(-1)[0], /confirm/);
});

test("a click that did nothing is not the end of the request", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Compose Mail - Gmail")] });
  const click = { action: "click", target: "Subject", x: 300, y: 400 };
  const typed = { action: "type", text: "Leave tomorrow", effect: "none" };
  const output = await pc.say("Write the subject", [click, typed]);
  assert.deepEqual(pc.keys, []);
  // The AI gives up here. It is asked to go on, once.
  pc.ws.message({ serverContent: { turnComplete: true } });
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle(40);
  assert.ok(pc.bot.turn, output);
  assert.match(JSON.stringify(pc.ws.sent.at(-1)), /no visible effect/);
  await pc.ai([{ action: "press", text: "tab", effect: "none" }, typed]);
  assert.deepEqual(pc.keys, ["tab", "Leave tomorrow"]);
  pc.ws.message({ serverContent: { turnComplete: true } });
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle(40);
  assert.equal(pc.bot.turn, null);
});

test("a mail draft opens written, and a promise alone does not end the request", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Inbox")] });
  const mail = { action: "gmail_compose", text: "surbi@example.org" };
  await pc.say("Draft a mail to surbi at example dot org that I am on leave", [
    { ...mail, effect: "none" },
  ]);
  const promise = {
    serverContent: {
      outputTranscription: { text: "I'm setting up your email draft." },
    },
  };
  pc.ws.message(promise);
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle(40);
  assert.ok(pc.bot.turn);
  assert.match(JSON.stringify(pc.ws.sent.at(-1)), /not finished/);
  await pc.ai([
    {
      ...mail,
      subject: "On leave",
      body: "Hi,\nI am on leave.",
      effect: "none",
    },
  ]);
  const { searchParams } = new URL(pc.started.at(-1).at(-1));
  assert.equal(searchParams.get("su"), "On leave");
  assert.equal(searchParams.get("body"), "Hi,\nI am on leave.");
  // Only once: then its answer stands.
  pc.ws.message(promise);
  pc.ws.message({ serverContent: { turnComplete: true } });
  await settle(40);
  assert.equal(pc.bot.turn, null);
});

test("closing the tab of the site in front needs no close button", async (t) => {
  const pc = await desk(t, { windows: [chromeWindow("Ghost - YouTube")] });
  await pc.say("Close the YouTube tab", [
    { action: "close_tab", text: "title:YouTube", effect: "none" },
  ]);
  assert.deepEqual(pc.keys, ["primary+w"]);
  assert.equal(pc.tabs, 1);
});
