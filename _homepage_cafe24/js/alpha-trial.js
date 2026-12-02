/**
 * alpha-trial.js — 무료체험 폼 AJAX 처리
 * 독립 동작. alpha-custom.css 스타일 사용.
 *
 * 백엔드 계약: POST /api/v1/trial/register — TrialRegisterRequest
 *   필수: full_name, investment_amount, phone, broker
 *   선택: email(미입력 시 서버가 phone 기반 자동생성), utm_*, referrer, session_id
 *
 * 의존 HTML(폼 필드 name):
 *   name / investment(select) / phone / broker(select) / agree(checkbox)
 *   #alpha-trial-form · #trial-submit-btn · #trial-alert
 *
 * 2026-08-09 (R1): 존재하지 않던 email 필드 참조로 제출 핸들러가 TypeError 로
 *   크래시(무료체험 신청 전면 무반응)하던 것 수정. 필드→백엔드 계약 정합화,
 *   investment_amount 누락 보강, name→full_name, 모든 필드 접근 null-안전화.
 */

(function () {
  'use strict';

  var API_ENDPOINT = 'https://api.krai.co.kr/api/v1/trial/register';

  /* ── 폼 필드 읽기 (null-안전: 필드가 없어도 크래시하지 않음) ── */
  function readFormFields(form) {
    function val(sel) {
      var el = form.querySelector(sel);
      return el ? String(el.value == null ? '' : el.value) : '';
    }
    var agreeEl = form.querySelector('[name="agree"]');
    return {
      name:       val('[name="name"]'),
      investment: val('[name="investment"]'),
      phone:      val('[name="phone"]'),
      broker:     val('[name="broker"]'),
      agree:      agreeEl ? !!agreeEl.checked : true,
      /* 랜딩 규칙 맥락 (trial.php 의 히든 필드. 없으면 전부 빈 문자열) */
      rule:       readRuleFields(val),
      formLoaded: val('[name="_form_loaded"]'),
      /* 허니팟(trial.php 의 히든 칸). 사람은 볼 수 없으므로 보통 빈 문자열이다.
         ★여기서 판정하지 않는다★ 브라우저 코드는 봇이 그대로 읽는다 — 실어 보내기만
         하고 막을지는 서버가 정한다(`lead_spam_guard.enforce_honeypot`). */
      websiteUrl: val('[name="website_url"]'),
    };
  }

  /* ── 너무 빠른 제출 감지(최소 방어선, 2026-09-06) ──────────────────────────
   * ★죽어 있던 안전장치를 되살린다★ trial.php 맨 위 PHP POST 핸들러에 "폼을 연
   * 지 3초 안에 낸 제출은 막는다"는 로직(_form_loaded)이 있었지만, 실제 신청은
   * 그 PHP 코드를 거치지 않고 이 파일이 백엔드로 바로 쏜다 — readFormFields()가
   * 이 필드를 아예 안 읽어 그 방어선이 통째로 죽어 있었다(honeypot·IP 횟수제한도
   * 같은 PHP 블록 안에서 같이 죽어 있음 — BACKLOG에 기록, 서버 쪽 조치 필요).
   * ★한계를 부풀리지 않는다★ 이건 자바스크립트를 실행하지 않고 API 주소를 바로
   * 두드리는 스팸은 못 막는다 — 그건 백엔드 몫이다. 페이지를 열자마자(사람이
   * 여러 칸을 채울 시간도 없이) 제출되는, 가장 단순한 자동 제출만 거른다.
   * ★진짜 사람을 막지 않는다★ 2초는 이름 한 칸만 자동완성으로 채워도 넘는
   * 여유 값이다 — 값이 없으면(옛 캐시 등) 절대 막지 않는다. */
  function submittedTooFast(formLoadedStr) {
    var loaded = parseInt(formLoadedStr, 10);
    if (!loaded) return false;
    return (Math.floor(Date.now() / 1000) - loaded) < 2;
  }

  /* ── 랜딩 규칙 맥락 읽기 (2026-08-25) ──────────────────────────────────────
     trial.php 가 URL 파라미터를 화이트리스트로 걸러 히든 필드에 넣어 둔다. 여기서는
     그대로 실어 보내기만 하고, 최종 판단은 백엔드가 같은 화이트리스트로 다시 한다.
     ★히든 필드가 아예 없는 옛 페이지에서도 죽지 않아야 한다★ — val() 은 null-안전이라
     필드가 없으면 빈 문자열이 오고, buildTrialPayload 가 빈 값을 떨어뜨린다. */
  var RULE_FIELDS = [
    'rule_asset', 'rule_entry', 'rule_exec', 'rule_risk', 'rule_entry2',
    'rule_win', 'rule_strict', 'rule_bar', 'rule_gap', 'rule_tp', 'rule_market', 'rule_market_name',
    'rule_days', 'rule_hits', 'rule_scan', 'rule_from',
  ];
  /* rule_tp 는 소수(1.5 같은 값은 없지만 2·3·5·10 도 float 로 받는다) — parseInt 로 자르면 안 된다 */
  var RULE_NUM = ['rule_win', 'rule_days', 'rule_hits', 'rule_scan', 'rule_gap'];
  var RULE_FLOAT = ['rule_tp'];

  function readRuleFields(val) {
    var out = {};
    RULE_FIELDS.forEach(function (f) {
      var v = String(val('[name="' + f + '"]') || '').trim();
      if (v) out[f] = v;
    });
    return out;
  }

  /* ── first-touch 유입귀속 읽기 (finq-track.js 가 localStorage 에 저장) ── */
  function readFirstTouch() {
    var ft = {};
    try {
      var raw = localStorage.getItem('finq_first_touch');
      var p = raw ? (JSON.parse(raw) || {}) : {};
      ft.utm_source   = p.utm_source;
      ft.utm_medium   = p.utm_medium;
      ft.utm_campaign = p.utm_campaign;
      ft.utm_term     = p.utm_term;
      ft.utm_content  = p.utm_content;
      ft.referrer     = p.referrer;
      var sid = localStorage.getItem('finq_sid');
      if (sid) ft.session_id = sid;
    } catch (e) { /* 귀속 실패는 무시 — 제출은 진행 */ }
    return ft;
  }

  /* ── 폼 필드 → 백엔드 payload 매핑 (순수 함수) ── */
  function buildTrialPayload(fields, firstTouch) {
    fields = fields || {};
    var data = {
      full_name:         String(fields.name || '').trim(),
      investment_amount: String(fields.investment || '').trim(),
      phone:             String(fields.phone || '').trim(),
      broker:            String(fields.broker || '').trim(),
      agree:             !!fields.agree,
    };
    var ft = firstTouch || {};
    if (ft.utm_source)   data.utm_source   = ft.utm_source;
    if (ft.utm_medium)   data.utm_medium   = ft.utm_medium;
    if (ft.utm_campaign) data.utm_campaign = ft.utm_campaign;
    if (ft.utm_term)     data.utm_term     = ft.utm_term;
    if (ft.utm_content)  data.utm_content  = ft.utm_content;
    if (ft.referrer)     data.referrer     = ft.referrer;
    if (ft.session_id)   data.session_id   = ft.session_id;

    /* 허니팟 — ★값이 있을 때만 싣는다★ 빈 문자열을 보내도 서버는 통과시키지만,
       칸 자체가 없는 것과 같게 두어 옛 페이지와 payload 모양을 맞춘다. */
    var hp = String(fields.websiteUrl || '').trim();
    if (hp) data.website_url = hp;

    /* ── 제출 시각(«폼을 연 지 몇 초»)을 서버에 싣는다 — BACKLOG P00 조각 ④ ──────
     * ★판정은 여기서 하지 않는다★ 위 `submittedTooFast()` 가 이미 2초 안이면
     * 제출 자체를 막는다(요청이 여기까지 안 온다) — 여기 오는 값은 전부 2초가
     * 지난 뒤이거나 칸이 비어 있는(=0) 회다. 그런데 **자바스크립트를 실행하지
     * 않고 API 주소를 바로 두드리는 요청**은 이 필드를 건너뛰므로, 서버가
     * 실제 방어를 하려면 이 값이 payload 에 실려야 한다
     * (`lead_spam_guard.enforce_submit_timing`). 값이 없거나 숫자가 아니면
     * 안 싣는다 — 칸이 없는 옛 페이지와 모양을 맞춘다(§178). */
    var fl = parseInt(fields.formLoaded, 10);
    if (isFinite(fl) && fl > 0) data.form_loaded = fl;

    /* 규칙 맥락 — 값이 있는 칸만 싣는다. 숫자 칸은 숫자로 보낸다(백엔드가 int 를 받는다).
       ★빈 값을 보내지 않는다★ 빈 문자열이 정수 칸에 들어가면 422 로 신청 전체가 막힌다. */
    var rule = fields.rule || {};
    RULE_FIELDS.forEach(function (f) {
      var v = rule[f];
      if (!v) return;
      if (RULE_NUM.indexOf(f) >= 0) {
        var n = parseInt(v, 10);
        if (isFinite(n)) data[f] = n;
      } else if (RULE_FLOAT.indexOf(f) >= 0) {
        var g = parseFloat(v);
        if (isFinite(g)) data[f] = g;
      } else {
        data[f] = String(v);
      }
    });
    return data;
  }

  /* ── 전화번호 규칙 ─ 서버·다른 세 페이지와 **글자까지 같다**(2026-09-11) ──────
   * ★이 폼만 느슨해서, 막힐 신청을 끝까지 적게 한 뒤 마지막에 튕겼다★
   * 서버는 `lead_spam_guard.PHONE_RE`(`/^010-\d{4}-\d{4}$/`)로 거절하고
   * (`enforce_phone`, 422), 홈페이지의 다른 세 신청 폼도 이미 같은
   * 정규식을 브라우저에서 본다 — `consult.php:479` ·
   * `doc/experience.php:510` · `doc/consultant.php:389`. 그런데 **무료체험
   * 신청서만** `/^[\d\-+\s]{9,15}$/` 였다 — `010-123-4567`(한 자리 모자란
   * 번호)도, `011-234-5678` 도, 사무실 번호도 통과시켜 서버까지 보낸다.
   * 그 길은 서버가 잠들어 있으면 최대 2분을 기다리게 한 뒤(아래 waitSay) 422 로
   * 끝난다. ★판정을 새로 지지 않았다★ 여기서 거절되는 값은 전부 이미
   * 서버가 422 로 거절하던 값이다 — 바뀐 것은 **알려 주는 시점** 뿐이다.
   * ★막힌 분을 막다른 길에 두지 않는다(§178)★ 휴대폰이 아닌 연락처로
   * 신청하려는 분을 위해 다음 걸음을 함께 적는다 — 서버의 422 문구와 같은
   * 문장이다(`lead_spam_guard.enforce_phone`). ★대표전화를 적지 않는다
   * (2026-10-18 · 토니 지시)★ 예전엔 사업자정보 대표전화(1833-2018)를 적었지만
   * 제품 전역의 옛 대표번호를 치웠다 — 대신 상담 신청(`consult.php`)으로
   * 안내한다. 이 두 상수가 서버·세 페이지와 갈라지면 계약 테스트가 깨진다
   * (`__tests__/phone-rule.contract.test.mjs` — 다섯 곳을 직접 읽어 견준다). */
  var PHONE_RE = /^010-\d{4}-\d{4}$/;
  /* 서버 422 `detail` 의 두 문장. 이어 붙인 것이 `PHONE_MESSAGE` 로 **글자까지 종전과 같다** —
     칸 아래 한 줄이 상황에 따라 앞 문장만 쓰거나 둘 다 쓰기 때문에 갈라 둔다. */
  var PHONE_FORMAT_NOTICE = '연락처를 010-1234-5678 형식으로 적어 주세요.';
  var PHONE_NON_MOBILE_NOTICE = '휴대폰 번호가 아닌 연락처로 상담을 원하시면 ' +
                                '고객센터로 문의해 주세요(consult.php).';
  var PHONE_MESSAGE = PHONE_FORMAT_NOTICE + ' ' + PHONE_NON_MOBILE_NOTICE;

  /* ── 전화번호 칸 아래에 적을 한 줄 (순수 함수) ────────────────────────────
   * ★여전히 [신청] 을 눌러야 알았다★ 위 `validate()` 는 제출 시점에만 말한다.
   * 방문자는 총투자금·증권사·약관까지 다 채우고 누른 **뒤에야** 첫 칸이 틀렸다는
   * 말을 듣는다 — 폼 맨 위로 돌아가야 한다. 웹 트레이딩 쪽은 이미 칸 아래에서
   * 치는 중에 알려 준다(`alpha-web-trading/src/lib/phoneRule.ts` 의
   * `phoneFieldNotice`). 이 함수는 그것과 **같은 판정**이고, 문구만 이 폼이
   * 이미 쓰던 두 문장을 쓴다.
   * ★새로 막지 않는다★ 이 한 줄은 [신청] 버튼을 잠그지도, 값을 고치지도 않는다.
   * 여기서 말이 나오는 값은 전부 이미 `validate()` 와 서버가 거절하던 값이다 —
   * **알려 주는 시점**만 앞당긴다.
   * ★치는 중인 분을 나무라지 않는다★ 숫자가 3자리도 안 되면 010 인지 아직 가를
   * 수 없고, 010 으로 시작하면서 10자리가 안 됐으면 **틀린 것이 아니라 덜 친
   * 것**이라 아무 말도 하지 않는다. 010 이 아님이 확실해진 뒤에만 빠져나갈 길
   * (대표전화)을 함께 적는다 — 그분은 더 쳐도 통과하지 못하기 때문이다. */
  function phoneFieldNotice(value) {
    var trimmed = String(value == null ? '' : value).trim();
    if (PHONE_RE.test(trimmed)) return null;

    var digits = trimmed.replace(/\D/g, '');
    if (digits.length < 3) return null;          // 010 인지 아직 가를 수 없다
    if (digits.slice(0, 3) !== '010') {
      return PHONE_FORMAT_NOTICE + ' ' + PHONE_NON_MOBILE_NOTICE;
    }
    if (digits.length < 10) return null;         // 010 으로 치는 중이다
    return PHONE_FORMAT_NOTICE;
  }

  /* ── 입력값을 «표준 표기»로 되돌린다 (순수 함수) ──────────────────────────
   * ★왜 갈라냈나★ 아래 `input` 핸들러의 하이픈 넣기와 **글자까지 같은 규칙**이다.
   * 홈페이지의 다른 신청 폼들은 저마다 자기 인라인 스크립트로 하이픈을 넣는데,
   * 그 핸들러가 우리보다 **뒤에** 등록돼 있으면 우리는 하이픈이 아직 안 붙은
   * 값(`01012345678`)을 보고 「틀렸다」고 말하게 된다 — 바르게 친 분에게 거짓
   * 경고다. 판정 **전에** 우리가 직접 되돌려 놓으면 핸들러 등록 순서와 무관해진다.
   * ★값을 고치지 않는다★ 이 함수는 화면의 칸을 건드리지 않는다(판정용 사본만
   * 만든다). 칸을 고치는 것은 아래 `input` 핸들러 한 곳뿐이다. */
  function normalizePhoneInput(raw) {
    var v = String(raw == null ? '' : raw).replace(/[^\d]/g, '');
    /* ★국제번호로 붙여넣으면 없던 번호가 생겼다★ "+82 10-1234-5678"(연락처를
       국제번호로 저장해 둔 경우 흔한 형태)은 숫자만 남기면 "821012345678" —
       82가 010 자리의 0을 대신한 것인데, 그대로 3-4-4로 자르면
       "821-0123-4567" 이라는 다른 번호가 된다(실측). 010/011 같은 국내 번호는
       절대 8로 시작하지 않으므로, "82" 뒤에 "1"(01x 계열)이 오면 그 "82"를
       "0"으로 되돌린다 — 숫자를 새로 짓지 않고 국제/국내 표기만 맞춘다. */
    if (v.slice(0, 2) === '82' && v.charAt(2) === '1') v = '0' + v.slice(2);
    if (v.length <= 3) return v;
    if (v.length <= 7) return v.slice(0, 3) + '-' + v.slice(3);
    /* ★한 자를 더 친 분의 번호를 버리지 않는다★ 종전엔 `v.slice(7, 11)` 로 **잘라** 12자리
       가 11자리가 됐다. 그러면 `010-1234-56789` 를 친 분의 칸이 조용히
       `010-1234-5678` 이라는 **다른 사람의 번호**로 바뀌고, 그 값은 판정을
       통과하므로 칸 아래 한 줄도 제출 검사도 아무 말을 안 했다 — 잘못 친 줄을
       모른 채 신청이 떠나고, 오지 않는 전화를 기다리게 된다(§178 — 번호를
       지어내지 않는다).
       ★잘라야 막힌다는 것은 사실이 아니었다(재었다)★ 다섯 폼 전부
       `maxlength` 가 15(게시판은 20)이고 `010-1234-56789` 는 **14자**라 그 안이다.
       안 자르면 친 것이 그대로 보이고, 더 치는 것은 `maxlength` 가 막는다 —
       보이는 제한이 조용한 절단을 대신한다. */
    return v.slice(0, 3) + '-' + v.slice(3, 7) + '-' + v.slice(7);
  }

  /* ── 칸 아래 한 줄을 그리는 자리 (DOM 을 만지는 곳은 여기 하나다) ── */
  function paintPhoneNotice(noteEl, rawValue) {
    if (!noteEl) return null;
    var msg = phoneFieldNotice(normalizePhoneInput(rawValue));
    noteEl.textContent = msg || '';
    noteEl.className = msg ? 'field-hint warn' : 'field-hint';
    noteEl.style.display = msg ? 'block' : 'none';
    return msg;
  }

  /* ── 폼 유효성 검사 (순수 함수) ── */
  function validate(data) {
    if (!data.full_name || data.full_name.length < 2) {
      return '이름을 2자 이상 입력해주세요.';
    }
    if (!data.investment_amount) {
      return '총투자금 규모를 선택해주세요.';
    }
    if (!data.phone || !PHONE_RE.test(data.phone.trim())) {
      return PHONE_MESSAGE;
    }
    if (!data.broker) {
      return '이용 중인 증권사를 선택해주세요.';
    }
    if (!data.agree) {
      return '개인정보 수집·이용 및 약관에 동의해주세요.';
    }
    return null;
  }

  /* ── 신청 직후 안내 ────────────────────────────────────────────────────────
     ★막다른 길이었다★ 성공하면 한 줄만 뜨고 폼이 비워졌다. 전환의 가장 중요한 순간에
     방문자는 무엇을 기다려야 하는지, 방금 만든 규칙이 어떻게 되는지 알 수 없었다.

     ★없는 것을 약속하지 않는다★ 신청 직후 회원에게 계정·비밀번호가 전달되지 않는다.
     그러니 "지금 바로 로그인하세요" 같은 말을 적지 않는다 — 상담에서 안내한다고 적는다.
     규칙 줄은 **실제로 규칙을 담아 왔을 때만** 켠다(안 담아 왔는데 전달된다고 하면 거짓).

     ★아이디 줄도 같은 원칙★(Q-199) 서버는 응답에 `username`을 이미 담아 보내는데
     이 화면이 안 그려 그 값을 볼 자리가 0곳이었다. 비밀번호와 달리 아이디는 응답에
     실제로 와 있으므로 — 빈 문자열이면(§178, 옛 백엔드 등) 줄 자체를 숨긴다. */
  function showNextSteps(form, username) {
    try {
      var box = document.getElementById('trial-next');
      if (!box) return;
      var hasRule = false;
      if (form) {
        var f = form.querySelector('[name="rule_entry"]');
        hasRule = !!(f && String(f.value || '').trim());
      }
      var ruleLine = document.getElementById('trial-next-rule');
      if (ruleLine) ruleLine.style.display = hasRule ? 'list-item' : 'none';

      var uname = String(username == null ? '' : username).trim();
      var usernameLine = document.getElementById('trial-next-username');
      if (usernameLine) {
        var usernameValueEl = document.getElementById('trial-next-username-value');
        if (uname && usernameValueEl) {
          usernameValueEl.textContent = uname;
          usernameLine.style.display = 'list-item';
        } else {
          usernameLine.style.display = 'none';
        }
      }

      box.style.display = 'block';
      if (box.scrollIntoView) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) { /* 안내 실패가 신청 결과를 뒤집지 않는다 */ }
  }

  /* ── 알림 표시 ── */
  function showAlert(el, type, msg) {
    el.className = 'alpha-alert alpha-alert-' + type + ' show';
    /* 기다림은 오류가 아니다 — ⚠️ 를 붙이면 '실패했나' 로 읽힌다 */
    el.innerHTML = (type === 'success' ? '✅ ' : (type === 'wait' ? '⏳ ' : '⚠️ ')) + msg;
    el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function hideAlert(el) {
    el.className = 'alpha-alert';
    el.textContent = '';
  }

  /* ── 버튼 상태 ── */
  function setLoading(btn, loading) {
    btn.disabled = loading;
    btn.textContent = loading ? '⏳ 신청 중...' : '무료체험 신청하기 →';
  }

  /* ── 오류 메시지 추출(182회차) ──────────────────────────────────────────
     ★백엔드가 이미 정확한 안내를 주고 있는데 화면이 매번 버렸다★ 실측: FastAPI
     HTTPException은 `{"detail": "..."}`로 오는데(curl로 직접 확인 — 추측 0건),
     아래 오류 처리는 `result.body.message`만 읽었다. `message` 필드는 이 API
     어디에도 없어 **항상 undefined** — trial.py:365의 "이미 무료체험을 신청한
     전화번호입니다." 같은 구체적 안내가 한 번도 화면에 뜨지 못하고 매번
     "서버 오류가 발생했습니다"로 뭉개졌다. 422 검증 오류의 `detail`은 배열(필드별
     원문 오류)이라 그대로 보여 주면 더 나쁘다 — 문자열일 때만 쓴다. */
  function extractErrorMessage(body, fallback) {
    if (body && typeof body.detail === 'string' && body.detail) return body.detail;
    if (body && typeof body.message === 'string' && body.message) return body.message;
    return fallback;
  }

  /* ── AJAX 제출 ── */
  function submitTrial(formData) {
    return fetch(API_ENDPOINT, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body:    JSON.stringify(formData),
    }).then(function (res) {
      return res.json().then(function (body) {
        return { ok: res.ok, status: res.status, body: body };
      });
    });
  }

  /* ── 초기화 ── */
  function init() {
    var form  = document.getElementById('alpha-trial-form');
    var btn   = document.getElementById('trial-submit-btn');
    var alert = document.getElementById('trial-alert');

    if (!form || !btn || !alert) return;

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      hideAlert(alert);

      var fields = readFormFields(form);
      var data = buildTrialPayload(fields, readFirstTouch());

      if (submittedTooFast(fields.formLoaded)) {
        showAlert(alert, 'error', '잠시 후 다시 시도해주세요.');
        return;
      }

      var err = validate(data);
      if (err) { showAlert(alert, 'error', err); return; }

      setLoading(btn, true);

      /* ★2분 동안 아무 말이 없었다★ 백엔드는 잠들어 있으면 첫 요청에서 100초를 넘긴다
         (실측: 일봉 1건 127초). 그동안 화면은 '⏳ 신청 중...' 뿐이라, 신청서를 다 채운 사람이
         멈춘 줄 알고 창을 닫거나 새로고침한다 — 그게 곧 리드 손실이다.
         ★요청은 끊지 않는다★ 중간에 끊으면 **서버에는 접수됐는데 화면은 실패**로 보일 수 있고,
         그러면 같은 사람이 두 번 신청한다. 기다리되 **무슨 일이 벌어지는지 말한다**.
         ★진행률을 지어내지 않는다★ 몇 % 라고 말하지 않는다 — 알 수 없는 값이다. */
      var waitTimers = [];
      var waitSay = function (ms, msg) {
        waitTimers.push(setTimeout(function () { showAlert(alert, 'wait', msg); }, ms));
      };
      waitSay(8000, '접수 중입니다 — 서버가 깨어나는 데 <b>최대 2분</b>이 걸릴 수 있습니다. ' +
                    '창을 닫지 말고 잠시만 기다려 주세요.');
      waitSay(45000, '아직 기다리는 중입니다 — 서버를 깨우고 있습니다. ' +
                     '<b>다시 누르지 마세요</b>(두 번 접수될 수 있습니다).');
      waitSay(120000, '평소보다 오래 걸리고 있습니다. 이대로 두셔도 되고, ' +
                      '급하시면 전화·카카오로 문의해 주세요 — 접수 여부를 확인해 드립니다.');
      var waitDone = function () {
        waitTimers.forEach(function (t) { clearTimeout(t); });
        waitTimers = [];
      };

      submitTrial(data)
        .then(function (result) {
          waitDone();
          setLoading(btn, false);
          if (result.ok) {
            showAlert(alert, 'success', '신청이 완료되었습니다! 영업일 1일 이내로 연락드리겠습니다. 🎉');
            /* ★GA4엔 페이지뷰만 잡히고 있었다★ 170회차에 4개 페이지에 GA4를 달았지만
               자동으로 나가는 것은 page_view뿐 — 정작 광고 전환추적에 필요한 "그래서
               신청까지 이어졌는가"는 안 잡혔다. 개인정보(이름·전화번호 등)는 절대
               안 싣는다 - 신청이 있었다는 사실과 종류만. gtag 미로드(광고 차단기 등)여도
               조용히 무시한다(신청 자체는 이미 끝난 뒤라 실패해도 신청 결과에 영향 없음). */
            try { if (typeof gtag === 'function') gtag('event', 'generate_lead', { event_category: 'trial_signup' }); } catch (e) {}
            showNextSteps(form, result.body && result.body.username);
            form.reset();
          } else {
            var msg = extractErrorMessage(result.body, '서버 오류가 발생했습니다. 잠시 후 다시 시도해주세요.');
            showAlert(alert, 'error', msg);
          }
        })
        .catch(function (err) {
          console.error('[AlphaTrial] fetch error:', err);
          waitDone();
          setLoading(btn, false);
          /* (§178) 네트워크 오류를 성공으로 위장하지 않는다. 재시도/문의 안내. */
          showAlert(alert, 'error', '일시적인 오류가 발생했습니다. 잠시 후 다시 시도하시거나, 전화·카카오로 문의해주세요.');
        });
    });

    /* 실시간 전화번호 포맷 */
    var phoneInput = form.querySelector('[name="phone"]');
    var phoneNote  = document.getElementById('trial-phone-notice');

    /* ★칸 아래 한 줄★ 칸이 없는 옛 페이지에서는 아무 일도 하지 않는다. */
    function renderPhoneNote() {
      if (!phoneNote || !phoneInput) return;
      paintPhoneNotice(phoneNote, phoneInput.value);
    }

    if (phoneInput) {
      /* ★하이픈 넣기는 여기서 하지 않는다(193회차)★ 무료체험 칸도 이제
         `data-phone-format` 표식을 달고 `initPhoneFormatters()` 에 맡긴다 —
         다른 세 폼과 같은 한 벌이다. 여기서 또 넣으면 한 칸에서 핸들러 둘이
         같이 돈다. 이 자리는 **칸 아래 한 줄만** 그린다(읽기만 한다).
         ★등록 순서는 답을 바꾸지 않는다★ `boot()` 이 `init()` → `initPhoneFormatters()`
         순으로 도니 이 핸들러가 먼저 돌아 «하이픈 붙기 전» 값을 볼 수 있는데,
         `paintPhoneNotice()` 는 판정 전에 `normalizePhoneInput()` 으로 되돌려
         보므로 답이 같다(`initPhoneNotices()` 가 이미 같은 이유로 그렇다). */
      phoneInput.addEventListener('input', renderPhoneNote);
      /* 붙여넣기·자동완성으로 채워진 값은 `input` 을 못 받는 브라우저가 있다 */
      phoneInput.addEventListener('blur', renderPhoneNote);
      renderPhoneNote();
    }
  }

  /* ── 다른 신청 폼에도 같은 한 줄을 (규칙 사본을 늘리지 않는다) ────────────
   * ★재고 나서 골랐다(③‴ᵃ¹)★ 홈페이지 신청 폼 넷 중 셋(`consult.php` ·
   * `doc/experience.php` · `doc/consultant.php`)은 저마다 자기 스크립트를
   * **인라인**으로 들고 있다. 거기에 `phoneFieldNotice()` 를 베끼면 전화번호
   * 규칙 사본이 다섯에서 여덟로 늘고, 다음 규칙 변경 때 여덟 군데를 고쳐야 한다.
   * 그래서 그 페이지들이 **이 파일을 그대로 `<script>` 로 불러** 쓰게 한다 —
   * 위 `init()` 은 `#alpha-trial-form`·`#trial-submit-btn`·`#trial-alert` 중
   * 하나라도 없으면 **조용히 빠지므로**(실측), 무료체험 폼이 아닌 페이지에서
   * 이 파일은 제출 경로에 아무 일도 하지 않는다. 아래 배선만 따로 돈다.
   *
   * 쓰는 법 — 전화번호 `input` 에 `data-phone-notice="<칸 아래 요소의 id>"`.
   * ★그 페이지가 이미 하는 일을 뺏지 않는다★ 하이픈 넣기·제출 검사·422 표시는
   * 그 페이지 것 그대로다. 여기서는 **읽기만** 하고 한 줄을 그린다. 판정 전에
   * `normalizePhoneInput()` 로 되돌려 보므로 그 페이지의 `input` 핸들러가
   * 우리보다 먼저 돌든 나중에 돌든 답이 같다. */
  function initPhoneNotices() {
    var inputs = document.querySelectorAll('input[data-phone-notice]');
    for (var i = 0; i < inputs.length; i++) {
      (function (input) {
        var noteEl = document.getElementById(input.getAttribute('data-phone-notice'));
        if (!noteEl) return;   // 칸이 없으면 아무 일도 하지 않는다
        var paint = function () { paintPhoneNotice(noteEl, input.value); };
        input.addEventListener('input', paint);
        /* 붙여넣기·자동완성으로 채워진 값은 `input` 을 못 받는 브라우저가 있다 */
        input.addEventListener('blur', paint);
        paint();
      }(inputs[i]));
    }
  }

  /* ── 하이픈 넣기도 이 한 벌이 맡는다 (옵트인) ─────────────────────────────
   * ★왜 생겼나(2026-09-11, 191회차 실측)★ 홈페이지의 **다섯 번째** 전화번호 폼인
   * 그누보드 온라인 상담 게시판(`skin/board/res_online/write.skin.php`)에는
   * 하이픈 자동삽입이 **0건**이었다. 그래서 연락처를 국제번호로 저장해 둔 분이
   * `+82 10-1234-5678` 을 붙여넣으면 칸의 값이 그대로 남고, 그 폼의 유일한
   * 문지기인 `pattern="^010-?\d{4}-?\d{4}$"` 가 **거절한다**(실측 — `false`).
   * 그런데 칸 아래 한 줄은 판정 전에 `normalizePhoneInput()` 으로 되돌려 보므로
   * `null`(=할 말 없음)을 낸다. 즉 **아무 말도 없다가 [작성완료] 를 눌러서야**
   * 「올바른 전화번호를 입력해주세요」를 듣는다. 같은 붙여넣기가 다른 네 폼에서는
   * 그냥 됐다 — 폼마다 답이 갈렸다(②′ 와 같은 병).
   *
   * 쓰는 법 — 전화번호 `input` 에 `data-phone-format` 을 붙인다.
   * ★옵트인인 이유★ 제 손으로 하이픈을 넣는 칸에는 이 표시를 **붙이지 않는다**.
   * 붙이면 한 칸에 두 핸들러가 같이 돌게 된다. 표시가 없는 칸은 종전과 한 글자도
   * 같다. ★지금 누가 주인인가(193회차)★ 다섯 폼 **전부** 이 표식을 쓴다 —
   * `trial`(193회차에 `init()` 에서 옮겨 왔다) · `consult` ·
   * `doc/experience` · `doc/consultant`(셋은 192회차) · 온라인 상담 게시판.
   * 즉 하이픈을 만드는 자리는 아래 `normalizePhoneInput()` 한 벌뿐이다.
   * ★규칙 사본을 늘리지 않는다★ 값을 만드는 곳은 `normalizePhoneInput()` 한 벌
   * 그대로다. 여기서는 그 답을 칸에 넣기만 한다. */
  function initPhoneFormatters() {
    var inputs = document.querySelectorAll('input[data-phone-format]');
    for (var i = 0; i < inputs.length; i++) {
      (function (input) {
        var format = function () {
          var next = normalizePhoneInput(input.value);
          /* ★안 바뀌었으면 칸을 건드리지 않는다★ 값을 다시 넣으면 커서가 끝으로
             튄다. 바르게 친 분이 가운데를 고치는 중일 때 그러면 안 된다. */
          if (next !== input.value) input.value = next;
        };
        input.addEventListener('input', format);
        /* 붙여넣기·자동완성으로 채워진 값은 `input` 을 못 받는 브라우저가 있다 */
        input.addEventListener('blur', format);
        /* ★처음 그릴 때는 고치지 않는다★ 글 수정으로 들어오면 칸에 이미 저장된
           값이 들어 있다. 사람이 손대지 않은 값을 말없이 바꾸지 않는다(§178). */
      }(inputs[i]));
    }
  }

  /* ── 브라우저에서만 DOM 부트스트랩 (node 테스트 import 시 실행 안 함) ── */
  /* ★순서★ 하이픈을 먼저 넣고 그 값으로 한 줄을 그린다. */
  function boot() { init(); initPhoneFormatters(); initPhoneNotices(); }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }

  /* ── 회귀 테스트용 순수 함수 노출 (CommonJS 환경에서만) ── */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { validate: validate, buildTrialPayload: buildTrialPayload,
                      showNextSteps: showNextSteps, submittedTooFast: submittedTooFast,
                      extractErrorMessage: extractErrorMessage,
                      phoneFieldNotice: phoneFieldNotice,
                      normalizePhoneInput: normalizePhoneInput,
                      paintPhoneNotice: paintPhoneNotice,
                      initPhoneNotices: initPhoneNotices,
                      initPhoneFormatters: initPhoneFormatters,
                      PHONE_RE: PHONE_RE, PHONE_MESSAGE: PHONE_MESSAGE,
                      PHONE_FORMAT_NOTICE: PHONE_FORMAT_NOTICE,
                      PHONE_NON_MOBILE_NOTICE: PHONE_NON_MOBILE_NOTICE };
  }

}());
