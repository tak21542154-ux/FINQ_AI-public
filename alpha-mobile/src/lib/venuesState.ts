// 폰 '🏛 거래소 정보' 화면의 표를 그려도 되는지 가르는 판정 (2026-08-28)
//
// ★왜 이 파일이 생겼나 — 화면이 못 읽은 것을 사실로 지어내고 있었다★
// `app/venues.tsx` 의 `load()` 는 이랬다:
//
//   try  { const r = await api.getVenues(); setVenues(r.data.venues); … }
//   catch { setVenues(DEMO_VENUES); setMembers(DEMO_MEMBERS); }
//
// 그래서 조회가 실패하면 파일 맨 위에 박아 둔 **하드코딩 3줄 + 증권사 8곳**이
// 실제 거래소 사실로 그려졌다. 그 표에는 사유도, '못 읽었다' 는 표시도 없다.
//
// ★이 표가 뜨는 순간은 언제나 '못 읽은 때' 다★ 서버 라우트
// (`alpha-backend/app/api/routes/venues.py:16`)는 정적 목록을 그대로 돌려주는
// 코드라 정상 응답이 비는 경우가 없다. 즉 데모 표는 '서버가 준 것과 비슷한 값'
// 이 아니라 **아무 근거도 없는 값**이었다.
//
// 무엇이 틀리게 보였나(전부 데모 상수를 그대로 읽은 결과다):
//   · `currently_open: false` 가 하드코딩이라 장중 09:00~15:30 에도 KRX·NXT
//     알약이 「폐장」 으로 찍혔다. 고객은 '지금 주문이 안 나가는 이유' 로 읽는다.
//   · 수수료 `2.5`/`1.7`/`2.0 bps` 가 근거 0 인 숫자인데 `MetaCell` 에 그대로.
//   · `holidays_known` 이 없어 「올해 공휴일 휴장일은 반영되지 않을 수
//     있습니다」 caveat 도 안 떴다 — 서버가 켜 주는 값이기 때문이다.
//   · NXT 회원 증권사 8곳을 사실처럼 나열했다.
// §178 — 실데이터가 없으면 빈 상태와 사유를 낸다. 지어내지 않는다.
//
// 사유 문장은 새로 만들지 않고 계좌·시세 쪽 한 벌(`quoteFailNote`)을 그대로 쓴다
// (규칙을 두 벌로 두지 않는다). 받은 말을 해석하지 않고 그대로 전한다.

import { quoteFailNote, type QuoteRoute } from './quoteFailNote';

/** 이 화면이 두드리는 라우트. 문의가 오면 이 한 줄로 어디가 막혔는지 갈린다. */
export const VENUES_ROUTE: QuoteRoute = { label: '거래소 정보', path: '/api/venues' };

/**
 * 표를 못 그리는 사정.
 * · `failed` — 조회가 막혔다(통신·인증·서버). 사유는 서버/클라이언트가 준 말 그대로.
 * · `empty`  — 읽기는 했는데 목록이 비어서 왔다. 지금 서버 코드로는 안 나지만,
 *              나면 '못 읽음' 과 뒤섞지 않고 따로 말한다.
 */
export type VenuesUnloadedReason = 'failed' | 'empty';

export interface VenuesUnloaded {
  reason: VenuesUnloadedReason;
  /** 빈 상태 제목 */
  title: string;
  /** 빈 상태 설명 — `failed` 면 받은 사유 + 라우트 */
  note: string;
}

export interface VenuesViewState {
  /** 거래소 카드·수수료 안내를 그려도 되는가 */
  showVenues: boolean;
  /** 못 그리는 사정. 그릴 수 있으면 null */
  unloaded: VenuesUnloaded | null;
}

export const VENUES_FAILED_TITLE = '거래소 정보를 불러오지 못했습니다';
export const VENUES_EMPTY_TITLE = '표시할 거래소가 없습니다';
export const VENUES_EMPTY_NOTE =
  '서버가 거래소 목록을 비워서 보냈습니다. 잠시 후 다시 시도해 주세요.';

export interface VenuesViewInput {
  /** 서버가 준 거래소 개수 */
  venueCount: number;
  /** 조회가 한 번이라도 성공했는가 */
  loaded: boolean;
  /** 마지막 조회가 던진 값. 없으면 null */
  error: unknown;
}

/**
 * 거래소 표를 그려도 되는지 가른다.
 *
 * ★플래그보다 데이터가 우선★ 거래소가 한 곳이라도 손에 있으면 어떤 경우에도
 * 그린다. 30초마다 도는 새로고침이 한 번 실패했다고 이미 받아 둔 **진짜**
 * 거래소 정보를 지우면, 막는 쪽으로 틀려 고객이 개장시간을 못 보게 된다.
 */
