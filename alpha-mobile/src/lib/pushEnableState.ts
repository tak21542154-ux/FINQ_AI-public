// 「이 기기에서 알림 받기」 — 상태·문구 규칙 (순수 함수. 발송도 등록도 하지 않는다.)
//
// ★왜 필요한가(실측)★ 폰 앱은 푸시 토큰을 **한 번도 서버에 등록하지 않는다** —
// 자동 등록을 하던 `usePushSetup()` 은 `app/_layout.tsx` 에서 시작 크래시 격리 목적으로
// 주석 처리돼 있고(그 판단은 그대로 둔다), 앱 어디에도 다른 등록 호출부가 없다
// (`registerTokenToServer` 호출부 = 그 훅 1곳뿐). 그런데 설정 화면은
// 「⚠ 등록된 단말 없음 — 앱 첫 실행 시 자동 등록되어야 합니다」라고 적어 두었다.
// **오지 않을 일을 기다리라고 말하는 자리**였다(§178). 그래서 고객이 직접 켤 수 있는
// 통로를 두고, 안 되면 **왜 안 되는지**를 그대로 적는다.
//
// ★§178 — 켜졌다고 말할 수 있는 것은 서버가 받아 준 때뿐이다★
// 권한만 얻고 토큰을 못 받았거나, 토큰은 받았는데 서버 등록이 실패했으면 그것은
// 실패다. 「곧 알림이 옵니다」류의 말은 성공 회차에만 쓴다.

import { apiErrorText } from './apiErrorText';

export type PushEnableReason =
  | 'ok'
  | 'unsupported'        // 이 빌드에 expo-notifications/expo-device 가 없다
  | 'simulator'          // 시뮬레이터·에뮬레이터는 실제 푸시를 못 받는다
  | 'permission_denied'  // 기기 알림 권한이 없다
  | 'token_failed'       // 기기 토큰(FCM/APNs)을 못 받았다
  | 'server_failed';     // 서버가 등록을 받아 주지 않았다

export interface PushEnableResult {
  ok: boolean;
  reason: PushEnableReason;
  /** 원인 문자열(서버·SDK 가 준 것 그대로). 없으면 지어내지 않는다. */
  detail?: string;
}

/** 사유별 설명. 고객이 **다음에 무엇을 하면 되는지**까지 적는다. */
const REASON_TEXT: Record<PushEnableReason, string> = {
  ok: '이 기기를 서버에 등록했습니다. 이제 앱을 꺼 두어도 알림이 옵니다.',
  unsupported: '이 앱 빌드에는 알림 기능이 들어 있지 않습니다. 최신 버전으로 업데이트해 주세요.',
  simulator: '시뮬레이터·에뮬레이터에서는 알림을 받을 수 없습니다. 실제 휴대폰에서 켜 주세요.',
  permission_denied:
    '휴대폰의 알림 권한이 꺼져 있습니다. 설정 › 앱 › 핀큐AI › 알림 에서 허용한 뒤 다시 눌러 주세요.',
  token_failed: '휴대폰에서 알림 토큰을 받지 못했습니다.',
  server_failed: '서버가 이 기기 등록을 받지 못했습니다.',
};

/** 누른 뒤 띄우는 알림창 문구. 실패를 성공처럼 적지 않는다. */
export function pushEnableAlert(result: PushEnableResult): { title: string; body: string } {
  const base = REASON_TEXT[result.reason] ?? '알림을 켜지 못했습니다.';
  const detail = (result.detail ?? '').trim();
  if (result.ok) {
    return { title: '알림을 켰습니다', body: base };
  }
  return {
    title: '알림을 켜지 못했습니다',
    // 원인이 있으면 그대로 붙인다 — 우리가 다듬어 지어내지 않는다.
    body: detail ? `${base}\n\n(원인: ${detail})` : base,
  };
}

/**
 * 고객이 직접 켜는 그 버튼의 **글자 한 벌**.
 *
 * ★화면과 안내가 같은 글자를 쓰게 한다★ 종전에는 `settings.tsx` 의 `ButtonRow`
 * 라벨과 아래 안내문이 **각자 글자를 들고** 있었다. 한쪽만 고치면 안내가 화면에
 * 없는 이름을 가리키게 된다(BACKLOG `ᵈʳᵛ-o¹ᵇ` 부류). 사본을 0곳으로 둔다.
 */
export const PUSH_ENABLE_LABEL = '이 기기에서 알림 받기';

