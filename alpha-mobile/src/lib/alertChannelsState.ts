// 「알림 채널 관리」 — «서버에서 읽어 온 값인가» 를 화면과 저장이 같이 본다.
// (순수 함수. 조회도 저장도 하지 않는다.)
//
// ★왜 필요한가(2026-09-30 · 소스로 셌다 · 추측 0건)★
//   `app/alert-channels.tsx` 의 `load()` 는 이랬다 ::
//
//     try  { const { data } = await api.getAlertChannels(); setChannels(data); }
//     catch (e) { Alert.alert('불러오기 실패', apiErrorText(e, …)); }
//     finally { setLoading(false); }
//
//   즉 조회가 실패하면 `channels` 는 `null` 인데 `loading` 만 내려가, 화면은
//   **세 카드를 그대로 그렸다.** 그 회에 고객이 읽는 것은 ::
//     · 디스코드·슬랙 스위치가 `enabled ?? false` → **「꺼짐」**
//     · `channels?.discord.webhook_set` 이 거짓이라 「등록된 webhook: …」 줄이
//       **0줄** → **「미등록」**
//   둘 다 **조회한 적 없는 사실**이다(§178 — 모르는 것을 단정했다).
//   (텔레그램 칸만은 `telegramChannelHint(undefined)` 가 「아직 읽지 못했습니다」
//    로 정직하게 말한다 — 앞 조각이 세워 둔 것이라 그 칸은 안 고친다.)
//
// ★그리고 그 거짓이 서버까지 가서 «고객의 등록을 지운다» — 이것이 진짜 손해다★
//   그 회에도 디스코드·슬랙 [등록/해제] 버튼은 `disabled={saving}` 뿐이라 **살아
//   있다.** 입력칸은 서버 값으로 채울 수 없는 자리(`webhook_preview` 는 가려진
//   미리보기다)라 언제나 빈 문자열에서 시작하고, 그래서 버튼에 그려지는 글자는
//   **「해제」** 다. 「미등록」 으로 읽은 고객이 그것을 한 번 누르면 ::
//
//     PUT /api/user/alert-channels { discord_webhook_url: '', discord_enabled: false }
//
//   백엔드(`app/api/routes/alert_channels.py:104`)는 이렇게 받는다 ::
//     url = body.discord_webhook_url.strip() or None
//     current_user.discord_webhook_url = url        # ← None 으로 **지워진다**
//     …                                            # enabled 도 False 로 내린다
//   즉 **실제로 등록돼 있던 webhook 이 사라지고 채널이 꺼진다.** 화면은 이어서
//   「저장 완료 / 디스코드 webhook 해제됨」 이라고 말한다. 고객은 지울 것이 있는
//   줄도 몰랐고, 그 뒤로 라이선스 만료 안내가 그 채널로 안 간다.
//
// ★`src/lib/pushPrefsState.ts` 와 **같은 부류의 결함**이고 같은 처방이다★
//   그 파일이 「알림 설정」 다섯 토글에서 적어 둔 규칙 그대로다 — 「못 읽은 값을
//   바탕으로 보낸 한 번이 … 덮어쓴다 · 누르게 두고 나중에 사과하는 것보다 막는
//   것이 싸다」. 어휘도 그 한 벌을 따라 쓴다(고지 → 잠금 → 그 자리에서 다시 읽기).
//
// ★여기서 «고치지» 않는 것★ 카드를 걷어내지 않는다. 텔레그램 칸의
//   [텔레그램 연동 하러 가기] 는 못 읽은 회에도 **고객이 할 수 있는 일**이고,
//   `/telegram-link` 로 가는 길은 설정 화면에도 있으니(`app/settings.tsx`) 없애서
//   얻을 것이 0건이다. 막는 것은 **쓰는 쪽**뿐이다.

import { apiErrorText } from './apiErrorText';

/**
 * 세 카드가 지금 **무엇을 그리고 있는가**.
 *
 * - `loading` — 아직 묻는 중. 이 화면은 그동안 스켈레톤이라 카드가 안 보인다.
 * - `known`   — 서버가 준 값을 그리고 있다. 이때만 저장해도 안전하다.
 * - `failed`  — 못 읽었다. 보이는 「꺼짐 · 미등록」 은 고객의 설정이 아니다.
 */
