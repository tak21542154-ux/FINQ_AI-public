/**
 * 마켓 템플릿의 «종가 청산 마감 시각(`close_time_kst`)» 이 '내 것으로 복제'로는
 * 옮겨지지 않는다는 사실.
 *
 * ★상세에 적힌 종가 청산이 복제된 전략에서는 다른 시각에 돈다★ 복제는
 * `TemplateDetailModal.handleClone` 이 payload 를 `pendingStrategyTemplate` 에 넣고
 * 전략 등록 폼(`StrategyModal` → `StrategyForm`)을 여는 배선인데, 그 폼의 프리필은
 * `sell_at_close`·`buy_at_close` 토글까지 옮기면서 **마감 시각은 한 줄도 옮기지
 * 않는다** — 애초에 이 앱에는 그 입력칸이 어디에도 없다
 * (`grep -rn "close_time_kst" src/` → 타입 선언 1곳뿐 · 폼은 아예 안 보낸다).
 * 그래서 서버 기본값 `15:20`(`scheduled_strategy.py:130` · `models.py:600`)으로
 * 등록된다. NXT(20:00) 로 만든 종가매도 전략을 복제하면 **청산이 네 시간 이르게**
 * 돈다 — 고객이 본 상세와 등록된 전략이 다른 시각에 움직인다.
 *
 * ★배선을 바꾸기 전에 먼저 거짓말을 멈춘다★ 지금 토스트는 '설정을 폼에
 * 적용했습니다' 라고만 말해서, 고객은 상세에서 본 종가 청산이 그대로 들어간 줄 알고
 * 등록한다. 폰은 이미 이 사실을 말한다(`marketplacePrefill.ts` 의 `skipped`) —
 * 같은 복제를 PC 에서 한 고객만 못 들었다. `trailingTemplateCloneShort` 와 같은 꼴이다.
 *
 * ★금액·손익을 한 글자도 말하지 않는다★(§178) — 어느 시각으로 등록되는가만 적는다.
 */

/**
 * 서버가 받는 마감 시각의 모양 — 백엔드 `ScheduledStrategyCreate.close_time_kst` 의
 * `pattern` 그대로다(`scheduled_strategy.py:130`). 여기가 백엔드와 갈라지면 문구가
 * 「20:00 이 빠졌다」고 말해 놓고 실제로는 서버가 못 받는 값일 수 있다.
 */
export const CLOSE_TIME_PATTERN = /^([01]?[0-9]|2[0-3]):[0-5][0-9]$/

/**
 * 이 폼이 마감 시각을 **안 보내서** 등록되는 값. 서버 `Field(default="15:20")` ·
 * 컬럼 기본값(`models.py:600`) 과 같은 수다.
 */
export const CLOSE_TIME_REGISTERED_DEFAULT = '15:20'

export type CloseTimeCloneInput = {
  sellAtClose?: boolean | null
  buyAtClose?: boolean | null
  closeTimeKst?: string | null
}

/**
 * 복제하면 마감 시각이 어떻게 되는가.
 * - `off`    — 종가매수·종가매도가 둘 다 꺼져 있다. 마감 시각은 아무 일도 안 한다
 *              (엔진은 두 갈래 안에서만 이 값을 읽는다) — 말하지 않는다.
 * - `same`   — 공유본의 시각이 등록될 기본값과 **같다**. 잃은 것이 없다.
 * - `differs`— 공유본의 시각이 다르다. 그 값을 그대로 적어 말한다.
 * - `unknown`— 공유본에 시각이 없거나 서버가 받는 모양이 아니다. 「모른다」를
 *              「같다」로 바꾸지 않는다(§178) — 기본값으로 선다는 사실만 말한다.
 */
export function closeTimeCloneOutcome(s: CloseTimeCloneInput): 'off' | 'same' | 'differs' | 'unknown' {
  if (s.sellAtClose !== true && s.buyAtClose !== true) return 'off'
  const t = typeof s.closeTimeKst === 'string' ? s.closeTimeKst.trim() : ''
  if (!t || !CLOSE_TIME_PATTERN.test(t)) return 'unknown'
  return t === CLOSE_TIME_REGISTERED_DEFAULT ? 'same' : 'differs'
}

/** 복제 토스트처럼 자리가 좁은 곳에 쓰는 한 줄. 잃은 것이 없으면 `null`(침묵). */
export function closeTimeTemplateCloneShort(s: CloseTimeCloneInput): string | null {
  const outcome = closeTimeCloneOutcome(s)
  if (outcome === 'off' || outcome === 'same') return null
  if (outcome === 'unknown') {
    return `종가 청산 마감 시각이 공유본에 없어 ${CLOSE_TIME_REGISTERED_DEFAULT} 으로 등록됩니다 — 원본과 다를 수 있으니 확인하세요`
  }
  const t = (s.closeTimeKst as string).trim()
  return `종가 청산 마감 시각 ${t} 는 이 폼에 입력칸이 없어 빠졌습니다 — ${CLOSE_TIME_REGISTERED_DEFAULT} 으로 등록됩니다`
}

/** 같은 사실의 전문 — 어디서 넣는지까지 적는다. 자리가 넓은 곳에 쓴다. */
export function closeTimeTemplateCloneNote(s: CloseTimeCloneInput): string | null {
  const short = closeTimeTemplateCloneShort(s)
  if (!short) return null
  // ★'예약 매매 탭에서 직접 등록하세요' 라고 보내지 않는다★ 트레일링과 달리 마감
  //   시각은 **이 앱 어디에도** 입력칸이 없다 — 없는 자리로 보내면 고객이 찾다 만다.
  //   실제로 고칠 수 있는 자리는 모바일 앱의 예약매매 등록 화면 하나뿐이다
  //   (`alpha-mobile/app/scheduled-new.tsx` 의 마감 시각 칸).
  return `${short}. 마감 시각을 바꾸려면 모바일 앱의 [예약매매] 등록 화면에서 등록하세요 — PC 전략 등록 폼에는 이 칸이 없습니다.`
}
