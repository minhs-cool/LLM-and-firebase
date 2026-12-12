# firestore-plan.md — Save and Load notes with Cloud Firestore

**Audience:** a coding agent working in the existing AI Study App repo.
**Scope:** plan only. Do not implement until told to. Companion file: `firestore.rules`.
**Files reviewed:** `index.html`, `styles.css`, `script.js` (the versions that already contain the Google Sign-In work).

---

## 1. Goal

1. **Save** (button `#save-note-button`): store the last *successful, complete* question-and-answer pair as a new document in the `study-notes` collection.
2. **Load** (button `#load-notes-button`): fetch only the signed-in user's saved notes and show them as cards in `#note-history-list`, newest first.
3. Separate accessible status paragraphs: `#create-status-msg` (saving) and `#read-status-msg` (loading), each with loading, success, empty-history (read only) and error states.
4. Security Rules in `firestore.rules` that match the app's queries exactly.

## 2. Out of scope (do NOT do)

- Update or Delete UI, editing notes, pagination UI, search.
- Firebase Hosting, App Check, a backend.
- Any change to OpenRouter requests, model, system message, key handling, or `config.js`.
- Any change to the Google sign-in flow beyond the session-reset hooks in section 7.
- Do not call `initializeApp` again. Do not rename or remove existing variables.

## 3. Findings from the actual files (read these first)

| # | Finding | Consequence |
|---|---------|-------------|
| F1 | Real IDs differ from the names in the task brief. Real: `#save-note-button`, `#load-notes-button`, `#note-history-list`, `#note-history-placeholder`. Brief: `#save-button`, `#load-button`, `#note-list`. | **Use the real IDs.** Do not rename them (CSS classes of the same names are styled). See open question Q1. |
| F2 | `script.js` has **no Analytics import or `getAnalytics` call**, although the brief says Analytics is initialized. | Do not add or remove Analytics. If the repo's current `script.js` differs from the reviewed copy, preserve whatever Analytics code exists. |
| F3 | Google Sign-In is implemented: `auth`, `googleProvider`, `onAuthStateChanged`, `showAuthState`, `resetAppSession`, `sessionVersion`, `activeController`. | Hook into these; do not duplicate them. |
| F4 | `onAuthStateChanged` calls `resetAppSession()` **only when there is no user**. If the account changes directly from user A to user B (e.g. in another tab), nothing is reset. | Add a `currentUid` comparison (section 7). |
| F5 | `lastQuestion` is assigned in `handleSubmit` **before** the request starts, so it can hold a question whose request later failed. `lastAnswer` is only set on success. | Do **not** use them for saving. Create a dedicated `saveCandidate` (section 5). |
| F6 | The response box text can be `"AI response appears here"`, `"Thinking..."`, or partial streamed text. | Never read the DOM to decide what to save. |
| F7 | `askAi` returns success even if the stream ended without `[DONE]` (a clean connection close) and even if the model stopped because it hit `max_tokens` (1024). Both are incomplete answers. | Add minimal instrumentation to detect them (section 5.2). |
| F8 | `isLoading` already exists and means "OpenRouter request in progress". | Do not reuse it for Firestore. Use new names. |
| F9 | `[hidden] { display: none !important; }` exists in `styles.css`. | `hidden` works on any element. |
| F10 | The current look is flat (white cards, thin `#d6dae1` borders, 4–6px radius), not neumorphic. | Match the existing CSS values for new elements. |
| F11 | `.note-history-list` is a plain block with a placeholder `<p>`. | Cards are inserted with `replaceChildren`, same pattern as `#response-output`. |

### Names already in use (never redeclare)

