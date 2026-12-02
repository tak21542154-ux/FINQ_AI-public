/**
 * 예약 전략이 **어느 거래소로 주문을 내는지** 한 줄로 적는다.
 *
 * ★왜 생겼나 — 화면에 0건인데 엔진은 이 값으로 «몇 시까지 주문할지» 를 가른다★
 * 백엔드는 예약 전략마다 `venue`(`krx` | `nxt` | `auto`)를 저장하고
 * (`routes/scheduled_strategy.py:71`), 목록 응답에 그대로 실어 보낸다(`:212`).
 * 엔진은 그 값으로 **접수 시간대**를 가른다(`scheduled_strategy_engine.py:2044`
 * `_kr_offhours_note` → `app/core/venues.py` 시간표):
 *     krx 09:00~15:30 · nxt 08:00~20:00 · auto(SOR) 08:00~20:00
 * 그런데 PC 는 이 필드를 **한 번도 읽지 않았다.** 등록 화면도 안 보내므로 고객의
 * 국내주식 예약 전략은 전부 `auto` 다 — 즉 **15:30 에 장이 닫힌 뒤에도 20:00 까지
 * 조건을 보고 주문을 낸다.** 상태바는 그 시간에 「장 마감」이라고 적는다.
 * 고객이 그 둘을 맞춰 볼 방법이 화면에 없었다.
 *
 * ★모르면 아무 말도 하지 않는다(§178)★
 *   · 필드 자체가 없는 응답(구버전 서버) → `null` 을 돌려 화면이 한 글자도 안 바뀐다.
 *     '아마 auto 겠지' 로 메우면 서버가 실제로 무엇을 쓰는지 모르면서 단정하게 된다.
 *   · 값이 `null`·빈 문자열이면 **`auto` 다** — 이것은 추측이 아니라 엔진과 같은
 *     규칙이다(`getattr(strategy, "venue", None) or "auto"`). 여기서 다르게 읽으면
 *     화면과 엔진이 갈린다.
 *   · 표에 없는 값이면 이름을 지어내지 않고 받은 글자를 그대로 적고 **시간표는 비운다.**
 *
 * ★국내주식에만 적는다★ 이 시간표는 KRX·NXT 의 것이다. 코인·미국주식·국내
 * 선물옵션에 옮겨 적으면 없는 장을 열어 주는 셈이다(`_kr_offhours_note` 도
 * 첫 줄이 `asset_class != 'stock'` → 아무것도 안 한다).
 */

import { venueHoursTodayView, type VenueHoursTodayInput } from './venueHoursToday'

export interface ScheduledVenueText {
  /** 거래소 표시명. 예 '자동 라우팅(SOR)' */
  label: string
  /** 그 거래소의 평일 주문 접수 시간대. 모르는 값이면 `null`. */
  hours: string | null
}

/** `app/core/venues.py` 의 `VENUES` 를 그대로 옮긴 표. 시간표를 여기서 계산하지 않는다. */
const VENUE: Record<string, ScheduledVenueText> = {
  krx: { label: '한국거래소(KRX)', hours: '09:00~15:30' },
  nxt: { label: '넥스트레이드(NXT)', hours: '08:00~20:00' },
  auto: { label: '자동 라우팅(SOR)', hours: '08:00~20:00' },
}

export function scheduledVenueText(
  assetClass: string | undefined,
  venue: string | null | undefined,
): ScheduledVenueText | null {
  if (assetClass !== 'stock') return null
  if (venue === undefined) return null            // 구버전 서버 — 모르면 안 적는다
  const key = (venue ?? '').trim() || 'auto'      // null·빈 값 = auto (엔진과 같은 규칙)
  return VENUE[key] ?? { label: key, hours: null }
}

