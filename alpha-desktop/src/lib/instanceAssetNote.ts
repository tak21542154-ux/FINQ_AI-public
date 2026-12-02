/**
 * instanceAssetNote — PC 통합 대시보드 「분산 포트폴리오 현황」 표의 '평가금액' 칸이
 * `—` 를 낼 때 **왜 비었는지** 한 줄로 말하게 하는 판정 한 벌.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁷¹″, 소스 실측 — 추측 0건):
 * - `UnifiedDashboard.tsx` 의 코인 잔고 로더가 `catch {` 로 예외를 **인자로 받지도
 *   않고** 버리고 `connected:false` 한 칸으로 뭉갰다.
 * - 게다가 서버는 200 으로 **사유를 돌려주고 있었다.** `CryptoBalanceResp.reason`
 *   (`app/api/routes/instances.py`): 키가 없으면 `_empty("no_keys")`,
 *   조회가 터지면 `_empty(f"error: {type(e).__name__}")`. 화면은 그 문자열을
 *   `res.reason == null` 이라는 boolean 으로만 읽고 버렸다.
 * - 그래서 **거래소 API 키를 아직 안 건 고객**(자기 손으로 고칠 수 있는 갈래)과
 *   거래소 조회 오류·세션 만료·타임아웃이 화면에서 전부 같은 `—` 였다. 바로 옆
 *   '오늘 수익' 칸은 조각 ㋿¹⁷¹ 이 사유를 달아 뒀는데 이 칸만 침묵했다(§178).
 *
 * ★새 표기 규칙을 만들지 않는다★ 던져진 예외의 문장은 정보 패널·투자분석이 쓰는
 * `infoFailNote` 한 벌을 그대로 부른다. 이 파일이 새로 짓는 것은 라우트 라벨
 * (`거래소 잔고`)과 `no_keys` 한 갈래뿐이다.
 *
 * ★주식(비코인) 인스턴스도 이제 말한다 — 2026-09-05 조각 ㋿¹⁷¹‴★ 잔고 소스가 다르고
 * (`useBackendWS.handleInstanceSync` 의 스냅샷), 종전에는 `todayProfit` 의 `pnlSynced`
 * 같은 '받았다' 플래그가 `totalAsset` 에 **없어서** 「받았는데 정말 0원」과 「아직
 * 못 받음」을 가를 근거가 없었다 — 뭉개면 잔고 0원인 고객에게 거짓말이 된다(§178).
 * 그래서 스토어에 `assetSynced` 를 먼저 넣고(`pnlSynced` 와 한 글자 같은 규약) 그
 * 갈래로만 말한다. 근거는 백엔드에 있다: `instance_sync_engine._sync_one` 은 브로커
 * 런타임이 없거나 `get_balance()` 가 터지면 스냅샷을 **아예 안 보내고**(`return None`),
 * 보낼 때는 `asset` 이 항상 실수다 — 「한 건이라도 받았는가」가 정확히 이 갈래다.
 *
 * ★선물은 여기가 아니다★ `isCoinAsset` 이 `futures` 를 포함해 이미 `crypto-balance`
 * 사유를 탄다(조각 ㋿¹⁷¹″ 가 닫았다). 이 갈래가 새로 여는 것은 **주식뿐**이다.
 *
 * ★그 「이미 사유를 탄다」가 틀린 사유였다 — 2026-09-05 조각 ㋿¹⁷³″★ 백엔드를 재 봤더니
 * `crypto-balance` 는 `asset_class != "crypto"` 를 **HTTP 400 으로 즉시 거절한다**
 * (`app/api/routes/instances.py` — 「코인(crypto) 인스턴스만 지원합니다.」). 즉 국내
 * 거래소(업비트·빗썸·코인원 = `crypto`)만 서비스하고, 글로벌 거래소(`spot`·`futures`
 * — 바이낸스·바이비트·OKX·탭비트·코인베이스·크라켄·쿠코인)는 **처음부터 대상이 아니다.**
 * 그래서 그 계좌를 건 고객이 보던 사유는
 * 「거래소 잔고 요청이 거절되었습니다 (HTTP 400) · 코인(crypto) 인스턴스만 지원합니다.」
 * 였다 — 자기가 뭘 잘못 고른 줄 읽히는데, 실은 **서버가 아직 그 잔고를 제공하지 않는
 * 것**이다(고객이 할 수 있는 일이 없다 · §178). 그 갈래는 이제 전용 문장이 사실대로
 * 말하고, 부르는 쪽은 400 이 뻔한 요청을 아예 보내지 않는다.
 *
 * ★그리고 그 「고객이 할 수 있는 일이 없다」도 이제 틀렸다 — 2026-09-05 조각 ㋿¹⁷⁵★
 * 조각 ㋿¹⁷⁴(`d7dddc29d`)로 백엔드 동기화 루프가 글로벌 거래소 잔고를 해석해 싣는다.
 * 그래서 이 갈래의 사실은 자산군이 아니라 **동기화 대상인가**로 갈린다(아래
 * `GLOBAL_EXCHANGE_STOPPED_NOTE` 머리말) — 중지된 계좌는 시작하면 값이 온다.
 */
