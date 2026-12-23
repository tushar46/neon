const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mediaRequest, seekKeys, firstVideo } = require("../app/media");

const said = (text) => mediaRequest(text);

test("a song title plays straight away, in English or Hinglish", () => {
  assert.deepEqual(said("play Kesariya"), {
    kind: "media",
    op: "song",
    query: "kesariya",
  });
  assert.equal(
    said("Hey Neon, play Shape of You on YouTube").query,
    "shape of you",
  );
  assert.equal(said("Kesariya gaana bajao").query, "kesariya");
  assert.equal(said("youtube par lofi music chalao").query, "lofi music");
  for (const text of ["play", "pause", "stop", "play it again", "open youtube"])
    assert.equal(said(text), null, text);
});

test("play and pause reach any player, but bare words stay with Neon", () => {
  assert.equal(said("pause the song").op, "pause");
  assert.equal(said("video roko").op, "pause");
  assert.equal(said("music chalao").op, "play");
  assert.equal(said("play the video").op, "play");
});

test("forward and back by seconds, never the browser's Back", () => {
  assert.equal(said("forward 10 seconds").seconds, 10);
  assert.equal(said("rewind 10 sec").seconds, -10);
  assert.equal(said("10 second aage karo").seconds, 10);
  assert.equal(said("10 sec peeche").seconds, -10);
  assert.equal(said("skip 30 seconds").seconds, 30);
  assert.equal(said("rewind").seconds, -10);
  for (const text of ["back", "go back", "go forward", "aage"])
    assert.equal(said(text), null, text);
  assert.deepEqual(seekKeys(10, "chrome"), { key: "l", times: 1 });
  assert.deepEqual(seekKeys(-30, "msedge"), { key: "j", times: 3 });
  assert.deepEqual(seekKeys(10, "vlc"), { key: "alt+right", times: 1 });
  assert.deepEqual(seekKeys(-10, "Microsoft.Media.Player"), {
    key: "left",
    times: 2,
  });
});

test("volume in percent, up and down, and mute", () => {
  assert.equal(said("volume 40 percent").set, 40);
  assert.equal(said("set volume to 75%").set, 75);
  assert.equal(said("volume 50").set, 50);
  assert.equal(said("volume full").set, 100);
  assert.equal(said("volume up").change, 10);
  assert.equal(said("volume badhao").change, 10);
  assert.equal(said("awaaz kam karo").change, -10);
  assert.equal(said("increase volume by 20%").change, 20);
  assert.equal(said("volume 30 kam karo").change, -30);
  assert.equal(said("mute the volume").mute, true);
  assert.equal(said("volume 400").set, 100);
});

test("the top result is the first real video, not an ad", () => {
  const page =
    '{"adSlotRenderer":{"videoId":"AAAAAAAAAAA"}},{"videoRenderer":{"videoId":"dQw4w9WgXcQ","title":1}},{"videoRenderer":{"videoId":"BBBBBBBBBBB"}}';
  assert.equal(firstVideo(page), "dQw4w9WgXcQ");
  assert.equal(firstVideo("<html>nothing</html>"), null);
});

test("the media helper uses Windows' own media controls and main volume", () => {
  const ps = fs.readFileSync(path.join(__dirname, "../app/media.ps1"), "utf8");
  assert.match(ps, /GlobalSystemMediaTransportControlsSessionManager/);
  assert.match(ps, /TryPauseAsync/);
  assert.match(ps, /IAudioEndpointVolume/);
  // "Play" never pauses something already playing.
  assert.match(ps, /\$Do -eq 'play' -and \$state -ne 'Playing'/);
});

test("opening Chrome or YouTube first still plays the song directly", () => {
  for (const [text, query] of [
    ["open chrome youtube play ghost by cheema y", "ghost by cheema y"],
    ["open youtube and play kesariya", "kesariya"],
    ["youtube kholo aur kesariya chalao", "kesariya"],
    ["open chrome and play despacito", "despacito"],
  ])
    assert.equal(said(text)?.query, query, text);
  for (const text of [
    "open chrome",
    "open youtube",
    "open chrome and search cats",
  ])
    assert.equal(said(text), null, text);
});

test("next and previous track, mute, brightness, dark mode and lock", () => {
  const cases = [
    ["next song", { op: "next" }],
    ["agla gaana", { op: "next" }],
    ["previous track", { op: "previous" }],
    ["mute", { op: "volume", mute: true }],
    ["unmute", { op: "volume", mute: false }],
    ["brightness 50", { op: "brightness", set: 50 }],
    ["set brightness to 70%", { op: "brightness", set: 70 }],
    ["brightness kam karo", { op: "brightness", change: -20 }],
    ["turn on dark mode", { op: "theme", dark: true }],
    ["light mode", { op: "theme", dark: false }],
    ["turn off dark mode", { op: "theme", dark: false }],
    ["lock my pc", { op: "lock" }],
    ["pc lock karo", { op: "lock" }],
  ];
  for (const [text, want] of cases)
    assert.deepEqual(said(text), { kind: "media", ...want }, text);
  for (const text of ["skip", "next", "lock", "dark"])
    assert.equal(said(text), null, text);
});
