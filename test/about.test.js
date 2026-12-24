const test = require("node:test");
const assert = require("node:assert/strict");
const { instructions, about } = require("../app/realtime");
const { conversation } = require("../app/conversation");

test("every model is told what Neon is and who made it", () => {
  assert(instructions.includes(about));
  assert.match(about, /voice-first AI desktop assistant/);
  assert.match(about, /vibe coded by Tushar Kumar Sahu/);
  assert.match(about, /github\.com\/tushar46/);
  assert.match(about, /Never say you were made by Google, OpenAI, Anthropic/);
});

test("a follow-up chat keeps the same answer about Neon", () => {
  const messages = conversation("what did you just say", [
    { role: "user", content: "who made you" },
    { role: "assistant", content: "Tushar Kumar Sahu" },
  ]);
  assert.match(messages[0].content, /vibe coded by Tushar Kumar Sahu/);
});

test("the AI is keyboard first, with shortcut packs for everyday apps", () => {
  assert.match(instructions, /Keyboard first/);
  for (const app of [
    "Chrome and Edge:",
    "Excel:",
    "Word:",
    "PowerPoint:",
    "VS Code:",
    "File Explorer:",
  ])
    assert(instructions.includes(app), app);
  assert.match(instructions, /Never use alt\+f4/);
});
