/**
 * ★「조건 감시·기록은 되지만 주문 전송만 안 된다」 — 그 한 상자의 줄 높이★
 *
 * 예약매매 등록 폼(`app/scheduled-new.tsx`)이 **국내 선물·옵션 계좌를 고른** 고객에게
 * 폼을 채우기 전에 세우는 ⚠ 상자다(`noOrderBox`/`noOrderText` ·
 * `scheduledFormLiveOrderBlockedNotice(selected?.asset_class)`).
 *
 * ★이 한 자리가 왜 값이 큰가★ 이 화면은 국내 선물·옵션이어도 **버튼을 하나도 막지
 * 않는다**(화면 주석이 그 이유를 적어 뒀다 — 등록도 조건 감시·기록도 실제로 되므로
 * 막으면 되는 일까지 못 하게 하는 것이 된다). 그래서 고객 눈에는 «다른 자산군과
 * 똑같이 등록되는 화면» 이고, **주문만 안 나간다**는 사실을 말하는 줄은 이 한 자리뿐
 * 이다. 여기가 붙어 읽히면 고객은 주문이 나갈 줄 알고 조건을 걸어 두고 **기다린다** —
 * 조건이 맞아도 체결내역에 아무것도 안 남는데, 그 사실을 등록 뒤에야 알게 된다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — **fs 11 / lh 17**(비 1.5455)이라
 * 145% 환산비가 **1.066** 이다. 글자가 줄상자를 넘지는 않지만 한글(Noto Sans KR)의
 * 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로 보면
 * **119% 어름부터** 1.3 아래로 내려간다(17 / (11 × 1.1888) = 1.30 · 115% 는 1.3439 로
 * 아직 넉넉하다 — 시험이 양쪽을 다 못 박는다).
 *
 * ★한 줄뿐인 자리가 아니다 — 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글이 서는 안쪽 폭 **306px**(360dp − `container` paddingHorizontal 14×2 −
 * `noOrderBox` paddingHorizontal 12×2 − borderWidth 1×2). 화면이 내는 그 문장 그대로
 * 쟀다(⚠ 를 포함해 151자 · 고정 문구라 이 한 벌뿐이고, 글귀를 0글자 지어냈다) ::
 *   · 100% — 글자폭 1198px · **4~5줄**
 *   · 115% — 글자폭 1453px · **5~6줄**
 *   · 130% — 글자폭 1564px · **6줄**
 *   · 145% — 글자폭 1821px · **7줄**
 * 배율 1 에서 이미 네 줄이 넘고 145% 에서 일곱 줄이다 — 붙는 자리가 여섯 군데 생긴다.
 *
 * ★다른 이름에 묶지 않았다★ 같은 폼의 `instAllDead`(fs 12 / lh 18 · 폭 304px ·
 * 상자 없음)와도, 같은 문구를 쓰는 `app/marketplace-detail.tsx` 의 `noOrderText`
 * (fs 10 / lh 17 · 폭·문장이 다르다 — `marketplaceLiveOrderBlockedNotice`)와도
 * 근거가 다르다. 근거가 다른 값을 한 이름에 묶으면 한쪽 근거로 다른 쪽이 조용히
 * 끌려간다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledNoOrderLineHeight.test.ts`).
 */
export const SCHEDULED_NO_ORDER_LINE_HEIGHT = 17;

export default SCHEDULED_NO_ORDER_LINE_HEIGHT;
