/**
 * ★조건검색 결과 아래 「예약 등록 여부를 모른다」 줄의 줄 높이★
 *
 * 이 줄은 조건검색이 **한 건이라도 잡은 회**에, 예약 매매 목록을 아직 못 읽었거나
 * (`loading`) 못 읽은(`failed`) 동안 결과 목록 바로 아래에 선다
 * (`app/condition-search.tsx` `styles.regUnknown` · 한 곳 ::
 * `{regNote && result.items.length > 0 && (…)}`).
 * 적는 말은 `lib/scheduledRegNote.regStateNote` 가 만든다 ::
 *   · 읽는 중 :: 「내 예약 매매 목록을 읽는 중입니다. 등록 여부는 잠시 뒤에 표시됩니다.」
 *   · 못 읽음 :: 「내 예약 매매 목록을 불러오지 못해, 이미 등록한 종목인지 표시하지
 *     못했습니다. 등록 전에 아래 [예약 매매 열기] 를 눌러 확인해 주세요. 나중에는
 *     「시스템」 탭 › 「예약 매매」 에서도 볼 수 있습니다.」(사유를 얻은 회는 여기에
 *     `quoteFailNote` 의 사유·라우트 두 줄이 **줄바꿈으로** 더 붙는다.)
 *
 * ★왜 이 줄이 고객 가치가 큰가★ 조건식은 **같은 종목을 계속 잡는다.** 「예약 매매에
 * 등록됨」 배지가 안 보이는 것을 고객이 「등록 안 됨」으로 읽으면 **이미 건 예약을 한 번
 * 더 건다.** 배지가 없는 것이 「등록 안 됨」을 뜻하지 않는다고 말하는 자리가 이 줄
 * 하나다(§178). 이 줄이 뭉개져 안 읽히면 그 고지가 없는 것과 같다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 **fs 10(`FontSize.xxs`) / lh 16**
 * (비 1.60)이라 145% 환산비가 **1.103** 이다. 잘리지는 않지만(1 위다) 한글
 * (Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다.
 * 배율로는 **124% 어름부터** 1.3 아래로 내려간다(16 / (10 × 1.24) = 1.290).
 *
 * ★안쪽 폭을 소스로 계산했다 — 336px★ 360dp 기기에서 360 − `ScrollView`
 * `contentContainerStyle` 의 `padding: Spacing.lg`(12)×2 다. 이 `<Text>` 를 감싼
 * `{regNote && result.items.length > 0 && (<>…</>)}` 는 결과 조각
 * (`{!scanning && !scanError && result && (<>…</>)}`) → 스캔 조각
 * (`{(scanning || result || scanError) && (<>…</>)}`) → `ScrollView` 로 이어진다 —
 * **사이에 낀 상자가 0개다**(같은 들여쓰기의 `{result.items.length === 0 ? (` 삼항과
 * 형제다 · JSX 조상을 훑어 확인했다). 위 `scanPriceNote`·`scanScopeNote` 와 폭이
 * 같지만 **묶지 않았다** — 다른 상자로 옮겨 가면 한쪽만 틀린 채 조용히 따라간다.
 *
 * ★그 줄이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다★
 * 글귀를 **함수를 실제로 불러** 받아 `.ai-team/measure-wrap-lines.py` 로 쟀다
 * (336px · fs 10) ::
 *   · 못 읽은 회(115자 · 글자폭 783.0px) — **100% 부터 3줄**, 130%·145% 는 4줄.
 *   · 읽는 중(40자 · 글자폭 276.0px) — 100% 는 1줄이지만 **115% 부터 2줄**이다.
 * 즉 이 줄이 서는 회는 **줄상자를 잃는 배율(124%)에서 언제나 두 줄 이상**이라
 * 붙는 자리가 실제로 있다(배율 1 고객은 비 1.60 이라 결함이 0개다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`conditionRegUnknownLineHeight.test.ts`).
 */
export const CONDITION_REG_UNKNOWN_LINE_HEIGHT = 16;

export default CONDITION_REG_UNKNOWN_LINE_HEIGHT;
