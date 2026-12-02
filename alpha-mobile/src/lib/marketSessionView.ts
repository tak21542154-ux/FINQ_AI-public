/**
 * marketSessionView — 시세 화면이 **「장이 끝났다」를 말하게** 하는 한 벌 (순수)
 *
 * ★고객이 겪던 일(2026-09-16 19:45 KST 실측 · 에뮬레이터)★ 장 마감 뒤 시세 탭을
 * 열면 머리에는 초록 점과 함께 「● 실시세 · 10:45:26 갱신」 이 떠 있고, 호가 자리는
 * 「실시간 호가 데이터 없음 / 거래소 호가가 비어 있습니다」 + [재시도] 였다.
 * **장이 끝나서 호가가 없는 것**인데 화면은 그 말을 한 번도 하지 않는다. 고객은
 * 앱이 고장 난 줄 알고 [재시도]를 반복해서 누른다 — 풀리지 않을 것을 누른다.
 *
 * `src/lib/authExpired.ts` 가 적어 둔 것과 같은 자리다: 「당기면 풀리는 것」과
 * 「영영(적어도 지금은) 안 풀리는 것」에 같은 안내를 하면 고객은 안 풀릴 것을
 * 몇 번이고 당긴다.
 *
 * ★진실원본은 백엔드다★ 요일·시각으로 다시 계산하지 않는다. PC 가 그렇게 했다가
 * **평일 공휴일에 「장중」이라고 적었다**(`GET /api/market/session` 주석 참조).
 * 여기서는 백엔드가 준 `market_session` 을 그대로 읽기만 하고, 못 받으면
 * **아무 말도 하지 않는다**(종전 화면 그대로).
 *
 * ★§178 — 원인을 단정하지 않는다★ 호가가 빈 이유가 「장 마감」이라고 못 박지
 * 않는다. 국내주식은 장중에도 호가 소스가 안 붙어 있을 수 있다(`orderbookFailNote`
 * 의 「호가 소스 미연결」). 그래서 백엔드가 준 사유가 있으면 **그 말을 먼저 그대로
 * 전하고**, 장 상태는 사실 한 줄로 덧붙인다. 대신 [재시도]는 감춘다 — 장이 닫혀
 * 있는 동안에는 어느 사유든 눌러서 풀리지 않는다.
 */
import { openCountdown } from './marketCountdown';

/** 백엔드 `market_session` 중 이 파일이 읽는 것만. (`api/client.MyPaperMarketSession`) */
export interface SessionLike {
  is_open: boolean;
  /** 그대로 띄우는 문구. 예 '정규장' / '장 마감 (다음 개장 09/17 09:00)' */
  label: string;
  /** 다음 개장 시각(ISO). 24시간 자산군은 null. */
  next_open: string | null;
  /**
   * 달력이 담지 못하는 것 — 서버가 스스로 붙인 단서(`services/market_hours._caveat`).
   * 달력이 **없는 해**에는 「공휴일 휴장은 반영하지 못합니다 — 휴장일에는 주문이
   * 대기 상태로 남습니다.」, 있는 해에는 「…이후 새로 지정되는 임시공휴일은
   * 반영되지 않을 수 있습니다.」 다. 구버전 백엔드는 안 보낸다 → `undefined`.
   */
  caveat?: string | null;
}

/**
 * 그 단서를 **그대로** 꺼낸다. 할 말이 없으면 `null`.
 *
 * ★문구를 여기서 짓지 않는다(§178)★ 달력이 어디까지 덮는지는 표를 가진 서버만
 * 안다(`market_holidays.covers`). 화면은 옮겨 적기만 한다 — 폰이 따로 지으면
 * 해가 바뀔 때 PC(`lib/marketSessionBadge` 의 `joined(…, server.caveat)`)와
 * 두 말이 된다.
 *
 * ★왜 필요했나(2026-09-23 · 소스로 셌다 · 추측 0건)★ 같은 칸을 **PC 는 읽고**
 * (상태바 배지 툴팁 · 주문/파생 주문/포트폴리오 패널의 「장 마감」 안내 ·
 * 모의투자 `MarketSessionNotice`), 이 앱도 **모의투자 화면에서는 읽는데**
 * (`src/ui/MarketSessionNotice.tsx` 의 닫힘 갈래), 실거래 쪽 한 벌인 이 파일의
 * `SessionLike` 에는 그 칸이 **아예 없었다.** 그래서 시세 탭·주문 화면은 단서를
 * 버리고 장 상태만 단정해 적었다.
 */
