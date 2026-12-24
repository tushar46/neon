# Changelog

All notable changes to Neon. Each version links to its release with the Windows installer.

## [1.14.2](https://github.com/tushar46/neon/releases/tag/v1.14.2) — mail drafts that get written

- `gmail_compose` takes a subject and a message and opens Gmail with the whole draft filled in (app/task-files.js). Nothing is sent. Very long messages are typed instead.
- A click that puts the cursor in a text box counts as done, although nothing changes on screen (`Editing` in app/controls/windows.js). Tab and the arrow keys no longer stop the steps after them either.
- A turn that ends on "I'm setting up…" or on a step without effect gets one fresh look to go on, never after a send, a payment or a delete (app/gemini.js).
- A tab without a visible close button closes with Ctrl+W, once that very tab is in front (app/browser-tabs.js).
- The news of an update is one short line per change: New, You can now or Fixed (app/news.js). Longer notes of older releases are cut to their names. The details stay in this file.
- The What's new window always ends with a link to star the repository.

## [1.14.1](https://github.com/tushar46/neon/releases/tag/v1.14.1) — open an app and do something in it

- "Open X and do Y": Y is done inside X. Only known apps count as a list of apps to open (app/task-plan.js), also without an "and" (`splitRequest` in app/commands.js).
- Described texts ("30 random words", "a poem about rain") go to the AI instead of being typed as said (app/dictation.js).
- "Blank Notepad" opens a new tab or window when Notepad comes back with older notes.
- Windows search types only into the search box, and an app counts as opened only when a new window came to the front.
- A Gemini connection that closes at rest is no error. A request without any step yet is asked again once. The activity log keeps the reason.
- CI: scripts/check-voice.js also types requests on a real Windows desktop.

## [1.14.0](https://github.com/tushar46/neon/releases/tag/v1.14.0) — a new look that weighs nothing

- New logo and a new dashboard with three places: Home, Activity and Settings. One line (app/line.js) shows listening, thinking, each step and the result.
- Every command keeps its steps and times in memory (app/command-log.js). Home and Activity show them.
- The floating bar rests as a 64 px mark above the taskbar, opens around the same center and is moved by its mark (app/bar-bounds.js).
- Nothing animates at rest. The dashboard used about 60% of a core on a machine without a graphics card, and now none.
- Neon's pointer carries the name of what it is about to press. The corner message only shows while the bar is hidden.
- Updates show their release notes in the app (app/news.js, `npm run news`) and install after a click on Update now. A restart for an update keeps Hey Neon on.
- CI: scripts/check-look.js starts the real app on Windows and checks the bar's place, size, dragging, a typed command and the CPU at rest.

## [1.13.0](https://github.com/tushar46/neon/releases/tag/v1.13.0) — understands how you really talk

- Songs, websites and searches are found in whole sentences (app/spoken.js) and run without the AI. New steps play_song and web_search for the AI itself.
- Hands-free typing and keys check the window in front, not the whole picture, so a playing video no longer blocks them.
- After Ctrl+L, Neon types once the address bar has the focus (a loading page passes the shortcut on late), or opens a new tab.
- Pasted text stays on the clipboard for three seconds, so a slow app can't read the person's old copy instead.
- Small pointer drift no longer counts as a takeover. In background mode a moving mouse no longer shifts a click.
- A live turn ends when the model turn that called the tool closed before its steps ran.
- An unconfirmed click no longer locks the rest of the request; only sends, payments and deletes do.
- The Windows control reader survives a slow start, a cancelled read and a window it can't read. It is warmed when speech starts, and looks a spoken name up on the whole page, in folders and on the desktop.
- A control without a name is clicked where its words are, or where the AI sees it, without a question in hands-free mode.
- Uncaught errors go to the activity log instead of a blocking message box. The log also says what looked like a takeover.
- Tabs open and close with Ctrl+T and Ctrl+W, pages reload with F5, and songs reuse the open YouTube tab.
- Live speech hints (languages and names), a 700 ms pause, and a retry without the hints for models that refuse them.
- CI: scripts/check-voice.js runs spoken commands on a real Windows desktop.

## [1.12.4](https://github.com/tushar46/neon/releases/tag/v1.12.4) — no more surprise apps

