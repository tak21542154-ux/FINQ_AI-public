/**
 * phone-rule.contract.test.mjs — 전화번호 규칙이 **다섯 곳에서 같은 답을 내는가**
 *
 * ★왜 있나(2026-09-11)★ 서버가 `enforce_phone()` 으로 `^010-\d{4}-\d{4}$` 밖의
 * 번호를 422 로 거절하기 시작한 뒤(`c503d29b5`), 홈페이지 신청 폼 **넷 중 셋**은
 * 같은 정규식을 브라우저에서도 봐서 고객에게 즉시 알려 주는데 무료체험 신청서
 * 하나만 `/^[\d\-+\s]{9,15}$/` 로 느슨했다. 그래서 `010-123-4567` 같은 번호는
 * 화면이 통과시키고 — 서버가 잠들어 있으면 최대 2분을 기다린 뒤 — 422 로 끝났다.
 *
 * 같은 누락이 이 저장소에서 반복된 적이 있다(허니팟: trial·consult 만 고치고
 * experience·consultant 를 빠뜨림 → `②′`). 그래서 손으로 세지 않고 **파일을
 * 직접 읽어** 다섯 곳을 견준다. 신청 폼이 하나 늘면 아래 목록에도 늘어야 한다.
 *
 * 실행: node --test "_homepage_cafe24/js/__tests__/*.test.mjs"   (외부 의존 0)
 * (★디렉터리 모드 `node --test _homepage_cafe24/js/__tests__/`(끝 슬래시 포함)는
 *  Node 24 에서 디렉터리 자체를 require() 하려다 깨진다 — BACKLOG `ᵈʳᵛ-ⁿᵒᵈᵉᵈⁱʳᵗᵉˢᵗ`.
 *  글롭으로 파일을 나열해 주면 92/92 초록이다.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { validate, PHONE_RE, PHONE_MESSAGE, phoneFieldNotice,
        PHONE_FORMAT_NOTICE, PHONE_NON_MOBILE_NOTICE } = require('../alpha-trial.js');

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..');           // FINQ_AI/
const read = (rel) => readFileSync(resolve(REPO, rel), 'utf8');

/* 서버가 진짜 규칙이다 — 나머지는 그것을 따라간다. */
const SERVER_GUARD = 'alpha-backend/app/services/lead_spam_guard.py';

/* 하이픈 넣기 규칙의 한 벌이 사는 자리. */
const SHARED_JS = '_homepage_cafe24/js/alpha-trial.js';

/* 브라우저에서 같은 규칙을 보는 신청 경로. ★폼이 늘면 여기에도 늘어야 한다★ */
const BROWSER_FORMS = [
  { label: '무료체험(trial.php)', file: '_homepage_cafe24/js/alpha-trial.js' },
  { label: '1:1 상담(consult.php)', file: '_homepage_cafe24/consult.php' },
  { label: '체험신청(doc/experience.php)', file: '_homepage_cafe24/doc/experience.php' },
  { label: '컨설턴트(doc/consultant.php)', file: '_homepage_cafe24/doc/consultant.php' },
];

/* ★하이픈 넣기의 «주인»을 찾아 준다★ (192회차)
   폼이 제 인라인 핸들러를 들고 있으면 그 파일이 주인이고, 칸에 `data-phone-format`
   표식이 붙어 있으면 주인은 `js/alpha-trial.js` 의 `normalizePhoneInput()` 한 벌이다.
   아래 두 계약(«자르지 않는다»·«82 를 되돌린다»)은 폼마다 **주인의 소스**에서
   세야 한다 — 사본이 한 벌로 모였다고 계약이 느슨해지면 안 된다. */
function hyphenRuleSource(폼) {
  const markup = stripBlockComments(read(폼.file)).replace(/<!--[\s\S]*?-->/g, '');
  /* ★주석까지 세면 안 된다★ 공용 파일의 주석은 옛 `slice(7, 11)` 을 «왜 버렸는지»
     적어 두고 있어서, 안 지우면 그 글자가 계약을 깬다. */
  if (markup.includes('data-phone-format')) return stripBlockComments(read(SHARED_JS));
  return markup;
}

/* 서버 파일에서 PHONE_RE 의 패턴 문자열을 그대로 뽑는다(지어내지 않는다). */
function serverPattern() {
  const m = read(SERVER_GUARD).match(/^PHONE_RE\s*=\s*re\.compile\(r"([^"]+)"\)/m);
  assert.ok(m, `${SERVER_GUARD} 에서 PHONE_RE 를 못 찾았다 — 이름이 바뀌었으면 이 테스트도 같이 고쳐라`);
  return m[1];
}

test('서버 PHONE_RE 를 읽을 수 있다', () => {
  assert.equal(serverPattern(), '^010-\\d{4}-\\d{4}$');
});

test('브라우저 네 경로가 모두 서버와 같은 정규식을 쓴다', () => {
  const pattern = serverPattern();
  // JS 리터럴로 적힌 같은 정규식: /^010-\d{4}-\d{4}$/
  const literal = `/${pattern}/`;
  for (const form of BROWSER_FORMS) {
    const src = read(form.file);
    assert.ok(
      src.includes(literal),
      `${form.label} (${form.file}) 이 서버와 같은 ${literal} 을 쓰지 않는다 — ` +
      '한쪽만 바꾸면 고객이 다 적은 뒤에야 서버에서 튕긴다'
    );
  }
});

