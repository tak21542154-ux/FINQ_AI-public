/**
 * ★조건검색 0건 화면 밑의 「무엇을 훑었나」 줄의 줄 높이★
 *
 * 이 줄은 조건검색이 **0건으로 끝난 회**에, 그 스캔이 코인을 실제로 훑었을 때
 * (서버가 `coin_exchange` 를 에코한 회) 빈 상태 상자 바로 밑에 선다
 * (`app/condition-search.tsx` `styles.scanScopeNote` · 한 곳 ::
 * `{!!conditionScanScopeNote(result.coin_exchange) && <Text …>}`).
 * 적는 말은 `lib/conditionScanSource.conditionScanScopeNote` 가 만든다 ::
 *   「코인은 업비트 일봉으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에
 *    들지 않습니다.」
 *
 * ★왜 이 줄이 고객 가치가 큰가★ 바로 위 빈 상태는 「조건을 충족한 종목이 없습니다」
 * 라고만 적는다. 빗썸·코인원 계좌 고객의 조건검색도 **언제나 업비트 일봉**으로 돌고
 * (`condition_engine.COIN_CANDLE_EXCHANGE = "upbit"` — 요청에 거래소 칸이 없다),
 * 유니버스도 업비트 KRW 마켓이다. 그 사실을 말하는 줄이 이것 하나다 — 이 줄이
 * 뭉개지면 고객은 0건을 「그런 종목이 아예 없다」로 읽고 조건식을 계속 고친다(§178).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 **fs 10(`FontSize.xxs`) / lh 16**
 * (비 1.60)이라 145% 환산비가 **1.103** 이다. 잘리지는 않지만(1 위다) 한글
 * (Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다.
 * 배율로는 **124% 어름부터** 1.3 아래로 내려간다(16 / (10 × 1.24) = 1.290).
 *
 * ★안쪽 폭을 소스로 계산했다 — 336px★ 360dp 기기에서 360 − `ScrollView`
 * `contentContainerStyle` 의 `padding: Spacing.lg`(12)×2 다. 이 `<Text>` 는
 * 0건 조각(`{result.items.length === 0 ? (<>…</>) : …}`)의 직계 자식이고, 그 조각은
 * 결과 조각(`{!scanning && !scanError && result && (<>…</>)}`) → 스캔 조각
 * (`{(scanning || result || scanError) && (<>…</>)}`) → `ScrollView` 로 이어진다 —
 * **사이에 낀 상자가 0개다**(JSX 조상을 훑어 확인했다). 위 `scanPriceNote` 와 폭이
 * 같지만 **묶지 않았다** — 다른 상자로 옮겨 가면 한쪽만 틀린 채 조용히 따라간다.
 *
 * ★그 줄이 실제로 두 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다★
 * 글귀를 **함수를 실제로 불러** 받아 `.ai-team/measure-wrap-lines.py` 로 쟀다
 * (336px · fs 10) :: 49자 — 글자폭 357.0px 라 **100% 부터 이미 2줄**이고
 * 115%·130%·145% 도 2줄이다. 즉 **이 줄이 서는 회는 언제나** 두 줄이라 붙는 자리가
 * 실제로 있다(배율 1 고객은 비 1.60 이라 결함이 0개다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`conditionScanScopeNoteLineHeight.test.ts`).
 */
export const CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT = 16;

export default CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT;
