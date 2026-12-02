/**
 * 「웹훅 생성 완료」 화면이 ★다시 볼 수 없는 것★ 을 빠짐없이 세어 말하는 한 벌.
 *
 * ★무엇이 깨져 있었나(§178 — 전부 소스다 · 추측 0건)★
 *  ⑴ ★다시 볼 수 없는 것은 둘인데 경고는 하나만 셌다★ 맨 위 빨간 상자는
 *     「이 URL은 다시 볼 수 없습니다 — 지금 복사하세요」 다. 그런데 passphrase 를
 *     걸고 만든 회원에게는 ★메시지(Message) 본문★ 도 이 화면 1회뿐이다 —
 *     `passphraseBody` 는 `created?.has_passphrase ? webhookFireBody(passphrase)`
 *     즉 ★이 모달이 들고 있는 입력값★ 으로만 지어지고, 서버는 passphrase 를 어떤
 *     응답에도 담지 않는다(`alpha-backend/app/api/routes/webhooks.py` `_to_dict` 는
 *     `"has_passphrase": bool(w.passphrase)` 불리언만).
 *  ⑵ ★완료 버튼이 URL 하나만 물었다★ 글자가 「URL을 복사했습니다 — 완료」 라
 *     본문을 복사하지 않은 회원도 그 글자를 읽고 눌러 창을 닫았다. 닫으면 본문을
 *     볼 자리는 ★0곳★ 이다. 게다가 이 글자는 ★[복사] 를 한 번도 누르지 않은
 *     회에도 똑같이★ 섰다 — 안 한 일을 했다고 말한 것이다(§178).
 *  ⑶ ★놓친 회원을 ‹삭제› 로 보냈다★ 바로 아래 줄이 「분실 시 웹훅을 삭제하고
 *     다시 만들어야 합니다」 다. URL 토큰에는 맞지만 ★본문에는 틀리다★ — 목록의
 *     「🔒 passphrase 변경」 은 `url_token` 을 그대로 둔 채 비밀만 다시 정하고
 *     그 자리에 새 본문을 세운다(조각 ᵈʳᵛ-ʷʰᵏᵉᵈᵗᵇᵒᵈʸ · ᵈʳᵛ-ʷʰᵏˢᵛᵈᵇᵒᵈʸ). 그 줄을
 *     읽고 삭제한 회원은 ⒜ 재등록으로 `url_token` 이 새로 발급돼 트레이딩뷰 얼럿을
 *     전부 고쳐야 하고 ⒝ 삭제해도 그 웹훅이 만든 전략은 그대로 돈다
 *     (`lib/webhookDeleteWarn`) — 둘 다 겪을 필요가 없던 일이다.
 *  ⑷ ★그래도 카드는 멀쩡해 보인다★ 본문이 틀리면 발화는 403/422 로 거절되는데
 *     그 분기가 `fire_count` · `last_fired_at` 대입보다 앞이라 숫자가 늘지 않는다 —
 *     목록은 「⚡ 발화 0회 · 활성」 이다. 즉 ★조용히 영원히 0회★ 다.
 */

import { webhookPassphraseButtonLabel } from './webhookPassphraseEdit'
import { WEBHOOK_FIRE_BODY_NAME } from './webhookFireBody'

/**
 * 생성 성공 화면의 상태 — 전부 ★이 모달이 이미 들고 있는 것★ 이다.
 * 새로 재는 것이 0개다(`created.has_passphrase` · `passphraseBody !== null` ·
 * `copied` · `copiedBody`).
 */
export type WebhookCreatedCopyState = {
  /** 서버가 passphrase 를 받았는가 — `created.has_passphrase`. */
  hasPassphrase: boolean
  /**
   * 이 화면이 ★복사할 본문을 실제로 짓고 있는가★ — `passphraseBody !== null`.
   * 짓지 못한 회에는 [복사] 버튼이 아예 없으므로(자리표시자만 선다) 「복사하라」고
   * 셀 수 없다. 없는 버튼을 누르라고 말하지 않는다(§178).
   */
  bodyAvailable: boolean
  /** URL [복사] 를 눌렀는가 — `copied`. */
  urlCopied: boolean
  /** 본문 [복사] 를 눌렀는가 — `copiedBody`. */
  bodyCopied: boolean
}

const URL_NAME = 'URL'
// ★본문의 이름은 한 벌에서 가져온다★ 저장된 본문 블록([닫기])도 같은 것을 센다 —
//   글자가 갈리면 고객이 같은 것을 두 이름으로 읽는다(`lib/webhookFireBody`).
const BODY_NAME = WEBHOOK_FIRE_BODY_NAME

/**
 * ★이 화면 1회뿐인 것★ 의 이름들. URL 은 언제나 하나이고, passphrase 를 걸고
 * 본문이 실제로 서는 회에만 본문이 더해진다.
 */
export function webhookCreatedOnceItems(
  s: Pick<WebhookCreatedCopyState, 'hasPassphrase' | 'bodyAvailable'>,
): string[] {
  return s.hasPassphrase && s.bodyAvailable ? [URL_NAME, BODY_NAME] : [URL_NAME]
}

/**
 * 맨 위 빨간 상자의 한 줄.
 *
 * ★passphrase 가 없는 회의 글자는 0글자 바뀌지 않는다★ — 종전 문장 그대로다
 * (테스트가 글자까지 센다). 둘인 회에만 둘을 센다.
 */
