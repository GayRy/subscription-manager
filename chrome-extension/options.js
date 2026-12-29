(function () {
  "use strict";
  var input = document.getElementById("clientId");
  var savedMsg = document.getElementById("savedMsg");
  var redirectEl = document.getElementById("redirectUri");

  var inExtension = typeof chrome !== "undefined" && chrome.storage && chrome.identity;
  redirectEl.textContent = inExtension
    ? chrome.identity.getRedirectURL()
    : "（要喺 Chrome plugin 入面開呢頁先睇到）";

  if (inExtension) {
    chrome.storage.local.get(["clientId"], function (data) {
      if (data.clientId) input.value = data.clientId;
    });
  }

  document.getElementById("saveBtn").addEventListener("click", function () {
    var value = input.value.trim();
    if (!value) {
      savedMsg.textContent = "入咗 Client ID 先";
      savedMsg.style.color = "var(--cancel)";
      return;
    }
    if (!inExtension) {
      savedMsg.textContent = "預覽模式，儲存唔到";
      return;
    }
    chrome.storage.local.set({ clientId: value }, function () {
      savedMsg.style.color = "";
      savedMsg.textContent = "✓ 儲存咗，返去 plugin 撳「連接 Gmail」";
    });
  });

  document.getElementById("copyRedirectBtn").addEventListener("click", function () {
    var text = redirectEl.textContent;
    function done() {
      savedMsg.style.color = "";
      savedMsg.textContent = "✓ 複製咗 Redirect URI";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    }
  });
})();
