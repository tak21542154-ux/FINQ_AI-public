/**
 * connectCheck(폰) — 「인스턴스 추가」가 실제로 무엇을 확인했는지.
 *
 * ★2026-09-06 실측으로 만든 파일(추측 0건 · 소스로 셌다)★
 * PC 는 이미 같은 규칙을 쓴다(`alpha-desktop/src/lib/connectCheck.ts` · 조각 3
 * `7e967cf74`). 폰만 그대로 남아 있었다 — `alpha-mobile/app/instance-add.tsx` 는
 * `api.createInstance()` 가 200 을 주면 「등록 완료 — '이름' 인스턴스가
 * 추가되었습니다」만 띄웠다.
 *
 * ★그 200 이 말해 주는 것은 좁다★ 종착지 `POST /api/instances`
 * (`app/api/routes/instances.py:132`)는 sync 함수이고 하는 일이 셋뿐이다 —
 *   ⑴ `connection_type` 검증 ⑵ OCX×비주식 400 ⑶ DB 한 줄 쓰기.
 * 이 라우트에 `get_adapter`/`get_adapter_async` 호출이 **0건**이다. 즉
 * **증권사·거래소에 붙지 않는다.** 「등록 완료」는 거짓이 아니지만(등록은
 * 실제로 됐다) 고객은 그 다음에 「그럼 키는 맞은 건가」를 알 방법이 없었다.
 * 폰에서는 `crypto-balance` 를 부르는 곳이 **0곳**이었다(grep 0건).
 *
 * ★확인할 수 있는 갈래는 있다★ 코인 계좌(crypto·spot·futures)는 이미 있는
 * READ-ONLY 라우트 `GET /api/instances/{id}/crypto-balance` 가 저장된 키를
 * 복호화해 거래소에 **실제로 잔고를 물어본다**(주문·체결 0건). 주식·선물옵션은
 * 그런 경로가 없다 — `stock-balance` 는 **가동 중인** 런타임 broker 만 읽어
 * (`reason="not_running"`) 방금 만든 계좌에는 쓸 수 없다. 그 갈래는 확인했다고
 * 말하지 않고 **확인하지 않았다고 말한다.**
 *
 * §178 — '확인됨' 의 범위를 넓혀 말하지 않는다. 잔고 조회가 됐다는 것은 거래소가
 * 키를 받아 줬다는 뜻이지 **주문 권한까지 있다는 뜻이 아니다**(업비트·빗썸은
 * 조회 권한만 있는 키를 만들 수 있다).
 */
import { NOT_LOGGED_IN_ACTION_TEXT, apiErrorText, hasApiErrorReason } from './apiErrorText';
import { isAuthExpiredError } from './authExpired';
import { isServerNoAnswerMessage } from './orderSendReach';
import { serverErrorSaid } from './serverErrorReason';
import type { AssetClass } from '../api/client';

export type ConnectVerdictKind =
  | 'verified'     // 거래소가 이 키로 잔고를 실제로 돌려줬다
  | 'unverified'   // 등록만 됐다 — 아직 아무것도 확인하지 않았다
  | 'unreachable'; // 물어봤는데 답을 못 받았다(키·권한·IP 등)

export interface ConnectVerdict {
  kind: ConnectVerdictKind;
  /** Alert 제목으로 나가는 한 줄 */
  title: string;
  /** 그 아래 본문 — 고객이 다음에 무엇을 하면 되는지까지 */
  detail: string;
}

/**
 * 코인 계좌인가 — `crypto-balance` 가 답해 주는 자산군 (백엔드 `:703` 과 같은 목록).
 * ★주식 갈래(`stockConnectCheck`)도 이 한 벌을 읽는다★ 두 라우트는 서로 겹치지
 * 않아야 한다(서버도 코인이 오면 `use_crypto_balance` 로 되돌린다) — 목록이
 * 두 곳에 있으면 언젠가 갈린다.
 */
export function isCryptoBalanceAssetClass(
  assetClass: AssetClass | '' | undefined | string,
): boolean {
  return assetClass === 'crypto' || assetClass === 'spot' || assetClass === 'futures';
}

