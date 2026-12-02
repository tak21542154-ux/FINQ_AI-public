import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  timelineEmptyView, TIMELINE_ROUTE,
  filterTimelineItems, TIMELINE_SEARCH_PLACEHOLDER,
  TIMELINE_ASSET_FILTERS,
  timelineAssetFilters,
  timelineAssetChipsVisible,
  timelineAssetParam,
  TIMELINE_EVENT_FILTERS,
  timelineEventLabel,
  timelineEventFilters,
  timelineEventSelectVisible,
  timelineEventParam,
  timelineDetailRows,
  timelineTypeTone,
  timelineBlockedRow,
} from './timelineListState';

describe('timelineEmptyView — 타임라인 빈 상태가 계좌 사실로 말해도 되는 것 (조각 ㋯)', () => {
  it('첫 조회 전에는 빈 상태를 아예 안 그린다 (스켈레톤 자리)', () => {
    const v = timelineEmptyView({ attempted: false, fetched: false, received: 0, visible: 0, days: 7 });
    expect(v.tone).toBe('loading');
    expect(v.showEmpty).toBe(false);
    expect(v.title).toBeNull();
  });

  it('★고치는 자리★ 조회가 실패하면 「이벤트가 없습니다」를 계좌 사실로 찍지 않는다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: false, received: 0, visible: 0, days: 7 });
    expect(v.tone).toBe('failed');
    expect(v.title).toBe('타임라인을 불러오지 못했습니다');
    expect(v.description).toContain('기록이 없는 것이 아니라');
    expect(v.showReason).toBe(true);
    expect(v.showRetry).toBe(true);
  });

  it('★실패했는데 검색어가 걸려 있어도 「검색 결과 없음」이라 하지 않는다★', () => {
    const v = timelineEmptyView({ attempted: true, fetched: false, received: 0, visible: 0, searchQuery: '삼성', days: 7 });
    expect(v.tone).toBe('failed');
    expect(v.title).not.toContain('삼성');
    expect(v.title).toBe('타임라인을 불러오지 못했습니다');
  });

  it('조회가 됐고 정말 0건이면 그건 사실이라 기간을 넣어 그대로 말한다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: true, received: 0, visible: 0, days: 30 });
    expect(v.tone).toBe('empty');
    expect(v.title).toBe('최근 30일간 이벤트가 없습니다');
    expect(v.showReason).toBe(false);
    expect(v.showRetry).toBe(false);
  });

  it('조회가 됐고 검색어가 0건이면 검색 결과 없음이 맞다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: true, received: 0, visible: 0, searchQuery: '없는말', days: 7 });
    expect(v.tone).toBe('empty');
    expect(v.title).toBe('"없는말" 검색 결과 없음');
  });

  it('받은 것은 있는데 검색어가 다 걸러낸 것은 손에 든 목록 위의 사실이다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: true, received: 12, visible: 0, searchQuery: 'zzz', days: 7 });
    expect(v.tone).toBe('noMatch');
    expect(v.title).toBe('"zzz" 검색 결과 없음');
    expect(v.showReason).toBe(false);
  });

  it('그릴 것이 있으면 빈 상태를 안 그린다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: true, received: 12, visible: 12, days: 7 });
    expect(v.tone).toBe('ready');
    expect(v.showEmpty).toBe(false);
  });

  it('★필터를 바꿔 목록을 비운 직후 조회가 막힌 경우도 failed 다★', () => {
    // useEffect 가 setItems([]) 한 뒤 재조회가 실패한 상태.
    const v = timelineEmptyView({ attempted: true, fetched: false, received: 0, visible: 0, days: 1 });
    expect(v.tone).toBe('failed');
  });

  it('손에 든 기록이 있으면 마지막 조회가 실패해도 빈 상태로 덮지 않는다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: false, received: 5, visible: 5, days: 7 });
    expect(v.tone).toBe('ready');
    expect(v.showEmpty).toBe(false);
  });

  it('건수가 숫자가 아니어도 판정이 흔들리지 않는다', () => {
    expect(timelineEmptyView({ attempted: true, fetched: false, received: null, visible: undefined }).tone).toBe('failed');
    expect(timelineEmptyView({ attempted: true, fetched: true, received: Number.NaN, visible: -3, days: 7 }).tone).toBe('empty');
  });

  it('라우트는 화면 이름과 실제 경로를 그대로 들고 있다', () => {
    expect(TIMELINE_ROUTE.label).toBe('타임라인');
    expect(TIMELINE_ROUTE.path).toBe('/api/audit/my-timeline');
  });
});

// ── 시각·날짜 묶음이 KST 인가 (2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵗˡ) ─────────────────
//
// ★이 시험이 잡는 것★ 종전 `app/timeline.tsx` 는 `toLocaleTimeString('ko-KR', …)` 과
// `getFullYear/getMonth/getDate` 로 **기기 시간대**에 시각과 날짜를 찍었다. 그래서
// 폰 시계를 KST 밖에 둔 고객은 제 체결을 장이 열린 시각과 다른 시각으로 읽었고,
// 어긋난 줄도 몰랐다(시간대 표기가 0글자였다).
//
// ★기기 시간대를 실제로 바꿔 놓고 잰다★ `process.env.TZ` 만 바꾸면 이미 만들어진
// Node 의 시간대 캐시가 안 따라올 수 있어, 값이 **달라지는지**를 보는 대신
// «KST 로 읽었을 때의 답» 과 같은지를 본다 — 어느 시간대에서 돌려도 같은 답이어야 한다.
import {
  timelineBucketKey,
  timelineTimeText,
  TIMELINE_BUCKET_UNKNOWN,
} from './timelineListState';

