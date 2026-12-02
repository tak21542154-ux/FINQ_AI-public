import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest'
import { sniperHaltNotice } from './sniperHaltNotice'

/** 고치기 전 두 화면이 쓰던 한 벌 — 이 테스트가 무엇이 달라졌는지 못박는다. */
const oldBanner = (reason: string) => `⚠️ 자동 정지: ${reason}`

describe('sniperHaltNotice — 엔진 내부 토큰을 고객 화면에 그대로 찍지 않는다', () => {
  it('멈추지 않았으면 아무것도 그리지 않는다', () => {
    expect(sniperHaltNotice(null)).toBeNull()
    expect(sniperHaltNotice(undefined)).toBeNull()
    expect(sniperHaltNotice({})).toBeNull()
    expect(sniperHaltNotice({ halted_reason: null })).toBeNull()
    expect(sniperHaltNotice({ halted_reason: '   ' })).toBeNull()
  })

  it('일일 손실 한도 — 옛 화면은 `daily_loss_limit` 이라 적었다', () => {
    expect(oldBanner('daily_loss_limit')).toBe('⚠️ 자동 정지: daily_loss_limit')
    const n = sniperHaltNotice({ halted_reason: 'daily_loss_limit' })!
    expect(n.title).toContain('일일 손실 한도')
    expect(n.raw).toBeNull()
    // 청산을 «해냈다» 고 단정하지 않는다 — 엔진은 시도만 한다.
    expect(n.detail).toContain('청산하려 했습니다')
    expect(n.detail).toContain('진행 포지션')
  })

  it('일일 최대 거래 수 — 이쪽은 청산하지 않는다는 것을 갈라 적는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'daily_max_trades' })!
    expect(n.title).toContain('일일 최대 거래 수')
    expect(n.detail).toContain('청산하지 않습니다')
    expect(n.raw).toBeNull()
  })

  it('두 정지가 포지션을 다르게 남기는 것이 문장으로 갈린다', () => {
    const loss = sniperHaltNotice({ halted_reason: 'daily_loss_limit' })!
    const trades = sniperHaltNotice({ halted_reason: 'daily_max_trades' })!
    expect(loss.detail).not.toBe(trades.detail)
  })

  it('다시 시작하면 오늘 집계가 0 부터 다시 세어진다는 것을 알린다', () => {
    // `SniperRegistry.start()` 는 멈춘 봇을 새로 만든다 → `SniperStats()` 전부 0.
    for (const r of ['daily_loss_limit', 'daily_max_trades']) {
      expect(sniperHaltNotice({ halted_reason: r })!.detail).toContain('한도도 그만큼 다시 열립니다')
    }
  })
})

describe('한도 수치는 스냅샷이 실제로 준 값일 때만 적는다(§178)', () => {
  it('손실 한도는 견적 통화와 함께 적는다', () => {
    const n = sniperHaltNotice({
      halted_reason: 'daily_loss_limit',
      config: { quote_currency: 'USDT', daily_loss_limit_usdt: 100 },
    })!
    expect(n.title).toContain('(한도 100 USDT)')
  })

  it('통화를 모르면 금액만 적는다 — 틀린 통화를 적지 않는다', () => {
    const n = sniperHaltNotice({
      halted_reason: 'daily_loss_limit',
      config: { daily_loss_limit_usdt: 250.5 },
    })!
    expect(n.title).toContain('(한도 250.5)')
    expect(n.title).not.toContain('USDT')
  })

  it('통화를 바꾼 고객에게 USDT 라 적지 않는다', () => {
    const n = sniperHaltNotice({
      halted_reason: 'daily_loss_limit',
      config: { quote_currency: 'BUSD', daily_loss_limit_usdt: 100 },
    })!
    expect(n.title).toContain('(한도 100 BUSD)')
  })

  it('한도를 안 실어 줬으면 수치를 지어내지 않는다', () => {
    for (const config of [undefined, null, {}, { daily_loss_limit_usdt: 0 }, { daily_loss_limit_usdt: Number.NaN }]) {
      const n = sniperHaltNotice({ halted_reason: 'daily_loss_limit', config: config as never })!
      expect(n.title).not.toContain('한도 ')
    }
  })

  it('거래 수 한도는 회 단위로 적는다', () => {
    const n = sniperHaltNotice({
      halted_reason: 'daily_max_trades',
      config: { daily_max_trades: 50 },
    })!
    expect(n.title).toContain('(한도 50회)')
    const none = sniperHaltNotice({ halted_reason: 'daily_max_trades', config: {} })!
    expect(none.title).not.toContain('한도 ')
  })
})

