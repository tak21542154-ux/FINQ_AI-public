/**
 * 예약 전략이 **어느 거래소로 몇 시까지 주문을 내는지** 한 줄로 적는다.
 *
 * ★왜 폰에 생겼나 — PC 에는 있고 폰에는 0건이었다★
 * 백엔드는 예약 전략마다 `venue`(`krx` | `nxt` | `auto`)를 저장하고 목록 응답에
 * 그대로 실어 보낸다(`routes/scheduled_strategy.py:212`). 엔진은 그 값으로
 * **접수 시간대**를 가른다(`scheduled_strategy_engine.py:2044` `_kr_offhours_note`
 * → `app/core/venues.py` 시간표):
 *     krx 09:00~15:30 · nxt 08:00~20:00 · auto(SOR) 08:00~20:00
 * PC 카드는 이 줄을 그린다(`ScheduledStrategyPanel.tsx:1043`). 폰 목록에는
 * **0건**이라, 넥스트레이드 비회원 증권사가 아닌 고객 — 즉 경고 한 줄
 * (`scheduledRowNxtNote`)이 안 붙는 대부분의 고객 — 은 자기 전략이 몇 시까지
 * 주문을 내는 설정인지 폰에서 알 방법이 없었다. 상태바가 15:30 부터
 * 「장 마감」이라 적는 동안 `auto` 전략은 20:00 까지 주문을 낸다.
 *
 * ★PC 의 `alpha-desktop/src/lib/scheduledVenue.ts` 가 원본이다★ 표(`VENUE`)와
 * 판정 규칙을 **글자 그대로** 옮겼다. 여기서 다르게 읽으면 같은 전략을 두 화면이
 * 다르게 적는다. 이 파일이 옮겨 온 것은 **목록이 읽는 절반**과, 아래의 **이미 등록된
 * 전략을 바꾸는 절반**(`scheduledVenueEditChoices`)이다. **등록 폼이 쓰는 절반**
 * (`scheduledVenueFormChoices` · 이 파일 맨 아래)은 2026-09-25 에 합쳤다 — 그전에는
 * 폰의 두 등록 화면이 표를 따로 적었고 그래서 갈렸다(그 함수 머리말에 적어 뒀다).
 *
 * ★모르면 아무 말도 하지 않는다(§178)★
 *   · 필드 자체가 없는 응답(구버전 서버) → `null` 을 돌려 화면이 한 글자도 안 바뀐다.
 *     '아마 auto 겠지' 로 메우면 서버가 실제로 무엇을 쓰는지 모르면서 단정하게 된다.
 *   · 값이 `null`·빈 문자열이면 **`auto` 다** — 이것은 추측이 아니라 엔진과 같은
 *     규칙이다(`getattr(strategy, "venue", None) or "auto"`).
 *   · 표에 없는 값이면 이름을 지어내지 않고 받은 글자를 그대로 적고 **시간표는 비운다.**
 *
 * ★국내주식에만 적는다★ 이 시간표는 KRX·NXT 의 것이다. 코인·미국주식·국내
 * 선물옵션에 옮겨 적으면 없는 장을 열어 주는 셈이다(`_kr_offhours_note` 도
 * 첫 줄이 `asset_class != 'stock'` → 아무것도 안 한다).
 */

import { venueHoursTodayView, type VenueHoursTodayInput } from './venuesState';

export interface ScheduledVenueText {
  /** 거래소 표시명. 예 '자동 라우팅(SOR)' */
  label: string;
  /** 그 거래소의 평일 주문 접수 시간대. 모르는 값이면 `null`. */
  hours: string | null;
}

/** `app/core/venues.py` 의 `VENUES` 를 그대로 옮긴 표. 시간표를 여기서 계산하지 않는다. */
const VENUE: Record<string, ScheduledVenueText> = {
  krx: { label: '한국거래소(KRX)', hours: '09:00~15:30' },
  nxt: { label: '넥스트레이드(NXT)', hours: '08:00~20:00' },
  auto: { label: '자동 라우팅(SOR)', hours: '08:00~20:00' },
};

