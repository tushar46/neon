const $ = (id) => document.getElementById(id);
const input = $("prompt");
const panel = $("bar");
const wave = new Wave($("wave"));
$("gear").append(draw("gear"));
$("go").append(draw("mic"));
$("hideBar").append(draw("close"));
$("orb").title = tr("Talk to Neon");
$("hideBar").onclick = () => sky.send("hide");

let prefs,
  // What the bar is doing. Only the main process changes it, except for a
  // voice session that is starting here.
  mode = "idle",
  said = "",
  hint = "",
  over = false,
  voice = false,
  // One tap on Space mutes Neon while it listens.
  muted = false,
  audioReady = false,
  busy = false,
  // Which step is running, and how long the last command took.
  step = { index: 0, total: 0 },
  took = 0,
  // The shortcut, shown for a moment when the bar first appears.
  keys = "",
  keysTimer,
  leaving,
  stream,
  context,
  audioTimer,
  doneTimer,
  recordTimer,
  recorder,
  display,
  opening,
  displayVersion = 0,
  version = 0;
const video = document.createElement("video");
video.muted = true;

// The window is transparent, so it must never be larger than what is drawn.
// Grow it before the bar grows and shrink it after, or the edges are cut off.
let size = { width: 64, height: 64 },
  shrink;
const measure = document.createElement("canvas").getContext("2d");
const widthOf = (text, font) => {
  measure.font = font;
  return measure.measureText(text).width;
};
// Nothing to say and nobody here: only the mark is left.
const resting = () =>
  mode === "idle" &&
  !over &&
  !hint &&
  !keys &&
  !input.value &&
  $("sheet").hidden &&
  $("settings").hidden &&
  !document.hasFocus?.();
function wantedWidth() {
  if (!$("sheet").hidden || !$("settings").hidden) return 372;
  if (resting()) return 64;
  if (mode === "idle" && (!hint || input.value) && !keys) return 400;
  const { fontFamily } = getComputedStyle(input);
  const wide = Math.max(
    // While idle, `hint` stands in the empty text box.
    widthOf(
      mode === "idle" && !keys ? hint : $("words").textContent || "",
      "500 16px " + fontFamily,
    ),
    widthOf($("small").textContent || "", "400 13px " + fontFamily),
  );
  // The mark, the edges, and whatever stands beside the words.
  const beside = $("stop").hidden ? 0 : $("stop").offsetWidth + 14;
  const extra = {
    idle: keys ? 0 : 164,
    listening: $("wave").hidden ? 0 : 86,
    paused: $("carry").offsetWidth + 14,
  };
  return Math.min(
    540,
    Math.max(200, Math.ceil(wide) + 92 + beside + (extra[mode] || 0)),
  );
}
function resize(width, height) {
  if (width === size.width && height === size.height) return;
  size = { width, height };
  sky.send("resize", width, height);
}
function shortcutHint(list) {
  clearTimeout(keysTimer);
  if (!list?.length) {
    if (!keys) return;
    keys = "";
  } else {
    if (mode !== "idle" || !$("settings").hidden || !$("sheet").hidden) return;
    keys = list.join(" + ");
    keysTimer = setTimeout(() => shortcutHint(null), 4000);
  }
  refresh();
}
function fit() {
  const width = wantedWidth();
  panel.style.width = width + "px";
  const height = panel.offsetHeight;
  if (!height) return;
  resize(Math.max(width, size.width), Math.max(height, size.height));
  clearTimeout(shrink);
  shrink = setTimeout(() => resize(width, panel.offsetHeight), 330);
}
new ResizeObserver(fit).observe(panel);
// Long pages scroll inside the sheet, so the bar stays in reach.
function setRoom() {
  const room = Math.max(160, (screen.availHeight || 800) - 24);
  $("settings").style.maxHeight = room + "px";
  $("sheet").style.maxHeight = room - 64 + "px";
}
setRoom();

