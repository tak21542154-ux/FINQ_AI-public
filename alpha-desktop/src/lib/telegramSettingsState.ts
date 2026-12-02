// 텔레그램 모달이 **읽었는지 못 읽었는지**의 판정 — 화면과 분리한 순수 함수.
// 화면㉘(`d31c2d809` · `myPageInfoState.ts`)이 마이페이지에서 한 것과 같은 갈래이고,
// 조각 ㉘″ 가 "`TelegramModal` 은 안 봤다" 고 남긴 자리를 실제로 연 결과다.
//
// ★고치기 전에 있던 것★ `components/modals/TelegramModal.tsx`
//  · `:74` — `refreshStatus()` 가 `catch { return false }` 라 **연동 상태를 못 읽은 것과
//    정말 미연동인 것이 화면에서 같다.** 이미 연동을 끝낸 고객에게 「연동 코드 받기」를
//    내밀고, 고객은 이미 걸려 있는 연동을 다시 하려 한다.
//  · `:89` — `getTelegramSettings().catch(() => {})` 라 실패해도 `enabled` 가 초기값
//    **`true`** 로 남고 `chatId` 는 빈칸이다. 화면은 「알림 켜짐 · chat_id 없음」이라는
//    **계좌 사실**을 찍는다. 실제로는 물어보지 못한 것뿐이다(§178).
//
// ★이 화면에서도 '읽기' 로 끝나지 않는다★ 그 상태에서 [저장] 을 누르면
// `updateTelegramSettings({ telegram_alerts_enabled: enabled })` 가 그대로 나가
// **고객이 꺼 놨던 알림이 켜진다.** 화면㉘ 의 이메일 칸과 같은 병 — 지금 걸린 값을
// 못 본 채로 그 값을 덮어쓴다. 그래서 못 읽은 동안에는 **저장·테스트를 잠근다.**

export type TelegramLoadStatus = 'loading' | 'ok' | 'unauthed' | 'error'

/** 계정 연동 섹션이 그릴 모양. `unknown` 이 이 조각으로 새로 생긴 상태다. */
export type TelegramLinkView =
  | { kind: 'linked' }
  | { kind: 'unauthed' }
  | { kind: 'code' }
  /** 못 읽었다 — 「미연동」이라고 말하지 않는다. 사유 + [다시 시도]. */
  | { kind: 'unknown'; note: string }
  /** 읽었고 정말 연동돼 있지 않다 — 종전대로 코드 발급 안내. */
  | { kind: 'unlinked' }

export interface TelegramLinkInput {
  authed: boolean
  status: TelegramLoadStatus
  linked: boolean
  /** 코드를 발급받아 연동 확인 폴링 중인가. */
  hasCode: boolean
}

export const TELEGRAM_LINK_UNKNOWN_NOTE =
  '연동 상태를 불러오지 못했습니다 — 연동이 안 돼 있다는 뜻이 아닙니다. 잠시 후 다시 시도해주세요.'

/**
 * ★모르는 것을 '미연동' 이라고 말하지 않는다★ 이 함수의 유일한 규칙이다.
 *
 * 순서에 뜻이 있다:
 *  · `linked` 가 확정이면 그것이 먼저다(폴링이 성공한 순간 코드 화면을 걷어낸다).
 *  · 코드를 발급받아 확인 중이면 그 화면이 우선이다 — **폴링이 한 번 실패해도
 *    코드가 사라지면 안 된다**(4초마다 다시 물어본다. 그건 실패가 아니라 대기다).
 *  · 그 다음에야 '못 읽음' 과 '미연동' 이 갈린다.
 */
export function telegramLinkView(input: TelegramLinkInput): TelegramLinkView {
  if (input.linked) return { kind: 'linked' }
  if (!input.authed) return { kind: 'unauthed' }
  if (input.hasCode) return { kind: 'code' }
  if (input.status === 'loading' || input.status === 'error' || input.status === 'unauthed') {
    return { kind: 'unknown', note: TELEGRAM_LINK_UNKNOWN_NOTE }
  }
  return { kind: 'unlinked' }
}

