/**
 * 폰 **타임라인** 화면의 빈 상태가 무엇을 계좌 사실로 말해도 되는지 정한다(조각 ㋯).
 *
 * ★고치기 전에 있던 것★ `app/timeline.tsx` `loadFirstPage()`:
 *
 * ```ts
 * } catch (e) {
 *   console.warn('타임라인 로드 실패', e);
 * } finally {
 *   setLoading(false); setRefreshing(false);
 * }
 * ```
 *
 * 실패해도 `finally` 가 `loading` 을 끄기 때문에 화면은 곧장 `EmptyState` 로 떨어지고
 *   「최근 7일간 이벤트가 없습니다」
 *   「예약매매를 등록하거나 모의투자를 시작하면 여기 표시됩니다.」
 * 를 낸다. 둘 다 **계좌 사실을 단정하는 문장**이다 — 실제로는 서버가 뭐라고
 * 답했는지조차 모른다. 고객이 읽는 뜻은 '내 7일치 기록이 하나도 없다' 이고,
 * 두 번째 줄은 한술 더 떠 **이미 등록해 둔 고객에게 등록하라고 시킨다.**
 * 화면㉕(`aadfe293`)·화면㉖(`1fe951c3`)와 같은 병이다(§178).
 *
 * ★이 화면은 필터를 바꿀 때마다 목록을 비운다★ `useEffect` 가 `setItems([])` 를
 * 하고 다시 받는다. 그래서 기간·자산 칩을 누른 직후 조회가 막히면 **잘 보이던
 * 기록이 통째로 사라진 자리에** 위 문구가 뜬다. 갈래를 반드시 나눠야 한다.
 *
 * ★검색어가 있을 때는 더 나쁘다★ 옛 화면은 실패해도 「"삼성" 검색 결과 없음」이라
 * 말했다. 검색은 **손에 든 목록 위에서만** 도는데(`filteredItems`), 목록을 못 받은
 * 것을 '그런 결과가 없다' 로 바꿔 말한 것이다.
 *
 * 이 모듈은 **판정만** 한다. 조회·페이징 호출 경로는 한 줄도 건드리지 않는다.
 * 실패 사유 문장은 짓지 않고 `quoteFailNote` 한 벌이 만든 것을 그대로 받는다.
 */

import type { QuoteRoute } from './quoteFailNote';
import { isSameKstDay, kstTimeLabel, parseServerTime } from './kstLabel';
import { assetClassLabel } from './assetClassLabel';
// ★칩 줄을 그릴지는 이웃 [🔐 접속] 화면과 «같은 함수» 가 든다★
//   (`timelineAssetChipsVisible` 주석 — 새 판정을 짓지 않는다)
import { accessFilterVisible } from './accessLogView';

/** 타임라인이 두드리는 라우트(`src/api/client.ts:784`). 라벨은 화면 이름 그대로다. */
export const TIMELINE_ROUTE: QuoteRoute = { label: '타임라인', path: '/api/audit/my-timeline' };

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
  | 'ready';

export interface TimelineEmptyInput {
  /** 첫 페이지 조회를 한 번이라도 **끝냈는가**(성공·실패 무관). */
  attempted?: boolean;
  /** 마지막 첫 페이지 조회가 **성공**했는가(0건이어도 성공일 수 있다). */
  fetched?: boolean;
  /** 서버에서 받아 손에 든 건수(필터 적용 전). */
  received?: number | null;
  /** 검색어까지 걸러낸 뒤 실제로 그릴 건수. */
  visible?: number | null;
  /** 지금 걸린 검색어. 없으면 빈 문자열. */
  searchQuery?: string | null;
  /** 지금 걸린 기간(일). 문구에 그대로 들어간다. */
  days?: number | null;
}

export interface TimelineEmptyView {
  tone: TimelineEmptyTone;
  /** 빈 상태 상자를 그려야 하는가. */
  showEmpty: boolean;
  /** 빈 상태 제목. `showEmpty` 가 false 면 `null`. */
  title: string | null;
  /** 빈 상태 설명. `showEmpty` 가 false 면 `null`. */
  description: string | null;
  /** 그 밑에 `quoteFailNote` 의 사유 줄을 붙여도 되는가. */
  showReason: boolean;
  /** 「다시 시도」 를 내밀어도 되는가(실패했을 때만 — 없는 버튼을 만들지 않는다). */
  showRetry: boolean;
}

const FAILED_TITLE = '타임라인을 불러오지 못했습니다';
/** ★'없다' 고 말하지 않는다★ 확인하지 못한 것과 없는 것을 갈라 말한다. */
const FAILED_DESC = '기록이 없는 것이 아니라 확인하지 못했습니다 — 아래로 당겨 다시 시도해주세요.';

