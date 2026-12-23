// Websites Neon opens by name ("open Instagram", "Gmail kholo"), and what to
// open when an app isn't installed but has a website. Fixed https pages only.
const pages = {
  gmail: "https://mail.google.com/",
  "google mail": "https://mail.google.com/",
  instagram: "https://www.instagram.com/",
  insta: "https://www.instagram.com/",
  facebook: "https://www.facebook.com/",
  fb: "https://www.facebook.com/",
  twitter: "https://x.com/",
  "x.com": "https://x.com/",
  linkedin: "https://www.linkedin.com/",
  github: "https://github.com/",
  chatgpt: "https://chatgpt.com/",
  "chat gpt": "https://chatgpt.com/",
  gemini: "https://gemini.google.com/",
  claude: "https://claude.ai/",
  perplexity: "https://www.perplexity.ai/",
  netflix: "https://www.netflix.com/",
  "prime video": "https://www.primevideo.com/",
  hotstar: "https://www.hotstar.com/",
  jiohotstar: "https://www.hotstar.com/",
  amazon: "https://www.amazon.in/",
  flipkart: "https://www.flipkart.com/",
  myntra: "https://www.myntra.com/",
  reddit: "https://www.reddit.com/",
  wikipedia: "https://www.wikipedia.org/",
  "google maps": "https://www.google.com/maps",
  "google drive": "https://drive.google.com/",
  "google docs": "https://docs.google.com/",
  "google sheets": "https://sheets.google.com/",
  "google translate": "https://translate.google.com/",
  canva: "https://www.canva.com/",
  tradingview: "https://www.tradingview.com/",
  "trading view": "https://www.tradingview.com/",
  pinterest: "https://www.pinterest.com/",
  quora: "https://www.quora.com/",
};
// Apps with a web version, used only when the app itself won't open.
const fallbacks = {
  whatsapp: "https://web.whatsapp.com/",
  spotify: "https://open.spotify.com/",
  teams: "https://teams.microsoft.com/",
  telegram: "https://web.telegram.org/",
  discord: "https://discord.com/app",
  slack: "https://app.slack.com/",
  notion: "https://www.notion.so/",
  outlook: "https://outlook.live.com/",
  zoom: "https://app.zoom.us/",
  ...pages,
};
const key = (name) =>
  String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^(?:the|my) /, "")
    .replace(/ (?:website|site|web|dot com|\.com)$/, "");
const page = (name) =>
  Object.hasOwn(pages, key(name)) ? pages[key(name)] : undefined;
const webVersion = (name) =>
  Object.hasOwn(fallbacks, key(name)) ? fallbacks[key(name)] : undefined;
module.exports = { page, webVersion, pages };
// "open Instagram", "Gmail kholo", "go to Netflix": the site and its name.
function named(text) {
  const m =
    /^(?:open |launch |go to |visit )?(?:the )?(.+?)(?: (?:ko |को )?(?:kholo|khol do|khol de|open karo|open kar do|chalao|खोलो|खोल दो))?[.!?।]?$/iu.exec(
      String(text || "").trim(),
    );
  const url = m && page(m[1]);
  return url ? { name: key(m[1]), url } : null;
}
module.exports.named = named;

// Gmail, instantly: compose, a folder, or a search of your mail.
const gmailFolders = {
  inbox: "inbox",
  sent: "sent",
  "sent mail": "sent",
  "sent emails": "sent",
  "sent mails": "sent",
  draft: "drafts",
  drafts: "drafts",
  starred: "starred",
  spam: "spam",
  trash: "trash",
  bin: "trash",
  important: "imp",
  "all mail": "all",
};
const mailWord = "(?:gmail|g mail|email|emails|mail|mails|e-mail)";
function gmail(text) {
  const s = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/u, "")
    .replace(/\s+/g, " ");
  const base = "https://mail.google.com/mail/u/0/";
  if (
    new RegExp(
      `^(?:compose|write|new|draft|start)(?: an?| a new| new)? ${mailWord}$|^${mailWord} compose(?: karo| kar do)?$|^(?:naya |nayi )?${mailWord} (?:likho|banao|compose karo)$|^compose(?: in gmail)?$`,
      "u",
    ).test(s)
  )
    return "https://mail.google.com/mail/?view=cm&fs=1";
  let m = new RegExp(
    `^(?:(?:send |write |compose )?(?:an? )?${mailWord} (?:to )?|(?:send|write) to )([a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,63})$`,
    "u",
  ).exec(s);
  if (m)
    return (
      "https://mail.google.com/mail/?" +
      new URLSearchParams({ view: "cm", fs: "1", to: m[1] })
    );
  m = new RegExp(
    `^(?:open |show |go to )?(?:my |the )?(?:(?:${mailWord}|gmail) )?(inbox|sent|sent mail|sent emails|sent mails|drafts?|starred|spam|trash|bin|important|all mail)(?: (?:in|on|of) (?:${mailWord}))?(?: (?:kholo|dikhao|khol do))?$`,
    "u",
  ).exec(s);
  if (m && (m[1] === "inbox" || new RegExp(mailWord).test(s)))
    return base + "#" + gmailFolders[m[1]];
  m = new RegExp(
    `^(?:search|find)(?: in)? (?:my )?${mailWord}(?: for)? (.{1,200})$|^(?:search|find) (.{1,200}) in (?:my )?${mailWord}$`,
    "u",
  ).exec(s);
  if (m) return base + "#search/" + encodeURIComponent((m[1] || m[2]).trim());
  return undefined;
}
module.exports.gmail = gmail;