- Voice sessions only open apps named in what was heard.
- Live prompt: wake word alone or unclear speech means ask, never act.
- Activity log records what voice sessions heard.

## [1.12.3](https://github.com/tushar46/neon/releases/tag/v1.12.3) — typing that lands everywhere

- Windows typing pastes the whole text through the clipboard and restores it; keyboard typing is the fallback.
- Background mode uses a real click when the next step types or presses keys.
- CI: scripts/check-paste.js.

## [1.12.2](https://github.com/tushar46/neon/releases/tag/v1.12.2) — Excel typing

- Office apps keep typing when focus moves to their own editor.
- A failed background press falls back to a real click.

## [1.12.1](https://github.com/tushar46/neon/releases/tag/v1.12.1) — Gmail and Chrome tabs

- Browsers always get real clicks, even in background mode.
- Instant Gmail compose, folders and search.
- Tab actions bring the browser to the front first; "close tab in Chrome" parses.
- Background mode shows Neon's pointer gliding to each pressed control.

## [1.12.0](https://github.com/tushar46/neon/releases/tag/v1.12.0) — opens anything, does more instantly

- Opening falls back to the closest installed app, then the app's website, then Windows search.
- 35 websites open by name; installed apps are preferred.
- Instant next/previous track, mute, brightness, dark/light mode, lock, and Windows shortcuts (Start, notifications, clipboard, task view, Run, switch window).
- Guide: new "Your PC" panel.

## [1.11.1](https://github.com/tushar46/neon/releases/tag/v1.11.1) — songs play first time

- "Open Chrome/YouTube … play <song>" goes to the instant player.
- Background filling is skipped in browsers; web pages get real keystrokes.
- The activity log records the reason for every failed step.

## [1.11.0](https://github.com/tushar46/neon/releases/tag/v1.11.0) — YouTube and media

- Play songs by name on YouTube (top result plays directly), auto-skip skippable YouTube ads, open the YouTube app when installed.
- Instant forward/back by seconds, play/pause through Windows media controls, PC volume in percent, English and Hinglish.
- CI presses a Skip button in a YouTube-titled window and checks the media and volume helper.

## [1.10.0](https://github.com/tushar46/neon/releases/tag/v1.10.0) — learning brain

- Learning brain: Neon remembers what worked, what failed and the user's corrections per task, and hands those notes to the AI for similar tasks. Encrypted on the PC, never keeps typed text, on/off and Forget under Connections.
- Local activity log (`neon-activity.log`) of tasks, steps and outcomes, for diagnosing failed steps.
- CI checks real keyboard typing into a Windows text box.

## [1.9.0](https://github.com/tushar46/neon/releases/tag/v1.9.0) — Hey Neon on more PCs, Hinglish, Guide

- New Guide tab: everything Neon can do, with tap-to-try examples, including Hindi and Hinglish.
- Hey Neon prefers the PC's own English recognizer and falls back to the newer Windows speech (English, then Hindi) on PCs without the classic one. Clear messages for speech privacy, microphone access and missing speech packs.
- "Hey Neon" alone wakes at a slightly lower confidence; commands still need a clear match.
- New Hinglish wake words and commands.
- Dashboard: no inner border in the chat box; the model name is hidden from the header.
- CI checks both speech engines start cleanly.

## [1.8.0](https://github.com/tushar46/neon/releases/tag/v1.8.0) — auto-switch and background typing

- When an AI hits a rate limit, a used-up quota or runs out of credit, Neon switches to another saved AI and carries on with the task. AIs that share a key never stand in for each other.
- Background mode now also fills empty text boxes through Windows UI Automation, without the keyboard. Password boxes and boxes with text in them are still typed normally.
- CI fills a real text box in the background, Hindi text included.

## [1.7.0](https://github.com/tushar46/neon/releases/tag/v1.7.0) — background mode

- New **Background mode** (dashboard → Voice → Smart mouse card, off by default): Neon presses buttons, checkboxes, tabs, menu and list items through Windows UI Automation without touching your mouse, so you can keep using it while Neon works. Anything Windows can't press gets a quick normal click and the pointer jumps straight back. Typing still pauses Neon.
- CI presses a real button and ticks a real checkbox in the background and checks the mouse never moved.

