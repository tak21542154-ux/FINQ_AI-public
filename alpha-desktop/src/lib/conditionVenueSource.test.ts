// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * 조건검색 「간편 등록」이 **주문 접수 시간대를 고르게 하고 그 값을 실제로 보내는지**
 * 소스로 못박는다. (BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵃ³ᵃ — 2026-09-11)
 *
 * ★왜 소스를 읽나★ `RegisterConfirmModal.tsx` 는 vitest 렌더 대상이 아니다. 이 칸은
 * 순수 함수가 아니라 **고른 값이 요청에 실리느냐** 가 전부라, 셀렉트만 남고 배선이
 * 조용히 빠지는 꼴(또는 그 반대)을 잡으려면 이 방법뿐이다. 형제
 * (`aiPickVenueSource.test.ts`)와 같은 꼴로 둔다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없거나 블록을 못 가르면 깨뜨린다.
 * 잰 척하는 초록불이 배선이 빠진 것보다 나쁘다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(
  resolve(__dirname, '../components/condition/RegisterConfirmModal.tsx'),
  'utf-8',
)

/** `a` 로 시작해 `b` 직전까지를 잘라 낸다. 못 자르면 던진다(잰 척하지 않는다). */
function slice(a: string, b: string): string {
  const i = SRC.indexOf(a)
  const j = SRC.indexOf(b, i + a.length)
  if (i < 0 || j < 0) {
    throw new Error(`RegisterConfirmModal.tsx 의 블록을 못 갈랐다: ${a} → ${b}`)
  }
  return SRC.slice(i, j)
}

/** 등록 요청을 만드는 곳. */
const BODY = slice('await createScheduled({', 'note: `조건검색 간편등록')
/** 확인 모달 — 고르는 칸이 그려지는 곳. */
const MODAL = slice('🔍 조건검색 간편 등록', '아니오')

describe('조건검색 간편 등록 — 주문 접수 시간대', () => {
  it('국내주식일 때만 고른 값을 보낸다 (그 밖의 자산군은 JSON 에 안 실린다)', () => {
    expect(BODY).toContain('venue: isStock ? venuePick : undefined,')
  })

  it('확인 모달이 국내주식일 때 셀렉트를 그린다', () => {
    expect(MODAL).toContain('{isStock && (')
    expect(MODAL).toContain('setVenue(e.target.value as ScheduledVenueFormChoice)')
  })

  it('고를 값·글자를 화면에서 다시 적지 않는다 — `scheduledVenue` 한 벌에서 뽑는다', () => {
    expect(MODAL).toContain('venueChoices.map')
    expect(MODAL).toContain('scheduledVenueChoiceLabel(c)')
    // 시간표를 이 화면에 베껴 적으면 등록 폼과 조용히 갈린다.
    expect(SRC).not.toContain('09:00~15:30')
    expect(SRC).not.toContain('08:00~20:00')
  })

  it('기본값은 `auto` — 이 화면이 여태 등록하던 값과 같다', () => {
    expect(SRC).toContain('useState<ScheduledVenueFormChoice>(SCHEDULED_VENUE_DEFAULT)')
  })

  it('등록 중에는 못 바꾼다 — 보낸 값과 화면이 갈리지 않게', () => {
    expect(MODAL).toContain('disabled={submitting}')
  })

  it('국내주식 판정은 엔진과 같은 규칙이다', () => {
    expect(SRC).toContain("const isStock = assetClass === 'stock'")
  })

  it('조건검색은 코인·해외주식 행도 실린다 — 그 행에서는 칸이 없어야 한다', () => {
    // `REQUIRED_ASSET_CLASS` 가 us_stock·crypto 를 그대로 돌려주므로 isStock 이 false 다.
    expect(SRC).toContain("us_stock: 'us_stock'")
    expect(SRC).toContain("coin: 'crypto'")
  })
})

/**
 * 회원 증권사 계좌면 이 모달에서도 **장전·장후(NXT)를 고를 수 있는지**, 그리고
 * 고른 칸이 **그 계좌의 증권사로 통하는지 대조해서 말하는지**.
 * (BACKLOG ⁿˣᵗ-a — 2026-09-17)
 *
 * ★무엇을 못박나★ 이 모달은 여태 회원 목록을 **받지도 않았다** — 칸이 둘뿐인 것은
 * 물론이고, 기본값 `auto`(SOR)가 20:00 까지 주문을 내는데 그 계좌의 증권사가 회원이
 * 아니면 15:30 이후 거절이 3연속 쌓여 전략이 영구 정지된다는 말이 **0건**이었다.
 *
 * ★`targetInst` 로 재야 한다★ 이 모달은 종목의 시장에 맞는 계좌를 따로 골라
 * 등록한다(`REQUIRED_ASSET_CLASS`). 활성 계좌로 재면 **등록되지도 않을 계좌**를
 * 보고 칸을 열거나 경고를 붙이게 된다.
 */
