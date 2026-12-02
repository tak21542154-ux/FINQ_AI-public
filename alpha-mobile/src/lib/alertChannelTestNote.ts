// 「알림 채널 관리」의 [활성화된 채널로 테스트 메시지 발송] 결과 한 벌.
//
// ★종전에 무슨 거짓말을 했나(2026-09-27 · 조각 ᵈʳᵛ-ᵃᶜᵗˢᵗ · 소스로 셌다 · 추측 0건)★
// `app/alert-channels.tsx` 의 `sendTest` 는 서버가 한 채널도 시도하지 않은 회
// (`channels_tried` 가 빈 배열)에 **언제나 같은 한 줄**을 적었다 ::
//   「활성화된 채널이 없습니다. 먼저 채널을 등록하세요.」
// 그런데 그 회의 절반은 **이미 등록되어 있다.** 서버가 시도하는 조건은
// `enabled && (chat_id|webhook)`(`app/services/alert_fanout.py:70·100·113`)이므로,
// 등록은 멀쩡한데 **스위치만 꺼 둔** 고객도 그 빈 배열을 받는다. 그 고객은 바로
// 위 칸에서 「등록된 webhook: …」 과 「연동됨」 을 읽고 있으면서 같은
// 화면에서 「먼저 채널을 등록하세요」 를 듣는다 — 한 화면이 서로 다른 말을 했다.
// ★그리고 채널 이름이 영문 id 였다★ 시도·성공 줄은 서버가 준 `telegram`·
// `discord`·`slack` 을 그대로 이어 붙였다. 화면에 그려지는 이름은 「텔레그램」·
// 「디스코드」·「슬랙」 이라, 고객이 읽은 이름을 화면에서 찾을 수 없었다.
//
// ★새 어휘를 최소로 지었다★ 채널 이름 셋은 그 화면의 카드 제목 글자 그대로이고
// (`app/alert-channels.tsx` — `styles.cardTitle`), 스위치는 그 카드에 **실제로
// 서 있는** 손잡이다. 없는 자리를 짚지 않는다.
// ★실패 «사유» 가 이제 온다(2026-10-02 · BACKLOG ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵ — 그 자리를 닫았다)★
// 종전에는 실패한 채널 **이름만** 적고 아래에 이렇게 썼다 ::
//   「실패한 까닭은 서버가 알려주지 않아 이 화면에서는 알 수 없습니다.
//    잠시 후 다시 시도해주세요.」
// 거짓은 아니었지만 **막다른 길**이었다 — ★디스코드는 webhook 을 지우면 404 를
// 준다★ 그 회의 고객은 「잠시 후 다시」를 몇 번이고 되풀이했고, 그 채널로 오는
// 「라이선스 만료 안내」(이 통로로 실제로 오는 단 하나)를 못 받은 채 이용이 끊겼다.
// 이제 백엔드가 `channel_reasons` 에 **상태 코드로 아는 회만** 한 줄로 싣는다
// (`alert_fanout.notify_user` → `channel_fail_reason`).
// ★모르는 것은 여전히 말하지 않는다(§178)★ 그 칸에 없는 채널은 종전 글자 그대로
// 「서버가 알려주지 않아 … 알 수 없습니다」 다 — 사유를 **한 글자도 지어내지 않는다.**

import type { AlertChannels, AlertChannelStatus, AlertTestResult } from '../api/client';

/** 서버가 쓰는 채널 키. `channels_tried`·`channels_ok` 의 원소다. */
export type AlertChannelKey = 'telegram' | 'discord' | 'slack';

export const ALERT_CHANNEL_KEYS: AlertChannelKey[] = ['telegram', 'discord', 'slack'];

/**
 * 「알림 채널 관리」 화면의 카드 제목에 **그려지는 글자**.
 * 서버가 주는 영문 키를 고객이 화면에서 찾을 수 있는 이름으로 바꾼다.
 */
export const ALERT_CHANNEL_LABEL: Record<AlertChannelKey, string> = {
  telegram: '텔레그램',
  discord: '디스코드',
  slack: '슬랙',
};

/** 영문 키를 화면 이름으로. 모르는 키는 **버리지 않고** 그대로 적는다(§178). */
export function alertChannelLabel(key: string): string {
  return ALERT_CHANNEL_LABEL[key as AlertChannelKey] ?? key;
}

