# oauth-plan.md — Firebase Google Sign-In for AI Study App

**Audience:** a coding agent working in the existing repo.
**Scope:** plan only. Do not implement anything until told to. When implementing, follow the sequence in section 9.

---

## 1. Goal

Gate the existing AI Study App behind Firebase Google Sign-In (popup flow):

1. While Firebase checks login state, the app is hidden and a loading message is shown.
2. Signed-out users see a full-page login overlay with a **Sign in with Google** button.
3. After sign-in, the overlay hides, the app shows, and the user's account name appears next to a **Log Out** button.
4. After logout, the app hides and the login overlay shows again.
5. A page refresh restores the correct state (Firebase persists the session in the browser by default).
6. Loading and authentication problems produce understandable messages.

## 2. Out of scope (do NOT do)

- Firestore, Save button, Load button, note history persistence, Firebase Hosting.
- Changing the OpenRouter request logic, model, system message, or API key handling.
- Touching `config.js` or printing/logging `window.APP_CONFIG.OPENROUTER_API_KEY`.
- Restyling the existing UI beyond what the new elements need.
- Adding Analytics (see finding F2).

## 3. Findings from reviewing the actual files

Read these before writing code. They override any assumption in this plan if the repo has changed.

| # | Finding | Consequence |
|---|---------|-------------|
| F1 | The stylesheet is named **`styles.css`** (not `style.css`). | Use `styles.css`. |
| F2 | `script.js` imports **only** `initializeApp` from `firebase-app.js`. There is **no Analytics import** or `getAnalytics` call. | Nothing to preserve. Do not add Analytics unless the owner asks. |
| F3 | The SDK version in use is **13.4.0** (`https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js`). | Import Auth from `https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js`. Same version, exact same host. |
| F4 | There is **no temporary code forcing the app to show**. The app is simply always visible because `index.html` has no gating. | Nothing to delete in `script.js`. Search the repo anyway (e.g. `grep -rn "hidden = false\|display\s*[:=]" .`) and report anything that forces visibility. The "replacement" is the new gating markup and state function. |
| F5 | The current CSS is a **flat style** (white cards, 1px `#d6dae1` borders, 4–6px radius, `#f4f6fa` page background, Arial), not neumorphism. | Match the real stylesheet by reusing its values (section 5). Do not invent a different look. See open question Q1. |
| F6 | `.app-header` and `.app-main` set `display: flex`. Author `display` rules **override the HTML `hidden` attribute**. | Setting `.hidden = true` on them would silently do nothing. Wrap them in a container without a `display` rule and add a global `[hidden]` safeguard (section 4). |
| F7 | The existing `showError()` writes to `#response-error`, which lives **inside** the response section (part of the app). | It will be invisible while signed out. Auth errors need their own element in the overlay. |
| F8 | `script.js` is loaded as `<script type="module">`; `config.js` is `defer`. Both run after the DOM is parsed. | No `DOMContentLoaded` wrapper needed. |
| F9 | `#auth-toggle-button` ("Sign In / Out") already exists in the header and is styled. | Reuse it as the **Log Out** button (change label, wire it up). |

## 4. HTML changes (`index.html`)

Do not change existing IDs. Existing IDs: `app-header`, `app-title`, `auth-toggle-button`, `app-main`, `question-section`, `question-section-title`, `question-form`, `question-input-label`, `question-input`, `ask-ai-button`, `response-section`, `response-section-title`, `response-error`, `response-output`, `response-placeholder`, `save-note-button`, `note-history-section`, `note-history-header`, `note-history-title`, `load-notes-button`, `note-history-list`, `note-history-placeholder`.

**New IDs (verified not to collide):** `app-shell`, `auth-loading`, `auth-loading-message`, `login-overlay`, `login-title`, `google-sign-in-button`, `login-error`, `auth-controls`, `user-name`.

### 4.1 Initial (no-flash) state is set in the HTML itself

The page must never flash the app before auth resolves. So, in static markup:

- `#app-shell` has `hidden`.
- `#login-overlay` has `hidden`.
- `#auth-loading` is **visible** (no `hidden`).

### 4.2 Structure

Directly inside `<body>`, in this order:

```html
<!-- Auth loading screen (visible by default) -->
<div id="auth-loading" class="auth-screen" role="status" aria-live="polite">
  <p id="auth-loading-message" class="auth-loading-message">Checking your sign-in status…</p>
</div>

<!-- Login overlay (hidden until Firebase confirms signed-out) -->
<div id="login-overlay" class="auth-screen" role="dialog" aria-modal="true"
     aria-labelledby="login-title" hidden>
  <div class="login-card">
    <h2 id="login-title" class="login-title">Welcome to AI Study App</h2>
    <p class="login-text">Sign in to ask questions and keep your study notes.</p>
    <p id="login-error" class="login-error" role="alert" hidden></p>
    <button id="google-sign-in-button" class="google-sign-in-button" type="button">Sign in with Google</button>
  </div>
</div>

<!-- App wrapper (hidden until signed in) -->
<div id="app-shell" class="app-shell" hidden>
  <!-- existing <header id="app-header"> … </header> -->
  <!-- existing <main id="app-main"> … </main> -->
</div>
```

Notes:

- Move the existing header and main **inside** `#app-shell` without editing their contents, except the header change below.
- Keep the existing HTML comments if practical.
- `hidden` on `#app-shell` also removes everything inside it from the tab order and the accessibility tree, which is what keyboard users need.

### 4.3 Header change

Replace the lone button with a small group (keep `app-title` and `auth-toggle-button` IDs):

```html
<div id="auth-controls" class="auth-controls">
  <span id="user-name" class="user-name"></span>
  <button id="auth-toggle-button" class="auth-toggle-button" type="button">Log Out</button>
</div>
```

`#user-name` starts empty; JavaScript fills it with `textContent` (never `innerHTML`).

### 4.4 Safety nets

- Add a `<noscript>` message inside `#auth-loading`'s sibling area: "This app needs JavaScript enabled."
- Add a tiny **inline, non-module** fallback script at the end of `<body>` (4–6 lines): after 10 seconds, if `#auth-loading` is still not hidden, change `#auth-loading-message` to: "This is taking longer than expected. Check your connection and reload the page. If you opened the file directly, run it from http://localhost or http://127.0.0.1 instead." This covers the case where `script.js` itself fails to load (e.g. the Firebase CDN import fails), in which no module code runs at all.

## 5. CSS changes (`styles.css`)

Append new rules; do not rewrite existing ones. Reuse the existing values:

- Page bg `#f4f6fa`, text `#1f2937`, card bg `#ffffff`, border `1px solid #d6dae1`, radius `6px`.
- Buttons: reuse the existing look (min-height 40px, padding `8px 16px`, border `1px solid #6b7280`, radius 4px, weight 600, hover `#eef2f7`). **Add `.google-sign-in-button` to the existing grouped selectors** for the base and `:hover` rules rather than duplicating declarations.
- Focus ring: existing `button:focus-visible` rule (3px `#93c5fd`, offset 2px) already covers the new button; verify it does.
- Error box: reuse the `.response-error` look (border `#b91c1c`, bg `#fff7f7`, text `#7f1d1d`, weight 600). Add `.login-error` to that selector group.

New rules needed:

```css
/* Safeguard: author display rules must never beat the hidden attribute */
[hidden] {
  display: none !important;
}

/* Full-page screens: loading + login */
.auth-screen {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: #f4f6fa;
}

.login-card {
  width: 100%;
  max-width: 420px;
  padding: 32px 24px;
  background: #ffffff;
  border: 1px solid #d6dae1;
  border-radius: 6px;
  text-align: center;
}

.login-title { margin: 0 0 8px; font-size: 24px; color: #111827; }
.login-text  { margin: 0 0 20px; color: #6b7280; }
.login-error { margin: 0 0 16px; text-align: left; }  /* plus the shared error-box look */
.google-sign-in-button { width: 100%; }
.google-sign-in-button:disabled { cursor: not-allowed; opacity: 0.6; }

.auth-loading-message { margin: 0; color: #6b7280; font-size: 18px; }

.auth-controls { display: flex; align-items: center; gap: 12px; }
.user-name {
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
```

Responsive (inside or alongside the existing `@media (max-width: 600px)` block): let `.auth-controls` wrap, shrink `.user-name` `max-width` (~120px), and reduce `.login-card` padding to 24px 16px.

Do not add animations (so no `prefers-reduced-motion` handling is required). The loading state is text only.

## 6. JavaScript changes (`script.js`)

### 6.1 Rules for the agent

- **Do not redeclare** existing top-level names: `firebaseConfig`, `app`, `OPENROUTER_ENDPOINT`, `MODEL_ID`, `SYSTEM_MESSAGE`, `REQUEST_TIMEOUT_MS`, `MAX_OUTPUT_TOKENS`, `questionForm`, `questionInput`, `askAiButton`, `responseOutput`, `responsePlaceholder`, `responseError`, `isLoading`, `lastQuestion`, `lastAnswer`, `getApiKey`, `showError`, `clearError`, `setLoading`, `askAi`, `getErrorMessage`, `handleSubmit`.
- Reuse the existing `const app = initializeApp(firebaseConfig);`. Do **not** call `initializeApp` again and do not rename `app`.
- Keep the Firebase config object and the existing import line unchanged.
- Auth code goes in new, clearly commented blocks; it must not alter OpenRouter behavior.

