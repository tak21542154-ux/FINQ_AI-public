import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { HOLDINGS_ROUTE, EXECUTED_ROUTE } from './accountFailNote';
import {
  mockTradingSection,
  showsTrendChart,
  UNKNOWN_COUNT_TEXT,
  QUICK_QUOTE_ROUTE,
  QUOTE_ABSENT_TEXT,
  QUOTE_NOT_RECEIVED_TEXT,
  quickQuoteChipText,
  quickQuoteFailNote,
  settle,
  mockTradingLoadStatus,
  MOCK_BALANCE_ROUTE,
  type MockTradingSectionInput,
} from './mockTradingLoadState';

const base: MockTradingSectionInput = { emptyLabel: '보유 없음' };

describe('mockTradingSection — 조회 실패를 0건으로 말하지 않는다(조각 ㋧″, §178)', () => {
  it('한 번도 못 받고 실패했으면 건수를 —, 빈칸은 "0건이 아니다" 라고 말한다', () => {
    const v = mockTradingSection({ ...base, loadError: true, everLoaded: false, received: 0 });
    expect(v.phase).toBe('never');
    expect(v.countsKnown).toBe(false);
    expect(v.countText).toBe(UNKNOWN_COUNT_TEXT);
    expect(v.emptyText).toContain('0건이라는 뜻이 아닙니다');
    expect(v.emptyText).not.toContain('보유 없음');
  });

  it('실패 사유를 받으면 그대로 아랫줄에 붙인다 — 해석하지 않는다', () => {
    const v = mockTradingSection({
      ...base,
      loadError: true,
      everLoaded: false,
      failNote: '인증이 만료되었습니다. 다시 로그인해 주세요.',
    });
    expect(v.emptyText).toBe(
      '불러오지 못했습니다 — 0건이라는 뜻이 아닙니다.\n인증이 만료되었습니다. 다시 로그인해 주세요.',
    );
  });

  it('사유가 없거나 공백이면 앞줄만 낸다 — 없는 말을 지어내지 않는다', () => {
    const none = mockTradingSection({ ...base, loadError: true, everLoaded: false });
    const blank = mockTradingSection({ ...base, loadError: true, everLoaded: false, failNote: '   ' });
    expect(none.emptyText).toBe('불러오지 못했습니다 — 0건이라는 뜻이 아닙니다.');
    expect(blank.emptyText).toBe(none.emptyText);
  });

  it('첫 응답 전에는 "보유 없음" 대신 불러오는 중이라고 말한다', () => {
    const v = mockTradingSection({ ...base, loadError: false, everLoaded: false, received: 0 });
    expect(v.phase).toBe('loading');
    expect(v.countsKnown).toBe(false);
    expect(v.countText).toBe(UNKNOWN_COUNT_TEXT);
    expect(v.emptyText).toBe('불러오는 중입니다…');
  });

  it('받아 둔 것이 있는데 새로고침이 막히면 목록은 남기고 낡았다고만 말한다', () => {
    const v = mockTradingSection({ ...base, loadError: true, everLoaded: true, received: 3 });
    expect(v.phase).toBe('stale');
    expect(v.countsKnown).toBe(true);
    expect(v.countText).toBe('3');
    expect(v.staleNote).toContain('마지막으로 받은 목록');
  });

  it('마지막 성공 조회가 실제로 0건이었으면 "비어 있었다" 로 말한다 — 못 받은 것과 갈린다', () => {
    const v = mockTradingSection({ ...base, loadError: true, everLoaded: true, received: 0 });
    expect(v.phase).toBe('stale');
    expect(v.emptyText).toBe('마지막으로 받았을 때는 비어 있었습니다.');
    expect(v.emptyText).not.toContain('0건이라는 뜻이 아닙니다');
  });

  it('정상이면 화면이 원래 쓰던 문구와 건수를 그대로 쓴다', () => {
    const v = mockTradingSection({ ...base, loadError: false, everLoaded: true, received: 0 });
    expect(v.phase).toBe('ok');
    expect(v.countsKnown).toBe(true);
    expect(v.countText).toBe('0');
    expect(v.emptyText).toBe('보유 없음');
    expect(v.staleNote).toBeNull();
  });

  it('건수는 천단위로 찍는다 — 헤더가 쓰던 표기와 같다', () => {
    const v = mockTradingSection({ ...base, loadError: false, everLoaded: true, received: 1234 });
    expect(v.countText).toBe('1,234');
  });

  it('건수를 모르면(null·음수·NaN) 성공했어도 숫자를 지어내지 않는다', () => {
    for (const received of [null, undefined, -1, Number.NaN] as any[]) {
      const v = mockTradingSection({ ...base, loadError: false, everLoaded: true, received });
      expect(v.countsKnown).toBe(false);
      expect(v.countText).toBe(UNKNOWN_COUNT_TEXT);
    }
  });

  it('카드마다 문구만 다르고 판정은 한 벌이다 — 한 화면이 반대되는 말을 하지 않는다', () => {
    const shared = { loadError: true, everLoaded: false, received: 0 };
    const phases = [
      mockTradingSection({ ...shared, emptyLabel: '모의투자 인스턴스 없음' }),
      mockTradingSection({ ...shared, emptyLabel: '보유 없음' }),
      mockTradingSection({ ...shared, emptyLabel: '체결 없음' }),
    ].map((v) => v.phase);
    expect(new Set(phases).size).toBe(1);
  });
});

