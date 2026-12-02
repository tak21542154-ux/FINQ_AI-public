// ─────────────────────────────────────────────────────────────────────────────
// 조건검색 결과 표의 **가격 열 이름표** — 화면과 분리한 순수 함수.
// (백로그 조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵃ — 「다른 화면 두 곳은 아직 「현재가」라고만 적는다」)
//
// ★항목이 「그대로 갖다 붙이지 마라」한 것을 지켰다★ 호가창 밴드의
// `stockPriceLabel` 은 **장 마감 표식(FID 215)** 으로 갈리는데, 이 표는
// 그 표식과 아무 상관이 없다. 값의 출처가 다르므로 판정도 다르다.
//
// ★이 값이 무엇인지 백엔드 소스로 셌다(추측 0건)★
//   · `app/ai/condition_engine.py:1081` — 결과 행의 `price` 는 `c["closes"][-1]`,
//     즉 **조건을 판정한 그 일봉 묶음의 마지막 종가**다.
//   · 국내·해외주식은 FDR 일봉(`_fetch_stock_candles_sync:616` `DataReader`),
//     코인은 업비트 `/candles/days`(`:419`)다 — 세 자산군이 전부 **일봉**이다.
//   · 그 일봉은 종목별 캐시를 탄다(`STOCK_CACHE_TTL = 600.0` · `COIN_CACHE_TTL = 600.0`) —
//     스캔을 누른 그 순간의 값이라는 보장도 없다.
//
// ★그런데 더 중요한 사실은 따로 있다★ 이 표는 **한 번 받은 뒤 다시 받지 않는다.**
// `ConditionSearchPanel` 에서 `result` 를 채우는 곳은 스캔 실행 한 자리뿐이고,
// 가격을 다시 긁는 폴링이 **0줄**이다. 데스크톱 패널은 켜 두는 화면이라, 아침에
// 한 번 돌린 표가 오후까지 「현재가」라는 이름을 달고 서 있었다.
//
// ★§178 — 우리가 아는 만큼만 말한다★
//   · 「지금 시세가 아닙니다」라고 **단정하지 않는다.** 방금 누른 스캔이면 지금 값과
//     같을 수 있다. 언제나 참인 것은 「이 표는 지금 시세로 **갱신되지 않는다**」다.
//   · 「전일 종가」라고도 **단정하지 않는다.** 장중의 마지막 일봉은 진행 중인 봉이라
//     오늘 것일 수도 어제 것일 수도 있고, 그건 이 코드가 아는 사실이 아니다.
// ─────────────────────────────────────────────────────────────────────────────

// 시각은 KST 한 벌을 부른다 — 이 앱의 다른 시각 표기와 같은 자리에서 온다.
import { kstTimeLabel } from './scheduledFailAt'

/**
 * 가격 열의 이름표.
 *
 * ★어휘를 두 벌로 만들지 않았다★ `스캔` 은 이 패널이 이미 쓰는 말이고
 * (「스캔 200종목」·「스캔 대상」), `시세` 는 호가창 밴드의 「마지막 시세」와 같은 말이다.
 * 새로 지은 글자가 없다.
 */
export const SCAN_PRICE_LABEL = '스캔 시세'

/** 시각을 못 읽었을 때의 설명 — 시각만 빼고 말은 같다. */
export const SCAN_PRICE_TITLE_PLAIN =
  '이번 스캔이 받은 시세입니다 — 이 표는 지금 시세로 갱신되지 않습니다. 다시 [▶ 실행]을 누르면 새로 받습니다.'

/**
 * 이름표에 마우스를 올렸을 때의 한 줄.
 *
 * @param generatedAt 스캔 응답의 `generated_at`(ISO). 없거나 못 읽으면 시각을 빼고 말한다 —
 *   ★못 읽은 시각을 지어내지 않는다★(§178).
 */
export function scanPriceTitle(generatedAt?: string | null): string {
  const at = scanPriceTime(generatedAt)
  if (at === null) return SCAN_PRICE_TITLE_PLAIN
  return `${at} 스캔이 받은 시세입니다 — 이 표는 지금 시세로 갱신되지 않습니다. 다시 [▶ 실행]을 누르면 새로 받습니다.`
}

/**
 * `generated_at` → 화면에 적을 시:분. 못 읽으면 `null`.
 *
 * ★KST 로 못 박는다 — 기기 시간대가 아니다(2026-09-24, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★
 * 이 시각은 **장 시간(KST)의 사실**이다. 종전에는 `toLocaleTimeString('ko-KR', …)`
 * 이라 PC 의 시간대를 그대로 따랐고, 시간대가 KST 가 아닌 PC(해외 체류 · OS 설정이
 * 어긋난 기기)에서는 장이 열리지도 않은 시각이 적혔다 — 틀린 시각은 없는 것만
 * 못하다(§178). 게다가 같은 패널의 이웃 줄들은 이미 KST 다
 * (`scheduledFailAtLabel`·`kstTimeLabel` — 상태바 시계도 그렇다).
 * ★폰이 같은 병을 먼저 고쳤다★ `alpha-mobile/src/lib/scanPriceLabel.ts` 도
 * `kstTimeLabel` 한 벌을 부른다 — 두 기기가 같은 응답에 다른 시각을 적으면 안 된다.
 * ★offset 이 없는 회도 옳게 읽는다★ `parseFailAt` 이 시간대 꼬리표가 없는 문자열을
 * UTC 로 읽는다. 규칙은 이 앱의 한 벌(`lib/scheduledFailAt`)이고 여기서 새로 짓지 않는다.
 */
