import React, { useState, useEffect } from 'react';
import { authFetch } from '@/lib/auth';
import {
  type BrokerCredLoad,
  BROKER_CRED_SAVE_BAD_SHAPE,
  brokerCredDeleteFailText,
  brokerCredKeyNote,
  brokerCredListView,
  brokerCredSaveFailText,
  brokerListFailText,
} from '@/lib/brokerCredentials';

interface Broker {
  code: string;
  name: string;
}

interface Credential {
  id: number;
  broker_code: string;
  broker_name: string;
  account_no: string | null;
  auto_login: boolean;
  last_login_at: string | null;
  // ★값이 아니라 ⟪있는가⟫ 둘뿐이다★ 서버(`broker_auth.get_credentials`)가 센
  //   참거짓이고, AppKey·AppSecret 의 값·앞자리는 한 글자도 오지 않는다(보안 원칙).
  //   옛 서버는 이 둘을 안 싣는다 ⇒ `undefined` 인 회는 0픽셀이다(§178).
  has_api_key?: boolean;
  has_hts_login?: boolean;
}

export interface SessionStatus {
  connected: boolean;
  broker_code: string;
}

interface BrokerLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  token?: string;
  onSessionChange?: (status: SessionStatus) => void;
}

/*
  ★맨 `fetch` 가 아니라 `authFetch` 다★ 아래 세 길(`POST`·`GET`·`DELETE
  /api/broker/credentials`)은 백엔드에서 전부 `get_current_user` 를 끼고 있다
  (`alpha-backend/app/api/routes/broker_auth.py`) — 맨 `fetch` 에는 이 앱의
  `Authorization: Bearer …` 머리가 0건이라, ★로그인한 고객이 눌러도 401★ 이었다.
  `authFetch` 는 그 머리를 붙이고 401 이면 리프레시로 1회 재시도한다.
  ⟪증권사 목록⟫(`/list`)은 백엔드가 로그인 없이도 답하지만(같은 파일), 같은 창에서
  두 벌을 쓰지 않으려고 같은 길로 둔다 — 머리 한 줄이 더 붙는 것이 전부다.
*/
const BROKER_PATH = '/api/broker';

const theme = {
  gold: '#C9A84C',
  goldLight: '#E8C96A',
  goldDark: '#A07828',
  burgundy: '#6B1E3C',
  burgundyLight: '#8B2E54',
  bg: '#1A0A12',
  surface: '#2A1422',
  border: '#4A2535',
  text: '#F5E6D0',
  textMuted: '#A08070',
};

