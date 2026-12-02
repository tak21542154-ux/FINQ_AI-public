// 폰 「예약 매매 등록」 30일 미리보기가 ⟪유효기간을 아예 모른 채⟫ 구간을 끝까지
// 기다린 성적이라는 사실을 결과 상자 위에 한 줄로 적는다 (2026-10-14 · 조각 ᵈʳᵛ-ᵖʳᵛˣᵖⁱʳ)
//
// ★근거(2026-10-14 코드 실측 · 추측 0건)★
//  ⑴ 미리보기 엔진에 유효기간이 ★0건★ — `app/engine/scheduled_preview.py` 의
//    `expire` grep ★0건★ 이고 `PreviewParams` 에 그 칸이 없다. 창은 호출부가 주는
//    `days` 하나이고 폰은 ★언제나 `days: 30`★ 을 보낸다(`app/scheduled-new.tsx` 의
//    `api.previewScheduled({ … days: 30 })`) ⇒ 구간 ★마지막 봉까지★ 진입을 기다린다.
//  ⑵ 실엔진은 그 날이 오면 ⟪진입 전이면 전략을 지운다⟫ —
//    `scheduled_strategy_engine.py:4296`
//    `if expires_at and now >= expires_at and strategy.status == "pending_entry":`
//    → `s.status = "expired"` + 「⏰ 예약 매매 만료 … 진입 조건 미충족 → 자동 취소」.
//  ⑶ 만료 뒤에는 ★새 매수를 하지 않는다★ — 같은 파일 `_expired_blocks_buy`
//    (`:2151`)가 `True` 를 돌려 호출부를 즉시 멈추고
//    「전략 기간이 만료되어 …를 하지 않습니다 — 보유분의 손절·익절은 계속 관리합니다」
//    를 점검에 남긴다 · 반복매매 재무장도 만료면 건너뛴다(`_maybe_recurse` `:4883`
//    `if exp and datetime.now(timezone.utc) >= exp: return`).
//    ★그래서 ⟪보유분 청산⟫ 은 만료로 끊기지 않는다 — 이 문구는 그렇게 말하지 않는다(§178).
//  ⑷ 그 칸은 이 폼에 있고 ★필수★ 로 실린다 — 「유효기간 (일) *」 칸
//    (`scheduled-new.tsx:2444`)과 `expires_in_days: Math.max(1, Math.min(30, Number(expireDays)))`
//    (`:1303`) · 화면 기본값은 `useState('5')` 다 ⇒ ★아무것도 안 만진 고객의 미리보기가
//    이미 어긋난다★ (5일짜리 전략인데 30일을 기다린 성적이다).
//  ⑸ 그런데 미리보기 결과 상자에 그 말이 ★0곳★ 이었다 — 그 상자가 그리던 것은
//    `exitMismatchNote`(목표·손절·보유선·절반익절·자동보유선) ·
//    `recursiveMismatchNote`(몇 바퀴) · `dcaMismatchNote`(진입가가 하나인가) ·
//    결과 줄 · 차트 · `data.note` ★여섯★ 이고 그 안에 「유효기간」·「만료」 는
//    ★한 글자도★ 없었다. 같은 폼의 `expireDaysEntryNote`(`expireDaysEntry.ts`)는
//    ⟪칸에 적은 값이 그대로 등록되는가⟫ 를 보는 다른 판정이고 ★폼 칸 아래★ 에 선다.
//
// ★PC 에는 이 말이 진작부터 있었다 — 폰만 입을 다물었다★
//  `alpha-desktop/src/lib/scheduledEntry.ts` 의 `formSimApproxNotes` 가
//  「**만료 N일** 은 미리보기에 없습니다 — 조회 구간 전체를 돌렸습니다 …」 를 낸다.
//  ★문구를 그대로 옮기지 않는다★ 그쪽 미리보기는 백테스트 서비스라 구간 안에서
//  ⟪여러 번⟫ 재진입하고(거래수가 많다) 폰은 ★한 번★ 에서 멈춘다 — 어긋나는 방향이
//  달라 같은 문장을 쓰면 거짓이 된다(형제 `previewRecursiveNote.ts` 가 센 그 자리다).
//  그래서 `scripts/check_qty_text_parity.py` 의 PC-폰 대조 쌍에 넣지 않는다.
//
// ★어긋나지 않는 회는 침묵한다(§178)★ 유효기간이 ★30일★ 이면 미리보기 창과 같은
//   길이라 기다린 날수가 다르지 않다 — 없는 어긋남을 만들지 않는다.
// ★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면(`undefined`·`null`) ★0픽셀★ ·
//   숫자로 안 읽히는 값(`'abc'`·`'.'`)도 침묵한다 — 그 회는 등록 자체가 422 이고
//   그 사실은 폼 칸 아래 `expireDaysEntryNote` 가 이미 말한다.
// ★수는 ⟪실리는 값⟫ 이다★ 빈칸(→1일)·「45」(→30일)처럼 깎여 실리는 회에도 등록되는
//   그 수를 적는다 — 식은 `expireDaysEntry.ts` 의 `expireDaysSentValue` ★한 벌★ 이고
//   (형제 「분할」·「반복」 줄과 같은 꼴), 깎였다는 사실은 폼 고지가 적는다.
// ★고객이 넣은 값을 몰래 바꾸지 않는다(§178)★ 이 파일은 문구만 만든다.
// ★금액·수익률을 한 글자도 말하지 않는다★ 며칠을 기다리는가만 적는다.
// ★마크다운을 쓰지 않는다★ 이 화면은 `**` 를 그릴 수 있는 자리가 0곳이다 —
//   평문으로 적는다(형제 두 줄과 같은 규칙).