function announce(text) {
  if ($("live").textContent !== text) $("live").textContent = text;
}
function refresh() {
  const typed = !!input.value.trim();
  const idle = mode === "idle";
  const running = voice || busy || ["listening", "working"].includes(mode);
  const recording = mode === "recording";
  // Muted while listening: it says so in place of the voice.
  const quiet = muted && mode === "listening";
  if (keys && (!idle || running || typed || !$("sheet").hidden)) keys = "";
  const rest = resting() && !running;
  panel.classList.toggle("rest", rest);
  panel.classList.toggle("wide", idle && !rest && !keys);
  panel.classList.toggle("done", mode === "done");
  panel.classList.toggle("listening", mode === "listening");
  panel.classList.toggle("heard", mode === "listening" && !!said);
  panel.classList.toggle("muted", quiet);
  input.hidden = !idle || !!keys;
  input.placeholder =
    !$("sheet").hidden && $("sheet").dataset.kind === "reply"
      ? tr("Ask a follow-up…")
      : hint || tr("Ask Neon…");
  $("words").hidden =
    (idle && !keys) || (mode === "listening" && !said && !quiet);
  $("words").textContent = keys
    ? keys
    : quiet
      ? tr("Muted · Tap Space to unmute")
      : said;
  // One quiet line under the words.
  const under = keys
    ? tr("Shows and hides Neon")
    : mode === "listening"
      ? quiet
        ? ""
        : tr("Listening")
      : mode === "done"
        ? took >= 100
          ? (took / 1000).toFixed(1) + " s"
          : ""
        : mode === "working" && step.index
          ? step.total
            ? tr("Step {now} of {total}", {
                now: step.index,
                total: step.total,
              })
            : tr("Step {now}", { now: step.index })
          : "";
  $("small").textContent = under;
  $("small").hidden = !under;
  $("text").hidden = idle && !keys;
  $("stop").textContent = tr("Stop");
  $("rec").hidden = !recording;
  $("wave").hidden = mode !== "listening" || quiet;
  $("gear").hidden = !idle || !!keys || !!prefs?.wayland;
  $("hideBar").hidden = !idle || !!keys || running || !!prefs?.wayland;
  $("carry").hidden = mode !== "paused";
  // A finished step says so on its own. The mark still stops a live session.
  $("stop").hidden = !(running || recording) || (mode === "done" && !busy);
  // Typing works without a microphone. The button then sends what's written.
  const voiceOff = prefs?.wayland || prefs?.voice === false;
  $("go").hidden =
    running || recording || keys || ["paused", "done"].includes(mode)
      ? true
      : voiceOff && !typed;
  $("go").classList.toggle("mic", !typed);
  $("go").classList.toggle("stop", typed);
  $("go").replaceChildren(draw(typed ? "send" : "mic"));
  $("go").title = tr(typed ? "Send" : "Start listening");
  $("go").setAttribute("aria-label", $("go").title);
  if (mode === "listening" && !quiet) wave.start();
  else wave.stop();
  fit();
}
function show(next, text = "") {
  clearTimeout(doneTimer);
  clearInterval(recordTimer);
  mode = next;
  said = text;
  hint = "";
  if (!["idle", "listening"].includes(next)) closeSheet();
  announce(next === "listening" ? tr("Listening") : text);
  refresh();
}
function closeSheet() {
  $("sheet").hidden = true;
  $("sheet").dataset.kind = "";
  $("sheet").replaceChildren();
}
function openSheet(kind, ...nodes) {
  if (!$("settings").hidden) closeSettings();
  $("sheet").replaceChildren(...nodes.filter(Boolean));
  $("sheet").dataset.kind = kind;
  $("sheet").hidden = false;
  $("sheet").scrollTop = 0;
  refresh();
}

