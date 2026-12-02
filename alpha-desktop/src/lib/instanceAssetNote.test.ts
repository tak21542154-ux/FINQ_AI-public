import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { RELINK_BUTTON_LABEL } from './instanceKeyRelink'
import {
  instanceAssetNote,
  assetNoteLines,
  staleAssetRowCount,
  staleAssetBarNote,
  cryptoBalanceRoute,
  NO_KEYS_NOTE,
  ASSET_UNSYNCED_NOTE,
  ASSET_ZERO_NOTE,
  GLOBAL_EXCHANGE_STOPPED_NOTE,
  MOCK_ACCOUNT_NOTE,
  instanceStaleLinkNote,
  STALE_LINK_HEAD,
  STALE_LINK_MARK,
  staleAssetTotalNote,
  COIN_SAID_LABEL,
  noKeysNote,
  RELINK_TAB_NAME,
  RELINK_TABLE_NAME,
} from './instanceAssetNote'

describe('instanceAssetNote', () => {
  it('주식 인스턴스는 스냅샷을 못 받았으면 그렇게 말한다 — 침묵하지 않는다', () => {
    expect(instanceAssetNote({ isCoin: false })).toBe(ASSET_UNSYNCED_NOTE)
    expect(instanceAssetNote({ isCoin: false, assetSynced: false })).toBe(ASSET_UNSYNCED_NOTE)
  })

  it('주식 인스턴스가 스냅샷을 받았으면 «잔고가 0원» 이라고 말한다 — 장애로 몰지 않는다', () => {
    expect(instanceAssetNote({ isCoin: false, assetSynced: true })).toBe(ASSET_ZERO_NOTE)
  })

  it('두 문장은 서로 다르다 — 못 받은 것과 0원인 것을 같은 말로 뭉개면 §178 위반이다', () => {
    expect(ASSET_UNSYNCED_NOTE).not.toBe(ASSET_ZERO_NOTE)
  })

  it('주식 갈래는 거래소 응답을 보지 않는다 — 소스가 아예 다르다', () => {
    // 코인 실패 모양이 실려 와도 주식은 `assetSynced` 만 본다(잘못 섞이면 «API 키를
    // 걸어라» 를 증권사 계좌에 대고 말하게 된다).
    const note = instanceAssetNote({ isCoin: false, fail: { kind: 'server', reason: 'no_keys' }, assetSynced: true })
    expect(note).toBe(ASSET_ZERO_NOTE)
    expect(note).not.toContain('API 키')
  })

  it('실패가 없으면(아직 조회 전 포함) null — 종전 화면 그대로', () => {
    expect(instanceAssetNote({ isCoin: true })).toBeNull()
    expect(instanceAssetNote({ isCoin: true, fail: null })).toBeNull()
  })

  it('no_keys 는 고객이 스스로 고칠 수 있는 갈래라 따로 말한다', () => {
    expect(instanceAssetNote({ isCoin: true, fail: { kind: 'server', reason: 'no_keys' } })).toBe(NO_KEYS_NOTE)
  })

  it('서버가 준 error: 갈래도 라우트를 붙이고, 키 미등록과 뭉개지 않는다', () => {
    const note = instanceAssetNote({
      isCoin: true,
      fail: { kind: 'server', reason: 'error: TimeoutError' },
      instanceId: 7,
    })
    expect(note).toContain('거래소 잔고를 조회하지 못했습니다')
    expect(note).toContain('/api/instances/7/crypto-balance')
    // 키 미등록과 같은 말로 뭉개지 않는다
    expect(note).not.toBe(NO_KEYS_NOTE)
  })

  it('★예외 이름은 고객에게 안 보인다★ 거래소가 말한 것만 적는다', () => {
    const note = instanceAssetNote({
      isCoin: true,
      fail: { kind: 'server', reason: 'error: RuntimeError: error_code=40300 IP not allowed' },
      instanceId: 7,
    }) ?? ''
    expect(note).toContain(`${COIN_SAID_LABEL}error_code=40300 IP not allowed`)
    expect(note).not.toContain('RuntimeError')
    expect(note).not.toContain('error: ')
    // 사유를 붙여도 라우트 꼬리는 그대로 선다
    expect(note).toContain('/api/instances/7/crypto-balance')
  })

  it('★꺼낼 원문이 없으면 사유 자리를 통째로 뺀다★ 「TimeoutError」만 남기지 않는다', () => {
    const note = instanceAssetNote({
      isCoin: true,
      fail: { kind: 'server', reason: 'error: TimeoutError' },
      instanceId: 7,
    }) ?? ''
    expect(note).not.toContain('TimeoutError')
    expect(note).not.toContain('· ·')
  })

  it('모르는 사유는 종전 그대로 옮긴다 — 해석하지 않는다(§178)', () => {
    const note = instanceAssetNote({
      isCoin: true,
      fail: { kind: 'server', reason: 'unreadable_balance' },
      instanceId: 7,
    }) ?? ''
    expect(note).toContain('unreadable_balance')
    // 우리 서버의 갈래 이름이지 거래소가 한 말이 아니다 — 라벨을 붙이지 않는다
    expect(note).not.toContain(COIN_SAID_LABEL)
  })

  it('폰과 같은 말로 세운다 — 같은 거절이 기기마다 다른 글자로 서면 안 된다', () => {
    expect(COIN_SAID_LABEL).toBe('거래소가 알려 온 사유: ')
  })

  it('빈 reason 은 사유가 아니다 — 지어내지 않는다', () => {
    expect(instanceAssetNote({ isCoin: true, fail: { kind: 'server', reason: '   ' } })).toBeNull()
  })

  it('401 로 던져지면 다시 로그인하라고 말한다 — 기다려서 풀리지 않는다', () => {
    const err = new Error('/api/instances/3/crypto-balance → 401: {"detail":"expired"}')
    const note = instanceAssetNote({ isCoin: true, fail: { kind: 'thrown', error: err }, instanceId: 3 })
    expect(note).toContain('로그인이 만료되었습니다')
    expect(note).toContain('/api/instances/3/crypto-balance')
  })

  it('타임아웃은 우리 클라이언트가 지은 한국어 문장을 그대로 싣는다', () => {
    const err = new Error('서버가 응답하지 않습니다(110초 대기). 절전에서 깨어나는 중일 수 있습니다.')
    const note = instanceAssetNote({ isCoin: true, fail: { kind: 'thrown', error: err } })
    expect(note).toContain('110초 대기')
  })

  it('instanceId 가 없으면 경로에 자리표시자를 둔다 — 없는 번호를 지어내지 않는다', () => {
    expect(cryptoBalanceRoute(null).path).toBe('/api/instances/{id}/crypto-balance')
  })
})

