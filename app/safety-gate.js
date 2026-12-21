// Neon's hard safety rules (after Freefall's gate). These run on every step
// from every provider, in every review mode, hands-free included. A model can
// never switch them off, and nothing here depends on what the screen says.

// Text Neon will never type: commands that erase data, change the system,
// or download and run code. Matched case-insensitively anywhere in the text.
const blockedCommands = [
  /\brm\s+(?:-[a-z]*[rf][a-z]*\s+)+/i, // rm -rf, rm -r, rm -f
  /\bsudo\s+\S/i,
  /\bmkfs(?:\.\w+)?\b/i,
  /\bdd\s+if=/i,
  /:\(\)\s*\{\s*:\|:&\s*\};:/, // fork bomb
  /\bformat\s+[a-z]:/i,
  /\b(?:del|erase)\s+(?:\/[a-z]\s+)*[^\n]*\/[sq]\b/i, // del /s, del /q
  /\b(?:rd|rmdir)\s+(?:\/[a-z]\s+)*\/s\b/i,
  /\bremove-item\b[^\n]*-recurse/i,
  /\bdiskpart\b/i,
  /\bbcdedit\b/i,
  /\bcipher\s+\/w/i,
  /\bvssadmin\s+delete\b/i,
  /\bwbadmin\s+delete\b/i,
  /\breg(?:\.exe)?\s+(?:delete|add)\b/i,
  /\b(?:shutdown|stop-computer|restart-computer)\b/i,
  /\bset-executionpolicy\b/i,
  /\b(?:powershell|pwsh)(?:\.exe)?\b[^\n]*\s-(?:e|enc|encodedcommand)\s/i,
  /\b(?:iwr|irm|invoke-webrequest|invoke-restmethod|curl|wget)\b[^\n|]*\|\s*(?:iex|invoke-expression|sh|bash|zsh|python\d?)\b/i,
  /\biex\s*\(/i,
  /\bnet\s+user\s+\S+\s+\S+/i, // creating or resetting accounts
  /\bchmod\s+(?:-r\s+)?777\s+\//i,
];

// Neon also never types what looks like a secret into a page.
const secrets = [
  /\bsk-(?:ant|proj|or|svcacct)-[A-Za-z0-9_-]{8,}/,
  /\bAIza[0-9A-Za-z_-]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

function blockedText(text) {
  if (typeof text !== "string") return null;
  if (blockedCommands.some((rule) => rule.test(text)))
    return "Blocked · Neon never types system commands that could erase data or change your computer. Run it yourself if you're sure.";
  if (secrets.some((rule) => rule.test(text)))
    return "Blocked · Neon never types API keys or private keys.";
  return null;
}

// A floor that even hands-free mode keeps: buttons whose own name says they
// spend money or erase something for good always need the person's yes.
const riskyNames =
  /\b(?:pay(?:\s+now)?|buy(?:\s+now)?|purchase|place\s+(?:your\s+)?order|checkout|check\s+out|confirm\s+(?:payment|purchase|order)|subscribe|transfer|withdraw|delete\s+(?:permanently|forever|account)|permanently\s+delete|empty\s+(?:trash|recycle\s+bin)|erase|factory\s+reset|format)\b|खरीदें|भुगतान|हटाएं/i;

function riskyName(name) {
  return typeof name === "string" && riskyNames.test(name);
}

module.exports = { blockedText, riskyName };
