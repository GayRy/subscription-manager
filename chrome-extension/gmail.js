// Gmail API + unsubscribe engine.
// Auth: chrome.identity.launchWebAuthFlow with Gary's own OAuth Client ID
// (set once in the options page). No server, token stays in this browser.
//
// Scopes:
//   gmail.readonly — find senders + read List-Unsubscribe headers
//   gmail.send     — mailto: unsubscribe fallback (send the unsubscribe email)
// (gmail.modify is deliberately NOT requested: nothing here modifies mail.)
(function (root) {
  "use strict";
  var Lib = root.UnsubLib;
  var SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.send"
  ].join(" ");
  var API = "https://gmail.googleapis.com/gmail/v1/users/me";

  function storageGet(area, keys) {
    return new Promise(function (resolve) {
      chrome.storage[area].get(keys, function (data) { resolve(data || {}); });
    });
  }
  function storageSet(area, obj) {
    return new Promise(function (resolve) {
      chrome.storage[area].set(obj, function () { resolve(); });
    });
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function getClientId() {
    return storageGet("local", ["clientId"]).then(function (d) {
      return (d.clientId || "").trim();
    });
  }

  // Returns a valid access token. interactive=false only reuses the cache.
  function getToken(interactive) {
    return storageGet("session", ["accessToken", "tokenExpiry"]).then(function (d) {
      if (d.accessToken && d.tokenExpiry && Date.now() < d.tokenExpiry - 60000) {
        return d.accessToken;
      }
      if (!interactive) return null;
      return getClientId().then(function (clientId) {
        if (!clientId) {
          var e = new Error("未設定 Google Client ID，請先去設定頁跟步驟做一次。");
          e.code = "NO_CLIENT_ID";
          throw e;
        }
        var url = "https://accounts.google.com/o/oauth2/v2/auth"
          + "?client_id=" + encodeURIComponent(clientId)
          + "&response_type=token"
          + "&redirect_uri=" + encodeURIComponent(chrome.identity.getRedirectURL())
          + "&scope=" + encodeURIComponent(SCOPES)
          + "&prompt=select_account";
        return new Promise(function (resolve, reject) {
          chrome.identity.launchWebAuthFlow(
            { url: url, interactive: true },
            function (redirectUrl) {
              if (chrome.runtime.lastError || !redirectUrl) {
                reject(new Error("Google 登入未完成：" +
                  (chrome.runtime.lastError ? chrome.runtime.lastError.message : "已取消")));
                return;
              }
              var hash = redirectUrl.split("#")[1] || "";
              var params = new URLSearchParams(hash);
              var token = params.get("access_token");
              var expiresIn = parseInt(params.get("expires_in") || "3600", 10);
              if (!token) {
                reject(new Error("Google 冇俾 access token（" +
                  (params.get("error") || "未知錯誤") + "）"));
                return;
              }
              storageSet("session", {
                accessToken: token,
                tokenExpiry: Date.now() + expiresIn * 1000
              }).then(function () { resolve(token); });
            }
          );
        });
      });
    });
  }

  function clearToken() {
    return new Promise(function (resolve) {
      chrome.storage.session.remove(["accessToken", "tokenExpiry"], resolve);
    });
  }

  function apiFetch(path, options, retried) {
    options = options || {};
    return getToken(true).then(function (token) {
      var init = {
        method: options.method || "GET",
        headers: { Authorization: "Bearer " + token }
      };
      if (options.body) {
        init.headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(options.body);
      }
      return fetch(API + path, init).then(function (res) {
        if (res.status === 401 && !retried) {
          return clearToken().then(function () { return apiFetch(path, options, true); });
        }
        if (!res.ok) {
          return res.text().then(function (text) {
            throw new Error("Gmail API 錯誤 " + res.status + "：" + text.slice(0, 200));
          });
        }
        return res.json();
      });
    });
  }

  function getProfileEmail() {
    return apiFetch("/profile").then(function (p) { return p.emailAddress; });
  }

  function listMessages(query, maxResults, pageToken) {
    var path = "/messages?maxResults=" + (maxResults || 10)
      + "&q=" + encodeURIComponent(query)
      + (pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : "");
    return apiFetch(path);
  }

  var META_HEADERS = ["From", "List-Unsubscribe", "List-Unsubscribe-Post", "Subject"];
  function getMessageMeta(id) {
    var path = "/messages/" + encodeURIComponent(id) + "?format=metadata"
      + META_HEADERS.map(function (h) {
          return "&metadataHeaders=" + encodeURIComponent(h);
        }).join("");
    return apiFetch(path).then(function (msg) {
      var headers = {};
      ((msg.payload && msg.payload.headers) || []).forEach(function (h) {
        headers[h.name.toLowerCase()] = h.value;
      });
      return headers;
    });
  }

  // Find the unsubscribe info for one sender by reading its recent mail.
  // Returns { found, matched, urls, oneClick, from } — matched=false means
  // we couldn't verify any message really came from this sender.
  function findUnsubscribeInfo(sender) {
    var queries = sender.email
      ? ["from:" + sender.email]
      : ['from:"' + sender.name + '"', '"' + sender.name + '"'];
    var matchedAny = false;

    function tryQuery(index) {
      if (index >= queries.length) {
        return Promise.resolve({ found: false, matched: matchedAny });
      }
      return listMessages(queries[index], 10).then(function (res) {
        var ids = (res.messages || []).map(function (m) { return m.id; });
        if (!ids.length) return tryQuery(index + 1);
        var chain = Promise.resolve(null);
        ids.forEach(function (id) {
          chain = chain.then(function (hit) {
            if (hit) return hit;
            return getMessageMeta(id).then(function (headers) {
              if (!Lib.senderMatches(headers.from, sender)) return null;
              matchedAny = true;
              var urls = Lib.parseListUnsubscribe(headers["list-unsubscribe"]);
              if (urls.https.length || urls.http.length || urls.mailto.length) {
                return {
                  found: true,
                  matched: true,
                  urls: urls,
                  oneClick: Lib.isOneClickPost(headers["list-unsubscribe-post"]),
                  from: headers.from
                };
              }
              return null;
            });
          });
        });
        return chain.then(function (hit) {
          return hit || tryQuery(index + 1);
        });
      });
    }
    return tryQuery(0);
  }

  // RFC 8058 one-click: POST List-Unsubscribe=One-Click to the https URL.
  function postOneClick(url) {
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
      redirect: "follow"
    }).then(function (res) {
      if (!res.ok) throw new Error("取消端點回覆 " + res.status);
      return true;
    });
  }

  function waitForTabComplete(tabId, timeoutMs) {
    return new Promise(function (resolve) {
      var done = false;
      function finish() {
        if (done) return;
        done = true;
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
      function listener(id, info) {
        if (id === tabId && info.status === "complete") finish();
      }
      chrome.tabs.onUpdated.addListener(listener);
      chrome.tabs.get(tabId, function (tab) {
        if (chrome.runtime.lastError || !tab) { finish(); return; }
        if (tab.status === "complete") finish();
      });
      setTimeout(finish, timeoutMs || 15000);
    });
  }

  // Injected into the unsubscribe page: click an obvious confirm button.
  // Conservative — only buttons/links whose text clearly means confirm
  // unsubscribe, never login/payment-looking controls.
  function clickConfirmInPage() {
    var yes = /unsubscribe|confirm|yes,?\s*(please|unsubscribe)?|remove me|opt[\s-]?out|取消訂閱|確認取消|確定|是的/i;
    var no = /log\s?in|sign\s?in|password|pay|subscribe(?!d)|keep|stay|登入|保留|繼續訂閱/i;
    var els = Array.prototype.slice.call(
      document.querySelectorAll("button, input[type=submit], input[type=button], a")
    );
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var text = (el.innerText || el.value || "").trim();
      if (!text || text.length > 60) continue;
      if (yes.test(text) && !no.test(text)) {
        el.click();
        return text;
      }
    }
    return null;
  }

  function openUnsubscribePage(url) {
    return new Promise(function (resolve, reject) {
      chrome.tabs.create({ url: url, active: false }, function (tab) {
        if (chrome.runtime.lastError || !tab) {
          reject(new Error("開唔到取消頁面"));
          return;
        }
        resolve(tab);
      });
    }).then(function (tab) {
      return waitForTabComplete(tab.id, 15000)
        .then(function () { return sleep(1200); })
        .then(function () {
          return new Promise(function (resolve) {
            chrome.scripting.executeScript(
              { target: { tabId: tab.id }, func: clickConfirmInPage },
              function (results) {
                if (chrome.runtime.lastError) { resolve(null); return; }
                resolve(results && results[0] ? results[0].result : null);
              }
            );
          });
        })
        .then(function (clickedText) {
          if (clickedText) {
            return sleep(1800).then(function () {
              chrome.tabs.remove(tab.id, function () { void chrome.runtime.lastError; });
              return { method: "page", detail: "已開啟取消頁並撳咗「" + clickedText + "」確認" };
            });
          }
          // Page needs a human: bring it to the front instead of hiding it.
          chrome.tabs.update(tab.id, { active: true }, function () {
            void chrome.runtime.lastError;
          });
          if (tab.windowId != null) {
            chrome.windows.update(tab.windowId, { focused: true }, function () {
              void chrome.runtime.lastError;
            });
          }
          return { method: "needs-confirm", detail: "取消頁已開啟，請喺頁面撳確認" };
        });
    });
  }

  function sendUnsubscribeMail(mailtoUrl) {
    var mail = Lib.parseMailto(mailtoUrl);
    if (!mail.to) throw new Error("mailto 地址唔完整");
    return apiFetch("/messages/send", {
      method: "POST",
      body: { raw: Lib.buildRawEmail(mail.to, mail.subject, mail.body) }
    }).then(function () {
      return { method: "mailto", detail: "已用你 Gmail 寄取消電郵去 " + mail.to };
    });
  }

  // Full one-click flow for one sender.
  // Resolves { status, detail } where status is one of:
  //   sent | needs-confirm | unsupported | notfound
  // "sent" means the endpoint/page/mail accepted the request — only the
  // sender can truly confirm, so we never claim more than that.
  function unsubscribeSender(sender) {
    return findUnsubscribeInfo(sender).then(function (info) {
      if (!info.found) {
        return info.matched
          ? { status: "unsupported", detail: "佢啲 email 冇 List-Unsubscribe 取消連結" }
          : { status: "notfound", detail: "喺 Gmail 搵唔到呢個寄件者嘅 email" };
      }
      var httpsUrl = info.urls.https[0];
      var httpUrl = info.urls.http[0];
      var mailtoUrl = info.urls.mailto[0];

      if (httpsUrl && info.oneClick) {
        return postOneClick(httpsUrl).then(
          function () {
            return { status: "sent", detail: "已送出一鍵取消（RFC 8058），等寄件者處理" };
          },
          function () {
            // Endpoint refused the POST — fall through to opening the page.
            return openUnsubscribePage(httpsUrl).then(pageResult);
          }
        );
      }
      if (httpsUrl || httpUrl) {
        return openUnsubscribePage(httpsUrl || httpUrl).then(pageResult);
      }
      if (mailtoUrl) {
        return sendUnsubscribeMail(mailtoUrl).then(function (r) {
          return { status: "sent", detail: r.detail };
        });
      }
      return { status: "unsupported", detail: "取消連結格式唔支援" };
    });
    function pageResult(r) {
      return r.method === "needs-confirm"
        ? { status: "needs-confirm", detail: r.detail }
        : { status: "sent", detail: r.detail };
    }
  }

  // Rescan Gmail: recent mail carrying unsubscribe headers, grouped by
  // sender address. onProgress(scanned, total) is optional.
  function rescanSenders(onProgress) {
    var query = "newer_than:180d unsubscribe";
    var ids = [];
    function collect(pageToken) {
      return listMessages(query, 100, pageToken).then(function (res) {
        (res.messages || []).forEach(function (m) { ids.push(m.id); });
        if (res.nextPageToken && ids.length < 300) return collect(res.nextPageToken);
        return ids;
      });
    }
    return collect(null).then(function (allIds) {
      var byEmail = {};
      var index = 0;
      var scanned = 0;
      function worker() {
        if (index >= allIds.length) return Promise.resolve();
        var id = allIds[index++];
        return getMessageMeta(id).then(function (headers) {
          scanned++;
          if (onProgress) onProgress(scanned, allIds.length);
          var urls = Lib.parseListUnsubscribe(headers["list-unsubscribe"]);
          if (urls.https.length || urls.http.length || urls.mailto.length) {
            var from = Lib.parseFrom(headers.from);
            if (from.email) {
              if (!byEmail[from.email]) {
                byEmail[from.email] = { name: from.name, email: from.email, count: 0 };
              }
              byEmail[from.email].count++;
            }
          }
        }).catch(function () {
          scanned++;
          if (onProgress) onProgress(scanned, allIds.length);
        }).then(worker);
      }
      var workers = [];
      for (var i = 0; i < 5; i++) workers.push(worker());
      return Promise.all(workers).then(function () {
        return Object.keys(byEmail).map(function (k) { return byEmail[k]; })
          .sort(function (a, b) { return b.count - a.count; });
      });
    });
  }

  root.GmailUnsub = {
    getClientId: getClientId,
    getToken: getToken,
    clearToken: clearToken,
    getProfileEmail: getProfileEmail,
    unsubscribeSender: unsubscribeSender,
    rescanSenders: rescanSenders,
    sleep: sleep
  };
})(window);
