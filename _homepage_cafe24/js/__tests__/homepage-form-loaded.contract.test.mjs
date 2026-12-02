/* 홈페이지 신청 경로 «전부» 가 제출 시각(`_form_loaded`)을 실어 보내는가
 * (BACKLOG P00 조각 ④)
 *
 * ★이 파일이 존재하는 이유★ 허니팟과 같은 병이었다. 히든 칸 `_form_loaded` 는
 * 네 페이지(trial.php·consult.php·doc/experience.php·doc/consultant.php) 에
 * «전부» 있고 칸에 값도 채우는데, 그 값을 실제로 **payload 에 싣는** 페이지는
 * 0개였다 — 그래서 `lead_spam_guard.enforce_submit_timing` 이 서 있어도 실제
 * 경로에서는 한 번도 불이 켜질 수 없었다.
 *
 * trial.php 는 `js/alpha-trial.js` 의 `buildTrialPayload()` 를 쓴다 — 그 쪽은
 * alpha-trial.contract.test.mjs 가 이미 순수 함수로 잰다. 여기서는 **인라인
 * 스크립트 세 개**(consult.php·doc/experience.php·doc/consultant.php)를
 * 소스 문자열로 잰다.
 *
 * ★판정은 여기서 하지 않는다★ 화면은 값을 나르기만 하고, 너무 빠른지는 서버가
 * 정한다(`lead_spam_guard.enforce_submit_timing`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const 신청경로 = [
  { file: 'consult.php' },
  { file: 'doc/experience.php' },
  { file: 'doc/consultant.php' },
];

for (const { file } of 신청경로) {
  test(`${file} — 그 칸의 값을 payload 에 form_loaded 로 실어 보낸다`, () => {
    const src = read(file);
    assert.ok(
      /data\.form_loaded\s*=/.test(src),
      `${file} 은 제출 시각 칸을 두고도 값을 안 보낸다 — 서버 방어가 실제로는 안 켜진다`
    );
  });

  test(`${file} — 값이 없으면 싣지 않는다(사람을 막지 않는다)`, () => {
    const src = read(file);
    const i = src.indexOf('data.form_loaded =');
    const 근처 = src.slice(Math.max(0, i - 160), i);
    assert.match(
      근처, /if\s*\(\s*(_loaded|isFinite\(\s*_fl\s*\)\s*&&\s*_fl\s*>\s*0)\s*\)\s*$/,
      `${file} 의 form_loaded 배선이 빈 값을 거르는 가드 없이 실린다`
    );
  });
}

test('제출 시각을 실어 보내는 인라인 조각이 문법적으로 성립한다', () => {
  for (const { file } of 신청경로) {
    const src = read(file);
    const i = src.indexOf('data.form_loaded =');
    assert.ok(i > -1, file);
    // 그 줄 하나만 떠서 PHP 가 안 섞인 순수 JS 인지만 본다(파일 전체는 PHP다).
    const lineStart = src.lastIndexOf('\n', i) + 1;
    const lineEnd = src.indexOf('\n', i);
    const line = src.slice(lineStart, lineEnd);
    assert.ok(!line.includes('<?'), `${file} 의 form_loaded 줄에 PHP 가 섞여 있다`);
  }
});