describe('start_error — 거래소가 준 원문을 감추지 않는다', () => {
  it('옛 화면은 ccxt 예외를 그대로 배너에 찍었다', () => {
    const reason = 'start_error: binance {"code":-2015,"msg":"Invalid API-key, IP, or permissions for action."}'
    expect(oldBanner(reason)).toContain('start_error: binance')

    const n = sniperHaltNotice({ halted_reason: reason })!
    expect(n.title).toContain('시작되지 못했습니다')
    expect(n.detail).toContain('IP 허용 목록')
    // 원인을 가르는 것은 거래소 코드다 — 지우지 않고 따로 보여 준다.
    expect(n.raw).toBe('binance {"code":-2015,"msg":"Invalid API-key, IP, or permissions for action."}')
    expect(n.title).not.toContain('start_error')
  })

  it('원문이 비어 있으면 빈 줄을 그리지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'start_error:' })!
    expect(n.raw).toBeNull()
  })
})

describe('모르는 사유는 뜻을 지어내지 않는다(§178)', () => {
  it('봇이 남긴 값을 그대로 넘긴다', () => {
    const n = sniperHaltNotice({ halted_reason: 'some_future_reason' })!
    expect(n.title).toBe('봇이 스스로 멈췄습니다.')
    expect(n.raw).toBe('some_future_reason')
    expect(n.detail).toContain('봇이 남긴 값을 그대로')
  })
})


// ─────────────────────────────────────────────────────────────────────────────
// ★사본이 또 갈리지 않게★ PC(`alpha-desktop`)에 같은 파일이 한 벌 있다.
// 조각 21·22 가 가격·수량에서 겪은 것과 같다 — 한쪽만 고치면 같은 정지 사유가
// 화면마다 다르게 읽힌다. 두 파일의 **판정 규칙**이 같은지 소스로 대조한다.
describe('PC 사본과 갈리지 않는다', () => {
  const desktopSrc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/sniperHaltNotice.ts'),
    'utf-8',
  );

  it('같은 함수가 PC 에도 그대로 있다', () => {
    expect(desktopSrc).toContain('export function sniperHaltNotice');
  });

  it('아는 사유 세 갈래가 같다', () => {
    expect(desktopSrc).toContain("raw === 'daily_loss_limit'");
    expect(desktopSrc).toContain("raw === 'daily_max_trades'");
    expect(desktopSrc).toContain("raw.startsWith('start_error:')");
  });

  it('사람이 직접 끈 갈래도 PC 에 그대로 있다', () => {
    expect(desktopSrc).toContain("raw === 'user_stopped'");
    expect(desktopSrc).toContain('스스로 멈춘 것이 아니라');
  });

  it('봇 밖에서 멈춘 네 갈래도 PC 에 그대로 있다', () => {
    expect(desktopSrc).toContain("raw === 'instance_stopped' || raw === 'instance_paused'");
    expect(desktopSrc).toContain("raw === 'account_locked'");
    expect(desktopSrc).toContain("raw === 'account_deleted'");
    expect(desktopSrc).toContain('계좌를 다시 켜도 봇은 따라 켜지지 않으니');
  });

  it('포지션을 다르게 남긴다는 문장이 갈려 있다', () => {
    expect(desktopSrc).toContain('청산하려 했습니다');
    expect(desktopSrc).toContain('이 정지는 보유 포지션을 청산하지 않습니다');
  });

  it('재시작 고지가 같은 한 벌이다', () => {
    expect(desktopSrc).toContain('한도도 그만큼 다시 열립니다');
  });
});