describe('showsTrendChart — 못 읽은 것을 "매매 2건 이상 누적되면" 으로 뒤집지 않는다(조각 ㊳¹³ᵃ, §178)', () => {
  const snap: MockTradingSectionInput = { emptyLabel: '' };

  it('한 번도 못 받고 실패했으면 차트를 그리지 않는다 — 빈 곡선은 "매매를 안 했다" 로 읽힌다', () => {
    const v = mockTradingSection({ ...snap, loadError: true, everLoaded: false, received: 0 });
    expect(showsTrendChart(v, 0)).toBe(false);
    expect(v.emptyText).toContain('0건이라는 뜻이 아닙니다');
  });

  it('아직 첫 응답 전에도 그리지 않는다', () => {
    const v = mockTradingSection({ ...snap, loadError: false, everLoaded: false, received: 0 });
    expect(showsTrendChart(v, 0)).toBe(false);
  });

  it('성공해서 0건이면 그린다 — 그때는 차트가 하는 말이 참이다', () => {
    const v = mockTradingSection({ ...snap, loadError: false, everLoaded: true, received: 0 });
    expect(showsTrendChart(v, 0)).toBe(true);
  });

  it('새로고침이 막혔어도 손에 든 곡선이 있으면 그린다 — 낡았다는 것만 따로 말한다', () => {
    const v = mockTradingSection({ ...snap, loadError: true, everLoaded: true, received: 4, failNote: '인증 만료' });
    expect(showsTrendChart(v, 4)).toBe(true);
    expect(v.staleNote).toContain('인증 만료');
  });

  it('새로고침이 막혔는데 0건이면 차트에 맡기지 않는다 — 그 0건은 지금의 말이 아니다', () => {
    const v = mockTradingSection({ ...snap, loadError: true, everLoaded: true, received: 0, failNote: '인증 만료' });
    expect(showsTrendChart(v, 0)).toBe(false);
    expect(v.emptyText).toContain('마지막으로 받았을 때는 비어 있었습니다');
    expect(v.emptyText).toContain('인증 만료');
  });

  it('사유를 한 마디도 못 얻으면 아무 말도 지어내지 않는다', () => {
    const v = mockTradingSection({ ...snap, loadError: true, everLoaded: false, received: 0 });
    expect(v.emptyText).not.toContain('\n');
  });
});

