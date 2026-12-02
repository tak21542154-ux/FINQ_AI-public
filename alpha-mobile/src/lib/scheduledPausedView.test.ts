import { describe, it, expect } from 'vitest';
import {
  isPausedStatus,
  scheduledGroup,
  scheduledPausedView,
  scheduledStatusLabel,
} from './scheduledPausedView';

// 백엔드가 실제로 남기는 문자열 그대로 — 지어낸 형식으로 테스트하면 못 잡는다.
const INSTANCE_STOP =
  '\n[paused_from=entered] [instance_stop] 인스턴스 수동 정지 (2026-09-06T01:02:03+00:00)' +
  ' — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.';
const EMERGENCY =
  '\n[paused_from=pending_entry] [emergency_stop] 사용자 긴급정지 — 긴급정지로 자동 일시정지됨. 재개는 수동.';
const CIRCUIT =
  '\n[paused_from=entered] [circuit_breaker] 주문 연속 3회 최종실패 → 자동 정지 ' +
  '(2026-09-06T01:02:03+00:00) | 마지막 사유: 잔고 부족 — 자동 재개 없음, 원인 확인 후 수동 재개 필요';

describe('scheduledGroup — 일시정지는 종료가 아니다', () => {
  it('paused 는 진행중 묶음이다', () => {
    expect(scheduledGroup('paused')).toBe('active');
  });
  it('감시중·보유중도 진행중이다', () => {
    expect(scheduledGroup('pending_entry')).toBe('active');
    expect(scheduledGroup('entered')).toBe('active');
  });
  it('실제로 끝난 것만 종료다', () => {
    expect(scheduledGroup('exited')).toBe('closed');
    expect(scheduledGroup('expired')).toBe('closed');
    expect(scheduledGroup('cancelled')).toBe('closed');
  });
  it('모르는 상태는 진행중이라 말하지 않는다', () => {
    expect(scheduledGroup('weird')).toBe('closed');
    expect(scheduledGroup(null)).toBe('closed');
  });
  /**
   * ★2026-09-27 · 조각 ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ★ 분할매수·분할매도가 **아직 도는 중인** 전략이
   * 「종료」 칸으로 내려앉았다. 엔진은 조각이 남아 있으면 `entering`(매수)·
   * `exiting`(매도) 으로 두고(`scheduled_strategy_engine.py:3570·3793`) 그 둘을
   * 처음부터 «도는 것» 으로 센다(같은 파일 `ACTIVE_STATUSES:72`).
   */
  it('분할매수·분할매도가 도는 중인 전략은 진행중이다', () => {
    expect(scheduledGroup('entering')).toBe('active');
    expect(scheduledGroup('exiting')).toBe('active');
  });
});

describe('★분할 진행 상태는 영어 내부 이름으로 뜨지 않는다 (ᵈʳᵛ-ˢᵖˡⁱᵗˡᵃᵇ)★', () => {
  it('entering 은 분할매수중', () =>
    expect(scheduledStatusLabel('entering')).toBe('분할매수중'));
  it('exiting 은 분할매도중', () =>
    expect(scheduledStatusLabel('exiting')).toBe('분할매도중'));
  /** 백엔드 사유문 표기표(`_STRATEGY_STATUS_LABELS`)와 **같은 글자**여야 한다. */
  it('영어 토큰이 배지로 새지 않는다', () => {
    expect(scheduledStatusLabel('entering')).not.toBe('entering');
    expect(scheduledStatusLabel('exiting')).not.toBe('exiting');
  });
  /** 비슷한 이름을 지어 붙이지 않는다(§178) — 표에 없으면 저장값 그대로다. */
  it('비슷한 이름에 한글을 지어 붙이지 않는다', () => {
    expect(scheduledStatusLabel('entering_soon')).toBe('entering_soon');
    expect(scheduledGroup('entering_soon')).toBe('closed');
  });
});