import { infoFailNote, type InfoRoute } from './infoFailNote'
import { COIN_SAID_LABEL, customerReasonTail } from './serverErrorReason'
import { RELINK_BUTTON_LABEL } from './instanceKeyRelink'

/** 코인 잔고 조회가 실패한 모양. 둘은 사유의 출처가 다르다. */
export type CoinBalanceFail =
  /** 서버가 HTTP 200 으로 돌려준 사유 문자열(`CryptoBalanceResp.reason`). */
  | { kind: 'server'; reason: string }
  /** 호출 자체가 던졌다(네트워크·401·타임아웃 등). `infoFailNote` 가 읽는다. */
  | { kind: 'thrown'; error: unknown }

/**
 * 어느 요청이 막혔는지 — 문의가 오면 이 한 줄로 갈린다.
 * `instanceId` 는 경로 **세그먼트**라 뺄 수 없다(`MARKET_CHART_ROUTE` 와 같은 사정).
 */
export function cryptoBalanceRoute(instanceId: number | null | undefined): InfoRoute {
  return {
    label: '거래소 잔고',
    path: `/api/instances/${instanceId ?? '{id}'}/crypto-balance`,
  }
}

/**
 * 주식 계좌의 평가금액 스냅샷을 **한 건도 못 받았을 때** 하는 말.
 *
 * ★문구를 새로 짓지 않는다★ 같은 화면 '오늘 수익' 열의 `PNL_UNSYNCED_NOTE`
 * ('오늘 손익은 계좌 동기화가 끝나면 표시됩니다 — 아직 받지 못했습니다.')와
 * 같은 꼴을 지킨다. 한 표 안에서 두 칸이 같은 사정을 다른 말투로 말하면
 * 고객은 다른 일이 벌어진 줄 안다.
 */
export const ASSET_UNSYNCED_NOTE =
  '평가금액은 계좌 동기화가 끝나면 표시됩니다 — 아직 받지 못했습니다.'

/**
 * 스냅샷을 **받았는데 0원**일 때 하는 말.
 *
 * ★이건 실패가 아니다★ 위 문장과 반드시 갈라야 한다 — 잔고가 정말 비어 있는
 * 고객에게 「아직 못 받았습니다」라고 하면 있지도 않은 장애를 만든다(§178).
 * 반대로 침묵하면 종전처럼 `—` 하나로 뭉개진다.
 */
export const ASSET_ZERO_NOTE =
  '계좌 평가금액을 0원으로 받았습니다 — 보유 자산이 없거나 예수금이 비어 있습니다.'

