/**
 * 통합 대시보드 '입출금 내역' 패널의 '값이 없다' 갈래.
 *
 * 왜 필요한가(2026-08-28 실측, `TransferHistoryPanel.tsx` 수정 전 소스 `:115`):
 * 본문은 `transfers.length === 0` 하나만 보고 **「최근 30일 입출금 내역이 없습니다」**
 * 를 찍었다. 그런데 그 한 문장으로 접힌 상황이 실제로 넷이었다 —
 *   ① 거래소 인스턴스가 아예 없다(아무것도 조회한 적이 없다)
 *   ② 인스턴스는 있는데 전부 입출금 조회 미지원(빗썸 구API·KIS·키움·현물/선물 ccxt)
 *   ③ 조회 가능한 계좌가 있었는데 거래소 API 호출이 전부 실패했다
 *   ④ 조회에 성공했고 정말로 30일간 입출금이 0건이다
 * **④ 만이 고객 계좌에 대한 사실이다.** ①②③ 에서 그 문장을 내면 없는 사실을
 * 확인한 것처럼 말하는 것이다(§178). 특히 ③ 은 실제로 있었던 입금·출금을
 * '없다' 고 단정해 고객이 입금 사고를 놓치게 만든다.
 *
 * ★서버는 이미 갈라서 보내고 있었다★ `/api/transfers` 는 인스턴스마다
 * `supported`(미지원 사유 `reason`)·`error` 를 실어 준다
 * (`alpha-backend/app/api/routes/transfers.py:136~155`). 화면이 그것을
 * **본문 직전에 버리고** 하단 각주로만 흘려보냈다 — 큰 글씨는 단정하고
 * 작은 글씨는 실패를 말하는, 한 화면 두 말이었다.
 *
 * 이 함수는 그 셋을 갈라 주기만 한다. 판정에 새 플래그를 만들지 않고
 * 서버가 주는 `supported`/`error` 만 읽는다.
 *
 * ★① 갈래가 가리키던 자리가 거짓이었다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` ⑴ⓑ · 소스로 셌다)★
 *  그 한 줄은 「… **우측 상단**에서 계좌를 추가하면 여기에 표시됩니다.」 였는데,
 *  이 패널의 우측 상단은 **제 헤더 오른쪽**이고 거기 서는 것은 [7일][30일][90일]·
 *  [↻ 새로고침] 넷뿐이다(`TransferHistoryPanel.tsx:126~161` — `justify-between` 의
 *  오른쪽 칸). 계좌를 만드는 버튼은 **한 칸도 없다.** 화면 전체의 우측 상단도 아니다 —
 *  이 패널은 통합 대시보드(`UnifiedDashboard.tsx:2452`)의 **다섯째 구역**이고 그 화면
 *  꼭대기 오른쪽에 있는 것은 메인 탭줄의 `ToolTabsBar`(📷·💬·도구탭)다.
 *  그래서 자리 이름을 손으로 적지 않고 **`INSTANCE_ADD_WHERE` 한 벌**을 부른다
 *  (2026-09-25 `8b54e0344` 가 같은 부류를 세 자리에서 고치며 세운 것).
 */
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'

/** 판정에 필요한 것만 — 화면 타입(`TransferInstanceStatus`)의 부분집합이다. */
export type TransferInstanceLike = {
  supported: boolean
  error: string | null
  /**
   * 서버가 준 **자르기 전** 건수. 미지원·실패 인스턴스는 0 이다.
   * 빈 상태 판정(`transferEmptyView`)은 이 값을 안 쓰므로 선택이다 —
   * 없으면 `transferTruncationView` 가 셀 근거가 없다고 보고 아무 말도 하지 않는다.
   */
  count?: number
}

export type TransferEmpty =
  /** ① 인스턴스가 하나도 없다 — 조회 자체를 한 적이 없다 */
  | { kind: 'no_accounts'; note: string; hint: string }
  /** ② 인스턴스는 있으나 전부 입출금 조회 미지원 */
  | { kind: 'unsupported_only'; note: string; hint: string }
  /** ③ 조회 가능한 계좌가 있었는데 전부 실패했다 */
  | { kind: 'unreachable'; note: string; hint: string }
  /** ④ 일부는 읽었고 일부는 못 읽었다 — 읽은 범위 안에서만 0건이다 */
  | { kind: 'partial'; note: string; hint: string }
  /** ⑤ 전부 읽었고 정말로 0건이다 — 이때만 계좌 사실을 단정한다 */
  | { kind: 'empty'; note: string; hint: string }