export function venuesViewState(input: VenuesViewInput): VenuesViewState {
  if (input.venueCount > 0) return { showVenues: true, unloaded: null };

  // 읽는 데 성공했는데 0건 — 못 읽은 것과 같은 말로 뭉개지 않는다.
  if (input.loaded && !input.error) {
    return {
      showVenues: false,
      unloaded: { reason: 'empty', title: VENUES_EMPTY_TITLE, note: VENUES_EMPTY_NOTE },
    };
  }

  return {
    showVenues: false,
    unloaded: {
      reason: 'failed',
      title: VENUES_FAILED_TITLE,
      note: quoteFailNote(VENUES_ROUTE, input.error),
    },
  };
}

// ── NXT 회원 증권사 칩 (2026-09-11 · BACKLOG ㋐-2ᵃ¹ᵃ 옆자리) ──────────────────
//
// ★화면이 서버가 준 목록의 절반 넘게를 «조용히» 버리고 있었다★
// `app/venues.tsx` 는 이랬다:
//
//   const memberNames = members
//     .map((id) => BROKERS.find((b) => b.id === id)?.name)
//     .filter(Boolean)          // ← 이름을 모르는 id 가 여기서 사라진다
//     .slice(0, 12);
//
// 서버(`app/core/venues.py:171` `NXT_MEMBER_BROKERS`)가 주는 것은 **스무 곳**인데
// 폰 `BROKERS` 에 이름이 있는 것은 다섯(kiwoom·korea·samsung·mirae·ebest)뿐이라,
// 나머지 열다섯 중 `filter(Boolean)` 을 넘긴 것은 0곳이었다 — 화면에는 **다섯 곳**만
// 남고 shinhan·hana·ibk·hyundai·kyobo·hi·meritz·sk·daol·korea_post·etoro·nh·
// daishin·kb·yuanta 는 흔적 없이 지워졌다. 「(주요)」라는 제목과 아무 데도 안
// 걸린 「+더 보기」 칩이 그 사라짐을 덮고 있었다.
//
// 고객이 읽는 뜻은 「내 증권사는 NXT 회원이 아니다」 다 — 서버는 회원이라고 말했는데.
// §178: 못 그리면 사유를 내되, **받은 것을 말없이 줄이지 않는다.**
//
// ★이름을 지어내지 않는다★ 여기서 하는 일은 「버리지 않는다」 까지다. 이름표는
// `brokerLabel` 한 벌(`./brokerLabel`)이 쥐고, 그 함수는 모르는 id 를 지어내지 않고
// **그대로** 돌려준다. 그래서 이름을 모르는 곳은 내부 id 로 서지만 **사라지지는
// 않는다.**
//
// ★2026-09-11 · 이름표가 아홉 곳 붙었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ¹)★ 「원본이 없다」던
// 열한 곳 중 아홉(shinhan·hana·ibk·hyundai·kyobo·hi·meritz·sk·daol)은 이 저장소 안에
// 원본이 있었다 — `_homepage_cafe24/trial.php` 신청 폼과 `brokers.manifest.json` 이
// 같은 id 로 같은 이름을 적는다. `brokerLabel.EXTRA_BROKER_NAMES` 에 옮겨서,
// **이 파일은 한 줄도 안 고치고** 화면의 아홉 칩이 한글 이름으로 섰다.
//
// ★2026-09-11 · 남은 둘은 «이름표가 없었다» 가 아니라 **회원이 아니었다**
//   (BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ)★ `korea_post`(우체국)·`etoro` 는 넥스트레이드 공시
//   「NXT 참여 증권사」(36곳, https://www.nextrade.co.kr/stockFirm/content.do)에
//   **0건**이었다 — 애초에 국내 금융투자업자가 아니다. 그래서 이름표를 찾는 대신
//   백엔드 `NXT_MEMBER_BROKERS` 에서 **뺐다**(백엔드 커밋). 동시에 공시에 있는데
//   빠져 있던 `db`(DB증권)를 넣었다 — 그것이 이 화면보다 더 아픈 자리였다(DB 계좌에
//   「회원 목록에 없습니다」 붉은 경고가 나갔다). 지금 서버가 주는 것은 **열아홉 곳**
//   이고, 그 열아홉에는 내부 id 로 서는 것이 **0건**이다.

/** 한 번에 세우는 칩 수. 넘으면 나머지를 「외 N곳」 으로 **세어서** 적는다. */
export const NXT_MEMBER_CHIP_CAP = 12;

