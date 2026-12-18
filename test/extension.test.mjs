import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = name => readFileSync(new URL('../extension/' + name, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const script = read(manifest.background.service_worker);
const desk = 'https://stream-desk.guisekit.com/';
const source = { windowId: 1, incognito: false };

function simulate(tabs = []) {
  let click;
  const added = [], focused = [], badges = [];
  const chrome = {
    runtime: { onInstalled: { addListener() {} } },
    contextMenus: { onClicked: { addListener(fn) { click = fn; } } },
    action: {
      onClicked: { addListener() {} },
      setBadgeText({ text }) { badges.push(text); },
      setTitle() {},
    },
    tabs: {
      query: ({ url }) => tabs.filter(t => t.url.startsWith(url.slice(0, -1))),
      create(options) {
        const tab = { ...source, ...options, id: tabs.length + 1 };
        tabs.push(tab);
        return tab;
      },
      get: id => tabs.find(t => t.id === id),
      update: id => focused.push(id),
    },
    scripting: {
      executeScript({ func, args }) { return [{ result: func(...args) }]; },
    },
  };
  const context = {
    chrome, URL, console, location: new URL(desk),
    document: { querySelector: () => ({}) },
    window: { addWindow: url => added.push(url) },
  };
  runInNewContext(script, context);
  return {
    added, tabs, focused, badges,
    send(info) {
      click({ menuItemId: 'add-to-stream-desk', ...info }, source);
      return runInNewContext('pending', context);
    },
  };
}

test('right-click adds the link, then the page, to one hosted desk', async () => {
  assert.deepEqual(manifest.host_permissions, [desk + '*']);
  const app = simulate();
  const pageUrl = 'https://example.com/';
  const linkUrl = 'https://www.twitch.tv/example';
  await Promise.all([app.send({ pageUrl, linkUrl }), app.send({ pageUrl })]);
  assert.deepEqual(app.tabs.map(t => t.url), [desk]);
  assert.deepEqual(app.added, [linkUrl, pageUrl]);
  assert.deepEqual(app.badges, ['', '']);
});

test('targets an existing desk and skips player frames, self links and non-web URLs', async () => {
  const app = simulate([
    { ...source, id: 1, url: desk + 'player.html' },
    { ...source, id: 2, url: desk + 'index.html?example' },
  ]);
  await app.send({ pageUrl: desk });
  await app.send({ linkUrl: 'mailto:test@example.com' });
  await app.send({ pageUrl: 'https://example.org/' });
  assert.deepEqual(app.focused, [2]);
  assert.deepEqual(app.added, ['https://example.org/']);
});