/* ── 다섯 번째 폼: 그누보드 온라인 상담 게시판 스킨 (2026-09-11, 188회차) ──────
 * 위 `BROWSER_FORMS` 넷은 **전부 모듈/인라인 JS 정규식**이라 한 표에서 센다.
 * 이 폼은 꼴이 다르다 — 판정이 HTML5 `pattern` 속성 하나뿐이고, 제출이 그누보드
 * `bbs/write_update.php` 로 바로 가서 **서버 `enforce_phone()` 을 아예 안 거친다.**
 * 그래서 이 `pattern` 이 유일한 문지기인데 혼자 느슨했다:
 * `^01[016789]-?\d{3,4}-?\d{4}$` 는 `011-234-5678`·`010-123-4567` 을 통과시켰다.
 * ★표 밖에 있었다는 것 자체가 병이다★ `②′`(폼을 빠뜨림)와 같은 뿌리이므로,
 * 손으로 세지 않게 여기서 **서버 패턴에서 직접 만들어** 견준다(지어내지 않는다).
 * 하이픈만 선택(`-?`)인 이유는 이 폼에 하이픈 자동삽입이 없어서다 —
 * 아래 마지막 테스트가 「받아들이는 번호의 집합이 서버와 같은가」를 따로 센다. */
const BOARD_SKIN = '_homepage_cafe24/skin/board/res_online/write.skin.php';

/* 서버 패턴의 하이픈만 선택으로 바꾼 것 = 이 폼이 써야 할 pattern */
const boardPattern = () => serverPattern().replace(/-/g, '-?');

test('게시판 스킨의 pattern 이 서버 규칙에서 «만들어진» 그것이다', () => {
  const src = read(BOARD_SKIN);
  assert.ok(
    src.includes(`pattern="${boardPattern()}"`),
    `${BOARD_SKIN} 의 pattern 이 서버 규칙과 갈렸다 — 기대: pattern="${boardPattern()}"`
  );
});

test('게시판 스킨이 받아들이는 번호의 집합이 서버와 «같다»', () => {
  const board  = new RegExp(boardPattern());
  const server = new RegExp(serverPattern());
  const cases = [
    '010-1234-5678',   // 정상
    '01012345678',     // 하이픈 없음 — 이 폼은 받는다(자동삽입이 없다)
    '010-123-4567',    // 한 자리 모자람 — 옛 pattern 은 통과시켰다
    '011-234-5678',    // 2021년에 사라진 01X — 옛 pattern 은 통과시켰다
    '016-1234-5678',   // 같은 뿌리
    '02-1234-5678',    // 사무실 번호
    '010-1234-56789',  // 한 자리 많음
    '',                // 빈 값
  ];
  /* 이 테스트의 «유일한» 허용 차이는 하이픈이다. `normalizePhoneInput()` 은 못 쓴다 —
     그 함수는 11자리를 넘는 값을 **잘라 내서**(`slice(0,11)`) `010-1234-56789` 를
     정상 번호로 둔갑시킨다(이 테스트가 잡아냈다). 여기서는 자르지 않고 **11자리
     숫자만** 3-4-4 로 끼워 본다 — 숫자를 새로 짓거나 버리지 않는다. */
  const hyphenate = (v) => (/^\d{11}$/.test(v)
    ? `${v.slice(0, 3)}-${v.slice(3, 7)}-${v.slice(7)}` : v);

  for (const phone of cases) {
    assert.equal(
      board.test(phone), server.test(hyphenate(phone)),
      `게시판과 서버의 판정이 갈린다: "${phone}"`
    );
  }
});

test('게시판 스킨도 칸 아래에서 «치는 중에» 알려 준다 — 규칙 사본을 늘리지 않고', () => {
  const src = read(BOARD_SKIN);
  assert.ok(src.includes('data-phone-notice="wr_1-notice"'),
    `${BOARD_SKIN} 의 전화번호 칸에 data-phone-notice 가 없다`);
  assert.ok(src.includes('id="wr_1-notice"'),
    `${BOARD_SKIN} 에 칸 아래 한 줄을 적을 자리가 없다`);
  assert.ok(/<script src="\/js\/alpha-trial\.js/.test(src),
    `${BOARD_SKIN} 이 공용 판정(js/alpha-trial.js)을 부르지 않는다 — ` +
    '부르지 않으면 규칙 사본을 하나 더 짓게 된다');
  /* 정규식 리터럴을 자기 손으로 적었다면 사본이 는 것이다 */
  assert.ok(!stripBlockComments(src).includes(`/${serverPattern()}/`),
    `${BOARD_SKIN} 이 규칙 사본을 새로 적었다 — 공용 한 벌을 불러 써라`);
});

/* 주석은 실행되지 않는다 — 옛 규칙을 «왜 바꿨는지» 적어 둔 설명까지 걸리면
   기록을 지우게 된다. 그래서 블록 주석을 털어 낸 뒤 본다. */
const stripBlockComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '');

test('느슨했던 옛 정규식이 어느 신청 경로에서도 «실행되지» 않는다', () => {
  for (const form of BROWSER_FORMS) {
    assert.ok(
      !stripBlockComments(read(form.file)).includes('{9,15}'),
      `${form.label} 에 옛 느슨한 검사가 살아 있다`
    );
  }
});

