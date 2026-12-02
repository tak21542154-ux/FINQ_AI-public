/**
 * 30일 미리보기 결과를 **화면에 그려도 되는지** 판정한다.
 *
 * ★왜 필요한가★ 백엔드는 실제 일봉을 못 받으면 `mock`(난수 random walk) 시계열로
 * 떨어지고, 어느 쪽을 썼는지 `data_source` 로 실어 보낸다
 * (`app/engine/scheduled_preview.py`). PC(`ScheduledStrategyPanel.tsx`)는 이때
 * **숫자를 하나도 띄우지 않는다** — "경고를 달아 보여주면 고객은 결국 숫자를 읽는다.
 * 모르면 모른다고 한다"(§178). 폰 화면은 `'none'` 만 막고 `'mock'` 은 그대로 그렸다.
 * 같은 API 를 두 화면이 다르게 말하던 자리다.
 *
 * ★`'real'` 이 아니면 전부 막는다★ 필드가 없는 구버전 서버도 막힌다 — 그 서버의
 * 미리보기는 애초에 종목과 무관한 난수였다(`8cae3af2` 이전). 모를 때 보여주는 쪽이
 * 아니라 모른다고 말하는 쪽으로 기운다.
 */
export interface ScheduledPreviewGateInput {
  data_source?: string | null;
  unavailable_reason?: string | null;
  note?: string | null;
}

export type ScheduledPreviewGateResult =
  | { usable: true }
  | { usable: false; reason: string };

/** 실일봉이 아닐 때 서버가 사유를 하나도 안 준 경우에만 쓰는 최후 문구(PC 와 같은 말). */
export const SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK =
  '실제 일봉을 받지 못해 미리보기를 제공할 수 없습니다.';

export function scheduledPreviewGate(
  data: ScheduledPreviewGateInput | null | undefined,
): ScheduledPreviewGateResult {
  if (data && data.data_source === 'real') return { usable: true };
  // ★사유를 지어내지 않는다★ 서버가 말한 것을 그대로 올린다. 둘 다 없을 때만 최후 문구.
  const reason =
    (data?.unavailable_reason || '').trim() ||
    (data?.note || '').trim() ||
    SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK;
  return { usable: false, reason };
}