/**
 * 글로벌 거래소(`spot`·`futures`) 계좌 중 **동기화 대상이 아닌** 것에 하는 말.
 *
 * ★종전 문장은 2026-09-05 조각 ㋿¹⁷⁴(`d7dddc29d`)로 거짓이 됐다 — 그래서 갈랐다★
 * 종전에는 자산군 하나로 「글로벌 거래소 계좌의 평가금액은 **아직 서버가 제공하지
 * 않습니다** — 국내 거래소(업비트·빗썸·코인원) 계좌만 조회됩니다.」라고 했다. 그때는
 * 참이었다(`crypto-balance` 가 `asset_class` 를 보고 400 으로 거절했다). 그런데
 * `instance_sync_engine.normalize_ccxt_balance` 가 들어오면서 서버는 이제 글로벌
 * 거래소 잔고를 **정산 통화 그대로 해석해 싣는다** — 다만 `run_instance_sync_loop` 이
 * `status.in_(["running","paused"])` 인 인스턴스만 돌리므로, 중지된 계좌는 `_sync_one`
 * 이 불리지도 않아 스냅샷이 영영 오지 않는다.
 * ★그래서 사실이 갈린다★ 자산군이 아니라 **동기화 대상인가**가 이 칸이 비는 이유다.
 * 대상이 아닌 계좌에게 「서버가 제공하지 않는다」고 하면, 시작 한 번이면 값을 볼 고객이
 * 시작해 볼 생각조차 못 한다(§178 — 있는 것을 없다고 말한 것).
 * ★고객이 할 수 있는 일을 말한다★ `NO_KEYS_NOTE` 와 같은 취지다 — 기다려서 풀리는
 * 갈래가 아니라 손이 닿는 갈래이므로, 다른 사유와 같은 말로 뭉개지 않는다.
 */
export const GLOBAL_EXCHANGE_STOPPED_NOTE =
  '글로벌 거래소 계좌의 평가금액은 인스턴스가 운영 중일 때만 조회됩니다 — 인스턴스를 시작하면 표시됩니다.'

/**
 * 모의(paper) 인스턴스라 거래소 **실잔고를 조회하지 않았을 때** 하는 말.
 *
 * ★실패가 아니다★ (2026-09-05 조각 ㋿¹⁸⁹) 백엔드가 `mock_adapter` 를 사유로 주는 갈래는
 * 조회가 터진 것이 아니라 **일부러 안 물어본 것**이다. 물어보면 `CCXTAdapter`/
 * `SpotCCXTAdapter` 가 하드코딩 상수(`MOCK_BALANCE` — 5,000 USDT)를 돌려주고, 그것을
 * 그대로 실으면 고객이 넣은 적 없는 돈이 「총 평가금액」에 뜬다(§178). 그래서 서버가
 * 값을 내지 않는다.
 * ★그러니 「조회하지 못했습니다」로 뭉개면 안 된다★ 아래 기본 갈래(기술 문자열을 뒤에
 * 붙이는 문장)를 타면 고객은 자기 계좌에 장애가 난 줄 안다 — 실은 아무 문제가 없다.
 * ★고칠 것을 지어내지 않는다★ 모의 계좌에 거래소 실잔고가 없는 것은 정상이므로
 * 「키를 연결하라」·「시작하라」 같은 할 일을 붙이지 않는다.
 */
export const MOCK_ACCOUNT_NOTE =
  '모의(paper) 인스턴스라 거래소 실잔고를 조회하지 않습니다 — 평가금액은 실전 인스턴스에서 표시됩니다.'

