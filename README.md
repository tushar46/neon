<div align="center">

<img src="media/banner.png" alt="Neon: Bolo. Neon kar dega." width="100%" />

[![Latest release](https://img.shields.io/badge/release-v1.14.2-6d5cff?style=flat-square)](https://github.com/tushar46/neon/releases/latest)
[![Windows 10/11](https://img.shields.io/badge/Windows-10%20%7C%2011-0e7490?style=flat-square&logo=windows)](#%EF%B8%8F-download)
[![CI](https://img.shields.io/badge/CI-tested%20on%20Windows-22c55e?style=flat-square&logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/tests-1100%2B%20passing-22c55e?style=flat-square)](test)
[![MCP](https://img.shields.io/badge/MCP-server-d16bff?style=flat-square)](#-use-neon-from-claude-cursor-and-other-ai-apps)
[![Electron](https://img.shields.io/badge/Electron-45-47848f?style=flat-square&logo=electron&logoColor=white)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-475569?style=flat-square)](LICENSE)

**[Download](#%EF%B8%8F-download)** · **[Features](#-features)** · **[Quick start](#-quick-start)** · **[MCP](#-use-neon-from-claude-cursor-and-other-ai-apps)** · **[Privacy](#-privacy-and-safety)** · **[Build](#%EF%B8%8F-build-from-source)** · **[Changelog](CHANGELOG.md)**

</div>

---

Say **“Hey Neon”** and talk the way you normally talk: _“Naye tab mein YouTube kholo”_, _“Chrome aur Notepad side by side laga do”_, _“Review button par click karo”_. Neon looks at your screen, moves the mouse, clicks and types until the job is done, and asks you first before anything risky.

<div align="center">
<img src="media/screens/dashboard-dark.png" alt="Neon dashboard, dark theme" width="88%" />
</div>

## ⬇️ Download

<div align="center">

[![Download Neon for Windows](https://img.shields.io/badge/Download%20Neon-Windows%20installer-6d5cff?style=for-the-badge&logo=windows)](https://github.com/tushar46/neon/releases/latest/download/Neon-Windows-Setup.exe)
&nbsp;
[![Portable ZIP](https://img.shields.io/badge/Portable-ZIP-334155?style=for-the-badge)](https://github.com/tushar46/neon/releases/latest/download/Neon-Windows-Portable.zip)

</div>

Windows 10 or 11, 64-bit. When a new version is out, Neon shows what it brings and installs it with one click. The installer isn't code-signed, so the first time Windows SmartScreen may ask you to confirm: **More info → Run anyway**.

## ✨ Features

|                                    |                                                                                                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 🎙️ **Hey Neon wake word**          | Recognized on your PC by Windows speech. Nothing is sent anywhere until you wake it.                                                                                                             |
| 🇮🇳 **Hindi, English and Hinglish** | Speak naturally, mix languages, use “right wala” and “thoda aur”.                                                                                                                                |
| 🖱️ **Sees and acts**               | Opens apps and sites, clicks buttons, files and desktop icons by name, types, scrolls and arranges windows.                                                                                      |
| 🎵 **Songs and sites in one go**   | “Play Kesariya”, “search Amazon for running shoes”, “make a Google Form”. YouTube ads are skipped as soon as they can be.                                                                        |
| 🧠 **Your choice of AI**           | Claude (Opus, Sonnet, Haiku), Gemini Live, OpenAI and Realtime, OpenRouter, Vercel AI Gateway, DeepSeek, ChatGPT sign-in, Ollama, LM Studio, any OpenAI-compatible server or an on-device model. |
| ⚡ **Fast**                        | Claude fast mode, fast cloud speech with Groq Whisper Large v3 Turbo, built-in local commands that skip the AI entirely, and speech recognition that starts while you pause.                     |
| 🔁 **Never stuck**                 | A stalled, dropped or overloaded AI reply is retried automatically, and you can take over at any time by moving the mouse or pressing **Esc**.                                                   |
| 🧭 **Guide mode**                  | Neon circles the right button and explains each step without clicking anything. Good for learning a new app.                                                                                     |
| 🔌 **MCP server**                  | Claude Desktop, Claude Code, Cursor and other AI apps can hand Neon desktop tasks.                                                                                                               |
| 🗂️ **Routines and research**       | Save workflows, schedule tasks and run background research reports.                                                                                                                              |
| 🎨 **One live line**               | The line on Home follows your voice, fills up step by step and ends as a tick. Light, Dark or Auto, and nothing moves while Neon waits.                                                          |

<div align="center">
<img src="media/screens/floating-bar.png" alt="Neon floating bar: listening, working and finished" width="88%" />
<br/><sub>The floating bar rests as a small N above the taskbar. <b>Ctrl + Space</b> to show or hide, double-tap <b>Space</b> to talk, <b>Esc</b> to stop.</sub>
</div>

## 🚀 Quick start

1. **Install** Neon from the [download](#%EF%B8%8F-download) above.
2. **Connect an AI:** **Connections → Add API key → Choose model.**
3. **Turn on voice:** **Voice → Start AI voice after wake → Enable “Hey Neon”**, then pick your mic and press **Test microphone**.
4. Say **“Hey Neon, Notepad kholo”**.

| AI                           | Cost                                                                              | Get a key                                                        |
| ---------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Local commands               | Free, no key                                                                      | Try “Open Chrome” or “Scroll down”                               |
| Gemini                       | [Free tier available](https://ai.google.dev/gemini-api/docs/pricing)              | [Google AI Studio](https://aistudio.google.com/apikey)           |
| OpenRouter                   | [Some free models](https://openrouter.ai/docs/guides/routing/model-variants/free) | [OpenRouter keys](https://openrouter.ai/keys)                    |
| OpenAI                       | [Paid API](https://openai.com/api/pricing/)                                       | [OpenAI keys](https://platform.openai.com/api-keys)              |
| Claude                       | [Paid API](https://claude.com/pricing#api)                                        | [Claude Console keys](https://platform.claude.com/settings/keys) |
| Groq (fast speech, optional) | [Free tier available](https://console.groq.com/docs/rate-limits)                  | [Groq keys](https://console.groq.com/keys)                       |

Tip: with Claude selected, **Settings → Speed → Fast** makes each step up to 2.5× quicker (it costs more per step).

<details>
<summary><b>Light theme</b></summary>
<br/>
<img src="media/screens/dashboard-light.png" alt="Neon dashboard, light theme" width="88%" />
</details>

## 🔌 Use Neon from Claude, Cursor and other AI apps

Neon is also an [MCP](https://modelcontextprotocol.io) server. In the dashboard open **Connections → Copy MCP config** and paste it into your AI app's MCP settings (Claude Desktop: **Settings → Developer → Edit config**). It looks like this:

```json
{
  "mcpServers": {
    "neon": {
      "command": "C:\\Users\\you\\AppData\\Local\\Programs\\neon\\Neon.exe",
      "args": [
        "C:\\Users\\you\\AppData\\Local\\Programs\\neon\\resources\\app.asar\\app\\headless\\mcp.js"
      ],
      "env": { "ELECTRON_RUN_AS_NODE": "1", "ANTHROPIC_API_KEY": "sk-ant-…" }
    }
  }
}
```

| Tool            | What it does                                                    |
| --------------- | --------------------------------------------------------------- |
| `neon_run_task` | Do one desktop task described in plain words, then report back. |
| `neon_observe`  | Return a screenshot of the screen as Neon sees it.              |
| `neon_stop`     | Stop the running task.                                          |

Clicks and typing that need approval still pop up a Yes/No box on your own screen, so the calling AI can never approve its own actions.

## 🔒 Privacy and safety

- **Passwords never reach the AI.** Before any screenshot leaves your PC, Neon finds every password box in the window you're using and paints over it. This covers the app, the command line and the MCP server.
- **Hard safety gate.** Neon never types commands that erase data or change your system (`rm -rf`, `format`, `del /s`, `Remove-Item -Recurse`, `diskpart`, `reg delete`, `shutdown`, download-and-run one-liners) and never types API or private keys, with any model and in any mode.
- **Money and permanent deletes always ask.** Pay, Buy now, Place order, Checkout, Delete permanently and Empty Recycle Bin need your OK, even in hands-free mode.
- **Keys stay on your PC.** API keys are encrypted with Windows secure storage, sent only to the provider you chose, and blanked out of any error message.
- **Screenshots, not recordings.** Neon sends still pictures to your chosen AI only while a task runs. Nothing is recorded unless you ask.
- **No tracking.** Usage analytics are off and Neon ships without a tracking ID ([details](ANALYTICS.md)).
- **You're always in control.** Move the mouse or press **Esc** to take over at any moment.

## 🛠️ Build from source

You need [Node.js 22.13+](https://nodejs.org/) and Git.

```bash
git clone https://github.com/tushar46/neon.git
cd neon
npm ci
npm start                    # run Neon in development
npm test                     # run the test suite
npx electron-builder --win   # build the Windows installer into dist/
```

Every push to `main` runs on a real Windows machine: the full test suite, the “Hey Neon” wake-word check, a live password-masking check, the installer build, a silent install, a launch check and an MCP check against the installed app. A new version number in `package.json` publishes a release automatically ([CI workflow](.github/workflows/ci.yml)).

<details>
<summary><b>Project layout</b></summary>

| Path                                                                 | What's there                                                    |
| -------------------------------------------------------------------- | --------------------------------------------------------------- |
| `app/main.js`                                                        | Electron main process: sessions, voice, screen capture, actions |
| `app/neon.html` · `neon-view.js` · `neon.css`                        | Dashboard                                                       |
| `app/bar.*`                                                          | Floating bar                                                    |
| `app/anthropic.js` · `gemini.js` · `openai.js` · `openrouter.js` · … | AI providers                                                    |
| `app/commands.js`                                                    | Local commands and step validation                              |
| `app/safety-gate.js` · `controls/guard.js`                           | Safety gate and approvals                                       |
| `app/password-mask.js`                                               | Password masking                                                |
| `app/headless/`                                                      | Command-line runner and MCP server                              |
| `app/wake.ps1` · `wake.json`                                         | “Hey Neon” wake word                                            |
| `test/`                                                              | Test suite (`node --test`)                                      |

</details>

## 🤝 Contributing

Bug reports and ideas are welcome. Please use the [issue templates](https://github.com/tushar46/neon/issues/new/choose), and see [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. For security issues, see [SECURITY.md](SECURITY.md).

## 🙏 Credits

Neon is built on the MIT-licensed [Jiwa](https://github.com/AryaBandhu/jiwa) (by Aryabandhu and Yashu Developer), which builds on [Opensky](https://github.com/saadkamal/opensky) by Saad Kamal and contributors. Parts of Neon's safety design are modelled on [Freefall](https://github.com/walidboulanouar/freefall). See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).

<div align="center">

<br/>

**❤️ Vibe coded by [Tushar Kumar Sahu](https://github.com/tushar46)**

</div>