describe('instanceAssetNote — 글로벌 거래소(조각 ㋿¹⁷³″ · ㋿¹⁷⁵)', () => {
  it('중지된 계좌에는 «시작하면 표시된다» 고 말한다 — 서버가 안 준다고 말하지 않는다', () => {
    // 백엔드 `run_instance_sync_loop` 이 running·paused 만 돌리므로 중지된 계좌는
    // 스냅샷이 영영 안 온다. 그런데 시작 한 번이면 값이 온다 — 그 사실을 말한다.
    const note = instanceAssetNote({ isCoin: true, globalExchange: true, syncing: false })
    expect(note).toBe(GLOBAL_EXCHANGE_STOPPED_NOTE)
    expect(note).not.toBe(NO_KEYS_NOTE)
    expect(note).not.toBe(ASSET_ZERO_NOTE)
    expect(note).not.toBe(ASSET_UNSYNCED_NOTE)
  })

  it('운영 중(running·paused)인데 아직 못 받았으면 종전 문장을 그대로 쓴다 — 새 말투를 만들지 않는다', () => {
    expect(instanceAssetNote({ isCoin: true, globalExchange: true, syncing: true })).toBe(ASSET_UNSYNCED_NOTE)
  })

  it('상태를 안 넘기면 «아직 못 받음» 이다 — 중지됐다고 지어내지 않는다', () => {
    expect(instanceAssetNote({ isCoin: true, globalExchange: true })).toBe(ASSET_UNSYNCED_NOTE)
  })

  it('침묵하지 않는다 — 요청을 안 보내 fail 이 null 이어도 사유가 나온다', () => {
    expect(instanceAssetNote({ isCoin: true, fail: null, globalExchange: true, syncing: false }))
      .toBe(GLOBAL_EXCHANGE_STOPPED_NOTE)
    expect(instanceAssetNote({ isCoin: true, fail: null, globalExchange: true, syncing: true }))
      .toBe(ASSET_UNSYNCED_NOTE)
    // 종전 갈래(글로벌이 아님)는 fail 이 없으면 그대로 침묵한다 — 한 글자도 안 바뀐다.
    expect(instanceAssetNote({ isCoin: true, fail: null })).toBeNull()
  })

  it('고객이 할 수 있는 일을 말한다 — 그리고 없는 제약(국내 거래소만 조회)을 말하지 않는다', () => {
    expect(GLOBAL_EXCHANGE_STOPPED_NOTE).toContain('인스턴스를 시작하면')
    expect(GLOBAL_EXCHANGE_STOPPED_NOTE).toContain('운영 중일 때만')
    // 조각 ㋿¹⁷⁴ 로 서버가 글로벌 거래소 잔고를 싣는다 — 종전 문장은 거짓이 됐다.
    expect(GLOBAL_EXCHANGE_STOPPED_NOTE).not.toContain('서버가 제공하지')
    expect(GLOBAL_EXCHANGE_STOPPED_NOTE).not.toContain('업비트')
  })

  it('중지·운영 두 갈래가 서로 다른 문장이다 — 묶이면 표 아래 문단이 한 줄로 뭉갠다', () => {
    expect(GLOBAL_EXCHANGE_STOPPED_NOTE).not.toBe(ASSET_UNSYNCED_NOTE)
  })

  it('국내 거래소(crypto) 갈래는 종전 그대로다 — globalExchange 를 안 넘기면 판정이 안 바뀐다', () => {
    expect(instanceAssetNote({ isCoin: true, fail: { kind: 'server', reason: 'no_keys' } })).toBe(NO_KEYS_NOTE)
    expect(instanceAssetNote({ isCoin: true, globalExchange: false, fail: { kind: 'server', reason: 'no_keys' } }))
      .toBe(NO_KEYS_NOTE)
  })

  it('주식 갈래는 글로벌 플래그가 꺼져 있으면 종전 그대로다', () => {
    expect(instanceAssetNote({ isCoin: false, globalExchange: false, assetSynced: true })).toBe(ASSET_ZERO_NOTE)
  })
})

