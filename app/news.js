// What changed, in words. Release notes are written in releases/vX.Y.Z.md: a
// title line and one point per "- **Name.** What it does." The same reader
// serves the notes of a new release on GitHub and the ones that ship with
// Neon. Everything comes out as plain text.
const plain = (text) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]{1,3}(\S(?:.*?\S)?)[*_`]{1,3}/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
function readNotes(version, body) {
  const lines = String(body || "")
    .slice(0, 20000)
    .split(/\r?\n/);
  const heading = lines.find((line) => /^#\s/.test(line)) || "";
  const title = plain(heading.replace(/^#\s+/, "").replace(/^.*?—\s*/, ""));
  const points = [];
  for (const line of lines) {
    const point = /^[-*]\s+(.*)/.exec(line);
    if (point) {
      const [, name, text] = /^\*\*(.+?)\*\*\s*(.*)$/.exec(point[1]) || [
        "",
        "",
        point[1],
      ];
      points.push([name, text]);
    } else if (/^\s+\S/.test(line) && points.length)
      points.at(-1)[1] += " " + line.trim();
  }
  return {
    version,
    title: title.slice(0, 120),
    points: points.slice(0, 14).map(([name, text]) => ({
      name: plain(name).replace(/\.$/, "").slice(0, 120),
      text: plain(text).slice(0, 400),
    })),
  };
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
