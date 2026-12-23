// How people really talk to Neon, one parser at a time. The whole path from
// the microphone to the desktop is in voice-flow.test.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { plain, bare, sentences, scrap, idle, alike } = require("../app/spoken");
const media = require("../app/media");
const sites = require("../app/sites");
const { local, validate } = require("../app/commands");
const { Attempts } = require("../app/evidence");
const { openTabByKey, closeTabByKey } = require("../app/browser-tabs");
const { windowsKeyKind, windowsTyping } = require("../app/input-guard");
const { chromeProfile } = require("../app/neon");
const { spokenLanguages } = require("../app/languages");
const { google } = require("../app/gemini-wire");
const { tabTitle, findSite } = require("../app/desktop-state");
const { Guard } = require("../app/controls/guard");

test("the words around a request are dropped, what is dictated never is", () => {
  for (const [said, asked] of [
    ["So play Ghost by Chima Y", "play ghost by chima y"],
    ["Eh, now play Ghost please.", "play ghost"],
    ["Okay Neon, can you open YouTube for me", "open youtube"],
    ["Bhai ab YouTube kholo na", "youtube kholo"],
    ["Neon", "neon"],
  ])
    assert.equal(plain(said), asked, said);
  for (const [said, asked] of [
    ["So, close this tab please", "close this tab"],
    ["Okay, open Notepad now.", "open Notepad"],
    ["No, scroll up", "scroll up"],
    // The opposite of a request stays the opposite.
    ["nahi kholo", "nahi kholo"],
    ["So type Okay, now please", "type Okay, now please"],
  ])
    assert.equal(bare(said), asked, said);
});

test("sentences end at a full stop, names and numbers don't", () => {
  assert.deepEqual(sentences("I didn't say that. Play Ghost."), [
    "I didn't say that",
    "Play Ghost",
  ]);
  assert.deepEqual(sentences("Play Mr. Bean on YouTube"), [
    "Play Mr. Bean on YouTube",
  ]);
  assert.deepEqual(sentences("open amazon.in"), ["open amazon.in"]);
});

test("a scrap or the wake word asks for nothing", () => {
  for (const said of ["Now", "Any on.", "और", "so it is"])
    assert.equal(scrap(said), true, said);
  for (const said of ["Hey Neon", "Hey Leon.", "Thank you.", "Now", "हे नियॉन"])
    assert.equal(idle(said), true, said);
  for (const said of ["Hey Neon, open Notepad", "scroll", "next song", ""])
    assert.equal(idle(said), false, said);
});

test("two spellings of a song are the same one, two songs are not", () => {
  for (const [a, b] of [
    ["goes by shima white", "Ghost by Cheema Y"],
    ["केसरिया", "Kesariya"],
    ["sidhu moose wala", "Sidhu Moosewala"],
  ])
    assert.equal(alike(a, b), true, a);
  for (const [a, b] of [
    ["ghost by cheema y", "Perfect by Ed Sheeran"],
    ["lofi beats", "Kesariya"],
  ])
    assert.equal(alike(a, b), false, a);
});

test("a song is found in a whole sentence, and a correction replaces it", () => {
  for (const [said, query] of [
    [
      "So play Ghost by Chima Y on YouTube in Chrome browser.",
      "ghost by chima y",
    ],
    ["Eh, now play Ghost by Gima Ashi on YouTube.", "ghost by gima ashi"],
    ["Gaana chalao Ghost", "ghost"],
    ["open chrome youtube play kesariya", "kesariya"],
  ])
    assert.deepEqual(
      media.mediaRequest(said),
      { kind: "media", op: "song", query },
      said,
    );
  // Half a sentence, and nothing asked before it.
  assert.equal(media.mediaRequest("By Cheema Y"), null);
  assert.match(
    media.mediaRequest("No, no, no. Ghost by Gima Ashi.", "goose").query,
    /^ghost by gima ashi$/,
  );
  assert.equal(media.display("ghost by chima y"), "Ghost by Chima Y");
});

test("one word means the player only when something plays", () => {
  for (const [said, op] of [
    ["Pause", "pause"],
    ["resume", "play"],
    ["next", "next"],
    ["Skip", "skip_ad"],
  ]) {
    assert.equal(media.mediaRequest(said), null, said);
    assert.equal(media.mediaRequest(said, "", true).op, op, said);
  }
  // This one always stops Neon itself.
  assert.equal(media.mediaRequest("stop", "", true), null);
  for (const said of ["skip the ad", "Skip this ad please", "ad hatao"])
    assert.equal(media.mediaRequest(said).op, "skip_ad", said);
  assert.equal(media.mediaRequest("add a skip button"), null);
});

