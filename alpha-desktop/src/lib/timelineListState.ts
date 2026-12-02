/**
 * PC 「내 기록」 패널의 **전략 · 체결 타임라인** 탭이 빈 상태에서 무엇을 사실로
 * 말해도 되는지 정한다 — 폰 `alpha-mobile/src/lib/timelineListState.ts` 의 사본이다.
 *
 * ★왜 PC 에 생겼나(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ)★ `GET /api/audit/my-timeline` 을 읽는
 * 자리가 **폰 2곳 · PC 0곳**이었다. PC 로만 쓰는 고객은 「내가 언제 이 예약매매를
 * 걸었나 · 전략이 언제 멈췄나」를 물을 자리가 0곳이었다(알림함이 겹쳐 주는 것은
 * 주문 세 동작뿐이다). 그 목록을 PC 에도 그리면서, 폰이 이미 세워 둔 **정직 갈래**를
 * 다시 짓지 않고 같은 몸으로 가져왔다.
 *
 * ★이 파일이 지키는 단 하나★ **'모른다' 를 '없다' 로 그리지 않는다.** 조회가 막힌
 * 것과 정말 기록이 없는 것을 같은 문장으로 찍으면, 고객은 제 이력이 지워진 줄 알거나
 * 이미 걸어 둔 예약매매를 또 건다(§178).
 *
 * ★갈라지지 못하게 못 박아 뒀다★ `scripts/check_qty_text_parity.py` 가 두 사본의
 * `timelineEmptyFacts` 와 실패 문구를 견준다. 고칠 때는 두 파일을 같이 고쳐라.
 */

import { assetClassLabel } from './assetClassLabel'
// ★칩 줄을 그릴지는 이웃 [🔐 접속] 탭과 «같은 함수» 가 든다★
//   (`timelineAssetChipsVisible` 주석 — 새 판정을 짓지 않는다)
import { accessFilterVisible } from './accessLogView'

export type TimelineEmptyTone =
  /** 첫 조회가 아직 안 끝났다. 화면은 스켈레톤을 그린다. */
  | 'loading'
  /** 조회가 실패했고 손에 든 것이 하나도 없다 — 기록이 없는지 **모른다**. */
  | 'failed'
  /** 조회는 됐는데 그 기간·필터에 정말 하나도 없다. 이건 사실이다. */
  | 'empty'
  /** 받은 것은 있는데 **검색어**가 다 걸러냈다. 이것도 사실이다. */
  | 'noMatch'
  /** 그릴 것이 있다. 빈 상태를 안 그린다. */
  | 'ready'

export interface TimelineEmptyInput {
  /** 첫 페이지 조회를 한 번이라도 **끝냈는가**(성공·실패 무관). */
  attempted?: boolean
  /** 마지막 첫 페이지 조회가 **성공**했는가(0건이어도 성공일 수 있다). */
  fetched?: boolean
  /** 서버에서 받아 손에 든 건수(필터 적용 전). */
  received?: number | null
  /** 검색어까지 걸러낸 뒤 실제로 그릴 건수. */
  visible?: number | null
  /** 지금 걸린 검색어. 없으면 빈 문자열. */
  searchQuery?: string | null
  /** 지금 걸린 기간(일). 문구에 그대로 들어간다. */
  days?: number | null
}

export interface TimelineEmptyView {
  tone: TimelineEmptyTone
  /** 빈 상태 상자를 그려야 하는가. */
  showEmpty: boolean
  /** 빈 상태 제목. `showEmpty` 가 false 면 `null`. */
  title: string | null
  /** 빈 상태 설명. `showEmpty` 가 false 면 `null`. */
  description: string | null
  /** 그 밑에 실패 사유 줄을 붙여도 되는가. */
  showReason: boolean
  /** 「다시 시도」 를 내밀어도 되는가(실패했을 때만 — 없는 버튼을 만들지 않는다). */
  showRetry: boolean
}

const FAILED_TITLE = '타임라인을 불러오지 못했습니다'
/** ★'없다' 고 말하지 않는다★ 확인하지 못한 것과 없는 것을 갈라 말한다. */
const FAILED_DESC = '기록이 없는 것이 아니라 확인하지 못했습니다 — 아래로 당겨 다시 시도해주세요.'

/**
 * 「정말 하나도 없다」 를 말해도 되는 회의 두 문장 — **조회가 성공한 회에만** 쓴다.
 *
 * ★한 벌로 묶은 이유(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ)★ 이 두 문장은 아래에서 두 갈래
 * (`noMatch`·`empty`)가 **똑같이** 적고 있었고, 이제 PC 「내 기록」 패널도 같은 목록을
 * 그린다(`alpha-mobile/src/lib/timelineListState.ts` 가 원본 · `check_qty_text_parity.py`
 * 가 갈라지는 것을 막는다). 갈라지면 같은 계정을 PC 와 폰으로 본 고객이 한쪽에서만
 * 「기간을 늘려보세요」 를 읽는다 — 어느 쪽이 맞는지 고객이 고를 수 없다.
 *
 * ★빈 줄을 두지 않는다★ 위 검사가 선언 줄부터 **첫 빈 줄 앞까지**만 뽑아 견주기
 * 때문이다. 여기에 빈 줄을 넣으면 그 아래는 안 재고, 두 사본이 조용히 갈라진다.
 */
