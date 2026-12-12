// Import the functions you need from the SDKs you need
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, collection, addDoc, serverTimestamp, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyCmRakmzyxlxIPS3KAHhhQgYiCn7_u_JKw",
  authDomain: "ai-project-lab-2-81369.firebaseapp.com",
  projectId: "ai-project-lab-2-81369",
  storageBucket: "ai-project-lab-2-81369.firebasestorage.app",
  messagingSenderId: "1073838534067",
  appId: "1:1073838534067:web:099d74f4971367996a6fc6"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const MODEL_ID = "openai/gpt-4.1-mini";
const SYSTEM_MESSAGE = "You are a helpful academic study assistant.";
const REQUEST_TIMEOUT_MS = 60000;
// Keep OpenRouter from budgeting for the model's much larger default reply.
const MAX_OUTPUT_TOKENS = 1024;

const questionForm = document.querySelector("#question-form");
const questionInput = document.querySelector("#question-input");
const askAiButton = document.querySelector("#ask-ai-button");
const responseOutput = document.querySelector("#response-output");
const responsePlaceholder = document.querySelector("#response-placeholder");
const responseError = document.querySelector("#response-error");

// Auth controls visibility only; protecting the browser-loaded OpenRouter key requires a backend that verifies Firebase ID tokens.
const auth = getAuth(app);
const db = getFirestore(app);
const NOTES_COLLECTION = "study-notes";
const MAX_QUERY_LENGTH = 20000;
const MAX_RESPONSE_LENGTH = 50000;
const SAVE_SLOW_MS = 15000;
const saveNoteButton = document.querySelector("#save-note-button");
const loadNotesButton = document.querySelector("#load-notes-button");
const noteHistoryList = document.querySelector("#note-history-list");
const noteHistoryPlaceholder = document.querySelector("#note-history-placeholder");
const createStatusMsg = document.querySelector("#create-status-msg");
const readStatusMsg = document.querySelector("#read-status-msg");
let saveCandidate = null;
let answerSequence = 0;
let isSaving = false;
let isLoadingNotes = false;
let currentUid = null;
let sawDoneMarker = false;
let responseFinishReason = "";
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
let activeController = null;
let sessionVersion = 0;

let isLoading = false;
let lastQuestion = "";
let lastAnswer = "";

/** Keep exactly one authentication screen visible and move keyboard focus. */
function showAuthState(state) {
  authLoading.hidden = state !== "loading";
  loginOverlay.hidden = state !== "signed-out";
  appShell.hidden = state !== "signed-in";
  if (state === "signed-out") {
    loginError.textContent = "";
    loginError.hidden = true;
    googleSignInButton.focus();
  } else if (state === "signed-in") {
    questionInput.focus();
  }
}

/** Remove the previous user's question and stop any pending response. */
function resetAppSession() {
  sessionVersion += 1;
  activeController?.abort();
  activeController = null;
  questionInput.value = "";
  lastQuestion = "";
  lastAnswer = "";
  saveCandidate = null;
  isSaving = false;
  isLoadingNotes = false;
  setStatus(createStatusMsg, "", "");
  setStatus(readStatusMsg, "", "");
  noteHistoryList.replaceChildren(noteHistoryPlaceholder);
  noteHistoryPlaceholder.textContent = "Saved questions and answers";
  noteHistoryList.removeAttribute("aria-busy");
  loadNotesButton.setAttribute("aria-disabled", "false");
  userName.textContent = "";
  userName.title = "";
  clearError();
  responseOutput.replaceChildren(responsePlaceholder);
  responsePlaceholder.textContent = "AI response appears here";
  responsePlaceholder.hidden = false;
  setLoading(false);
}

/** Map Firebase errors without displaying credentials or raw provider messages. */
function getAuthErrorMessage(error) {
  const messages = {
    "auth/popup-closed-by-user": "The sign-in window was closed before finishing. Please try again.",
    "auth/cancelled-popup-request": "",
    "auth/popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups for this site and try again.",
    "auth/network-request-failed": "Network problem while signing in. Check your connection and try again.",
    "auth/unauthorized-domain": "This address isn't authorized for sign-in. Use http://localhost or http://127.0.0.1, or add this domain in Firebase Console > Authentication > Settings > Authorized domains.",
    "auth/operation-not-allowed": "Google sign-in isn't enabled for this project. Enable it in the Firebase Console.",
    "auth/too-many-requests": "Too many attempts. Wait a moment and try again.",
    "auth/user-disabled": "This account has been disabled."
  };
  return messages[error.code] ?? "Sign-in failed. Please try again.";
}

