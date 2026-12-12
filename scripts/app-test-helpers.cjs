const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'script.js'), 'utf8')
  .replace(/^import\s*\{[\s\S]*?\}\s*from\s*"[^"]+";\s*/gm, '');

function setup() {
  const elements = new Map();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  function element() {
    return { children: [], attributes: {}, textContent: '', hidden: false, disabled: false,
      setAttribute(k, v) { this.attributes[k] = v; },
      removeAttribute(k) { delete this.attributes[k]; },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; this.textContent = ''; }
    };
  }
  for (const match of html.matchAll(/id="([^"]+)"/g)) {
    elements.set('#' + match[1], {
      hidden: false, disabled: false, value: '', textContent: '', title: '', attributes: {},
      focus() { this.focused = true; },
      setAttribute(k, v) { this.attributes[k] = v; },
      removeAttribute(k) { delete this.attributes[k]; },
      replaceChildren(...children) { this.children = children; this.textContent = ''; },
      contains() { return false; }, append() {}, addEventListener() {}
    });
  }
  const auth = { currentUser: null };
  const timers = new Map();
  let observer, observerError, popupCalls = 0;
  const sandbox = {
    document: { querySelector: id => elements.get(id), createElement: () => element() },
    window: { APP_CONFIG: { OPENROUTER_API_KEY: 'test-key' }, location: { origin: 'http://localhost' },
      setTimeout(fn) { const id = {}; timers.set(id, fn); return id; },
      clearTimeout(id) { timers.delete(id); } },
    navigator: { onLine: true }, AbortController, TextDecoder,
    console: { error() {} }, initializeApp: () => ({}), getAuth: () => auth,
    getFirestore: () => ({}),
    collection: (_db, name) => ({ name }),
    serverTimestamp: () => 'server-timestamp',
    addDoc: async () => ({ id: 'note-id' }),
    where: (field, op, uid) => ({ field, op, uid }),
    query: (collection, filter) => ({ collection, filter }),
    getDocs: async () => ({ docs: [] }),
    GoogleAuthProvider: class {},
    onAuthStateChanged(_auth, success, error) { observer = success; observerError = error; },
    signInWithPopup: async () => { popupCalls++; },
    signOut: async () => { auth.currentUser = null; observer(null); },
    fetch: async () => new Response('data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n')
  };
  const context = vm.createContext(sandbox);
  vm.runInContext(source, context);
  return { elements, auth, timers, sandbox, context,
    run: code => vm.runInContext(code, context),
    emit(user) { auth.currentUser = user ? { uid: 'user-a', ...user } : null; observer(auth.currentUser); },
    fail: error => observerError(error), popupCalls: () => popupCalls };
}


module.exports = { setup };
