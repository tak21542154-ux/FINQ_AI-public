/**
 * deadInstanceNotice — **이미 만들어져 있는** 인스턴스가 백엔드에 붙을 수 없는
 * 증권사로 만들어진 것이면, 그 사실을 화면이 말하게 한다 (순수)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2′)★ 추측 0건, 백엔드 소스로 셌다.
 * 직전 조각들(`7e967cf74`·`3358bd230`)은 **새로 만드는 것만** 막았다 —
 * `BrokerPicker` 가 유안타·KB 를 못 고르게 한 것이다. 그런데 그 전에 이미
 * 만들어 둔 인스턴스는 그대로 남아 있고, 화면은 그것을 여느 계좌와 똑같이 그린다.
 *
 * 그 계좌에서 [▶ 시작] 을 누르면 어떻게 되는지 백엔드에서 끝까지 따라갔다:
 *   `POST /api/instances/{id}/start`
 *     → `instance_manager.start_instance()`
 *     → `await rt._init_broker()` 가 `ValueError: 지원하지 않는 증권사` 로 터진다
 *       (`broker_registry.BROKER_MAP` 에 `yuanta`·`kb` 가 0건 — 어댑터 클래스가 없다)
 *     → ★그 예외를 `except Exception` 이 삼키고 `logger.warning` 만 남긴다★
 *       (`instance_manager.py:797`)
 *     → 그대로 task 를 띄우고 `inst_db.status = "running"`, `db.commit()`,
 *       `{"status": "started"}` 를 **200 으로** 돌려준다.
 *
 * 즉 화면은 초록 「실행중」 배지를 켜고 고객은 전략이 도는 줄 안다. 실제로는
 * broker 가 `None` 이라 시세도 잔고도 주문도 한 건이 없다. 서버가 스스로 정정하는
 * `stopNotice` 도 안 붙는다(그건 재시작으로 사라진 실행을 정정하는 자리다).
 * **한 화면에서 가장 크게 거짓말하는 칸**이다(§178).
 *
 * 없는 어댑터를 여기서 만들 수는 없으니 **화면이 사실을 말하게** 한다:
 * 표식(⛔)과 사유를 붙이고, [▶ 시작] 은 누르지 못하게 한다 — 눌러 봐야 「실행중」
 * 이라는 거짓말만 하나 늘기 때문이다.
 *
 * ★2026-09-06 추가 — `nxt` (직전 회차 `32e5a171d` 가 폰을 닫으며 남긴 「PC 는 아직
 * 안 다룬다」)★ 폰 `BROKERS` 에는 `{ id: 'nxt' }` 가 있어(`client.ts:1837`) 그 계좌가
 * 만들어져 있을 수 있는데, PC `src/` 에는 `nxt` 가 **0건**이었다 — 즉 PC 는 그 계좌를
 * 여느 것과 똑같이 그리고 [▶ 시작] 도 똑같이 눌렸다. 목록은 PC·폰이 같은
 * `GET /api/instances` 한 벌이다.
 *
 * ★사유가 유안타·KB 와 다르다 — 같은 문장을 쓰면 거짓말이 된다★ `nxt` 는 백엔드에서
 * **거래소**(`app/core/venues.py:114` 넥스트레이드 ATS)이지 아직 연동 안 된 증권사가
 * 아니다. 「연동되면 다시 열립니다」는 영영 오지 않을 것을 기다리게 한다. 그래서
 * 종류(`brokerSupport(...).kind`)별로 뒷문장과 버튼 사유를 갈라 적는다(§178).
 *
 * ★2026-09-10 추가 — 해외주식 IBKR·Schwab·TD (BACKLOG ㋐-3′ᵃ¹)★ 직전 조각
 * `e8d1a0ff5` 가 **어드민 감시**만 「매매 안 됨」으로 갈랐다 — 고객 화면은 그대로
 * 초록이었다. `alpha-desktop/src` 전체에 `ibkr`·`schwab`·`tdameritrade` 는 **0건**
 * 이었으므로 `brokerSupport('ibkr').selectable === true` → `isDeadInstance()` 가
 * false 라, 그 계좌는 좌상단 패널(`systemRunState`)·탭줄 ⛔(`InstanceTabBar`)·
 * 첫 화면 배너(`homeInstanceAlert`)·통합 대시보드 표(`deadInstanceLines`)에서
 * **여느 가동 계좌와 똑같이** 그려지고 [▶ 시작] 도 잠기지 않았다.
 * 백엔드는 이제 그런 계좌를 **만들지 못하게** 막지만(`instances.py:175`, 400),
 * 그 게이트 이전에 만들어진 행은 남아 있고 목록은 PC·폰이 같은 한 벌이다.
 * 사유 문구는 유안타·KB 와 갈라 적는다(해외주식에는 OCX 가 없다 — `brokerSupport`).
 *
 * ★판정을 두 벌로 만들지 않는다★ "붙을 수 있는가" 는 `brokerSupport` 한 벌이다.
 * 백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 고지도 같이 사라진다.
 * (폰 쪽 같은 규약: `alpha-mobile/src/lib/deadInstanceNotice.ts`)
 */