/** Report only the error code in the console; Firebase errors can contain credentials. */
function showAuthError(error) {
  console.error("Firebase authentication failed:", error.code || "unknown");
  const message = getAuthErrorMessage(error);
  loginError.textContent = message;
  loginError.hidden = !message;
}

/** Start the popup synchronously from the user's click. */
async function handleGoogleSignIn() {
  if (isSigningIn) return;
  loginError.textContent = "";
  loginError.hidden = true;
  isSigningIn = true;
  googleSignInButton.disabled = true;
  googleSignInButton.textContent = "Opening Google...";
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (error) {
    showAuthError(error);
  } finally {
    isSigningIn = false;
    googleSignInButton.disabled = false;
    googleSignInButton.textContent = "Sign in with Google";
    if (!loginOverlay.hidden) googleSignInButton.focus();
  }
}

/** Let the auth observer handle the screen transition after logout. */
async function handleLogout() {
  logoutButton.disabled = true;
  try {
    await signOut(auth);
  } catch (_error) {
    showError("Could not log out. Please try again.");
  } finally {
    logoutButton.disabled = false;
  }
}

/** Return the locally generated API key, if configured. */
function getApiKey() {
  return window.APP_CONFIG?.OPENROUTER_API_KEY?.trim() || "";
}

/** Show a plain-language error in the response section. */
function showError(message) {
  responseError.textContent = message;
  responseError.hidden = false;
}

/** Clear the current response error. */
function clearError() {
  responseError.textContent = "";
  responseError.hidden = true;
}

/** Update loading and interaction state. */
function setLoading(isBusy) {
  isLoading = isBusy;
  updateSaveButtonState();
  askAiButton.disabled = isBusy;

  if (isBusy) {
    responseOutput.setAttribute("aria-busy", "true");
  } else {
    responseOutput.removeAttribute("aria-busy");
  }
}

/** Send a question and stream the AI response into the response box. */
async function askAi(question) {
  sawDoneMarker = false;
  responseFinishReason = "";
  const apiKey = getApiKey();
  const controller = new AbortController();
  activeController = controller;
  let timedOut = false;

  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(OPENROUTER_ENDPOINT, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": window.location.origin,
        "X-Title": "AI Study App"
      },
      body: JSON.stringify({
        model: MODEL_ID,
        stream: true,
        max_tokens: MAX_OUTPUT_TOKENS,
        messages: [
          { role: "system", content: SYSTEM_MESSAGE },
          { role: "user", content: question }
        ]
      }),
      signal: controller.signal
    });
    controller.signal.throwIfAborted();

    if (!response.ok) {
      let providerMessage = "";
      let providerLimitSource = "";
      try {
        const errorBody = await response.json();
        providerMessage = typeof errorBody.error?.message === "string"
          ? errorBody.error.message
          : "";
        providerLimitSource = errorBody.error?.metadata?.limit_source || "";
      } catch (_error) {
        providerMessage = "";
      }

      const error = new Error("HTTP error");
      error.status = response.status;
      error.providerMessage = providerMessage;
      error.providerLimitSource = providerLimitSource;
      throw error;
    }

    if (!response.body) {
      throw new Error("Stream unavailable");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let streamBuffer = "";
    let fullText = "";

    while (true) {
      const { done, value } = await reader.read();
      controller.signal.throwIfAborted();

      if (done) {
        streamBuffer += decoder.decode();
      } else {
        streamBuffer += decoder.decode(value, { stream: true });
      }

      const lines = streamBuffer.split("\n");
      streamBuffer = lines.pop() || "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) {
          continue;
        }

        if (!line.startsWith("data: ")) {
          continue;
        }

        const payload = line.slice(6);
        if (payload === "[DONE]") {
          sawDoneMarker = true;
          if (!fullText) {
            throw new Error("Empty response");
          }
          lastAnswer = fullText;
          return fullText;
        }

        let parsed;
        try {
          parsed = JSON.parse(payload);
        } catch (_error) {
          continue;
        }

        if (parsed.error) {
          throw new Error("Mid-stream error");
        }

        if (parsed.choices?.[0]?.finish_reason) {
          responseFinishReason = parsed.choices[0].finish_reason;
        }

        const content = parsed.choices?.[0]?.delta?.content;
        if (typeof content === "string" && content) {
          if (!responsePlaceholder.hidden) {
            responsePlaceholder.hidden = true;
          }

          fullText += content;
          responseOutput.textContent = fullText;
        }
      }

      if (done) {
        break;
      }
    }

    if (!fullText) {
      throw new Error("Empty response");
    }

    lastAnswer = fullText;
    return fullText;
  } catch (error) {
    if (!timedOut && controller.signal.aborted) {
      throw new Error("Aborted");
    }
    if (timedOut) {
      const timeoutError = new Error("Request timeout");
      throw timeoutError;
    }

    if (error instanceof TypeError) {
      throw new Error("Network error");
    }

    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    if (activeController === controller) activeController = null;
  }
}

