// How people really talk: "So, play Ghost on YouTube in Chrome browser",
// "Eh, now open YouTube", "No, no, I said volume 40 please". This drops the
// words around a request, so a plain one is done at once instead of being
// guessed at. It never adds or changes what was asked.

const normal = (text) =>
  String(text || "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[’‘]/gu, "'")
    .replace(/\s+/gu, " ")
    .trim();

// Words in front of a request that say nothing about it.
const fillers = [
  "(?:(?:hey|hi|hello|ok|okay|suno|namaste) )?neon",
  "so|eh+|uh+|um+|hm+|er+|ah+|oh+|well|now|please|just|then|and|also",
  "okay|ok|alright|all right|yeah|yes|yep|hey|listen(?! to )|look(?! (?:for|up|at) )",
  "actually|basically|like|wait|sorry|again",
  "arre|arrey|arey|accha|achha|acha|haan|han|bhai|yaar",
  "ab|abhi|toh|to|phir|fir|aur|zara|jara|suno|dekho|chalo|sun",
  "अब|और|फिर|ज़रा|जरा|भाई|यार|अच्छा|हाँ|हां|सुनो",
  "i (?:said|say|told you|tell you|am telling you|am saying|mean|meant)(?: to| that)?",
  "i'm (?:telling you|saying)(?: to| that)?",
  "i(?: want| wanted| need|'d like| would like)(?: you)? to",
  "(?:can|could|would|will) you(?: please)?",
  "you (?:have to|need to|should|can)|let's|lets|let us|go ahead and|try to",
  "mujhe|mere liye|मुझे|मेरे लिए",
].join("|");
const no = "no|nope|nah|nahi|nahin|na|नहीं";
const gap = "[ ,.!;:-]+";
const lead = new RegExp(`^(?:${fillers}|${no})(?:${gap}|$)`, "iu");
// A "no" right in front of a command can belong to it, unless the person
// paused: "No, scroll up" is a request, "nahi kholo" is the opposite of one.
const pausedLead = new RegExp(
  `^(?:(?:${fillers})(?:${gap}|$)|(?:${no}) ?[,.!;:-]${gap}?)`,
  "iu",
);
// Words behind it.
const tail =
  /[ ,]+(?:please|for me|right now|now|thanks|thank you|okay|ok|yaar|bhai|na|jaldi|jaldi se|abhi|mere liye|यार|भाई|ना|अभी|जल्दी)$/iu;
const end = /[ .!?।,]+$/u;
function strip(s, pattern, times) {
  for (let i = 0; i < times; i++) {
    const next = s.replace(pattern, "");
    // "Neon", "okay": nothing else was said.
    if (next === s || !next) break;
    s = next;
  }
  return s;
}
const behind = (s) => {
  s = s.replace(end, "");
  for (let i = 0; i < 4; i++) s = strip(s, tail, 1).replace(end, "");
  return s;
};
const plain = (text) => behind(strip(normal(text).replace(end, ""), lead, 12));
// The same for a command of any kind, with its capitals: "So, close this tab
// please" → "close this tab". What is dictated stays as it was said.
function bare(text) {
  const s = strip(
    String(text || "")
      .replace(/[’‘]/gu, "'")
      .trim(),
    pausedLead,
    12,
  );
  return /^(?:type|write|dictate|likho|लिखो|note|remember)(?:\s|$)/iu.test(s)
    ? s
    : behind(s.replace(/\s+/gu, " "));
}

// "I didn't say that. Play Ghost." → ["I didn't say that", "Play Ghost"].
// A dot inside a name (Mr. Bean, amazon.in, 2.5) doesn't end a sentence.
function sentences(text) {
  return String(text || "")
    .split(
      /(?<!\b(?:mr|mrs|ms|dr|st|ft|feat|vs|vol|pt|[a-z]))(?!(?<=\bno)\.\s*\d)[.!?।]+(?:\s+|$)/iu,
    )
    .map((s) => s.trim())
    .filter(Boolean);
}

// Pieces of a sentence, noise, or a "No" heard as "Now". Nothing to act on.
const empty = new Set(
  (
    "a an the and or but so then than now any some on in at to of off is it its was were are am be been " +
    "i me my we us you your he she they them that's there here with for from by as if uh um hmm hm eh ah oh er " +
    "well just like very too also only even still " +
    "toh na ne ka ki ke ko se me mein hai hain tha thi the ho hoga kya jo wo woh vo ye yeh " +
    "और तो में का की के को से है हैं था थी थे हो जो वो ये यह"
  ).split(" "),
);
function scrap(text) {
  const words = normal(text).match(/[\p{L}\p{M}\p{N}']+/gu) || [];
  return words.length <= 4 && words.every((w) => empty.has(w));
}

// Only the wake word, a greeting or a scrap: nobody asked for anything. The
// wake word is often heard as another name ("Hey Leon").
const greeting = new RegExp(
  "^(?:" +
    [
      "(?:(?:hey|hay|hi|hello|he|ok|okay|suno|namaste|हे|हैलो|सुनो|नमस्ते) )?(?:neon|nion|nian|neeon|niyon|leon|neo|नियॉन|नीऑन|निओन|नियोन)",
      "hey|hi|hello|hey there|hello there|namaste|हैलो|नमस्ते",
      "good (?:morning|afternoon|evening|night)",
      "(?:are )?you there|(?:can|do) you hear me|how are you|kaise ho|sun rahe ho",
      "thanks|thank you(?: so much| very much)?|shukriya|dhanyavad|bye|bye bye|goodbye",
    ].join("|") +
    ")$",
  "u",
);
function idle(text) {
  const list = sentences(text);
  return (
    list.length > 0 &&
    list.every((part) =>
      normal(part)
        .split(/[,;:!?]+/u)
        .map((s) => s.trim())
        .every((s) => !s || greeting.test(s) || scrap(s)),
    )
  );
}

// Two spellings of the same title: "goes by shima white" and "Ghost by Cheema
// Y", "केसरिया" and "Kesariya". Different songs stay well below the limit.
const padding = new Set(
  (
    "a an the by from of and in on feat ft song songs video music track audio " +
    "official original full hd lyrics lyrical gaana gana ka ke ki ko wala wali youtube"
  ).split(" "),
);
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return row[b.length];
}
const closeness = (a, b) =>
  1 - distance(a, b) / Math.max(a.length, b.length, 1);
// Spellings that sound the same: "Cheema" and "Shima", "Faasle" and "Fasle".
const sound = (word) =>
  word
    .replace(/ee|ea|ie/g, "i")
    .replace(/oo/g, "o")
    .replace(/ph/g, "f")
    .replace(/([gkcbdtjw])h/g, (_, c) => (c === "c" ? "s" : c))
    .replace(/sh|z|x/g, "s")
    .replace(/[cq]/g, "k")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/(.)\1+/gu, "$1");
function titleWords(text) {
  const all =
    require("./hinglish")
      .romanize(normal(text).slice(0, 200))
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const words = all.filter((w) => !padding.has(w));
  return words.length ? words : all;
}
function alike(a, b) {
  const [few, many] = [titleWords(a), titleWords(b)].sort(
    (x, y) => x.length - y.length,
  );
  if (!few.length) return false;
  const best = few.map((w) =>
    Math.max(...many.map((other) => closeness(sound(w), sound(other)))),
  );
  return best.reduce((sum, n) => sum + n, 0) / best.length >= 0.43;
}

module.exports = { normal, plain, bare, sentences, scrap, idle, alike };
