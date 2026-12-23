// Music, video and sound by voice: "play Kesariya", "Kesariya gaana bajao",
// "forward 10 seconds", "10 second peeche", "volume 40 percent",
// "awaaz badhao". Each becomes one media task that Neon does itself, with no
// AI round trip.

const clean = (text) =>
  String(text || "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/^(?:(?:hey|hi|ok|okay) )?neon[ ,]+/u, "")
    .replace(/^(?:please|can you|could you|zara|jara) /u, "")
    .replace(/[.!?।]+$/u, "")
    .replace(/\s+/g, " ")
    .trim();

const numberWords = {
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  das: 10,
  bees: 20,
  tees: 30,
  chalis: 40,
  pachas: 50,
  sau: 100,
};
const amount = (text) => {
  if (!text) return null;
  const n = Number(text);
  if (Number.isFinite(n)) return n;
  return numberWords[text] ?? null;
};
const num = "(\\d{1,3}|" + Object.keys(numberWords).join("|") + ")";

function seek(s) {
  const unit = "(?:seconds?|secs?|second|sec|s|सेकंड)";
  const ahead =
    "(?:forward|ahead|aage|aagey|age|आगे|skip(?: ahead)?|fast forward)";
  const back = "(?:back(?:ward)?|backwards|rewind|peeche|piche|pichhe|पीछे)";
  const verb = "(?:karo|kar do|kar de|करो|कर दो)";
  // A bare "back" or "go forward" is the browser's, so a time is required,
  // unless the words can only mean the player.
  if (
    /^(?:rewind|fast forward|(?:video|song|gaana|gana) (?:aage|peeche|piche) (?:karo|kar do))$/u.test(
      s,
    )
  )
    return {
      kind: "media",
      op: "seek",
      seconds: /rewind|peeche|piche/u.test(s) ? -10 : 10,
    };
  let m =
    new RegExp(
      `^(?:go |jump |skip |move )?(${ahead}|${back})(?: by)? ${num} ?${unit}(?: ${verb})?$`,
      "u",
    ).exec(s) ||
    new RegExp(
      `^(?:video |song |gaana |gana )?${num} ?${unit} (${ahead}|${back})(?: ${verb})?$`,
      "u",
    ).exec(s);
  if (!m) return null;
  const [word, n] = new RegExp(`^${num}`, "u").test(m[1])
    ? [m[2], m[1]]
    : [m[1], m[2]];
  const seconds = Math.min(600, amount(n) ?? 10);
  if (!seconds) return null;
  return {
    kind: "media",
    op: "seek",
    seconds: new RegExp(`^${back}$`, "u").test(word) ? -seconds : seconds,
  };
}

function volume(s) {
  const sound = "(?:volume|sound|awaaz|awaz|aawaz|आवाज़|आवाज|वॉल्यूम)";
  const pct = "(?: ?(?:%|percent|per cent|pratishat|प्रतिशत))?";
  let m = new RegExp(
    `^(?:set |make |put |change )?(?:the )?(?:system )?${sound} (?:to |at |par |pe |ko )?${num}${pct}(?: (?:karo|kar do|kar de|pe karo|par karo|rakho|करो))?$`,
    "u",
  ).exec(s);
  if (m) return { kind: "media", op: "volume", set: clamp(amount(m[1])) };
  m = new RegExp(
    `^(?:(increase|raise|turn up|decrease|lower|reduce|turn down) (?:the )?${sound}(?: by ${num}${pct})?|${sound} (up|down|badhao|badha do|bada do|kam karo|kam kar do|ghatao|बढ़ाओ|बढ़ा दो|कम करो)(?: by ${num}${pct})?|${sound} ${num}${pct} (badhao|badha do|kam karo|kam kar do|बढ़ाओ|कम करो))$`,
    "u",
  ).exec(s);
  if (m) {
    const word = m[1] || m[3] || m[6];
    const by = amount(m[2] || m[4] || m[5]) ?? 10;
    const down =
      /^(?:decrease|lower|reduce|turn down|down|kam|ghatao|कम)/u.test(word);
    return { kind: "media", op: "volume", change: down ? -by : by };
  }
  if (
    new RegExp(
      `^(?:mute (?:the )?(?:system |computer |pc )?(?:${sound})|${sound} (?:mute|band) (?:karo|kar do)|(?:${sound}) (?:mute|band))$`,
      "u",
    ).test(s)
  )
    return { kind: "media", op: "volume", mute: true };
  if (
    new RegExp(
      `^(?:unmute (?:the )?(?:system |computer |pc )?(?:${sound})|${sound} (?:unmute|wapas|on) (?:karo|kar do))$`,
      "u",
    ).test(s)
  )
    return { kind: "media", op: "volume", mute: false };
  if (
    /^(?:max(?:imum)? volume|full volume|volume (?:full|max(?:imum)?))(?: karo| kar do)?$/u.test(
      s,
    )
  )
    return { kind: "media", op: "volume", set: 100 };
  return null;
}
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));

