/**
 * ★앱이 멈춘 화면에서 고객이 읽는 «사유 한 줄»의 줄 높이 — 한 화면 한 자리★
 *
 * 이 줄은 `src/ui/AppErrorBoundary.tsx` 의 `reason` 이다. expo-router 가 잡은 오류를
 * 고객 말로 옮긴 **단 한 문장**이고(`appCrashNotice.crashReason`), 이 화면에서
 * «무엇 때문에 멈췄는가»를 말하는 자리는 여기뿐이다 — 나머지 줄은 「매매는 계속된다」·
 * 「되풀이 횟수」·「보고서를 붙여 달라」는 **안내**다. 그래서 이 줄이 잘리면 고객은
 * 「앱이 멈췄습니다」만 읽고, 게시판에 적을 말도 「그냥 안 됩니다」로 되돌아간다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). `.ai-team/measure-lineheight-ratio.py` 로 셌다 ::
 *   · `reason` — fs 14 / lh 20(비 1.43) → 145% 환산비 **0.985**
 * 줄 높이가 글자(20.3)보다 작아져 위아래가 잘린다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 비만 낮고 한 줄뿐인 자리(로고·별표)는 고칠 결함이 0개다. 이 줄은 `numberOfLines` 가
 * 없어 사유 길이만큼 늘어난다. 360dp 기기의 이 줄 안쪽 320px(화면 360 − `body` 좌우
 * 여백 20×2)에서 **화면이 실제로 그리는 사유 문장**을 재니 이랬다 ::
 *   · `NETWORK_FAIL_TEXT`(「서버에 연결하지 못했습니다 — … 잠시 후 다시 시도해 주세요.」)
 *     — 네 배율 다 **3줄**
 *   · `NOT_LOGGED_IN_ACTION_TEXT`(「로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요.」)
 *     — 네 배율 다 **2줄**
 *   · RN 원문 사유(보기 `Cannot read property 'symbol' of undefined`)
 *     — 100·115% 1줄 · **130%부터 2줄**
 * 즉 고객이 가장 흔히 보는 두 사유는 배율과 무관하게 여러 줄이다.
 *
 * ★상태코드만 온 회는 한 줄이다★ `서버에서 오류가 돌아왔습니다 (503)` 은 네 배율 다
 * 1줄이라 그 회에는 고칠 결함이 0개다 — 그래도 같은 줄이므로 함께 키운다(줄이 하나면
 * 줄 높이를 키워도 잘릴 것이 없다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`crashReasonLineHeight.test.ts`). `INFO_ROW_NOTE_LINE_HEIGHTS` 가 먼저 쓴 수 그대로다.
 */
export const CRASH_REASON_LINE_HEIGHTS = {
  reason: 20,
} as const;

export default CRASH_REASON_LINE_HEIGHTS;
