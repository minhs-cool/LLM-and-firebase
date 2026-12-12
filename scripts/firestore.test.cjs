const { test } = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('./app-test-helpers.cjs');

const submit = app => app.run('handleSubmit({ preventDefault() {} })');
async function answer(app, text = 'Original question') {
  app.elements.get('#question-input').value = text;
  await submit(app);
}
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const snapshot = notes => ({ docs: notes.map(note => ({ data: () => note })) });

test('save uses the original question and exact schema; repeated clicks write once', async () => {
  const app = setup();
  app.emit({ uid: 'a' });
  await answer(app);
  app.elements.get('#question-input').value = 'Edited question';
  const pending = deferred();
  const writes = [];
  app.sandbox.addDoc = (_ref, data) => { writes.push(data); return pending.promise; };
  const saving = app.run('handleSaveNote()');
  await app.run('handleSaveNote()');
  assert.equal(writes.length, 1);
  assert.deepEqual(Object.keys(writes[0]).sort(), ['createdAt', 'createdBy', 'query', 'response']);
  assert.equal(writes[0].query, 'Original question');
  assert.equal(writes[0].response, 'OK');
  assert.equal(writes[0].createdBy, 'a');
  assert.equal(writes[0].createdAt, 'server-timestamp');
  for (const timer of app.timers.values()) timer();
  assert.match(app.elements.get('#create-status-msg').textContent, /Still saving/);
  pending.resolve({});
  await saving;
  await app.run('handleSaveNote()');
  assert.equal(writes.length, 1);
  assert.match(app.elements.get('#create-status-msg').textContent, /already saved/);
  assert.equal(app.elements.get('#save-note-button').attributes['aria-disabled'], 'true');
});

test('incomplete, truncated, failed, and placeholder responses cannot be saved', async () => {
  for (const mode of ['no-done', 'length', 'error', 'placeholder']) {
    const app = setup();
    app.emit({ uid: 'a' });
    await answer(app);
    app.sandbox.fetch = async () => {
      if (mode === 'error') return new Response('{}', { status: 500 });
      const content = mode === 'placeholder' ? 'Thinking...' : 'Partial';
      const data = { choices: [{ delta: { content }, finish_reason: mode === 'length' ? 'length' : 'stop' }] };
      return new Response(`data: ${JSON.stringify(data)}\n\n${mode === 'no-done' ? '' : 'data: [DONE]\n\n'}`);
    };
    await answer(app, 'Second question');
    assert.equal(app.run('saveCandidate'), null, mode);
    let calls = 0;
    app.sandbox.addDoc = async () => { calls++; };
    await app.run('handleSaveNote()');
    assert.equal(calls, 0, mode);
  }
});

test('write errors permit retry; a new identical answer is separately saveable', async () => {
  const app = setup();
  app.emit({ uid: 'a' });
  await answer(app);
  app.sandbox.addDoc = async () => { throw { code: 'permission-denied' }; };
  await app.run('handleSaveNote()');
  assert.match(app.elements.get('#create-status-msg').textContent, /Firestore rejected/);
  assert.equal(app.elements.get('#save-note-button').attributes['aria-disabled'], 'false');
  let calls = 0;
  app.sandbox.addDoc = async () => { calls++; };
  await app.run('handleSaveNote()');
  await answer(app);
  await app.run('handleSaveNote()');
  assert.equal(calls, 2);
});

test('load filters by UID, orders dates, skips malformed notes, and renders markup as text', async () => {
  const app = setup();
  app.emit({ uid: 'a' });
  const marker = '<img src=x onerror=alert(1)>';
  app.sandbox.getDocs = async notesQuery => {
    assert.equal(notesQuery.filter.field, 'createdBy');
    assert.equal(notesQuery.filter.op, '==');
    assert.equal(notesQuery.filter.uid, 'a');
    assert.equal(notesQuery.collection.name, 'study-notes');
    return snapshot([
      { query: 'Old', response: 'old', createdAt: { toMillis: () => 1000 } },
      { query: 'Invalid date', response: 'text', createdAt: { toMillis: () => NaN } },
      { query: marker, response: '<script>alert(1)</script>', createdAt: { toMillis: () => 2000 } },
      { query: 42, response: 'bad' }
    ]);
  };
  await app.run('handleLoadNotes()');
  const cards = app.elements.get('#note-history-list').children;
  assert.equal(cards.length, 3);
  assert.equal(cards[0].children[2].textContent, marker);
  assert.equal(cards[0].children[4].textContent, '<script>alert(1)</script>');
  assert.equal(cards[2].children[0].textContent, 'Date unavailable');
  assert.match(app.elements.get('#read-status-msg').textContent, /Loaded 3 notes/);
  const oldCards = cards;
  app.sandbox.getDocs = async () => { throw { code: 'unavailable' }; };
  await app.run('handleLoadNotes()');
  assert.equal(app.elements.get('#note-history-list').children, oldCards);
  assert.match(app.elements.get('#read-status-msg').textContent, /Couldn't reach/);
});

test('duplicate loads are blocked and empty history is accessible', async () => {
  const app = setup();
  app.emit({ uid: 'a' });
  const pending = deferred();
  let calls = 0;
  app.sandbox.getDocs = () => { calls++; return pending.promise; };
  const loading = app.run('handleLoadNotes()');
  await app.run('handleLoadNotes()');
  assert.equal(calls, 1);
  assert.equal(app.elements.get('#note-history-list').attributes['aria-busy'], 'true');
  pending.resolve(snapshot([]));
  await loading;
  assert.match(app.elements.get('#read-status-msg').textContent, /no saved notes/);
  assert.equal(app.elements.get('#read-status-msg').attributes['data-state'], 'empty');
  assert.equal(app.elements.get('#note-history-list').attributes['aria-busy'], undefined);
});

test('account switch clears content and discards pending reads, saves, and slow-save status', async () => {
  const app = setup();
  app.emit({ uid: 'a' });
  await answer(app);
  const write = deferred(), read = deferred();
  app.sandbox.addDoc = () => write.promise;
  app.sandbox.getDocs = () => read.promise;
  const saving = app.run('handleSaveNote()');
  const loading = app.run('handleLoadNotes()');
  app.emit({ uid: 'b' });
  for (const timer of app.timers.values()) timer();
  assert.equal(app.elements.get('#create-status-msg').textContent, '');
  write.resolve({});
  read.resolve(snapshot([{ query: 'Private A question', response: 'Private A answer' }]));
  await Promise.all([saving, loading]);
  assert.equal(app.elements.get('#read-status-msg').textContent, '');
  assert.equal(app.elements.get('#create-status-msg').textContent, '');
  assert.equal(app.elements.get('#note-history-list').children.length, 1);
  assert.equal(app.elements.get('#note-history-placeholder').textContent, 'Saved questions and answers');
  assert.equal(app.run('saveCandidate'), null);
  assert.equal(app.run('isSaving || isLoadingNotes'), false);
});

test('oversized notes and signed-out operations are rejected locally', async () => {
  const app = setup();
  await app.run('handleSaveNote()');
  await app.run('handleLoadNotes()');
  assert.match(app.elements.get('#read-status-msg').textContent, /signed out/);
  app.emit({ uid: 'a' });
  await answer(app, 'q'.repeat(20001));
  let calls = 0;
  app.sandbox.addDoc = async () => { calls++; };
  await app.run('handleSaveNote()');
  assert.equal(calls, 0);
  assert.match(app.elements.get('#create-status-msg').textContent, /too long/);
});
