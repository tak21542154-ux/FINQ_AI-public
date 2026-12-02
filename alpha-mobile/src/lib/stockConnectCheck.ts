/**
 * stockConnectCheck(폰) — 이미 등록해 둔 **주식 계좌**가 지금도 증권사에 붙는가.
 *
 * ★2026-09-07 조각 ⓒ-2⁸ (BACKLOG 「실계좌 매매 최종 검증」이 적어 둔 남은 자리)★
 * 조각 ⓒ-2(폰 `35c41b00b`)가 목록에 [연결 확인] 을 달았지만 **코인 계좌에만**
 * 달았다. 그 판정(`connectCheck.canRecheckConnection`)은 「주식은 확인 경로가
 * 백엔드에 없다」를 근거로 삼았는데, PC 조각 ⓒ-2⁗(`d109b6606`)가 실측한 대로
 * **그렇지 않다** — `GET /api/instances/{id}/stock-balance`
 * (`app/api/routes/instances.py:913`)가 이미 있고, 그것은 **주문이 실제로 갈**
 * 런타임 broker 에게 잔고를 묻는다. 없던 것은 라우트가 아니라 부르는 폰 코드였다
 * (폰은 이 라우트를 매수 화면에서만 썼다 — `buyableCash`).
 *
 * 그래서 지금 폰 고객에게 벌어지는 일: 국내주식·해외주식 계좌는 목록에서
 * 「실행중」 배지와 마지막 스냅샷 금액만 보인다. 한투 토큰 만료·앱키 재발급·
 * IP 허용 변경, 키움 OCX 는 PC 의 영웅문/브리지가 꺼진 그 순간부터 화면이 한
 * 마디도 하지 않는다. 알 수 있는 유일한 길이 주문이 안 나가는 것을 보는 것이다.
 *
 * ★코인 갈래를 그대로 베끼지 않았다★ 두 라우트는 답하는 범위가 다르다.
 *  · `crypto-balance` 는 저장된 키로 **임시 어댑터를 열어** 중지된 계좌도 답한다.
 *  · `stock-balance` 는 **가동 중인 런타임 broker** 만 읽는다 — 중지된 계좌는
 *    `not_running` 이다. 그래서 중지된 계좌에는 버튼을 만들지 않는다(눌러 봐야
 *    서버가 무엇을 답할지 이미 정해져 있다 · 모바일 요금으로 얻는 것이 없다).
 *
 * ★새 백엔드 경로 0건★ 이미 있는 READ-ONLY 라우트 하나를 그대로 부른다
 * (주문·체결 0줄).
 */
import { cashFieldNote, krwText, type RawStockBalance } from './buyableCash';
import {
  balanceRejectedSaid,
  isCryptoBalanceAssetClass,
  withServerSaid,
  type ConnectVerdict,
} from './connectCheck';

/** 잔고를 물을 수 있는 최소 조건. 값은 목록 카드가 이미 갖고 있는 것들뿐이다. */
export interface StockRecheckTarget {
  assetClass?: string;
  brokerType?: string;
  isMock?: boolean | null;
  status?: string;
}

/**
 * 이 계좌를 **지금 읽기전용으로 확인할 수 있는가.**
 *
 * · 코인 갈래는 `crypto-balance` 가 답한다 — 서버도 `use_crypto_balance` 로
 *   되돌리므로 여기서 겹치지 않는다.
 * · 모의 계좌는 런타임이 `MockBroker` 라 잔고가 «읽히긴 한다». 그 답으로
 *   「지금도 증권사에 연결됩니다」라고 말하면 거짓이다(§178) — 그러니 묻지 않는다.
 *   국내주식 '모의투자' 브로커(`broker_type='mock'`)는 토글이 꺼져 있어도 백엔드가
 *   MockBroker 를 주므로 브로커 이름도 함께 본다(`connectCheck` 가 세운 규칙).
 * · 가동 중이 아니면 서버가 `not_running` 을 줄 것이 이미 정해져 있다.
 */
