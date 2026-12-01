const pendingByTab = new Map();

function runForTab(tabId, task) {
  const pending = (pendingByTab.get(tabId) ?? Promise.resolve())
    .then(task)
    .catch((error) => console.warn("Зеркало для видео", error));
  pendingByTab.set(tabId, pending);
  void pending.then(() => {
    if (pendingByTab.get(tabId) === pending) pendingByTab.delete(tabId);
  });
}

function storageKey(tabId) {
  return `mirror:${tabId}`;
}

async function isEnabled(tabId) {
  const key = storageKey(tabId);
  const state = await chrome.storage.session.get(key);
  return state[key] === true;
}

function updateAction(tabId, enabled, available = true) {
  const title = available
    ? (enabled ? "Выключить зеркало для видео" : "Включить зеркало для видео")
    : "Откройте сайт с видео или обновите страницу";
  return Promise.all([
    chrome.action.setBadgeText({ tabId, text: available ? (enabled ? "ON" : "") : "—" }),
    chrome.action.setBadgeBackgroundColor({ tabId, color: available ? "#08786D" : "#596474" }),
    chrome.action.setTitle({ tabId, title }),
  ]);
}

async function toggle(tabId) {
  const available = await chrome.tabs
    .sendMessage(tabId, { type: "mirror:ready" }, { frameId: 0 })
    .catch(() => false);
  if (!available) {
    await updateAction(tabId, false, false);
    return;
  }

  const enabled = !(await isEnabled(tabId));
  const key = storageKey(tabId);
  if (enabled) {
    await chrome.storage.session.set({ [key]: true });
  } else {
    await chrome.storage.session.remove(key);
  }

  await Promise.all([
    updateAction(tabId, enabled),
    // If a frame navigates during delivery, its new document requests the stored state.
    chrome.tabs.sendMessage(tabId, { type: "mirror:set", enabled }).catch(() => {}),
  ]);
}

chrome.action.onClicked.addListener(({ id }) => {
  if (id !== undefined) runForTab(id, () => toggle(id));
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const tabId = sender.tab?.id;
  if (message.type !== "mirror:get" || tabId === undefined) return;

  void isEnabled(tabId).then(respond, () => respond(false));
  if (sender.frameId === 0) {
    // Clear the unavailable indicator when a supported document opens.
    runForTab(tabId, async () => updateAction(tabId, await isEnabled(tabId)));
  }
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  runForTab(tabId, () => chrome.storage.session.remove(storageKey(tabId)));
});
