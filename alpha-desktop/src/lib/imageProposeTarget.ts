/**
 * imageProposeTarget — 「📷 이미지 전략등록」이 인식한 종목을 **담을 수 있는 계좌** 고르기
 *
 * ★2026-09-07 실측(BACKLOG ⓐ-3ᵖ¹⁴)★ 추측 0건, 백엔드 소스로 셌다.
 *
 * 이 창이 인식하는 종목은 **언제나 국내주식**이다 —
 *   · `app/api/routes/ai_propose.py:262` 가 `stock_matcher.match_names()` 하나로 매칭한다.
 *   · `app/ai/stock_matcher.py:6,43` 의 인덱스는 `fdr.StockListing("KRX")`(전 상장 ~2,800종)
 *     또는 DB `stocks` 폴백이다. 해외주식·코인 인덱스는 **없다.**
 *   · 이미지 대신 「종목명 텍스트」로 넣어도 같은 `match_names()` 를 지난다.
 *
 * ★고치기 전에 있던 것★ `ImageProposeModal` 은 **활성 인스턴스의 자산군을 그대로**
 *  `asset_class` 에 실어 등록했다(`createScheduled({ asset_class: assetClass, symbol: it.code })`).
 *  활성 계좌가 코인·해외주식·국내 선물옵션이면 KRX 6자리 코드가 `crypto`/`us_stock`/
 *  `kr_futures` 로 등록된다 — 백엔드는 `asset_class` 가 인스턴스와 맞는지만 보고 심볼이
 *  그 시장 것인지는 보지 않으므로 **등록은 200 으로 성공하고 체결만 조용히 안 된다.**
 *  배치라 한 번에 여러 건이 그렇게 들어갔다.
 *  같은 결함을 조건검색 간편등록(`RegisterConfirmModal:27 REQUIRED_ASSET_CLASS`)은
 *  이미 막고 있었다 — 이 창만 남아 있었다.
 *
 * ★막지 않고 «맞는 계좌» 로 보낸다★ 연결된 국내주식 계좌가 있으면 활성 계좌가 아니어도
 *  그리로 등록하고, **어디로 들어가는지 먼저 알린다**(조건검색 간편등록과 같은 규칙).
 *  국내주식 계좌가 하나도 없으면 등록을 막고 무엇이 필요한지 말한다 — 조용한 미체결 금지.
 */
import { activeAssetClassOf, type AssetClass } from '../types'
import { assetClassLabel } from './assetClassLabel'
import { deadInstanceNotice } from './deadInstanceNotice'
import { pickLiveRegisterTarget } from './liveRegisterTarget'

/** 이미지 인식 결과가 실제로 속한 시장 — 백엔드 매칭 인덱스가 KRX 한 곳이다. */
export const IMAGE_PROPOSE_ASSET_CLASS: AssetClass = 'stock'

/** 안내 문장에 쓰는 그 시장 이름. PC 한 벌(`assetClassLabel`)에서 온다. */
export const IMAGE_PROPOSE_MARKET_LABEL = assetClassLabel(IMAGE_PROPOSE_ASSET_CLASS)

/** 계좌를 고르는 데 필요한 칸만. 화면 타입(`TradingInstance`)이 이걸 만족한다. */
export interface ProposeTargetInstance {
  id: string
  backendId?: number
  brokerType: string
  assetClass?: AssetClass
  brokerName?: string
  accountNo?: string
}

export interface ImageProposeTargetView<T> {
  /** 이 배치를 담을 계좌. 없으면 `null` — 등록을 막는다. */
  target: T | null
  /** 활성 계좌가 아닌 다른 계좌로 들어가는가. */
  switched: boolean
  /** `switched` 일 때 [예] 를 누르기 전에 보여 줄 한 줄. 아니면 `null`. */
  switchNote: string | null
  /**
   * ★국내주식 계좌가 **있는데 전부 주문이 안 나가는 증권사** 라서 `target` 이 `null` 일 때★
   * 그대로 `registerTargetView({ deadLine })` 에 넘긴다 — 문장을 여기서 새로 쓰지 않는다.
   * 그 밖에는 `null` 이고, 그때 화면은 이 칸이 없던 때와 한 글자도 다르지 않게 동작한다.
   */
  deadLine: string | null
}