/**
 * 키가 없어 잔고를 못 읽은 회의 **사실** 한 줄. 할 일은 여기 안 적는다.
 *
 * ★종전 문장은 없는 자리를 짚고 있었다(2026-09-23 · 조각 `ᵈʳᵛ-o¹ᵇ³ᵃ` · `git grep` 으로
 * 셌다 · 추측 0건)★ 꼬리가 「**인스턴스 설정**에서 API 키를 연결해 주세요」였는데
 * PC 에 그 이름의 자리가 **0곳**이었다. 고객은 그 말을 듣고 창을 뒤지다 끝났다.
 * ★고칠 자리는 이제 실재한다★ 조각 `ᵈʳᵛ-o¹ᵇ³`(`0516245ce`)이 통합 대시보드 계좌 표에
 * `[🔑 API 키 다시 넣기]` 를 세웠다. 그런데 **그 버튼은 그 표에만 있다** — 주문창
 * (`CoinOrderPanel`)에서 같은 사유를 읽은 고객은 그 자리로 가야 한다.
 * 그래서 사실과 할 일을 갈라, 할 일은 **부르는 화면이 아는 만큼만** 붙인다(§178).
 */
export const NO_KEYS_NOTE =
  '거래소 API 키가 등록되지 않아 잔고를 조회하지 못했습니다.'

/**
 * 이 화면에서 «키를 다시 넣는 자리»가 어디인가.
 *
 * - `'here'`      — 지금 보고 있는 그 행에 버튼이 선다(통합 대시보드 계좌 표).
 * - `'dashboard'` — 이 화면에는 없고 그 표로 가야 한다(주문창 등).
 * - `'none'`      — 이 계좌는 그 버튼을 못 받는다(`canRelinkInstanceKeys` 가 거짓).
 *                   ★그때는 할 일을 **안 적는다**★ 없는 자리를 짚느니 사실만 말한다.
 */
export type RelinkPlace = 'here' | 'dashboard' | 'none'

/** 가리킬 표 이름 — 화면이 실제로 그리는 글자 그대로다(`UnifiedDashboard:2062`). */
export const RELINK_TABLE_NAME = '분산 포트폴리오 현황'
/** 그 표가 사는 탭 이름 — 탭줄이 그리는 글자 그대로다(`TradingScreen:MAIN_TABS`). */
export const RELINK_TAB_NAME = '통합 대시보드'

/**
 * `NO_KEYS_NOTE` + 이 화면이 아는 «할 일» 한 마디.
 *
 * ★새 이름을 짓지 않는다★ 버튼 글자는 `RELINK_BUTTON_LABEL` 한 벌을 그대로 쓰고,
 * 탭·표 이름도 화면이 그리는 글자를 그대로 옮긴다 — 사본을 만들면 한쪽이 낡는다
 * (이 파일이 방금 당한 병이 그것이다).
 */
export function noKeysNote(relink: RelinkPlace): string {
  if (relink === 'here') {
    return `${NO_KEYS_NOTE} 이 계좌 행의 [${RELINK_BUTTON_LABEL}] 로 새 키를 넣어 주세요.`
  }
  if (relink === 'dashboard') {
    return `${NO_KEYS_NOTE} 「${RELINK_TAB_NAME}」 탭 「${RELINK_TABLE_NAME}」 표에서 이 계좌의 `
      + `[${RELINK_BUTTON_LABEL}] 로 새 키를 넣어 주세요.`
  }
  return NO_KEYS_NOTE
}

/**
 * 거래소가 실제로 말한 한 줄 앞에 세우는 말 — 이제 `serverErrorReason` 한 벌에 있다
 * (연결 확인 화면도 같은 글자를 쓴다). 종전 부르던 자리가 그대로 쓰도록 여기서 다시 낸다.
 */
export { COIN_SAID_LABEL } from './serverErrorReason'

