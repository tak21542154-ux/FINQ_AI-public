import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import { spawnSync } from 'child_process';
import * as path from 'path';
import {
  NO_EXECUTED_TAB_ASSET_CLASSES,
  PAPER_ENGINE_ASSET_CLASSES,
  isKisPaperAccount,
  isPaperEngineAccount,
  isPaperEngineWithoutExecutedTab,
  OCX_PAPER_ENGINE_BROKERS,
  US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS,
  isPaperBrokerWithoutOpenOrdersPanel,
  type PaperEngineAccount,
} from './paperEngineAccount';

/**
 * 백엔드 `is_paper_instance` 를 **그대로 태워서** 판정을 받아 온다.
 *
 * ★왜 소스를 «읽지» 않고 «태우나»(2026-09-20 · 조각 ᵍᵃᵗᵉ)★
 * 종전에는 백엔드 소스에 특정 한 줄이 들어 있는지를 봤다. 그런데 판정이 한 글자도
 * 안 바뀐 커밋(`0c0bf97f5`)이 그 줄을 여러 갈래로 쪼개자 시험만 빨개졌다 — 폰 커밋
 * 게이트가 **늘 빨간 채로** 돌게 된 원인이다. 소스의 생김새는 규칙이 아니다.
 *
 * ★없으면 «조용히 넘기지» 않는다(§178)★ 파이썬을 못 찾거나 백엔드가 답을 못 주면
 * 이 시험은 **실패한다.** 건너뛰면 「대조했다」가 거짓이 된다.
 */
function backendVerdicts(cases: readonly PaperEngineAccount[]): boolean[] {
  const root = path.join(__dirname, '../../../alpha-backend');
  const py = [
    path.join(root, '.venv/Scripts/python.exe'),
    path.join(root, '.venv/bin/python'),
  ].find((p) => fs.existsSync(p));
  if (!py) {
    throw new Error(
      `백엔드 판정을 대조하지 못했다 — ${path.join(root, '.venv')} 에 파이썬이 없다. ` +
        '(건너뛰지 않는다 — 대조하지 못한 회를 통과로 적으면 거짓이 된다)',
    );
  }
  const script = [
    'import json, sys',
    `sys.path.insert(0, ${JSON.stringify(root)})`,
    'from app.services.instance_open_orders import is_paper_instance',
    'cases = json.loads(sys.stdin.read())',
    'print(json.dumps([bool(is_paper_instance(c.get("assetClass"), c.get("brokerType"),'
      + ' c.get("isMock"), c.get("connectionType"))) for c in cases]))',
  ].join('\n');
  const run = spawnSync(py, ['-c', script], {
    input: JSON.stringify(cases),
    encoding: 'utf-8',
    timeout: 45000,
  });
  if (run.status !== 0) {
    throw new Error(
      `백엔드 판정을 대조하지 못했다(종료코드 ${run.status}) — ${(run.stderr || '').trim().slice(-600)}`,
    );
  }
  const out = JSON.parse((run.stdout || '').trim().split('\n').pop() as string);
  expect(out, '백엔드가 돌려준 판정 개수가 다르다').toHaveLength(cases.length);
  return out;
}

/** 국내주식 판정이 갈리는 자리 — 「모의 + 증권사」 조합을 한 칸씩 맞춘다. */
const STOCK_PARITY_CASES: readonly PaperEngineAccount[] = [
  { isMock: true, assetClass: 'stock', brokerType: 'mock' },
  { isMock: true, assetClass: 'stock', brokerType: 'hantu' },
  { isMock: true, assetClass: 'stock', brokerType: 'hantu', connectionType: 'openapi' },
  { isMock: true, assetClass: 'stock', brokerType: 'kiwoom' },
  { isMock: true, assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'ocx' },
  { isMock: true, assetClass: 'stock', brokerType: 'daishin', connectionType: 'ocx' },
  { isMock: true, assetClass: 'stock', brokerType: 'nh', connectionType: 'ocx' },
  { isMock: true, assetClass: 'stock', brokerType: 'mock', connectionType: 'ocx' },
  { isMock: true, assetClass: 'STOCK', brokerType: ' Mock ' },
  { isMock: true, assetClass: 'stock' },
  { isMock: false, assetClass: 'stock', brokerType: 'mock' },
];