// ★사람이 «직접» 끈 것★ (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ)
// 백엔드 정지 라우트가 `user_stopped` 를 남기기 시작했다. 이것을 「모르는 사유」로
// 흘려보내면 화면이 「봇이 스스로 멈췄습니다」라고 적는다 — 고객은 봇이 한도에
// 닿은 줄로 읽는다. 실제로는 사람이 끈 것이고, 다음에 할 일이 다르다.
describe('사람이 직접 끈 것은 자기정지와 갈라 말한다', () => {
  it('스스로 멈춘 것이 아니라고 분명히 적는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'user_stopped' })!;
    expect(n.title).toContain('스스로 멈춘 것이 아니라');
    expect(n.title).not.toContain('한도');
    expect(n.raw).toBeNull();
  });

  it('청산됐다고 단정하지 않는다 — 남은 포지션을 확인하라고만 한다', () => {
    const n = sniperHaltNotice({ halted_reason: 'user_stopped' })!;
    expect(n.detail).toContain('청산되지 않은 것이니');
    expect(n.detail).not.toContain('청산했습니다');
  });

  it('다시 시작하면 한도가 다시 열린다는 고지는 여기에도 붙는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'user_stopped' })!;
    expect(n.detail).toContain('한도도 그만큼 다시 열립니다');
  });

  it('앞뒤 공백이 있어도 같은 갈래로 읽는다', () => {
    expect(sniperHaltNotice({ halted_reason: '  user_stopped  ' })!.raw).toBeNull();
  });

  it('엔진 토큰을 그대로 찍던 옛 화면으로 돌아가지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'user_stopped' })!;
    expect(n.title).not.toBe(oldBanner('user_stopped'));
    expect(`${n.title}${n.detail}`).not.toContain('user_stopped');
  });
});


// ── 돌던 중에 서버가 내려간 것 (BACKLOG ⓐ-2‴ᵖᶜ⁷⁹ᵈ 남은 조각 ⓐ) ───────────────
// 백엔드가 「가동 중」 표식만 남은 행을 `server_restarted` 로 되읽어 준다
// (`routes/sniper.py` `_read_lost_run`). 이 갈래에서는 청산이 일어나지 않는다.
describe('sniperHaltNotice — 돌던 중 서버가 내려감', () => {
  it('봇이 스스로 멈췄다고 말하지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'server_restarted' })!
    expect(n.title).toContain('서버가 다시 시작되면서 내려갔습니다')
    expect(n.title).not.toContain('스스로 멈췄습니다.')
  })

  it('★청산됐다고도, 포지션이 없다고도 말하지 않는다★', () => {
    const n = sniperHaltNotice({ halted_reason: 'server_restarted' })!
    expect(n.detail).toContain('청산이 일어나지 않습니다')
    expect(n.detail).toContain('거래소에서 직접 확인')
    expect(n.detail).not.toContain('청산했습니다')
  })

  it('다시 시작하면 한도가 다시 열린다는 고지는 여기에도 붙는다', () => {
    expect(sniperHaltNotice({ halted_reason: 'server_restarted' })!.detail).toContain(
      '한도도 그만큼 다시 열립니다',
    )
  })

  it('엔진 토큰을 그대로 찍지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'server_restarted' })!
    expect(`${n.title}${n.detail}`).not.toContain('server_restarted')
    expect(n.raw).toBeNull()
  })

  it('한도 수치를 지어내지 않는다 — 그때의 설정은 프로세스와 함께 사라졌다', () => {
    const n = sniperHaltNotice({ halted_reason: 'server_restarted', config: null })!
    expect(n.title).not.toContain('한도')
  })
})


