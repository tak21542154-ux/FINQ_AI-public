/**
 * ★AI 포착 종목 간편 등록 모달(`app/ai-picks.tsx`)의 「법적 동의」 두 자리의 줄 높이★
 *
 * 이 둘은 고객이 **자기 돈으로 실제 주문이 나가는 것에 동의하기 직전** 읽는 말이다.
 * 체크하면 폰은 `consent_accepted: true` 와 서명을 보내고, 백엔드는 그 문구를
 * `user_consent_text` 로 **감사 추적에 영속**한다(`scheduled_strategy.py:1151`) ::
 *   · `consentText` — 문서 칸 본문. 서버 상수 한 벌(`LEGAL_CONSENT_TEXT`)이고
 *     이웃 화면(`app/scheduled-new.tsx`)이 읽는 것과 **같은 문서**다.
 *   · `consentFailText` — 문서를 못 읽은 회에 그 사유를 적는 줄(`CONSENT_EMPTY_NOTE` ·
 *     `apiErrorText`). **읽지 않은 문서에 동의를 못 받는 이유**를 말하는 자리다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 두 자리 다 **fs 11(`FontSize.xs`) / lh 16** 이라
 * 비가 **1.4545** 고 145% 환산비는 **1.003** 이다 — 한글(Noto Sans KR)의 자연 줄상자
 * 1.3 에 145% 에서 거의 닿아 윗줄 받침과 아랫줄 첫 획이 붙는다.
 *
 * ★`SCHEDULED_CONSENT_LINE_HEIGHTS` 에 묶지 않았다★ 같은 서버 문서를 그리지만 근거가
 * 다른 값이다 — 저쪽은 fs 12 / lh 18(비 1.50)이고 상자 폭도 다르다. 근거가 다른 값을
 * 한 이름에 묶으면 한쪽이 바뀔 때 다른 쪽이 조용히 끌려간다.
 *
 * ★폭을 소스로 셌다(2026-09-28 · 추측 0건)★ 이 상자는 `container` 가 아니라 **모달
 * 시트 안**이다(`modalScrim` → `modalSheet` → `ScrollView` → `consentBox`) ::
 *   · 문서 칸 안쪽 **310px** = 360dp − `modalSheet` paddingHorizontal 12×2
 *     − `consentBox` 테두리 1×2 − `consentBox` padding(`Spacing.lg` 12)×2
 *   · 실패 상자 안쪽 **292px** = 310 − `consentFailBox` 테두리 1×2 − padding 8×2
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 판정 함수·서버 상수가 내는 문장을 그대로 넣어 쟀다(글귀를 지어내지 않았다).
 * 안드로이드 기준(`char`) ::
 *   · 동의 문서 본문(182자 · 310px) — 100% **5줄** · 115% 6줄 · 130% 7줄 · **145% 8줄**
 *   · 「서버가 동의 문구를 비워서 보냈습니다 …」(47자 · 292px) — 100% 2줄 · 145% 2~3줄
 *   · 「서버에 연결하지 못했습니다 — …」(63자 · 292px) — 100% 2줄 · **145% 3줄**
 *
 * ★★`consentPending` 을 「한 줄뿐이라 고칠 결함이 0개」라며 뺐던 것이 **틀렸다**★★
 * (2026-09-30 되쟀다 — `_measure_cnspend.cjs` · Chromium 실측). 줄 수는 맞았다(네 배율
 * 다 1줄이다). 결론이 틀렸다 — «한 줄뿐이면 0픽셀» 은 lh 가 **자연 줄상자보다 좁지
 * 않을 때만** 참이다(조각 `ᵈʳᵛ-ᵖʷᶜʰᵈᵒⁿᵉˡʰ` · `f0fc316e6` 가 수로 보인 꼴이다).
 * fs 11 의 자연 줄상자는 `16·19·21·24`(폭 310·200 두 폭에서 같다 — 폭과 무관하다)인데
 * 맨 값 16 은 배율을 안 따라가므로 **보이는 그 한 줄이 위아래로 깎였다** ::
 *   100% 성함 · 115% **−3px** · 130% **−5px** · 145% **−8px**
 * ★고친 뒤 남는 깎임(§178 — 0 이라고 적지 않는다)★ `scaledLineHeight` 가 내는 값이
 * `16·18·21·23` 이라 115%·145% 에 **−1px** 이 남는다. 밑수가 1.4545 라 `Math.round` 의
 * 내림을 못 채우는 것이다(밑수 1.4615·1.5000 자리는 0px 까지 간다 — `f0fc316e6`).
 * 그래도 −8px 이 −1px 이 되므로 「받침이 잘려 못 읽는다」가 「빽빽하다」로 내려온다.
 *
 * ★이 자리가 안 읽히면 고객이 잃는 것★ 동의 문서가 아직 안 온 회에 **문서 칸에 서는
 * 유일한 글**이다. 깎여서 못 읽으면 고객은 빈 상자를 보고 「왜 [동의] 가 안 눌리나」를
 * 모른 채 모달을 닫는다 — ★그 회에는 등록이 아예 안 된다★(`canAccept === false`).
 *
 * ★두 값을 하나로 합치지 않았다★ 지금은 둘 다 16 이지만 두 상자는 폭도(310 vs 292)
 * 글자 색도 다르다(`textMuted` vs `error`) — 자리마다 따로 들고 간다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`aiPicksConsentLineHeight.test.ts`).
 */
export const AI_PICKS_CONSENT_LINE_HEIGHTS = {
  /** 문서 칸 본문 — fs 11 · 폭 310px. 100% 에 이미 5줄 · 145% 8줄. */
  consentText: 16,
  /** 문서를 못 읽은 사유 — fs 11 · 폭 292px. */
  consentFailText: 16,
  /** 「동의 문구 로딩 중...」 — fs 11 · 폭 310px. 네 배율 다 1줄이지만 115% 부터 깎였다. */
  consentPending: 16,
} as const;

export default AI_PICKS_CONSENT_LINE_HEIGHTS;
