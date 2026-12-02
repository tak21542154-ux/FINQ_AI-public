/**
 * ★조건검색 결과 표 머리의 「이 숫자가 언제 시세인가」 줄의 줄 높이★
 *
 * 이 줄은 결과가 **한 건이라도 있을 때 언제나** 서는 자리다
 * (`app/condition-search.tsx` `styles.scanPriceNote` · 한 곳 ::
 * `{result.items.length > 0 && <Text …>{scanPriceNote(result.generated_at)}</Text>}`).
 * 적는 말은 `lib/scanPriceLabel.scanPriceNote` 가 만든다 ::
 *   · 시각을 읽은 회 — 「09:12 KST 스캔이 받은 시세입니다 — 이 표는 지금 시세로
 *     갱신되지 않습니다. 조건식을 다시 누르면 새로 받습니다.」
 *   · 못 읽은 회 — 「이번 스캔이 받은 시세입니다 — …」(시각만 뺀 같은 말)
 *
 * ★왜 이 줄이 고객 가치가 큰가★ 결과 줄의 굵은 숫자는 `fmtNum(hit.price)` **하나뿐**
 * 이고 이름표가 없다 — 지금 시세로 읽힌다. 그런데 이 화면은 스캔 응답을 한 번 받은
 * 뒤 가격을 **다시 받지 않는다**(`setResult` 는 실행 한 자리뿐 · 폴링 0줄 —
 * `scanPriceLabel.ts` 머리주석이 소스로 세어 둔 사실이다). 켜 둔 채로 두면 아침 값이
 * 오후까지 그대로 서 있다. 그 사실을 말하는 줄이 이것 하나다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — **fs 10(`FontSize.xxs`) /
 * lh 15**(비 1.50)이라 145% 환산비가 **1.034** 다. 잘리지는 않지만(1 위다)
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이
 * 붙는다. 배율로는 **116% 어름부터** 1.3 아래로 내려간다(15 / (10 × 1.16) = 1.293).
 *
 * ★안쪽 폭을 소스로 계산했다 — 336px★ 360dp 기기에서 360 − `ScrollView`
 * `contentContainerStyle` 의 `padding: Spacing.lg`(12)×2 다. 이 `<Text>` 는 결과
 * 조각(`{(scanning || result || scanError) && (<>…</>)}`)의 직계 자식이고 그
 * 조각은 `ScrollView` 의 직계 자식이라 **사이에 낀 상자가 없다**(조건식 카드의
 * `TouchableOpacity` 는 이 줄보다 앞에서 닫힌다 — JSX 조상을 훑어 확인했다).
 * 위 `scopeHelp` 자리와 폭이 같지만 **묶지 않았다** — 다른 상자로 옮겨 가면 한쪽만
 * 틀린 채 조용히 따라간다.
 *
 * ★그 줄이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다★
 * 함수를 **실제로 불러** 받은 두 글귀를 `.ai-team/measure-wrap-lines.py` 로 쟀다
 * (336px · fs 10) ::
 *   · 시각 있는 회 68자 — 100% 부터 이미 **2줄**(115%·130%·145% 도 2줄)
 *   · 시각 없는 회 61자 — 100% 부터 이미 **2줄**(145% 도 2줄)
 * 즉 **이 줄이 서는 회는 언제나** 두 줄이다 — 붙는 자리가 실제로 있고, 기본 배율
 * 고객에게도 이미 두 줄이다(그쪽은 비 1.50 이라 결함이 0개다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`conditionScanPriceNoteLineHeight.test.ts`).
 */
export const CONDITION_SCAN_PRICE_NOTE_LINE_HEIGHT = 15;

export default CONDITION_SCAN_PRICE_NOTE_LINE_HEIGHT;
