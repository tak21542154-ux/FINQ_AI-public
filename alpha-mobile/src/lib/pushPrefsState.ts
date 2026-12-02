// 「알림 설정」 다섯 토글 — «서버에서 읽어 온 값인가» 를 화면과 저장이 같이 본다.
// (순수 함수. 조회도 저장도 하지 않는다.)
//
// ★왜 필요한가(2026-09-19 · 소스로 셌다 · 추측 0건)★
//   `app/settings.tsx` 는 다섯 토글의 초기값을 **하드코딩 기본값**으로 들고 있다
//   (`{execution:true, target:true, stop_loss:true, system:true, signal:true}`).
//   `loadSettings()` 의 `GET /api/push/preferences` 가 실패하면 종전에는
//   `catch { /* 기본값 유지 */ }` 한 줄이라 화면이 **그 기본값을 그대로 그렸고**,
//   고객은 그것을 «내 설정» 으로 읽었다. 조회한 적 없는 것을 사실처럼 말한 것이다(§178).
//
// ★그리고 그 거짓이 서버까지 갔다 — 이것이 진짜 손해다★
//   `PUT /api/push/preferences` 는 **다섯을 통째로 덮어쓴다**
//   (`alpha-backend/app/api/routes/push.py:340` — `prefs = dict(DEFAULT_PREFS)` 에서
//   시작해 받은 키만 얹는다). 그런데 화면의 토글 핸들러는
//   `{ ...pushCategories, [key]: value }` 를 보낸다. 즉 **조회가 실패한 회에 토글을
//   하나만 눌러도, 나머지 넷이 「기본값(전부 켬)」 으로 서버에 적힌다.**
//   지난달에 「체결 알림」 을 끈 고객이 지하철에서 설정을 열어 「손절 알림」 하나만
//   끄면, 끈 적 없는 「체결 알림」 이 **말없이 다시 켜진다.**
//
// ★저장 실패도 말없이 되돌리고 있었다★ `catch { setPushCategories(pushCategories) }`
//   한 줄뿐이라, 고객은 껐다고 믿고 화면을 떠난다. 서버 값은 그대로다.
//
// ★여기서 «고치지» 않는 것★ 기본값 자체는 그대로 둔다 — 조회에 성공하면 서버 값이
//   덮으므로 그 값이 보이는 것은 실패한 회뿐이고, 그 회는 아래 고지가 **보이는 값이
//   내 설정이 아님**을 말한다. 값을 지우고 빈 토글을 그리는 것은 Switch 가 못 하는 일이다.

import { apiErrorText } from './apiErrorText';
import { PUSH_RELOAD_LABEL } from './pushReload';
import { instanceFillSideLabel } from './instanceFills';

/**
 * 「알림 설정」 첫 토글의 이름.
 *
 * ★왜 뽑았나(2026-10-02 · 소스로 셌다 · 추측 0건)★ 이 토글만 ★영문 내부 값★ 으로
 * 괄호를 채우고 있었다 — `app/settings.tsx` 가 `label="체결 알림 (BUY/SELL)"` 이었다.
 * `BUY`·`SELL` 은 백엔드 감사기록(`_audit_real_order`)이 적는 값 그대로이고, 같은
 * 섹션의 형제 넷은 전부 한글이다(「목표 도달 알림」·「손절 알림」·「시스템 알림」·
 * 「AI 신호 알림」). 2026-09-16 에 죽은 토글 한 벌을 걷어낼 때 이 괄호만 살아남았다
 * (`settingsScreenSurface.test.ts` 머리말의 그 표 오른쪽 칸).
 *
 * ★낱말을 지어내지 않았다 — 제품이 이미 쓰는 이름을 **엮어** 쓴다★
 * 「매수」·「매도」 는 계좌 「체결」 표의 「구분」 칸이 쓰는 그 글자다
 * (`instanceFillSideLabel`). 같은 체결을 두 이름으로 부르지 않게 손으로 적지 않고
 * 그 함수에서 받아 온다(사본 0곳).
 *
 * ★괄호·빗금은 한 글자도 안 바꿨다★ 바꾼 것은 괄호 **안의 두 낱말**뿐이다.
 * ★재서 바꿨다 — 고객이 잃는 칸이 0개다★ `.ai-team/measure-wrap-lines.py 215 16 …`
 * (폭 215px = 360 − 섹션 여백 16×2 − 줄 패딩 16×2 − 아이콘 20 − 아이콘 여백 10 −
 * Switch 51 · fs 16 = `FontSize.lg` · 배율 100·115·130·145% 전수) ::
 * 종전 16자 148.0px → 지금 13자 142.0px · 네 배율 다 **1줄**(전후 같다).
 * 글자가 짧아지는 방향이라 줄이 늘어날 수가 없다.
 */