describe('isPaperEngineAccount — 제품 안 가상엔진인가', () => {
  it('모의 코인·현물·선물은 제품 안 엔진이다', () => {
    for (const ac of PAPER_ENGINE_ASSET_CLASSES) {
      expect(isPaperEngineAccount({ isMock: true, assetClass: ac })).toBe(true);
    }
  });

  it('모의 국내주식은 증권사가 mock 일 때만 제품 안 엔진이다', () => {
    expect(isPaperEngineAccount({ isMock: true, assetClass: 'stock', brokerType: 'mock' })).toBe(true);
    // 한투 모의는 실제 KIS 모의투자 서버다.
    expect(isPaperEngineAccount({ isMock: true, assetClass: 'stock', brokerType: 'hantu' })).toBe(false);
  });

  it('모의 해외주식은 KIS 모의투자 실제 서버라 제품 안 엔진이 아니다', () => {
    expect(isPaperEngineAccount({ isMock: true, assetClass: 'us_stock' })).toBe(false);
  });

  it('실계좌·모름은 언제나 false 다', () => {
    expect(isPaperEngineAccount({ isMock: false, assetClass: 'crypto' })).toBe(false);
    expect(isPaperEngineAccount({ isMock: null, assetClass: 'crypto' })).toBe(false);
    expect(isPaperEngineAccount({ assetClass: 'crypto' })).toBe(false);
  });
});

describe('isKisPaperAccount — 모의인데 실제 서버로 나가는 회', () => {
  it('모의 해외주식·한투 모의 국내주식이 그 회다', () => {
    expect(isKisPaperAccount({ isMock: true, assetClass: 'us_stock' })).toBe(true);
    expect(isKisPaperAccount({ isMock: true, assetClass: 'stock', brokerType: 'hantu' })).toBe(true);
  });

  it('제품 안 엔진·실계좌는 아니다', () => {
    expect(isKisPaperAccount({ isMock: true, assetClass: 'crypto' })).toBe(false);
    expect(isKisPaperAccount({ isMock: true, assetClass: 'stock', brokerType: 'mock' })).toBe(false);
    expect(isKisPaperAccount({ isMock: false, assetClass: 'us_stock' })).toBe(false);
  });

  it('★자산군을 모르면 단정하지 않는다(§178)★', () => {
    expect(isKisPaperAccount({ isMock: true })).toBe(false);
    expect(isKisPaperAccount({ isMock: true, assetClass: '  ' })).toBe(false);
  });
});

