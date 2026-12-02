/**
 * 「마지막 실패 사유」 옆에 붙일 **거절 시각** 한 조각 — 폰 몫.
 *
 * ★왜 필요한가(고치기 전 실측)★ 폰의 일시정지 카드는 `last_fail_reason`·
 * `last_fail_at` 을 **한 글자도** 안 적었다(`alpha-mobile` 전수 grep 결과
 * `last_fail` 0건). 서버는 두 값을 이미 내려주고 있고(`routes/scheduled_strategy.py:274-275`)
 * PC 는 그 둘을 그린다(`ScheduledStrategyPanel.tsx` — `📌 마지막 실패 사유`).
 * 그래서 ⛔ 연속실패로 자동 정지된 전략을 폰에서 [전략 재개] 로 다시 켜는 고객은
 * **왜 멈췄는지도, 그 거절이 몇 시에 났는지도** 볼 수 없었다. 사유를 모른 채
 * 재개하면 같은 이유로 또 3연속 거절되고 다시 영구 정지된다(자동 재개 없음).
 *   · 장중 거절   → 증거금·호가·종목 문제. 고치고 재개해야 한다.
 *   · 15:30 이후  → 그 시간대에 주문을 받는 거래소가 아니라서 난 거절.
 *                   같은 설정으로 재개하면 내일 또 정지된다.
 *
 * ★산술은 한 벌이다(2026-09-24)★ KST 로 옮기는 계산·파싱은 `src/lib/kstLabel.ts` 에
 * 모아 두고 이 파일은 그것을 부르기만 한다. 종전에는 이 파일 안에만 있어서 다른
 * 화면이 못 불렀고, 그 화면들이 기기 시간대로 떨어져 있었다.
 *
 * ★시간대 — `Intl` 을 쓰지 않는다★ PC 원본은 `Intl.DateTimeFormat` 에
 * `timeZone: 'Asia/Seoul'` 을 넘긴다. 폰은 Hermes 위에서 돌고 이 저장소의
 * `alpha-mobile` 어디에도 `timeZone` 을 넘기는 자리가 **0건**이라, 그 경로가
 * 기기에서 실제로 동작하는지 확인된 바가 없다. 확인 못 한 것에 기대어 시각을
 * 적으면 9시간 어긋난 시각을 자신 있게 찍게 된다 — 틀린 시각은 없는 것만
 * 못하다(§178). KST 는 서머타임이 없는 고정 +09:00 이므로, epoch 에 9시간을
 * 더해 UTC 로 읽으면 어떤 런타임에서도 같은 값이 나온다.
 *
 * ★서버가 주는 값★ 두 자리 모두 `datetime.now(timezone.utc)` 다
 * (`scheduled_strategy_engine.py` — 장 미개장 갈래·연속실패 갈래). 다만 컬럼이
 * `TIMESTAMP` 라 응답 문자열에 `+00:00` 가 없을 수 있어, offset 이 없으면 UTC 로 읽는다.
 *
 * ★모르는 것은 적지 않는다★ 값이 없거나(옛 행 · 실패 이력 없음) 날짜로 읽히지
 * 않으면 **빈 문자열**을 돌려준다. 화면은 빈 문자열이면 괄호째 그리지 않는다.
 */

import { kstDayTimeLabel, parseServerTime } from './kstLabel';

/** 서버가 준 ISO 문자열 → Date. 못 읽으면 null(지어내지 않는다). */
export const parseFailAt = parseServerTime;

/** `09/11 15:42 KST` — 못 읽으면 빈 문자열. PC `scheduledFailAtLabel` 과 같은 꼴이다. */
export const scheduledFailAtLabel = kstDayTimeLabel;