describe('타임라인 시각 — KST 로 못 박고 시간대를 적는다', () => {
  it('★이 조각의 알맹이★ 시각에 KST 가 붙고, 값이 KST 로 읽힌다', () => {
    // 2026-09-25T00:05:00Z = 09:05 KST
    expect(timelineTimeText('2026-09-25T00:05:00+00:00')).toBe('09:05 KST');
  });

  it('offset 이 안 붙은 서버 값도 UTC 로 읽는다 — 기기 시간대로 읽지 않는다', () => {
    expect(timelineTimeText('2026-09-25 00:05:00')).toBe('09:05 KST');
  });

  it('못 읽는 값에는 아무 시각도 지어내지 않는다(§178)', () => {
    expect(timelineTimeText(null)).toBe('');
    expect(timelineTimeText('')).toBe('');
    expect(timelineTimeText('어제쯤')).toBe('');
  });
});

describe('타임라인 날짜 묶음 — KST 달력으로 가른다', () => {
  // 지금 = 2026-09-25 09:00 KST (= 2026-09-25T00:00:00Z)
  const now = new Date('2026-09-25T00:00:00Z');

  it('같은 KST 날이면 「오늘」이다', () => {
    expect(timelineBucketKey('2026-09-25T00:30:00Z', now)).toBe('오늘');
    // 00:30 KST — UTC 로는 어제(09-24T15:30Z) 지만 KST 로는 오늘이다.
    expect(timelineBucketKey('2026-09-24T15:30:00Z', now)).toBe('오늘');
  });

  it('★섞인 답을 막는다★ KST 자정 언저리도 시각과 같은 잣대로 갈린다', () => {
    // 2026-09-24T14:59Z = 09-24 23:59 KST → 어제
    expect(timelineTimeText('2026-09-24T14:59:00Z')).toBe('23:59 KST');
    expect(timelineBucketKey('2026-09-24T14:59:00Z', now)).toBe('어제');
    // 1분 뒤 = 09-25 00:00 KST → 오늘
    expect(timelineTimeText('2026-09-24T15:00:00Z')).toBe('00:00 KST');
    expect(timelineBucketKey('2026-09-24T15:00:00Z', now)).toBe('오늘');
  });

  it('★달력 날로 센다★ 경과 시간이 아니다 — 같은 날짜는 같은 묶음이다', () => {
    // 6일 전 이른 아침과 6일 전 늦은 밤이 같은 묶음에 든다.
    expect(timelineBucketKey('2026-09-19T15:10:00Z', now)).toBe('이번 주'); // 09-20 00:10 KST
    expect(timelineBucketKey('2026-09-20T14:50:00Z', now)).toBe('이번 주'); // 09-20 23:50 KST
  });

  it('7일부터 29일까지는 「N일 전」, 30일부터는 달(月) 칸이다', () => {
    expect(timelineBucketKey('2026-09-18T01:00:00Z', now)).toBe('7일 전');
    expect(timelineBucketKey('2026-08-27T01:00:00Z', now)).toBe('29일 전');
    expect(timelineBucketKey('2026-08-26T01:00:00Z', now)).toBe('2026-08');
  });

  it('달 칸은 기기 로케일을 타지 않는다 — 언제나 `YYYY-MM` 이다', () => {
    expect(timelineBucketKey('2026-01-05T01:00:00Z', now)).toBe('2026-01');
  });

  it('앞선 시각은 「-1일 전」 같은 말을 지어내지 않는다', () => {
    const key = timelineBucketKey('2026-09-26T01:00:00Z', now);
    expect(key).not.toContain('일 전');
    expect(key).toBe('2026-09');
  });

  it('못 읽는 시각은 한 묶음으로 모은다', () => {
    expect(timelineBucketKey(null, now)).toBe(TIMELINE_BUCKET_UNKNOWN);
    expect(timelineBucketKey('어제쯤', now)).toBe(TIMELINE_BUCKET_UNKNOWN);
  });
});

describe('종목/이벤트 검색 — 술어를 화면에서 이 한 벌로 옮겼다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶)', () => {
  const SCREEN = join(__dirname, '../../app/timeline.tsx');
  const rows = [
    { ts: '2026-09-20T01:00:00Z', type: 'BUY', symbol: '005930', title: '005930 매수 10주', subtitle: '체결 71,200원' },
    { ts: '2026-09-19T01:00:00Z', type: 'scheduled_register', symbol: '', title: '예약매매 등록', subtitle: '삼성전자 · 종가매수' },
  ];

  it('★화면이 걸러 내던 결과가 한 글자도 안 바뀐다★ 종목·유형·제목·부제 넷을 뒤진다', () => {
    expect(filterTimelineItems(rows, '005930').map((r) => r.type)).toEqual(['BUY']);
    expect(filterTimelineItems(rows, '삼성전자').map((r) => r.type)).toEqual(['scheduled_register']);
    expect(filterTimelineItems(rows, 'buy').map((r) => r.type)).toEqual(['BUY']);
    expect(filterTimelineItems(rows, '')).toBe(rows);
  });

  it('★화면이 제 손으로 술어를 또 적지 않는다★ 갈라지면 PC 와 다른 줄을 낸다', () => {
    const screen = readFileSync(SCREEN, 'utf-8');
    expect(screen).toContain('filterTimelineItems(items, searchQuery)');
    // 고치기 전에 화면이 인라인으로 적고 있던 술어 — 되살아나면 두 기기가 갈라진다.
    expect(screen).not.toContain('.toLowerCase()');
    expect(screen).toContain('placeholder={TIMELINE_SEARCH_PLACEHOLDER}');
  });

  it('안내문은 폰이 여태 쓰던 그 글자다 — PC 도 같은 예를 든다', () => {
    expect(TIMELINE_SEARCH_PLACEHOLDER).toBe('종목/이벤트 검색 (예: 005930, 매수)');
  });
});