describe('scheduledStatusLabel — 이름을 지어내지 않는다', () => {
  it('paused 는 일시정지', () => expect(scheduledStatusLabel('paused')).toBe('일시정지'));
  it('모르는 상태는 저장값 그대로 (빈칸을 찍지 않는다)', () => {
    expect(scheduledStatusLabel('weird')).toBe('weird');
  });
  it('없으면 빈 문자열', () => expect(scheduledStatusLabel(null)).toBe(''));
});

describe('isPausedStatus', () => {
  it('paused 만 참', () => {
    expect(isPausedStatus('paused')).toBe(true);
    expect(isPausedStatus('entered')).toBe(false);
    expect(isPausedStatus(undefined)).toBe(false);
  });
});

describe('scheduledPausedView — 재개 버튼', () => {
  it('일시정지가 아니면 아무 말도 안 한다', () => {
    const v = scheduledPausedView({ status: 'entered', note: '메모' });
    expect(v.paused).toBe(false);
    expect(v.canResume).toBe(false);
    expect(v.reason).toBeNull();
    expect(v.hint).toBe('');
  });

  it('일시정지면 재개할 수 있다', () => {
    expect(scheduledPausedView({ status: 'paused', note: INSTANCE_STOP }).canResume).toBe(true);
  });

  it('청산·취소된 전략에는 재개 버튼이 없다', () => {
    for (const st of ['exited', 'expired', 'cancelled']) {
      expect(scheduledPausedView({ status: st, note: INSTANCE_STOP }).canResume).toBe(false);
    }
  });
});

describe('scheduledPausedView — 사유는 서버가 남긴 것만', () => {
  it('인스턴스 정지: 표식을 걷어낸 사람 말만 남는다', () => {
    const v = scheduledPausedView({ status: 'paused', note: INSTANCE_STOP });
    expect(v.cause).toBe('instance_stop');
    expect(v.reason).toContain('인스턴스 정지와 함께 자동 일시정지됨');
    expect(v.reason).not.toContain('[paused_from');
    expect(v.reason).not.toContain('[instance_stop]');
  });

  it('긴급정지도 원인을 알아본다', () => {
    const v = scheduledPausedView({ status: 'paused', note: EMERGENCY });
    expect(v.cause).toBe('emergency_stop');
    expect(v.reason).toContain('긴급정지로 자동 일시정지됨');
  });

  it('서킷브레이커는 exit_reason 만으로도 알아본다', () => {
    const v = scheduledPausedView({ status: 'paused', note: '\n[paused_from=entered] 자동정지', exitReason: 'circuit_breaker' });
    expect(v.cause).toBe('circuit_breaker');
    expect(v.hint).toContain('원인을 확인한 뒤 재개하세요');
  });

  it('★가공되지 않은 UTC 시각을 카드에 흘리지 않는다★ 서킷브레이커 줄은 통째로 걷어낸다', () => {
    // 엔진이 남기는 그 줄에는 정지 시각이 UTC ISO 로 박혀 있다. 마커만 지우고
    // 찍으면 한국 고객이 06:42 를 제 시각으로 읽어 아홉 시간 어긋난다(§178).
    // 사유·시각은 화면이 `last_fail_reason`·`last_fail_at` 으로 KST 로 적는다.
    const v = scheduledPausedView({ status: 'paused', note: CIRCUIT });
    expect(v.cause).toBe('circuit_breaker');
    expect(v.reason).toBeNull();
    expect(v.canResume).toBe(true);
    expect(v.resumeTo).toBe('entered');
  });

  it('서킷브레이커 줄 «앞»에 있던 고객 메모는 지우지 않는다', () => {
    const v = scheduledPausedView({
      status: 'paused',
      note: '삼성전자 실적발표 대기 [paused_from=entered] [circuit_breaker] 주문 연속 3회 최종실패 (2026-09-06T01:02:03+00:00)',
    });
    expect(v.cause).toBe('circuit_breaker');
    expect(v.reason).toBe('삼성전자 실적발표 대기');
  });

  it('★고객이 직접 멈춘 회의 메모를 정지 사유라고 부르지 않는다★', () => {
    // `/pause` 라우트는 고객 note 뒤에 마커만 붙인다 — 그 앞은 고객 자신의 메모다.
    const v = scheduledPausedView({ status: 'paused', note: '삼성전자 실적발표 대기 [paused_from=pending_entry]' });
    expect(v.cause).toBe('manual');
    expect(v.reason).toBeNull();
  });

  it('표식이 아예 없으면 원인도 사유도 없다', () => {
    const v = scheduledPausedView({ status: 'paused', note: '메모만 있다' });
    expect(v.cause).toBeNull();
    expect(v.reason).toBeNull();
    expect(v.resumeTo).toBeNull();
    // 그래도 재개는 할 수 있다 — 서버가 보유 수량으로 복귀 상태를 정한다.
    expect(v.canResume).toBe(true);
    expect(v.hint).toBe('재개하면 이 전략의 감시가 다시 시작됩니다.');
  });

  it('note 가 비어도 터지지 않는다', () => {
    const v = scheduledPausedView({ status: 'paused' });
    expect(v.canResume).toBe(true);
    expect(v.reason).toBeNull();
  });

  it('★지난 정지 사유를 지금 사유인 척 섞지 않는다★ 마지막 기록만 읽는다', () => {
    const v = scheduledPausedView({ status: 'paused', note: CIRCUIT + INSTANCE_STOP });
    expect(v.cause).toBe('instance_stop');
    expect(v.reason).not.toContain('연속 3회');
  });
});

