/**
 * webhookPassphraseEdit — 만들어 둔 웹훅의 passphrase 를 ★URL 을 그대로 둔 채★
 * 다시 정하거나 없애는 자리의 글자·판정 한 벌.
 *
 * ★무엇이 막혀 있었나(소스 근거 · 추측 0건 · 2026-10-02)★
 *  ⑴ passphrase 는 ★생성 때 한 번★ 만 서버로 간다 — `WebhookCreate.passphrase`.
 *  ⑵ 어떤 응답에도 평문이 담기지 않는다 — `_to_dict` 는 `has_passphrase` 불리언만
 *     싣는다("passphrase 는 어떤 응답에도 절대 포함하지 않는다").
 *  ⑶ 틀린 값으로 오는 발화는 ★매번★ 403 이다 — `fire_webhook` 의
 *     `hmac.compare_digest` 분기. 그 회에는 `fire_count`·`last_fired_at` 이
 *     늘지 않아(둘은 성공 발화 뒤에만 대입된다) 카드는 「⚡ 발화 0회」 로 얼어
 *     있고 뱃지는 초록 「활성」 이다 — 다른 조각(`webhookDeadInstance`)이 찾은
 *     「얼어 있는 두 숫자」 와 ★같은 꼴★ 이다.
 *  ⑷ 그래서 잊어버린 회원이 고칠 길은 ★삭제·재등록 하나★ 였는데, 재등록하면
 *     `url_token` 이 새로 발급된다(생성 응답 1회만 전체 노출) — 트레이딩뷰
 *     얼럿의 URL 을 ★전부 다시 고쳐야★ 했다.
 *
 * ★이 한 벌이 하는 일★ 글자와 판정만 만든다. 서버로 가는 본문은 화면이
 * `patchWebhookPassphrase` 로 보내고, 길이 기준(4~200)은 ★서버와 같은 값★ 이다
 * (`WebhookCreate`·`WebhookPatch` 의 `min_length=4, max_length=200`).
 *
 * §178 — 모르는 것은 말하지 않는다. `has_passphrase` 를 못 읽은 회(구버전 응답·
 * `undefined`·`null`·불리언이 아닌 값)에는 ★「걸려 있다」도 「없다」도 말하지 않고★
 * 「없애기」 버튼을 내보내지 않는다.
 */

export interface WebhookPassphraseInput {
  /** 서버가 센 값(`has_passphrase`) — 못 읽은 회에는 `undefined`/`null`. */
  hasPassphrase?: unknown
}

export type PassphraseKind = 'set' | 'none' | 'unknown'

/** 서버가 내려준 `has_passphrase` 를 세 갈래로만 읽는다 — 불리언이 아니면 모른다. */
export function webhookPassphraseKind(i: WebhookPassphraseInput): PassphraseKind {
  if (i?.hasPassphrase === true) return 'set'
  if (i?.hasPassphrase === false) return 'none'
  return 'unknown'
}

/** 카드 버튼 글자 — 걸려 있으면 「변경」, 없으면 「걸기」, 모르면 중립. */
export function webhookPassphraseButtonLabel(i: WebhookPassphraseInput): string {
  switch (webhookPassphraseKind(i)) {
    case 'set': return '🔒 passphrase 변경'
    case 'none': return '🔒 passphrase 걸기'
    default: return '🔒 passphrase'
  }
}

/** 누르기 전에 읽는 자리 — ★URL 이 그대로라는 것★ 이 이 기능의 핵심이다. */
export function webhookPassphraseButtonTitle(i: WebhookPassphraseInput): string {
  const head = '발화 URL(토큰)은 그대로 둔 채 passphrase 만 다시 정합니다 — 트레이딩뷰 얼럿의 주소는 고치지 않아도 됩니다.'
  switch (webhookPassphraseKind(i)) {
    case 'set':
      return `${head} 지금 걸려 있는 값은 서버가 되돌려주지 않으므로(응답에 평문 미포함) 잊었으면 여기서 새로 정하세요.`
    case 'none':
      return `${head} 지금은 걸려 있지 않아 URL 을 아는 누구든 발화할 수 있습니다 — 새로 걸면 발화 본문에 같은 값이 필요합니다.`
    default:
      return head
  }
}

/** 입력 칸 아래 상시 안내 — 저장하면 무엇이 달라지는지. */
export function webhookPassphraseFormNote(i: WebhookPassphraseInput): string {
  const tail = '저장한 뒤에는 발화 본문 {"passphrase":"…"} 에 같은 값이 있어야 합니다. 앞뒤 공백도 글자로 세어 비교합니다.'
  return webhookPassphraseKind(i) === 'set'
    ? `새 값을 저장하면 옛 값으로 오는 발화는 그때부터 거절됩니다. ${tail}`
    : tail
}

/** 「없애기」를 보여줄 회인가 — 걸려 있는 것을 ★확인한★ 회에만. */
export function webhookPassphraseCanClear(i: WebhookPassphraseInput): boolean {
  return webhookPassphraseKind(i) === 'set'
}