/**
 * 자산군 칩 — 표를 화면에서 이 한 벌로 옮겼다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱ · 2026-09-27).
 *
 * ★왜 옮겼나★ PC 「📜 내 기록」 타임라인 탭에 같은 칩을 세웠다. 표가 두 곳에 있으면
 * 갈라지고, 갈라지면 같은 계정을 두 기기로 본 고객이 한쪽에서만 자산군을 못 좁힌다.
 * ★이 시험이 잡는 것★ 화면이 걸러 내는 결과가 **한 글자도 안 바뀌었는지**와, 서버로
 * 보내는 값이 라우트 pattern 안에 있는지다(밖이면 422 라 화면이 빈다 — 빈 기록이 아니다).
 */
describe('자산군 칩 — 표와 쿼리값을 한 벌로 묶었다', () => {
  const SCREEN = join(__dirname, '../../app/timeline.tsx');

  it('칩 여섯의 id 와 글자가 여태 쓰던 그대로다', () => {
    expect(TIMELINE_ASSET_FILTERS.map((f) => f.id)).toEqual(
      ['all', 'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options'],
    );
    // ★뒤 둘의 글자도 새로 짓지 않았다★ 인스턴스 탭줄이 **그 두 자산군에** 쓰는 기호다
    //   (`components/trading/InstanceTabBar.tsx` `ASSET_ICON`).
    expect(TIMELINE_ASSET_FILTERS.map((f) => f.label)).toEqual(
      ['전체', '🇰🇷', '🇺🇸', '🪙', '₿', '⚡', '📊', '📈'],
    );
  });

  it('★종전 삼항과 한 글자도 다르지 않다★ `all` 이면 파라미터를 안 보낸다', () => {
    // 고치기 전: `assetFilter === 'all' ? undefined : assetFilter`
    expect(timelineAssetParam('all')).toBeUndefined();
    for (const id of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(timelineAssetParam(id)).toBe(id);
    }
  });

  it('라우트 pattern 밖의 값은 보내지 않는다 — 보내면 422 라 화면이 빈다', () => {
    // ★국내 선물·옵션은 이제 라우트 pattern «안» 이다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★ 그 두 값은
    //   타임라인에 실제로 쌓이는데 여기서 걸러 버리던 동안 그 고객은 좁힐 길이 0곳이었다.
    expect(timelineAssetParam('kr_futures')).toBe('kr_futures');
    expect(timelineAssetParam('kr_options')).toBe('kr_options');
    expect(timelineAssetParam('bond_kr')).toBeUndefined();
    expect(timelineAssetParam('')).toBeUndefined();
    expect(timelineAssetParam(null)).toBeUndefined();
  });

  it('★화면이 제 손으로 표를 또 적지 않는다★ 갈라지면 PC 와 다른 칩이 선다', () => {
    const screen = readFileSync(SCREEN, 'utf-8');
    // ★기대값을 바꿨다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ¹) — 시험을 지우지 않았다★
    //   화면은 이제 표를 직접 돌리지 않고 `timelineAssetFilters` 가 고른 것만 돌린다
    //   (여섯을 통째로 세우면 코인만 돌리는 고객에게 반드시 0건인 칩이 생긴다).
    //   ★표·글자가 여전히 그 표 한 벌이라는 것은 아래 두 `not.toContain` 이 잰다.★
    expect(screen).toContain('assetChips.map((f) => (');
    expect(screen).toContain('asset_class: timelineAssetParam(assetFilter),');
    expect(screen).not.toContain('const ASSET_FILTERS');
    expect(screen).not.toContain("assetFilter === 'all' ? undefined : assetFilter");
  });
});

/**
 * ★칩은 «내 기록에 있는 갈래» 만 선다★ (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ¹)
 *
 * 고치기 전에는 `app/timeline.tsx` 가 `TIMELINE_ASSET_FILTERS` 여섯을 통째로 박아
 * 세웠고, 응답 타입에 `asset_classes` 칸이 없어 서버가 준 값이 타입에서 버려졌다.
 * 코인만 돌리는 고객은 🇰🇷·🇺🇸·⚡ 를 누를 때마다 반드시 0건이었다.
 * ★PC 사본(`alpha-desktop/src/lib/timelineListState.test.ts`)과 같은 열둘이다★
 */