/**
 * 「정말 하나도 없다」 를 말해도 되는 회의 두 문장 — **조회가 성공한 회에만** 쓴다.
 *
 * ★한 벌로 묶은 이유(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ)★ 이 두 문장은 아래에서 두 갈래
 * (`noMatch`·`empty`)가 **똑같이** 적고 있었고, 이제 PC 「내 기록」 패널도 같은 목록을
 * 그린다(`alpha-desktop/src/lib/timelineListState.ts` 사본 · `check_qty_text_parity.py`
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
  const n = Number(v ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.trunc(n));
}

/**
 * ★'모른다' 를 '없다' 로 그리지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * ★데이터가 플래그보다 우선★ 손에 든 기록이 있으면 마지막 조회가 실패해도
 * 빈 상태로 덮지 않는다 — 목록을 그대로 그린다.
 */
export function timelineEmptyView(input: TimelineEmptyInput): TimelineEmptyView {
  const attempted = input.attempted === true;
  const fetched = input.fetched === true;
  const received = count(input.received);
  const visible = count(input.visible);
  const query = (input.searchQuery ?? '').trim();
  const days = count(input.days);

  if (visible > 0) {
    return { tone: 'ready', showEmpty: false, title: null, description: null, showReason: false, showRetry: false };
  }

  // 받은 것은 있는데 검색어가 다 걸러냈다 — 손에 든 목록 위의 사실이다.
  if (received > 0) {
    const facts = timelineEmptyFacts(days, query);
    return {
      tone: 'noMatch',
      showEmpty: true,
      title: facts.title,
      description: facts.description,
      showReason: false,
      showRetry: false,
    };
  }

  // ★여기가 이 조각이 고치는 자리★ 못 받았으면 '없다' 고 하지 않는다.
  // 검색어가 걸려 있어도 마찬가지다 — 목록을 못 받았으니 검색 결과를 말할 수 없다.
  if (attempted && !fetched) {
    return {
      tone: 'failed',
      showEmpty: true,
      title: FAILED_TITLE,
      description: FAILED_DESC,
      showReason: true,
      showRetry: true,
    };
  }

  if (fetched) {
    const facts = timelineEmptyFacts(days, query);
    return {
      tone: 'empty',
      showEmpty: true,
      title: facts.title,
      description: facts.description,
      showReason: false,
      showRetry: false,
    };
  }

  return { tone: 'loading', showEmpty: false, title: null, description: null, showReason: false, showRetry: false };
}

// ── 줄 색·아이콘 갈래 ────────────────────────────────────────────────────────
// KRX 관례 — 매수 빨강(profit) · 매도 파랑(loss). 이 패널의 매매 로그 탭이 이미
// 쓰는 그 규칙이다(`MyLogsPanel` `sideLabel`). 폰은 같은 뜻을 아이콘 색으로 낸다.
// ★없는 갈래에 색을 지어내지 않는다★ 표에 없는 유형은 회색('none')이다.
//
// ★왜 «갈래» 를 한 벌로 올렸는가 (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³)★
// 색 표는 PC(`lib/timelineListState` `TYPE_CLS`)와 폰(`app/timeline.tsx` 안 인라인
// `EVENT_COLOR`) **두 곳**에 따로 있었다. 그래서 백엔드가 새 유형 둘
// (`STRATEGY_BUY_HALT`·`STRATEGY_BUY_RESUME`)을 내보내기 시작했을 때 **두 기기가
// 같이** 기본 회색으로 떨어졌다 — 고객이 90일 기록을 훑으며 「내가 언제 멈췄나」를
// 색으로 찾을 수 없었고, 그 줄이 가입·AI 질문 같은 잡다한 회색 줄과 한 덩이로 섞였다.
// 갈래를 이 한 벌로 올려 `check_qty_text_parity.py` 가 두 사본을 글자까지 견준다.
export type TimelineTone = 'buy' | 'sell' | 'cancel' | 'stop' | 'resume' | 'stopBuy' | 'resumeBuy' | 'blocked' | 'none';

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
  const result = raw && typeof raw === 'object' ? (raw as { result?: unknown }).result : undefined;
  return String(result ?? '').startsWith('BLOCKED');
}