// "next song", "agla gaana", "previous track": the player's own skip.
function track(s) {
  const what =
    "(?:song|track|video|gaana|gana|music|गाना|वीडियो)(?: (?:chalao|lagao|play karo|bajao))?";
  if (
    new RegExp(
      `^(?:(?:play |go to )?(?:the )?next ${what}|skip (?:this |the )?(?:song|track)|(?:agla|agle|अगला) ${what})$`,
      "u",
    ).test(s)
  )
    return { kind: "media", op: "next" };
  if (
    new RegExp(
      `^(?:(?:play |go to )?(?:the )?(?:previous|last) ${what}|(?:pichla|pichhla|पिछला) ${what})$`,
      "u",
    ).test(s)
  )
    return { kind: "media", op: "previous" };
  if (/^(?:mute|mute karo|mute kar do|म्यूट करो)$/u.test(s))
    return { kind: "media", op: "volume", mute: true };
  if (/^(?:unmute|unmute karo|unmute kar do)$/u.test(s))
    return { kind: "media", op: "volume", mute: false };
  return null;
}

// Screen brightness, dark or light mode, and locking the PC.
function system(s) {
  const bright = "(?:brightness|screen brightness|roshni|रोशनी|ब्राइटनेस)";
  const pct = "(?: ?(?:%|percent|per cent))?";
  let m = new RegExp(
    `^(?:set |make |put |change )?(?:the )?${bright} (?:to |at |par |pe |ko )?${num}${pct}(?: (?:karo|kar do|rakho|करो))?$`,
    "u",
  ).exec(s);
  if (m) return { kind: "media", op: "brightness", set: clamp(amount(m[1])) };
  m = new RegExp(
    `^(?:(increase|raise|turn up|decrease|lower|reduce|turn down|dim) (?:the )?${bright}(?: by ${num}${pct})?|${bright} (up|down|badhao|badha do|kam karo|kam kar do|बढ़ाओ|कम करो)(?: by ${num}${pct})?)$`,
    "u",
  ).exec(s);
  if (m) {
    const word = m[1] || m[3];
    const by = amount(m[2] || m[4]) ?? 20;
    const down = /^(?:decrease|lower|reduce|turn down|dim|down|kam|कम)/u.test(
      word,
    );
    return { kind: "media", op: "brightness", change: down ? -by : by };
  }
  m =
    /^(?:(?:turn on|enable|switch to|use|start|on) (?:the )?(dark|light) (?:mode|theme)|(dark|light) (?:mode|theme)(?: (?:on|chalu|karo|kar do|lagao|on karo))?)$/u.exec(
      s,
    );
  if (m) return { kind: "media", op: "theme", dark: (m[1] || m[2]) === "dark" };
  m =
    /^(?:turn off|disable|switch off|band karo) (?:the )?(dark|light) (?:mode|theme)$|^(dark|light) (?:mode|theme) (?:off|band karo|band kar do)$/u.exec(
      s,
    );
  if (m) return { kind: "media", op: "theme", dark: (m[1] || m[2]) !== "dark" };
  if (
    /^(?:lock (?:the |my |this )?(?:computer|pc|laptop|screen|system)|lock (?:computer|pc|laptop|screen)|(?:pc|computer|laptop|system|screen) lock (?:karo|kar do|kar de)|lock kar do)$/u.test(
      s,
    )
  )
    return { kind: "media", op: "lock" };
  return null;
}

