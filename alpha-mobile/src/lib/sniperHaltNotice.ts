/**
 * WILD_SNIPER 가 **스스로 멈췄을 때** 화면이 하는 말.
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁷⁷ 를 세다가 나온 자리) — 추측 0건, 백엔드 소스로 셌다★
 * PC(`WildSniperPanel.tsx`)와 폰(`app/(tabs)/sniper.tsx`)이 **똑같은 코드**로
 * `⚠️ 자동 정지: {snap.halted_reason}` 이라 찍고 있었다. 그 값은 화면 말이 아니라
 * 엔진 내부 토큰이다 — `wild_sniper.py` 가 넣는 값은 셋뿐이다:
 *   · `"daily_loss_limit"`   (`:372`) — `_check_daily_limits()` 에서
 *     `pnl_today <= -abs(daily_loss_limit_usdt)` → 정지 + **`stop(liquidate=True)`**
 *   · `"daily_max_trades"`   (`:380`) — `trades_total >= daily_max_trades` →
 *     정지 + **`stop(liquidate=False)`** (포지션을 청산하지 **않는다**)
 *   · `"start_error: {exc}"` (`:211`) — `start()` 가 거래소 연결 실패를 밖으로
 *     던지지 않고 삼킨 갈래. 뒤에 ccxt 예외 원문이 그대로 붙는다.
 * 그래서 고객 화면에는 `⚠️ 자동 정지: daily_loss_limit` 또는
 * `⚠️ 자동 정지: start_error: binance {"code":-2015,"msg":"Invalid API-key, IP, ..."}`
 * 가 그대로 떴다 — 무슨 일이 일어났는지도, 지금 무엇을 확인해야 하는지도 없었다.
 *
 * 특히 두 정지는 **포지션을 다르게 남긴다**(위 `liquidate` 인자). 같은 문장으로
 * 뭉뚱그리면 고객은 거래소에 열려 있는 포지션을 모른 채 자리를 뜬다.
 *
 * ★2026-09-06 추가(BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ)★ 여기에 하나가 더 온다 — `"user_stopped"`.
 * 엔진은 이 값을 쓰지 않는다. 백엔드 정지 라우트(`routes/sniper.py`
 * `_USER_STOP_REASON`)가 **사람이 직접 끈 것**도 기록에 남기면서 넣는 값이라,
 * 「가동 중」 스냅샷에는 나타나지 않고 서버가 재시작된 뒤의 「마지막으로 멈췄던
 * 사유」에서만 보인다. 이것이 없던 동안에는 「내가 껐다」와 「한 번도 안 켰다」가
 * 화면에서 똑같이 **아무 말 없음** 이었다 — 그래서 청산하지 못하고 남은 포지션도
 * 정지 응답 한 번으로만 알려 주고 사라졌다.
 *
 * ★2026-09-07 추가(BACKLOG 조각 36 이 세고 안 고친 자리)★ 사유는 봇만 넣는 것이
 * 아니다 — **봇 밖에서 봇을 멈추는 자리**가 네 곳 더 있고, 그 값이 전부 여기로 온다:
 *   · `"instance_stopped"` / `"instance_paused"` — 고객이 «계좌» 에서 [정지]/[일시정지]
 *     를 누른 것(`instance_manager.halt_sniper_for_instance`, `liquidate=False`).
 *   · `"account_locked"`   — 이용 기간 만료·어드민 정지로 계정이 잠긴 것
 *     (`license_service` → `halt_sniper_sync`). 고객은 아무것도 누른 적이 없다.
 *   · `"account_deleted"`  — 본인 탈퇴(`routes/auth.py`).
 * 이것들이 「모르는 사유」로 흘러 **「봇이 스스로 멈췄습니다 · account_locked」** 로
 * 떴다 — ★사실이 아닌 문장★ 이다(봇은 스스로 멈추지 않았다). 고객은 한도에 닿은 줄
 * 알고 거래소를 뒤지다가, 정작 다음에 할 일(결제·계좌 다시 켜기)을 못 찾았다.
 *
 * ★모르면 지어내지 않는다(§178)★ 화면이 아는 사유가 아니면 뜻을 지어내지 않고
 * 봇이 남긴 값을 `raw` 로 그대로 넘긴다. 한도 수치도 스냅샷이 실제로 실어 준
 * 값(`SniperConfig.to_dict()`)일 때만 적는다.
 */
