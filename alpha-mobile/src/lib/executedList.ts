/**
 * 폰 모의투자 '최근 체결' 표가 **몇 건을 감추고 있는지**를 정한다(조각 ㋧′).
 *
 * ★고치기 전에 있던 것★ `app/mock-trading.tsx`
 *  · `:371` — 헤더가 **손에 든 진짜 건수**를 찍는다: `최근 체결 ({executed.length})`.
 *  · `:375` — 그런데 렌더는 `executed.slice(0, 20)` **고정**이다.
 * 즉 37건을 받은 고객의 화면은 「최근 체결 (37)」 밑에 **20줄만** 있고, 잘렸다는 말도
 * [더 보기] 도 0글자였다. 남은 17건은 폰에서 볼 방법이 아예 없다. 체결은 돈이 오간
 * 사실이라 '없는 것처럼 보이는 것' 이 특히 나쁘다(§178).
 * 조각 ㋼(폰 SNIPER)·㋢(PC 예약매매 종료 내역)·㈞(입출금)와 **같은 병**이다.
 *
 * ★갈래가 ㋼ 와 다르다 — 서버를 다시 부를 것이 없다★
 * 라우트 `GET /api/account/executed` 는 **파라미터를 하나도 받지 않고**
 * `items[:50]` 으로 잘라 준다(`alpha-backend/app/api/routes/account.py:218·262`,
 * DB 쪽도 `.limit(50)` — `:229`). 화면이 더 달라고 물을 수단이 없으므로 배열은
 * **이미 통째로 손에 있다.** 그래서 ㋼ 의 'limit 키워 재조회' 가 아니라
 * ㋢(`closedScheduledList`) 쪽 갈래 — **로컬 확장**이다.
 *
 * ★그래서 '전체' 라고 단정하지 않는다★ 손에 든 50건이 계좌의 전부인지 아닌지를
 * 화면은 알 수 없다. 문구는 언제나 **「받은 N건 중…」** 이고, 받은 수가 서버 하드캡과
 * 같으면 그 사실(더 오래된 체결은 여기 없을 수 있다)을 따로 말한다.
 *
 * ★한 번에 50줄을 그리지 않는다★ 폰의 `ScrollView` 는 가상화가 없어 만든 줄을 전부
 * 들고 있는다. [더 보기] 는 끝까지 뛰지 않고 **직전의 두 배**로만 늘린다(20 → 40 → …).
 *
 * 이 모듈은 **세기만** 한다. 주문·조회·리셋 호출 경로는 한 줄도 건드리지 않는다.
 */

/** 처음에 그리는 줄 수. 고치기 전 화면이 쓰던 값 그대로다(`slice(0, 20)`). */
export const EXECUTED_SHOWN_INITIAL = 20;

/**
 * 서버가 한 번에 주는 최대 건수(`account.py:262` `return items[:50]`).
 * 라우트에 파라미터가 없어 화면이 이 위로 올릴 방법이 없다.
 */
export const EXECUTED_SERVER_CAP = 50;

export interface ExecutedListInput {
  /** 서버에서 받아 손에 든 건수 = 헤더가 찍는 수. */
  received?: number | null;
  /** 지금 화면이 그리는 줄 수. */
  shown?: number | null;
}

export interface ExecutedListView {
  /** 실제로 자를 개수. 화면은 `executed.slice(0, take)` 만 그리면 된다. */
  take: number;
  /**
   * 감춘 것이 있으면 그 사실을 말하는 한 줄. 없으면 `null`.
   * 감춘 것이 없어도 **서버 하드캡에 닿았으면** 그 사실은 말한다.
   */
  note: string | null;
  /** [더 보기] 문구. 더 늘릴 것이 없으면 `null`(없는 버튼을 내밀지 않는다). */
  moreLabel: string | null;
  /** [더 보기] 를 눌렀을 때의 다음 줄 수. 없으면 `null`. */
  nextShown: number | null;
}

function count(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/**
 * 받은 수가 서버 하드캡과 같을 때 붙이는 한 줄. 값을 지어내지 않고 한계만 말한다.
 *
 * ★export 다(2026-09-05, 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ)★ 홈 「오늘의 요약」 카드의 체결 **건수**도
 * 같은 캡에 걸린다(`src/lib/executedCountScope.ts`). 같은 한계를 두 곳이 다른 말로
 * 설명하면 고객이 규칙을 못 읽으므로 **문장을 한 벌로** 쓴다. 글자는 한 자도 안 바뀐다.
 */
export function executedCapNote(received: number): string | null {
  if (received < EXECUTED_SERVER_CAP) return null;
  return `서버가 한 번에 주는 최대 ${EXECUTED_SERVER_CAP.toLocaleString()}건까지 받았습니다 — 이보다 오래된 체결은 여기에 없을 수 있습니다.`;
}

/**
 * ★잘렸으면 잘렸다고 말한다★ 이 함수의 유일한 규칙이다.
 *
 * `received` 를 못 셌으면(조회 실패 등) 아무 말도 덧붙이지 않는다 —
 * **모르는 것을 '전부 보여줬다' 로도 '잘렸다' 로도 단정하지 않는다.**
 */
export function executedListView(input: ExecutedListInput): ExecutedListView {
  const received = count(input.received);
  const shown = count(input.shown) ?? EXECUTED_SHOWN_INITIAL;

  if (received === null) {
    return { take: shown, note: null, moreLabel: null, nextShown: null };
  }

  const take = Math.min(shown, received);
  const hidden = received - take;

  if (hidden <= 0) {
    return { take, note: executedCapNote(received), moreLabel: null, nextShown: null };
  }

  // 직전의 두 배까지만. 받은 건수를 넘지 않는다.
  const nextShown = Math.min(received, Math.max(take * 2, EXECUTED_SHOWN_INITIAL));
  const gain = nextShown - take;
  const truncNote = `받은 ${received.toLocaleString()}건 중 최근 ${take.toLocaleString()}건입니다.`;
  const cap = executedCapNote(received);
  const note = cap ? `${truncNote} ${cap}` : truncNote;

  if (gain <= 0) {
    return { take, note, moreLabel: null, nextShown: null };
  }
  return { take, note, moreLabel: `${gain.toLocaleString()}건 더 보기`, nextShown };
}
