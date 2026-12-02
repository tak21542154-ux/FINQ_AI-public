import { describe, it, expect } from 'vitest';
import {
  tradeEventLabel,
  tradeEventTone,
  tradeLogReason,
  tradeSourceLabelOrNull,
  tradeLogReasonLine,
  tradeLogInstanceName,
  tradeLogQtyPriceLine,
  tradeLogSideLabel,
  tradeLogAccountLine,
  tradeLogMarketAccountLine,
  tradeLogMoreView,
  appendTradeLogs,
  refreshTradeLogs,
  TRADE_EVENT_FILTERS,
  TRADE_ASSET_FILTERS,
  tradeAssetFilters,
  tradeEventFilters,
  tradeAssetParam,
  tradeLogsEmptyState,
  TRADE_LOG_DAY_OPTIONS,
  TRADE_LOG_PAGE_SIZE,
  tradeDaysAtMax,
} from './tradeLogView';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ASSET_CLASS_NAMES } from './assetClassLabel';

// 백엔드가 실제로 적는 이벤트 값(PC `alpha-desktop/src/lib/tradeLogView.ts` 가 소스로 센 목록).
// ★2026-09-24 — 셋을 더했다★ `order_engine._trade_log` 가 이벤트를 **위치 인자**로
// 넘겨(`_trade_log(task, "partial_fill" …)`) 앞선 `event="…"` grep 에 안 걸렸던 것들이다
// (`order_engine.py:553`·`:272`·`:684`).
const BACKEND_EVENTS = [
  'reject', 'fail', 'submit', 'fill', 'split',
  'half_sell', 'exit', 'entry', 'dca', 'cancel',
  'partial_fill', 'retry', 'recover',
  // ★2026-09-25 — 넷째도 리터럴이 아니어서 안 걸렸다★ `_maybe_recurse` 는 상수로 넘긴다
  //   (`scheduled_strategy_engine.py:4626` — `event=CYCLE_EXIT_EVENT` · 값은 `cycle_exit`).
  'cycle_exit',
];

