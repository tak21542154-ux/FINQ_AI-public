/**
 * 웹훅 발화 본문(트레이딩뷰 얼럿의 **메시지** 칸에 그대로 붙여넣는 문자열) 한 벌.
 *
 * ★왜 한 벌이 필요한가★ 종전 생성 성공 화면은 이 문자열을 ★이어 붙여★ 만들었다
 * (`{"passphrase":"` + 값 + `"}`). 값에 따옴표(`"`)나 역슬래시(`\`)가 섞이면
 * 그 순간 ★JSON 이 깨진다★ — 그런데 그 문자열을 화면이 보여 주고 [복사] 버튼이
 * 클립보드에까지 담았다. 서버는 그 값을 ★정상으로 받는다★(글자 수 4~200 만 본다 ·
 * `webhooks.py` `min_length=4, max_length=200`) 이므로 비밀번호 관리자가 만든
 * 따옴표 섞인 값으로 웹훅을 만든 회원은, 화면이 준 본문을 ★그대로★ 붙여넣고도
 * 발화가 본문 파싱에서 거절됐다(422) — 그 회에는 `fire_count` · `last_fired_at` 이
 * 늘지 않아(두 대입은 거절 분기보다 뒤다) 카드가 「⚡ 발화 0회 · 활성」 으로
 * 멀쩡해 보인다. 즉 ★영원히 발화 0회★ 인데 앱이 한 글자도 말해 주지 않았다.
 *
 * 근거는 백엔드 테스트가 실제로 쏴서 확인했다 —
 * `tests/test_webhook_triggers.py::test_passphrase_with_quote_needs_escaped_json_body`.
 */

import { webhookPassphraseError } from './webhookPassphraseEdit'

