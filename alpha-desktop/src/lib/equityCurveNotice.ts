/**
 * equityCurveNotice — 모의투자 자산곡선이 "밝혀야 하는 한계" 를 문구로 낸다.
 *
 * ★왜 있나(§178)★ 백엔드(`app/engine/paper_account.py`)는 성과 응답에
 * `mdd_sampled`·`notice_mdd`·`equity_truncated` 를 실어 준다. 그 코드의 주석은
 * "실전보다 좋아 보이는 방향이라 반드시 밝힌다" 라고 적어 두었고, 모바일
 * `app/paper-performance.tsx` 와 데스크톱 `PaperTradingPanel` 은 실제로 밝힌다.
 * 그런데 **자산곡선 패널(`PaperEquityChart`)만은 최대낙폭을 확정치처럼 찍었다.**
 *
 * ★`equity_truncated` 는 일부러 안 쓴다★ 처음엔 그것도 한 줄로 밝히려 했는데,
 * `scripts/check_unused_disclosures.py:53` 이 그 필드를 **의도적 제외**로 못박아
 * 두었다 — "문구를 백엔드가 `notice_mdd` 에 합쳐 보낸다. 화면이 조건별로 조립하면
 * 말이 갈리고 백엔드가 바뀌어도 옛말이 남는다." 실제로 백엔드는 잘렸을 때
 * `notice_mdd` 뒤에 "오래된 구간은 기록 상한을 넘어 빠져 있습니다." 를 붙인다
 * (`paper_account.py:1641`). 그래서 그 문장은 아래 `mddNote` 로 이미 화면에 나온다.
 *
 * 판정을 화면에서 떼어 순수 함수로 둔다 — 두 화면이 같은 사실을 다르게 말하지
 * 않게 하기 위해서다.
 */
import { NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText'

/** 성과 응답 중 이 판정에 필요한 필드만. 화면·API 타입에 묶지 않는다. */
export type EquityNoticeInput = {
  max_drawdown_pct?: number | null
  mdd_sampled?: boolean
  notice_mdd?: string
}

/**
 * 서버가 `mdd_sampled` 만 켜고 문구를 안 줄 때 쓸 최소 표기.
 * ★모바일 `paper-performance.tsx` 의 문구를 글자까지 그대로 옮겼다★
 * 같은 한계를 기기마다 다르게 말하면 고객이 둘 중 하나를 의심한다.
 */
export const MDD_SAMPLED_FALLBACK = '화면을 연 시점 기준 · 그 사이 더 깊은 하락은 미반영'

/**
 * 최대낙폭 옆에 붙일 한 줄. 밝힐 것이 없으면 `null`.
 *
 * ★서버 문구가 있으면 그것을 그대로 쓴다★ 같은 뜻을 여기 하드코딩해 두면
 * 백엔드 설명이 바뀌었을 때 이 화면만 옛말을 한다(모바일이 이미 그렇게 한다).
 * ★없으면 지어내지 않는다★ 값이 `null` 인데 서버가 사유도 안 줬으면 `null` 을
 * 돌려 종전처럼 `—` 만 남긴다 — 없는 사유를 만들어 붙이는 쪽이 더 나쁘다.
 */
export function mddNote(perf: EquityNoticeInput | null | undefined): string | null {
  if (!perf) return null
  const server = (perf.notice_mdd ?? '').trim()
  if (server) return server
  if (perf.max_drawdown_pct == null) return null
  return perf.mdd_sampled ? MDD_SAMPLED_FALLBACK : null
}

/* ── 「자산곡선을 못 불러온 회」 에 적을 한 줄 ───────────────────────
   ★왜 여기 있나(2026-09-20, 조각 `ᵈʳᵛ-g⁶ᵃ²′`)★ `PaperEquityChart` 는 못 불러온 회에
   **무슨 일이 있었는지 모르는 채** 「네트워크·로그인 상태를 확인해 주세요」라고 단정했다.
   세션이 만료된 날에도 고객은 공유기를 껐다 켰고, 서버가 500 을 낸 날에도 멀쩡한 세션을
   로그아웃했다. 형제 자리(`realizedUnloadedNote`)가 이미 같은 일을 겪고 고쳐 둔 꼴이라
   **새 어휘를 짓지 않고** 그 꼴을 그대로 가져온다 — 아는 회에는 사유를 그대로 싣고,
   모르는 회에는 원인을 고르지 않는다.                                                */

/**
 * 이 화면이 **모든 회에** 함께 말해야 하는 약속(§178).
 * ★종전에는 사유를 아는 회에 이 약속이 사라졌다★ 꼬리말이 fallback 안에 묻혀 있어,
 * 서버가 사유를 준 날에는 「추정치로 대체하지 않습니다」가 화면에서 통째로 빠졌다.
 */
export const EQUITY_NO_ESTIMATE_NOTE = '추정치로 대체하지 않습니다.'

/**
 * 아무도 사유를 안 준 회에만 쓰는 한 벌.
 * ★새 어휘를 짓지 않는다★ 앞말은 `apiErrorText` 가 이미 쓰는 `NETWORK_FAIL_RETRY_ADVICE`
 * 그 말이다 — 한 짓을 두 말로 적지 않는다.
 */
export const EQUITY_UNLOADED_NOTE = `${NETWORK_FAIL_RETRY_ADVICE} ${EQUITY_NO_ESTIMATE_NOTE}`

/**
 * 못 불러온 회에 머리말(`자산곡선을 불러오지 못했습니다.`) 아래 적을 한 줄 —
 * **아는 만큼만** 말한다.
 *
 * `reason` 은 부르는 쪽이 `apiErrorText` 로 뽑아 온 한 문장이다. 모르는 회
 * (`null`·빈 문자열)에는 원인을 고르지 않고 {@link EQUITY_UNLOADED_NOTE} 그대로다.
 */
export function equityUnloadedNote(reason?: string | null): string {
  const r = (reason ?? '').trim()
  return r ? `${r} ${EQUITY_NO_ESTIMATE_NOTE}` : EQUITY_UNLOADED_NOTE
}