test('무료체험 폼이 서버와 같은 답을 낸다 — 거절되는 값은 전부 서버도 거절하던 값이다', () => {
  const server = new RegExp(serverPattern());
  const cases = [
    '010-1234-5678',   // 정상
    '010-0000-0000',   // 정상
    '010-123-4567',    // 한 자리 모자람 — 옛 검사는 통과시켰다
    '011-234-5678',    // 011 — 옛 검사는 통과시켰다
    '02-1234-5678',    // 사무실 번호 — 옛 검사는 통과시켰다
    '01012345678',     // 하이픈 없음
    '010-1234-56789',  // 한 자리 많음
    '',                // 빈 값
  ];
  for (const phone of cases) {
    const frontOk = PHONE_RE.test(phone.trim());
    assert.equal(frontOk, server.test(phone.trim()), `판정이 갈린다: "${phone}"`);
  }
});

test('validate() 가 서버가 422 를 낼 번호를 그 자리에서 잡는다', () => {
  const base = {
    full_name: '홍길동', investment_amount: '3000',
    broker: 'kiwoom', agree: true,
  };
  assert.equal(validate({ ...base, phone: '010-1234-5678' }), null);
  for (const bad of ['010-123-4567', '011-234-5678', '02-1234-5678', '01012345678']) {
    assert.equal(validate({ ...base, phone: bad }), PHONE_MESSAGE, `"${bad}" 를 통과시켰다`);
  }
});

test('막힌 분에게 빠져나갈 길을 준다(§178) — 서버 422 문구와 같은 안내(2026-10-18: 대표전화 대신 상담신청)', () => {
  const serverDetail = read(SERVER_GUARD);
  assert.ok(serverDetail.includes('고객센터로 문의해 주세요(consult.php)'),
    '서버 422 문구에서 다음 걸음(상담신청) 안내가 사라졌다 — 막다른 길이 된다');
  assert.ok(PHONE_MESSAGE.includes('고객센터로 문의해 주세요(consult.php)'),
    '화면 문구에 다음 걸음 안내가 없다 — 막다른 길이 된다');
  /* ★주석까지는 안 센다★ 번호를 뗀 사유를 적은 설명 주석(§178 기록)에는 옛 번호
     "1833-2018"가 남아 있어도 된다 — 여기서 세는 것은 실제로 나가는 문구뿐이다. */
  assert.ok(!PHONE_MESSAGE.includes('1833-2018'),
    '옛 대표번호(1833-2018)가 화면 문구에 남아 있다 — 토니 지시로 제품 전역에서 치웠다');
  assert.ok(PHONE_MESSAGE.includes('010-1234-5678'), '화면 문구에 형식 예시가 없다');
});

/* ── 칸 아래 한 줄 — 「다 채우고 눌러야 안다」를 없앤 자리 ────────────────────
 * ★막는 판정은 한 글자도 안 바뀌었다★ 아래 테스트가 못박는 것은 두 가지다.
 *   ⑴ 이 한 줄이 **말을 거는 값**은 전부 이미 `validate()` 가 거절하던 값이다
 *      (없던 거절을 만들지 않는다).
 *   ⑵ **아직 치는 중인 값**에는 말을 걸지 않는다(경고가 늘 서 있으면 안 읽힌다).
 */

test('통과하는 번호에는 아무 말도 하지 않는다', () => {
  assert.equal(phoneFieldNotice('010-1234-5678'), null);
  assert.equal(phoneFieldNotice(' 010-0000-0000 '), null, '앞뒤 공백은 서버와 같게 턴다');
  assert.equal(phoneFieldNotice(''), null, '빈 칸은 required 가 말한다 — 겹쳐 말하지 않는다');
});

test('아직 치는 중인 값을 나무라지 않는다', () => {
  assert.equal(phoneFieldNotice('0'), null);
  assert.equal(phoneFieldNotice('01'), null, '010 인지 아직 가를 수 없다');
  assert.equal(phoneFieldNotice('010'), null);
  assert.equal(phoneFieldNotice('010-123'), null);
  assert.equal(phoneFieldNotice('010-1234-5'), null, '9자리 — 덜 친 것이다');
});

test('010 이 아님이 확실해지면 빠져나갈 길을 함께 적는다(§178)', () => {
  const both = `${PHONE_FORMAT_NOTICE} ${PHONE_NON_MOBILE_NOTICE}`;
  assert.equal(phoneFieldNotice('011-234-5678'), both);
  assert.equal(phoneFieldNotice('02-1234-5678'), both);
  assert.ok(phoneFieldNotice('02-1234-5678').includes('consult.php'));
});

test('010 인데 형식이 끝내 아니면 형식만 말한다 — 상담신청 안내는 이분 이야기가 아니다', () => {
  assert.equal(phoneFieldNotice('010-1234-567'), PHONE_FORMAT_NOTICE);
  assert.equal(phoneFieldNotice('010-1234-56789'), PHONE_FORMAT_NOTICE);
  assert.ok(!phoneFieldNotice('010-1234-567').includes('consult.php'));
});

test('두 문장을 이은 것이 종전 PHONE_MESSAGE 와 글자까지 같다', () => {
  assert.equal(`${PHONE_FORMAT_NOTICE} ${PHONE_NON_MOBILE_NOTICE}`, PHONE_MESSAGE);
});