import { sniperPriceText, sniperQuoteCurrency } from './sniperPriceText'

export interface SniperHaltSnapshot {
  halted_reason?: string | null
  config?: {
    quote_currency?: string | null
    daily_loss_limit_usdt?: number | null
    daily_max_trades?: number | null
  } | null
}

export interface SniperHaltNotice {
  /** 무슨 일이 일어났는지 — 한 줄. */
  title: string
  /** 지금 무엇을 확인해야 하는지. 말할 것이 없으면 `null`(빈 줄을 그리지 않는다). */
  detail: string | null
  /** 봇이 남긴 원문 — 화면 말로 옮길 수 없는 부분만. 없으면 `null`. */
  raw: string | null
}

/**
 * 다시 시작하면 오늘 집계가 0 부터 다시 세어진다.
 *
 * ★소스로 확인했다★ `SniperRegistry.start()` 는 가동 중이 아니면 `WildSniperBot` 을
 * **새로 만들어** 레지스트리에 덮어쓴다(`wild_sniper.py` `SniperRegistry.start`).
 * 새 봇의 `self.stats = SniperStats()` 는 전부 0 이다. 그리고 자정 리셋
 * (`_midnight_reset_loop`)은 `while self._running` 이라 **멈춘 동안에는 돌지 않는다.**
 * 즉 「다시 시작」은 한도를 그만큼 다시 여는 일이다 — 고객이 알아야 한다.
 *
 * ★2026-09-27 · 같이 0 이 되는 칸이 하나 더 있었는데 이 고지가 말하지 않았다★
 * 위 `SniperStats()` 에는 `signals_today`·`signal_symbols_today` 도 들어 있다
 * (`wild_sniper.py` — 앞 조각들이 만든 칸이다). 그래서 낮에 [정지]→[시작] 한 고객의
 * 패널은 「🔔 신호 포착 0회」로 돌아가는데(`sniperSignalsTodayNote`), 이 고지는
 * 「거래 수와 PnL」 두 칸만 말해서 **고객이 그것을 예상할 수 없었다.**
 * ★그 봇은 주문을 안 낸다★ 이 판(v9 LEGAL)에서 `trades_total`·`pnl_today` 는 구조적으로
 * 매일 0 이므로(`_try_entry` 는 알림만 보낸다), 고객이 다시 시작하고 **눈으로 달라진
 * 것을 보는 칸은 사실 「신호 포착」 하나**다. 그 칸을 고지에 넣는다.
 * ★종전 한 문장은 한 글자도 안 바꿨다★ 여러 갈래가 함께 쓰는 글자라 뒤에 한 문장을
 * 덧붙였다 — 종전 시험이 못 박은 말(「한도도 그만큼 다시 열립니다」)은 그대로다.
 * ★신호가 «사라진다» 고 말하지 않는다(§178)★ 0 으로 돌아가는 것은 **셈**이고,
 * 잡힌 신호 자체는 알림으로 이미 남아 있다(`wild_sniper._notify` 가 텔레그램·푸시보다
 * **먼저** 앱 알림 행을 적는다 — 셈을 비우는 것과 그 행을 지우는 것은 다른 일이고,
 * 지우는 코드는 없다). 그래서 「지워지지 않습니다」까지만 적는다 — 어느 화면에서
 * 보라고는 **가리키지 않았다**: 그 자리의 이름이 PC(「알림함」)와 폰(「알림」)에서
 * 갈리는데 이 파일은 두 기기가 **글자까지 같은 한 벌**이다(없는 이름을 가리키지 않는다).
 */
