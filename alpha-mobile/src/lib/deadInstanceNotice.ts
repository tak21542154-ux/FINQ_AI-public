/**
 * deadInstanceNotice — **이미 만들어져 있는** 인스턴스가 백엔드에 붙을 수 없는
 * 증권사로 만들어진 것이면, 폰 화면이 그 사실을 말하게 한다 (순수)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2″ — PC 는 `dd680ada0` 에서 끝냈고 폰만 남아 있었다)★
 * 추측 0건, 백엔드 소스로 다시 셌다.
 *
 * 폰의 막는 목록(`brokerSupport`)은 여태 **`nxt` 하나**뿐이었고, 그것도 「인스턴스
 * 추가」 화면에서 **새로 만드는 것을 막는** 자리에만 걸려 있었다. 인스턴스 목록
 * (`app/(tabs)/instances.tsx`)은 계좌를 여느 것과 똑같이 그리고, [시작] 버튼도
 * 똑같이 눌린다. 그런데 그 계좌는 시작되지 않는다:
 *
 *   `POST /api/instances/{id}/start`
 *     → `instance_manager.start_instance()`
 *     → `await rt._init_broker()` 가 `ValueError: 지원하지 않는 증권사` 로 터진다
 *     → ★그 예외를 `except Exception` 이 삼키고 `logger.warning` 만 남긴다★
 *       (`instance_manager.py:797`)
 *     → 그대로 `inst_db.status = "running"`, `db.commit()`,
 *       `{"status": "started"}` 를 **200 으로** 돌려준다.
 *
 * 그래서 폰 카드에는 초록 「실행중」 배지가 켜지고, 고객은 전략이 도는 줄 안다.
 * 실제로는 broker 가 `None` 이라 시세도 잔고도 주문도 한 건이 없다. 서버가 스스로
 * 정정하는 `stop_notice` 도 안 붙는다(그건 재시작으로 사라진 실행을 정정하는
 * 자리다). **한 화면에서 가장 크게 거짓말하는 칸**이다(§178).
 *
 * ★폰이 못 만드는 계좌가 왜 폰 목록에 뜨나★ 목록은 같은 백엔드
 * `GET /api/instances` 한 벌이고, 계좌는 PC 에서도 만들 수 있다. PC 의 증권사
 * 목록에는 유안타·KB 가 있었다(지금은 `alpha-desktop` 쪽에서 막혀 있지만, 막기
 * 전에 만들어 둔 계좌는 그대로 남아 있다). 즉 **만드는 것을 막는 일**과
 * **이미 있는 것을 판정하는 일**은 대상이 다르다.
 *
 * ★2026-09-10 추가 — 해외주식 IBKR·Schwab·TD (BACKLOG ㋐-3′ᵃ¹ᵖ)★ PC 는 조각
 * `8efef58b0` 이 갈랐는데 **폰은 그대로였다** — `alpha-mobile/src`·`alpha-mobile/app`
 * 전체에 `ibkr`·`schwab`·`tdameritrade` 가 **0건**이라 `brokerSupport('ibkr')
 * .selectable === true` → `isDeadInstance()` 가 false 였고, 그 계좌는 홈 한 줄
 * (`systemTradingStatus`)·홈 배너(`homeInstanceAlert`)·계좌 카드·목록 끝 요약
 * (`deadInstanceLines`)에서 **여느 가동 계좌와 똑같이** 그려지고 [시작] 도 안 잠겼다.
 * 백엔드는 이제 그런 계좌를 **만들지 못하게** 막지만(`instances.py:175`, 400), 그
 * 게이트 이전에 만들어진 행은 남아 있고 목록은 PC·폰이 같은 한 벌이다.
 * 사유 문구는 유안타·KB 와 갈라 적는다(해외주식에는 OCX 가 없다 — `brokerSupport`).
 *
 * ★판정을 두 벌로 만들지 않는다★ "붙을 수 있는가" 는 `brokerSupport` 한 벌이다.
 * 백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 고지도 같이 사라진다.
 * (PC 쪽 같은 규약: `alpha-desktop/src/lib/deadInstanceNotice.ts`)
 */

import { brokerSupport, US_STOCK_BROKER_NAMES } from './brokerSupport';
import { brokerLabel } from './brokerLabel';
// 고지가 가리키는 이름을 손수 적지 않는다 — 실제로 뜨는 Alert 제목 그 한 벌이다.
import { INSTANCE_START_FAIL_TITLE } from './instanceStartResult';

export interface DeadInstanceNotice {
  /** 목록을 훑을 때 눈에 걸리는 표식 */
  mark: string;
  /** 한 줄로 펼치는 전문 — 폰에는 툴팁이 없다. 카드에 그대로 적는다. */
  text: string;
  /** [시작] 버튼 자리에 대신 적는 짧은 말 */
  buttonLabel: string;
}

export const DEAD_INSTANCE_MARK = '⛔';