/**
 * 등록 직후 **읽기전용으로 실제 연결을 확인할 수 있는** 계좌인가.
 *
 * `paper` 는 이 인스턴스가 실제로 가상체결로 도는지다(`paperFieldPlan().paper`).
 * 화면의 모의투자 토글이 아니라 그 판정을 받는 이유 — 국내주식 '모의투자'
 * 브로커(`broker_type='mock'`)는 토글이 꺼져 있어도 백엔드가 MockBroker 를 준다.
 * 모의 계좌는 `crypto-balance` 도 `mock_adapter` 로 되돌리므로 물어볼 것이 없다.
 */
export function canVerifyOnCreate(
  assetClass: AssetClass | '' | undefined,
  paper: boolean,
): boolean {
  return !paper && isCryptoBalanceAssetClass(assetClass);
}

/** 버튼 글자 — 하는 일 그대로 적는다. 확인하지 않는 계좌에 「연결 확인」이라 쓰지 않는다. */
export function connectButtonLabel(
  assetClass: AssetClass | '' | undefined,
  paper: boolean,
): string {
  return canVerifyOnCreate(assetClass, paper) ? '연결 확인하고 추가' : '인스턴스 추가';
}

/**
 * 확인 경로가 없는 계좌(주식·선물옵션·모의)의 등록 성공 문구.
 * ★'완료' 라 말하되 무엇이 완료됐는지를 좁혀서 적는다★
 */
export function unverifiedVerdict(
  assetClass: AssetClass | '' | undefined,
  connectionType: 'openapi' | 'ocx' | '' | undefined,
  paper: boolean,
): ConnectVerdict {
  const title = '계좌가 등록되었습니다 — 연결은 아직 확인하지 않았습니다.';
  if (paper) {
    return {
      kind: 'unverified',
      title,
      detail:
        '모의투자 계좌는 등록만 하면 됩니다. 위에 적힌 곳에 붙는지는 인스턴스를 ' +
        '가동하면 확인됩니다.',
    };
  }
  if (assetClass === 'stock' && connectionType === 'ocx') {
    return {
      kind: 'unverified',
      title,
      detail:
        '이 계좌는 PC 의 HTS(영웅문 등)와 브리지(실행_증권사.bat)를 거칩니다 — 둘 다 켜고 ' +
        '인스턴스를 가동해야 실제로 붙습니다. 폰에서는 확인할 수 없습니다.',
    };
  }
  return {
    kind: 'unverified',
    title,
    detail:
      '입력하신 앱키/시크릿이 증권사에서 통하는지는 이 화면에서 확인하지 않았습니다 — ' +
      '인스턴스를 가동할 때 증권사에 붙습니다. 그때 실패하면 인스턴스 상태에 사유가 뜹니다.',
  };
}

/** `GET /api/instances/{id}/crypto-balance` 응답 중 이 판정이 읽는 부분 */
export interface CryptoBalanceLike {
  available_krw?: number | null;
  total_krw?: number | null;
  total_eval_krw?: number | null;
  holdings?: unknown[];
  reason?: string | null;
}

/**
 * ★2026-09-07 조각 ⓒ-2 (BACKLOG 「실계좌 매매 최종 검증」)★
 * 응답의 `reason` 을 **한 곳에서만** 갈래로 나눈다.
 *
 * 종전에는 이 분류가 `verdictFromCryptoBalance` 안에 인라인으로만 있었다. 목록
 * 화면(이미 등록해 둔 계좌를 다시 확인하는 자리)도 같은 갈래가 필요한데, 거기서
 * 할 말은 다르다 — 「계좌는 등록됐지만」은 방금 등록한 사람에게 하는 말이다.
 * 갈래(백엔드 소스에 매인 부분)는 한 벌로 두고, **문장만** 자리에 맞게 갈린다.
 *
 * 갈래는 백엔드가 실제로 내는 값만 둔다(`app/api/routes/instances.py` 실측):
 *   null → 잔고를 읽었다 · `no_keys` · `no_adapter` · `mock_adapter` ·
 *   `unreadable_balance` · `no_quote` · `error: XxxError`
 * 모르는 사유가 오면 **지어내지 않고** 그 값을 그대로 보여 준다(§178).
 */