describe('instanceAssetNote — 모의(paper) 글로벌 거래소 계좌 (조각 ㊿¹⁸⁹)', () => {
  const mock = { isCoin: true, instanceId: 7, fail: { kind: 'server' as const, reason: 'mock_adapter' } }

  it('모의 계좌는 «실패» 문장을 타지 않는다 — 없는 장애를 만들지 않는다', () => {
    const note = instanceAssetNote(mock)
    expect(note).toBe(MOCK_ACCOUNT_NOTE)
    expect(note).not.toContain('조회하지 못했습니다')
    expect(note).not.toContain('mock_adapter')
  })

  it('모의라는 사실과 왜 비었는지를 말한다', () => {
    expect(MOCK_ACCOUNT_NOTE).toContain('모의')
    expect(MOCK_ACCOUNT_NOTE).toContain('실잔고')
  })

  it('다른 서버 사유는 한 글자도 안 바뀐다', () => {
    expect(instanceAssetNote({ ...mock, fail: { kind: 'server', reason: 'no_keys' } })).toBe(NO_KEYS_NOTE)
    expect(instanceAssetNote({ ...mock, fail: { kind: 'server', reason: 'no_quote' } }))
      .toContain('조회하지 못했습니다')
  })
})

describe('assetNoteLines', () => {
  it('사유가 같은 계좌는 한 줄로 묶고 표 순서를 지킨다', () => {
    const lines = assetNoteLines([
      { name: '업비트', note: NO_KEYS_NOTE },
      { name: '키움', note: null },
      { name: '빗썸', note: '조회 실패' },
      { name: '코인원', note: NO_KEYS_NOTE },
    ])
    expect(lines).toEqual([
      { note: NO_KEYS_NOTE, names: ['업비트', '코인원'] },
      { note: '조회 실패', names: ['빗썸'] },
    ])
  })

  it('사유가 하나도 없으면 빈 배열 — 문단이 아예 렌더되지 않는다(0픽셀)', () => {
    expect(assetNoteLines([{ name: '키움', note: null }])).toEqual([])
  })
})

