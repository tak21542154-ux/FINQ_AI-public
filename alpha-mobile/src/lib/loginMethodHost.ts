/**
 * loginMethodHost — 폰 「인스턴스 추가」가 **실재하지 않는 앱키 주소로 고객을
 * 보내지 않게** 한다 (순수)
 *
 * ★2026-09-10 실측 · BACKLOG ㋐-4′ᵃ★ 추측 0건. PC 는 조각 `3e255404d` 에서 이미
 * 닫았고 **폰만 남아 있었다** — `app/instance-add.tsx` 는 국내주식이면 증권사와
 * 무관하게 «🌐 OpenAPI»/«🔌 OCX» 토글을 그대로 그렸고, `BROKERS` 에 `samsung`·
 * `mirae` 가 있다(`src/api/client.ts`). 즉 폰에서는 여전히 앱키를 고르고 키를
 * 넣을 수 있었다.
 *
 * ★실측 — 이름을 직접 물어봤다★ 백엔드 어댑터가 붙는 주소를 소스에서 뽑아
 * (`app/adapters/samsung_broker.py:7` `https://openapi.samsungpop.com` ·
 *  `app/adapters/mirae_broker.py:7` `https://openapi.miraeasset.com`)
 * 이름을 조회했다 — **둘 다 이름이 없다**(getaddrinfo 실패). 같은 방법으로 물은
 * 나머지는 정상이다: `openapi.kiwoom.com`(112.175.65.17) ·
 * `openapi.koreainvestment.com`(210.107.75.32).
 * 도메인 자체가 막힌 것이 아니다 — `samsungpop.com`(203.244.122.21) 과
 * `securities.miraeasset.com`(1.234.86.100) 은 같은 조회에서 정상으로 뜬다.
 * 즉 **`openapi.` 호스트만 없다.**
 *
 * ★그래서 고객에게 무슨 일이 났나★ 두 곳은 어댑터가 실재하고
 * (`broker_registry.BROKER_MAP['samsung'|'mirae']`) `STOCK_BROKERS` 에도 있어
 * 계좌는 만들어지고 화면도 초록이었다. 실제 연결은 `connection_type='openapi'`
 * 갈래에서 `create_adapter()` → 없는 호스트로 나가 **이름 조회부터 실패**한다.
 * 고객은 증권사에서 앱키·시크릿을 발급받아 다 넣고 나서야 벽을 만났다.
 *
 * ★막는 것은 «앱키» 방식뿐이다★ 증권사 자체는 막지 않는다 — 두 곳은
 * `BRIDGE_OCX_BROKERS` 에 있어 HTS 로그인(OCX) 경로가 따로 있고, 그 경로는
 * 재지 않았다. 재지 않은 것을 「안 된다」고 적지 않는다(§178). 그래서
 * `brokerSupport` 의 `NO_ADAPTER`(유안타·KB)에 넣지 않는다 — 그 문구는
 * 「앱키와 HTS 두 방식 모두」라고 말하는데 이번 근거는 앱키뿐이다.
 *
 * `openapi.` 호스트가 생기거나 주소가 바뀌면 이 목록에서 **빼야** 한다.
 * (PC 쪽 같은 판정은 `alpha-desktop/src/lib/brokerCatalog.ts` 의
 *  `OPENAPI_HOST_MISSING_BROKER_IDS` — 같은 두 id 다.)
 */

import type { AssetClass } from '../api/client';

/** 폰이 다루는 연결 방식 (백엔드 `connection_type` 과 같은 값) */
export type ConnectionTypeId = 'openapi' | 'ocx';

/** 앱키(OpenAPI) 접속 주소가 실재하지 않는 증권사 id (2026-09-10 실측) */
export const OPENAPI_HOST_MISSING_BROKER_IDS: readonly string[] = ['samsung', 'mirae'];