describe('scheduledPausedView — 재개하면 무엇이 일어나는지', () => {
  it('보유 중이던 전략은 청산 감시로 돌아간다', () => {
    const v = scheduledPausedView({ status: 'paused', note: INSTANCE_STOP });
    expect(v.resumeTo).toBe('entered');
    expect(v.hint).toContain('청산 조건을 다시 감시');
  });

  it('진입 대기였던 전략은 진입 감시로 돌아간다', () => {
    const v = scheduledPausedView({ status: 'paused', note: EMERGENCY });
    expect(v.resumeTo).toBe('pending_entry');
    expect(v.hint).toContain('진입 조건을 다시 감시');
  });

  it('마커 값이 이상하면 돌아갈 상태를 단정하지 않는다', () => {
    const v = scheduledPausedView({ status: 'paused', note: '[paused_from=exited] [instance_stop] x' });
    expect(v.resumeTo).toBeNull();
  });

  it('서킷브레이커는 되풀이 위험을 먼저 말한다', () => {
    const v = scheduledPausedView({ status: 'paused', note: CIRCUIT });
    expect(v.hint).toContain('연속으로 실패');
    expect(v.hint).not.toContain('청산 조건을 다시 감시');
  });
});

/**
 * ★정지 사유에 박힌 «가공 안 된 UTC 시각»★ PC `pauseNoteText.test.ts` 와 같은 회를 잰다 —
 * 두 화면이 같은 전략에 다른 시각을 적으면 고객은 어느 쪽을 믿을지 모른다.
 */