describe('instanceStaleLinkNote — 칸에 숫자가 서 있는데 거래소가 답하지 않는 계좌', () => {
  const coin = { isCoin: true, shownAsset: 1_250_000, instanceId: 7 }

  it('키가 지워진 계좌는 «지난 스냅샷» 이라고 말하고 사유를 그대로 잇는다', () => {
    const note = instanceStaleLinkNote({ ...coin, fail: { kind: 'server', reason: 'no_keys' } })
    expect(note).toBe(`${STALE_LINK_HEAD} ${NO_KEYS_NOTE}`)
  })

  it('던져진 예외도 같은 머리말 아래에서 사유를 갈라 말한다', () => {
    const note = instanceStaleLinkNote({
      ...coin,
      fail: { kind: 'thrown', error: new Error('Network request failed') },
    })
    expect(note).toContain(STALE_LINK_HEAD)
    expect(note).toContain('/api/instances/7/crypto-balance')
  })

  it('조회에 성공했으면(실패 없음) 아무 말도 붙이지 않는다 — 화면이 종전 그대로다', () => {
    expect(instanceStaleLinkNote({ ...coin, fail: null })).toBeNull()
  })

  it('모의 계좌는 실패가 아니다 — 없는 장애를 만들지 않는다', () => {
    expect(instanceStaleLinkNote({ ...coin, fail: { kind: 'server', reason: 'mock_adapter' } })).toBeNull()
  })

  it('칸이 비어 있는(금액 0) 줄은 이 갈래가 아니다 — 그쪽은 instanceAssetNote 가 말한다', () => {
    expect(
      instanceStaleLinkNote({ ...coin, shownAsset: 0, fail: { kind: 'server', reason: 'no_keys' } }),
    ).toBeNull()
  })

  it('코인이 아닌 계좌는 가를 근거가 소스에 없어 침묵한다', () => {
    expect(
      instanceStaleLinkNote({ isCoin: false, shownAsset: 100, fail: { kind: 'server', reason: 'no_keys' } }),
    ).toBeNull()
  })

  it('서버가 빈 사유를 주면 지어내지 않는다', () => {
    expect(instanceStaleLinkNote({ ...coin, fail: { kind: 'server', reason: '  ' } })).toBeNull()
  })
})

