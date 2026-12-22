<div align="center">

<h1><img src="assets/icon.svg" width="46" align="middle" alt="" /> Neon</h1>

**Bolo. Neon kar dega.**

Control your Windows PC by voice in **Hindi, English or Hinglish**.

[![MIT license](https://img.shields.io/badge/license-MIT-475569?style=flat-square)](LICENSE)
[![Windows](https://img.shields.io/badge/OS-Windows%2010%2F11-0e7490?style=flat-square)](#download)

<img src="media/neon-demo.gif" width="840" alt="Neon voice assistant" />

</div>

## Download

[![Download Neon for Windows](https://img.shields.io/badge/Download-Windows-125bcb?style=for-the-badge)](https://github.com/tushar46/neon/releases/latest/download/Neon-Windows-Setup.exe)

[Windows portable ZIP](https://github.com/tushar46/neon/releases/latest/download/Neon-Windows-Portable.zip) · [All releases](https://github.com/tushar46/neon/releases) · [Experimental Mac build](https://github.com/tushar46/neon/releases/latest/download/Neon-Mac-AppleSilicon.dmg)

<sub>Windows 10/11 x64. The installer is not code-signed yet, so Windows SmartScreen may ask you to confirm: **More info → Run anyway**.</sub>

## What Neon can do

- **Wake word** — say **“Hey Neon”** (recognized locally by Windows speech, no audio leaves your PC until you wake it).
- **Browse** — “Naye tab mein YouTube kholo.” → “Aadha page neeche scroll karo.”
- **Point and click** — “Review button par mouse le jao.” → “Right wala.” → “Ab ispe click karo.”
- **Take notes** — “Notepad kholo.” → “Type meeting at ten.”
- **Arrange windows** — “Chrome aur Notepad side by side laga do.”
- **Screenshots** — “Screenshot lo.” Saved to `Pictures/Neon`.
- **Fast cloud speech (optional)** — add a Groq API key under Voice and Neon recognizes speech with Whisper Large v3 Turbo in the cloud, falling back to on-device speech if Groq is unreachable.
- **Guide mode** — turn it on in Settings and Neon circles the right button, labels what to do and explains one step at a time, without clicking or typing anything.
- **Overlay colours** — pick blue, cyan, pink, green or amber for Neon's on-screen marks.
- **Routines and research** — save workflows (“run workflow …”) and run background research reports.
- **Any model** — Claude (Opus 5.5, Sonnet 5.5, Haiku 5.5), Gemini Live, OpenAI (API and Realtime), OpenRouter, Vercel AI Gateway, DeepSeek, TrustedRouter, ChatGPT sign-in, Ollama, LM Studio, any OpenAI-compatible server, or an on-device model.

**Ctrl + Space** toggles the floating bar. Double-tap **Space** starts a voice session. **Esc** stops the current task.

## Use Neon from Claude, Cursor and other AI apps (MCP)

Neon is also an MCP server. In the dashboard open Connections, press **Copy MCP config**, paste it into your client's MCP settings (for Claude Desktop: Settings → Developer → Edit config) and replace the key placeholder with your Anthropic key. The client then gets three tools: `neon_run_task`, `neon_observe` and `neon_stop`. Clicks and typing that need approval still ask you on your own screen.

## Set up

1. **Connections → Add API key → Choose model.**
2. **Voice → Start AI voice after wake → Enable “Hey Neon”.**
3. Pick your mic under **Voice → Audio input** and click **Test microphone**.

| Option | Access | Get started |
| --- | --- | --- |
| Local commands | `Free · No key` | Try “Open Chrome” or “Scroll down”. |
| Gemini | [Limited free tier](https://ai.google.dev/gemini-api/docs/pricing) | [Google AI Studio](https://aistudio.google.com/apikey) |
| OpenRouter | [Selected `:free` models](https://openrouter.ai/docs/guides/routing/model-variants/free) | [OpenRouter keys](https://openrouter.ai/keys) |
| OpenAI | [Paid API](https://openai.com/api/pricing/) | [OpenAI keys](https://platform.openai.com/api-keys) |
| Claude (Anthropic) | [Paid API](https://claude.com/pricing#api) | [Claude Console keys](https://platform.claude.com/settings/keys) |

## Privacy and safety

- **Passwords never reach the AI.** Before any screenshot leaves your computer, Neon asks Windows for every password box in the window you're using and paints over it. This covers the desktop app, the command line and the MCP server.

- **Hard safety gate.** Neon never types commands that erase data or change your system (`rm -rf`, `format`, `del /s`, `Remove-Item -Recurse`, `diskpart`, `reg delete`, `shutdown`, download-and-run one-liners) and never types API or private keys, in any mode and with any model.
- **Pay and permanent-delete buttons always ask**, even in hands-free mode (Pay now, Buy now, Place order, Checkout, Delete permanently, Empty Recycle Bin…).
- **Neon asks before risky actions.** By default Neon asks before anything that would pay, send, delete, move or record something. You can switch to hands-free in **Connections → Approvals**.
- **Your API key stays on your computer**, encrypted with Windows secure storage, and is only sent to the provider you chose.
- **Screen and voice** go only to your chosen AI provider, and only while a session runs.
- **No analytics.** Neon ships with usage analytics switched off and no tracking ID. See [ANALYTICS.md](ANALYTICS.md) if you want to plug in your own.
- Press **Esc** at any time, or move the mouse, to take over.

## Build from source

You need [Node.js 22.13+](https://nodejs.org/) and Git.

```bash
git clone https://github.com/tushar46/neon.git
cd neon
npm ci
npm start                    # run Neon in development
npm test                     # run the tests
npx electron-builder --win   # build the Windows installer into dist/
```

Every push runs the tests and builds the Windows installer on a real Windows machine ([CI workflow](.github/workflows/ci.yml)). Pushing a version tag such as `v1.0.0` publishes a release ([release workflow](.github/workflows/release.yml)).

## Credits

Neon is built on the MIT-licensed [Jiwa](https://github.com/AryaBandhu/jiwa) (by Aryabandhu and Yashu Developer), which builds on [Opensky](https://github.com/saadkamal/opensky) by Saad Kamal and contributors. Neon's safety default is modelled on [Freefall](https://github.com/walidboulanouar/freefall). See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