describe('★이 판정은 우리가 새로 정한 규칙이 아니다 — 백엔드 한 벌과 같다★', () => {
  const backend = fs.readFileSync(
    path.join(__dirname, '../../../alpha-backend/app/services/instance_open_orders.py'),
    'utf-8',
  );

  it('백엔드 PAPER_ENGINE_ASSET_CLASSES 와 같은 집합이다', () => {
    const m = backend.match(/^PAPER_ENGINE_ASSET_CLASSES\s*=\s*\(([^)]*)\)/m);
    expect(m).not.toBeNull();
    const backendSet = (m![1].match(/"([a-z_]+)"/g) ?? []).map((q) => q.replace(/"/g, ''));
    expect([...backendSet].sort()).toEqual([...PAPER_ENGINE_ASSET_CLASSES].sort());
  });

  it('백엔드도 국내주식을 «증권사가 mock» 일 때만 제품 안 엔진으로 본다 — ★백엔드를 실제로 태워서 잰다★', () => {
    // ★2026-09-20 · 이 시험은 종전에 백엔드 소스의 «생김새» 를 쟀다(조각 ᵍᵃᵗᵉ)★
    //   `expect(backend).toContain('return ac == "stock" and bt == "mock"')` 한 줄이었는데,
    //   커밋 `0c0bf97f5`(HTS(OCX) 모의)가 **판정은 그대로 둔 채** 그 한 줄을 여러 갈래로
    //   쪼개자 시험만 빨개졌다. 글자를 되돌리는 것은 답이 아니다 — 재야 하는 것은 판정이다.
    //   그래서 백엔드 `is_paper_instance` 를 **그대로 불러** 폰 판정과 한 칸씩 맞춘다.
    const verdicts = backendVerdicts(STOCK_PARITY_CASES);
    for (const [i, c] of STOCK_PARITY_CASES.entries()) {
      expect(verdicts[i], `${JSON.stringify(c)} 에서 폰과 백엔드가 갈렸다`).toBe(
        isPaperEngineAccount(c),
      );
    }
    // ★판정표가 통째로 뒤집혀도 위 비교는 통과한다 — 두 쪽이 «같이» 틀리면 그렇다★
    //   그래서 이 규칙의 핵심 두 칸은 백엔드 값 자체를 못박는다.
    expect(verdicts[STOCK_PARITY_CASES.findIndex((c) => c.brokerType === 'mock')]).toBe(true);
    expect(verdicts[STOCK_PARITY_CASES.findIndex((c) => c.brokerType === 'hantu')]).toBe(false);
  }, 60000);
});

describe('isPaperEngineWithoutExecutedTab — 「계좌 → 체결」 에 안 뜨는 모의 계좌인가', () => {
  it('모의 현물·선물은 그 탭에 안 뜬다', () => {
    for (const ac of NO_EXECUTED_TAB_ASSET_CLASSES) {
      expect(isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: ac })).toBe(true);
    }
  });

  it('★모의 코인·모의(mock) 국내주식은 정말로 뜬다 — 여기 끌어오지 않는다★', () => {
    expect(isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: 'crypto' })).toBe(false);
    expect(
      isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: 'stock', brokerType: 'mock' }),
    ).toBe(false);
  });

  it('KIS 모의투자·실계좌는 이 갈래가 아니다', () => {
    expect(isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: 'us_stock' })).toBe(false);
    expect(
      isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: 'stock', brokerType: 'hantu' }),
    ).toBe(false);
    expect(isPaperEngineWithoutExecutedTab({ isMock: false, assetClass: 'futures' })).toBe(false);
  });

  it('★모르면 «아니다» 다(§178)★', () => {
    expect(isPaperEngineWithoutExecutedTab({ isMock: null, assetClass: 'spot' })).toBe(false);
    expect(isPaperEngineWithoutExecutedTab({ isMock: true })).toBe(false);
    expect(isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: '  ' })).toBe(false);
  });

  it('대소문자·여백이 섞여 와도 같은 판정이다', () => {
    expect(isPaperEngineWithoutExecutedTab({ isMock: true, assetClass: ' Futures ' })).toBe(true);
  });

  it('제품 안 엔진 자산군의 부분집합이다(코인만 빠진다)', () => {
    for (const ac of NO_EXECUTED_TAB_ASSET_CLASSES) {
      expect((PAPER_ENGINE_ASSET_CLASSES as readonly string[]).includes(ac)).toBe(true);
    }
    expect((NO_EXECUTED_TAB_ASSET_CLASSES as readonly string[]).includes('crypto')).toBe(false);
  });
});

describe('★이 목록이 헛돌지 않게 — 「그 탭에 안 뜬다」를 백엔드 소스로 다시 잰다★', () => {
  const backendDir = path.join(__dirname, '../../../alpha-backend/app');
  const read = (rel: string) => fs.readFileSync(path.join(backendDir, rel), 'utf-8');

  it('「계좌 → 체결」 은 `orders` 목록을 **가진** 어댑터만 합친다', () => {
    expect(read('api/routes/account.py')).toContain('getattr(rt.broker, "orders", None)');
  });

  // ★문턱을 준다(2026-09-27 · 조각 ᵍᵃᵗᵉ-ᵉⁿᵗʳʸ²⑳)★ 이 하나는 백엔드 `adapters/` 의
  //   **29 파일 · 458KB** 를 fs 로 훑는다. 혼자 돌리면 0.1초지만 전수(`npm test`)와
  //   겹치면 vitest 기본 문턱 5초에 산발적으로 걸려 폰 커밋 게이트를 빨갛게 만들었다 —
  //   판정이 틀린 것이 아니라 이 PC 의 디스크·메모리가 모자랐다. ★전역을 늘리지 않는다★
  //   그러면 정말로 «멎은» 시험을 못 잡는다. 위 `:149`(백엔드를 python 으로 부르는 회)가
  //   이미 같은 꼴로 60초를 받고 있다.
  it('`self.orders` 를 가진 어댑터는 `mock_broker.py` 하나뿐이다', () => {
    const dir = path.join(backendDir, 'adapters');
    const withOrders = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.py'))
      .filter((f) => /self\.orders\s*(?::[^=]+)?=/.test(fs.readFileSync(path.join(dir, f), 'utf-8')));
    expect(withOrders).toEqual(['mock_broker.py']);
  }, 60000);

  it('현물·선물 모의가 받는 어댑터는 그 둘이 맞다(레지스트리로 대조)', () => {
    const reg = read('adapters/unified_registry.py');
    expect(reg).toContain('from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter');
    expect(reg).toContain('from app.adapters.ccxt_adapter import CCXTAdapter');
  });
});

