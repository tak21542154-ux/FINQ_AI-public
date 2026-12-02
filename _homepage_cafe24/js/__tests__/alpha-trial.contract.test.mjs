/**
 * alpha-trial.contract.test.mjs — 무료체험 폼 → 백엔드 계약 회귀 스모크 (8차 R2)
 *
 * 목적: 2026-08-09 이전 결함 재발 방지.
 *   (구버전은 존재하지 않는 email 필드를 읽어 TypeError 로 폼 제출이 전면 크래시했고,
 *    name/full_name 불일치·investment_amount 누락으로 백엔드 422 를 유발했다.)
 *
 * 실행: node --test "_homepage_cafe24/js/__tests__/*.test.mjs"   (외부 의존 0)
 * (★디렉터리 모드 `node --test _homepage_cafe24/js/__tests__/`(끝 슬래시 포함)는
 *  Node 24 에서 디렉터리 자체를 require() 하려다 깨진다 — BACKLOG `ᵈʳᵛ-ⁿᵒᵈᵉᵈⁱʳᵗᵉˢᵗ`.
 *  글롭으로 파일을 나열해 주면 92/92 초록이다.)
 * 대상: js/alpha-trial.js 가 CommonJS 로 노출하는 순수 함수 buildTrialPayload / validate.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildTrialPayload, validate } = require('../alpha-trial.js');

test('노출된 순수 함수가 존재한다', () => {
  assert.equal(typeof buildTrialPayload, 'function');
  assert.equal(typeof validate, 'function');
});

test('payload 는 백엔드 계약 키(full_name/investment_amount)를 쓰고 name 키를 쓰지 않는다', () => {
  const data = buildTrialPayload(
    { name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true },
    {}
  );
  assert.equal(data.full_name, '홍길동');
  assert.equal(data.investment_amount, '3000');
  assert.equal(data.phone, '010-1234-5678');
  assert.equal(data.broker, 'kiwoom');
  assert.equal(data.agree, true);
  // 구버전 결함 재발 방지: 잘못된 키가 섞이면 안 된다.
  assert.equal('name' in data, false);
  assert.equal('email' in data, false);
  assert.equal('investment' in data, false);
});

test('email 필드가 없어도(빈 fields) 크래시 없이 payload/에러메시지를 반환한다', () => {
  // 과거엔 DOM 의 email 필드 부재가 TypeError 를 냈다. 이제는 순수 함수가 안전하게 처리.
  let data;
  assert.doesNotThrow(() => { data = buildTrialPayload({}, {}); });
  assert.equal(typeof data, 'object');
  const err = validate(data);
  assert.equal(typeof err, 'string'); // 빈 폼 → 안내 문구(throw 아님)
});

test('first-touch UTM/세션이 payload 에 병합된다(가입 귀속)', () => {
  const data = buildTrialPayload(
    { name: '김철수', investment: '500', phone: '010-0000-0000', broker: 'toss', agree: true },
    { utm_source: 'naver', utm_medium: 'cpc', utm_campaign: 'aug', referrer: 'https://naver.com', session_id: 's_abc' }
  );
  assert.equal(data.utm_source, 'naver');
  assert.equal(data.utm_medium, 'cpc');
  assert.equal(data.utm_campaign, 'aug');
  assert.equal(data.referrer, 'https://naver.com');
  assert.equal(data.session_id, 's_abc');
});

test('빈 UTM 키는 payload 에 실리지 않는다', () => {
  const data = buildTrialPayload(
    { name: '이영희', investment: '1000', phone: '010-1111-2222', broker: 'nh', agree: true },
    { utm_source: '', referrer: undefined }
  );
  assert.equal('utm_source' in data, false);
  assert.equal('referrer' in data, false);
});

test('유효성 검사: 정상 입력이면 null(통과)', () => {
  const data = buildTrialPayload(
    { name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true },
    {}
  );
  assert.equal(validate(data), null);
});

test('유효성 검사: 각 필수 항목 누락 시 안내 문구 반환', () => {
  const base = { name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true };
  const mk = (over) => validate(buildTrialPayload({ ...base, ...over }, {}));
  assert.match(mk({ name: '홍' }), /이름/);
  assert.match(mk({ investment: '' }), /투자금/);
  assert.match(mk({ phone: '123' }), /연락처/);
  assert.match(mk({ broker: '' }), /증권사/);
  assert.match(mk({ agree: false }), /동의/);
});

/* ── 랜딩 규칙 맥락 전달 (2026-08-25) ────────────────────────────────────────
   무료체험 페이지가 규칙을 '보여주기만' 하고 신청서에는 담지 않아, 상담원이 무엇을
   보고 온 사람인지 알 수 없던 문제를 고쳤다. 아래는 그 계약의 회귀 방지다. */