/**
 * `transfers` 가 0건일 때만 부른다(1건이라도 있으면 표를 그린다).
 *
 * @param instances 서버가 준 인스턴스별 상태. 응답의 `instances` 를 그대로 넘긴다.
 * @param days 조회 기간(일) — 문구에 그대로 쓴다. 화면이 보낸 값과 어긋나면 안 된다.
 */
export function transferEmptyView(
  instances: readonly TransferInstanceLike[],
  days = 30,
): TransferEmpty {
  if (instances.length === 0) {
    return {
      kind: 'no_accounts',
      note: '입출금 내역을 조회할 계좌가 없습니다.',
      hint: `거래소 계좌를 아직 추가하지 않았습니다 — ${INSTANCE_ADD_WHERE} 에서 계좌를 추가하면 여기에 표시됩니다.`,
    }
  }

  const queryable = instances.filter((s) => s.supported)
  if (queryable.length === 0) {
    return {
      kind: 'unsupported_only',
      note: '입출금 내역을 조회할 수 있는 계좌가 없습니다.',
      // 하단 각주가 인스턴스별 사유를 이미 그린다 — 같은 말을 여기서 다시 쓰지 않고 가리킨다.
      hint: `연결된 계좌 ${instances.length}개가 모두 입출금 내역 조회를 지원하지 않습니다 — 아래 사유를 확인해주세요.`,
    }
  }

  const failed = queryable.filter((s) => !!s.error)
  if (failed.length === queryable.length) {
    return {
      kind: 'unreachable',
      note: '입출금 내역을 불러오지 못했습니다.',
      hint: `조회 가능한 계좌 ${queryable.length}개가 모두 조회에 실패했습니다 — 아래 사유를 확인한 뒤 새로고침해주세요.`,
    }
  }
  if (failed.length > 0) {
    return {
      kind: 'partial',
      note: `조회에 성공한 계좌에는 최근 ${days}일 입출금 내역이 없습니다.`,
      hint: `계좌 ${failed.length}개는 조회하지 못했습니다 — 그 계좌의 내역은 여기에 없습니다. 아래 사유를 확인해주세요.`,
    }
  }

  return {
    kind: 'empty',
    // ★이 문장은 수정 전과 한 글자도 다르지 않다★ 정말로 0건인 고객의 화면은 안 바뀐다.
    note: `최근 ${days}일 입출금 내역이 없습니다.`,
    hint: '',
  }
}

/**
 * `transfers` 가 1건 이상일 때 부른다 — 표가 서버에서 잘렸는지 판정한다.
 *
 * 왜 필요한가(2026-08-28 실측, `alpha-backend/app/api/routes/transfers.py`):
 * 라우트는 인스턴스별 내역을 합쳐 **최신순으로 정렬한 뒤** `transfers[:limit]` 로
 * 자른다(`:158`, 기본 `limit=100`). 화면(`TransferHistoryPanel`)은 `limit` 을 보내지
 * 않으므로 늘 100건이다. 그런데 잘렸다는 말을 아무도 하지 않았다 — 고객은 표 끝까지
 * 내려 보고 "30일 안에 이게 전부" 로 읽는다. 잘린 쪽은 **가장 오래된 건**이라
 * 30일 전 입금·출금이 조용히 사라진다(§178 — 재 본 적 없는 것을 확인한 것처럼
 * 말하는 것과 같은 병이다).
 *
 * ★추측이 아니라 정확히 셀 수 있다★ 서버는 인스턴스마다 **자르기 전** 건수를
 * `count` 로 함께 준다(`_instance_status(inst, supported=True, count=len(rows))`).
 * 조회에 성공한 인스턴스의 `count` 합이 표에 그려진 건수보다 크면 그 차이가
 * 정확히 잘려 나간 건수다.
 *
 * ★없는 것을 지어내지 않는다★ 실패·미지원 인스턴스의 `count` 는 0 이라 합에
 * 섞이지 않는다(그쪽은 애초에 읽은 적이 없다 — 하단 각주가 따로 말한다).
 * 합이 표 건수 이하이면 `null` 을 돌려준다 — 잘리지 않았거나, 셀 근거가 없다.
 */