/**
 * 실패 → 칸 옆에 낼 사유 한 줄. 사유를 한 마디도 못 얻으면 `null` 이고,
 * 그때 화면은 종전과 똑같이 사유 없는 `—` 다(모르는 것을 아는 척하지 않는다).
 *
 * @param isCoin          코인(·선물) 인스턴스인가. 아니면 `assetSynced` 갈래를 탄다.
 * @param globalExchange  글로벌 거래소(`spot`·`futures`)인가 — 잔고가 백엔드 동기화 루프로만 온다.
 * @param syncing         그 동기화 루프의 대상인가(`running`·`paused`). 백엔드
 *                        `run_instance_sync_loop` 의 상태 필터와 **같은 두 상태**다.
 *                        `undefined` 면 상태를 모르는 호출부다 — 그때는 '아직 못 받음' 으로
 *                        말한다(중지됐다고 지어내지 않는다).
 * @param fail            코인 잔고 실패 모양. `null`/`undefined` 면 아직 조회 전이거나 실패가 아니다.
 * @param assetSynced     주식 갈래 전용 — 평가금액 스냅샷을 한 번이라도 받았는가
 *                        (`TradingInstance.assetSynced`).
 */
export function instanceAssetNote(input: {
  isCoin: boolean
  globalExchange?: boolean
  syncing?: boolean
  fail?: CoinBalanceFail | null
  instanceId?: number | null
  assetSynced?: boolean
  /**
   * 키를 다시 넣는 자리가 이 화면의 어디인가(기본 `'none'` — 할 일을 안 적는다).
   * ★부르는 화면이 «아는 만큼만» 넘긴다★ 판정은 `canRelinkInstanceKeys` 한 벌이다.
   */
  relink?: RelinkPlace
}): string | null {
  // 글로벌 거래소 — 잔고는 `crypto-balance` 가 아니라 백엔드 동기화 루프로만 온다.
  // ★주식 갈래보다 먼저 본다★ 이 갈래는 `isCoin` 이 참/거짓 어느 쪽이든 사실이 같다.
  // ★새 문구는 한 벌만 만든다★ 운영 중인데 아직 못 받은 것은 다른 자산군과 사정이
  //   같으므로 `ASSET_UNSYNCED_NOTE` 를 그대로 쓴다 — 같은 사정을 두 말투로 말하지 않는다.
  if (input.globalExchange === true) {
    return input.syncing === false ? GLOBAL_EXCHANGE_STOPPED_NOTE : ASSET_UNSYNCED_NOTE
  }

  // 주식 — 사유의 출처가 거래소 응답이 아니라 스냅샷을 받았는지 여부다.
  // 이 함수는 칸이 이미 `—` 로 정해진 뒤에만 불린다(`asset > 0` 이면 부르지 않는다),
  // 그래서 `assetSynced` 가 켜져 있다는 것은 곧 '받아 보니 0원' 이다.
  if (!input.isCoin) return input.assetSynced === true ? ASSET_ZERO_NOTE : ASSET_UNSYNCED_NOTE

  return coinFailNote(input.fail, input.instanceId, input.relink)
}

/**
 * 코인 잔고 조회 실패 한 벌 — 사유를 고객 말로 옮긴다.
 *
 * ★부르는 곳이 둘이라 떼 둔다★ 칸이 `—` 일 때는 `instanceAssetNote` 가,
 * 칸에 **지난 스냅샷 숫자가 그대로 서 있을** 때는 `instanceStaleLinkNote` 가
 * 부른다. 둘이 같은 사유를 다른 말투로 말하면 고객은 다른 일이 벌어진 줄 안다.
 */