test('★없던 거절을 만들지 않는다★ 말을 거는 값은 전부 validate() 도 거절하던 값이다', () => {
  const base = { full_name: '홍길동', investment_amount: '3000', broker: 'kiwoom', agree: true };
  const probes = [
    '010-1234-5678', '010-0000-0000', '01012345678', '010-1234-567', '010-1234-56789',
    '011-234-5678', '02-1234-5678', '010-123-4567', '010', '010-1234-5', '', '  ',
  ];
  for (const phone of probes) {
    if (phoneFieldNotice(phone) === null) continue;
    assert.equal(
      validate({ ...base, phone }), PHONE_MESSAGE,
      `"${phone}" 는 칸 아래에서 말을 거는데 validate() 는 통과시킨다 — 없던 거절을 만들었다`
    );
  }
});

test('trial.php 가 그 한 줄을 그릴 칸을 들고 있고, 스크립트가 그 칸을 채운다', () => {
  const php = read('_homepage_cafe24/trial.php');
  assert.ok(php.includes('id="trial-phone-notice"'), 'trial.php 에 칸이 없으면 한 줄이 어디에도 안 그려진다');
  assert.ok(/aria-live="polite"/.test(php), '읽어 주는 표시가 없으면 스크린리더 사용자에게는 없는 줄이다');

  const js = read('_homepage_cafe24/js/alpha-trial.js');
  assert.ok(js.includes("getElementById('trial-phone-notice')"), '스크립트가 그 칸을 안 찾는다');
  assert.ok(/paintPhoneNotice\(phoneNote, phoneInput\.value\)/.test(js), '스크립트가 판정을 안 부른다');
});

/* ── 나머지 신청 폼도 같은 한 줄을 쓴다 — ★사본을 늘리지 않고★ ──────────────
 * ★③‴ᵃ¹ 이 「집기 전에 재라」고 한 것을 재고 골랐다★ `consult.php` 의 인라인
 * 스크립트에 `phoneFieldNotice()` 를 베끼면 전화번호 규칙 사본이 하나 더 는다.
 * 대신 그 페이지가 `js/alpha-trial.js` 를 그대로 불러 쓴다 — 아래 첫 테스트가
 * 「무료체험 폼이 아닌 페이지에서 이 파일이 제출 경로에 손대지 않는가」를
 * **가짜 DOM 으로 실제로 돌려** 못박는다(저장소에 DOM 러너가 없어 최소한으로 짓는다).
 */

/* 최소 가짜 DOM — 이 파일이 쓰는 것만 흉내낸다(외부 의존 0). */
function makeDom({ inputValue = '', noticeId = 'n', wireNotice = true, wireFormat = false } = {}) {
  const mkEl = (attrs = {}) => ({
    value: inputValue, textContent: '', className: '', style: {}, attrs,
    _on: {},
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    addEventListener(ev, fn) { (this._on[ev] = this._on[ev] || []).push(fn); },
    fire(ev) { (this._on[ev] || []).forEach((fn) => fn.call(this, {})); },
  });
  const inputAttrs = {};
  if (wireNotice) inputAttrs['data-phone-notice'] = noticeId;
  if (wireFormat) inputAttrs['data-phone-format'] = '';
  const input = mkEl(inputAttrs);
  const notice = mkEl();
  const byId = { [noticeId]: notice };
  return {
    input,
    notice,
    document: {
      readyState: 'complete',
      getElementById: (id) => byId[id] || null,
      querySelectorAll: (sel) => {
        if (sel === 'input[data-phone-notice]') return wireNotice ? [input] : [];
        if (sel === 'input[data-phone-format]') return wireFormat ? [input] : [];
        return [];
      },
      addEventListener() {},
    },
  };
}

/* 부팅 시점(`typeof document`)을 보는 파일이라, 가짜 DOM 을 깔고 «새로» 읽어야
   실제 부팅 경로가 돈다 — require 캐시를 지운다. */
function loadWithDom(dom) {
  const path = require.resolve('../alpha-trial.js');
  delete require.cache[path];
  const prevDoc = globalThis.document;
  globalThis.document = dom.document;
  try { return require(path); } finally {
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    delete require.cache[path];
  }
}

test('무료체험 폼이 없는 페이지에서 이 파일은 제출 경로에 아무 일도 하지 않는다', () => {
  const dom = makeDom({ inputValue: '011-234-5678' });
  /* #alpha-trial-form 이 없다 → getElementById 는 전화 칸 말고는 전부 null */
  assert.doesNotThrow(() => loadWithDom(dom), 'init() 이 조용히 빠지지 않고 터진다');
  /* 그런데 칸 아래 한 줄은 그려졌다 — 이 파일을 부르는 이유가 그것이다 */
  assert.equal(dom.notice.textContent, PHONE_MESSAGE);
  assert.equal(dom.notice.style.display, 'block');
});

test('data-phone-notice 가 없으면 어떤 칸도 건드리지 않는다', () => {
  const dom = makeDom({ inputValue: '011-234-5678', wireNotice: false });
  loadWithDom(dom);
  assert.equal(dom.notice.textContent, '', '표시를 안 붙인 페이지에 멋대로 글을 쓴다');
});

test('★거짓 경고를 안 낸다★ 그 페이지의 하이픈 넣기보다 먼저 돌아도 답이 같다', () => {
  /* consult.php 는 자기 `input` 핸들러로 하이픈을 넣는다. 등록 순서에 따라
     우리가 «01012345678»(하이픈 전)을 볼 수 있는데, 그건 바르게 친 번호다. */
  const dom = makeDom({ inputValue: '01012345678' });
  loadWithDom(dom);
  assert.equal(dom.notice.textContent, '', '바르게 친 번호에 경고를 냈다');
  assert.equal(dom.notice.style.display, 'none');
});

