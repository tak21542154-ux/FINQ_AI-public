/**
 * 모의투자 «계좌»(인스턴스) 되돌리기 — 물어볼 말과 결과를 읽는 규칙 한 벌.
 * 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가 (2026-09-10 실측 · 백로그 ㋐-2ᵃ¹ᵃ‴¹ᵐ³)★ 연습이란 망치고 다시 하는
 * 것인데, PC 에는 모의투자 계좌를 되돌리는 길이 **0건**이었다 —
 * `grep -rn 'reset-mock' alpha-desktop/src` 가 아무것도 못 찾는다. 백엔드는 이미
 * `POST /api/instances/{id}/reset-mock` 을 갖고 있는데(`instances.py:1173`) PC 에서만
 * 부르는 곳이 없었다. 고객은 말아먹은 모의 계좌를 지우고 새로 만드는 수밖에 없었다.
 *
 * ★2026-09-10 정정★ 여기 「폰도 부르는 화면이 0곳」이라 적었던 것은 **틀렸다.**
 * 폰은 `app/mock-trading.tsx:338` 에서 부르고 있었다 — 그때의 grep 이
 * `alpha-mobile/src` 만 훑어 `app/` 을 못 봤다. 폰 쪽 실제 구멍은 「없다」가 아니라
 * 「이름 없는 새로고침 아이콘 + 되살릴 수 없다는 말 없음」이었고 따로 고쳤다.
 *
 * ★내장 모의투자 주문판(`PaperTradingPanel`)의 초기화와 다른 것이다★ 그쪽은
 * `POST /api/paper-trading/reset` 으로 **사용자 단위·자산군별** 연습 계좌를
 * 되돌린다(`backend.ts:3679`). 이쪽은 `broker_type='mock'` 으로 만든 **계좌 한 건**의
 * `config['mock_state']` 다 — 예약매매·전략이 쌓아 온 잔고·보유·주문이 여기 있다.
 * 두 개를 한 버튼으로 묶으면 고객이 어느 쪽을 지우는지 모른다.
 *
 * ★실계좌에는 애초에 뜨지 않는다★ 백엔드도 `if not inst.is_mock` 이면 400 으로
 * 막지만(`instances.py:1194`), 막힐 버튼을 그려 놓고 눌렀을 때 거절하는 것은
 * 고객에게 「될 수도 있는 일」로 읽힌다. 화면에서 먼저 가른다.
 */

export interface MockResetTargetLike {
  /** 모의투자 계좌인가 — 서버가 준 `is_mock`. 모르면(undefined) 실계좌로 본다. */
  isMock?: boolean | null
  /** 백엔드 인스턴스 번호 — 없으면 부를 경로가 없다. */
  backendId?: number | null
}

/** 이 계좌에 [초기화] 버튼을 그려도 되는가. */
export function canResetMockInstance(inst: MockResetTargetLike | null | undefined): boolean {
  return inst?.isMock === true && typeof inst?.backendId === 'number'
}

/** 멈추라고 가리킬 버튼 이름의 기본값 — PC 계좌 표의 행동칸 이름이다. */
export const DEFAULT_STOP_LABEL = '[⏹ 중지]'

/**
 * 모의 계좌가 «계좌 설정»이 아니라 **서버의 모의투자 계좌**(DB)에 사는 자산군인가
 * (2026-09-20, ᵈʳᵛ-a⁴).
 *
 * ★ 지어낸 갈래가 아니다 — 백엔드가 이미 그 이름으로 가르고 있다 ★
 * `app/api/routes/instances.py:1986` 의 `DB_BACKED_MOCK_ASSET_CLASSES = {"crypto"}` 다.
 * 그 자산군의 계좌는 `config['mock_state']` 가 아니라 `PaperAccountState`
 * (사용자·자산군 단위 DB 행)에 살아서 **런타임 어댑터가 서 있을 때만** 되돌릴 수 있다 —
 * 멈춰 있는 계좌에 `reset-mock` 을 부르면 라우트가 아무것도 안 지우고 `ok:false` 로
 * 거절한다(`instances.py:2052`).
 */
export function isDbBackedMockAccount(assetClass?: string | null): boolean {
  return String(assetClass ?? '').trim().toLowerCase() === 'crypto'
}

