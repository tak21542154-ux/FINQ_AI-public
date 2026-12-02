/**
 * finq-track.js — 핀큐AI 방문 트래킹 비콘 (외부 의존성 0)
 *
 * 수집 항목: 경로 · referrer · UTM · 화면 크기 · 세션ID 만.
 * 개인정보(IP/PII) 미수집 — IP 는 서버에서 해시 처리. 쿠키 대신 localStorage.
 * 전송/저장 실패해도 페이지 동작에 영향 0 (전 구간 try/catch 침묵).
 */
(function () {
  'use strict';

  var ENDPOINT = 'https://api.krai.co.kr/api/track';
  var SID_KEY = 'finq_sid';
  var FT_KEY = 'finq_first_touch';
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

  // ── localStorage 안전 래퍼 ────────────────────────────────
  function lsGet(k) {
    try { return window.localStorage.getItem(k); } catch (e) { return null; }
  }
  function lsSet(k, v) {
    try { window.localStorage.setItem(k, v); } catch (e) { /* 무시 */ }
  }

  // ── 세션 ID (없으면 생성) ─────────────────────────────────
  function getSid() {
    var sid = lsGet(SID_KEY);
    if (!sid) {
      sid = 's_' + Date.now().toString(36) + '_' +
            Math.random().toString(36).slice(2, 10);
      lsSet(SID_KEY, sid);
    }
    return sid;
  }

  // ── 현재 URL 의 UTM 파싱 ──────────────────────────────────
  function parseUtm() {
    var out = {};
    try {
      var q = new URLSearchParams(window.location.search);
      for (var i = 0; i < UTM_KEYS.length; i++) {
        var v = q.get(UTM_KEYS[i]);
        if (v) out[UTM_KEYS[i]] = String(v).slice(0, 200);
      }
    } catch (e) { /* 무시 */ }
    return out;
  }

  // ── 첫 유입(first-touch) 저장 — 최초 1회만 ────────────────
  function getFirstTouch(utm) {
    var existing = lsGet(FT_KEY);
    if (existing) {
      try { return JSON.parse(existing); } catch (e) { /* 재생성 */ }
    }
    var ft = {
      utm_source: utm.utm_source || '',
      utm_medium: utm.utm_medium || '',
      utm_campaign: utm.utm_campaign || '',
      utm_term: utm.utm_term || '',
      utm_content: utm.utm_content || '',
      referrer: '',
      landing: '',
      ts: Date.now()
    };
    try { ft.referrer = document.referrer || ''; } catch (e) {}
    try { ft.landing = window.location.pathname || ''; } catch (e) {}
    lsSet(FT_KEY, JSON.stringify(ft));
    return ft;
  }

  // ── 전송 (sendBeacon 우선, 실패 시 fetch keepalive) ───────
  function send(payload) {
    var body = JSON.stringify(payload);
    try {
      if (navigator && typeof navigator.sendBeacon === 'function') {
        var blob = new Blob([body], { type: 'text/plain' });
        if (navigator.sendBeacon(ENDPOINT, blob)) return;
      }
    } catch (e) { /* fetch 로 폴백 */ }
    try {
      if (typeof fetch === 'function') {
        fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: body,
          keepalive: true,
          mode: 'cors',
          credentials: 'omit'
        })['catch'](function () { /* 무시 */ });
      }
    } catch (e) { /* 무시 */ }
  }

  // ── pageview 전송 ─────────────────────────────────────────
  function trackPageview() {
    var sid = getSid();
    var utm = parseUtm();
    getFirstTouch(utm); // 첫 유입 저장 보장

    var path = '';
    try { path = (window.location.pathname || '') + (window.location.search || ''); } catch (e) {}
    var screen = '';
    try { screen = (window.innerWidth || 0) + 'x' + (window.innerHeight || 0); } catch (e) {}
    var referrer = '';
    try { referrer = document.referrer || ''; } catch (e) {}

    send({
      event: 'pageview',
      path: path.slice(0, 500),
      referrer: referrer.slice(0, 500),
      utm_source: utm.utm_source || '',
      utm_medium: utm.utm_medium || '',
      utm_campaign: utm.utm_campaign || '',
      utm_term: utm.utm_term || '',
      utm_content: utm.utm_content || '',
      session_id: sid,
      screen: screen
    });
  }

  // ── 가입폼 연동 API — 저장된 first-touch + 세션ID 반환 ────
  //  폼이 hidden input 을 채우거나 신청 fetch 에 병합할 때 사용.
  window.finqFirstTouch = function () {
    var ft = {};
    try {
      var raw = lsGet(FT_KEY);
      if (raw) ft = JSON.parse(raw) || {};
    } catch (e) { ft = {}; }
    return {
      utm_source: ft.utm_source || '',
      utm_medium: ft.utm_medium || '',
      utm_campaign: ft.utm_campaign || '',
      utm_term: ft.utm_term || '',
      utm_content: ft.utm_content || '',
      referrer: ft.referrer || '',
      session_id: getSid()
    };
  };

  // ── 실행 ──────────────────────────────────────────────────
  try {
    trackPageview();
  } catch (e) { /* 페이지에 영향 0 */ }
})();