/**
 * 그 버튼이 **어디에 서 있는지** 가리키는 말.
 *
 * ★실측(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ¹³)★ 이 안내를 그리는 `<Text>` 는
 * `app/settings.tsx` 에서 `ButtonRow`(그 버튼) **바로 다음 줄**에 선다.
 * 즉 버튼은 안내문의 **위**에 있다 — 종전 문구는 「아래」였고 그것은 거짓이었다.
 * 아래로 훑어 봐야 [알림 설정 다시 읽기](그것도 조건부다)와 「보안」 섹션뿐이다.
 */
export const PUSH_ENABLE_TARGET = `위 「${PUSH_ENABLE_LABEL}」`;

/** 버튼에 붙는 값 칸. 요청 중에는 재탭을 막고 있음을 알린다. */
export function pushEnableButtonValue(busy: boolean): string | undefined {
  return busy ? '등록 중…' : undefined;
}

/**
 * 단말 목록을 **물어보기는 했는가.**
 *
 * - `loading` — 아직 묻는 중(이 화면은 그동안 스켈레톤이라 이 줄이 안 보인다).
 * - `known`   — 서버 목록을 읽었다. `tokens` 는 서버가 센 값이다.
 * - `failed`  — 못 읽었다. **`tokens: 0` 은 「없다」 가 아니라 「모른다」 다.**
 */
export type PushTokensState = 'loading' | 'known' | 'failed';

/**
 * 단말 등록 상태 한 줄.
 * ★`tokens` 는 서버가 센 값이다★ 우리가 눌렀다는 사실이 아니라 서버 목록이 기준이다.
 *
 * ★못 물어본 회를 「없다」 고 말하지 않는다(§178)★ 종전에는 `GET /api/push/tokens`
 * 가 실패해도 화면이 `tokens: 0` 을 받아 **「이 기기는 알림을 받도록 등록되어 있지
 * 않습니다」** 라고 단정했다. 등록해 둔 고객에게 등록이 풀렸다고 말한 것이다.
 * `state: 'failed'` 인 회는 **모른다고 말하고 사유를 적는다.**
 */
export function pushDeviceStatusText(args: {
  tokens: number;
  platforms?: string[];
  last?: PushEnableResult | null;
  /** 목록 조회 결과. 안 주면 `known`(= 종전과 같은 말) 으로 본다. */
  state?: PushTokensState;
  /** 조회가 실패한 사유(서버·런타임이 준 것). 없으면 지어내지 않는다. */
  err?: unknown;
}): string {
  const tokens = Number.isFinite(args.tokens) ? Math.max(0, Math.trunc(args.tokens)) : 0;
  const platforms = (args.platforms ?? []).filter((p) => typeof p === 'string' && p.trim());
  const last = args.last ?? null;
  const tail = platforms.length ? ` — ${platforms.join(', ')}` : '';

  if (args.state === 'failed') {
    const reason = args.err === undefined ? '' : apiErrorText(args.err, '').trim();
    const why = reason ? ` (사유: ${reason})` : '';
    // 앞서 한 번 읽어 둔 목록이 있으면 버리지 않는다 — 다만 **언제 읽은 값인지**를 적는다.
    if (tokens > 0) {
      return `✓ ${tokens}개 단말 등록됨${tail} — 다만 방금은 목록을 다시 읽지 못해, 이 값은 마지막으로 읽었을 때의 것입니다.${why}`;
    }
    const head = '⚠ 등록된 단말 목록을 읽지 못했습니다 — 이 기기가 등록되어 있는지 알 수 없습니다.';
    if (last && last.ok) {
      return `${head} 방금 누른 등록은 서버가 받았습니다.${why}`;
    }
    if (last && !last.ok) {
      return `${head} 방금 누른 등록은 실패했습니다 — ${REASON_TEXT[last.reason] ?? '알 수 없는 사유'}${why}`;
    }
    return `${head}${why}`;
  }

  if (tokens > 0) {
    return `✓ ${tokens}개 단말 등록됨${tail}`;
  }
  if (last && last.ok) {
    // 서버는 받았다는데 목록에는 안 보인다 — 둘 다 사실대로 적는다.
    return '✓ 서버가 이 기기 등록을 받았습니다. 다만 단말 목록에는 아직 보이지 않습니다.';
  }
  if (last && !last.ok) {
    const why = REASON_TEXT[last.reason] ?? '알 수 없는 사유';
    return `⚠ 등록되지 않았습니다 — ${why}`;
  }
  // ★오지 않을 일을 기다리라고 하지 않는다★ 자동 등록은 지금 꺼져 있다.
  return `⚠ 이 기기는 알림을 받도록 등록되어 있지 않습니다. ${PUSH_ENABLE_TARGET}를 눌러 주세요.`;
}

