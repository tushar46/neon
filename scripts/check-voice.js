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
const os = require("node:os");
const path = require("node:path");
const readline = require("node:readline");
const { setTimeout: delay } = require("node:timers/promises");
const { compileFunction } = require("node:vm");
const { Worker } = require("node:worker_threads");

const { app, clipboard } = electron;
// No request leaves for Google. The key only has to look saved.
process.env.GEMINI_API_KEY = "check-voice";
const filename = path.join(__dirname, "../app/main.js");
const load = createRequire(filename);
const { Gemini } = load("./gemini");
const driver = load("./native");
const neon = load("./neon");
const { Desktop, tabTitle } = load("./desktop-state");

// Printed at once, also when something blocks this process right after.
const say = (line) => fs.writeSync(1, line + "\n");
const started = Date.now();

// A page with a button, a text box, a picture without a name, something that
// never stops moving, like a video or a live chart, and Gmail's Send button
// after a very long list.
const page = `<!doctype html><title>Neon check</title>
<style>body{font:20px sans-serif;margin:0}button,input{font:inherit;padding:14px;margin:20px}
.mail{position:fixed;left:4vw;width:20vw;height:14vh;margin:0;box-sizing:border-box;background:#fff;border:1px solid;outline:0;caret-color:transparent}
#picture{position:fixed;left:30%;top:45%;width:40%;height:40%;background:#c33}</style>
<canvas id="video" width="1200" height="60" style="display:block;width:100%"></canvas>
<button onclick="document.title='Approved the plan'">Approve plan</button>
<input aria-label="Full name" oninput="document.title='Name: '+this.value"
  onkeydown="if(event.key==='Enter')document.title='Sent: '+this.value">
<input class="mail" style="top:43vh" aria-label="Subject"
  oninput="document.title='Subject: '+this.value">
<div role="textbox" contenteditable aria-label="Message Body" class="mail" style="top:63vh"
  oninput="document.title='Message: '+this.innerText"></div>
<div id="picture" aria-hidden="true" onclick="document.title='Picture clicked'"></div>
<div id="list"></div>
<button style="position:fixed;right:0;bottom:0" aria-label="Send &#x202a;(Ctrl-Enter)&#x202c;"
  onclick="document.title='Mail sent'">Send</button>
<script>
for (let i = 0; i < 1500; i++)
  list.insertAdjacentHTML("beforeend", "<a href='#'>Story " + i + "</a> <button>Like</button> ");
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

// What is on screen, as a picture. Neon itself takes it in its bar's window.
const camera = spawn(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    String.raw`
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace W -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][W.Dpi]::SetProcessDPIAware()
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
while ($null -ne [Console]::In.ReadLine()) {
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $m = New-Object System.IO.MemoryStream
  $bmp.Save($m, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  [Console]::Out.WriteLine([Convert]::ToBase64String($m.ToArray()))
}`,
  ],
  { stdio: ["pipe", "pipe", "ignore"] },
);
const shots = readline.createInterface({ input: camera.stdout });
const waiting = [];
shots.on("line", (line) =>
  waiting.shift()?.("data:image/jpeg;base64," + line.trim()),
);
const picture = () =>
  new Promise((resolve) => {
    waiting.push(resolve);
    camera.stdin.write("\n");
  });

// What was on screen, small enough for the log.
const shot = async (name) => {
  const image = electron.nativeImage
    .createFromDataURL(await picture())
    .resize({ width: 900 });
  const text = image.toJPEG(45).toString("base64");
  for (let i = 0; i < text.length; i += 4000)
    say(`SHOT ${JSON.stringify(name)} ${text.slice(i, i + 4000)}`);
};

class Socket extends EventEmitter {
  static typed;
  readyState = 0;
  sent = [];
  constructor(...args) {
    super(...args);
    Socket.typed?.(this);
  }
  send(json) {
    this.sent.push(JSON.parse(json));
    this.onSend?.(this.sent.at(-1));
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
      visibility = state.visibility;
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
      return {
        bot: connect(true),
        stopAds,
        // The same app, with the request typed instead of said.
        typed: async (text) => {
          if (voice) {
            voice = false;
            live?.close();
            live = null;
          }
          await run(text);
        },
        resting: () => !busy && !chainTimer && !chain.length,
        connected: () => !!live,
      };`,
    ["require", "state", "__dirname"],
    { filename },
  )((name) => mocks[name] ?? load(name), state, path.dirname(filename));
}