describe('타임라인 자산군 칩 — 있는 갈래만 세운다', () => {
  const SCREEN = join(__dirname, '../../app/timeline.tsx');
  const CLIENT = join(__dirname, '../api/client.ts');
  const PC_LIB = join(__dirname, '../../../alpha-desktop/src/lib/timelineListState.ts');

  it('★코인만 돌리는 고객은 [전체]+🪙 둘뿐이다★ 반드시 0건인 칩이 사라진다', () => {
    expect(timelineAssetFilters(['crypto']).map((o) => o.id)).toEqual(['all', 'crypto']);
  });

  it('차례는 서버가 아니라 표가 정한다 — 가나다순으로 와도 표 차례로 선다', () => {
    // 서버는 `sorted()` 로 준다: crypto < futures < stock < us_stock
    const opts = timelineAssetFilters(['us_stock', 'crypto', 'stock', 'futures']);
    expect(opts.map((o) => o.id)).toEqual(['all', 'stock', 'us_stock', 'crypto', 'futures']);
  });

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 서버면 여섯을 종전과 같게 세운다', () => {
    expect(timelineAssetFilters(undefined)).toEqual([...TIMELINE_ASSET_FILTERS]);
  });

  it('★빈 배열은 «모른다» 와 다르다★ 한 건도 없다고 말해 준 회는 [전체] 하나뿐이다', () => {
    expect(timelineAssetFilters([]).map((o) => o.id)).toEqual(['all']);
  });

  it('★고른 칩은 반드시 남긴다★ 기간을 줄여 그 갈래가 빠져도 되돌아갈 길이 있다', () => {
    // 30일에 🪙 를 누른 뒤 1일로 줄이면 서버 목록에 crypto 가 없을 수 있다.
    expect(timelineAssetFilters(['stock'], 'crypto').map((o) => o.id)).toEqual(['all', 'stock', 'crypto']);
  });

  it('표 밖의 값으로는 칩을 세우지 않는다 — 누르면 필터가 안 걸려 거짓이 된다(§178)', () => {
    // ★`kr_futures` 는 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷ 이후 표 «안» 이다 — 이제 칩이 서고 서버로 나간다★
    expect(timelineAssetParam('kr_futures')).toBe('kr_futures');
    expect(timelineAssetFilters(['crypto', 'kr_futures']).map((o) => o.id))
      .toEqual(['all', 'crypto', 'kr_futures']);
    // 표 밖의 값은 **여전히** 안 세운다(누르면 필터가 안 걸려 거짓이 된다).
    expect(timelineAssetParam('bond_kr')).toBeUndefined();
    expect(timelineAssetFilters(['crypto', 'bond_kr']).map((o) => o.id)).toEqual(['all', 'crypto']);
  });

  it('세운 칩은 전부 서버로 나가는 값이다 — 「좁힌 줄 알았는데 전체」가 0건이다', () => {
    for (const o of timelineAssetFilters(
      ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options'],
    )) {
      if (o.id === 'all') continue;
      expect(timelineAssetParam(o.id)).toBe(o.id);
    }
  });

  // ── 국내 선물·옵션 고객(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷) ─────────────────────────
  // ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★ 표가 여섯이고 라우트 pattern 이
  // 다섯이라, `kr_futures`·`kr_options` 는 칩이 서지도 않고 서버로 나가지도 않았다.
  // 그런데 그 두 값은 타임라인에 **실제로 쌓인다**(`scheduled_register` 의
  // `metadata.asset_class` · `record_audit` 여섯 호출부의 `s.asset_class` — 둘 다
  // pattern 이 일곱이다). 국내 선물·옵션만 돌리는 고객은 제 기록을 좁힐 칩이 0개였다.

  it('★국내 선물만 돌리는 고객에게 그 칩이 선다 — 여태 0개였다★', () => {
    const opts = timelineAssetFilters(['kr_futures']);
    expect(opts.map((o) => o.id)).toEqual(['all', 'kr_futures']);
    // 좁힐 것이 하나뿐이면 줄 자체를 안 그린다 — 이웃 [접속] 탭과 같은 판정이다.
    expect(timelineAssetChipsVisible(opts)).toBe(false);
  });

  it('국내주식과 국내 선물·옵션을 같이 돌리면 셋이 서고 줄이 뜬다', () => {
    const opts = timelineAssetFilters(['kr_options', 'stock', 'kr_futures']);
    // 차례는 서버가 준 순서가 아니라 표가 정한다.
    expect(opts.map((o) => o.id)).toEqual(['all', 'stock', 'kr_futures', 'kr_options']);
    expect(timelineAssetChipsVisible(opts)).toBe(true);
  });

  it('★그 칩을 누르면 서버로 «나간다»★ 안 나가면 좁힌 줄 알고 전체를 읽는다(§178)', () => {
    for (const id of ['kr_futures', 'kr_options']) {
      expect(timelineAssetParam(id)).toBe(id);
    }
  });

  it('★옛 백엔드(`asset_classes` 를 안 주는 회)에서는 여덟을 그대로 세운다★', () => {
    // 「모른다(undefined)」를 「없다」로 읽지 않는다 — 폰은 옛 서버에 붙는 회가 많다.
    expect(timelineAssetFilters(undefined).map((o) => o.id))
      .toEqual(TIMELINE_ASSET_FILTERS.map((f) => f.id));
    expect(timelineAssetFilters(undefined)).toHaveLength(8);
  });


  it('★줄을 그릴지는 이웃 [접속 기록] 화면과 같은 함수가 든다★ 좁힐 것이 하나뿐이면 안 그린다', () => {
    expect(timelineAssetChipsVisible(timelineAssetFilters(['crypto']))).toBe(false);
    expect(timelineAssetChipsVisible(timelineAssetFilters([]))).toBe(false);
    expect(timelineAssetChipsVisible(timelineAssetFilters(['crypto', 'stock']))).toBe(true);
    expect(timelineAssetChipsVisible(timelineAssetFilters(undefined))).toBe(true);
  });

  it('★좁혀 둔 회에는 반드시 그린다★ 칩 하나만 남아도 [전체] 로 되돌아갈 길이 있어야 한다', () => {
    const opts = timelineAssetFilters(['crypto'], 'crypto');
    expect(timelineAssetChipsVisible(opts, 'crypto')).toBe(true);
  });

  it("`'all'` 은 «좁히지 않았다» 다 — 접속 화면의 빈 문자열과 같은 뜻으로 넘긴다", () => {
    // 여기서 갈리면 전체를 보는 고객에게 칩 하나짜리 줄이 뜬다.
    expect(timelineAssetChipsVisible(timelineAssetFilters(['crypto']), 'all')).toBe(false);
  });

  it('★화면이 실제로 그 한 벌을 쓴다(배선)★ 표를 직접 돌리면 칩이 다시 여섯이 된다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    expect(src).toContain('timelineAssetFilters(assetPresent, assetFilter)');
    expect(src).toContain('assetChipsVisible && assetChips.map((f) => (');
    // ★구분선도 같이 접는다★ 칩이 0개인데 선만 남으면 뜻 없는 세로줄이 선다.
    expect(src).toContain('{assetChipsVisible && <View style={styles.divider} />}');
    // 종전 꼴이 남아 있으면 안 된다 — 남아 있으면 고침이 닿지 않은 것이다.
    expect(src).not.toContain('TIMELINE_ASSET_FILTERS.map((f) => (');
  });

  it('★서버가 안 준 회를 «없다» 로 만들지 않는다(배선)★ `?? []` 가 있으면 칩이 사라진다', () => {
    const client = readFileSync(CLIENT, 'utf-8');
    // ★`TimelineResponse` 안만 본다★ 이 파일에는 라이선스 쪽 `asset_classes: string[]`
    //   (필수 칸)이 따로 있어, 파일 전체를 훑으면 그 줄에 걸린다.
    const body = (client.split('export interface TimelineResponse {')[1] ?? '')
      .split('has_more: boolean;')[0];
    expect(body).toContain('asset_classes?: string[];');
    expect(body).not.toContain('asset_classes: string[]');
    // 화면·타입 어디에도 빈 배열로 뭉개는 줄이 없어야 한다 — 옛 서버의 칩이 사라진다.
    const screen = readFileSync(SCREEN, 'utf-8');
    expect(screen).not.toContain('asset_classes ?? []');
    expect(screen).not.toContain('asset_classes || []');
  });

  it('★[더 보기] 가 칩 줄을 움직이지 않는다★ 첫 쪽에서만 담는다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    expect(src).toContain('setAssetPresent(data.asset_classes);');
    // `loadMore` 안에 같은 줄이 있으면 손가락 밑에서 칩 줄이 바뀐다 — 한 곳뿐이어야 한다.
    expect(src.split('setAssetPresent(data.asset_classes);').length - 1).toBe(1);
  });

  it('★두 기기가 갈라지지 않는다★ PC 사본에도 같은 두 함수가 있다', () => {
    // 이름이 갈리면 `check_qty_text_parity.py` 도 못 잡는다(그 표는 이름으로 찾는다).
    const pc = readFileSync(PC_LIB, 'utf-8');
    expect(pc).toContain('export function timelineAssetFilters(');
    expect(pc).toContain('export function timelineAssetChipsVisible(');
  });
});