export type BalanceReasonBranch =
  | 'ok'          // reason === null — 거래소가 잔고를 돌려줬다
  | 'no_response' // 응답 자체가 없다(통신 실패 등)
  | 'mock'        // mock_adapter — 실계좌에 붙지 않는다
  | 'no_keys'
  | 'no_adapter'
  | 'unreadable'  // unreadable_balance | no_quote
  | 'rejected'    // error: … — 거래소가 이 키를 받아 주지 않았다
  | 'unknown';    // 우리가 모르는 사유 — 값을 그대로 보여 준다

export function balanceReasonBranch(
  resp: CryptoBalanceLike | null | undefined,
): BalanceReasonBranch {
  if (!resp) return 'no_response';
  const reason = (resp.reason ?? null) as string | null;
  if (reason === null) return 'ok';
  if (reason === 'mock_adapter') return 'mock';
  if (reason === 'no_keys') return 'no_keys';
  if (reason === 'no_adapter') return 'no_adapter';
  if (reason === 'unreadable_balance' || reason === 'no_quote') return 'unreadable';
  if (reason.startsWith('error:')) return 'rejected';
  return 'unknown';
}

/** 잔고를 읽었을 때 그 내용을 적는 한 줄. 두 자리(등록 직후·목록)가 같은 말을 쓴다. */
export function balanceReadLine(resp: CryptoBalanceLike | null | undefined): string {
  const krw = typeof resp?.total_krw === 'number' ? resp.total_krw : null;
  const coins = Array.isArray(resp?.holdings) ? resp!.holdings!.length : 0;
  return krw === null && coins === 0
    ? '잔고를 읽었습니다(예수금·보유 코인 없음).'
    : `잔고를 읽었습니다 — 예수금 ${krw === null ? '—' : krw.toLocaleString('ko-KR')}원` +
      (coins > 0 ? ` · 보유 코인 ${coins}종` : '');
}

/**
 * `error: <예외이름>[: <원문 한 줄>]` 에서 **거래소가 말한 것만** 꺼낸다.
 *
 * ★2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹★ 서버가 이제 잔고 갈래에서도 원문을
 * 싣는다(`instances.py` 의 `open_orders_error_reason`). 종전 이 화면은 갈래만 보고
 * 늘 같은 세 줄 점검표를 적었다 — 키가 폐기된 것인지, IP 가 안 풀린 것인지,
 * 호출 제한에 걸린 것인지 고객은 알 수 없었고 셋을 다 뒤져야 했다.
 * ★예외 이름은 안 내보낸다★ 「RuntimeError」 는 고객에게 아무 뜻이 없다
 * (미체결 칸이 먼저 지운 그 글자다). 원문이 없는 회는 종전과 한 글자도 같다.
 *
 * ★2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ — 받는 꼴을 넓혔다★ 주식 잔고
 * (`RawStockBalance`)도 같은 `error: …` 꼴을 실어 오는데 그쪽 `reason` 은
 * `unknown` 이다. 두 화면이 사유를 **다르게 읽으면** 같은 거절이 화면마다 다른
 * 글자로 서므로, 한 벌이 둘을 다 받는다.
 */
export function balanceRejectedSaid(
  resp: { reason?: unknown } | null | undefined,
): string {
  // ★꺼내는 일은 한 벌에 맡긴다(2026-09-19 조각 ᵝ¹ᵅ¹ᵃ¹)★ 같은 여섯 줄이 미체결
  //   칸에도 있었는데 **원문이 없는 회의 행동만 달랐다**(그쪽만 예외 이름을
  //   남겼다). 한 벌로 모아야 한 자리만 고쳐도 둘이 같이 움직인다. 이 함수가
  //   내는 값은 한 글자도 안 바뀐다 — 받는 꼴(`{reason}` 객체)만 여기 남는다.
  const raw = resp?.reason;
  return serverErrorSaid(typeof raw === 'string' ? raw : '');
}

/** 거래소가 말한 것이 있으면 점검표 앞에 그 한 문장을 세운다. */
function rejectedDetail(
  resp: CryptoBalanceLike | null | undefined,
  checklist: string,
): string {
  const said = balanceRejectedSaid(resp);
  return said ? `거래소가 알려 온 사유: ${said} ${checklist}` : checklist;
}

