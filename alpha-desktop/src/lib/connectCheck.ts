/**
 * connectCheck — 「연결 테스트」가 실제로 무엇을 확인했는지.
 *
 * ★2026-09-06 실측으로 만든 파일(추측 0건 · 백엔드 소스로 셌다)★
 * 인스턴스 추가 모달의 [연결 테스트] 는 `createInstance()` 하나만 부른다
 * (`InstanceAddModal.handleTest`). 그런데 그 종착지인
 * `POST /api/instances`(`app/api/routes/instances.py:132`)는 **sync 함수**이고
 * 안에서 하는 일은
 *   ⑴ `connection_type` 이 openapi/ocx 인지
 *   ⑵ OCX 인데 국내주식이 아니면 400
 *   ⑶ `instance_manager.create_instance()` — DB 한 줄 쓰기
 * 이 셋뿐이다. **어댑터를 만들지도, 증권사·거래소에 붙지도 않는다** —
 * 이 라우트에 `get_adapter`/`get_adapter_async` 호출이 **0건**이다
 * (`instances.py` 안의 유일한 `get_adapter_async` 는 `:498` 주문 라우트다).
 *
 * ★그래서 무엇이 잘못됐나★ 화면은 그 200 을 받고
 * 「✅ 연결 테스트 성공 — 인스턴스를 추가할 수 있습니다」라고 적었다.
 * App Key 를 한 글자 틀리게 넣어도, 주문 권한 없는 키를 넣어도, IP 허용을 안
 * 해 뒀어도 **똑같이 「연결 테스트 성공」**이다. 고객은 키가 확인됐다고 믿고
 * 전략을 켠 뒤, 주문이 전부 실패하고 나서야 키를 의심하게 된다(§178 가짜 성공).
 *
 * ★확인할 수 있는 갈래는 있다★ 코인 계좌(crypto·spot·futures)는 이미 있는
 * READ-ONLY 라우트 `GET /api/instances/{id}/crypto-balance` 가 저장된 키를
 * 복호화해 거래소에 **실제로 잔고를 물어본다**(주문·체결 0건). 등록 직후 그걸
 * 한 번 부르면 「거래소가 이 키를 받아 줬는가」를 정직하게 말할 수 있다.
 * 주식(국내·해외)은 그런 읽기전용 경로가 없다 — `stock-balance` 는 **가동 중인**
 * 런타임 broker 만 읽어서(`:913`, `reason="not_running"`) 방금 만든 계좌에는
 * 쓸 수 없다. 그 갈래는 확인했다고 말하지 않고 **확인하지 않았다고 말한다.**
 *
 * §178 — '확인됨' 의 범위를 넓혀 말하지 않는다. 잔고 조회가 됐다는 것은
 * 거래소가 키를 받아 줬다는 뜻이지 **주문 권한까지 있다는 뜻이 아니다**
 * (업비트·빗썸은 조회 권한만 있는 키를 만들 수 있다).
 */
import type { AssetClass } from '../types'
import type { LoginMethodId } from './brokerCatalog'
import { COIN_SAID_LABEL, serverErrorSaid } from './serverErrorReason'
import {
  NOT_LOGGED_IN_ACTION_TEXT,
  apiErrorText,
  hasApiErrorReason,
  isServerNoAnswerMessage,
} from './apiErrorText'
import { isAuthFailure } from './authFailure'

export type ConnectVerdictKind =
  | 'verified'     // 거래소가 이 키로 잔고를 실제로 돌려줬다
  | 'unverified'   // 등록만 됐다 — 아직 아무것도 확인하지 않았다
  | 'unreachable'  // 물어봤는데 답을 못 받았다(키·권한·IP 등)

export interface ConnectVerdict {
  kind: ConnectVerdictKind
  /** 굵게 나가는 한 줄 */
  title: string
  /** 그 아래 설명 — 고객이 다음에 무엇을 하면 되는지까지 */
  detail: string
}

/** 코인 계좌인가 — crypto-balance 가 답해 주는 자산군 (백엔드 `:706` 과 같은 목록) */
function isCoin(assetClass: AssetClass | '' | undefined): boolean {
  return assetClass === 'crypto' || assetClass === 'spot' || assetClass === 'futures'
}