// Replies are data. Only bold, lists and web addresses get any formatting.
function inline(text) {
  return text
    .split(/(\*\*[^*\n]+\*\*|https:\/\/[^\s<>"”)\]]+[^\s<>"”)\].,;:!?])/)
    .filter(Boolean)
    .map((part) =>
      part.startsWith("**") && part.endsWith("**") && part.length > 4
        ? h("b", null, part.slice(2, -2))
        : part.startsWith("https://")
          ? h(
              "a",
              {
                role: "link",
                tabindex: "0",
                onclick: () => sky.invoke("openLink", part).catch(fail),
                onkeydown: (e) => e.key === "Enter" && e.currentTarget.click(),
              },
              part,
            )
          : part,
    );
}
function reply(text) {
  const node = h(".reply", { tabindex: "0", dir: "auto", lang: input.lang });
  let list;
  for (const line of text.split("\n")) {
    const item = /^\s*(?:([-*•])|\d+[.)])\s+(.+)/.exec(line);
    if (item) {
      const kind = item[1] ? "ul" : "ol";
      if (list?.localName !== kind) node.append((list = h(kind)));
      list.append(h("li", null, ...inline(item[2])));
      continue;
    }
    list = null;
    const plain = line.trim().replace(/^#{1,6}\s+/, "");
    if (plain) node.append(h("p", null, ...inline(plain)));
  }
  return node;
}
// Keep the scroll container and unchanged paragraphs while the answer grows.
// Replacing the sheet on each update drops keyboard focus and text selection.
function showReply(text) {
  const next = reply(text);
  const current = document.querySelector("#sheet .reply");
  if (!current) return openSheet("reply", next);
  const top = current.scrollTop;
  const focused = current.contains(document.activeElement);
  current.lang = next.lang;
  let index = 0;
  for (const child of [...next.children]) {
    const old = current.children[index++];
    if (!old) current.append(child);
    else if (!old.isEqualNode(child)) old.replaceWith(child);
  }
  while (current.children.length > index) current.lastChild.remove();
  if (focused && !current.contains(document.activeElement))
    current.focus({ preventScroll: true });
  current.scrollTop = top;
  refresh();
}
// A problem or a decision. The main process sends the words and names the
// action behind each button. Nothing here can approve anything.
function notice({ title, text, left, right, progress }) {
  mode = "idle";
  hint = "";
  said = "";
  const button = (kind, b) =>
    btn(kind, b.label, () => {
      closeSheet();
      refresh();
      if (b.act === "settings") openSettings(b.page);
      else if (b.act === "mic") sky.invoke("permissions", "mic").catch(fail);
      else sky.send("next", b.act);
    });
  const buttons = [left && button("sec", left), right && button("pri", right)];
  openSheet(
    "notice",
    h("b.sh", null, title),
    h("p.sp2", { dir: "auto" }, text),
    progress !== undefined &&
      h(".prog", null, h("i", { style: `width:${progress}%` })),
    (left || right) && two(...buttons.filter(Boolean)),
  );
  announce(title + ". " + text);
}
// Something to say when the bar has nothing else to show. It never covers a
// reply, a problem or Settings, and never interrupts listening.
let offered,
  settled = false;
function offer(data = offered) {
  offered = data;
  if (!data || !settled) return;
  if (voice || busy || starting !== undefined || mode !== "idle") return;
  if (!$("settings").hidden || !$("sheet").hidden || input.value.trim()) return;
  offered = undefined;
  notice(data);
  $("sheet").dataset.kind = "offer";
}
function fail(e) {
  notice({
    title: tr("That didn’t work"),
    text: tr(reason(e)),
    right: { label: tr("OK"), act: "dismiss" },
  });
}
function finish({ kind, text, ms = 0, notice: problem }) {
  took = ms;
  clearTimeout(startErrorTimer);
  if (kind === "notice") return notice(problem);
  if (kind === "paused") return show("paused", text);
  if (kind === "missed" || kind === "note") {
    show("idle");
    hint = text;
    announce(text);
    doneTimer = setTimeout(() => {
      show(voice ? "listening" : "idle");
    }, 5000);
    return refresh();
  }
  if (kind === "reply") {
    show(voice ? "listening" : "idle");
    showReply(text);
    return announce(text);
  }
  show("done", text);
  doneTimer = setTimeout(() => {
    if (mode === "done") show(voice ? "listening" : "idle");
  }, 2000);
}

