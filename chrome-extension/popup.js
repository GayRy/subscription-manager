(function () {
  "use strict";
  var inExtension = typeof chrome !== "undefined" && chrome.storage && chrome.identity;
  var CAT_COLORS = {
    "廣告": "#7a5c2e", "購物": "#b3541e", "學習": "#1d6fb8",
    "遊戲": "#6d4fc2", "求職": "#0e7c6b", "銀行": "#33526b", "其他": "#5d6d7a"
  };
  var STATUS = {
    todo:        { label: "未處理",       cls: "" },
    working:     { label: "處理中…",      cls: "working" },
    sent:        { label: "已送出",       cls: "sent" },
    confirm:     { label: "要喺頁面確認", cls: "confirm" },
    unsupported: { label: "不支援一鍵取消", cls: "unsupported" },
    notfound:    { label: "搵唔到寄件者", cls: "notfound" },
    failed:      { label: "失敗，可再試", cls: "failed" }
  };

  var senders = [];        // merged seed + rescanned
  var itemState = {};      // id -> {keep, status, detail, selected}
  var busy = false;
  var connectedEmail = null;

  var listEl = document.getElementById("list");
  var connEl = document.getElementById("connStatus");
  var progressEl = document.getElementById("progressLine");

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function effCount(s) { return s.count == null ? 1 : s.count; }

  var toastTimer = null;
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3200);
  }

  function stateOf(id) {
    if (!itemState[id]) {
      itemState[id] = { keep: false, status: "todo", detail: "", selected: true };
    }
    return itemState[id];
  }

  function saveState() {
    if (!inExtension) return;
    var extra = senders.filter(function (s) { return s.fromRescan; });
    var overrides = {};
    senders.forEach(function (s) {
      if (!s.fromRescan && (s.email || s.countNote)) {
        overrides[s.id] = { email: s.email || null, count: s.count, countNote: s.countNote || null };
      }
    });
    chrome.storage.local.set({
      stateV1: { items: itemState, extra: extra, overrides: overrides }
    });
  }

  function loadState(done) {
    senders = window.SEED_SENDERS.map(function (s) {
      return { id: s.id, name: s.name, count: s.count, cat: s.cat, email: null, countNote: null };
    });
    if (!inExtension) { done(); return; }
    chrome.storage.local.get(["stateV1"], function (data) {
      var saved = data.stateV1 || {};
      itemState = saved.items || {};
      (saved.extra || []).forEach(function (s) { senders.push(s); });
      var overrides = saved.overrides || {};
      senders.forEach(function (s) {
        var o = overrides[s.id];
        if (o) { s.email = o.email; s.count = o.count; s.countNote = o.countNote; }
      });
      done();
    });
  }

  function sortedSenders() {
    return senders.slice().sort(function (a, b) {
      return effCount(b) - effCount(a) || a.name.localeCompare(b.name, "en");
    });
  }

  function render() {
    var sent = 0, keep = 0, todo = 0;
    senders.forEach(function (s) {
      var st = stateOf(s.id);
      if (st.keep) keep++;
      else if (st.status === "sent") sent++;
      else if (st.status === "todo" || st.status === "working") todo++;
    });
    progressEl.innerHTML = "共 <b>" + senders.length + "</b> 個寄件者 · 已送出取消 <b>" +
      sent + "</b> · 保留 <b>" + keep + "</b> · 未處理 <b>" + todo + "</b>";

    listEl.innerHTML = sortedSenders().map(function (s) {
      var st = stateOf(s.id);
      var status = STATUS[st.status] || STATUS.todo;
      var color = CAT_COLORS[s.cat] || CAT_COLORS["其他"];
      var countTxt = s.count == null ? "≥1 封" : "<b>" + s.count + " 封</b>";
      var countNote = s.countNote || "2026 年 9 月起";
      var pill = st.keep
        ? '<span class="pill sent">保留中</span>'
        : '<span class="pill ' + status.cls + '">' + status.label + "</span>";
      var btnLabel = st.status === "working" ? "處理中…"
        : st.status === "sent" ? "已送出 ✓"
        : "一鍵取消";
      return '<div class="row' + (st.keep ? " is-keep" : "") +
          (st.status === "sent" && !st.keep ? " is-sent" : "") + '" data-id="' + esc(s.id) + '">'
        + '<input type="checkbox" class="sel" data-act="select" aria-label="揀選 ' + esc(s.name) + '"'
        +   (st.selected && !st.keep ? " checked" : "") + (st.keep || busy ? " disabled" : "") + ">"
        + '<div class="avatar" style="background:' + color + '" aria-hidden="true">'
        +   esc(s.name.trim().charAt(0).toUpperCase() || "?") + "</div>"
        + '<div class="who">'
        +   '<div class="name">' + esc(s.name) + "</div>"
        +   '<div class="meta">' + countNote + " " + countTxt
        +     (s.email ? " · " + esc(s.email) : "") + " · " + esc(s.cat) + "</div>"
        +   pill
        +   (st.detail && !st.keep ? '<div class="detail">' + esc(st.detail) + "</div>" : "")
        + "</div>"
        + '<div class="side">'
        +   '<button type="button" class="unsub' + (st.status === "sent" ? " done" : "") + '" data-act="unsub"'
        +     (st.keep || busy || st.status === "working" ? " disabled" : "") + ">" + btnLabel + "</button>"
        +   '<label class="keepwrap">保留'
        +     '<span class="switch"><input type="checkbox" data-act="keep" aria-label="保留 ' + esc(s.name) + '"'
        +       (st.keep ? " checked" : "") + (busy ? " disabled" : "") + '><span class="track"></span></span>'
        +   "</label>"
        + "</div></div>";
    }).join("");

    var batchCount = senders.filter(function (s) {
      var st = stateOf(s.id);
      return st.selected && !st.keep && (st.status === "todo" || st.status === "failed");
    }).length;
    var batchBtn = document.getElementById("batchBtn");
    batchBtn.disabled = busy || batchCount === 0;
    batchBtn.textContent = batchCount ? "全部取消已選（" + batchCount + "）" : "全部取消已選";
    document.getElementById("rescanBtn").disabled = busy;
    document.getElementById("connectBtn").disabled = busy;
  }

  function setConn(html) { connEl.innerHTML = html; }

  function refreshConnStatus() {
    if (!inExtension) {
      setConn("預覽模式 — 真正取消要喺 Chrome plugin 入面做");
      return;
    }
    window.GmailUnsub.getClientId().then(function (clientId) {
      if (!clientId) {
        setConn("未設定 — 撳「設定」跟步驟做一次（約 5 分鐘）");
        return;
      }
      return window.GmailUnsub.getToken(false).then(function (token) {
        if (!token) {
          setConn("已設定，撳「連接 Gmail」登入一次");
          return;
        }
        return window.GmailUnsub.getProfileEmail().then(function (email) {
          connectedEmail = email;
          setConn("已連接 <b>" + esc(email) + "</b>，撳「一鍵取消」就得");
        }).catch(function () {
          setConn("登入已過期，撳「連接 Gmail」再登入");
        });
      });
    });
  }

  function ensureConnected() {
    if (!inExtension) {
      toast("呢個係預覽，要裝咗 Chrome plugin 先取消到");
      return Promise.reject(new Error("preview"));
    }
    return window.GmailUnsub.getClientId().then(function (clientId) {
      if (!clientId) {
        toast("未設定 Client ID，先去設定頁做一次");
        chrome.runtime.openOptionsPage();
        throw new Error("no-client-id");
      }
      return window.GmailUnsub.getToken(true);
    }).then(function () {
      return window.GmailUnsub.getProfileEmail();
    }).then(function (email) {
      connectedEmail = email;
      setConn("已連接 <b>" + esc(email) + "</b>，撳「一鍵取消」就得");
      return email;
    });
  }

  function runUnsubscribe(sender) {
    var st = stateOf(sender.id);
    st.status = "working";
    st.detail = "喺 Gmail 搵緊取消連結…";
    render();
    return window.GmailUnsub.unsubscribeSender(sender).then(function (result) {
      st.status = result.status;
      st.detail = result.detail;
      if (result.status === "sent") st.selected = false;
      saveState();
      render();
      return result;
    }).catch(function (err) {
      st.status = "failed";
      st.detail = err && err.message ? err.message : "出咗錯，再試一次";
      saveState();
      render();
      return { status: "failed", detail: st.detail };
    });
  }

  listEl.addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-act='unsub']");
    if (!btn || busy) return;
    var row = e.target.closest(".row");
    var sender = senders.filter(function (s) { return s.id === row.getAttribute("data-id"); })[0];
    if (!sender) return;
    busy = true;
    render();
    ensureConnected()
      .then(function () { return runUnsubscribe(sender); })
      .then(function (result) {
        if (result.status === "sent") toast("已送出取消：" + sender.name);
        else if (result.status === "confirm") toast(sender.name + " 要喺開啟咗嘅頁面撳確認");
      })
      .catch(function (err) {
        if (err && err.message !== "preview" && err.message !== "no-client-id") {
          toast(err.message || "連接失敗");
        }
      })
      .then(function () { busy = false; render(); });
  });

  listEl.addEventListener("change", function (e) {
    var input = e.target.closest("input[data-act]");
    if (!input) return;
    var row = e.target.closest(".row");
    var st = stateOf(row.getAttribute("data-id"));
    if (input.getAttribute("data-act") === "keep") {
      st.keep = input.checked;
      if (st.keep) st.selected = false;
    } else {
      st.selected = input.checked;
    }
    saveState();
    render();
  });

  document.getElementById("connectBtn").addEventListener("click", function () {
    if (busy) return;
    busy = true;
    render();
    ensureConnected()
      .then(function (email) { toast("連接咗 " + email); })
      .catch(function (err) {
        if (err && err.message !== "preview" && err.message !== "no-client-id") {
          toast(err.message || "連接失敗");
        }
      })
      .then(function () { busy = false; render(); refreshConnStatus(); });
  });

  document.getElementById("batchBtn").addEventListener("click", function () {
    if (busy) return;
    var targets = sortedSenders().filter(function (s) {
      var st = stateOf(s.id);
      return st.selected && !st.keep && (st.status === "todo" || st.status === "failed");
    });
    if (!targets.length) return;
    busy = true;
    render();
    ensureConnected().then(function () {
      var chain = Promise.resolve();
      var sentCount = 0, confirmCount = 0, otherCount = 0;
      targets.forEach(function (sender) {
        chain = chain.then(function () {
          return runUnsubscribe(sender).then(function (result) {
            if (result.status === "sent") sentCount++;
            else if (result.status === "confirm") confirmCount++;
            else otherCount++;
            return window.GmailUnsub.sleep(450); // rate-limit friendly
          });
        });
      });
      return chain.then(function () {
        toast("完成：已送出 " + sentCount + " 個" +
          (confirmCount ? "，要頁面確認 " + confirmCount + " 個" : "") +
          (otherCount ? "，不支援／搵唔到 " + otherCount + " 個" : ""));
      });
    }).catch(function (err) {
      if (err && err.message !== "preview" && err.message !== "no-client-id") {
        toast(err.message || "連接失敗");
      }
    }).then(function () { busy = false; render(); });
  });

  document.getElementById("rescanBtn").addEventListener("click", function () {
    if (busy) return;
    busy = true;
    render();
    ensureConnected().then(function () {
      toast("掃描緊 Gmail…");
      return window.GmailUnsub.rescanSenders(function (done, total) {
        progressEl.innerHTML = "掃描緊… <b>" + done + "／" + total + "</b> 封";
      });
    }).then(function (found) {
      var added = 0, updated = 0;
      found.forEach(function (f) {
        var existing = senders.filter(function (s) {
          return (s.email && s.email === f.email) ||
            window.UnsubLib.normalize(s.name) === window.UnsubLib.normalize(f.name);
        })[0];
        if (existing) {
          existing.email = f.email;
          existing.count = f.count;
          existing.countNote = "近 180 日";
          updated++;
        } else {
          senders.push({
            id: "scan-" + f.email.replace(/[^a-z0-9]+/gi, "-"),
            name: f.name, email: f.email, count: f.count,
            countNote: "近 180 日", cat: "其他", fromRescan: true
          });
          added++;
        }
      });
      saveState();
      toast("掃描完成：新增 " + added + " 個，更新 " + updated + " 個寄件者");
    }).catch(function (err) {
      if (err && err.message !== "preview" && err.message !== "no-client-id") {
        toast(err.message || "掃描失敗");
      }
    }).then(function () { busy = false; render(); });
  });

  document.getElementById("optionsBtn").addEventListener("click", function () {
    if (inExtension) chrome.runtime.openOptionsPage();
    else toast("預覽模式，冇設定頁");
  });

  loadState(function () {
    render();
    refreshConnStatus();
  });
})();