/**
 * 등록 직후 **읽기전용으로 실제 연결을 확인할 수 있는** 계좌인가.
 *
 * 모의 계좌는 대상이 아니다 — 모의는 거래소 실계좌에 붙지 않거나(내장 가상체결)
 * 테스트넷·모의도메인으로 가고, `crypto-balance` 도 모의 어댑터면
 * `mock_adapter` 로 되돌린다(`:774`). 무엇에 붙는지는 paperMode 가 이미 적는다.
 */
export function canVerifyOnCreate(
  assetClass: AssetClass | '' | undefined,
  isMock: boolean,
): boolean {
  return !isMock && isCoin(assetClass)
}

/** 버튼 글자 — 하는 일 그대로 적는다. 확인하지 않는 계좌에 「연결 테스트」라 쓰지 않는다. */
export function connectButtonLabel(
  assetClass: AssetClass | '' | undefined,
  isMock: boolean,
): string {
  return canVerifyOnCreate(assetClass, isMock) ? '연결 확인' : '계좌 등록'
}

/**
 * 확인 경로가 없는 계좌(주식·선물옵션·모의)의 등록 성공 문구.
 * ★'성공' 이라 말하되 무엇이 성공했는지를 좁혀서 적는다★
 */
export function unverifiedVerdict(
  assetClass: AssetClass | '' | undefined,
  loginMethod: LoginMethodId | '' | undefined,
  isMock: boolean,
): ConnectVerdict {
  const title = '계좌가 등록되었습니다 — 연결은 아직 확인하지 않았습니다.'
  if (isMock) {
    return {
      kind: 'unverified',
      title,
      detail:
        '모의투자 계좌는 등록만 하면 됩니다. 위에 적힌 곳에 붙는지는 인스턴스를 ' +
        '가동하면 확인됩니다.',
    }
  }
  if (loginMethod === 'ocx') {
    return {
      kind: 'unverified',
      title,
      detail:
        '이 계좌는 본인 PC 의 HTS(영웅문 등)와 브리지(실행_증권사.bat)를 거칩니다 — ' +
        '둘 다 켜고 인스턴스를 가동해야 실제로 붙습니다. 지금 화면에서는 확인할 수 없습니다.',
    }
  }
  return {
    kind: 'unverified',
    title,
    detail:
      '입력하신 앱키/시크릿이 증권사에서 통하는지는 이 화면에서 확인하지 않았습니다 — ' +
      '인스턴스를 가동할 때 증권사에 붙습니다. 그때 실패하면 인스턴스 상태에 사유가 뜹니다.',
  }
}

/** `GET /api/instances/{id}/crypto-balance` 응답 중 이 판정이 읽는 부분 */
export interface CryptoBalanceLike {
  available_krw?: number | null
  total_krw?: number | null
  total_eval_krw?: number | null
  holdings?: unknown[]
  reason?: string | null
}

/**
 * 거래소가 키를 거절한 회에 짚어 줄 세 가지. 고객이 **자기 손으로** 확인할 수 있는
 * 것만 적는다.
 */
const REJECTED_CHECKLIST =
  '계좌는 등록됐습니다. ① Access Key/Secret Key 를 다시 확인하고 ' +
  '② 키에 "자산 조회" 권한이 켜져 있는지 ③ 거래소가 IP 허용을 요구하면 ' +
  '핀큐AI 서버 IP 가 등록돼 있는지 확인해 주세요.'

/**
 * 거래소가 말한 것이 있으면 점검표 **앞에** 그 한 문장을 세운다.
 *
 * ★왜 있나(2026-09-19 조각 ᵝ¹ᵅ¹ᵇ — 소스로 셌다)★ 백엔드는 이 갈래에서 이미 원문을
 * 싣고 있었다(`instances.py` 의 `open_orders_error_reason` — `error: <예외이름>:
 * <원문>`). 그런데 이 화면은 갈래만 보고 `reason` 을 **한 글자도 안 쓰고 버려서**,
 * 키가 폐기된 것인지 · IP 가 안 풀린 것인지 · 호출 제한에 걸린 것인지 고객은 알 수
 * 없었고 늘 같은 세 줄 점검표를 받아 셋을 다 뒤져야 했다. 폰은 같은 자리를 먼저
 * 고쳤다(`alpha-mobile/src/lib/connectCheck.rejectedDetail`) — 즉 같은 거절을
 * 폰에서는 읽고 PC 에서는 못 읽었다. **글자까지 폰과 같게** 맞춘다.
 *
 * ★예외 이름은 안 내보낸다★ 「RuntimeError」 는 고객에게 뜻이 없다. 꺼낼 원문이
 * 없는 회(`error: TimeoutError`)는 종전과 **한 글자도 같은** 점검표뿐이다 —
 * 지어내지 않는다(§178).
 */
