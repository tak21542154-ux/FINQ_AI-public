// 텔레그램 chat_id 를 **어디서 등록하는지** — 화면과 분리한 이름 한 벌.
//
// ★종전에는 폰 어디에도 없는 이름을 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁷)★
// 「알림 채널 관리」(`app/alert-channels.tsx`)의 텔레그램 칸은 chat_id 가 없을 때
// 「⚠ chat_id 미등록. **설정 → 텔레그램 등록 화면**에서 먼저 등록하세요.」 라고 적었다.
// 그런데 폰에 「텔레그램 등록」 이라고 **그려지는 자리는 0곳이다**(`git grep` —
// 난 것은 이 문장 하나뿐). 실재하는 이름은 셋 다 「텔레그램 연동」 이다:
//   · 설정 화면의 줄    — `app/settings.tsx` 「텔레그램 연동 (6자리 코드)」
//   · 그 화면의 머리글  — `app/_layout.tsx` 의 `title: '텔레그램 연동'`
//   · 화면 자신의 이름  — `app/telegram-link.tsx`(6자리 코드를 봇에 보내는 그 길)
// ★`ᵈʳᵛ-o¹ᵃ`(「등급 비교」)·`ᵈʳᵛ-o¹ᵇ²`(「전략 화면」)·`ᵈʳᵛ-o¹ᵇ⁴`(「계좌 화면」)·
//  `ᵈʳᵛ-o¹ᵇ⁶`(「계좌 목록」)와 똑같은 꼴이다★
//
// ★«가서 찾아라» 가 아니라 «여기서 눌러라» 로 맺는다(`ᵈʳᵛ-o¹ᵇ⁶` 의 `'form'` 갈래)★
// 고객은 이미 알림 채널 화면에 서 있고, 그 화면에서 곧장 연동 화면으로 보낼 수
// 있다. 화면을 떠나 설정을 다시 뒤지게 할 이유가 없다 — 대신 «나중에 다시 오는 길»
// 을 알 수 있도록 자리 이름(`TELEGRAM_LINK_WHERE`)도 한 벌로 뽑아 둔다.

/** 설정 화면에 **그려지는 글자**(`app/_layout.tsx` 의 `title` · 홈 메뉴 줄). */
export const SETTINGS_SCREEN_TITLE = '설정';

/** 텔레그램 연동 화면이 **그리는 이름**(`app/_layout.tsx` 의 `title`). */
export const TELEGRAM_LINK_SCREEN_TITLE = '텔레그램 연동';

/** 설정 화면에서 그 화면으로 들어가는 줄에 **그려지는 글자**(`app/settings.tsx`). */
export const TELEGRAM_LINK_ROW_LABEL = `${TELEGRAM_LINK_SCREEN_TITLE} (6자리 코드)`;

/** 그 화면의 경로. 화면과 안내가 **같은 한 벌**을 쓰게 여기서만 적는다. */
export const TELEGRAM_LINK_ROUTE = '/telegram-link';

/**
 * 나중에 **다시 찾아올 자리** — 설정 화면의 그 줄.
 * ★없는 이름(「텔레그램 등록 화면」)을 짚지 않는다★ 위 상수들을 엮어 만들므로
 * 화면 글자를 고치면 안내도 같이 따라온다.
 */
export const TELEGRAM_LINK_WHERE = `「${SETTINGS_SCREEN_TITLE}」 › 「${TELEGRAM_LINK_ROW_LABEL}」`;

/** 이 화면에서 곧장 보내는 버튼에 그릴 글자. */
export const TELEGRAM_LINK_ACTION_LABEL = `${TELEGRAM_LINK_SCREEN_TITLE} 하러 가기`;

