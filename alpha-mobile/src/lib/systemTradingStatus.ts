/**
 * 홈 자산카드 아래 **「시스템트레이딩 …」 한 줄**을 실제 상태에서 만든다.
 *
 * ★고치기 전에 있던 것★ `app/(tabs)/index.tsx` 는 이 줄을
 * `const [systemOn, setSystemOn] = useState(true)` **로컬 상태 하나**로 그렸다.
 * 그래서
 *  · 가동 중인 계좌가 0개여도 — 계좌를 하나도 연결하지 않았어도 — 홈을 열면
 *    늘 초록불에 「시스템트레이딩 실행 중」이었다. 서버를 한 번도 안 본 값이다(§178).
 *  · 옆 스위치는 `onValueChange={setSystemOn}` 이라 **끄면 화면 글자만 바뀌고
 *    실제로는 아무것도 멈추지 않았다.** 고객이 '중지됨' 을 보고 앱을 닫는 동안
 *    예약 전략은 그대로 감시·주문한다.
 *
 * 여기서는 이미 홈이 들고 있는 인스턴스 목록(`useInstances`)만 본다 —
 * 새 조회를 붙이지 않는다. 진짜 시작/중지는 인스턴스 탭에 있고
 * (`app/(tabs)/instances.tsx:87` `start`/`stop`), 이 줄은 **그리로 보낸다**.
 *
 * ★2026-09-10 실측(BACKLOG ⓖ-5) — PC 와 폰이 같은 계좌를 두고 다른 말을 하고 있었다★
 * 추측 0건, 소스로 셌다. PC 쪽 같은 칸은 직전 회차(`0e188f918`, 조각 53)가 이미 고쳤고
 * 「폰에는 이 칸이 있는지 안 셌다」가 그 회차가 남긴 자리다.
 *  · 백엔드는 어댑터가 없는 증권사(폰 기준 `nxt`·유안타·KB 등 `brokerSupport` 가 막는 id)로
 *    만든 계좌라도 [시작] 을 받으면 `_init_broker()` 의 `ValueError` 를 삼키고
 *    `status="running"` 을 커밋한다(`instance_manager.py:797`). broker 가 `None` 이라
 *    시세·잔고·주문이 **한 건도 없다.**
 *  · 그런데 이 줄은 `status === 'running'` 하나만 셌으므로 그 계좌가 **초록불에
 *    「시스템트레이딩 실행 중 · 가동 1/1」** 로 세어졌다. PC 좌상단 패널은 같은 계좌를
 *    두고 「매매 안 됨」이라고 말한다 — 두 화면이 정반대였다.
 *  · 폰 안의 다른 칸들은 이미 그 사실을 말하고 있었다 — 계좌 탭 카드
 *    (`deadInstanceNotice`) · 같은 홈 화면의 빨강 배너(`homeInstanceAlert`, `924692996`).
 *    **바로 그 배너 위의 이 한 줄만 혼자 초록이었다.**
 * → 「가동」의 뜻은 한 글자도 안 바꿨다(여전히 `status === 'running'` 이다 — 계좌 탭·
 *   대시보드와 숫자가 갈리면 안 된다). 그중 **주문이 나갈 수 없는 계좌 수**를 PC 와 같은
 *   판정(`isDeadInstance` → `brokerSupport`)으로 따로 세어, **하나도 못 나가는 회에는
 *   초록으로 칠하지 않는다.** 판정을 두 벌로 만들지 않는다 — 백엔드에 어댑터가 생기면
 *   `brokerSupport` 한 곳이 바뀌고 이 칸도 같이 사라진다.
 *
 * ★왜 폰에는 사유를 여기 안 적나★ 폰에는 툴팁이 없지만, **같은 화면 바로 아래**
 * `homeInstanceAlert` 배너가 서버가 쓴 사유 전문을 이미 띄운다(어댑터 없는 계좌는
 * 상태와 무관하게 늘 그 배너에 걸린다). 여기서 한 번 더 요약해 적으면 같은 사실을 두
 * 문장이 서로 다르게 말하게 된다 — 표식(⛔)만 걸고 사유는 배너에 맡긴다.
 *
 * ★정지 실패(`stop_notice`)를 여기서 세지 않는 이유★ 그 계좌는 «못 멈춘» 것이라 DB 가
 * 'running' 인 채로 남고 **엔진이 실제로 아직 돈다**(`instance_manager._mark_stop_failure`).
 * 「가동 아님」으로 세면 거꾸로 된 거짓말이 된다 — 그 갈래는 배너·계좌 탭이 말한다.
 * (PC 와 같은 규칙이다.)
 */

import { isDeadInstance, DEAD_INSTANCE_MARK } from './deadInstanceNotice';

export type SystemTradingTone =
  /** 못 읽었다 — 실행 중인지 아닌지 모른다. 초록으로 칠하지 않는다. */
  | 'unknown'
  /** 읽는 중. */
  | 'loading'
  /** 읽었고 연결된 계좌가 없다. */
  | 'none'
  /** 읽었고 가동 중인 계좌가 0개다. */
  | 'off'
  /** 읽었고 가동 중인 계좌가 있다. */
  | 'on'
  /** 읽었지만 «가동 중» 인 계좌가 전부 주문이 나갈 수 없는 계좌다 — 초록으로 칠하지 않는다. */
  | 'blind';

