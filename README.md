# AI Study App

Use the circular sun/moon button on the sign-in screen or in the app header to switch between light and dark mode. The app initially follows the device theme and remembers a manual choice in local storage. If browser storage is blocked, switching still works for the current page.

Copy `.env.example` to `.env` and replace `your-key-here` with your OpenRouter API key. Run `node scripts/generate-config.js` before opening `index.html` locally. Both `.env` and the generated `config.js` are excluded from Git. This app is for local testing only because its browser-loaded API key is visible to users.

Serve the project over HTTP (for example, `python -m http.server 8000`) and open `http://localhost:8000`. Firebase module imports and Google sign-in require HTTP rather than opening the HTML file directly.

Enable Google in Firebase Console > Authentication > Sign-in method and add `localhost` and `127.0.0.1` under Authentication > Settings > Authorized domains. The app checks the persisted session before showing the login screen or study interface. Logging out cancels pending answers and clears the previous question and answer.

This login gate controls the interface only. The OpenRouter key in `config.js` remains readable by visitors. Protecting API access requires a backend that holds the key and verifies Firebase ID tokens.

Run auth regression checks with `node scripts/auth.test.cjs`. Completing a Google popup, cross-tab persistence, and keyboard/screen-reader checks still need a browser using your Firebase project.

## Firestore notes

Before using Save or Load, publish the full contents of `firestore.rules` in Firebase Console > project `ai-project-lab-2-81369` > Firestore Database > `(default)` > Rules. Reload the Rules tab to confirm they persisted. The database must exist; do not leave it in test mode. These rules restrict notes to their owner and validate the four stored fields. The Rules Playground and two-account checks are listed in `firestore-plan.md`; local app tests do not verify deployed rules.

After a complete AI answer finishes, select Save to store that question and answer once. Editing the question afterward does not change the saved pair. Interrupted or length-truncated answers cannot be saved. Select Load to show your notes newest first. Loading reads all notes belonging to your account, with no composite index required.

Firestore may keep a save pending while offline. After 15 seconds the status explains this; reconnect to let it finish. Logging out clears the local session and ignores late results, but cannot cancel a queued database write belonging to the original account.

Run `node scripts/firestore.test.cjs` for mocked Save/Load regression checks, including account isolation, late results, incomplete answers, duplicate prevention, and safe text rendering. Live rules, persistence across refresh, and two-account isolation still need verification against Firebase after publishing the rules.

## CI and Vercel deployment

GitHub Actions runs `.github/workflows/ci.yml` on pushes to `main`, pull requests targeting `main`, and manual runs. The `Test and build` job runs the authentication and Firestore regression tests, builds with a placeholder API key, and checks the generated files. No GitHub secrets or dependency installation are needed.

`vercel.json` configures Vercel to run both test suites before building and serving `dist/`. A failed test stops that deployment. Configure `OPENROUTER_API_KEY` in Vercel for Production and, if needed, Preview. The generated browser configuration exposes this key to visitors; this remains a demo until API access moves to an authenticated backend.

After the first successful GitHub Actions run, protect `main` in GitHub Settings > Branches: require pull requests, require the `Test and build` status check, require branches to be up to date, and prevent bypassing the rules. Future changes should use a feature branch and pull request. Vercel's Git integration deploys previews and production independently of Actions; the tests in its build command enforce the deployment gate.

These tests use mocked services. They do not verify live Google sign-in, deployed Firestore rules, or real OpenRouter responses.

Theme regression checks run with `node scripts/theme.test.cjs` in both GitHub Actions and Vercel builds. They cover device preference, saved choices, both toggle controls, and blocked storage.