test('규칙 맥락이 payload 에 실린다 (숫자 칸은 숫자로)', () => {
  const data = buildTrialPayload(
    {
      name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true,
      rule: {
        rule_asset: 'stock', rule_entry: 'rsi', rule_exec: 'split', rule_risk: 'both',
        rule_strict: 'tight', rule_market: '005930', rule_market_name: '삼성전자',
        rule_days: '90', rule_hits: '4', rule_scan: '14', rule_from: 'scan',
      },
    },
    {}
  );
  assert.equal(data.rule_asset, 'stock');
  assert.equal(data.rule_market_name, '삼성전자');
  assert.equal(data.rule_from, 'scan');
  // ★숫자 칸은 반드시 number★ 문자열로 보내면 백엔드가 422 로 신청 전체를 막는다.
  assert.equal(data.rule_days, 90);
  assert.equal(data.rule_hits, 4);
  assert.equal(data.rule_scan, 14);
  assert.equal(typeof data.rule_days, 'number');
});

test('규칙 없이 온 신청은 규칙 키가 아예 실리지 않는다(빈 값 금지)', () => {
  const data = buildTrialPayload(
    { name: '김철수', investment: '500', phone: '010-0000-0000', broker: 'toss', agree: true },
    {}
  );
  ['rule_asset', 'rule_entry', 'rule_days', 'rule_hits', 'rule_market'].forEach((k) => {
    assert.equal(k in data, false);
  });
});

test('규칙 칸이 일부만 와도 온 것만 실린다(신청은 막지 않는다)', () => {
  const data = buildTrialPayload(
    {
      name: '이영희', investment: '1000', phone: '010-1111-2222', broker: 'upbit', agree: true,
      rule: { rule_asset: 'coin', rule_entry: 'macd', rule_hits: '0' },
    },
    {}
  );
  assert.equal(data.rule_asset, 'coin');
  assert.equal(data.rule_entry, 'macd');
  assert.equal('rule_days' in data, false);
  // hits 0 은 '신호가 한 번도 없었다' 는 사실이다. 빈 값과 달리 의미가 있지만,
  // 히든 필드가 '0' 문자열로 오므로 실린다 — 여기서는 그 경로만 확인한다.
  assert.equal(data.rule_hits, 0);
});

test('규칙 맥락이 있어도 기존 계약 키는 그대로다', () => {
  const data = buildTrialPayload(
    {
      name: '박민수', investment: '5000', phone: '010-3333-4444', broker: 'nh', agree: true,
      rule: { rule_asset: 'stock' },
    },
    { utm_source: 'naver', session_id: 'sid-1' }
  );
  assert.equal(data.full_name, '박민수');
  assert.equal(data.investment_amount, '5000');
  assert.equal(data.utm_source, 'naver');
  assert.equal(data.session_id, 'sid-1');
  assert.equal('rule' in data, false);   // 중간 객체가 그대로 새어 나가면 안 된다
});

test('봉 단위(일봉/주봉)가 payload 에 실린다', () => {
  const data = buildTrialPayload(
    {
      name: '최지우', investment: '2000', phone: '010-7777-8888', broker: 'upbit', agree: true,
      rule: { rule_entry: 'golden', rule_bar: 'week', rule_days: '365' },
    },
    {}
  );
  assert.equal(data.rule_bar, 'week');
  assert.equal(data.rule_days, 365);
});

/* ── 신청 직후 안내 (2026-08-25) ────────────────────────────────────────────
   성공하면 한 줄만 뜨고 폼이 비워져 막다른 길이었다. 전환의 가장 중요한 순간이다. */

test('showNextSteps 가 노출되어 있다', () => {
  const { showNextSteps } = require('../alpha-trial.js');
  assert.equal(typeof showNextSteps, 'function');
});

test('안내 요소가 없어도 크래시하지 않는다(구버전 페이지 호환)', () => {
  const { showNextSteps } = require('../alpha-trial.js');
  // document 가 없는 환경에서도 조용히 넘어가야 한다 — 신청 결과를 뒤집으면 안 된다.
  assert.doesNotThrow(() => showNextSteps(null));
});

/* ── 아이디 노출 (2026-11-15, Q-199) ──────────────────────────────────────────
   서버는 응답에 username 을 이미 담아 보내는데(`trial.py:131`) 이 화면이 그려 주지
   않아 고객이 제 아이디를 볼 자리가 0곳이었다. 가짜 DOM 으로 실제 토글을 못박는다
   (저장소에 DOM 러너가 없어 phone-rule.contract.test.mjs 와 같은 최소 흉내). */
