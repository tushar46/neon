const test = require("node:test");
const assert = require("node:assert/strict");
const { searchable } = require("../app/start-search");
const { closestApp, useApplications } = require("../app/windows-apps");
const { local } = require("../app/commands");
const { search } = require("../app/neon-commands");
const sites = require("../app/sites");

test("Windows search takes plain app names only", () => {
  for (const name of [
    "wifi settings",
    "device manager",
    "control panel",
    "bluetooth",
    "obs studio",
  ])
    assert.equal(searchable(name), name);
  for (const name of [
    "shutdown",
    "format c",
    "cmd /c del",
    "notepad.exe",
    "C:\\Windows",
    "the file I downloaded",
    "new tab",
    "cmd mat",
    "a very long name with far too many words",
    "",
  ])
    assert.equal(searchable(name), null, name);
});

test("a short name finds the one installed app that has it", () => {
  useApplications([
    {
      Name: "Adobe Photoshop 2025",
      Target: "C:\\Program Files\\Adobe\\Photoshop.exe",
    },
    { Name: "OBS Studio", Target: "C:\\Program Files\\obs\\obs64.exe" },
    { Name: "Microsoft Word", Target: "C:\\Office\\WINWORD.EXE" },
    { Name: "Microsoft Excel", Target: "C:\\Office\\EXCEL.EXE" },
  ]);
  assert.equal(closestApp("photoshop"), "adobe photoshop 2025");
  assert.equal(closestApp("Photoshop app"), "adobe photoshop 2025");
  assert.equal(closestApp("obs"), "obs studio");
  assert.equal(closestApp("microsoft"), undefined);
  assert.equal(closestApp("zz"), undefined);
  assert.deepEqual(local("open photoshop", "en", "win32"), {
    action: "open",
    text: "adobe photoshop 2025",
  });
  assert.deepEqual(local("photoshop kholo", "auto", "win32"), {
    action: "open",
    text: "adobe photoshop 2025",
  });
  useApplications([]);
});

test("unknown apps open through Windows search, sites as pages", () => {
  assert.deepEqual(local("open wifi settings", "en", "win32"), {
    action: "open",
    text: "wifi settings",
  });
  assert.deepEqual(local("open device manager", "en", "win32"), {
    action: "open",
    text: "device manager",
  });
  for (const text of ["open instagram", "open youtube", "open shutdown"])
    assert.equal(local(text, "en", "win32"), undefined, text);
  assert.equal(local("open wifi settings", "en", "darwin"), undefined);
  assert.equal(search("open instagram"), "https://www.instagram.com/");
  assert.equal(search("Gmail kholo"), "https://mail.google.com/");
  assert.equal(search("go to chatgpt"), "https://chatgpt.com/");
  assert.equal(search("open tradingview"), "https://www.tradingview.com/");
  assert.equal(search("open notepad"), undefined);
  assert.equal(sites.webVersion("whatsapp"), "https://web.whatsapp.com/");
  assert.equal(sites.webVersion("notepad"), undefined);
  assert.deepEqual(sites.named("open the Netflix website"), {
    name: "netflix",
    url: "https://www.netflix.com/",
  });
});

test("Windows shortcuts win over Windows search", () => {
  for (const [text, key] of [
    ["open notifications", "meta+n"],
    ["open start menu", "primary+escape"],
    ["open incognito", "primary+shift+n"],
    ["open clipboard", "meta+v"],
    ["switch window", "alt+tab"],
    ["open run", "meta+r"],
  ])
    assert.deepEqual(
      local(text, "en", "win32"),
      { action: "press", text: key },
      text,
    );
  assert.deepEqual(local("open this pc", "en", "win32"), {
    action: "open",
    text: "files",
  });
});

test("Gmail compose, folders and search open instantly", () => {
  const compose = "https://mail.google.com/mail/?view=cm&fs=1";
  const base = "https://mail.google.com/mail/u/0/#";
  for (const [text, url] of [
    ["compose email", compose],
    ["email likho", compose],
    ["email sabhi@example.com", compose + "&to=sabhi%40example.com"],
    ["open inbox", base + "inbox"],
    ["open sent mail", base + "sent"],
    ["open spam in gmail", base + "spam"],
    ["search gmail for amazon order", base + "search/amazon%20order"],
    ["find refund in my mail", base + "search/refund"],
  ])
    assert.equal(search(text), url, text);
  for (const text of ["open trash", "write an email to sabhi about shoes"])
    assert.equal(sites.gmail(text), undefined, text);
});

test("a tab in a named browser closes the tab, never the window", () => {
  for (const text of [
    "close tab in chrome",
    "close the current tab in chrome",
    "close the chrome tab",
    "chrome ka tab band karo",
  ])
    assert.deepEqual(
      local(text, "auto", "win32"),
      { action: "close_tab", text: "current", browser: "chrome" },
      text,
    );
});