export interface TelegramSettingsFormView {
  /** chat_id 칸 · 알림 체크박스를 만질 수 있는지. */
  editable: boolean
  /** [저장]·[테스트] 를 누를 수 있는지. 지금 값을 모르는 채로 덮어쓰게 두지 않는다. */
  canSave: boolean
  /** [다시 시도] 를 붙일지. */
  showRetry: boolean
  /** 못 읽은 사정 한 줄. 읽었으면 null. */
  note: string | null
}

const FORM_NOTE: Record<Exclude<TelegramLoadStatus, 'ok'>, string> = {
  loading: '알림 설정을 불러오는 중입니다.',
  // ★'꺼져 있다/켜져 있다' 를 말하지 않는다★ 모른다고 말한다.
  error:
    '알림 설정을 불러오지 못했습니다 — 아래 값은 지금 계정에 저장된 설정이 아닙니다. 그대로 저장하면 기존 설정을 덮어쓰게 되므로 잠시 후 다시 시도해주세요.',
  // 로그인 전에 열었을 때와 세션이 끊겼을 때가 같은 자리로 온다 — 둘 다 맞는 말로 적는다.
  unauthed: '로그인해야 지금 계정에 저장된 알림 설정을 볼 수 있습니다 — 다시 로그인한 뒤 열어주세요.',
}

/**
 * 못 읽은 동안 저장을 막는다. ★막는 것이 이 조각의 핵심이다★
 * 읽기만 고치고 저장을 열어 두면, 고객은 「알림 켜짐」이라고 적힌 초기값을 사실로 믿고
 * 저장을 눌러 자기 설정을 덮어쓴다.
 */
export function telegramSettingsForm(status: TelegramLoadStatus): TelegramSettingsFormView {
  const unknown = status !== 'ok'
  return {
    editable: !unknown,
    canSave: !unknown,
    showRetry: status === 'error' || status === 'unauthed',
    note: unknown ? FORM_NOTE[status as Exclude<TelegramLoadStatus, 'ok'>] : null,
  }
}

// ── 「Chat ID (수동)」 칸 ────────────────────────────────────────────
//
// ★고치기 전에 있던 것★ `TelegramModal.tsx:347` 의 상자가
//   「① 봇에 /start ② @userinfobot 으로 본인 chat_id 조회 ③ 아래에 chat_id 입력 →
//   테스트」라고 적고, 그 아래 칸은 자유 입력이었다. 그런데 서버는 지금 값과 «다른»
//   chat_id 를 **예외 없이** 400 으로 막는다(`user_settings.py:47` — 남의 텔레그램을
//   가로채는 것을 막는 옳은 동작이다). 즉 이 3단계는 처음부터 끝까지 성공할 수 없는
//   길이었고, [테스트 메시지] 도 저장을 먼저 하므로 같이 막혔다.
//
// ★그래도 칸을 없애지 않는다★ 서버가 허용하는 일이 둘 남아 있다 —
//   ⑴ 지금 연결된 값을 «보는» 것, ⑵ 빈 값으로 저장해 **연결을 해제**하는 것.
//   칸을 지우면 고객이 할 수 있던 ⑵ 를 잃는다. 그래서 타자만 막고 그 둘은 남긴다.

export type TelegramManualChatIdKind =
  /** 설정을 못 읽었다 — 이 칸이 따로 할 말은 없다(`telegramSettingsForm().note` 가 말한다). */
  | 'unknown'
  /** 읽었고 연결된 chat_id 가 없다 — 직접 입력으로는 영영 연결되지 않는다. */
  | 'unlinked'
  /** 읽었고 연결돼 있다 — 보기 전용 + [연결 해제]. */
  | 'linked'
  /** 연결된 값을 고객이 비웠다 — [저장] 이 «연결 해제» 라는 것을 먼저 말한다. */
  | 'clearing'

export interface TelegramManualChatIdInput {
  /** 지금 계정에 저장돼 있다고 **읽은** chat_id. 못 읽었으면 null. */
  savedChatId: string | null
  /** 칸에 지금 들어 있는 값. */
  draftChatId: string
  /** 설정을 읽었는가(`telegramSettingsForm().editable` 과 같은 값). */
  loaded: boolean
}

