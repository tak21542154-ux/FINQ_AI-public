/**
 * 일시정지된 예약매매 전략을 폰 목록에서 어떻게 다룰지 — 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가(고치기 전 실측)★ 폰 `app/(tabs)/scheduled.tsx` 는 상태를 두 갈래로만
 * 나눈다 — `pending_entry`/`entered` 는 「진행중」, **그 밖은 전부 「종료」**. 그런데
 * 백엔드는 되돌릴 수 있는 정지를 `cancelled` 가 아니라 `paused` 로 둔다
 * (`pause_strategies_for_instance` 주석: "'cancelled'(종료)가 아니라 'paused'(복구
 * 가능)로 둔다"). 그래서 인스턴스를 일시정지하거나 긴급정지를 누른 고객의 전략은
 * 폰에서 **「종료」 묶음으로 내려가고**, 배지는 `STATUS_LABEL['paused']` 가 없어
 * 빈칸이며, 카드에는 청산도 안 한 전략의 「실현손익 0원」이 찍히고, 다시 켜는 버튼은
 * 폰 어디에도 없었다(`resume` 호출부 0곳 — PC 는 `StrategyRunList` 에 이미 있다).
 * 고객이 읽을 수 있는 말은 "이 전략은 끝났다" 하나뿐이라, 같은 전략을 새로 등록하게 된다.
 *
 * ★모르면 지어내지 않는다(§178)★ 사유는 서버가 note 에 실제로 남긴 것만 말한다.
 * 자동 정지 마커가 없는 회(고객이 직접 누른 일시정지)에는 사유를 **비워 둔다** —
 * note 에 있던 고객 자신의 메모를 '정지 사유' 라고 부르면 없는 사실을 만드는 것이다.
 */

import { scheduledFailAtLabel } from './scheduledFailAt';

/**
 * 괄호 안에 **가공되지 않은 UTC 시각**이 박힌 자리 — 엔진이 `[instance_stop]` 줄에
 * 넣는다(`scheduled_strategy_engine.py` `datetime.now(timezone.utc).isoformat()`).
 * 표식을 걷고 나면 고객에게는 이 문장만 남았다 ::
 *
 *     사용자 요청 (2026-09-24T04:41:22+00:00) — 인스턴스 정지와 함께 …
 *
 * 한국 고객은 그 04:41 을 제 시각으로 읽어 **아홉 시간 어긋난 시각**을 사실로
 * 믿는다. 서킷브레이커 줄은 같은 이유로 줄째 지워서 피했는데, 이 줄은 안 지운다.
 *
 * offset 이 붙은 꼴만 고른다 — 그것이 기계가 쓴 자국이다. 고객이 손으로 적은
 * 메모 안의 괄호는 건드리지 않는다.
 */
const UTC_IN_PARENS = /\((\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}))\)/g;

/**
 * 그 괄호를 **KST** 로 되돌려 적는다.
 *
 * ★새 어휘를 짓지 않는다★ 시각 꼴은 `scheduledFailAtLabel`(`09/24 13:41 KST`)
 * 한 벌을 그대로 부른다 — 같은 카드가 실패 시각에 이미 쓰는 꼴이고, `Intl` 대신
 * 고정 +09:00 으로 재므로 Hermes 에서도 같은 값이 나온다.
 *
 * ★못 읽으면 손대지 않는다(§178)★ 라벨이 빈 문자열이면 원문을 그대로 둔다.
 * 지어낸 시각보다는 가공 안 된 시각이 낫다.
 *
 * ★PC 와 글자가 같다★ `alpha-desktop/src/lib/pauseNoteText.localizeUtcParens` —
 * 두 벌이 어긋나면 PC 와 폰이 같은 전략에 다른 시각을 적는다.
 */
function localizeUtcParens(text: string): string {
  return text.replace(UTC_IN_PARENS, (whole, iso: string) => {
    const label = scheduledFailAtLabel(iso);
    return label ? `(${label})` : whole;
  });
}

