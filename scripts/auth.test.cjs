const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./app-test-helpers.cjs');

// Temporary check: remove after confirming the CI gate blocks this pull request.
test('CI gate verification: intentional failure', () => {
  assert.fail('Intentional failure to verify branch and deployment protection.');
});

test('startup waits for auth; signed-out and restored sessions expose exactly one screen', () => {
  const app = setup();
  const visible = () => ['auth-loading', 'login-overlay', 'app-shell'].filter(id => !app.elements.get('#' + id).hidden);
  assert.deepEqual(visible(), ['auth-loading']);
  app.emit(null);
  assert.deepEqual(visible(), ['login-overlay']);
  app.emit({ displayName: '<Name>', email: 'test@example.com' });
  assert.deepEqual(visible(), ['app-shell']);
  assert.equal(app.elements.get('#user-name').textContent, '<Name>');
  assert.equal(app.elements.get('#user-name').title, '<Name>');
  assert.equal(app.elements.get('#question-input').focused, true);
  assert.equal(app.timers.size, 0);
});

test('popup failure resets the button; duplicate clicks do not open another popup', async () => {
  const app = setup();
  app.emit(null);
  let reject;
  let calls = 0;
  app.sandbox.signInWithPopup = () => {
    calls++;
    return new Promise((_resolve, fail) => { reject = fail; });
  };
  const pending = app.run('handleGoogleSignIn()');
  assert.equal(app.elements.get('#google-sign-in-button').disabled, true);
  await app.run('handleGoogleSignIn()');
  assert.equal(calls, 1);
  reject({ code: 'auth/popup-blocked' });
  await pending;
  assert.match(app.elements.get('#login-error').textContent, /browser blocked/);
  assert.equal(app.elements.get('#google-sign-in-button').disabled, false);
  assert.equal(app.run('getAuthErrorMessage({ code: "auth/cancelled-popup-request" })'), '');
});

test('auth observer failure and offline timeout leave understandable states', () => {
  const app = setup();
  app.sandbox.navigator.onLine = false;
  for (const timeout of app.timers.values()) timeout();
  assert.match(app.elements.get('#auth-loading-message').textContent, /offline/);
  app.fail({ code: 'auth/network-request-failed' });
  assert.equal(app.elements.get('#login-overlay').hidden, false);
  assert.match(app.elements.get('#login-error').textContent, /Network problem/);
});

test('signed-out submissions are blocked; signed-in streaming keeps the token cap', async () => {
  const app = setup();
  let calls = 0;
  const originalFetch = app.sandbox.fetch;
  app.sandbox.fetch = async (url, options) => {
    calls++;
    assert.equal(JSON.parse(options.body).max_tokens, 1024);
    return originalFetch();
  };
  await app.run('handleSubmit({ preventDefault() {} })');
  assert.equal(calls, 0);
  app.emit({ displayName: 'Student' });
  app.elements.get('#question-input').value = 'Question';
  await app.run('handleSubmit({ preventDefault() {} })');
  assert.equal(calls, 1);
  assert.equal(app.elements.get('#response-output').textContent, 'OK');
  assert.equal(app.elements.get('#ask-ai-button').disabled, false);
});

test('logout aborts streaming and discards a late chunk without errors or stale content', async () => {
  const app = setup();
  app.emit({ displayName: 'Student' });
  let finishRead;
  let signal;
  app.sandbox.fetch = async (_url, options) => {
    signal = options.signal;
    return { ok: true, body: { getReader: () => ({ read: () => new Promise(resolve => { finishRead = resolve; }) }) } };
  };
  app.elements.get('#question-input').value = 'Private question';
  const pending = app.run('handleSubmit({ preventDefault() {} })');
  await new Promise(resolve => setImmediate(resolve));
  await app.run('handleLogout()');
  assert.equal(signal.aborted, true);
  app.emit({ displayName: 'Next student' });
  finishRead({ done: false, value: new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Private answer"}}]}\n\n') });
  await pending;
  assert.equal(app.elements.get('#question-input').value, '');
  assert.equal(app.elements.get('#response-output').textContent, '');
  assert.equal(app.elements.get('#response-error').hidden, true);
  assert.equal(app.run('lastAnswer'), '');
});

test('failed logout keeps the app visible and displays a retry message', async () => {
  const app = setup();
  app.emit({ displayName: 'Student' });
  app.sandbox.signOut = async () => { throw new Error('failed'); };
  await app.run('handleLogout()');
  assert.equal(app.elements.get('#app-shell').hidden, false);
  assert.match(app.elements.get('#response-error').textContent, /Could not log out/);
  assert.equal(app.elements.get('#auth-toggle-button').disabled, false);
});