/**
 * 연결 방식을 **고를 일이 없는** 국내주식 broker id (2026-09-10 실측)
 *
 * ★추측 0건 — 백엔드 소스로 셌다★ `UnifiedRegistry.get_adapter_async` 의 국내주식
 * 분기는 `bt == "mock"` 을 **`connection_type` 을 읽기 전에** 갈라내고 그대로
 * `MockBroker` 를 돌려준다(`app/adapters/unified_registry.py:301`). 그 아래
 * `ct == "ocx"` → `KiwoomBridgeBroker` 분기에는 **닿지 않는다.**
 * 즉 모의투자 계좌에 무엇을 골라 보내든 결과가 같다 — 고를 것이 없다.
 *
 * ★그런데 화면은 고르라고 시키고 있었다★ 「연결 방식 *」 라디오가 그대로 떠서
 * 🔌 OCX 를 누르면 「본인 PC 에 HTS 설치 + Bridge 가동 필요(실행_*.bat)」 ·
 * 「※ 모바일에서는 매매 X (조회만)」 안내가 떴다. `MockBroker` 는 HTS·브리지에
 * 한 번도 닿지 않고 폰에서도 그대로 도므로 **둘 다 사실이 아니다**(§178).
 *
 * ★이 목록을 늘리지 마라★ 「백엔드가 `connection_type` 을 **읽지 않는** 것」을
 * 소스에서 확인한 id 만 적는다. 방식이 실제로 갈리면 여기서 뺀다.
 */
export const CONNECTION_TYPE_MOOT_BROKER_IDS: readonly string[] = ['mock'];

const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();

/**
 * 이 증권사에 **내줘도 되는** 연결 방식. 국내주식만 두 방식이 있고, 그중
 * 앱키 주소가 실재하지 않는 곳에는 OCX 만 준다(넣어 봐야 벽이다).
 * 국내주식이 아니면 폰은 애초에 토글을 그리지 않으므로 `['openapi']` 한 벌이다.
 */
export function connectionTypesForBroker(
  brokerId: string | null | undefined,
  assetClass: AssetClass | null | undefined,
): ConnectionTypeId[] {
  if (assetClass !== 'stock') return ['openapi'];
  // 백엔드가 `connection_type` 을 아예 읽지 않는 곳 — 고를 것이 없으므로 한 벌만 준다.
  // 서버가 받는 기본값 그대로라 저장되는 값도 달라지지 않는다.
  if (CONNECTION_TYPE_MOOT_BROKER_IDS.includes(norm(brokerId))) return ['openapi'];
  return OPENAPI_HOST_MISSING_BROKER_IDS.includes(norm(brokerId)) ? ['ocx'] : ['openapi', 'ocx'];
}

/**
 * 이 조합에서 「연결 방식」을 **물어볼 이유가 있는가**.
 *
 * 화면은 이것이 `false` 면 라디오를 아예 그리지 않는다 — 고를 것이 하나뿐인데
 * 물어보면, 고객은 자기가 고른 것이 무언가를 바꾼다고 읽는다.
 * ★「방식이 하나뿐이면 숨긴다」로 넓히지 않는다★ 삼성·미래에셋도 `['ocx']` 하나지만
 * 그쪽은 **왜 하나뿐인지**를 `connectionNotice` 로 말해 줘야 하는 자리다(§178).
 */
export function connectionTypeIsMoot(
  brokerId: string | null | undefined,
  assetClass: AssetClass | null | undefined,
): boolean {
  return assetClass === 'stock' && CONNECTION_TYPE_MOOT_BROKER_IDS.includes(norm(brokerId));
}

/**
 * 지금 골라 둔 방식이 이 증권사에 없으면 **있는 것으로 바꿔** 돌려준다.
 * ★상태를 고치지 않고 파생값으로 쓴다★ 증권사를 바꾸는 순간과 [등록] 을 누르는
 * 순간 사이에 낡은 값이 남으면, 화면에는 OCX 가 켜져 있는데 서버에는 openapi 가
 * 나가는 어긋남이 생긴다.
 */
export function resolveConnectionType(
  brokerId: string | null | undefined,
  assetClass: AssetClass | null | undefined,
  chosen: ConnectionTypeId,
): ConnectionTypeId {
  const allowed = connectionTypesForBroker(brokerId, assetClass);
  return allowed.includes(chosen) ? chosen : allowed[0];
}

/** 앱키 칸이 왜 사라졌는지 — 없으면 **아무 말도 하지 않는다**(null) */
export interface ConnectionNotice {
  icon: string;
  label: string;
  text: string;
}

export function connectionNotice(
  brokerId: string | null | undefined,
  assetClass: AssetClass | null | undefined,
): ConnectionNotice | null {
  if (assetClass !== 'stock') return null;
  if (!OPENAPI_HOST_MISSING_BROKER_IDS.includes(norm(brokerId))) return null;
  return {
    icon: '⛔',
    label: '이 증권사는 앱키(OpenAPI) 로 연결할 수 없습니다',
    text:
      '증권사가 공개한 앱키 접속 주소가 실재하지 않아, 앱키와 시크릿을 넣어도 ' +
      '연결이 이름 조회 단계에서 실패합니다. HTS 로그인(OCX) 방식으로 연결해 주세요.',
  };
}