/** 서버가 note 에 남기는 자동 일시정지 표식 — 이 세 가지 말고는 원인을 모른다. */
export type ScheduledPauseCause = 'instance_stop' | 'emergency_stop' | 'circuit_breaker' | 'manual';

export interface ScheduledPausedInput {
  status?: string | null;
  note?: string | null;
  /** 서킷브레이커 자동정지면 'circuit_breaker'. */
  exitReason?: string | null;
  /** 진입 체결 수량. 마커가 복귀 status 를 말해 주지 않을 때 서버가 보는 그 칸. */
  entryFillQty?: number | null;
}

export interface ScheduledPausedView {
  /** 이 전략이 일시정지 상태인가 */
  paused: boolean;
  /** 목록에서 어느 묶음인가 — 일시정지는 끝난 것이 아니므로 '진행중' 이다 */
  group: 'active' | 'closed';
  /** 상태 배지에 적을 말. 모르는 상태면 저장값을 그대로 적는다(이름을 지어내지 않는다). */
  label: string;
  /** 왜 멈췄는지 — 서버 note 에서 표식을 걷어낸 문장. 모르면 null(줄을 그리지 않는다) */
  reason: string | null;
  /** 원인 표식. 알아본 것이 없으면 null */
  cause: ScheduledPauseCause | null;
  /** 재개하면 돌아갈 상태. 마커가 없으면 null — 서버가 보유수량으로 정한다 */
  resumeTo: 'pending_entry' | 'entered' | null;
  /** [재개] 버튼을 그리는가 */
  canResume: boolean;
  /** 재개 버튼 옆/아래에 적을 한 줄. 재개할 수 없으면 빈 문자열 */
  hint: string;
}

/**
 * ★`entering`·`exiting` 이 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★
 * 이 표에 없는 상태는 **저장값 그대로** 나가므로(아래 `scheduledStatusLabel`)
 * 분할매수·분할매도가 도는 동안 배지에 영어 내부 이름 `entering`·`exiting` 이
 * 그대로 찍혔다. 그 상태는 실재한다 — 엔진 `_split_buy_tranche` 는 조각이 남아
 * 있으면 `entering`, `_split_sell_tranche` 는 `exiting` 으로 둔다
 * (`scheduled_strategy_engine.py:3570·3793`).
 * ★새 말을 지어내지 않았다★ 「분할매수」·「분할매도」는 고객이 전략을 등록할 때
 * 직접 읽고 채우는 그 글자다(PC `StrategyForm:1313·1321` ·
 * `EnvSettingsModal:301·307` · `TemplateDetailModal:120·123`).
 * 꾸밈은 이 표의 꼴을 따른다(「감시중」·「보유중」처럼 붙여 쓴다).
 */
const STATUS_LABELS: Record<string, string> = {
  pending_entry: '감시중',
  entered: '보유중',
  entering: '분할매수중',
  exiting: '분할매도중',
  paused: '일시정지',
  exited: '청산완료',
  expired: '만료',
  cancelled: '취소',
};

/**
 * 진행중 묶음에 들어가는 상태 — 일시정지는 되돌릴 수 있으므로 여기다.
 *
 * ★`entering`·`exiting` 이 빠져 있었다(2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★ 그 둘이
 * 없으면 `scheduledGroup` 이 `'closed'` 로 셌고, 분할매수가 **아직 도는 중인**
 * 전략이 「종료」 칸으로 내려가 [취소]·[일시정지] 손잡이까지 사라졌다
 * (`app/(tabs)/scheduled.tsx:889·913·967` 이 `'active'` 일 때만 그린다).
 * 백엔드는 그 둘을 처음부터 «도는 것» 으로 센다 —
 * `scheduled_strategy_engine.ACTIVE_STATUSES:72` =
 * `("pending_entry", "entered", "entering", "exiting")`. 그 잣대를 따른다.
 */
const ACTIVE_STATUSES = ['pending_entry', 'entered', 'entering', 'exiting', 'paused'];

export function isPausedStatus(status?: string | null): boolean {
  return String(status || '').trim() === 'paused';
}