export function sessionCaveatNote(
  session: SessionLike | null | undefined,
): string | null {
  const raw = session?.caveat;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

/**
 * 폰 자산군 → `GET /api/market/session?market=` 가 받는 키.
 *
 * ★24시간 자산군은 `null` 이다★ 코인 셋(`crypto`·`spot`·`futures`)은 백엔드가
 * 항상 열린 것으로 답하므로 물어볼 필요가 없다. 모르는 값도 `null` —
 * 조용히 `kr_stock` 으로 바꾸면 코인 화면이 주식 휴장을 받아 「장 마감」이라
 * 적게 된다(백엔드 라우터도 같은 이유로 400 을 낸다).
 */
export function sessionMarketFor(assetClass: string | null | undefined): string | null {
  switch ((assetClass ?? '').trim()) {
    case 'stock': return 'kr_stock';
    case 'us_stock': return 'us_stock';
    default: return null;
  }
}

/** 남은 시간을 아는 만큼만 덧붙인다(모르면 라벨만). */
function withCountdown(session: SessionLike, now: Date): string {
  const cd = openCountdown(session.next_open, now);
  return cd?.kind === 'countdown' ? `${session.label} · ${cd.text}` : session.label;
}

/**
 * 머리의 현재가 배지 — 장이 닫혀 있으면 초록 「실시세」를 달지 않는다.
 *
 * ★「종가」라고 단정하지 않는 이유(§178)★ 백엔드 판정은 **정규장만** 본다
 * (`services/market_hours` 머리말 — 시간외단일가·장전 동시호가는 다루지 않는다).
 * 15:40 이후 시간외 체결가가 흐르는 중에 「종가」라고 적으면 그것도 거짓이다.
 * 그래서 **언제 기준 값인지**만 말한다 — 초록 점이 사라지고 시각이 남는다.
 *
 * @param timeText 이미 포맷된 갱신 시각. 예 '10:45:26'
 * @returns 장이 열려 있거나 세션을 모르면 `null`(종전 배지를 그대로 쓴다)
 */
export function closedPriceBadgeLabel(
  session: SessionLike | null | undefined,
  timeText: string,
): string | null {
  if (!session || session.is_open) return null;
  return `장 마감 · ${timeText} 기준`;
}

/**
 * 머리에 한 칸 더 — 언제 다시 열리는지. 장중에는 아무것도 그리지 않는다
 * (열려 있다는 말은 화면의 값들이 이미 하고 있다).
 */
export function closedSessionBadgeLabel(
  session: SessionLike | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!session || session.is_open) return null;
  return withCountdown(session, now);
}

export interface ClosedOrderbookNotice {
  title: string;
  hint: string;
}

/**
 * 호가가 비었는데 장이 닫혀 있을 때의 빈상태.
 *
 * @param reasonHint 종전 화면이 쓰던 둘째 줄(`orderbookEmptyHint` 의 결과).
 *                   백엔드가 준 사유가 담겨 있을 수 있어 **버리지 않는다.**
 * @returns 장이 열려 있거나 세션을 모르면 `null`(종전 빈상태 그대로)
 */
export function closedOrderbookNotice(
  session: SessionLike | null | undefined,
  reasonHint: string,
  now: Date = new Date(),
): ClosedOrderbookNotice | null {
  if (!session || session.is_open) return null;
  const head = reasonHint.trim();
  return {
    title: '장 마감 — 호가 없음',
    // 사유(있으면) → 장 상태 → 다음 개장. 「개장하면 들어온다」고 약속하지 않는다.
    hint: `${head ? `${head} ` : ''}${withCountdown(session, now)}.`,
  };
}