/**
 * 카드에 그대로 넣는 한 줄. 시간표를 모르면 이름만 적는다.
 *
 * ★★시간표 뒤에 ⟪증시 휴장일 제외⟫ 를 함께 적는다 — 그 한 마디가 없으면 이 줄은
 * 휴장일에 ⟪거짓⟫ 이 된다★★ 국내 휴장일 달력(백엔드 `services/market_holidays`)의
 * 2026년 국내주식 휴장일은 **열일곱 날**이고 그 대부분이 평일이다(설날 2/16~18 ·
 * 추석 9/24~25 · 한글날 10/9(금) · 연말 폐장일 12/31 …). 그 날 엔진은
 * `_kr_stock_closed` 로 **주문을 한 건도 내지 않는데**(`scheduled_strategy_engine.py`
 * `:2851` · 호출부 넷 `:4558`·`:4670`·`:4700`·`:4732`), 이 줄만 「평일 08:00~20:00
 * 접수」라고 적어 고객은 **오늘 주문이 나갈 것으로 기다렸다.**
 * ★점검 줄이 그것을 가려 주지 못하는 회가 있다★ 🔍 줄은 `last_check_note` 가
 * 있어야 서므로(조각 `ᵈʳᵛ-ᶜʰᵏᵈᵉᵗ`) **등록 직후·아직 점검 전 전략에는 0픽셀**이고,
 * 그 회에 이 줄이 화면의 **유일한 시간 정보**다.
 *
 * ★어느 날이 휴장인지는 여기서 말하지 않는다(§178)★ 달력 진실원본은 백엔드
 * 하나다(`GET /api/venues` 의 `closed_reason`·`holidays_known` — 폰 「거래소」 화면이
 * 그것을 그린다 `alpha-mobile/app/venues.tsx:155`·`:178`). 화면이 사본을 두면 해가
 * 바뀔 때 한쪽만 낡는다(이 저장소가 NXT 회원 표에서 이미 겪은 자리다). 그래서 이
 * 꼬리말은 ⟪이 시간표가 매일 서지 않는다⟫ 만 말하고 날짜를 단정하지 않는다.
 *
 * ★「공휴일」 이라 적지 않는다★ 그 달력에는 공휴일이 아닌 휴장일도 있다
 * (12/31 연말 폐장일) — 「공휴일 제외」 로 좁히면 그 날을 빠뜨린 말이 된다.
 *
 * ★시간표를 모르는 회(표에 없는 venue)에는 안 붙인다★ 적을 시간표가 0글자인데
 * 「휴장일 제외」 만 서면 무엇이 제외되는지 모를 말이 된다.
 */
export const SCHEDULED_VENUE_HOURS_SCOPE_NOTE = '증시 휴장일 제외'

export function scheduledVenueLine(v: ScheduledVenueText): string {
  return v.hours
    ? `${v.label} · 평일 ${v.hours} 접수 · ${SCHEDULED_VENUE_HOURS_SCOPE_NOTE}`
    : v.label
}

/**
 * 등록 폼이 **고르게 해 줄** 값. 위 `VENUE` 표에서 그대로 뽑는다(표는 한 벌이다).
 *
 * ★왜 `nxt` 를 여기 안 넣나 — 넣으면 고객의 전략을 죽일 수 있다★
 * `nxt` 를 고르면 접수 창이 08:00~20:00 으로 **넓어지기만** 하는 것이 아니라,
 * 그 전략이 NXT 를 쓴다고 서버에 말하는 것이 된다. 그런데 NXT 는 회원 증권사
 * (`app/core/venues.py` 의 `NXT_MEMBER_BROKERS`)에서만 닿고, **비회원 증권사
 * 계좌에서 어떻게 되는지는 아직 아무도 재지 않았다**(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ).
 * 거절이 3연속 쌓이면 서킷브레이커가 전략을 **영구 정지**시킨다
 * (`_kr_offhours_note` docstring ㉡). 재기 전에는 고르게 하지 않는다.
 * `krx` 는 반대다 — 어느 증권사든 정규장은 닿으므로 좁히는 쪽은 안전하다.
 *
 * ★기본값은 `auto` — 지금 고객의 전략과 **같은 값**이다★ 폼이 여태 이 필드를
 * 안 보냈고 백엔드 기본값이 `auto` 라(`ScheduledStrategyCreate.venue`), 아무것도
 * 안 고른 고객의 전략은 오늘과 한 글자도 달라지지 않는다.
 */
