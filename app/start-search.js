// When Neon doesn't know an app by name, Windows search usually does:
// Win+S, the name, Enter. Only short, plain names go there, never a path,
// a command line or a request that describes something to do.
const blocked = new Set(
  "shutdown restart reboot logoff logout format diskpart del erase rd rmdir bcdedit cipher takeown icacls vssadmin wmic sfc chkdsk taskkill net netsh reg sc schtasks attrib robocopy xcopy move copy runas certutil bitsadmin mshta rundll32 regsvr32 msiexec cscript wscript".split(
    " ",
  ),
);
// Words that say it's a thing on screen or a task, not an app.
const notApp =
  /\b(?:folder|folders|directory|website|site|url|www|http|https|mat|mt|nahi|nahin|na|not|don't|dont|never|please|file|files|tab|tabs|link|page|result|results|video|song|message|messages|chat|email|it|this|that|these|those|first|second|third|last|next|previous|new|latest|recent|downloaded|my|and|aur|then|phir|or|to|for|with|from|in|on|at|of|par|pe|me|mein|ko|ka|ki|ke)\b/i;
function searchable(name) {
  const text = String(name || "")
    .trim()
    .replace(/\s+/g, " ");
  if (
    text.length < 2 ||
    text.length > 40 ||
    text.split(" ").length > 4 ||
    // Latin names only: Windows search matches app names as installed.
    !/^[a-z\d][a-z\d .+&'-]*$/i.test(text) ||
    text.toLowerCase() in Object.prototype ||
    /\.(?:exe|bat|cmd|ps1|vbs|js|msi|lnk|com|scr)$/i.test(text) ||
    notApp.test(text)
  )
    return null;
  const first = text.toLowerCase().split(" ")[0];
  if (blocked.has(first) || blocked.has(text.toLowerCase())) return null;
  return text;
}
module.exports = { searchable };