const PERMISSION_NOTE =
  '※ 거래소가 잔고를 돌려줬다는 뜻입니다 — 이 키에 주문 권한까지 있는지는 ' +
  '이것만으로는 알 수 없습니다(조회 전용 키도 여기서는 통과합니다).';

/**
 * 코인 계좌 등록 직후의 읽기전용 확인 결과 → 고객에게 할 말.
 *
 * `reason` 은 백엔드가 실제로 내는 값만 갈래로 둔다(`instances.py` 실측):
 *   null → 잔고를 읽었다 · `no_keys` · `no_adapter` · `mock_adapter` ·
 *   `unreadable_balance` · `no_quote` · `error: XxxError`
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
      };
    case 'ok':
      return {
        kind: 'verified',
        title: '거래소에 실제로 연결됐습니다.',
        detail: `${balanceReadLine(resp)} ${PERMISSION_NOTE}`,
      };
    case 'mock':
      return {
        kind: 'unverified',
        title: '계좌가 등록되었습니다 — 연결은 아직 확인하지 않았습니다.',
        detail:
          '모의 어댑터라 실계좌 잔고를 읽지 않았습니다. 실계좌로 확인하시려면 ' +
          '모의투자 모드를 끄고 등록해 주세요.',
      };
    case 'no_keys':
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 저장된 API 키가 없습니다.',
        detail:
          'Access Key 와 Secret Key 를 다시 입력해 주세요 — 키 없이는 잔고 조회도 ' +
          '주문도 되지 않습니다.',
      };
    case 'no_adapter':
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 이 거래소에 붙지 못했습니다.',
        detail:
          '거래소 선택과 API 키/시크릿을 확인해 주세요. 계속 같으면 고객센터로 ' +
          '알려 주시면 저희가 확인하겠습니다.',
      };
    case 'unreadable':
      return {
        kind: 'unreachable',
        title: '거래소가 답했지만, 잔고를 읽지 못했습니다.',
        detail:
          '계좌는 등록됐습니다. 인스턴스를 가동한 뒤 잔고가 뜨는지 확인해 주세요 — ' +
          '계속 비어 있으면 고객센터로 알려 주세요.',
      };
    case 'rejected':
      return {
        kind: 'unreachable',
        title: '거래소가 이 키를 받아 주지 않았습니다.',
        detail: rejectedDetail(
          resp,
          '계좌는 등록됐습니다. ① Access Key/Secret Key 를 다시 확인하고 ' +
          '② 키에 "자산 조회" 권한이 켜져 있는지 ③ 거래소가 IP 허용을 요구하면 ' +
          '핀큐AI 서버 IP 가 등록돼 있는지 확인해 주세요.',
        ),
      };
    default:
      return {
        kind: 'unreachable',
        title: '계좌는 등록됐지만, 연결을 확인하지 못했습니다.',
        detail: `거래소가 알려 온 사유: ${resp?.reason}. 인스턴스를 가동해 다시 확인해 주세요.`,
      };
  }
}

// ── 이미 등록해 둔 계좌를 「지금도 붙는가」 다시 확인하는 자리 ────────────────
//
// ★2026-09-07 조각 ⓒ-2 — BACKLOG 「실계좌 매매 최종 검증」이 적어 둔 남은 자리★
// 조각 3(PC `7e967cf74`)·조각 ⓒ-3′(폰)이 고친 것은 **등록 화면 하나**다. 그 뒤로
// 인스턴스 목록에는 이 판정이 없었다 — 고객이 두 달 전에 넣은 API 키가 거래소에서
// 만료·폐기됐거나, 거래소가 IP 허용을 새로 걸었거나, 키 권한이 바뀌어도 목록은
// 아무 말도 하지 않았다. 알 수 있는 유일한 길이 **전략을 켜고 주문이 안 나가는 것을
// 보는 것**이었다.
//
// 여기서 부르는 것은 등록 화면과 **같은 READ-ONLY 라우트 하나**다
// (`GET /api/instances/{id}/crypto-balance` — 주문·체결 0건, 새 백엔드 경로 0건).

/**
 * 이 계좌를 **지금 읽기전용으로 확인할 수 있는가.**
 *
 * 등록 직후 판정(`canVerifyOnCreate`)과 같은 규칙이다 — 코인 계좌(crypto·spot·
 * futures)만 답해 주는 라우트이고, 모의 계좌는 서버가 `mock_adapter` 로 되돌린다.
 * 주식·선물옵션은 **확인할 경로가 백엔드에 없다**(`stock-balance` 는 가동 중인
 * 런타임 broker 만 읽는다) — 그 계좌에는 버튼을 만들지 않는다. 못 하는 일을
 * 누를 수 있게 두고 눌러야 알려 주는 것은 §178 이 막는 자리다.
 *
 * `assetClass` 는 호출부가 `dto.asset_class ?? brokerAssetClass(broker_type)` 로
 * 이미 채워 넘긴다(store 가 그렇게 정규화한다).
 */
