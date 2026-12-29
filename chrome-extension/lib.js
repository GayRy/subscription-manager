// Pure helpers (no chrome APIs) — unit-testable in Node.
(function (root) {
  "use strict";

  // Parse a List-Unsubscribe header value, e.g.
  //   <https://example.com/unsub?id=1>, <mailto:unsub@example.com?subject=stop>
  function parseListUnsubscribe(header) {
    var out = { https: [], http: [], mailto: [] };
    if (!header) return out;
    var re = /<([^>]+)>/g, m;
    var found = false;
    while ((m = re.exec(header)) !== null) {
      found = true;
      addUrl(out, m[1].trim());
    }
    if (!found) {
      // Some senders omit the angle brackets.
      header.split(",").forEach(function (part) { addUrl(out, part.trim()); });
    }
    return out;
  }
  function addUrl(out, url) {
    if (!url) return;
    var lower = url.toLowerCase();
    if (lower.indexOf("https://") === 0) out.https.push(url);
    else if (lower.indexOf("http://") === 0) out.http.push(url);
    else if (lower.indexOf("mailto:") === 0) out.mailto.push(url);
  }

  // RFC 8058: List-Unsubscribe-Post: List-Unsubscribe=One-Click
  function isOneClickPost(postHeader) {
    return !!postHeader && /list-unsubscribe\s*=\s*one-click/i.test(postHeader);
  }

  function parseMailto(url) {
    var rest = url.replace(/^mailto:/i, "");
    var q = rest.indexOf("?");
    var to = decodeURIComponent(q >= 0 ? rest.slice(0, q) : rest);
    var params = {};
    if (q >= 0) {
      rest.slice(q + 1).split("&").forEach(function (pair) {
        var eq = pair.indexOf("=");
        if (eq > 0) {
          params[decodeURIComponent(pair.slice(0, eq)).toLowerCase()] =
            decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " "));
        }
      });
    }
    return {
      to: to,
      subject: params.subject || "unsubscribe",
      body: params.body || "Please unsubscribe me from this mailing list."
    };
  }

  function normalize(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ").trim();
  }

  // Does a From header belong to this sender? Used as a safety check so we
  // never unsubscribe from the wrong list when searching by display name.
  function senderMatches(fromHeader, sender) {
    if (!fromHeader || !sender) return false;
    var fromLower = String(fromHeader).toLowerCase();
    if (sender.email) {
      return fromLower.indexOf(String(sender.email).toLowerCase()) >= 0;
    }
    var fromNorm = " " + normalize(fromHeader) + " ";
    var nameNorm = normalize(sender.name);
    if (!nameNorm) return false;
    if (fromNorm.indexOf(" " + nameNorm + " ") >= 0) return true;
    // Domain-style names (Booking.com) appear inside the address.
    var squashedFrom = fromLower.replace(/[^a-z0-9]/g, "");
    var squashedName = nameNorm.replace(/ /g, "");
    if (squashedName.length >= 5 && squashedFrom.indexOf(squashedName) >= 0) return true;
    // All significant ASCII name tokens present (e.g. "Indeed 求職提示" -> "indeed";
    // the CJK part is our own label, not part of the real From name).
    var tokens = nameNorm.split(" ").filter(function (t) {
      return t.length >= 3 && /^[a-z0-9]+$/.test(t);
    });
    if (!tokens.length) return fromNorm.indexOf(nameNorm) >= 0;
    return tokens.every(function (t) { return fromNorm.indexOf(" " + t + " ") >= 0 || squashedFrom.indexOf(t) >= 0; });
  }

  // Extract display name + address from a From header.
  function parseFrom(fromHeader) {
    var s = String(fromHeader || "").trim();
    var m = s.match(/^(.*?)\s*<([^>]+)>\s*$/);
    if (m) {
      return {
        name: m[1].replace(/^"|"$/g, "").trim() || m[2].trim(),
        email: m[2].trim().toLowerCase()
      };
    }
    if (/^[^\s@]+@[^\s@]+$/.test(s)) return { name: s, email: s.toLowerCase() };
    return { name: s, email: null };
  }

  function base64UrlEncodeUtf8(str) {
    var b64;
    if (typeof Buffer !== "undefined") {
      b64 = Buffer.from(str, "utf8").toString("base64");
    } else {
      var bytes = new TextEncoder().encode(str);
      var bin = "";
      bytes.forEach(function (b) { bin += String.fromCharCode(b); });
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // Raw RFC 2822 message for Gmail API messages.send.
  function buildRawEmail(to, subject, body) {
    var msg = [
      "To: " + to,
      "Subject: " + subject,
      "Content-Type: text/plain; charset=UTF-8",
      "",
      body || ""
    ].join("\r\n");
    return base64UrlEncodeUtf8(msg);
  }

  var api = {
    parseListUnsubscribe: parseListUnsubscribe,
    isOneClickPost: isOneClickPost,
    parseMailto: parseMailto,
    normalize: normalize,
    senderMatches: senderMatches,
    parseFrom: parseFrom,
    buildRawEmail: buildRawEmail
  };
  root.UnsubLib = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