describe('국내주식 HTS(OCX) 모의 — 브리지에 닿지 않는 제품 안 엔진 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²)', () => {
  const ocx = (brokerType: string) => ({
    isMock: true, assetClass: 'stock', brokerType, connectionType: 'ocx',
  });

  it('어댑터가 생기는 증권사의 OCX 모의는 제품 안 엔진이다', () => {
    for (const bt of OCX_PAPER_ENGINE_BROKERS) {
      expect(isPaperEngineAccount(ocx(bt))).toBe(true);
    }
  });

  it('그래서 KIS 모의투자로 읽히지 않는다 — 증권사 미체결 칸을 가리키던 자리다', () => {
    expect(isKisPaperAccount(ocx('kiwoom'))).toBe(false);
  });

  it('「계좌 → 체결」 에는 **뜬다** — 안 뜨는 자산군 둘에 들지 않는다', () => {
    expect(isPaperEngineWithoutExecutedTab(ocx('kiwoom'))).toBe(false);
  });

  it('닿을 곳이 없는 증권사 넷은 여전히 false 다(오주문 방지 게이트가 어댑터를 안 만든다)', () => {
    for (const bt of ['samsung', 'samsungpop', 'mirae', 'miraeasset', 'daishin', 'cybos', 'nh', 'nhqv']) {
      expect(isPaperEngineAccount(ocx(bt))).toBe(false);
      // 종전 그대로 KIS 모의투자로 읽힌다 — 이 회차가 한 글자도 안 바꿨다.
      expect(isKisPaperAccount(ocx(bt))).toBe(true);
    }
  });

  it('OpenAPI 연결의 한투 모의는 **실제 KIS 서버**라 한 글자도 안 바뀐다', () => {
    const openapi = { isMock: true, assetClass: 'stock', brokerType: 'hantu', connectionType: 'openapi' };
    expect(isPaperEngineAccount(openapi)).toBe(false);
    expect(isKisPaperAccount(openapi)).toBe(true);
  });

  it('연결 방식·증권사를 못 받은 회는 종전 그대로다(§178 — 모르면 안 가른다)', () => {
    expect(isPaperEngineAccount({ isMock: true, assetClass: 'stock', brokerType: 'kiwoom' })).toBe(false);
    expect(isPaperEngineAccount({ isMock: true, assetClass: 'stock', connectionType: 'ocx' })).toBe(false);
  });

  it('실계좌 OCX 는 진짜 브리지로 나가므로 제품 안 엔진이 아니다', () => {
    expect(isPaperEngineAccount({ ...ocx('kiwoom'), isMock: false })).toBe(false);
  });
});