import { US_STOCK_BROKER_NAMES } from '../types'
import { BUILTIN_BROKER_NAMES } from './brokerBrand'
import { brokerSupport } from './brokerSupport'
import { INSTANCE_START_FAIL_LEAD } from './instanceStartResult'

/**
 * 실계좌 [시작] 이 되돌아왔을 때 고지가 가리키는 이름 — **한 벌**이다.
 *
 * ★왜 상수인가 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ′)★ 갈래마다 손수 적다가 해외주식 쪽만
 * 「증권사 연결 실패」라는 **어느 화면에도 없는 이름**으로 갈라져 있었다. 고객이
 * 그 글자를 찾아다녀도 나오지 않는다 — 두 벌로 두면 또 갈린다.
 *
 * ★그런데 그 한 벌이 «폰의 이름» 이었다 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ″)★ 폰은
 * `Alert.alert('시작 실패', …)` 라 그 글자가 실제로 뜨지만, **PC 의 그 자리는
 * 토스트라 제목이 없다** — `UnifiedDashboard` 는 `toastError(verdict.text)` 한 줄만
 * 띄운다. PC 에서 「시작 실패」가 뜨는 곳은 **봇 패널**(`WildSniperPanel.tsx:183`)이라
 * 계좌와 아무 상관 없는 화면이다. 그래서 PC 고지는 PC 에서 **실제로 뜨는 글자의
 * 머리**를 가리킨다 — 값은 짓지 않고 그 토스트를 만드는 판정에서 그대로 가져온다.
 * (기기마다 실재하는 이름으로 적는 `ᵈʳᵛ-n` 규약. 폰 고지는 폰의
 *  `instanceStartResult.INSTANCE_START_FAIL_TITLE` 에서 온다.)
 */
export const START_FAIL_NAME = INSTANCE_START_FAIL_LEAD

export interface DeadInstanceNotice {
  /** 표를 훑을 때 눈에 걸리는 표식 */
  mark: string
  /** 한 줄로 펼치는 전문 — 마우스를 올려야만 보이면 못 본다 */
  text: string
  /** [▶ 시작] 버튼에 다는 사유 */
  buttonTitle: string
}

export const DEAD_INSTANCE_MARK = '⛔'

/**
 * PC 증권사 목록(`BROKERS`)에 **없는** id 의 표기용 이름.
 *
 * ★표를 여기서 따로 들지 않는다 (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ‴)★
 * 예전엔 이 파일이 `DISPLAY_NAME` 이라는 **제 사본**을 들고 있었다. 그래서 같은 PC
 * 안에서 이름표 함수가 둘로 갈렸다 — 이 파일의 `brokerLabel`(고지 문장)만 그 사본을
 * 보고, `brokerBrand.brokerLabel`(배지 hover · `useInstanceHydrate` 의 `brokerName`
 * 폴백 · `orderAccountLine` 의 주문 계좌 한 줄)은 그것을 **안 봤다.** 그 결과 고지는
 * 「대신증권 는 …」 인데 같은 화면의 계좌 이름·주문 줄은 «daishin» 이었다.
 * 표는 `brokerBrand.BUILTIN_BROKER_NAMES` **한 벌**만 둔다 — 새 id 는 거기 적는다.
 */

/**
 * 화면에 적을 이름. 서버가 준 표시명이 있으면 그것을, 없거나 내부 id 를 그대로
 * 담고 있으면(`useInstanceHydrate` 는 이름을 모르면 `broker_type` 을 넣는다)
 * 위 표를 본다. 둘 다 없으면 **지어내지 않고** 내부 id 를 그대로 적는다.
 */