// ── 시작하다 끊긴 봇 (BACKLOG ⓞ-2ᵇ 남은 조각) ─────────────────────────────────
// 백엔드가 새 사유 `start_aborted` 를 낸다. `start()` 가 데몬 task 를 만들기 전에
// 요청이 끊기면(연결 끊김·종료 신호) 「가동 중」 표시만 남던 봇이다. 이것을
// 「모르는 사유」로 흘려보내면 화면이 「봇이 스스로 멈췄습니다 · start_aborted」라
// 적는다 — 고객은 봇이 한도에 닿아 멈춘 줄로 읽고 거래소를 뒤진다. 실제로는
// 한 종목도 스캔하지 않았고 주문도 나가지 않았다.
describe('시작하다 끊긴 것은 자기정지·정지요청·서버다운과 갈라 말한다', () => {
  it('스스로 멈춘 것도 [정지] 요청도 아니라고 분명히 적는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'start_aborted' })!
    expect(n.title).toContain('시작되다 끊겨')
    expect(n.title).not.toContain('한도')
    expect(n.raw).toBeNull()
  })

  it('있지도 않은 위험을 말하지 않는다 — 이번 가동으로 생긴 포지션은 없다', () => {
    const n = sniperHaltNotice({ halted_reason: 'start_aborted' })!
    expect(n.detail).toContain('주문을 내지도 않았습니다')
    expect(n.detail).toContain('다시 [시작]')
    // 서버가 내려간 갈래의 「거래소에 그대로 남아 있을 수 있다」와 섞지 않는다.
    expect(n.detail).not.toContain('그대로 남아')
  })

  it('«지난» 가동이 남긴 포지션까지 없다고는 말하지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'start_aborted' })!
    expect(n.detail).toContain('이번 가동으로')
  })

  it('앞뒤 공백이 있어도 같은 갈래로 읽는다', () => {
    expect(sniperHaltNotice({ halted_reason: '  start_aborted  ' })!.raw).toBeNull()
  })

  it('엔진 토큰을 그대로 찍던 옛 화면으로 돌아가지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'start_aborted' })!
    expect(n.title).not.toBe(oldBanner('start_aborted'))
    expect(`${n.title}${n.detail}`).not.toContain('start_aborted')
  })

  it('거래소 연결에 실패한 start_error 와 다른 말을 한다', () => {
    const aborted = sniperHaltNotice({ halted_reason: 'start_aborted' })!
    const failed = sniperHaltNotice({ halted_reason: 'start_error: binance -2015' })!
    expect(aborted.title).not.toBe(failed.title)
    // API 키를 확인하라는 말은 여기에 붙으면 안 된다 — 키 문제가 아니다.
    expect(aborted.detail).not.toContain('API 키')
  })
})

