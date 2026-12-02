/**
 * sharedPaperAccount — **여러 인스턴스가 한 계좌를 나눠 쓰는** 자리를 합계에서 한 번만 세는 한 벌.
 *
 * ★왜 있나(2026-09-19 · BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹` · 백엔드 소스로 셌다)★
 * 코인 모의투자 어댑터는 **사용자당 계좌가 하나**다:
 *   · `UnifiedRegistry` 의 `ac == "crypto" && is_mock` 갈래는 `_paper_crypto_broker(user_id)`
 *     로 떨어지고(`adapters/unified_registry.py`), 그 안에서
 *     `PaperCryptoBroker(user_id=…)` 가 `PaperAccountState(user_id, market='crypto')`
 *     **한 행**을 읽고 쓴다(`adapters/mock_broker.py` — 「회원이 직접 쓰는 모의투자
 *     화면과 같은 계좌」).
 *   · 주식 모의는 다르다 — `_mock_cache_key(user_id, broker_type, account_no, instance_id)`
 *     에 인스턴스 번호가 들어가 인스턴스마다 계좌가 갈린다(2026-09-07 주석).
 *
 * 그래서 코인 모의 인스턴스를 **둘 이상** 만든 고객은, 두 줄이 **같은 계좌의 같은
 * 평가금액**을 들고 오고 통합 대시보드 「총 평가금액」이 그 돈을 두 번(셋이면 세 번)
 * 더했다 — 연습 계좌 1,000만원이 2,000만원으로 서 있었다(§178: 있지도 않은 돈).
 *
 * ★줄을 지우지 않는다★ 이 판정이 하는 일은 **합계에서 한 번만 세는 것** 하나다.
 * 아래 인스턴스 표는 종전대로 두 줄 다 그 계좌의 평가금액을 적는다 — 그 값은
 * 그 인스턴스에서 실제로 맞고, 줄을 없애면 고객이 만든 인스턴스가 사라져 보인다.
 * 대신 합계 옆에 **몇 개를 왜 뺐는지** 한 줄을 세운다(`sharedPaperAccountTotalNote`).
 *
 * ★PC 와 **한 벌**이다★ `alpha-desktop/src/lib/sharedPaperAccount.ts` 와 글자 그대로 같다.
 * 두 파일이 갈라지면 같은 계정에서 PC 합계와 폰 합계가 서로 다른 수를 적는다 —
 * 한쪽만 고치지 마라.
 *
 * ★«실계좌» 는 한 글자도 건드리지 않는다★ 실계좌는 계좌번호·키가 인스턴스마다
 * 달라 같은 돈인지 알 길이 없다. 여기서 뭉치는 것은 **서버가 사용자당 한 행으로
 * 쥔다는 것을 확인한** 코인 모의 계좌뿐이다.
 */

/** 이 판정에 필요한 칸만. */
export interface SharedPaperAccountRowLike {
  isMock?: boolean | null
  assetClass?: string | null
}

/**
 * 이 줄이 «남과 나눠 쓰는 계좌» 면 그 계좌를 가리키는 키, 아니면 `null`.
 *
 * 지금 키가 서는 자리는 하나다 — 코인 모의 계좌(`is_mock && asset_class === 'crypto'`).
 * 여기에 자산군을 더하려면 **백엔드가 그 자산군의 모의 계좌를 사용자당 한 행으로
 * 쥐는지**를 먼저 세야 한다(주식 모의는 인스턴스마다 갈리므로 여기 오면 안 된다).
 * 앱은 로그인한 한 사람의 목록만 그리므로 사용자 구분은 키에 넣지 않는다.
 */
export function sharedPaperAccountKey(row: SharedPaperAccountRowLike): string | null {
  if (row.isMock !== true) return null
  if ((row.assetClass ?? '') !== 'crypto') return null
  return 'paper:crypto'
}

/**
 * 합계에 **넣을 줄**을 가리는 마스크(입력과 같은 길이·같은 순서).
 *
 * 키가 없는 줄은 전부 `true` 다 — 뭉치는 것은 같은 계좌를 가리키는 줄뿐이다.
 * 같은 키가 여럿이면 **잰 줄 하나**를 남긴다(`isMeasured`). 다 못 잰 회에는 첫 줄을
 * 남긴다 — 그래야 「아직 받지 못했습니다」를 세는 쪽이 그 계좌를 통째로 잃지 않는다.
 *
 * ★«잰 줄» 을 고르는 이유★ 같은 계좌라도 도는 인스턴스만 스냅샷을 받는다
 * (백엔드 동기화 루프는 `running`·`paused` 만 돈다). 앞줄을 무조건 남기면 멎은 줄의
 * 0 이 남고 잰 값이 버려져, 합계가 **줄어든** 것처럼 보인다.
 */
export function sharedPaperAccountKeep<T>(
  rows: T[],
  keyOf: (row: T) => string | null,
  isMeasured: (row: T) => boolean,
): boolean[] {
  const chosen = new Map<string, number>()
  rows.forEach((row, i) => {
    const key = keyOf(row)
    if (key === null) return
    const prev = chosen.get(key)
    if (prev === undefined) {
      chosen.set(key, i)
      return
    }
    // 이미 «잰 줄» 을 골랐으면 바꾸지 않는다 — 고르는 순서가 목록 순서에만 달리게 둔다.
    if (isMeasured(rows[prev])) return
    if (isMeasured(row)) chosen.set(key, i)
  })
  return rows.map((row, i) => {
    const key = keyOf(row)
    return key === null || chosen.get(key) === i
  })
}

/** 합계에서 뺀 줄 수. */
export function sharedPaperAccountDropped(keep: boolean[]): number {
  return keep.filter((k) => !k).length
}

/**
 * 합계 옆에 세우는 한 줄 — **왜 인스턴스 수보다 적게 셌는가**. 뺀 줄이 없으면 `null`.
 *
 * ★말하지 않으면 «숫자가 모자란» 것으로 읽힌다★ 타일은 「N개 포트폴리오」라고 적는데
 * 그 N 이 화면의 인스턴스 수와 다르면, 사유가 없는 한 고객은 집계가 빠진 줄로 읽는다.
 */
export function sharedPaperAccountTotalNote(droppedCount: number): string | null {
  if (droppedCount <= 0) return null
  return (
    `코인 모의투자는 계좌가 하나뿐이라 인스턴스 ${droppedCount}개를 합계에서 뺐습니다 ` +
    '— 같은 계좌의 돈을 여러 번 더하지 않습니다.'
  )
}