describe('빠른선택 시세 — 못 물어본 것을 «시세 없음» 이라 말하지 않는다(조각 ㊳¹³ᶠ¹, §178)', () => {
  it('값이 있으면 값을 그대로 찍는다 — 성공한 칩은 한 글자도 안 바뀐다', () => {
    expect(quickQuoteChipText(74800, false)).toBe('74,800원');
  });

  it('서버가 답했는데 값이 없으면 종전 문구 그대로다', () => {
    expect(quickQuoteChipText(undefined, false)).toBe(QUOTE_ABSENT_TEXT);
    expect(QUOTE_ABSENT_TEXT).toBe('시세 없음');
  });

  it('못 물어본 종목은 «없다» 고 단정하지 않는다', () => {
    expect(quickQuoteChipText(undefined, true)).toBe(QUOTE_NOT_RECEIVED_TEXT);
    expect(QUOTE_NOT_RECEIVED_TEXT).not.toContain('없');
  });

  it('던져진 예외가 하나도 없으면 안내문이 없다 — 덧붙일 사실이 없다', () => {
    expect(quickQuoteFailNote([])).toBeNull();
  });

  it('세션이 끊긴 갈래는 그 사유와 라우트를 그대로 전한다', () => {
    const n = quickQuoteFailNote([new Error('인증 만료'), new Error('인증 만료')])!;
    expect(n).toContain('종목 2개의 시세를 받지 못했습니다');
    expect(n).toContain('시세가 없는 것이 아니라 받지 못한 것입니다');
    expect(n).toContain('인증 만료');
    expect(n).toContain(QUICK_QUOTE_ROUTE.path);
  });

  it('여섯이 같은 사유로 실패해도 사유는 한 번만 적는다', () => {
    const errs = Array.from({ length: 6 }, () => new Error('API Error: 500 — 시세 서버 점검 중'));
    const n = quickQuoteFailNote(errs)!;
    expect(n).toContain('종목 6개');
    expect(n.match(/시세 서버 점검 중/g)!.length).toBe(1);
    expect(n.match(/요청:/g)!.length).toBe(1);
  });

  it('사유가 갈리면 하나로 줄이지 않고 전부 낸다 — 라우트는 한 번만', () => {
    const n = quickQuoteFailNote([
      new Error('인증 만료'),
      new Error('서버가 응답하지 않습니다 (110초 대기)'),
    ])!;
    expect(n).toContain('인증 만료');
    expect(n).toContain('서버가 응답하지 않습니다 (110초 대기)');
    expect(n.match(/요청:/g)!.length).toBe(1);
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    const n = quickQuoteFailNote([new Error('Network request failed')])!;
    expect(n).toContain(NETWORK_FAIL_TEXT);
    expect(n).not.toContain('Network request failed');
  });

  it('사람이 읽을 말이 없는 기술 문자열은 버리지 않되 앞세우지 않는다', () => {
    const n = quickQuoteFailNote([new Error('API Error: 500')])!;
    expect(n).toContain('API Error: 500');
    expect(n).toContain('서버 연결을 확인해 주세요.');
  });
});

// ── 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ² — 받은 0건을 «없다» 로 단정하지 않는다 ──────────────
describe('mockTradingSection — 서버가 못 물어본 계좌가 있으면 0건을 단정하지 않는다(§178)', () => {
  const UNREACHABLE =
    '계좌 1개의 보유 종목을 불러오지 못했습니다 — 보유가 없는 것인지 확인되지 않았습니다.';

  it('받은 회가 0건이어도 못 물어본 계좌가 있으면 「보유 없음」을 쓰지 않는다', () => {
    const v = mockTradingSection({
      ...base, loadError: false, everLoaded: true, received: 0,
      unknownEmptyNote: UNREACHABLE,
    });
    expect(v.phase).toBe('ok');
    expect(v.emptyText).toBe(UNREACHABLE);
    expect(v.emptyText).not.toContain('보유 없음');
  });

  it('낡은 회에도 「마지막으로 받았을 때는 비어 있었습니다」를 대신하고, 실패 사유는 남긴다', () => {
    const v = mockTradingSection({
      ...base, loadError: true, everLoaded: true, received: 0,
      failNote: '인증이 만료되었습니다.',
      unknownEmptyNote: UNREACHABLE,
    });
    expect(v.phase).toBe('stale');
    expect(v.emptyText).toContain(UNREACHABLE);
    expect(v.emptyText).toContain('인증이 만료되었습니다.');
    expect(v.emptyText).not.toContain('비어 있었습니다');
  });

  it('0건이 아니면 목록 자리의 말을 한 글자도 안 바꾼다(그 줄은 화면이 따로 적는다)', () => {
    const v = mockTradingSection({
      ...base, loadError: false, everLoaded: true, received: 3,
      unknownEmptyNote: UNREACHABLE,
    });
    expect(v.emptyText).toBe('보유 없음');
    expect(v.countText).toBe('3');
  });

  it('사유가 없거나 빈 문자열이면 종전 문구 그대로다 — 지어내지 않는다', () => {
    for (const note of [null, undefined, '   ']) {
      const v = mockTradingSection({
        ...base, loadError: false, everLoaded: true, received: 0, unknownEmptyNote: note,
      });
      expect(v.emptyText).toBe('보유 없음');
    }
  });

  it('한 번도 못 받은 회는 헤더가 없다 — 그 갈래는 그대로 「0건이 아니다」라고 말한다', () => {
    const v = mockTradingSection({
      ...base, loadError: true, everLoaded: false, received: 0, unknownEmptyNote: UNREACHABLE,
    });
    expect(v.phase).toBe('never');
    expect(v.emptyText).toContain('0건이라는 뜻이 아닙니다');
  });
});