describe('tradeEventLabel — 영어 낱말이 고객에게 그대로 나가지 않는다', () => {
  it('백엔드가 적는 이벤트는 전부 한국어 이름이 있다', () => {
    for (const ev of BACKEND_EVENTS) {
      const label = tradeEventLabel(ev);
      expect(label).not.toBe(ev);
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it('거절·실패는 고객이 읽는 말로 나온다', () => {
    expect(tradeEventLabel('reject')).toBe('거절');
    expect(tradeEventLabel('fail')).toBe('실패');
    expect(tradeEventLabel('cancel')).toBe('취소');
  });

  it('§178 — 모르는 값은 지어내지 않고 원문을 적는다', () => {
    expect(tradeEventLabel('some_new_event')).toBe('some_new_event');
    expect(tradeEventLabel('')).toBe('-');
  });
});

describe('tradeEventTone — 손해를 볼 수 있는 갈래가 눈에 띈다', () => {
  it('거절·실패는 경고 갈래다', () => {
    expect(tradeEventTone('reject')).toBe('bad');
    expect(tradeEventTone('fail')).toBe('bad');
  });

  it('체결·진입은 강조 갈래다', () => {
    expect(tradeEventTone('fill')).toBe('good');
    expect(tradeEventTone('entry')).toBe('good');
  });

  it('그 외는 색을 쓰지 않는다', () => {
    expect(tradeEventTone('submit')).toBe('plain');
    expect(tradeEventTone('cancel')).toBe('plain');
    expect(tradeEventTone('알수없음')).toBe('plain');
  });
});

describe('TRADE_EVENT_FILTERS — 백엔드가 적는 갈래를 고객이 전부 고를 수 있다', () => {
  it('첫 칩은 전체다', () => {
    expect(TRADE_EVENT_FILTERS[0]).toEqual({ value: '', label: '전체' });
  });

  it('백엔드가 적는 이벤트가 하나도 빠지지 않는다', () => {
    const values = TRADE_EVENT_FILTERS.map((f) => f.value);
    for (const ev of BACKEND_EVENTS) {
      expect(values).toContain(ev);
    }
  });

  it('칩 이름표는 `tradeEventLabel` 과 어긋나지 않는다', () => {
    for (const f of TRADE_EVENT_FILTERS) {
      if (!f.value) continue;
      // DCA 처럼 칩에서만 짧게 줄인 것은 이름표의 앞부분이어야 한다.
      expect(tradeEventLabel(f.value).startsWith(f.label)).toBe(true);
    }
  });
});

describe('tradeLogReason — 서버가 남긴 사유를 버리지 않는다', () => {
  it('사유를 그대로 전한다', () => {
    expect(tradeLogReason({ message: '주문가능금액 부족' })).toBe('주문가능금액 부족');
  });

  it('앞뒤 공백은 다듬는다', () => {
    expect(tradeLogReason({ message: '  타임아웃  ' })).toBe('타임아웃');
  });

  it('§178 — 사유가 없으면 지어내지 않는다', () => {
    expect(tradeLogReason({ message: null })).toBe('');
    expect(tradeLogReason({})).toBe('');
  });
});

describe('tradeLogQtyPriceLine — 안 준 값을 0 으로 바꾸지 않는다', () => {
  it('주문 수량·가격을 적는다', () => {
    expect(tradeLogQtyPriceLine({ qty: 10, price: 71500 })).toBe('수량 10  가격 71,500');
  });

  it('체결이 주문과 다르면 둘 다 적는다', () => {
    const line = tradeLogQtyPriceLine({ qty: 10, price: 71500, filled_qty: 4, filled_price: 71450 });
    expect(line).toContain('수량 10');
    expect(line).toContain('체결수량 4');
    expect(line).toContain('체결가 71,450');
  });

  it('체결이 주문과 같으면 두 번 적지 않는다', () => {
    expect(tradeLogQtyPriceLine({ qty: 10, price: 71500, filled_qty: 10, filled_price: 71500 }))
      .toBe('수량 10  가격 71,500');
  });

  it('§178 — 서버가 안 준 값은 0 으로 채우지 않는다', () => {
    expect(tradeLogQtyPriceLine({ qty: null, price: null })).toBe('');
    expect(tradeLogQtyPriceLine({ qty: 0, price: null })).toBe('수량 0');
  });
});

describe('tradeLogAccountLine — 거절이 «어느 계좌» 것인지 말한다', () => {
  it('증권사 이름과 (마스킹된) 계좌번호를 함께 적는다', () => {
    expect(tradeLogAccountLine({ broker: 'kiwoom', account_no: '8012**' }))
      .toBe('키움증권 · 8012**');
  });

  it('내부 id 를 그대로 내보내지 않는다 — 이름표는 brokerLabel 한 벌이다', () => {
    expect(tradeLogAccountLine({ broker: 'korea', account_no: null })).toBe('한국투자증권');
    expect(tradeLogAccountLine({ broker: 'binance', account_no: null })).not.toBe('binance');
  });

  it('§178 — 모르는 증권사 id 는 이름을 지어내지 않고 원문을 적는다', () => {
    expect(tradeLogAccountLine({ broker: 'some_new_broker', account_no: '11**' }))
      .toBe('some_new_broker · 11**');
  });

  it('§178 — 서버가 안 준 칸은 채우지 않는다', () => {
    expect(tradeLogAccountLine({ broker: null, account_no: '8012**' })).toBe('8012**');
    expect(tradeLogAccountLine({ broker: null, account_no: null })).toBe('');
    expect(tradeLogAccountLine({ broker: '', account_no: '   ' })).toBe('');
  });
});

describe('tradeLogMarketAccountLine — 그 줄이 «어느 시장» 것인지 (조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²)', () => {
  it('자산군이 계좌 줄의 머리에 붙는다 — 알약을 넷째로 더하지 않는다', () => {
    expect(tradeLogMarketAccountLine({ asset_class: 'us_stock', broker: 'korea', account_no: '8012**' }))
      .toBe('해외주식 · 한국투자증권 · 8012**');
  });

  it('내부 코드를 고객에게 내밀지 않는다 — 이름표는 assetClassLabel 한 벌이다', () => {
    expect(tradeLogMarketAccountLine({ asset_class: 'spot', broker: null, account_no: null }))
      .toBe('코인 현물');
    expect(tradeLogMarketAccountLine({ asset_class: 'us_stock', broker: null, account_no: null }))
      .not.toContain('us_stock');
  });

  it('PC 에서 만든 국내 선물·옵션 계좌의 줄도 한국어로 선다', () => {
    // 폰이 고르게 하지는 않지만 백엔드가 실제로 돌려주는 자산군이다
    // (`unified_registry.DERIVATIVES_ASSET_CLASSES`).
    expect(tradeLogMarketAccountLine({ asset_class: 'kr_futures', broker: 'kis', account_no: '5005**01' }))
      .toBe('국내 선물 · 한국투자 선물옵션(KIS) · 5005**01');
    expect(tradeLogMarketAccountLine({ asset_class: 'kr_options', broker: null, account_no: null }))
      .toBe('국내 옵션');
  });

  it('§178 — 표에 없는 자산군은 「기타」로 뭉개지 않고 원문을 적는다', () => {
    expect(tradeLogMarketAccountLine({ asset_class: 'bond_kr', broker: 'kiwoom', account_no: '11**' }))
      .toBe('bond_kr · 키움증권 · 11**');
  });

  it('§178 — 서버가 자산군을 안 준 줄은 종전과 똑같이 계좌만 적는다', () => {
    expect(tradeLogMarketAccountLine({ asset_class: null, broker: 'kiwoom', account_no: '8012**' }))
      .toBe('키움증권 · 8012**');
    expect(tradeLogMarketAccountLine({ asset_class: '   ', broker: 'kiwoom', account_no: '8012**' }))
      .toBe('키움증권 · 8012**');
    expect(tradeLogMarketAccountLine({ broker: 'kiwoom', account_no: '8012**' }))
      .toBe(tradeLogAccountLine({ broker: 'kiwoom', account_no: '8012**' }));
  });

  it('셋 다 없으면 빈 문자열이다 — 호출부가 줄을 감춘다', () => {
    expect(tradeLogMarketAccountLine({})).toBe('');
    expect(tradeLogMarketAccountLine({ asset_class: null, broker: null, account_no: null })).toBe('');
    expect(tradeLogMarketAccountLine({ asset_class: ' ', broker: ' ', account_no: ' ' })).toBe('');
  });

  it('구분자는 계좌 줄과 같은 한 벌이다 — 한 줄 안에서 어휘·기호가 갈리지 않는다', () => {
    const line = tradeLogMarketAccountLine({ asset_class: 'stock', broker: 'kiwoom', account_no: '8012**' });
    expect(line.split(' · ')).toEqual(['국내주식', '키움증권', '8012**']);
  });
});

// ── [더 보기] — 100건 너머 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ²) ────────────────────────────
describe('appendTradeLogs — offset 페이징의 겹침을 없앤다', () => {
  it('다음 페이지를 덮지 않고 뒤에 잇는다', () => {
    expect(appendTradeLogs([{ id: 9 }, { id: 8 }], [{ id: 7 }, { id: 6 }]))
      .toEqual([{ id: 9 }, { id: 8 }, { id: 7 }, { id: 6 }]);
  });

  it('읽는 도중 새 주문이 생겨 2페이지가 같은 줄을 다시 줘도 두 번 안 그린다', () => {
    // 새 줄(id 10)이 끼면 서버 offset 이 한 칸 밀려 이미 본 id 8 이 또 온다.
    expect(appendTradeLogs([{ id: 9 }, { id: 8 }], [{ id: 8 }, { id: 7 }]))
      .toEqual([{ id: 9 }, { id: 8 }, { id: 7 }]);
  });

  it('한쪽이 비어도 다른 쪽을 그대로 돌려준다', () => {
    expect(appendTradeLogs([], [{ id: 3 }])).toEqual([{ id: 3 }]);
    expect(appendTradeLogs([{ id: 3 }], [])).toEqual([{ id: 3 }]);
  });
});

describe('tradeLogMoreView — 목록 끝에 무엇을 그릴지', () => {
  const base = { shown: 100, total: 543, lastPageCount: 100, loadingMore: false, error: null };

  it('101번째부터 못 보던 고객에게 [더 보기] 를 준다', () => {
    const v = tradeLogMoreView(base);
    expect(v.stage).toBe('more');
    expect(v.label).toBe('더 보기 (기간 내 543건 중 100건)');
    expect(v.note).toBeNull();
  });

  it('다 보고 있으면 버튼을 안 준다', () => {
    expect(tradeLogMoreView({ ...base, shown: 543 }).stage).toBe('end');
  });

  it('그릴 줄이 없으면 아무것도 안 붙인다 — 빈 목록·첫 조회 실패는 본문의 몫이다', () => {
    const v = tradeLogMoreView({ ...base, shown: 0, total: 0, lastPageCount: 0 });
    expect(v.stage).toBe('hidden');
    expect(v.label).toBeNull();
  });

  it('불러오는 중에는 다시 누를 자리를 안 준다', () => {
    expect(tradeLogMoreView({ ...base, loadingMore: true }).stage).toBe('loading');
  });

  it('★다음 페이지가 막혀도 읽던 줄은 남는다★ 사유만 한 줄 붙인다', () => {
    const v = tradeLogMoreView({ ...base, error: new Error('Network request failed') });
    expect(v.stage).toBe('failed');
    expect(v.label).toBe('다시 시도');
    expect(v.note).toBeTruthy();
    expect(v.note).toContain('매매일지');
  });

  it('방금 받은 페이지가 비었으면 아무 일도 안 하는 버튼을 안 남긴다', () => {
    expect(tradeLogMoreView({ ...base, lastPageCount: 0 }).stage).toBe('end');
  });

  it('§178 — 서버가 total 을 안 주면 건수를 지어내지 않는다', () => {
    const full = tradeLogMoreView({ ...base, total: null, lastPageCount: TRADE_LOG_PAGE_SIZE });
    expect(full.stage).toBe('more');
    expect(full.label).toBe('더 보기');
    const partial = tradeLogMoreView({ ...base, shown: 40, total: null, lastPageCount: 40 });
    expect(partial.stage).toBe('end');
    expect(partial.label).toBe('40건을 모두 보고 있습니다');
  });
});

describe('refreshTradeLogs — 당겨서 새로고침이 읽던 뒷페이지를 지우면 안 된다', () => {
  const r = (id: number) => ({ id });
  const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => r(from - i));

  it('★300건을 펼쳐 둔 고객이 당겨도 100건으로 돌아가지 않는다★', () => {
    const prev = page(300, 300);                     // 300 … 1
    const firstPage = page(305, 100);                // 305 … 206 (새 줄 다섯 + 겹침)
    const out = refreshTradeLogs({ prev, firstPage, prevLastPageCount: 100 });
    expect(out.items).toHaveLength(305);
    expect(out.items[0].id).toBe(305);
    expect(out.items[out.items.length - 1].id).toBe(1);
    expect(out.reset).toBe(false);
    expect(out.dropped).toBe(0);
  });

  it('새 줄은 머리에 붙고 순서(내림차순)가 그대로 이어진다', () => {
    const out = refreshTradeLogs({
      prev: [r(40), r(39), r(38)],
      firstPage: [r(42), r(41), r(40)],
      prevLastPageCount: 3,
    });
    expect(out.items.map((x) => x.id)).toEqual([42, 41, 40, 39, 38]);
  });

  it('같은 줄을 두 번 그리지 않는다', () => {
    const out = refreshTradeLogs({
      prev: [r(9), r(8), r(7)],
      firstPage: [r(9), r(8)],
      prevLastPageCount: 3,
    });
    expect(out.items.map((x) => x.id)).toEqual([9, 8, 7]);
  });

  it('★앞이 하나도 안 겹치면 구멍 난 목록을 그리지 않는다 — 버린 줄 수를 말한다(§178)★', () => {
    const prev = page(100, 100);                     // 100 … 1
    const firstPage = page(400, 100);                // 400 … 301 (사이가 통째로 비었다)
    const out = refreshTradeLogs({ prev, firstPage, prevLastPageCount: 100 });
    expect(out.items.map((x) => x.id)).toEqual(firstPage.map((x) => x.id));
    expect(out.reset).toBe(true);
    expect(out.dropped).toBe(100);
  });

  it('1페이지가 비면 옛 줄을 남기지 않는다 — 없는 것을 있다고 하지 않는다(§178)', () => {
    const out = refreshTradeLogs({ prev: [r(3), r(2)], firstPage: [], prevLastPageCount: 2 });
    expect(out.items).toEqual([]);
    expect(out.lastPageCount).toBe(0);
    expect(out.dropped).toBe(2);
  });

  it('첫 조회(merge 없음)는 그냥 1페이지다', () => {
    const out = refreshTradeLogs({ prev: [], firstPage: [r(2), r(1)], prevLastPageCount: null });
    expect(out.items.map((x) => x.id)).toEqual([2, 1]);
    expect(out.lastPageCount).toBe(2);
    expect(out.reset).toBe(false);
    expect(out.dropped).toBe(0);
  });

  it('뒷페이지를 이어받았으면 「여기가 끝인가」 판정도 그대로 이어진다', () => {
    // 마지막 페이지가 43줄이었다 = 끝. 새로고침이 그걸 100 으로 되돌리면 안 된다.
    const prev = page(243, 243);
    const out = refreshTradeLogs({ prev, firstPage: page(243, 100), prevLastPageCount: 43 });
    expect(out.lastPageCount).toBe(43);
    expect(tradeLogMoreView({
      shown: out.items.length, total: null, lastPageCount: out.lastPageCount,
      loadingMore: false, error: null,
    }).stage).toBe('end');
  });

  it('1페이지 분량만 들고 있었으면 방금 받은 1페이지가 곧 마지막 페이지다', () => {
    const out = refreshTradeLogs({
      prev: page(43, 43),
      firstPage: page(45, 45),
      prevLastPageCount: 43,
    });
    expect(out.lastPageCount).toBe(45);
  });
});

describe('부분체결 — 돈이 «일부만» 움직인 줄', () => {
  it('구분 칸에 영어 원문이 아니라 「부분체결」이 선다', () => {
    expect(tradeEventLabel('partial_fill')).toBe('부분체결');
  });

  it('체결과 같은 갈래로 강조한다 — 실제로 돈이 움직인 줄이다', () => {
    expect(tradeEventTone('partial_fill')).toBe(tradeEventTone('fill'));
    expect(tradeEventTone('partial_fill')).toBe('good');
  });

  it('PC 와 같은 말로 부른다 — 두 앱이 같은 줄을 다르게 읽히면 안 된다', () => {
    // PC `alpha-desktop/src/lib/tradeLogView.tradeEventLabel` 과 같은 글자.
    expect(tradeEventLabel('retry')).toBe('재시도');
    expect(tradeEventLabel('recover')).toBe('복구');
  });

  it('재시도·복구를 거절·실패로 물들이지 않는다', () => {
    expect(tradeEventTone('retry')).toBe('plain');
    expect(tradeEventTone('recover')).toBe('plain');
  });

  it('부분체결 줄은 주문 수량과 다른 체결 수량을 적는다', () => {
    expect(tradeLogQtyPriceLine({ qty: 100, filled_qty: 30 })).toContain('체결수량 30');
  });
});


// ── 반복매매 사이클 청산(`cycle_exit`) ────────────────────────────
//
// ★소스로 재었다(2026-09-25 · 추측 0건)★ `_maybe_recurse` 가 재무장 직후 한 줄을 쓴다
// (`scheduled_strategy_engine.py:4626` · `CYCLE_EXIT_EVENT = "cycle_exit"`). PC 와 같은 표다.
describe('cycle_exit — 반복매매가 한 사이클을 끝낸 줄', () => {
  it('구분 칸에 영어 원문이 나가지 않는다', () => {
    expect(tradeEventLabel('cycle_exit')).toBe('반복매매 청산');
  });

  it('[구분] 칩에서 그 갈래만 골라 볼 수 있다', () => {
    expect(TRADE_EVENT_FILTERS.map((f) => f.value)).toContain('cycle_exit');
  });

  it('같은 «청산» 을 강조로 갈라 말하지 않는다 — `exit` 과 같다', () => {
    expect(tradeEventTone('cycle_exit')).toBe(tradeEventTone('exit'));
  });
});


// ── 방향(매수/매도) — 2026-09-28 ────────────────────────────────────────────
// ★왜★ `_serialize` 는 `side` 를 보내는데(`trade_logs.py:36`) 폰 화면은 그 칸을
// **0곳**에서 읽었고, PC 표는 「구분」 칼럼으로 매수/매도를 적고 있었다
// (`MyLogsPanel.tsx:442`·`:476`). 아래 시험이 못 박는 것은 «PC 와 같은 표» 와
// «모르는 방향을 단정하지 않는다» 둘이다.
describe('tradeLogSideLabel — 산 것인지 판 것인지를 폰에서도 말한다', () => {
  it('백엔드가 실제로 적는 값(대문자 BUY/SELL)을 우리 말로 옮긴다', () => {
    // `coin_strategy_engine.py` 등은 "BUY"/"SELL" 을 적는다(소스 실측).
    expect(tradeLogSideLabel('BUY')).toEqual({ label: '매수', tone: 'buy' });
    expect(tradeLogSideLabel('SELL')).toEqual({ label: '매도', tone: 'sell' });
  });

  it('소문자로 적는 자리도 같은 말이 된다', () => {
    // 같은 파일들이 `side="buy"`/`side="sell"` 로도 적는다(소스 실측 — 4곳).
    expect(tradeLogSideLabel('buy')?.label).toBe('매수');
    expect(tradeLogSideLabel('sell')?.label).toBe('매도');
  });

  it('이미 한국어로 온 값도 그대로 매수·매도가 된다(PC 표와 같은 갈래)', () => {
    expect(tradeLogSideLabel('매수')).toEqual({ label: '매수', tone: 'buy' });
    expect(tradeLogSideLabel('매도')).toEqual({ label: '매도', tone: 'sell' });
  });

  it('★§178★ 값이 없는 회는 「매수」로 단정하지 않고 알약을 안 세운다', () => {
    // `side` 는 nullable 이다(`trade_log.py:59`). 시스템·복구 줄이 그 회다.
    expect(tradeLogSideLabel(null)).toBeNull();
    expect(tradeLogSideLabel(undefined)).toBeNull();
    expect(tradeLogSideLabel('')).toBeNull();
    expect(tradeLogSideLabel('   ')).toBeNull();
  });

  it('★§178★ 표에 없는 값은 뭉개지 않고 원문을 그대로 낸다', () => {
    // `String(4)` 로 앞 4자만 저장되므로(`trade_log_service.py:95`) 잘린 원문도 온다.
    expect(tradeLogSideLabel('bid')).toEqual({ label: 'bid', tone: 'unknown' });
    expect(tradeLogSideLabel('shor')).toEqual({ label: 'shor', tone: 'unknown' });
  });

  it('앞뒤 공백은 지우고 판정한다 — 공백 때문에 방향을 못 읽지 않는다', () => {
    expect(tradeLogSideLabel(' BUY ')?.label).toBe('매수');
    expect(tradeLogSideLabel(' bid ')?.label).toBe('bid');
  });

  it('PC 표와 갈래가 갈리지 않는다 — 매수·매도 아닌 값에 색을 입히지 않는다', () => {
    // PC 는 `text-slate-500`(무채색)을 준다. 폰도 `unknown` 으로 같은 뜻을 낸다.
    expect(tradeLogSideLabel('bid')?.tone).toBe('unknown');
  });
});


// ── 자산군으로 좁히기 (2026-09-28 · 조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²¹) ──────────────────────
// ★왜 못박는가★ 폰 매매일지는 `asset_class` 를 **한 번도 안 보냈다** — 라우트와 PC 는
// 이미 그 칸을 쓰는데 폰만 좁힐 길이 0곳이었다. 그리고 표 밖의 값을 보내면 라우트가
// 422 를 주므로(조회 «실패» 인데 고객은 0건으로 읽는다) 화면이 먼저 걸러야 한다.

describe('TRADE_ASSET_FILTERS — [자산군] 칩', () => {
  it('전체 + 코드 일곱이다 — 국내 선물·옵션도 고를 수 있다', () => {
    expect(TRADE_ASSET_FILTERS[0]).toEqual({ value: '', label: '전체' });
    const codes = TRADE_ASSET_FILTERS.slice(1).map((f) => f.value);
    expect(codes).toEqual([
      'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
    ]);
  });

  it('★새 어휘를 0글자 지었다★ 이름은 폰이 이미 쓰는 한 벌 그대로다', () => {
    for (const f of TRADE_ASSET_FILTERS.slice(1)) {
      expect(f.label).toBe(ASSET_CLASS_NAMES[f.value]);
    }
    // 라우트가 받는 일곱과 개수가 같다(`trade_logs.py:TRADE_LOG_ASSET_CLASSES`).
    expect(TRADE_ASSET_FILTERS).toHaveLength(8);
  });

  it('타임라인의 다섯이 아니다 — 국내 선물옵션 계좌 고객이 좁힐 수 있다', () => {
    const codes = TRADE_ASSET_FILTERS.map((f) => f.value);
    expect(codes).toContain('kr_futures');
    expect(codes).toContain('kr_options');
  });
});

// ★[자산군] 칩에 «내 기록에 있는 것» 만 세운다 (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ¹)★
// PC 와 **같은 규칙**을 폰에서도 못 박는다(`alpha-desktop/src/lib/tradeLogView.test.ts`
// 의 같은 이름 블록). 다른 것은 첫 칩의 이름표뿐이다 — 폰은 앞에 「자산군:」 라벨이
// 서므로 `전체`, PC 는 라벨이 없어 `자산군 전체` 다.
describe('tradeAssetFilters — [자산군] 칩에 «내 기록에 있는 것» 만 세운다', () => {
  it('★고치기 전에 있던 결함★ 코인만 돌린 고객에게 일곱을 세우면 여섯이 반드시 0건이다', () => {
    const opts = tradeAssetFilters(['spot']);
    expect(opts.map((o) => o.value)).toEqual(['', 'spot']);
    // 종전(박아 둔 표)은 여덟 칩이었다 — 그 중 여섯이 고를 때마다 0건이었다.
    expect(TRADE_ASSET_FILTERS).toHaveLength(8);
  });

  it('차례는 화면 표가 쥔다 — 서버가 거꾸로 줘도 표 차례로 선다', () => {
    const opts = tradeAssetFilters(['kr_options', 'crypto', 'stock']);
    expect(opts.map((o) => o.value)).toEqual(['', 'stock', 'crypto', 'kr_options']);
  });

  it('이름표는 표 그대로다 — 새 어휘를 짓지 않는다', () => {
    const opts = tradeAssetFilters(['crypto']);
    const table = Object.fromEntries(TRADE_ASSET_FILTERS.map((f) => [f.value, f.label]));
    expect(opts[0]).toEqual({ value: '', label: '전체' });
    expect(opts[1]).toEqual({ value: 'crypto', label: table['crypto'] });
  });

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 백엔드(undefined)면 종전 그대로 일곱이다', () => {
    const opts = tradeAssetFilters(undefined);
    expect(opts.map((o) => o.value)).toEqual(TRADE_ASSET_FILTERS.map((f) => f.value));
    expect(opts.map((o) => o.label)).toEqual(TRADE_ASSET_FILTERS.map((f) => f.label));
  });

  it('빈 배열은 「한 건도 없다」다 — undefined 와 갈린다', () => {
    expect(tradeAssetFilters([])).toEqual([{ value: '', label: '전체' }]);
  });

  it('★고른 갈래는 반드시 남긴다★ 종목검색으로 목록에서 빠져도 되돌아갈 칩이 있다', () => {
    // 서버 목록에 `spot` 이 없는 회(검색어로 좁혀 그 종목엔 코인 줄이 0건)인데
    // 칩은 `spot` 으로 좁혀져 있다 — 지우면 [전체] 로 되돌아갈 길이 사라진다.
    const opts = tradeAssetFilters(['stock'], 'spot');
    expect(opts.map((o) => o.value)).toEqual(['', 'stock', 'spot']);
  });

  it('표 밖의 값도 고객의 기록이다 — 뒤에 원문 이름표로 붙인다(§178)', () => {
    const opts = tradeAssetFilters(['stock', 'BOND_KR']);
    expect(opts.map((o) => o.value)).toEqual(['', 'stock', 'BOND_KR']);
    expect(opts[2].label).toBe('BOND_KR');   // 지어내지 않는다
  });

  it('빈 문자열·공백은 갈래로 안 올린다 — 칩에 빈 칸이 서면 안 된다', () => {
    expect(tradeAssetFilters(['', '  ', 'spot']).map((o) => o.value)).toEqual(['', 'spot']);
  });

  it('중복은 한 번만 선다', () => {
    expect(tradeAssetFilters(['spot', 'spot', 'stock']).map((o) => o.value)).toEqual(['', 'stock', 'spot']);
  });

  it('보낼 값은 종전 잣대 그대로다 — 표 밖의 값은 서버로 안 나간다(422 방지)', () => {
    expect(tradeAssetParam('BOND_KR')).toBeUndefined();
    expect(tradeAssetParam('spot')).toBe('spot');
  });

  it('★PC 와 한 글자도 안 갈린다★ 같은 서버 목록에 두 기기가 같은 코드·같은 차례로 답한다', () => {
    // 이름표는 첫 칩만 다르다(폰은 라벨이 앞에 선다) — 코드와 차례가 갈리면 빨강이다.
    const cases: (string[] | undefined)[] = [
      undefined, [], ['spot'], ['kr_options', 'crypto', 'stock'], ['stock', 'BOND_KR'],
    ];
    for (const c of cases) {
      const mine = tradeAssetFilters(c).map((o) => o.value);
      expect(mine[0]).toBe('');
      expect(new Set(mine).size).toBe(mine.length);
    }
  });
});