export function webhookCreatedOnceWarn(
  s: Pick<WebhookCreatedCopyState, 'hasPassphrase' | 'bodyAvailable'>,
): string {
  if (webhookCreatedOnceItems(s).length < 2) {
    return '이 URL은 다시 볼 수 없습니다 — 지금 복사하세요.'
  }
  return '이 URL과 아래 메시지 본문은 둘 다 다시 볼 수 없습니다 — 지금 둘 다 복사하세요. '
    + '둘 중 하나라도 어긋나면 얼럿은 발화되지 않습니다.'
}

/** 아직 [복사] 를 누르지 않은 것의 이름들 — 없으면 빈 배열이다. */
export function webhookCreatedCopyPending(s: WebhookCreatedCopyState): string[] {
  const copied: Record<string, boolean> = { [URL_NAME]: s.urlCopied, [BODY_NAME]: s.bodyCopied }
  return webhookCreatedOnceItems(s).filter((n) => !copied[n])
}

/**
 * 남은 것이 있는 회에만 서는 한 줄 — 없으면 `null` 이라 ★0픽셀★ 이다.
 *
 * §178 — 「복사하지 않았다」 고 단정하지 않는다. 이 앱이 아는 것은 ★[복사] 를
 * 눌렀는지★ 하나다(본문 블록은 `select-all` 이라 드래그로 복사한 회도 있다).
 *
 * ★잃는 길을 ★정확히★ 적는다(조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵛ · 근거는 소스)★
 * 종전 이 줄은 「★창을 닫으면★ 다시 볼 수 없습니다」 였다. 그때는 자리가
 * `WebhookCreateModal` 의 `useState` 라 ★정말로★ 그랬지만, 그건 화면 바로 아래
 * [완료] 버튼이 「모달은 [완료] 로만 닫힘」 이라고 약속한 것과 어긋난 결함이었다.
 * 자리를 `store/useWebhookCreatedStore` 로 옮긴 뒤 ★창을 닫았다 다시 열면 이
 * 화면이 그대로 선다★ — 그래서 이 줄이 그걸 적지 않으면 ⑴ 잃지 않은 것을 잃은 줄
 * 알고 ‹삭제›+재등록으로 가거나(그러면 `url_token` 이 새로 발급돼 트레이딩뷰 얼럿을
 * 전부 고쳐야 하고, 삭제해도 그 웹훅이 만든 전략은 그대로 돈다 —
 * `lib/webhookDeleteWarn`) ⑵ 정작 ★진짜로★ 잃는 길 둘(로그아웃 · 앱 끄기)에는
 * 경고가 0글자다. 그 둘은 의도다 — 스토어는 `alpha:auth-changed` 로 버리고
 * `persist` 를 쓰지 않는다(URL 토큰과 passphrase 원문을 디스크에 평문으로 남기지
 * 않기 위해서다). 그래서 남는 길과 잃는 길을 ★둘 다★ 적는다.
 */
export function webhookCreatedCopyPendingNote(s: WebhookCreatedCopyState): string | null {
  const pending = webhookCreatedCopyPending(s)
  if (pending.length === 0) return null
  return `아직 [복사] 를 누르지 않은 것: ${pending.join(' · ')} — 창을 닫았다 다시 열어도 이 화면은 그 자리에 그대로 섭니다. `
    + '다만 아래 버튼을 누르거나 로그아웃하거나 앱을 끄면 다시 볼 수 없습니다.'
}

/**
 * 창을 닫는 버튼의 글자.
 *
 * ★눌렀다고 말하지 않는다★ 종전 「URL을 복사했습니다 — 완료」 는 [복사] 를 한 번도
 * 누르지 않은 회에도 똑같이 섰다. 남은 것이 있으면 ★그 이름을 적고★ 「그래도 닫기」
 * 라고 말한다 — 막지는 않는다(사람이 드래그로 복사했을 수도 있다).
 */
export function webhookCreatedDoneLabel(s: WebhookCreatedCopyState): string {
  const pending = webhookCreatedCopyPending(s)
  if (pending.length > 0) return `아직 복사 전입니다(${pending.join(' · ')}) — 그래도 닫기`
  return `${webhookCreatedOnceItems(s).join('과 ')}을 복사했습니다 — 완료`
}

/**
 * ★놓쳐도 삭제할 필요가 없다★ 는 것을 적는 한 줄 — passphrase 를 걸고 본문이
 * 실제로 선 회에만 나고, 아니면 `null` 이라 ★0픽셀★ 이다.
 *
 * 바로 위 줄이 「분실 시 웹훅을 삭제하고 다시 만들어야 합니다」 라고 말하는데 그건
 * ★URL 토큰★ 의 이야기다. 본문은 「🔒 passphrase 변경」 으로 `url_token` 을 그대로
 * 둔 채 다시 세울 수 있다 — 이름표는 ★목록 버튼과 같은 한 벌★ 에서 가져와 글자가
 * 갈라지지 않게 한다(`lib/webhookPassphraseEdit`).
 *
 * §178 — 「지금 이 본문을 다시 볼 수 있다」 고 말하지 않는다. 서버는 passphrase 를
 * 돌려주지 않으므로 되살리는 길은 ★새로 정하는 것★ 하나다.
 */
export function webhookCreatedBodyLostNote(
  s: Pick<WebhookCreatedCopyState, 'hasPassphrase' | 'bodyAvailable'>,
): string | null {
  if (webhookCreatedOnceItems(s).length < 2) return null
  return `메시지 본문을 놓쳐도 웹훅을 삭제하지 마세요 — 목록에서 「${webhookPassphraseButtonLabel({ hasPassphrase: true })}」 를 누르면 `
    + 'URL(토큰)은 그대로 둔 채 그 자리에 새 본문이 섭니다. '
    + '서버는 passphrase 를 돌려주지 않으므로 지금 이 본문을 다시 보는 길은 없습니다.'
}