export type ScheduledVenueChoice = 'auto' | 'krx'
export const SCHEDULED_VENUE_CHOICES: ScheduledVenueChoice[] = ['auto', 'krx']
export const SCHEDULED_VENUE_DEFAULT: ScheduledVenueChoice = 'auto'

/**
 * 셀렉트 한 줄에 적는 글. 「무엇이 달라지는가」를 시간으로 말한다 —
 * 이름만 적으면 고객은 KRX 와 SOR 중 무엇을 골라야 하는지 알 수 없다.
 */
export function scheduledVenueChoiceLabel(choice: ScheduledVenueFormChoice): string {
  const v = VENUE[choice]
  const suffix =
    choice === 'auto' ? ' · 기본'
    : choice === 'krx' ? ' · 정규장만'
    : ' · 장전·장후 포함'
  return `${v.label} 평일 ${v.hours}${suffix}`
}

/**
 * 등록 폼이 실제로 고르게 해 줄 값 — **네 폼이 모두 같은 세 칸을 세운다.**
 *
 * ★왜 생겼나 — PC 고객은 확장 시간대를 고를 길이 **0건**이었다★
 * 위 `SCHEDULED_VENUE_CHOICES` 가 `nxt` 를 뺀 것은 **AI 제안 경로**(`ai_propose`)의
 * 제약이다 — 그 라우트는 `PROPOSAL_VENUE_CHOICES = ("auto","krx")` 밖의 값을
 * **400 으로 거절한다**(`app/services/strategy_proposal_bot.py:95` · 이 회차가 직접
 * 읽었다). 예약 전략 등록 라우트는 다르다.
 *
 * ★«회원일 때만» 을 걷어냈다 — 재서 정했다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 종전에는 이 함수가 `verdict === 'member'` 일 때만 `nxt` 칸을 세웠다. 그래서
 * **회원 목록에 안 뜨는 증권사 계좌를 쓰는 고객과, `GET /api/venues` 가 한 번
 * 실패한 고객은 PC 에서 장전·장후(08:00~20:00) 예약매매를 아예 등록할 수 없었다.**
 * 폰은 같은 화면에서 칸을 세우고 말로만 경고한다(`alpha-mobile/app/scheduled-new.tsx`
 * · `alpha-mobile/src/lib/scheduledVenue.ts`). 어느 쪽이 옳은지를 이렇게 갈랐다 ::
 *   ⓐ 백엔드에 회원 게이트가 **없다** — `POST /api/scheduled-strategies/{id}/venue` 와
 *     등록 라우트의 pattern 이 `^(krx|nxt|auto)$` 다(`routes/scheduled_strategy.py:1656`).
 *     화면만 막고 있었다.
 *   ⓑ 회원 목록은 **정보용**이라고 백엔드가 스스로 적어 두었다("2026-05 기준 — 정보용" ·
 *     `app/core/venues.py:170`). 그 목록으로 칸을 **숨기면** 실제로 회원인 고객까지
 *     막으면서 「쓸 수 없다」고 단정하는 셈이다(§178 — 모르면 단정하지 않는다).
 *   ⓒ 목록을 못 받은 회(`unknown`)에 숨기면, 조회가 한 번 실패한 고객은 그 화면이
 *     닫힐 때까지 NXT 를 **영영** 못 고른다.
 *
 * ★막는 대신 말한다★ 위험은 그대로다 — 비회원 증권사 계좌에서 15:30 이후 거절이
 * **3연속** 쌓이면 서킷브레이커가 전략을 **영구 정지**시킨다(자동 재개 없음 ·
 * `_kr_offhours_note` docstring ㉡). 그래서 네 폼은 칸 아래에 `nxtVenueNote` 한 벌의
 * 경고를 이미 세우고, 이미 돌고 있는 전략을 위험한 쪽으로 **바꿀 때**는 화면이
 * 누르기 전에 묻는다(`ScheduledStrategyPanel` `onPickVenue` — 폰과 같은 꼴).
 */
