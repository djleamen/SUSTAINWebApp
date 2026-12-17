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