export function canRecheckConnection(
  assetClass: AssetClass | '' | undefined,
  isMock: boolean,
): boolean {
  return canVerifyOnCreate(assetClass, isMock);
}

/**
 * 목록에서 다시 확인한 결과 → 고객에게 할 말.
 *
 * 갈래는 등록 직후와 **한 벌**(`balanceReasonBranch`)이고 문장만 다르다.
 * ★이미 있는 계좌에 「등록됐습니다」라고 말하지 않는다★ 고객이 방금 등록한 것이
 * 아니다. ★이 확인이 계좌를 바꾸지 않는다★ 실패해도 계좌·키·전략은 그대로다 —
 * 지웠거나 껐다고 넘겨짚지 않는다(§178).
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
      };
    case 'ok':
      return {
        kind: 'verified',
        title: '지금도 거래소에 연결됩니다.',
        detail: `${balanceReadLine(resp)} ${PERMISSION_NOTE}`,
      };
    case 'mock':
      return {
        kind: 'unverified',
        title: '모의 계좌라 확인할 것이 없습니다.',
        detail:
          '이 계좌는 거래소 실계좌에 붙지 않고 가상으로 체결됩니다 — ' +
          'API 키가 맞는지 여기서 확인되는 것이 아닙니다.',
      };
    case 'no_keys':
      return {
        kind: 'unreachable',
        title: '저장된 API 키가 없습니다.',
        detail:
          '이 계좌로는 잔고 조회도 주문도 되지 않습니다. 전략을 켜도 주문이 나가지 ' +
          '않으니, 계좌를 다시 추가하면서 Access Key·Secret Key 를 넣어 주세요.',
      };
    case 'no_adapter':
      return {
        kind: 'unreachable',
        title: '이 거래소에 붙지 못했습니다.',
        detail:
          '거래소와 API 키/시크릿을 확인해 주세요. 계속 같으면 고객센터로 ' +
          '알려 주시면 저희가 확인하겠습니다.',
      };
    case 'unreadable':
      return {
        kind: 'unreachable',
        title: '거래소가 답했지만, 잔고를 읽지 못했습니다.',
        detail:
          '키는 통했을 수 있지만 잔고를 읽지 못했습니다. 잠시 후 다시 확인해 주세요 — ' +
          '계속 같으면 고객센터로 알려 주세요.',
      };
    case 'rejected':
      return {
        kind: 'unreachable',
        title: '거래소가 이 키를 더 이상 받아 주지 않습니다.',
        detail: rejectedDetail(
          resp,
          '이대로면 전략을 켜도 주문이 나가지 않습니다. ① Access Key/Secret Key 가 ' +
          '거래소에서 폐기되지 않았는지 ② 키에 "자산 조회" 권한이 켜져 있는지 ' +
          '③ 거래소가 IP 허용을 요구하면 핀큐AI 서버 IP 가 등록돼 있는지 확인해 주세요.',
        ),
      };
    default:
      return {
        kind: 'unreachable',
        title: '연결을 확인하지 못했습니다.',
        detail: `거래소가 알려 온 사유: ${resp?.reason}. 계좌 설정은 그대로입니다.`,
      };
  }
}

// ── 확인이 «예외» 로 끝난 회 — 서버가 한 말을 버리지 않는다 ──────────────────
//
// ★왜 있나(2026-09-24 · 소스로 셌다 · 추측 0건)★ PC 가 같은 구멍을 먼저 닫았다
// (`alpha-desktop/src/lib/connectCheck.ts` 의 `verdictFromCryptoBalanceError`).
// 폰은 두 자리가 `catch {` 로 **예외를 인자로 받지도 않고** 버린 뒤
// `verdictFromCryptoBalance(null)` / `recheckVerdictFromCryptoBalance(null)` 을 썼다:
//   · `app/instance-add.tsx:271`   (등록 직후 확인)
//   · `app/(tabs)/instances.tsx:459` (목록의 [연결 확인] · 코인 갈래)
// 두 자리의 주석은 「통신이 끊긴 것은 키가 틀린 것이 아니다」라고 적어 두었는데,
// **그 catch 에 닿는 것이 «통신이 끊긴 회» 만이 아니다** — `getInstanceCryptoBalance`
// 는 `api/client.ts` 의 `request()` 라 **2xx 가 아닌 모든 응답**을
// `` `API Error: <상태코드> — <서버가 준 detail>` `` 로 던진다.
//
// ★버려지던 것에 무엇이 섞여 있었나(백엔드 라우트를 읽어 셌다)★
// `GET /api/instances/{id}/crypto-balance`(`app/api/routes/instances.py`)는
//   ⑴ `404 "인스턴스를 찾을 수 없습니다."`
//   ⑵ `400 "코인(crypto)·글로벌 거래소(spot/futures) 인스턴스만 지원합니다."`
//   ⑶ 로그인이 필요한 라우트라 401 갈래(`AuthExpiredError` — 「인증 만료」)
//   ⑷ DB 가 죽은 회의 `503`(`app/services/db_outage_text.py` — 조각 `ᵈʳᵛ-h⁴ᵐ²`)
// 을 **전부 한국어로** 적어 보낸다. 그 한 문장이 여기서 사라졌다.
//
// ★그래서 고객이 읽던 것★ 사유가 무엇이든 늘 같은 한 줄이었고, 그 뒤에
// 「계속 같으면 **API 키/시크릿과 거래소의 IP 허용 설정**을 확인해 주세요」까지 붙었다 —
// 즉 **우리 서버가 못 한 회에 고객이 제 거래소 키를 뒤지게** 만들었다.
//
// ★새 어휘를 0줄 지었다★ 사유 문장은 서버가 적어 보낸 그대로고, 뒤 문장은 종전
// `null` 갈래와 **한 글자도 같다**. 「거래소가 알려 온 사유: 」는 붙이지 않는다 —
// 그 말은 **거래소**가 한 말에 붙는 것이라 우리 서버가 한 말에 붙이면 거짓이 된다.
//
// ★서버가 아무 말도 안 한 회는 종전 그대로다★ 닿지 못한 회
// (`Network request failed`)·본문이 JSON 이 아닌 회는 `hasApiErrorReason` 이
// 「사유 없음」으로 가르고, 타임아웃 두 문장은 `isServerNoAnswerMessage` 가 가른다 —
// 그 말들은 사유가 아니라 **«모름»** 이고, 뜻은 이미 종전 문장이 말하고 있다.
// ★판정을 새로 짓지 않았다★ 셋 다 폰에 이미 있는 한 벌을 그대로 부른다.

/** 예외에서 **서버가 한 말**만 꺼낸다. 없으면 빈 문자열 — 지어내지 않는다(§178). */
function serverSaidFromError(e: unknown): string {
  const anyErr = e as { message?: unknown } | null | undefined;
  const raw = anyErr && typeof anyErr === 'object' ? anyErr.message : e;
  const msg = String(raw ?? '').trim();
  if (!msg || isServerNoAnswerMessage(msg)) return '';
  if (!hasApiErrorReason(e)) return '';
  return apiErrorText(e, '').trim();
}

