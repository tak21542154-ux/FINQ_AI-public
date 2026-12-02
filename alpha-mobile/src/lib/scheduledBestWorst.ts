/**
 * 예약 매매 '전략 성과' 카드의 **가장 잘된 / 가장 못된 청산** 두 줄을 만든다.
 *
 * ★고치기 전에 있던 것★ 서버는 진작부터 보내고 있었다 —
 * `app/api/routes/scheduled_strategy.py:1230` 이 청산된 전략 중 원화환산 손익의
 * 최대·최소를 골라 `best_trade`·`worst_trade`(`ScheduledTradeBrief`)로 담는다.
 * 종목명·원화환산액·검산용 원본금액+통화·수익률(%)·청산사유가 다 들어 있다.
 * 그런데 폰 카드(`app/(tabs)/scheduled.tsx`)가 읽는 것은
 * `total_realized_pnl`·`avg_realized_pnl`·`win_rate`·`wins`·`losses`·`closed_trades`
 * **여섯 개뿐**이었다. 고객은 '전체 얼마 벌었나' 는 보는데 **어느 전략이 그 돈을
 * 벌었고 어느 전략이 깎았는지** 를 폰에서 볼 방법이 없었다.
 *
 * ★PC 짝이 생겼다(2026-10-08 · 조각 `ᵈʳᵛ-ᵖᶜᵉˣᵗʳᵉᵐᵉ`)★ 위 머리말은 「PC 짝은
 * 없다 … 이 모듈을 옮겨서 쓰고 두 벌로 적지 마라」 였다. 그 회차가 와서 옮겼다 —
 * `alpha-desktop/src/lib/scheduledBestWorst.ts` 다(청산 사유 표만은 PC 에 이미
 * 있던 `scheduledExitReasonLabel.ts` 를 import 해 ⟪세 벌째⟫ 를 안 만들었다).
 * ★이제 `scripts/check_qty_text_parity.py` 가 글자까지 견준다★ —
 * 「예약매매 최고·최저 청산 판정」·「… 줄」·「… 손익 표기」·「… 수익률 표기」·
 * 「… 원통화 표기」 다섯 짝. 고칠 때는 두 파일을 같이 고쳐라.
 * ★`scheduledExtremeRows` 안의 빈 줄을 지운 이유★ 그 검사는 선언 줄부터
 * **첫 빈 줄 앞까지**만 뽑는다 — 빈 줄이 있으면 '가장 잘된 청산'·'가장 못된
 * 청산'·'유일한 청산' 세 낱말이 검사 밖에 남아 갈라져도 아무도 모른다.
 *
 * 이 모듈은 판정·표기만 한다. 조회·등록·취소 호출 경로는 한 줄도 건드리지 않는다.
 */

/** `ScheduledTradeBrief` 중 이 카드가 실제로 읽는 것만. 전체 타입을 끌어오지 않는다. */
export interface ScheduledTradeBriefLike {
  id?: number | null;
  symbol?: string | null;
  symbol_name?: string | null;
  /** 원화 환산액 */
  realized_pnl?: number | null;
  /** 검산용 원본 금액 */
  realized_pnl_raw?: number | null;
  /** 원본 통화(KRW/USD/USDT) */
  currency?: string | null;
  realized_pnl_pct?: number | null;
  exit_reason?: string | null;
}

export interface ScheduledBestWorstInput {
  best?: ScheduledTradeBriefLike | null;
  worst?: ScheduledTradeBriefLike | null;
  /** 청산 건수. 1건이면 최고=최저라 한 줄만 그린다. */
  closedTrades?: number | null;
}

export interface ScheduledExtremeRow {
  key: 'best' | 'worst' | 'only';
  /** 줄 이름 — '가장 잘된 청산' / '가장 못된 청산' / '유일한 청산' */
  label: string;
  /** 종목명(없으면 심볼, 둘 다 없으면 '—') */
  name: string;
  /** '+123,456원' · 값이 없으면 '—' */
  pnlText: string;
  /** '+2.35%' · 값이 없으면 '' (칸을 비운다) */
  pctText: string;
  /** 'USD +89.20' — 원화로 **환산이 일어났을 때만**. 국내 거래면 null. */
  rawText: string | null;
  /** 색 — true 빨강(수익) · false 파랑(손실) · null 중립(0 또는 모름) */
  positive: boolean | null;
  /** 청산 사유를 고객 말로. 모르는 사유는 원문 그대로 남긴다(§178). */
  exitText: string;
}

