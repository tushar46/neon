// Scrub credentials from text before it is shown, logged or returned to
// another program. Provider gateways sometimes echo a request back in an
// error: a key in a ?key= query, an Authorization header, or the raw key.
const MARK = "[redacted]";
const patterns = [
  /\bsk-(?:ant|proj|or|svcacct)-[A-Za-z0-9_-]{8,}/g,
  /\bsk-[A-Za-z0-9]{20,}/g,
  /\bgsk_[A-Za-z0-9]{20,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
];
const header =
  /\b((?:authorization|proxy-authorization)\s*[:=]\s*)(?:(bearer|basic|token)\s+)?[^\s"',;]+/gi;
const query = /([?&](?:key|api_key|apikey|access_token|token)=)[^&\s"']+/gi;
const userinfo = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi;

function redact(text, secrets = []) {
  let out = String(text ?? "");
  for (const value of secrets)
    if (typeof value === "string" && value.length >= 8)
      out = out.split(value).join(MARK);
  for (const pattern of patterns) out = out.replace(pattern, MARK);
  out = out.replace(
    header,
    (_, name, scheme) => name + (scheme ? scheme + " " : "") + MARK,
  );
  out = out.replace(query, "$1" + MARK);
  out = out.replace(userinfo, "$1" + MARK + "@");
  return out;
}

module.exports = { redact, MARK };