function makeNextStepsDom() {
  const mkEl = () => ({ style: {}, textContent: '' });
  const box = mkEl();
  const usernameLine = mkEl();
  const usernameValue = mkEl();
  const byId = {
    'trial-next': box,
    'trial-next-username': usernameLine,
    'trial-next-username-value': usernameValue,
  };
  return {
    box, usernameLine, usernameValue,
    document: { getElementById: (id) => byId[id] || null },
  };
}

test('result.body.username 이 있으면 아이디 줄을 켜고 값을 그린다', () => {
  const { showNextSteps } = require('../alpha-trial.js');
  const dom = makeNextStepsDom();
  const prevDoc = globalThis.document;
  globalThis.document = dom.document;
  try {
    showNextSteps(null, '홍길동12345');
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
  assert.equal(dom.usernameValue.textContent, '홍길동12345');
  assert.equal(dom.usernameLine.style.display, 'list-item');
  assert.equal(dom.box.style.display, 'block');
});

test('result.body.username 이 없으면(빈 문자열·undefined) 아이디 줄 자체를 숨긴다(§178)', () => {
  const { showNextSteps } = require('../alpha-trial.js');
  const dom = makeNextStepsDom();
  const prevDoc = globalThis.document;
  globalThis.document = dom.document;
  try {
    showNextSteps(null, '');
    assert.equal(dom.usernameLine.style.display, 'none');
    assert.equal(dom.usernameValue.textContent, '', '빈 값인데 옛 값이 남아 있으면 거짓 정보다');

    showNextSteps(null, undefined);
    assert.equal(dom.usernameLine.style.display, 'none');
  } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
  }
});

/* ── 목표·손절 (2026-08-25) ────────────────────────────────────────────────
   랜딩이 '목표·손절' 이라고만 하고 숫자를 밝히지 않았다. 실제 기본은 +2% / -1.5% 다. */

test('목표 수익 %는 소수로 실린다(정수로 자르면 안 된다)', () => {
  const data = buildTrialPayload(
    { name: '홍', investment: '500', phone: '010-1111-2222', broker: 'kb', agree: true,
      rule: { rule_risk: 'both', rule_tp: '5', rule_gap: '30' } },
    {}
  );
  assert.equal(data.rule_tp, 5);
  assert.equal(typeof data.rule_tp, 'number');
  assert.equal(data.rule_gap, 30);
});

test('트레일링처럼 목표를 안 보내면 키가 실리지 않는다', () => {
  const data = buildTrialPayload(
    { name: '홍', investment: '500', phone: '010-1111-2222', broker: 'kb', agree: true,
      rule: { rule_risk: 'trailing' } },
    {}
  );
  assert.equal('rule_tp' in data, false);
  assert.equal(data.rule_risk, 'trailing');
});

/* ── 너무 빠른 제출 감지 (2026-09-06, 172회차) ────────────────────────────────
   trial.php 맨 위 PHP POST 핸들러의 "폼을 연 지 3초 안 제출은 막는다" 로직이
   실제 신청 경로(JS→백엔드 직행)에서는 죽어 있었다. readFormFields()가 이제
   _form_loaded 를 읽고, submittedTooFast()가 이걸 판정한다 — 그 회귀 방지. */

test('submittedTooFast 가 노출되어 있다', () => {
  const { submittedTooFast } = require('../alpha-trial.js');
  assert.equal(typeof submittedTooFast, 'function');
});

test('폼을 연 지 2초가 안 지났으면 너무 빠른 제출로 본다', () => {
  const { submittedTooFast } = require('../alpha-trial.js');
  const now = Math.floor(Date.now() / 1000);
  assert.equal(submittedTooFast(String(now)), true);
});

test('2초가 지났으면 막지 않는다', () => {
  const { submittedTooFast } = require('../alpha-trial.js');
  const now = Math.floor(Date.now() / 1000);
  assert.equal(submittedTooFast(String(now - 5)), false);
});

test('값이 없으면(옛 페이지 캐시 등) 절대 막지 않는다', () => {
  const { submittedTooFast } = require('../alpha-trial.js');
  assert.equal(submittedTooFast(''), false);
  assert.equal(submittedTooFast(undefined), false);
  assert.equal(submittedTooFast('0'), false);
});

/* ── 제출 시각을 서버에도 싣는다 (2026-10-18, BACKLOG P00 조각 ④) ────────────
   판정은 위 submittedTooFast() 가 브라우저에서 이미 하지만, API 주소를 바로
   두드리는 요청은 그 판정을 건너뛴다. 서버(`lead_spam_guard.enforce_submit_timing`)
   가 실제 방어를 하려면 이 값이 payload 에 실려야 한다 — 그 회귀 방지. */