export type ScheduledVenueFormChoice = ScheduledVenueChoice | 'nxt'

/**
 * 지금 값과 무관하게 **언제나** 고르게 하는 세 칸. 폰 등록 폼과 같다.
 * 갈리면 「만들 때는 고를 수 있는데 만든 뒤엔 못 바꾼다」가 된다.
 */
export const SCHEDULED_VENUE_FORM_CHOICES: ScheduledVenueFormChoice[] = ['auto', 'krx', 'nxt']

export function scheduledVenueFormChoices(): ScheduledVenueFormChoice[] {
  return [...SCHEDULED_VENUE_FORM_CHOICES]
}

/**
 * 지금 고른 값이 **지금 고를 수 있는 값인가**. 아니면 기본값(`auto`)으로 돌린다.
 *
 * ★왜 필요한가★ 고객이 회원 계좌에서 `nxt` 를 고르고 나서 **계좌를 바꾸면**
 * 그 칸은 사라지는데 state 는 `nxt` 로 남는다 — 그대로 보내면 화면에 없는 값이
 * 등록된다. 이 한 줄이 화면과 보내는 값을 항상 같게 한다(순수함수라 효과가 필요 없다).
 */
export function scheduledVenueFormValue(
  picked: string | null | undefined,
  choices: ReadonlyArray<ScheduledVenueFormChoice>,
): ScheduledVenueFormChoice {
  const key = (picked ?? '').trim()
  return choices.includes(key as ScheduledVenueFormChoice)
    ? (key as ScheduledVenueFormChoice)
    : SCHEDULED_VENUE_DEFAULT
}

/**
 * 이미 등록된 전략의 거래소를 **바꿀 수 있는가**, 바꾼다면 어떤 값을 고르게 할 것인가.
 *
 * ★왜 생겼나 — 등록 뒤에는 바꿀 길이 0건이었다★ 백엔드 라우터에 `venue` 수정 경로가
 * 없어서(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²), 15:30 뒤에 주문이 나가는 것을 막고 싶은 고객은
 * **살아 있는 전략을 취소하고 처음부터 다시 등록**하는 수밖에 없었다. 화면은 그
 * 사실조차 말하지 않았다.
 *
 * ★고객이 이미 고른 값을 화면에서 지우지 않는다★ 등록 폼(PC)은 `auto`·`krx` 둘만
 * 고르게 하지만(`SCHEDULED_VENUE_CHOICES`), 폰 등록 폼은 `nxt` 까지 고르게 한다
 * (`alpha-mobile/app/scheduled-new.tsx`). 폰에서 `nxt` 로 만든 전략을 PC 에서 열었을 때
 * 그 값을 목록에서 빼 버리면 셀렉트가 **다른 값을 가리키게** 되고, 고객이 손도 안 댄
 * 전략의 접수 시간대가 조용히 바뀐 것처럼 보인다. 그래서 지금 값은 언제나 넣는다.
 *
 * ★모르는 값이면 아무것도 고르게 하지 않는다(§178)★ 표에 없는 값이면 `null` —
 * 셀렉트를 그리지 않는다. 서버 pattern 이 어차피 거절하고, 지금 값을 표현할 방법도
 * 없으므로 「바꿀 수 있다」고 말하면 거짓이 된다. 위 「거래소」 줄이 받은 글자를
 * 그대로 적는 것은 그대로 둔다.
 *
 * ★`nxt` 는 «등록 폼과 같은 잣대» 로 고르게 한다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 종전에는 지금 값이 `nxt` 가 아닌 한 `nxt` 칸이 **한 번도** 안 섰다. 그 뒤 「회원
 * 증권사 계좌일 때만」으로 한 번 넓혔고, 이제는 등록 폼이 **언제나** 세우는 세 칸을
 * 그대로 받는다(`scheduledVenueFormChoices` — 왜 «회원일 때만» 을 걷어냈는지 그
 * docstring ⓐⓑⓒ 에 적혀 있다). 두 자리가 갈리면 「만들 때는 고를 수 있는데 만든
 * 뒤엔 못 바꾼다」가 된다 — 이 함수가 `krx`·`auto` 에 대해 없앤 바로 그 일이다.
 *
 * ★위험한 쪽은 «누르기 전에» 묻는다★ 칸을 연다고 조용히 바꾸지는 않는다.
 * `ScheduledStrategyPanel` 의 `onPickVenue` 가 바꾸려는 값으로 `scheduledRowNxtNote`
 * 한 벌에 먼저 물어, `tone === 'warn'` 일 때만 확인을 받는다(폰 `(tabs)/scheduled.tsx`
 * 와 같은 꼴). 좁히는 쪽(`krx`)·회원 계좌·모의 계좌·목록을 못 받은 회에는 안 묻는다.
 */