/**
 * 가동 중인 **코인** 모의 계좌에 「멈춘 뒤 되돌려라」고 말하면 안 되는 이유를 적은 꼬리.
 *
 * ★ 고치기 전에 무엇이 틀렸나(2026-09-20 실측 · 소스로 셌다 · 추측 0건) ★
 * 확인창은 가동 중이면 늘 「멈춘 뒤 되돌리려면 {stopLabel} 를 먼저 눌러 주세요」라고
 * 했다. 그런데 코인 모의 계좌에서 그 말을 따르면 **되돌릴 수 있는 유일한 상태를 스스로
 * 없애는** 것이다 — 멈춘 계좌는 위 라우트가 거절하고, 서버가 되돌려 주는 말은
 * 「계좌를 [시작] 한 뒤 다시 [초기화] 를 눌러 주세요」(`MOCK_RESET_NEEDS_RUNNING`)다.
 * 즉 제품이 시킨 대로 한 고객일수록 «중지 → 거절 → 시작 → 다시 초기화» 로 한 바퀴
 * 돌았고, 그 사이 되돌리려던 계좌는 다시 돌기 시작한다.
 * 순서를 뒤집어 적는 것이 같은 일을 시키지 않는 가장 작은 고침이다.
 *
 * ★ 새 사실을 짓지 않았다 ★ 괄호 안의 사정은 백엔드가 이미 고객에게 하는 그 말이다.
 * ★ 막지는 않는다 ★ 가동 중에도 [초기화] 는 그대로 눌린다 — 바뀐 것은 말뿐이다.
 */
export function mockResetStopFirstBreaksIt(stopLabel: string = DEFAULT_STOP_LABEL): string {
  const where = stopLabel.trim() || DEFAULT_STOP_LABEL
  return (
    `다만 코인 모의 계좌는 멈춰 있는 동안에는 되돌릴 수 없으므로(예수금·보유가 계좌 설정이 ` +
    `아니라 서버의 모의투자 계좌에 있습니다), ${where} 를 먼저 누르면 이 초기화가 ` +
    '거절됩니다 — 되돌린 뒤에 멈춰 주세요.'
  )
}

/**
 * 멈춰 있는 «DB 계좌» 모의 계좌에서 [초기화] 를 누른 회에 물을 말
 * (2026-09-20, 조각 ᵈʳᵛ-a⁴ᵃ).
 *
 * ★ 고치기 전에 무엇이 틀렸나(2026-09-20 실측 · 소스로 셌다 · 추측 0건) ★
 * 앞 조각(`ᵈʳᵛ-a⁴`)은 **가동 중** 갈래만 고쳤다. 멈춰 있는 코인 모의 계좌에서
 * [초기화] 를 누르면 확인창은 여전히 「보유 종목과 주문 내역이 모두 지워지고 예수금이
 * 10,000,000원으로 돌아갑니다. 되돌린 뒤에는 되살릴 수 없습니다.」 라고 말했다.
 * 그런데 라우트는 그 회에 **지우기 전에** 되돌아서서(`instances.py:2052`) 한 줄도
 * 안 지우고 `ok:false` 로 거절한다 — 세 문장이 **전부 일어나지 않는다**(§178).
 *
 * ★ 말만 바꾼다 — 막지도, 물음을 없애지도 않았다 ★ [초기화] 는 그대로 눌리고,
 * 눌렀을 때 서버가 하는 일도 종전과 **한 줄도 다르지 않다**. 확인창을 알림창으로
 * 바꾸거나 그 계좌에서 버튼을 흐리게 그리는 것은 화면 규약이라 사람이 정할 자리다.
 *
 * ★ 새 사실을 짓지 않았다 ★ 괄호 안의 사정과 「[시작] 한 뒤 다시 [초기화]」는
 * 백엔드가 이 회에 이미 고객에게 하는 그 말이다(`MOCK_RESET_NEEDS_RUNNING`).
 *
 * `startLabel` 은 **그 앱에서 실제로 누를 수 있는 것**을 적는다 — 없는 버튼을
 * 누르라고 하면 그 안내 자체가 막다른 길이 된다(`stopLabel` 과 같은 규칙).
 */
