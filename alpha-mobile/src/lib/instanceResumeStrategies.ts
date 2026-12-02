/**
 * 폰 — 계좌(인스턴스)와 **함께 멈춘** 예약매매 전략을 한 번에 켜는 자리의 판정 규칙.
 * 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가★ (2026-09-06 실측) 계좌를 [중지]/[일시정지] 하면 그 계좌 전략이
 * **한꺼번에** paused 가 되는데(`pause_strategies_for_instance`), 폰에서 되살리는
 * 길은 카드마다 [전략 재개] 를 한 건씩 누르는 것뿐이었다. 열 개를 걸어 둔 고객은
 * 열 번을 눌러야 했고, 하나를 빠뜨리면 그 종목만 조용히 멈춘 채 남았다.
 * PC 는 직전 조각(`8ef35b068`)에서 붙었고 **폰에만 길이 없었다**
 * (`resume-strategies` 호출부 모바일 0곳 — grep 0건).
 *
 * ★200 을 '켜졌다' 로 읽지 않는다(§178)★ 백엔드 `POST /api/instances/{id}/
 * resume-strategies` 는 **아무것도 켜지 않았을 때도 HTTP 200** 이다. 계좌가 running
 * 이 아니면 본문이 `{ok:false, reason:'instance_not_running'}` 으로 온다. api 클라이언트는
 * HTTP 상태만 보고 던지므로 예외가 안 났다고 성공이라 읽으면 고객은 전략이 켜진 줄
 * 알고 기다린다 — 시작·정지·일시정지 쪽에서 막은 그 거짓말의 재개판이다.
 *
 * ★안 켠 것을 반드시 말한다★ 같은 'paused' 라도 멈춘 이유가 다르면 백엔드가 켜지
 * 않고 건수만 돌려준다(서킷브레이커·긴급정지·고객이 직접 멈춘 것). 그 건수를 안
 * 적으면 「N건 재개」만 보고 전부 켜진 줄 안다.
 *
 * ★PC 와 같은 말을 한다★ 판정·문구는 데스크톱 `lib/instanceResumeStrategies.ts` 와
 * 같은 규칙이다(패키지가 갈라져 있어 코드는 각자 두되 규칙은 한 벌).
 */

import { INSTANCE_LIST_WHERE, INSTANCE_START_WHERE } from './instanceStartGuide';
import { scheduledPausedView } from './scheduledPausedView';

export interface InstanceResumeStrategiesLike {
  ok?: unknown;
  reason?: unknown;
  instance_status?: unknown;
  resumed?: unknown;
  skipped?: { circuit_breaker?: unknown; emergency_stop?: unknown; manual_pause?: unknown };
  paused_total?: unknown;
}

export interface InstanceResumeStrategiesVerdict {
  /** 실제로 한 건이라도 되살아났는가 — 목록을 다시 읽어야 하는지 */
  resumed: boolean;
  /** 성공으로 띄울지(true) 실패로 띄울지(false) */
  success: boolean;
  /** 알림 제목 */
  title: string;
  /** 고객에게 띄울 본문 한 줄 */
  text: string;
}

const INSTANCE_STATUS_LABEL: Record<string, string> = {
  paused: '일시정지',
  stopped: '중지',
  error: '오류',
};

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** 켜지 않은 것들을 한 문장으로 — 없으면 빈 문자열(0건은 말하지 않는다). */
function skippedText(res: InstanceResumeStrategiesLike | null | undefined): string {
  const cb = count(res?.skipped?.circuit_breaker);
  const em = count(res?.skipped?.emergency_stop);
  const mp = count(res?.skipped?.manual_pause);
  const parts: string[] = [];
  if (cb > 0) parts.push(`연속 실패로 자동정지된 ${cb}건(원인 확인 후 개별 재개)`);
  if (em > 0) parts.push(`긴급정지된 ${em}건`);
  if (mp > 0) parts.push(`직접 멈추신 ${mp}건`);
  if (parts.length === 0) return '';
  return ` ${parts.join(' · ')}은 켜지 않았습니다 — 전략별로 확인해 주세요.`;
}

