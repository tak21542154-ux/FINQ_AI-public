/**
 * ★「봇이 왜 멈췄는가」 — 그 배너 세 자리의 줄 높이★
 *
 * 스나이퍼 화면(`app/(tabs)/sniper.tsx`)의 정지 배너 두 상자가 쓰는 값이다 ::
 *   · `haltedBanner`  — 지금 멈춰 있다(`sniperHaltNotice(snap)`)
 *   · `pastHaltBanner` — 서버가 재시작돼 실시간 상태가 사라진 뒤의 **마지막 사유**
 *     (`sniperLastHaltView(lastHalt)`)
 * 그 안의 `pastHaltHead`(머리 한 줄) · `haltedDetail`(무슨 일인지) ·
 * `haltedRaw`(켜진 시각 · 마지막 확인 시각 · 오늘 집계 · 남은 포지션 · 봇 원문)
 * 다섯 갈래가 전부 이 값이다.
 *
 * ★이 자리가 왜 값이 큰가★ 스나이퍼는 고객이 켜 두고 **보지 않는** 봇이다. 멈춘 것을
 * 고객이 아는 경로는 이 배너뿐이고, 이 배너가 말하는 것은 «멈췄다» 가 아니라
 * **«지금 거래소에 내 포지션이 열려 있는가»** 다 — 사유마다 청산을 하는 정지와 하지
 * 않는 정지가 갈리고(`sniperHaltNotice`), 서버가 내려간 자리는 **언제 내려갔는지조차
 * 모른다**(§178). 그 문장이 붙어 흐려지면 고객은 「어차피 정리됐겠지」로 읽고 거래소를
 * 열어 보지 않는다 — 손절·익절이 죽은 포지션이 그대로 남는다. 돈이 걸린 줄이다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 세 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — 전부 **fs 11(`FontSize.xs`) /
 * lh 17**(비 1.5455)이라 145% 환산비가 **1.066** 이다. 글자가 줄상자를 넘지는 않지만
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다.
 * 배율로 보면 **119% 어름부터** 1.3 아래로 내려간다(17 / (11 × 1.1888) = 1.30 ·
 * 115% 는 1.3439 로 아직 넉넉하다 — 시험이 양쪽을 다 못 박는다).
 *
 * ★한 줄뿐인 자리가 아니다 — 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 두 상자의 안쪽 폭이 **같은 314px** 이다(360dp − `marginHorizontal` Spacing.lg 12×2
 * − `paddingHorizontal` 10×2 − `borderWidth` 1×2 · `container` 에는 패딩이 없다).
 * 화면이 내는 그 문장 그대로 쟀다(글귀를 0글자 지어냈다) ::
 *   · `pastHaltHead` 머리(70자)            — 100% **2줄** · 130%~145% **3줄**
 *   · `haltedDetail` 청산 시도 갈래(210자) — 100% **6줄** · 145% **9줄**
 *   · `haltedDetail` 시작 실패 갈래(41자)  — 100% 1줄 · **115% 부터 2줄**
 *   · `haltedRaw` 켜진 시각(64자)          — 100% 2줄 · 145% **3줄**
 *   · `haltedRaw` 마지막 확인 시각(84자)   — 100% **3줄** · 145% **4줄**
 *   · `haltedRaw` 남은 포지션(50자)        — 100%~145% **2줄**
 *   · `haltedRaw` 봇 원문(71자)            — 100%~145% **2줄**
 * 가장 긴 갈래는 배율 1 에서 이미 여섯 줄이고 145% 에서 아홉 줄이다 — 붙는 자리가
 * 여덟 군데 생긴다. 게다가 이 상자는 여러 줄이 **한꺼번에** 선다(머리 + 제목 + 상세 +
 * 원문 넷) — 한 상자 안에서 붙는 자리가 열 곳을 넘는다.
 *
 * ★세 이름을 한 값으로 묶은 근거★ 글자 크기(11) · 줄 높이(17) · 글이 서는 폭(314px) ·
 * 그 문장을 짓는 함수(`sniperHaltNotice` → `sniperLastHaltView` 한 벌)가 **모두 같다**.
 * 색과 역할만 다르다(`textMuted` 머리·원문 vs `textSecondary` 상세) — 색은 줄 높이의
 * 근거가 아니다. 반대로 같은 배너의 제목 `haltedText`(fs 11 · **`lineHeight` 가 아예
 * 없다**)는 이 값이 아니다 — RN 기본 줄 높이는 배율을 따라가므로 고칠 결함이 0개다.
 *
 * ★다른 파일의 자리를 끌어오지 않았다★ 같은 화면의 `cfgFailText`·`venueDetail`·
 * `cfgDrift`·`cfgNote`·`cfgEdit`·`tradeLoadFailText` 도 fs 11 / lh 17 이지만 **상자와
 * 폭이 다르다**(`cfgCard` padding 10 · `venueBox` paddingHorizontal 8) — 근거가 다른
 * 값을 한 이름에 묶으면 한쪽 근거로 다른 쪽이 조용히 끌려간다. 그 자리는 따로 센다.
 * 같은 사유 문장을 쓰는 `lib/instanceBotRowNote`(계좌 목록 줄)도 폭·글자 크기가 달라
 * 여기 묶지 않았다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`sniperHaltLineHeight.test.ts`).
 */
export const SNIPER_HALT_LINE_HEIGHT = 17;

export default SNIPER_HALT_LINE_HEIGHT;
