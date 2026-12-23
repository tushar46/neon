// Run via scripts/start.js scripts/check-window-lifecycle.js --bar-test.
const assert = require("node:assert/strict");
const { setTimeout: wait } = require("node:timers/promises");
const path = require("node:path");
const fs = require("node:fs");
const { app } = require("electron");

module.exports = async (dashboard, bar, toggle) => {
  const home = (code) => dashboard.webContents.executeJavaScript(code);
  const prompt = (code) => bar.webContents.executeJavaScript(code);
  const visible = async (expected) => {
    for (let i = 0; i < 40; i++) {
      if (
        bar.isVisible() === expected &&
        (await home(
          "document.getElementById('barToggle').getAttribute('aria-pressed')",
        )) === String(expected)
      )
        return;
      await wait(25);
    }
    assert.fail(
      "Expected bar and dashboard switch to be " +
        (expected ? "visible/on" : "hidden/off"),
    );
  };
  await visible(true);
  assert.ok(!bar.isFocused(), "Startup must not take keyboard focus");
  assert.equal(await home("pilot.send('state').then(s=>s.voice)"), false);
  assert.equal(
    await prompt("document.querySelector('#words').textContent"),
    "Ctrl + Space",
  );
  assert.ok(
    await prompt(
      "!document.getElementById('text').hidden && panel.offsetHeight <= innerHeight + 1",
    ),
  );
  if (process.argv.includes("--preview")) {
    const folder = app.getPath("userData");
    for (const [name, win] of [
      ["bar", bar],
      ["home", dashboard],
    ]) {
      fs.writeFileSync(
        path.join(folder, name + ".png"),
        (await win.webContents.capturePage()).toPNG(),
      );
    }
    console.log("Preview", folder);
  }
  await wait(4400);
  assert.ok(
    await prompt(
      "document.getElementById('text').hidden && innerHeight <= panel.offsetHeight+1",
    ),
  );
  await visible(true);
  await home("document.getElementById('barToggle').click()");
  await visible(false);
  await home("document.getElementById('barToggle').click()");
  await visible(true);
  assert.ok(!dashboard.isMinimized() && !bar.isFocused());
  assert.ok(await prompt("document.getElementById('text').hidden"));
  toggle();
  await visible(false);
  toggle();
  await visible(true);
  await prompt("panel.dispatchEvent(new MouseEvent('mouseenter'))");
  await wait(700);
  assert.ok(
    await prompt(
      "document.getElementById('hideBar').offsetWidth>0 && document.getElementById('command').scrollWidth <= panel.offsetWidth+1",
    ),
  );
  await prompt("document.getElementById('hideBar').click()");
  await visible(false);
  await home("document.querySelector('#factBar').click()");
  await visible(true);
  console.log(
    "Startup, 4s hint, focus, microphone, sidebar, shortcut, close and reopen passed",
  );
};