export type ScheduledVenueId = 'auto' | 'krx' | 'nxt'
const EDITABLE: ScheduledVenueId[] = ['auto', 'krx', 'nxt']

export function scheduledVenueEditChoices(
  assetClass: string | undefined,
  venue: string | null | undefined,
): ScheduledVenueId[] | null {
  if (assetClass !== 'stock') return null          // 엔진이 이 값을 안 본다 — 백엔드도 400 으로 막는다
  if (venue === undefined) return null             // 구버전 서버 — 지금 값을 모르면 못 바꾼다
  const key = (venue ?? '').trim() || 'auto'       // null·빈 값 = auto (엔진과 같은 규칙)
  if (!EDITABLE.includes(key as ScheduledVenueId)) return null
  const cur = key as ScheduledVenueId
  // 등록 폼이 주는 것과 **같은 한 벌** + 지금 값(표에 있는 값이면 언제나 남긴다).
  // 순서는 표 그대로.
  const offered = scheduledVenueFormChoices() as string[]
  return EDITABLE.filter((v) => v === cur || offered.includes(v))
}

/** 바꾸기 셀렉트 한 줄. 이름만으로는 무엇이 달라지는지 알 수 없어 **시간**을 함께 적는다. */
export function scheduledVenueEditLabel(id: ScheduledVenueId): string {
  const v = VENUE[id]
  return `${v.label} · 평일 ${v.hours}`
}