/** 목록 묶음 판정 한 벌 — 화면 두 곳(탭 필터·빈 상태)이 같은 잣대를 쓰게 한다. */
export function scheduledGroup(status?: string | null): 'active' | 'closed' {
  return ACTIVE_STATUSES.includes(String(status || '').trim()) ? 'active' : 'closed';
}

/** 상태 배지 문구 — 모르는 상태에 이름을 지어 주지 않는다(저장값 그대로). */
export function scheduledStatusLabel(status?: string | null): string {
  const s = String(status || '').trim();
  return STATUS_LABELS[s] || s;
}

/**
 * note 에서 **마지막** 일시정지 기록 한 줄만 읽는다.
 *
 * note 는 정지할 때마다 `\n` 으로 덧붙는다(엔진·긴급정지 둘 다). 통째로 보여 주면
 * 지난번 정지 사유까지 지금 사유인 척 섞인다.
 */
function lastPauseLine(note?: string | null): string {
  const lines = String(note || '').split('\n');
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (/\[paused_from=\w+\]/.test(lines[i])) return lines[i];
  }
  return '';
}

function causeOf(line: string, exitReason?: string | null): ScheduledPauseCause | null {
  if (!line) return null;
  if (line.includes('[instance_stop]')) return 'instance_stop';
  if (line.includes('[emergency_stop]')) return 'emergency_stop';
  if (line.includes('[circuit_breaker]') || String(exitReason || '').trim() === 'circuit_breaker') {
    return 'circuit_breaker';
  }
  // `[paused_from=X]` 만 있는 회 = `/pause` 라우트, 곧 고객이 직접 누른 것이다.
  return 'manual';
}

/**
 * 표식을 걷어낸 사람 말. 표식만 있던 줄이면 빈 문자열이 되고, 그때는 아무 말도 안 한다.
 *
 * ★서킷브레이커 줄은 «통째로» 걷어낸다★ 엔진이 남기는 그 줄에는 정지 시각이
 * `(2026-09-11T06:42:11+00:00)` 처럼 **가공되지 않은 UTC** 로 박혀 있다. 마커만
 * 지우고 그대로 찍으면 한국 고객은 그 06:42 를 제 시각으로 읽어 **아홉 시간
 * 어긋난 시각**을 사실로 믿는다 — 틀린 시각은 없는 것만 못하다(§178). 사유와
 * 시각은 바로 아래 `📌 마지막 실패 사유` 줄이 서버 필드(`last_fail_reason`·
 * `last_fail_at`)로 KST 로 되돌려 적는다. PC 도 같은 이유로 이 줄을 줄 끝까지
 * 지운다(`ScheduledStrategyPanel.tsx` `cleanPauseNote`).
 */
function cleanPauseLine(line: string): string {
  const stripped = line
    .replace(/\[circuit_breaker\][^\n]*/g, '')
    .replace(/\[paused_from=\w+\]/g, '')
    .replace(/\[instance_stop\]/g, '')
    .replace(/\[emergency_stop\]/g, '');
  return localizeUtcParens(stripped).trim();
}