## [1.6.4](https://github.com/tushar46/neon/releases/tag/v1.6.4) — shortcut packs and click glow

- Built-in shortcut packs for Chrome and Edge, Excel, Word, PowerPoint, VS Code and File Explorer, so Neon does more with the keyboard and fewer clicks.
- Every click now shows a neon ring and echo exactly where Neon clicked. The visible mouse stays.

## [1.6.3](https://github.com/tushar46/neon/releases/tag/v1.6.3) — keyboard first

- The AI now prefers standard keyboard shortcuts over hunting for buttons: fewer steps, fewer screenshots, faster tasks.
- About 60 new instant commands that run with no AI round trip: save, undo, redo, copy, cut, paste, print, refresh, full screen, new window, incognito, downloads, history, rename, and on Windows show desktop, minimize all, Task Manager, File Explorer, Settings, clipboard history, emoji, snip and snap.
- Function keys F1–F12 (except F4, so nothing closes a window by shortcut).
- Hey Neon says exactly why it can't start (no microphone, or no English speech recognizer) and works with any installed English recognizer, not only US English.

## [1.6.2](https://github.com/tushar46/neon/releases/tag/v1.6.2) — Neon knows who it is

- Ask "who are you", "what can you do" or "who made you" and Neon answers as itself: a voice-first AI desktop assistant, vibe coded by Tushar Kumar Sahu. Works with every AI provider.

## [1.6.1](https://github.com/tushar46/neon/releases/tag/v1.6.1) — rides out rate limits

- Waits out "too many requests" from any provider (as long as it asks, up to 30 s, three times) instead of stopping.
- Says plainly when a free-tier daily quota is used up.

## [1.6.0](https://github.com/tushar46/neon/releases/tag/v1.6.0) — faster and never stuck

- **Claude Fast mode.** Settings → Speed → Fast (with Claude selected) turns on Claude's fast mode, which writes answers up to 2.5× faster, and uses low effort for each step, so routine clicks come back much sooner. It costs more per step. If fast mode is busy or not on your account, that step quietly runs at normal speed instead of failing.
- **No more stuck steps.** If any AI provider stalls for a minute, drops the connection or is briefly overloaded (429, 5xx), Neon waits a moment and tries that step once more, showing "Still working…", instead of stopping the task. Refused redirects and bad addresses still stop at once.

## [1.5.3](https://github.com/tushar46/neon/releases/tag/v1.5.3)

- The "❤️ Vibe coded by Tushar Kumar Sahu" credit now opens github.com/tushar46, which anyone can see.
- White-label pass: everything a user can see (installer, app name, windows, tray, setup, dashboard, alerts, file properties, update source) says Neon. The remaining upstream names were removed from the app code; the MIT license notices in LICENSE and NOTICE.md stay, as the license requires.

## [1.5.2](https://github.com/tushar46/neon/releases/tag/v1.5.2)

- The "❤️ Vibe coded by Tushar Kumar Sahu" credit is now centered at the bottom of the dashboard.
- Code signing is ready: once the repository has the secrets WIN_CSC_LINK and WIN_CSC_KEY_PASSWORD, every installer is signed automatically, and CI reports the signature.

## [1.5.1](https://github.com/tushar46/neon/releases/tag/v1.5.1)

- The "❤️ Vibe coded by Tushar Kumar Sahu" credit now sits directly on the dashboard footer, with no border or background, so it blends into the page. Hovering adds a soft pink glow.

## [1.5.0](https://github.com/tushar46/neon/releases/tag/v1.5.0) — passwords stay private

- **Passwords never reach the AI.** Before any screenshot leaves your computer, Neon asks Windows UI Automation for every password box in the window you're using and paints over it. It works in browsers, desktop apps and Windows sign-in style dialogs, and it covers every path a picture can take: the floating bar and voice sessions, live screen sharing, zoomed crops, the command line and the MCP server.
- If Windows is slow to answer, Neon reuses the last answer from the past few seconds instead of sending an unchecked picture.
- Checked on Windows in CI with a real window and a typed password: Neon finds the box and the picture it would send is blanked there.
- **Maker credit.** The dashboard footer now shows "❤️ Vibe coded by Tushar Kumar Sahu" in the Unbounded font with a pink-to-cyan shimmer; clicking it opens github.com/tushar46/neon.