### 6.2 Imports (top of file, beside the existing import)

```js
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
```

The version string must be identical to the `firebase-app.js` import.

### 6.3 New declarations (after the existing DOM queries)

```js
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

const appShell = document.querySelector("#app-shell");
const authLoading = document.querySelector("#auth-loading");
const authLoadingMessage = document.querySelector("#auth-loading-message");
const loginOverlay = document.querySelector("#login-overlay");
const googleSignInButton = document.querySelector("#google-sign-in-button");
const loginError = document.querySelector("#login-error");
const userName = document.querySelector("#user-name");
const logoutButton = document.querySelector("#auth-toggle-button");

const AUTH_CHECK_TIMEOUT_MS = 10000;

let isSigningIn = false;
let authResolved = false;
let activeController = null; // see 6.7
```

Keep the `GoogleAuthProvider` default scopes (name, email, profile photo). Do not request extra scopes.

### 6.4 One function owns the screen state

```text
showAuthState(state)   // "loading" | "signed-out" | "signed-in"
```

- `loading`: show `#auth-loading`; hide `#login-overlay` and `#app-shell`.
- `signed-out`: show `#login-overlay`; hide `#auth-loading` and `#app-shell`; clear `#login-error` unless a fresh error is being shown; set focus to `#google-sign-in-button`.
- `signed-in`: show `#app-shell`; hide the other two; set focus to `#question-input`.

Toggle with the `hidden` property only (no inline `style.display`). Exactly one of the three is visible at any time.

### 6.5 Auth observer (single source of truth)

- Register `onAuthStateChanged(auth, onUser, onError)` once at startup.
- `onUser(user)`: set `authResolved = true`, cancel the timeout (6.8). If `user` is truthy: set `#user-name` to `user.displayName || user.email || "Signed-in user"` via `textContent`, run `showAuthState("signed-in")`. Otherwise: run `resetAppSession()` (6.7) and `showAuthState("signed-out")`.
- `onError(error)`: show the signed-out screen with a message from `getAuthErrorMessage` so the user is never stuck on loading.
- Sign-in and logout handlers **do not** touch the screens directly. They call Firebase and let the observer update the UI. This guarantees refresh, popup sign-in, and logout all go through the same code path.

### 6.6 Sign-in handler

- On click of `#google-sign-in-button`: if `isSigningIn`, return. Clear `#login-error`. Set `isSigningIn = true`, disable the button, set its label to "Opening Google…".
- `await signInWithPopup(auth, googleProvider)`.
- `catch (error)`: show `getAuthErrorMessage(error)` in `#login-error` (for ignorable cases see below).
- `finally`: `isSigningIn = false`, re-enable the button, restore label "Sign in with Google".
- Call `signInWithPopup` directly from the click handler (no awaiting anything before it) so browsers do not treat it as an unsolicited popup.

### 6.7 Logout and session reset

- On click of `#auth-toggle-button`: `await signOut(auth)`; catch errors and show "Could not log out. Please try again." Because the app is still visible in that case, show it with the existing `showError()` (this one is correct to reuse, as the response section is on screen).
- `resetAppSession()` (name is a suggestion; it must not collide with anything) runs whenever the observer reports signed-out. It must:
  - Abort any in-flight OpenRouter request (see below).
  - Clear `questionInput.value`, `lastQuestion`, `lastAnswer`, and call `clearError()`.
  - Restore the response box: `responseOutput.replaceChildren(responsePlaceholder)`, set `responsePlaceholder.textContent = "AI response appears here"`, `responsePlaceholder.hidden = false`, `responseOutput.removeAttribute("aria-busy")`.
  - `setLoading(false)`.
  - Reason: the next person to sign in on a shared browser must not see the previous user's question or answer.
- **In-flight request handling (minimal, surgical edit to `askAi`):** `askAi` currently keeps its `AbortController` local. Assign it to the module-level `activeController` right after creation and set `activeController = null` in its `finally`. `resetAppSession()` calls `activeController?.abort()`. In `askAi`'s `catch`, an abort not caused by the timeout (`timedOut === false` and `error.name === "AbortError"`) should be rethrown as a recognizable silent error (e.g. `new Error("Aborted")`), and `handleSubmit` should ignore it instead of calling `showError`. This is the only permitted change inside the OpenRouter code, and it must not alter requests, headers, body, streaming, timeout, or `getErrorMessage` mappings.
- Optional hardening: at the top of `handleSubmit`, `if (!auth.currentUser) return;`.