export function timelineEmptyFacts(days: number, query: string): { title: string; description: string } {
  const q = (query ?? '').trim();
  const d = Math.max(0, Math.trunc(Number(days) || 0));
  return {
    title: q ? `"${q}" 검색 결과 없음` : `최근 ${d}일간 이벤트가 없습니다`,
    description: q
      ? '검색어를 지우거나 기간을 늘려보세요.'
      : '예약매매를 등록하거나 모의투자를 시작하면 여기 표시됩니다.',
  };
}

function count(v?: number | null): number {
  const n = Number(v ?? 0)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.trunc(n))
}

/**
 * ★'모른다' 를 '없다' 로 그리지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * ★데이터가 플래그보다 우선★ 손에 든 기록이 있으면 마지막 조회가 실패해도
 * 빈 상태로 덮지 않는다 — 목록을 그대로 그린다.
 */
export function timelineEmptyView(input: TimelineEmptyInput): TimelineEmptyView {
  const attempted = input.attempted === true
  const fetched = input.fetched === true
  const received = count(input.received)
  const visible = count(input.visible)
  const query = (input.searchQuery ?? '').trim()
  const days = count(input.days)

  if (visible > 0) {
    return { tone: 'ready', showEmpty: false, title: null, description: null, showReason: false, showRetry: false }
  }

  // 받은 것은 있는데 검색어가 다 걸러냈다 — 손에 든 목록 위의 사실이다.
  if (received > 0) {
    const facts = timelineEmptyFacts(days, query)
    return {
      tone: 'noMatch',
      showEmpty: true,
      title: facts.title,
      description: facts.description,
      showReason: false,
      showRetry: false,
    }
  }

  // ★못 받았으면 '없다' 고 하지 않는다★ 검색어가 걸려 있어도 마찬가지다 —
  //   목록을 못 받았으니 검색 결과를 말할 수 없다.
  if (attempted && !fetched) {
    return {
      tone: 'failed',
      showEmpty: true,
      title: FAILED_TITLE,
      description: FAILED_DESC,
      showReason: true,
      showRetry: true,
    }
  }

  if (fetched) {
    const facts = timelineEmptyFacts(days, query)
    return {
      tone: 'empty',
      showEmpty: true,
      title: facts.title,
      description: facts.description,
      showReason: false,
      showRetry: false,
    }
  }

  return { tone: 'loading', showEmpty: false, title: null, description: null, showReason: false, showRetry: false }
}

// ── 줄 색·아이콘 갈래 ────────────────────────────────────────────────────────
// KRX 관례 — 매수 빨강(profit) · 매도 파랑(loss). 이 패널의 매매 로그 탭이 이미
// 쓰는 그 규칙이다(`MyLogsPanel` `sideLabel`). 폰은 같은 뜻을 아이콘 색으로 낸다.
// ★없는 갈래에 색을 지어내지 않는다★ 표에 없는 유형은 회색('none')이다.
//
// ★왜 «갈래» 를 한 벌로 올렸는가 (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³)★
// 색 표는 PC(여기 `TYPE_CLS`)와 폰(`app/timeline.tsx` 안 인라인 `EVENT_COLOR`)
// **두 곳**에 따로 있었다. 그래서 백엔드가 새 유형 둘(`STRATEGY_BUY_HALT`·
// `STRATEGY_BUY_RESUME`)을 내보내기 시작했을 때 **두 기기가 같이** 기본 회색으로
// 떨어졌다 — 고객이 90일 기록을 훑으며 「내가 언제 멈췄나」를 색으로 찾을 수 없었고,
// 그 줄이 가입·AI 질문 같은 잡다한 회색 줄과 한 덩이로 섞였다. 갈래를 이 한 벌로
// 올려 `check_qty_text_parity.py` 가 두 사본을 글자까지 견준다.
export type TimelineTone = 'buy' | 'sell' | 'cancel' | 'stop' | 'resume' | 'stopBuy' | 'resumeBuy' | 'blocked' | 'none'

// ★매수정지를 «멈춤과 같은 갈래, 다른 이름» 으로 둔 근거 — 새 색을 0개 지었다★
// 두 기기가 가진 데이터 색은 profit·loss·warn(warning)·success·회색뿐이다. 매수정지에
// profit(빨강)을 주면 **매수 체결 줄과 같아지고**, 새 색을 만들면 고객이 처음 보는
// 시각 어휘가 된다. 그래서 갈래는 멈춤(warn)·재개(success)에 **함께** 두고,
// 「전략 일시정지」와의 구별은 ⓐ 두 기기 공통 — 줄 제목의 말이 이미 다르다
// (`audit_service._event_title` :: 「전략 일시정지」 ↔ 「매수정지」) ⓑ 폰 — 같은
// 아이콘의 **테두리형**(`pause-circle-outline`)으로 «부분 정지» 를 낸다.
// PC 타임라인에는 아이콘 칸이 **아예 없다**(색+제목뿐) — 그래서 ⓑ 를 줄 자리가 없고,
// 칸을 새로 내는 것은 별개 조각이다. 이름을 `stopBuy`·`resumeBuy` 로 갈라 둔 것은
// 뒷 회차가 **한쪽만** 바꿀 수 있게 하려는 것이다(지금은 같은 색으로 떨어진다).
// ★«막혀서 안 나간» 줄은 매수 색으로 서지 않는다 (2026-10-02 · 조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈑)★
// 라이선스가 만료됐거나 주문 한도에 걸려 ★주문이 0건 나간★ 회에도 서버는 `type` 을
// `BUY` 로 적는다(일부러 그렇다 — 바꾸면 [구분]을 「매수」로 좁힌 고객의 칸에서 이 줄이
// 통째로 사라진다). 그래서 이 함수가 `type` 만 보던 동안 「005930 매수 차단」이
// ★체결 줄과 똑같은 매수 색★ 으로 섰다 — 제목·보충줄은 `a3a630df3` 에서 참말이 됐는데
// 색만 「샀다」고 말하고 있었다. 가릴 단서는 이미 와 있다: 서버가 `raw` 에 감사 기록
// 원문을 그대로 실어 보낸다(`audit_service.get_user_timeline` :: `"raw": r`).
export function timelineBlockedRow(raw?: unknown): boolean {
  const result = raw && typeof raw === 'object' ? (raw as { result?: unknown }).result : undefined
  return String(result ?? '').startsWith('BLOCKED')
}

