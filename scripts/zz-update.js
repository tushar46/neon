// Drives the installed Neon like a person: look for updates, read the news, click Update now.
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await wait(1000);
    try { page = (await (await fetch("http://127.0.0.1:9222/json")).json()).find((t) => t.url.endsWith("/neon.html")); } catch {}
  }
  if (!page) throw Error("Dashboard not found");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const calls = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); calls.get(d.id)?.(d.result?.result?.value); };
  const run = (expression) => new Promise((r) => { calls.set(++id, r); ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } })); });
  await wait(3000);
  await run("document.getElementById('newsClose').click(), document.getElementById('upgrade').click()");
  for (let i = 0; i < 30; i++) { await wait(500); if (!(await run("document.getElementById('updateNow').hidden"))) break; }
  console.log("Card: " + (await run("document.getElementById('release').textContent + ' | ' + document.getElementById('updateHint').textContent + ' | button: ' + document.getElementById('updateNow').textContent")));
  console.log("News: " + (await run("[...document.querySelectorAll('#updateNews b, #updateNews h3')].map(x => x.textContent).slice(0, 6).join(' / ')")));
  await wait(8000);
  console.log("Nothing installs by itself: phase " + (await run("document.getElementById('updates').dataset.phase")));
  await run("document.getElementById('updateNow').click()");
  let last;
  ws.onclose = () => { console.log("Neon closed for the update"); process.exit(0); };
  for (let i = 0; i < 240; i++) { await wait(500); const s = await run("document.getElementById('release').textContent + ' ' + document.getElementById('updatePercent').textContent"); if (s !== last && (i % 4 === 0 || !/%/.test(s))) console.log("  " + s); last = s; }
  process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
