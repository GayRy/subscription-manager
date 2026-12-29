// Seed senders from the Gmail scan on 2026-12-24 (counts since Sep 2026).
// count: null = seen at least once, not counted individually.
// These are starting points only —「重新掃描」merges in whatever Gmail
// actually contains, with real email addresses.
(function (root) {
  "use strict";
  var SEED_SENDERS = [
    { id: "smartlog",         name: "Smartlog",          count: 16,   cat: "廣告" },
    { id: "coho",             name: "COHO",              count: 11,   cat: "廣告" },
    { id: "hsbc-hk",          name: "HSBC HK",           count: 8,    cat: "銀行" },
    { id: "tryhackme",        name: "TryHackMe",         count: 7,    cat: "學習" },
    { id: "where-winds-meet", name: "Where Winds Meet",  count: 6,    cat: "遊戲" },
    { id: "notcutts",         name: "Notcutts",          count: 6,    cat: "購物" },
    { id: "sakai-ichimonji",  name: "SAKAI ICHIMONJI",   count: 3,    cat: "購物" },
    { id: "trainpal",         name: "TrainPal",          count: 3,    cat: "廣告" },
    { id: "totaljobs",        name: "Totaljobs",         count: 3,    cat: "求職" },
    { id: "spareroom",        name: "SpareRoom",         count: 3,    cat: "廣告" },
    { id: "unity",            name: "Unity",             count: 2,    cat: "遊戲" },
    { id: "base44",           name: "Base44",            count: 2,    cat: "學習" },
    { id: "brighthr",         name: "BrightHR",          count: 2,    cat: "廣告" },
    { id: "klarna",           name: "Klarna",            count: 2,    cat: "銀行" },
    { id: "indeed",           name: "Indeed 求職提示",    count: 2,    cat: "求職" },
    { id: "it-online",        name: "IT Online Learning", count: 2,   cat: "學習" },
    { id: "duolingo",         name: "Duolingo",          count: 2,    cat: "學習" },
    { id: "firecut",          name: "FireCut",           count: null, cat: "廣告" },
    { id: "timebolt",         name: "TimeBolt",          count: null, cat: "廣告" },
    { id: "booking",          name: "Booking.com",       count: null, cat: "購物" },
    { id: "stagecoach",       name: "Stagecoach",        count: null, cat: "廣告" },
    { id: "deviantart",       name: "DeviantArt",        count: null, cat: "廣告" },
    { id: "wps",              name: "WPS Office",        count: null, cat: "廣告" },
    { id: "uk-group",         name: "UK group purchase", count: null, cat: "購物" },
    { id: "mecs",             name: "MECS property",     count: null, cat: "廣告" },
    { id: "sussex-alumni",    name: "Sussex alumni",     count: null, cat: "學習" }
  ];
  root.SEED_SENDERS = SEED_SENDERS;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = SEED_SENDERS;
  }
})(typeof window !== "undefined" ? window : globalThis);