// ★새 색을 0개 지었다★ 차단은 「주문이 나가지 않았다」 — 매수정지(`stopBuy`)와 같은
// 사실의 한 건짜리다. 그래서 색은 그 갈래와 같은 warn 이고, 이름만 갈라 둔다(바로 위
// `stopBuy`·`resumeBuy` 를 가른 것과 같은 까닭 — 뒷 회차가 한쪽만 바꿀 수 있게).
// ★접두만 본다 — `action` 을 안 본다★ 서버 `is_blocked_result` 와 같은 규칙이다.
// 지금 `BLOCKED_` 를 적는 자리는 둘 다 BUY 지만, 뒷날 매도 쪽에 같은 문이 생겨도
// 그 줄이 「매도 체결」색으로 서지 않는다.
export function timelineTypeTone(type?: string | null, raw?: unknown): TimelineTone {
  if (timelineBlockedRow(raw)) return 'blocked';
  switch (String(type ?? '')) {
    case 'BUY': return 'buy';
    case 'SELL': return 'sell';
    case 'CANCEL': return 'cancel';
    case 'STRATEGY_PAUSE': return 'stop';
    case 'STRATEGY_RESUME': return 'resume';
    case 'STRATEGY_BUY_HALT': return 'stopBuy';
    case 'STRATEGY_BUY_RESUME': return 'resumeBuy';
    default: return 'none';
  }
}

// ── 시각과 날짜 묶음 — KST 한 벌 (2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵗˡ) ─────────────────
//
// ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★ `app/timeline.tsx` 가 제 손으로 적었다 ::
//   · `formatTime()` — `new Date(ts).toLocaleTimeString('ko-KR', …)` → **기기 시간대**이고
//     시간대 표기가 **0글자**다.
//   · `bucketKey()` — 「오늘」·「어제」를 `getFullYear/getMonth/getDate` 로 갈랐다 →
//     이것도 **기기 날짜**다.
// 그래서 폰 시계가 KST 가 아닌 고객(해외 체류·기기 설정)은 **장이 열린 시각과 다른
// 시각**으로 제 체결을 읽고, 자정 언저리 체결이 「어제」 묶음에 들어간다. 어긋난 줄을
// 알 방법도 없다 — 시간대가 한 글자도 안 적혀 있어서다.
//
// ★이 앱은 이미 그 버릇을 걷어내는 중이다★ `kstLabel` 한 벌이 서고(`instanceFills`·
// `support`·`recentErrors`·`scheduledFailAt` 가 쓴다) PC 도 같은 글자를 낸다. 여기만
// 남아 있었다. 산술을 새로 짓지 않고 그 한 벌을 부른다.
//
// ★날짜를 가르는 규칙도 같은 한 벌이어야 한다★ 시각만 KST 로 적고 「오늘인가」를 기기
// 날짜로 재면 **KST 시각 + 기기 날짜** 라는 섞인 답이 나온다(`isSameKstDay` 머리말이
// 적어 둔 그 이유 그대로다).

/** 목록 한 줄의 시각 — `15:42 KST`. 못 읽으면 빈 문자열(화면이 그 자리를 안 그린다). */
export function timelineTimeText(ts?: string | null): string {
  return kstTimeLabel(ts);
}

/** 읽을 수 없는 시각이 모이는 묶음 이름. */
export const TIMELINE_BUCKET_UNKNOWN = '날짜 없음';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** KST 자정 기준 일련번호(날짜 차이를 «달력 날» 로 세려는 것이다). */
function kstDayNumber(at: Date): number {
  return Math.floor((at.getTime() + KST_OFFSET_MS) / 86_400_000);
}

/**
 * 목록을 묶는 날짜 이름 — **KST 달력**으로 가른다.
 *
 * ★경과 시간이 아니라 달력 날로 센다★ 종전 `bucketKey` 는 `(now - d)/86400000` 이라
 * 6일 23시간 전이 「이번 주」, 7일 1시간 전이 「7일 전」이었다 — 같은 날짜의 두 기록이
 * 몇 시에 일어났는지에 따라 다른 묶음에 들어갔다. 「오늘」·「어제」와 잣대를 맞춘다.
 *
 * @param now 시험이 «지금» 을 고정할 수 있게 받는다. 안 주면 실제 시각이다.
 */
export function timelineBucketKey(ts?: string | null, now?: Date | number | null): string {
  const d = parseServerTime(ts);
  if (!d) return TIMELINE_BUCKET_UNKNOWN;
  const nowDate = now == null ? new Date() : (now instanceof Date ? now : new Date(now));
  if (Number.isNaN(nowDate.getTime())) return TIMELINE_BUCKET_UNKNOWN;

  if (isSameKstDay(d, nowDate)) return '오늘';

  const diffDays = kstDayNumber(nowDate) - kstDayNumber(d);
  if (diffDays === 1) return '어제';
  // ★앞선 날짜는 «며칠 전» 으로 못 적는다★ 서버 시계가 앞서 있거나 기기 시계가 뒤로
  //   가 있는 회다. 음수 일수를 적는 대신 달(月) 칸으로 보낸다(없는 말을 짓지 않는다).
  if (diffDays > 1 && diffDays < 7) return '이번 주';
  if (diffDays >= 7 && diffDays < 30) return `${diffDays}일 전`;

  const k = new Date(d.getTime() + KST_OFFSET_MS);
  const mm = k.getUTCMonth() + 1;
  return `${k.getUTCFullYear()}-${mm < 10 ? `0${mm}` : mm}`;
}

