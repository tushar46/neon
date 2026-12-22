# Contributing to Neon

Thanks for wanting to help. Neon controls real computers, so changes are held to a high bar for safety and reliability.

## Getting started

```bash
git clone https://github.com/tushar46/neon.git
cd neon
npm ci
npm start   # run Neon
npm test    # run the tests
```

You need Node.js 22.13+ and, for desktop checks, Windows 10 or 11.

## Ground rules

- **Safety first.** Never weaken the safety gate (`app/safety-gate.js`), the approval rules (`app/controls/guard.js`) or password masking (`app/password-mask.js`) to make a feature work.
- **Tests with every change.** Add or update tests in `test/` and make sure `npm test` passes. CI also builds, installs and launches Neon on Windows.
- **Format with Prettier.** `npx prettier --write <files>`.
- **Design tokens.** Prefer the names in `app/tokens.css`; `test/design.test.js` tracks raw colours, sizes and corners.
- **Translations.** New text the app shows needs Korean, Simplified Chinese and Traditional Chinese entries in `app/i18n.js`.
- **No secrets.** Never commit API keys, and never log or display them (`app/redact.js` scrubs errors).

## Pull requests

Keep each pull request to one change, describe how you tested it, and include screenshots for UI changes.

## Releases

Bump `version` in `package.json` and `package-lock.json` and add `releases/vX.Y.Z.md`. After a green Windows build on `main`, CI publishes the release.