function accountText(inst: ProposeTargetInstance): string {
  const name = (inst.brokerName || '').trim()
  const no = (inst.accountNo || '').trim()
  if (name && no) return `${name} (${no})`
  // ★없는 칸을 지어내지 않는다(§178)★ 계좌번호를 못 읽었으면 그 괄호를 아예 적지 않는다.
  return name || no || '연결된 국내주식 계좌'
}

/**
 * 인식된 종목(=국내주식)을 담을 계좌를 고른다.
 *
 * 순서: 활성 계좌가 «연결된 국내주식이고 주문이 나가는» 계좌면 그것 → 아니면 그런 계좌 중
 * 첫 번째 → 없으면 `null`(국내주식 계좌가 전부 죽어 있었으면 `deadLine` 에 이유).
 *
 * ★주문이 안 나가는 계좌를 건너뛴다 (2026-09-20 · BACKLOG ᵈʳᵛ-a²ᵃ¹)★
 *  고치기 전에는 `backendId` 와 자산군만 봤다. 그래서 유안타·KB·NXT·삼성·미래에셋·대신·NH
 *  같은 «어댑터가 없는» 증권사 계좌가 골라지면, 이 창은 **한 번에 여러 종목**을 그리로
 *  등록하고 「N개 등록 완료」라고 말했다. 조건이 도달해도 엔진이 `broker is None` 으로
 *  떨어져(`scheduled_strategy_engine.py:2859`) 한 건도 안 나간다 — 고객은 만료까지
 *  「감시중」만 본다. 판정과 문장은 형제 창(`RegisterConfirmModal`)이 쓰는 한 벌
 *  (`pickLiveRegisterTarget` → `deadInstanceNotice`)을 그대로 쓴다.
 */
export function pickImageProposeTarget<T extends ProposeTargetInstance>(input: {
  instances: T[]
  activeInst: T | null | undefined
}): ImageProposeTargetView<T> {
  const linkedStock = (input.instances ?? []).filter(
    (i) => !!i.backendId && activeAssetClassOf(i) === IMAGE_PROPOSE_ASSET_CLASS,
  )
  const active = input.activeInst ?? null

  /* 시장·연결을 통과한 후보 중에서 «주문이 나가는» 것을 고른다. 활성 계좌가 그 안에
     살아 있으면 그것이 그대로 나온다 — 살아 있는 고객은 이 회차 전과 한 글자도 다르지 않다. */
  const { target, deadLine } = pickLiveRegisterTarget({ candidates: linkedStock, active })

  // 후보가 있었는데 전부 죽었다(`deadLine`), 또는 애초에 0건이다. 둘 다 등록을 막는다.
  if (!target) return { target: null, switched: false, switchNote: null, deadLine }

  if (active && target.id === active.id) {
    return { target, switched: false, switchNote: null, deadLine: null }
  }

  // 활성 계좌가 아예 없으면 «바꿔서 넣는다» 는 말 자체가 성립하지 않는다.
  if (!active) return { target, switched: false, switchNote: null, deadLine: null }

  /* 왜 다른 계좌로 가는지 — 세 갈래뿐이고, 이유를 바꿔 말하지 않는다(§178).
     ⑴ 활성 계좌도 연결된 국내주식인데 **그 증권사로는 주문이 안 나간다**(이번에 생긴 갈래).
     ⑵ 활성 계좌가 국내주식인데 아직 백엔드에 연결되지 않았다 — 자산군이 아니라 '연결' 이 이유다.
     ⑶ 자산군이 다르다. */
  const activeAc = activeAssetClassOf(active)
  const activeIsLinkedStock = linkedStock.some((i) => i.id === active.id)
  const reason = activeIsLinkedStock && deadInstanceNotice(active) !== null
    ? `지금 고른 계좌(${accountText(active)})로는 주문이 나가지 않습니다`
    : activeAc === IMAGE_PROPOSE_ASSET_CLASS
      ? `지금 고른 계좌(${accountText(active)})는 아직 서버와 연결되지 않았습니다`
      : `인식된 종목은 ${IMAGE_PROPOSE_MARKET_LABEL}인데 지금 고른 계좌는 ${assetClassLabel(activeAc) || '다른 자산군'}입니다`
  return {
    target,
    switched: true,
    switchNote: `${reason} — ${IMAGE_PROPOSE_MARKET_LABEL} 계좌 「${accountText(target)}」 로 등록합니다.`,
    deadLine: null,
  }
}