describe('자산군을 영문 원문으로 내밀지 않는다 (조각 ᵈʳᵛ-ᵗˡᵃᶜ)', () => {
  const SCREEN = join(__dirname, '../../app/timeline.tsx');
  const screen = readFileSync(SCREEN, 'utf-8');

  const base = {
    ts: '2026-09-25T00:05:07Z', type: 'BUY', symbol: 'TSLA',
    instance_id: 12, subtitle: '',
  };
  const assetRow = (ac: string | null) =>
    timelineDetailRows({ ...base, asset_class: ac }, '-').find((r) => r.label === '자산군')?.value;

  it('★고치는 자리★ 상세 모달의 「자산군」 줄이 한국어 이름이다 — 영문 코드가 아니다', () => {
    expect(assetRow('us_stock')).toBe('해외주식');
    expect(assetRow('stock')).toBe('국내주식');
    expect(assetRow('spot')).toBe('코인 현물');
    expect(assetRow('futures')).toBe('코인 선물');
  });

  it('★칩이 고르지 못하는 값도 이름을 갖는다★ PC 에서 만든 국내선물·국내옵션 계좌', () => {
    expect(assetRow('kr_futures')).toBe('국내 선물');
    expect(assetRow('kr_options')).toBe('국내 옵션');
  });

  it('★표에 없는 값은 지어내지 않는다(§178)★ 원문을 그대로 적는다', () => {
    expect(assetRow('bond_kr')).toBe('bond_kr');
  });

  it('★빈 칸은 종전처럼 줄을 만들지 않는다★', () => {
    expect(assetRow(null)).toBeUndefined();
    expect(assetRow('')).toBeUndefined();
    expect(assetRow('   ')).toBeUndefined();
  });

  it('목록 줄의 자산군 알약도 같은 한 벌을 쓴다 — 칩과 알약이 한 말을 한다', () => {
    expect(screen).toContain('const assetName = assetClassLabel(item.asset_class);');
    expect(screen).toContain('{assetName}</Text>');
    // 종전 배선이 되살아나면 알약에 영문이 다시 선다.
    expect(screen).not.toContain('{item.asset_class}</Text>');
  });

  it('★인스턴스 번호가 자산군에 갇혀 있지 않다(조각 ᵈʳᵛ-ᵗˡᵃᶜ¹ ⑵)★', () => {
    // 종전에는 메타 줄 전체가 `!!item.asset_class &&` 하나에 갇혀 있어, 자산군이 없는
    // 회(전략 일시정지·온보딩 — 자산군은 감사 meta 에만 실린다)에서 `inst #` 까지
    // 0픽셀이었다. 이제 두 알약이 각자의 값으로 선다.
    expect(screen).toContain('{(!!assetName || item.instance_id != null) && (');
    expect(screen).not.toContain('{!!item.asset_class && (');
  });
});

describe('줄 갈래 — PC 와 같은 한 벌이 색·아이콘을 가른다 (조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³)', () => {
  it('★고치기 전에 있던 것★ 화면 안 `EVENT_COLOR` 에 새 유형 둘이 0곳이라 회색이었다', () => {
    expect(timelineTypeTone('STRATEGY_BUY_HALT')).not.toBe('none');
    expect(timelineTypeTone('STRATEGY_BUY_RESUME')).not.toBe('none');
  });

  it('멈춤·재개 갈래에 함께 두되 이름은 갈라 둔다', () => {
    expect(timelineTypeTone('STRATEGY_BUY_HALT')).toBe('stopBuy');
    expect(timelineTypeTone('STRATEGY_PAUSE')).toBe('stop');
    expect(timelineTypeTone('STRATEGY_BUY_RESUME')).toBe('resumeBuy');
    expect(timelineTypeTone('STRATEGY_RESUME')).toBe('resume');
  });

  it('매수·매도는 KRX 관례 그대로다 — PC 매매 로그 탭과 같은 쪽', () => {
    expect(timelineTypeTone('BUY')).toBe('buy');
    expect(timelineTypeTone('SELL')).toBe('sell');
    expect(timelineTypeTone('CANCEL')).toBe('cancel');
  });

  it('★모르는 유형에 갈래를 지어내지 않는다★', () => {
    expect(timelineTypeTone('WHAT_IS_THIS')).toBe('none');
    expect(timelineTypeTone(null)).toBe('none');
    expect(timelineTypeTone(undefined)).toBe('none');
  });
});

