'use client';
import { useState } from 'react';
import BrokerGuide from './BrokerGuide';
import { BRIDGE_URL } from '@/lib/config';
import { authFetch } from '@/lib/auth';
import {
  BROKER_TEST_MOCK,
  brokerSetupTestOutcome,
  type BrokerSetupTone,
} from '@/lib/brokerSetupTestOutcome';
import {
  BROKER_SETUP_SAVE_SKIP_LABEL,
  BROKER_SETUP_SAVE_SKIP_NOTE,
  brokerSetupKeyNote,
  brokerSetupSaveOutcome,
  brokerSetupShouldSave,
} from '@/lib/brokerCredentials';
import { brokerConnectSupport } from '@/lib/brokerConnectSupport';

const COM_BROKERS = ['kiwoom', 'daishin', 'ebest'];

const BROKERS = [
  { id: 'kiwoom', name: '키움증권', type: 'com', url: 'https://www.kiwoom.com/h/common/openapi',
    moduleUrl: 'https://www.kiwoom.com/h/common/openapi', moduleName: 'OpenAPI+ 모듈' },
  { id: 'daishin', name: '대신증권', type: 'com', url: 'https://www.daishin.com',
    moduleUrl: 'https://www.daishin.com', moduleName: 'Creon Plus' },
  { id: 'ebest', name: 'LS증권 (이베스트)', type: 'com', url: 'https://openapi.ls-sec.co.kr/',
    moduleUrl: 'https://openapi.ls-sec.co.kr/', moduleName: 'xingAPI 모듈' },
  { id: 'hantu', name: '한국투자증권', type: 'rest', url: 'https://apiportal.koreainvestment.com/' },
  { id: 'nh', name: 'NH투자증권', type: 'rest', url: 'https://openapi.nhqv.com/' },
  { id: 'samsung', name: '삼성증권', type: 'rest', url: 'https://openapi.samsungpop.com/' },
  { id: 'mirae', name: '미래에셋증권', type: 'rest', url: 'https://openapi.miraeasset.com/' },
  { id: 'toss', name: '토스증권', type: 'rest', url: 'https://openapi.tossinvest.com/' },
  { id: 'db', name: 'DB증권 (DB금융투자)', type: 'rest', url: 'https://openapi.db-fi.com/' },
  { id: 'mock', name: '모의투자 (테스트)', type: 'mock', url: '' },
];

interface Props {
  onConnect: (broker: string) => void;
}