export function mockResetStoppedRefusedText(
  name: string,
  startLabel: string = DEFAULT_START_LABEL,
): string {
  const who = name.trim() || '이 계좌'
  const go = startLabel.trim() || DEFAULT_START_LABEL
  return (
    `${who} 모의투자 계좌는 지금 멈춰 있어 되돌릴 수 없습니다.\n` +
    '코인 모의 계좌는 예수금·보유가 계좌 설정이 아니라 서버의 모의투자 계좌에 있어, ' +
    '멈춰 있는 동안 누른 [초기화] 는 거절됩니다 — 보유 종목도 주문 내역도 지워지지 않습니다.\n' +
    `${go} 을 누른 뒤 다시 [초기화] 를 눌러 주세요.`
  )
}

/**
 * 누르기 전에 물어볼 말.
 *
 * ★지워지는 것을 백엔드가 실제로 지우는 것과 같게 적는다(§178)★
 * `reset_mock_state` 는 `balance=10,000,000` · `holdings={}` · `orders=[]` ·
 * `config['mock_state']` 제거 · 가동 중이면 런타임 `broker._mock` 까지 되돌린다.
 *
 * ★가동 중이면 그 사실을 한 줄 더 적는다★ 백엔드는 running 이어도 막지 않고
 * 런타임까지 되돌린다 — 즉 **계좌는 계속 돌고**, 걸어 둔 전략이 되돌아간 잔고에서
 * 곧바로 다시 매매한다. 그걸 안 적으면 고객은 「초기화했으니 멈췄겠지」로 읽는다.
 * (막지는 않는다 — 백엔드가 허용하는 일을 화면이 임의로 금지하면, 되돌리려면
 *  계좌를 먼저 내려야 한다는 규칙을 우리가 지어낸 것이 된다.)
 *
 * `stopLabel` 은 **그 앱에서 실제로 누를 수 있는 것**을 적는다. PC 는 같은 줄에
 * [⏹ 중지] 가 있으므로 기본값 그대로다. 폰(`alpha-mobile/src/lib/mockResetVerdict.ts`
 * 는 같은 한 벌)의 모의투자 매매 화면에는 그 버튼이 없어서 「인스턴스 화면의 [중지]」로
 * 가리킨다 — 없는 버튼을 누르라고 하면 그 안내 자체가 막다른 길이 된다.
 */
export function mockResetConfirmText(
  name: string,
  isRunning: boolean,
  stopLabel: string = DEFAULT_STOP_LABEL,
  assetClass?: string | null,
  /** 멈춰 있는 DB 계좌에 가리킬 «다시 켜는» 버튼 이름. 그 앱에 실제로 있는 것. */
  startLabel: string = DEFAULT_START_LABEL,
): string {
  const who = name.trim() || '이 계좌'
  const where = stopLabel.trim() || DEFAULT_STOP_LABEL
  // ★멈춰 있는 DB 계좌에는 «지워진다»고 약속하지 않는다★ (2026-09-20 조각 ᵈʳᵛ-a⁴ᵃ)
  //   그 회는 라우트가 지우기 **전에** 거절하므로 아래 세 문장이 하나도 안 일어난다.
  if (!isRunning && isDbBackedMockAccount(assetClass)) {
    return mockResetStoppedRefusedText(name, startLabel)
  }
  const head =
    `${who} 모의투자 계좌를 처음 상태로 되돌릴까요?\n` +
    '보유 종목과 주문 내역이 모두 지워지고 예수금이 10,000,000원으로 돌아갑니다.\n' +
    '되돌린 뒤에는 되살릴 수 없습니다.'
  if (!isRunning) return head
  const running =
    `${head}\n\n※ 이 계좌는 지금 실행중입니다 — 초기화해도 멈추지 않고, 걸어 둔 전략이 ` +
    '되돌아간 예수금으로 곧바로 다시 매매합니다.'
  // ★멈추라고 시키면 되돌릴 «길» 이 사라지는 자산군이 있다★ 아래 `mockResetStopFirstBreaksIt`.
  return isDbBackedMockAccount(assetClass)
    ? `${running} ${mockResetStopFirstBreaksIt(where)}`
    : `${running} 멈춘 뒤 되돌리려면 ${where} 를 먼저 눌러 주세요.`
}