### 6.8 Loading timeout

- Start `setTimeout(..., AUTH_CHECK_TIMEOUT_MS)` at startup. If `authResolved` is still `false` when it fires, update `#auth-loading-message` to the "taking longer than expected" text from 4.4. Do not switch to the login screen on timeout: the state is genuinely unknown, and showing "sign in" could be misleading. If the observer fires later, proceed normally.
- Also react to connectivity: if `navigator.onLine` is false when the timeout fires, say "You appear to be offline. Reconnect and reload the page."

### 6.9 Error messages (`getAuthErrorMessage(error)`)

Create a **separate** function; do not extend `getErrorMessage` (that one is for OpenRouter). Map `error.code`:

| Code | Behavior / message |
|------|-------------------|
| `auth/popup-closed-by-user` | "The sign-in window was closed before finishing. Please try again." |
| `auth/cancelled-popup-request` | Ignore silently (a second popup request replaced the first). |
| `auth/popup-blocked` | "Your browser blocked the sign-in window. Allow pop-ups for this site and try again." |
| `auth/network-request-failed` | "Network problem while signing in. Check your connection and try again." |
| `auth/unauthorized-domain` | "This address isn't authorized for sign-in. Use http://localhost or http://127.0.0.1, or add this domain in Firebase Console → Authentication → Settings → Authorized domains." |
| `auth/operation-not-allowed` | "Google sign-in isn't enabled for this project. Enable it in the Firebase Console." |
| `auth/too-many-requests` | "Too many attempts. Wait a moment and try again." |
| `auth/user-disabled` | "This account has been disabled." |
| `auth/internal-error` and anything else | "Sign-in failed. Please try again." |

Do not display raw `error.message` or stack traces to the user. `console.error` the original error for debugging (without logging tokens or the OpenRouter key).

## 7. Accessibility and keyboard requirements

- Sign-in and Log Out are real `<button type="button">` elements: Tab/Shift+Tab, Enter, and Space all work.
- Overlay has `role="dialog"`, `aria-modal="true"`, `aria-labelledby="login-title"`. Loading text has `role="status"`; login errors have `role="alert"`.
- While the overlay or loading screen is visible, the app is `hidden`, so Tab cannot reach hidden controls. Verify that.
- Focus moves: to `#google-sign-in-button` when signed out, to `#question-input` after sign-in. After logout, focus lands on the sign-in button.
- Disabled state must be real (`disabled` attribute), not just visual.
- Text contrast must meet WCAG AA using the existing palette (the existing colors already do; do not lighten them).
- Long names truncate with an ellipsis; give `#user-name` a `title` attribute with the full name.

## 8. Security note (must be stated in code comments and the final report)

**Hiding the interface is not access control.** The gating in this plan only changes what the browser displays. Anyone can open DevTools, unhide elements, or call functions directly. Specifically:

- The Firebase web config values are public identifiers, not secrets. Real protection comes from Firebase Auth settings, authorized domains, and (later) Firestore security rules.
- The OpenRouter key is loaded into the browser through `config.js`, so it is exposed to any visitor who can load the page's files, signed in or not. This plan does not change that. To truly restrict who can use the AI, requests must go through a server-side endpoint (for example a Cloud Function or small backend) that verifies the Firebase ID token and holds the OpenRouter key privately. That is a separate future task.
- Add a one-line comment above the gating code stating this, and mention it in the final report to the owner.

## 9. Implementation sequence