// "play X", "play X on youtube", "X bajao", "X gaana chalao". Bare player
// words ("play the video", "play") stay with the player controls.
function song(s) {
  const m =
    /^(?:play|bajao|chalao|laga do|lagao|sunao)(?: (?:the )?(?:song|music|gaana|gana|video))? (.+?)(?: (?:on|in|par|pe) (?:youtube|yt|you tube|यूट्यूब))?$/u.exec(
      s,
    ) ||
    /^(?:youtube|yt) (?:par|pe|on) (.+?) (?:play karo|play kar do|bajao|chalao|chala do|lagao|laga do|sunao)$/u.exec(
      s,
    ) ||
    /^(.+?) (?:(?:song|gaana|gana|गाना|video) )?(?:play karo|play kar do|bajao|baja do|chalao|chala do|lagao|laga do|sunao|सुनाओ|बजाओ|चलाओ|लगाओ)(?: (?:youtube|yt) (?:par|pe|पर))?$/u.exec(
      s,
    );
  if (!m) return null;
  const query = m[1]
    .replace(/^(?:a |the |some |koi |ek )/u, "")
    .replace(/ (?:on|in|par|pe) (?:youtube|yt)$/u, "")
    .replace(/ (?:song|gaana|gana|गाना)$/u, " song")
    .trim();
  if (
    !query ||
    query.length > 150 ||
    /^(?:it|this|that)\b/u.test(query) ||
    /^(?:it|this|that|the video|video|music|again|next|previous|pause|ye|yeh|isko|usko|youtube|यूट्यूब)$/u.test(
      query,
    ) ||
    /^(?:the |this |current )?video$/u.test(query)
  )
    return null;
  return { kind: "media", op: "song", query };
}

// "pause the song", "video roko", "music chalao": play or pause whatever is
// playing. Bare "pause", "play" and "stop" stay with Neon's own controls.
function playback(s) {
  const what =
    "(?:the |this |current )?(?:song|music|gaana|gana|video|youtube|media|player|track|गाना|वीडियो|म्यूजिक)";
  const m =
    new RegExp(
      `^(pause|play|resume|stop|continue) ${what}(?: again)?$`,
      "u",
    ).exec(s) ||
    new RegExp(
      `^(?:is |ye |yeh )?${what} (?:ko )?(pause|play|resume|roko|rok do|rok de|band karo|band kar do|chalao|chala do|wapas chalao|pause karo|pause kar do|play karo|play kar do|resume karo|रोको|रोक दो|चलाओ|चला दो|बंद करो)$`,
      "u",
    ).exec(s);
  if (!m) return null;
  const word = m[1];
  return {
    kind: "media",
    op: /^(?:pause|stop|rok|band|रोक|बंद)/u.test(word) ? "pause" : "play",
  };
}

// "open chrome youtube play X", "open youtube and play X", "YouTube kholo
// aur X chalao": opening the browser or YouTube first is part of playing.
const opener =
  /^(?:(?:open|launch|start) )?(?:(?:google )?chrome|edge|microsoft edge|firefox|brave|(?:the )?browser)(?: (?:kholo|khol do|open karo|open kar do))?(?: (?:and|aur|then|phir|and then|me|mein|par|pe|in))? /u;
const site =
  /^(?:(?:open|launch|go to) )?(?:youtube|yt|you tube|यूट्यूब)(?: (?:kholo|khol do|khol ke|kholke|open karo|open kar do|open karke))?(?: (?:and|aur|then|phir|and then|me|mein|par|pe|on|in))? /u;
function mediaRequest(text) {
  let s = clean(text);
  const bare = s;
  s = s.replace(opener, "");
  s = s.replace(site, "");
  // Only playing a song may follow the opening words.
  if (s !== bare) {
    const task = song(s) || playback(s);
    return task?.op === "song" ? task : null;
  }
  if (!s || s.length > 200) return null;
  return (
    playback(s) || track(s) || seek(s) || volume(s) || system(s) || song(s)
  );
}

// Keys that move a player by about ten seconds, by app.
function seekKeys(seconds, app = "") {
  const forward = seconds > 0;
  const size = Math.abs(seconds);
  if (/vlc/i.test(app))
    return {
      key: forward ? "alt+right" : "alt+left",
      times: Math.max(1, Math.round(size / 10)),
    };
  if (/chrome|msedge|edge|firefox|brave|opera|vivaldi|youtube/i.test(app))
    return {
      key: forward ? "l" : "j",
      times: Math.max(1, Math.round(size / 10)),
    };
  // Media Player, Movies & TV and most players move five seconds per arrow.
  return {
    key: forward ? "right" : "left",
    times: Math.max(1, Math.round(size / 5)),
  };
}

// The first real video in a YouTube results page. Ads and shorts shelves use
// other renderers, so the first videoRenderer is the top result.
function firstVideo(html) {
  const m = /"videoRenderer":\{"videoId":"([\w-]{11})"/.exec(
    String(html || ""),
  );
  return m ? m[1] : null;
}

module.exports = { mediaRequest, seekKeys, firstVideo, clamp };