/**
 * ★그 날만 ⟪시간표가 다른⟫ 날, 위 `scheduledVenueLine` 의 숫자는 거짓이다★
 *
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ — PC 몫 · 폰 몫은 `7dee4a831` 로 닫혔다)
 *
 * 위 줄의 숫자는 이 파일의 `VENUE` 표 — 즉 **평소 표**다(`app/core/venues.py` 의
 * `open_time`/`close_time` 을 옮긴 것). 그런데 엔진이 실제로 보는 것은 **그 날 표**
 * (`Venue.hours_on`)라, 특례일에는 둘이 갈린다 ::
 *   · 수능일(2026-11-19) KRX 10:00~16:30 · NXT·SOR 10:00~20:00
 *     (NXT 는 프리마켓을 아예 안 열어 08:00~10:00 두 시간이 없다)
 * 그 날 이 줄만 읽은 고객은 ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ KRX
 * 전략이라면 15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
 * 조각 `ᵈʳᵛ-ᵛⁿᵘʰˡᵈʸ` 가 붙인 꼬리말 ⟪· 증시 휴장일 제외⟫ 는 ⟪매일 서지 않는다⟫
 * 만 말한다 — ⟪그 날 숫자가 다르다⟫ 는 PC 에서 아직 0글자였다.
 *
 * ★날짜·시간표를 PC 가 세지 않는다(§178)★ 서버가 `GET /api/venues` 의 각 줄에
 * `hours_today` 를 내려주고(평소와 같은 날은 `null`), 그 판정·문장은 **한 벌**
 * (`lib/venueHoursToday.venueHoursTodayView`)이 쥔다 — 폰 「🏛 거래소 정보」 카드와
 * 폰 「예약 매매」 카드가 쓰는 그 함수·그 문장 그대로다(시험이 두 소스를 맞댄다).
 *
 * ★조회는 이미 치던 그 한 번이다 — 새 라우트 0개★ `GET /api/venues` 는
 * `nxt_member_brokers` 와 `venues[]` 를 같이 주는데 PC 는 종전에 `venues[]` 를
 * **버렸다**(`api/backend.ts` `fetchNxtMemberBrokers`). 그 한 번에서 함께 꺼낸다.
 *
 *
 * ★평일인데 ⟪하루 내내⟫ 열리지 않는 날은 시간표가 아니라 ⟪0건⟫ 이다★
 * 위 `hours_today` 는 수능일처럼 **창이 옮겨진** 날만 채워진다. 그런데 설·추석·
 * 한글날·연말 폐장일에는 창이 옮겨지는 것이 아니라 **하루가 없다** — 엔진은 그 날
 * 주문을 한 건도 내지 않는다(`scheduled_strategy_engine._kr_stock_closed`). 그런데
 * 이 줄은 그 날에도 「평일 08:00~20:00 접수 · 증시 휴장일 제외」 였다 — ⟪오늘이
 * 그 휴장일인지⟫ 는 한 글자도 없어서, 고객은 「감시중」 전략이 왜 종일 가만히
 * 있는지 알 길이 없었다. 서버 `day_closed_reason` 이 그 날 사유를 주면 같은 한 벌이
 * `dayClosedNote` 로 그 한 줄을 쥔다 — ★주말은 담지 않는다★(이 줄이 이미 「**평일**」
 * 이라 적는다 · 토·일에 또 한 줄을 세우면 아무것도 새로 말하지 않는다).
 * ★모르면 한 글자도 안 적는다★
 *   · 거래소 줄 자체가 안 서는 회(국내주식 아님·구버전 서버) → `null`
 *   · 시간표를 모르는 venue(표에 없는 값 · `hours === null`) → `null` —
 *     적을 평소 표가 0글자인데 「오늘은 …」 만 서면 무엇과 다른지 모를 말이 된다
 *   · `GET /api/venues` 를 아직 못 받았다(`venues` 가 `null`) → `null`
 *   · 그 venue 줄이 응답에 없다 → `null` (이름을 지어내지 않는다)
 */
export interface ScheduledVenueHoursRow extends VenueHoursTodayInput {
  id?: string | null
}

export function scheduledVenueTodayNote(
  assetClass: string | undefined,
  venue: string | null | undefined,
  venues: ReadonlyArray<ScheduledVenueHoursRow> | null | undefined,
): string | null {
  const v = scheduledVenueText(assetClass, venue)
  if (!v || !v.hours) return null                 // 줄이 안 서거나 시간표를 모르는 회
  if (!venues) return null                        // 아직 못 받았다 — 모르면 안 적는다
  const key = (venue ?? '').trim() || 'auto'      // 엔진과 같은 규칙
  const row = venues.find((r) => (r?.id ?? '') === key)
  if (!row) return null
  const view = venueHoursTodayView(row)
  return view.dayClosedNote ?? view.note
}