/**
 * ★이 «상태»를 제품이 부르는 이름 — 서버 칸 이름(`chat_id`)이 아니다★
 *
 * 종전에는 두 갈래가 「chat_id 등록됨」·「⚠ chat_id 미등록」 이라고 적었다. `chat_id` 는
 * 서버 응답의 칸 이름(`telegram.chat_id_set`)이지 고객이 고른 적도, 본 적도 없는 글자다 —
 * 그러면서 **같은 문장 안에서** 바로 「텔레그램 연동 하러 가기」 라고 한글로 말했다.
 * 같은 상태를 한 문장에서 두 이름으로 부른 것이다.
 *
 * ★낱말을 지어내지 않았다★ 이 상태의 이름은 제품에 이미 있다 ::
 *   · PC `components/modals/TelegramModal.tsx` 「✅ 텔레그램 연동됨」
 *   · 폰 설정 줄·머리글·화면 이름 셋 다 「텔레그램 연동」(위 상수들)
 * 그래서 「연동됨」·「미연동」 을 쓴다 — `미등록` 과 같은 «미-» 꼴을 그대로 두고 명사만
 * 제품의 것으로 바꾼 것이다.
 *
 * ★글자가 짧아진다 — 줄이 늘어날 수 없는 방향이다★
 * `.ai-team/measure-wrap-lines.py 310 11 …`(네 배율 전수) ::
 *   · «등록됨» 23자 159.0px → **15자 120.0px** · 네 배율 다 1줄(전후 같다)
 *   · «미등록» 102자 745.0px → **94자 706.0px** · 100% 3 · 115% word 4/char 3 ·
 *     130% 4 · 145% 4 — ★네 배율 다 전후 같은 줄 수다(늘어난 칸 0개)★
 */
export const TELEGRAM_LINKED_LABEL = '연동됨';
export const TELEGRAM_UNLINKED_LABEL = '미연동';

/** 누를 자리가 있는 회에만 채운다 — 없으면 화면은 글만 그린다. */
export type TelegramLinkAction = { label: string; route: string };

export type TelegramChannelHint = {
  text: string;
  action: TelegramLinkAction | null;
};

/**
 * 알림 채널 화면의 텔레그램 칸 안내.
 *
 * ★등록된 회에는 길안내를 0줄 적는다(§178)★ 할 일이 없는 고객에게 «어디로 가라»
 * 를 적으면 읽을 것만 늘어난다.
 *
 * @param chatIdSet 서버가 준 `telegram.chat_id_set`. 아직 못 읽은 회(`null`·
 *   `undefined`)는 **등록 안 된 것으로 보지 않는다** — 모르는 것을 «미등록» 이라
 *   단정하면 이미 등록한 고객에게 거짓말이 된다.
 */
export function telegramChannelHint(
  chatIdSet: boolean | null | undefined,
): TelegramChannelHint {
  if (chatIdSet === true) {
    return { text: `${TELEGRAM_LINKED_LABEL} — 토글로 켜기/끄기`, action: null };
  }
  if (chatIdSet === false) {
    return {
      text: `⚠ ${TELEGRAM_UNLINKED_LABEL} — 아래 [${TELEGRAM_LINK_ACTION_LABEL}] 를 누르면 6자리 코드로 연동합니다. 나중에는 ${TELEGRAM_LINK_WHERE} 에서도 들어갈 수 있습니다.`,
      action: { label: TELEGRAM_LINK_ACTION_LABEL, route: TELEGRAM_LINK_ROUTE },
    };
  }
  // 아직 못 읽었다 — 사실만 적고 보낼 자리도 같이 둔다(등록하러 가는 길은 늘 열려 있다).
  return {
    text: `연동 상태를 아직 읽지 못했습니다. ${TELEGRAM_LINK_WHERE} 에서 확인하실 수 있습니다.`,
    action: { label: TELEGRAM_LINK_ACTION_LABEL, route: TELEGRAM_LINK_ROUTE },
  };
}

