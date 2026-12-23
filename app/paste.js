// Paste through the clipboard without losing what the person had there.
const { randomUUID } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

const raw = (name) => `electron application/osclipboard;format="${name}"`;
const MARK = raw("application/x-neon-paste");
// The desktop adds these to every copy. They aren't part of the contents.
const bookkeeping = new Set(
  ["TARGETS", "TIMESTAMP", "MULTIPLE", "SAVE_TARGETS"].map(raw),
);
const LIMIT = 1000;

// When the app that owns the clipboard hangs, Electron doesn't report an error.
// It waits for seconds and returns nothing, which looks like an empty clipboard.
async function prompt(read, limit) {
  const started = performance.now();
  const late = new AbortController();
  try {
    const value = await Promise.race([
      read(),
      delay(limit, null, { signal: late.signal }).then(() => {
        throw Error("Clipboard timed out");
      }),
    ]);
    if (performance.now() - started > limit) throw Error("Clipboard timed out");
    return value;
  } finally {
    late.abort();
  }
}

// Returns one record per clipboard item, or [] only if nothing was copied.
// Throws if any part can't be read, because then it can't be put back.
async function save(place, limit = LIMIT) {
  const records = [];
  for (const item of await prompt(() => place.read(), limit)) {
    const types = item.types.filter((type) => !bookkeeping.has(type));
    if (!types.length) {
      if (item.types.length) throw Error("Clipboard contents are unreadable");
      continue;
    }
    const record = {};
    let size = 0;
    for (const type of types) {
      record[type] = await prompt(() => item.getType(type), limit);
      size += record[type].size ?? 1;
    }
    if (!size) throw Error("Clipboard contents are unreadable");
    records.push(record);
  }
  return records;
}

// A newer copy, even of the same text, doesn't carry our mark.
async function owns(place, ...tokens) {
  // Our own contents read back at once. A slow answer comes from another app.
  const items = await prompt(() => place.read(), LIMIT);
  for (const item of items)
    if (item.types.includes(MARK))
      return tokens.includes(await (await item.getType(MARK)).text());
  return false;
}

// An app that is busy, like a page that still loads, reads the clipboard long
// after the keys were sent. Put back too early, the person's own copy goes in
// instead of the text. With `hold`, it is put back that much later.
let held = null;

// Give the person their clipboard back now, before a key that uses it. A paste
// that was sent a moment ago still gets its text.
async function settle() {
  const last = held;
  if (!last) return;
  await delay(Math.max(0, last.sent + 600 - performance.now()));
  if (held !== last) return;
  held = null;
  clearTimeout(last.timer);
  await last.restore();
}

async function paste(
  text,
  { places, ClipboardItem, beforeSend, send, signal, limit, hold = 0 },
) {
  let saved;
  signal?.throwIfAborted();
  const last = held;
  held = null;
  clearTimeout(last?.timer);
  // Neon's last text is still there. What the person had is known already.
  if (last && (await owns(last.place, last.token).catch(() => false)))
    saved = [last.saved];
  else
    try {
      saved = [];
      for (const place of places) {
        saved.push(await save(place, limit));
        signal?.throwIfAborted();
      }
    } catch {
      signal?.throwIfAborted();
      throw Error(
        "Couldn’t save your clipboard, so nothing was pasted. Copy something else and try again.",
      );
    }
  const token = randomUUID();
  const restore = async () => {
    let restored = true;
    for (const [i, place] of places.entries())
      try {
        // The last text can still be there when this one never got in.
        if (!(await owns(place, token, last?.token))) continue;
        if (saved[i].length)
          await place.write(
            saved[i].map((record) => new ClipboardItem(record)),
          );
        else place.clear();
      } catch {
        restored = false;
      }
    return restored;
  };
  let sent = false,
    restored = true;
  try {
    for (const place of places) {
      signal?.throwIfAborted();
      await place.write([
        new ClipboardItem({
          "text/plain": text,
          [MARK]: new Blob([token]),
        }),
      ]);
    }
    signal?.throwIfAborted();
    await beforeSend?.();
    signal?.throwIfAborted();
    // Shift+Insert can use either selection. A new copy invalidates the
    // proposed paste even when its text happens to match.
    // Before sending, an unreadable clipboard must also cancel the paste.
    const held = await Promise.all(
      places.map((place) => owns(place, token).catch(() => false)),
    );
    signal?.throwIfAborted();
    if (!held.every(Boolean))
      throw Error("Clipboard changed. Nothing was pasted.");
    await send();
    sent = true;
  } finally {
    if (sent && hold && places.length === 1) {
      const mine = {
        place: places[0],
        saved: saved[0],
        token,
        restore,
        sent: performance.now(),
        timer: setTimeout(() => {
          if (held === mine) held = null;
          restore();
        }, hold),
      };
      held = mine;
    } else restored = await restore();
  }
  if (!restored) throw Error("Couldn’t put your clipboard back.");
}
module.exports = { paste, settle, MARK };