export function instanceResumeStrategiesVerdict(
  res: InstanceResumeStrategiesLike | null | undefined,
): InstanceResumeStrategiesVerdict {
  // 계좌가 안 돌고 있어 아무것도 켜지 않은 갈래 — 이유를 그대로 말한다.
  if (res?.ok === false) {
    if (res?.reason === 'instance_not_running') {
      const raw = typeof res?.instance_status === 'string' ? res.instance_status.trim() : '';
      const label = INSTANCE_STATUS_LABEL[raw] || raw;
      // ★상태를 모르면 지어내지 않는다★ 서버가 안 알려 준 것은 괄호를 아예 안 붙인다.
      const state = label ? `계좌가 «${label}» 상태입니다` : '계좌가 가동 중이 아닙니다';
      return {
        resumed: false,
        success: false,
        title: '전략을 켜지 않았습니다',
        text:
          `${state} — 전략을 켜지 않았습니다. 먼저 ${INSTANCE_START_WHERE} 을 눌러 주세요. ` +
          '(멈춰 있는 계좌의 전략만 켜면 화면은 중지인데 주문이 나갑니다.)',
      };
    }
    const why = typeof res?.reason === 'string' && res.reason.trim() ? ` 사유: ${res.reason.trim()}` : '';
    return { resumed: false, success: false, title: '일괄 재개 실패', text: `전략을 켜지 못했습니다.${why}` };
  }

  // ★셀 수 있을 때만 건수를 말한다★ 배열이 아니면 서버가 아무 말도 안 한 것이다.
  const n = Array.isArray(res?.resumed) ? res.resumed.length : 0;
  const skipped = skippedText(res);

  if (n > 0) {
    return {
      resumed: true,
      success: true,
      title: '전략 재개됨',
      text: `전략 ${n}건을 다시 켰습니다.${skipped}`,
    };
  }

  // 켠 것이 0건 — 왜 0건인지가 다르다. 「재개됨」이라고 말하지 않는다.
  if (skipped) {
    return {
      resumed: false,
      success: false,
      title: '다시 켠 전략이 없습니다',
      text: `다시 켠 전략이 없습니다.${skipped}`,
    };
  }
  return {
    resumed: false,
    success: false,
    title: '다시 켤 것이 없었습니다',
    text: '계좌와 함께 멈춘 전략이 없습니다 — 다시 켤 것이 없었습니다.',
  };
}

// ── 어느 계좌에 버튼을 그릴지 ────────────────────────────────────────────────

export interface ResumeGroupStrategyLike {
  instance_id?: unknown;
  status?: string | null;
  note?: string | null;
  exit_reason?: string | null;
}

export interface ResumeGroupInstanceLike {
  id?: unknown;
  name?: unknown;
  status?: unknown;
}

export interface InstanceResumeGroup {
  instanceId: number;
  /** 버튼에 적을 계좌 이름 */
  name: string;
  /** 이 계좌에서 «함께 멈춘» 전략 건수 */
  count: number;
  /** 서버가 마지막으로 알려 준 계좌 상태가 running 인가 */
  running: boolean;
  /** running 이 아닐 때만 채워진다 — 누르기 전에 미리 적어 줄 한 줄 */
  notRunningNote: string;
}

