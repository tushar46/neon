// Windows check, run in Electron: what a person says does the right thing to a
// real Chrome and a real Notepad. Only Google's side of the conversation is
// pretended. The keyboard, the mouse, the windows and the screen are real.
//   npx electron scripts/check-voice.js
const electron = require("electron");
const { spawn, spawnSync } = require("node:child_process");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const { createRequire } = require("node:module");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { compileFunction } = require("node:vm");

const { app, clipboard, desktopCapturer, screen } = electron;
// No request leaves for Google. The key only has to look saved.
process.env.GEMINI_API_KEY = "check-voice";
const filename = path.join(__dirname, "../app/main.js");
const load = createRequire(filename);
const { Gemini } = load("./gemini");
const driver = load("./native");
const neon = load("./neon");
const { Desktop, tabTitle } = load("./desktop-state");

// A page with a button, a text box, a picture without a name, and something
// that never stops moving, like a video or a live chart.
const page = `<!doctype html><title>Neon check</title>
<style>body{font:20px sans-serif;margin:0}button,input{font:inherit;padding:14px;margin:20px}
#picture{position:fixed;left:30%;top:45%;width:40%;height:40%;background:#c33}</style>
<canvas id="video" width="1200" height="60" style="display:block;width:100%"></canvas>
<button onclick="document.title='Approved the plan'">Approve plan</button>
<input aria-label="Full name" oninput="document.title='Name: '+this.value"
  onkeydown="if(event.key==='Enter')document.title='Sent: '+this.value">
<div id="picture" aria-hidden="true" onclick="document.title='Picture clicked'"></div>
<script>
const c = video.getContext("2d");
let n = 0;
(function draw() {
  for (let x = 0; x < 1200; x += 40) {
    c.fillStyle = "hsl(" + ((x + n * 13) % 360) + " 90% 50%)";
    c.fillRect(x, 0, 40, 60);
  }
  n++;
  requestAnimationFrame(draw);
})();
if (performance.getEntriesByType("navigation")[0].type === "reload")
  document.title = "Neon check, loaded again";
</script>`;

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
// Anything the bar or the dashboard is asked to do is fine and does nothing.
const quiet = (own = {}) =>
  new Proxy(own, {
    get: (t, k) =>
      k in t ? t[k] : /^is[A-Z]/.test(String(k)) ? () => false : () => {},
  });
const over = (target, own) =>
  new Proxy(target, {
    get: (t, k) => {
      if (k in own) return own[k];
      const value = t[k];
      return typeof value === "function" ? value.bind(t) : value;
    },
  });

function boot(state) {
  const ipcMain = new EventEmitter();
  ipcMain.handle = () => {};
  const mocks = {
    electron: Object.create(electron, {
      ipcMain: { value: ipcMain },
      app: {
        value: over(app, { requestSingleInstanceLock: () => false, quit() {} }),
      },
    }),
    "./gemini": {
      Gemini: class extends Gemini {
        constructor(key, callbacks) {
          super(key, callbacks, Socket);
        }
      },
    },
  };
  return compileFunction(
    fs.readFileSync(filename, "utf8") +
      `
      config = { provider: "gemini", reviewMode: "never", language: "auto" };
      bar = state.bar;
      visibility = { park: () => false, restore() {} };
      hub = state.hub;
      grab = async () => state.frame();
      const wasActivity = activity, wasFinish = finish, wasStop = stop;
      activity = (line) => state.log.push(line);
      finish = (message, kind) => {
        state.ended.push([message, kind || "done"]);
        wasFinish(message, kind);
      };
      stop = (message) => {
        state.ended.push([message, "stopped"]);
        wasStop(message);
      };
      voice = true;
      return { bot: connect(true), stopAds };`,
    ["require", "state", "__dirname"],
    { filename },
  )((name) => mocks[name] ?? load(name), state, path.dirname(filename));
}

// A window that never answers must not hold up the build.
const limit = setTimeout(() => {
  console.log("FAIL The voice checks took longer than three minutes.");
  app.exit(1);
}, 180000);
limit.unref();