export type TransferTruncation = {
  /** 서버가 조회에 성공해 가지고 있던 전체 건수(자르기 전) */
  fetched: number
  /** 화면에 그려진 건수 */
  shown: number
  /** 표에 없는 건수 = fetched - shown (전부 shown 보다 오래된 건이다) */
  hidden: number
  note: string
}

export function transferTruncationView(
  instances: readonly TransferInstanceLike[],
  shown: number,
): TransferTruncation | null {
  if (shown <= 0) return null
  // 읽은 적이 있는 인스턴스만 센다 — 미지원·실패는 count 가 0 이고 사실도 아니다.
  const fetched = instances
    .filter((s) => s.supported && !s.error)
    .reduce((sum, s) => sum + (Number.isFinite(s.count) ? Math.max(0, s.count as number) : 0), 0)
  const hidden = fetched - shown
  if (hidden <= 0) return null
  return {
    fetched,
    shown,
    hidden,
    note: `조회된 ${fetched.toLocaleString()}건 중 최신 ${shown.toLocaleString()}건만 표시합니다 — 더 오래된 ${hidden.toLocaleString()}건은 이 표에 없습니다.`,
  }
}

/**
 * 표가 잘렸을 때 **고객이 그 나머지를 볼 방법**을 준다(조각 ㋟′).
 *
 * 왜 필요한가(2026-08-28 실측):
 * 바로 위 `transferTruncationView` 가 「조회된 143건 중 최신 100건만 표시합니다」
 * 라고 말하게 했지만, **말만 하고 볼 방법이 없었다.** 라우트는 `limit` 을
 * 1~500 으로 받는데(`alpha-backend/app/api/routes/transfers.py:110`
 * `limit: int = Query(100, ge=1, le=500)`) 화면이 그 파라미터를 아예 보내지
 * 않아 서버 기본값 100 에 늘 걸렸다.
 *
 * ★기간(`days`)과 묶지 않는다★ `limit` 은 서버가 **이미 조회해 손에 들고 있는**
 * 결과를 더 보내는 것이라 거래소를 다시 부르지 않는다. `days` 를 늘리는 것은
 * 거래소 호출이 다시 나가는 별개의 일이다(조각 ㋠).
 *
 * ★얼마를 더 달라고 할지 추측하지 않는다★ 서버가 준 자르기 전 건수(`fetched`)를
 * 그대로 쓴다 — 정확히 필요한 만큼만 요청한다. 다만 라우트 상한이 500 이라
 * 그 위는 못 넘는다.
 *
 * ★500 에서 멈추면 멈췄다고 말한다(§178)★ 상한까지 불러오고도 남은 건이 있으면
 * [더 보기] 를 지우고 **왜 더는 못 보는지**를 적는다. 버튼을 남겨 두면 눌러도
 * 아무 일이 없어 고객이 '다 봤다' 로 읽는다.
 */

/** 라우트 기본값 — 화면이 `limit` 을 안 보낼 때 서버가 쓰는 값(`transfers.py:110`). */
export const TRANSFER_LIMIT_DEFAULT = 100
/** 라우트 상한 — `Query(100, ge=1, le=500)`. 이보다 크게 보내면 422 다. */
export const TRANSFER_LIMIT_MAX = 500

export type TransferMore =
  /** 더 받을 수 있다 — `nextLimit` 으로 다시 조회하면 `gain` 건이 더 온다 */
  | { kind: 'more'; nextLimit: number; gain: number; label: string }
  /** 서버 상한까지 받았는데도 남았다 — 버튼 대신 사유를 낸다 */
  | { kind: 'at_server_max'; hidden: number; note: string }

/**
 * @param limit  이번 조회에 화면이 보낸 `limit`(안 보냈으면 `TRANSFER_LIMIT_DEFAULT`)
 * @param fetched `transferTruncationView` 가 센 자르기 전 건수
 * @param shown  표에 그려진 건수
 * @returns 더 볼 것이 없으면 `null` — 이때 화면은 버튼도 사유도 그리지 않는다.
 */