/** Map known request failures to readable in-app messages. */
function getErrorMessage(error) {
  if (error.message === "Empty question") {
    return "Please enter a question before asking the AI.";
  }

  if (error.message === "Missing API key") {
    return "The API key is not configured. Run the config generator and reload the page.";
  }

  if (error.message === "Offline") {
    return "You appear to be offline. Check your connection and try again.";
  }

  if (error.message === "Request timeout") {
    return "The request took too long and was cancelled. Please try again.";
  }

  if (error.message === "Network error") {
    return "Could not reach OpenRouter. Check your connection and try again.";
  }

  if (error.message === "Mid-stream error") {
    return "The response was interrupted. Any text shown may be incomplete.";
  }

  if (error.message === "Empty response") {
    return "The AI returned an empty response. Please try again.";
  }

  if (error.status === 402) {
    if (error.providerLimitSource === "openrouter_in_flight_budget") {
      return "OpenRouter's request budget is temporarily busy. Wait a moment and try again.";
    }

    if (error.providerLimitSource === "openrouter_key_limit") {
      return "This OpenRouter API key has reached its spending limit. Check the key's limit in OpenRouter settings.";
    }

    if (/max_tokens|requested up to/i.test(error.providerMessage || "")) {
      return "The requested response exceeds the available OpenRouter budget. Try a smaller response limit or check your key's spending limit.";
    }

    return "The available OpenRouter account or key budget cannot cover this request. Check your balance and key spending limit.";
  }

  if (error.status) {
    const messages = {
      400: "The request was not accepted. Try rephrasing your question.",
      401: "The API key was rejected. Check that your OpenRouter key is valid.",
      403: "Your question was blocked by content moderation. Try rephrasing it.",
      408: "The request timed out. Please try again.",
      429: "Too many requests. Wait a moment and try again.",
      502: "The AI model is temporarily unavailable. Please try again shortly.",
      503: "The AI model is temporarily unavailable. Please try again shortly."
    };

    return messages[error.status] || `Something went wrong (error ${error.status}). Please try again.`;
  }

  return "Something went wrong. Please try again.";
}

/** Validate and submit a question to the AI. */
async function handleSubmit(event) {
  event.preventDefault();

  if (!auth.currentUser || isLoading) {
    return;
  }

  const question = questionInput.value.trim();

  clearError();

  if (!question) {
    showError(getErrorMessage(new Error("Empty question")));
    return;
  }

  if (!navigator.onLine) {
    showError(getErrorMessage(new Error("Offline")));
    return;
  }

  if (!getApiKey()) {
    showError(getErrorMessage(new Error("Missing API key")));
    return;
  }

  saveCandidate = null;
  updateSaveButtonState();
  setStatus(createStatusMsg, "", "");
  lastQuestion = question;
  lastAnswer = "";
  responseOutput.textContent = "";
  responsePlaceholder.textContent = "Thinking...";
  responsePlaceholder.hidden = false;

  if (!responseOutput.contains(responsePlaceholder)) {
    responseOutput.append(responsePlaceholder);
  }

  setLoading(true);
  const requestSession = sessionVersion;
  const requestUid = auth.currentUser.uid;

  try {
    const answer = await askAi(question);
    if (requestSession !== sessionVersion || auth.currentUser?.uid !== requestUid) return;
    if (!sawDoneMarker || !["", "stop"].includes(responseFinishReason)) {
      setStatus(createStatusMsg, "error", responseFinishReason === "length"
        ? "This answer was cut off by the length limit, so it can't be saved. Try a shorter or more specific question."
        : "This answer didn't finish, so it can't be saved. Ask again to get a complete answer.");
    } else if (answer.trim() && !["AI response appears here", "Thinking..."].includes(answer.trim())) {
      answerSequence += 1;
      saveCandidate = { id: answerSequence, uid: requestUid, question, answer, saved: false };
    }
  } catch (error) {
    if (requestSession === sessionVersion) saveCandidate = null;
    if (error.message !== "Aborted" && requestSession === sessionVersion) {
      showError(getErrorMessage(error));
    }
  } finally {
    if (requestSession === sessionVersion) setLoading(false);
  }
}

/** Update an existing live region without hiding it. */
function setStatus(element, state, message) {
  if (state) element.setAttribute("data-state", state);
  else element.removeAttribute("data-state");
  element.textContent = message;
}

