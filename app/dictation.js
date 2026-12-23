// "Type hello world" gives the words themselves. "Type 30 random words" and
// "write a poem about rain" describe a text that someone has to write first,
// so those go to the AI instead of being typed out as they were said.
const counts =
  "\\d{1,4}|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|some|any|a few|few|several|many|ek|do|teen|char|paanch|das|kuch|एक|दो|तीन|कुछ";
const units =
  "words?|lines?|sentences?|paragraphs?|numbers?|names?|points?|letters?|characters?|digits?|text|shabd|line|लाइन|शब्द|वाक्य";
const kinds =
  "poem|poetry|story|essay|letter|e-?mail|mail|application|paragraph|note|joke|quote|list|table|summary|caption|message|reply|code|program|script|article|blog|blog post|post|speech|recipe|review|song|lyrics|description|bio|resume|cv|report|invitation|wish|shayari|kavita|kahani|nibandh|chitthi|कविता|कहानी|निबंध|शायरी|चिट्ठी|पत्र";
const about =
  "about|on|for|to|of|in|with|from|that|which|saying|describing|asking|telling|explaining|ke|ka|ki|par|pe|के|का|की|पर";
const described = [
  /(?:^| )random(?:ly)?(?: |$)/u,
  /^(?:something|anything|whatever|kuch(?: bhi)?|कुछ(?: भी)?)(?: |$)/u,
  / ke baare (?:mein|me)(?: |$)| के बारे में(?: |$)/u,
  // "30 words", "five names of fruits", "a line about me"
  new RegExp(
    `^(?:(?:me|down|out) )?(?:${counts}) (?:[\\p{L}\\p{M}]+ )?(?:${units})(?: (?:${about}) .+)?$`,
    "u",
  ),
  // "a poem", "me a short funny story about cats", "leave application to my boss"
  new RegExp(
    `^(?:(?:me|down|out) )?(?:a|an|the|some|my|ek|एक) (?:[\\p{L}\\p{M}-]+ ){0,3}?(?:${kinds})(?:,? (?:${about}) .+)?$`,
    "u",
  ),
  new RegExp(
    `^(?:[\\p{L}\\p{M}-]+ )?(?:${kinds}) (?:about|describing|explaining|asking) .+$`,
    "u",
  ),
];
function describesText(text) {
  const said = String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/u, "")
    .replace(/\s+/gu, " ");
  // Quotation marks, several lines or a long text: the words themselves.
  if (!said || said.length > 200 || /["“”«»\n]/u.test(text)) return false;
  return described.some((pattern) => pattern.test(said));
}
module.exports = { describesText };