export function brokerLabel(
  inst: { brokerType?: string | null; brokerName?: string | null } | null | undefined,
): string {
  const type = (inst?.brokerType || '').trim()
  const given = (inst?.brokerName || '').trim()
  if (given && given.toLowerCase() !== type.toLowerCase()) return given
  return BUILTIN_BROKER_NAMES[type.toLowerCase()] ?? type
}

/**
 * 인스턴스 하나의 고지. 붙을 수 있는 증권사면 **아무 말도 하지 않는다**(null).
 * 모르는 `brokerType` 도 null 이다 — 근거 없이 "죽었다"고 말하지 않는다(§178).
 */
export function deadInstanceNotice(
  inst: { brokerType?: string | null; brokerName?: string | null } | null | undefined,
): DeadInstanceNotice | null {
  const sup = brokerSupport(inst?.brokerType)
  if (sup.selectable) return null
  const isVenue = sup.kind === 'venue'
  const isUsStock = sup.kind === 'no_adapter_us'
  const who = brokerLabel(inst)
  const head = who ? `${who} 는 ` : (isVenue ? '이 계좌의 증권사 칸에 적힌 것은 ' : '이 계좌의 증권사는 ')
  /**
   * ★[시작] 을 누르면 실제로 무슨 일이 나는지는 갈래마다 다르다 — 한 문장으로
   * 뭉뚱그리면 §178 위반이다★ 해외주식(IBKR·Schwab·TD)은 백엔드에서 끝까지 따라갔다:
   *   `_init_broker()` us_stock 분기가 `RuntimeError("해외주식 어댑터 연결 실패")` 를
   *   내고(`instance_manager.py:1164`) 스스로 잡아 `status="error"` 로 두면
   *   `start_instance` 의 `if rt.broker is None and not rt.is_mock`
   *   (`instance_manager.py:1725`)이 **DB 를 'stopped' 로 되돌리고
   *   `{"status":"error"}` 를 돌려준다** — 즉 실계좌는 「실행중」이 되지 않는다.
   *   모의계좌(`is_mock`)만 그 문을 지나 `running` 이 되는데, 엔진은
   *   `dry_run` 으로 돌 뿐 broker 가 `None` 이라 이 증권사로는 아무것도 나가지 않는다.
   *
   * ★2026-09-10 실측 — 국내 갈래도 다시 따라갔다 (BACKLOG 3-a1k)★
   *   그 게이트(`instance_manager.py:1773`)는 **자산군을 가리지 않는다** — 보는 것은
   *   `rt.broker is None` 뿐이다. 그래서 「상태만 「실행중」으로 바뀔 뿐」 이 아직
   *   참인지는 **갈래마다 `broker` 가 `None` 으로 끝나는지**로 갈린다:
   *     · `no_adapter`(유안타·KB) — `_init_broker` 의 stock 분기가 registry 에서
   *       `None` 을 받고, 폴백 `get_broker('yuanta')` 가 **대입 전에**
   *       `ValueError: 지원하지 않는 증권사` 로 터진다(`broker_factory._BROKER_MAP`
   *       에 0건). → `rt.broker` 는 `None` → 게이트가 잡아 'stopped' 로 되돌린다.
   *     · `venue`(nxt) — 같은 자리에서 같은 `ValueError` 다(그 표에 `nxt` 0건).
   *     · `ocx_kiwoom_only`(삼성·미래에셋·대신·NH) — **여기만 다르다.**
   *       registry 는 `STOCK_NO_ENDPOINT` 에서 `None` 을 내지만
   *       (`unified_registry.py:321`), 폴백 `get_broker('samsung')` 은 그 표에
   *       **있어서** 어댑터 객체를 먼저 `self.broker` 에 **대입한다.** 뒤이은
   *       `connect()` 가 실패해도 `rt.broker` 는 `None` 이 아니라 게이트를 지나간다
   *       → 지금도 「실행중」이 된다. 그래서 이 갈래만 옛 문장을 그대로 둔다.
   *   즉 이 파일이 「실행중으로 바뀔 뿐」이라 말해도 되는 것은 이제 그 넷뿐이다.
   */
  const startsAsFailure = isUsStock || sup.kind === 'no_adapter' || isVenue
  // ★가리키는 이름은 «한 앱 안에서 한 벌» 이다 (2026-09-20 · 조각 ʷʳᵈ-a⁵ᵃ′)★
  //   해외주식 갈래만 「증권사 연결 실패」라 적고 있었는데, 그 글자는 PC·폰 어느
  //   화면에도 **0곳**이다(`git grep` — 백엔드 로그·예외 문구일 뿐이다). 백엔드가
  //   이 다섯(ibkr·schwab·td·유안타/KB·nxt)에 내는 답은 **같은 한 가지**
  //   (`{"status":"error"}` — `instance_manager.py:1965`)라 갈라 부를 이유가 없다.
  const whatHappens = isUsStock
    ? `실계좌는 [시작] 을 눌러도 「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아오고, 모의계좌는 `
      + '「실행중」이 되어도 이 증권사로는 시세·잔고·주문이 한 건도 나가지 않아, '
      + '시작 버튼을 막아 두었습니다. '
    : startsAsFailure
      ? `실계좌는 [시작] 을 눌러도 「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아와 정지 상태로 남고, 모의계좌는 `
        + '「실행중」이 되어도 이 증권사로는 시세·잔고·주문이 한 건도 나가지 않아, '
        + '시작 버튼을 막아 두었습니다. '
      : '[시작] 을 눌러도 상태만 「실행중」으로 바뀔 뿐 매매는 시작되지 않아, '
        + '시작 버튼을 막아 두었습니다. '
  const whatToDo = isVenue
    ? '이 계좌는 지우시고 증권사로 다시 등록해 주세요.'
    : isUsStock
      // ★손으로 적지 않는다★ 여기 서던 「Alpaca 또는 한국투자 해외주식(KIS)」 는
      // 손수 적은 사본이라 목록의 이름과 어긋나 있었다(`BROKERS` 는 「Alpaca (미국)」).
      // 이제 `US_STOCK_BROKER_NAMES` 가 그 목록에서 이름을 그대로 가져온다.
      ? `이 계좌는 지우시고 ${US_STOCK_BROKER_NAMES} 으로 다시 등록해 주세요 `
        + '— 연동되면 목록에서 다시 열립니다.'
      : '이 계좌는 지우시고 목록에서 고를 수 있는 증권사로 다시 등록해 주세요 — 연동되면 다시 열립니다.'
  return {
    mark: DEAD_INSTANCE_MARK,
    text: `${head}${sup.text ?? '아직 연동되지 않았습니다.'} ` + whatHappens + whatToDo,
    buttonTitle: isVenue
      ? '이 계좌는 증권사가 아니라 거래소로 만들어져 시작할 수 없습니다 — 눌러도 매매가 시작되지 않습니다.'
      : isUsStock
        ? `이 해외 증권사는 아직 연동되지 않아 시작할 수 없습니다 — 실계좌는 「${START_FAIL_NAME}」 로 시작하는 빨간 알림으로 되돌아옵니다.`
        : '이 증권사는 아직 연동되지 않아 시작할 수 없습니다 — 눌러도 매매가 시작되지 않습니다.',
  }
}

/** 지금 시작할 수 없는 계좌인가 (버튼 잠금용) */
export function isDeadInstance(
  inst: { brokerType?: string | null } | null | undefined,
): boolean {
  return deadInstanceNotice(inst) !== null
}

/**
 * 표 아래 한 줄로 묶어 적기 위한 목록. 같은 사유끼리 묶고 계좌 이름만 나열한다
 * (`assetNoteLines` 와 같은 규약). 하나도 없으면 빈 배열 — 문단이 아예 안 그려진다.
 */
export function deadInstanceLines(
  rows: ReadonlyArray<{ name?: string | null; brokerType?: string | null; brokerName?: string | null }>,
): Array<{ text: string; names: string[] }> {
  const out: Array<{ text: string; names: string[] }> = []
  for (const r of rows) {
    const n = deadInstanceNotice(r)
    if (!n) continue
    const name = (r.name || '').trim() || brokerLabel(r) || '이름 없는 계좌'
    const hit = out.find((o) => o.text === n.text)
    if (hit) hit.names.push(name)
    else out.push({ text: n.text, names: [name] })
  }
  return out
}