test('치는 중에(input) · 칸을 떠날 때(blur) 둘 다 다시 그린다', () => {
  const dom = makeDom({ inputValue: '' });
  loadWithDom(dom);
  assert.equal(dom.notice.textContent, '', '빈 칸에는 말을 걸지 않는다');

  dom.input.value = '011-2';
  dom.input.fire('input');
  assert.equal(dom.notice.textContent, PHONE_MESSAGE, '010 이 아님이 확실한데 말이 없다');

  dom.input.value = '010-1234-5678';
  dom.input.fire('blur');
  assert.equal(dom.notice.textContent, '', '바르게 고쳤는데 경고가 안 사라진다');
  assert.equal(dom.notice.style.display, 'none');
});

/* ── 187회차: `doc/` 두 폼도 같은 한 벌을 불러 쓴다 ──────────────────────────
 * ★집기 전에 쟀다★ 두 페이지는 `<script src=` 가 0건(전부 인라인)이었지만,
 * `/css/alpha-custom.css` 를 절대경로로 이미 부르고 `inc/footer.php:84` 가 이
 * 페이지들 아래에서 `/js/finq-track.js` 를 같은 꼴로 부른다 — `/js/…` 는 돈다.
 * 아래는 네 폼이 **같은 배선**을 쓰는지 한 표로 센다(다음에 폼이 늘면 여기 한 줄). */
const 칸아래한줄_붙은_폼 = [
  { label: '1:1 상담(consult.php)', file: '_homepage_cafe24/consult.php', notice: 'consult-phone-notice' },
  { label: '체험신청(doc/experience.php)', file: '_homepage_cafe24/doc/experience.php', notice: 'exp-phone-notice' },
  { label: '컨설턴트(doc/consultant.php)', file: '_homepage_cafe24/doc/consultant.php', notice: 'c-phone-notice' },
];