function rejectedDetail(reason: string, checklist: string = REJECTED_CHECKLIST): string {
  const said = serverErrorSaid(reason)
  return said ? `${COIN_SAID_LABEL}${said} ${checklist}` : checklist
}

const PERMISSION_NOTE =
  '※ 거래소가 잔고를 돌려줬다는 뜻입니다 — 이 키에 주문 권한까지 있는지는 ' +
  '이것만으로는 알 수 없습니다(조회 전용 키도 여기서는 통과합니다).'

/**
 * 서버 응답 → 갈래 하나. **등록 직후와 «다시 확인» 이 같은 갈래를 쓴다** — 문장만
 * 다르다(폰 `alpha-mobile/src/lib/connectCheck.balanceReasonBranch` 와 같은 벌).
 * 여기서 가르지 않고 각 판정이 제 손으로 갈랐더니, 갈래 하나를 고칠 때 한쪽만
 * 고쳐질 자리가 생겼다.
 */
export type BalanceReasonBranch =
  | 'no_response' | 'ok' | 'mock' | 'no_keys'
  | 'no_adapter' | 'unreadable' | 'rejected' | 'unknown'

export function balanceReasonBranch(
  resp: CryptoBalanceLike | null | undefined,
): BalanceReasonBranch {
  if (!resp) return 'no_response'
  const reason = (resp.reason ?? null) as string | null
  if (reason === null) return 'ok'
  if (reason === 'mock_adapter') return 'mock'
  if (reason === 'no_keys') return 'no_keys'
  if (reason === 'no_adapter') return 'no_adapter'
  if (reason === 'unreadable_balance' || reason === 'no_quote') return 'unreadable'
  if (reason.startsWith('error:')) return 'rejected'
  return 'unknown'
}

/** 잔고를 실제로 읽은 회에 적는 한 줄 — 숫자는 서버가 준 것만 적는다(§178). */
export function balanceReadLine(resp: CryptoBalanceLike | null | undefined): string {
  const krw = typeof resp?.total_krw === 'number' ? resp.total_krw : null
  const coins = Array.isArray(resp?.holdings) ? resp.holdings.length : 0
  return krw === null && coins === 0
    ? '잔고를 읽었습니다(예수금·보유 코인 없음).'
    : `잔고를 읽었습니다 — 예수금 ${krw === null ? '—' : krw.toLocaleString('ko-KR')}원` +
      (coins > 0 ? ` · 보유 코인 ${coins}종` : '')
}

/**
 * 코인 계좌 등록 직후의 읽기전용 확인 결과 → 고객에게 할 말.
 *
 * `reason` 은 백엔드가 실제로 내는 값만 갈래로 둔다(`instances.py` 실측):
 *   null → 잔고를 읽었다 · `no_keys`(:722) · `no_adapter`(:757) ·
 *   `mock_adapter`(:774) · `unreadable_balance`(:778) · `no_quote`(:800) ·
 *   `error: XxxError`(:753·:768·:903)
 * 모르는 사유가 오면 **지어내지 않고** 그 값을 그대로 보여 준다(§178).
 */