function coinFailNote(
  fail: CoinBalanceFail | null | undefined,
  instanceId: number | null | undefined,
  relink: RelinkPlace = 'none',
): string | null {
  if (!fail) return null

  if (fail.kind === 'server') {
    const reason = (fail.reason || '').trim()
    if (!reason) return null
    if (reason === 'no_keys') return noKeysNote(relink)
    // ★실패가 아닌 유일한 서버 사유★ (조각 ㋿¹⁸⁹) 아래 기본 갈래는 「조회하지
    //   못했습니다 · {원문}」이라 장애로 읽힌다 — 여기는 서버가 «일부러» 안 물어본
    //   갈래이므로 그 말투로 뭉개면 없는 장애를 만든다.
    if (reason === 'mock_adapter') return MOCK_ACCOUNT_NOTE
    // `error: RuntimeError: error_code=40300 …` 같은 기술 문자열이다 — 앞세우면
    // 고객이 할 수 있는 일이 없으므로 무엇이 막혔는지를 먼저 말하고 사유는 뒤에
    // 붙인다(`infoFailNote` 와 같은 순서).
    // ★예외 이름은 안 내보낸다★ 「RuntimeError」 는 고객에게 뜻이 없고, 정작 읽어야
    //   할 것(IP 미등록·키 만료·호출 제한)은 그 뒤에 있다. 폰이 먼저 지운 그 글자다
    //   (`customerReasonTail`). 꺼낼 원문이 없는 회는 사유 자리를 통째로 뺀다 —
    //   지어내지 않는다(§178). 모르는 사유는 종전 그대로 옮긴다.
    const route = cryptoBalanceRoute(instanceId)
    const tail = customerReasonTail(reason, COIN_SAID_LABEL)
    const said = tail ? ` · ${tail}` : ''
    return `거래소 잔고를 조회하지 못했습니다${said} · 요청: ${route.label} ${route.path}`
  }

  // 던져진 예외 — 이미 있는 한 벌이 401·404·5xx·타임아웃을 갈라 준다.
  const note = infoFailNote(cryptoBalanceRoute(instanceId), fail.error)
  return `${note.head} · ${note.detail}`
}

/**
 * 「이 숫자가 지금 값인가」 — **칸에 금액이 서 있는데** 거래소가 답하지 않는 계좌.
 *
 * ★2026-09-06 실측으로 찾은 자리(추측 0건 · 화면 소스로 셌다)★
 * `UnifiedDashboard.effAsset` 은 `crypto-balance` 가 값을 못 주면
 * `inst.totalAsset`(백엔드 동기화 스냅샷)으로 **되돌아간다**. 그래서 고객이
 * 거래소에서 API 키를 지웠거나, IP 허용을 바꿨거나, 조회 권한을 껐을 때
 *   · 30초마다 나가는 조회는 `no_keys`·`error: …` 로 실패하는데
 *   · 표의 '평가금액' 칸에는 **마지막으로 받았던 숫자가 그대로 서 있고**
 *   · 사유 문단·툴팁은 `asset > 0` 인 줄을 아예 걸러 낸다(`:450`, `:1424`)
 * — 화면이 한 마디도 하지 않는다. 고객은 계좌가 지금도 붙어 있다고 읽고,
 * 전략을 켠 뒤 주문이 전부 실패하고 나서야 키를 의심하게 된다(§178 — 지난 값을
 * 지금 값처럼 보여 준 것).
 *
 * ★숫자를 지우지 않는다★ 그 값은 실제로 받았던 값이고, 지우면 고객의 총자산이
 * 실제보다 작아 보인다(`GLOBAL_EXCHANGE_STOPPED_NOTE` 를 만들 때와 같은 판단).
 * 지금 값이 아니라는 **사실만** 붙인다.
 *
 * @returns 붙일 말이 없으면 `null` — 그때 화면은 종전과 한 픽셀도 다르지 않다.
 */
export function instanceStaleLinkNote(input: {
  isCoin: boolean
  /** 지금 칸에 찍히는 금액. 0 이하면 이 갈래가 아니다(그때는 `instanceAssetNote`). */
  shownAsset: number
  fail?: CoinBalanceFail | null
  instanceId?: number | null
  /** 위 `instanceAssetNote` 와 같은 뜻 — 이 줄도 같은 사유를 말하므로 같이 받는다. */
  relink?: RelinkPlace
}): string | null {
  if (!input.isCoin) return null
  if (!(input.shownAsset > 0)) return null
  const fail = input.fail
  if (!fail) return null
  // ★모의 계좌는 실패가 아니다★ 서버가 «일부러» 안 물어본 갈래라(`mock_adapter`),
  //   여기서 「지금 값이 아닙니다」라고 하면 없는 장애를 만든다.
  if (fail.kind === 'server' && (fail.reason || '').trim() === 'mock_adapter') return null
  const why = coinFailNote(fail, input.instanceId, input.relink)
  if (!why) return null
  return `${STALE_LINK_HEAD} ${why}`
}