/**
 * 실전 엔진(`scheduled_strategy_engine.py`)이 실제로 넣는 `exit_reason` 전부.
 *
 * ★`scheduledPreviewExitLabel`(client.ts)과 왜 따로 두는가★ 그쪽은 **30일
 * 미리보기** 표라 `open_position`·`expired` 가 있고 실전 사유
 * (`hold_line_stop`·`circuit_breaker`·`auto_hold_done`·`close_time`)는 없다.
 * 게다가 그 함수는 `check_qty_text_parity.py` 로 데스크톱 사본과 묶여 있어
 * 여기 필요한 줄을 더하면 폰만 갈라진다. 그래서 실전 표를 따로 둔다.
 * ★모르는 사유를 지우지 않는다★ 표에 없으면 원문 그대로 남긴다 — 빈칸으로
 * 만들면 고객은 무엇 때문에 잘렸는지 영영 못 본다(§178).
 *
 * ★표가 엔진보다 두 줄 모자랐다(2026-09-26 · 백엔드 소스로 셌다 · 추측 0건)★
 * `auto_hold_final`(`scheduled_strategy_engine.py:3154`) · `auto_hold_floor`(`:4487`)
 * 가 `_execute_exit(..., reason)` 으로 들어가 `:2453` 이 그대로 행에 적는데 이 표에
 * 없어서 **자동보유선(#8) 을 쓴 고객만** 성과 카드의 청산 사유를 영문 내부 이름으로
 * 읽었다. 한글은 백엔드가 제 `_EXIT_REASON_LABELS`(`:1206`) 에 들고 있던 말을 그대로
 * 쓴다 — 알림 본문과 같은 낱말이어야 한다.
 * (PC 사본 `scheduledExitReasonLabel.ts` 머리말에 근거를 더 적어 뒀다.)
 */
/**
 * ★`circuit_breaker` 는 ⟪급락⟫ 과 아무 상관이 없다 — 2026-10-15 에 말을 바로잡았다★
 * 엔진이 그 사유를 적는 자리는 ★1곳★ 이고(`scheduled_strategy_engine.py:1652`,
 * `consecutive_failures >= CB_MAX_CONSECUTIVE_FAILURES` 안) ⟪가격⟫ 을 보는 줄이 0줄이다.
 * 진짜 「급락 안전장치」(`:4813` 하드 스탑로스)는 사유가 `stop_loss` 라, 이 표가
 * ★두 사유를 맞바꿔★ 적고 있었다. 근거 전문은 PC 사본 머리말에 있다.
 * (낱말은 서버 것이다 — 알림 제목 「⛔ 서킷브레이커 발동」 · note 「주문 연속 N회
 *  최종실패 → 자동 정지」 · 새 어휘 0단어.)
 */
const EXIT_LABELS: Record<string, string> = {
  take_profit: '목표가 도달(TP)',
  stop_loss: '손절가 도달(SL)',
  trailing_stop: '트레일링 스탑',
  hold_line_stop: '자동보유선 이탈',
  circuit_breaker: '서킷브레이커 정지(주문 연속 실패)',
  auto_hold_done: '자동보유 종료',
  auto_hold_floor: '자동보유선 플로어',
  auto_hold_final: '자동보유선 마무리',
  close_time: '종가 청산',
  expired: '라이선스 만료·계정 정지',
};

/**
 * ★`expired` 는 ⟪이 전략의 유효기간⟫ 과 아무 상관이 없다 — 2026-10-15 에 말을 바로잡았다★
 * 그 사유를 적는 자리는 백엔드에 ★1곳★ 이고(`services/license_service.py:273` ·
 * `stop_user_trading` 안 · 같은 줄에서 `status = "cancelled"`), 그 함수를 부르는 세
 * 자리는 전부 ⟪계정⟫ 사정이다(라이선스 만료 · 무료체험 만료 · 어드민 계정 정지).
 * 전략의 `expires_at` 갈래(`scheduled_strategy_engine.py:4301`)는 `status` 만 적고
 * `exit_reason` 을 ★한 글자도 안 적는다★ ⇒ 「유효기간 만료」 는 그 사건을 한 번도
 * 가리킨 적이 없었다. 근거 전문은 PC 사본 머리말에 있다.
 * (낱말은 서버 것이다 — `instance_manager._account_locked_stop_notice:164`
 *  「라이선스가 만료되었거나 계정이 정지되어」.)
 */