export function scheduledVenueText(
  assetClass: string | undefined,
  venue: string | null | undefined,
): ScheduledVenueText | null {
  if (assetClass !== 'stock') return null;
  if (venue === undefined) return null;            // 구버전 서버 — 모르면 안 적는다
  const key = (venue ?? '').trim() || 'auto';      // null·빈 값 = auto (엔진과 같은 규칙)
  return VENUE[key] ?? { label: key, hours: null };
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
export const SCHEDULED_VENUE_HOURS_SCOPE_NOTE = '증시 휴장일 제외';

export function scheduledVenueLine(v: ScheduledVenueText): string {
  return v.hours
    ? `${v.label} · 평일 ${v.hours} 접수 · ${SCHEDULED_VENUE_HOURS_SCOPE_NOTE}`
    : v.label;
}

/**
 * 이미 등록된 전략의 거래소를 **바꿀 수 있는가**, 바꾼다면 어떤 값을 고르게 할 것인가.
 *
 * ★왜 폰에 생겼나 — 폰은 읽기만 됐다★ 백엔드는
 * `POST /api/strategies/scheduled/{id}/venue` 를 이미 열어 두었고 PC 는 진행중·
 * 일시정지 카드의 「거래소」 줄에서 바꾸게 한다(`ScheduledStrategyPanel.tsx` `VenueRow`).
 * 폰 목록은 같은 줄을 그리기만 했다(`app/(tabs)/scheduled.tsx`) — 폰만 쓰는 고객은
 * 15:30 뒤에 주문이 나가는 것을 막으려면 **살아 있는 전략을 취소하고 처음부터 다시
 * 등록**하는 수밖에 없었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ²ᵃ).
 *
 * ★PC 의 `scheduledVenueEditChoices` 를 글자 그대로 옮긴 것이다★ 두 앱이 고를 수
 * 있는 값이 갈리면 같은 전략이 PC 에서와 폰에서 다르게 바뀐다.
 *
 * ★고객이 이미 고른 값을 화면에서 지우지 않는다★ 폰 등록 폼(`scheduled-new.tsx`)은
 * `nxt` 까지 고르게 한다. 그 값을 목록에서 빼 버리면 고르개가 **다른 값을 가리키게**
 * 되고, 고객이 손도 안 댄 전략의 접수 시간대가 조용히 바뀐 것처럼 보인다.
 * 그래서 지금 값은 언제나 넣는다.
 *
 * ★`nxt` 도 «새로» 고르게 한다 — 폰 등록 폼과 같은 잣대다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
 * 종전에는 지금 값이 `nxt` 가 아닌 한 그 칸이 **한 번도** 안 섰다. 그런데 폰 등록 폼
 * (`app/scheduled-new.tsx:1103`)은 `NXT` 칸을 **언제나** 세우고 비회원·모름일 때
 * `nxtVenueNote` 로 **경고만** 한다. 즉 폰은 「만들 때는 아무나 고를 수 있는데 만든
 * 뒤엔 아무도 못 바꾼다」였다 — 15:30~20:00 을 쓰려면 살아 있는 전략을 취소하고
 * 처음부터 다시 등록하는 수밖에 없었다(이 함수가 `krx`·`auto` 에 대해 없앤 바로 그 일이다).
 *
 * ★왜 «회원일 때만» 이 아니라 «언제나» 인가 — 재서 정했다★
 *   · 백엔드에 회원 게이트가 **없다**(`scheduled_strategy.py:1656` pattern `^(krx|nxt|auto)$`).
 *   · 회원 목록은 이 앱이 스스로 «정보용» 이라고 적는다 — 「회원인데 빠져 있을 수
 *     있습니다」(`nxtVenueNote`). 그 목록으로 칸을 **숨기면** 실제로 회원인 고객까지
 *     못 쓰게 막으면서 「쓸 수 없다」고 단정하는 셈이다(§178 — 모르면 단정하지 않는다).
 *   · 목록을 못 받은 회(`unknown`)에도 숨기면, 조회 한 번 실패한 고객은 그 화면이
 *     닫힐 때까지 NXT 를 영영 못 고른다.
 *   그래서 폰은 **칸을 두고 말로 경고한다.** 경고는 등록 폼과 **같은 한 벌**
 *   (`nxtVenueNote` → `scheduledRowNxtNote`)이고, 위험한 쪽으로 바꿀 때는 화면이
 *   누르기 **전에** 묻는다(`app/(tabs)/scheduled.tsx` `onPickVenue`).
 *   ★PC 는 아직 «회원일 때만» 이다★ PC 는 등록 폼부터 칸을 숨기는 잣대라
 *   (`scheduledVenueFormChoices`) 각 앱 안에서는 폼과 바꾸기 칸이 같다. 두 앱의
 *   잣대를 하나로 모으는 것은 남은 조각이다(BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹).
 *
 * ★모르는 값이면 아무것도 고르게 하지 않는다(§178)★ 표에 없는 값이면 `null` —
 * 고르개를 그리지 않는다. 서버 pattern 이 어차피 거절하고, 지금 값을 표현할 방법도
 * 없으므로 「바꿀 수 있다」고 말하면 거짓이 된다. 위 「거래소」 줄이 받은 글자를
 * 그대로 적는 것은 그대로 둔다.
 */
export type ScheduledVenueId = 'auto' | 'krx' | 'nxt';
const EDITABLE: ScheduledVenueId[] = ['auto', 'krx', 'nxt'];
/**
 * 지금 값과 무관하게 **언제나** 고르게 하는 값 — 폰 등록 폼(`scheduled-new.tsx`)이
 * 세우는 세 칸과 같다. 갈리면 「만들 때는 고를 수 있는데 만든 뒤엔 못 바꾼다」가 된다.
 */
const ALWAYS_OFFERED: ScheduledVenueId[] = ['auto', 'krx', 'nxt'];

export function scheduledVenueEditChoices(
  assetClass: string | undefined,
  venue: string | null | undefined,
): ScheduledVenueId[] | null {
  if (assetClass !== 'stock') return null;         // 엔진이 이 값을 안 본다 — 백엔드도 400 으로 막는다
  if (venue === undefined) return null;            // 구버전 서버 — 지금 값을 모르면 못 바꾼다
  const key = (venue ?? '').trim() || 'auto';      // null·빈 값 = auto (엔진과 같은 규칙)
  if (!EDITABLE.includes(key as ScheduledVenueId)) return null;
  const cur = key as ScheduledVenueId;
  return EDITABLE.filter((v) => v === cur || ALWAYS_OFFERED.includes(v));
}

/** 지금 값 — 고르개가 어느 칸을 켤지. 엔진과 같은 규칙으로 읽는다. */
export function scheduledVenueCurrent(venue: string | null | undefined): ScheduledVenueId {
  return (((venue ?? '').trim() || 'auto') as ScheduledVenueId);
}

/** 바꾸기 칸 한 줄. 이름만으로는 무엇이 달라지는지 알 수 없어 **시간**을 함께 적는다. */
export function scheduledVenueEditLabel(id: ScheduledVenueId): string {
  const v = VENUE[id];
  return `${v.label} · 평일 ${v.hours}`;
}

/**
 * 등록 폼이 세우는 세 칸 — 버튼 글자와 그 **아래 작은 줄**.
 *
 * ★왜 생겼나 — 두 등록 폼이 표를 따로 적었고, 하나가 «몇 시까지» 를 안 적었다
 * (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ · 소스로 셌다 · 추측 0건)★
 * 폰에서 `venue` 를 고르게 하는 자리는 둘이다 ::
 *   · 「예약 매매 등록」 폼 `app/scheduled-new.tsx`
 *   · 「AI 포착 간편등록」 창 `app/ai-picks.tsx`(2026-09-25 에 생겼다)
 * 둘 다 `{id,label,hint}` 세 줄을 **화면 안에 손으로** 적고 있었고, 그래서 갈렸다 ::
 *   · `ai-picks` 의 `auto` 는 `08:00~20:00` 이라고 적는다.
 *   · `scheduled-new` 의 `auto` 는 **`가격/유동성 우위 자동`** 이라 적어 **시간이 없다.**
 * 그 칸은 **기본값**이고, 엔진은 그 값으로 접수 시간대를 08:00~20:00 으로 연다
 * (`_kr_offhours_note` → `app/core/venues.py`). 옆 두 칸이 `09:00~15:30`·
 * `08:00~20:00 확장` 이라 시간을 적는 동안 기본 칸만 안 적었으니, 고객은 그 칸을
 * 「정규장만 도는 무난한 기본값」으로 읽고 그대로 등록했다 — 실제로는 15:30 장이
 * 닫힌 뒤에도 20:00 까지 주문을 내는 설정이다. 상태바는 그 시간에 「장 마감」이라
 * 적는다(§178 — 화면이 같은 사실을 서로 다르게 말했다).
 *
 * ★시간표를 여기서 짓지 않는다★ 위 `VENUE` 표(=`app/core/venues.py` 를 옮긴 것)에서
 * 그대로 뜬다. 백엔드 시간표가 바뀌면 두 폼이 **같이** 움직인다.
 * ★버튼 이름은 종전 폰 글자 그대로다★ `nxtVenueNote` 의 경고문이 이미 그 이름으로
 * 가리킨다(「그 구간에 주문을 내지 않으려면 「KRX」 를 고르세요」) — 여기서 바꾸면
 * 경고가 화면에 없는 칸을 가리키게 된다.
 * ★꼬리말은 PC 와 같은 말이다★ `alpha-desktop/src/lib/scheduledVenue.ts` 의
 * `scheduledVenueChoiceLabel` 이 쓰는 `기본`·`정규장만`·`장전·장후 포함` 그대로다.
 */
export interface ScheduledVenueFormChoice {
  id: ScheduledVenueId;
  /** 버튼에 적는 짧은 이름 */
  label: string;
  /** 버튼 아래 작은 줄. **접수 시간대를 반드시 적는다.** */
  hint: string;
}

const FORM_LABEL: Record<ScheduledVenueId, string> = {
  auto: '자동 (SOR)',
  krx: 'KRX',
  nxt: 'NXT',
};

/** 「그래서 무엇이 달라지나」 — PC `scheduledVenueChoiceLabel` 과 같은 말이다. */
const FORM_SUFFIX: Record<ScheduledVenueId, string> = {
  auto: '기본',
  krx: '정규장만',
  nxt: '장전·장후 포함',
};

/**
 * 등록 폼 세 칸. 폰의 두 등록 경로가 **이 한 벌만** 그린다.
 * 바꾸기 칸(`scheduledVenueEditChoices`)과 같은 세 값이다 — 갈리면
 * 「만들 때는 고를 수 있는데 만든 뒤엔 못 바꾼다」가 된다.
 */
export function scheduledVenueFormChoices(): ScheduledVenueFormChoice[] {
  return ALWAYS_OFFERED.map((id) => ({
    id,
    label: FORM_LABEL[id],
    hint: `${VENUE[id].hours} · ${FORM_SUFFIX[id]}`,
  }));
}

/**
 * ★그 날만 ⟪시간표가 다른⟫ 날, 카드가 적은 「평일 08:00~20:00 접수」는 거짓이다★
 *
 * 위 `scheduledVenueLine` 의 숫자는 이 파일의 `VENUE` 표 — 즉 **평소 표**다
 * (`app/core/venues.py` 의 `open_time`/`close_time` 을 옮긴 것). 그런데 엔진이
 * 실제로 보는 것은 **그 날 표**(`Venue.hours_on`)라, 특례일에는 둘이 갈린다 ::
 *   · 수능일(2026-11-19) KRX 10:00~16:30 · NXT·SOR 10:00~20:00
 *     (NXT 는 프리마켓을 아예 안 열어 08:00~10:00 두 시간이 없다)
 * 그 날 카드만 읽은 고객은 ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고 ⑵ KRX
 * 전략이라면 15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을 안 쓴다.
 * 조각 `ᵈʳᵛ-ᵛⁿᵘʰˡᵈʸ` 가 붙인 꼬리말 ⟪· 증시 휴장일 제외⟫ 는 ⟪매일 서지 않는다⟫
 * 만 말한다 — ⟪그 날 숫자가 다르다⟫ 는 아직 0글자였다.
 *
 * ★날짜·시간표를 폰이 세지 않는다(§178)★ 서버가 `GET /api/venues` 의 각 줄에
 * `hours_today` 를 내려주고(평소와 같은 날은 `null`), 그 판정은 폰에 이미 있는
 * **한 벌**(`lib/venuesState.venueHoursTodayView`)이 한다 — 폰 「🏛 거래소 정보」
 * 카드가 쓰는 그 함수·그 문장 그대로다. 말을 새로 짓지 않는다(갈리면 같은 날을
 * 두 화면이 다르게 적는다).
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
  id?: string | null;
}

export function scheduledVenueTodayNote(
  assetClass: string | undefined,
  venue: string | null | undefined,
  venues: ReadonlyArray<ScheduledVenueHoursRow> | null | undefined,
): string | null {
  const v = scheduledVenueText(assetClass, venue);
  if (!v || !v.hours) return null;                 // 줄이 안 서거나 시간표를 모르는 회
  if (!venues) return null;                        // 아직 못 받았다 — 모르면 안 적는다
  const key = (venue ?? '').trim() || 'auto';      // 엔진과 같은 규칙
  const row = venues.find((r) => (r?.id ?? '') === key);
  if (!row) return null;
  const view = venueHoursTodayView(row);
  return view.dayClosedNote ?? view.note;
}

/**
 * ★분할매수 ⟪횟수 × 간격⟫ 이 ⟪그 날 접수 창⟫ 보다 길면 등록 전에 말한다★
 *
 * (2026-10-16 · BACKLOG `ᵈʳᵛ-ˢᵖˡᵇᵘʸˢᵉˢˢ ㊁⒜` — PC 몫은 `6162debd3` 가 닫았고
 *  이 파일이 그 ⟪폰 몫⟫ 이다. 그 조각이 「★집기 전에 세라★ 폰이 `GET /api/venues` 를
 *  ⟪이미 치는가⟫ 부터 보라 — 치고 있으면 사본 한 벌로 끝난다」 고 못박았고,
 *  세어 보니 ★치고 있다★ — `app/scheduled-new.tsx:739` `api.getVenues()` 가
 *  같은 응답의 `venues[]` 를 `venueRows` 로 이미 쥔다 ⇒ ★새 조회 0회★.)
 *
 * ★왜 필요한가 — 랜딩은 ⟪가입 전부터⟫ 적는데 폰 등록 폼은 0곳이었다★
 * 랜딩(`_homepage_cafe24/finqai.php:8210`~`:8229` · `mark('분할 매수 시간')`)은
 * ⟪(횟수−1) × 간격⟫ 이 정규장 길이를 넘으면 「하루 장에 다 나가지 못합니다」 를
 * 적고 좁힐 간격까지 내준다. 서버 `Field` 상한은 `split_buy_interval_sec ≤ 3600` ·
 * 횟수 ≤ 20 이라 ★19시간짜리 설정이 422 없이 그대로 등록된다★
 * (`routes/scheduled_strategy.py:145`).
 *
 * ★★무슨 일이 일어나는가 — 근거는 전부 엔진 소스다(§178 · 추측 0건)★★
 *  ⑴ 조각은 ⟪간격만큼 뒤⟫ 로 예약된다 — `split_next_at = now + split_buy_interval_sec`
 *    (`scheduled_strategy_engine.py:3738`) ⇒ 마지막 조각은 첫 조각에서
 *    ★(횟수−1) × 간격★ 뒤다.
 *  ⑵ 접수 창 밖이면 ⟪다음 거래일로 넘어간다⟫ — `entering` 갈래가
 *    `_kr_offhours_note`·`_kr_stock_closed` 에 걸려 「남은 분할매수 조각은 …
 *    부터 이어집니다」 를 적고 `return` 한다(`:4670`·`:4685`).
 *  ⑶ ★★그 동안 익절·손절이 ⟪평가조차 안 된다⟫★★ 청산은 `status == "entered"`
 *    갈래에서만 돈다(`:4727`). `entering` 갈래는 조각을 보내거나 못 보내거나
 *    ★언제나 `return`★ 이라(`:4694`~`:4696`) — 분할이 며칠에 걸치면 그 며칠 동안
 *    고객은 ⟪일부만 든 포지션⟫ 을 손절선 없이 들고 있다.
 *
 * ★접수 창을 폰이 세지 않는다(§178)★ venue 마다 다르고(krx 09:00~15:30 ·
 * nxt·auto 08:00~20:00) 수능일 같은 날은 또 다르다. 그래서 ★서버가 이미 주는
 * 그 날 표★(`GET /api/venues` 의 `hours_today` · 형제 `scheduledVenueTodayNote`
 * 가 쓰는 그 한 벌)를 그대로 쓴다 — ★새 라우트 0개 · 새 조회 0회 · 손으로 적은
 * 시각 0글자★ 다.
 *
 * ★PC 와 ⟪한 글자도⟫ 갈리지 않는다 — 다만 `**` 는 안 쓴다★ PC 는 그 상자가
 * `splitBoldParts` 로 굵게 그리지만 폰 등록 폼의 ⚠ 줄은 ★평문★ 이다
 * (`previewRecursiveNote` 머리주석이 「`splitBoldParts` 는 마켓플레이스 화면
 * 전용이다 — 평문으로 적는다」 고 적어 두었다). 그래서 ⟪PC 문장에서 `**` 만 뗀
 * 글자⟫ 다 — 시험이 PC 소스를 읽어 그것을 센다.
 *
 * ★모르면 한 글자도 안 적는다★
 *   · 국내주식이 아니다 → `null`(이 창은 KRX·NXT 의 것이다). ⟪미국주식⟫ 은 접수
 *     창을 앱이 받는 자리가 0곳이라 ★여기서 말하지 않는다★.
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
  /** ★등록에 실리는 수★ payload 의 `split_buy_count` 와 같은 값이어야 한다. */
  splitBuyCount: number | null | undefined,
  /** ★등록에 실리는 초★ payload 의 `split_buy_interval_sec` 와 같은 값이어야 한다. */
  splitBuyIntervalSec: number | null | undefined,
): string | null {
  const v = scheduledVenueText(assetClass, venue);
  if (!v || !v.hours) return null;                 // 국내주식 아님 · 시간표 모르는 venue
  if (!venues) return null;                        // 아직 못 받았다 — 모르면 안 적는다
  const count = Math.floor(Number(splitBuyCount) || 0);
  const gap = Math.floor(Number(splitBuyIntervalSec) || 0);
  if (count <= 1 || gap <= 0) return null;         // 한 창 안에 다 나간다

  const key = (venue ?? '').trim() || 'auto';      // 엔진과 같은 규칙
  const row = venues.find((r) => (r?.id ?? '') === key);
  if (!row) return null;
  const view = venueHoursTodayView(row);
  // 그 날이 통째로 휴장이면 ⟪창 길이⟫ 가 아니라 ⟪0건⟫ 이다 — 형제가 말한다.
  if (view.dayClosedNote) return null;
  const open = _hhmmMin(view.openValue);
  const close = _hhmmMin(view.closeValue);
  if (open === null || close === null || close <= open) return null;

  const sessionSec = (close - open) * 60;
  const totalSec = (count - 1) * gap;
  if (totalSec <= sessionSec) return null;

  // ★고치는 법은 ⟪실제로 들어맞는 수⟫ 만 적는다★ 내림이라 그 수는 반드시 창 안이다.
  const okGap = Math.floor(sessionSec / (count - 1));
  const okCount = Math.floor(sessionSec / gap) + 1;
  const how = okGap >= 1
    ? `간격을 ${okGap}초 이하로 줄이거나 횟수를 ${okCount}회 이하로 줄이세요`
    : `횟수를 ${okCount}회 이하로 줄이세요`;
  return (
    `분할매수 ${count}회를 ${gap}초 간격으로 걸면 마지막 조각까지 ${_durText(totalSec)} 이 걸리는데, ` +
    `${v.label} 접수 창은 오늘 ${view.openValue}~${view.closeValue}(${_durText(sessionSec)})입니다 — ` +
    `남은 조각은 다음 거래일로 넘어갑니다. 그 동안 전략은 「진입중」 에 머물러 ` +
    `익절·손절이 평가되지 않습니다. ${how}.`
  );
}

/** `HH:MM` → 자정부터의 분. 꼴이 아니면 `null`(지어내지 않는다). */
function _hhmmMin(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((v ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

/** 초 → 「6시간 30분」. ★남는 초를 버리지 않는다★ 30초 간격이 0분으로 눕지 않게. */
function _durText(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const out = [h ? `${h}시간` : '', m ? `${m}분` : '', r ? `${r}초` : ''].filter(Boolean);
  return out.length > 0 ? out.join(' ') : '0초';
}