// Passing over the mark does nothing. Staying on it opens the bar.
panel.onmouseenter = () => {
  clearTimeout(leaving);
  leaving = setTimeout(() => {
    over = true;
    refresh();
  }, 220);
};
panel.onmouseleave = () => {
  clearTimeout(leaving);
  leaving = setTimeout(() => {
    over = false;
    refresh();
  }, 450);
};
// The mark: a click talks to Neon, holding and moving it moves the bar.
const orb = $("orb");
let held;
orb.onpointerdown = (e) => {
  if (e.button) return;
  orb.setPointerCapture(e.pointerId);
  held = {
    x: e.screenX,
    y: e.screenY,
    left: globalThis.screenX,
    top: globalThis.screenY,
    moved: false,
  };
};
orb.onpointermove = (e) => {
  if (!held) return;
  const x = e.screenX - held.x,
    y = e.screenY - held.y;
  if (!held.moved && Math.hypot(x, y) < 5) return;
  held.moved = true;
  sky.send("drag", held.left + x, held.top + y);
};
orb.onpointerup = orb.onpointercancel = (e) => {
  const was = held;
  held = undefined;
  orb.releasePointerCapture?.(e.pointerId);
  if (was?.moved) orb.dataset.moved = "yes";
};
orb.onclick = () => {
  if (orb.dataset.moved) return void delete orb.dataset.moved;
  if (mode === "paused") return sky.send("next", "carry");
  if (voice || busy) return sky.send("stop");
  if (mode === "idle" || mode === "done") $("go").click();
};
if (typeof window !== "undefined" && window.addEventListener) {
  window.addEventListener("focus", () => refresh());
  window.addEventListener("blur", () => refresh());
}
input.oninput = () => {
  refresh();
  if (!prefs?.wayland && input.value.length === 1) sky.send("warm");
};
$("gear").onfocus = () => {
  over = true;
  refresh();
};
$("gear").onblur = () => {
  over = panel.matches(":hover");
  refresh();
};
function release() {
  version++;
  releaseDisplay();
}
function releaseDisplay() {
  displayVersion++;
  if (recorder?.state === "recording") recorder.stop();
  display?.getTracks().forEach((t) => t.stop());
  display = null;
  video.srcObject = null;
  frameCanvas.width = 0;
  opening = null;
}
// Play adjacent PCM chunks on one clock. The browser resamples output to
// the context rate. Only the microphone source is wired into the worklet.
const replySources = new Set();
let nextReply = 0;
function stopReplyAudio() {
  for (const source of replySources) {
    source.stop();
    source.disconnect();
  }
  replySources.clear();
  nextReply = 0;
}
function playReply(bytes) {
  if (
    !voice ||
    !context ||
    mode === "waiting" ||
    !bytes?.byteLength ||
    bytes.byteLength % 2 ||
    nextReply > context.currentTime + 20
  )
    return;
  const pcm = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const buffer = context.createBuffer(1, bytes.byteLength / 2, 24000);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++)
    samples[i] = pcm.getInt16(i * 2, true) / 32768;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.onended = () => {
    replySources.delete(source);
    source.disconnect();
  };
  replySources.add(source);
  const start = Math.max(context.currentTime + 0.025, nextReply);
  source.start(start);
  nextReply = start + buffer.duration;
}
function reset() {
  stopReplyAudio();
  if ($("sheet").dataset.kind === "quiet-input") closeSheet();
  release();
  clearTimeout(audioTimer);
  context?.close();
  context = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  voice = audioReady = busy = muted = false;
  if (!["idle", "done", "paused"].includes(mode)) show("idle");
  refresh();
}
async function startVoice(automatic) {
  const v = version;
  const session = await sky.invoke("voice", automatic);
  if (v !== version || !session) return;
  voice = true;
  show("working", tr("Starting voice…"));
  let mic;
  function audioFailed(why = "microphone") {
    if (v !== version) return;
    sky.send("stop", why);
    // Drop queued audio and release capture before the main process replies.
    reset();
  }
  const active = () => voice && v === version;
  audioTimer = setTimeout(() => audioFailed("mic-timeout"), 20000);
  try {
    mic = await openMicrophoneInput(session.micDevice, active);
  } catch (error) {
    return audioFailed("mic-" + micIssue(error));
  }
  if (!active()) {
    mic?.getTracks().forEach((track) => track.stop());
    return;
  }
  clearTimeout(audioTimer);
  stream = mic;
  const track = mic.getAudioTracks()[0];
  if (!track || track.readyState === "ended") return audioFailed();
  track.onended = () => audioFailed();
  // Even complete silence produces a block every 20 ms. Start the deadline
  // after permission is granted, and avoid scheduling a timer per block.
  let lastBlock = performance.now();
  function checkAudio() {
    if (v !== version) return;
    const remaining = 5000 - (performance.now() - lastBlock);
    if (remaining <= 0) return audioFailed();
    audioTimer = setTimeout(checkAudio, remaining);
  }
  checkAudio();
  const rate = session.rate || 24000;
  let quiet = 0,
    audible = 0,
    checked = false;
  function checkInput(data) {
    if (checked || muted || mode !== "listening" || session.capture === false)
      return;
    const power = micPower(data);
    if (power >= 0.004) {
      if (++audible >= 4) {
        checked = true;
        if ($("sheet").dataset.kind === "quiet-input") {
          closeSheet();
          refresh();
        }
      }
      return;
    }
    // 300 quiet 20 ms frames without a usable signal. Don't end a
    // session just because the person is taking time to speak.
    if (++quiet !== 300 || !$("settings").hidden || !$("sheet").hidden) return;
    const msg =
      "No clear sound from " + (track.label || "this microphone") + ".";
    openSheet(
      "quiet-input",
      h("p.sp2", null, msg),
      two(
        btn("sec", "Keep listening", () => {
          closeSheet();
          refresh();
        }),
        btn("pri", "Check input", () => {
          sky.send("next", "micInput");
        }),
      ),
    );
    announce(msg);
  }
  function receive(data) {
    if (data?.byteLength !== rate / 25) return audioFailed();
    lastBlock = performance.now();
    if (!audioReady) {
      audioReady = true;
      show("listening");
    }
    checkInput(data);
    wave.set(muted ? 0 : loudness(data));
    sky.send("audio", data);
  }
  try {
    context = new AudioContext({ sampleRate: rate });
    await startMicPcm(context, mic, active, receive, audioFailed);
  } catch {
    return audioFailed();
  }
  if (v === version && session.capture) await capture();
}
$("command").onsubmit = async (e) => {
  e.preventDefault();
  if (input.value.trim()) {
    clearTimeout(startErrorTimer);
    closeSheet();
    sky.send("command", input.value);
    input.value = "";
    refresh();
  } else if (prefs?.wayland || prefs?.voice === false) return;
  else if (voice) sky.send("stop");
  else await beginVoice();
};
// A second press while voice is still connecting would open another
// microphone that Stop never releases.
let starting;
// Stop clears the bar before a startup error shows. Only a new message or
// request may replace that error.
let startErrorTimer;
async function beginVoice(automatic = false) {
  if (starting === version) return;
  clearTimeout(startErrorTimer);
  if ($("sheet").dataset.kind === "offer") closeSheet();
  const requested = (starting = version);
  try {
    await startVoice(automatic);
  } catch (e) {
    // Stop can close the AudioContext while addModule is still loading.
    // A cancelled start must never shut down the next recording.
    if (requested !== version) return;
    sky.send("stop");
    startErrorTimer = setTimeout(() => fail(e), 60);
  } finally {
    if (starting === requested) starting = undefined;
  }
}
$("stop").onclick = () => sky.send("stop");
$("carry").onclick = () => sky.send("next", "carry");
document.onkeydown = (e) => {
  if (e.isComposing || e.key !== "Escape") return;
  if (!$("settings").hidden) settingsBack();
  else if (!$("sheet").hidden) {
    const { kind } = $("sheet").dataset;
    if (kind === "notice") sky.send("next", "dismiss");
    if (kind === "offer") sky.send("next", "daily:later");
    closeSheet();
    refresh();
  } else sky.send("hide");
};
function capture() {
  if (opening) return opening;
  const v = displayVersion;
  opening = (async () => {
    const s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 24 },
      audio: false,
    });
    if (v !== displayVersion) {
      s.getTracks().forEach((t) => t.stop());
      throw Error("Cancelled");
    }
    display = s;
    s.getVideoTracks()[0].onended = () => {
      if (s === display) sky.send("stop");
    };
    video.srcObject = s;
    await video.play();
  })();
  return opening;
}
const frameCanvas = document.createElement("canvas");
async function media(kind, arg, fresh = false, hide = []) {
  if (fresh) {
    // Bind every GNOME recording to a new verified source. Leave the voice
    // session and any newer recording alone on failure or cancellation.
    releaseDisplay();
    const current = displayVersion;
    try {
      return await media(kind, arg, false, hide);
    } finally {
      if (current === displayVersion) releaseDisplay();
    }
  }
  await capture();
  if (kind === "record") {
    const parts = [];
    const blob = await new Promise((resolve, reject) => {
      recorder = new MediaRecorder(display, { mimeType: "video/webm" });
      const current = recorder;
      current.ondataavailable = (e) => parts.push(e.data);
      current.onerror = () => reject(Error("Recording failed"));
      current.onstop = () => resolve(new Blob(parts));
      current.start();
      setTimeout(() => {
        if (current.state === "recording") current.stop();
      }, arg * 1000);
    });
    return blob.arrayBuffer();
  }
  const { videoWidth: w, videoHeight: h } = video;
  const c = kind === "crop" ? document.createElement("canvas") : frameCanvas;
  const r = kind === "crop" ? arg : { x: 0, y: 0, w: 1000, h: 1000 };
  const scale = kind === "crop" ? 1 : Math.min(1, 1440 / Math.max(w, h));
  const width = Math.max(1, Math.round(((w * r.w) / 1000) * scale));
  const height = Math.max(1, Math.round(((h * r.h) / 1000) * scale));
  if (c.width !== width) c.width = width;
  if (c.height !== height) c.height = height;
  c.getContext("2d").drawImage(
    video,
    (w * r.x) / 1000,
    (h * r.y) / 1000,
    (w * r.w) / 1000,
    (h * r.h) / 1000,
    0,
    0,
    c.width,
    c.height,
  );
  // Password boxes Windows reported, in thousandths of this picture.
  if (Array.isArray(hide) && hide.length) {
    const g = c.getContext("2d");
    g.fillStyle = "#101018";
    for (const r of hide)
      g.fillRect(
        Math.floor((r.x * c.width) / 1000),
        Math.floor((r.y * c.height) / 1000),
        Math.ceil((r.w * c.width) / 1000) + 1,
        Math.ceil((r.h * c.height) / 1000) + 1,
      );
  }
  return kind === "crop" ? c.toDataURL() : c.toDataURL("image/jpeg", 0.78);
}
function record(seconds) {
  const started = performance.now();
  const clock = (s) =>
    Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  const tick = () => {
    said = tr("Recording, {now} of {total}", {
      now: clock(
        Math.min(seconds, Math.floor((performance.now() - started) / 1000)),
      ),
      total: clock(seconds),
    });
    refresh();
  };
  show("recording");
  tick();
  announce(said);
  recordTimer = setInterval(tick, 500);
}
sky.on("ui", async (name, data) => {
  switch (name) {
    case "barHint":
      shortcutHint(data);
      break;
    case "prepare":
      closeSettings();
      closeSheet();
      input.focus();
      break;
    case "prefs":
      applyPrefs(data);
      break;
    case "open":
      openSettings(data);
      break;
    case "focus":
      if ($("settings").hidden) input.focus();
      break;
    case "draft":
      input.value = data;
      refresh();
      break;
    case "listen":
      if (!voice) beginVoice();
      break;
    case "voiceAudio":
      playReply(data);
      break;
    case "silence":
      stopReplyAudio();
      break;
    case "heard":
      if (voice && (mode === "working" || mode === "listening")) {
        said = data;
        refresh();
      }
      break;
    case "review":
      if (data) stopReplyAudio();
      // The question has its own window, right on top of the bar.
      if (data) show("waiting", tr("Waiting for you"));
      else if (mode === "waiting") show(voice ? "listening" : "working");
      break;
    case "step":
      step = data;
      if (mode === "working") refresh();
      break;
    case "status":
      clearTimeout(startErrorTimer);
      if (mode === "waiting" || mode === "recording") break;
      // The step number has a line of its own.
      show("working", String(data).replace(/^\d+\/\d+ · /, ""));
      break;
    case "listening":
      if (voice) show("listening");
      break;
    case "muted":
      muted = !!data;
      if (muted && $("sheet").dataset.kind === "quiet-input") closeSheet();
      if (mode === "listening") announce(tr(muted ? "Muted" : "Listening"));
      refresh();
      break;
    case "answering": {
      clearTimeout(startErrorTimer);
      // A reply that is still being written.
      mode = "working";
      said = tr("Answering");
      showReply(data);
      break;
    }
    case "partial":
      if (mode === "listening") {
        said = data;
        refresh();
      }
      break;
    case "record":
      record(data);
      break;
    case "end":
      finish(data);
      break;
    case "busy":
      busy = data;
      if (!busy && ["working", "recording", "waiting"].includes(mode))
        show(voice ? "listening" : "idle");
      refresh();
      break;
    case "offer":
      offer(data);
      break;
    case "update":
      // Progress stays where it is. Closing it doesn't stop the download.
      if ($("sheet").dataset.kind === "update")
        $("sheet").querySelector(".prog i").style.width = data.percent + "%";
      else if (!data.percent) {
        notice({ ...data, progress: 0 });
        $("sheet").dataset.kind = "update";
      }
      break;
    case "reset":
      reset();
      break;
    case "release":
      release();
      break;
    case "cancel":
      stopReplyAudio();
      if (recorder?.state === "recording") recorder.stop();
      break;
    case "media":
      try {
        sky.send(
          "result",
          data.id,
          await media(data.kind, data.arg, data.fresh, data.hide),
        );
      } catch (e) {
        sky.send("result", data.id, null, e.message);
      }
  }
});