describe('★차단된 매수는 체결 색·화살표로 서지 않는다★ (조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈑)', () => {
  // ★고치기 전에 있던 것(2026-10-02 · 소스로 셌다)★ `a3a630df3` 이 제목을 「005930 매수
  // 차단」·보충줄을 차단 사유로 고쳤는데, 폰은 색·아이콘을 `item.type` 만 보고 골랐고 그
  // 값은 `BUY` 그대로라 ★매수 색 + 올라가는 화살표(`trending-up`)★ 가 섰다.
  const screen = readFileSync(join(__dirname, '../../app/timeline.tsx'), 'utf-8');
  const blocked = { result: 'BLOCKED_LIMIT — 종목당 주문 한도 초과 (1,200,000원 > 1,000,000원)' };

  it('매수정지와 같은 갈래다 — 새 색을 0개 지었다', () => {
    expect(timelineTypeTone('BUY', blocked)).toBe('blocked');
    expect(timelineTypeTone('BUY', { result: 'BLOCKED_LICENSE' })).toBe('blocked');
  });

  it('★막히지 않은 줄의 갈래는 0개도 안 움직인다★', () => {
    expect(timelineTypeTone('BUY', { result: 'FILLED' })).toBe('buy');
    expect(timelineTypeTone('BUY', { result: 'FAILED reason=limit' })).toBe('buy');
    expect(timelineTypeTone('BUY', null)).toBe('buy');
    expect(timelineTypeTone('BUY')).toBe('buy');
  });

  it('★`raw` 가 이상한 것으로 와도 안 터진다★', () => {
    expect(timelineBlockedRow(undefined)).toBe(false);
    expect(timelineBlockedRow('BLOCKED_LIMIT')).toBe(false);
    expect(timelineBlockedRow({ result: null })).toBe(false);
    expect(timelineBlockedRow({ result: 'BLOCKED_SOMETHING_NEW' })).toBe(true);
  });

  it('★판정만 맞고 화면이 종전이면 고객에게 아무 변화가 없다 — 배선을 잰다★', () => {
    // 색·아이콘 둘 다 `raw` 를 함께 본다.
    expect(screen).toContain('eventColor(item.type, item.raw)');
    expect(screen).toContain('eventIcon(item.type, item.raw)');
    expect(screen).toContain('eventColor(selectedItem.type, selectedItem.raw)');
    expect(screen).toContain('eventIcon(selectedItem.type, selectedItem.raw)');
    // 종전 꼴(유형만 보던 호출·표 직접 읽기)이 한 곳도 남아 있지 않다.
    expect(screen).not.toContain('eventColor(item.type)');
    expect(screen).not.toContain('eventColor(selectedItem.type)');
    expect(screen).not.toContain('EVENT_ICON[item.type]');
    expect(screen).not.toContain('EVENT_ICON[selectedItem.type]');
  });

  it('★「샀다·올랐다」 화살표를 달지 않는다 — 새 모양을 짓지 않았다★', () => {
    // 이 앱이 「막혔다」에 이미 쓰는 꼴이다(`app/(tabs)/instances.tsx` 의 `ban-outline`).
    expect(screen).toContain("const BLOCKED_ICON = 'ban'");
    expect(screen).toContain('if (timelineBlockedRow(raw)) return BLOCKED_ICON;');
    // 체결 줄의 화살표는 그대로다.
    expect(screen).toContain("BUY: 'trending-up'");
  });
});

describe('폰 아이콘 — 같은 원의 «테두리형» 으로 부분 정지를 낸다 (조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³)', () => {
  const screen = readFileSync(join(__dirname, '../../app/timeline.tsx'), 'utf-8');

  it('새 유형 둘에 아이콘이 섰다 — 종전에는 `ellipsis-horizontal-circle` 로 떨어졌다', () => {
    expect(screen).toContain("STRATEGY_BUY_HALT: 'pause-circle-outline'");
    expect(screen).toContain("STRATEGY_BUY_RESUME: 'play-circle-outline'");
  });

  it('★전략 일시정지와 같은 아이콘이 아니다★ 매수정지는 전체 정지가 아니다', () => {
    // 채워진 원은 «전체 정지» 쪽이 그대로 갖는다 — 테두리형이 부분 정지다.
    expect(screen).toContain("STRATEGY_PAUSE: 'pause-circle',");
    expect(screen).toContain("STRATEGY_RESUME: 'play-circle',");
    expect(screen).not.toContain("STRATEGY_BUY_HALT: 'pause-circle',");
    expect(screen).not.toContain("STRATEGY_BUY_RESUME: 'play-circle',");
  });

  it('★색을 화면이 다시 짓지 않는다★ 유형→색 표는 이제 0곳이다', () => {
    expect(screen).not.toContain('EVENT_COLOR[');
    expect(screen).toContain('TONE_COLOR[timelineTypeTone(type, raw)]');
  });
});

/**
 * 폰 타임라인 [구분] 칩 — 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ¹.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 소스로 셌다 · 추측 0건)★ 라우트는 `event_types` 를
 * 처음부터 받고 백엔드는 `6494bd44e` 부터 `events` 까지 내려주는데, 폰은 ⑴ 응답 타입에
 * `events` 칸이 없어 값이 타입에서 버려졌고 ⑵ `getMyTimeline` 의 파라미터 자리를 부르는
 * 두 곳이 안 썼고 ⑶ 이 파일에 `timelineEventFilters` 계열이 0건이었다.
 * ★PC 사본과 **본문 다섯이 한 글자도 같다**★ (`check_qty_text_parity.py`) — 여기서는
 * 그 본문이 폰에서도 같게 동작하는지와, **화면이 실제로 그 한 벌을 쓰는지**(배선)를 박는다.
 */
