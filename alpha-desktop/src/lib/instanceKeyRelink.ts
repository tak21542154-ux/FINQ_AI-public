/**
 * instanceKeyRelink — **이미 만든 코인 계좌의 거래소 API 키를 다시 넣는** 자리의 판정 한 벌.
 *
 * 왜 있나(2026-09-23 조각 `ᵈʳᵛ-o¹ᵇ³` · `git grep` 으로 셌다 · 추측 0건):
 * - 코인 계좌 잔고가 `no_keys` 로 비는 회에 PC 는 `instanceAssetNote.NO_KEYS_NOTE`
 *   (「… **인스턴스 설정**에서 API 키를 연결해 주세요」)를 그린다
 *   (`UnifiedDashboard` 분산 포트폴리오 표 · `CoinOrderPanel`).
 * - 그런데 **PC 에서 `updateInstance` 를 `api_key` 와 함께 부르는 자리가 0곳**이었다.
 *   키를 넣는 곳은 `InstanceAddModal`·`Step2Broker` 의 **생성** 경로뿐이라, 이미 만든
 *   계좌의 키가 폐기·교체되면 고객이 앱 안에서 고칠 방법이 없었다(계좌를 지우고 다시
 *   만드는 것 말고는). 마이페이지 「🔗 코인 거래소 연결」은 **다른 칸**
 *   (`ExchangeCredential` · `crypto.py`)에 저장해 이 사유를 안 푼다.
 * - 서버는 이미 받는다 — `InstanceUpdateRequest.api_key/api_secret` 이 있고 핸들러가
 *   **빈 값이 아닐 때만** `_encrypt` 해서 `inst.api_key_enc` 에 넣는다
 *   (`app/api/routes/instances.py`). 즉 없던 것은 **화면 한 자리**뿐이다.
 *
 * ★새 어휘를 짓지 않는다★ 넣은 뒤 「그 키가 실제로 되는가」는 이 파일이 판정하지 않고
 * 같은 화면 [🔗 연결 확인] 이 이미 쓰는 `recheckVerdictFromCryptoBalance` 한 벌을
 * 그대로 부른다(부르는 쪽에서). 여기가 새로 내는 문장은 **입력 자체가 모자란 회**뿐이다.
 */
import { canVerifyOnCreate } from './connectCheck'
import type { AssetClass } from '../types'

/** 버튼 글자 — 하는 일 그대로. 「설정」 같은 없는 자리 이름을 쓰지 않는다. */
export const RELINK_BUTTON_LABEL = '🔑 API 키 다시 넣기'

/** 버튼 툴팁 — 누르면 무엇이 바뀌고 무엇이 안 바뀌는지. */
export const RELINK_BUTTON_TITLE =
  '이 계좌에 저장된 거래소 API 키를 새 키로 바꿉니다 — 계좌·전략·주문 내역은 그대로이고, ' +
  '바꾼 뒤 저장된 키로 잔고를 한 번 물어봐 실제로 되는지 확인합니다.'

/**
 * 이 계좌에 「API 키 다시 넣기」를 줄 수 있는가.
 *
 * ★[🔗 연결 확인] 과 **같은 갈래**다★ 서버가 인스턴스 제 칸(`api_key_enc`)에 담은 키로
 * 거래소에 직접 묻는 계좌 — 곧 **코인 실계좌** 다(`canVerifyOnCreate`). 모의 계좌는
 * 붙을 실계좌가 없고, 주식·선물옵션은 이 화면에서 키로 확인할 길이 없어 넣어도 되는지를
 * 말해 줄 수 없다(§178 — 확인 못 할 일을 누르게 두지 않는다).
 * `backendId` 가 없으면 서버에 행이 없어 보낼 곳 자체가 없다.
 */
export function canRelinkInstanceKeys(args: {
  assetClass: AssetClass | '' | undefined
  isMock: boolean | undefined
  backendId: number | undefined | null
}): boolean {
  if (!args.backendId) return false
  return canVerifyOnCreate(args.assetClass, !!args.isMock)
}

/** 입력이 모자란 회에 하는 말. 보낼 수 있으면 `null`. */
export type RelinkInputVerdict = { text: string } | null

/**
 * 넣은 두 값을 보낼 수 있는가.
 *
 * ★반쪽만 보내는 것을 막는다★ 백엔드는 빈 값을 **말없이 건너뛴다**(위 머리말). 그래서
 * 시크릿만 비워 보내면 서버는 200 을 주고 키만 갈아 끼우는데, 고객은 「둘 다 새 키로
 * 바꿨다」고 읽는다 — 옛 시크릿과 새 키가 섞여 거래소가 거절한다. 모르면 모른다고
 * 말하지 말고, **보내기 전에** 무엇이 비었는지 적는다(§178).
 */
export function relinkInputVerdict(apiKey: string, apiSecret: string): RelinkInputVerdict {
  const k = apiKey.trim()
  const s = apiSecret.trim()
  if (!k && !s) return { text: 'Access Key 와 Secret Key 를 모두 입력해 주세요.' }
  if (!k) return { text: 'Access Key 가 비어 있습니다 — 둘 다 입력해야 키가 한 쌍으로 바뀝니다.' }
  if (!s) return { text: 'Secret Key 가 비어 있습니다 — 둘 다 입력해야 키가 한 쌍으로 바뀝니다.' }
  return null
}

/**
 * 저장은 됐다 — 「되는지」는 아직 모르는 사이에 하는 말.
 * ★성공을 위장하지 않는다★ 서버가 200 을 준 것은 **담았다**는 뜻이지 거래소가
 * 받아 준다는 뜻이 아니다. 확인은 바로 뒤 `recheckVerdictFromCryptoBalance` 가 한다.
 */
export const RELINK_SAVED_PENDING_NOTE =
  '새 키를 저장했습니다 — 이 키로 거래소에 잔고를 물어보는 중입니다.'