/* ------------------------------------------------------------------ *
 * 세 카드의 성패를 «자기 라우트» 로 가른다 (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ)
 * ------------------------------------------------------------------ */
describe('mockTradingLoadStatus — 카드마다 자기 라우트의 성패를 쥔다', () => {
  it('성공한 회는 실패가 아니고 사유도 없다 · 받아 본 적이 생긴다', () => {
    const st = mockTradingLoadStatus({ err: null }, HOLDINGS_ROUTE, false);
    expect(st).toEqual({ loadError: false, everLoaded: true, failNote: null });
  });

  it('거절된 회는 «그 카드의» 라우트를 사유에 적는다 — 다른 카드 경로를 적지 않는다', () => {
    const st = mockTradingLoadStatus(
      { err: new Error('API Error: 500 — boom') },
      EXECUTED_ROUTE,
      true,
    );
    expect(st.loadError).toBe(true);
    expect(st.failNote).toContain('/api/account/executed');
    expect(st.failNote).not.toContain('/api/account/holdings');
    expect(st.failNote).not.toContain('/api/instances/dashboard');
  });

  it('★실패가 `everLoaded` 를 내리지 않는다★ — 「한 번도 못 받았다」와 「낡았다」는 다른 사실이다', () => {
    const fresh = mockTradingLoadStatus({ err: new Error('x') }, HOLDINGS_ROUTE, false);
    expect(fresh.everLoaded).toBe(false);
    expect(mockTradingSection({ ...fresh, received: 0, emptyLabel: '보유 없음' }).phase).toBe('never');

    const had = mockTradingLoadStatus({ err: new Error('x') }, HOLDINGS_ROUTE, true);
    expect(had.everLoaded).toBe(true);
    expect(mockTradingSection({ ...had, received: 2, emptyLabel: '보유 없음' }).phase).toBe('stale');
  });

  it('★한 카드가 막혀도 다른 카드는 «성공» 으로 선다★ — 종전 `Promise.all` 이 넷을 함께 물들인 그 자리', () => {
    const hold = mockTradingLoadStatus({ err: null }, HOLDINGS_ROUTE, false);
    const exec = mockTradingLoadStatus({ err: new Error('API Error: 500 — 장부 조회 실패') }, EXECUTED_ROUTE, false);
    const bal = mockTradingLoadStatus({ err: null }, MOCK_BALANCE_ROUTE, false);

    // 보유·잔고는 받은 대로 그린다 — 숫자를 「—」로 뭉개지 않는다.
    const hv = mockTradingSection({ ...hold, received: 3, emptyLabel: '보유 없음' });
    expect(hv.phase).toBe('ok');
    expect(hv.countsKnown).toBe(true);
    expect(hv.countText).toBe('3');
    expect(hv.staleNote).toBeNull();
    expect(mockTradingSection({ ...bal, received: 1, emptyLabel: '' }).phase).toBe('ok');

    // 막힌 것은 체결뿐이고, 그 카드만 「0건이 아니다」라고 말한다.
    const ev = mockTradingSection({ ...exec, received: 0, emptyLabel: '체결 없음' });
    expect(ev.phase).toBe('never');
    expect(ev.countsKnown).toBe(false);
    expect(ev.countText).toBe(UNKNOWN_COUNT_TEXT);
    expect(ev.emptyText).toContain('0건이라는 뜻이 아닙니다');
    expect(ev.emptyText).toContain('/api/account/executed');
  });

  it('사유를 한 마디도 못 얻어도 라우트 줄은 남는다 — 어디가 막혔는지가 문의의 시작이다', () => {
    const st = mockTradingLoadStatus({ err: {} }, MOCK_BALANCE_ROUTE, false);
    expect(st.failNote).toContain('/api/instances/dashboard');
    expect(st.failNote).toContain('잔고');
  });

  it('「잔고」 라우트 한 줄은 화면 카드 제목과 같은 말이다 — 새 어휘를 짓지 않았다', () => {
    expect(MOCK_BALANCE_ROUTE).toEqual({ label: '잔고', path: '/api/instances/dashboard' });
  });

  it('settle() 은 거절을 값으로 바꾼다 — `Promise.all` 이 형제의 답을 못 버리게', async () => {
    const boom = new Error('nope');
    const [a, b] = await Promise.all([
      settle(Promise.resolve(7)),
      settle(Promise.reject(boom)),
    ]);
    expect(a).toEqual({ data: 7, err: null });
    expect(b).toEqual({ data: null, err: boom });
  });
});