// ★새 색을 0개 지었다★ 차단은 「주문이 나가지 않았다」 — 매수정지(`stopBuy`)와 같은
// 사실의 한 건짜리다. 그래서 색은 그 갈래와 같은 warn 이고, 이름만 갈라 둔다(바로 위
// `stopBuy`·`resumeBuy` 를 가른 것과 같은 까닭 — 뒷 회차가 한쪽만 바꿀 수 있게).
// ★접두만 본다 — `action` 을 안 본다★ 서버 `is_blocked_result` 와 같은 규칙이다.
// 지금 `BLOCKED_` 를 적는 자리는 둘 다 BUY 지만, 뒷날 매도 쪽에 같은 문이 생겨도
// 그 줄이 「매도 체결」색으로 서지 않는다.
export function timelineTypeTone(type?: string | null, raw?: unknown): TimelineTone {
  if (timelineBlockedRow(raw)) return 'blocked'
  switch (String(type ?? '')) {
    case 'BUY': return 'buy'
    case 'SELL': return 'sell'
    case 'CANCEL': return 'cancel'
    case 'STRATEGY_PAUSE': return 'stop'
    case 'STRATEGY_RESUME': return 'resume'
    case 'STRATEGY_BUY_HALT': return 'stopBuy'
    case 'STRATEGY_BUY_RESUME': return 'resumeBuy'
    default: return 'none'
  }
}

const TONE_CLS: Record<TimelineTone, string> = {
  buy: 'text-profit',
  sell: 'text-loss',
  cancel: 'text-warn',
  stop: 'text-warn',
  resume: 'text-success',
  stopBuy: 'text-warn',
  resumeBuy: 'text-success',
  blocked: 'text-warn',
  none: 'text-slate-300',
}

export function timelineTypeCls(type?: string | null, raw?: unknown): string {
  return TONE_CLS[timelineTypeTone(type, raw)]
}

// ── 검색 ─────────────────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶)★ 「종목/이벤트 검색」 은 폰
// 화면에만 있었고, 술어도 화면 안에 인라인으로 적혀 있었다
// (`alpha-mobile/app/timeline.tsx` `filteredItems` — `${title} ${subtitle} ${symbol}
// ${type}` 을 소문자로 붙여 `includes`). PC 「📜 내 기록」의 타임라인 탭은 기간 셋
// (7·30·90)만 있어, 90일 안의 특정 종목 한 줄을 찾으려면 [더보기] 를 눌러 가며 눈으로
// 훑어야 했다. 게다가 PC 는 `timelineEmptyView` 에 `searchQuery: ''` 를 넘기고 있어서
// 「"삼성" 검색 결과 없음」 갈래(`noMatch`)가 **한 번도 닿지 않는 죽은 판정**이었다.
// 그 술어를 이 한 벌로 옮겨 두 기기가 **같은 몸**으로 거른다 — 갈라지면 같은 계정을
// 두 기기로 본 고객이 한쪽에서만 제 기록을 못 찾는다(`check_qty_text_parity.py` 가 막는다).

/** 검색칸 안내문 — 두 기기가 같은 예시를 든다(폰 원문 그대로다). */
export const TIMELINE_SEARCH_PLACEHOLDER = '종목/이벤트 검색 (예: 005930, 매수)'

/** 걸러지는 줄이 갖춘 칸. 네 칸 모두 없어도 되게 둔다(못 읽는 회가 있다). */
export interface TimelineSearchable {
  title?: string | null
  subtitle?: string | null
  symbol?: string | null
  type?: string | null
}

/**
 * 검색어를 **손에 든 목록 위에서만** 거른다 — 서버에 다시 묻지 않는다.
 *
 * ★빈 줄을 두지 않는다★ `check_qty_text_parity.py` 가 선언 줄부터 **첫 빈 줄 앞까지**만
 * 뽑아 두 사본을 견주기 때문이다. 여기에 빈 줄을 넣으면 그 아래는 안 재고 조용히 갈라진다.
 *
 * ★없는 칸을 'undefined' 라는 글자로 만들지 않는다★ 폰의 인라인 술어는 템플릿
 * 문자열이라 빈 칸이 `undefined` 로 붙었고, 고객이 「undefined」 를 치면 그 줄들이
 * 걸렸다. 실데이터에서는 네 칸이 다 채워져 오므로(`TimelineItem` 은 넷 다 필수다)
 * 걸러지는 결과는 종전과 같다.
 */
export function filterTimelineItems<T extends TimelineSearchable>(items: T[], query?: string | null): T[] {
  const q = (query ?? '').trim().toLowerCase()
  if (!q) return items
  const hay = (it: TimelineSearchable) =>
    `${it.title ?? ''} ${it.subtitle ?? ''} ${it.symbol ?? ''} ${it.type ?? ''}`.toLowerCase()
  return items.filter((it) => hay(it).includes(q))
}