export function verdictFromCryptoBalance(
  resp: CryptoBalanceLike | null | undefined,
): ConnectVerdict {
  switch (balanceReasonBranch(resp)) {
    case 'no_response':
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 거래소 응답을 받지 못했습니다.',
        detail:
          '잠시 후 인스턴스를 가동해 다시 확인해 주세요. 계속 같으면 API 키/시크릿과 ' +
          '거래소의 IP 허용 설정을 확인해 주세요.',
      }
    case 'ok':
      return {
        kind: 'verified',
        title: '거래소에 실제로 연결됐습니다.',
        detail: `${balanceReadLine(resp)} ${PERMISSION_NOTE}`,
      }
    case 'mock':
      return {
        kind: 'unverified',
        title: '계좌가 등록되었습니다 — 연결은 아직 확인하지 않았습니다.',
        detail:
          '모의 어댑터라 실계좌 잔고를 읽지 않았습니다. 실계좌로 확인하시려면 ' +
          '모의투자 모드를 끄고 등록해 주세요.',
      }
    case 'no_keys':
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 저장된 API 키가 없습니다.',
        detail:
          'Access Key 와 Secret Key 를 다시 입력해 주세요 — 키 없이는 잔고 조회도 ' +
          '주문도 되지 않습니다.',
      }
    case 'no_adapter':
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 이 거래소에 붙지 못했습니다.',
        detail:
          '거래소 선택과 API 키/시크릿을 확인해 주세요. 계속 같으면 고객센터로 ' +
          '알려 주시면 저희가 확인하겠습니다.',
      }
    case 'unreadable':
      return {
        kind: 'unreachable',
        title: '거래소가 답했지만, 잔고를 읽지 못했습니다.',
        detail:
          '계좌는 등록됐습니다. 인스턴스를 가동한 뒤 잔고가 뜨는지 확인해 주세요 — ' +
          '계속 비어 있으면 고객센터로 알려 주세요.',
      }
    case 'rejected':
      return {
        kind: 'unreachable',
        title: '거래소가 이 키를 받아 주지 않았습니다.',
        detail: rejectedDetail(String(resp?.reason ?? '')),
      }
    default:
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 연결을 확인하지 못했습니다.',
        detail: `${COIN_SAID_LABEL}${resp?.reason}. 인스턴스를 가동해 다시 확인해 주세요.`,
      }
  }
}

// ── 이미 등록해 둔 계좌를 「지금도 붙는가」 다시 확인하는 자리 ────────────────
//
// ★2026-09-19 조각 ᵝ¹ᵅ¹ᵇ¹ — BACKLOG 가 「PC 에는 그 자리가 없다」고 적어 둔 곳★
// 폰은 계좌 목록 카드에 [연결 확인] 을 갖고 있고(`alpha-mobile/app/(tabs)/
// instances.tsx` — `canRecheckConnection`·`recheckVerdictFromCryptoBalance`),
// PC 의 `verdictFromCryptoBalance` 를 부르는 곳은 `Step2Broker`·`InstanceAddModal`
// **둘 다 등록 화면**이라 고객이 눌러서 다시 확인하는 갈래가 0곳이었다.
// 두 달 전에 넣은 API 키가 거래소에서 폐기됐거나 · 거래소가 IP 허용을 새로 걸었거나 ·
// 키 권한이 바뀌어도, PC 고객이 알 수 있는 길은 **전략을 켜고 주문이 안 나가는 것을
// 보는 것**뿐이었다.
//
// ★대시보드가 이미 적는 사유와 다른 일이다★ `instanceAssetNote` 는 평가금액 칸 옆에
// 사유 한 조각을 적지만, 그것은 **폴링이 도는 계좌**(`running`/`paused`)에만 있고
// 「무엇을 고치면 되는지」까지 말하지 않는다. 여기서 주는 것은 고객이 **누른 그 순간**
// 의 판정과 ①②③ 점검표다.
//
// ★새 백엔드 경로를 만들지 않았다★ 등록 화면이 부르는 READ-ONLY 라우트
// `GET /api/instances/{id}/crypto-balance` 하나를 그대로 부른다(주문·체결 0건).

/**
 * 목록에서 **다시 확인할 수 있는** 계좌인가 — 등록 직후와 같은 규칙이다.
 *
 * 주식·선물옵션은 `stock-balance` 가 가동 중인 런타임 broker 만 읽어서
 * (`instances.py:913` — `reason="not_running"`) 목록에서 누를 자리가 아니다.
 * 못 하는 일을 누를 수 있게 두고 눌러야 알려 주는 것은 §178 이 막는 자리다.
 */
export function canRecheckConnection(
  assetClass: AssetClass | '' | undefined,
  isMock: boolean,
): boolean {
  return canVerifyOnCreate(assetClass, isMock)
}

