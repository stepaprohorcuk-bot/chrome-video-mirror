(() => {
  const rules = `
    video {
      scale: -1 1 !important;
    }

    video::-webkit-media-controls {
      scale: -1 1 !important;
    }
  `;
  const stylesheet = new CSSStyleSheet();
  let enabled = false;
  let revision = 0;
  let observedRoots = new WeakSet();

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      findShadowRoot(record.target);
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        findShadowRoot(node);
        findNestedShadowRoots(node);
      }
    }
  });

  function findShadowRoot(element) {
    if (!(element instanceof HTMLElement) || element instanceof HTMLMediaElement) return;
    const root = chrome.dom.openOrClosedShadowRoot(element);
    if (root) watchRoot(root);
  }

  function findNestedShadowRoots(root) {
    for (const element of root.querySelectorAll("*")) findShadowRoot(element);
  }

  function watchRoot(root) {
    if (observedRoots.has(root)) return;
    observedRoots.add(root);
    if (!root.adoptedStyleSheets.includes(stylesheet)) {
      root.adoptedStyleSheets.push(stylesheet);
    }
    observer.observe(root, { childList: true, subtree: true });
    findNestedShadowRoots(root);
  }

  function setEnabled(next) {
    if (enabled === next) return;
    enabled = next;
    stylesheet.replaceSync(enabled ? rules : "");
    if (enabled) {
      watchRoot(document);
    } else {
      observer.disconnect();
      observedRoots = new WeakSet();
    }
  }

  function sync() {
    const request = ++revision;
    void chrome.runtime.sendMessage({ type: "mirror:get" }).then((active) => {
      if (request === revision) setEnabled(active === true);
    }).catch(() => {});
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message.type === "mirror:set") {
      revision++;
      setEnabled(message.enabled === true);
      respond(true);
    } else if (message.type === "mirror:ready") {
      respond(true);
    }
  });

  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) sync();
  });
  sync();
})();