/**
 * ★분할매수 ⟪횟수 × 간격⟫ 이 ⟪그 날 접수 창⟫ 보다 길면 등록 전에 말한다★
 *
 * (2026-10-15 · BACKLOG `ᵈʳᵛ-ˢᵖˡᵇᵘʸˢᵉˢˢ` — PC 몫 · 폰은 그 항목 ㊁)
 *
 * ★왜 필요한가 — 랜딩은 ⟪가입 전부터⟫ 적는데 앱은 0곳이었다★
 * 랜딩(`_homepage_cafe24/finqai.php:8210`~`:8229` · `mark('분할 매수 시간')`)은
 * ⟪(횟수−1) × 간격⟫ 이 정규장 길이를 넘으면 「하루 장에 다 나가지 못합니다」 를
 * 적고 좁힐 간격까지 내준다. 그런데 ★정작 전략을 거는 앱에는 그 셈이 0곳★ 이었다
 * (`git grep session_seconds -- alpha-desktop alpha-mobile` ⇒ 0건 · 2026-10-15).
 * 서버 `Field` 상한은 `split_buy_interval_sec ≤ 3600` · 횟수 ≤ 20 이라
 * ★19시간짜리 설정이 422 없이 그대로 등록된다★(`routes/scheduled_strategy.py:145`).
 *
 * ★★무슨 일이 일어나는가 — 근거는 전부 엔진 소스다(§178 · 추측 0건)★★
 *  ⑴ 조각은 ⟪간격만큼 뒤⟫ 로 예약된다 — `split_next_at = now + split_buy_interval_sec`
 *    (`scheduled_strategy_engine.py:3738`) ⇒ 마지막 조각은 첫 조각에서
 *    ★(횟수−1) × 간격★ 뒤다. 랜딩이 쓰는 그 식과 ⟪한 글자씩 같다⟫(`finqai.php:8216`).
 *  ⑵ 접수 창 밖이면 ⟪다음 거래일로 넘어간다⟫ — `entering` 갈래가
 *    `_kr_offhours_note`·`_kr_stock_closed` 에 걸려 「남은 분할매수 조각은 …
 *    부터 이어집니다」 를 적고 `return` 한다(`:4670`·`:4685`).
 *  ⑶ ★★그 동안 익절·손절이 ⟪평가조차 안 된다⟫★★ 청산은 `status == "entered"`
 *    갈래에서만 돈다(`:4727`). `entering` 갈래는 조각을 보내거나 못 보내거나
 *    ★언제나 `return`★ 이라(`:4694`~`:4696`) — 분할이 며칠에 걸치면 그 며칠 동안
 *    고객은 ⟪일부만 든 포지션⟫ 을 손절선 없이 들고 있다.
 *
 * ★접수 창을 PC 가 세지 않는다(§178)★ venue 마다 다르고(krx 09:00~15:30 ·
 * nxt·auto 08:00~20:00) 수능일 같은 날은 또 다르다. 그래서 ★서버가 이미 주는
 * 그 날 표★(`GET /api/venues` 의 `hours_today` · 형제 `scheduledVenueTodayNote`
 * 가 쓰는 그 한 벌)를 그대로 쓴다 — ★새 라우트 0개 · 새 조회 0회 · 손으로 적은
 * 시각 0글자★ 다. 시간표가 바뀌는 날 서버만 고치면 이 줄도 따라간다.
 *
 * ★모르면 한 글자도 안 적는다★
 *   · 국내주식이 아니다 → `null`(이 창은 KRX·NXT 의 것이다 · `scheduledVenueText`
 *     가 그 문을 이미 쥔다). ⟪미국주식⟫ 은 접수 창을 앱이 받는 자리가 0곳이라
 *     ★여기서 말하지 않는다★ — 지어내면 없는 장을 여는 셈이다.
 *   · `GET /api/venues` 를 아직 못 받았다 · 그 venue 줄이 없다 → `null`
 *   · 그 날 창을 못 세는 회(`HH:MM` 이 아니다 · 폐장 ≤ 개장) → `null`
 *   · 그 날이 통째로 휴장이다 → `null` — 형제 `scheduledVenueTodayNote` 가
 *     ⟪오늘은 한 건도 접수되지 않는다⟫ 를 이미 적는다(같은 말 두 번 하지 않는다).
 *   · 횟수 ≤ 1 · 간격 ≤ 0 → `null`(한 창 안에 다 나간다 — 셀 것이 없다)
 */