test("a website is opened, searched or left alone", () => {
  for (const [said, url] of [
    ["Open YouTube.", "https://www.youtube.com/"],
    ["youtube chrome mein kholo", "https://www.youtube.com/"],
    ["make a google form", "https://forms.new/"],
    [
      "search amazon for running shoes",
      "https://www.amazon.in/s?k=running%20shoes",
    ],
    ["amazon pe shoes dhundo", "https://www.amazon.in/s?k=shoes"],
    [
      "search my drive for invoice",
      "https://drive.google.com/drive/search?q=invoice",
    ],
    [
      "search best laptops in Chrome",
      "https://www.google.com/search?q=best%20laptops",
    ],
  ])
    assert.equal(sites.request(said)?.url, url, said);
  // Not a search, or more than one.
  for (const said of [
    "check my orders on amazon",
    "find the file in drive",
    "search on amazon",
    "google pay",
    "search for a gift on amazon and order it",
    "show me the price on zerodha",
  ])
    assert.equal(sites.request(said), null, said);
});

test("the AI can name the site to search", () => {
  assert.deepEqual(sites.searchFor("amazon: running shoes"), {
    engine: "amazon",
    query: "running shoes",
  });
  assert.equal(sites.searchFor("nifty 50: today's close").engine, "google");
  assert.equal(
    sites.results("google maps", "cafes near me"),
    "https://www.google.com/maps/search/cafes%20near%20me",
  );
});

test("play_song and web_search need words, and only words", () => {
  for (const action of ["play_song", "web_search"]) {
    assert.deepEqual(validate([{ action, text: "  Ghost \n by  Cheema Y " }]), [
      { action, text: "Ghost by Cheema Y" },
    ]);
    for (const text of ["", "  ", undefined, 5, "a".repeat(201)])
      assert.throws(() => validate([{ action, text }]), /Invalid text/);
  }
});

test("keys are pressed the way people say them", () => {
  for (const [said, text] of [
    ["press ctrl c", "ctrl+c"],
    ["press control and shift and T", "ctrl+shift+t"],
    ["hit the enter key please", "enter"],
    ["press alt tab", "alt+tab"],
  ])
    assert.deepEqual(
      local(said, "auto", "win32"),
      { action: "press", text },
      said,
    );
  assert.deepEqual(local("enter dabao", "auto", "win32"), {
    action: "press",
    text: "enter",
  });
  // Closes whatever is in front, so it is never guessed at.
  assert.notEqual(local("press alt f4", "auto", "win32")?.action, "press");
  assert.equal(
    local("press control and then type hello", "auto", "win32"),
    undefined,
  );
});

test("only a payment, a send or a delete can lock the keyboard and mouse", () => {
  const attempts = new Attempts();
  const type = { action: "type", text: "7" };
  attempts.claim(type);
  assert.throws(() => attempts.claim(type), /Duplicate action/);
  assert.equal(attempts.unknown, false);
  // The same number again after moving on, like in the next cell.
  attempts.claim({ action: "press", text: "tab" });
  attempts.claim(type);
  // Stopped before it went out. It may run again.
  attempts.release();
  attempts.claim(type);
  const send = { action: "click", target: "Send", effect: "send" };
  attempts.claim(send);
  attempts.claim({ action: "press", text: "tab" });
  assert.throws(() => attempts.claim(send), /Duplicate action/);
  assert.equal(attempts.unknown, true);
  assert.throws(() => attempts.claim({ action: "press", text: "tab" }));
});