// ── 검색 ─────────────────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶)★ 「종목/이벤트 검색」 은 폰
// 화면에만 있었고, 술어도 화면 안에 인라인으로 적혀 있었다
// (`app/timeline.tsx` `filteredItems`). PC 「📜 내 기록」의 타임라인 탭은 기간 셋
// (7·30·90)만 있어, 90일 안의 특정 종목 한 줄을 찾으려면 [더보기] 를 눌러 가며 눈으로
// 훑어야 했다. 게다가 PC 는 `timelineEmptyView` 에 `searchQuery: ''` 를 넘기고 있어서
// 「"삼성" 검색 결과 없음」 갈래(`noMatch`)가 **한 번도 닿지 않는 죽은 판정**이었다.
// 그 술어를 이 한 벌로 옮겨 두 기기가 **같은 몸**으로 거른다 — 갈라지면 같은 계정을
// 두 기기로 본 고객이 한쪽에서만 제 기록을 못 찾는다(`check_qty_text_parity.py` 가 막는다).

/** 검색칸 안내문 — 두 기기가 같은 예시를 든다(폰 원문 그대로다). */
export const TIMELINE_SEARCH_PLACEHOLDER = '종목/이벤트 검색 (예: 005930, 매수)';

/** 걸러지는 줄이 갖춘 칸. 네 칸 모두 없어도 되게 둔다(못 읽는 회가 있다). */
export interface TimelineSearchable {
  title?: string | null;
  subtitle?: string | null;
  symbol?: string | null;
  type?: string | null;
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
  const q = (query ?? '').trim().toLowerCase();
  if (!q) return items;
  const hay = (it: TimelineSearchable) =>
    `${it.title ?? ''} ${it.subtitle ?? ''} ${it.symbol ?? ''} ${it.type ?? ''}`.toLowerCase();
  return items.filter((it) => hay(it).includes(q));
}

// ── 자산군 칩 ────────────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱ · 소스로 셌다)★ 자산군 칩
// 여섯은 이 앱 화면(`app/timeline.tsx` `ASSET_FILTERS`)에만 있었고, PC 「📜 내 기록」의
// 타임라인 탭은 기간 셋(7·30·90)과 검색칸뿐이었다. 코인과 국내주식을 같이 돌리는
// 고객은 PC 에서 **국내주식 체결만** 보는 길이 0곳이었다. PC 에 그 칩을 세우면서
// 표를 이 한 벌로 옮겼다 — 화면이 제 손으로 적던 목록을 지웠다(글자는 그대로다).
// ★이 칩은 서버에 다시 묻는다★ 검색어(`filterTimelineItems`)와 다르다 — `asset_class`
// 를 쿼리로 보내고 라우트가 그 칸을 받는다(`app/api/routes/audit.py` 의 `asset_class`).

/** 칩 여덟의 id. `all` 만 서버 값이 아니다(파라미터를 안 보낸다는 뜻이다). */
export type TimelineAssetFilter =
  | 'all' | 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
  // ★국내 선물·옵션도 이 탭의 갈래다 — 쟀다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★
  //  타임라인의 두 원천에 이 값이 **실제로 쌓인다**(`scheduled_register` 의
  //  `metadata.asset_class` · `record_audit` 여섯 호출부의 `s.asset_class` —
  //  둘 다 pattern 이 일곱이다). 그런데 여기가 다섯이라 국내 선물·옵션을
  //  돌리는 고객은 제 기록을 좁힐 칩이 **한 개도 없었다.**
  | 'kr_futures' | 'kr_options';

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
export const TIMELINE_DAYS_OPTIONS = [1, 7, 30, 90] as const;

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
];

