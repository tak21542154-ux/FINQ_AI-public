import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  INSTANCE_FILLS_EMPTY,
  INSTANCE_FILLS_LIMIT,
  INSTANCE_FILLS_SCOPE_NOTE,
  INSTANCE_FILLS_TITLE,
  instanceFillSideLabel,
  instanceFillTimeText,
  instanceFillsReasonNote,
  instanceFillsState,
  instanceFillsThrownNote,
} from './instanceFills';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { fillAssetClass } from './fillAssetClass';
import type { RecentFill } from '../api/client';

function fill(over: Partial<RecentFill>): RecentFill {
  return {
    fill_id: 'entry-1', ts: '2026-09-18T01:00:00+00:00',
    symbol: '005930', symbol_name: '삼성전자',
    qty: 1, price: 1000, side: 'buy',
    instance_id: 7, instance_name: '내 계좌',
    ...over,
  };
}

describe('instanceFillsState — «없다» 와 «못 물어봤다» 를 뭉치지 않는다', () => {
  it('응답이 없으면 unknown 이고 사유 문장을 쥔다', () => {
    expect(instanceFillsState(null)).toEqual({
      kind: 'unknown', note: instanceFillsReasonNote(null),
    });
    expect(instanceFillsState(undefined).kind).toBe('unknown');
    // fills 가 배열이 아닌 응답(구 백엔드·프록시 오류)도 «못 물어봤다» 다.
    expect(instanceFillsState({ fills: null }).kind).toBe('unknown');
    expect(instanceFillsState({} as any).kind).toBe('unknown');
  });

  it('0건이어도 물어본 회는 list 다 — 빈 목록은 «체결이 없었다» 이지 실패가 아니다', () => {
    expect(instanceFillsState({ fills: [] })).toEqual({ kind: 'list', rows: [] });
  });

  it('★계좌로 거르지 않는다★ 폰 계좌 탭은 인스턴스 전체 합산 화면이다', () => {
    // PC 의 같은 이름 파일은 선택된 계좌 하나로 거르지만, 폰에서 그렇게 하면
    // 다른 인스턴스의 체결이 «없는 것» 으로 보인다.
    const s = instanceFillsState({
      fills: [fill({ instance_id: 7 }), fill({ fill_id: 'entry-2', instance_id: 9 })],
    });
    expect(s.kind).toBe('list');
    if (s.kind !== 'list') return;
    expect(s.rows.map((r) => r.instance_id).sort()).toEqual([7, 9]);
  });

  it('최신이 위로 온다', () => {
    const s = instanceFillsState({
      fills: [
        fill({ fill_id: 'a', ts: '2026-09-17T01:00:00+00:00' }),
        fill({ fill_id: 'c', ts: '2026-09-18T05:00:00+00:00' }),
        fill({ fill_id: 'b', ts: '2026-09-18T01:00:00+00:00' }),
      ],
    });
    if (s.kind !== 'list') throw new Error('list 여야 한다');
    expect(s.rows.map((r) => r.fill_id)).toEqual(['c', 'b', 'a']);
  });

  it('원본 배열을 뒤집어 놓지 않는다 (호출부가 같은 응답을 또 쓴다)', () => {
    const fills = [
      fill({ fill_id: 'a', ts: '2026-09-17T01:00:00+00:00' }),
      fill({ fill_id: 'b', ts: '2026-09-18T01:00:00+00:00' }),
    ];
    instanceFillsState({ fills });
    expect(fills.map((r) => r.fill_id)).toEqual(['a', 'b']);
  });
});

describe('문구 — 무엇이 «없는지» 를 먼저 말한다 (§178)', () => {
  it('꼬리말은 «손으로 낸 주문» 이 빠졌다고 못박는다 — 남은 구멍은 그 하나다', () => {
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('예약매매');
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('손으로 낸 주문');
    // 창을 숨기지 않는다 — 50건이라는 한계를 그대로 적는다.
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain(String(INSTANCE_FILLS_LIMIT));
  });

  // ★봇 줄이 들어온 뒤로 «봇은 없다» 는 말은 거짓이다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★
  it('꼬리말과 제목이 코인 봇을 «담는다» 고 말한다', () => {
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('코인 봇');
    expect(INSTANCE_FILLS_SCOPE_NOTE).not.toContain('코인 봇 청산은 이 칸에 없습니다');
    expect(INSTANCE_FILLS_TITLE).toContain('봇');
  });

  it('제목이 「체결 전부」로 읽히지 않는다 — PC 와 같은 글자다', () => {
    expect(INSTANCE_FILLS_TITLE).toBe('전략·봇 체결');
    expect(INSTANCE_FILLS_SCOPE_NOTE).toContain('이 칸에 없습니다');
  });

  it('빈 회의 문장은 «없다» 가 아니라 «이 창 안에 없다» 다', () => {
    expect(INSTANCE_FILLS_EMPTY).toContain(String(INSTANCE_FILLS_LIMIT));
    expect(INSTANCE_FILLS_EMPTY).toContain('전략·봇');
  });

  it('못 물어본 회의 문장은 «체결이 없다는 뜻이 아니다» 를 말한다', () => {
    expect(instanceFillsReasonNote(null)).toContain('체결이 없다는 뜻이 아닙니다');
    // 사유를 알면 덧붙이고, 모르면 괄호를 만들지 않는다.
    expect(instanceFillsReasonNote('error: 401')).toContain('(error: 401)');
    expect(instanceFillsReasonNote('   ')).not.toContain('(');
  });
});

describe('instanceFillSideLabel — 위 표와 같은 글자', () => {
  it('sell 만 매도다', () => {
    expect(instanceFillSideLabel('sell')).toBe('매도');
    expect(instanceFillSideLabel('SELL')).toBe('매도');
    expect(instanceFillSideLabel('buy')).toBe('매수');
    expect(instanceFillSideLabel(null)).toBe('매수');
  });
});

