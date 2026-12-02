/**
 * broker-guide-sync.contract.test.mjs — trial.php·doc/experience.php·finqai.php의
 * 브로커 API 키 발급 링크 표가 **같은 값을 담고 있는가**
 *
 * ★왜 있나(210회차, 2026-09-16)★ 209회차가 trial.php(144·203~208회차가 키운)의
 * 연동 안내 로직을 doc/experience.php에도 옮겨 붙이며 "사본이 갈라지지 않게
 * 100% 같은 내용"이라고 적었다 — 그런데 그 약속을 지키는 기계 장치가 없었다.
 * 같은 회차 동안 PC·폰 레인도 자기들의 두 브로커 발급 링크 표(PC 24곳·폰 21곳)가
 * 아무도 대조하지 않는 채로 갈라질 수 있다고 BACKLOG(㋐-2ᵇᵃ)에 남겼다 — 이 파일은
 * 홈페이지 쪽의 같은 위험을 미리 막는다.
 *
 * ★211회차가 세 번째 사본을 추가하며 이 파일도 넓혔다★ finqai.php의 「내 증권사,
 * 되나요?」 검색도 같은 발급 링크를 붙였는데, 그 파일은 slug 가 아니라 **표시
 * 이름**(한글·영문)을 키로 쓴다 — 그래서 trial.php의 SUPPORTED_ALIAS(slug→이름)와
 * GUIDE_URL(slug→주소)을 조합해 "이름→주소" 기대값을 만들고, finqai.php의
 * GUIDE_URL_BY_NAME 과 **완전히 같은 객체**인지 깊이 비교한다(키 개수까지 맞아야
 * 한다 — 어느 한쪽에만 있는 이름도 잡는다).
 *
 * 값 1줄이 파일 중 한쪽에서만 바뀌면(예: 208회차 같은 URL 정정을 한쪽에만
 * 적용) 이 테스트가 빨개진다. 주석·들여쓰기 차이는 무시한다(회차별 근거 주석은
 * trial.php에만 있고 나머지는 "같은 값" 한 줄만 남기는 게 의도된 설계).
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

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..'); // FINQ_AI/
const read = (rel) => readFileSync(resolve(REPO, rel), 'utf8');

const TRIAL = '_homepage_cafe24/trial.php';
const EXPERIENCE = '_homepage_cafe24/doc/experience.php';
const FINQAI = '_homepage_cafe24/finqai.php';

/** `var NAME = { ... };` 블록을 괄호 대응으로 잘라낸다(정규식 하나로는 중첩을 못 잡는다). */
function extractBlock(source, varName) {
  const start = source.indexOf(`var ${varName} = {`);
  assert.ok(start !== -1, `${varName} 선언을 못 찾았다`);
  const braceStart = source.indexOf('{', start);
  let depth = 0;
  for (let i = braceStart; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(braceStart, i + 1);
    }
  }
  throw new Error(`${varName} 의 닫는 괄호를 못 찾았다`);
}

/** 블록 주석·공백 차이를 지우고 값만 남긴다.
    줄 주석(연속 슬래시 두 개)은 일부러 안 지운다 — URL의 "https://" 를 주석으로
    잘못 보고 뒷부분을 통째로 날리면, 이 테스트가 막으려는 바로 그 값 차이(주소
    변경)를 못 잡는다. 이 두 블록엔 실제로 그런 줄 주석이 0건(블록 주석만 쓴다). */
function normalize(block) {
  return block
    .replace(/\/\*[\s\S]*?\*\//g, ' ')   // 블록 주석 제거
    .replace(/\s+/g, ' ')                 // 공백 뭉개기
    .trim();
}

/** 정규화된 객체 리터럴 텍스트를 실제 JS 값으로 만든다(이 저장소가 직접 쓴
    코드만 대상이라 안전 — 외부 입력 0건). */
function parseObject(normalizedBlock) {
  return new Function('return (' + normalizedBlock + ')')();
}

const trialSrc = read(TRIAL);
const expSrc = read(EXPERIENCE);
const finqaiSrc = read(FINQAI);

test('trial.php·doc/experience.php 의 SUPPORTED_ALIAS 가 같은 값이다 — 사본이 갈라지지 않았다', () => {
  const a = normalize(extractBlock(trialSrc, 'SUPPORTED_ALIAS'));
  const b = normalize(extractBlock(expSrc, 'SUPPORTED_ALIAS'));
  assert.equal(b, a, 'trial.php 와 doc/experience.php 의 SUPPORTED_ALIAS 값이 다르다 — 한쪽만 고쳐 갈라졌을 수 있다');
});

test('trial.php·doc/experience.php 의 GUIDE_URL 이 같은 값이다 — 한쪽만 정정된 주소가 없다', () => {
  const a = normalize(extractBlock(trialSrc, 'GUIDE_URL'));
  const b = normalize(extractBlock(expSrc, 'GUIDE_URL'));
  assert.equal(b, a, 'trial.php 와 doc/experience.php 의 GUIDE_URL 값이 다르다 — 207·208회차 같은 주소 정정이 한쪽에만 적용됐을 수 있다');
});

test('finqai.php 의 GUIDE_URL_BY_NAME 이 trial.php 의 SUPPORTED_ALIAS+GUIDE_URL 조합과 같은 값이다', () => {
  const supportedAlias = parseObject(normalize(extractBlock(trialSrc, 'SUPPORTED_ALIAS')));
  const guideUrl = parseObject(normalize(extractBlock(trialSrc, 'GUIDE_URL')));
  const byName = parseObject(normalize(extractBlock(finqaiSrc, 'GUIDE_URL_BY_NAME')));

  const expected = {};
  for (const slug of Object.keys(guideUrl)) {
    const names = supportedAlias[slug] || [];
    for (const name of names) expected[name] = guideUrl[slug];
  }

  assert.deepEqual(byName, expected, 'finqai.php 의 GUIDE_URL_BY_NAME 이 trial.php 조합값과 다르다 — 이름 하나가 빠졌거나 주소가 갈라졌을 수 있다');
});