/**
 * 위 갈래의 머리말 — 무엇을 보고 있는지부터 말한다.
 * ★'지금 붙어 있지 않다' 까지만 말한다★ 잔고 조회가 막혔다는 것이 곧 주문이
 * 막혔다는 뜻은 아니다(조회 권한만 꺼도 이렇게 된다) — 넓혀 말하지 않는다.
 */
export const STALE_LINK_HEAD =
  '이 금액은 마지막으로 받은 계좌 스냅샷입니다 — 지금은 거래소 잔고를 읽지 못하고 있습니다 ·'

/** 칸 옆에 붙는 표식. 숫자를 가리지 않는 한 글자다. */
export const STALE_LINK_MARK = '⚠'

/**
 * 표 아래 문단에 낼 줄들 — 사유가 같은 인스턴스는 한 줄로 묶는다.
 *
 * ★왜 묶나★ '오늘 수익' 열은 사유가 한 벌이라 문장 하나면 됐는데(`PNL_UNSYNCED_NOTE`),
 * 이 칸은 계좌마다 사유가 다르다. 그렇다고 계좌 수만큼 줄을 내면 표보다 문단이
 * 길어진다 — 같은 사유는 이름만 나열하고 문장은 한 번만 쓴다.
 *
 * 순서는 **들어온 순서**(=표의 행 순서)를 지킨다. 고객이 위에서 아래로 훑을 때
 * 표와 문단이 같은 차례여야 어느 줄 이야기인지 바로 붙는다.
 */
export function assetNoteLines(
  rows: Array<{ name: string; note: string | null }>,
): Array<{ note: string; names: string[] }> {
  const out: Array<{ note: string; names: string[] }> = []
  for (const r of rows) {
    if (!r.note) continue
    const hit = out.find((o) => o.note === r.note)
    if (hit) hit.names.push(r.name)
    else out.push({ note: r.note, names: [r.name] })
  }
  return out
}

/**
 * 「총 평가금액」 타일의 합에 **지금 값이 아닌 스냅샷**이 섞였을 때 하는 말.
 *
 * ★2026-09-06 실측으로 찾은 자리(추측 0건 · 화면 소스로 셌다)★ 바로 아래 조각이
 * 표의 '평가금액' 칸에 `instanceStaleLinkNote` 를 달았는데, **같은 화면 맨 위 KPI 는
 * 그 계좌를 말없이 합에 넣고 있었다.**
 *   · `UnifiedDashboard.kpi` 의 `assetSyncedRows` 는 `assetMeasured` 로 거른다
 *     (`instanceBarSummary.ts`). 그 판정의 첫 갈래가 `totalAsset !== 0` 이라,
 *     거래소가 답을 끊어도 **지난 스냅샷 금액이 남아 있는 계좌는 '측정됨' 이다.**
 *   · 그래서 타일은 그 값을 더해 놓고 「N개 포트폴리오」라고만 적었다. 밑줄 문구
 *     (「나머지는 아직 받지 못했습니다」)는 **한 건도 못 받은** 계좌만 세므로
 *     이 계좌는 어느 쪽에도 안 걸렸다.
 * 고객은 총자산이 지금 값인 줄 알고 읽는다(§178 — 지난 값을 지금 값처럼).
 *
 * ★숫자를 빼지 않는다★ 그 값은 실제로 받았던 값이고, 빼면 총자산이 실제보다 작아
 * 보인다(`instanceStaleLinkNote` 와 같은 판단). 지금 값이 아니라는 **사실만** 붙인다.
 *
 * ★어휘를 두 벌로 만들지 않는다★ 표의 칸이 쓰는 말(`STALE_LINK_HEAD`·`STALE_LINK_MARK`)
 * 과 같은 낱말로 적고, 사유는 여기서 되풀이하지 않고 **표를 가리킨다** — 계좌마다
 * 사유가 다른데 타일 한 줄에 다 적으면 KPI 가 문단이 된다(`assetNoteLines` 와 같은 판단).
 *
 * @param staleCount 합에 들어간 계좌 중 지금 거래소 잔고를 못 읽는 것의 수.
 * @returns 붙일 말이 없으면 `null` — 그때 타일은 종전과 한 픽셀도 다르지 않다.
 */