describe('scheduledPausedView — 괄호 안 UTC 시각을 KST 로 되돌린다', () => {
  const STOPPED_AT =
    '\n[paused_from=entered] [instance_stop] 사용자 요청 (2026-09-24T04:41:22+00:00)' +
    ' — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.';

  it('UTC 04:41 은 KST 13:41 로 찍힌다 — 아홉 시간 어긋나지 않는다', () => {
    const v = scheduledPausedView({ status: 'paused', note: STOPPED_AT });
    expect(v.reason).toContain('(09/24 13:41 KST)');
    expect(v.reason).not.toContain('2026-09-24T04:41:22+00:00');
  });

  it('둘레의 말은 한 글자도 안 바뀐다', () => {
    const v = scheduledPausedView({ status: 'paused', note: STOPPED_AT });
    expect(v.reason).toBe(
      '사용자 요청 (09/24 13:41 KST) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.',
    );
  });

  it('날짜가 바뀌는 회도 맞다 — UTC 16:00 은 이튿날 01:00 KST 다', () => {
    const v = scheduledPausedView({
      status: 'paused',
      note: '\n[paused_from=entered] [instance_stop] 사용자 요청 (2026-09-24T16:00:00+00:00)',
    });
    expect(v.reason).toBe('사용자 요청 (09/25 01:00 KST)');
  });

  it('마이크로초가 붙은 꼴도 읽는다(파이썬 isoformat 기본값)', () => {
    const v = scheduledPausedView({
      status: 'paused',
      note: '\n[paused_from=entered] [instance_stop] 사용자 요청 (2026-09-24T04:41:22.123456+00:00)',
    });
    expect(v.reason).toBe('사용자 요청 (09/24 13:41 KST)');
  });

  it('시간대가 안 붙은 괄호는 손대지 않는다 — 어느 시각인지 모른다(§178)', () => {
    const v = scheduledPausedView({
      status: 'paused',
      note: '\n[paused_from=entered] [instance_stop] 사용자 요청 (2026-09-24T04:41:22)',
    });
    expect(v.reason).toBe('사용자 요청 (2026-09-24T04:41:22)');
  });

  it('PC 와 글자가 같다 — 같은 note 를 두 앱이 같은 시각으로 적는다', () => {
    const v = scheduledPausedView({ status: 'paused', note: STOPPED_AT });
    // alpha-desktop/src/lib/pauseNoteText.test.ts 의 「둘레의 말은…」 과 같은 기대값이다.
    expect(v.reason).toBe(
      '사용자 요청 (09/24 13:41 KST) — 인스턴스 정지와 함께 자동 일시정지됨. 재개는 수동.',
    );
  });
});

// ── 복귀 status 를 서버와 같은 자리에서 본다 (2026-09-26) ─────────────────────
describe('resumeTo — 서버 resume_strategy_row 와 같은 자리·같은 순서', () => {
  it('★첫 마커를 본다 — 마지막이 아니다★ 서버 re.search 와 같은 자리다', () => {
    // 정지 → 재개 없이 표식이 덧붙은 note. 정지 **전** 상태는 첫 마커가 쥔다.
    const note = '[paused_from=entered] [instance_stop] 계좌 정지\n[paused_from=paused] [emergency_stop] 다 멈춰';
    expect(scheduledPausedView({ status: 'paused', note }).resumeTo).toBe('entered');
  });

  it('★entering(분할매수 중) — 체결이 있으면 보유로 되돌린다★', () => {
    const v = scheduledPausedView({
      status: 'paused',
      note: '[paused_from=entering] [instance_stop] 계좌 정지와 함께 자동 일시정지됨',
      entryFillQty: 2,
    });
    expect(v.resumeTo).toBe('entered');
    expect(v.hint).toContain('보유 중인 물량의 청산 조건');
  });

  it('exiting(분할매도 중) 도 같은 자리에서 가린다', () => {
    expect(
      scheduledPausedView({ status: 'paused', note: '[paused_from=exiting]', entryFillQty: 9 }).resumeTo,
    ).toBe('entered');
  });

  it('체결이 0 이면 감시로 되돌린다 — 서버와 같다', () => {
    expect(
      scheduledPausedView({ status: 'paused', note: '[paused_from=entering]', entryFillQty: 0 }).resumeTo,
    ).toBe('pending_entry');
  });

  it('체결 칸이 없으면 여전히 null — 없는 것을 아는 척하지 않는다(§178)', () => {
    expect(scheduledPausedView({ status: 'paused', note: '[paused_from=entering]' }).resumeTo).toBeNull();
    expect(scheduledPausedView({ status: 'paused', note: '메모만' }).resumeTo).toBeNull();
  });

  it('원인(cause)은 여전히 **가장 최근** 줄에서 읽는다 — 복귀 status 와 자리가 다르다', () => {
    const note = '[paused_from=entered] [instance_stop] 계좌 정지\n[paused_from=paused] [emergency_stop] 다 멈춰';
    expect(scheduledPausedView({ status: 'paused', note }).cause).toBe('emergency_stop');
  });
});