/** JSON 문자열 안에 그대로 둘 수 없는 글자 — 따옴표 · 역슬래시 · 제어문자. */
const NEEDS_ESCAPE = /["\\\u0000-\u001f]/

/**
 * 발화 본문 문자열. ★`JSON.stringify` 가 짓는다★ — 따옴표·역슬래시·개행을
 * 규칙대로 감싸므로 서버가 반드시 파싱한다. 값이 없으면 `null` 이라
 * 화면은 자리표시자를 띄우고 [복사] 버튼도 내지 않는다(§178 — 고객이 넣을 값이
 * 아닌 것을 복사시키지 않는다).
 */
export function webhookFireBody(passphrase: unknown): string | null {
  if (typeof passphrase !== 'string' || passphrase.length === 0) return null
  return JSON.stringify({ passphrase })
}

/**
 * ★본문이 내가 적은 값과 글자가 다르게 보이는 회★ 에만 서는 한 줄.
 *
 * 따옴표·역슬래시·개행이 든 값은 본문에서 앞에 역슬래시가 붙어 ★내가 적은 것과
 * 달라 보인다★ — 그걸 「화면이 잘못 적었다」 고 읽고 손으로 고치면 그 순간 다시
 * 깨진다. 말할 것이 없으면 `null` 이라 ★평상시 0픽셀★ 이다.
 *
 * §178 — 글자 수는 전부 받은 문자열을 센 것이다(지어낸 수 0개).
 */
export function webhookFireBodyEscapeNote(passphrase: unknown): string | null {
  if (typeof passphrase !== 'string' || passphrase.length === 0) return null
  if (!NEEDS_ESCAPE.test(passphrase)) return null

  const quotes = (passphrase.match(/"/g) ?? []).length
  const slashes = (passphrase.match(/\\/g) ?? []).length
  // 개행·탭 등 제어문자 — 눈에 보이지 않아 따로 센다.
  const ctrls = (passphrase.match(/[\u0000-\u001f]/g) ?? []).length

  const parts: string[] = []
  if (quotes > 0) parts.push(`따옴표 ${quotes}개`)
  if (slashes > 0) parts.push(`역슬래시 ${slashes}개`)
  if (ctrls > 0) parts.push(`개행·탭 ${ctrls}자`)

  return `적은 값에 ${parts.join(' · ')}가 있어 본문에서는 그 앞에 역슬래시가 붙습니다 — `
    + '위 본문을 손으로 고쳐 적지 말고 그대로 복사해 넣으세요. 고쳐 적으면 발화가 거절됩니다.'
}

/**
 * ★고치기 행에서 그 자리에서 보는 발화 본문★ — 적는 값이 ★서버가 받는 값★ 일
 * 때만 `{ body }` 를 내고, 아니면 `null` 이라 ★0픽셀★ 이다.
 *
 * ★왜 필요한가(조각 ᵈʳᵛ-ʷʰᵏʲˢⁿᵉˢᶜ ㊂)★ 발화 본문을 보여 주는 자리는 ★생성 1회★
 * 뿐이었다. 🔒 passphrase 를 ‹변경› 으로 다시 정한 회원은 새 본문을 ★어디에서도
 * 못 본다★ — passphrase 는 어떤 응답에도 담기지 않으므로(`_to_dict` 는
 * `has_passphrase` 불리언만) 서버가 나중에 지어 줄 수도 없다. 그래서 따옴표·
 * 역슬래시가 든 값으로 바꾼 회원은 본문을 ★손으로 지어야★ 했고, 이어 붙이면
 * 깨진 JSON(422) 이라 ★발화가 영원히 0회★ 이면서 카드는 「⚡ 발화 0회 · 활성」
 * 로 멀쩡해 보였다.
 *
 * ★서버가 거절할 값에는 본문을 내지 않는다★ 판정은 ★이미 있는 한 벌★
 * (`webhookPassphraseError` — 서버와 같은 4~200)을 그대로 쓴다. 자기 줄을
 * 새로 들지 않는다 — 두 벌로 갈리면 한쪽만 고쳐지는 길이 열린다.
 * 복사시킨 본문이 저장되지 않는 값이면 §178 위반(되는 척)이다.
 */
export function webhookFireBodyEditPreview(
  raw: unknown,
): { body: string; note: string | null } | null {
  if (webhookPassphraseError(raw) !== null) return null
  const body = webhookFireBody(raw)
  if (body === null) return null
  return { body, note: webhookFireBodyEscapeNote(raw) }
}

/**
 * 고치기 행 본문 위에 서는 한 줄. ★저장이 먼저다★ — 본문만 바꾸고 저장을 안 하면
 * 종전 값으로 비교되어 403 이고, 저장만 하고 본문을 안 바꾸면 똑같이 403 이다.
 * 둘 다 해야 발화한다는 것을 한 줄로 적는다.
 */
export const WEBHOOK_FIRE_BODY_EDIT_LABEL =
  '저장 뒤 트레이딩뷰 얼럿 ‹메시지(Message)› 칸을 아래 본문으로 바꿔야 발화됩니다 '
  + '— 둘 중 하나만 하면 발화가 거절됩니다(URL 은 그대로)'

/**
 * ★저장된 뒤★ 본문 위에 서는 한 줄.
 *
 * ★왜 따로 필요한가★ 고치기 행은 ‹저장› 이 성공하면 ★닫히고 입력 칸이 비워진다★
 * (`setPassEditId(null)` · `setPassInput('')`) — 그 순간 미리보기가 사라지므로
 * 「저장 뒤 … 아래 본문으로 바꿔야 발화됩니다」 라고 읽은 회원 눈앞에서 ★그 본문이
 * 없어진다★. passphrase 는 어떤 응답에도 담기지 않으니(`_to_dict` 는
 * `has_passphrase` 불리언만) 서버가 다시 지어 줄 수도 없고, 되찾는 길은 ★같은 값을
 * 처음부터 다시 적는 것★ 하나다. 그래서 저장된 값의 본문을 그 자리에 남긴다 —
 * ★생성 흐름과 같은 범위★ 다(생성 성공 화면도 `created?.has_passphrase` 즉
 * ★서버가 받은 뒤★ 에 본문을 띄운다).
 *
 * §178 — 「닫으면 다시 볼 수 없다」 를 적는다. 다시 볼 수 있는 척하지 않는다.
 *
 * ★잃는 길을 ★전부★ 적는다(조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈˡᵒˢᵗ · 근거는 소스)★
 * 종전 이 줄은 잃는 길을 ★[닫기] 하나★ 로만 말했다. 그때는 자리가 패널의
 * `useState` 라 ★창을 닫기만 해도★ 사라졌으니 그 줄은 ⑴ 실제로 잃는 길 하나를
 * 0글자로 두고 ⑵ 남는 길은 하나도 없다고 읽히는 이중의 어긋남이었다. 자리를
 * `store/useWebhookSavedBodyStore` 로 옮긴 뒤(조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈʷⁱⁿ · `d192f15a1`)
 * 어긋남의 방향이 바뀌었을 뿐 ★남아 있다★ :
 *   · ★남는 길★ 창을 닫았다 다시 열기 · 다른 부가서비스로 갈아타기 · 매매 화면의
 *     웹훅 탭과 플로팅 창을 오가기 — ★이제 전부 그 자리에 그대로 선다★ 인데 그걸
 *     적는 줄이 0개라, 「닫으면 못 본다」 고 읽은 고객은 ★잃지 않은 본문을 잃은 줄
 *     알고★ 같은 passphrase 를 처음부터 다시 적는다(그 회에 트레이딩뷰 얼럿까지
 *     같이 고치지 않으면 발화마다 거절이고, 거절 분기가 `fire_count` 대입보다
 *     앞이라 카드는 「⚡ 발화 0회 · 활성」 으로 멀쩡하다).
 *   · ★잃는 길★ [닫기] 는 종전대로 비우고(`setSavedBodyFor(w.id, null)`),
 *     ★로그아웃★ 은 `alpha:auth-changed` 로 통째로 비우고
 *     (`useWebhookSavedBodyStore` — 같은 PC 의 다음 사람에게 비밀을 넘기지 않는다),
 *     ★앱을 끄면★ 사라진다(`persist` 를 쓰지 않는다 — 본문에 passphrase 가 그대로
 *     들어 있어 디스크에 적으면 비밀을 평문으로 남기는 것이다). 뒤의 둘은
 *     ★0글자★ 였다 — 저장만 해 두고 앱을 끈 고객에게는 경고가 한 글자도 없었다.
 * 그래서 이 줄은 ★남는 길과 잃는 길을 둘 다★ 적고, 잃기 전에 할 일([복사])을 말한다.
 */
export const WEBHOOK_FIRE_BODY_SAVED_LABEL =
  '저장됐습니다 — 이제 트레이딩뷰 얼럿 ‹메시지(Message)› 칸을 아래 본문으로 바꾸면 발화됩니다(URL 은 그대로) '
  + '· 창을 닫았다 다시 열어도 이 본문은 그 자리에 그대로 섭니다 '
  + '· 다만 [닫기] 를 누르거나 로그아웃하거나 앱을 끄면 다시 볼 수 없으니 그 전에 [복사] 해 두세요'
  + '(서버는 passphrase 를 돌려주지 않습니다)'

/**
 * ★저장된 발화 본문의 자리 — 웹훅 ★한 카드마다 하나★ 다(화면 전체에 한 칸이 아니다).
 *
 * 열쇠는 웹훅 id, 값은 그 카드가 들고 있는 본문과 (있으면) 글자가 달라 보이는
 * 까닭 한 줄이다. 값이 없는 카드는 열쇠 자체가 없어 ★0픽셀★ 이다.
 */
export type WebhookFireBodySlots = Record<number, { body: string; note: string | null }>

/**
 * ★그 카드의 자리만★ 채우거나(`v`) 비운(`null`) 다음 상태.
 *
 * ★왜 필요한가(조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈᵉᵃᶜʰ)★ 종전 화면은 저장된 본문을 ★슬롯 하나★
 * (`{ id, body, note } | null`)에 담았다. 그래서 웹훅이 여럿인 회원이 비밀을
 * ★차례로★ 바꾸면 ⑴ 카드 B 를 저장하는 순간 카드 A 의 본문이 그 자리에서
 * 밀려났고 ⑵ 카드 B 에서 ‹없애기› 를 누르기만 해도 A 의 본문이 지워졌다
 * (그 회는 본문이 `null` 이라 슬롯 전체가 비워졌다). passphrase 는 어떤 응답에도
 * 담기지 않으므로(`webhooks.py` `_to_dict` 는 `has_passphrase` 불리언만) 서버가
 * 다시 지어 줄 수 없고, 되찾는 길은 ★같은 값을 처음부터 다시 적는 것★ 하나였다.
 * 그 사이 A 의 트레이딩뷰 얼럿은 옛 본문 그대로라 ★발화마다 403★ 인데, 거절
 * 분기가 `fire_count` · `last_fired_at` 대입보다 앞이라 카드는 「⚡ 발화 0회 ·
 * 활성」 으로 멀쩡해 보인다 — 즉 ★조용히 영원히 0회★ 다.
 *
 * ★`prev` 를 고치지 않는다★ 새 객체를 낸다. 비울 열쇠가 애초에 없는 회에는
 * ★`prev` 를 그대로★ 돌려준다(없는 것을 지웠다며 다시 그리지 않는다).
 */
export function webhookFireBodySlotsAfter(
  prev: WebhookFireBodySlots,
  id: number,
  v: { body: string; note: string | null } | null,
): WebhookFireBodySlots {
  if (v) return { ...prev, [id]: v }
  if (!(id in prev)) return prev
  const next = { ...prev }
  delete next[id]
  return next
}

/**
 * ★발화 본문의 이름 — 한 벌이다★ 생성 성공 화면이 세는 이름(`lib/webhookCreatedCopy`)과
 * 저장된 본문 블록이 세는 이름이 ★같은 글자★ 여야 한다. 두 벌로 갈리면 한쪽만
 * 고쳐지는 길이 열린다(고객은 같은 것을 두 이름으로 읽는다).
 */
export const WEBHOOK_FIRE_BODY_NAME = '메시지 본문'

/**
 * ★저장된 본문 블록을 치우기 전★ 에 세는 상태 — 이 블록이 이미 들고 있는 것 하나다.
 * 새로 재는 것이 0개다(`copiedFireBody === saved.body`).
 */
export type WebhookSavedBodyCloseState = {
  /** 이 본문 ★문자열★ 이 [복사] 로 클립보드에 들었는가. 참·거짓은 버튼 글자와 같은 근거다. */
  copied: boolean
}

/**
 * ★[닫기] 가 되돌릴 수 없다는 것을 아직 복사 안 한 회에만 적는 한 줄★ —
 * 복사한 회에는 `null` 이라 ★0픽셀★ 이다.
 *
 * ★왜 필요한가★ 이 블록의 안내 한 줄(`WEBHOOK_FIRE_BODY_SAVED_LABEL`)이 스스로
 * 「이 본문은 [닫기] 뒤에는 다시 볼 수 없습니다」 라고 말한다. 그런데 종전 [닫기] 는
 * ⑴ 글자가 언제나 「닫기」 ⑵ 색도 중립 ⑶ 남은 것을 적는 줄 0개 — 즉 ★한 번 누르면
 * 영구히 사라지는 자리★ 가 그 사실을 한 글자도 묻지 않았다. ★같은 본문★ 을 주는
 * 생성 성공 화면은 이미 그걸 묻는다(`webhookCreatedCopyPendingNote` ·
 * `webhookCreatedDoneLabel` — 조각 ᵈʳᵛ-ʷʰᵏᶜʳᵉᵃᵗᵈᵒⁿᵉ). 두 자리가 어긋나 있었다.
 *
 * ★여기가 생성 화면보다 나쁘다★ 이 블록이 서는 순간 passphrase 는 ★이미 서버에
 * 저장됐다★(`patchWebhookPassphrase` 성공 꼬리에서만 선다) — 그래서 고객의 트레이딩뷰
 * 얼럿은 그 순간부터 옛 본문이고 발화마다 403 이다(`webhooks.py:357-360` — 그 분기는
 * `fire_count` · `last_fired_at` 대입(`:434-435`)보다 ★앞★ 이라 카드는 「⚡ 발화
 * 0회 · 활성」 으로 멀쩡하다). 생성 화면에서는 아직 도는 것이 없었다.
 *
 * §178 — 「복사하지 않았다」 고 단정하지 않는다. 이 앱이 아는 것은 ★[복사] 를
 * 눌렀는지★ 하나다(`<pre>` 는 `select-all` 이라 드래그로 복사한 회도 있다). 그래서
 * 막지도 않는다.
 */
export function webhookSavedBodyPendingNote(s: WebhookSavedBodyCloseState): string | null {
  if (s.copied) return null
  return `아직 [복사] 를 누르지 않았습니다(${WEBHOOK_FIRE_BODY_NAME}) — `
    + '[닫기] 를 누르면 이 본문을 다시 볼 자리는 없습니다'
    + '(서버는 passphrase 를 돌려주지 않습니다).'
}

/**
 * 블록을 치우는 버튼의 글자.
 *
 * ★눌렀다고 말하지 않는다★ 남은 것이 있으면 ★그 이름을 적고★ 「그래도 닫기」 라고
 * 말한다 — 생성 성공 화면의 완료 버튼과 ★같은 꼴★ 이다(`webhookCreatedDoneLabel`).
 */
export function webhookSavedBodyCloseLabel(s: WebhookSavedBodyCloseState): string {
  if (!s.copied) return `아직 복사 전입니다(${WEBHOOK_FIRE_BODY_NAME}) — 그래도 닫기`
  return `${WEBHOOK_FIRE_BODY_NAME}을 복사했습니다 — 닫기`
}

/**
 * ★‹변경› 행을 여는 회의 상태★ — 저장된 본문 블록이 이미 들고 있는 것 둘이다.
 * 새로 재는 것이 0개다(`savedBodies[w.id]` 유무 · `copiedFireBody === saved.body`).
 */
export type WebhookSavedBodyEditState = {
  /** 이 카드가 저장된 발화 본문을 들고 있는가. */
  hasSaved: boolean
  /** 그 본문 ★문자열★ 이 [복사] 로 클립보드에 들었는가. */
  copied: boolean
}

/**
 * ★‹변경› 을 누른 회에 「그 본문은 지워지지 않았다」 를 적는 한 줄★ —
 * 들고 있는 본문이 없는 회 · 이미 복사한 회에는 `null` 이라 ★0픽셀★ 이다.
 *
 * ★왜 필요한가(조각 ᵈʳᵛ-ʷʰᵏˢᵛᵈᵉᵈᵏᵉᵉᵖ · 근거는 소스)★ 종전 목록의
 * 「🔒 passphrase 변경」 버튼은 `onClick` 에서 `setSavedBodyFor(w.id, null)` 을
 * ★무조건★ 불렀다. 즉 ★아직 [복사] 를 누르지 않은 본문이 선 카드에서 ‹변경› 을
 * 한 번 누르기만 해도★ 그 본문이 ★영구히★ 사라졌고, ‹취소› 로 닫아도 되찾을
 * 자리가 0곳이었다 — passphrase 는 어떤 응답에도 담기지 않으므로
 * (`webhooks.py` `_to_dict` 는 `has_passphrase` 불리언만) 서버가 다시 지어 줄 수
 * 없고, 되찾는 길은 ★같은 값을 처음부터 다시 적는 것★ 하나였다. 그 사이 고객의
 * 트레이딩뷰 얼럿은 옛 본문 그대로라 ★발화마다 403★ 인데, 거절 분기가
 * `fire_count` · `last_fired_at` 대입보다 앞이라 카드는 「⚡ 발화 0회 · 활성」
 * 으로 멀쩡해 보인다 — ★조용히 영원히 0회★ 다. 바로 옆 [닫기] 는 이미 묻는데
 * (`webhookSavedBodyPendingNote`) ★이 길은 0글자★ 였다.
 *
 * ★이제 ‹변경› 은 가리기만 한다 — 지우지 않는다★ 두 본문(열린 행의 미리보기와
 * 저장된 본문)이 한 카드에 겹쳐 서면 어느 것이 지금 값인지 흐려지므로 ★행이 열린
 * 동안만★ 가리고, 이 줄이 ★가려진 것일 뿐이라는 사실★ 과 되돌리는 길을 적는다.
 *
 * §178 — 「복사하지 않았다」 고 단정하지 않는다. 이 앱이 아는 것은 ★[복사] 를
 * 눌렀는지★ 하나다(`<pre>` 는 `select-all` 이라 드래그로 복사한 회도 있다).
 */
export function webhookSavedBodyHiddenNote(s: WebhookSavedBodyEditState): string | null {
  if (!s.hasSaved) return null
  if (s.copied) return null
  return `아직 [복사] 를 누르지 않은 ${WEBHOOK_FIRE_BODY_NAME}이 이 카드에 있습니다 — `
    + '지워지지 않았고 이 칸을 여는 동안만 가려집니다. [취소] 를 누르면 그 자리에 '
    + '다시 섭니다. 새 값을 저장하면 그 본문이 새 본문으로 바뀝니다.'
}
