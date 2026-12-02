/**
 * brokerLabel — 화면에 적을 **증권사·거래소 이름 한 벌** (순수)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ‴)★ 추측 0건, 폰 소스로 셌다.
 *
 * 직전 회차(`badd8cd15`)가 고지 문장을 정식 명칭으로 고쳤는데, **바로 윗줄과 옆
 * 화면들은 여전히 내부 id 를 그대로 적고 있었다.** 한 카드 안에서 어휘가 두 벌이다:
 *
 *     ⛔ 넥스트레이드 (NXT) 는 증권사가 아니라 대체거래소(ATS)입니다 …   ← 고지
 *     nxt · 12345678                                                  ← 바로 윗줄
 *
 * 내부 id 를 그대로 적던 자리 — grep 으로 센 여섯 곳이다:
 *   · `app/(tabs)/instances.tsx:341`  계좌 카드 메타 줄
 *   · `app/(tabs)/account.tsx:245`    「활성 계좌」 카드
 *   · `app/(tabs)/sniper.tsx:167`     WILD_SNIPER 머리줄
 *   · `app/ai-picks.tsx:359`          AI 픽 계좌 고르기
 *   · `app/portfolio.tsx:225`         포트폴리오 계좌 줄
 *   · `app/scheduled-new.tsx:791`     예약 주문 계좌 고르기
 *
 * 그래서 고객은 자기 계좌가 어느 증권사 것인지 카드만 봐서는 알 수 없었다
 * (`kiwoom`·`korea`·`kis_us`·`nxt`). 이름표가 있는데도 안 쓴 것이다.
 *
 * ★이름표를 어디에 둘지(BACKLOG 가 「먼저 정하라」고 남긴 것)★
 *   1. **고를 수 있는 증권사**의 이름은 `BROKERS`(`src/api/client.ts`) 한 벌이다.
 *      「인스턴스 추가」 화면이 이미 그 이름으로 고르게 한다 — 새 표를 만들면
 *      고를 때와 볼 때의 이름이 갈린다.
 *   2. **백엔드가 돌려줄 수는 있지만 폰이 고르게 하지 않는 id** 는 `BROKERS` 에
 *      없다(유안타·KB — PC 에서 만들어 둔 계좌가 그대로 남아 있다). 그것만
 *      아래 `EXTRA_BROKER_NAMES` 에 적는다.
 *   3. 둘 다 모르는 id 는 **이름을 지어내지 않고** 내부 id 를 그대로 적는다(§178).
 *
 * 즉 표는 여전히 한 벌(`BROKERS`)이고, 여기 있는 것은 「폰이 안 고르는데 서버가
 * 주는 것」의 보충뿐이다. 새 증권사가 `BROKERS` 에 들어오면 이 파일은 안 건드려도
 * 여섯 화면이 같이 낫는다.
 */

import { BROKERS } from '../api/client';

/**
 * `BROKERS` 에 없지만 백엔드가 `broker_type` 으로 돌려줄 수 있는 id 의 정식 명칭.
 * ★없는 이름을 지어내지 않는다★ 여기 적힌 둘은 PC(`alpha-desktop`)의 증권사
 * 목록에 실제로 있던 이름을 그대로 옮긴 것이다.
 */