// Close what this check opened, also when a window never answers.
function end(failed) {
  for (const image of ["notepad.exe", "chrome.exe"])
    spawnSync("taskkill", ["/F", "/T", "/IM", image], { stdio: "ignore" });
  say(failed ? failed + " voice checks failed." : "Voice commands work.");
  camera.kill();
  app.exit(failed ? 1 : 0);
}
setTimeout(() => {
  say("FAIL The voice checks took longer than three minutes.");
  end(1);
}, 180000).unref();
// Electron would show a message box and wait for a click on it.
for (const event of ["uncaughtException", "unhandledRejection"])
  process.on(event, (error) => {
    say("FAIL " + (error?.stack || error));
    end(1);
  });

// Where this process hangs, if it does.
if (process.env.NEON_CHECK_LOG) {
  const beat = new Int32Array(new SharedArrayBuffer(4));
  setInterval(() => Atomics.add(beat, 0, 1), 200).unref();
  new Worker(
    `const { workerData: beat } = require("node:worker_threads");
    const { Session } = require("node:inspector");
    const fs = require("node:fs");
    let last = -1, still = 0, told = false;
    setInterval(() => {
      const now = Atomics.load(beat, 0);
      still = now === last ? still + 1 : 0;
      last = now;
      if (still < 8 || told) return;
      told = true;
      fs.writeSync(1, "BLOCKED for 8 seconds\\n");
      const session = new Session();
      session.connectToMainThread();
      session.on("Debugger.paused", ({ params }) => {
        for (const f of params.callFrames.slice(0, 12))
          fs.writeSync(1, "  at " + f.functionName + " " + f.url + ":" + (f.location.lineNumber + 1) + "\\n");
        session.post("Debugger.resume");
      });
      session.post("Debugger.enable");
      session.post("Debugger.pause");
    }, 1000);`,
    { eval: true, workerData: beat },
  ).unref();
}