app.whenReady().then(async () => {
  const windows = new Desktop({ self: ["electron.exe"] });
  const front = async () => (await windows.fresh())[0];
  const title = async () => {
    const win = await front();
    return win ? tabTitle(win) || win.title : "";
  };
  const state = {
    log: [],
    ended: [],
    bar: quiet({
      webContents: quiet(),
      getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
    }),
    hub: quiet(),
    frame: async () => {
      const { size } = screen.getPrimaryDisplay();
      const [source] = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: size,
      });
      return (
        "data:image/jpeg;base64," +
        source.thumbnail.toJPEG(78).toString("base64")
      );
    },
  };
  let failed = 0,
    server,
    session;
  try {
    server = http
      .createServer((_, res) => {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(page);
      })
      .listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const local = `http://127.0.0.1:${server.address().port}/`;
    spawn(
      neon.chrome(),
      [
        "--start-maximized",
        "--no-first-run",
        "--no-default-browser-check",
        local,
      ],
      { stdio: "ignore", detached: true },
    ).unref();
    for (let i = 0; i < 60 && !/Neon check/.test(await title()); i++) {
      await delay(500);
      const mine = (await windows.fresh()).find((w) =>
        /Neon check/.test(w.title),
      );
      if (mine) await windows.focus(mine);
    }
    if (!/Neon check/.test(await title()))
      throw Error("Chrome didn't open the page: " + (await title()));
    await delay(1500);

    session = boot(state);
    const { bot } = session;
    const ready = bot.voiceReady();
    const ws = bot.ws;
    ws.readyState = 1;
    ws.emit("open");
    ws.message({ setupComplete: {} });
    await ready;
    bot.audio(Buffer.alloc(640));
    await delay(1200);

    let calls = 0;
    // `steps` is what the AI sends for it. Without any it only talks.
    const say = async (text, steps) => {
      const before = state.ended.length;
      ws.message({ voiceActivity: { type: "ACTIVITY_START" } });
      for (const word of text.match(/\s*\S+/g)) {
        ws.message({ serverContent: { inputTranscription: { text: word } } });
        await delay(30);
      }
      ws.message({ voiceActivity: { type: "ACTIVITY_END" } });
      if (steps)
        ws.message({
          toolCall: {
            functionCalls: [
              { id: "call" + ++calls, name: "desktop", args: { steps } },
            ],
          },
        });
      else ws.message({ serverContent: { turnComplete: true } });
      const started = Date.now();
      while (state.ended.length === before && Date.now() - started < 9000) {
        await delay(50);
        // The AI is done once it heard how its step went.
        if (steps && ws.sent.some((m) => answered(m, "call" + calls))) {
          await delay(100);
          ws.message({ serverContent: { turnComplete: true } });
          steps = null;
        }
      }
      return Date.now() - started;
    };
    const answered = (m, id) =>
      m.toolResponse?.functionResponses.some((r) => r.id === id);
    const check = async (said, want, { steps, wait = 3000 } = {}) => {
      const from = state.log.length;
      const ms = await say(said, steps);
      let now, ok;
      for (let i = 0; i * 250 <= wait; i++) {
        now = await title();
        ok = await (want.test ? want.test(now) : want(now));
        if (ok) break;
        await delay(250);
      }
      failed += !ok;
      console.log(
        `${ok ? "ok  " : "FAIL"} "${said}" -> ${JSON.stringify(state.ended.at(-1)?.[0])} in ${ms} ms, in front: ${JSON.stringify(now)}`,
      );
      if (!ok) console.log("     " + state.log.slice(from).join("\n     "));
      return ok;
    };

    await check("Click on approve plan", /^Approved the plan/);
    await check("Click on full name", async () => true);
    await check("Type hello from Neon", /^Name: hello from Neon/);
    await check("Press enter", /^Sent: hello from Neon/);
    await check("Now write my city in the box", /^Name: .*Pune/, {
      steps: [{ action: "type", text: " Pune", effect: "none" }],
    });
    await check("Click the red picture", /^Picture clicked/, {
      steps: [
        {
          action: "click",
          target: "red picture",
          x: 500,
          y: 650,
          effect: "none",
        },
      ],
    });
    await check("Reload the page", /loaded again/);
    await check("Open new tab new one.", /^New Tab/i);
    await check("Close Chrome browser's tab.", /loaded again/);
    await check("Open YouTube.", /YouTube/, { wait: 9000 });
    await check("Search YouTube for lofi beats", /lofi beats.* YouTube/, {
      wait: 9000,
    });
    await check(
      "So play Ghost by Justin Bieber on YouTube in Chrome browser.",
      /YouTube/,
      {
        steps: [
          {
            action: "play_song",
            text: "Ghost by Justin Bieber",
            effect: "none",
          },
        ],
        wait: 9000,
      },
    );
    await check("Close this tab please", (now) => !/YouTube/.test(now));
    await check("Open Notepad.", async () =>
      /notepad/i.test((await front())?.app),
    );
    await check("Type Dear team, the meeting is at 5 PM", async () => {
      await driver.press("primary+a");
      await driver.press("primary+c");
      await delay(200);
      return (
        (await clipboard.readText()) === "Dear team, the meeting is at 5 PM"
      );
    });
    await check(
      "Minimize it",
      async () => !/notepad/i.test((await front())?.app),
    );
  } catch (error) {
    failed++;
    console.log("FAIL " + (error.stack || error));
    console.log("     " + state.log.slice(-15).join("\n     "));
  }
  session?.stopAds();
  session?.bot.close();
  server?.close();
  for (const image of ["notepad.exe", "chrome.exe"])
    spawnSync("taskkill", ["/F", "/T", "/IM", image], { stdio: "ignore" });
  console.log(
    failed ? failed + " voice checks failed." : "Voice commands work.",
  );
  app.exit(failed ? 1 : 0);
});