// ── 자산군 칩 ────────────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱ · 소스로 셌다)★ 자산군 칩
// 여섯은 폰 화면(`alpha-mobile/app/timeline.tsx` `ASSET_FILTERS`)에만 있었고, PC
// 「📜 내 기록」의 타임라인 탭은 기간 셋(7·30·90)과 검색칸뿐이었다. 코인과 국내주식을
// 같이 돌리는 고객은 PC 에서 **국내주식 체결만** 보는 길이 0곳이었다 — 두 자산군이
// 한 표에 섞여 내려오고, 검색칸은 종목명·유형만 훑으므로 자산군으로는 못 좁힌다.
// ★이 칩은 서버에 다시 묻는다★ 검색어(`filterTimelineItems`)와 다르다 — 폰이
// `asset_class` 를 쿼리로 보내고(`api.getMyTimeline`), 라우트가 그 칸을 받는다
// (`app/api/routes/audit.py` — pattern 은 `TRADE_LOG_ASSET_CLASSES` 일곱이다). 손에 든
// 50건 위에서 거르면 「국내주식 3건」이라 적고도 실제로는 90일 안에 40건이 있는 회가
// 생긴다(§178 — 안 받은 것을 없다고 세는 것이다).

/** 칩 여덟의 id. `all` 만 서버 값이 아니다(파라미터를 안 보낸다는 뜻이다). */
export type TimelineAssetFilter =
  | 'all' | 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
  // ★국내 선물·옵션도 이 탭의 갈래다 — 쟀다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★
  //  타임라인의 두 원천에 이 값이 **실제로 쌓인다**(`scheduled_register` 의
  //  `metadata.asset_class` · `record_audit` 여섯 호출부의 `s.asset_class` —
  //  둘 다 pattern 이 일곱이다). 그런데 여기가 다섯이라 국내 선물·옵션을
  //  돌리는 고객은 제 기록을 좁힐 칩이 **한 개도 없었다.**
  | 'kr_futures' | 'kr_options'

/**
 * 기간 칩 — **세 탭이 같은 넷**을 준다. 이웃 두 탭은 이미 `1일` 을 갖는데
 * (매매일지 `TRADE_DAYS_OPTIONS` · 접속 기록 `ACCESS_DAYS_OPTIONS` 둘 다 `[1,7,30,90]`)
 * 타임라인만 `[7,30,90]` 이라 「오늘 내 전략이 뭘 했나」를 보는 자리가 0곳이었다.
 *
 * ★라우트가 `1` 을 받는다 — 셌다★ `/api/audit/my-timeline` 의
 * `days: int = Query(7, ge=1, le=90)`(`api/routes/audit.py:38`). 하한이 1 이라
 * 「오늘」을 물어도 422 가 아니다.
 * ★칩을 하나 더 세워도 PC 필터 바는 두 줄 그대로다 — 쟀다★ 오프스크린 실측
 * (`_measure_tlbar3.cjs` · 서랍 560px · 100/115/130/145%): 줄 수 2 → 2 이고
 * 바 높이·보이는 줄 수가 **네 배율 전부 픽셀까지 같다**(46.0px/7.89줄 ·
 * 45.3/7.65 · 43.2/8.11 · 44.3/7.85 — 검색어가 걸려 ✕ 가 선 회도 같다).
 * 하네스가 죽은 것이 아니다 :: 칩 넷을 더 세운 대조군은 **3줄 65.0px/7.02줄**로
 * 갈라진다 — 첫 줄에 칩 하나 자리가 남아 있어서 공짜인 것이다.
 * 폰 칩은 가로 `ScrollView` 안이라 접힐 자리가 애초에 없다.
 */
export const TIMELINE_DAYS_OPTIONS = [1, 7, 30, 90] as const

/**
 * 칩 여덟 — **새 글자를 0개 지었다.**
 *
 * ★뒤 둘(`kr_futures`·`kr_options`)의 글자도 이 앱이 이미 쓰던 것이다★
 * (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷) 인스턴스 탭줄이 **바로 그 두 자산군에**
 * 쓰는 기호다 — `alpha-desktop/src/components/trading/InstanceTabBar.tsx`
 * `ASSET_ICON`(`kr_futures: '📊'` · `kr_options: '📈'`). 같은 계좌를 화면마다
 * 다른 기호로 부르면 고객이 무엇을 누르는지 알 수 없다.
 * ★글자(한국어)로 두지 않은 까닭 — 쟀다★ 이 줄은 칩 넷을 더하면 3줄로 접혀
 * 목록에서 보이는 줄이 7.89 → 7.02 로 줄어든다(위 `_measure_tlbar3.cjs` 실측).
 * 「국내 선물」·「국내 옵션」 넉 자짜리 칩 둘은 기호 칩 넷에 맞먹는 폭이다.
 *
 * ★빈 줄을 두지 않는다★ `check_qty_text_parity.py` 가 선언 줄부터 첫 빈 줄 앞까지만
 * 뽑아 두 사본을 견준다. 갈라지면 같은 계정을 두 기기로 본 고객이 한쪽에서만 제
 * 국내주식 기록을 못 좁힌다.
 */
export const TIMELINE_ASSET_FILTERS: ReadonlyArray<{ id: TimelineAssetFilter; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'stock', label: '🇰🇷' },
  { id: 'us_stock', label: '🇺🇸' },
  { id: 'crypto', label: '🪙' },
  { id: 'spot', label: '₿' },
  { id: 'futures', label: '⚡' },
  { id: 'kr_futures', label: '📊' },
  { id: 'kr_options', label: '📈' },
]