/**
 * 복귀 status — 서버 `resume_strategy_row` 와 **같은 자리·같은 순서**로 본다.
 *
 * ★두 곳이 서버와 갈려 있었다(2026-09-26 · 소스로 셌다 · 추측 0건)★
 * ⑴ **마지막 마커를 봤다.** 종전 `resumeToOf` 는 `lastPauseLine` 이 골라 온 «가장
 *    최근» 줄만 봤는데, 서버는 note 전체의 **첫 마커**를 본다
 *    (`re.search` — `scheduled_strategy_engine.resume_strategy_row`). 원인(`cause`)은
 *    최근 것이 맞지만 **복귀 status 는 첫 마커**다 — 그것이 정지 전 상태이기 때문이다.
 * ⑵ **체결 수량 갈래가 없었다.** 정지 sweep 은 `ACTIVE_STATUSES`
 *    (`:72` = `pending_entry`·`entered`·**`entering`**·**`exiting`**)를 훑어
 *    `[paused_from=<그 status>]` 를 붙인다. `entering` 은 **분할매수 진행 중**,
 *    `exiting` 은 **분할매도 진행 중**이다(`:4351`·`:4383`) — 조각 사이를 휴장·연휴까지
 *    건너 며칠씩 머무는 상태라 «지나가는 순간» 이 아니다. 그 회에 멈추면 마커가
 *    `[paused_from=entering]` 이 되어 `null` 로 떨어지고, 화면은 「정지 전 상태가 기록에
 *    없어 보유 여부를 알 수 없습니다 — 증권사·거래소에서 직접 확인하세요」를 띄웠다.
 *    **기록은 있었고**, 이미 체결된 앞 조각만큼 포지션도 **분명히 있었다.**
 *    서버는 그 회에 `entry_fill_qty > 0` 으로 갈라 `entered` 로 되돌린다 — 즉 [재개] 를
 *    누르면 「보유중」이 되는데 화면만 「알 수 없다」고 말하고 있었다.
 *
 * ★추측이 아니다(§178)★ `entry_fill_qty > 0` 은 **실제로 체결된 수량**이라 포지션이
 * 있다는 사실 그 자체다. 그 칸이 아예 없는 회(옛 응답)에는 여전히 `null` 을 내
 * 「알 수 없다」고 말한다 — 없는 것을 아는 척하지 않는다.
 */
function firstMarkedResumeTo(note?: string | null): 'pending_entry' | 'entered' | null {
  const m = /\[paused_from=(\w+)\]/.exec(String(note || ''));
  if (!m) return null;
  return m[1] === 'entered' || m[1] === 'pending_entry' ? m[1] : null;
}

function resumeToByFill(qty?: number | null): 'pending_entry' | 'entered' | null {
  if (qty == null) return null;
  const n = Number(qty);
  if (!Number.isFinite(n)) return null;
  return n > 0 ? 'entered' : 'pending_entry';
}

/**
 * 재개하면 무슨 일이 일어나는지 한 줄.
 *
 * ★서킷브레이커는 다르게 말한다★ 연속 실패로 멈춘 전략을 그냥 다시 켜면 같은 이유로
 * 또 멈춘다. 서버는 재개할 때 실패 카운터를 0으로 되돌리므로(`resume_scheduled`)
 * 켤 수는 있지만, 원인을 안 고치면 되풀이된다는 것을 먼저 적는다.
 */
function hintOf(cause: ScheduledPauseCause | null, resumeTo: 'pending_entry' | 'entered' | null): string {
  if (cause === 'circuit_breaker') {
    return '주문이 연속으로 실패해 자동 정지된 전략입니다 — 원인을 확인한 뒤 재개하세요.';
  }
  if (resumeTo === 'entered') {
    return '재개하면 보유 중인 물량의 청산 조건을 다시 감시합니다.';
  }
  if (resumeTo === 'pending_entry') {
    return '재개하면 진입 조건을 다시 감시합니다.';
  }
  // 마커가 없으면 서버가 보유 수량을 보고 정한다 — 어느 쪽이라고 단정하지 않는다(§178).
  return '재개하면 이 전략의 감시가 다시 시작됩니다.';
}

export function scheduledPausedView(input: ScheduledPausedInput): ScheduledPausedView {
  const status = String(input.status || '').trim();
  const paused = status === 'paused';
  const label = scheduledStatusLabel(status);
  const group = scheduledGroup(status);

  if (!paused) {
    return { paused: false, group, label, reason: null, cause: null, resumeTo: null, canResume: false, hint: '' };
  }

  const line = lastPauseLine(input.note);
  const cause = causeOf(line, input.exitReason);
  const cleaned = cleanPauseLine(line);
  // 고객이 직접 멈춘 회의 note 는 **고객 자신의 메모**다 — 정지 사유라고 부르지 않는다.
  const reason = cause && cause !== 'manual' && cleaned ? cleaned : null;
  const resumeTo = firstMarkedResumeTo(input.note) ?? resumeToByFill(input.entryFillQty);

  return {
    paused: true,
    group,
    label,
    reason,
    cause,
    resumeTo,
    canResume: true,
    hint: hintOf(cause, resumeTo),
  };
}
