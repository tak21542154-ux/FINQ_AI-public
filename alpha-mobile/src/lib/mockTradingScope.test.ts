import { describe, it, expect } from 'vitest';
import {
  splitMockTradingScope,
  excludedAssetBreakdown,
  mockTradingScopeNote,
  mockTradingNoInstanceAlert,
  UNKNOWN_ASSET_TEXT,
  mockTradingEntrySubtitle,
  MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN,
} from './mockTradingScope';

const mk = (id: number, asset_class: string | null | undefined, is_mock = true) =>
  ({ id, asset_class, is_mock });

describe('splitMockTradingScope — 화면의 필터와 같은 한 벌', () => {
  it('모의 + 국내주식만 담고, 다른 자산군의 모의 계좌는 excluded 로 센다', () => {
    const { shown, excluded } = splitMockTradingScope([
      mk(1, 'stock'), mk(2, 'crypto'), mk(3, 'us_stock'),
    ]);
    expect(shown.map(i => i.id)).toEqual([1]);
    expect(excluded.map(i => i.id)).toEqual([2, 3]);
  });

  it('실계좌는 어느 쪽에도 담지 않는다 — 이 화면의 일이 아니다', () => {
    const { shown, excluded } = splitMockTradingScope([
      mk(1, 'stock', false), mk(2, 'crypto', false),
    ]);
    expect(shown).toHaveLength(0);
    expect(excluded).toHaveLength(0);
  });

  it('목록이 없거나 비면 빈 결과 — 던지지 않는다', () => {
    expect(splitMockTradingScope(null).excluded).toHaveLength(0);
    expect(splitMockTradingScope(undefined).shown).toHaveLength(0);
  });
});

describe('excludedAssetBreakdown — 이름은 폰의 한 벌을 쓰고, 모르면 지어내지 않는다', () => {
  it('자산군별로 세어 처음 나온 차례로 적는다', () => {
    expect(excludedAssetBreakdown([mk(1, 'crypto'), mk(2, 'us_stock'), mk(3, 'crypto')]))
      .toBe('코인 KR 2개 · 해외주식 1개');
  });

  it('서버가 자산군을 안 준 계좌는 국내주식으로 넘겨짚지 않는다(§178)', () => {
    expect(excludedAssetBreakdown([mk(1, undefined)])).toBe(`${UNKNOWN_ASSET_TEXT} 1개`);
  });

  it('표에 없는 자산군이면 내부 코드를 그대로 적는다', () => {
    expect(excludedAssetBreakdown([mk(1, 'weird_class')])).toBe('weird_class 1개');
  });
});

describe('mockTradingScopeNote — 있는 계좌를 「없다」고 말하지 않는다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³)', () => {
  it('빠진 것이 없으면 아무 말도 덧붙이지 않는다', () => {
    expect(mockTradingScopeNote(2, [])).toBeNull();
  });

  it('고를 수 있는 것이 0개인데 다른 자산군 모의 계좌가 있으면 그 사실을 적는다', () => {
    const note = mockTradingScopeNote(0, [mk(1, 'crypto'), mk(2, 'us_stock')])!;
    expect(note).toContain('모의투자 계좌 2개가 있지만');
    expect(note).toContain('코인 KR 1개 · 해외주식 1개');
    expect(note).toContain('국내주식 전용');
    expect(note).toContain('[초기화]');
    // 이미 있는 계좌를 또 만들라고 하지 않는다.
    expect(note).not.toContain('먼저 생성');
  });

  it('일부만 담겼으면 「빠져 있다」로 적는다 — 하나도 없다고 말하지 않는다', () => {
    const note = mockTradingScopeNote(1, [mk(2, 'crypto')])!;
    expect(note).toContain('빠져 있습니다');
    expect(note).not.toContain('하나도 담기지 않습니다');
  });
});

describe('mockTradingNoInstanceAlert — 주문 버튼을 눌렀을 때', () => {
  it('모의 계좌가 정말 하나도 없으면 종전 문구 그대로다', () => {
    expect(mockTradingNoInstanceAlert(0, [])).toEqual({
      title: '인스턴스 없음',
      text: '모의투자 인스턴스를 먼저 생성하세요.',
    });
  });

  it('코인 모의 계좌만 가진 고객에게 「먼저 생성하세요」라고 하지 않는다', () => {
    const a = mockTradingNoInstanceAlert(0, [mk(1, 'crypto')]);
    expect(a.title).toBe('국내주식 모의 계좌 없음');
    expect(a.text).not.toContain('먼저 생성하세요');
    expect(a.text).toContain('코인 KR 1개');
  });
});

describe('mockTradingEntrySubtitle — 「시스템」 탭 진입 카드의 부제', () => {
  it('아직 못 세었으면(null) 숫자를 적지 않고 범위만 적는다 — 못 물어본 것을 「0개」로 만들지 않는다', () => {
    expect(mockTradingEntrySubtitle(null)).toBe(MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN);
    expect(mockTradingEntrySubtitle(undefined)).toBe(MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN);
    expect(MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN).not.toMatch(/[0-9]/);
  });

  it('셌으면 고를 수 있는 계좌 수를 적는다', () => {
    expect(mockTradingEntrySubtitle(3)).toBe('국내주식 모의 3개');
    expect(mockTradingEntrySubtitle(1)).toBe('국내주식 모의 1개');
  });

  it('코인 모의 계좌만 가진 고객은 누르기 전에 「0개」를 본다', () => {
    const { shown } = splitMockTradingScope([mk(1, 'crypto'), mk(2, 'us_stock')]);
    expect(mockTradingEntrySubtitle(shown.length)).toBe('국내주식 모의 0개');
  });

  it('어느 갈래에도 필터가 보지 않는 증권사 이름(「키움」)을 적지 않는다', () => {
    for (const s of [mockTradingEntrySubtitle(null), mockTradingEntrySubtitle(0), mockTradingEntrySubtitle(9)]) {
      expect(s).not.toContain('키움');
      expect(s).not.toContain('mock');
      expect(s).toContain('국내주식');
    }
  });

  it('한 줄에 들어가야 하므로 지금 제일 긴 부제(「증권사·거래소 추가」)보다 넓지 않다', () => {
    /**
     * ★이것은 «셈»이지 렌더가 아니다★ 카드 부제는 `numberOfLines={1}` 이라 넘치면
     * 말줄임으로 잘린다. 이 회차는 폰에 띄워 재지 못했으므로, 글자 수 대신 **폭**을
     * em 으로 셈해 지금 실제로 그려지고 있는 제일 긴 부제와 견준다.
     * (글자 수로 재면 숫자 두 자리 때문에 틀린다 — 숫자는 한글의 절반 폭이다.)
     */
    const em = (t: string) =>
      [...t].reduce((w, c) => w + (c === ' ' ? 0.28 : /[ -~]/.test(c) ? 0.56 : 1), 0);
    const longest = em('증권사·거래소 추가'); // 지금 이 그리드에 실제로 그려지는 제일 긴 부제
    expect(em(MOCK_TRADING_ENTRY_SUBTITLE_UNKNOWN)).toBeLessThanOrEqual(longest);
    expect(em(mockTradingEntrySubtitle(99))).toBeLessThanOrEqual(longest);
  });
});