## [1.4.0](https://github.com/tushar46/neon/releases/tag/v1.4.0) — Neon everywhere, premium look

- **Neon is now an MCP server.** Claude Desktop, Claude Code, Cursor or any MCP client can hand Neon desktop tasks with three tools: `neon_run_task`, `neon_observe` (screenshot) and `neon_stop`. Dashboard → Connections → "Use Neon from Claude, Cursor and other AI apps" → Copy MCP config, then paste it into your client's MCP settings and add your Anthropic (or OpenRouter) key. Steps that need approval still pop up a Yes/No box on your own screen, so the calling AI can never approve its own clicks.
- **Claude in the command line.** `neon-cli` and the MCP server pick up `ANTHROPIC_API_KEY` and use Claude Opus 5.5 by default.
- **Keys never leak.** Any API key, token, password in a URL or Authorization header that a provider echoes back in an error is replaced with `[redacted]` before Neon shows, logs or returns it.
- **Premium redesign.** A new deep-space dashboard with an aurora background, frosted-glass cards, the cyan → blue → violet Neon gradient on the logo, buttons, progress bars and focus rings, and a glowing orb behind the voice wave. The floating bar gets a gradient edge, a glowing logo and a gradient microphone button. Light, Dark and Auto themes are all restyled.

## [1.3.0](https://github.com/tushar46/neon/releases/tag/v1.3.0) — speed

- **Fast cloud speech (optional).** Dashboard → Voice → Fast cloud speech: paste a Groq API key (gsk_…) and Neon turns your voice into text with Whisper Large v3 Turbo in the cloud, usually much faster than on-device speech on an ordinary PC. Hindi, English and Hinglish work as before. If Groq is unreachable, Neon falls back to local speech automatically. Remove the key at any time to keep speech on your computer.
- **Faster Claude steps.** Claude requests now use prompt caching, so every step after the first in a task starts answering sooner and costs less.
- Neon already starts recognizing while you pause and shows your words as you speak; those keep working with both local and cloud speech.

## [1.2.0](https://github.com/tushar46/neon/releases/tag/v1.2.0)

- **Guide mode.** Settings → Guide mode. Neon circles the control to use, labels what to do and explains one step at a time. It never clicks, types or presses keys while Guide mode is on, with any model.
- **Overlay colours.** Settings → Overlay color: blue, cyan, pink, green or amber for every mark Neon draws on screen.
- Everything from v1.1.0 (Claude support, hard safety gate) is included.

## [1.1.0](https://github.com/tushar46/neon/releases/tag/v1.1.0)

- **Claude support.** Add an Anthropic API key under Connections and choose Claude Opus 5.5 (default), Sonnet 5.5 or Haiku 5.5, or browse every Claude model. Uses the official Anthropic SDK, with automatic fallback if a request is declined.
- **Hard safety gate.** Neon refuses to type commands that erase data or change your system (rm -rf, format, del /s, Remove-Item -Recurse, diskpart, reg delete, shutdown, download-and-run one-liners) and never types API or private keys. This applies in every mode and with every model.
- **Pay and permanent-delete buttons always ask**, even in hands-free mode.
- Every other provider (Gemini, OpenRouter, OpenAI, Vercel, DeepSeek, TrustedRouter, Ollama, LM Studio, OpenAI-compatible) works as before.

## [1.0.0](https://github.com/tushar46/neon/releases/tag/v1.0.0)

First Neon release.

- “Hey Neon” wake word on Windows, recognized locally.
- Voice and typed commands in Hindi, English and Hinglish.
- Opens apps and sites, clicks named buttons, types, scrolls, arranges windows, takes screenshots (saved to Pictures/Neon).
- Works with Gemini Live, OpenAI, OpenRouter, Vercel AI Gateway, DeepSeek, TrustedRouter, ChatGPT sign-in, Ollama, LM Studio and OpenAI-compatible servers.
- Asks before actions that pay, send, delete, move or record something (switch to hands-free in Connections → Approvals).
- No usage analytics.
