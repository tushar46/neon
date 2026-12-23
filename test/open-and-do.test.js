// "Open X and do Y": Y is something to do in X, never a second app.
const test = require("node:test");
const assert = require("node:assert/strict");
const { planRequest } = require("../app/task-plan");
const { local, splitRequest } = require("../app/commands");
const { desktopRequest } = require("../app/desktop-voice");
const { describesText } = require("../app/dictation");
const { useApplications } = require("../app/windows-apps");
const open = (text) => ({ kind: "local", step: { action: "open", text } });

test("what follows an app is done inside it, not opened", () => {
  for (const [text, head, rest] of [
    [
      "open notepad app and type randomly 30 words",
      "open notepad app",
      "type randomly 30 words",
    ],
    [
      "open notepad blank and type randomly 30 words",
      "open notepad blank",
      "type randomly 30 words",
    ],
    [
      "open whatsapp and search savi ibs contact",
      "open whatsapp",
      "search savi ibs contact",
    ],
    ["open whatsapp search savi", "open whatsapp", "search savi"],
    ["open whatsapp and call savi", "open whatsapp", "call savi"],
    ["open notepad, type hello", "open notepad", "type hello"],
    ["open notepad and in it type hello", "open notepad", "type hello"],
  ]) {
    assert.equal(planRequest(text, "win32"), undefined, text);
    assert.equal(desktopRequest(text, "win32"), undefined, text);
    assert.equal(local(text, "auto", "win32"), undefined, text);
    assert.deepEqual(splitRequest(text, "win32"), [head, rest], text);
    assert.equal(local(head, "auto", "win32").action, "open", head);
  }
});

test("a list of apps still opens each of them", () => {
  assert.deepEqual(planRequest("open notepad and chrome", "win32").steps, [
    open("notepad"),
    open("chrome"),
  ]);
  assert.deepEqual(
    planRequest("open notepad and open device manager", "win32").steps,
    [open("notepad"), open("device manager")],
  );
  // A name nobody knows is not guessed at.
  assert.equal(planRequest("open notepad and qwxz", "win32"), undefined);
});

test("an app whose name holds a verb stays one app", (t) => {
  t.after(() => useApplications([]));
  useApplications([
    {
      Name: "Spotify Play Along",
      Target: "C:\\Program Files\\Along\\along.exe",
    },
  ]);
  const text = "open spotify play along";
  assert.deepEqual(splitRequest(text, "win32"), [text]);
  assert.deepEqual(local(text, "auto", "win32"), {
    action: "open",
    text: "spotify play along",
  });
});

test("a blank Notepad is Notepad, with nothing in it", () => {
  for (const text of [
    "open notepad blank",
    "open a blank notepad",
    "open new notepad file",
    "notepad blank kholo",
  ]) {
    assert.deepEqual(
      planRequest(text, "win32"),
      { kind: "blank", app: "notepad" },
      text,
    );
    assert.deepEqual(local(text, "auto", "win32"), {
      action: "open",
      text: "notepad",
    });
  }
  assert.equal(planRequest("open notepad", "win32"), undefined);
});

test("a described text is written by the AI, given words are typed", () => {
  for (const text of [
    "randomly 30 words",
    "30 random words",
    "5 names of fruits",
    "a poem about rain",
    "a leave application to my boss",
    "something funny",
    "ek kavita",
    "some text",
  ]) {
    assert.equal(describesText(text), true, text);
    assert.equal(local("type " + text, "auto", "win32"), undefined, text);
  }
  for (const text of [
    "hello world",
    "meeting at 5 with ravi",
    "one two three",
    "Dear team, the meeting is at 5 PM",
    "a very good morning to all",
    '"a poem about rain"',
    "mera naam savi hai",
  ]) {
    assert.equal(describesText(text), false, text);
    assert.deepEqual(local("type " + text, "auto", "win32"), {
      action: "type",
      text,
    });
  }
});