/**
 * 자산군 칩 줄에 **실제로 세울** 칩 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ · 소스로 셌다 · 추측 0건)★
 * 화면이 위 `TIMELINE_ASSET_FILTERS` **여섯을 통째로 박아** 세웠다. 그런데 자산군은
 * 고객이 «어떤 계좌를 붙였는지» 로 정해진다 — 코인만 돌리는 고객의 타임라인에는
 * `crypto`(·`spot`) 밖에 안 쌓이므로 🇰🇷·🇺🇸·⚡ **셋~넷**은 누를 때마다 반드시 0건이다.
 * 바로 옆 [📈 매매]·[🔐 접속] 탭이 `tradeAssetFilters`·`accessDeviceFilters` 로 §178 로
 * 막아 둔 것과 **같은 결함**이 이 탭에만 남아 있었다.
 *
 * ★차례는 이 파일이 쥔다★ 서버는 가나다순으로 주지만 뜨는 차례는 위 표가 정한다 —
 * 이름표(깃발·기호)와 차례가 한 자리에 있어야 갈리지 않는다. 서버 목록은
 * **있음/없음만** 쓴다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined`
 * 가 와서 여섯 칩을 **종전과 한 글자도 같게** 세운다. 빈 배열(「한 건도 없다」고
 * 말해 준 것)과는 갈라 둔다 — 그때는 [전체] 하나뿐이고 호출부가 줄을 안 그린다.
 *
 * ★고른 칩은 반드시 남긴다★ 서버 목록은 기간을 적용한 뒤 센 값이라, 30일에서 🪙 를
 * 누른 뒤 기간을 1일로 줄이면 그 갈래가 목록에서 빠질 수 있다. 그 회에 칩을 지우면
 * 무엇으로 좁혀져 있는지도, [전체] 로 되돌아갈 길도 사라진다.
 *
 * ★표 밖의 값으로는 칩을 세우지 않는다 — 여기만 이웃 탭과 다르다★ 매매일지
 * (`tradeAssetFilters`)는 표 밖의 값도 뒤에 붙이지만, 이 탭은 **안 붙인다.**
 * 표 밖의 값으로 칩을 세우면 `timelineAssetParam` 이 그 값을 걸러 **필터가 안 걸린
 * 전체 목록**이 뜬다 — 칩은 눌린 채로 다른 자산군 줄까지 서서 고객이 「좁힌 줄 알고
 * 잘못 읽는다」(§178).
 * ★`kr_futures`·`kr_options` 는 이제 표 «안» 이다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★
 * 여기가 여섯이던 동안 국내 선물·옵션을 돌리는 고객은 제 기록을 좁힐 칩이 **한 개도
 * 없었다** — 라우트 pattern(다섯)·표(여섯)·두 기기를 **같이** 넓혀 막았다.
 *
 * @param present 서버 `asset_classes`. `undefined` = 안 말해 줬다(옛 백엔드).
 * @param selected 지금 누른 칩. `'all'` 이면 전체.
 */
export function timelineAssetFilters(
  present: string[] | undefined,
  selected: string = 'all',
): { id: TimelineAssetFilter; label: string }[] {
  if (present === undefined) return [...TIMELINE_ASSET_FILTERS]
  const have = new Set<string>()
  for (const a of present) {
    const v = (a || '').trim()
    if (v) have.add(v)
  }
  const sel = (selected || '').trim()
  if (sel && sel !== 'all') have.add(sel)
  // 위 표의 차례 그대로, 있는 것만. [전체] 는 늘 맨 앞이다.
  return TIMELINE_ASSET_FILTERS.filter((f) => f.id === 'all' || have.has(f.id)).map((f) => f)
}

/**
 * 자산군 칩 줄을 **그릴지** — 이웃 [🔐 접속] 탭과 **같은 함수**가 든다.
 *
 * ★새 판정을 안 지었다★ 같은 규칙을 손으로 두 번 적으면 갈린다(PC [기기] 셀렉트가
 * 정확히 그렇게 갈린 채 남아 있었다 — 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ`). `accessFilterVisible` 은
 * 「좁혀 뒀으면 무조건 그린다 · 아니면 고를 것이 둘보다 많을 때만」이다.
 *
 * ★두 꼴을 여기서 맞춘다 — 화면이 인자를 손으로 이어 붙이지 않는다★ 타임라인 칩은
 * `{id}` 이고 전체가 `'all'` 인데 접속 탭은 `{value}` 이고 전체가 `''` 다. 그 변환을
 * 호출부에 두면 폰에 같은 줄이 없어 한쪽 칩만 사라진다(위 조각이 겪은 그 일이다).
 */
export function timelineAssetChipsVisible(
  options: readonly { id: string }[],
  selected: string = 'all',
): boolean {
  const sel = (selected || '').trim()
  return accessFilterVisible(
    options.map((o) => ({ value: o.id })),
    sel === 'all' ? '' : sel,
  )
}

/**
 * 서버에 실어 보낼 `asset_class` — 모르는 값과 `all` 은 **안 보낸다**(`undefined`).
 *
 * ★라우트가 pattern 으로 막는다★ 표 밖의 값을 보내면 422 가 떨어지고 화면이 빈다 —
 * 그 회는 「이벤트가 없습니다」가 아니라 실패다. 여기서 먼저 걸러 그 길을 막는다.
 */
export function timelineAssetParam(id?: string | null): Exclude<TimelineAssetFilter, 'all'> | undefined {
  const v = (id ?? '').trim()
  if (!v || v === 'all') return undefined
  const hit = TIMELINE_ASSET_FILTERS.find((f) => f.id === v)
  return hit && hit.id !== 'all' ? hit.id : undefined
}