export const EXTRA_BROKER_NAMES: Record<string, string> = {
  yuanta: '유안타증권',
  kb: 'KB증권',
  // 해외주식인데 어댑터가 0건인 셋 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ). 폰 `BROKERS` 에는
  // 없지만 400 게이트(`instances.py:175`) 이전에 만들어진 계좌가 `GET /api/instances`
  // 로 그대로 내려온다 — 이름표가 없으면 화면에 내부 id 가 그대로(「ibkr 는 …」) 나간다.
  // ★지어내지 않았다★ 백엔드가 이미 쓰는 표기를 그대로 옮겼다
  // (`app/api/routes/public_candles.py:500` BROKER_NAMES). PC 와도 같은 이름이다.
  ibkr: '인터랙티브 브로커스',
  schwab: 'Charles Schwab',
  tdameritrade: 'TD Ameritrade',
  // 국내 선물옵션(KIS) — PC 는 「선물옵션 › 국내」에서 **고르게 한다**
  // (`brokerCatalog.ts` `deriv_kr` 은 `ready: true`, `brokersInSub` 가 PC `BROKERS` 의
  //  `{ id: 'kis', assetClass: 'kr_futures' }` 를 집는다). 폰은 그 계좌를 **만들지는
  //  않지만** `GET /api/instances` 로 그대로 받아 그린다 — 이름표가 없어 여섯 화면에
  //  내부 id 「kis」가 그대로 나갔다(`db` 와 같은 꼴, BACKLOG ㋐-1).
  // ★고르는 목록(`BROKERS`)에 넣지 않는다★ 넣으면 `instance-add` 가 폰에서도
  //  선물옵션 계좌를 만들게 되는데, 실주문은 아직 나가지 않는 스캐폴딩이고
  //  그 사실을 알리는 안내문은 PC 에만 있다(`brokerCatalog.ts` `deriv_kr.note`).
  // ★지어내지 않았다★ PC(`alpha-desktop/src/types/index.ts`)의 이름 그대로다.
  //  (백엔드 `STOCK_BROKERS` 에도 `kis` 가 한국투자 **주식** 별칭으로 있어
  //   asset_class 까지 봐야 정확하지만, 그 갈래는 PC 도 아직 안 가른다 — BACKLOG 참고.)
  kis: '한국투자 선물옵션(KIS)',
  // 두 방식이 모두 벽인 국내주식의 **별칭** (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ 옆자리).
  // `brokerSupport` 의 `OCX_KIWOOM_ONLY_IDS` 는 여덟 개인데 폰 `BROKERS` 에는
  // `samsung`·`mirae` 둘만 이름이 있다. 나머지 여섯은 이름표가 0건이라, 조각
  // `4b9239644` 로 대신·NH 가 그 목록에 들어온 뒤부터 여섯 화면(`instances`·
  // `account`·`sniper`·`ai-picks`·`portfolio`·`scheduled-new`)에 내부 id 「daishin」·
  // 「nh」가 그대로 나갔다. 백엔드는 별칭을 정규화하지 않고 받은 그대로 저장하므로
  // (`instances.py` · `instance_manager.create_instance`) 별칭도 함께 적는다.
  // ★지어내지 않았다★ 백엔드가 이미 쓰는 표기를 그대로 옮겼다
  // (`public_candles.py:488` `_BROKER_LABEL`). 같은 회사는 같은 이름으로 적는다 —
  // 그 표 자신의 규칙이고, PC `deadInstanceNotice.ts` 의 `DISPLAY_NAME` 과도 같다.
  daishin: '대신증권',
  cybos: '대신증권',
  nh: 'NH투자증권',
  nhqv: 'NH투자증권',
  samsungpop: '삼성증권',
  miraeasset: '미래에셋증권',
  // NXT(넥스트레이드) 회원 증권사 중 **이름표가 0건이던 아홉 곳**
  // (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃᵛ¹). 백엔드 `NXT_MEMBER_BROKERS`
  // (`app/core/venues.py:171`)는 스무 곳을 주는데, 「거래소 정보」 화면
  // (`app/venues.tsx`)이 그 id 를 `brokerLabel` 에 넘겨 칩으로 세운다. 아래 아홉은
  // 이름표가 없어 한글 화면에 내부 id(「shinhan」·「hana」·「ibk」…)가 그대로 섰다 —
  // 그 화면의 존재 이유가 「내 증권사가 NXT 회원인가」 한 가지인데, 고객은 자기
  // 증권사 이름을 못 찾는다.
  // ★지어내지 않았다★ **이 저장소 안의 두 표**가 같은 id 로 같은 이름을 적고 있고,
  //   둘을 대조해 완전히 일치하는 것만 옮겼다:
  //     · `_homepage_cafe24/trial.php` 신청 폼의 `<option value="...">` (고객이 직접
  //       고르는 목록이라 오래전부터 사람이 검수한 자리다)
  //     · `_homepage_cafe24/images/brokers/brokers.manifest.json` 의 `key`
  //   (직전 회차는 백엔드 `_BROKER_LABEL` 만 보고 「원본이 없다」고 적었다 — 있었다.)
  // ★고르는 목록(`BROKERS`)에는 안 넣는다★ 이름을 주는 것이지 계좌를 만들게 하는
  //   것이 아니다. 이 아홉은 어댑터가 0건이라 백엔드가 계좌 생성을 거절한다.
  shinhan: '신한투자증권',
  hana: '하나증권',
  ibk: 'IBK투자증권',
  hyundai: '현대차증권',
  kyobo: '교보증권',
  hi: '하이투자증권',
  meritz: '메리츠증권',
  sk: 'SK증권',
  daol: '다올투자증권',
  // ★`korea_post`·`etoro` 는 **일부러 비워 둔다**★ 위 두 표 어디에도 0건이고
  //   저장소 전체 grep 도 0건이라 옮겨 적을 원본이 없다. §178 대로 내부 id 가 그대로 선다.
  //   ★2026-09-11 — 그 「원본이 0건」이 이유였다(BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ)★ 넥스트레이드
  //   공시 「NXT 참여 증권사」(36곳)에 이 둘은 **0건**이었다 — 국내 금융투자업자가
  //   아니다. 백엔드 `NXT_MEMBER_BROKERS` 에서 뺐으므로 이제 서버가 이 id 를 주지
  //   않는다. 이름표를 끝까지 안 적는 이유는 그대로다(원본이 없다).
};

/** 화면에 적을 증권사 이름. 모르면 **지어내지 않고** 내부 id 를 그대로 적는다. */
export function brokerLabel(brokerType: string | null | undefined): string {
  const id = (brokerType ?? '').trim();
  if (!id) return '';
  const key = id.toLowerCase();
  const known = BROKERS.find((b) => b.id.toLowerCase() === key);
  if (known) return known.name;
  return EXTRA_BROKER_NAMES[key] ?? id;
}