export function canRecheckStockConnection(t: StockRecheckTarget): boolean {
  if (t.isMock) return false;
  if (t.brokerType === 'mock') return false;
  if (isCryptoBalanceAssetClass(t.assetClass)) return false;
  return t.status === 'running';
}

/** 국내 선물·옵션인가 — 잔고가 읽혀도 **실주문은 전송되지 않는** 자산군. */
function isKrDerivatives(assetClass: string | undefined): boolean {
  return assetClass === 'kr_futures' || assetClass === 'kr_options';
}

/**
 * `stock-balance` 응답의 갈래. 백엔드가 실제로 내는 값만 둔다(`instances.py` 실측):
 *   null → 잔고를 읽었다 · `not_running` · `use_crypto_balance` ·
 *   `unreadable_balance` · `error: XxxError`
 * 모르는 사유가 오면 **지어내지 않고** 그 값을 그대로 보여 준다(§178).
 */
export type StockBalanceBranch =
  | 'ok'           // reason === null — 증권사가 잔고를 돌려줬다
  | 'no_response'  // 응답 자체가 없다(통신 실패 등)
  | 'not_running'  // 서버에 이 계좌의 런타임이 없다
  | 'other_route'  // use_crypto_balance — 갈래가 다른 계좌
  | 'unreadable'   // unreadable_balance
  | 'failed'       // error: … — 증권사 조회가 실패했다
  | 'unknown';

export function stockBalanceBranch(
  resp: RawStockBalance | null | undefined,
): StockBalanceBranch {
  if (!resp) return 'no_response';
  const reason = typeof resp.reason === 'string' ? resp.reason : resp.reason == null ? null : String(resp.reason);
  if (reason === null || reason === '') return 'ok';
  if (reason === 'not_running') return 'not_running';
  if (reason === 'use_crypto_balance') return 'other_route';
  if (reason === 'unreadable_balance') return 'unreadable';
  if (reason.startsWith('error:')) return 'failed';
  return 'unknown';
}

/** 숫자로 읽히는 값만 낸다 — 모르면 `null`(0 으로 넘겨짚지 않는다). */
function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * 잔고를 읽었을 때 그 내용을 적는 한 줄.
 * ★이름표를 못 받은 현금을 「매수가능」이라 부르지 않는다★ 판정은 매수 화면과
 * **같은 한 벌**(`cashFieldNote`)이다 — 옛 키움 브리지는 그 자리에 계좌 총액을 싣는다.
 */
export function stockBalanceReadLine(resp: RawStockBalance | null | undefined): string {
  const cash = num(resp?.available_cash);
  const total = num(resp?.total_asset);
  const fieldNote = resp ? cashFieldNote(resp) : null;
  const cashWord = fieldNote === null ? '현금' : '증권사 잔고 (항목 미확인)';
  const parts: string[] = [];
  if (cash !== null) parts.push(`${cashWord} ${krwText(cash)}원`);
  if (total !== null) parts.push(`총 평가금액 ${krwText(total)}원`);
  const head = parts.length === 0
    ? '증권사가 잔고를 돌려줬습니다.'
    : `증권사가 잔고를 돌려줬습니다 — ${parts.join(' · ')}`;
  return fieldNote === null ? head : `${head}\n${fieldNote}`;
}

/**
 * ★확인된 범위를 넓혀 말하지 않는다(§178)★ 잔고가 읽혔다는 것은 이 계좌의
 * broker 가 증권사에 붙어 있다는 뜻이지 **주문이 체결된다는 뜻이 아니다**
 * (매매 시간·예수금·종목 제한은 주문할 때 증권사가 판정한다).
 */
export const STOCK_PERMISSION_NOTE =
  '※ 지금 이 계좌가 증권사에 붙어 있다는 뜻입니다 — 주문이 실제로 체결되는지는 ' +
  '이것만으로는 알 수 없습니다(매매 시간·예수금·종목 제한은 주문할 때 증권사가 판정합니다).';