describe('staleAssetTotalNote — 「총 평가금액」 타일', () => {
  it('합에 지금 값이 아닌 계좌가 섞였으면 개수를 밝힌다', () => {
    const note = staleAssetTotalNote(2)
    expect(note).toContain('2개')
    expect(note).toContain('마지막으로 받은 스냅샷')
    expect(note).toContain(STALE_LINK_MARK)
  })

  it('한 계좌만 그래도 말한다 — 다수일 때만 말하지 않는다', () => {
    expect(staleAssetTotalNote(1)).toContain('1개')
  })

  it('그런 계좌가 없으면 아무 말도 하지 않는다 — 타일이 종전 그대로다', () => {
    expect(staleAssetTotalNote(0)).toBeNull()
  })

  it('음수 같은 이상한 값에도 없는 장애를 만들지 않는다', () => {
    expect(staleAssetTotalNote(-1)).toBeNull()
    expect(staleAssetTotalNote(Number.NaN)).toBeNull()
  })

  it('사유를 되풀이하지 않고 표를 가리킨다 — KPI 가 문단이 되지 않는다', () => {
    const note = staleAssetTotalNote(3) ?? ''
    expect(note).not.toContain(NO_KEYS_NOTE)
    expect(note).toContain('아래 표')
  })
})

// ── 탭줄 「전체」 — 지금 값이 아닌 스냅샷이 섞였는가 (2026-09-07 조각 ⓒ-2″) ──────
describe('staleAssetRowCount', () => {
  const failed = { kind: 'server' as const, reason: 'no_keys' }

  it('금액이 서 있는데 거래소가 답하지 않는 코인 계좌를 센다', () => {
    expect(
      staleAssetRowCount([
        { isCoin: true, shownAsset: 1_000_000, fail: failed, instanceId: 7 },
        { isCoin: true, shownAsset: 2_000_000, fail: failed, instanceId: 8 },
      ]),
    ).toBe(2)
  })

  it('모의 계좌는 세지 않는다 — 서버가 «일부러» 안 물어본 갈래다', () => {
    expect(
      staleAssetRowCount([
        { isCoin: true, shownAsset: 5_000_000, fail: { kind: 'server', reason: 'mock_adapter' } },
      ]),
    ).toBe(0)
  })

  it('조회에 성공한 계좌·주식 계좌·금액이 없는 계좌는 세지 않는다', () => {
    expect(
      staleAssetRowCount([
        { isCoin: true, shownAsset: 1_000_000, fail: null },
        { isCoin: false, shownAsset: 1_000_000, fail: failed },
        { isCoin: true, shownAsset: 0, fail: failed },
      ]),
    ).toBe(0)
  })

  it('줄이 없으면 0 이다 — 없는 장애를 만들지 않는다', () => {
    expect(staleAssetRowCount([])).toBe(0)
  })

  it('판정을 베껴 적지 않는다 — 칸이 쓰는 instanceStaleLinkNote 와 한 벌이다', () => {
    const row = { isCoin: true, shownAsset: 1_000_000, fail: failed, instanceId: 7 }
    expect(staleAssetRowCount([row]) === 1).toBe(instanceStaleLinkNote(row) !== null)
  })
})

describe('staleAssetBarNote', () => {
  it('섞인 것이 없으면 아무 말도 하지 않는다 — 탭줄은 종전과 같다', () => {
    expect(staleAssetBarNote(0)).toBeNull()
    expect(staleAssetBarNote(-1)).toBeNull()
    expect(staleAssetBarNote(Number.NaN)).toBeNull()
  })

  it('몇 개인지 밝히고, 탭줄 밑에 «없는» 표를 가리키지 않는다', () => {
    const note = staleAssetBarNote(2) ?? ''
    expect(note).toContain('2개')
    expect(note).toContain('마지막으로 받은 스냅샷')
    expect(note).not.toContain('아래 표')
    expect(note).toContain('통합 대시보드')
  })

  it('사유를 되풀이하지 않는다 — 계좌마다 다르고 툴팁 한 줄에 다 적을 수 없다', () => {
    expect(staleAssetBarNote(3) ?? '').not.toContain(NO_KEYS_NOTE)
  })
})