// ── 인증이 끊긴 회는 «사유를 앞에 세우는» 것만으로는 안 된다 ────────────────
//
// ★지어낸 문제가 아니다 — 조각 `ᵈʳᵛ-h⁴ᵐ¹ᵍ′¹` 이 남긴 자리다(소스로 셌다 · 추측 0건)★
// 위 `withServerSaid` 는 서버가 한 말을 앞에 세우고 **종전 문장을 그대로 뒤에 둔다.**
// 그런데 401 에 `client.ts` 가 던지는 것은 `AuthExpiredError` 이고 그 `message` 는
// 「인증 만료」 **두 낱말**이다(`lib/authExpired.AUTH_EXPIRED_TEXT`). 그래서 고객이
// 읽던 것은 **문장이 아닌 조각 + 서로 반대인 안내**였다:
//   「인증 만료 이번 확인이 끝까지 가지 못했습니다 — 계좌 설정은 그대로입니다.
//    **잠시 후 다시 확인해 주세요.**」
// 기다려도 세션은 안 풀린다 — 몇 번을 눌러도 같은 말이 난다.
// (403 은 `API Error: 403 — Not authenticated` 로 와서 `apiErrorText` 가 이미
//  `NOT_LOGGED_IN_ACTION_TEXT` 로 바꾸는데, 그 뒤에도 같은 「잠시 후 다시」가 붙었다.)
//
// ★앞 문장도 사실이 아니었다★ 이 갈래의 401·403 은 `app/api/deps.py` 의 인증
// 의존성이 **라우트 본문에 들어가기 전에** 낸다. 즉 거래소·증권사에는 물어보지도
// 못했는데 화면은 「거래소 응답을 받지 못했습니다」라고 적었다(§178).
//
// ★판정을 새로 짓지 않았다★ `lib/authExpired.isAuthExpiredError` 는 폰이 이미
// 정해 둔 한 벌이고, 그것이 못 보는 403 은 `apiErrorText` 가 이미 바꿔 놓은
// `NOT_LOGGED_IN_ACTION_TEXT` 로 가른다 — 새 정규식 0개.
//
// ★새 어휘를 최소로 지었다★ 할 일 문장은 `NOT_LOGGED_IN_ACTION_TEXT` 를 **한 글자도
// 안 바꾸고** 그대로 쓰고(PC 와 같은 벌), 「계좌 설정은 그대로입니다」도 종전
// `no_response` 갈래의 글자 그대로다. PC `lib/connectCheck.authBlockedVerdict` 와
// **글자까지 같다.**