// ── 「푸시 단말 재등록」 단추 — 그 이름도 그 안내도 거짓이었다 ──────────────────
//
// ★실측(2026-09-27 · 소스로 셌다 · 추측 0건)★ `app/settings.tsx` 의 그 단추는
// ⑴ `alpha_push_` 로 시작하는 AsyncStorage 키를 지우는데, **그 키를 쓰는 자리가
//    앱 어디에도 없다**(`git grep alpha_push_` → 지우는 그 줄 하나뿐). 즉 지워지는
//    개수는 **언제나 0** 이고, 고객은 「0개 푸시 키 초기화」라는 내부 용어를 읽었다.
// ⑵ 「앱 재시작 시 자동 재등록됩니다」를 **두 번** 말했는데, 자동 등록을 하던
//    `usePushSetup()` 은 `app/_layout.tsx:39` 에서 주석 처리돼 있다. 앱을 몇 번
//    다시 켜도 등록은 **안 일어난다.**
// ⑶ 서버에 이미 등록된 단말을 지우는 것도 아니다 — `/api/push/unregister` 류
//    라우트가 백엔드에 **0곳**이다.
//
// 즉 알림이 안 와서 이 단추를 찾아온 고객은 «지웠고 재시작하면 된다» 는 말을 듣고
// 앱을 다시 켜고, 또 아무것도 안 받고, 같은 단추를 또 누르게 돼 있었다.
// `pushDeviceStatusText` 머리말이 이미 고쳐 둔 「오지 않을 일을 기다리라고 말하는
// 자리」 그대로다(§178).
//
// ★새 어휘를 최소로 지었다★ 되는 길을 가리키는 말은 위 `PUSH_ENABLE_TARGET`
// **그 한 벌**을 쓴다 — 단추 이름이 바뀌어도 두 자리가 함께 움직인다.

/**
 * 그 단추의 이름 한 벌.
 *
 * ★「재등록」이라고 부르지 않는다★ 이 단추는 등록을 하지 않는다(위 ⑴~⑶).
 * 알림을 받으려는 고객이 이 이름에 끌려오면 그 회는 통째로 헛걸음이 된다 —
 * 등록하는 단추는 `PUSH_ENABLE_LABEL` 이고 그것은 「알림 설정」에 따로 서 있다.
 */
export const PUSH_RESET_LABEL = '이 폰의 알림 등록 기록 지우기';

/** 누르기 전 확인창. **재시작으로는 아무 일도 안 일어난다**는 것을 먼저 말한다. */
export function pushResetConfirm(): { title: string; body: string } {
  return {
    title: PUSH_RESET_LABEL,
    body:
      '이 폰에 남은 알림 등록 기록만 지웁니다. 서버에 등록된 단말은 지워지지 않습니다.\n\n' +
      `앱을 다시 켜도 등록은 자동으로 되지 않습니다 — 알림을 받으시려면 「알림 설정」의 ${PUSH_ENABLE_TARGET}를 눌러 주세요.`,
  };
}

/**
 * 지운 뒤 띄우는 창. **0건을 「했다」 로 적지 않는다(§178).**
 *
 * `cleared` 는 실제로 지운 키 수다(지금 구조에서는 늘 0이지만, 여기서 0을 가정하지
 * 않는다 — 나중에 그 키를 쓰는 자리가 생기면 이 문장이 그대로 맞아야 한다).
 */
export function pushResetDone(cleared: number): { title: string; body: string } {
  const n = Number.isFinite(cleared) ? Math.max(0, Math.trunc(cleared)) : 0;
  const head =
    n > 0
      ? `이 폰에 남아 있던 알림 등록 기록 ${n}건을 지웠습니다.`
      : '이 폰에는 지울 알림 등록 기록이 없었습니다.';
  return {
    title: n > 0 ? '지웠습니다' : '지울 것이 없었습니다',
    body:
      `${head} 서버에 등록된 단말은 그대로입니다.\n\n` +
      `앱을 다시 켜도 등록은 자동으로 되지 않습니다 — 알림을 받으시려면 「알림 설정」의 ${PUSH_ENABLE_TARGET}를 눌러 주세요.`,
  };
}