/**
 * `ᵈʳᵛ-o¹ᵇ³ᵃ` — 「키가 없다」고 말할 때 **어디서 고치는지**가 실재하는 자리인가.
 *
 * ★왜 이 시험이 있나★ 종전 꼬리말은 「인스턴스 설정에서 API 키를 연결해 주세요」였는데
 * PC 에 그 이름의 자리가 **0곳**이었다. 글자만 재던 시험은 그것을 통과시켰다 —
 * 그래서 여기서는 **화면이 그 이름을 실제로 그리는가**까지 소스로 잰다.
 */
describe('ᵈʳᵛ-o¹ᵇ³ᵃ — no_keys 가 가리키는 자리', () => {
  const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')

  it('사실 줄에는 «없는 자리» 이름이 한 글자도 없다', () => {
    expect(NO_KEYS_NOTE).not.toContain('인스턴스 설정')
    // 사실만 말한다 — 할 일은 부르는 화면이 아는 만큼만 붙는다.
    expect(noKeysNote('none')).toBe(NO_KEYS_NOTE)
  })

  it('버튼이 같은 행에 서는 회에는 그 행을 짚는다 — 버튼 글자는 한 벌 그대로다', () => {
    const note = noKeysNote('here')
    expect(note.startsWith(NO_KEYS_NOTE)).toBe(true)
    expect(note).toContain(RELINK_BUTTON_LABEL)
    expect(note).not.toContain('인스턴스 설정')
  })

  it('버튼이 이 화면에 없는 회에는 그 표가 사는 탭·표 이름을 짚는다', () => {
    const note = noKeysNote('dashboard')
    expect(note).toContain(RELINK_TAB_NAME)
    expect(note).toContain(RELINK_TABLE_NAME)
    expect(note).toContain(RELINK_BUTTON_LABEL)
  })

  it('★핵심★ 짚은 탭·표 이름을 PC 화면이 실제로 그린다', () => {
    // 탭줄이 그리는 글자 — `TradingScreen:MAIN_TABS`.
    expect(src('screens/TradingScreen.tsx')).toContain(`label: '${RELINK_TAB_NAME}'`)
    // 그 탭 안의 표 머리글 — `UnifiedDashboard`.
    const dash = src('components/trading/UnifiedDashboard.tsx')
    expect(dash).toContain(RELINK_TABLE_NAME)
    // 그 표가 실제로 그 버튼을 그린다(글자는 `RELINK_BUTTON_LABEL` 한 벌).
    expect(dash).toContain('{RELINK_BUTTON_LABEL}')
  })

  it('★핵심★ 두 화면이 제 자리에 맞는 값을 넘긴다 — 계좌 표는 `here`, 주문창은 `dashboard`', () => {
    const dash = src('components/trading/UnifiedDashboard.tsx')
    // 버튼을 그리는 그 판정 한 벌로 가른다 — 버튼이 안 서는 계좌에 「이 행의 …」라고
    // 하면 종전과 똑같은 거짓말이 된다.
    expect(dash).toContain("}) ? 'here' : 'none',")
    const panel = src('components/trading/CoinOrderPanel.tsx')
    expect(panel).toContain("}) ? 'dashboard' : 'none',")
    // 주문창에는 그 버튼이 없다 — 있으면 `dashboard` 가 아니라 `here` 여야 한다.
    expect(panel).not.toContain('RELINK_BUTTON_LABEL}')
  })

  it('판정을 그대로 태운다 — 칸이 `—` 인 줄도, 지난 숫자가 선 줄도 같은 말을 한다', () => {
    const fail = { kind: 'server', reason: 'no_keys' } as const
    expect(instanceAssetNote({ isCoin: true, fail, relink: 'here' })).toBe(noKeysNote('here'))
    expect(instanceAssetNote({ isCoin: true, fail, relink: 'dashboard' })).toBe(noKeysNote('dashboard'))
    expect(instanceStaleLinkNote({ isCoin: true, shownAsset: 100, fail, relink: 'here' }))
      .toBe(`${STALE_LINK_HEAD} ${noKeysNote('here')}`)
  })
})