for (const 폼 of 칸아래한줄_붙은_폼) {
  test(`${폼.label} 도 칸 아래에서 알려 준다 — 규칙 사본은 늘지 않았다`, () => {
    const php = read(폼.file);
    assert.ok(new RegExp(`data-phone-notice="${폼.notice}"`).test(php), '전화 칸에 표시가 없다 — 배선이 안 걸린다');
    assert.ok(php.includes(`id="${폼.notice}"`), '그릴 칸이 없으면 한 줄이 어디에도 안 그려진다');
    assert.ok(new RegExp(`id="${폼.notice}"[^>]*aria-live="polite"`).test(php), '읽어 주는 표시가 없다');
    assert.ok(/<script src="\/js\/alpha-trial\.js\?v=/.test(php), '한 벌을 불러 쓰지 않으면 배선이 안 돈다');
    assert.ok(/\.field-hint\.warn/.test(php), '경고색 규칙이 없으면 한 줄이 안 보인다');

    /* ★사본이 늘지 않았음을 센다★ 이 페이지에 판정 함수를 «베끼면» 여기서 깨진다.
       주석은 실행되지 않으므로 HTML·블록 주석을 털어 낸 뒤 본다. */
    const code = stripBlockComments(php).replace(/<!--[\s\S]*?-->/g, '');
    assert.ok(!code.includes('phoneFieldNotice'), `${폼.label} 가 판정을 따로 베꼈다 — 규칙이 또 갈라진다`);
    /* ★예전엔 대표전화(1833-2018)로는 못 셌다★ consult.php 가 그 번호를 «전화 상담»
       뱃지로 따로 들고 있었기 때문이다. 2026-10-18 그 뱃지를 치웠으니 이제는
       상관없지만, 문구 사본 여부는 여전히 두 번째 문장으로만 센다. */
    assert.ok(!code.includes('휴대폰 번호가 아닌 연락처로'), `${폼.label} 가 안내 문구를 베꼈다 — 서버와 갈라질 자리다`);
  });
}

test('normalizePhoneInput() 은 판정을 바꾸지 않는다 — 표기만 맞춘다', () => {
  const { normalizePhoneInput } = require('../alpha-trial.js');
  assert.equal(normalizePhoneInput('01012345678'), '010-1234-5678');
  assert.equal(normalizePhoneInput('010-1234-5678'), '010-1234-5678', '이미 맞는 값은 그대로다');
  assert.equal(normalizePhoneInput('+82 10-1234-5678'), '010-1234-5678', '국제번호로 없던 번호를 만들지 않는다');
  assert.equal(normalizePhoneInput('010-1234-56789'), '010-1234-56789',
    '★한 자를 더 친 번호를 잘라 «다른 사람의 번호»로 만들지 않는다★');
  /* 서버가 거절하던 값은 되돌린 뒤에도 그대로 거절된다(없던 통과를 만들지 않는다) */
  for (const bad of ['011-234-5678', '02-1234-5678', '010-123-4567']) {
    assert.notEqual(phoneFieldNotice(normalizePhoneInput(bad)), null, `"${bad}" 가 조용히 통과했다`);
  }
});

/* ── 한 자를 더 친 번호를 «조용히» 지우지 않는다 ──────────────────────────────
 * ★왜 있나(2026-09-11, 190회차)★ 다섯 폼의 하이픈 자동삽입은 모두 `slice(7, 11)`
 * 로 **잘랐다.** 그래서 `010-1234-56789` 를 친 분의 칸이 `010-1234-5678` 이라는
 * 판정을 통과하는 **다른 번호**로 바뀌고, 칸 아래 한 줄도 제출 검사도 서버도
 * 아무 말을 안 했다 — 잘못 친 줄 모른 채 신청이 떠나고 전화는 오지 않는다.
 * 자를 이유로 적혀 있던 「maxlength 밖」은 사실이 아니었다: 다섯 폼 전부
 * `maxlength` 가 15 이상이고 `010-1234-56789` 는 14자다(아래에서 직접 센다). */
test('★친 자리를 버리지 않는다★ 12자리를 쳐도 11자리 다른 번호가 되지 않는다', () => {
  const { normalizePhoneInput } = require('../alpha-trial.js');
  const over = normalizePhoneInput('010123456789');
  assert.equal(over, '010-1234-56789', '한 자가 조용히 사라졌다');
  assert.notEqual(phoneFieldNotice(over), null,
    '한 자를 더 친 분이 칸 아래에서 아무 말도 못 듣는다');
  /* 바르게 친 분에게는 종전과 한 글자도 같다 */
  assert.equal(normalizePhoneInput('01012345678'), '010-1234-5678');
  assert.equal(phoneFieldNotice(normalizePhoneInput('01012345678')), null);
});

test('★사본이 갈라지지 않았다★ 폼 넷의 하이픈 넣기 중 «자르는» 것이 하나도 없다', () => {
  for (const 폼 of BROWSER_FORMS) {
    const code = hyphenRuleSource(폼);
    assert.ok(!/slice\(\s*7\s*,\s*11\s*\)/.test(code),
      `${폼.label} 가 12자리를 11자리로 잘라 다른 번호를 만든다`);
  }
});

/* ── 국제번호(+82)로 저장해 둔 연락처를 «없는 번호»로 만들지 않는다 ──────────
 * ★왜 있나(2026-09-11, 191회차)★ 161회차가 `alpha-trial.js` 와 `consult.php` 에만
 * 「82 되돌리기」를 넣고 끝냈다. `doc/` 두 폼에는 그 줄이 **0건**이라, 연락처를
 * 국제번호로 저장해 둔 분이 `+82 10-1234-5678` 을 붙여넣으면 칸이
 * `821-0123-45678` 로 바뀌었다(실측). 게다가 칸 아래 한 줄은 **아무 말도 안
 * 한다** — 공용 `phoneFieldNotice()` 가 판정 전에 82 를 되돌려 보기 때문이다.
 * 그래서 바르게 붙여넣은 분이 [신청] 을 눌러서야 「형식이 올바르지 않습니다」를
 * 듣는다. 같은 붙여넣기가 무료체험·1:1 상담에서는 그냥 됐다 — 폼마다 답이 갈렸다. */
test('★사본이 갈라지지 않았다★ 폼 넷이 모두 국제번호 "82" 를 되돌린다', () => {
  for (const 폼 of BROWSER_FORMS) {
    const code = hyphenRuleSource(폼);
    assert.ok(/slice\(\s*0\s*,\s*2\s*\)\s*===\s*'82'/.test(code),
      `${폼.label} 가 "+82 10-…" 을 되돌리지 않는다 — 붙여넣은 분의 번호가 "821-…" 이 된다`);
    assert.ok(/charAt\(\s*2\s*\)\s*===\s*'1'/.test(code),
      `${폼.label} 의 82 되돌리기에 「뒤가 1(01x)일 때만」이라는 조건이 없다 — 다른 나라 번호까지 건드린다`);
  }
});

/* 왜 칸에서 고쳐야 하나 — 칸 아래 한 줄은 이 고장을 «가려 준다»(실측한 것을 못박는다). */
test('칸 아래 한 줄은 "821-0123-45678" 을 못 잡는다 — 그래서 칸에서 되돌려야 한다', () => {
  const { normalizePhoneInput } = require('../alpha-trial.js');
  assert.equal(phoneFieldNotice(normalizePhoneInput('821-0123-45678')), null,
    '이 값이 경고를 받았다면 위 폼 수정의 이유가 달라진다 — 재고 고쳐라');
  /* 되돌린 뒤에는 네 폼 모두 서버가 받는 값이 된다 */
  assert.equal(normalizePhoneInput('+82 10-1234-5678'), '010-1234-5678');
  assert.ok(new RegExp(serverPattern()).test(normalizePhoneInput('+82 10-1234-5678')));
});

test('자르지 않아도 되는 근거 — 다섯 칸의 maxlength 가 14자 이상이다', () => {
  /* `010-1234-56789` = 14자. 이보다 좁은 칸이 있으면 안 자른 값이 칸에 안 들어간다. */
  const 칸 = [
    { label: '무료체험(trial.php)', file: '_homepage_cafe24/trial.php', id: 'trial-phone' },
    { label: '1:1 상담(consult.php)', file: '_homepage_cafe24/consult.php', id: 'consult-phone' },
    { label: '체험신청(doc/experience.php)', file: '_homepage_cafe24/doc/experience.php', id: 'exp-phone' },
    { label: '컨설턴트(doc/consultant.php)', file: '_homepage_cafe24/doc/consultant.php', id: 'c-phone' },
    { label: '온라인 상담 게시판(write.skin.php)',
      file: '_homepage_cafe24/skin/board/res_online/write.skin.php', id: 'wr_1' },
  ];
  for (const c of 칸) {
    const src = read(c.file);
    const i = src.indexOf(`id="${c.id}"`);
    assert.ok(i >= 0, `${c.label} 의 전화번호 칸(id="${c.id}")을 못 찾았다`);
    /* 그 `<input ...>` 한 덩이 안에서만 센다 */
    const tag = src.slice(src.lastIndexOf('<input', i), src.indexOf('>', i) + 1);
    const m = tag.match(/maxlength="(\d+)"/);
    assert.ok(m, `${c.label} 의 칸에 maxlength 가 없다 — 안 자르면 끝없이 들어간다`);
    assert.ok(Number(m[1]) >= 14,
      `${c.label} 의 maxlength=${m[1]} 이라 14자(010-1234-56789)가 안 들어간다`);
  }
});

/* ── 191회차: 다섯 번째 폼에는 «하이픈 넣기»가 0건이었다 ────────────────────
 * ★무엇이 고장이었나(실측)★ 그누보드 온라인 상담 게시판 스킨은 판정이
 * `pattern="^010-?\d{4}-?\d{4}$"` 하나뿐인데(제출이 그누보드 `write_update.php` 로
 * 바로 들어가 서버 `lead_spam_guard` 를 안 거친다), 그 칸에는 하이픈 자동삽입이
 * 없었다. 그래서 연락처를 국제번호로 저장해 둔 분이 `+82 10-1234-5678` 을
 * 붙여넣으면 `pattern` 이 **거절**하는데, 칸 아래 한 줄은 판정 전에
 * `normalizePhoneInput()` 으로 되돌려 보므로 **아무 말도 안 했다**.
 * 누르기 전에는 아무도 말을 안 하고, 누르면 「올바른 전화번호를 입력해주세요」.
 * 같은 붙여넣기가 다른 네 폼에서는 그냥 됐다 — 폼마다 답이 갈렸다. */

test('★다섯 번째 폼의 고장을 재현한다★ 하이픈 넣기가 없으면 pattern 이 거절하는데 칸 아래는 말이 없다', () => {
  const { normalizePhoneInput, phoneFieldNotice } = require('../alpha-trial.js');
  const skin = read(BOARD_SKIN);
  const pattern = skin.match(/pattern="([^"]+)"/)[1];
  const 붙여넣은_값 = '+82 10-1234-5678';   // 연락처를 국제번호로 저장해 둔 흔한 형태

  assert.equal(new RegExp(pattern).test(붙여넣은_값), false,
    '이 값이 pattern 을 통과한다면 이 테스트의 전제가 틀렸다 — 다시 재라');
  assert.equal(phoneFieldNotice(normalizePhoneInput(붙여넣은_값)), null,
    '칸 아래 한 줄이 말을 한다면 고장이 아니다 — 다시 재라');
  /* 고친 뒤: 칸의 값이 하이픈 넣기를 거치면 그 pattern 을 통과한다 */
  assert.ok(new RegExp(pattern).test(normalizePhoneInput(붙여넣은_값)),
    '하이픈을 넣어도 여전히 거절된다면 이 고침으로는 안 낫는다');
});