1. **Preflight (read-only).** Re-read `index.html`, `styles.css`, `script.js`. Confirm F1–F9 still hold; report any difference. Search for any code that forces the app visible (F4). Confirm `config.js` exists and is untouched.
2. **HTML.** Add `#auth-loading`, `#login-overlay`, `#app-shell` wrapper, header controls, `<noscript>`, and inline fallback (sections 4.1–4.4). Open the page: it must show only the loading message.
3. **CSS.** Add the `[hidden]` safeguard, overlay/login/header rules, responsive tweaks (section 5). Confirm the overlay covers the whole viewport.
4. **JS imports and declarations.** Add the Auth import (same 13.4.0 URL) and new constants (6.2–6.3). Reload and confirm there are no console errors and no "already declared" errors.
5. **`showAuthState`.** Implement (6.4). Manually force each of the three states from the console once to verify exactly one screen is visible.
6. **Observer + timeout.** Implement (6.5, 6.8). Reload: signed-out user sees the overlay.
7. **Sign-in.** Implement the popup handler and `getAuthErrorMessage` (6.6, 6.9). Sign in; app appears with the account name.
8. **Logout and reset.** Implement (6.7), including the minimal `activeController` change in `askAi`. Log out; overlay appears and the previous question/answer are gone.
9. **Accessibility pass.** Keyboard-only walkthrough, focus placement, screen-reader roles (section 7).
10. **Regression check.** Ask a question and confirm streaming still works exactly as before (including empty-question and offline messages).
11. **Final report.** Summarize changes by file, list any findings that differed from this plan, restate the security note, and run the checklist in section 10.

Make each step a separate, reviewable commit if the repo uses git.

## 10. Manual test checklist

Serve the app over `http://localhost:<port>` or `http://127.0.0.1:<port>` (not `file://`) in a fresh browser profile or private window.

**Startup and loading**
- [ ] First paint shows only the loading message. The app never flashes.
- [ ] Throttle the network (DevTools → Slow 3G): loading message stays, then updates after ~10 s if auth hasn't resolved.
- [ ] Block `gstatic.com` and reload: the inline fallback replaces the loading message with the "taking longer" text (no blank page).
- [ ] Disable JavaScript: the `<noscript>` message appears.

**Sign-in**
- [ ] Signed out: overlay shows, covers the whole page, app is not visible or focusable (Tab never reaches the question field).
- [ ] Click **Sign in with Google**: popup opens; button shows "Opening Google…" and is disabled.
- [ ] Complete sign-in: overlay disappears, app appears, account name shows beside **Log Out**, focus lands in the question box.
- [ ] Close the popup without choosing an account: friendly message appears, button is re-enabled.
- [ ] Block pop-ups, then click: the pop-up-blocked message appears.
- [ ] Go offline, then click: the network message appears.
- [ ] Click the button rapidly: only one popup opens, no console errors.

**Session**
- [ ] Refresh while signed in: brief loading message, then the app with the name (no overlay flash).
- [ ] Refresh while signed out: loading, then overlay.
- [ ] Open a second tab while signed in: it loads straight into the app.
- [ ] Log out in one tab: the other tab returns to the overlay.
- [ ] Log out: app hidden, overlay shown, question box and response area are reset, focus is on the sign-in button.
- [ ] Sign in again as the same or a different account: previous content is not visible.
- [ ] Log out **while an answer is streaming**: stream stops, no error text appears, and no text is written after logout.

**Existing features**
- [ ] Ask a question: streaming answer appears as before; empty question, offline, and missing-key messages still work.
- [ ] `ask-ai-button` disables during a request and re-enables afterward.
- [ ] Save and Load buttons are still inert (not implemented here) and do not throw errors.

**Accessibility and layout**
- [ ] Full keyboard walkthrough: Tab order is logical; Enter/Space activate buttons; focus ring is visible on every control.
- [ ] Screen reader announces the loading message, the dialog title, and sign-in errors.
- [ ] At 360px width: overlay card, header name, and Log Out button fit without horizontal scrolling; a very long name truncates.
- [ ] No console errors on any path other than expected Firebase warnings.

**Security (confirm and report; do not "fix" here)**
- [ ] Confirm that unhiding `#app-shell` in DevTools shows the UI, and that `config.js` is still readable by any visitor. This is expected and documented.

## 11. Acceptance criteria

- Exactly one of loading / login overlay / app is visible at any time.
- No duplicate declarations; Firebase initialized once; Auth imported from the same 13.4.0 SDK.
- No change to OpenRouter request construction, key handling, or error mappings (only the abort hook in 6.7).
- Refresh, sign-in, and logout all flow through `onAuthStateChanged`.
- All messages in section 6.9 appear in the overlay (not in the hidden response section).
- Checklist in section 10 passes.

## 12. Open questions for the owner (answer before or during implementation)

- **Q1 — Style:** The brief mentions Neumorphism, but the current `styles.css` is flat (white cards, thin borders). This plan matches the current stylesheet. If a real neumorphic look is wanted (soft dual shadows, raised/inset surfaces), that should be a separate styling task applied to the whole app, then to the new overlay.
- **Q2 — Analytics:** `script.js` does not currently import Analytics. Add it, or leave it out? Default: leave it out.
- **Q3 — Account name:** Use the Google display name, falling back to email. Show the email too? Default: name only.