/**
 * 자산군 칩 줄에 **실제로 세울** 칩 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
 *
 * ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ¹ · 소스로 셌다 · 추측 0건)★
 * `app/timeline.tsx:278` 이 위 `TIMELINE_ASSET_FILTERS` **여섯을 통째로 박아** 세웠고,
 * 응답 타입(`src/api/client.ts` `TimelineResponse`)에 `asset_classes` 칸이 아예 없어
 * 서버가 준 값이 **타입에서 버려졌다.** 자산군은 고객이 «어떤 계좌를 붙였는지» 로
 * 정해지므로 코인만 돌리는 고객의 타임라인에는 `crypto`(·`spot`) 밖에 안 쌓인다 —
 * 🇰🇷·🇺🇸·⚡ **셋~넷**은 누를 때마다 반드시 0건이었다. 이웃 두 화면([📈 매매일지]
 * `tradeAssetFilters` · [🔐 접속 기록] `accessDeviceFilters`)이 §178 로 막아 둔 것과
 * **같은 결함**이 이 화면에만 남아 있었다. PC 는 조각 `147c8b629` 로 이미 막았다.
 *
 * ★차례는 이 파일이 쥔다★ 서버는 가나다순으로 주지만 뜨는 차례는 위 표가 정한다 —
 * 이름표(깃발·기호)와 차례가 한 자리에 있어야 갈리지 않는다. 서버 목록은
 * **있음/없음만** 쓴다.
 *
 * ★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 이 칸을 안 주는 옛 백엔드면 `undefined`
 * 가 와서 여섯 칩을 **종전과 한 글자도 같게** 세운다. 빈 배열(「한 건도 없다」고
 * 말해 준 것)과는 갈라 둔다 — 그때는 [전체] 하나뿐이고 호출부가 줄을 안 그린다.
 * ★그래서 `?? []` 를 쓰지 않는다★ 폰 앱은 스토어 심사·설치 시점 때문에 **옛 서버에
 * 붙는 회가 PC 보다 훨씬 많다**(지금도 배포본이 1.0.6 이다). `?? []` 를 한 글자
 * 적으면 그 고객들의 칩 줄이 통째로 [전체] 하나로 줄어 국내주식 기록을 좁힐 길이
 * 사라진다 — 없는 사실을 만들어 내는 쪽이다.
 *
 * ★고른 칩은 반드시 남긴다★ 서버 목록은 기간을 적용한 뒤 센 값이라, 30일에서 🪙 를
 * 누른 뒤 기간을 1일로 줄이면 그 갈래가 목록에서 빠질 수 있다. 그 회에 칩을 지우면
 * 무엇으로 좁혀져 있는지도, [전체] 로 되돌아갈 길도 사라진다.
 *
 * ★표 밖의 값으로는 칩을 세우지 않는다 — 여기만 이웃 화면과 다르다★ 매매일지
 * (`tradeAssetFilters`)는 표 밖의 값도 뒤에 붙이지만, 이 화면은 **안 붙인다.**
 * 표 밖의 값으로 칩을 세우면 `timelineAssetParam` 이 그 값을 걸러 **필터가 안 걸린
 * 전체 목록**이 뜬다 — 칩은 눌린 채로 다른 자산군 줄까지 서서 고객이 「좁힌 줄 알고
 * 잘못 읽는다」(§178).
 * ★`kr_futures`·`kr_options` 는 이제 표 «안» 이다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★
 * 여기가 여섯이던 동안 국내 선물·옵션을 돌리는 고객은 제 기록을 좁힐 칩이 **한 개도
 * 없었다** — 라우트 pattern(다섯)·표(여섯)·두 기기를 **같이** 넓혀 막았다.
 *
 * ★PC 사본과 한 벌이다★ `scripts/check_qty_text_parity.py` 가 견준다 — 갈라지면
 * 같은 계정을 두 기기로 본 고객이 한쪽에서만 칩을 못 본다(그 병이 이 파일에 두 번 났다).
 *
 * @param present 서버 `asset_classes`. `undefined` = 안 말해 줬다(옛 백엔드).
 * @param selected 지금 누른 칩. `'all'` 이면 전체.
 */
export function timelineAssetFilters(
  present: string[] | undefined,
  selected: string = 'all',
): { id: TimelineAssetFilter; label: string }[] {
  if (present === undefined) return [...TIMELINE_ASSET_FILTERS];
  const have = new Set<string>();
  for (const a of present) {
    const v = (a || '').trim();
    if (v) have.add(v);
  }
  const sel = (selected || '').trim();
  if (sel && sel !== 'all') have.add(sel);
  // 위 표의 차례 그대로, 있는 것만. [전체] 는 늘 맨 앞이다.
  return TIMELINE_ASSET_FILTERS.filter((f) => f.id === 'all' || have.has(f.id)).map((f) => f);
}

/**
 * 자산군 칩 줄을 **그릴지** — 이웃 [🔐 접속 기록] 화면과 **같은 함수**가 든다.
 *
 * ★새 판정을 안 지었다★ 같은 규칙을 손으로 두 번 적으면 갈린다(PC [기기] 셀렉트가
 * 정확히 그렇게 갈린 채 남아 있었다 — 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ`). `accessFilterVisible` 은
 * 「좁혀 뒀으면 무조건 그린다 · 아니면 고를 것이 둘보다 많을 때만」이다.
 *
 * ★두 꼴을 여기서 맞춘다 — 화면이 인자를 손으로 이어 붙이지 않는다★ 타임라인 칩은
 * `{id}` 이고 전체가 `'all'` 인데 접속 화면은 `{value}` 이고 전체가 `''` 다. 그 변환을
 * 호출부에 두면 PC 에 같은 줄이 없어 한쪽 칩만 사라진다(그 조각이 겪은 그 일이다).
 */