import { expireDaysSentValue } from './expireDaysEntry';

/**
 * 폰이 `/preview` 에 보내는 창의 길이 — `api.previewScheduled({ … days: 30 })`.
 * ★폼이 고를 수 있는 값이 아니다★ 화면에 그 칸이 0개이고 요청에 상수로 박혀 있다.
 */
export const PREVIEW_WINDOW_DAYS = 30;

export interface PreviewExpireInput {
  /**
   * 「유효기간 (일) *」 입력칸(`expireDays` · 숫자 입력칸이라 문자열이다).
   * ★안 넘기면 침묵한다★ `undefined` 는 ⟪고객이 비워 뒀다⟫ 가 아니라
   * ⟪부르는 쪽이 이 칸을 안 넘겼다⟫ 다 — 형제 `previewRecursiveNote` 와 같은 규칙.
   */
  expireDays?: number | string | null;
}

/**
 * 30일 미리보기 결과 위에 띄울 고지. 어긋나지 않으면 `null` — ★그때 화면은 0픽셀★.
 *
 * 형제 세 줄(`exitPreviewMismatchNote`·`previewRecursiveNote`·`previewDcaNote`)과
 * ★다른 사실★ 을 말한다 — 그쪽은 ⟪청산 규칙⟫·⟪몇 바퀴⟫·⟪진입가가 하나인가⟫ 이고
 * 이쪽은 ⟪며칠을 기다린 성적인가⟫ 다. 넷 다 참인 회에는 넷이 다 선다.
 */
export function previewExpireNote(input: PreviewExpireInput): string | null {
  const raw = input.expireDays;
  if (raw === undefined || raw === null) return null;
  const sent = expireDaysSentValue(raw);
  // 숫자로 안 읽히면 등록이 422 다 — 미리보기가 아니라 그 사실을 먼저 말해야 하고,
  // 그 말은 폼 칸 아래 `expireDaysEntryNote` 가 한다. 여기서는 침묵한다.
  if (!Number.isFinite(sent)) return null;
  // 창과 같은 길이면 기다린 날수가 다르지 않다 — 침묵.
  if (sent >= PREVIEW_WINDOW_DAYS) return null;
  return (
    `유효기간이 「${sent}일」 로 실리는 전략인데 이 미리보기는 유효기간을 아예 모릅니다 — ` +
    `최근 ${PREVIEW_WINDOW_DAYS}일 구간의 마지막 날까지 진입 조건을 기다렸습니다. ` +
    `실제 엔진은 등록 후 ${sent}일이 지나도 진입 전이면 그 전략을 「만료」 로 자동 취소하고, ` +
    `만료 뒤에는 새 매수(차수 물타기 추가매수·반복매매 재진입)를 하지 않습니다 ` +
    `— 이미 보유한 수량의 익절·손절만 계속 관리합니다. ` +
    `아래 진입이 구간 시작으로부터 ${sent}일 안에 걸린 것이 아니라면, 그 거래는 ` +
    `등록될 전략에서는 일어나지 않습니다.`
  );
}