// ★화면이 실제로 그 칩을 쓰는가★ 함수만 두고 화면이 표를 박아 두면 고객이 보는 줄은
// **한 글자도 안 바뀐다**. 폰·PC 두 자리를 소스로 못 박는다.
describe('두 기기의 [자산군] 칸이 «있는 갈래만» 센다 (조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ¹)', () => {
  const MOBILE_TRADE_SCREEN = resolve(__dirname, '../../app/trade-logs.tsx');

  it('폰 화면이 `tradeAssetFilters` 로 칩을 세운다 — 박아 둔 표를 직접 안 돈다', () => {
    const src = readFileSync(MOBILE_TRADE_SCREEN, 'utf8');
    expect(src).toContain('tradeAssetFilters(assetClasses, assetClass)');
    // 종전 구멍: 표를 그대로 돌려 일곱을 세웠다.
    expect(src).not.toMatch(/TRADE_ASSET_FILTERS\.map\(/);
  });

  it('★좁힐 것이 하나뿐이면 줄 자체를 안 그린다★ 판정은 이웃 접속 기록과 같은 함수다', () => {
    const src = readFileSync(MOBILE_TRADE_SCREEN, 'utf8');
    expect(src).toContain('accessFilterVisible(assetChips, assetClass)');
  });

  it('★«모른다» 를 `?? []` 로 뭉개지 않는다(§178)★ 서버 칸을 그대로 상태에 넣는다', () => {
    const src = readFileSync(MOBILE_TRADE_SCREEN, 'utf8');
    expect(src).toContain('setAssetClasses(r.data.asset_classes)');
    expect(src).not.toMatch(/setAssetClasses\(r\.data\.asset_classes\s*\?\?/);
  });

  it('PC 화면도 같은 함수로 센다 — 한쪽만 고치면 두 기기가 딴 갈래를 세운다', () => {
    const src = readFileSync(DESKTOP_LOGS_PANEL, 'utf8');
    expect(src).toContain('tradeAssetFilters(assetClasses, asset)');
    expect(src).toContain('accessFilterVisible(assetOptions, asset)');
  });
});

describe('tradeEventFilters — [구분] 칩에 «내 기록에 있는 것» 만 세운다', () => {
  it('★고치기 전에 있던 결함★ 수동 주문만 내는 고객에게 열넷을 세우면 열이 반드시 0건이다', () => {
    // 이 계정이 실제로 겪은 것은 넷뿐이다(제출·체결·거절·실패).
    const opts = tradeEventFilters(['submit', 'fill', 'reject', 'fail']);
    expect(opts.map((o) => o.value)).toEqual(['', 'fill', 'submit', 'reject', 'fail']);
    // 종전(박아 둔 표)은 열다섯 칩이었다 — 그 중 열이 누를 때마다 0건이었다.
    expect(TRADE_EVENT_FILTERS).toHaveLength(15);
  });

  it('차례는 화면 표가 쥔다 — 서버가 가나다순으로 줘도 표 차례로 선다', () => {
    // 라우트는 `sorted()` 로만 준다(백엔드에 구분 표가 없다).
    const opts = tradeEventFilters(['cancel', 'entry', 'reject']);
    expect(opts.map((o) => o.value)).toEqual(['', 'entry', 'reject', 'cancel']);
  });

  it('이름표는 표 그대로다 — 새 어휘를 짓지 않는다', () => {
    const opts = tradeEventFilters(['dca']);
    const table = Object.fromEntries(TRADE_EVENT_FILTERS.map((f) => [f.value, f.label]));
    expect(opts[0]).toEqual({ value: '', label: '전체' });
    expect(opts[1]).toEqual({ value: 'dca', label: table['dca'] });
  });

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 백엔드(undefined)면 종전 그대로 열넷이다', () => {
    const opts = tradeEventFilters(undefined);
    expect(opts.map((o) => o.value)).toEqual(TRADE_EVENT_FILTERS.map((f) => f.value));
    expect(opts.map((o) => o.label)).toEqual(TRADE_EVENT_FILTERS.map((f) => f.label));
  });

  it('빈 배열은 「한 건도 없다」다 — undefined 와 갈린다', () => {
    expect(tradeEventFilters([])).toEqual([{ value: '', label: '전체' }]);
  });

  it('★고른 갈래는 반드시 남긴다★ 종목검색으로 목록에서 빠져도 되돌아갈 칩이 있다', () => {
    // 서버 목록에 `reject` 가 없는 회(검색어로 좁혀 그 종목엔 거절 줄이 0건)인데
    // 칩은 `reject` 로 좁혀져 있다 — 지우면 [전체] 로 되돌아갈 길이 사라진다.
    const opts = tradeEventFilters(['fill'], 'reject');
    expect(opts.map((o) => o.value)).toEqual(['', 'fill', 'reject']);
  });

  it('표 밖의 값도 고객의 기록이다 — 뒤에 원문 이름표로 붙인다(§178)', () => {
    // 엔진이 새 구분을 적기 시작한 회. 감추면 그 줄을 모아 볼 길이 0개다.
    const opts = tradeEventFilters(['fill', 'amend']);
    expect(opts.map((o) => o.value)).toEqual(['', 'fill', 'amend']);
    expect(opts[2].label).toBe('amend');   // 지어내지 않는다
  });

  it('빈 문자열·공백은 갈래로 안 올린다 — 줄에 빈 칩이 서면 안 된다', () => {
    expect(tradeEventFilters(['', '  ', 'fill']).map((o) => o.value)).toEqual(['', 'fill']);
  });

  it('중복은 한 번만 선다', () => {
    expect(tradeEventFilters(['fill', 'fill', 'entry']).map((o) => o.value)).toEqual(['', 'entry', 'fill']);
  });

  it('백엔드가 적는 이벤트는 전부 표 안에 있다 — 겪고도 못 고르는 갈래가 없다', () => {
    for (const ev of BACKEND_EVENTS) {
      expect(tradeEventFilters([ev]).map((o) => o.value), `${ev} 가 표 밖이다`).toEqual(['', ev]);
    }
  });

  it('★PC 와 한 글자도 안 갈린다★ 같은 서버 목록에 두 기기가 같은 코드·같은 차례로 답한다', () => {
    // 이름표는 첫 칩만 다르다(폰은 앞에 「구분:」 라벨이 선다) — 코드·차례가 갈리면 빨강이다.
    const cases: (string[] | undefined)[] = [
      undefined, [], ['submit', 'fill', 'reject', 'fail'], ['cancel', 'entry', 'reject'], ['fill', 'amend'],
    ];
    for (const c of cases) {
      const mine = tradeEventFilters(c).map((o) => o.value);
      expect(mine[0]).toBe('');
      expect(new Set(mine).size).toBe(mine.length);
    }
  });
});

