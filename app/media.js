// Music, video and sound by voice: "play Kesariya", "Kesariya gaana bajao",
// "forward 10 seconds", "10 second peeche", "volume 40 percent",
// "awaaz badhao". Each becomes one media task that Neon does itself, with no
// AI round trip. People rarely say just that, so the words around a request
// ("So, …", "…on YouTube in Chrome browser") are dropped first.
const { normal, plain, sentences, alike } = require("./spoken");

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
  if (
    /^(?:play (?:the )?next(?: one)?|next one|agla wala(?: chalao)?)$/u.test(s)
  )
    return { kind: "media", op: "next" };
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

// Where to play it. Neon plays songs on YouTube, in the browser.
const place =
  "(?:(?:the |my |a |new |google )*(?:chrome|youtube|you tube|yt|browser|edge|firefox|brave|tab|laptop|computer|pc|internet|यूट्यूब|क्रोम)(?: browser| app| website| music| tab)*)";
const where = new RegExp(
  `[ ,.]+(?:(?:on|in|at|from|using|with|through|via) ${place}|${place} (?:par|pe|per|mein|me|से|se|पर|में))$`,
  "u",
);
// Other players keep their own search, so those requests go to the AI.
const player =
  "(?:spotify|netflix|prime(?: video)?|amazon(?: music| prime)?|(?:jio ?)?hotstar|(?:jio ?)?saavn|gaana(?: app|\\.com)|wynk|apple music|sound ?cloud|vlc|media player|instagram|facebook|twitch)";
const elsewhere = new RegExp(
  `(?: (?:on|in|from|with|using) ${player}(?: app)?$|^${player}(?: app)? (?:par|pe|mein|me|पर|में) )`,
  "u",
);
// Another thing to do. A song is then only part of the request.
const work =
  "(?:open|close|type|write|click|search|find|send|email|mail|message|call|scroll|delete|remove|save|create|make|copy|paste|move|minimi[sz]e|maximi[sz]e|download|upload|share|set|turn|reply|post|pause|stop|increase|decrease|kholo|khol|likho|bhejo|band|banao|dhundo|hatao)";
const alsoWork = new RegExp(
  `(?:^|[ ,.])(?:and|then|aur|phir|fir|और|फिर)[ ,]+(?:then |phir )?(?:\\S+ ){0,3}?${work}(?: |$)`,
  "u",
);
const doesWork = new RegExp(`(?:^| )${work}(?: |$)`, "u");
// Words that point at something on screen or say nothing: not a title.
const vague =
  /^(?:(?:it|this|that|these|those|the|a|an|any|some|one|ones|first|second|third|last|next|previous|same|other|another|video|videos|song|songs|music|track|result|option|file|clip|movie|recording|slide ?show|presentation|game|games|wala|wali|ye|yeh|wo|woh|vo|koi|ek|isko|usko|ise|use|gaana|gaane|gana|gane|something|anything|again|now|here|there|on|in|at|to|for|of|and|from|me|my|you|your|youtube|yt|chrome|browser|please|number|pause|play|ab|phir|से|यूट्यूब|वीडियो|गाना|गाने|ये|यह|वो)[ ,.]*)+$/u;
// "Notepad chalao", "alarm laga do": run or set something, not play it.
const notSong =
  /(?:^| )(?:alarm|reminder|timer|stop ?watch|wallpaper|screen ?saver|password|lock|theme|filter|formula|border|meeting|chart|graph|indicator|stop ?loss|target|order|trade|tabs?|windows?|apps?|software|program|folder|document|sheet|excel|word|notepad|browser|calculator|settings?|wi-?fi|bluetooth|hotspot|internet|camera|mic|microphone|screen|brightness|volume|sound|awaaz|mode|side|terminal|command|code|script|server|update|scan|antivirus)$/u;
// Ads are skipped anyway.
const ads =
  /[ ,]+(?:and |aur )?(?:skip|remove|no|without) (?:the |all |any )?(?:ads?|adds?|advertisements?)$/u;