export function timelineAssetChipsVisible(
  options: readonly { id: string }[],
  selected: string = 'all',
): boolean {
  const sel = (selected || '').trim();
  return accessFilterVisible(
    options.map((o) => ({ value: o.id })),
    sel === 'all' ? '' : sel,
  );
}

/**
 * 서버에 실어 보낼 `asset_class` — 모르는 값과 `all` 은 **안 보낸다**(`undefined`).
 *
 * ★라우트가 pattern 으로 막는다★ 표 밖의 값을 보내면 422 가 떨어지고 화면이 빈다 —
 * 그 회는 「이벤트가 없습니다」가 아니라 실패다. 여기서 먼저 걸러 그 길을 막는다.
 */
export function timelineAssetParam(id?: string | null): Exclude<TimelineAssetFilter, 'all'> | undefined {
  const v = (id ?? '').trim();
  if (!v || v === 'all') return undefined;
  const hit = TIMELINE_ASSET_FILTERS.find((f) => f.id === v);
  return hit && hit.id !== 'all' ? hit.id : undefined;
}

// ── [구분]으로 좁히기 ────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ¹ · 소스로 셌다 · 추측 0건)★
// 라우트 `/api/audit/my-timeline` 은 `event_types` 를 **처음부터 받았고** 백엔드는
// 조각 `6494bd44e` 부터 «이 고객의 기록에 있는 구분»(`events`)까지 내려주는데,
// 폰에는 ⑴ 응답 타입에 `events` 칸이 없어 값이 **타입에서 버려졌고**(`client.ts`),
// ⑵ `getMyTimeline` 에 `event_types` 파라미터 자리는 있는데 부르는 두 자리가 안 썼고,
// ⑶ 이 파일에 `timelineEventFilters` 계열이 **0건**이었다. 그래서 폰 고객이
// 「내가 언제 이 예약매매를 걸었나」·「전략이 언제 멈췄나」를 찾으려면 90일 목록을
// [더 보기] 로 훑어야 했다 — 옆 검색칸(`filterTimelineItems`)은 **손에 든 쪽**(50건)
// 위에서만 거르므로 다음 쪽에 있는 줄은 「BUY」를 쳐도 안 나온다(§178).
//
// ★아래 다섯은 PC 사본과 **본문이 한 글자도 같다**★ (`check_qty_text_parity.py` 가
// 갈라지는 것을 막는다 — 표가 같아도 본문이 갈리면 한쪽 기기의 칸만 사라진다).
//
// ★그런데 «그리는 꼴»은 PC 와 다르다 — 쟀다(2026-09-30 · `_measure_mobtlev.cjs`)★
// PC 는 셀렉트다(그 바는 `flex-wrap` 이라 칩 열여덟이면 3줄로 접혀 목록이 깎인다).
// 폰의 이 바는 **가로 `ScrollView` 한 줄**이라 접히지 않는다 — 대신 뒤에 붙은 칸이
// 화면 밖으로 밀린다. 그래서 잰 것은 「[기간] 칩이 처음 화면에서 몇 개 보이나」다
// (자산군 둘 [전체·🪙] = 코인만 돌리는 흔한 계정 · 폭 360/390/412/430 × 글자배율
// 100/115/130/145%):
//   · 지금            : 기간보임 3~4/4 (360px·145% 만 2/4)
//   · 구분을 **앞**에 : 칩 열여덟 0/4 · 칩 다섯 0/4 · **셀렉트 꼴 한 칸도 0~1/4**
//   · 구분을 **뒤**에 : 칩 열여덟 2~4/4 · 칩 다섯 2~4/4 — ★지금과 한 칸도 다르지 않다★
// ⇒ 폰은 **칩**이고, 자리는 **[기간] 뒤**다. 앞에 두면 손잡이 하나(기간)를 쓰려고
//   매번 옆으로 밀어야 하는데, 그것은 이미 되던 일을 뺏는 것이다. 셀렉트 꼴로 줄여도
//   (RN 에 `<select>` 가 없어 모달 피커를 새로 지어야 하는데) 기간은 그대로 밀린다.
// ★줄을 하나 더 만들지도 않았다★ 이 바는 이미 2줄(칩 줄 + 검색칸)이고, 3줄이 되면
//   목록에서 보이는 줄이 깎인다 — 가로로 흘리는 것이 이 화면이 처음부터 고른 길이다.
// ★가장 긴 회는 2,393px(칩 열여덟 · 화면 다섯 폭쯤)다★ 그 회는 서버가 `events` 를
//   **안 주는 옛 서버**뿐이고(폰은 그런 회가 PC 보다 많다 · 배포본 1.0.6), 서버가
//   주는 회는 겪은 것만 서서 861px(1.3 폭)이다 — 쟀다.