/**
 * 되돌렸는지 **모르는** 회에 할 말 — 두 조각으로 나눠 둔다
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 * PC 토스트는 «참고»와 «행동»을 갈라 그릴 수 있어(`Toast.tsx` 의 `warning`)
 * 예외 갈래(`mockResetThrown`)가 아래쪽 한 줄만 강조해 싣는다.
 *
 * ★없는 칸을 가리키던 자리다(2026-09-20, 조각 ᵈʳᵛ-a⁵ · 소스로 셌다 · 추측 0건)★
 * 행동 줄은 여태 「목록을 새로고침해 잔고를 확인해 주세요.」 한 벌이었다. 그런데 이
 * 토스트가 뜨는 PC 화면은 `components/trading/UnifiedDashboard.tsx` **한 곳**이고,
 * 그 화면에 셋 다 없다(주석을 뺀 소스를 기계로 셌다):
 *   · 「새로고침」 — **0건.** 누를 수 있는 새로고침 버튼이 그 화면에 없다.
 *   · 「목록」 — 2건이지만 둘 다 다른 것이다(전략 목록 · 서버가 준 200건 상한 툴팁).
 *   · 「잔고」 — 3건이지만 전부 [🔗 연결 확인] 버튼의 툴팁 문장이고, 모의 계좌는
 *     서버가 일부러 안 물어보는 갈래라(`mock_adapter`) 그 버튼으로도 안 채워진다.
 * 고객이 실제로 봐야 하는 칸의 이름은 그 계좌 줄의 **「평가금액」**이다
 * (`<th>평가금액</th>` — 계좌 표의 네 번째 열).
 *
 * ★더 나쁜 것은 «멈춘 계좌» 다★ 그 칸을 채우는 곳은 백엔드 스냅샷 하나뿐이고
 * (`instance_sync_engine` → `hooks/useBackendWS.ts`), 그 엔진이 도는 대상은
 * `status IN ('running','paused')` 다(`instance_sync_engine.py:620` · 주기는 그
 * 루프의 로그 그대로 「자산군별 1~3초」). 즉 멈춘 계좌에서는 무엇을 눌러도 그 칸이
 * 다시 안 채워진다 — 「새로고침해 확인하라」는 말이 **막다른 길**이었다.
 * ★폰이 2026-09-19 에 같은 병을 고쳤다★ 그쪽은 화면마다 실재하는 칸을 가리키게
 * 했고(`alpha-mobile/src/lib/mockResetVerdict.ts` 의 `MOCK_RESET_WHERE`), PC 는
 * 화면이 하나뿐이라 대신 **그 계좌가 도는가**로 갈린다.
 */
export const MOCK_RESET_UNKNOWN_HEAD = '되돌리기 결과를 알 수 없습니다.'

/** 되돌린 계좌의 잔고가 서는 칸 이름 — 계좌 표의 `<th>` 글자 그대로다. */
export const MOCK_RESET_BALANCE_CELL = '평가금액'

/** 멈춰 있는 계좌를 다시 돌리는 버튼 이름 — 같은 줄 「제어」 칸의 글자 그대로다. */
export const DEFAULT_START_LABEL = '[▶ 시작]'

/**
 * 이 회에 **서버에 닿았는가** (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ · 소스로 셌다 · 추측 0건).
 *
 * ★지어낸 갈래가 아니다 — 한 토스트 안에서 앞뒤가 어긋나 있었다★ 되돌리기가
 * 「닿지 못함」(`Failed to fetch`)이나 타임아웃으로 끝난 회에 PC 는 본문에
 * `NETWORK_FAIL_REASON`(「서버에 연결하지 못했습니다 — …」)을 적어 놓고, 바로 아래
 * 행동 줄에는 **「가동 중이라 1~3초 뒤 서버가 잰 값으로 다시 채워집니다」**라고
 * 약속했다. 그 값을 채우는 곳은 백엔드 스냅샷 하나뿐이고(`instance_sync_engine`
 * → `hooks/useBackendWS.ts`) — 방금 닿지 못한 그 서버다. 게다가 같은 회에
 * `clearedMockResetStale` 이 그 칸을 이미 **비워 둔다**(`mockResetStale.ts`) 이므로,
 * 고객은 「1~3초」를 믿고 영영 「아직 받지 못했습니다」인 칸을 들여다본다.
 * 멈춘 계좌 갈래도 같다 — `${DEFAULT_START_LABEL}` 은 백엔드를 부르는 버튼이라
 * 닿지 못하는 동안에는 그것도 안 눌린다.
 *
 * ★폰은 이 자리를 이미 가른다★ `alpha-mobile/src/lib/mockResetVerdict.ts` 의
 * `MockResetReread` — 다시 읽기가 실패한 회에는 **칸을 가리키지 않는다**
 * (「어디를 보라」가 곧 두 번째 거짓말이 되어서다). PC 는 다시 읽을 곳이 없으므로
 * 같은 뜻을 «언제 채워지는가»로 적는다.
 *
 * `'reached'` 는 서버가 답을 준 회(사유 없는 500 등)다 — 그 회는 종전 문장 그대로다.
 * ★안 넘기면 «모른다»★ 닿았다고도 못 닿았다고도 말하지 않는다(§178).
 */