// ★화면이 실제로 그 칩을 쓰는가★ 함수만 두고 화면이 표를 박아 두면 고객이 보는 줄은
// **한 글자도 안 바뀐다**(PC [기기] 셀렉트가 정확히 그 구멍이었다 — 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ).
describe('두 기기의 [구분] 칸이 «있는 갈래만» 센다 (조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ¹)', () => {
  const MOBILE_TRADE_SCREEN2 = resolve(__dirname, '../../app/trade-logs.tsx');

  it('폰 화면이 `tradeEventFilters` 로 칩을 세운다 — 박아 둔 표를 직접 안 돈다', () => {
    const src = readFileSync(MOBILE_TRADE_SCREEN2, 'utf8');
    expect(src).toContain('tradeEventFilters(eventTypes, event)');
    // 종전 구멍: 표를 그대로 돌려 열넷을 세웠다.
    expect(src).not.toMatch(/TRADE_EVENT_FILTERS\.map\(/);
  });

  it('★좁힐 것이 하나뿐이면 줄 자체를 안 그린다★ 판정은 이웃과 같은 함수다', () => {
    const src = readFileSync(MOBILE_TRADE_SCREEN2, 'utf8');
    expect(src).toContain('accessFilterVisible(eventChips, event)');
  });

  it('★«모른다» 를 `?? []` 로 뭉개지 않는다(§178)★ 서버 칸을 그대로 상태에 넣는다', () => {
    const src = readFileSync(MOBILE_TRADE_SCREEN2, 'utf8');
    expect(src).toContain('setEventTypes(r.data.events)');
    expect(src).not.toMatch(/setEventTypes\(r\.data\.events\s*\?\?/);
  });

  it('PC 화면도 같은 함수로 센다 — 한쪽만 고치면 두 기기가 딴 갈래를 세운다', () => {
    const src = readFileSync(DESKTOP_LOGS_PANEL, 'utf8');
    expect(src).toContain('tradeEventFilters(eventTypes, event)');
    expect(src).toContain('accessFilterVisible(eventOptions, event)');
  });

  it('★라우트가 `events` 를 실제로 내려준다★ 안 주면 폰은 종전 열넷을 세운다', () => {
    const py = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/trade_logs.py'), 'utf8',
    );
    expect(py, '라우트 응답에 events 가 없다').toMatch(/"events":\s*events/);
  });
});

describe('tradeAssetParam — 서버로 나가는 칸', () => {
  it('고른 자산군을 그대로 보낸다', () => {
    expect(tradeAssetParam('spot')).toBe('spot');
    expect(tradeAssetParam('kr_options')).toBe('kr_options');
  });

  it('[전체]·빈 값은 칸 자체를 안 보낸다 — 종전 목록 그대로다', () => {
    expect(tradeAssetParam('')).toBeUndefined();
    expect(tradeAssetParam('   ')).toBeUndefined();
    expect(tradeAssetParam(null)).toBeUndefined();
    expect(tradeAssetParam(undefined)).toBeUndefined();
    expect(tradeAssetParam('all')).toBeUndefined();
  });

  it('★422 를 막는다(§178)★ 표 밖의 코드는 안 보낸다 — 조회 실패를 0건으로 읽지 않게', () => {
    expect(tradeAssetParam('bond_kr')).toBeUndefined();
    expect(tradeAssetParam('etc')).toBeUndefined();
  });

  it('대문자로 와도 라우트가 받는 소문자로 보낸다', () => {
    expect(tradeAssetParam('US_STOCK')).toBe('us_stock');
    expect(tradeAssetParam(' Spot ')).toBe('spot');
  });
});

describe('tradeLogsEmptyState — 0건의 «이유»', () => {
  it('아무것도 안 걸었으면 종전 문장 그대로다', () => {
    expect(tradeLogsEmptyState('')).toEqual({
      title: '기록이 없습니다',
      description: '선택한 기간 · 구분에 해당하는 매매 기록이 없습니다.',
    });
  });

  it('★걸어 둔 자산군을 되읊는다★ 안 그러면 고객이 「내 전략이 안 돌았다」로 읽는다', () => {
    const e = tradeLogsEmptyState('', 'spot');
    expect(e.title).toBe('「코인 현물」 기록이 없습니다');
    expect(e.description).toContain('「코인 현물」');
    expect(e.description).toContain('[전체]');
  });

  it('검색어와 자산군을 같이 걸었으면 둘 다 되읊는다', () => {
    const e = tradeLogsEmptyState('삼성전자', 'kr_futures');
    expect(e.description).toContain('「삼성전자」');
    expect(e.description).toContain('「국내 선물」');
  });

  it('검색어만 걸었으면 종전 문장 그대로다 — 자산군을 지어내지 않는다', () => {
    const e = tradeLogsEmptyState('삼성전자');
    expect(e.description).toBe(
      '「삼성전자」 로 좁힌 결과가 선택한 기간 · 구분 안에 없습니다. 검색어를 지우거나 기간을 넓혀 보세요.',
    );
  });

  it('★§178★ 표 밖의 코드는 이름인 척 되읊지 않는다(좁혀지지도 않았다)', () => {
    const e = tradeLogsEmptyState('', 'bond_kr');
    expect(e.title).toBe('기록이 없습니다');
    expect(e.description).not.toContain('bond_kr');
  });
});

// ── 조각 ᵈʳᵛ-ᵗˡˢʳᶜ¹ — 그 줄을 «누가 냈는가» ────────────────────────────────────
describe('tradeSourceLabelOrNull — 내가 낸 주문인가, 전략이 낸 주문인가', () => {
  // 백엔드가 `record_trade` 에 실제로 넘기는 값 열(조각 ᵈʳᵛ-ᵗˡˢʳᶜ 에서 소스로 셌다)
  const BACKEND_SOURCES = [
    'manual', 'scheduled', 'dca', 'half_sell', 'split',
    'auto_hold', 'recursive', 'coin', 'sniper', 'recover',
  ];

  it('백엔드가 적는 열 갈래에 영문이 한 글자도 남지 않는다', () => {
    for (const src of BACKEND_SOURCES) {
      const label = tradeSourceLabelOrNull(src);
      expect(label, src).not.toBeNull();
      expect(label!, src).not.toMatch(/[A-Za-z_]/);
    }
  });

  it('고객이 제일 알고 싶은 둘 — 수동 주문과 예약매매가 갈린다', () => {
    expect(tradeSourceLabelOrNull('manual')).toBe('수동 주문');
    expect(tradeSourceLabelOrNull('scheduled')).toBe('예약매매');
    expect(tradeSourceLabelOrNull('manual')).not.toBe(tradeSourceLabelOrNull('scheduled'));
  });

  it('열 갈래가 서로 다른 이름을 갖는다 — 두 경로가 한 낱말로 뭉개지지 않는다', () => {
    const names = BACKEND_SOURCES.map((s) => tradeSourceLabelOrNull(s));
    expect(new Set(names).size).toBe(BACKEND_SOURCES.length);
  });

  it('전략이 낸 갈래를 저장소가 이미 쓰는 낱말로 부른다(새 어휘 0글자)', () => {
    expect(tradeSourceLabelOrNull('dca')).toBe('물타기');
    expect(tradeSourceLabelOrNull('half_sell')).toBe('절반매도');
    expect(tradeSourceLabelOrNull('split')).toBe('분할');
    expect(tradeSourceLabelOrNull('auto_hold')).toBe('자동보유선');
    expect(tradeSourceLabelOrNull('recursive')).toBe('반복매매');
    expect(tradeSourceLabelOrNull('coin')).toBe('코인 전략');
    expect(tradeSourceLabelOrNull('sniper')).toBe('스나이퍼');
    expect(tradeSourceLabelOrNull('recover')).toBe('복구');
  });

  it('§178 — 표에 없는 값은 「기타」로 뭉개지 않고 원문을 적는다', () => {
    expect(tradeSourceLabelOrNull('other')).toBe('other');
    expect(tradeSourceLabelOrNull('some_new_lane')).toBe('some_new_lane');
  });

  it('§178 — 값이 없는 회는 null 이라 화면이 낱말을 안 세운다', () => {
    expect(tradeSourceLabelOrNull(null)).toBeNull();
    expect(tradeSourceLabelOrNull(undefined)).toBeNull();
    expect(tradeSourceLabelOrNull('')).toBeNull();
    expect(tradeSourceLabelOrNull('   ')).toBeNull();
  });
});

describe('tradeLogReasonLine — 항상 서는 줄이 경로까지 말한다', () => {
  it('경로가 있으면 사유 앞에 붙는다', () => {
    expect(tradeLogReasonLine({ source: 'manual', message: '주문가능금액 부족' }))
      .toBe('수동 주문 · 사유: 주문가능금액 부족');
  });

  it('전략이 낸 줄과 손으로 낸 줄이 같은 사유에서도 갈린다', () => {
    const a = tradeLogReasonLine({ source: 'manual', message: '잔고부족' });
    const b = tradeLogReasonLine({ source: 'dca', message: '잔고부족' });
    expect(a).not.toBe(b);
    expect(b).toContain('물타기');
  });

  it('§178 — 경로가 없으면 「수동 주문」이라 단정하지 않고 종전 줄 그대로다', () => {
    expect(tradeLogReasonLine({ message: '잔고부족' })).toBe('사유: 잔고부족');
    expect(tradeLogReasonLine({ source: null, message: '잔고부족' })).toBe('사유: 잔고부족');
    expect(tradeLogReasonLine({ source: '', message: '잔고부족' })).toBe('사유: 잔고부족');
  });

  it('§178 — 사유가 없으면 지어내지 않고 `-` 를 적는다(경로는 그래도 말한다)', () => {
    expect(tradeLogReasonLine({ source: 'scheduled', message: null })).toBe('예약매매 · 사유: -');
    expect(tradeLogReasonLine({ source: 'scheduled', message: '  ' })).toBe('예약매매 · 사유: -');
    expect(tradeLogReasonLine({})).toBe('사유: -');
  });

  it('종전 줄을 안 깨뜨렸다 — 사유 본문은 `tradeLogReason` 과 같은 값이다', () => {
    const it0 = { message: '  권한없음  ' };
    expect(tradeLogReasonLine(it0)).toBe(`사유: ${tradeLogReason(it0)}`);
  });

  it('표 밖 값도 그대로 선다 — 구 기록이 빈 줄이 되지 않는다', () => {
    expect(tradeLogReasonLine({ source: 'legacy_lane', message: '타임아웃' }))
      .toBe('legacy_lane · 사유: 타임아웃');
  });

  // ── 어느 전략이 낸 줄인가(조각 ᵈʳᵛ-ᵗˡⁱⁿˢᵗ) ────────────────────────────────
  it('전략 이름이 오면 경로 바로 뒤에 선다', () => {
    expect(tradeLogReasonLine({
      source: 'scheduled', instance_name: '나스닥 눌림목', message: '주문가능금액 부족',
    })).toBe('예약매매 「나스닥 눌림목」 · 사유: 주문가능금액 부족');
  });

  it('★같은 갈래의 전략 둘이 같은 사유로 거절돼도 갈린다★ — 이 조각이 없앤 실패다', () => {
    const a = tradeLogReasonLine({ source: 'scheduled', instance_name: '코스피 단기', message: '잔고부족' });
    const b = tradeLogReasonLine({ source: 'scheduled', instance_name: '나스닥 눌림목', message: '잔고부족' });
    expect(a).not.toBe(b);
    expect(a).toContain('코스피 단기');
    expect(b).toContain('나스닥 눌림목');
  });

  it('§178 — 이름이 없는 줄(수동 주문·지운 인스턴스)은 종전 줄 그대로다', () => {
    expect(tradeLogReasonLine({ source: 'manual', message: '잔고부족' }))
      .toBe('수동 주문 · 사유: 잔고부족');
    expect(tradeLogReasonLine({ source: 'manual', instance_name: null, message: '잔고부족' }))
      .toBe('수동 주문 · 사유: 잔고부족');
    expect(tradeLogReasonLine({ source: 'manual', instance_name: '  ', message: '잔고부족' }))
      .toBe('수동 주문 · 사유: 잔고부족');
  });

  it('경로가 없고 이름만 있는 줄도 이름을 말한다 — 「수동 주문」이라 단정하지 않는다', () => {
    expect(tradeLogReasonLine({ instance_name: '나스닥 눌림목', message: '잔고부족' }))
      .toBe('「나스닥 눌림목」 · 사유: 잔고부족');
  });
});

describe('tradeLogInstanceName — 이름을 「」 로 싸고, 없으면 null 이다', () => {
  it('이름을 「」 로 싼다 — 사유 본문과 섞여 읽히지 않게', () => {
    expect(tradeLogInstanceName({ instance_name: '코스피 단기' })).toBe('「코스피 단기」');
  });

  it('앞뒤 공백은 떼고 쓴다', () => {
    expect(tradeLogInstanceName({ instance_name: '  코인1  ' })).toBe('「코인1」');
  });

  it('§178 — 없거나 공백만 오면 null 이라 부르는 쪽이 낱말을 안 세운다', () => {
    expect(tradeLogInstanceName({})).toBeNull();
    expect(tradeLogInstanceName({ instance_name: null })).toBeNull();
    expect(tradeLogInstanceName({ instance_name: '' })).toBeNull();
    expect(tradeLogInstanceName({ instance_name: '   ' })).toBeNull();
  });
});

// ── 「기간」 칩 — 폰이 닿을 수 있는 날수 ─────────────────────────────────────
// ★왜 이 시험이 생겼나(2026-09-28 · 조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ)★ 폰 화면이 `[1, 7, 30]` 을
// 손으로 적어 두고 있어 **31일 전 기록에 닿을 자리가 0곳**이었다. 라우트는 365 까지
// 받고 PC 는 90 을 준다 — 막던 것은 서버가 아니라 이 표였다.
const DESKTOP_LOGS_PANEL = resolve(
  __dirname, '../../../alpha-desktop/src/components/logs/MyLogsPanel.tsx',
);

describe('TRADE_LOG_DAY_OPTIONS — 폰이 PC 만큼 뒤로 갈 수 있다', () => {
  it('90일이 있다 — 이것이 없어서 폰만 쓰는 고객은 지난달 거절 사유를 못 봤다', () => {
    expect(TRADE_LOG_DAY_OPTIONS).toContain(90);
  });

  it('1일을 안 뺐다 — 「오늘 난 주문만」 보는 손잡이다(PC 도 이제 갖는다)', () => {
    expect(TRADE_LOG_DAY_OPTIONS).toContain(1);
  });

  it('PC 가 주는 날수를 폰이 «전부» 준다 — PC 소스에서 직접 읽어 견준다', () => {
    const src = readFileSync(DESKTOP_LOGS_PANEL, 'utf8');
    // ★읽는 상수가 갈렸다(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ¹ ⓐ)★ PC 의 `DAYS_OPTIONS` 는 **접속 기록·
    // 타임라인** 탭이 보는 것이고, 매매일지만 `TRADE_DAYS_OPTIONS` 를 본다. 견줄 것은
    // 매매일지 쪽이다 — 옛 이름을 그냥 두면 이 시험이 «다른 탭»을 지키게 된다.
    const m = src.match(/const TRADE_DAYS_OPTIONS = \[([^\]]+)\]/);
    expect(m, 'PC `TRADE_DAYS_OPTIONS` 선언을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy();
    const pcDays = m![1].split(',').map((t) => Number(t.trim()));
    expect(pcDays.length).toBeGreaterThan(0);
    for (const d of pcDays) expect(TRADE_LOG_DAY_OPTIONS).toContain(d);
  });

  it('반대쪽도 참이다 — 폰이 주는 날수를 PC 매매일지도 «전부» 준다(두 기기가 같은 넷)', () => {
    const src = readFileSync(DESKTOP_LOGS_PANEL, 'utf8');
    const m = src.match(/const TRADE_DAYS_OPTIONS = \[([^\]]+)\]/);
    const pcDays = m![1].split(',').map((t) => Number(t.trim()));
    for (const d of TRADE_LOG_DAY_OPTIONS) expect(pcDays).toContain(d);
  });

  it('라우트가 받는 범위 안이다 — 밖이면 422 라 조회 «실패» 인데 0건으로 읽힌다(§178)', () => {
    // `alpha-backend/app/api/routes/trade_logs.py` — `days: Optional[int] = Query(None, ge=1, le=365)`
    for (const d of TRADE_LOG_DAY_OPTIONS) {
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(365);
    }
  });

  it('오름차순이고 중복이 없다 — 칩이 뒤섞이거나 같은 날수가 두 번 서지 않는다', () => {
    const arr = [...TRADE_LOG_DAY_OPTIONS];
    expect(arr).toEqual([...new Set(arr)]);
    expect(arr).toEqual([...arr].sort((a, b) => a - b));
  });

  it('0건 문구가 «기간을 넓혀 보세요» 라고 적는 갈래가 실제로 넓힐 칩을 갖는다', () => {
    const note = tradeLogsEmptyState('삼성', null).description;
    expect(note).toContain('기간을 넓혀');
    // 그 말이 참이려면 기본값(7)보다 넓은 칩이 남아 있어야 한다.
    expect(TRADE_LOG_DAY_OPTIONS.filter((d) => d > 7).length).toBeGreaterThan(1);
  });
});