Module scope: `firebaseConfig`, `app`, `OPENROUTER_ENDPOINT`, `MODEL_ID`, `SYSTEM_MESSAGE`, `REQUEST_TIMEOUT_MS`, `MAX_OUTPUT_TOKENS`, `questionForm`, `questionInput`, `askAiButton`, `responseOutput`, `responsePlaceholder`, `responseError`, `auth`, `googleProvider`, `appShell`, `authLoading`, `authLoadingMessage`, `loginOverlay`, `googleSignInButton`, `loginError`, `userName`, `logoutButton`, `AUTH_CHECK_TIMEOUT_MS`, `isSigningIn`, `authResolved`, `activeController`, `sessionVersion`, `isLoading`, `lastQuestion`, `lastAnswer`, `authCheckTimeout`; functions `showAuthState`, `resetAppSession`, `getAuthErrorMessage`, `showAuthError`, `handleGoogleSignIn`, `handleLogout`, `getApiKey`, `showError`, `clearError`, `setLoading`, `askAi`, `getErrorMessage`, `handleSubmit`; imported: `initializeApp`, `getAuth`, `GoogleAuthProvider`, `signInWithPopup`, `signOut`, `onAuthStateChanged`.

### New names this plan introduces (verified not to collide)

Constants: `db`, `NOTES_COLLECTION`, `MAX_QUERY_LENGTH`, `MAX_RESPONSE_LENGTH`, `SAVE_SLOW_MS`.
DOM: `saveNoteButton`, `loadNotesButton`, `noteHistoryList`, `noteHistoryPlaceholder`, `createStatusMsg`, `readStatusMsg`.
State: `saveCandidate`, `answerSequence`, `isSaving`, `isLoadingNotes`, `currentUid`, `sawDoneMarker`, `responseFinishReason`.
Functions: `setStatus`, `updateSaveButtonState`, `getSaveErrorMessage`, `getLoadErrorMessage`, `handleSaveNote`, `handleLoadNotes`, `buildNoteCard`, `renderNotes`.
Imports: `getFirestore`, `collection`, `addDoc`, `serverTimestamp`, `query`, `where`, `getDocs`.

Note: `query` is also a Firestore field name and the imported function name. Never declare a local variable called `query` in the same scope as the import; name locals `notesQuery`, `noteQuery`, etc. Use `data.query` only as a property.

## 4. Security Rules and publishing (do this BEFORE writing app code or testing)

The database is in test mode, which allows open access and expires about 30 days after creation. Replace those rules first.

1. Open Firebase Console → project **ai-project-lab-2-81369** → **Build → Firestore Database**.
2. Confirm you are on the **(default)** database (the one created in Singapore).
3. Open the **Rules** tab.
4. Select all existing text and replace it with the full contents of `firestore.rules`.
5. Click **Publish**. Wait for the "published" confirmation and check that the "last published" time updated.
6. Reload the Rules tab and confirm the new text persisted.
7. Optional but recommended: run the **Rules Playground** checks in section 10.

Publishing strict rules first is safe: the app does not use Firestore yet, so nothing breaks. If rules are edited later, re-publish before testing.

### What the rules enforce

| Operation | Rule |
|-----------|------|
| create in `study-notes` | signed in; exactly `query`, `response`, `createdAt`, `createdBy`; `query`/`response` non-empty strings (≤ 20000 / ≤ 50000 chars); `createdAt` is a timestamp equal to the server time; `createdBy` equals the caller's UID |
| get, list | only if the stored `createdBy` equals the caller's UID |
| update | owner only; `createdBy` and `createdAt` unchanged; the result still has exactly the four valid fields |
| delete | owner only |
| any other path or collection | denied |

### How the rules and the app's calls match

| App call | Rule it must satisfy |
|----------|----------------------|
| `addDoc(collection(db, "study-notes"), { query, response, createdAt: serverTimestamp(), createdBy: auth.currentUser.uid })` | `create`: exact 4 fields, `createdBy == request.auth.uid`, `createdAt == request.time` |
| `getDocs(query(collection(db, "study-notes"), where("createdBy", "==", uid)))` | `list`: Firestore only allows a query if the `where` clause guarantees every result has `createdBy == request.auth.uid`. A query with no `where`, or with another user's UID, is rejected for the **whole query**. |