/** 국내 선물·옵션은 잔고가 읽혀도 실주문이 전송되지 않는다 — 여기서 숨기지 않는다. */
export const KR_DERIV_NO_ORDER_NOTE =
  '※ 국내 선물·옵션은 지금 실주문이 전송되지 않습니다 — 잔고가 읽혀도 주문은 나가지 않고 ' +
  '체결내역에도 남지 않습니다.';

/**
 * 증권사가 말한 것이 있으면 점검표 **뒤에** 그 한 줄을 세운다(없으면 0줄).
 *
 * ★2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹ᵇ²ᵝ¹ᵅ★ 종전 이 자리는 `reason` 을 **통째로**
 * 옮겨 「증권사가 알려 온 사유: error: RuntimeError」 라고 적었다 — 앞의 `error:`
 * 도 뒤의 `RuntimeError` 도 고객에게 뜻이 없고, 정작 증권사가 말한 것(토큰 만료·
 * IP 미등록·브리지 꺼짐)은 서버가 버리고 있었다. 이제 서버가 원문을 싣고
 * (`instances.py` 의 `open_orders_error_reason`), 여기서는 코인 갈래와 **같은 한 벌**
 * (`balanceRejectedSaid`)로 예외 이름을 지운 뒤에만 적는다.
 *
 * ★빈 「사유:」 를 만들지 않는다(§178)★ 원문이 없는 회는 이 줄이 **안 선다** —
 * 뜻 없는 글자를 사유라고 내놓느니 점검표만 두는 것이 낫다.
 */
export function stockRejectedSaidLine(
  resp: RawStockBalance | null | undefined,
): string {
  const said = balanceRejectedSaid(resp);
  return said ? `\n증권사가 알려 온 사유: ${said}` : '';
}

/**
 * 목록에서 다시 확인한 결과 → 고객에게 할 말.
 *
 * 말투는 코인 갈래(`recheckVerdictFromCryptoBalance`)와 맞춘다: 이미 있는 계좌에
 * 「등록됐습니다」라고 말하지 않고, **이 확인이 계좌를 바꾸지 않는다**는 것을 적는다.
 */
export function recheckVerdictFromStockBalance(
  resp: RawStockBalance | null | undefined,
  assetClass?: string,
): ConnectVerdict {
  const derivTail = isKrDerivatives(assetClass) ? `\n${KR_DERIV_NO_ORDER_NOTE}` : '';
  switch (stockBalanceBranch(resp)) {
    case 'no_response':
      return {
        kind: 'unreachable',
        title: '핀큐AI 서버에 잔고를 물어보지 못했습니다.',
        detail:
          '이번 확인이 끝까지 가지 못했습니다 — 계좌 설정은 그대로입니다. ' +
          '잠시 후 다시 확인해 주세요.',
      };
    case 'ok':
      return {
        kind: 'verified',
        title: '지금도 증권사에 연결됩니다.',
        detail: `${stockBalanceReadLine(resp)}\n${STOCK_PERMISSION_NOTE}${derivTail}`,
      };
    case 'not_running':
      // ★장애가 아니다★ 「연결이 끊겼다」로 말하지 않는다. 다만 배지가 「실행중」인데
      //   여기가 not_running 이면 서버 재시작으로 런타임이 사라진 그 갈래다.
      return {
        kind: 'unverified',
        title: '이 계좌가 서버에서 돌고 있지 않아 확인할 수 없습니다.',
        detail:
          '증권사 잔고는 가동중인 계좌에만 물어볼 수 있습니다. 목록이 「실행중」인데 ' +
          '이 답이 오면 서버가 재시작되며 실행이 내려간 것입니다 — [시작] 을 다시 눌러 주세요.',
      };
    case 'other_route':
      return {
        kind: 'unverified',
        title: '이 계좌는 여기서 확인하는 갈래가 아닙니다.',
        detail: '코인·해외 거래소 계좌는 [연결 확인] 이 거래소 잔고로 물어봅니다.',
      };
    case 'unreadable':
      return {
        kind: 'unreachable',
        title: '증권사가 답했지만, 잔고를 숫자로 읽지 못했습니다.',
        detail:
          '계좌 설정은 그대로입니다. 잠시 후 다시 확인해 주세요 — 계속 같으면 ' +
          'HTS(영웅문 등)로 연결한 계좌는 PC 의 HTS 와 실행_증권사.bat 이 둘 다 켜져 ' +
          '있는지 확인해 주시고, 그래도 같으면 고객센터로 알려 주세요.',
      };
    case 'failed':
      return {
        kind: 'unreachable',
        title: '지금 증권사 잔고를 읽지 못하고 있습니다.',
        detail:
          '이대로면 전략을 켜도 주문이 나가지 않을 수 있습니다. HTS(영웅문 등)로 연결한 ' +
          '계좌는 PC 의 HTS 와 실행_증권사.bat 이 둘 다 켜져 있는지, 앱키로 연결한 계좌는 ' +
          '앱키/시크릿과 IP 허용 설정을 확인해 주세요. ' +
          `계좌 설정은 그대로입니다.${stockRejectedSaidLine(resp)}`,
      };
    default:
      return {
        kind: 'unreachable',
        title: '연결을 확인하지 못했습니다.',
        detail: `서버가 알려 온 사유: ${resp?.reason}. 계좌 설정은 그대로입니다.`,
      };
  }
}