describe('조건검색 간편 등록 — 넥스트레이드 회원 대조', () => {
  it('판정을 화면에서 다시 하지 않는다 — 등록 폼과 같은 두 함수를 부른다', () => {
    expect(SRC).toContain('scheduledVenueFormChoices()')
    expect(SRC).toContain('scheduledVenueFormValue(venue, venueChoices)')
    expect(SRC).not.toContain('nxt_member_brokers')
  })

  it('★활성 계좌가 아니라 «등록될» 계좌로 잰다★', () => {
    // 활성 계좌로 재면 다른 계좌에 들어갈 전략을 엉뚱한 증권사로 판정한다.
    expect(SRC).not.toContain('nxtMemberVerdict(activeInst')
    expect(MODAL).toContain('brokerType: targetInst?.brokerType,')
    // 이름표도 그 계좌로 만든다 — 상수를 넘기면 회원 목록이 통째로 그 이름이 된다
    // (까닭은 `nxtVenueLabel` 머리말 · 형제 `aiPickVenueSource.test.ts`).
    expect(MODAL).toContain('label: nxtVenueLabel(targetInst),')
    expect(MODAL).not.toContain('brokerName?.trim() || id')
  })

  it('셀렉트·보내는 값·경고가 «같은 한 값»(`venuePick`)을 본다', () => {
    expect(MODAL).toContain('value={venuePick}')
    expect(MODAL).toContain('venue: venuePick,')
    expect(BODY).not.toContain('venue: isStock ? venue : undefined,')
  })

  it('경고 문구를 화면에서 다시 쓰지 않는다 — `nxtVenueNote` 한 벌을 부른다', () => {
    /* 한 줄로 붙여 쓰지 않는 이유는 형제(`aiPickVenueSource.test.ts`)와 같다 —
       `scripts/check_tracked_imports.py` 가 문자열 안의 import 꼴도 골라내 실제
       파일을 찾는데, 여기 적힌 경로는 `RegisterConfirmModal.tsx` 기준이다. */
    expect(SRC).toMatch(/import \{ nxtVenueNote \} from/)
    expect(SRC).toContain("/lib/nxtVenueNote'")
    expect(MODAL).toContain('const note = nxtVenueNote({')
    expect(SRC).not.toContain('넥스트레이드 회원 목록에 없습니다')
    expect(SRC).not.toContain('3회 연속')
  })

  it('그릴 말이 없으면 한 글자도 안 그린다 (§178 — 목록을 못 받았을 때)', () => {
    expect(MODAL).toContain('if (!note) return null')
    expect(MODAL).toContain("note.tone === 'warn'")
  })

  it('조회는 국내주식일 때만·한 번만 한다 (저사양 PC)', () => {
    expect(SRC).toContain('if (!isStock || nxtMembers !== null) return')
    //: ★조회는 「한 번」 이다 — 2026-10-09 부터 그 한 번에서 칸을 ★둘★ 견다★
    //: `fetchNxtMemberBrokers` 는 `GET /api/venues` 에서 회원 목록만 남기고 `venues[]`
    //: (그 날만 다른 시간표)를 버렸다 — 셀렉트 아래 한 줄이 그것을 쓰므로
    //: `fetchVenuesMeta` 로 바꿨다. ★그렇다고 조회가 늘지는 않는다★ — 같은 한 번 ·
    //: 같은 `useEffect` 다(배선은 `scheduledVenueFormTodayWiring.test.ts` 가 세운다).
    expect(SRC).toContain('fetchVenuesMeta().then(({ nxtMemberBrokers: rows, venues }) => {')
    expect(SRC).toContain('if (rows) setNxtMembers(rows)')
  })

  /* ★조회가 «실패로 끝난» 회를 «아직 오는 중» 과 갈라 화면이 말한다★
     `fetchNxtMemberBrokers()` 는 실패하면 `null` 이고 재시도가 없다. 종전에는
     그 `null` 을 버려서 두 회가 같은 침묵이었고, 그 침묵이 화면이 닫힐 때까지
     이어졌다 — 그동안 기본값 `auto`(SOR)는 20:00 까지 주문을 낸다.
     경고 문구 자체는 `nxtVenueNote` 한 벌이 내므로, 여기서 못박는 것은
     **그 사실을 넘기는 배선**이다. */
  it('회원 목록 조회 실패를 버리지 않고 `nxtVenueNote` 에 넘긴다', () => {
    expect(SRC).toContain('setNxtMembersFailed(rows === null)')
    expect(SRC).toContain('membersFailed: nxtMembersFailed,')
  })

  it('조회 실패는 `[]` 가 아니라 `null` 로 남는다 — 모든 증권사에 경고가 붙지 않게', () => {
    expect(SRC).toContain('useState<string[] | null>(null)')
  })
})