If either side changes (field names, extra fields, size limits), change both together. The size limits in the rules (20000/50000) must equal `MAX_QUERY_LENGTH`/`MAX_RESPONSE_LENGTH` in `script.js`.

## 5. Data model and the Save pipeline

Document in collection `study-notes`, ID auto-generated by `addDoc`:

```text
query:     string      the question actually sent to the AI (trimmed)
response:  string      the complete AI answer
createdAt: timestamp   serverTimestamp()
createdBy: string      auth.currentUser.uid
```

Use **exactly** these four fields. No extras (the rules reject them).

### 5.1 `saveCandidate`: the single source of truth for what can be saved

```text
saveCandidate = null | { id, uid, question, answer, saved: false }
```

- `question` is the trimmed string that `handleSubmit` actually passed to `askAi` (the local `question` constant). Editing `#question-input` afterwards cannot change it.
- `answer` is the string returned by `askAi`.
- `id` comes from a counter (`answerSequence += 1`) so each generated answer is distinct, even when text repeats.
- `uid` is `auth.currentUser.uid` at the time the answer completed.

When it is created (in `handleSubmit`, right after `await askAi(question)` returns, and only if all are true):
1. `requestSession === sessionVersion` (the existing late-result guard),
2. `auth.currentUser` exists and `auth.currentUser.uid` is the same as when the request started,
3. the answer is **complete** (section 5.2),
4. `answer.trim()` is non-empty and is not `"AI response appears here"` or `"Thinking..."`.

When it is cleared (`saveCandidate = null`):
- at the start of every new question, after `handleSubmit`'s validation passes and before the request is sent (so a failed or in-progress request leaves nothing saveable),
- whenever `askAi` throws (the failure path already ignores results),
- in `resetAppSession()` (logout, account change).

### 5.2 "Complete answer" detection (small, additive change in `askAi`)

Today a truncated answer is reported as success (F7). Add two module-level variables, `sawDoneMarker` and `responseFinishReason`, reset at the start of `askAi`:

- Set `sawDoneMarker = true` when the `[DONE]` payload is seen.
- When a parsed chunk has `parsed.choices?.[0]?.finish_reason`, store it in `responseFinishReason`.

After `askAi` resolves, `handleSubmit` treats the answer as complete only if `sawDoneMarker === true` **and** `responseFinishReason` is `""` or `"stop"`.

If not complete: show the answer as before, create **no** candidate, and set `#create-status-msg` to one of:
- cut off by the length limit (`"length"`): "This answer was cut off by the length limit, so it can't be saved. Try a shorter or more specific question."
- anything else incomplete: "This answer didn't finish, so it can't be saved. Ask again to get a complete answer."

These additions must not change requests, headers, body, timeout, streaming behavior, or `getErrorMessage` (see open question Q2).

### 5.3 Save button state

- Use `aria-disabled="true"` (not the `disabled` attribute) when saving is unavailable, so keyboard focus is not lost when the state changes, and ignore activation in the handler.
- `updateSaveButtonState()` sets `aria-disabled` to `true` when any of: no `saveCandidate`; `saveCandidate.saved`; `isSaving`; `isLoading` (an answer is still streaming). It is called after every change to those values.
- Style `[aria-disabled="true"]` like the existing disabled sign-in button (opacity 0.6, `cursor: not-allowed`).

### 5.4 `handleSaveNote()` (click on `#save-note-button`)

Order matters; the guards run synchronously before the first `await`:

1. `if (isSaving) return;` (repeated clicks).
2. No signed-in user → status error "You are signed out. Sign in again to save notes." and stop.
3. No `saveCandidate` → status: "Ask the AI a question and wait for a complete answer before saving." Stop.
4. `saveCandidate.saved` → status: "This answer is already saved." Stop.
5. `saveCandidate.uid !== auth.currentUser.uid` → clear the candidate, update the button, status error "Your account changed. Ask the question again to save it." Stop.
6. Length check: `question.length > MAX_QUERY_LENGTH` or `answer.length > MAX_RESPONSE_LENGTH` → status error "This note is too long to save." Stop. (JS `.length` counts UTF-16 units, so it is never smaller than the rules' count: the client check is the stricter one.)
7. Set `isSaving = true`; `updateSaveButtonState()`; status (state `loading`): "Saving note...". Capture `const saveSession = sessionVersion;`, `const saveUid = saveCandidate.uid;`, and `const candidate = saveCandidate;`.
8. Start a one-time timer (`SAVE_SLOW_MS`, 15000). If still pending, set status: "Still saving. You may be offline; the note will be saved when the connection returns." Clear the timer when the call settles.
9. `await addDoc(collection(db, NOTES_COLLECTION), { query: candidate.question, response: candidate.answer, createdAt: serverTimestamp(), createdBy: saveUid })`.
10. On success: `candidate.saved = true`. **If** `saveSession !== sessionVersion`, stop silently (the user logged out; do not touch the UI). Otherwise status (state `success`): "Note saved. Select Load in Note History to see it."
11. On error (and `saveSession === sessionVersion`): log only `error.code` to the console (never the full error or document data), set status (state `error`) from `getSaveErrorMessage(error)`. The candidate stays unsaved so the user can retry.
12. `finally`: clear the timer; if `saveSession === sessionVersion`, `isSaving = false` and `updateSaveButtonState()`. (`resetAppSession` already resets `isSaving`.)

Prevention summary: placeholders (never a candidate), incomplete results (no candidate), repeated clicks (`isSaving`), same answer twice (`saved` flag on a per-answer candidate; a new answer, even with identical text, is a new candidate and may be saved).

Known behavior to keep: while offline, Firestore queues the write and the promise stays pending. That is why the slow-save message exists. Do not add a cancel or auto-retry; the guards prevent duplicates.

### 5.5 `getSaveErrorMessage(error)` (map `error.code`)

| Code | Message |
|------|---------|
| `permission-denied` | "Firestore rejected the save. Make sure you are signed in and that the published security rules match the app." |
| `unauthenticated` | "Your session expired. Sign in again and retry." |
| `unavailable`, `deadline-exceeded` | "Couldn't reach Firestore. Check your connection and try again." |
| `resource-exhausted` | "The Firestore usage limit was reached. Try again later." |
| `invalid-argument`, `out-of-range` | "This note could not be saved because it is too large or invalid." |
| `not-found`, `failed-precondition` | "The database isn't ready. Check that the default Firestore database exists." |
| other | "Could not save the note. Please try again." |

Never show raw error messages or the note contents.

## 6. The Load pipeline

### 6.1 Query and ordering

- Query: `query(collection(db, NOTES_COLLECTION), where("createdBy", "==", uid))` with `uid = auth.currentUser.uid`.
- **No `orderBy` and no `limit` in the query.** Sort on the client. Reason: `where(createdBy ==)` plus `orderBy(createdAt)` is a composite query that needs a manually created index (Firestore Console → Indexes → Composite: collection `study-notes`, `createdBy` Ascending, `createdAt` Descending; until it exists the query fails with `failed-precondition` and a link to create it). A single equality filter uses Firestore's automatic single-field index, so the client-side sort needs no setup.
- Because sorting is client-side, `limit()` would return an arbitrary subset. Leave it out for now. Each Load reads all of the user's notes (fine for a study app; revisit with the composite index + `orderBy("createdAt", "desc")` + `limit()` + pagination if the collection gets large).
- Sort newest first by `createdAt`. Read data with `docSnap.data({ serverTimestamps: "estimate" })` so a just-saved note whose server time has not been resolved yet still has a usable timestamp. Notes with a missing or invalid `createdAt` sort last and show "Date unavailable".

### 6.2 `handleLoadNotes()` (click on `#load-notes-button`)

1. `if (isLoadingNotes) return;`
2. No signed-in user → read status error "You are signed out. Sign in again to load notes." Stop.
3. Capture `const loadSession = sessionVersion;` and `const loadUid = auth.currentUser.uid;`.
4. `isLoadingNotes = true`; set `aria-busy="true"` on `#note-history-list`; mark the button `aria-disabled="true"`; read status (state `loading`): "Loading your notes...". Keep any existing cards on screen until results arrive.
5. `const snapshot = await getDocs(notesQuery);`
6. **Late-result guard:** if `loadSession !== sessionVersion` or `auth.currentUser?.uid !== loadUid`, discard the result and return without touching the UI.
7. Map and sort documents; validate each one defensively (skip any document whose `query` or `response` is not a string).
8. Empty result: replace the list with `#note-history-placeholder` text "You have no saved notes yet." and read status (state `empty`): "You have no saved notes yet. Save an answer, then select Load."
9. Non-empty: `renderNotes(notes)` and read status (state `success`): "Loaded N note(s), newest first." (singular/plural).
10. On error (and the guard in step 6 passes): log only `error.code`; read status (state `error`) from `getLoadErrorMessage(error)`; keep previously shown cards.
11. `finally`: only if the session still matches, `isLoadingNotes = false`, remove `aria-busy`, restore the button. (`resetAppSession` resets these for a changed session.)

### 6.3 `getLoadErrorMessage(error)`

| Code | Message |
|------|---------|
| `permission-denied` | "Firestore rejected the request. Make sure you are signed in and the published security rules match the app." |
| `unauthenticated` | "Your session expired. Sign in again and retry." |
| `unavailable`, `deadline-exceeded` | "Couldn't reach Firestore. Check your connection and try again." |
| `failed-precondition` | "Firestore needs a setup step (such as an index). See the console for details." |
| `resource-exhausted` | "The Firestore usage limit was reached. Try again later." |
| other | "Could not load your notes. Please try again." |

### 6.4 Rendering cards: text only, never HTML

- Build every node with `document.createElement`, set content with **`textContent`**. Never use `innerHTML`, `insertAdjacentHTML`, `outerHTML`, or template strings that become markup, anywhere that touches database content.
- Card structure (inside `#note-history-list`, replacing its children with `replaceChildren(...cards)`):

```text
<article class="note-card">
  <p class="note-card-date"><time datetime="ISO">localized date/time</time></p>
  <h3 class="note-card-label">Question</h3>
  <p class="note-card-query">…text…</p>
  <h3 class="note-card-label">Answer</h3>
  <p class="note-card-response">…text…</p>
</article>
```

- Date: `new Date(ms).toLocaleString()`; set `datetime` via `toISOString()`. If invalid, omit `<time>` and show "Date unavailable".
- Headings are `h3` because the section title is `h2`.
- Do not display `createdBy` or the document ID.

## 7. Session, logout and account changes

1. Add `let currentUid = null;`.
2. Extend `resetAppSession()` (keep all its current behavior) to also:
   - `saveCandidate = null; isSaving = false; isLoadingNotes = false;`
   - clear `createStatusMsg` and `readStatusMsg` (empty text, remove state attributes);
   - `noteHistoryList.replaceChildren(noteHistoryPlaceholder)`, set the placeholder text back to "Saved questions and answers", remove `aria-busy` from the list;
   - `updateSaveButtonState()` and restore the Load button state.
   (`sessionVersion` is already incremented there, which invalidates any in-flight save or load.)
3. In the `onAuthStateChanged` success callback, **before** setting the user name: `if ((user?.uid ?? null) !== currentUid) { resetAppSession(); currentUid = user?.uid ?? null; }`, then continue with the existing code. This covers logout, first sign-in, refresh restore, and a direct switch between two accounts. In the signed-out branch, `resetAppSession()` may now run twice; that is harmless but may be simplified, as long as the sign-out path still resets exactly once or more.
4. Optionally set `currentUid = null` in the observer's error callback.
5. Late results: every async result (OpenRouter answer, save, load) is checked against `sessionVersion` and the UID captured when it started. A stale result must change nothing on screen.

## 8. HTML changes (`index.html`)

Keep every existing ID. Add only:

- In `#response-section`, directly **after** `#save-note-button`:
  `<p id="create-status-msg" class="status-msg create-status-msg" role="status" aria-live="polite"></p>`
- In `#note-history-section`, between `#note-history-header` and `#note-history-list`:
  `<p id="read-status-msg" class="status-msg read-status-msg" role="status" aria-live="polite"></p>`
- Do not add `aria-live` to `#note-history-list`; the status paragraphs announce results. Set `aria-busy` on the list only while loading.
- `<script type="module" src="script.js">` stays as is.

Rules for the status paragraphs:
- They are always in the DOM and **never** use the `hidden` attribute (live regions announce reliably only when text changes inside an element that already exists and is rendered). When empty they collapse with CSS.
- They carry a state attribute: `data-state="loading" | "success" | "empty" | "error"` (removed when cleared). Visual style must not rely on color alone; the messages themselves state the outcome ("saved", "no saved notes", "could not…").
- Update with `textContent` only. A `setStatus(element, state, message)` helper keeps this consistent.

## 9. CSS changes (`styles.css`)

Append; reuse existing values (page `#f4f6fa`, cards `#ffffff` with `1px solid #d6dae1`, radius 4–6px, text `#1f2937`, muted `#6b7280`, error `#b91c1c`/`#fff7f7`/`#7f1d1d`, focus ring `3px #93c5fd`).

- `.status-msg`: `margin: 12px 0 0`, `padding: 0`, `min-height: 0`; `.status-msg:empty { margin: 0; }`.
- `.status-msg[data-state="loading"]` and `[data-state="empty"]`: muted text `#6b7280`.
- `.status-msg[data-state="success"]`: dark green text (e.g. `#166534`), weight 600.
- `.status-msg[data-state="error"]`: same box look as `.response-error` (padding `10px 12px`, border `#b91c1c`, bg `#fff7f7`, text `#7f1d1d`, weight 600).
- `.save-note-button[aria-disabled="true"], .load-notes-button[aria-disabled="true"]`: `opacity: 0.6; cursor: not-allowed;` and no hover background change.
- `.note-history-list`: add `display: flex; flex-direction: column; gap: 12px;` (the placeholder paragraph still works).
- `.note-card`: white background, `1px solid #d6dae1`, `border-radius: 6px`, `padding: 16px`.
- `.note-card-date`: muted, small (`13px`), `margin: 0 0 8px`.
- `.note-card-label`: `margin: 12px 0 4px; font-size: 14px; color: #111827;` (first one `margin-top: 0`).
- `.note-card-query`, `.note-card-response`: `margin: 0; white-space: pre-wrap; overflow-wrap: anywhere;` so long unbroken text never causes horizontal scroll.
- Ensure nothing needs a width over 360px; the existing mobile breakpoints stay.

## 10. Implementation sequence

1. **Preflight (read-only).** Re-read the three files; confirm F1–F11; report differences. Confirm `config.js` exists and will not be touched. If IDs differ from section 3, stop and ask.
2. **Publish the rules** (section 4) and run the Rules Playground checks below.
3. **HTML** (section 8). Reload: UI unchanged, no console errors.
4. **CSS** (section 9). Reload: layout unchanged.
5. **JS imports and declarations.** Add `import { getFirestore, collection, addDoc, serverTimestamp, query, where, getDocs } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";` (same 13.4.0 as the existing imports). After `const app = initializeApp(firebaseConfig);` and the existing `auth`, add `const db = getFirestore(app);` (default database; do not pass a database ID). Add the constants (`NOTES_COLLECTION = "study-notes"`, `MAX_QUERY_LENGTH = 20000`, `MAX_RESPONSE_LENGTH = 50000`, `SAVE_SLOW_MS = 15000`), DOM queries, and state variables.
6. **Session hooks** (section 7), including `currentUid` and the extended `resetAppSession`.
7. **Candidate pipeline** (sections 5.1–5.3): `askAi` instrumentation, `handleSubmit` changes, `updateSaveButtonState`.
8. **Save handler** (5.4–5.5) and `setStatus`.
9. **Load handler and rendering** (section 6).
10. **Wire events:** `saveNoteButton.addEventListener("click", handleSaveNote)` and the same for load, next to the existing listeners.
11. **Accessibility pass** (section 11), then run the checklist (section 12).
12. **Final report:** changes by file, any deviations, test results, and a reminder that the OpenRouter key is still exposed to the browser (see section 13).

Make each step a separate reviewable commit if the repo uses git.

## 11. Accessibility requirements

- Save and Load are real `<button type="button">` elements; Tab, Enter and Space work. `aria-disabled` keeps them focusable; focus never jumps to `<body>` after a save or load.
- Status paragraphs: `role="status"`, `aria-live="polite"`, always rendered. Each message is a complete sentence.
- While loading: `aria-busy="true"` on `#note-history-list`.
- Card text uses real headings (`h3`) and `<time>` for dates; text contrast follows the existing palette.
- After a successful Load, do **not** steal focus; the status message announces the result.
- Respect reduced motion (the plan adds no animation).

## 12. Manual test checklist

Use two different Google accounts (**Account A**, **Account B**) and a normal plus a private window. Serve over `http://localhost` or `http://127.0.0.1`.

**Rules Playground (Firebase Console → Firestore → Rules → Rules Playground)**

Use the document path `study-notes/test1` for simulations. The playground only evaluates rules; it does not write any data.

- [ ] Unauthenticated `get` on `study-notes/test1` → **denied**.
- [ ] Authenticated as UID `userA`, `create` with `{query:"q", response:"r", createdBy:"userA", createdAt: <server time>}` → **allowed**.
- [ ] Same create with `createdBy:"userB"` → **denied**.
- [ ] Create with an extra field (`extra:"x"`) → **denied**.
- [ ] Create with `query` as a number → **denied**.
- [ ] Create with `createdAt` set to a past timestamp → **denied**.
- [ ] Create under another collection (e.g. `other/doc1`) → **denied**.
- [ ] As `userB`, `get` an existing document owned by `userA` → **denied**; `update` and `delete` → **denied**.
- [ ] As `userA`, `update` that document changing `createdBy` or `createdAt` → **denied**; changing only `response` (valid string) → **allowed**.

(List queries are verified in the live app below; the playground cannot fully model query constraints.)

**Save**
- [ ] Signed in, no question asked: click Save → message "Ask the AI a question…"; nothing written.
- [ ] Ask a question; while it streams, Save is unavailable. After it finishes, click Save: "Saving note..." then "Note saved…". Console shows one new document with exactly `query`, `response`, `createdAt` (timestamp), `createdBy` (A's UID).
- [ ] Click Save again immediately: "This answer is already saved."; no second document.
- [ ] Double-click Save quickly on a fresh answer: exactly one document.
- [ ] Ask question 1, then edit `#question-input` to different text, then Save: the stored `query` is **question 1**.
- [ ] Ask a question that fails (block network, or use an invalid key in a throwaway test) then click Save: nothing is saved and the status explains why.
- [ ] Ask question 1 (success), then ask question 2 and let it fail: Save must **not** store the old pair mismatched with the new question.
- [ ] Force an incomplete answer (set a very small `MAX_OUTPUT_TOKENS` temporarily, or interrupt the stream) → answer displays but Save reports it cannot be saved.
- [ ] Ask the same question twice, producing two different answers → both can be saved separately.
- [ ] Offline: click Save → after ~15 seconds the "still saving" message appears; go online → the note saves once.

**Load and isolation**
- [ ] Account A: click Load with no notes → "You have no saved notes yet…" and the empty placeholder text.
- [ ] Account A saves 3 notes; Load → 3 cards, newest first; status "Loaded 3 notes, newest first."
- [ ] Log out of A, sign in as **B**: note list is cleared and statuses are empty; Save is unavailable; B's Load shows **only B's notes** (none at first).
- [ ] B saves a note; B's Load shows 1 card. Log out, sign in as A: Load shows A's 3 notes, **none** of B's.
- [ ] In the Firestore Console, confirm each document's `createdBy` matches its author.
- [ ] Click Load rapidly several times: one request at a time, no duplicated cards.
- [ ] Start a Load and log out before it finishes: nothing appears after logout (late result ignored).
- [ ] Start a Save and log out immediately: no status text appears after logout; the note belongs to the original user.
- [ ] Refresh while signed in: note list and statuses start empty; Load restores the notes.
- [ ] Account switch in another tab (sign out of one, sign in as other): the first tab returns to the login screen with no previous notes visible.

**Safety and rendering**
- [ ] Save a note whose question/answer contains `<img src=x onerror=alert(1)>` and `<script>alert(1)</script>` (ask the AI to repeat the text); after Load it displays as literal text and nothing executes.
- [ ] Very long unbroken text does not cause horizontal scrolling at 360px width.
- [ ] Multi-line answers keep their line breaks in cards.

**Existing features and accessibility**
- [ ] Google sign-in, logout, refresh restore, and the OpenRouter question flow behave as before.
- [ ] Keyboard only: Tab reaches Save and Load; Enter/Space activate; focus ring visible; focus stays on the button after use.
- [ ] A screen reader announces "Saving note…", "Note saved…", "Loading your notes…", "Loaded N notes…" and error messages.
- [ ] No console errors; console logs contain only Firebase error **codes**, never note content, tokens, or the OpenRouter key.

## 13. Security notes (state in the final report)

- The rules protect the **data in Firestore**: users cannot read or modify each other's notes even if they bypass the UI. Hiding the interface is still not access control.
- Firebase web config values are public identifiers, not secrets.
- The OpenRouter key is loaded into the browser from `config.js`, so anyone who can load the app's files can use it. Restricting AI usage requires a server-side endpoint that verifies Firebase ID tokens and holds the key privately. This is a separate, future task.
- The rules do not rate-limit writes. A signed-in user could create many notes. App Check and quota alerts are optional future hardening.

## 14. Acceptance criteria

- Rules published; all Playground checks pass.
- Exactly four fields per document; auto-generated IDs; server timestamp.
- Save works only for complete, successful, not-yet-saved answers; no duplicates from repeated clicks.
- Load returns only the current user's notes, newest first, with no composite index required.
- Logout and account change clear notes, statuses and save state; stale results never appear.
- All database content is rendered with `textContent`.
- No changes to OpenRouter requests or the sign-in flow beyond what this plan specifies.

## 15. Open questions for the owner

- **Q1 — IDs:** The brief names `#save-button`, `#load-button`, `#note-list`, but the files contain `#save-note-button`, `#load-notes-button`, `#note-history-list`. This plan uses the existing IDs. Rename only if you confirm.
- **Q2 — Truncated answers:** By default, answers cut off at the 1024-token limit or interrupted before `[DONE]` cannot be saved. Say so if you would rather allow saving length-truncated answers.
- **Q3 — Analytics:** The reviewed `script.js` has no Analytics code. Confirm whether it exists in your working copy.
- **Q4 — Style:** The existing CSS is flat, not neumorphic; this plan matches the existing CSS.