export type MockResetReach = 'reached' | 'unreachable'

/**
 * «어디를 보나» 한 줄 — 가리킬 칸은 하나지만, **채워지는가**가 계좌 상태로 갈린다.
 *
 * @param isRunning 그 계좌가 지금 도는가. ★안 넘기면 «모른다»★ 그 회는 칸 이름만
 *                  적고 채워지는지는 말하지 않는다 — 없는 사실을 짓지 않는다(§178).
 * @param reach     이 회에 서버에 닿았는가. `'unreachable'` 이면 **언제 채워지는지를
 *                  약속하지 않는다** — 채우는 곳이 방금 못 닿은 그 서버다.
 */
export function mockResetUnknownAction(
  isRunning?: boolean | null,
  reach?: MockResetReach | null,
): string {
  const cell = `이 계좌 줄의 「${MOCK_RESET_BALANCE_CELL}」 칸`
  if (reach === 'unreachable') {
    // 닿지 못한 회 — 「1~3초 뒤」도 「지금 확인하라」도 못 한다. 그 칸은 같은 회에
    // 비워 두므로(`mockResetStale`), 다시 닿기 전에는 볼 것이 없다.
    if (isRunning === false) {
      return (
        `${cell}은 서버에 다시 닿아 ${DEFAULT_START_LABEL} 을 누른 뒤에 채워집니다 — ` +
        `그때 확인해 주세요.`
      )
    }
    return `${cell}은 서버에 다시 닿은 뒤에 채워집니다 — 그때 확인해 주세요.`
  }
  if (isRunning === true) {
    return `${cell}을 확인해 주세요 — 가동 중이라 1~3초 뒤 서버가 잰 값으로 다시 채워집니다.`
  }
  if (isRunning === false) {
    return (
      `${cell}은 멈춰 있는 동안에는 서버가 채우지 않습니다 — ` +
      `${DEFAULT_START_LABEL} 을 누른 뒤 그 칸을 확인해 주세요.`
    )
  }
  return `${cell}을 확인해 주세요.`
}

/** 이은 한 줄(머리 + 행동). */
export function mockResetUnknownText(
  isRunning?: boolean | null,
  reach?: MockResetReach | null,
): string {
  return `${MOCK_RESET_UNKNOWN_HEAD} ${mockResetUnknownAction(isRunning, reach)}`
}

export interface MockResetResultLike {
  ok?: unknown
  message?: unknown
}

export interface MockResetVerdict {
  /** 서버가 실제로 되돌렸는가 */
  reset: boolean
  /** 고객에게 띄울 한 줄 */
  text: string
}

/**
 * ★예외가 안 났다고 성공으로 읽지 않는다(§178)★ api 클라이언트는 HTTP `res.ok` 만
 * 보고 던지므로, 본문이 `{ok:false}` 여도 여기까지 온다. 서버가 준 `message` 를
 * 그대로 쓰고 — 없으면 지어내지 않고 모른다고 말한다.
 */
export function mockResetVerdict(
  res: MockResetResultLike | null | undefined,
  /** 그 계좌가 지금 도는가 — «모름» 갈래가 가리킬 칸이 채워지는지 가른다. */
  isRunning?: boolean | null,
): MockResetVerdict {
  const msg = typeof res?.message === 'string' ? res.message.trim() : ''
  if (res?.ok === true) {
    return { reset: true, text: msg || '모의투자 계좌를 처음 상태로 되돌렸습니다.' }
  }
  return {
    reset: false,
    // 서버가 사유를 **준** 회는 한 글자도 안 바뀐다 — 모르는 회가 아니다.
    text: msg
      ? `되돌리지 못했습니다 — ${msg}`
      : mockResetUnknownText(isRunning),
  }
}