export interface SystemTradingStatusInput {
  /**
   * 인스턴스 상태 목록. 홈이 이미 들고 있는 것 그대로.
   * `broker_type` 은 **주문이 나갈 수 있는 계좌인가**를 PC 와 같은 판정으로 재기 위해
   * 읽는다(`isDeadInstance`). 없거나 모르는 id 면 «모른다» 이므로 죽었다고 세지 않는다(§178).
   */
  instances: Array<{ status?: string | null; broker_type?: string | null }>;
  /** 인스턴스 조회가 진행 중인가. */
  loading?: boolean;
  /** 인스턴스 조회가 실패했는가(스토어 `error`). */
  error?: string | null;
}

export interface SystemTradingStatusView {
  tone: SystemTradingTone;
  /** 상태 점을 초록(primary)으로 칠할지. **모르면 칠하지 않는다.** */
  active: boolean;
  /** 줄의 본문. */
  text: string;
  /** 오른쪽 끝 행동 문구. 누르면 인스턴스 탭으로 간다. */
  actionText: string;
  /** 「가동 중」으로 세어졌지만 주문이 한 건도 나갈 수 없는 계좌 수. 없으면 0. */
  blind: number;
}

/**
 * 줄 끝에 붙는 표식. **숫자를 여기 적지 않는다** — 몇 대인지와 왜인지는 바로 아래
 * 빨강 배너(`homeInstanceAlert`)와 계좌 탭 카드가 말한다. 글리프는 그 둘과 같은 것을
 * 쓴다(`DEAD_INSTANCE_MARK`) — 같은 사실을 두 칸이 다른 표식으로 말하면 안 된다.
 */
const BLIND_MARK = DEAD_INSTANCE_MARK;

/**
 * ★'모른다' 를 '실행 중' 으로 그리지 않는다★ 이 함수의 유일한 규칙이다.
 * 가동 수를 셀 수 있을 때만 켜고, 못 셀 때는 왜 못 셌는지 말한다.
 */
export function systemTradingStatusView(input: SystemTradingStatusInput): SystemTradingStatusView {
  const instances = input.instances ?? [];
  const runningRows = instances.filter((i) => i.status === 'running');
  const runningCount = runningRows.length;
  // ★「가동」 중에서 **주문이 나갈 수 없는** 계좌를 따로 센다★ 판정은 계좌 탭 카드·홈
  //   배너·PC 좌상단 패널과 같은 한 벌(`isDeadInstance` → `brokerSupport`)이다.
  //   모르는 `broker_type` 은 세지 않는다 — 근거 없이 죽었다고 말하지 않는다(§178).
  const blind = runningRows.filter((i) => isDeadInstance(i)).length;

  // ★데이터가 플래그보다 우선★ 목록을 이미 받아 놓았으면 error/loading 이
  //   남아 있어도 그것으로 센다 — 실제로 도는 계좌를 '모름' 으로 숨기지 않는다.
  if (instances.length === 0) {
    if (input.error) {
      return {
        tone: 'unknown',
        active: false,
        text: '시스템트레이딩 상태를 확인하지 못했습니다',
        actionText: '다시 시도',
        blind: 0,
      };
    }
    if (input.loading) {
      return {
        tone: 'loading',
        active: false,
        text: '시스템트레이딩 상태 확인 중…',
        actionText: '',
        blind: 0,
      };
    }
    return {
      tone: 'none',
      active: false,
      text: '시스템트레이딩 중지됨 · 연결된 계좌 없음',
      actionText: '계좌 연결',
      blind: 0,
    };
  }

  if (runningCount === 0) {
    return {
      tone: 'off',
      active: false,
      text: `시스템트레이딩 중지됨 · 가동 0/${instances.length}`,
      actionText: '계좌 관리',
      blind: 0,
    };
  }

  // ★가동으로 세어진 계좌가 **전부** 주문이 못 나가는 계좌다★ 여기서 초록을 켜면
  //   한 화면 안에서 바로 아래 배너와 정반대 말을 하게 된다.
  if (blind === runningCount) {
    return {
      tone: 'blind',
      active: false,
      text: `시스템트레이딩 매매 안 됨 · 가동 ${runningCount}/${instances.length} ${BLIND_MARK}`,
      actionText: '계좌 관리',
      blind,
    };
  }

  // 일부만 못 나가는 회 — 진짜로 매매하는 계좌가 남아 있으니 초록은 켜되, 헛도는 계좌가
  // 섞여 있다는 표식은 남긴다. 「가동 2/2」만 보고 다 도는 줄 알면 안 된다.
  return {
    tone: 'on',
    active: true,
    text:
      `시스템트레이딩 실행 중 · 가동 ${runningCount}/${instances.length}`
      + (blind > 0 ? ` ${BLIND_MARK}` : ''),
    actionText: '계좌 관리',
    blind,
  };
}
