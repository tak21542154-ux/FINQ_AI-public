/**
 * 홈 「오늘의 요약」 카드의 **오늘 체결 건수**가 재 본 범위를 말한다
 * (2026-09-05, 조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ).
 *
 * ★항목이 「★먼저 세라★ 그 카드가 체결을 **세는** 데 쓰는지 **금액을 더하는** 데
 *   쓰는지부터」 한 그대로 소스로 셌다. 추측 0건.★
 *
 *   답: **센다.** `components/DailySummaryCard.tsx` 는 받은 줄을 `filter(오늘).length`
 *   로 건수만 만들고 타일에 `건` 단위로 찍는다. 금액을 더하는 곳은 **0줄**이다.
 *   그러므로 **부분체결도 한 건**이 맞고(돈이 오간 사실 한 번이다) 항목이 대비하던
 *   「금액을 더한다면 부분체결 수량으로 더하는 것이 맞는지」 갈래는 **해당 없음**이다.
 *
 * ★그런데 같은 숫자에서 다른 결함을 찾았다 — 이 파일이 고치는 것은 그것이다★
 *
 *   `alpha-backend/app/api/routes/account.py:33` `EXECUTED_LIMIT = 50` 이고
 *   `/api/account/executed` 는 두 장부를 합친 뒤 `merge_executed_orders` 가
 *   **체결 시각 최신순 50건**으로 자른다(`[:limit]`). 라우트에 파라미터가 없어
 *   화면이 더 달라고 물을 수단도 없다(`executedList.ts` 가 같은 캡을 이미 셌다).
 *   그런데 카드는 그 50건 **안에서만** 오늘을 세고도 「오늘 체결 N건」이라고
 *   **단정**했다. 재 본 적 없는 범위까지 참인 것처럼 말한 것이다(§178).
 *
 * ★캡에 닿았을 때 오늘 건수가 **적게** 나올 수 있다는 근거(소스)★
 *
 *   잘릴 때 먼저 떨어지는 줄은 `account.py:_executed_sort_key` 가 **맨 뒤로 보내는
 *   「체결 시각을 모르는 줄」** 이다. 그런데 그 줄들이야말로 카드에서
 *   `executed_at ?? created_at` 로 **오늘로 세어지는 줄**이다 — 라우트가
 *   `created_at=filled_at or datetime.now()` 로 채우기 때문이다(`account.py:369`).
 *   즉 캡에 닿은 순간, 눈에 보이는 50줄 중 오늘이 몇 줄이든 상관없이
 *   **잘려 나간 쪽에 오늘 줄이 더 있을 수 있다.** 그래서 판정은 「받은 줄 수가
 *   캡과 같은가」 하나면 된다.
 *
 * ★값을 지어내지 않는다★ 손에 든 수를 **더 큰 수로 바꾸지 않는다.** 같은 수를 그대로
 *   찍고 그것이 **바닥**임을 단위(`건 이상`)와 한 줄로 밝힐 뿐이다.
 *
 * ★캡에 안 닿은 화면은 한 픽셀도 안 바뀐다★ 단위는 종전과 같은 `건` 이고 안내줄은
 *   `null` 이다. 조회 실패도 종전 글자 그대로 `—` 다(사유 문구는 이 조각이 아니다).
 *
 * ★2026-09-24 · 수를 모자라게 만드는 사유가 하나 더 있었다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ᵃ)★
 *
 *   `/api/account/executed` 는 DB 가 'running' 인데 런타임이 안 붙은 인스턴스를
 *   `continue` 로 건너뛰고, 그 계좌 수를 `X-Executed-Unreachable` 헤더에 싣는다
 *   (`account.py:632`). 체결 탭은 그 헤더를 읽는데(`executedCoverage`) **이 카드는
 *   안 읽었다** — 그래서 계좌 하나가 통째로 빠진 회에도 「오늘 체결 N건」이라고
 *   단정했다. 캡과 **같은 부류의 결함**이라(수가 조용히 줄어든다) 같은 자리에서
 *   같은 꼴로 말한다: 값은 그대로, 단위는 `건 이상`, 아래 한 줄에 사유.
 *
 *   ★판정을 새로 짓지 않는다★ 헤더를 읽는 규칙은 `executedCoverage` 한 벌뿐이고
 *   앞마디 문장도 거기서 가져온다 — 같은 사정을 두 말로 적으면 한쪽이 낡는다.
 *
 * 이 모듈은 **말하기만** 한다. 조회·주문 호출 경로는 한 줄도 건드리지 않는다.
 */

