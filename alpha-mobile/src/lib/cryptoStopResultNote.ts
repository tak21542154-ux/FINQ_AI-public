/**
 * ★[중지] 를 누른 고객에게 «그래서 얼마였나» 를 말해 주는 한 문장★
 *
 * 왜 필요한가(2026-09-15 실측 · BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹ᵃ¹ᵃ):
 *   코인 전략 [중지] 라우트(`crypto.py` `stop_strategy`)는 이미
 *   `{"pnl": ..., "trade_count": ..., "numbers_measured": ...}` 를 돌려준다.
 *   그 숫자는 러너가 이번 가동 동안 **실제로 잰 값**이고, 중지하는 그 순간이
 *   아니면 폰이 다시 볼 수 없다 — 러너는 메모리에만 살고, 목록 라우트는 러너가
 *   사라진 뒤엔 DB 에 적힌 값을 낸다.
 *   그런데 폰은 그 본문에서 `open_orders_note` **하나만** 꺼내 읽고 나머지는
 *   버렸다(`crypto-home.tsx` 의 `openOrdersLeftNote(toggleRes.data)` 한 줄 —
 *   2026-09-15 소스로 셈). 그래서 고객은 방금 멈춘 전략이 이번 가동에서 얼마를
 *   벌었는지·몇 번 거래했는지 **아무 데서도 듣지 못했다.**
 *
 * ★모르면 「0원」이라 하지 않는다(§178)★
 * · `numbers_measured === false` 는 «이번 회차를 재지 못했다» 는 뜻이다. 운영은
 *   워커가 둘이라([시작] 과 [중지] 가 다른 프로세스로 갈릴 수 있다) 러너가 이쪽
 *   워커에 없으면 서버가 그 사실을 이 칸으로 말한다. 그때 `pnl`·`trade_count` 는
 *   **전에 적혀 있던 값**이므로 「이번 가동 손익」으로 옮겨 적지 않는다 —
 *   모른다고 말하고 거래소에서 확인하라고 한다.
 * · 칸이 아예 없으면(옛 서버) `null` 이다. 없는 칸을 「0원」으로도, 「모름」으로도
 *   바꿔 읽지 않는다 — 종전과 똑같이 아무 말도 하지 않는다.
 *
 * ★[시작] 에는 이 칸이 없다★ start 라우트는 `numbers_measured` 를 주지 않으므로
 *   같은 자리에서 불러도 `null` 이다.
 *
 * ★문장을 여기서 «짓는» 이유★ `open_orders_note` 와 달리 서버는 이 둘을 숫자로만
 *   준다(문장 칸이 없다). 숫자를 화면 말로 옮기는 규칙이 화면마다 달라지지 않게
 *   여기 한 곳에 둔다 — 금액 표기는 이 화면이 이미 쓰는 꼴
 *   (`+12,345원` / `-12,345원`)을 그대로 쓴다.
 */

/** 그 문장을 띄울 때의 제목. 경고가 아니다 — 중지는 됐고, 결과를 말하는 것이다. */
export const CRYPTO_STOP_RESULT_TITLE = '전략을 중지했습니다';

/** 재지 못한 회차에 하는 말. 숫자를 지어내지 않는다. */
export const CRYPTO_STOP_NOT_MEASURED_TEXT =
  '이번 가동의 손익은 서버가 재지 못했습니다 — 기록이 이 서버에 남아 있지 않습니다. ' +
  '체결 내역은 거래소에서 직접 확인해 주세요.';

/** DB JSON 왕복으로 문자열이 되어 돌아온 숫자까지만 받는다(`coin_pnl_measured` 와 같은 규칙). */
function asFinite(v: unknown): number | null {
  if (typeof v === 'boolean') return null;   // JS 에서 Number(true) 는 1 이다
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function wonText(pnl: number): string {
  const rounded = Math.round(pnl);
  // `-0` 이 「-0원」으로 나가지 않게 한다.
  const n = rounded === 0 ? 0 : rounded;
  return `${n >= 0 ? '+' : ''}${n.toLocaleString()}원`;
}

/**
 * [중지] 응답 본문 → 고객에게 보일 한 문장. 할 말이 없으면 `null`.
 *
 * @param data `POST /api/crypto/strategy/{id}/stop` 의 응답 본문(모양을 믿지 않는다).
 */
export function cryptoStopResultNote(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const measured = (data as { numbers_measured?: unknown }).numbers_measured;
  if (typeof measured !== 'boolean') return null;   // 옛 서버 — 종전과 같이 조용하다
  if (!measured) return CRYPTO_STOP_NOT_MEASURED_TEXT;

  const pnl = asFinite((data as { pnl?: unknown }).pnl);
  // 「쟀다」는데 숫자가 없으면 그 응답을 믿을 근거가 없다 — 지어내지 않고 조용하다.
  if (pnl === null) return null;

  const trades = asFinite((data as { trade_count?: unknown }).trade_count);
  const tradeText =
    trades !== null && trades >= 0 ? ` · 거래 ${Math.round(trades).toLocaleString()}회` : '';
  return `이번 가동 손익 ${wonText(pnl)}${tradeText}`;
}