describe('★이 갈래가 헛돌지 않게 — OCX 모의의 근거를 백엔드 소스로 다시 잰다★', () => {
  const backendDir = path.join(__dirname, '../../../alpha-backend/app');
  const read = (rel: string) => fs.readFileSync(path.join(backendDir, rel), 'utf-8');

  it('OCX + 모의는 `KiwoomBridgeBroker(is_mock=True)` 를 받는다', () => {
    expect(read('adapters/unified_registry.py')).toContain('KiwoomBridgeBroker(is_mock=True)');
  });

  it('그 어댑터는 브리지 대신 제품 안 `MockBroker` 에 위임한다', () => {
    const src = read('adapters/kiwoom_bridge_broker.py');
    expect(src).toContain('self._mock = MockBroker(is_mock=True)');
    // 주문 두 갈래가 첫 줄에서 위임한다 — 브리지 HTTP 호출에 닿지 않는다.
    expect(src).toContain('return await self._mock.buy(');
    expect(src).toContain('return await self._mock.sell(');
  });

  it('「계좌 → 체결」 이 그 `_mock` 까지 훑는다 — 그래서 정말로 뜬다', () => {
    expect(read('api/routes/account.py')).toContain('getattr(rt.broker._mock, "orders", None)');
  });

  it('「증권사 미체결 주문」 칸은 이 연결에 답하지 못한다', () => {
    expect(read('api/routes/instances.py')).toContain('adapter_no_open_orders');
    expect(read('services/instance_open_orders.py')).toContain('== "ocx"');
  });

  it('목록은 `BRIDGE_OCX_BROKERS` − `STOCK_NO_ENDPOINT` 와 **같아야** 한다', () => {
    const reg = read('adapters/unified_registry.py');
    const setOf = (name: string) => {
      const at = reg.indexOf(name + ' = {');
      expect(at, name + ' 를 못 찾았다').toBeGreaterThan(-1);
      const body = reg.slice(at, reg.indexOf('}', at));
      return new Set((body.match(/"[a-z_]+"/g) || []).map((t) => t.replace(/"/g, '')));
    };
    const bridge = setOf('BRIDGE_OCX_BROKERS');
    const noEndpoint = setOf('STOCK_NO_ENDPOINT');
    const expected = [...bridge].filter((b) => !noEndpoint.has(b)).sort();
    expect([...OCX_PAPER_ENGINE_BROKERS].sort()).toEqual(expected);
  });
});

describe('isPaperBrokerWithoutOpenOrdersPanel — 실제로 나가는데 볼 곳이 없는 모의', () => {
  const alpaca = { isMock: true, assetClass: 'us_stock', brokerType: 'alpaca' };

  it('Alpaca 모의 해외주식이 그 회다', () => {
    expect(isPaperBrokerWithoutOpenOrdersPanel(alpaca)).toBe(true);
  });

  it('`kis_us` 는 그 칸이 답하므로 아니다 — 종전 문구 그대로 간다', () => {
    expect(
      isPaperBrokerWithoutOpenOrdersPanel({ isMock: true, assetClass: 'us_stock', brokerType: 'kis_us' }),
    ).toBe(false);
  });

  it('★안 잰 id 는 한 글자도 안 바꾼다(§178)★ 증권사를 못 받은 회도 거짓이다', () => {
    expect(isPaperBrokerWithoutOpenOrdersPanel({ isMock: true, assetClass: 'us_stock' })).toBe(false);
    expect(
      isPaperBrokerWithoutOpenOrdersPanel({ isMock: true, assetClass: 'us_stock', brokerType: '  ' }),
    ).toBe(false);
    // 어댑터 자체가 안 생기는 셋 — 이 회차가 **안 쟀다**.
    for (const bt of ['tdameritrade', 'ibkr', 'schwab', 'kis_overseas']) {
      expect(
        isPaperBrokerWithoutOpenOrdersPanel({ isMock: true, assetClass: 'us_stock', brokerType: bt }),
      ).toBe(false);
    }
  });

  it('실계좌 Alpaca 는 한 글자도 안 바뀐다', () => {
    expect(isPaperBrokerWithoutOpenOrdersPanel({ ...alpaca, isMock: false })).toBe(false);
    expect(isPaperBrokerWithoutOpenOrdersPanel({ ...alpaca, isMock: null })).toBe(false);
  });

  it('국내주식은 여기서 갈리지 않는다 — 한투 모의도, OCX 모의도', () => {
    expect(
      isPaperBrokerWithoutOpenOrdersPanel({ isMock: true, assetClass: 'stock', brokerType: 'hantu' }),
    ).toBe(false);
    expect(
      isPaperBrokerWithoutOpenOrdersPanel({
        isMock: true, assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'ocx',
      }),
    ).toBe(false);
  });

  it('코인·현물·선물 모의는 제품 안 엔진이라 여기 안 든다', () => {
    for (const ac of PAPER_ENGINE_ASSET_CLASSES) {
      expect(isPaperBrokerWithoutOpenOrdersPanel({ isMock: true, assetClass: ac, brokerType: 'binance' })).toBe(false);
    }
  });
});

describe('★이 목록이 헛돌지 않게 — Alpaca 모의의 세 사실을 백엔드 소스로 다시 잰다★', () => {
  const backendDir = path.join(__dirname, '../../../alpha-backend/app');
  const read = (rel: string) => fs.readFileSync(path.join(backendDir, rel), 'utf-8');

  it('⑴ 주문은 정말로 나간다 — Alpaca paper 서버다', () => {
    const alp = read('adapters/alpaca_broker.py');
    expect(alp).toContain('https://paper-api.alpaca.markets');
    expect(alp).toContain('return self.PAPER_BASE if self.is_mock else self.LIVE_BASE');
    // us_stock + alpaca 가 그 어댑터를 받는다.
    expect(read('adapters/unified_registry.py')).toContain('broker = AlpacaBroker(is_mock=is_mock)');
  });

  it('⑵ 「증권사 미체결 주문」 칸은 답하지 못한다 — `get_open_orders` 가 0개다', () => {
    expect(read('adapters/alpaca_broker.py')).not.toContain('get_open_orders');
    // 라우트는 그 이름이 없으면 사유를 적는다.
    expect(read('api/routes/instances.py')).toContain('adapter_no_open_orders');
  });

  it('⑶ 앱 「계좌 → 체결」 에도 안 남는다 — `orders` 목록도 `_mock` 도 0개다', () => {
    const alp = read('adapters/alpaca_broker.py');
    expect(alp).not.toContain('self.orders');
    expect(alp).not.toContain('self._mock');
  });

  it('★목록이 헛돌지 않게★ 백엔드가 «답한다» 고 적은 증권사와 **겹치지 않아야** 한다', () => {
    const src = read('services/instance_open_orders.py');
    const at = src.indexOf('KIS_PAPER_OPEN_ORDERS_BROKERS = {');
    expect(at, '그 표를 못 찾았다').toBeGreaterThan(-1);
    const body = src.slice(at, src.indexOf('}', at));
    const line = body.split('\n').find((l) => l.includes('"us_stock"'));
    expect(line, 'us_stock 줄을 못 찾았다').toBeTruthy();
    const answers = (line!.match(/"[a-z_]+"/g) || [])
      .map((t) => t.replace(/"/g, ''))
      .filter((t) => t !== 'us_stock');
    // 백엔드가 「이 증권사는 그 칸이 답한다」 고 적은 id 를 우리가 짚지 않으면 안 된다.
    for (const bt of US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS) {
      expect(answers, `백엔드가 ${bt} 에 답한다고 바뀌었다`).not.toContain(bt);
    }
    expect(answers).toContain('kis_us');
  });

  it('★Alpaca 는 어댑터가 정말로 «생긴다»★ 안 생기면 「나갑니다」 가 거짓이 된다', () => {
    const reg = read('adapters/unified_registry.py');
    const setOf = (name: string) => {
      const at = reg.indexOf(name + ' = {');
      expect(at, name + ' 를 못 찾았다').toBeGreaterThan(-1);
      const body = reg.slice(at, reg.indexOf('}', at));
      return new Set((body.match(/"[a-z_]+"/g) || []).map((t) => t.replace(/"/g, '')));
    };
    const known = setOf('US_STOCK_BROKERS');
    const noAdapter = setOf('US_STOCK_NO_ADAPTER');
    for (const bt of US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS) {
      expect(known, `${bt} 가 US_STOCK_BROKERS 에서 빠졌다`).toContain(bt);
      expect(noAdapter, `${bt} 가 어댑터 없는 id 가 됐다`).not.toContain(bt);
    }
  });
});