/** 없애기 버튼 `title` — 보안이 내려간다는 사실을 그 자리에서 말한다. */
export function webhookPassphraseClearWarn(i: WebhookPassphraseInput): string | null {
  if (!webhookPassphraseCanClear(i)) return null
  return 'passphrase 를 없애면 이 URL 을 아는 누구든 발화할 수 있습니다 — 발화는 사전 등록한 설정으로 시스템 트레이딩 전략을 만듭니다. 만들기 때 걸지 않은 상태와 같아집니다.'
}

/**
 * 입력값 검증 — ★서버와 같은 기준★(4~200자). 통과하면 `null`.
 * 서버가 거절할 값을 화면에서 먼저 말해 준다(422 원문을 읽게 두지 않는다).
 */
export function webhookPassphraseError(raw: unknown): string | null {
  if (typeof raw !== 'string') return 'passphrase 를 입력하세요.'
  if (raw.length === 0) return 'passphrase 를 입력하세요.'
  if (raw.length < 4) return 'passphrase 는 4자 이상이어야 합니다.'
  if (raw.length > 200) return 'passphrase 는 200자 이하여야 합니다.'
  return null
}

/** 저장 성공 토스트 — 바뀐 것과 ★안 바뀐 것★ 을 같이 적는다. */
export function webhookPassphraseSavedToast(name: string, opts: { cleared: boolean }): string {
  const who = name || '웹훅'
  return opts.cleared
    ? `${who} — passphrase 없앰 (URL 은 그대로 · 이제 토큰만으로 발화됩니다)`
    : `${who} — passphrase 변경됨 (URL 은 그대로 · 트레이딩뷰 얼럿 본문의 값을 새 값으로 고치세요)`
}

/**
 * ★만들기 화면의 라벨★ — 종전엔 「(선택, 4자 이상)」 이라 ★상한도, 공백이 글자로
 * 세어진다는 사실도★ 0글자였다(세었다). 발화 비교는 `hmac.compare_digest` 라
 * 앞뒤 공백 한 칸까지 다른 값이고, 틀리면 ★매번 403★ 이면서 `fire_count` ·
 * `last_fired_at` 은 그 분기보다 뒤에 있어 늘지 않는다(`webhooks.py` 403 분기는
 * 361줄 · 두 숫자 대입은 434~435줄) — 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡해
 * 보인다. 종전 라벨보다 ★길지 않다★(테스트가 센다 — 줄이 늘면 모달이 길어진다).
 */
export const WEBHOOK_PASSPHRASE_CREATE_LABEL =
  'passphrase (선택, 4~200자) — 발화 본문의 값이 앞뒤 공백까지 같아야 발화'

/**
 * 칸에 적는 동안 ★그 자리에서★ 읽는 한 줄. 말할 것이 없으면 `null` 이라
 * ★평상시 0픽셀★ 이다(모달 세로를 상시 늘리지 않는다).
 *
 * ★왜 필요한가★ 두 칸 모두 `type="password"` 라 ⑴ 붙여넣은 값 끝의 공백·개행이
 * ★눈에 보이지 않고★ ⑵ 생성 성공 화면의 `{"passphrase":"…"}` 에서도 보이지 않는다.
 * 서버는 그 값을 그대로 저장하므로(만들기 경로는 `trim` 0회 — 일부러 그렇다:
 * 공백이 든 값을 쓰는 회원의 값을 앱이 몰래 고치지 않는다) 트레이딩뷰 본문에
 * 공백 없이 적은 회원은 ★영원히 403★ 이다.
 *
 * §178 — 지어내지 않는다. 글자 수는 전부 받은 문자열을 센 것이고, 말할 것이
 * 없는 회(문자열이 아님 · 빈 칸 · 1~3자 적는 중 · 깨끗한 값)에는 `null` 이다.
 */
export function webhookPassphraseCreateWarn(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0) return null
  if (raw.length > 200) {
    return `지금 ${raw.length}자 — 200자를 넘으면 서버가 거절합니다. 줄여 주세요.`
  }
  // ★전부 공백인 값은 「앞 N자 · 뒤 N자」 로 두 번 세어지므로 따로 말한다★
  if (raw.trim().length === 0) {
    return `적은 ${raw.length}자가 전부 공백·개행입니다 — 가린 칸이라 보이지 않지만 `
      + '글자로 세어 비교하므로 발화 본문의 값에도 똑같이 있어야 합니다.'
  }
  const head = raw.length - raw.replace(/^\s+/, '').length
  const tail = raw.length - raw.replace(/\s+$/, '').length
  if (head > 0 || tail > 0) {
    const where = head > 0 && tail > 0
      ? `앞 ${head}자 · 뒤 ${tail}자`
      : head > 0 ? `앞 ${head}자` : `뒤 ${tail}자`
    return `앞뒤에 공백·개행이 있습니다(${where}) — 가린 칸이라 보이지 않지만 `
      + '글자로 세어 비교하므로 발화 본문의 값에도 똑같이 있어야 합니다.'
  }
  return null
}