export interface TelegramManualChatIdView {
  kind: TelegramManualChatIdKind
  /** 칸 아래 한 줄. 할 말이 없으면 null — 빈 줄을 안내라고 내밀지 않는다. */
  note: string | null
  /** [연결 해제] 를 붙일지. */
  showDisconnect: boolean
  /** [되돌리기](비운 것을 취소) 를 붙일지. */
  showUndo: boolean
  /** 지금 [저장] 을 누르면 연결이 끊기는가 — 버튼 글자를 바꾸는 근거. */
  pendingDisconnect: boolean
}

// ★서버 칸 이름을 고객 글자에서 걷었다 (2026-10-02 · 조각 ᵈʳᵛ-ᵖᶜᶜʰᵃᵗⁱᵈ)★
// 두 줄 다 `chat_id` 로 **시작**했다. 이 칸을 여는 고객 전원이 읽는 유일한 설명인데,
// 바로 위 라벨은 「Chat ID」(`TelegramModal.tsx:405`)라 글자가 서로 맞지도 않았다 —
// 밑줄 꼴은 서버 응답의 칸 이름이고(`GET /api/user/telegram` 의 `telegram_chat_id`),
// 고객이 이 앱에서 본 적 0번인 낱말이다. 폰의 형제 줄은 `0b4e20500` 이 이미 걷었다.
// ★새 낱말 0개★ 「연결된 텔레그램」은 **같은 상자의 placeholder** 가 쓰는 말이다
// (`TelegramModal.tsx:411` '연결된 텔레그램 없음'). 「이 칸」은 줄이 그 칸 **바로
// 아래**에 서므로 가리킬 것이 어긋나지 않는다(화면에 없는 이름을 짚지 않는다).
// ★둘 다 짧아졌다★ 73자→65자 · 68자→64자 — 줄이 늘어 밀려나는 칸이 0개다.
export const TELEGRAM_MANUAL_UNLINKED_NOTE =
  '이 칸에 직접 입력해서는 연결되지 않습니다 — 위 [연동 코드 받기] 로 6자리 코드를 받아 봇에 보내면 연결됩니다.'

export const TELEGRAM_MANUAL_LINKED_NOTE =
  '연결된 텔레그램입니다. 다른 텔레그램으로 바꾸려면 [연결 해제] 한 뒤 위 [연동 코드 받기] 로 다시 연결하세요.'

export const TELEGRAM_MANUAL_CLEARING_NOTE =
  '[저장] 을 누르면 텔레그램 연결이 해제되고 알림이 오지 않습니다. 되돌리려면 [되돌리기] 를 누르세요.'

/** [테스트 메시지] 를 연결 전에 눌렀을 때 — 「입력하고 저장」은 할 수 없는 일이었다. */
export const TELEGRAM_TEST_UNLINKED_MSG =
  '텔레그램이 아직 연결되지 않았습니다 — 위 [연동 코드 받기] 로 연결한 뒤 테스트해주세요.'

/**
 * ★막을 수 있는 길로 안내하지 않는다★ 이 함수의 유일한 규칙이다.
 * 타자는 어느 갈래에서도 열리지 않는다(`typable` 이 아니라 아예 값이 없다 —
 * 화면이 `readOnly` 를 고정으로 건다). 남기는 것은 «보기» 와 «연결 해제» 뿐이다.
 */
export function telegramManualChatIdView(
  input: TelegramManualChatIdInput,
): TelegramManualChatIdView {
  const saved = (input.savedChatId || '').trim()
  const draft = (input.draftChatId || '').trim()

  // 못 읽었으면 이 칸은 아무 말도 하지 않는다 — 연결됐다/안 됐다를 모르기 때문이다(§178).
  if (!input.loaded) {
    return { kind: 'unknown', note: null, showDisconnect: false, showUndo: false, pendingDisconnect: false }
  }
  if (!saved) {
    return { kind: 'unlinked', note: TELEGRAM_MANUAL_UNLINKED_NOTE, showDisconnect: false, showUndo: false, pendingDisconnect: false }
  }
  if (!draft) {
    return { kind: 'clearing', note: TELEGRAM_MANUAL_CLEARING_NOTE, showDisconnect: false, showUndo: true, pendingDisconnect: true }
  }
  return { kind: 'linked', note: TELEGRAM_MANUAL_LINKED_NOTE, showDisconnect: true, showUndo: false, pendingDisconnect: false }
}