const RESTART_NOTE =
  '다시 시작하면 오늘 거래 수와 오늘 PnL 이 0 부터 다시 세어집니다 — 한도도 그만큼 다시 열립니다.' +
  ' 「신호 포착」 횟수도 같이 0 으로 돌아가 다시 시작한 시각부터 새로 셉니다 —' +
  ' 그 앞에 받은 신호 알림은 지워지지 않습니다.'

/** 한도 수치는 스냅샷이 실제로 준 값일 때만 적는다. */
function lossLimitText(snap: SniperHaltSnapshot | null | undefined): string | null {
  const v = snap?.config?.daily_loss_limit_usdt
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null
  const quote = sniperQuoteCurrency(snap)
  const amount = sniperPriceText(Math.abs(v))
  return quote ? `${amount} ${quote}` : amount
}

function tradeLimitText(snap: SniperHaltSnapshot | null | undefined): string | null {
  const v = snap?.config?.daily_max_trades
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null
  return `${Math.trunc(v).toLocaleString()}회`
}

/**
 * 정지 사유 → 고객이 읽는 말.
 *
 * 멈추지 않았으면(`halted_reason` 이 없거나 공백) `null` — 배너를 그리지 않는다.
 */
export function sniperHaltNotice(
  snap: SniperHaltSnapshot | null | undefined,
): SniperHaltNotice | null {
  const raw = typeof snap?.halted_reason === 'string' ? snap.halted_reason.trim() : ''
  if (!raw) return null

  if (raw === 'daily_loss_limit') {
    const limit = lossLimitText(snap)
    return {
      title: `오늘 손실이 일일 손실 한도에 닿아 봇이 스스로 멈췄습니다${limit ? ` (한도 ${limit})` : ''}.`,
      // ★청산을 해냈다고 단정하지 않는다★ 엔진은 청산을 «시도»한다 —
      // `_close_position()` 은 거래소 매도 실패를 삼키고 포지션을 되돌려 놓는다.
      detail:
        '멈추면서 보유 포지션을 시장가로 청산하려 했습니다 — 아래 「진행 포지션」에 아직 남아 있으면 ' +
        `청산되지 않은 것이니 거래소에서 직접 확인하세요. ${RESTART_NOTE}`,
      raw: null,
    }
  }

  if (raw === 'daily_max_trades') {
    const limit = tradeLimitText(snap)
    return {
      title: `오늘 거래 횟수가 일일 최대 거래 수에 닿아 봇이 스스로 멈췄습니다${limit ? ` (한도 ${limit})` : ''}.`,
      detail:
        '이 정지는 보유 포지션을 청산하지 않습니다 — 아래 「진행 포지션」에 남아 있으면 ' +
        `거래소에 그대로 열려 있습니다. ${RESTART_NOTE}`,
      raw: null,
    }
  }

  if (raw.startsWith('start_error:')) {
    const detailRaw = raw.slice('start_error:'.length).trim()
    return {
      title: '봇이 시작되지 못했습니다 — 거래소에 연결하는 단계에서 멈췄습니다.',
      detail: 'API 키·주문 권한·거래소 IP 허용 목록을 확인한 뒤 다시 시작하세요.',
      // 거래소가 준 답은 그대로 넘긴다(-2015 같은 코드가 원인을 가른다).
      raw: detailRaw || null,
    }
  }

  // ★시작하다 끊긴 자리★ 봇이 판단해서 멈춘 것도, [정지] 요청도, 서버가 죽은 것도
  // 아니다. `start()` 는 데몬 task 를 만들기 전에 거래소 연결·알림·고아주문 정리를
  // await 하는데, 그 사이 요청이 끊기면(연결 끊김·종료 신호) 「가동 중」 표시만
  // 남는다. 그 봇은 한 종목도 스캔하지 않았고 주문도 못 냈다 — 매수·매도는 전부
  // 데몬 task 안에서만 일어난다. 다음에 할 일이 다르다: 확인할 것 없이 다시 [시작].
  if (raw === 'start_aborted') {
    return {
      title: '봇이 시작되다 끊겨 뜨지 못했습니다 — 스스로 멈춘 것도, [정지] 요청도 아닙니다.',
      // ★있지도 않은 위험을 말하지 않는다★ 뜨지 못한 가동이라 이번에 생긴 포지션은
      // 없다. 다만 «지난» 가동이 남긴 것까지 없다고는 말하지 않는다.
      detail:
        '데몬이 뜨기 전에 끊긴 자리라 종목을 스캔하지도, 주문을 내지도 않았습니다 — ' +
        '이번 가동으로 거래소에 생긴 포지션은 없습니다. 그대로 다시 [시작] 하세요.',
      raw: null,
    }
  }

  // ★사람이 «직접» 끈 것★ 「스스로 멈췄습니다」로 뭉뚱그리면 고객은 봇이 한도에
  // 닿았다고 읽는다. 정지 요청으로 멈춘 것과는 다음에 할 일이 다르다.
  if (raw === 'user_stopped') {
    return {
      title: '봇이 스스로 멈춘 것이 아니라, [정지] 요청으로 멈췄습니다.',
      // ★청산됐다고 단정하지 않는다★ 정지는 청산 없이도 할 수 있고, 청산을
      // 요청했어도 거래소 매도가 실패하면 포지션이 그대로 남는다.
      detail:
        '멈출 때 남아 있던 포지션이 아래에 적혀 있으면 청산되지 않은 것이니 ' +
        `거래소에서 직접 확인하세요. ${RESTART_NOTE}`,
      raw: null,
    }
  }

  // ★계좌 쪽에서 멈춘 것★ 고객이 «스나이퍼» 화면이 아니라 «계좌» 에서
  // [정지]/[일시정지] 를 누르면 봇도 함께 멈춘다
  // (`instance_manager.halt_sniper_for_instance` → `instance_stopped`/`instance_paused`).
  // 이것을 「봇이 스스로 멈췄습니다」로 뭉뚱그리면 고객은 한도에 닿은 줄 알고
  // 거래소를 뒤진다. 그리고 ★계좌를 다시 켜도 봇은 따라 켜지지 않는다★ —
  // `sniper_registry.start()` 를 부르는 곳은 스나이퍼 시작 라우트 하나뿐이고
  // (`routes/sniper.py` `start_bot`), 계좌 재개(`resume_instance_strategies`)는
  // 예약매매 전략만 되돌린다. 그 사실을 말해 주지 않으면 고객은 계좌를 다시 켜 놓고
  // 봇도 함께 도는 줄 안다.
  if (raw === 'instance_stopped' || raw === 'instance_paused') {
    const button = raw === 'instance_paused' ? '[일시정지]' : '[정지]'
    return {
      title: `이 계좌를 ${button} 하면서 봇도 함께 멈췄습니다 — 봇이 한도에 닿아 스스로 멈춘 것이 아닙니다.`,
      // ★청산하지 않는 갈래다★ `halt_sniper_for_instance` 는 `liquidate=False` 로
      // 멈춘다 — 계좌를 멈추라는 말은 "더 사고팔지 마라" 이지 "지금 시장가로 팔아라"
      // 가 아니다. 그래서 포지션은 거래소에 그대로 남는다.
      detail:
        '이 정지는 보유 포지션을 청산하지 않습니다 — 아래 「진행 포지션」에 남아 있으면 ' +
        '거래소에 그대로 열려 있습니다. 계좌를 다시 켜도 봇은 따라 켜지지 않으니, ' +
        `봇을 다시 돌리려면 이 화면에서 직접 [시작] 하세요. ${RESTART_NOTE}`,
      raw: null,
    }
  }

  // ★계정이 «잠겨» 함께 멈춘 것★ 이용 기간 만료 또는 어드민 정지다
  // (`license_service` → `halt_sniper_sync(reason=account_locked)`). 봇이 판단해서
  // 멈춘 것이 아니고, [정지] 요청도 아니다 — 고객은 아무것도 누른 적이 없다.
  // 여기서 「스스로 멈췄습니다」라고 적으면 고객은 한도에 닿은 줄 알고 거래소를
  // 뒤지다가, 정작 ★결제·정지 해제라는 다음에 할 일★ 을 못 찾는다.
  if (raw === 'account_locked') {
    return {
      title:
        '이용 기간이 끝났거나 계정이 정지되어, 계정이 잠기면서 봇이 함께 멈췄습니다 — ' +
        '봇이 스스로 멈춘 것도, [정지] 요청도 아닙니다.',
      // ★어느 쪽인지는 모른다★ 백엔드는 만료와 어드민 정지에 «같은» 값을 남긴다
      //   (`SNIPER_HALT_ACCOUNT_LOCKED`). 둘 중 하나를 골라 적으면 지어내는 것이다.
      // ★다시 시작할 수 «없다» 고는 말하지 않는다★ 시작 라우트에 이용 기간을 보는
      //   관문은 없다(소스로 셌다 — `start_bot` 은 소유권과 API 키만 본다).
      //   막힌다고 적었다가 실제로 켜지면 그것도 거짓이다.
      detail:
        '이 정지는 보유 포지션을 청산하지 않습니다 — 아래 「진행 포지션」에 남아 있으면 ' +
        '거래소에 그대로 열려 있습니다. 이용 기간을 연장하거나 정지 사유를 확인한 뒤 ' +
        `다시 시작하세요. ${RESTART_NOTE}`,
      raw: null,
    }
  }

  // ★탈퇴로 계정이 사라지면서 멈춘 것★ (`routes/auth.py` → `account_deleted`)
  // 잠금과 달리 되돌아오지 않는다. 그래서 「다시 시작」을 말하지 않고, 거래소에
  // 남은 실자금만 말한다 — ★계정을 지워도 거래소의 포지션과 미체결 주문은
  // 사라지지 않는다.★ 화면의 「진행 포지션」 목록도 함께 사라지므로 그것을
  // 보라고 하지 않는다.
  if (raw === 'account_deleted') {
    return {
      title: '회원 탈퇴로 계정이 사라지면서 봇이 함께 멈췄습니다 — 봇이 스스로 멈춘 것이 아닙니다.',
      detail:
        '이 정지는 보유 포지션을 청산하지 않습니다 — 멈출 때 열려 있던 포지션과 미체결 ' +
        '주문은 거래소에 그대로 남습니다. 계정을 지워도 거래소의 자산은 사라지지 않으니 ' +
        '거래소에 직접 접속해 확인하세요.',
      raw: null,
    }
  }

  // ★돌던 중에 서버가 내려간 것★ 이것은 봇이 «판단해서» 멈춘 것이 아니다.
  // 백엔드가 넣는 값이며(`routes/sniper.py` `_SERVER_RESTART_REASON`), 「가동 중」
  // 스냅샷에는 나타나지 않는다 — 서버가 바뀐 뒤의 「마지막 기록」에서만 보인다.
  // 이 갈래에서는 **청산이 일어나지 않는다** — 프로세스가 죽는 순간이라 봇이
  // 아무 주문도 내지 못한다. 그때 열려 있던 포지션은 거래소에 그대로 남는다.
  if (raw === 'server_restarted') {
    return {
      title: '봇이 돌던 중에 서버가 다시 시작되면서 내려갔습니다 — 스스로 멈춘 것도, [정지] 요청도 아닙니다.',
      // ★무엇이 남았는지는 모른다★ 기록할 겨를 없이 프로세스가 끝난 자리라
      // 「진행 포지션」도 남지 않는다. 없다고 말하지 않고, 확인하라고 말한다.
      detail:
        '이때는 청산이 일어나지 않습니다 — 내려갈 때 열려 있던 포지션이 거래소에 그대로 남아 ' +
        `있을 수 있고, 화면에는 그 목록이 남지 않습니다. 거래소에서 직접 확인한 뒤 다시 시작하세요. ${RESTART_NOTE}`,
      raw: null,
    }
  }

  // ★뜻을 지어내지 않는다(§178)★ 아는 사유가 아니면 봇이 남긴 값을 그대로 보여 준다.
  return {
    title: '봇이 스스로 멈췄습니다.',
    detail: '화면이 아는 사유가 아니라, 봇이 남긴 값을 그대로 적습니다.',
    raw,
  }
}