describe('타임라인 [구분] 칩 — 겪은 갈래만 세운다 (조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ¹)', () => {
  const SCREEN = join(__dirname, '../../app/timeline.tsx');
  const CLIENT = join(__dirname, '../api/client.ts');
  const PC_LIB = join(__dirname, '../../../alpha-desktop/src/lib/timelineListState.ts');

  it('★가입만 한 계정은 [구분 전체]+가입 완료 둘뿐이다★ 반드시 0건인 칩이 사라진다', () => {
    expect(timelineEventFilters(['onboarding_signup']).map((o) => o.value))
      .toEqual(['', 'onboarding_signup']);
  });

  // ★백엔드가 적기 시작했는데 이 표만 모르던 자리(2026-10-02 · 조각 ᵈʳᵛ-ᵇᵏᵗˡᵃᵇᵉˡ)★
  //   `services/backtest_usage.record_backtest_run` 이 2026-09-30 부터 `backtest_run` 을
  //   실제로 적는다(부르는 자리 셋 — `backtest_engine.py:356`·`:439`·`crypto_backtest.py:538`).
  //   백엔드 `_event_title` 에는 「백테스트 실행」이 있는데 이 표에는 없어, 백테스트를 한 번
  //   이라도 돌린 고객의 [구분] 칩에 ★`backtest_run`★ 이라는 영문 원문이 섰다.
  it('★백테스트 실행 칩이 한글이다★ 백엔드 표와 글자가 같아야 한다', () => {
    expect(timelineEventLabel('backtest_run')).toBe('백테스트 실행');
    expect(TIMELINE_EVENT_FILTERS.map((f) => f.value)).toContain('backtest_run');
    const opts = timelineEventFilters(['backtest_run']);
    expect(opts.map((o) => o.label)).toEqual(['구분 전체', '백테스트 실행']);
  });

  it('★그 줄의 아이콘이 「그 밖」 점 셋이 아니다★ 화면 표에 갈래가 있어야 한다', () => {
    const src = readFileSync(SCREEN, 'utf8');
    expect(src).toMatch(/backtest_run:\s*'flask-outline'/);
  });

  it('차례는 서버가 아니라 표가 정한다 — 가나다순으로 와도 표 차례로 선다', () => {
    // 서버는 `sorted()` 로 준다: BUY < SELL < STRATEGY_BUY_HALT < scheduled_register
    const opts = timelineEventFilters(['scheduled_register', 'SELL', 'STRATEGY_BUY_HALT', 'BUY']);
    expect(opts.map((o) => o.value))
      .toEqual(['', 'BUY', 'SELL', 'STRATEGY_BUY_HALT', 'scheduled_register']);
  });

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 서버면 열여덟이 종전과 같게 선다', () => {
    expect(timelineEventFilters(undefined)).toEqual([...TIMELINE_EVENT_FILTERS]);
    // 빈 배열은 「한 건도 없다」고 **말해 준** 것이라 다르다 — 그때는 하나뿐이다.
    expect(timelineEventFilters([]).map((o) => o.value)).toEqual(['']);
  });

  it('★고른 갈래는 반드시 남는다★ 기간을 줄여 목록에서 빠져도 되돌아갈 길이 있다', () => {
    // 90일에서 「매수정지」를 고른 뒤 1일로 줄이면 서버 목록에서 그 갈래가 빠진다.
    const opts = timelineEventFilters(['BUY'], 'STRATEGY_BUY_HALT');
    expect(opts.map((o) => o.value)).toEqual(['', 'BUY', 'STRATEGY_BUY_HALT']);
  });

  it('★표 밖의 값도 세운다 — 자산군 칩과 여기가 다르다★ `event_types` 엔 pattern 이 없다', () => {
    // 라우트가 콤마목록을 그대로 받으므로 표 밖의 값도 **정말로 좁혀진다**(422 가 아니다).
    const opts = timelineEventFilters(['BUY', 'SOME_NEW_EVENT']);
    expect(opts.map((o) => o.value)).toEqual(['', 'BUY', 'SOME_NEW_EVENT']);
    // 이름표가 없는 값은 **원문 그대로** 내민다 — 지어내지 않고 숨기지도 않는다(§178).
    expect(opts[2].label).toBe('SOME_NEW_EVENT');
  });

  it('칩 줄을 그릴지는 이웃과 같은 함수가 든다 — 고를 것이 하나뿐이면 안 그린다', () => {
    expect(timelineEventSelectVisible(timelineEventFilters(['onboarding_signup']), '')).toBe(false);
    expect(timelineEventSelectVisible(timelineEventFilters(['BUY', 'SELL']), '')).toBe(true);
    // 좁혀 뒀으면 무조건 그린다 — 안 그리면 되돌아갈 길이 사라진다.
    expect(timelineEventSelectVisible(timelineEventFilters([], 'BUY'), 'BUY')).toBe(true);
  });

  it('전체면 서버에 `event_types` 를 안 싣는다', () => {
    expect(timelineEventParam('')).toBeUndefined();
    expect(timelineEventParam(null)).toBeUndefined();
    expect(timelineEventParam('  ')).toBeUndefined();
    expect(timelineEventParam('STRATEGY_BUY_HALT')).toBe('STRATEGY_BUY_HALT');
  });

  it('★화면이 실제로 그 한 벌을 쓴다(배선)★ 표를 직접 돌리면 칩이 다시 열여덟이 된다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    expect(src).toContain('timelineEventFilters(eventPresent, eventFilter)');
    expect(src).toContain('eventChipsVisible && eventChips.map((f) => (');
    // ★구분선도 같이 접는다★ 칩이 0개인데 선만 남으면 뜻 없는 세로줄이 선다.
    expect(src.split('{eventChipsVisible && <View style={styles.divider} />}').length - 1).toBe(1);
    expect(src).not.toContain('TIMELINE_EVENT_FILTERS.map((f) => (');
  });

  it('★자리가 «기간 뒤» 다 — 쟀기 때문이다(`_measure_mobtlev.cjs`)★ 앞에 두면 기간이 0/4 다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    // 이 바는 가로 ScrollView 라 접히지 않고 뒤가 화면 밖으로 밀린다. 구분을 앞에 두면
    // 기간 칩 넷이 처음 화면에서 0개가 되어 이미 되던 일(기간 고르기)을 뺏는다.
    const days = src.indexOf('{d}일');
    const ev = src.indexOf('eventChipsVisible && eventChips.map');
    expect(days).toBeGreaterThan(0);
    expect(ev).toBeGreaterThan(days);
    // ★줄을 하나 더 만들지 않았다★ 칩은 기간과 **같은 ScrollView** 안에 있다.
    const scrollEnd = src.indexOf('</ScrollView>');
    expect(ev).toBeLessThan(scrollEnd);
  });

  it('★서버가 안 준 회를 «없다» 로 만들지 않는다(배선)★ `?? []` 가 있으면 칩이 사라진다', () => {
    const client = readFileSync(CLIENT, 'utf-8');
    const body = (client.split('export interface TimelineResponse {')[1] ?? '')
      .split('has_more: boolean;')[0];
    expect(body).toContain('events?: string[];');
    expect(body).not.toContain('events: string[]');
    const screen = readFileSync(SCREEN, 'utf-8');
    expect(screen).not.toContain('data.events ?? []');
    expect(screen).not.toContain('data.events || []');
  });

  it('★[더 보기] 가 칩 줄을 움직이지 않는다★ 첫 쪽에서만 담는다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    expect(src.split('setEventPresent(data.events);').length - 1).toBe(1);
  });

  it('★[더 보기] 는 같은 좁히기를 싣는다★ 안 실으면 좁힌 목록 뒤에 온갖 줄이 붙는다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    // 첫 쪽과 다음 쪽 **둘 다** 실어야 한다.
    expect(src.split('event_types: timelineEventParam(eventFilter),').length - 1).toBe(2);
  });

  it('★구분을 바꾸면 서버에 다시 묻는다★ 손에 든 쪽 위에서 거르는 것이 아니다(§178)', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    // 의존성에서 빠지면 칩만 눌리고 목록이 안 바뀐다.
    expect(src).toContain('}, [assetFilter, eventFilter, days]);');
    expect(src).toContain('}, [assetFilter, eventFilter, days, cursor, hasMore, loadingMore]);');
  });

  it('★두 기기가 갈라지지 않는다★ PC 사본에도 같은 다섯 이름이 있다', () => {
    // 이름이 갈리면 `check_qty_text_parity.py` 도 못 잡는다(그 표는 이름으로 찾는다).
    const pc = readFileSync(PC_LIB, 'utf-8');
    expect(pc).toContain('export function timelineEventLabel(');
    expect(pc).toContain('export const TIMELINE_EVENT_FILTERS');
    expect(pc).toContain('export function timelineEventFilters(');
    expect(pc).toContain('export function timelineEventSelectVisible(');
    expect(pc).toContain('export function timelineEventParam(');
  });
});

