const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'theme.js'), 'utf8');

function setup({ saved = null, dark = false, blocked = false } = {}) {
  let ready, onSystemChange;
  const storage = new Map(saved ? [['study-app-theme', saved]] : []);
  const buttons = Array.from({ length: 2 }, () => ({
    attributes: {}, icon: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelector() { return this.icon; },
    addEventListener(_event, handler) { this.click = handler; }
  }));
  const document = {
    documentElement: { dataset: {} },
    querySelectorAll: () => ready ? buttons : [],
    addEventListener(_event, handler) { ready = handler; }
  };
  const media = {
    matches: dark,
    addEventListener(_event, handler) { onSystemChange = handler; }
  };
  vm.runInNewContext(source, { document, window: {
    matchMedia: () => media,
    localStorage: {
      getItem(key) { if (blocked) throw Error('blocked'); return storage.get(key); },
      setItem(key, value) { if (blocked) throw Error('blocked'); storage.set(key, value); }
    }
  }});
  return { document, buttons, storage, ready: () => ready(),
    systemChange(dark) { media.matches = dark; onSystemChange(); } };
}

test('uses device preference before DOM ready and updates both accessible controls', () => {
  const app = setup({ dark: true });
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
  app.ready();
  for (const button of app.buttons) {
    assert.equal(button.attributes['aria-pressed'], 'true');
    assert.equal(button.attributes['aria-label'], 'Switch to light mode');
    assert.equal(button.icon.textContent, '☀');
  }
});

test('either control switches both screens, persists selection, and restores it on reload', () => {
  const app = setup();
  app.ready();
  app.buttons[0].click();
  assert.equal(app.storage.get('study-app-theme'), 'dark');
  assert.equal(setup({ saved: app.storage.get('study-app-theme') }).document.documentElement.dataset.theme, 'dark');
  app.buttons[1].click();
  assert.equal(app.storage.get('study-app-theme'), 'light');
  for (const button of app.buttons) {
    assert.equal(button.attributes['aria-pressed'], 'false');
    assert.equal(button.title, 'Switch to dark mode');
    assert.equal(button.icon.textContent, '☾');
  }
});

test('device changes apply until the user chooses a theme', () => {
  const app = setup();
  app.ready();
  app.systemChange(true);
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
  app.buttons[0].click();
  app.systemChange(true);
  assert.equal(app.document.documentElement.dataset.theme, 'light');
});

test('stored preference overrides the device; invalid storage values are ignored', () => {
  const saved = setup({ saved: 'light', dark: true });
  saved.systemChange(true);
  assert.equal(saved.document.documentElement.dataset.theme, 'light');
  assert.equal(setup({ saved: 'invalid', dark: true }).document.documentElement.dataset.theme, 'dark');
});

test('blocked local storage does not prevent toggling or retaining the current choice', () => {
  const app = setup({ blocked: true });
  app.ready();
  app.buttons[0].click();
  app.systemChange(false);
  assert.equal(app.document.documentElement.dataset.theme, 'dark');
});
