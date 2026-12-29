// On first install, open the options page so the one-time Google
// Client ID setup is the first thing Gary sees.
chrome.runtime.onInstalled.addListener(function (details) {
  if (details.reason !== "install") return;
  chrome.storage.local.get(["clientId"], function (data) {
    if (!data.clientId) chrome.runtime.openOptionsPage();
  });
});