/** Keep Save focusable while marking unavailable actions. */
function updateSaveButtonState() {
  saveNoteButton.setAttribute("aria-disabled", String(!saveCandidate || saveCandidate.saved || isSaving || isLoading));
}

/** Translate write failures without exposing document contents. */
function getSaveErrorMessage(error) {
  const messages = {
    "permission-denied": "Firestore rejected the save. Make sure you are signed in and that the published security rules match the app.",
    "unauthenticated": "Your session expired. Sign in again and retry.",
    "unavailable": "Couldn't reach Firestore. Check your connection and try again.",
    "deadline-exceeded": "Couldn't reach Firestore. Check your connection and try again.",
    "resource-exhausted": "The Firestore usage limit was reached. Try again later.",
    "invalid-argument": "This note could not be saved because it is too large or invalid.",
    "out-of-range": "This note could not be saved because it is too large or invalid.",
    "not-found": "The database isn't ready. Check that the default Firestore database exists.",
    "failed-precondition": "The database isn't ready. Check that the default Firestore database exists."
  };
  return messages[error.code] || "Could not save the note. Please try again.";
}

/** Translate read failures without displaying raw server errors. */
function getLoadErrorMessage(error) {
  if (error.code === "permission-denied") {
    return "Firestore rejected the request. Make sure you are signed in and the published security rules match the app.";
  }
  if (error.code === "failed-precondition") {
    return "Firestore needs a setup step (such as an index). See the console for details.";
  }
  if (["unauthenticated", "unavailable", "deadline-exceeded", "resource-exhausted"].includes(error.code)) {
    return getSaveErrorMessage(error);
  }
  return "Could not load your notes. Please try again.";
}

/** Save a snapshot of one completed answer, once per generated answer. */
async function handleSaveNote() {
  if (isSaving) return;
  if (!auth.currentUser) {
    setStatus(createStatusMsg, "error", "You are signed out. Sign in again to save notes.");
    return;
  }
  if (!saveCandidate || isLoading) {
    setStatus(createStatusMsg, "error", "Ask the AI a question and wait for a complete answer before saving.");
    return;
  }
  if (saveCandidate.saved) {
    setStatus(createStatusMsg, "success", "This answer is already saved.");
    return;
  }
  if (saveCandidate.uid !== auth.currentUser.uid) {
    saveCandidate = null;
    updateSaveButtonState();
    setStatus(createStatusMsg, "error", "Your account changed. Ask the question again to save it.");
    return;
  }
  if (saveCandidate.question.length > MAX_QUERY_LENGTH || saveCandidate.answer.length > MAX_RESPONSE_LENGTH) {
    setStatus(createStatusMsg, "error", "This note is too long to save.");
    return;
  }
  isSaving = true;
  updateSaveButtonState();
  setStatus(createStatusMsg, "loading", "Saving note...");
  const saveSession = sessionVersion;
  const candidate = saveCandidate;
  const saveUid = candidate.uid;
  const sameSession = () => saveSession === sessionVersion && auth.currentUser?.uid === saveUid;
  const slowTimer = window.setTimeout(() => {
    if (sameSession()) {
      setStatus(createStatusMsg, "loading", "Still saving. You may be offline; the note will be saved when the connection returns.");
    }
  }, SAVE_SLOW_MS);
  try {
    await addDoc(collection(db, NOTES_COLLECTION), {
      query: candidate.question,
      response: candidate.answer,
      createdAt: serverTimestamp(),
      createdBy: saveUid
    });
    candidate.saved = true;
    if (!sameSession()) return;
    setStatus(createStatusMsg, "success", "Note saved. Select Load in Note History to see it.");
  } catch (error) {
    if (!sameSession()) return;
    console.error(error.code || "unknown");
    setStatus(createStatusMsg, "error", getSaveErrorMessage(error));
  } finally {
    window.clearTimeout(slowTimer);
    if (sameSession()) {
      isSaving = false;
      updateSaveButtonState();
    }
  }
}

/** Return a safe timestamp for sorting and rendering older or malformed data. */
function getNoteTime(value) {
  try {
    const ms = value?.toMillis?.();
    return typeof ms === "number" && Number.isFinite(ms) && !Number.isNaN(new Date(ms).getTime()) ? ms : null;
  } catch (_error) {
    return null;
  }
}