// ── 가장 긴 칩에 서서 0건인 회(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ¹ ⓕ) ────────────────────────────
// ★왜 이 시험이 생겼나★ 앞 조각이 90일 칩을 세우자, 그 칩에 서서 0건을 본 고객에게
// 0건 문구가 여전히 「기간을 넓혀 보세요」라고 적었다 — **넓힐 칩이 한 개도 없는 일**을
// 시키는 안내다. 고객은 넓힐 곳을 찾다 못 찾고 화면을 고장으로 읽는다(§178).
describe('tradeLogsEmptyState — 「기간을 넓혀 보세요」는 넓힐 칩이 있을 때만 적는다', () => {
  const MAX = Math.max(...TRADE_LOG_DAY_OPTIONS);
  const AT_MAX = { days: MAX, maxDays: MAX };
  const MID = { days: 7, maxDays: MAX };

  it('★가장 긴 칩이면 「기간을 넓혀」를 한 번도 안 적는다★ (네 갈래 전부)', () => {
    for (const args of [['삼성전자', null], ['', 'spot'], ['삼성전자', 'spot'], ['', null]] as const) {
      const s = tradeLogsEmptyState(args[0], args[1], AT_MAX);
      expect(s.description, `${args[0]}/${args[1]}`).not.toContain('기간을 넓혀');
    }
  });

  it('넓힐 칩이 남아 있으면 종전처럼 적는다 — 지킬 수 있는 말이다', () => {
    expect(tradeLogsEmptyState('삼성전자', null, MID).description).toContain('기간을 넓혀');
    expect(tradeLogsEmptyState('', 'spot', MID).description).toContain('기간을 넓혀');
  });

  it('가장 긴 칩이면 그 «사실» 을 칩에 적힌 글자 그대로 적는다 — 왜 못 넓히는지 말한다', () => {
    const s = tradeLogsEmptyState('삼성전자', null, AT_MAX);
    expect(s.description).toContain(`「${MAX}일」`);
    expect(s.description).toContain('이미 가장 긴');
  });

  it('★그 사실을 두 번 적지 않는다★ 검색어 + 자산군이 같이 걸린 회도 한 번이다', () => {
    const d = tradeLogsEmptyState('삼성전자', 'spot', AT_MAX).description;
    expect(d.match(/이미 가장 긴/g)).toHaveLength(1);
  });

  it('가장 긴 칩에서도 «지울 수 있는 것» 은 그대로 시킨다 — 할 일이 0개가 되면 안 된다', () => {
    expect(tradeLogsEmptyState('삼성전자', null, AT_MAX).description).toContain('검색어를 지워');
    expect(tradeLogsEmptyState('', 'spot', AT_MAX).description).toContain('[전체] 로 되돌려');
  });

  it('★§178★ 기간을 «안 주면» 종전 문장 그대로다 — 모르는 채 「이미 가장 길다」고 안 적는다', () => {
    expect(tradeLogsEmptyState('삼성전자', 'spot')).toEqual(tradeLogsEmptyState('삼성전자', 'spot', undefined));
    expect(tradeLogsEmptyState('삼성전자', 'spot').description).not.toContain('이미 가장 긴');
  });
});