export const PUSH_EXECUTION_CATEGORY_LABEL =
  `체결 알림 (${instanceFillSideLabel('buy')}/${instanceFillSideLabel('sell')})`;

/**
 * 다섯 토글이 지금 **무엇을 그리고 있는가**.
 *
 * - `loading` — 아직 묻는 중. 이 화면은 그동안 스켈레톤이라 토글이 안 보인다.
 * - `known`   — 서버가 준 값을 그리고 있다. 이때만 저장해도 안전하다.
 * - `failed`  — 못 읽었다. 보이는 것은 **하드코딩 기본값**이지 고객의 설정이 아니다.
 */
export type PushPrefsState = 'loading' | 'known' | 'failed';

/**
 * 토글을 **누를 수 있게 둘 것인가.**
 *
 * ★`known` 일 때만 참이다★ 못 읽은 값을 바탕으로 보낸 한 번이 나머지 넷을
 * 기본값으로 덮어쓴다(위 머리말). 누르게 두고 나중에 사과하는 것보다 막는 것이 싸다.
 */
export function canTogglePushCategories(state: PushPrefsState): boolean {
  return state === 'known';
}

/**
 * 토글 위에 서는 고지. 할 말이 없으면 `null`(= 평소에는 한 줄도 늘지 않는다).
 *
 * ★지어내지 않는다(§178)★ 사유가 없으면 사유 괄호를 붙이지 않는다.
 * 「기본값을 그렸다」 고 **먼저** 말한다 — 고객이 가장 먼저 알아야 할 것이 그것이다.
 *
 * ★다시 읽는 법은 «화면 안에 있는 것» 을 적는다★ 종전에는 「이 화면을 나갔다 다시
 * 열면 다시 읽습니다」 였다. 참이었지만 고객을 한 번 더 걷게 하는 길이었고, 이제
 * 같은 섹션에 그 자리에서 다시 읽는 버튼이 선다(`pushReload.ts`).
 */
export function pushPrefsUnknownNote(state: PushPrefsState, err?: unknown): string | null {
  if (state !== 'failed') return null;
  const reason = err === undefined ? '' : apiErrorText(err, '').trim();
  const head =
    '아래 다섯 값은 서버에서 읽어 온 설정이 아닙니다 — 조회에 실패해 기본값을 그린 것입니다. ' +
    `잘못 덮어쓰지 않도록 저장을 막아 두었습니다. 아래 「${PUSH_RELOAD_LABEL}」를 누르면 다시 읽습니다.`;
  return reason ? `${head} (사유: ${reason})` : head;
}

/**
 * 저장이 실패했을 때 띄우는 알림창 문구.
 *
 * ★되돌렸다는 사실을 적는다★ 화면은 눌리기 전 값으로 돌아가는데, 그 말을 안 하면
 * 고객은 **자기가 잘못 눌렀다**고 읽는다. 서버 값이 그대로임도 함께 말한다.
 */
export function pushPrefsSaveFailAlert(err: unknown): { title: string; body: string } {
  const reason = apiErrorText(err, '').trim();
  const base =
    '알림 설정을 저장하지 못했습니다. 서버의 값은 그대로이고, 화면도 누르기 전으로 되돌렸습니다.';
  return {
    title: '저장하지 못했습니다',
    body: reason ? `${base}\n\n(사유: ${reason})` : base,
  };
}