// ★봇 «밖»에서 멈춘 네 갈래★ (BACKLOG 조각 36 이 세고 안 고친 자리 → 조각 37)
// 계좌 [정지]/[일시정지] · 계정 잠금(만료·어드민 정지) · 탈퇴. 이것들이 「모르는
// 사유」로 흘러 「봇이 스스로 멈췄습니다 · account_locked」로 떴다 — 봇은 스스로
// 멈추지 않았으므로 ★사실이 아닌 문장★ 이었다.
describe('봇 밖에서 멈춘 것은 자기정지와 갈라 말한다', () => {
  const OUTSIDE = ['instance_stopped', 'instance_paused', 'account_locked', 'account_deleted'];

  it('네 갈래 모두 「스스로 멈췄습니다」라고 말하지 않는다', () => {
    for (const reason of OUTSIDE) {
      const n = sniperHaltNotice({ halted_reason: reason })!;
      expect(n.title).not.toBe('봇이 스스로 멈췄습니다.');
      // ★말투가 아니라 «사실» 을 못박는다★ 어느 갈래도 「스스로 멈췄습니다」라고
      // 단정하지 않고, 반드시 그것을 «부정하는» 말이 들어간다.
      expect(n.title).not.toContain('스스로 멈췄습니다');
      expect(n.title).toContain('스스로 멈춘 것');
    }
  });

  it('네 갈래 모두 엔진 토큰을 화면에 찍지 않는다', () => {
    for (const reason of OUTSIDE) {
      const n = sniperHaltNotice({ halted_reason: reason })!;
      expect(n.raw).toBeNull();
      expect(n.title).not.toBe(oldBanner(reason));
      expect(`${n.title}${n.detail}`).not.toContain(reason);
    }
  });

  it('네 갈래 모두 청산했다고 말하지 않는다 — 전부 liquidate=false 다', () => {
    for (const reason of OUTSIDE) {
      const n = sniperHaltNotice({ halted_reason: reason })!;
      expect(n.detail).toContain('청산하지 않습니다');
      expect(n.detail).not.toContain('청산했습니다');
    }
  });

  it('앞뒤 공백이 있어도 같은 갈래로 읽는다', () => {
    for (const reason of OUTSIDE) {
      expect(sniperHaltNotice({ halted_reason: `  ${reason}  ` })!.raw).toBeNull();
    }
  });

  it('계좌 [정지] — 계좌를 다시 켜도 봇은 따라 켜지지 않는 것을 알린다', () => {
    // `sniper_registry.start()` 를 부르는 곳은 스나이퍼 시작 라우트 하나뿐이고,
    // 계좌 재개는 예약매매 전략만 되돌린다(백엔드 소스로 셌다).
    const n = sniperHaltNotice({ halted_reason: 'instance_stopped' })!;
    expect(n.title).toContain('[정지]');
    expect(n.detail).toContain('계좌를 다시 켜도 봇은 따라 켜지지 않으니');
    expect(n.detail).toContain('직접 [시작]');
  });

  it('계좌 [일시정지] — 고객이 «누른 버튼» 이름을 그대로 쓴다', () => {
    const n = sniperHaltNotice({ halted_reason: 'instance_paused' })!;
    expect(n.title).toContain('[일시정지]');
    expect(n.title).not.toContain('[정지] 하면서');
  });

  it('계정 잠금 — 만료·어드민 정지 중 어느 쪽인지 지어내지 않는다', () => {
    // 백엔드는 둘에 «같은» 값(account_locked)을 남긴다 — 하나를 골라 적으면 거짓이다.
    const n = sniperHaltNotice({ halted_reason: 'account_locked' })!;
    expect(n.title).toContain('이용 기간이 끝났거나');
    expect(n.title).toContain('계정이 정지되어');
  });

  it('계정 잠금 — 다시 시작할 수 «없다» 고 단정하지 않는다', () => {
    // 시작 라우트에 이용 기간 관문은 없다(`start_bot` 은 소유권·API 키만 본다).
    const n = sniperHaltNotice({ halted_reason: 'account_locked' })!;
    expect(n.detail).not.toContain('다시 시작할 수 없습니다');
    expect(n.detail).toContain('이용 기간을 연장하거나');
  });

  it('탈퇴 — 다시 시작을 권하지 않고, 거래소에 남은 실자금을 말한다', () => {
    // 잠금은 결제하면 돌아오지만 탈퇴는 돌아오지 않는다.
    const n = sniperHaltNotice({ halted_reason: 'account_deleted' })!;
    expect(n.detail).not.toContain('다시 시작');
    expect(n.detail).not.toContain('한도도 그만큼 다시 열립니다');
    expect(n.detail).toContain('거래소에 직접 접속해 확인하세요');
  });

  it('탈퇴 — 함께 사라지는 화면의 「진행 포지션」을 보라고 하지 않는다', () => {
    const n = sniperHaltNotice({ halted_reason: 'account_deleted' })!;
    expect(n.detail).not.toContain('진행 포지션');
  });

  it('잠금과 탈퇴를 같은 문장으로 뭉뚱그리지 않는다', () => {
    const locked = sniperHaltNotice({ halted_reason: 'account_locked' })!;
    const deleted = sniperHaltNotice({ halted_reason: 'account_deleted' })!;
    expect(locked.title).not.toBe(deleted.title);
    expect(locked.detail).not.toBe(deleted.detail);
  });

  it('모르는 사유 갈래는 그대로 남아 있다(§178)', () => {
    const n = sniperHaltNotice({ halted_reason: 'some_future_reason' })!;
    expect(n.raw).toBe('some_future_reason');
  });
});