const title = (text) =>
  text
    .replace(/^(?:me |us |for me )/u, "")
    .replace(
      /^(?:a |an |the |some |koi |ek )?(?:song|music|gaana|gana|video|track)(?: called| named| name| titled)? /u,
      "",
    )
    .replace(/^(?:a |the |some |koi |ek )/u, "")
    .replace(/ (?:song|gaana|gana|गाना)$/u, " song")
    .replace(/ (?:ka|ke|ki|का) song$/u, " songs")
    .replace(/ (?:wala|wali|वाला) song$/u, "")
    .replace(/[ ,.]+$/u, "")
    .trim();
function usable(query) {
  return (
    !!query &&
    query.length <= 150 &&
    !/^(?:it|this|that)\b/u.test(query) &&
    !vague.test(query)
  );
}
// "play X", "play X on YouTube in Chrome", "X bajao", "X gaana chalao". Bare
// player words ("play the video", "play") stay with the player controls.
function song(s) {
  s = s.replace(ads, "");
  if (elsewhere.test(s) || / (?:in |on )?full ?screen(?: mode)?$/u.test(s))
    return null;
  for (let i = 0; i < 4; i++) {
    const next = s.replace(where, "");
    if (next === s || !next) break;
    s = next;
  }
  // "Play on YouTube Ghost": the place can come first.
  s = s.replace(
    new RegExp(`^(play|stream) (?:(?:on|in|from) ${place}[ ,]+)+(?=.)`, "u"),
    "$1 ",
  );
  s = s.replace(
    new RegExp(
      `^(?:(?:on|in) ${place}|${place} (?:par|pe|per|mein|me|पर|में))[ ,]+(?=.)`,
      "u",
    ),
    "",
  );
  const looked =
    /^(?:search|find|look up|look for)(?: for)? (.+?)(?: (?:on|in) (?:youtube|yt|you tube))? (?:and|then|aur|and then) play(?: (?:it|that|this|the (?:first|top)(?: (?:video|one|result|song))?))?$/u.exec(
      s,
    );
  const before =
    /^(?:play|start playing|stream|listen to|hear|put on (?=(?:the |a |some )?(?:song|music|video) )|bajao|chalao|laga do|lagao|sunao|प्ले|बजाओ|चलाओ|सुनाओ|लगाओ) ?(.+)$/u.exec(
      s,
    );
  const behind =
    /^(.+?) (?:play karo|play kar do|play kar de|bajao|baja do|bajana|chalao|chala do|chala de|lagao|laga do|laga de|sunao|suna do|सुनाओ|बजाओ|बजा दो|चलाओ|चला दो|लगाओ|लगा दो|प्ले करो|प्ले कर दो)$/u.exec(
      s,
    );
  // "Gaana chalao Ghost", "ek song bajao Kesariya".
  const after =
    /^(?:ek |koi |the |a )?(?:gaana|gana|song|video|गाना) (?:play karo|play kar do|bajao|baja do|chalao|chala do|lagao|laga do|sunao|suna do|play|बजाओ|चलाओ|लगाओ|सुनाओ) (.+)$/u.exec(
      s,
    );
  const m = looked || before || after || behind;
  if (!m || alsoWork.test(m[1])) return null;
  let query = title(m[1]);
  // "Kesariya gaana bajao": the word only says it's a song.
  if (m === behind) query = query.replace(/(?<=.) song$/u, "");
  if (!usable(query) || (m === behind && notSong.test(query))) return null;
  return { kind: "media", op: "song", query };
}
// Right after a song: "No, no, no. Ghost by Cheema Y" names the right one, and
// "By Cheema Y" says whose it is.
const wrong =
  /^(?:(?:no|nope|nah|nahi|nahin|not|wrong|galat|arre|wait|stop|this|that|the|one|song|video|gaana|it|it's|its|is|isn't|ye|yeh|wala|नहीं|गलत|ये|यह)[ ,.!]*)+$/u;