describe('★상세창의 [구분] 도 칩과 같은 말을 한다★ (조각 ᵈʳᵛ-ᵗˡᵈᵗʸᵖ)', () => {
  const SCREEN = join(__dirname, '../../app/timeline.tsx');
  const PC_PANEL = join(__dirname, '../../../alpha-desktop/src/components/logs/MyLogsPanel.tsx');

  it('★폰 상세창이 영문 원문을 그대로 적지 않는다★ 되살아나면 칩과 다시 갈린다', () => {
    const src = readFileSync(SCREEN, 'utf-8');
    expect(src).toContain('{timelineEventLabel(selectedItem.type)}');
    // ★원문을 그대로 적는 자리가 돌아오면 여기서 깨진다★
    expect(src).not.toContain('{selectedItem.type}</Text>');
  });

  it('구분 글자는 칩과 **한 벌**이다 — 상세창이 제 표를 갖지 않는다', () => {
    // 칩과 상세창이 같은 함수를 부르므로 열아홉 개 중 하나를 고쳐도 둘이 함께 바뀐다.
    expect(timelineEventLabel('STRATEGY_ENTRY_CONDITION_RETARGET')).toBe('진입 조건 변경');
    const chip = TIMELINE_EVENT_FILTERS.find((o) => o.value === 'STRATEGY_ENTRY_CONDITION_RETARGET');
    expect(chip?.label).toBe(timelineEventLabel('STRATEGY_ENTRY_CONDITION_RETARGET'));
  });

  it('★모르는 유형은 원문 그대로★(§178) — 지어내지도 숨기지도 않는다', () => {
    expect(timelineEventLabel('SOMETHING_ENGINE_STARTED_WRITING')).toBe('SOMETHING_ENGINE_STARTED_WRITING');
    expect(timelineEventLabel('')).toBe('-');
  });

  it('★PC 상세도 같은 한 벌을 부른다★ 한쪽만 고치면 다시 갈린다', () => {
    const pc = readFileSync(PC_PANEL, 'utf-8');
    expect(pc).toContain('{timelineEventLabel(selectedItem.type)}');
    expect(pc).not.toContain('text-slate-500">{selectedItem.type}<');
  });
});