/**
 * [구분] 칩의 이름표 — 표에 없는 유형까지 사람 말로.
 *
 * ★글자는 백엔드가 줄 제목에 이미 쓰는 그것이다★ `audit_service._action_label` ·
 * `_event_title` 의 표를 그대로 옮겼다 — 고객은 이 말들을 같은 줄의 「내용」에서
 * 이미 읽고 있다. 칩에 다른 말을 적으면 같은 줄을 두 이름으로 부르게 된다.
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
    case 'BUY': return '매수';
    case 'SELL': return '매도';
    case 'CANCEL': return '주문 취소';
    case 'STRATEGY_PAUSE': return '전략 일시정지';
    case 'STRATEGY_RESUME': return '전략 재개';
    case 'STRATEGY_BUY_HALT': return '매수정지';
    case 'STRATEGY_BUY_RESUME': return '매수정지 해제';
    case 'STRATEGY_ENTRY_CONDITION_RETARGET': return '진입 조건 변경';
    case 'STRATEGY_VENUE_RETARGET': return '거래소 변경';
    case 'INSTANCE_RESUME_STRATEGIES': return '예약매매 일괄 재개';
    case 'scheduled_register': return '예약매매 등록';
    case 'FUTURES_STRATEGY_LIVE_CONSENT': return '선물 실거래 사전동의';
    case 'onboarding_signup': return '가입 완료';
    case 'onboarding_broker_added': return '증권사 연결';
    case 'onboarding_paper_run': return '모의투자 체험';
    case 'onboarding_ai_used': return 'AI 코파일럿 사용';
    case 'onboarding_real_run': return '첫 실거래 등록';
    case 'ai_copilot_call': return 'AI 코파일럿 질문';
    case 'backtest_run': return '백테스트 실행';
    default: return type || '-';
  }
}

/**
 * [구분] 칩의 갈래 — 맨 앞 [구분 전체] + 백엔드가 이름표를 가진 열아홉.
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
];

/**
 * [구분] 칩에 **실제로 세울** 갈래 — 서버가 말해 준 «이 고객의 기록에 있는 것» 만.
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
  if (present === undefined) return [...TIMELINE_EVENT_FILTERS];
  const sel = (selected || '').trim();
  const have = new Set<string>();
  for (const e of present) {
    const v = (e || '').trim();
    if (v) have.add(v);
  }
  if (sel) have.add(sel);
  const opts: { value: string; label: string }[] = [TIMELINE_EVENT_FILTERS[0]];
  const placed = new Set<string>();
  // ① 위 표의 차례 그대로, 있는 것만.
  for (const f of TIMELINE_EVENT_FILTERS) {
    if (!f.value || !have.has(f.value)) continue;
    opts.push(f);
    placed.add(f.value);
  }
  // ② 표에 없는데 기록에는 있는 값은 뒤에 붙인다 — 원문 이름표로.
  for (const v of [...have].filter((v) => !placed.has(v)).sort()) {
    opts.push({ value: v, label: timelineEventLabel(v) });
  }
  return opts;
}

/**
 * [구분] 칸을 **그릴지** — 자산군 칩·이웃 두 탭과 **같은 함수**가 든다.
 *
 * ★새 판정을 안 지었다★ `accessFilterVisible` 은 「좁혀 뒀으면 무조건 그린다 · 아니면
 * 고를 것이 둘보다 많을 때만」이다. 구분이 한 가지뿐인 계정(가입만 한 회)에서 칸을
 * 세우면 고를 것이 자기 자신 하나라 누를 때마다 같은 목록이다.
 */
export function timelineEventSelectVisible(
  options: readonly { value: string }[],
  selected = '',
): boolean {
  return accessFilterVisible(options, selected);
}

/*  ★이름이 `…SelectVisible` 인데 폰은 칩을 그린다 — 일부러 그대로 뒀다★
    PC 사본과 **이름까지 같아야** `check_qty_text_parity.py` 가 두 몸을 맞대 볼 수 있다
    (그 검사는 선언 줄을 닻으로 쓴다). 판정 자체는 「칩이냐 셀렉트냐」와 무관하다 —
    고를 것이 둘보다 많은가뿐이다.  */