export function transferMoreView(
  limit: number,
  fetched: number,
  shown: number,
): TransferMore | null {
  const hidden = fetched - shown
  if (!Number.isFinite(hidden) || hidden <= 0) return null

  if (limit >= TRANSFER_LIMIT_MAX) {
    return {
      kind: 'at_server_max',
      hidden,
      note: `서버가 한 번에 보낼 수 있는 최대 ${TRANSFER_LIMIT_MAX.toLocaleString()}건까지 불러왔습니다 — 남은 ${hidden.toLocaleString()}건은 여기서 더 볼 수 없습니다.`,
    }
  }

  // 필요한 만큼만, 상한을 넘지 않게. shown 보다 커야 실제로 더 오는 것이다.
  const nextLimit = Math.min(TRANSFER_LIMIT_MAX, fetched)
  const gain = nextLimit - shown
  if (gain <= 0) return null
  return {
    kind: 'more',
    nextLimit,
    gain,
    label: `${gain.toLocaleString()}건 더 보기`,
  }
}

/**
 * 조회 기간(`days`) — 고객이 고를 수 있게 한다(조각 ㋠).
 *
 * 왜 필요한가(2026-08-28 실측):
 * 라우트는 `days` 를 **1~90** 으로 받는다
 * (`alpha-backend/app/api/routes/transfers.py:108`
 * `days: int = Query(30, ge=1, le=90, description="조회 기간(일) — 코인원 제약상 최대 90일")`).
 * 그런데 화면(`TransferHistoryPanel`)은 `const DAYS = 30` 을 박아 두고 그 값만 보냈다 —
 * 코인원이 실제로 내주는 90일치 중 **60일분을 고객이 볼 방법이 아예 없었다.**
 * 30일 넘은 입금·출금(대부분의 초기 입금이 여기 있다)은 화면에 존재하지 않았고,
 * 표는 그것을 「최근 30일 …」 이라고만 말해 고객이 기간을 넓힐 수 있다는 사실조차
 * 알 수 없었다.
 *
 * ★`limit`(조각 ㋟′)과는 다른 일이다★ `limit` 은 서버가 **이미 손에 들고 있는**
 * 결과를 더 보내는 것이고, `days` 는 거래소 API 를 **다시 부르는** 것이다.
 * 그래서 기간을 바꾸면 `limit` 은 기본값으로 돌아간다(새 조회다).
 *
 * ★90일이 상한이면 상한이라고 말한다(§178)★ 90일을 고르고도 표를 '전체 내역' 으로
 * 읽으면 그 이전 입출금을 '없었던 것' 으로 단정하게 된다. 상한에서는 사유를 낸다.
 */

/** 라우트 기본값 — 화면이 `days` 를 안 보낼 때 서버가 쓰는 값(`transfers.py:108`). */
export const TRANSFER_DAYS_DEFAULT = 30
/** 라우트 하한 — `ge=1`. */
export const TRANSFER_DAYS_MIN = 1
/** 라우트 상한 — `le=90`(코인원 제약). 이보다 크게 보내면 422 다. */
export const TRANSFER_DAYS_MAX = 90

/**
 * 화면이 내놓는 선택지. ★라우트 범위 밖의 값을 넣지 마라★ — 422 가 나면
 * 고객에게는 그냥 '조회 실패' 로 보인다(테스트가 범위를 못 박는다).
 */
export const TRANSFER_DAYS_CHOICES: readonly number[] = [30, 60, 90]

/** 라우트가 받는 범위로 자른다 — 화면이 422 를 만들 수 없게 한다. */
export function clampTransferDays(days: number): number {
  if (!Number.isFinite(days)) return TRANSFER_DAYS_DEFAULT
  return Math.min(TRANSFER_DAYS_MAX, Math.max(TRANSFER_DAYS_MIN, Math.trunc(days)))
}

/**
 * 상한 기간에서만 사유를 낸다 — 그 아래에서는 `null`(고객이 더 넓힐 수 있으므로
 * 할 말이 없다. 굳이 적으면 화면만 시끄러워진다).
 */
export function transferPeriodNote(days: number): string | null {
  if (clampTransferDays(days) < TRANSFER_DAYS_MAX) return null
  return `거래소가 내주는 최대 기간인 ${TRANSFER_DAYS_MAX}일까지 조회했습니다 — 그 이전 입출금은 여기서 볼 수 없습니다(거래소 사이트에서 확인해주세요).`
}