export type AlertChannelsReadState = 'loading' | 'known' | 'failed';

/** 다시 읽기 버튼에 적히는 이름. ★고지와 버튼이 어긋나지 않게 한 벌을 쓴다★ */
export const ALERT_CHANNELS_RELOAD_LABEL = '알림 채널 다시 읽기';

export interface AlertChannelsLoadOutcome {
  /** 조회를 마친 뒤 화면이 **손에 들고 있는** 채널 설정이 있는가 */
  hasChannels: boolean;
  /** 이번 조회가 던진 값. 성공했으면 `null`·`undefined` */
  error: unknown;
}

/**
 * 조회 한 번이 끝난 뒤의 상태.
 *
 * ★플래그보다 데이터가 우선★ 이 화면은 포커스마다 다시 읽는다
 * (`useFocusEffect` — 연동하고 돌아온 고객이 「미등록」 을 다시 보지 않게 하려고
 * 앞 조각이 걸었다). 그 되읽기가 한 번 넘어졌다고 **이미 서버에서 받아 둔 진짜
 * 값**을 「못 읽음」 으로 되돌리면, 막는 쪽으로 틀려 고객이 webhook 을 못 고친다.
 * 그래서 손에 값이 있으면 `known` 으로 남는다 — 그 값은 실제로 서버가 준 것이다.
 * (`src/lib/venuesState.ts` 가 거래소 표에 적어 둔 것과 같은 규칙이다.)
 */
export function alertChannelsReadStateAfterLoad(
  outcome: AlertChannelsLoadOutcome,
): AlertChannelsReadState {
  if (outcome.error === null || outcome.error === undefined) return 'known';
  return outcome.hasChannels ? 'known' : 'failed';
}

/**
 * webhook 등록·해제·토글·테스트 발송을 **누를 수 있게 둘 것인가.**
 *
 * ★`known` 일 때만 참이다★ 못 읽은 회의 한 번이 고객의 등록을 지운다(위 머리말).
 */
export function canEditAlertChannels(state: AlertChannelsReadState): boolean {
  return state === 'known';
}

/**
 * 카드 위에 서는 고지. 할 말이 없으면 `null`(= 평소에는 한 줄도 늘지 않는다).
 *
 * ★지어내지 않는다(§178)★ 사유가 없으면 사유 괄호를 붙이지 않는다.
 * 「보이는 것이 내 설정이 아니다」 를 **먼저** 말하고, 그다음에 「지워질 수 있어
 * 막아 두었다」 를 말한다 — 고객이 가장 먼저 알아야 할 것이 그 순서다.
 */
export function alertChannelsUnknownNote(
  state: AlertChannelsReadState,
  err?: unknown,
): string | null {
  if (state !== 'failed') return null;
  const reason = err === undefined ? '' : apiErrorText(err, '').trim();
  const head =
    '아래 채널 상태는 서버에서 읽어 온 값이 아닙니다 — 조회에 실패했습니다. ' +
    '이미 등록해 둔 webhook 이 「미등록」 으로 보일 수 있어, ' +
    `실수로 지워지지 않도록 등록·해제·테스트를 막아 두었습니다. 아래 「${ALERT_CHANNELS_RELOAD_LABEL}」를 누르면 다시 읽습니다.`;
  return reason ? `${head} (사유: ${reason})` : head;
}

/**
 * 다시 읽기 버튼을 **내놓을 것인가.**
 *
 * ★평소에는 한 줄도 늘지 않는다★ 읽힌 회에 버튼을 두면 고객은 무엇이 잘못됐나
 * 싶어 누르게 된다. (`loading` 은 아직 답을 기다리는 중이라 누를 것이 없다.)
 */
export function shouldOfferAlertChannelsReload(state: AlertChannelsReadState): boolean {
  return state === 'failed';
}

/** 다시 읽는 중에는 재탭을 막고 있음을 버튼 글자로 알린다. */
export function alertChannelsReloadLabel(busy: boolean): string {
  return busy ? '다시 읽는 중…' : ALERT_CHANNELS_RELOAD_LABEL;
}
