const desk = 'https://stream-desk.guisekit.com/';
const menuId = 'add-to-stream-desk';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: menuId,
    title: 'Stream Desk に追加',
    contexts: ['page', 'link', 'video', 'selection', 'image'],
    documentUrlPatterns: ['http://*/*', 'https://*/*'],
  });
});

function isDesk(url) {
  if (!url) return false;
  const { origin, pathname } = new URL(url);
  return origin === new URL(desk).origin && (pathname === '/' || pathname === '/index.html');
}

// Runs in the desk's top frame. Use the same URL validation and player setup as the form.
function addToDesk(expectedOrigin, url) {
  if (location.origin !== expectedOrigin || !['/', '/index.html'].includes(location.pathname)
      || !document.querySelector('#addForm') || typeof window.addWindow !== 'function') return false;
  const error = document.querySelector('#error');
  try {
    window.addWindow(url);
    error.textContent = '';
  } catch (err) {
    window.setSidebar(true);
    error.textContent = err.message;
  }
  return true;
}

async function openDesk(source, url) {
  const tabs = await chrome.tabs.query({ url: desk + '*' });
  const matches = tabs.filter(tab => isDesk(tab.url) && tab.incognito === source.incognito);
  const tab = matches.find(t => t.windowId === source.windowId) ?? matches[0]
    ?? await chrome.tabs.create({ windowId: source.windowId, url: desk });
  await chrome.tabs.update(tab.id, { active: true });
  if (tab.windowId !== source.windowId) await chrome.windows.update(tab.windowId, { focused: true });
  if (!url) return;

  // A newly created tab may still be on its initial blank document.
  for (let attempt = 0; attempt < 40; attempt++) {
    const current = await chrome.tabs.get(tab.id);
    if (isDesk(current.url)) {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: addToDesk,
        args: [new URL(desk).origin, url],
      });
      if (injection?.result) return;
    }
    if (current.status === 'complete' && isDesk(current.url)) break;
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error('Stream Desk が読み込まれていません。');
}

function reportError(err) {
  console.warn(err.message);
  chrome.action.setBadgeText({ text: '!' });
  chrome.action.setTitle({ title: '追加できませんでした。Stream Desk を再読み込みして、もう一度お試しください。' });
}

let pending = Promise.resolve();
function enqueue(source, url) {
  pending = pending.then(async () => {
    await chrome.action.setBadgeText({ text: '' });
    await chrome.action.setTitle({ title: 'Stream Desk を開く' });
    await openDesk(source, url);
  }).catch(reportError);
}

chrome.action.onClicked.addListener(tab => enqueue(tab));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== menuId) return;
  const url = info.linkUrl || info.pageUrl;
  if (/^https?:\/\//i.test(url) && !isDesk(url)) enqueue(tab, url);
});