app.whenReady().then(async () => {
  const windows = new Desktop({ self: ["electron.exe"] });
  const front = async () => (await windows.fresh())[0];
  const title = async () => {
    const win = await front();
    return win ? tabTitle(win) || win.title : "";
  };
  const log = [];
  if (process.env.NEON_CHECK_LOG)
    log.push = (line) => {
      say(`       ${Date.now() - started} ${line}`);
      return Array.prototype.push.call(log, line);
    };
  const state = {
    log,
    ended: [],
    bar: quiet({
      webContents: quiet(),
      getBounds: () => ({ x: 0, y: 0, width: 10, height: 10 }),
    }),
    hub: quiet(),
    visibility: quiet({ park: () => false }),
    frame: picture,
  };
  const files = fs.mkdtempSync(path.join(os.tmpdir(), "neon-check-"));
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
    const chrome = () =>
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
    chrome();
    // A build machine's own window can stay in front. A tap on Alt lets
    // another window take its place.
    for (let i = 0; i < 60 && !/Neon check/.test(await title()); i++) {
      await delay(500);
      const mine = (await windows.fresh()).find((w) =>
        /Neon check/.test(w.title),
      );
      if (!mine && i % 20 === 19) chrome();
      if (mine) {
        await driver.press("alt");
        await windows.focus(mine);
      }
    }
    if (!/Neon check/.test(await title()))
      throw Error(
        "Chrome didn't open the page: " +
          (await windows.fresh()).map((w) => w.title).join(" | "),
      );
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
    const speak = async (text, steps) => {
      ws.message({ voiceActivity: { type: "ACTIVITY_START" } });
      for (const word of text.match(/\s*\S+/g)) {
        ws.message({ serverContent: { inputTranscription: { text: word } } });
        await delay(30);
      }
      ws.message({ voiceActivity: { type: "ACTIVITY_END" } });
      const started = Date.now();
      const until = async (done) => {
        while (!done() && Date.now() - started < 9000) await delay(25);
      };
      if (steps) {
        const id = "call" + ++calls;
        ws.message({
          toolCall: {
            functionCalls: [{ id, name: "desktop", args: { steps } }],
          },
        });
        // Google closes the turn that asked for the steps first.
        ws.message({ serverContent: { turnComplete: true } });
        await until(() => ws.sent.some((m) => answered(m, id)));
      }
      ws.message({ serverContent: { turnComplete: true } });
      await until(() => !bot.turn);
      return Date.now() - started;
    };
    const answered = (m, id) =>
      m.toolResponse?.functionResponses.some((r) => r.id === id);
    // `online` ones need YouTube, which can turn a build machine away. They
    // are shown, but don't fail the check.
    const check = async (said, want, { steps, online, wait = 3000 } = {}) => {
      const from = state.log.length;
      const ms = await speak(said, steps);
      let now, ok;
      for (let i = 0; i * 250 <= wait; i++) {
        now = await title();
        ok = await (want.test ? want.test(now) : want(now));
        if (ok) break;
        await delay(250);
      }
      if (!ok && !online) failed++;
      say(
        `${ok ? "ok  " : online ? "miss" : "FAIL"} "${said}" -> ${JSON.stringify(state.ended.at(-1)?.[0])} in ${ms} ms, in front: ${JSON.stringify(now)}`,
      );
      if (!ok) say("     " + state.log.slice(from).join("\n     "));
      if (!ok && process.env.NEON_CHECK_LOG) await shot(said);
      return ok;
    };

    await check("Click on approve plan", /^Approved the plan/);
    await check("Click on full name", async () => true);
    await check("Type hello from Neon", /^Name: hello from Neon/);
    await check("Press enter", /^Sent: hello from Neon/);
    await check("Now write my city in the box", /^Name: .*Pune/, {
      steps: [{ action: "type", text: " Pune", effect: "none" }],
    });
    // A click into these boxes changes nothing on screen.
    const box = (target, x, y, text) => [
      { action: "click", target, x, y, effect: "none" },
      { action: "type", text, effect: "none" },
    ];
    await check("Write the subject of the mail", /^Subject: Leave tomorrow/, {
      steps: box("Subject", 140, 550, "Leave tomorrow"),
    });
    await check("Write the message of the mail", /^Message: I am on leave/, {
      steps: box("Message Body", 140, 715, "I am on leave"),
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
    await check("Click on send", /^Mail sent/);
    await check("Reload the page", /loaded again/);
    await check("Open new tab new one.", /^New Tab/i);
    await check("Close Chrome browser's tab.", /loaded again/);
    const closes = (name) => ({
      steps: [{ action: "close_tab", text: "title:" + name, effect: "none" }],
    });
    await check("Open a new tab", /^New Tab/i);
    await check("Close the new tab one", /loaded again/, closes("new tab"));
    await check("Open a new tab", /^New Tab/i);
    // This one is behind the tab in front.
    await check(
      "Close the check tab",
      async (now) =>
        /^New Tab/i.test(now) && state.ended.at(-1)[0] === "Closed 1 tab",
      closes("Neon check"),
    );
    const online = { online: true, wait: 9000 };
    await check("Open YouTube.", /YouTube/, online);
    await check(
      "Search YouTube for lofi beats",
      /lofi beats.* YouTube/,
      online,
    );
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
        ...online,
      },
    );
    await check("Close this tab please", (now) => !/YouTube/.test(now), online);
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
    fs.mkdirSync(path.join(files, "Photos"));
    spawn("explorer.exe", [files], { stdio: "ignore" }).unref();
    for (let i = 0; i < 40 && !/^neon-check-/.test(await title()); i++)
      await delay(250);
    await check("Double click on the Photos folder", /^Photos/);

    // Typed requests. `asked` is what reached the AI, `answer` its steps.
    let asked, answer, socket;
    Socket.typed = (ws) => {
      socket = ws;
      setImmediate(() => {
        ws.readyState = 1;
        ws.emit("open");
        ws.message({ setupComplete: {} });
      });
      ws.onSend = (m) => {
        const text = m.clientContent?.turns[0].parts.at(-1).text;
        if (text) {
          asked = text;
          setImmediate(() =>
            ws.message({
              toolCall: {
                functionCalls: [
                  {
                    id: "typed" + ++calls,
                    name: "desktop",
                    args: { steps: answer },
                  },
                ],
              },
            }),
          );
        } else if (m.toolResponse)
          setImmediate(() =>
            ws.message({
              serverContent: {
                outputTranscription: { text: "Done." },
                turnComplete: true,
              },
            }),
          );
      };
    };
    const written = async () => {
      await driver.press("primary+a");
      await driver.press("primary+c");
      await delay(250);
      return (await clipboard.readText()).trim();
    };
    const type = async (text, want, { steps, online } = {}) => {
      const from = state.log.length;
      asked = undefined;
      answer = steps;
      const at = Date.now();
      await session.typed(text);
      for (let i = 0; i < 400 && !session.resting(); i++) await delay(50);
      const ms = Date.now() - at;
      await delay(300);
      const ok = await want();
      if (!ok && !online) failed++;
      say(
        `${ok ? "ok  " : online ? "miss" : "FAIL"} typed "${text}" -> ${JSON.stringify(state.ended.at(-1))} in ${ms} ms, in front: ${JSON.stringify(await title())}`,
      );
      if (!ok || online) say("     " + state.log.slice(from).join("\n     "));
      if (!ok && process.env.NEON_CHECK_LOG) await shot(text);
    };
    const words = Array.from({ length: 30 }, (_, i) => "word" + i).join(" ");
    const steps = [{ action: "type", text: words, effect: "none" }];
    const searched = () => /through Windows search/.test(state.log.join());
    await type(
      "open notepad blank and type randomly 30 words",
      async () =>
        (await written()) === words &&
        /inside Notepad.*Next: type randomly 30 words$/s.test(asked) &&
        !searched(),
      { steps },
    );
    await type(
      "open notepad blank and type hello there",
      async () => (await written()) === "hello there" && !asked,
    );
    await type(
      "open notepad app and search savi ibs contact",
      async () => /Next: search savi ibs contact$/.test(asked) && !searched(),
      { steps: [{ action: "press", text: "primary+f", effect: "none" }] },
    );
    // Google ends a connection that has been open for a while.
    socket.emit("close", 1008, Buffer.from("The session ended"));
    await delay(100);
    const calm = state.ended.at(-1)[1] !== "stopped" && !session.connected();
    if (!calm) failed++;
    say(`${calm ? "ok  " : "FAIL"} a connection that ends at rest is no error`);
    await type("open qwxzptkv", async () => state.ended.at(-1)[1] !== "done", {
      online: true,
    });
  } catch (error) {
    failed++;
    say("FAIL " + (error.stack || error));
    say("     " + state.log.slice(-15).join("\n     "));
  }
  session?.stopAds();
  session?.bot.close();
  server?.close();
  // Explorer still shows the folder. The temp folder may keep it.
  try {
    fs.rmSync(files, { recursive: true, force: true });
  } catch {}
  end(failed);
});
