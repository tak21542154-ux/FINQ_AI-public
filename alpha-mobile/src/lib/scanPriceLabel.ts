// ─────────────────────────────────────────────────────────────────────────────
// 폰 조건검색 결과 줄의 **가격 이름표** — 화면과 분리한 순수 함수.
// (백로그 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵃ² — 「폰의 조건검색 결과 표는 안 봤다」)
//
// ★PC 를 그대로 베끼지 않았다 — 폰 화면을 직접 세고 나서 옮겼다★
//   · `app/condition-search.tsx:971` 은 `fmtNum(hit.price)` **한 숫자만** 그린다.
//     PC 는 열 이름이라도 있었지만(고쳐서 「스캔 시세」가 됐다) 폰에는 이름표가
//     **아예 없다** — 종목명 옆의 굵은 숫자 하나라, 지금 시세로 읽힌다.
//   · 폰에는 마우스가 없어 `title` 로 숨길 곳이 없다. 그래서 PC 가 툴팁에 둔 한 줄을
//     결과 머리(`scanMeta`) 옆에 **보이는 줄**로 낸다.
//
// ★이 값이 무엇인지는 PC 조각이 백엔드 소스로 이미 셌다(같은 라우트·같은 필드)★
//   `POST /api/condition/scan` → `app/ai/condition_engine.py:1081` `c["closes"][-1]`,
//   즉 **조건을 판정한 그 일봉 묶음의 마지막 종가**이고 종목별 600초 캐시를 탄다.
//   폰도 `scanCondition`(`src/api/client.ts:2929`)으로 그 응답을 그대로 받는다.
//
// ★그리고 폰에서도 이 표는 한 번 받은 뒤 다시 받지 않는다(이 조각이 직접 셌다)★
//   `condition-search.tsx` 에서 `setResult` 를 부르는 곳은 스캔 실행 한 자리(`:490`)와
//   비우는 두 자리(`:451`·`:520`)뿐이고, 가격을 다시 긁는 폴링·`useFocusEffect` 갱신이
//   **0줄**이다.
//
// ★§178 — 우리가 아는 만큼만 말한다★ PC 와 **같은 판단**이다.
//   · 「지금 시세가 아닙니다」라고 단정하지 않는다 — 방금 누른 스캔이면 같을 수 있다.
//   · 「전일 종가」라고도 단정하지 않는다 — 장중의 마지막 일봉은 진행 중인 봉이다.
//   · 못 읽은 시각은 지어내지 않는다.
// ─────────────────────────────────────────────────────────────────────────────

import { kstTimeLabel } from './kstLabel';

/**
 * 가격의 이름표.
 *
 * ★어휘를 두 벌로 만들지 않았다★ PC `alpha-desktop/src/lib/scanPriceLabel.ts` 의
 * `SCAN_PRICE_LABEL` 과 **글자까지 같다**. 같은 백엔드 값에 두 이름을 붙이지 않는다.
 */
export const SCAN_PRICE_LABEL = '스캔 시세';

/**
 * 시각을 못 읽었을 때의 설명 — 시각만 빼고 말은 같다.
 *
 * ★뒤 토막만 폰의 것이다★ PC 는 「다시 [▶ 실행]을 누르면」이라 적지만 폰에는 그
 * 버튼이 없다 — 조건식 카드를 누르는 것이 실행이다(`condition-search.tsx:794`
 * `onPress={() => runScan(t)}` · 카드 발치의 「눌러서 실행」). 없는 버튼을 가리키면
 * 고객은 찾다가 못 찾는다.
 */
export const SCAN_PRICE_NOTE_PLAIN =
  '이번 스캔이 받은 시세입니다 — 이 표는 지금 시세로 갱신되지 않습니다. 조건식을 다시 누르면 새로 받습니다.';

/**
 * 결과 머리에 적는 한 줄.
 *
 * @param generatedAt 스캔 응답의 `generated_at`(ISO). 없거나 못 읽으면 시각을 빼고
 *   말한다 — ★못 읽은 시각을 지어내지 않는다★(§178).
 */
export function scanPriceNote(generatedAt?: string | null): string {
  const at = scanPriceTime(generatedAt);
  if (at === null) return SCAN_PRICE_NOTE_PLAIN;
  return `${at} 스캔이 받은 시세입니다 — 이 표는 지금 시세로 갱신되지 않습니다. 조건식을 다시 누르면 새로 받습니다.`;
}

/**
 * `generated_at` → 화면에 적을 시:분. 못 읽으면 `null`.
 *
 * ★KST 로 못 박는다 — 기기 시간대가 아니다★ 이 시각은 **장 시간(KST)의 사실**이다.
 * 종전에는 `toLocaleTimeString('ko-KR', …)` 으로 적어 기기 시간대를 그대로 따랐고,
 * 해외에 있는 고객(또는 시간대가 어긋난 기기)은 「09:00 스캔이 받은 시세입니다」를
 * 장이 열리지도 않은 시각으로 읽었다. 규칙은 `src/lib/kstLabel` 한 벌을 부른다 —
 * 화면·파일마다 두 벌을 만들지 않는다.
 *
 * ★offset 이 없는 회도 옳게 읽는다★ `kstLabel.parseServerTime` 이 시간대 꼬리표가
 * 없는 문자열을 UTC 로 읽는다(`POST /api/condition/scan` 은
 * `datetime.now(timezone.utc)` 로 쓰지만 naive 컬럼을 타는 자리가 있다).
 */
export function scanPriceTime(generatedAt?: string | null): string | null {
  return kstTimeLabel(generatedAt) || null;
}
