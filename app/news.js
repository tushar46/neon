// What changed, in a few words. Release notes are written in releases/vX.Y.Z.md:
// a title line and one short line per change, "- New: …", "- You can now: …" or
// "- Fixed: …". The same reader serves the notes of a new release on GitHub and
// the ones that ship with Neon. Everything comes out as plain text.
const plain = (text) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]{1,3}(\S(?:.*?\S)?)[*_`]{1,3}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
const kinds = ["New", "You can now", "Fixed"];
const kinded = new RegExp(`^(${kinds.join("|")}): *(\\S.*)$`, "i");
// Older notes explain each change at length. Only its name is shown, or how it
// starts.
const short = (text, limit = 80) => {
  if (text.length > limit) text = text.replace(/(?<=\w{3}[.!?]) .*$/u, "");
  if (text.length > limit)
    text = text.slice(0, limit).replace(/\W*\s\S*$/u, "") + "…";
  return text.replace(/\.$/, "");
};
function readNotes(version, body) {
  const points = [];
  for (const line of String(body || "")
    .slice(0, 20000)
    .split(/\r?\n/)) {
    const point = /^[-*]\s+(.*)/.exec(line)?.[1];
    if (!point) continue;
    const name = /^\*\*(.+?)\*\*/.exec(point)?.[1];
    const text = plain(name || point);
    const [, kind = "", rest = text] = kinded.exec(text) || [];
    points.push({
      kind: kinds.find((k) => k.toLowerCase() === kind.toLowerCase()) || "",
      text: short(rest),
    });
  }
  return { version, points: points.slice(0, 8) };
}
const parts = (version) => version.split(".").map(Number);
function newer(a, b) {
  const [after, before] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++)
    if (after[i] !== before[i]) return after[i] > before[i];
  return false;
}
// The releases someone gets when they go from one version to another, newest
// first.
const between = (news, from, to) =>
  news
    .filter(
      ({ version }) =>
        (!from || newer(version, from)) && !newer(version, to || version),
    )
    .sort((a, b) => (newer(a.version, b.version) ? -1 : 1))
    .slice(0, 6);
module.exports = { readNotes, newer, between };