// ── 구분(이벤트)으로 좁히기 ──────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ · 소스로 셌다 · 추측 0건)★
// 라우트 `/api/audit/my-timeline` 은 `event_types` 를 **처음부터 받는데** 그 칸을 보내는
// 화면이 **0곳**이었다(`git grep event_types -- alpha-desktop/src alpha-mobile/app` = 0건 ·
// 폰 `client.ts` 에 파라미터 자리만 있었다). 그래서 이 탭의 필터는 기간·자산군·검색칸
// 셋뿐이었고, 「내가 언제 이 예약매매를 걸었나」·「전략이 언제 멈췄나」를 찾으려면 90일
// 목록을 [더 보기] 로 훑어야 했다. 같은 패널의 이웃 두 탭은 [구분] 칸을 이미 갖는다
// (`tradeEventFilters` · `accessEventFilters`).
// ★검색칸으로는 대신할 수 없다(§178)★ `filterTimelineItems` 는 **손에 든 쪽** 위에서만
// 거른다 — 다음 쪽에 있는 줄은 「BUY」를 쳐도 안 나오고, 그 회의 「N건」도 받은 쪽의 수다.
// ★그래서 이 칸은 서버에 다시 묻는다★ 자산군 칩과 같은 규칙이다.
// ★칩이 아니라 셀렉트다★ 이 탭이 사는 하단 서랍은 높이 20rem 이고 필터 바는 이미
// 2줄이다(`TIMELINE_DAYS_OPTIONS` 머리주석의 오프스크린 실측). 갈래가 열여덟이라 칩으로
// 세우면 바가 접혀 목록에서 보이는 줄을 먹는다 — 이웃 [📈 매매] 탭의 [구분]·[자산군]이
// 같은 까닭으로 셀렉트다.

/**
 * 구분 이름표 — **새 어휘를 0글자 지었다.**
 *
 * ★글자는 백엔드가 줄 제목에 이미 쓰는 그것이다★ `audit_service._action_label` ·
 * `_event_title` 의 표를 그대로 옮겼다 — 고객은 이 말들을 같은 표의 「내용」 칸에서
 * 이미 읽고 있다. 셀렉트에 다른 말을 적으면 같은 줄을 두 이름으로 부르게 된다.
 *
 * ★열여덟째를 2026-10-02 에 더했다 — `FUTURES_STRATEGY_LIVE_CONSENT`★
 *   백엔드 `log_order_audit` 을 부르는 자리는 둘이고 그 둘이 적는 `action` 은 넷인데
 *   (`_audit_real_order` → BUY/SELL/CANCEL · `futures_strategy.py:116` → 이 넷째)
 *   이 표도 백엔드 표도 그 넷째가 없어 고객 기록에 영문 원문이 그대로 섰다.
 *   실파일로 셌다 :: `logs/audit/*.jsonl` 4,889줄 중 **27줄**이 이 action 이다.
 *
 *
 * ★열아홉째를 2026-10-02 에 더했다 — `backtest_run`★
 *   `services/backtest_usage.record_backtest_run` 이 2026-09-30 부터 **실제로 적는**
 *   유형인데(부르는 자리 셋 — `backtest_engine.py:356`·`:439` · `crypto_backtest.py:538`)
 *   백엔드 `_event_title` 에만 이름표가 있고 이 표에는 없었다. 그래서 백테스트를 한 번이라도
 *   돌린 고객의 [구분] 칸에 줄 제목은 「백테스트 실행」인데 고를 갈래는 ★`backtest_run`★
 *   이라는 영문 원문으로 섰다(위 `timelineEventFilters` ②가 표 밖의 값을 원문 이름표로
 *   붙인다). 글자는 백엔드 표(`audit_service._event_title`)의 그것 그대로다.
 * ★모르는 값은 **원문 그대로** 돌린다(§178)★ 엔진이 새로 적기 시작한 유형이나 이름표가
 * 아직 없는 유형도 고객의 기록이다 — 지어내지 않고, 숨기지도 않는다.
 */
export function timelineEventLabel(type: string): string {
  switch (type) {
    case 'BUY': return '매수'
    case 'SELL': return '매도'
    case 'CANCEL': return '주문 취소'
    case 'STRATEGY_PAUSE': return '전략 일시정지'
    case 'STRATEGY_RESUME': return '전략 재개'
    case 'STRATEGY_BUY_HALT': return '매수정지'
    case 'STRATEGY_BUY_RESUME': return '매수정지 해제'
    case 'STRATEGY_ENTRY_CONDITION_RETARGET': return '진입 조건 변경'
    case 'STRATEGY_VENUE_RETARGET': return '거래소 변경'
    case 'INSTANCE_RESUME_STRATEGIES': return '예약매매 일괄 재개'
    case 'scheduled_register': return '예약매매 등록'
    case 'FUTURES_STRATEGY_LIVE_CONSENT': return '선물 실거래 사전동의'
    case 'onboarding_signup': return '가입 완료'
    case 'onboarding_broker_added': return '증권사 연결'
    case 'onboarding_paper_run': return '모의투자 체험'
    case 'onboarding_ai_used': return 'AI 코파일럿 사용'
    case 'onboarding_real_run': return '첫 실거래 등록'
    case 'ai_copilot_call': return 'AI 코파일럿 질문'
    case 'backtest_run': return '백테스트 실행'
    default: return type || '-'
  }
}