/** 그 채널이 «등록되어 있는가» — 텔레그램은 chat_id · 나머지는 webhook 이다. */
function isRegistered(key: AlertChannelKey, st: AlertChannelStatus | undefined): boolean | null {
  if (!st) return null;
  const raw = key === 'telegram' ? st.chat_id_set : st.webhook_set;
  return typeof raw === 'boolean' ? raw : null;
}

export type AlertChannelTestNote = {
  /** `Alert.alert` 첫 인자. */
  title: string;
  /** `Alert.alert` 둘째 인자. 줄바꿈으로 이어 붙인 본문. */
  body: string;
};

/** 한 통도 안 나간 회에 채널 하나를 두고 적을 줄. 모르면 `null`(아무 말도 안 한다). */
export function untriedChannelLine(
  key: AlertChannelKey,
  st: AlertChannelStatus | undefined,
): string | null {
  const name = ALERT_CHANNEL_LABEL[key];
  const registered = isRegistered(key, st);
  if (registered === null) return null;          // 못 읽었다 — 단정하지 않는다
  if (!registered) return `· 「${name}」 — 아직 등록되지 않았습니다.`;
  if (st && !st.enabled) {
    return `· 「${name}」 — 등록되어 있지만 스위치가 꺼져 있습니다. 위 「${name}」 스위치를 켜고 다시 시도해주세요.`;
  }
  // 등록도 됐고 화면 스위치도 켜져 있는데 서버가 시도하지 않았다 — 두 사실만 적는다.
  return `· 「${name}」 — 화면에는 켜져 있는데 서버는 시도하지 않았습니다. 이 화면을 다시 불러온 뒤 시도해주세요.`;
}

/**
 * [테스트 메시지 발송] 을 누른 뒤 띄울 말.
 *
 * @param channels 화면이 들고 있는 채널 설정. 아직 못 읽었으면 `null` — 그 회는
 *   **어느 채널이 꺼져 있는지 말하지 않는다**(모르는 것을 단정하지 않는다).
 * @param result 서버 응답의 `result`.
 */
export function alertChannelTestNote(
  channels: AlertChannels | null | undefined,
  result: AlertTestResult,
): AlertChannelTestNote {
  const tried = result.channels_tried ?? [];
  const ok = result.channels_ok ?? [];

  if (tried.length === 0) {
    const lines = ['보낼 수 있는 채널이 없어 한 통도 보내지 않았습니다.'];
    if (!channels) {
      lines.push('채널 설정을 아직 읽지 못해 어느 채널이 꺼져 있는지 말씀드릴 수 없습니다.');
    } else {
      for (const key of ALERT_CHANNEL_KEYS) {
        const line = untriedChannelLine(key, channels[key]);
        if (line) lines.push(line);
      }
    }
    return { title: '테스트', body: lines.join('\n') };
  }

  const failed = tried.filter((k) => !ok.includes(k));
  const lines = [`시도: ${tried.map(alertChannelLabel).join(', ')}`];
  lines.push(`성공: ${ok.length ? ok.map(alertChannelLabel).join(', ') : '없음'}`);
  if (failed.length > 0) {
    lines.push(`실패: ${failed.map(alertChannelLabel).join(', ')}`);
    const reasons = result.channel_reasons ?? {};
    // ★사유를 아는 채널은 그 한 줄을 그대로 적는다★ 글자는 서버가 지었다 —
    //   이 화면이 같은 뜻을 다시 지으면 한 고장이 두 가지로 읽힌다.
    const unknown: string[] = [];
    for (const key of failed) {
      const reason = reasons[key];
      if (reason) lines.push(`· 「${alertChannelLabel(key)}」 — ${reason}`);
      else unknown.push(key);
    }
    // ★사유를 모르는 채널만 종전 글자다★ 지어내지 않는다(§178). 셋 다 모르는 회는
    //   글자가 종전과 **한 글자도 다르지 않다**(시험이 그것을 센다).
    if (unknown.length > 0) {
      lines.push(
        unknown.length === failed.length
          ? '실패한 까닭은 서버가 알려주지 않아 이 화면에서는 알 수 없습니다. 잠시 후 다시 시도해주세요.'
          : `「${unknown.map(alertChannelLabel).join('」·「')}」 가 실패한 까닭은 서버가 알려주지 않아 이 화면에서는 알 수 없습니다. 잠시 후 다시 시도해주세요.`,
      );
    }
  }
  return { title: '테스트 결과', body: lines.join('\n') };
}