describe('tradeDaysAtMax — PC 와 같은 잣대다', () => {
  it('가장 긴 칩에 서 있으면 참, 남아 있으면 거짓이다', () => {
    expect(tradeDaysAtMax({ days: 90, maxDays: 90 })).toBe(true);
    for (const d of [1, 7, 30]) expect(tradeDaysAtMax({ days: d, maxDays: 90 })).toBe(false);
  });

  it('저장된 옛 `days` 가 상한 «밖» 이어도 참이다 — 그 회에도 넓힐 칩은 없다', () => {
    expect(tradeDaysAtMax({ days: 365, maxDays: 90 })).toBe(true);
  });

  it('★§178★ 모르면 거짓이다 — 상한을 모르는 채 「이미 가장 길다」고 단정하지 않는다', () => {
    expect(tradeDaysAtMax()).toBe(false);
    expect(tradeDaysAtMax({})).toBe(false);
    expect(tradeDaysAtMax({ days: 90 })).toBe(false);
    expect(tradeDaysAtMax({ maxDays: 90 })).toBe(false);
    expect(tradeDaysAtMax({ days: null, maxDays: 90 })).toBe(false);
    expect(tradeDaysAtMax({ days: NaN, maxDays: 90 })).toBe(false);
  });
});

// ★화면이 실제로 그 잣대를 넘기는가★ 함수만 고쳐 두고 화면이 `period` 를 안 넘기면
// 고객이 보는 문장은 **한 글자도 안 바뀐다**. 두 기기의 그 자리를 소스로 못 박는다.
describe('두 기기의 0건 문구가 기간 상한을 «실제로» 넘긴다', () => {
  const MOBILE_SCREEN = resolve(__dirname, '../../app/trade-logs.tsx');

  it('폰 화면이 `tradeLogsEmptyState` 에 기간을 넘긴다', () => {
    const src = readFileSync(MOBILE_SCREEN, 'utf8');
    expect(src).toMatch(/maxDays:\s*Math\.max\(\.\.\.TRADE_LOG_DAY_OPTIONS\)/);
    // 넘기지 않는 옛 호출(`tradeLogsEmptyState(search, assetClass)`)이 남아 있으면 빨강이다.
    expect(src).not.toMatch(/tradeLogsEmptyState\(search,\s*assetClass\)/);
  });

  it('PC 화면도 넘긴다 — 한쪽만 고치면 같은 0건에 두 기기가 딴 말을 한다', () => {
    const src = readFileSync(DESKTOP_LOGS_PANEL, 'utf8');
    expect(src).toMatch(/maxDays:\s*Math\.max\(\.\.\.TRADE_DAYS_OPTIONS\)/);
    expect(src).not.toMatch(/tradeLogsEmptyState\(search,\s*asset\)/);
  });
});