export const BrokerLoginModal: React.FC<BrokerLoginModalProps> = ({ isOpen, onClose, token: _token, onSessionChange: _onSessionChange }) => {
  const [brokers, setBrokers] = useState<Broker[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [selectedBroker, setSelectedBroker] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [certPw, setCertPw] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [autoLogin, setAutoLogin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  /** 「저장된 계정」 영역이 ⟪받는 중⟫·⟪못 받았다⟫·⟪0건⟫ 을 갈라 말한다(§178). */
  const [credLoad, setCredLoad] = useState<BrokerCredLoad>({ kind: 'loading' });
  /** 증권사 고르는 칸이 비어 있는 ⟪사유⟫ — 「필수입니다」로 둘러대지 않는다. */
  const [brokersFail, setBrokersFail] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      // 창을 다시 열 때 앞 회의 사유를 끌고 가지 않는다.
      setMessage('');
      setBrokersFail(null);
      setCredLoad({ kind: 'loading' });
      fetchBrokers();
      fetchCredentials();
    }
  }, [isOpen]);

  const fetchBrokers = async () => {
    try {
      const res = await authFetch(`${BROKER_PATH}/list`);
      if (!res.ok) {
        // ★사정을 버리지 않는다★ 종전엔 목록이 빈 채로 남아, [저장] 을 누르면
        //   「증권사, 아이디, 비밀번호는 필수입니다」가 떴다 — 고를 칸이 없는데도.
        setBrokers([]);
        setBrokersFail(brokerListFailText(res.status));
        return;
      }
      const data = await res.json().catch(() => null);
      const rows = Array.isArray(data?.brokers) ? data.brokers : null;
      if (rows === null) {
        setBrokers([]);
        setBrokersFail(brokerListFailText(res.status));
        return;
      }
      setBrokers(rows);
      setBrokersFail(null);
    } catch {
      // 응답 자체를 못 받았다(네트워크) — 사유 글자가 그 회를 말한다.
      setBrokers([]);
      setBrokersFail(brokerListFailText(null));
    }
  };

  const fetchCredentials = async () => {
    try {
      const res = await authFetch(`${BROKER_PATH}/credentials`);
      if (!res.ok) {
        // ★읽던 줄은 지우지 않는다★ 지우면 ⟪등록한 적 없다⟫ 가 더 그럴듯해진다.
        setCredLoad({ kind: 'failed', status: res.status });
        return;
      }
      const data = await res.json().catch(() => null);
      const rows = Array.isArray(data?.credentials) ? (data.credentials as Credential[]) : null;
      if (rows === null) {
        // 받았는데 ⟪목록 칸⟫ 이 없었다 — 0건과 다르다(§178).
        setCredLoad({ kind: 'badShape' });
        return;
      }
      setCredentials(rows);
      setCredLoad({ kind: 'ok', rows: rows.length });
    } catch {
      setCredLoad({ kind: 'failed', status: null });
    }
  };

  const handleSave = async () => {
    if (!selectedBroker || !loginId || !password) {
      setMessage('증권사, 아이디, 비밀번호는 필수입니다.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const res = await authFetch(`${BROKER_PATH}/credentials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broker_code: selectedBroker,
          login_id: loginId,
          password,
          cert_pw: certPw,
          account_no: accountNo,
          auto_login: autoLogin,
        }),
      });
      if (!res.ok) {
        // ★종전에 ⟪한 글자도⟫ 서지 않던 자리다★ 401·422·5xx 가 전부 침묵이었다.
        //   ★적어 넣은 값은 지우지 않는다★ 다시 눌러 볼 수 있어야 한다.
        setMessage(`❌ ${brokerCredSaveFailText(res.status)}`);
        return;
      }
      const data = await res.json().catch(() => null);
      if (data?.status !== 'ok') {
        setMessage(`❌ ${BROKER_CRED_SAVE_BAD_SHAPE}`);
        fetchCredentials();
        return;
      }
      setMessage('✅ 저장 완료');
      setLoginId('');
      setPassword('');
      setCertPw('');
      setAccountNo('');
      fetchCredentials();
    } catch {
      setMessage(`❌ ${brokerCredSaveFailText(null)}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`${BROKER_PATH}/credentials/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        // ★지워진 것처럼 두지 않는다★ 종전엔 `console.error` 뿐이라 화면이 그대로였다.
        setMessage(`❌ ${brokerCredDeleteFailText(res.status)}`);
        fetchCredentials();
        return;
      }
      setMessage('');
      fetchCredentials();
    } catch {
      setMessage(`❌ ${brokerCredDeleteFailText(null)}`);
    }
  };

  const credListView = brokerCredListView(credLoad);

  if (!isOpen) return null;

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.75)', display: 'flex',
      alignItems: 'center', justifyContent: 'center',
    }}>
      <div style={{
        background: theme.bg, border: `1px solid ${theme.goldDark}`,
        borderRadius: 12, width: 480, maxHeight: '90vh',
        overflow: 'auto', padding: 28, position: 'relative',
        boxShadow: `0 0 40px ${theme.burgundy}88`,
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <h2 style={{ color: theme.gold, margin: 0, fontSize: 20, fontWeight: 700, letterSpacing: 1 }}>
            🏦 증권사 자동로그인
          </h2>
          <button onClick={onClose} style={{
            background: 'none', border: 'none', color: theme.textMuted,
            fontSize: 22, cursor: 'pointer', lineHeight: 1,
          }}>✕</button>
        </div>

        {/* Form */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ color: theme.textMuted, fontSize: 12 }}>증권사 선택</label>
          <select value={selectedBroker} onChange={e => setSelectedBroker(e.target.value)}
            style={selectStyle(theme)}>
            <option value="">-- 선택 --</option>
            {brokers.map(b => (
              <option key={b.code} value={b.code}>{b.name}</option>
            ))}
          </select>
          {brokersFail && (
            <div style={{ color: '#ff6b6b', fontSize: 12, marginTop: -4 }}>{brokersFail}</div>
          )}

          <label style={{ color: theme.textMuted, fontSize: 12 }}>아이디</label>
          <input value={loginId} onChange={e => setLoginId(e.target.value)}
            placeholder="HTS 아이디" style={inputStyle(theme)} />

          <label style={{ color: theme.textMuted, fontSize: 12 }}>비밀번호</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)}
            placeholder="HTS 비밀번호" style={inputStyle(theme)} />

          <label style={{ color: theme.textMuted, fontSize: 12 }}>공인인증서 비밀번호 (선택)</label>
          <input type="password" value={certPw} onChange={e => setCertPw(e.target.value)}
            placeholder="공인인증서 비밀번호" style={inputStyle(theme)} />

          <label style={{ color: theme.textMuted, fontSize: 12 }}>계좌번호 (선택)</label>
          <input value={accountNo} onChange={e => setAccountNo(e.target.value)}
            placeholder="계좌번호" style={inputStyle(theme)} />

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', color: theme.text }}>
            <input type="checkbox" checked={autoLogin} onChange={e => setAutoLogin(e.target.checked)}
              style={{ accentColor: theme.gold, width: 16, height: 16 }} />
            자동로그인 활성화
          </label>

          {message && (
            <div style={{ color: message.startsWith('✅') ? theme.gold : '#ff6b6b', fontSize: 13 }}>
              {message}
            </div>
          )}

          <button onClick={handleSave} disabled={saving} style={{
            background: saving ? theme.border : `linear-gradient(135deg, ${theme.gold}, ${theme.goldDark})`,
            color: '#1A0A12', border: 'none', borderRadius: 8, padding: '12px 0',
            fontWeight: 700, fontSize: 15, cursor: saving ? 'not-allowed' : 'pointer',
            letterSpacing: 0.5, transition: 'all 0.2s',
          }}>
            {saving ? '저장 중...' : '💾 자격증명 저장'}
          </button>
        </div>

        {/*
          Saved Credentials List
          ★종전엔 `credentials.length > 0` 하나로 갈려 있었다★ 그래서 ⟪받아 오는 중⟫·
          ⟪못 받아 왔다⟫·⟪정말 0건⟫ 이 모두 ⟪영역이 통째로 없다⟫ 였다 — 고객에게는
          조회가 401 로 막힌 회와 등록한 적 없는 회가 구별되지 않았다(§178).
          이제 세 회가 서로 다른 한 줄을 적고, 줄이 있는 회에만 표를 그린다.
        */}
        <div style={{ marginTop: 28 }}>
          <div style={{ color: theme.gold, fontSize: 13, fontWeight: 600, marginBottom: 12,
            borderBottom: `1px solid ${theme.border}`, paddingBottom: 8 }}>
            저장된 계정
          </div>
          {credListView.kind === 'note' ? (
            <div style={{ color: credListView.failed ? '#ff6b6b' : theme.textMuted, fontSize: 12 }}>
              {credListView.note}
            </div>
          ) : (
            credentials.map(c => (
              <div key={c.id} style={{
                background: theme.surface, border: `1px solid ${theme.border}`,
                borderRadius: 8, padding: '10px 14px', marginBottom: 8,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              }}>
                <div>
                  <div style={{ color: theme.text, fontWeight: 600, fontSize: 14 }}>
                    {c.broker_name}
                    {c.auto_login && (
                      <span style={{
                        marginLeft: 8, background: theme.burgundy,
                        color: theme.gold, fontSize: 10, padding: '2px 6px', borderRadius: 4,
                      }}>AUTO</span>
                    )}
                  </div>
                  {c.account_no && (
                    <div style={{ color: theme.textMuted, fontSize: 12, marginTop: 2 }}>
                      계좌: {c.account_no}
                    </div>
                  )}
                  {/*
                    ★종전엔 ⟪HTS 아이디만 저장된 계정⟫ 과 ⟪API 키가 저장된 계정⟫ 이
                    0픽셀 다르지 않았다★ — 「실전 전환 준비」 가 보는 칸은 API 키 쪽인데
                    고객은 무엇이 모자란지 가릴 길이 0곳이었다. 모르는 회는 침묵한다.
                  */}
                  {(() => {
                    const note = brokerCredKeyNote(c);
                    if (note.kind === 'silent') return null;
                    return (
                      <div style={{
                        color: note.kind === 'present' ? theme.textMuted : theme.goldLight,
                        fontSize: 11, marginTop: 4, lineHeight: 1.45, maxWidth: 340,
                      }}>
                        {note.text}
                      </div>
                    );
                  })()}
                </div>
                <button onClick={() => handleDelete(c.id)} style={{
                  background: 'none', border: `1px solid ${theme.border}`,
                  color: theme.textMuted, borderRadius: 6, padding: '4px 10px',
                  cursor: 'pointer', fontSize: 12,
                }}>삭제</button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

type Theme = typeof theme;
function inputStyle(theme: Theme) {
  return {
    background: '#2A1422',
    border: '1px solid #4A2535',
    borderRadius: 8,
    color: '#F5E6D0',
    padding: '10px 12px',
    fontSize: 14,
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box' as const,
  };
}

function selectStyle(theme: Theme) {
  return {
    background: '#2A1422',
    border: '1px solid #4A2535',
    borderRadius: 8,
    color: '#F5E6D0',
    padding: '10px 12px',
    fontSize: 14,
    outline: 'none',
    width: '100%',
    boxSizing: 'border-box' as const,
    cursor: 'pointer',
  };
}

export default BrokerLoginModal;