/**
 * [구분] 셀렉트의 갈래 — 맨 앞 [구분 전체] + 백엔드가 이름표를 가진 열아홉.
 *
 * ★차례는 이 표가 쥔다★ 서버는 가나다순으로만 준다(백엔드의 `_event_title` 은 줄 제목을
 * 만드는 표라 뜨는 차례가 아니다). 주문 셋 → 전략 넷 → 조건·거래소 → 예약매매 → 온보딩·AI
 * 순으로, 고객이 「무슨 일이 있었나」를 찾는 빈도 순이다.
 * ★[구분 전체] 글자는 이웃 [📈 매매] 탭 원문 그대로다★ (`TRADE_EVENT_FILTERS[0]`)
 */
export const TIMELINE_EVENT_FILTERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: '구분 전체' },
  { value: 'BUY', label: '매수' },
  { value: 'SELL', label: '매도' },
  { value: 'CANCEL', label: '주문 취소' },
  { value: 'STRATEGY_PAUSE', label: '전략 일시정지' },
  { value: 'STRATEGY_RESUME', label: '전략 재개' },
  { value: 'STRATEGY_BUY_HALT', label: '매수정지' },
  { value: 'STRATEGY_BUY_RESUME', label: '매수정지 해제' },
  { value: 'STRATEGY_ENTRY_CONDITION_RETARGET', label: '진입 조건 변경' },
  { value: 'STRATEGY_VENUE_RETARGET', label: '거래소 변경' },
  { value: 'scheduled_register', label: '예약매매 등록' },
  { value: 'INSTANCE_RESUME_STRATEGIES', label: '예약매매 일괄 재개' },
  { value: 'FUTURES_STRATEGY_LIVE_CONSENT', label: '선물 실거래 사전동의' },
  { value: 'onboarding_signup', label: '가입 완료' },
  { value: 'onboarding_broker_added', label: '증권사 연결' },
  { value: 'onboarding_paper_run', label: '모의투자 체험' },
  { value: 'onboarding_real_run', label: '첫 실거래 등록' },
  { value: 'onboarding_ai_used', label: 'AI 코파일럿 사용' },
  { value: 'ai_copilot_call', label: 'AI 코파일럿 질문' },
  { value: 'backtest_run', label: '백테스트 실행' },
]

/**
 * [구분] 셀렉트에 **실제로 세울** 갈래 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★이웃 [📈 매매] 탭의 `tradeEventFilters` 와 **규칙이 한 벌이다**★ `undefined`/`[]` 를
 * 가르는 것 · 고른 값을 남기는 것 · 표 밖의 값을 뒤에 붙이는 것이 글자까지 같다. 다른
 * 것은 표와 이름표 함수뿐이다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined` 가
 * 와서 열아홉을 **종전과 같게** 세운다. 빈 배열(「한 건도 없다」고 말해 준 것)과는 갈라
 * 둔다 — 그때는 [구분 전체] 하나뿐이고 호출부가 칸 자체를 안 그린다.
 *
 * ★고른 갈래는 반드시 남긴다★ 서버 목록은 기간을 적용한 뒤 센 값이라, 90일에서 「매수정지」
 * 를 고른 뒤 기간을 1일로 줄이면 그 갈래가 목록에서 빠질 수 있다. 그 회에 갈래를 지우면
 * 무엇으로 좁혀져 있는지도, [구분 전체] 로 되돌아갈 길도 사라진다.
 *
 * ★표 밖의 값도 세운다 — 여기는 자산군 칩과 다르다★ 자산군은 라우트가 pattern 으로 막아
 * 표 밖의 값을 보내면 422 인데, `event_types` 에는 **pattern 이 없다**(라우트가 콤마목록을
 * 그대로 받는다 · `audit.py` 의 `event_types: Optional[str] = Query(None, ...)`). 그러니
 * 표 밖의 값도 **정말로 좁혀진다** — 세워도 「좁힌 줄 알고 잘못 읽는」 일이 안 생긴다.
 *
 * @param present 서버 `events`. `undefined` = 안 말해 줬다(옛 백엔드).
 * @param selected 지금 고른 값. 빈 문자열이면 전체.
 */
export function timelineEventFilters(
  present: string[] | undefined,
  selected = '',
): { value: string; label: string }[] {
  if (present === undefined) return [...TIMELINE_EVENT_FILTERS]
  const sel = (selected || '').trim()
  const have = new Set<string>()
  for (const e of present) {
    const v = (e || '').trim()
    if (v) have.add(v)
  }
  if (sel) have.add(sel)
  const opts: { value: string; label: string }[] = [TIMELINE_EVENT_FILTERS[0]]
  const placed = new Set<string>()
  // ① 위 표의 차례 그대로, 있는 것만.
  for (const f of TIMELINE_EVENT_FILTERS) {
    if (!f.value || !have.has(f.value)) continue
    opts.push(f)
    placed.add(f.value)
  }
  // ② 표에 없는데 기록에는 있는 값은 뒤에 붙인다 — 원문 이름표로.
  for (const v of [...have].filter((v) => !placed.has(v)).sort()) {
    opts.push({ value: v, label: timelineEventLabel(v) })
  }
  return opts
}

/**
 * [구분] 셀렉트를 **그릴지** — 자산군 칩·이웃 두 탭과 **같은 함수**가 든다.
 *
 * ★새 판정을 안 지었다★ `accessFilterVisible` 은 「좁혀 뒀으면 무조건 그린다 · 아니면
 * 고를 것이 둘보다 많을 때만」이다. 구분이 한 가지뿐인 계정(가입만 한 회)에서 칸을
 * 세우면 고를 것이 자기 자신 하나라 누를 때마다 같은 목록이다.
 */