function idOf(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * 「계좌와 함께 멈춘 전략」이 남아 있는 계좌만 골라 낸다.
 *
 * ★폰 목록은 한 계좌가 아니다★ `listScheduled` 는 계좌를 가리지 않아 내 **모든 계좌**의
 * 전략을 함께 준다. 그래서 계좌마다 따로 세고, 버튼에 계좌 이름을 적는다 —
 * 「일시정지 N건」 하나에 버튼 하나를 달면 다른 계좌 것까지 켜지는 줄 안다.
 *
 * ★`[instance_stop]` 만 센다★ 서킷브레이커·긴급정지·고객이 직접 멈춘 전략은 백엔드가
 * 켜지 않는다. 그것까지 세어 「N건 재개」라고 적으면 켜지지도 않을 숫자를 약속하는 것이다.
 *
 * ★모르는 계좌에는 버튼을 안 그린다(§178)★ 계좌 목록에 없는 `instance_id` 는 이름도
 * 상태도 모른다. 이름 없는 버튼을 그리면 어느 계좌가 켜지는지 고객이 알 수 없다.
 */
export function instanceStopPausedGroups(
  items: ReadonlyArray<ResumeGroupStrategyLike> | null | undefined,
  instances: ReadonlyArray<ResumeGroupInstanceLike> | null | undefined,
): InstanceResumeGroup[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (!Array.isArray(instances) || instances.length === 0) return [];

  const byId = new Map<number, ResumeGroupInstanceLike>();
  for (const inst of instances) {
    const id = idOf(inst?.id);
    if (id > 0 && !byId.has(id)) byId.set(id, inst);
  }

  const counts = new Map<number, number>();
  for (const s of items) {
    const id = idOf(s?.instance_id);
    if (id <= 0 || !byId.has(id)) continue;
    const view = scheduledPausedView({ status: s?.status, note: s?.note, exitReason: s?.exit_reason });
    if (!view.paused || view.cause !== 'instance_stop') continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }

  const groups: InstanceResumeGroup[] = [];
  counts.forEach((n, id) => {
    const inst = byId.get(id);
    const rawName = typeof inst?.name === 'string' ? inst.name.trim() : '';
    const rawStatus = typeof inst?.status === 'string' ? inst.status.trim() : '';
    const running = rawStatus === 'running';
    const label = INSTANCE_STATUS_LABEL[rawStatus] || rawStatus;
    groups.push({
      instanceId: id,
      // 이름이 비어 있어도 어느 계좌인지는 말해야 한다 — 없는 이름을 지어내지는 않는다.
      name: rawName || `계좌 #${id}`,
      count: n,
      running,
      // ★상태를 모르면 상태를 적지 않는다★ 다만 running 이 아닌 것은 사실이다.
      notRunningNote: running
        ? ''
        : label
          ? `이 계좌는 «${label}» 상태입니다 — 먼저 ${INSTANCE_START_WHERE} 을 눌러야 전략이 켜집니다.`
          : `이 계좌가 가동 중이 아닙니다 — 먼저 ${INSTANCE_START_WHERE} 을 눌러야 전략이 켜집니다.`,
    });
  });

  // 많이 멈춘 계좌를 위로, 같으면 만든 순서(id)로 — 볼 때마다 순서가 바뀌지 않게 한다.
  groups.sort((a, b) => (b.count - a.count) || (a.instanceId - b.instanceId));
  return groups;
}

// ── 계좌를 **못 읽어** 일괄 재개 버튼을 못 그린 갈래에서 할 말 ─────────────────

/**
 * 전략 한 건을 되살리는 버튼에 **그려지는 글자**(`app/(tabs)/scheduled.tsx` 의 카드 버튼).
 * 안내가 이 이름을 짚으므로 버튼 글자와 안내를 두 벌로 두지 않는다.
 */
export const STRATEGY_RESUME_BUTTON_LABEL = '전략 재개';

/**
 * 계좌 목록을 못 읽어 일괄 재개 버튼이 사라진 자리에서 할 말
 * (2026-09-23 · BACKLOG `ᵈʳᵛ-o¹ᵇ⁴ᵃ¹`).
 *
 * ★종전에는 화면이 손수 적었고, 그 줄이 «없는 자리» 를 짚었다★ `scheduled.tsx` 의
 * JSX 안에 「… 계좌가 멈춰 있다면 **계좌 화면이** 멈춘 채로 주문이 나갈 수 있습니다 —
 * 계좌 상태를 확인하신 뒤 눌러 주세요」 라고 박혀 있었다. 폰 하단 탭은
 * 「홈 · 시스템 · 계좌 · 정보 · 시세」 라 「계좌」 라는 글자는 있지만 **그 탭은 잔고 화면**
 * 이고 [시작] 이 0개다 — 계좌를 켜고 상태를 보는 자리는 「시스템」 탭 › 「인스턴스」
 * 하나뿐이다(`instanceStartGuide` 가 그 이름을 한 벌로 들고 있다).
 * 게다가 그 문장은 **어디로 가서 확인하라는 말이 없이** 끝났다.
 *
 * ★같은 갈래의 말이 이미 lib 에 한 벌 있었다★ `singleResumeWhileStopped` 의
 * `unknownStateWarning` 이 같은 사실(계좌를 못 읽었다 · 예약매매는 제 주기로 돈다 ·
 * 그래서 멈춘 채로 주문이 나갈 수 있다)을 이미 `INSTANCE_LIST_WHERE` 로 맺는다.
 * 화면에 사본이 남아 있으면 한쪽을 고칠 때 다른 쪽이 낡는다 — 그래서 여기로 올린다.
 *
 * ★없는 것을 말하지 않는다(§178)★ 「계좌가 멈춰 있다」고 단정하지 않는다. 계좌를 못
 * 읽은 것이 사실의 전부이고, 멈춰 있을 «수» 있다는 데까지만 적는다.
 */
export const RESUME_GROUPS_UNREADABLE_HINT =
  '계좌를 확인하지 못해 일괄 재개 버튼을 그리지 못했습니다. 아래 전략별 ' +
  `[${STRATEGY_RESUME_BUTTON_LABEL}] 는 계좌가 멈춰 있어도 켜지고, 예약매매는 계좌 상태와 ` +
  '상관없이 제 주기로 돌기 때문에 계좌가 멈춰 있는 상태라면 멈춰 있는 채로 주문이 나갈 수 ' +
  `있습니다 — ${INSTANCE_LIST_WHERE} 에서 계좌 상태를 확인하신 뒤 눌러 주세요.`;