export interface NxtMemberChips {
  /** 화면에 세울 이름들 (최대 `NXT_MEMBER_CHIP_CAP` 개) */
  chips: string[];
  /** 칩으로 못 세운 나머지 곳 수. 0 이면 「외 N곳」 을 그리지 않는다 */
  moreCount: number;
  /** 서버가 알려 준 회원 수 (같은 회사의 별칭은 한 번만 센다) */
  total: number;
}

/**
 * 서버가 준 NXT 회원 id 목록을 화면에 세울 칩으로 바꾼다.
 *
 * @param members 서버가 준 id 목록 (`GET /api/venues` 의 `nxt_member_brokers`)
 * @param label   이름표 함수 한 벌. 모르는 id 는 **그대로** 돌려주는 것이어야 한다.
 *
 * ★같은 회사는 한 번만★ 이름이 같으면 별칭이다(`daishin`·`cybos` 처럼). 백엔드
 * `_BROKER_LABEL` 이 곳 수를 셀 때 쓰는 규칙과 같게 맞춘다 — 두 번 세면 회원 수가
 * 부풀고, 화면 `key` 도 겹친다.
 */
export function nxtMemberChips(
  members: ReadonlyArray<string>,
  label: (id: string) => string,
): NxtMemberChips {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const id of members) {
    const name = label(id).trim();
    if (!name || seen.has(name)) continue;   // 빈 id 는 셀 것이 없다
    seen.add(name);
    names.push(name);
  }
  return {
    chips: names.slice(0, NXT_MEMBER_CHIP_CAP),
    moreCount: Math.max(0, names.length - NXT_MEMBER_CHIP_CAP),
    total: names.length,
  };
}

/** 「외 N곳」 — 칩으로 못 세운 나머지. 0 이면 그릴 말이 없다. */
export function nxtMemberMoreText(moreCount: number): string {
  return moreCount > 0 ? `외 ${moreCount}곳` : '';
}

/**
 * 붉은 경고(`nxtVenueNote` 의 `unlisted`) 끝에 붙일 **회원 목록 한 줄**.
 * 목록이 비었으면 `''`(붙일 말이 없다).
 *
 * ★왜 경고문에도 필요한가 (2026-09-23 · BACKLOG ᵈʳᵛ-o¹ᵈ)★ 그 경고는 「목록에
 * 없습니다 … 증권사에 확인하세요」 로 끝나, 고객은 **어디가 회원인지 모른 채**
 * 「KRX 를 고를지, 증권사를 옮길지」 를 판단해야 했다. 이 화면(「🏛 거래소 정보」)에
 * 오면 알 수 있지만 **등록 폼에서 경고를 읽는 순간에는** 그 목록이 손에 없다.
 * 목록은 이미 폼이 받아 둔 `nxt_member_brokers` 그대로다 — 새로 조회하지도,
 * 지어내지도 않는다(§178). PC(`alpha-desktop/src/lib/nxtMemberChips.ts`)와 한 벌이다.
 */
export function nxtMemberListText(
  members: ReadonlyArray<string> | null | undefined,
  label: (id: string) => string,
): string {
  const view = nxtMemberChips(members ?? [], label);
  if (view.total === 0) return '';
  const more = nxtMemberMoreText(view.moreCount);
  const listed = view.chips.join(' · ') + (more ? ` ${more}` : '');
  return `서버가 준 회원 목록 ${view.total}곳: ${listed}.`;
}

// ── 그 날만 다른 시간표(수능 등) (2026-10-09) ────────────────────────────────
//
// ★이 화면이 ⟪열려 있는 장을 닫혔다⟫ 고 적는 날이 있었다★ 카드의 「개장」·「폐장」
// 칸은 서버의 `open_time`/`close_time` — 곧 **평소 표**다. 그런데 거래소는 수능일에
// 정규장을 한 시간 순연한다(KRX 10:00~16:30 · NXT 는 프리마켓을 안 열어 10:00~20:00 ·
// `alpha-backend/app/core/venues.py` `hours_on`). 엔진은 그 표를 보고 주문을 내보내는데
// 이 화면만 평소 수를 적었다 ⟹ 수능일 15:30~16:30 에 카드가 이렇게 섰다 ::
//   알약 「개장 중」 · 휴장 사유 0글자 · 그런데 「폐장 15:30」
// 그 수를 읽은 고객은 **실제로 접수되는 한 시간**을 안 쓴다. 반대쪽(09:00~10:00)도
// 같은 꼴로 틀린다 — 「개장 09:00」 을 보고 걸어 둔 주문이 그 날은 접수되지 않는다.
//
// ★서버 `closed_reason` 이 이미 말한다 — 다만 ⟪장중에는 입을 닫는다⟫★
// 「장 시간 아님 — 수능이라 오늘은 10:00~16:30」 은 **닫혀 있을 때만** 온다
// (`Venue.closed_reason` 은 열려 있으면 `null`). 손해가 가장 큰 15:30~16:30 이
// 바로 그 «열려 있는» 회라, 그 칸만으로는 0픽셀이었다.
//
// ★날짜·시간표를 폰이 세지 않는다★ 달력 진실원본은 백엔드 하나다 — 이 한 벌은
// 서버가 준 `hours_today`(없으면 평소와 같은 날)를 **그대로** 옮긴다. 사본을 두면
// 해가 바뀔 때 한쪽만 낡는다(이 저장소가 NXT 회원 표에서 겪은 자리다).

