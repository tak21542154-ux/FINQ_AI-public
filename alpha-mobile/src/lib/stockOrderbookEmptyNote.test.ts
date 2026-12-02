// 호가가 «왜» 비었는지 서버가 준 사유를 그대로 전하는지 (2026-09-17)
//
// ── 실측으로 찾은 것 ────────────────────────────────────────────────────────
// 09:04 **장중**(`/api/market/session` → `is_open: true` 정규장)에 폰 시세 탭을
// 열었더니 현재가는 「실시세 · 갱신」인데 호가 칸은 비어 있었고, 화면은
// 「거래소 호가가 비어 있습니다」라고만 했다.
//
// 진짜 이유는 다른 것이었다 — 호가 라우트가 호가를 **키움 브릿지에서만** 가져오는데,
// 브릿지는 윈도우 PC 에서 돌고 운영은 AWS 라 **영영 없다.** 즉 클라우드 고객에게
// 국내주식 호가는 「장이 열려 있어도 늘 빈 화면」이었다. 그 한 마디로는 고객도
// 우리도 장 마감인지·키가 없는 건지·조회가 거절된 건지 구별할 수 없었다(§178).
//
// 이제 백엔드가 `orderbook_notice` 로 사유를 실어 보낸다. 이 파일은 그것을
// **그대로 전하는지**, 그리고 없을 때 옛 문구로 돌아가는지를 못질한다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  stockOrderbookEmptyNote,
  ORDERBOOK_EMPTY_NOTE,
} from './orderbookFailNote';

describe('★서버가 준 사유를 그대로 전한다★', () => {
  it('사유가 있으면 그 말을 쓴다', () => {
    const notice = 'KIS 호가 조회 거절 — 조회할 수 없는 종목입니다';
    expect(stockOrderbookEmptyNote(notice)).toBe(notice);
  });

  it('장 운영시간 밖이라는 사유도 그대로 전한다', () => {
    const notice = '호가 없음(장 운영시간 외 또는 휴장) — 빈 호가 반환(가짜 생성 금지)';
    expect(stockOrderbookEmptyNote(notice)).toBe(notice);
  });

  it('★해석하지 않는다★ 사유를 우리 말로 바꿔 적지 않는다', () => {
    const notice = 'KIS API 키 미설정 — 실시간 호가를 제공할 수 없습니다';
    const got = stockOrderbookEmptyNote(notice);
    expect(got).toBe(notice);
    expect(got).not.toContain('준비 중');
    expect(got).not.toContain('미연결');
  });
});

describe('사유가 없으면 옛 문구 그대로', () => {
  it.each([undefined, null, '', '   '])('%p → 기존 문장', (v) => {
    expect(stockOrderbookEmptyNote(v as any)).toBe(ORDERBOOK_EMPTY_NOTE);
  });

  it('옛 문장이 「준비 중」이 아니다 — 답을 준 소스를 안 만든 것처럼 말하지 않는다', () => {
    expect(ORDERBOOK_EMPTY_NOTE).not.toContain('준비 중');
    expect(ORDERBOOK_EMPTY_NOTE).toContain('비어 있습니다');
  });
});

describe('★훅이 실제로 이 함수를 쓰는지★ — 안 쓰면 이 파일은 헛돈다', () => {
  it('useLivePrice 가 서버 사유를 넘긴다', () => {
    const src = readFileSync(resolve(__dirname, '../hooks/useLivePrice.ts'), 'utf-8');
    expect(src).toContain('stockOrderbookEmptyNote(ob.orderbook_notice)');
    // 옛 자리(사유 없이 고정 문구)로 돌아가지 않았는지.
    expect(src).not.toMatch(/\?\s*ORDERBOOK_EMPTY_NOTE\s*:\s*null/);
  });

  it('응답 타입이 그 칸을 받는다', () => {
    const src = readFileSync(resolve(__dirname, '../hooks/useLivePrice.ts'), 'utf-8');
    expect(src).toContain('orderbook_notice?: string | null');
  });
});