// ★시각은 KST 다 — 기기 시간대가 아니다(2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
//   체결이 «언제» 났는지는 한국거래소·거래소에서 일어난 일이라 고객 폰의 시간대와
//   무관하다. 그래서 아래는 **UTC 문자열을 직접** 준다 — 종전 시험처럼
//   `new Date(2026, 8, 18, …)`(로컬)로 지으면 KST 폰에서만 통과한다.
describe('instanceFillTimeText — 오늘과 다른 날을 KST 로 가른다', () => {
  const now = new Date('2026-09-18T03:00:00+00:00'); // 2026-09-18 12:00 KST

  it('오늘 체결은 HH:MM KST', () => {
    expect(instanceFillTimeText('2026-09-18T00:05:00+00:00', now)).toBe('09:05 KST');
  });

  it('다른 날 체결은 MM/DD HH:MM KST — 어제 것이 오늘처럼 보이면 안 된다', () => {
    expect(instanceFillTimeText('2026-09-17T06:30:00+00:00', now)).toBe('09/17 15:30 KST');
  });

  it('기기 시간대가 KST 가 아니어도 같은 글자다', () => {
    // 같은 체결을 뉴욕(UTC-4) 폰에서 본다 — 종전 코드라면 「20:05」 였다.
    expect(instanceFillTimeText('2026-09-18T00:05:00+00:00', now)).toBe('09:05 KST');
  });

  it('KST 자정 언저리 — 날짜도 KST 로 가른다', () => {
    // UTC 로는 09-17 이지만 KST 로는 09-18 00:30 이다.
    expect(instanceFillTimeText('2026-09-17T15:30:00+00:00', now)).toBe('00:30 KST');
  });

  it('못 읽는 값은 지어내지 않는다', () => {
    expect(instanceFillTimeText(null, now)).toBe('');
    expect(instanceFillTimeText('', now)).toBe('');
    expect(instanceFillTimeText('그런 시각 없음', now)).toBe('');
  });
});

describe('fillAssetClass(폰) — PC 사본과 같은 갈래', () => {
  it('서버가 말한 자산군이 먼저다', () => {
    expect(fillAssetClass('crypto', '005930')).toBe('crypto');
    expect(fillAssetClass('KR_FUTURES', '')).toBe('kr_futures');
  });

  it('구 백엔드(빈 값)면 심볼 모양으로 가른다', () => {
    expect(fillAssetClass('', '005930')).toBe('stock');
    expect(fillAssetClass(null, 'KRW-BTC')).toBe('crypto');
    expect(fillAssetClass(undefined, 'BTC/KRW')).toBe('crypto');
    expect(fillAssetClass('', 'BTC/USDT:USDT')).toBe('spot');
  });

  it('모르면 null — 틀린 단위보다 없는 단위가 낫다(§178)', () => {
    expect(fillAssetClass('', 'AAPL')).toBeNull();
    expect(fillAssetClass('', '')).toBeNull();
    expect(fillAssetClass('그런 자산군 없음', 'AAPL')).toBeNull();
  });
});

// 던져진 예외 — 고객이 읽는 것은 영어도 `API Error:` 도 아니다 (2026-09-20 조각 ᵈʳᵛ-c)
//
// ★지어낸 문제가 아니다★ 계좌 화면은 `catch` 에서 사유를 손수 `error: ${message}` 로
//   지어 넘겼고, `instanceFillsReasonNote` 는 받은 것을 **괄호에 그대로** 넣는다.
//   `src/api/client.ts:242` 가 던지는 말은 `API Error: <상태코드> — <본문>` 이다.
describe('instanceFillsThrownNote — 던져진 예외를 고객 말로 옮긴다(PC 와 같은 한 벌)', () => {
  const thrown = (m: string) => new Error(m);

  it('서버가 준 사유만 싣는다 — `API Error:` 접두사·상태코드는 버린다', () => {
    const t = instanceFillsThrownNote(thrown('API Error: 500 — 체결 조회가 실패했습니다'));
    expect(t).toContain('체결 조회가 실패했습니다');
    expect(t).not.toContain('API Error');
    expect(t).not.toContain('error:');
  });

  it('서버에 닿지 못한 회는 영어를 안 보여 준다', () => {
    const t = instanceFillsThrownNote(thrown('Network request failed'));
    expect(t).not.toContain('Network request failed');
    expect(t).toContain(NETWORK_FAIL_TEXT);
  });

  it('★「체결이 없다」로 읽히지 않는다★ 앞 문장은 종전과 한 글자도 같다', () => {
    expect(instanceFillsThrownNote(thrown('Network request failed')))
      .toContain(instanceFillsReasonNote(null));
  });

  it('사유가 없으면 사유 자리를 통째로 뺀다 — 지어내지 않는다(§178)', () => {
    expect(instanceFillsThrownNote(thrown(''))).toBe(instanceFillsReasonNote(null));
    expect(instanceFillsThrownNote(null)).toBe(instanceFillsReasonNote(null));
  });
});

// 계좌 「체결」 탭도 «제 사본» 으로 되돌아가지 못하게 못질한다 — 소스를 직접 센다.
describe('계좌 「체결」 탭은 사유를 손수 짓지 않는다', () => {
  it('`error: ${...}` 를 지어 넘기는 자리가 0곳이다', () => {
    const src = readFileSync(
      resolve(__dirname, '../../app/(tabs)/account.tsx'), 'utf-8',
    );
    expect(src).toContain('instanceFillsThrownNote(rf.reason)');  // ★범위를 먼저 잰다★
    expect(src).not.toContain('`error: ${rf.reason.message}`');
  });
});