/**
 * 화면에 적을 증권사 이름은 **한 벌**이다 — `src/lib/brokerLabel.ts`.
 * (고를 때 쓰는 `BROKERS` 의 이름 + 폰이 안 고르는 id 의 보충. 여기서 따로 갖고
 * 있으면 이 고지와 카드 메타 줄의 어휘가 갈린다 — 실제로 갈려 있었다.)
 * 예전 이 자리에 있던 `DISPLAY_NAME` 은 그 파일로 옮겼다.
 */
export { brokerLabel } from './brokerLabel';

/**
 * 인스턴스 하나의 고지. 붙을 수 있는 증권사면 **아무 말도 하지 않는다**(null).
 * 모르는 `broker_type` 도 null 이다 — 근거 없이 "죽었다"고 말하지 않는다(§178).
 */
export function deadInstanceNotice(
  inst: { broker_type?: string | null } | null | undefined,
): DeadInstanceNotice | null {
  const sup = brokerSupport(inst?.broker_type);
  if (sup.selectable) return null;
  // ★사유가 두 종류다 — 같은 뒷문장을 쓰면 한쪽에 거짓말이 된다(§178)★
  //   `no_adapter`(유안타·KB)는 백엔드에 어댑터가 생기면 실제로 열린다.
  //   `venue`(nxt)는 **거래소**라 증권사가 되는 날이 오지 않는다 — 거기에
  //   「연동되면 다시 열립니다」라고 적으면 영영 오지 않을 것을 기다리게 한다.
  //   (PC 는 조각 12 `17c1331d5` 에서 이미 갈라 적었다. 폰만 남아 있었다.)
  const isVenue = sup.kind === 'venue';
  //   `no_adapter_us`(IBKR·Schwab·TD)는 **해외주식**이라 [시작] 을 눌렀을 때 벌어지는
  //   일이 위 둘과 또 다르다 — 아래 `whatHappens` 참고.
  const isUsStock = sup.kind === 'no_adapter_us';
  const who = brokerLabel(inst?.broker_type);
  const head = who ? `${who} 는 ` : (isVenue ? '이 계좌의 증권사 칸에 적힌 것은 ' : '이 계좌의 증권사는 ');
  /**
   * ★[시작] 을 누르면 실제로 무슨 일이 나는지는 갈래마다 다르다 — 한 문장으로
   * 뭉뚱그리면 §178 위반이다★ 해외주식(IBKR·Schwab·TD)은 백엔드에서 끝까지 따라갔다:
   *   `_init_broker()` us_stock 분기가 `RuntimeError("해외주식 어댑터 연결 실패")` 를
   *   내고(`instance_manager.py:1164`) 스스로 잡아 `status="error"` 로 두면
   *   `start_instance` 의 `if rt.broker is None and not rt.is_mock`
   *   (`instance_manager.py:1725`)이 **DB 를 'stopped' 로 되돌리고
   *   `{"status":"error"}` 를 돌려준다** — 즉 실계좌는 「실행중」이 되지 않는다.
   *   모의계좌(`is_mock`)만 그 문을 지나 `running` 이 되는데, 엔진은 `dry_run` 으로
   *   돌 뿐 broker 가 `None` 이라 이 증권사로는 아무것도 나가지 않는다.
   * (PC 와 같은 문장이다 — 조각 `8efef58b0`.)
   *
   * ★2026-09-10 실측 — 국내 갈래도 따라갔다 (BACKLOG 3-a1k · PC 와 같은 한 벌)★
   *   그 게이트는 **자산군을 가리지 않는다** — 보는 것은 `rt.broker is None` 뿐이라,
   *   「상태만 「실행중」으로 바뀔 뿐」 이 아직 참인지는 갈래마다 갈린다:
   *     · `no_adapter`(유안타·KB) · `venue`(nxt) — 폴백 `get_broker(bt)` 가 **대입
   *       전에** `ValueError: 지원하지 않는 증권사` 로 터져(`broker_factory._BROKER_MAP`
   *       에 0건) `rt.broker` 가 `None` 으로 남는다 → 게이트가 'stopped' 로 되돌린다.
   *       실계좌는 **「실행중」이 되지 않는다** — 옛 문장은 그 계좌에 대해 거짓이다.
   *     · `ocx_kiwoom_only`(삼성·미래에셋·대신·NH) — **여기만 다르다.** 폴백 표에
   *       그 id 가 **있어서** 어댑터 객체가 먼저 대입되고, 뒤이은 `connect()` 가
   *       실패해도 `rt.broker` 는 `None` 이 아니라 게이트를 지나간다 → 지금도
   *       「실행중」이 된다. 그래서 이 갈래만 옛 문장을 그대로 둔다.
   */
  const startsAsFailure = isUsStock || sup.kind === 'no_adapter' || isVenue;
  // ★가리키는 이름은 «화면에 실제로 뜨는 그 글자» 다 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ′)★
  //   해외주식 갈래만 「증권사 연결 실패」라 적고 있었는데, 그 글자는 폰·PC 어느
  //   화면에도 **0곳**이다(`git grep` 으로 셌다 — 백엔드 로그·예외 문구일 뿐이다).
  //   백엔드가 이 넷(ibkr·schwab·td·국내 미연동·거래소)에 내는 답은 **같은 한 가지**
  //   (`{"status":"error"}` — `instance_manager.py:1965`)이고, 폰은 그 답을
  //   `instanceStartVerdict` 한 벌로 옮겨 **「시작 실패」** 라는 Alert 를 띄운다.
  //   그래서 갈래를 가리지 않고 그 이름 한 벌을 가리킨다.
  const whatHappens = isUsStock
    ? `실계좌는 [시작] 을 눌러도 「${INSTANCE_START_FAIL_TITLE}」로 되돌아오고, 모의계좌는 ` +
      '「실행중」이 되어도 이 증권사로는 시세·잔고·주문이 한 건도 나가지 않아, ' +
      '시작 버튼을 막아 두었습니다. '
    : startsAsFailure
      ? `실계좌는 [시작] 을 눌러도 「${INSTANCE_START_FAIL_TITLE}」로 되돌아와 정지 상태로 남고, 모의계좌는 ` +
        '「실행중」이 되어도 이 증권사로는 시세·잔고·주문이 한 건도 나가지 않아, ' +
        '시작 버튼을 막아 두었습니다. '
      : '[시작] 을 눌러도 상태만 「실행중」으로 바뀔 뿐 매매는 시작되지 않아, ' +
        '시작 버튼을 막아 두었습니다. ';
  // 갈 곳을 지어내지 않는다 — 백엔드가 새 계좌를 거절하며 적는 그 둘이고
  // (`instances.py:178`), 폰 `BROKERS` 의 해외주식도 정확히 그 둘이다.
  // ★손으로 적지 않는다★ 이름·순서는 `brokerSupport.US_STOCK_BROKER_NAMES` 한 벌이다
  // (2026-10-27 · Q-151 — 여기 손수 적은 「Alpaca (미국)」 또는 「한국투자 해외주식」
  //  이 실제 `BROKERS` 순서(한국투자 해외주식→Alpaca)와 어긋나 있었다).
  const whatToDo = isVenue
    ? '이 계좌는 지우시고 증권사로 다시 등록해 주세요.'
    : isUsStock
      ? `이 계좌는 지우시고 ${US_STOCK_BROKER_NAMES} 으로 다시 ` +
        '등록해 주세요 — 연동되면 목록에서 다시 열립니다.'
      : '이 계좌는 지우시고 목록에서 고를 수 있는 증권사로 다시 등록해 주세요 — 연동되면 다시 열립니다.';
  return {
    mark: DEAD_INSTANCE_MARK,
    text: `${head}${sup.text ?? '아직 연동되지 않았습니다.'} ` + whatHappens + whatToDo,
    buttonLabel: '시작 불가',
  };
}

