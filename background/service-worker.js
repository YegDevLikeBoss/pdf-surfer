const PDF_RE = /^file:\/\/.*\.pdf(\?.*)?(#.*)?$/i;

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0) return;
  if (!PDF_RE.test(details.url)) return;

  const url = chrome.runtime.getURL("viewer/viewer.html") + "?file=" + encodeURIComponent(details.url);
  chrome.tabs.update(details.tabId, { url });
});