export function timelineEventSelectVisible(
  options: readonly { value: string }[],
  selected = '',
): boolean {
  return accessFilterVisible(options, selected)
}

/**
 * 서버에 실어 보낼 `event_types` — 전체면 **안 보낸다**(`undefined`).
 *
 * ★표 밖의 값도 그대로 보낸다★ 위 `timelineEventFilters` 주석의 까닭이다 — 이 칸에는
 * pattern 이 없어 422 가 안 나고, 라우트가 정말로 그 값으로 좁힌다. 자산군
 * (`timelineAssetParam`)이 표로 거르는 것과 여기만 다르다.
 * ★콤마를 붙이지 않는다★ 라우트는 콤마목록을 받지만 이 셀렉트는 한 갈래만 고른다 —
 * 값에 콤마가 들었으면(있을 수 없는 값이다) 그대로 보내 서버가 쪼개게 둔다.
 */
export function timelineEventParam(value?: string | null): string | undefined {
  const v = (value ?? '').trim()
  return v ? v : undefined
}

// ── 상세 모달의 칸들 ─────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱⁱ · 소스로 셌다)★ 줄을 눌러
// 여는 상세가 폰 화면(`alpha-mobile/app/timeline.tsx` `selectedItem`)에만 있었다.
// PC 표는 다섯 칸을 한 줄에 눌러 담느라 「내용」 칸이 `whitespace` 를 안 막아 두 줄로
// 접히고, 인스턴스 ID·자산군은 `#12`·`stock` 처럼 줄어들며, **서버 원본(`raw`)은
// PC 에 0곳**이었다 — 고객센터가 「그때 무슨 값이 왔습니까」를 물으면 PC 고객은 답할
// 자리가 없었다(폰 고객은 모달의 「원본 데이터」를 읽어 준다).
// ★서버에 다시 묻지 않는다★ 폰 모달은 손에 든 `TimelineItem` 의 칸만 그린다(소스로
// 셌다 — `app/timeline.tsx:347` 아래에 조회가 0줄이다). 그래서 백엔드·라우트 0줄이다.

/** 상세 모달이 읽는 칸들. `TimelineItem` 의 부분집합이다(둘 다 이것을 만족한다). */
export interface TimelineDetailSource {
  subtitle?: string | null
  symbol?: string | null
  asset_class?: string | null
  instance_id?: number | null
  type?: string | null
}

/** 상세 모달의 한 줄. */
export interface TimelineDetailRow {
  label: string
  value: string
}

/**
 * 상세 모달에 세울 줄들 — **폰 원문 그대로다**(글자를 새로 짓지 않았다).
 *
 * ★빈 칸은 줄을 만들지 않는다★ 폰이 `!!selectedItem.subtitle &&` 로 거르던 그대로다.
 * 「시간」과 「이벤트 타입」은 늘 선다(폰도 `?? '-'` 로 세운다).
 *
 * ★시각 글자는 화면이 정한다(`tsText`)★ 두 기기가 **일부러 다른 꼴**을 쓴다 — PC 는
 * `2026-09-25 09:05:07 KST`(세 탭이 한 잣대 · `fmtTime`), 폰 모달은 서버 원문이다.
 * 여기서 한 꼴로 못 박으면 한쪽 화면의 다른 칸들과 어긋난다(조각 ⑵·⑵ⁱⁱ 와 같은 사정).
 *
 * ★자산군은 「이름」을 적는다(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡᵃᶜ)★ 종전에는 `item.asset_class` 를
 * 그대로 실어 「자산군」 줄에 `us_stock`·`kr_futures`·`spot` 이 섰다. 서버 원문을 읽을
 * 자리는 이미 따로 있다 — 모달 아래 「원본 데이터」 상자가 그것이다(고객지원이 보는 자리).
 * 이름은 기기별 자산군 한 벌(`./assetClassLabel.assetClassLabel`)이 정하고, 두 사본은
 * **같은 이름의 같은 함수**를 부른다 — 표 밖의 값은 원문을 그대로 돌려준다(§178).
 * 이름이 빈 회(공백만 온 회)는 종전과 같이 줄을 세우지 않는다.
 * ★빈 줄을 두지 않는다★ `check_qty_text_parity.py` 가 선언 줄부터 첫 빈 줄 앞까지만
 * 뽑아 두 사본을 견준다. 갈라지면 같은 계정을 두 기기로 본 고객이 한쪽에서만 제
 * 기록의 어떤 칸을 못 읽는데, 왜 못 읽는지 알 길이 0곳이 된다.
 */
export function timelineDetailRows(item: TimelineDetailSource, tsText: string): TimelineDetailRow[] {
  const rows: TimelineDetailRow[] = [{ label: '시간', value: tsText }]
  if (item.subtitle) rows.push({ label: '요약', value: item.subtitle })
  if (item.symbol) rows.push({ label: '종목', value: item.symbol })
  const assetName = assetClassLabel(item.asset_class)
  if (assetName) rows.push({ label: '자산군', value: assetName })
  if (item.instance_id != null) rows.push({ label: '인스턴스 ID', value: String(item.instance_id) })
  rows.push({ label: '이벤트 타입', value: String(item.type ?? '') })
  return rows
}

/** 서버가 준 원본 JSON 묶음의 이름 — 폰 원문 그대로다. */
export const TIMELINE_DETAIL_RAW_LABEL = '원본 데이터'