/** 지금 시작할 수 없는 계좌인가 (버튼 잠금용) */
export function isDeadInstance(
  inst: { broker_type?: string | null } | null | undefined,
): boolean {
  return deadInstanceNotice(inst) !== null;
}

/**
 * 주문을 낼 계좌를 **기본으로 골라 둘** 때 쓴다 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹).
 *
 * 죽은 계좌를 기본값으로 세우면, 고객이 계좌 칸을 아무것도 안 건드리고 [등록] 을
 * 눌러 **영영 안 나가는 주문**을 만든다 — 화면은 「등록됨」이라고 말한다.
 * 살아 있는 것이 하나도 없으면 `null` 이다. 죽은 것 중 하나를 대신 세우지 않는다
 * (없는 것을 지어내지 않는다 — 화면이 «고를 수 있는 계좌가 없다» 고 말해야 한다).
 *
 * (「고를 수 있는 증권사」를 세는 `brokerSupport.firstSelectable` 과 같은 규약이다.
 *  거기는 «새로 만들 때 고르는 증권사», 여기는 «이미 만들어져 있는 계좌» 다.)
 */
export function firstLiveInstance<T extends { broker_type?: string | null }>(
  rows: ReadonlyArray<T>,
): T | null {
  return rows.find((r) => !isDeadInstance(r)) ?? null;
}

/**
 * 목록 아래 한 줄로 묶어 적기 위한 목록. 같은 사유끼리 묶고 계좌 이름만 나열한다.
 * 하나도 없으면 빈 배열 — 문단이 아예 안 그려진다.
 */
export function deadInstanceLines(
  rows: ReadonlyArray<{ name?: string | null; broker_type?: string | null }>,
): Array<{ text: string; names: string[] }> {
  const out: Array<{ text: string; names: string[] }> = [];
  for (const r of rows) {
    const n = deadInstanceNotice(r);
    if (!n) continue;
    const name = (r.name || '').trim() || brokerLabel(r.broker_type) || '이름 없는 계좌';
    const hit = out.find((o) => o.text === n.text);
    if (hit) hit.names.push(name);
    else out.push({ text: n.text, names: [name] });
  }
  return out;
}
