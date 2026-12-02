/* 홈페이지 신청 경로 «전부» 가 허니팟을 실어 보내는가 (BACKLOG P00 조각 ②′)
 *
 * ★이 파일이 존재하는 이유★ 같은 누락이 두 번 반복됐다.
 * 히든 칸 `website_url` 은 네 페이지에 «전부» 있었는데, 그 값을 실제로 보내는
 * 페이지는 0개였다. 조각 ② 가 trial·consult 둘을 이었고, 그때 doc/ 의 나머지
 * 둘은 「실제 경로인지 안 쟀다」며 남겼다. 재보니 **둘 다 실제 경로였다** —
 * `inc/header.php` · `inc/footer.php` 가 전 페이지에서 링크하고, trial·consult 와
 * «같은» 백엔드 엔드포인트로 POST 한다.
 *
 * 그래서 여기서 못박는 것은 한 줄이다:
 *   ★신청 폼이 하나 늘면 이 목록에도 늘어야 한다★
 * 새 신청 경로가 허니팟 없이 추가되면 이 테스트가 먼저 깨진다.
 *
 * ★판정은 여기서 하지 않는다★ 화면은 값을 나르기만 하고, 봇인지는 서버가 정한다
 * (`lead_spam_guard.enforce_honeypot`). 브라우저 코드는 봇이 그대로 읽는다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

/* 홈페이지에서 백엔드 신청 엔드포인트로 직접 POST 하는 경로 전부.
   `js/alpha-trial.js` 를 쓰는 trial.php 는 alpha-trial.contract.test.mjs 가 따로 잰다. */
const 신청경로 = [
  { file: 'consult.php',         endpoint: '/api/v1/consult/submit'  },
  { file: 'doc/experience.php',  endpoint: '/api/v1/trial/register'  },
  { file: 'doc/consultant.php',  endpoint: '/api/v1/consult/submit'  },
];

for (const { file, endpoint } of 신청경로) {
  test(`${file} — 실제 신청 경로가 맞다(그 엔드포인트로 POST 한다)`, () => {
    const src = read(file);
    assert.ok(src.includes(endpoint), `${file} 이 ${endpoint} 로 보내지 않는다`);
  });

  test(`${file} — 사람이 볼 수 없는 히든 칸이 있다`, () => {
    const src = read(file);
    const m = src.match(/<input[^>]*name="website_url"[^>]*>/);
    assert.ok(m, `${file} 에 website_url 히든 입력이 없다`);
    assert.match(m[0], /display:\s*none/, '사람 눈에 보이면 진짜 고객이 채운다');
    assert.match(m[0], /tabindex="-1"/,   '탭으로 닿으면 키보드 사용자가 채운다');
    assert.match(m[0], /autocomplete="off"/, '자동완성이 채우면 진짜 고객이 막힌다');
  });

  test(`${file} — 그 칸의 값을 payload 에 실어 보낸다`, () => {
    const src = read(file);
    assert.ok(
      /data\.website_url\s*=/.test(src),
      `${file} 은 히든 칸을 두고도 값을 안 보낸다 — 방어가 없는 것과 같다`
    );
  });

  test(`${file} — 빈 값은 싣지 않는다(사람을 막지 않는다)`, () => {
    const src = read(file);
    /* `if (_hp) data.website_url = _hp;` — 값이 있을 때만. 빈 문자열을 보내도
       서버는 통과시키지만, 옛 payload 와 모양을 같게 둔다. */
    assert.match(src, /if\s*\(\s*_hp\s*\)\s*data\.website_url\s*=\s*_hp\s*;/);
    assert.match(src, /String\(\s*_hpEl\.value\s*\|\|\s*''\s*\)\.trim\(\)/);
  });

  test(`${file} — 브라우저에서 봇이라고 «판정» 하지 않는다`, () => {
    const src = read(file);
    /* 프론트가 막으면 봇이 그 코드를 읽고 우회한다. 화면은 나르기만 한다. */
    assert.ok(
      !/website_url[\s\S]{0,200}?(showAlert|return\s*;)/.test(
        src.slice(src.indexOf('var _hpEl'), src.indexOf('var _hpEl') + 260)
      ),
      `${file} 이 허니팟을 보고 스스로 제출을 막는다 — 판정은 서버 몫이다`
    );
  });
}

test('허니팟을 실어 보내는 인라인 JS 가 문법적으로 성립한다', () => {
  for (const { file } of 신청경로) {
    const src = read(file);
    /* `try { ... } catch` 통째로 떠낸다 — `var _hpEl` 부터 자르면 여는 `try {` 가
       빠져 중괄호가 안 맞는다(그건 소스가 아니라 떠내기가 틀린 것이다). */
    const i = src.lastIndexOf('try {', src.indexOf('var _hpEl'));
    const 끝 = src.indexOf('} catch (e) { /* 무시 */ }', i);
    const 조각 = src.slice(i, 끝 + '} catch (e) { /* 무시 */ }'.length);
    /* PHP 를 거치지 않는 순수 JS 조각이어야 한다(`<?= ?>` 가 섞이면 안 된다). */
    assert.ok(!조각.includes('<?'), `${file} 의 허니팟 조각에 PHP 가 섞여 있다`);
    assert.doesNotThrow(
      () => new Function('form', 'data', 조각),
      `${file} 의 허니팟 조각이 파싱되지 않는다`
    );
  }
});