/** 거절당한 회에 짚어 줄 세 가지 — 「방금 등록했다」가 아니라 「이미 쓰던 키」다. */
const RECHECK_REJECTED_CHECKLIST =
  '이대로면 전략을 켜도 주문이 나가지 않습니다. ① Access Key/Secret Key 가 ' +
  '거래소에서 폐기되지 않았는지 ② 키에 "자산 조회" 권한이 켜져 있는지 ' +
  '③ 거래소가 IP 허용을 요구하면 핀큐AI 서버 IP 가 등록돼 있는지 확인해 주세요.'

/**
 * 목록에서 다시 확인한 결과 → 고객에게 할 말.
 *
 * 갈래는 등록 직후와 **한 벌**(`balanceReasonBranch`)이고 문장만 다르다.
 * ★이미 있는 계좌에 「등록됐습니다」라고 말하지 않는다★ 고객이 방금 등록한 것이
 * 아니다. ★이 확인이 계좌를 바꾸지 않는다★ 실패해도 계좌·키·전략은 그대로다 —
 * 지웠거나 껐다고 넘겨짚지 않는다(§178). 글자는 폰과 같은 벌이다.
 */
export function recheckVerdictFromCryptoBalance(
  resp: CryptoBalanceLike | null | undefined,
): ConnectVerdict {
  switch (balanceReasonBranch(resp)) {
    case 'no_response':
      return {
        kind: 'unreachable',
        title: '거래소 응답을 받지 못했습니다.',
        detail:
          '이번 확인이 끝까지 가지 못했습니다 — 계좌 설정은 그대로입니다. ' +
          '잠시 후 다시 확인해 주세요.',
      }
    case 'ok':
      return {
        kind: 'verified',
        title: '지금도 거래소에 연결됩니다.',
        detail: `${balanceReadLine(resp)} ${PERMISSION_NOTE}`,
      }
    case 'mock':
      return {
        kind: 'unverified',
        title: '모의 계좌라 확인할 것이 없습니다.',
        detail:
          '이 계좌는 거래소 실계좌에 붙지 않고 가상으로 체결됩니다 — ' +
          'API 키가 맞는지 여기서 확인되는 것이 아닙니다.',
      }
    case 'no_keys':
      return {
        kind: 'unreachable',
        title: '저장된 API 키가 없습니다.',
        detail:
          '이 계좌로는 잔고 조회도 주문도 되지 않습니다. 전략을 켜도 주문이 나가지 ' +
          '않으니, 계좌를 다시 추가하면서 Access Key·Secret Key 를 넣어 주세요.',
      }
    case 'no_adapter':
      return {
        kind: 'unreachable',
        title: '이 거래소에 붙지 못했습니다.',
        detail:
          '거래소와 API 키/시크릿을 확인해 주세요. 계속 같으면 고객센터로 ' +
          '알려 주시면 저희가 확인하겠습니다.',
      }
    case 'unreadable':
      return {
        kind: 'unreachable',
        title: '거래소가 답했지만, 잔고를 읽지 못했습니다.',
        detail:
          '키는 통했을 수 있지만 잔고를 읽지 못했습니다. 잠시 후 다시 확인해 주세요 — ' +
          '계속 같으면 고객센터로 알려 주세요.',
      }
    case 'rejected':
      return {
        kind: 'unreachable',
        title: '거래소가 이 키를 더 이상 받아 주지 않습니다.',
        detail: rejectedDetail(String(resp?.reason ?? ''), RECHECK_REJECTED_CHECKLIST),
      }
    default:
      return {
        kind: 'unreachable',
        title: '연결을 확인하지 못했습니다.',
        detail: `${COIN_SAID_LABEL}${resp?.reason}. 계좌 설정은 그대로입니다.`,
      }
  }
}

/**
 * 백엔드에 로그인돼 있지 않아 이 PC 에만 추가되는 경우.
 * 종전에는 이 갈래도 「✅ 연결 테스트 성공」이었다 — 서버에 계좌가 만들어지지도
 * 않았는데 성공이라 말한 것이다(§178).
 */
export function localOnlyVerdict(): ConnectVerdict {
  return {
    kind: 'unverified',
    title: '이 PC 에만 추가됩니다 — 서버에는 등록되지 않았습니다.',
    detail:
      '로그인 정보가 없어 계좌를 서버에 만들지 못했습니다. 화면에서 보이기는 하지만 ' +
      '전략 가동·주문은 되지 않습니다. 로그인 후 다시 추가해 주세요.',
  }
}

