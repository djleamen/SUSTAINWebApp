/**
 * Save Chat / Clear Chat through the settings modal.
 *
 * Uses react-dom directly (no extra test libraries) and plain stubs instead of
 * jest.fn, so it runs under both react-scripts (Jest) and Vitest.
 */

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let downloads;
let confirmAnswer;
const originals = {};

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);

  downloads = [];
  confirmAnswer = true;
  originals.confirm = window.confirm;
  originals.createObjectURL = URL.createObjectURL;
  originals.revokeObjectURL = URL.revokeObjectURL;
  originals.click = HTMLAnchorElement.prototype.click;
  originals.scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = () => {}; // not implemented in jsdom
  window.confirm = () => confirmAnswer;
  URL.createObjectURL = (blob) => {
    downloads.push({ blob });
    return 'blob:chat';
  };
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function click() {
    downloads[downloads.length - 1].filename = this.download;
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.confirm = originals.confirm;
  URL.createObjectURL = originals.createObjectURL;
  URL.revokeObjectURL = originals.revokeObjectURL;
  HTMLAnchorElement.prototype.click = originals.click;
  Element.prototype.scrollIntoView = originals.scrollIntoView;
});

const chatText = () => container.querySelector('.ChatArea').textContent;
const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(label));

const send = async (text) => {
  const input = container.querySelector('.InputArea input');
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setValue.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    container.querySelector('.InputArea').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
};

const openSettings = () => act(() => button('⚙️').click());

test('save and clear are disabled until there is a conversation', () => {
  act(() => root.render(<App />));
  openSettings();
  expect(button('Save Chat').disabled).toBe(true);
  expect(button('Clear Chat').disabled).toBe(true);
});

test('Save Chat downloads the transcript', async () => {
  act(() => root.render(<App />));
  await send('what is 2 plus 2'); // answered locally by MathOptimizer

  openSettings();
  act(() => button('Save Chat').click());

  expect(downloads).toHaveLength(1);
  expect(downloads[0].filename).toMatch(/^sustain-chat-\d{4}-\d{2}-\d{2}-\d{4}\.txt$/);
  expect(downloads[0].blob.type).toBe('text/plain;charset=utf-8');
  expect(downloads[0].blob.size).toBe(
    new Blob(['You: what is 2 plus 2\n\nSUSTAIN: Math detected! Result: 4\n(Token savings: 100%)']).size,
  );
  expect(chatText()).toContain(`Chat saved as ${downloads[0].filename}`);
  expect(container.querySelector('.SettingsModal')).toBeNull();
});

test('Clear Chat asks first, then empties the chat', async () => {
  act(() => root.render(<App />));
  await send('what is 2 plus 2');

  confirmAnswer = false;
  openSettings();
  act(() => button('Clear Chat').click());
  expect(chatText()).toContain('what is 2 plus 2');
  expect(container.querySelector('.SettingsModal')).not.toBeNull();

  confirmAnswer = true;
  act(() => button('Clear Chat').click());
  expect(chatText()).not.toContain('what is 2 plus 2');
  expect(chatText()).toContain('Chat history cleared.');
  expect(container.querySelector('.SettingsModal')).toBeNull();
});

test('a reply that arrives after Clear Chat is dropped', async () => {
  const pending = [];
  originals.fetch = globalThis.fetch;
  globalThis.fetch = () => new Promise((resolve, reject) => pending.push({ resolve, reject }));
  const reply = (text) => ({ ok: true, json: async () => ({ responseText: text, percentageSaved: 10 }) });
  try {
    act(() => root.render(<App />));
    await send('tell me about solar power');
    await send('and wind power');

    openSettings();
    act(() => button('Clear Chat').click());

    // Both requests were sent before the clear: one succeeds, one fails.
    await act(async () => {
      pending[0].resolve(reply('Solar power is great.'));
      pending[1].reject(new Error('network down'));
    });
    expect(chatText()).not.toContain('Solar power is great.');
    expect(chatText()).not.toContain('error');
    expect(chatText()).toContain('Chat history cleared.');

    // A message sent after the clear still gets its reply.
    await send('what about hydro');
    await act(async () => pending[2].resolve(reply('Hydro is steady.')));
    expect(chatText()).toContain('Hydro is steady.');
  } finally {
    globalThis.fetch = originals.fetch;
  }
});

test('a message over 1000 characters is not sent, but a long sum is still answered here', async () => {
  let calls = 0;
  originals.fetch = globalThis.fetch;
  globalThis.fetch = () => {
    calls += 1;
    return new Promise(() => {});
  };
  try {
    act(() => root.render(<App />));
    await send('a'.repeat(1001));
    expect(calls).toBe(0);
    expect(chatText()).toContain('That message is too long: SUSTAIN takes up to 1000 characters.');

    // 1207 characters, but a sum the browser works out itself
    const long = '1'.repeat(600);
    await send(`${long} minus ${long}`);
    expect(calls).toBe(0);
    expect(chatText()).toContain('Math detected! Result: 0');
  } finally {
    globalThis.fetch = originals.fetch;
  }
});

test("the stored logs don't keep the conversation", async () => {
  localStorage.clear();
  originals.fetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ responseText: 'the moon is made of cheese', percentageSaved: 10 }),
  });
  try {
    act(() => root.render(<App />));
    await send('tell me my secret plan');
    expect(chatText()).toContain('the moon is made of cheese');
    const stored = localStorage.getItem('appLogs');
    expect(stored).toContain('User sent a message (22 characters)');
    expect(stored).toContain('SUSTAIN responded (26 characters)');
    expect(stored).not.toContain('secret');
    expect(stored).not.toContain('cheese');
  } finally {
    globalThis.fetch = originals.fetch;
  }
});
