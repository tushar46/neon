// Puts the newest release notes into the app, for "What's new".
//   npm run news
const fs = require("node:fs");
const path = require("node:path");
const { readNotes, newer } = require("../app/news");
const root = path.join(__dirname, "..");
const target = path.join(root, "app/news.json");
function news() {
  const folder = path.join(root, "releases");
  return fs
    .readdirSync(folder)
    .map((name) => /^v(\d+\.\d+\.\d+)\.md$/.exec(name)?.[1])
    .filter(Boolean)
    .sort((a, b) => (newer(a, b) ? -1 : 1))
    .slice(0, 6)
    .map((version) =>
      readNotes(
        version,
        fs.readFileSync(path.join(folder, `v${version}.md`), "utf8"),
      ),
    );
}
const text = () => JSON.stringify(news(), null, 2) + "\n";
if (require.main === module) fs.writeFileSync(target, text());
module.exports = { text, target };