// ★2026-09-24 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′¹ — 주식 [연결 확인] 이 «예외로 끝난 회» 의 사유를 버렸다★
//   코인 갈래는 이미 `recheckVerdictFromCryptoBalanceError` 한 벌을 쓰는데(조각
//   `ᵈʳᵛ-h⁴ᵐ¹ᵍ`·`ᵍ′`), 주식 갈래에는 그 짝이 PC·폰 **둘 다 0건**이었다 —
//   부르는 자리가 `catch` 에서 예외를 버리고 `null` 을 넘겼다.
//
// ★버려지던 것을 백엔드 라우트를 읽어 셌다(추측 0건)★
//   `GET /api/instances/{id}/stock-balance`(`app/api/routes/instances.py:1903`)는
//   broker 가 거절한 회를 **200 + `reason`** 으로 싣는다(그 갈래는 `stockBalanceBranch`
//   가 이미 가른다). 그러니 예외로 오는 것은 **라우트가 못 선 회** 뿐이고, 그 셋이
//   전부 한국어 `detail` 을 싣는다 —
//     ⑴ `404 "인스턴스를 찾을 수 없습니다."`
//     ⑵ 로그인이 필요한 라우트라 `deps.py` 의 401 한국어(인증 만료)
//     ⑶ DB 가 죽은 회의 `503`(`app/services/db_outage_text.py` — 조각 `ᵈʳᵛ-h⁴ᵐ²`)
//   ⑶ 은 **지금 닿는 갈래다** — 2026-09-24 현재 운영 DB 가 쿼터 초과로 죽어 있다.
//
// ★그래서 고객이 읽던 것★ 사유가 무엇이든 늘 「핀큐AI 서버에 잔고를 물어보지
//   못했습니다 … 잠시 후 다시 확인해 주세요」 한 줄이었다. 인증이 만료된 회에도
//   「잠시 후 다시」라고만 했으니 몇 번을 눌러도 같은 말이 났다.
//
// ★새 어휘를 0줄 지었다★ 사유 문장은 서버가 적어 보낸 그대로고, 뒤 문장은 종전
//   `null` 갈래와 **한 글자도 같다**. `STOCK_SAID_LABEL`(「증권사가 알려 온 사유」)은
//   붙이지 않는다 — 여기서 말한 것은 **우리 서버**라 그 이름표는 거짓이 된다(§178).
//
// ★모르는 회에는 한 글자도 안 바꾼다★ 닿지 못한 회·본문이 빈 상태코드·앞단이 그린
//   HTML·타임아웃은 `withServerSaid` 안의 한 벌이 「사유 없음」으로 가른다.
/** 「다시 확인」이 예외로 끝난 회 → 고객에게 할 말. */
export function recheckVerdictFromStockBalanceError(
  e: unknown,
  assetClass?: string,
): ConnectVerdict {
  return withServerSaid(recheckVerdictFromStockBalance(null, assetClass), e);
}