export function scanPriceTime(generatedAt?: string | null): string | null {
  return kstTimeLabel(generatedAt) || null
}

/**
 * 결과 요약 줄에 **보이게** 적는 한 조각 — 못 읽으면 `null`(그 줄은 안 그린다).
 *
 * ★없는 문제가 아니다 — 소스로 셌다(2026-09-24, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★ 이 표가 언제
 * 받은 값인지는 PC 화면 **어디에도 없었다.** `scanPriceTitle` 은 열 제목의
 * `title=` 이라 **마우스를 올려야만** 뜨는데, 데스크톱 패널은 켜 두는 화면이라
 * 아침에 돌린 표가 오후까지 그대로 서 있다(이 파일 머리말이 적어 둔 그 사실).
 * 올려 보지 않은 고객에게는 그 값이 방금 것인지 여섯 시간 전 것인지 알 방법이
 * 0곳이었다 — 「마우스를 올려야만 보이면 못 본다」(`deadInstanceNotice` 규약).
 * ★폰에는 이미 보이는 줄이 있다★ `app/condition-search.tsx:1029` 의 `scanPriceNote`.
 * ★새 어휘를 0줄 지었다★ 글자는 열 이름표(`SCAN_PRICE_LABEL`)와 시각 한 벌뿐이다.
 * 전문은 종전대로 툴팁에 그대로 있다.
 */
export function scanPriceMetaNote(generatedAt?: string | null): string | null {
  const at = scanPriceTime(generatedAt)
  return at === null ? null : `${at} ${SCAN_PRICE_LABEL}`
}

/**
 * 「이 표는 지금 시세가 아니다」 — **눈에 보이는 한 줄** (2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` 읽기)
 *
 * ★왜 필요했나(실측 2026-09-25 · 소스로 셌다 · 추측 0건)★
 * 이 사실을 PC 에서 말하는 자리는 **표 머리 `title=` 하나뿐**이었다
 * (`ConditionSearchPanel.tsx:1348` — `scanPriceTitle`). `title` 은 **마우스를 올려야**
 * 뜨는 글자라, 올리지 않은 고객에게는 「스캔 시세 68,400」이 지금 값으로 보인다.
 *   · 이 패널은 **켜 두는 화면**이다 — 아침에 돌린 표가 오후까지 그대로 서 있다
 *     (같은 파일 `:1344` 주석이 이미 못박아 둔 사실이다).
 *   · 앞 회차가 이 자리에 보이게 붙인 것은 **시각뿐**이다(`scanPriceMetaNote` →
 *     `· 14:32 스캔 시세`). 「갱신되지 않는다」는 말은 그때도 `title` 에 남았다.
 *   · 그리고 그 시각 조각은 `generated_at` 이 있을 때만 붙는다(`scanPriceMetaNote`
 *     가 `null` 이면 아예 안 그린다). ★오늘 서버는 그 칸을 항상 준다 — 지어내지
 *     않는다(§178)★ `condition_engine.py:1095` 가 무조건 `isoformat()` 을 싣는다.
 *     다만 이 줄은 그 칸에 **기대지 않고** 선다 — 사실은 시각과 무관하게 참이다.
 *   · 폰은 같은 말을 처음부터 **보이는 글자**로 적는다
 *     (`alpha-mobile/src/lib/scanPriceLabel.ts` 의 `scanPriceNote` ·
 *      `app/condition-search.tsx`) — 시각을 못 읽은 회에도 `SCAN_PRICE_NOTE_PLAIN`
 *     이 그대로 선다. 같은 표를 두 기기로 보는 고객이 한쪽에서만 경고를 읽었다.
 *
 * ★시각은 여기서 다시 말하지 않는다(같은 말을 두 번 적지 않는다)★ 시각은 위 요약
 * 줄의 `scanPriceMetaNote` 몫이고, 이 줄은 **갱신되지 않는다는 사실**만 말한다.
 * 그래서 `generatedAt` 을 받지 않는다 — 시각을 못 읽어도 이 사실은 변하지 않는다.
 *
 * ★손잡이 이름은 기기마다 실재하는 것으로 적는다★ PC 는 `[▶ 실행]`(`scanPriceTitle`
 * 과 한 벌), 폰은 「조건식을 다시 누르면」이다.
 */
export const SCAN_PRICE_STALE_NOTE =
  '이 표는 지금 시세로 갱신되지 않습니다 — 다시 [▶ 실행]을 누르면 새로 받습니다.'