/**
 * 서버에 실어 보낼 `event_types` — 전체면 **안 보낸다**(`undefined`).
 *
 * ★표 밖의 값도 그대로 보낸다★ 위 `timelineEventFilters` 주석의 까닭이다 — 이 칸에는
 * pattern 이 없어 422 가 안 나고, 라우트가 정말로 그 값으로 좁힌다. 자산군
 * (`timelineAssetParam`)이 표로 거르는 것과 여기만 다르다.
 * ★콤마를 붙이지 않는다★ 라우트는 콤마목록을 받지만 이 칩 줄은 한 갈래만 고른다 —
 * 값에 콤마가 들었으면(있을 수 없는 값이다) 그대로 보내 서버가 쪼개게 둔다.
 */
export function timelineEventParam(value?: string | null): string | undefined {
  const v = (value ?? '').trim();
  return v ? v : undefined;
}

// ── 상세 모달의 칸들 ─────────────────────────────────────────────────────────
// ★고치기 전에 있던 것(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱⁱ)★ 줄을 눌러 여는 상세가
// 이 앱 화면(`app/timeline.tsx` `selectedItem`)에만 있었고 PC 「📜 내 기록」의
// 타임라인 탭에는 0곳이었다 — PC 고객은 서버 원본(`raw`)을 읽을 자리가 없어
// 고객센터가 「그때 무슨 값이 왔습니까」를 물으면 답할 수 없었다.
// PC 에 그 모달을 세우면서 줄 표를 이 한 벌로 옮겼다 — 화면이 제 손으로 적던
// 조건들을 지웠다(**글자와 순서는 그대로다**).
// ★서버에 다시 묻지 않는다★ 이 모달은 손에 든 `TimelineItem` 의 칸만 그린다.

/** 상세 모달이 읽는 칸들. `TimelineItem` 의 부분집합이다(두 기기 다 이것을 만족한다). */
export interface TimelineDetailSource {
  subtitle?: string | null;
  symbol?: string | null;
  asset_class?: string | null;
  instance_id?: number | null;
  type?: string | null;
}

/** 상세 모달의 한 줄. */
export interface TimelineDetailRow {
  label: string;
  value: string;
}

/**
 * 상세 모달에 세울 줄들 — **이 앱이 여태 쓰던 글자·순서 그대로다**(새로 짓지 않았다).
 *
 * ★빈 칸은 줄을 만들지 않는다★ 화면이 `!!selectedItem.subtitle &&` 로 거르던 그대로다.
 * 「시간」과 「이벤트 타입」은 늘 선다.
 *
 * ★시각 글자는 화면이 정한다(`tsText`)★ 두 기기가 **일부러 다른 꼴**을 쓴다 — PC 는
 * `2026-09-25 09:05:07 KST`(그 패널 세 탭이 한 잣대), 이 모달은 서버 원문이다.
 * 여기서 한 꼴로 못 박으면 한쪽 화면의 다른 칸들과 어긋난다(조각 ⑵·⑵ⁱⁱ 와 같은 사정).
 *
 * ★자산군은 「이름」을 적는다(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡᵃᶜ)★ 종전에는 `item.asset_class` 를
 * 그대로 실어 「자산군」 줄에 `us_stock`·`kr_futures`·`spot` 이 섰다. 서버 원문을 읽을
 * 자리는 이미 따로 있다 — 모달 아래 「원본 데이터」 상자가 그것이다(고객지원이 보는 자리).
 * 이름은 기기별 자산군 한 벌(`./assetClassLabel.assetClassLabel`)이 정하고, 두 사본은
 * **같은 이름의 같은 함수**를 부른다 — 표 밖의 값은 원문을 그대로 돌려준다(§178).
 * 이름이 빈 회(공백만 온 회)는 종전과 같이 줄을 세우지 않는다.
 * ★빈 줄을 두지 않는다★ `check_qty_text_parity.py` 가 선언 줄부터 첫 빈 줄 앞까지만
 * 뽑아 두 사본을 견준다.
 */
export function timelineDetailRows(item: TimelineDetailSource, tsText: string): TimelineDetailRow[] {
  const rows: TimelineDetailRow[] = [{ label: '시간', value: tsText }];
  if (item.subtitle) rows.push({ label: '요약', value: item.subtitle });
  if (item.symbol) rows.push({ label: '종목', value: item.symbol });
  const assetName = assetClassLabel(item.asset_class);
  if (assetName) rows.push({ label: '자산군', value: assetName });
  if (item.instance_id != null) rows.push({ label: '인스턴스 ID', value: String(item.instance_id) });
  rows.push({ label: '이벤트 타입', value: String(item.type ?? '') });
  return rows;
}

/** 서버가 준 원본 JSON 묶음의 이름. */
export const TIMELINE_DETAIL_RAW_LABEL = '원본 데이터';
