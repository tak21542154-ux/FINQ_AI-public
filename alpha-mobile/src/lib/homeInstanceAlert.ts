/**
 * homeInstanceAlert — 홈 첫 화면이 **매매가 돌지 않는 계좌**를 말하게 하는 규칙 (순수)
 *
 * ★2026-09-09 실측 — 추측 0건, 소스로 셌다★
 * 폰이 계좌의 「왜 안 도는가」를 아는 자리는 이미 둘이다:
 *   ⑴ `stop_notice` — 백엔드(`instance_manager.instance_stop_notice()`)가 적어 주는
 *      한 줄(정지실패 / 시작실패 / 시스템정정). 계좌 탭 카드가 그대로 띄운다
 *      (`app/(tabs)/instances.tsx:620`).
 *   ⑵ `deadInstanceNotice(inst)` — 백엔드에 어댑터가 없는 증권사로 만들어진 계좌.
 *      실계좌는 [시작] 이 「시작 실패」로 되돌아오고, 모의계좌만 「실행중」이 되는데
 *      그 증권사로는 매매가 한 건도 없다(2026-09-10 실측 · BACKLOG 3-a1k).
 *      OCX 전용 갈래(삼성·미래에셋·대신·NH)만 실계좌도 「실행중」이 된다.
 *
 * 그런데 **홈(`app/(tabs)/index.tsx`)은 그 둘을 한 번도 안 본다.** 홈이 그리는
 * 「시스템트레이딩 …」 한 줄(`systemTradingStatus.ts`)은 `status === 'running'` 을
 * 셀 뿐이라, 계좌가 둘인 고객은 한쪽이 증권사 연결 실패로 죽어 있어도 초록불에
 * 「실행 중」을 본다. 앱을 켜서 처음 보는 화면이 여기인데, 그 사실을 알려면
 * 계좌 탭까지 들어가 카드를 훑어야 한다.
 *
 * ★새 조회를 붙이지 않는다★ 홈은 이미 `useInstances()` 로 이 목록을 들고 있다.
 * 서버에 한 번도 더 묻지 않고, 문장도 **서버가 쓴 것을 그대로** 옮긴다 —
 * 홈에서 요약해 다시 쓰면 계좌 탭과 다른 말이 된다.
 *
 * ★§178 — 사유가 없는 정지에는 아무 말도 하지 않는다★ 그냥 'stopped' 인 계좌는
 * **고객이 직접 눌러 멈춘 것**이다. 거기에 경고를 붙이면 없는 사고를 지어내는
 * 것이고, 홈 배너가 늘 켜져 있으면 진짜 사고를 가린다.
 */

import { deadInstanceNotice, brokerLabel } from './deadInstanceNotice';
import { INSTANCE_LIST_WHERE } from './instanceStartGuide';

/** 배너를 누르면 가는 곳 — 사유의 전문과 [시작]·[삭제] 가 있는 자리. */
export const HOME_INSTANCE_ALERT_ROUTE = '/(tabs)/instances';

/** 이름을 몇 개까지 늘어놓는가. 넘으면 「외 N개」. */
export const HOME_INSTANCE_ALERT_NAME_MAX = 3;

export interface HomeInstanceAlert {
  /** 매매가 돌지 않는 계좌 수 */
  count: number;
  /** 굵게 나가는 한 줄 */
  title: string;
  /** 그 아래 한 줄 — 계좌가 하나면 **서버가 쓴 사유 그대로** */
  sub: string;
}

/** 이 규칙이 읽는 칸만 추린 계좌 모양(`InstanceDto` 의 부분집합). */
export interface HomeInstanceAlertRow {
  name?: string | null;
  broker_type?: string | null;
  /** 서버가 적어 준 정지·시작 실패 사유. 없으면 빈 문자열이다. */
  stop_notice?: string | null;
}

/** 그 계좌가 「매매가 돌지 않는다」고 말할 근거. 없으면 null — 세지 않는다. */
function reasonOf(row: HomeInstanceAlertRow | null | undefined): string | null {
  if (!row || typeof row !== 'object') return null;
  const notice = typeof row.stop_notice === 'string' ? row.stop_notice.trim() : '';
  if (notice) return notice;
  const dead = deadInstanceNotice(row);
  return dead ? dead.text : null;
}

/** 화면에 적을 계좌 이름 — 계좌 탭 카드와 같은 어휘다(이름 없으면 증권사 이름). */
function nameOf(row: HomeInstanceAlertRow): string {
  const n = (row.name || '').trim();
  if (n) return n;
  return brokerLabel(row.broker_type) || '이름 없는 계좌';
}

/**
 * 홈 배너 한 장. 말할 것이 없으면 **null** — 아무것도 그리지 않는다.
 *
 * ★목록을 못 받았을 때 침묵하는 이유★ 배열이 아니면(조회 실패·미로그인) 셀 근거가
 * 없다. 0 으로 읽어 「이상 없음」이라 하지도, 있지도 않은 사고를 알리지도 않는다.
 * 조회 실패는 홈의 자산 카드가 이미 사유까지 말한다(`homeAssetFailNote`).
 */
export function homeInstanceAlert(
  instances: ReadonlyArray<HomeInstanceAlertRow> | null | undefined,
): HomeInstanceAlert | null {
  if (!Array.isArray(instances)) return null;

  const hits: Array<{ name: string; reason: string }> = [];
  for (const row of instances) {
    const reason = reasonOf(row);
    if (reason) hits.push({ name: nameOf(row as HomeInstanceAlertRow), reason });
  }
  if (hits.length === 0) return null;

  const count = hits.length;
  const title = `매매가 돌지 않는 계좌 ${count}개`;

  // 하나면 서버가 쓴 문장을 **그대로** 싣는다 — 요약하면 계좌 탭과 다른 말이 된다.
  if (count === 1) {
    return { count, title, sub: `${hits[0].name} · ${hits[0].reason}` };
  }

  // 여럿이면 사유가 계좌마다 다르다. 홈에서 골라 하나만 적으면 나머지를 가린다 —
  // 이름만 세우고 전문은 계좌 목록으로 보낸다 — 이 배너가 실제로 가는 그 화면이다
  // (`HOME_INSTANCE_ALERT_ROUTE`). ★종전에는 「계좌 탭」 이라고 적었는데 하단 탭
  //   「계좌」 는 잔고·체결 화면이라 계좌별 사유가 한 줄도 없다(조각 ᵈʳᵛ-o¹ᵇ⁵).
  const shown = hits.slice(0, HOME_INSTANCE_ALERT_NAME_MAX).map((h) => h.name);
  const rest = count - shown.length;
  const names = rest > 0 ? `${shown.join(', ')} 외 ${rest}개` : shown.join(', ');
  return {
    count,
    title,
    sub: `${names} · ${INSTANCE_LIST_WHERE} 에서 각 계좌의 사유를 확인해 주세요.`,
  };
}