// ── 확인이 «예외로» 끝난 회 — 서버가 적어 보낸 사유를 버리지 않는다 ──────────
//
// ★지어낸 문제가 아니다 — 소스로 셌고 운영에서 쟀다(2026-09-24, 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵍ`)★
// 네 자리가 전부 `catch {` 로 **예외를 인자로 받지도 않고** 버린 뒤
// `verdictFromCryptoBalance(null)` / `recheckVerdictFromCryptoBalance(null)` 을 썼다:
//   · `components/modals/InstanceAddModal.tsx:142`  (등록 직후 확인)
//   · `components/login/Step2Broker.tsx:374`        (첫 계좌 등록)
//   · `components/modals/InstanceKeyRelinkModal.tsx:75` (키 교체 뒤 확인)
//   · `components/trading/UnifiedDashboard.tsx:720` (목록의 [연결 확인])
// 네 자리의 주석은 하나같이 「통신이 끊긴 것은 키가 틀린 것이 아니다」라고 적어 두었다.
// 그런데 **그 catch 에 닿는 것이 «통신이 끊긴 회» 만이 아니다** — 이 갈래가 부르는
// `getCryptoBalance` 는 `apiFetch`(`api/backend.ts:285`)라 **2xx 가 아닌 모든 응답**을
// `` `<경로> → <상태코드>: <본문>` `` 으로 던진다.
//
// ★버려지던 것에 무엇이 섞여 있었나(백엔드 라우트를 읽어 셌다)★
// `GET /api/instances/{id}/crypto-balance`(`app/api/routes/instances.py:1355`)는
//   ⑴ `404 "인스턴스를 찾을 수 없습니다."`
//   ⑵ `400 "코인(crypto)·글로벌 거래소(spot/futures) 인스턴스만 지원합니다."`
//   ⑶ 로그인이 필요한 라우트라 `deps.py` 의 401 한국어
//   ⑷ DB 가 죽은 회의 `503`(`app/services/db_outage_text.py` — 조각 `ᵈʳᵛ-h⁴ᵐ²`)
// 을 **전부 한국어 `detail` 로** 적어 보낸다. 그 한 문장이 여기서 사라졌다.
//
// ★그래서 고객이 읽던 것★ 사유가 무엇이든 늘 같은 한 줄이었고, 등록 갈래는 그 뒤에
// 「계속 같으면 **API 키/시크릿과 거래소의 IP 허용 설정**을 확인해 주세요」까지 붙였다 —
// 즉 **우리 서버가 못 한 회에 고객이 제 거래소 키를 뒤지게** 만들었다. 2026-09-24
// 현재 운영 DB 가 쿼터 초과로 죽어 있어(`/health` → `db:"error"`) 실제로 닿는 갈래다.
//
// ★새 어휘를 0줄 지었다★ 사유 문장은 서버가 적어 보낸 그대로고, 뒤 문장은 종전
// `null` 갈래와 **한 글자도 같다**. `COIN_SAID_LABEL` 은 붙이지 않는다 — 그 말은
// 「**거래소**가 알려 온 사유」라 우리 서버가 한 말에 붙이면 거짓이 된다.
//
// ★서버가 아무 말도 안 한 회는 종전 그대로다★ 닿지 못한 회(`Failed to fetch`)·
// 본문이 빈 상태코드·앞단이 그린 HTML 은 `hasApiErrorReason` 이 「사유 없음」으로
// 가르고, 타임아웃 두 문장은 `isServerNoAnswerMessage` 가 가른다 — 그 말들은
// 사유가 아니라 **«모름»** 이고(그 함수의 머리말이 「부르는 쪽이 이 자를 먼저
// 대야 한다」고 적어 둔 그 자리다), 뜻은 이미 종전 문장이 말하고 있다.

/** 예외에서 **서버가 한 말**만 꺼낸다. 없으면 빈 문자열 — 지어내지 않는다(§178). */
function serverSaidFromError(e: unknown): string {
  const anyErr = e as { message?: unknown } | null | undefined
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : e
  const msg = String(raw ?? '').trim()
  if (!msg || isServerNoAnswerMessage(msg)) return ''
  if (!hasApiErrorReason(e)) return ''
  return apiErrorText(e, '').trim()
}

