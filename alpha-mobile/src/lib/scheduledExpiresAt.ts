/**
 * 전략 카드 「만료」 한 칸 — **KST 로 못 박아** 적는다 (순수).
 *
 * ★고치는 것(2026-09-24 · 소스로 셌다 · 추측 0건)★ 폰의 전략 카드는 한 카드 안에서
 * **두 시간대를 섞어** 그렸다 ::
 *   · 「📌 마지막 실패 사유 (09/24 13:41 **KST**)」 — `scheduledFailAtLabel`.
 *     Intl 을 안 쓰고 고정 +09:00 으로 재므로 **기기 시간대와 무관하게 KST** 다.
 *   · 「만료 25. 9. 30. 오후 3:30」 — `app/(tabs)/scheduled.tsx:1290` 이
 *     `new Date(s.expires_at).toLocaleString('ko-KR', …)` 로 적었다. 이것은
 *     **기기 시간대**다. 시간대 이름도 안 붙는다.
 * 그래서 기기가 KST 가 아닌 고객(해외 체류 · 시간대를 바꿔 둔 기기)은 같은 카드에서
 * 한 줄은 KST, 다른 한 줄은 그와 어긋난 값을 읽는다 — 어느 쪽을 믿을지 모르는 것이
 * 틀린 시각 하나보다 나쁘다. 만료는 **KST 도메인의 사실**이다(등록 시각 + N일,
 * 백엔드 `datetime.now(timezone.utc)` 기준 · `scheduled_strategy.py:1061`).
 *
 * ★덤으로 덜어내는 것★ 이 한 줄이 `alpha-mobile` 에서 **`Intl` 옵션에 기대어 시각을
 * 찍던 유일한 자리**였다(`dateStyle`·`timeStyle`). `scheduledFailAt.ts` 머리말이
 * 「그 경로가 Hermes 기기에서 실제로 동작하는지 확인된 바가 없다」고 적어 둔 바로
 * 그 경로다. 확인 못 한 경로를 지우고, 확인된 산술 한 벌로 모은다.
 *
 * ★새 어휘를 0줄 지었다★ 꼴은 `scheduledFailAtLabel` 이 내는 `09/30 15:30 KST`
 * 그대로다 — 같은 카드의 실패 시각 줄이 쓰는 그 꼴이라 한 카드 안에서 두 시각이
 * 다른 모양으로 찍히지 않는다. 해가 빠져도 모호하지 않다 — 만료는 등록 +1~30일로
 * 서버가 못 박는다(`expires_in_days: int = Field(default=5, ge=1, le=30)`).
 *
 * ★§178 — 모르는 것은 지어내지 않는다★
 *   · 값이 없으면 종전대로 `-`(서버가 안 준 것).
 *   · 값이 있는데 날짜로 못 읽히면 `-` 로 **덮지 않는다**. `-` 는 「만료가 없다」로
 *     읽히는데 그것은 사실이 아니다 — 원문을 그대로 보여 준다(`serverLogTime` 과
 *     같은 처리). 종전 코드는 이 회에 `Invalid Date` 를 찍었다.
 */

import { scheduledFailAtLabel } from './scheduledFailAt';

/** 서버가 준 만료 시각 → 카드에 찍을 한 칸. 없으면 `-`, 못 읽으면 원문. */
export function scheduledExpiresText(iso?: string | null): string {
  const raw = (iso || '').trim();
  if (!raw) return '-';
  return scheduledFailAtLabel(raw) || raw;
}
