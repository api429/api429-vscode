'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('../extension');
const manifest = require('../package.json');

function setup() {
  const key = 'dummy-local-fixture';
  const parts = new Map([['api429.key', key]]);
  const state = new Map();
  const actions = {};
  const selection = { isEmpty: false };
  const env = {
    key, parts, state, actions, requests: [], output: [], notices: [], errors: [],
    code: 'const example = 4;', boxes: ['demo-model'], choice: 0,
    confirm: true, status: 200, answer: 'Sample reply',
    token: { onCancellationRequested(fn) {
      this.cancel = () => { this.isCancellationRequested = true; fn(); };
      return { dispose() {} };
    } }
  };
  const ctx = {
    subscriptions: [],
    secrets: { get: k => parts.get(k), delete: k => parts.delete(k), store: (k, v) => parts.set(k, v) },
    globalState: { get: (k, initial) => state.get(k) ?? initial, update: (k, v) => state.set(k, v) }
  };
  const vscode = {
    ProgressLocation: { Notification: 15 }, ViewColumn: { Beside: -2 },
    env: { language: 'en' },
    commands: { registerCommand: (name, action) => { actions[name] = action; return {}; } },
    window: {
      activeTextEditor: { selections: [selection], selection,
        document: { getText: range => range === selection ? env.code : 'NEVER SHARE FILE' } },
      showInputBox: opts => { env.input = opts; return env.boxes.shift(); },
      showQuickPick: options => options[env.choice],
      showInformationMessage: (message, opts, button) => {
        env.notices.push(message);
        if (opts?.modal) {
          env.detail = opts.detail;
          if (env.changed) env.code = 'changed';
          if (env.confirm) return button;
        }
      },
      showErrorMessage: msg => env.errors.push(msg),
      withProgress: (_, job) => job({}, env.token),
      showTextDocument: (doc, opts) => env.output.push({ doc, opts })
    },
    workspace: { isTrusted: true, openTextDocument: data => data }
  };
  register(vscode, ctx, async (url, opts) => {
    env.requests.push({ url, opts });
    if (env.abort) env.token.cancel();
    if (env.fail) throw new Error(key);
    return { ok: env.status === 200, status: env.status,
             json: async () => ({ choices: [{ message: { content: env.answer } }] }) };
  });
  return Object.assign(env, { vscode, ask: actions['api429.askSelection'] });
}

test('all declared commands register without requests', () => {
  const f = setup();
  assert.deepEqual(Object.keys(f.actions), manifest.contributes.commands.map(c => c.command));
  assert.equal(f.requests.length, 0);
});

test('save masked key in SecretStorage only, then forget it', async () => {
  const f = setup();
  f.boxes = [' new-placeholder '];
  await f.actions['api429.setKey']();
  assert.equal(f.input.password, true);
  assert.equal(f.parts.get('api429.key'), 'new-placeholder');
  assert.equal(f.state.size, 0);
  await f.actions['api429.clearKey']();
  assert.equal(f.parts.size, 0);
  await f.ask();
  assert.equal(f.requests.length, 0);
});

for (const [label, patch] of Object.entries({
  untrusted: f => { f.vscode.workspace.isTrusted = false; },
  blank: f => { f.code = ' '; },
  large: f => { f.code = 'a'.repeat(16001); },
  multiple: f => { f.vscode.window.activeTextEditor.selections.push({}); },
  changed: f => { f.changed = true; },
  cancelled: f => { f.confirm = false; },
  invalidModel: f => { f.boxes = ['a\nb']; },
  noModel: f => { f.boxes = []; },
  noTask: f => { f.choice = -1; },
  noEditor: f => { f.vscode.window.activeTextEditor = undefined; }
})) {
  test('no request if ' + label, async () => {
    const f = setup();
    patch(f);
    await f.ask();
    assert.equal(f.requests.length, 0);
    assert.equal(f.output.length, 0);
    assert.equal(f.state.size, 0);
  });
}

test('sends only selected code with prompt and approved model, opens separate plaintext', async () => {
  const f = setup();
  await f.ask();
  assert.ok(f.detail.includes(f.code));
  assert.equal(f.requests.length, 1);
  const [{ url, opts }] = f.requests;
  assert.equal(url, 'https://gateway.api429.com/v1/chat/completions');
  assert.equal(opts.redirect, 'error');
  assert.equal(opts.headers.Authorization, 'Bearer ' + f.key);
  assert.ok(!opts.body.includes(f.key));
  const body = JSON.parse(opts.body);
  assert.equal(body.model, 'demo-model');
  assert.equal(body.messages.length, 2);
  assert.equal(body.messages[1].content, f.code);
  assert.deepEqual([...f.state.values()], ['demo-model']);
  assert.deepEqual(f.output, [{ doc: { language: 'plaintext', content: f.answer },
                                opts: { viewColumn: -2, preview: false } }]);
});

test('Russian custom instruction and model ID', async () => {
  const f = setup();
  f.vscode.env.language = 'ru';
  f.choice = 3;
  f.boxes = ['Что здесь происходит?', 'provider/model-v2'];
  await f.ask();
  const body = JSON.parse(f.requests[0].opts.body);
  assert.match(body.messages[0].content, /^Что здесь/);
  assert.equal(body.model, 'provider/model-v2');
});

for (const status of [401, 429, 500]) {
  test('safe HTTP ' + status + ', no retry', async () => {
    const f = setup();
    f.status = status;
    await f.ask();
    assert.deepEqual(f.errors, ['API429 HTTP ' + status]);
    assert.equal(f.requests.length, 1);
    assert.equal(f.output.length, 0);
  });
}

test('transport error never printed', async () => {
  const f = setup();
  f.fail = true;
  await f.ask();
  assert.equal(f.errors.length, 1);
  assert.ok(!f.errors[0].includes(f.key));
});

test('cancel a running request', async () => {
  const f = setup();
  f.abort = true;
  await f.ask();
  assert.ok(f.requests[0].opts.signal.aborted);
  assert.equal(f.output.length, 0);
});

test('empty answer cannot create document', async () => {
  const f = setup();
  f.answer = '';
  await f.ask();
  assert.equal(f.output.length, 0);
  assert.equal(f.errors.length, 1);
});