test('다섯 번째 폼이 같은 한 벌에게 하이픈 넣기를 맡긴다 — 사본은 늘지 않았다', () => {
  const skin = read(BOARD_SKIN);
  assert.ok(/data-phone-format/.test(skin),
    '표시가 없으면 이 칸은 종전처럼 하이픈이 안 붙는다');
  assert.ok(/<script src="\/js\/alpha-trial\.js\?v=/.test(skin),
    '한 벌을 불러 쓰지 않으면 배선이 안 돈다');

  /* ★사본이 늘지 않았음을 센다★ 이 스킨에 규칙을 «베끼면» 여기서 깨진다. */
  const code = stripBlockComments(skin).replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(!/replace\(\/\[\^\d\]\/g/.test(code),
    '스킨이 하이픈 넣기를 따로 베꼈다 — 규칙 사본이 다섯이 된다');
  assert.ok(!code.includes('normalizePhoneInput'),
    '스킨이 규칙을 따로 들고 있다 — 다음 규칙 변경 때 또 갈라진다');
});

test('★칸의 값을 실제로 고친다★ data-phone-format 이 붙은 칸은 치는 중에 하이픈이 붙는다', () => {
  const dom = makeDom({ inputValue: '', wireFormat: true });
  loadWithDom(dom);

  dom.input.value = '+82 10-1234-5678';
  dom.input.fire('input');
  assert.equal(dom.input.value, '010-1234-5678',
    '국제번호로 붙여넣은 값이 칸에서 안 고쳐진다 — 제출이 거절된다');

  /* 붙여넣기·자동완성으로 채워지면 input 을 못 받는 브라우저가 있다 */
  dom.input.value = '821012345678';
  dom.input.fire('blur');
  assert.equal(dom.input.value, '010-1234-5678', 'blur 에서도 고쳐야 한다');
});

test('data-phone-format 이 없으면 어떤 칸의 값도 건드리지 않는다', () => {
  /* ★네 폼은 제 인라인 핸들러를 그대로 쓴다★ 표시를 안 붙였으므로 한 칸에
     두 핸들러가 같이 도는 일이 없다 — 종전과 한 글자도 같아야 한다. */
  const dom = makeDom({ inputValue: '', wireFormat: false });
  loadWithDom(dom);
  dom.input.value = '+82 10-1234-5678';
  dom.input.fire('input');
  assert.equal(dom.input.value, '+82 10-1234-5678',
    '표시를 안 붙인 칸의 값을 멋대로 고친다');
});

test('★커서를 끝으로 튕기지 않는다★ 이미 바른 값이면 칸에 다시 넣지 않는다', () => {
  const dom = makeDom({ inputValue: '', wireFormat: true });
  loadWithDom(dom);

  let 쓴횟수 = 0;
  let 속값 = '010-1234-5678';
  Object.defineProperty(dom.input, 'value', {
    get() { return 속값; },
    set(v) { 쓴횟수 += 1; 속값 = v; },
    configurable: true,
  });
  dom.input.fire('input');
  assert.equal(쓴횟수, 0, '안 바뀐 값을 다시 넣었다 — 가운데를 고치던 커서가 끝으로 튄다');
});

test('★한 칸에 두 핸들러가 같이 돌지 않는다★ 폼마다 «표식»과 «인라인» 중 하나뿐이다', () => {
  /* ★세는 것은 「인라인을 지키자」가 아니다★ 세는 것은 ㉠ 하이픈을 넣는 주인이
     칸마다 **정확히 하나**인가이다. 둘이면 한 칸에서 핸들러 둘이 같이 돌고,
     0이면 그 폼만 하이픈이 아예 안 붙는다(③‴ᵃ¹ᵃ¹′ᵃ² 가 다섯 번째 폼에서 본 고장).
     ★192회차: `consult.php`·`doc/experience.php`·`doc/consultant.php` 셋이
     인라인 → 표식으로 옮겨 갔다. 그래서 이제 하이픈 규칙 사본은 `alpha-trial.js`
     **한 벌뿐**이다 — 아래 마지막 단언이 그것을 못박는다. */
  const 마크업 = [
    /* ★193회차★ 무료체험도 표식으로 옮겨 왔다 — `init()` 안의 「세 번째 주인」이
       사라져 이제 네 폼의 주인이 하나로 같다. */
    { label: '무료체험(trial.php)', file: '_homepage_cafe24/trial.php', 주인: '표식' },
    { label: '1:1 상담(consult.php)', file: '_homepage_cafe24/consult.php', 주인: '표식' },
    { label: '체험신청(doc/experience.php)', file: '_homepage_cafe24/doc/experience.php', 주인: '표식' },
    { label: '컨설턴트(doc/consultant.php)', file: '_homepage_cafe24/doc/consultant.php', 주인: '표식' },
  ];
  for (const 폼 of 마크업) {
    const code = stripBlockComments(read(폼.file)).replace(/<!--[\s\S]*?-->/g, '');
    const 표식 = code.includes('data-phone-format');
    const 인라인 = /slice\(0, ?3\)/.test(code);
    assert.ok(!(표식 && 인라인),
      `${폼.label} 에 표식과 인라인이 둘 다 있다 — 한 칸에서 핸들러 둘이 같이 돈다`);
    if (폼.주인 === '표식') {
      assert.ok(표식, `${폼.label} 에 표식이 없다 — 인라인도 지웠으면 하이픈이 아예 안 붙는다`);
      assert.ok(!인라인, `${폼.label} 이 규칙을 다시 베꼈다 — 사본이 늘었다`);
    } else {
      assert.ok(!표식, `${폼.label} 은 init() 이 제 손으로 넣는다 — 표식까지 붙으면 두 번 돈다`);
    }
  }

  /* ★사본이 «한 벌»로 줄었음을 센다★ 하이픈을 만드는 자리는 이제 한 곳뿐이다. */
  const 사본 = 마크업
    .map((폼) => ({ 폼, code: stripBlockComments(read(폼.file)).replace(/<!--[\s\S]*?-->/g, '') }))
    .filter(({ code }) => /replace\(\/\[\^\d\]\/g/.test(code));
  assert.deepEqual(사본.map(({ 폼 }) => 폼.label), [],
    '아직 하이픈 규칙을 제 손으로 든 폼이 남아 있다');

  /* ★«세 번째 주인»이 돌아오지 않게 센다(193회차)★ 위 표는 마크업만 본다 —
     무료체험은 192회차까지 `alpha-trial.js` 의 `init()` 안에서 제 손으로 칸의
     값을 넣었다(표식도 인라인도 아니라 위 표에 안 걸린다). 그 자리가 다시
     생기면 표식과 함께 **한 칸에서 둘이 돈다.** 그래서 이 파일 안에서 칸의
     값을 쓰는 자리가 `initPhoneFormatters()` 하나뿐임을 센다. */
  const 공용 = stripBlockComments(read(SHARED_JS)).replace(/\/\/[^\n]*/g, '');
  const 쓰는자리 = 공용.match(/\.value\s*=(?!=)/g) || [];
  assert.equal(쓰는자리.length, 1,
    `alpha-trial.js 에서 칸의 값을 쓰는 자리가 ${쓰는자리.length} 곳이다 — ` +
    'initPhoneFormatters() 하나여야 한다(둘이면 한 칸에서 핸들러 둘이 돈다)');
  const 안쪽 = 공용.slice(공용.indexOf('function initPhoneFormatters'));
  assert.ok(/\.value\s*=(?!=)/.test(안쪽),
    '그 한 자리가 initPhoneFormatters() 밖에 있다 — 무료체험이 다시 제 손으로 넣는다');
});