export function scheduledSplitBuySessionNote(
  assetClass: string | undefined,
  venue: string | null | undefined,
  venues: ReadonlyArray<ScheduledVenueHoursRow> | null | undefined,
  /** ★등록에 실리는 수★ `formSentSplitCount(bcnt)` 와 같은 한 벌이어야 한다. */
  splitBuyCount: number | null | undefined,
  /** ★등록에 실리는 초★ `splitIntervalSentSec(bsec)` 와 같은 한 벌이어야 한다. */
  splitBuyIntervalSec: number | null | undefined,
): string | null {
  const v = scheduledVenueText(assetClass, venue)
  if (!v || !v.hours) return null                 // 국내주식 아님 · 시간표 모르는 venue
  if (!venues) return null                        // 아직 못 받았다 — 모르면 안 적는다
  const count = Math.floor(Number(splitBuyCount) || 0)
  const gap = Math.floor(Number(splitBuyIntervalSec) || 0)
  if (count <= 1 || gap <= 0) return null         // 한 창 안에 다 나간다

  const key = (venue ?? '').trim() || 'auto'      // 엔진과 같은 규칙
  const row = venues.find((r) => (r?.id ?? '') === key)
  if (!row) return null
  const view = venueHoursTodayView(row)
  // 그 날이 통째로 휴장이면 ⟪창 길이⟫ 가 아니라 ⟪0건⟫ 이다 — 형제가 말한다.
  if (view.dayClosedNote) return null
  const open = _hhmmMin(view.openValue)
  const close = _hhmmMin(view.closeValue)
  if (open === null || close === null || close <= open) return null

  const sessionSec = (close - open) * 60
  const totalSec = (count - 1) * gap
  if (totalSec <= sessionSec) return null

  // ★고치는 법은 ⟪실제로 들어맞는 수⟫ 만 적는다★ 내림이라 그 수는 반드시 창 안이다.
  const okGap = Math.floor(sessionSec / (count - 1))
  const okCount = Math.floor(sessionSec / gap) + 1
  const how = okGap >= 1
    ? `간격을 **${okGap}초** 이하로 줄이거나 횟수를 **${okCount}회** 이하로 줄이세요`
    : `횟수를 **${okCount}회** 이하로 줄이세요`
  return (
    `분할매수 ${count}회를 ${gap}초 간격으로 걸면 마지막 조각까지 **${_durText(totalSec)}** 이 걸리는데, ` +
    `${v.label} 접수 창은 오늘 ${view.openValue}~${view.closeValue}(**${_durText(sessionSec)}**)입니다 — ` +
    `**남은 조각은 다음 거래일로 넘어갑니다.** 그 동안 전략은 「진입중」 에 머물러 ` +
    `**익절·손절이 평가되지 않습니다.** ${how}.`
  )
}

/** `HH:MM` → 자정부터의 분. 꼴이 아니면 `null`(지어내지 않는다). */
function _hhmmMin(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((v ?? '').trim())
  if (!m) return null
  const h = Number(m[1])
  const mi = Number(m[2])
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null
  return h * 60 + mi
}

/** 초 → 「6시간 30분」. ★남는 초를 버리지 않는다★ 30초 간격이 0분으로 눕지 않게. */
function _durText(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const out = [h ? `${h}시간` : '', m ? `${m}분` : '', r ? `${r}초` : ''].filter(Boolean)
  return out.length > 0 ? out.join(' ') : '0초'
}