/** 인증에서 막힌 회 — 「잠시 후 다시」가 아니라 「다시 로그인」이다. */
export function authBlockedVerdict(base: ConnectVerdict): ConnectVerdict {
  return {
    kind: base.kind,
    title: '로그인이 필요해 확인하지 못했습니다.',
    detail:
      '거래소·증권사에는 물어보지 못했습니다 — 계좌 설정은 그대로입니다. ' +
      NOT_LOGGED_IN_ACTION_TEXT,
  };
}

/**
 * 사유가 있으면 **앞에** 세우고, 종전 문장은 한 글자도 안 바꾼 채 뒤에 둔다.
 * ★주식 갈래(`stockConnectCheck`)도 이 한 벌을 쓴다★ 「서버가 한 말이 있는가」의
 * 판정을 두 벌로 두지 않는다 — 두 라우트가 사유를 싣는 방식이 같기 때문이다
 * (`deps.py` 401 · `db_outage_text` 503 · 라우트의 404 한국어 `detail`).
 * ★인증 갈래만 갈라 나간다★ 위 머리말 참조 — 그 회는 뒤 문장이 **틀린 안내**다.
 */
export function withServerSaid(base: ConnectVerdict, e: unknown): ConnectVerdict {
  if (isAuthExpiredError(e)) return authBlockedVerdict(base);
  const said = serverSaidFromError(e);
  if (said === NOT_LOGGED_IN_ACTION_TEXT) return authBlockedVerdict(base);
  return said ? { ...base, detail: `${said} ${base.detail}` } : base;
}

/** 등록 직후 확인이 예외로 끝난 회 → 고객에게 할 말. */
export function verdictFromCryptoBalanceError(e: unknown): ConnectVerdict {
  return withServerSaid(verdictFromCryptoBalance(null), e);
}

/** 「다시 확인」이 예외로 끝난 회 → 고객에게 할 말. */
export function recheckVerdictFromCryptoBalanceError(e: unknown): ConnectVerdict {
  return withServerSaid(recheckVerdictFromCryptoBalance(null), e);
}
