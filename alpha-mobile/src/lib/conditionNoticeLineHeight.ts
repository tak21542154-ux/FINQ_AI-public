/**
 * ★조건검색 맨 위 「매수추천이 아닙니다」 고지 줄의 줄 높이★
 *
 * 이 줄은 조건검색 화면을 열면 **결과보다 먼저** 맨 위에 서는 컴플라이언스 고지다
 * (`app/condition-search.tsx` `styles.noticeText` · 쓰는 자리 **한 곳** ::
 * `{!!notice && (<View style={styles.noticeBox}>…)}`).
 *
 * ★글귀는 화면이 짓지 않는다 — 서버가 준다★ `GET /api/condition` 응답의 `notice` 를
 * 그대로 그린다(`client.fetchConditions` → `setNotice(data.notice ?? '')`). 그 값은
 * 백엔드 `app/ai/condition_engine.DISCLAIMER` 한 곳에서만 나온다(라우트
 * `api/routes/condition_search.py:135` 가 그 상수를 실어 보낸다) ::
 *   「조건검색 결과는 매수추천이 아닙니다. 기술적 조건 충족 종목의 참고 목록이며,
 *    투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.」(82자)
 *
 * ★왜 이 줄이 고객 가치가 큰가★ 조건검색은 **종목 이름을 늘어놓는 화면**이다. 그
 * 목록이 추천이 아니라는 것, 손익 책임이 투자자에게 있다는 것을 말하는 자리가 화면에
 * 이 줄 하나뿐이다(CLAUDE.md 「수익보장·투자자문 표현 금지」가 지켜지는 자리다).
 * 뭉개져 안 읽히면 그 고지가 **없는 것과 같다** — 고객은 잡힌 종목을 「사라는 뜻」으로
 * 읽는다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 **fs 11(`FontSize.xs`) / lh 17**
 * (비 1.545)이라 145% 환산비가 **1.066** 이다. 잘리지는 않지만(1 위다) 한글
 * (Noto Sans KR)의 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다.
 * 배율로는 **119% 어름부터** 1.3 아래로 내려간다(17 / (11 × 1.19) = 1.299).
 *
 * ★안쪽 폭을 소스로 계산했다 — 300px★ 360dp 기기에서 ::
 *   360 − `ScrollView` `contentContainerStyle` 의 `padding: Spacing.lg`(12)×2 = **336**
 *   − `styles.noticeBox` 의 `padding: Spacing.md`(8)×2 = **320**
 *   − 나란히 선 `<Ionicons size={14}>` 의 14 − `noticeBox` 의 `gap: Spacing.sm`(6)
 *   = **300** (`noticeText` 는 `flex: 1` 이라 남는 폭을 전부 먹는다).
 * 위 `regUnknown`·`scanScopeNote` 와 달리 **336px 이 아니다** — `noticeBox` 는
 * `flexDirection: 'row'` 상자라 아이콘 폭·gap 까지 빠진다. 그래서 그 이름들과
 * 묶지 않았다.
 *
 * ★그 줄이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다★
 * 글귀를 **백엔드 상수에서 받아** `.ai-team/measure-wrap-lines.py` 로 쟀다
 * (300px · fs 11) :: 글자폭 646.0px — **100% 부터 3줄**, 130%·145% 는 4줄이다.
 * 즉 줄상자를 잃는 배율(119%)에서 이 고지는 **언제나 세 줄 이상**이라 붙는 자리가
 * 실제로 있다(배율 1 고객은 비 1.545 라 결함이 0개다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`conditionNoticeLineHeight.test.ts`).
 */
export const CONDITION_NOTICE_LINE_HEIGHT = 17;

export default CONDITION_NOTICE_LINE_HEIGHT;