// ── 「다시 시작하면 0 부터」 고지에 «신호 포착» 이 빠져 있었다 (2026-09-27) ──────────
//
// ★근거★ `SniperRegistry.start()` 가 멈춘 봇을 **새로 만들고**(`bot = WildSniperBot(...)`)
//  새 봇의 `self.stats = SniperStats()` 에는 `signals_today`·`signal_symbols_today` 도
//  들어 있다. 그래서 낮에 [정지]→[시작] 한 고객의 패널은 「🔔 신호 포착 0회」로
//  돌아가는데, 이 고지는 「거래 수와 PnL」 두 칸만 말했다.
//  그리고 이 판(v9 LEGAL)에서 그 두 칸은 구조적으로 매일 0 이라(봇이 주문을 안 낸다)
//  **고객이 다시 시작하고 눈으로 달라지는 것을 보는 칸은 「신호 포착」 하나**다.
describe('다시 시작하면 「신호 포착」 셈도 0 이 된다는 것을 같이 말한다', () => {
  /** 이 고지를 싣는 갈래 — 종전 그대로다(이 조각이 갈래를 늘리거나 줄이지 않았다). */
  const WITH_RESTART_NOTE = [
    'daily_loss_limit',
    'daily_max_trades',
    'user_stopped',
    'instance_stopped',
    'instance_paused',
    'account_locked',
    'server_restarted',
  ];

  it('그 갈래 전부가 신호 포착 셈도 0 이 된다고 말한다', () => {
    for (const r of WITH_RESTART_NOTE) {
      const d = sniperHaltNotice({ halted_reason: r })!.detail!;
      expect(d).toContain('「신호 포착」 횟수도 같이 0 으로 돌아가');
      expect(d).toContain('다시 시작한 시각부터 새로 셉니다');
    }
  });

  it('★종전 한 문장은 한 글자도 안 바뀌었다★', () => {
    // 여러 갈래가 함께 쓰는 글자라, 이 조각은 뒤에 한 문장을 덧붙이기만 했다.
    for (const r of WITH_RESTART_NOTE) {
      expect(sniperHaltNotice({ halted_reason: r })!.detail).toContain(
        '다시 시작하면 오늘 거래 수와 오늘 PnL 이 0 부터 다시 세어집니다 — 한도도 그만큼 다시 열립니다.',
      );
    }
  });

  it('★잡힌 신호가 «사라진다» 고 말하지 않는다(§178)★', () => {
    // 0 으로 돌아가는 것은 «셈» 이다. 신호 자체는 `_notify` 가 텔레그램·푸시보다
    // 먼저 적어 둔 앱 알림 행으로 남아 있고, 그 행을 지우는 코드는 없다.
    const d = sniperHaltNotice({ halted_reason: 'user_stopped' })!.detail!;
    expect(d).toContain('그 앞에 받은 신호 알림은 지워지지 않습니다');
    expect(d).not.toContain('신호가 사라');
    expect(d).not.toContain('신호 기록이 사라');
  });

  it('★없는 화면 이름을 가리키지 않는다★', () => {
    // 이 파일은 PC·폰이 **글자까지 같은 한 벌**이다. 그 자리의 이름은 PC 가
    // 「알림함」, 폰이 「알림」 이라 갈리므로 어느 쪽도 가리키지 않는다.
    for (const r of WITH_RESTART_NOTE) {
      const d = sniperHaltNotice({ halted_reason: r })!.detail!;
      expect(d).not.toContain('알림함');
      expect(d).not.toContain('알림 화면');
    }
  });

  it('★이 고지를 안 싣던 갈래는 여전히 안 싣는다★', () => {
    // 탈퇴(돌아오지 않는다) · 시작 실패 · 시작하다 끊김 — 셋은 종전에도 이 고지가 없었다.
    for (const r of ['account_deleted', 'start_error: -2015', 'start_aborted']) {
      const d = sniperHaltNotice({ halted_reason: r })!.detail;
      expect(d).not.toContain('「신호 포착」 횟수도');
      expect(d).not.toContain('한도도 그만큼 다시 열립니다');
    }
  });

  it('멈추지 않았으면 이 고지도 그리지 않는다', () => {
    expect(sniperHaltNotice({ halted_reason: '   ' })).toBeNull();
  });

  // ★PC 사본도 같이 움직였는지 소스로 대조한다★ 위 「PC 사본과 갈리지 않는다」와 같은 잣대다.
  it('PC 사본에도 같은 한 문장이 들어갔다', () => {
    const desktopSrc = readFileSync(
      resolve(__dirname, '../../../alpha-desktop/src/lib/sniperHaltNotice.ts'),
      'utf-8',
    );
    expect(desktopSrc).toContain('「신호 포착」 횟수도 같이 0 으로 돌아가');
    expect(desktopSrc).toContain('그 앞에 받은 신호 알림은 지워지지 않습니다');
  });
});