test('폼을 연 시각이 payload 의 form_loaded 로 실린다', () => {
  const data = buildTrialPayload(
    { name: '홍', investment: '500', phone: '010-1111-2222', broker: 'kb', agree: true,
      formLoaded: '1700000000' },
    {}
  );
  assert.equal(data.form_loaded, 1700000000);
  assert.equal(typeof data.form_loaded, 'number');
});

test('값이 없으면(칸이 없는 옛 페이지 등) form_loaded 를 안 싣는다', () => {
  const data = buildTrialPayload(
    { name: '홍', investment: '500', phone: '010-1111-2222', broker: 'kb', agree: true },
    {}
  );
  assert.equal('form_loaded' in data, false);
});

test('0 이거나 숫자로 못 읽는 값도 안 싣는다', () => {
  for (const bad of ['', '0', 'not-a-number', undefined]) {
    const data = buildTrialPayload(
      { name: '홍', investment: '500', phone: '010-1111-2222', broker: 'kb', agree: true,
        formLoaded: bad },
      {}
    );
    assert.equal('form_loaded' in data, false, `formLoaded=${bad} 인데 실렸다`);
  }
});

/* ── 오류 메시지 추출 (2026-09-11, 182회차) ───────────────────────────────────
   FastAPI HTTPException은 `{"detail": "..."}`로 오는데(curl로 실측 확인) 기존
   코드는 존재하지 않는 `message` 필드만 읽어, "이미 무료체험을 신청한
   전화번호입니다." 같은 trial.py의 실제 안내가 한 번도 화면에 못 뜨고 매번
   "서버 오류가 발생했습니다"로 뭉개졌다. */

test('extractErrorMessage 가 노출되어 있다', () => {
  const { extractErrorMessage } = require('../alpha-trial.js');
  assert.equal(typeof extractErrorMessage, 'function');
});

test('detail 이 문자열이면 그대로 쓴다(백엔드 실제 응답 형태)', () => {
  const { extractErrorMessage } = require('../alpha-trial.js');
  assert.equal(
    extractErrorMessage({ detail: '이미 무료체험을 신청한 전화번호입니다.' }, '폴백'),
    '이미 무료체험을 신청한 전화번호입니다.'
  );
});

test('detail 이 배열이면(422 검증 오류) 원문을 보여주지 않고 폴백을 쓴다', () => {
  const { extractErrorMessage } = require('../alpha-trial.js');
  assert.equal(
    extractErrorMessage({ detail: [{ type: 'missing', loc: ['body', 'phone'], msg: 'Field required' }] }, '폴백'),
    '폴백'
  );
});

test('message 필드만 있어도(과거 호환) 읽는다', () => {
  const { extractErrorMessage } = require('../alpha-trial.js');
  assert.equal(extractErrorMessage({ message: '레거시 메시지' }, '폴백'), '레거시 메시지');
});

test('body 가 없거나 둘 다 없으면 폴백을 쓴다', () => {
  const { extractErrorMessage } = require('../alpha-trial.js');
  assert.equal(extractErrorMessage(null, '폴백'), '폴백');
  assert.equal(extractErrorMessage({}, '폴백'), '폴백');
});

/* ── 허니팟(BACKLOG P00 조각 ②, 2026-09-11) ────────────────────────────────
   trial.php 의 히든 칸 `website_url` 은 사람이 볼 수 없다. 이 파일은 그 값을
   ★판정하지 않고 실어 보내기만★ 한다 — 막을지는 서버가 정한다.
   여기서 못박는 것은 두 가지다: ⑴ 빈 값을 보내지 않는다(옛 payload 와 같은 모양),
   ⑵ 값이 있으면 백엔드 계약 키(`website_url`)로 실린다. */
test('허니팟이 비어 있으면 payload 에 칸 자체가 없다', () => {
  const data = buildTrialPayload(
    { name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true },
    {}
  );
  assert.equal('website_url' in data, false);
});

test('허니팟이 공백뿐이어도 싣지 않는다(사람을 막지 않는다)', () => {
  const data = buildTrialPayload(
    { name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true, websiteUrl: '   ' },
    {}
  );
  assert.equal('website_url' in data, false);
});

test('허니팟에 값이 차 있으면 website_url 키로 그대로 실린다(판정은 서버가 한다)', () => {
  const data = buildTrialPayload(
    { name: '홍길동', investment: '3000', phone: '010-1234-5678', broker: 'kiwoom', agree: true, websiteUrl: ' http://spam.example ' },
    {}
  );
  assert.equal(data.website_url, 'http://spam.example');
  // 실어 보내기만 한다 — 이 파일이 제출을 막지 않는다.
  assert.equal(validate(data), null);
});