export function scheduledExitReasonLabel(reason?: string | null): string {
  const r = (reason ?? '').trim();
  if (!r) return '';
  return EXIT_LABELS[r] ?? r;
}

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** '+123,456원' · 원 단위로 반올림한다(카드의 총 실현손익과 같은 자리). */
function pnlText(v: number | null): string {
  if (v === null) return '—';
  const r = Math.round(v);
  return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(r).toLocaleString()}원`;
}

/** '+2.35%' · 값이 없으면 빈 문자열(0 은 '0.00%' 로 그린다 — 실제 값이다). */
function pctText(v: number | null): string {
  if (v === null) return '';
  return `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.abs(v).toFixed(2)}%`;
}

/**
 * 원본 통화 금액. **환산이 실제로 일어났을 때만** 낸다 —
 * 통화가 KRW 면 위 `pnlText` 와 같은 값이라 두 번 적을 이유가 없다.
 * 소수 둘째 자리까지(백엔드가 그렇게 반올림해 보낸다).
 */
function rawText(cur: string | null, raw: number | null): string | null {
  const c = (cur ?? '').trim().toUpperCase();
  if (!c || c === 'KRW') return null;
  if (raw === null) return null;
  const sign = raw > 0 ? '+' : raw < 0 ? '-' : '';
  return `${c} ${sign}${Math.abs(raw).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function row(key: ScheduledExtremeRow['key'], label: string, t: ScheduledTradeBriefLike): ScheduledExtremeRow {
  const pnl = num(t.realized_pnl);
  const pct = num(t.realized_pnl_pct);
  const name = (t.symbol_name ?? '').trim() || (t.symbol ?? '').trim() || '—';
  return {
    key,
    label,
    name,
    pnlText: pnlText(pnl),
    pctText: pctText(pct),
    rawText: rawText(t.currency ?? null, num(t.realized_pnl_raw)),
    // 0 원은 수익도 손실도 아니다 — 색을 칠하지 않는다.
    positive: pnl === null || pnl === 0 ? null : pnl > 0,
    exitText: scheduledExitReasonLabel(t.exit_reason),
  };
}

/**
 * ★같은 청산을 두 줄로 그리지 않는다(§178)★ 청산이 1건뿐이면 서버의
 * `best_trade` 와 `worst_trade` 는 **같은 전략**이다(`max`·`min` 이 같은 행을
 * 고른다). 그걸 '가장 잘된' + '가장 못된' 두 줄로 그리면 고객은 청산이 둘인 줄
 * 안다. 그래서 그 경우 **'유일한 청산' 한 줄**로 합친다.
 * 판정은 `id` 로 한다 — 손익이 같은 서로 다른 전략까지 합치면 안 된다.
 * `id` 가 없으면 `closedTrades <= 1` 로 대신 본다.
 *
 * ★없는 것을 지어내지 않는다★ 서버가 `null` 을 주면(청산 0건) 빈 배열이다 —
 * 화면은 아무 줄도 안 그린다.
 */
export function scheduledExtremeRows(input: ScheduledBestWorstInput): ScheduledExtremeRow[] {
  const best = input.best ?? null;
  const worst = input.worst ?? null;
  if (!best && !worst) return [];
  const one = best ?? worst!;
  const bothPresent = !!best && !!worst;
  const sameById = bothPresent && num(best!.id) !== null && num(best!.id) === num(worst!.id);
  const closed = num(input.closedTrades);
  const onlyOne = !bothPresent || sameById || (closed !== null && closed <= 1);
  if (onlyOne) return [row('only', '유일한 청산', one)];
  return [row('best', '가장 잘된 청산', best!), row('worst', '가장 못된 청산', worst!)];
}