/**
 * 위 판정을 **줄 목록에 그대로 태워** 몇 개인지만 세는 다리.
 *
 * ★새 규칙을 짓지 않는다★ 한 줄 한 줄을 `instanceStaleLinkNote` 에 그대로 넘긴다 —
 * 그래서 「모의 계좌는 침묵」·「금액이 0 이하면 아니다」·「사유가 없으면 아니다」가
 * 저절로 같다. 세는 쪽에 조건을 베껴 적으면 그때부터 화면마다 갈린다.
 *
 * 왜 있나(2026-09-07 조각 ⓒ-2″ · BACKLOG 「실계좌 매매 최종 검증」):
 * 통합 대시보드는 표의 칸(`instanceStaleLinkNote`)과 KPI(`staleAssetTotalNote`)에서
 * 이미 이 말을 하는데, **매매화면 맨 위 탭줄 「전체」는 아무 말도 안 했다.** 그 줄이
 * 고객이 앱을 켜고 가장 먼저 보는 숫자다.
 */
export function staleAssetRowCount(
  rows: Array<{
    isCoin: boolean
    shownAsset: number
    fail?: CoinBalanceFail | null
    instanceId?: number | null
  }>,
): number {
  return rows.filter((r) => instanceStaleLinkNote(r) !== null).length
}

/**
 * 탭줄 「전체」 옆에 붙는 한 줄(툴팁).
 *
 * ★KPI 의 문장을 그대로 쓰지 않는 이유는 «가리키는 곳» 하나다★ `staleAssetTotalNote`
 * 는 「아래 표의 ⚠」를 가리키는데, 탭줄 밑에는 그 표가 없다(매매화면 위쪽 띠다).
 * 없는 곳을 가리키면 고객이 찾다 만다 — 낱말(`STALE_LINK_MARK`·「마지막으로 받은
 * 스냅샷」)은 한 벌 그대로 두고 **가리키는 곳만** 통합 대시보드로 바꾼다.
 *
 * ★탭줄은 폭이 정해져 있다★ 이 띠는 창 최소폭 1280px 에서 약 235px 를 쓰는 자리라
 * (같은 파일 아래 폭 계산 주석) 문장을 펼치면 인스턴스 탭을 밀어낸다. 그래서 눈에
 * 보이는 것은 숫자 옆 `⚠` 한 글자이고, 문장은 그 글자의 툴팁으로 붙는다.
 *
 * @returns 붙일 말이 없으면 `null` — 그때 탭줄은 종전과 한 픽셀도 다르지 않다.
 */
export function staleAssetBarNote(staleCount: number): string | null {
  if (!(staleCount > 0)) return null
  return `이 합계 중 ${staleCount}개는 지금 거래소 잔고를 읽지 못해 마지막으로 받은 스냅샷 금액입니다 — 어느 계좌인지는 통합 대시보드에서 볼 수 있습니다.`
}

export function staleAssetTotalNote(staleCount: number): string | null {
  if (!(staleCount > 0)) return null
  return `이 합계 중 ${staleCount}개는 지금 거래소 잔고를 읽지 못해 마지막으로 받은 스냅샷 금액입니다 — 아래 표의 ${STALE_LINK_MARK} 표시를 확인해 주세요.`
}