// ── 인증이 끊긴 회는 «사유를 앞에 세우는» 것만으로는 안 된다 ────────────────
//
// ★지어낸 문제가 아니다 — 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵍ′¹` 이 남긴 자리다(소스로 셌다 · 추측 0건)★
// 위 `withServerSaid` 는 서버가 한 말을 앞에 세우고 **종전 문장을 그대로 뒤에 둔다.**
// 그 종전 문장들의 끝이 하나같이 「잠시 후 다시 확인해 주세요」다
// (`recheckVerdictFromCryptoBalance(null)` · `verdictFromCryptoBalance(null)` ·
// `recheckVerdictFromStockBalance(null)`). 인증이 끊긴 회에 그대로 붙이면
// 고객이 읽는 것은 **서로 반대인 두 문장**이다:
//   「로그인이 필요합니다 — 다시 로그인한 뒤 시도해 주세요. 이번 확인이 끝까지
//    가지 못했습니다 — 계좌 설정은 그대로입니다. **잠시 후 다시 확인해 주세요.**」
// 기다려도 세션은 안 풀린다 — 몇 번을 눌러도 같은 말이 난다.
//
// ★앞 문장도 사실이 아니었다★ 이 갈래의 401·403 은 `app/api/deps.py` 의 인증
// 의존성이 **라우트 본문에 들어가기 전에** 낸다. 즉 거래소·증권사에는 물어보지도
// 못했는데 화면은 「거래소 응답을 받지 못했습니다」라고 적었다(§178).
//
// ★판정을 새로 짓지 않았다★ `lib/authFailure.isAuthFailure` 는 제품이 이미 정해 둔
// 한 벌이고(`→ 401|403`), 그것이 못 보는 회는 `apiErrorText` 가 이미
// `NOT_LOGGED_IN_ACTION_TEXT` 로 바꿔 놓은 사유로 가른다 — 새 정규식 0개.
//
// ★새 어휘를 최소로 지었다★ 할 일 문장은 제품에 이미 있는 `NOT_LOGGED_IN_ACTION_TEXT`
// 를 **한 글자도 안 바꾸고** 그대로 쓰고(PC·폰 같은 벌), 「계좌 설정은 그대로입니다」도
// 종전 `no_response` 갈래의 글자 그대로다.

/** 인증에서 막힌 회 — 「잠시 후 다시」가 아니라 「다시 로그인」이다. */
export function authBlockedVerdict(base: ConnectVerdict): ConnectVerdict {
  return {
    kind: base.kind,
    title: '로그인이 필요해 확인하지 못했습니다.',
    detail:
      '거래소·증권사에는 물어보지 못했습니다 — 계좌 설정은 그대로입니다. ' +
      NOT_LOGGED_IN_ACTION_TEXT,
  }
}

/**
 * 사유가 있으면 **앞에** 세우고, 종전 문장은 한 글자도 안 바꾼 채 뒤에 둔다.
 * ★주식 갈래(`stockConnectCheck`)도 이 한 벌을 쓴다★ 「서버가 한 말이 있는가」의
 * 판정을 두 벌로 두지 않는다 — 두 라우트가 사유를 싣는 방식이 같기 때문이다
 * (`deps.py` 401 · `db_outage_text` 503 · 라우트의 404 한국어 `detail`).
 * ★인증 갈래만 갈라 나간다★ 위 머리말 참조 — 그 회는 뒤 문장이 **틀린 안내**다.
 */
export function withServerSaid(base: ConnectVerdict, e: unknown): ConnectVerdict {
  if (isAuthFailure(e)) return authBlockedVerdict(base)
  const said = serverSaidFromError(e)
  if (said === NOT_LOGGED_IN_ACTION_TEXT) return authBlockedVerdict(base)
  return said ? { ...base, detail: `${said} ${base.detail}` } : base
}

/** 등록 직후 확인이 예외로 끝난 회 → 고객에게 할 말. */
export function verdictFromCryptoBalanceError(e: unknown): ConnectVerdict {
  return withServerSaid(verdictFromCryptoBalance(null), e)
}

/** 「다시 확인」이 예외로 끝난 회 → 고객에게 할 말. */
export function recheckVerdictFromCryptoBalanceError(e: unknown): ConnectVerdict {
  return withServerSaid(recheckVerdictFromCryptoBalance(null), e)
}