/** `GET /api/venues` 의 `hours_today` — 그 날만 다른 시간표. 평소와 같으면 서버가 null. */
export interface VenueHoursTodayDto {
  open?: string | null;
  close?: string | null;
  /** 사유 — 서버가 준 말 그대로(예 '수능'). 폰이 짓지 않는다. */
  reason?: string | null;
}

export interface VenueHoursTodayView {
  /** 「개장」 칸에 적을 값 */
  openValue: string;
  /** 「폐장」 칸에 적을 값 */
  closeValue: string;
  /** 오늘만 다른 시간표라는 한 줄. 평소와 같으면 null */
  note: string | null;
  /**
   * ★평일인데 하루 내내 휴장인 날, 그 사실을 말하는 한 줄★ 아니면 null.
   * 위 `note` 와 **다른 사건**이다 — `note` 는 ⟪오늘은 시간표가 다르다⟫ 고,
   * 이 줄은 ⟪오늘은 한 건도 접수되지 않는다⟫ 다. 그래서 칸을 갈라 둔다:
   * 거래소 카드는 이미 알약·사유로 휴장을 말하므로 이 줄을 쓰지 않고,
   * 예약매매 카드·등록 화면은 그 말이 0글자였으므로 이 줄을 쓴다
   * (`lib/scheduledVenue.scheduledVenueTodayNote`).
   */
  dayClosedNote: string | null;
}

export interface VenueHoursTodayInput {
  open_time?: string | null;
  close_time?: string | null;
  hours_today?: VenueHoursTodayDto | null;
  /**
   * 평일인데 하루 내내 열리지 않는 날의 사유(예 '한글날'). 평소 영업일은 서버가 null.
   * ★`closed_reason` 을 파싱하지 않는다★ 그 칸은 ⟪지금⟫ 의 값이라 장중에는 null 이고
   * 「장 시간 아님」 이 섞여 온다(`Venue.day_closed_reason` 머리주석).
   */
  day_closed_reason?: string | null;
}

const _t = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * 카드의 「개장」·「폐장」 칸과 그 아래 한 줄.
 *
 * ★세 칸이 다 차 있을 때만 바꾼다★ 셋 중 하나라도 비면 평소 표를 그대로 둔다 —
 * 반쪽짜리 시간표를 적는 것은 평소 표보다 나쁘다(§178).
 * ★평소 수를 지우지 않는다★ 꼬리말이 「평소 N~M」 까지 말해야 고객이 ⟪오늘만
 * 다르다⟫ 로 읽는다. 평소 표가 비어 온 회에는 그 괄호를 안 붙인다.
 */
export function venueHoursTodayView(v: VenueHoursTodayInput): VenueHoursTodayView {
  const normalOpen = _t(v.open_time);
  const normalClose = _t(v.close_time);
  const open = _t(v.hours_today?.open);
  const close = _t(v.hours_today?.close);
  const reason = _t(v.hours_today?.reason);
  const dayClosed = _t(v.day_closed_reason);
  const dayClosedNote = dayClosed
    ? `오늘은 ${dayClosed}이라 휴장입니다 — 주문이 접수되지 않습니다.`
    : null;

  if (!open || !close || !reason) {
    return { openValue: normalOpen, closeValue: normalClose, note: null, dayClosedNote };
  }

  const usual = normalOpen && normalClose ? ` (평소 ${normalOpen}~${normalClose})` : '';
  return {
    openValue: open,
    closeValue: close,
    note: `오늘은 ${reason}이라 ${open}~${close}만 주문이 접수됩니다.${usual}`,
    dayClosedNote,
  };
}
