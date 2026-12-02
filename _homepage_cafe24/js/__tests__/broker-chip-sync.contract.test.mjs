/**
 * broker-chip-sync.contract.test.mjs — 첫 화면의 정적 «지원 증권사 · 거래소» 칩이
 * 백엔드가 실제로 계좌를 만들어 주는 곳과 갈라지지 않는가.
 *
 * ★왜 있나(Q-182, 2026-10-28)★ `GET /api/public/supported-brokers` 는 Q-181 에서
 * `STOCK_NO_ENDPOINT`(삼성·미래에셋·대신·NH — 앱키 주소 조회도, OCX 경로도 벽이라
 * `POST /api/instances` 가 거절) 4곳을 뺐다. 하단 #brokers 위젯은 API 응답을 그대로
 * 그려 5곳이 됐는데, **첫 화면의 정적 칩**에는 그 4개가 남아 «지원한다» 고 광고하고
 * 있었다 — 같은 화면 두 곳이 다른 수치를 말하는 상태(Q-156 이 "7+7 → 9+9" 로 맞춘
 * 것과 같은 유형의 재발). 그래서 칩을 5+9 로 맞추고, 그 4개가 다시 들어오지 않게
 * 이 테스트로 고정한다.
 *
 * 실행: node --test "_homepage_cafe24/js/__tests__/*.test.mjs"   (외부 의존 0)
 *   (Node 24 기준 — 디렉터리를 그대로 넘기면 MODULE_NOT_FOUND 로 깨진다. 글롭 패턴 필수.)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..', '..'); // FINQ_AI/
const HTML = readFileSync(resolve(REPO, '_homepage_cafe24/finqai.php'), 'utf8');

/** 첫 화면 칩 블록의 이름만 뽑는다(`class="b more"` 인 «외 다수» 는 제외). */
function chipNames() {
  const block = HTML.match(/<div class="chips">([\s\S]*?)<\/div>/);
  assert.ok(block, '첫 화면 증권사 칩 블록(.chips)을 못 찾았다 — 구조가 바뀌었는지 확인할 것');
  return [...block[1].matchAll(/<span class="b">([^<]+)<\/span>/g)].map((m) => m[1]);
}

/** 2026-10-28 실측: 국내주식 5곳(계좌 생성 가능) + 코인·현물 9곳. */
const STOCK = ['한국투자증권', '키움증권', 'LS증권', 'DB증권', '토스증권'];
const COIN = ['업비트', '빗썸', '코인원', '바이낸스(현물)', '바이빗(현물)', '코인베이스', '크라켄', 'OKX(현물)', '쿠코인'];
/** Q-181 이 공개 목록에서 뺀 4곳 — 칩에 남아 있으면 «된다» 는 거짓 광고다. */
const NO_ENDPOINT = ['삼성증권', '미래에셋증권', '대신증권', 'NH투자증권'];

const names = chipNames();
const coinChips = names.filter((n) => COIN.includes(n));
const stockChips = names.filter((n) => !COIN.includes(n));

test('첫 화면 칩의 국내주식은 5곳 — 계좌가 실제로 만들어지는 곳만 남는다', () => {
  assert.deepEqual([...stockChips].sort(), [...STOCK].sort(),
    '국내주식 칩이 백엔드 공개 목록(국내주식 5곳)과 다르다 — Q-181 처럼 목록이 바뀌면 칩도 같이 맞춰야 한다');
});

test('첫 화면 칩에 계좌 생성이 거절되는 4곳(삼성·미래에셋·대신·NH)이 없다', () => {
  for (const name of NO_ENDPOINT) {
    assert.ok(!names.includes(name),
      `"${name}" 은 STOCK_NO_ENDPOINT 라 계좌를 만들 수 없는데 첫 화면이 «지원» 으로 광고하고 있다`);
  }
});

test('코인·현물 칩 9곳은 그대로다 — 국내주식 보정이 다른 자산군을 건드리지 않았다', () => {
  assert.deepEqual([...coinChips].sort(), [...COIN].sort(),
    '코인·현물 칩이 9곳(원화 3 + 글로벌 현물 6)과 다르다 — 국내주식 보정과 섞이지 않게 따로 본다');
});

test('칩은 «국내주식 먼저, 코인·현물 다음» 순서를 지킨다', () => {
  const firstCoin = names.findIndex((n) => COIN.includes(n));
  assert.ok(firstCoin > 0, '코인 칩이 아예 없거나 맨 앞에 있다');
  const tail = names.slice(firstCoin);
  assert.deepEqual(tail, tail.filter((n) => COIN.includes(n)),
    '코인 칩 뒤에 국내주식 이름이 섞였다 — 자산군이 한 덩어리로 읽히지 않는다');
});
