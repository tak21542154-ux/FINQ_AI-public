/**
 * scheduledPreviewReason — 30일 미리보기를 못 그릴 때 **화면에 낼 사유 한 줄**.
 *
 * ★왜 있나(§178)★ 백엔드(`app/engine/scheduled_preview.py`)는 판정에 실패하면
 * `data_source='none'` 과 함께 **왜 못 했는지**를 `unavailable_reason` 에 실어
 * 보낸다(`:373`·`:386`). 그 갈래에서 `note` 는 **한 번도 채우지 않는다**
 * (`note=` 대입이 그 파일에 없다).
 *
 * 그런데 PC(`ScheduledStrategyPanel.tsx:356`)는 `r.note || <뭉뚱그린 문구>` 만
 * 읽어 `unavailable_reason` 을 통째로 버렸다 — 즉 서버가
 * "실제 일봉을 받지 못해 **지표 조건을 판정할 수 없습니다**" 라고 말했는데
 * 화면은 늘 "실제 일봉을 받지 못해 미리보기를 제공할 수 없습니다" 였다.
 * 고객은 자기 조건(RSI·MACD…)이 문제인지 종목이 문제인지 알 수 없었다.
 * 폰은 `src/lib/scheduledPreviewGate.ts` 에서 이미 `unavailable_reason` 을
 * 먼저 읽는다 — 같은 API 를 두 기기가 다르게 말하던 자리다.
 *
 * ★문구를 여기서 만들지 않는다★ 서버가 말한 것을 그대로 올린다. 같은 뜻을
 * 화면에 하드코딩하면 백엔드 설명이 바뀔 때 이 화면만 옛말을 한다.
 */

/** 이 판정에 필요한 필드만. 화면·API 타입에 묶지 않는다. */
export type ScheduledPreviewReasonInput = {
  unavailable_reason?: string | null
  note?: string | null
}

/**
 * 서버가 사유를 하나도 안 줬을 때만 쓰는 최후 문구.
 * ★폰 `SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK` 의 문장을 글자까지 그대로 옮겼다★
 * 같은 상황을 기기마다 다르게 말하면 고객이 둘 중 하나를 의심한다.
 */
export const SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK =
  '실제 일봉을 받지 못해 미리보기를 제공할 수 없습니다.'

/**
 * 낼 사유 한 줄. **구체적인 것부터** 고른다 —
 * `unavailable_reason` → `note` → 최후 문구.
 * ★사유를 지어내지 않는다★ 앞의 둘이 비어 있을 때만 최후 문구로 내려간다.
 */
export function scheduledPreviewReason(
  data: ScheduledPreviewReasonInput | null | undefined,
): string {
  return (
    (data?.unavailable_reason ?? '').trim() ||
    (data?.note ?? '').trim() ||
    SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK
  )
}