/** Build cards using text nodes only, including model-produced markup. */
function buildNoteCard(note) {
  const card = document.createElement("article");
  card.className = "note-card";
  const dateLine = document.createElement("p");
  dateLine.className = "note-card-date";
  const ms = getNoteTime(note.createdAt);
  if (ms === null) {
    dateLine.textContent = "Date unavailable";
  } else {
    const date = new Date(ms);
    const time = document.createElement("time");
    time.dateTime = date.toISOString();
    time.textContent = date.toLocaleString();
    dateLine.append(time);
  }
  card.append(dateLine);
  for (const [label, className, text] of [
    ["Question", "note-card-query", note.query],
    ["Answer", "note-card-response", note.response]
  ]) {
    const heading = document.createElement("h3");
    heading.className = "note-card-label";
    heading.textContent = label;
    const paragraph = document.createElement("p");
    paragraph.className = className;
    paragraph.textContent = text;
    card.append(heading, paragraph);
  }
  return card;
}

/** Replace the history without moving keyboard focus. */
function renderNotes(notes) {
  noteHistoryList.replaceChildren(...notes.map(buildNoteCard));
}

/** Read only the current user's notes, then sort by server timestamp locally. */
async function handleLoadNotes() {
  if (isLoadingNotes) return;
  if (!auth.currentUser) {
    setStatus(readStatusMsg, "error", "You are signed out. Sign in again to load notes.");
    return;
  }
  const loadSession = sessionVersion;
  const loadUid = auth.currentUser.uid;
  const sameSession = () => loadSession === sessionVersion && auth.currentUser?.uid === loadUid;
  isLoadingNotes = true;
  noteHistoryList.setAttribute("aria-busy", "true");
  loadNotesButton.setAttribute("aria-disabled", "true");
  setStatus(readStatusMsg, "loading", "Loading your notes...");
  try {
    const notesQuery = query(collection(db, NOTES_COLLECTION), where("createdBy", "==", loadUid));
    const snapshot = await getDocs(notesQuery);
    if (!sameSession()) return;
    const notes = snapshot.docs.map(doc => doc.data({ serverTimestamps: "estimate" }))
      .filter(data => data && typeof data.query === "string" && typeof data.response === "string");
    notes.sort((a, b) => {
      const aTime = getNoteTime(a.createdAt);
      const bTime = getNoteTime(b.createdAt);
      if (aTime === null) return bTime === null ? 0 : 1;
      if (bTime === null) return -1;
      return bTime - aTime;
    });
    if (!notes.length) {
      noteHistoryPlaceholder.textContent = "You have no saved notes yet.";
      noteHistoryList.replaceChildren(noteHistoryPlaceholder);
      setStatus(readStatusMsg, "empty", "You have no saved notes yet. Save an answer, then select Load.");
    } else {
      renderNotes(notes);
      setStatus(readStatusMsg, "success", `Loaded ${notes.length} ${notes.length === 1 ? "note" : "notes"}, newest first.`);
    }
  } catch (error) {
    if (!sameSession()) return;
    console.error(error.code || "unknown");
    setStatus(readStatusMsg, "error", getLoadErrorMessage(error));
  } finally {
    if (sameSession()) {
      isLoadingNotes = false;
      noteHistoryList.removeAttribute("aria-busy");
      loadNotesButton.setAttribute("aria-disabled", "false");
    }
  }
}

questionForm.addEventListener("submit", handleSubmit);
googleSignInButton.addEventListener("click", handleGoogleSignIn);
logoutButton.addEventListener("click", handleLogout);
saveNoteButton.addEventListener("click", handleSaveNote);
loadNotesButton.addEventListener("click", handleLoadNotes);
updateSaveButtonState();

// The observer owns startup, refresh, popup, and cross-tab session transitions.
showAuthState("loading");
const authCheckTimeout = window.setTimeout(() => {
  if (!authResolved) {
    authLoadingMessage.textContent = navigator.onLine
      ? "This is taking longer than expected. Check your connection and reload the page. If you opened the file directly, run it from http://localhost or http://127.0.0.1 instead."
      : "You appear to be offline. Reconnect and reload the page.";
  }
}, AUTH_CHECK_TIMEOUT_MS);

onAuthStateChanged(auth, (user) => {
  authResolved = true;
  window.clearTimeout(authCheckTimeout);
  if ((user?.uid ?? null) !== currentUid) {
    resetAppSession();
    currentUid = user?.uid ?? null;
  }
  if (user) {
    const name = user.displayName || user.email || "Signed-in user";
    userName.textContent = name;
    userName.title = name;
    showAuthState("signed-in");
  } else {
    resetAppSession();
    showAuthState("signed-out");
  }
}, (error) => {
  authResolved = true;
  window.clearTimeout(authCheckTimeout);
  resetAppSession();
  currentUid = null;
  showAuthState("signed-out");
  showAuthError(error);
});
