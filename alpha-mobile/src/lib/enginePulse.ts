/**
 * 엔진 생존 표기 — 「엔진이 지금 살아 있는가」를 한 줄로 말한다.
 *
 * ★PC(`alpha-desktop/src/lib/enginePulse.ts`)와 같은 규칙 한 벌★ 임계값도 문장도
 * 글자까지 같아야 한다 — 같은 계좌를 PC 와 폰에서 번갈아 보는 고객이 서로 다른
 * 판정을 보면 그것이 새 혼란이다. 한쪽을 고치면 반드시 다른 쪽도 함께 고친다.
 *
 * ★왜 따로 있나(2026-09-12 실측)★ 점검 문장 옆의 시각(`last_check_at`)은 백엔드
 * throttle 때문에 장외에 최대 5분 뒤처진다 — 글자까지 같은 문장은 5분 동안 다시
 * 쓰지 않기 때문이다(`throttle_sec=300`). 그래서 그 시각만 보면 30초마다 멀쩡히
 * 돌고 있는 엔진이 5분째 멈춘 것처럼 보이고, 고객은 전략을 껐다 켰다(§178).
 * 이 값은 throttle 과 **무관하게** 루프가 돌 때마다 갱신되는 나이(초)라 그 판단에 쓴다.
 *
 * 나이는 **서버가 세서** 내려준다 — 폰 시계가 어긋나도 이 판정은 안 틀린다.
 */

/**
 * 「엔진이 멈췄다」고 말하기 시작하는 나이(초).
 *
 * 루프 주기는 30초(체결 감시 중이면 10초)다. 한 바퀴가 통째로 늦어지는 일은
 * 흔하므로 한 주기만 넘겨도 경고하면 거짓 경고가 난다. **세 주기**를 기준으로 둔다.
 */
export const ENGINE_STALE_SEC = 90;

export type EnginePulse = {
  /** 화면에 그대로 찍는 문장. */
  text: string;
  /** 멈춘 것으로 보이는가 — 화면이 색을 고르는 데 쓴다. */
  stale: boolean;
};

/**
 * 나이(초) → 화면 문장. 값이 없으면 `null` — **아무 말도 하지 않는다.**
 *
 * 루프가 아직 한 바퀴도 안 돌았거나(부팅 직후) 엔진이 이 프로세스에 없으면
 * 서버가 `null` 을 준다. 그때 「정상」이라고 적으면 그것이 거짓말이다(§178).
 * 구버전 서버는 이 칸 자체를 안 보내므로 `undefined` 도 같은 자리다.
 */
export function enginePulseText(ageSec: number | null | undefined): EnginePulse | null {
  if (ageSec === null || ageSec === undefined) return null;
  if (!Number.isFinite(ageSec) || ageSec < 0) return null;
  const age = Math.floor(ageSec);
  if (age >= ENGINE_STALE_SEC) {
    const min = Math.floor(age / 60);
    return { text: min >= 1 ? `엔진 응답 없음 ${min}분째` : `엔진 응답 없음 ${age}초째`, stale: true };
  }
  return { text: `엔진 정상 ${age}초 전 확인`, stale: false };
}