/**
 * ★연동을 끝낸 고객이 읽는 완료 안내 — 여기도 서버 칸 이름이 적혀 있었다★
 *
 * 종전 `app/telegram-link.tsx` 는 이렇게 적었다 ::
 *   「이 계정에 텔레그램이 연결되어 있습니다 **(chat_id: 123456789)**.」
 * 두 결함이 한 자리에 겹쳐 있었다 ::
 *   ⑴ `chat_id` — 위 `TELEGRAM_LINKED_LABEL` 주석과 **같은** 서버 칸 이름이다. 고객이
 *      고른 적도, 본 적도 없는 글자다.
 *   ⑵ ★PC 가 가리는 값을 폰만 통째로 적었다★ PC `components/modals/TelegramModal.tsx`
 *      는 같은 값을 `maskChatId` 로 **뒤 4자리만**(「****6789」) 그린다. 폰은 아홉 자리를
 *      그대로 그렸다 — 어깨 너머로 보이는 화면에 식별자가 통째로 남는다.
 *
 * ★값을 아예 지우지 않았다 — 고객이 쓰는 값이다★ 이 카드 바로 아래 버튼이 「다른 계정으로
 * 다시 연동」 이다. 즉 이 줄은 «지금 붙어 있는 것이 **내가 생각한 그 텔레그램인가**» 를
 * 가리는 유일한 자리다. 뒤 4자리면 그 구별이 되므로 PC 와 **같은 꼴**로 맞췄다.
 *
 * ★낱말을 지어내지 않았다(새 제품 어휘 0개)★ 「텔레그램」·「계정」·「연결되어 있습니다」
 * 는 전부 **종전 그 문장에 이미 있던 낱말**이다. 서버 칸 이름만 걷어냈다.
 *
 * ★글자가 짧아진다 — 줄이 늘어날 수 없는 방향이다(재서 확인했다 · 짐작 0건)★
 * `.ai-team/measure-wrap-lines.py 310 12 …`(폭 310 = 360 − 패딩 12×2 − 카드 패딩 12×2
 *  − 테두리 1×2 · fs 12 · 배율 100·115·130·145% 전수 · word·char 전부 같았다) ::
 *   · 종전 43자 「… (chat_id: 123456789).」 313.0px → 100% **2줄** · 115% 2 · 130% 2 · 145% 2
 *   · 지금 31자 「이 계정에 텔레그램 ****6789가 연결되어 있습니다.」 249.0px →
 *     100% **1줄** · 115% **1줄** · 130% 2 · 145% 2
 *   ★두 배율(100·115%)에서 두 줄이 한 줄로 **펴진다** — 늘어난 칸 0개★
 *   · 값이 **없는** 회(「이 계정에 텔레그램이 연결되어 있습니다.」 22자)는 **한 글자도 안
 *     바꿨다** — 종전처럼 네 배율 다 1줄이다.
 * 130·145% 에 여전히 두 줄이 서므로 `TELEGRAM_LINK_LINE_HEIGHTS.linkedHint`(18) 는
 * 그대로 쓴다(한 글자도 안 바꿨다).
 */

/** PC `maskChatId` 와 **같은 규칙** — 뒤 4자리만 남긴다(짧으면 전부 가린다). */
export function maskTelegramChatId(chatId: string | null | undefined): string {
  if (!chatId) return '****';
  const s = String(chatId);
  return s.length <= 4 ? '****' : `****${s.slice(-4)}`;
}

/**
 * 연동 완료 카드의 안내 한 줄.
 *
 * @param chatId 서버가 준 `telegram_chat_id`. 못 받은 회(`null`)에는 **식별자 자리를
 *   아예 안 만든다** — 가린 값(「****」)만 적어 봐야 고객이 구별할 것이 0건이다(§178).
 */
export function telegramLinkedHint(chatId: string | null | undefined): string {
  if (!chatId) return '이 계정에 텔레그램이 연결되어 있습니다.';
  return `이 계정에 텔레그램 ${maskTelegramChatId(chatId)}가 연결되어 있습니다.`;
}