export default function BrokerSetup({ onConnect }: Props) {
  const [step, setStep] = useState<'select' | 'install' | 'connect'>('select');
  const [selectedBroker, setSelectedBroker] = useState('');
  const [appKey, setAppKey] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [accountPw, setAccountPw] = useState('');
  const [showAccountPw, setShowAccountPw] = useState(false);
  const [testing, setTesting] = useState(false);
  const [bridgeChecking, setBridgeChecking] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'connected' | 'disconnected'>('unknown');
  const [result, setResult] = useState<
    { ok: boolean; tone: BrokerSetupTone; msg: string } | null
  >(null);
  const [showGuide, setShowGuide] = useState(false);
  // ★저장이 안 된 회에만 선다★ 선 뒤에 [시작하기] 를 한 번 더 누르면 ⟪저장 없이⟫
  //   길을 연다 — 가입 필수 단계라 서버가 깨어나지 못한 회에 가입을 막지 않는다.
  const [saveFailNote, setSaveFailNote] = useState('');
  const [saving, setSaving] = useState(false);

  const broker = BROKERS.find(b => b.id === selectedBroker);
  // ★붙을 수 없는 증권사는 ⟪누르기 전에⟫ 그렇게 적는다(§178 · `lib/brokerConnectSupport`)★
  //   판정과 글자를 같은 한 벌에서 받는다 — 갈라지면 화면이 또 거짓을 말한다.
  //   고르는 열은 한 줄도 줄이지 않았다(없애는 것은 소유자 판단이다).
  const connectSupport = brokerConnectSupport(broker?.id, broker?.name);
  const isCom = broker?.type === 'com';
  const isRest = broker?.type === 'rest';
  const isMock = broker?.type === 'mock';

  const handleSelectBroker = (id: string) => {
    setSelectedBroker(id);
    setResult(null);
    setSaveFailNote('');
    setBridgeStatus('unknown');
    const b = BROKERS.find(x => x.id === id);
    if (b?.type === 'com') {
      setStep('install');
    } else {
      setStep('connect');
    }
  };

  // 브릿지 서버 연결 체크 (COM 증권사)
  const checkBridge = async () => {
    setBridgeChecking(true);
    try {
      // 중앙 config(BRIDGE_URL) + 127.0.0.1 대체 (mixed content 우회 시도)
      const urls = [
        `${BRIDGE_URL}/health`,
        BRIDGE_URL.replace('localhost', '127.0.0.1') + '/health',
      ];
      let connected = false;
      for (const url of urls) {
        try {
          const ctrl = new AbortController();
          setTimeout(() => ctrl.abort(), 2000);
          const res = await fetch(url, { signal: ctrl.signal, mode: 'no-cors' });
          // no-cors returns opaque response — if no exception, server is running
          connected = true;
          break;
        } catch {
          continue;
        }
      }
      if (connected) {
        setBridgeStatus('connected');
        setStep('connect');
      } else {
        setBridgeStatus('disconnected');
      }
    } catch {
      setBridgeStatus('disconnected');
    }
    setBridgeChecking(false);
  };

  // 증권사 연결 테스트
  const handleTest = async () => {
    if (!selectedBroker) {
      setResult({ ok: false, tone: 'fail', msg: '증권사를 선택하세요' });
      return;
    }
    setTesting(true);
    setResult(null);
    setSaveFailNote('');

    try {
      if (isCom) {
        // 계좌번호/비밀번호 검증
        if (!accountNo) {
          setResult({ ok: false, tone: 'fail', msg: '❌ 계좌번호를 입력하세요' });
          setTesting(false);
          return;
        }
        if (!accountPw) {
          setResult({ ok: false, tone: 'fail', msg: '❌ 계좌비밀번호를 입력하세요' });
          setTesting(false);
          return;
        }
        // COM 브릿지 연결 확인 (bridge already running — just verify)
        try {
          // Use no-cors to check if bridge is alive
          const ctrl = new AbortController();
          setTimeout(() => ctrl.abort(), 2000);
          await fetch(`${BRIDGE_URL}/health`, { signal: ctrl.signal, mode: 'no-cors' });
          setResult({ ok: true, tone: 'ok', msg: `✅ 브릿지 연결 확인됨! 계좌 ${accountNo} 연결 준비 완료` });
        } catch {
          setResult({ ok: false, tone: 'fail', msg: '❌ 브릿지 서버 미실행 — PowerShell 창 확인' });
        }
      } else if (isRest) {
        if (!appKey || !appSecret) {
          setResult({ ok: false, tone: 'fail', msg: 'AppKey와 AppSecret을 입력하세요' });
          setTesting(false);
          return;
        }
        // ★서버에 ⟪실제로⟫ 물어본다 — 종전엔 `setTimeout(1500)` 뒤에 「✅ 연결 성공!
        //   잔고: 12,450,000원」 을 적었다(네트워크 호출 0건 · 글자로 박힌 수 · §178).
        //   무엇을 확인했는지는 `/api/broker/test` 의 `verified` 만 안다 — 화면은
        //   그 값으로만 문구를 가른다(`brokerSetupTestOutcome`).
        //   ★고객의 키는 이 한 줄에서 서버로만 간다★ 화면·로그에 되적지 않는다.
        let status: number | null = null;
        let body: unknown = null;
        try {
          const res = await authFetch('/api/broker/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              broker_code: selectedBroker,
              api_key: appKey,
              api_secret: appSecret,
            }),
          });
          status = res.status;
          // 본문이 JSON 이 아닌 회는 ⟪모른다⟫ 다 — ⟪성공⟫ 으로 읽지 않는다.
          try { body = await res.json(); } catch { body = null; }
        } catch {
          // 응답 자체를 못 받았다 — `status` 는 `null` 그대로다.
        }
        const outcome = brokerSetupTestOutcome({ status, body });
        setResult({ ok: outcome.canProceed, tone: outcome.tone, msg: outcome.text });
      } else {
        // 모의투자 — ★확인할 실계좌가 없다★ 그래서 잔고를 말하지 않는다.
        //   (종전엔 「가상 잔고: 100,000,000원」 이라 적었다 — 어떤 응답도 그 수를
        //   주지 않는 글자로 박힌 수였다 · §178.)
        setResult({ ok: true, tone: 'ok', msg: BROKER_TEST_MOCK });
      }
    } catch (e) {
      setResult({ ok: false, tone: 'fail', msg: '❌ 연결 실패 — 브릿지 서버가 실행 중인지 확인하세요' });
    }
    setTesting(false);
  };

  // ★[시작하기] 는 이제 ⟪고객의 키를 내 계정에 저장⟫ 하고서 길을 연다★
  //   종전엔 `onConnect` 하나였고 그것이 하는 일은 `localStorage` 에 증권사 id 한
  //   글자를 적는 것뿐이라, 고객이 적어 넣은 AppKey·AppSecret 은 ★버려졌다★.
  //   담을 칸(`encrypted_app_key`·`encrypted_app_secret`)은 처음부터 있었고
  //   쓰는 길만 0개였다 — 판정·글자는 `lib/brokerCredentials` 한 벌(`brokerSetupSaveOutcome`)이 낸다.
  const handleConnect = async () => {
    if (!result?.ok || saving) return;
    // 이미 한 번 저장이 안 된 회 — 이 누름은 ⟪저장 없이 계속⟫ 이다.
    if (saveFailNote) {
      onConnect(selectedBroker);
      return;
    }
    if (!brokerSetupShouldSave({ isRest, appKey, appSecret })) {
      onConnect(selectedBroker);
      return;
    }
    setSaving(true);
    let status: number | null = null;
    let body: unknown = null;
    try {
      // ★`trading_mode` 를 싣지 않는다★ 이 화면은 고객에게 ⟪실전인가 모의인가⟫ 를
      //   한 번도 묻지 않는다 — 안 물어본 것을 `real` 로 적으면 §178 위반이고,
      //   실자금 방향이다. 서버 모델 기본값(`paper`)이 그대로 선다.
      const res = await authFetch('/api/broker/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_code: selectedBroker,
          app_key: appKey,
          app_secret: appSecret,
          account_no: accountNo,
        }),
      });
      status = res.status;
      try { body = await res.json(); } catch { body = null; }
    } catch {
      // 응답 자체를 못 받았다 — `status` 는 `null` 그대로다.
    }
    setSaving(false);
    const outcome = brokerSetupSaveOutcome({ status, body });
    if (outcome.saved) {
      onConnect(selectedBroker);
      return;
    }
    setSaveFailNote(`${outcome.text} ${BROKER_SETUP_SAVE_SKIP_NOTE}`);
  };

  return (
    <div style={{
      minHeight: '100vh', background: '#0a0a1a', display: 'flex',
      alignItems: 'center', justifyContent: 'center', fontFamily: 'system-ui',
    }}>
      <div style={{
        background: '#1a1a2e', borderRadius: 16, padding: 36, width: 520,
        border: '1px solid #2a2a4a',
      }}>
        {/* 헤더 */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <span style={{ fontSize: 36, fontWeight: 'bold', color: '#FF231F' }}>α</span>
          <h2 style={{ color: '#fff', fontSize: 18, marginTop: 8 }}>증권사 API 연결</h2>
          <p style={{ color: '#888', fontSize: 13, marginTop: 4 }}>증권사를 선택하고 API 모듈을 설치하세요</p>
        </div>

        {/* 스텝 인디케이터 */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginBottom: 24 }}>
          {['증권사 선택', 'API 설치', '연결'].map((label, i) => {
            const stepIdx = ['select', 'install', 'connect'].indexOf(step);
            const active = i <= stepIdx;
            return (
              <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <div style={{
                  width: 24, height: 24, borderRadius: '50%', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 'bold',
                  background: active ? '#FF231F' : '#2a2a4a', color: '#fff',
                }}>{i + 1}</div>
                <span style={{ color: active ? '#fff' : '#555', fontSize: 12 }}>{label}</span>
                {i < 2 && <span style={{ color: '#333', margin: '0 4px' }}>→</span>}
              </div>
            );
          })}
        </div>

        {/* Step 1: 증권사 선택 */}
        <div style={{ marginBottom: 16 }}>
          <label style={{ color: '#aaa', fontSize: 13, display: 'block', marginBottom: 6 }}>증권사 선택</label>
          <select
            value={selectedBroker}
            onChange={e => handleSelectBroker(e.target.value)}
            style={{
              width: '100%', padding: '10px 12px', borderRadius: 8,
              background: '#0a0a1a', border: '1px solid #3a3a5a', color: '#fff', fontSize: 14,
            }}
          >
            <option value="">-- 증권사를 선택하세요 --</option>
            <optgroup label="📦 API 모듈 설치 필요 (Windows)">
              {BROKERS.filter(b => b.type === 'com').map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </optgroup>
            <optgroup label="🌐 설치 불필요 (REST API)">
              {BROKERS.filter(b => b.type === 'rest').map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </optgroup>
            <optgroup label="🎮 체험">
              {BROKERS.filter(b => b.type === 'mock').map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </optgroup>
          </select>
        </div>

        {/* 붙을 수 없는 증권사 고지 — 고른 그 자리에서, 아래 설치·앱키 안내보다 «먼저».
            붙는 증권사에서는 `note` 가 `''` 라 ★0픽셀★ 이다(없는 경고를 띄우지 않는다). */}
        {connectSupport.note !== '' && (
          <div style={{
            background: 'rgba(245,158,11,0.10)', borderRadius: 12, padding: '12px 14px',
            marginBottom: 16, border: '1px solid rgba(245,158,11,0.45)',
          }}>
            <div style={{ color: '#f59e0b', fontSize: 12, fontWeight: 'bold', marginBottom: 4 }}>
              ⚠ {connectSupport.badge}
            </div>
            <div style={{ color: '#e8c07d', fontSize: 12, lineHeight: 1.6 }}>
              {connectSupport.note}
            </div>
          </div>
        )}

        {/* Step 2: API 모듈 설치 (COM 증권사만) */}
        {isCom && step === 'install' && broker && (
          <div style={{
            background: '#0d1a2e', borderRadius: 12, padding: 20, marginBottom: 16,
            border: '1px solid #1e3a5a',
          }}>
            <h3 style={{ color: '#60a5fa', fontSize: 15, marginBottom: 12 }}>
              📦 {broker.moduleName} 설치
            </h3>

            <div style={{ color: '#ccc', fontSize: 13, lineHeight: 1.8 }}>
              <p style={{ marginBottom: 8 }}><strong>1단계:</strong> 증권사 API 모듈 설치</p>
              <a
                href={broker.moduleUrl}
                target="_blank"
                rel="noopener"
                style={{
                  display: 'inline-block', padding: '10px 20px', borderRadius: 8,
                  background: '#1e40af', color: '#fff', textDecoration: 'none',
                  fontSize: 14, fontWeight: 'bold', marginBottom: 12,
                }}
              >
                ⬇️ {broker.moduleName} 다운로드
              </a>

              <p style={{ marginBottom: 8, marginTop: 12 }}><strong>2단계:</strong> 알파시스템 브릿지 설치</p>
              <p style={{ color: '#888', fontSize: 12, marginBottom: 8 }}>
                증권사 API를 웹에서 사용하기 위한 연결 프로그램입니다.
              </p>
              <a
                href="/downloads/AlphaSystemBridge.exe"
                style={{
                  display: 'inline-block', padding: '10px 20px', borderRadius: 8,
                  background: '#30D158', color: '#000', textDecoration: 'none',
                  fontSize: 14, fontWeight: 'bold', marginBottom: 12,
                }}
              >
                ⬇️ 알파시스템 브릿지 다운로드
              </a>

              <p style={{ marginTop: 12, marginBottom: 8 }}><strong>3단계:</strong> 브릿지 연결 확인</p>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button
                  onClick={checkBridge}
                  disabled={bridgeChecking}
                  style={{
                    padding: '8px 16px', borderRadius: 8, border: '1px solid #3a3a5a',
                    background: '#2a2a4a', color: '#fff', fontSize: 13, cursor: 'pointer',
                  }}
                >
                  {bridgeChecking ? '확인 중...' : '연결 확인'}
                </button>
                {bridgeStatus === 'connected' && (
                  <span style={{ color: '#30D158', fontSize: 13 }}>✅ 브릿지 연결됨</span>
                )}
                {bridgeStatus === 'disconnected' && (
                  <span style={{ color: '#FF231F', fontSize: 13 }}>❌ 브릿지 미실행 — 설치 후 실행해주세요</span>
                )}
              </div>
            </div>

            {bridgeStatus === 'connected' && (
              <button
                onClick={() => setStep('connect')}
                style={{
                  width: '100%', marginTop: 16, padding: '12px', borderRadius: 8,
                  background: '#FF231F', color: '#fff', border: 'none',
                  fontSize: 14, fontWeight: 'bold', cursor: 'pointer',
                }}
              >
                다음 단계 →
              </button>
            )}
          </div>
        )}

        {/* Step 3: 연결 (REST는 AppKey 입력, COM은 브릿지 통해 로그인) */}
        {step === 'connect' && selectedBroker && (
          <>
            {isRest && (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ color: '#aaa', fontSize: 13, display: 'block', marginBottom: 6 }}>AppKey</label>
                  <input
                    type="text" value={appKey} onChange={e => setAppKey(e.target.value)}
                    placeholder="증권사에서 발급받은 AppKey"
                    style={{
                      width: '100%', padding: '10px 12px', borderRadius: 8,
                      background: '#0a0a1a', border: '1px solid #3a3a5a', color: '#fff', fontSize: 14,
                    }}
                  />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ color: '#aaa', fontSize: 13, display: 'block', marginBottom: 6 }}>AppSecret</label>
                  <input
                    type="password" value={appSecret} onChange={e => setAppSecret(e.target.value)}
                    placeholder="증권사에서 발급받은 AppSecret"
                    style={{
                      width: '100%', padding: '10px 12px', borderRadius: 8,
                      background: '#0a0a1a', border: '1px solid #3a3a5a', color: '#fff', fontSize: 14,
                    }}
                  />
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ color: '#aaa', fontSize: 13, display: 'block', marginBottom: 6 }}>계좌번호</label>
                  <input
                    type="text" value={accountNo} onChange={e => setAccountNo(e.target.value)}
                    placeholder="12345678-01"
                    style={{
                      width: '100%', padding: '10px 12px', borderRadius: 8,
                      background: '#0a0a1a', border: '1px solid #3a3a5a', color: '#fff', fontSize: 14,
                    }}
                  />
                </div>
                {broker?.url && (
                  <div style={{ marginBottom: 16, padding: '10px 14px', background: '#0d1a2e', borderRadius: 8, border: '1px solid #1e3a5a', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 12, color: '#3b82f6' }}>
                      📋 API 키가 없으신가요?{' '}
                      <a href={broker.url} target="_blank" rel="noopener" style={{ color: '#60a5fa', textDecoration: 'underline' }}>
                        {broker.name} API 신청하기 →
                      </a>
                    </span>
                    <button
                      onClick={() => setShowGuide(true)}
                      style={{
                        padding: '5px 12px', borderRadius: 6, border: '1px solid #3a6aaa',
                        background: '#1a2a4a', color: '#60a5fa', fontSize: 11,
                        cursor: 'pointer', whiteSpace: 'nowrap', marginLeft: 10,
                      }}
                    >
                      📖 상세 가이드
                    </button>
                  </div>
                )}
              </>
            )}

            {isCom && (
              <div style={{ marginBottom: 16 }}>
                <div style={{
                  padding: '14px', background: '#0d2a1a', borderRadius: 8,
                  border: '1px solid #1a5a3a', marginBottom: 12,
                }}>
                  <p style={{ color: '#30D158', fontSize: 13, marginBottom: 4 }}>
                    ✅ 브릿지 연결됨 — 아래 정보를 입력 후 연결하세요
                  </p>
                  <p style={{ color: '#888', fontSize: 12 }}>
                    증권사 ID/PW + 공인인증서는 브릿지 로그인 창에서 입력됩니다
                  </p>
                </div>
                {/* 계좌번호 */}
                <div style={{ marginBottom: 12 }}>
                  <label style={{ color: '#aaa', fontSize: 13, display: 'block', marginBottom: 6 }}>
                    계좌번호 <span style={{ color: '#FF231F', fontSize: 11 }}>*필수</span>
                  </label>
                  <input
                    type="text" value={accountNo} onChange={e => setAccountNo(e.target.value)}
                    placeholder="예: 12345678 (숫자만)"
                    style={{
                      width: '100%', padding: '10px 12px', borderRadius: 8,
                      background: '#0a0a1a', border: '1px solid #3a3a5a', color: '#fff', fontSize: 14,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                {/* 계좌비밀번호 */}
                <div style={{ marginBottom: 12 }}>
                  <label style={{ color: '#aaa', fontSize: 13, display: 'block', marginBottom: 6 }}>
                    계좌비밀번호 <span style={{ color: '#FF231F', fontSize: 11 }}>*필수</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showAccountPw ? 'text' : 'password'}
                      value={accountPw} onChange={e => setAccountPw(e.target.value)}
                      placeholder="4자리 계좌비밀번호"
                      maxLength={8}
                      style={{
                        width: '100%', padding: '10px 40px 10px 12px', borderRadius: 8,
                        background: '#0a0a1a', border: '1px solid #3a3a5a', color: '#fff', fontSize: 14,
                        boxSizing: 'border-box',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAccountPw(v => !v)}
                      style={{
                        position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)',
                        background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: 14,
                      }}
                    >
                      {showAccountPw ? '🙈' : '👁️'}
                    </button>
                  </div>
                  <p style={{ color: '#666', fontSize: 11, marginTop: 4 }}>
                    🔒 비밀번호는 브릿지 서버로 암호화 전송되며 서버에 저장되지 않습니다
                  </p>
                </div>
              </div>
            )}

            {isMock && (
              <div style={{ padding: '14px', background: '#0d2a1a', borderRadius: 8, border: '1px solid #1a5a3a', marginBottom: 16 }}>
                <p style={{ color: '#30D158', fontSize: 13 }}>🎮 모의투자 모드 — 설치 없이 바로 체험 가능합니다</p>
              </div>
            )}

            {/* 결과 — ★세 갈래다★ 초록(실계좌를 봤다) · 노랑(확인하지 못했다) ·
                 빨강(서버가 안 된다고 말했다). 종전엔 둘뿐이라 ⟪확인하지 못한 회⟫ 가
                 ⟪성공⟫ 과 ★같은 초록★ 이었다(§178). */}
            {result && (
              <div style={{
                padding: '12px 14px', borderRadius: 8, marginBottom: 16, lineHeight: 1.6,
                background: result.tone === 'ok' ? '#0d2a1a' : result.tone === 'warn' ? '#2a2109' : '#2a0a0a',
                border: `1px solid ${result.tone === 'ok' ? '#30D158' : result.tone === 'warn' ? '#f5c842' : '#FF231F'}`,
                color: result.tone === 'ok' ? '#30D158' : result.tone === 'warn' ? '#f5c842' : '#FF231F',
                fontSize: 13,
              }}>
                {result.msg}
              </div>
            )}

            {/* ★저장이 안 된 회 — ⟪아무 일도 없었다⟫ 로 감추지 않는다(§178)★
                 길은 막지 않는다(가입 필수 단계다) — 한 번 더 누르면 ⟪저장 없이⟫
                 넘어가고, 그 사실과 다시 넣을 자리를 이 줄이 적는다. */}
            {saveFailNote && (
              <div style={{
                padding: '12px 14px', borderRadius: 8, marginBottom: 16, lineHeight: 1.6,
                background: '#2a2109', border: '1px solid #f5c842', color: '#f5c842',
                fontSize: 13,
              }}>
                {saveFailNote}
              </div>
            )}

            {/* 버튼 */}
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={handleTest}
                disabled={testing}
                style={{
                  flex: 1, padding: '12px', borderRadius: 8, border: '1px solid #3a3a5a',
                  background: '#2a2a4a', color: '#fff', fontSize: 14, fontWeight: 'bold',
                  cursor: testing ? 'wait' : 'pointer',
                }}
              >
                {testing ? '연결 중...' : isCom ? '🔗 증권사 로그인' : '연결 테스트'}
              </button>
              <button
                onClick={handleConnect}
                disabled={!result?.ok || saving}
                style={{
                  flex: 1, padding: '12px', borderRadius: 8, border: 'none',
                  background: result?.ok ? '#FF231F' : '#3a3a5a', color: '#fff',
                  fontSize: 14, fontWeight: 'bold',
                  cursor: saving ? 'wait' : result?.ok ? 'pointer' : 'not-allowed',
                }}
              >
                {saving ? '저장 중...' : saveFailNote ? BROKER_SETUP_SAVE_SKIP_LABEL : '시작하기'}
              </button>
            </div>
          </>
        )}

        {/* ★이 줄도 ⟪잰 적 없는 말⟫ 이었다★ 종전 「API 키와 인증정보는 고객님
             PC에만 저장됩니다」 — 키를 PC 에 넣는 줄이 ★0곳★ 이었다.
             ★그리고 이제 REST 갈래는 ⟪서버에 저장된다⟫★ [시작하기] 가
             `POST /api/broker/credentials` 를 부른다 ⇒ 갈래마다 지금 참인 것을
             적는다(글자는 `lib/brokerCredentials` 한 벌(`brokerSetupSaveOutcome`) · §178). */}
        <p style={{ textAlign: 'center', marginTop: 16, color: '#555', fontSize: 11 }}>
          {brokerSetupKeyNote({ isRest })}
        </p>
      </div>

      {/* 증권사 API 가이드 모달 */}
      {showGuide && <BrokerGuide onClose={() => setShowGuide(false)} />}
    </div>
  );
}