function corrected(list, recent) {
  const artist =
    /^(?:(?:the one|that one|song|it's|its) )*by (?!(?:the|now|mistake|accident|default|myself|yourself|tomorrow|today)(?: |$))(\S.{1,60})$/u.exec(
      plain(list.at(-1)),
    )?.[1];
  if (artist && list.length === 1)
    return typeof recent === "string"
      ? {
          kind: "media",
          op: "song",
          query: recent.replace(/ by .+$/u, "") + " by " + artist,
        }
      : null;
  let said = list.length > 1 ? list.at(-1) : null;
  if (said && !list.slice(0, -1).every((s) => wrong.test(normal(s))))
    return null;
  said ??=
    /^(?:no|nope|nahi|nahin|wrong(?: song| one| video)?|not (?:this|that)(?: one| song| video)?|galat(?: gaana)?|(?:ye|yeh) nahi|नहीं)[ ,.]+(.+)$/u.exec(
      normal(list[0]),
    )?.[1];
  const s = said && plain(said);
  if (
    !s ||
    s.split(" ").length > 10 ||
    wrong.test(s) ||
    doesWork.test(s) ||
    /(?:^| )(?:don't|do not|not|never|mat|nahi|why|what|who|when|how|where|which|kya|kyun|kaun|cancel|leave|enough|listen|wait|close|okay|ok|yes|back|forward)(?: |$)/u.test(
      s,
    )
  )
    return null;
  const query = title(s.replace(where, "").replace(where, ""));
  if (!usable(query)) return null;
  // Small talk after a song is no correction: "No, it sounds good". It has to
  // be nearly the same title or name an artist. The AI judges the rest.
  if (
    typeof recent === "string" &&
    !alike(query, recent) &&
    !/^(?!(?:i|we|you|he|she|it|they|there)(?:'\S+)? )\S.* by \S/u.test(query)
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
  if (!m)
    return /^(?:stop playing(?: (?:it|this|music|songs?))?|(?:turn|switch) (?:off )?(?:the |this )?(?:music|song|video|gaana)(?: off)?|(?:turn|switch) off (?:the |this )?(?:music|song|video|gaana))$/u.test(
      s,
    ) && / off(?: |$)|^stop/.test(s)
      ? { kind: "media", op: "pause" }
      : null;
  const word = m[1];
  return {
    kind: "media",
    op: /^(?:pause|stop|rok|band|रोक|बंद)/u.test(word) ? "pause" : "play",
  };
}

// "Skip the ad", "ad hatao": press YouTube's Skip button.
const skipAd =
  /^(?:(?:skip|remove|close|hatao)(?: (?:the|this|that|all|is|ye|yeh))? (?:ads?|adds?|advert|advertisements?|विज्ञापन)|(?:is |ye |yeh )?(?:ads?|adds?|advertisements?|विज्ञापन) (?:ko )?(?:skip|hatao|hata do|hata de|remove|band|हटाओ|हटा दो)(?: karo| kar do| kar de)?)$/u;
// With a player in front, or after a song, one word is enough. "Stop" is not
// among them: it always stops Neon itself.
function oneWord(s) {
  const op =
    /^(?:pause(?: it| karo| kar do)?|roko|rok do|rok de|रोको|रोक दो)$/u.test(s)
      ? "pause"
      : /^(?:play(?: it| karo| kar do)?|resume(?: it| karo)?|unpause|continue playing|chala do|wapas chalao|चला दो)$/u.test(
            s,
          )
        ? "play"
        : /^(?:next|agla|अगला)$/u.test(s)
          ? "next"
          : /^(?:previous|pichla|पिछला)$/u.test(s)
            ? "previous"
            : /^skip(?: it| karo| kar do)?$/u.test(s)
              ? "skip_ad"
              : null;
  return op && { kind: "media", op };
}

// "open chrome youtube play X", "open youtube and play X", "YouTube kholo
// aur X chalao": opening the browser or YouTube first is part of playing.
const opener =
  /^(?:(?:open|launch|start|go to) )?(?:(?:google )?chrome|edge|microsoft edge|firefox|brave|(?:the )?browser)(?: browser)?(?: (?:kholo|khol do|open karo|open kar do))?(?:,? (?:and|aur|then|phir|and then|me|mein|par|pe|in))?[ ,.]+/u;
const site =
  /^(?:(?:open|launch|go to) )?(?:the )?(?:youtube|yt|you tube|यूट्यूब)(?: (?:kholo|khol do|khol ke|kholke|open karo|open kar do|open karke|खोलो))?(?:,? (?:and|aur|then|phir|and then|me|mein|par|pe|on|in|पर|में|और))?[ ,.]+/u;
// "Thank you", "quickly": said after the request, nothing more to do.
const chatter =
  /^(?:thanks|thank you|please|okay|ok|now|quickly|fast|jaldi|abhi|bas|that's it|hurry up|come on|got it|samjhe|do it|yes|haan)$/u;
function whole(s) {
  const bare = s;
  s = s.replace(opener, "").replace(site, "");
  // Only playing a song may follow the opening words.
  if (s !== bare) {
    const task = song(plain(s)) || song(bare);
    return task?.op === "song" ? task : null;
  }
  if (skipAd.test(s)) return { kind: "media", op: "skip_ad" };
  return (
    playback(s) || track(s) || seek(s) || volume(s) || system(s) || song(s)
  );
}
// `recent`: the song asked for a moment ago, so "No. Ghost" can correct it.
// `player`: something that plays is in front, or Neon started a song today.
function mediaRequest(text, recent = "", player = false) {
  if (typeof text !== "string" || text.length > 400) return null;
  // "Play Ghost. By Cheema Y. On YouTube." is one request.
  const list = [];
  for (const part of sentences(text))
    if (
      list.length &&
      /^(?:by|from|on|in|of|with|ft|feat|par|pe) /iu.test(part)
    )
      list[list.length - 1] += " " + part;
    else list.push(part);
  while (list.length > 1 && chatter.test(normal(list.at(-1)))) list.pop();
  const last = list.at(-1);
  if (!last || require("./commands").declinedAction(last)) return null;
  const s = plain(last);
  if (!s || s.length > 200) return null;
  const task = whole(s) || (player && list.length === 1 && oneWord(s)) || null;
  if (!task) return recent ? corrected(list, recent) : null;
  // Only the last sentence counts, unless an earlier one asks for more work.
  // "I didn't ask for this video. Play Ghost." is one request; "Open Notepad
  // and write hello. Play Ghost." is two, for the AI.
  const more = list
    .slice(0, -1)
    .map(plain)
    .some(
      (s) =>
        doesWork.test(s) &&
        // The new song takes the old one's place.
        !/^(?:stop|pause|close|change|skip)(?: (?:it|this|that|the))?(?: (?:song|video|music|one))?$/u.test(
          s,
        ) &&
        !/(?:^| )(?:not|n't|don't|didn't|never|mat|nahi)(?: |$)/u.test(s) &&
        (s + " ").replace(opener, "").replace(site, "").trim(),
    );
  return more ? null : task;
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
const topVideo = /"videoRenderer":\{"videoId":"([\w-]{11})"/;
function firstVideo(html) {
  const m = topVideo.exec(String(html || ""));
  return m ? m[1] : null;
}
// Its title, for the activity log.
function firstTitle(html) {
  const text = String(html || "");
  const at = topVideo.exec(text)?.index;
  const m =
    at == null
      ? null
      : /"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.){1,300})"/.exec(
          text.slice(at, at + 20000),
        );
  try {
    return m ? JSON.parse(`"${m[1]}"`).slice(0, 120) : "";
  } catch {
    return "";
  }
}
// "ghost by cheema y" → "Ghost by Cheema Y", to show and to say.
const small = new Set(
  "a an and at by feat ft for from in of on or the to ka ke ki ko se".split(
    " ",
  ),
);
const display = (query) =>
  query
    .split(" ")
    .map((word, i) =>
      i && small.has(word)
        ? word
        : word.replace(/^\P{L}*\p{Ll}/u, (c) => c.toUpperCase()),
    )
    .join(" ");

module.exports = {
  mediaRequest,
  seekKeys,
  firstVideo,
  firstTitle,
  display,
  clamp,
};