test("one key opens or closes a tab, and the title proves it", async () => {
  const run = (work, titles, gone) => {
    const pressed = [];
    return work({
      check: async () => {},
      press: async () => pressed.push(1),
      title: async () => (titles.length > 1 ? titles.shift() : titles[0]),
      gone,
      delay: async () => {},
    }).then(
      (result) => [result, pressed.length],
      (error) => [error.message, pressed.length],
    );
  };
  assert.deepEqual(await run(openTabByKey, ["Ghost", "Ghost", "New Tab"]), [
    "New tab opened",
    1,
  ]);
  // Next to an empty tab, the title can't change.
  assert.deepEqual(await run(openTabByKey, ["New Tab"]), ["New tab opened", 1]);
  const stuck = await run(openTabByKey, ["Ghost"]);
  assert.match(stuck[0], /couldn't verify a new tab/);
  assert.equal(stuck[1], 1);
  assert.deepEqual(await run(closeTabByKey, ["Ghost", "Inbox"]), [
    "Closed 1 tab",
    1,
  ]);
  // The last tab takes its window along.
  assert.deepEqual(await run(closeTabByKey, ["Ghost"], () => true), [
    "Closed 1 tab",
    1,
  ]);
  const asks = await run(closeTabByKey, ["Form"]);
  assert.match(asks[0], /the page asks something first/);
  assert.equal(asks[1], 1);
});

test("the log names the kind of key that paused Neon, never the letter", () => {
  const held =
    (...keys) =>
    (vk) =>
      keys.includes(vk) ? -32768 : 0;
  assert.equal(windowsKeyKind(held(0x41)), "a key");
  assert.equal(windowsKeyKind(held(17)), "Ctrl");
  assert.equal(windowsKeyKind(held()), "");
  // Turning the sound up or down is no takeover.
  for (let vk = 0xad; vk <= 0xb3; vk++)
    assert.equal(windowsTyping(held(vk)), false);
  assert.equal(windowsTyping(held(0x41)), true);
});

test("Chrome opens in the profile used last, so it never asks who is using it", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "neon-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  assert.deepEqual(chromeProfile(dir), []);
  const data = path.join(dir, "Google", "Chrome", "User Data");
  await fs.mkdir(data, { recursive: true });
  const write = (profile) =>
    fs.writeFile(path.join(data, "Local State"), JSON.stringify({ profile }));
  await write({ info_cache: { Default: {} }, last_used: "Default" });
  assert.deepEqual(chromeProfile(dir), []);
  await write({
    info_cache: { Default: {}, "Profile 1": {} },
    last_used: "Profile 1",
  });
  assert.deepEqual(chromeProfile(dir), ["--profile-directory=Profile 1"]);
  // A profile that was removed since.
  await write({
    info_cache: { Default: {}, "Profile 1": {} },
    last_used: "Profile 7",
  });
  assert.deepEqual(chromeProfile(dir), []);
});

test("speech recognition gets the languages spoken here and the names used here", () => {
  assert.deepEqual(spokenLanguages("auto", ["en-US"], "Asia/Kolkata"), [
    "en-IN",
    "hi-IN",
  ]);
  assert.deepEqual(spokenLanguages("en", ["en-GB"], "Europe/London"), [
    "en-GB",
  ]);
  assert.deepEqual(spokenLanguages("auto", ["fr-FR"], "Europe/Paris"), [
    "fr-FR",
    "en-US",
  ]);
  const wire = google("key", "gemini-4-live", "", ["en-IN", "hi-IN"]);
  const { inputAudioTranscription: hints } = wire.setup().setup;
  assert.deepEqual(hints.languageCodes, ["en-IN", "hi-IN"]);
  assert.ok(hints.customVocabulary.includes("Neon"));
  // For a model that refuses them.
  assert.deepEqual(wire.setup(null, true).setup.inputAudioTranscription, {});
});

test("a browser title is the page's, without counters or profile names", () => {
  assert.equal(
    tabTitle({ app: "chrome.exe", title: "Inbox - Google Chrome - Asha" }),
    "Inbox",
  );
  const home = {
    id: 1,
    app: "chrome.exe",
    title: "(3) YouTube - Google Chrome",
  };
  assert.equal(findSite([home], "https://www.youtube.com/", "win32"), home);
});

test("hands-free keys need the same window in front, not the same picture", async () => {
  let front = "chrome",
    reads = 0;
  const guard = new Guard({
    access: { run: async () => null, close() {} },
    bounds: () => ({ x: 0, y: 0, width: 1000, height: 1000 }),
    read: async () => "picture " + ++reads,
    approve: async () => assert.fail("nobody has to approve this"),
    patchMatches: (a, b) => a === b,
    showLabel: () => {},
    delay: async () => {},
    reviewMode: () => "never",
    activeWindow: () => front,
    windowOf: () => "chrome",
  });
  await guard.observe("picture 0");
  const step = { action: "type", text: "hello" };
  assert.deepEqual(await guard.before(step, async () => {}), {
    reviewed: false,
  });
  front = "bank";
  await assert.rejects(guard.before(step, async () => {}));
});
