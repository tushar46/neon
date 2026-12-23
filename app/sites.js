// Websites Neon opens by name ("open Instagram", "Gmail kholo"), and what to
// open when an app isn't installed but has a website. Fixed https pages only.
const pages = {
  youtube: "https://www.youtube.com/",
  "you tube": "https://www.youtube.com/",
  "youtube music": "https://music.youtube.com/",
  "youtube studio": "https://studio.youtube.com/",
  google: "https://www.google.com/",
  gmail: "https://mail.google.com/",
  "g mail": "https://mail.google.com/",
  "google mail": "https://mail.google.com/",
  instagram: "https://www.instagram.com/",
  insta: "https://www.instagram.com/",
  facebook: "https://www.facebook.com/",
  fb: "https://www.facebook.com/",
  twitter: "https://x.com/",
  "x.com": "https://x.com/",
  linkedin: "https://www.linkedin.com/",
  "linked in": "https://www.linkedin.com/",
  "whatsapp web": "https://web.whatsapp.com/",
  github: "https://github.com/",
  "git hub": "https://github.com/",
  chatgpt: "https://chatgpt.com/",
  "chat gpt": "https://chatgpt.com/",
  gemini: "https://gemini.google.com/",
  claude: "https://claude.ai/",
  perplexity: "https://www.perplexity.ai/",
  netflix: "https://www.netflix.com/",
  "prime video": "https://www.primevideo.com/",
  "amazon prime": "https://www.primevideo.com/",
  hotstar: "https://www.hotstar.com/",
  jiohotstar: "https://www.hotstar.com/",
  "jio hotstar": "https://www.hotstar.com/",
  amazon: "https://www.amazon.in/",
  flipkart: "https://www.flipkart.com/",
  myntra: "https://www.myntra.com/",
  meesho: "https://www.meesho.com/",
  swiggy: "https://www.swiggy.com/",
  zomato: "https://www.zomato.com/",
  irctc: "https://www.irctc.co.in/",
  reddit: "https://www.reddit.com/",
  wikipedia: "https://www.wikipedia.org/",
  "google maps": "https://www.google.com/maps",
  "google drive": "https://drive.google.com/",
  "google docs": "https://docs.google.com/",
  "google sheets": "https://sheets.google.com/",
  "google sheet": "https://sheets.google.com/",
  "google slides": "https://slides.google.com/",
  "google forms": "https://docs.google.com/forms/",
  "google form": "https://docs.google.com/forms/",
  "google calendar": "https://calendar.google.com/",
  "google photos": "https://photos.google.com/",
  "google meet": "https://meet.google.com/",
  "google news": "https://news.google.com/",
  "google translate": "https://translate.google.com/",
  "google trends": "https://trends.google.com/",
  "google ads": "https://ads.google.com/",
  "google analytics": "https://analytics.google.com/",
  "google search console": "https://search.google.com/search-console",
  // Google's own addresses for a new, empty file.
  "new google form": "https://forms.new/",
  "new google doc": "https://docs.new/",
  "new google sheet": "https://sheets.new/",
  "new google slides": "https://slides.new/",
  "meta ads manager": "https://adsmanager.facebook.com/",
  "ads manager": "https://adsmanager.facebook.com/",
  canva: "https://www.canva.com/",
  tradingview: "https://www.tradingview.com/",
  "trading view": "https://www.tradingview.com/",
  "tradingview chart": "https://www.tradingview.com/chart/",
  "tradingview charts": "https://www.tradingview.com/chart/",
  zerodha: "https://kite.zerodha.com/",
  "zerodha kite": "https://kite.zerodha.com/",
  groww: "https://groww.in/",
  moneycontrol: "https://www.moneycontrol.com/",
  "money control": "https://www.moneycontrol.com/",
  "nse india": "https://www.nseindia.com/",
  investing: "https://www.investing.com/",
  "investing.com": "https://www.investing.com/",
  screener: "https://www.screener.in/",
  chartink: "https://chartink.com/",
  binance: "https://www.binance.com/",
  coinmarketcap: "https://coinmarketcap.com/",
  "yahoo finance": "https://finance.yahoo.com/",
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
const hindi = {
  यूट्यूब: "youtube",
  "यू ट्यूब": "youtube",
  गूगल: "google",
  जीमेल: "gmail",
  इंस्टाग्राम: "instagram",
  फेसबुक: "facebook",
  फ़ेसबुक: "facebook",
  नेटफ्लिक्स: "netflix",
  अमेज़न: "amazon",
  फ्लिपकार्ट: "flipkart",
};
// The listed name for what was said: "WhatsApp Web", "the Netflix website".
function listed(name) {
  const said = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  const known = Object.hasOwn(hindi, said) ? hindi[said] : said;
  return [known, key(known)].find((n) => Object.hasOwn(pages, n));
}
const page = (name) => pages[listed(name)];
// A plain address, said or typed: amazon.in, "flipkart dot com". Never a path,
// a port or a file name (report.pdf, notes.txt).
const endings =
  "com|in|co\\.in|org\\.in|gov\\.in|ac\\.in|nic\\.in|org|net|io|ai|co|dev|gov|edu|info|me|tv|xyz|shop|store|uk|co\\.uk|us|ca|de|fr|eu|new";
const domain = new RegExp(
  `^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.){1,4}(?:${endings})$`,
);
const spokenDot = new RegExp(
  ` ?(?: dot |\\. )(?=(?:${endings})(?:$| dot |\\.))`,
  "g",
);
function address(name) {
  const host = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^(?:the|my) /, "")
    .replace(/ (?:website|site)$/, "")
    .replace(/^https:\/\//, "")
    .replace(/\/$/, "")
    .replace(spokenDot, ".");
  if (host.length > 100 || !domain.test(host)) return undefined;
  // Some sites only answer at www. Use the listed page when there is one.
  const known = Object.values(pages).find(
    (url) =>
      new URL(url).host === "www." + host && new URL(url).pathname === "/",
  );
  return known || "https://" + host + "/";
}
const hostName = (url) => new URL(url).hostname.replace(/^www\./, "");
const webVersion = (name) =>
  Object.hasOwn(fallbacks, key(name)) ? fallbacks[key(name)] : address(name);
module.exports = { page, webVersion, address, pages };
// "open Instagram", "Gmail kholo", "go to Netflix": the site and its name.
function named(text) {
  const m =
    /^(open |launch |go to |visit )?(?:the )?(.+?)( (?:ko |को )?(?:kholo|khol do|khol de|open karo|open kar do|chalao|खोलो|खोल दो))?[.!?।]?$/iu.exec(
      String(text || "").trim(),
    );
  if (!m) return null;
  const name = listed(m[2]);
  if (name) return { name, url: pages[name] };
  // A bare address can be part of a message. Open it only when told to.
  const url = (m[1] || m[3]) && address(m[2]);
  return url ? { name: hostName(url), url } : null;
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

// Sites that show the results for an address of their own, so "search Amazon
// for shoes" is one step: no page to click through, no box to find.
const searches = {
  google: "https://www.google.com/search?q=",
  youtube: "https://www.youtube.com/results?search_query=",
  "youtube music": "https://music.youtube.com/search?q=",
  amazon: "https://www.amazon.in/s?k=",
  flipkart: "https://www.flipkart.com/search?q=",
  "google maps": "https://www.google.com/maps/search/",
  "google images": "https://www.google.com/search?udm=2&q=",
  "google news": "https://news.google.com/search?q=",
  "google drive": "https://drive.google.com/drive/search?q=",
  wikipedia: "https://en.wikipedia.org/w/index.php?search=",
  github: "https://github.com/search?q=",
  reddit: "https://www.reddit.com/search/?q=",
  twitter: "https://x.com/search?q=",
  linkedin: "https://www.linkedin.com/search/results/all/?keywords=",
  facebook: "https://www.facebook.com/search/top?q=",
  pinterest: "https://www.pinterest.com/search/pins/?q=",
  quora: "https://www.quora.com/search?q=",
  netflix: "https://www.netflix.com/search?q=",
  spotify: "https://open.spotify.com/search/",
};
// The other names people say for them.
const searchNames = {
  "you tube": "youtube",
  यूट्यूब: "youtube",
  गूगल: "google",
  अमेज़न: "amazon",
  फ्लिपकार्ट: "flipkart",
  "google map": "google maps",
  maps: "google maps",
  map: "google maps",
  images: "google images",
  "google image": "google images",
  "google photo": "google images",
  drive: "google drive",
  wiki: "wikipedia",
  "git hub": "github",
  x: "twitter",
  "linked in": "linkedin",
  fb: "facebook",
};
const engineOf = (name) => {
  const said = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^the /, "");
  const engine = Object.hasOwn(searchNames, said) ? searchNames[said] : said;
  return Object.hasOwn(searches, engine) ? engine : undefined;
};
const results = (engine, query) =>
  searches[engineOf(engine) || "google"] +
  encodeURIComponent(query.toWellFormed());
// What the AI sends: "lofi beats", or "youtube: lofi beats".
function searchFor(text) {
  const m = /^([\p{L} ]{1,20}?) ?: ?(\S.*)$/su.exec(String(text || "").trim());
  const engine = m && engineOf(m[1]);
  const query = engine ? m[2].trim() : String(text || "").trim();
  return { engine: engine || "google", query };
}
const label = (name) =>
  ({
    chatgpt: "ChatGPT",
    youtube: "YouTube",
    "youtube music": "YouTube Music",
    "youtube studio": "YouTube Studio",
    linkedin: "LinkedIn",
    github: "GitHub",
    tradingview: "TradingView",
    "trading view": "TradingView",
    "tradingview chart": "the TradingView chart",
    "tradingview charts": "the TradingView chart",
    irctc: "IRCTC",
    "nse india": "NSE India",
    "whatsapp web": "WhatsApp Web",
    twitter: "X",
  })[name] ||
  (name.includes(".")
    ? name
    : name.replace(/(^| )(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase()));
const inBrowser =
  / (?:(?:on|in|using) (?:the |my |a |google )*(?:chrome|browser|new tab)(?: browser)?|(?:chrome|browser) (?:mein|me|par|pe|में))$/u;
const openedFirst =
  /^(?:(?:open|launch|start) )?(?:(?:google )?chrome|(?:the )?browser)(?: browser)?(?: (?:kholo|khol do|open karo))?(?:,? (?:and|aur|then|phir|me|mein|par|pe))+ /u;
const engines = [...Object.keys(searches), ...Object.keys(searchNames)]
  .sort((a, b) => b.length - a.length)
  .join("|");
const looking =
  "(?:search|dhundo|dhoondo|dhundho|khojo|dikhao|dekho|सर्च|ढूंढो|दिखाओ)(?: karo| kar do| karke dikhao| करो)?";
const searched = [
  `^(?:search|find|look up|look for|show me)(?: for)? (?<q>.+?) (?:on|in) (?:the |my )?(?<e>${engines})(?: app| website| site)?$`,
  `^(?:search|look up) (?:(?:on|in) )?(?:the |my )?(?<e>${engines}) for (?<q>.+)$`,
  `^(?<e>${engines}) search (?:for )?(?<q>.+)$`,
  `^(?<e>${engines}) (?:par|pe|per|mein|me|पर|में) (?<q>.+?) ${looking}$`,
  `^(?<q>.+?) (?:ko )?(?<e>${engines}) (?:par|pe|per|mein|me|पर|में) ${looking}$`,
].map((pattern) => new RegExp(pattern, "u"));
// One whole request for a website, for a live voice session: "open YouTube",
// "go to amazon.in", "search YouTube for lofi", "Google par mausam search
// karo". A sentence that only mentions a site, or asks for more, is no match.
function request(text) {
  const { plain, sentences } = require("./spoken");
  const list = sentences(text);
  if (list.length !== 1) return null;
  const said = plain(list[0]);
  const s = said
    .replace(openedFirst, "")
    .replace(inBrowser, "")
    // "YouTube Chrome mein kholo"
    .replace(
      / (?:google )?(?:chrome|browser) (?:mein|me|par|pe|में)(?= (?:kholo|khol|open|खोल))/u,
      "",
    )
    // "Chrome mein best laptop search karo"
    .replace(
      new RegExp(
        `^(?:google )?(?:chrome|browser) (?:par|pe|mein|me|पर|में) (?=.+ ${looking}$)`,
        "u",
      ),
      "",
    );
  if (!s || s.length > 200) return null;
  const mail = gmail(s);
  if (mail) return { name: "gmail", title: "Gmail", url: mail };
  const made =
    /^(?:open|create|make|start|banao)(?: a| an| the| ek)?(?: new| blank| naya)? google (form|doc|document|sheet|spreadsheet|slides?|presentation)$|^(?:naya |nayi |ek |new )*google (form|doc|document|sheet|spreadsheet|slides?|presentation) (?:banao|bana do|create karo)$/u.exec(
      s,
    );
  if (made && !/^open google /u.test(s)) {
    const kind = made[1] || made[2];
    const name = /^(?:doc|document)$/.test(kind)
      ? "new google doc"
      : /sheet$/.test(kind)
        ? "new google sheet"
        : kind === "form"
          ? "new google form"
          : "new google slides";
    return {
      name,
      title: "a " + label(name).replace("New", "new"),
      url: pages[name],
    };
  }
  const site =
    /^(?:open|launch|go to|visit|start|show(?: me)?|take me to) (?:up )?(.+)$/u.exec(
      s,
    )?.[1] ||
    /^(.+?) (?:ko |को )?(?:kholo|khol do|khol de|khol lo|open karo|open kar do|open kar de|pe jao|par jao|खोलो|खोल दो|ओपन करो|ओपन कर दो)$/u.exec(
      s,
    )?.[1];
  if (site) {
    const name = listed(site);
    if (name) return { name, title: label(name), url: pages[name] };
    const url = address(site);
    if (url) return { name: hostName(url), title: hostName(url), url };
    // "Show me red shoes on Flipkart" is a search.
    if (!/^show /u.test(s)) return null;
  }
  // "Google Nifty 50 today". Google's own products are no question.
  const googled =
    /^google (?!(?:chrome|pay|maps?|drive|docs?|sheets?|slides?|forms?|calendar|photos?|images?|meet|news|translate|trends|ads|analytics|play|home|assistant|keep|classroom|earth|lens|search|account|mail|store|cloud|fonts?|scholar|finance|flights|wallet|one|tv|voice|gemini|ai|par|pe|mein|me|kholo|khol|open)(?: |$))(?<q>.+)$/u.exec(
      s,
    );
  // With only a browser named, Google finds it.
  const anywhere =
    s !== said &&
    (/^(?:search|google|look up|find)(?: for)? (?<q>.+)$/u.exec(s) ||
      new RegExp(`^(?<q>.+?) ${looking}$`, "u").exec(s));
  const found = searched
    .map((pattern) => pattern.exec(s))
    .find((m) => m && engineOf(m.groups.e));
  const q = (found || googled || anywhere || null)?.groups.q;
  const name = found ? engineOf(found.groups.e) : "google";
  if (
    !q ||
    /(?:^| )(?:and|then|aur|phir) (?:play|open|click|then|type|send|buy|order|add)(?: |$)/u.test(
      q,
    ) ||
    // "Search on Amazon": what for? "Find my orders": the page knows.
    /^(?:for|it|this|that|something|anything|kuch|(?:my|mera|meri|mere|our|your|his|her|their) .+|(?:the |a |an |any |some )?(?:files?|folders?|documents?|photos?|pictures?|mails?|emails?|messages?|posts?|comments?|button|page|link|option|settings?|orders?|cart|account|profile|price|search (?:box|bar)))$/u.test(
      q,
    )
  )
    return null;
  return {
    name,
    title: `${label(name)} results for “${q}”`,
    url: results(name, q),
    query: q,
  };
}
module.exports.request = request;
module.exports.results = results;
module.exports.searchFor = searchFor;
module.exports.engineOf = engineOf;
module.exports.label = label;