import { EXECUTED_SERVER_CAP, executedCapNote } from './executedList';
import { executedUnreachableClause, unreachableExecutedAccounts } from './executedCoverage';

/** 카드가 받은 조회 상태. 화면의 `Load` 와 같은 세 갈래다. */
export type ExecutedCountState = 'loading' | 'ready' | 'error';

export interface ExecutedCountInput {
  state?: ExecutedCountState | null;
  /** 서버에서 **받은 줄 수**(오늘로 거른 뒤가 아니다). 못 셌으면 `null`. */
  received?: number | null;
  /** 그중 오늘(KST)로 센 건수. */
  today?: number | null;
  /**
   * 그 회의 응답 헤더. 서버가 **못 물어본 계좌 수**(`X-Executed-Unreachable`)를 여기 싣는다.
   * 없거나 구버전 서버면 아무 말도 덧붙이지 않는다 — 판정은 `executedCoverage` 한 벌이 한다.
   */
  headers?: Headers | null;
}

export interface ExecutedCountView {
  /** 타일에 찍을 값. */
  value: string;
  /** 값 옆 단위. 값이 `—` 면 `null`(단위만 덩그러니 남지 않게). */
  unit: string | null;
  /** 카드 아래 한 줄. 밝힐 것이 없으면 `null`. */
  note: string | null;
}

/** 값을 못 그리는 갈래. 고치기 전 화면과 **글자까지 같다**. */
const UNKNOWN: ExecutedCountView = { value: '—', unit: null, note: null };

function whole(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/**
 * 「이 수는 바닥이다」를 말하는 뒷마디. 앞에 오는 **사유가 무엇이든** 이 한 줄이다 —
 * 캡이든 못 물어본 계좌든 고객이 읽을 뜻은 같기 때문이다(두 말로 적으면 한쪽이 낡는다).
 */
const COUNT_IS_FLOOR_TAIL = '그래서 오늘 체결은 이 수보다 많을 수 있습니다.';

/**
 * ★모자랄 수 있으면 모자랄 수 있다고 말한다★ 이 함수의 유일한 규칙이다.
 *
 * `received` 를 못 셌으면 캡은 아무 말도 덧붙이지 않는다 — 모르는 것을 '전부 세었다' 로도
 * '잘렸다' 로도 단정하지 않는다(`executedList.executedListView` 와 같은 규칙이다).
 * 헤더도 같다 — 없으면 「못 물어본 계좌가 0개다」로 읽지 않는다(`executedCoverage`).
 */
export function executedCountView(input: ExecutedCountInput): ExecutedCountView {
  if (input.state !== 'ready') return UNKNOWN;

  const today = whole(input.today);
  if (today === null) return UNKNOWN;

  const received = whole(input.received);
  // 캡 문장은 `executedList` 것을 **그대로** 쓴다(한 자도 새로 짓지 않는다).
  const cap = received !== null && received >= EXECUTED_SERVER_CAP ? executedCapNote(received) : null;
  // ★못 물어본 계좌도 «수를 모자라게 만드는» 같은 부류다★ 서버가 그 계좌의 체결을
  //   통째로 못 실은 회라, 오늘 건수는 그만큼 조용히 줄어 있다. 판정은 새로 짓지 않고
  //   체결 탭이 쓰는 한 벌(`unreachableExecutedAccounts`)을 그대로 부른다.
  const unreachable = unreachableExecutedAccounts(input.headers);

  // 사유가 하나도 없으면 고치기 전 화면과 **글자까지 같다**(캡에 안 닿고 헤더도 없는 회).
  const reasons: string[] = [];
  if (cap) reasons.push(cap);
  if (unreachable !== null) reasons.push(`${executedUnreachableClause(unreachable)}.`);
  if (reasons.length === 0) return { value: String(today), unit: '건', note: null };

  return {
    value: String(today),
    unit: '건 이상',
    note: `${reasons.join(' ')} ${COUNT_IS_FLOOR_TAIL}`,
  };
}
