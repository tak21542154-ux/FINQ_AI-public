'use client';
import { useState } from 'react';
import { brokerConnectSupport } from '@/lib/brokerConnectSupport';

// ─── 증권사 API 가이드 데이터 ────────────────────────────────────────────────────

interface BrokerGuideData {
  id: string;
  name: string;
  type: 'rest' | 'com' | 'mock';
  logo: string;
  apiName: string;
  applyUrl: string;
  docUrl: string;
  fee: string;
  processDays: string;
  steps: string[];
  notes: string[];
  keyFields: { label: string; example: string }[];
}

const BROKER_GUIDES: BrokerGuideData[] = [
  {
    id: 'hantu',
    name: '한국투자증권',
    type: 'rest',
    logo: '🏦',
    apiName: 'KIS Developers (REST API)',
    applyUrl: 'https://apiportal.koreainvestment.com/',
    docUrl: 'https://apiportal.koreainvestment.com/apiservice',
    fee: '무료',
    processDays: '즉시 발급',
    steps: [
      '한국투자증권 계좌 개설 (앱/지점)',
      'KIS Developers 접속 → 회원가입',
      '내 앱 → 앱 등록 → "알파시스템" 입력',
      'AppKey / AppSecret 즉시 발급',
      '알파시스템에 AppKey + AppSecret + 계좌번호 입력',
    ],
    notes: [
      '실전투자/모의투자 각각 별도 AppKey 발급 필요',
      'WebSocket 실시간 시세 지원',
      '주문 API 1일 제한: 없음',
    ],
    keyFields: [
      { label: 'AppKey', example: 'PSjBw1U2....' },
      { label: 'AppSecret', example: 'q1bnuuBE....' },
      { label: '계좌번호', example: '50123456-01' },
    ],
  },
  {
    id: 'kiwoom',
    name: '키움증권',
    type: 'com',
    logo: '🦁',
    apiName: 'OpenAPI+ (COM 모듈)',
    applyUrl: 'https://www.kiwoom.com/h/common/openapi',
    docUrl: 'https://openapi.kiwoom.com/intro',
    fee: '무료',
    processDays: '신청 후 1~2 영업일',
    steps: [
      '키움증권 계좌 개설 (주식거래 계좌)',
      '영웅문4 PC 버전 설치 및 로그인',
      '메뉴 → 계좌 → Open API 사용 신청',
      '신청 후 1~2 영업일 이내 승인',
      '알파시스템 브릿지 서버 설치 후 키움 로그인',
    ],
    notes: [
      'Windows PC 전용 (COM 모듈)',
      '알파시스템 브릿지 서버 필요',
      '공인인증서로 로그인',
      '주문 초당 5건 제한',
    ],
    keyFields: [
      { label: '방식', example: 'COM 모듈 (API Key 없음)' },
      { label: '로그인', example: '키움 ID/PW + 공인인증서' },
    ],
  },
  {
    id: 'ebest',
    name: 'LS증권 (이베스트)',
    type: 'com',
    logo: '📈',
    apiName: 'xingAPI (COM 모듈)',
    applyUrl: 'https://openapi.ls-sec.co.kr/',
    docUrl: 'https://openapi.ls-sec.co.kr/intro',
    fee: '무료',
    processDays: '즉시 (테스트 서버) / 실서버 1~3일',
    steps: [
      'LS증권 (이베스트) 계좌 개설',
      'LS Open API 포털 접속 → 신청',
      'xingAPI 모듈 다운로드 및 설치',
      '알파시스템 브릿지 서버 설치',
      'xingAPI ID/PW로 로그인',
    ],
    notes: [
      'Windows PC 전용 (COM 모듈)',
      '테스트 서버 무료 제공 (모의투자 가능)',
      '알파시스템 브릿지 서버 필요',
    ],
    keyFields: [
      { label: '방식', example: 'xingAPI COM (API Key 없음)' },
      { label: '로그인', example: 'xingAPI ID/PW' },
    ],
  },
  {
    id: 'daishin',
    name: '대신증권',
    type: 'com',
    logo: '💼',
    apiName: 'Creon Plus (COM 모듈)',
    applyUrl: 'https://money2.creontrade.com/e5/mboard/ptype_basic/HTS_Plus_System/DW_Basic_List_Page.aspx?m=9000&p=8841&v=8714',
    docUrl: 'https://money2.creontrade.com',
    fee: '무료',
    processDays: '즉시 승인',
    steps: [
      '대신증권 계좌 개설',
      'CREON+ HTS 설치 및 실행',
      '메뉴 → CREON Plus 신청',
      '알파시스템 브릿지 서버 설치',
      'CREON ID/PW + 공인인증서로 로그인',
    ],
    notes: [
      'Windows PC 전용 (COM 모듈)',
      'Creon HTS와 동시 실행 불가',
      '알파시스템 브릿지 서버 필요',
    ],
    keyFields: [
      { label: '방식', example: 'Creon Plus COM (API Key 없음)' },
      { label: '로그인', example: 'Creon ID/PW + 공인인증서' },
    ],
  },
  {
    id: 'nh',
    name: 'NH투자증권',
    type: 'rest',
    logo: '🌾',
    apiName: 'QV Open API (REST API)',
    applyUrl: 'https://openapi.nhqv.com/',
    docUrl: 'https://openapi.nhqv.com/document',
    fee: '무료',
    processDays: '즉시 발급',
    steps: [
      'NH투자증권 계좌 개설',
      'QV Open API 포털 접속 → 로그인',
      '앱 등록 → AppKey / AppSecret 발급',
      '알파시스템에 AppKey + AppSecret + 계좌번호 입력',
    ],
    notes: [
      'REST API 기반 — 브릿지 서버 불필요',
      '실전/모의투자 별도 AppKey',
      '초당 20건 주문 제한',
    ],
    keyFields: [
      { label: 'AppKey', example: 'NHxxxxxxxx' },
      { label: 'AppSecret', example: 'xxxxxxxx' },
      { label: '계좌번호', example: '701234567890' },
    ],
  },
  {
    id: 'samsung',
    name: '삼성증권',
    type: 'rest',
    logo: '💠',
    apiName: 'POP API (REST API)',
    applyUrl: 'https://openapi.samsungpop.com/',
    docUrl: 'https://openapi.samsungpop.com/docs',
    fee: '무료',
    processDays: '즉시 발급',
    steps: [
      '삼성증권 계좌 개설 (mPOP 앱 또는 지점)',
      'POP API 포털 접속 → 앱 등록',
      'AppKey / AppSecret 발급',
      '알파시스템에 키 정보 입력',
    ],
    notes: [
      'REST API 기반 — 브릿지 서버 불필요',
      'WebSocket 실시간 시세 지원',
    ],
    keyFields: [
      { label: 'AppKey', example: 'Pxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' },
      { label: 'AppSecret', example: 'xxxxxxxxxxxxxxxx' },
      { label: '계좌번호', example: '12345678901' },
    ],
  },
  {
    id: 'mirae',
    name: '미래에셋증권',
    type: 'rest',
    logo: '🚀',
    apiName: 'OpenAPI (REST API)',
    applyUrl: 'https://openapi.miraeasset.com/',
    docUrl: 'https://openapi.miraeasset.com/apiservice',
    fee: '무료',
    processDays: '즉시 발급',
    steps: [
      '미래에셋증권 계좌 개설',
      'OpenAPI 포털 접속 → 앱 등록',
      'AppKey / AppSecret 즉시 발급',
      '알파시스템에 키 정보 입력',
    ],
    notes: [
      'REST API 기반 — 브릿지 서버 불필요',
      '실전/모의투자 별도 키',
    ],
    keyFields: [
      { label: 'AppKey', example: 'MAxxxxxxxxxxxxxxx' },
      { label: 'AppSecret', example: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' },
      { label: '계좌번호', example: '12345678901' },
    ],
  },
  {
    id: 'toss',
    name: '토스증권',
    type: 'rest',
    logo: '💚',
    apiName: 'Toss Invest API (REST API)',
    applyUrl: 'https://openapi.tossinvest.com/',
    docUrl: 'https://openapi.tossinvest.com/docs',
    fee: '무료',
    processDays: '즉시 발급',
    steps: [
      '토스증권 계좌 개설 (토스 앱)',
      'Toss Invest Open API 포털 접속',
      '개발자 등록 → AppKey / AppSecret 발급',
      '알파시스템에 키 정보 입력',
    ],
    notes: [
      'REST API 기반 — 브릿지 서버 불필요',
      '국내주식 매매 지원',
    ],
    keyFields: [
      { label: 'AppKey', example: 'tixxxxxxxxxxxxxxx' },
      { label: 'AppSecret', example: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' },
      { label: '계좌번호', example: '1234567890' },
    ],
  },
  {
    id: 'db',
    name: 'DB증권 (DB금융투자)',
    type: 'rest',
    logo: '🏢',
    apiName: 'OpenAPI (REST API)',
    applyUrl: 'https://openapi.db-fi.com/',
    docUrl: 'https://openapi.db-fi.com/docs',
    fee: '무료',
    processDays: '즉시 발급',
    steps: [
      'DB증권 (DB금융투자) 계좌 개설',
      'OpenAPI 포털 접속 → 앱 등록',
      'AppKey / AppSecret 발급',
      '알파시스템에 키 정보 입력',
    ],
    notes: [
      'REST API 기반 — 브릿지 서버 불필요',
      '국내주식 매매 지원',
    ],
    keyFields: [
      { label: 'AppKey', example: 'DBxxxxxxxxxxxxxxx' },
      { label: 'AppSecret', example: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' },
      { label: '계좌번호', example: '12345678901' },
    ],
  },
];

/**
 * ★붙을 수 없는 증권사의 꼬리표★ 왼쪽 목록에서 ⟪누르기 전에⟫ 보이게 한다.
 * 판정·글자는 `lib/brokerConnectSupport` 한 벌에서만 받는다(갈라지면 또 거짓을 말한다).
 * 붙는 증권사에서는 `null` — ★0픽셀★ 이다.
 */
function BrokerUnsupportedBadge({ brokerId }: { brokerId: string }) {
  const s = brokerConnectSupport(brokerId);
  if (s.connectable) return null;
  return (
    <span style={{
      marginLeft: 6, fontSize: 10, padding: '1px 5px', borderRadius: 4,
      background: 'rgba(245,158,11,0.12)', color: '#f59e0b',
      border: '1px solid rgba(245,158,11,0.45)',
    }}>{s.badge}</span>
  );
}

/**
 * ★왜 붙지 않는지 — 신청 절차·앱키 발급 주소보다 ⟪먼저⟫★
 * 상자 꼴은 「증권사 API 연결」(`BrokerSetup.tsx`)의 그것과 같다 — ★새 색 0개★.
 * 붙는 증권사에서는 `null` 이다.
 */
function BrokerUnsupportedNotice({ brokerId, brokerName }: { brokerId: string; brokerName: string }) {
  const s = brokerConnectSupport(brokerId, brokerName);
  if (s.note === '') return null;
  return (
    <div style={{
      background: 'rgba(245,158,11,0.10)', borderRadius: 12, padding: '12px 14px',
      marginBottom: 20, border: '1px solid rgba(245,158,11,0.45)',
    }}>
      <div style={{ color: '#f59e0b', fontSize: 12, fontWeight: 'bold', marginBottom: 4 }}>
        ⚠ {s.badge}
      </div>
      <div style={{ color: '#e8c07d', fontSize: 12, lineHeight: 1.6 }}>
        {s.note}
      </div>
    </div>
  );
}

// ─── 메인 컴포넌트 ───────────────────────────────────────────────────────────────

interface Props {
  onClose?: () => void;
}

export default function BrokerGuide({ onClose }: Props) {
  const [selectedId, setSelectedId] = useState<string>('hantu');
  const [search, setSearch] = useState('');

  const guide = BROKER_GUIDES.find(b => b.id === selectedId);

  const filtered = search
    ? BROKER_GUIDES.filter(b => b.name.includes(search) || b.apiName.toLowerCase().includes(search.toLowerCase()))
    : BROKER_GUIDES;

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.85)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        style={{
          width: '900px', maxWidth: '95vw', height: '80vh',
          background: '#12122a', borderRadius: 16,
          border: '1px solid #2a2a4a', display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* 헤더 */}
        <div style={{
          padding: '18px 24px', borderBottom: '1px solid #2a2a4a',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: '#0d0d20',
        }}>
          <div>
            <h2 style={{ color: '#FFD60A', fontSize: 18, fontWeight: 'bold', margin: 0 }}>
              📋 증권사 API 신청 가이드
            </h2>
            <p style={{ color: '#888', fontSize: 12, margin: '4px 0 0' }}>
              알파시스템 연동을 위한 증권사별 API 신청 방법
            </p>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              style={{
                background: 'transparent', border: '1px solid #3a3a5a',
                color: '#aaa', borderRadius: 8, padding: '6px 14px',
                fontSize: 13, cursor: 'pointer',
              }}
            >
              닫기
            </button>
          )}
        </div>

        {/* 본문: 2열 레이아웃 */}
        <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
          {/* 왼쪽: 증권사 목록 */}
          <div style={{
            width: '220px', borderRight: '1px solid #2a2a4a',
            overflowY: 'auto', padding: '12px 8px',
            background: '#0d0d20',
          }}>
            {/* 검색 */}
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="검색..."
              style={{
                width: '100%', padding: '8px 10px', borderRadius: 8,
                background: '#1a1a3a', border: '1px solid #3a3a5a',
                color: '#fff', fontSize: 12, marginBottom: 8, boxSizing: 'border-box',
              }}
            />

            {/* REST API 그룹 */}
            <div style={{ color: '#555', fontSize: 10, padding: '6px 8px 4px', textTransform: 'uppercase', letterSpacing: 1 }}>
              REST API
            </div>
            {filtered.filter(b => b.type === 'rest').map(b => (
              <button
                key={b.id}
                onClick={() => setSelectedId(b.id)}
                style={{
                  width: '100%', textAlign: 'left', padding: '10px 12px',
                  borderRadius: 8, marginBottom: 4, cursor: 'pointer',
                  background: selectedId === b.id ? '#1e1e4a' : 'transparent',
                  border: selectedId === b.id ? '1px solid #4a4aaa' : '1px solid transparent',
                  color: selectedId === b.id ? '#fff' : '#aaa',
                  fontSize: 13,
                  transition: 'all 0.15s',
                }}
              >
                <span style={{ marginRight: 8 }}>{b.logo}</span>
                {b.name}
                <span style={{
                  marginLeft: 6, fontSize: 10, padding: '1px 5px', borderRadius: 4,
                  background: '#0d2a0d', color: '#30D158', border: '1px solid #1a5a1a',
                }}>REST</span>
                <BrokerUnsupportedBadge brokerId={b.id} />
              </button>
            ))}

            {/* COM 그룹 */}
            <div style={{ color: '#555', fontSize: 10, padding: '10px 8px 4px', textTransform: 'uppercase', letterSpacing: 1 }}>
              COM 모듈
            </div>
            {filtered.filter(b => b.type === 'com').map(b => (
              <button
                key={b.id}
                onClick={() => setSelectedId(b.id)}
                style={{
                  width: '100%', textAlign: 'left', padding: '10px 12px',
                  borderRadius: 8, marginBottom: 4, cursor: 'pointer',
                  background: selectedId === b.id ? '#1e1e4a' : 'transparent',
                  border: selectedId === b.id ? '1px solid #4a4aaa' : '1px solid transparent',
                  color: selectedId === b.id ? '#fff' : '#aaa',
                  fontSize: 13,
                  transition: 'all 0.15s',
                }}
              >
                <span style={{ marginRight: 8 }}>{b.logo}</span>
                {b.name}
                <span style={{
                  marginLeft: 6, fontSize: 10, padding: '1px 5px', borderRadius: 4,
                  background: '#2a1a00', color: '#FF9F0A', border: '1px solid #5a3a00',
                }}>COM</span>
                <BrokerUnsupportedBadge brokerId={b.id} />
              </button>
            ))}
          </div>

          {/* 오른쪽: 상세 가이드 */}
          {guide && (
            <div style={{ flex: 1, overflowY: 'auto', padding: '24px 28px' }}>
              {/* ★붙지 않는다는 사실이 ⟪맨 위⟫ 다 — 「API 신청하기 →」 보다 먼저 읽힌다★ */}
              <BrokerUnsupportedNotice brokerId={guide.id} brokerName={guide.name} />

              {/* 증권사 헤더 */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
                <span style={{ fontSize: 40 }}>{guide.logo}</span>
                <div>
                  <h3 style={{ color: '#fff', fontSize: 20, fontWeight: 'bold', margin: 0 }}>
                    {guide.name}
                  </h3>
                  <span style={{ color: '#888', fontSize: 13 }}>{guide.apiName}</span>
                </div>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                  <a
                    href={guide.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '8px 16px', borderRadius: 8, background: '#FFD60A',
                      color: '#000', fontSize: 12, fontWeight: 'bold', textDecoration: 'none',
                    }}
                  >
                    API 신청하기 →
                  </a>
                  <a
                    href={guide.docUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      padding: '8px 16px', borderRadius: 8, background: '#1e1e4a',
                      border: '1px solid #3a3a6a', color: '#aaa', fontSize: 12,
                      textDecoration: 'none',
                    }}
                  >
                    공식 문서
                  </a>
                </div>
              </div>

              {/* 기본 정보 */}
              <div style={{
                display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12,
                marginBottom: 24, padding: '16px', background: '#0d0d20',
                borderRadius: 12, border: '1px solid #2a2a4a',
              }}>
                <div>
                  <span style={{ color: '#555', fontSize: 11 }}>이용료</span>
                  <p style={{ color: '#30D158', fontSize: 15, fontWeight: 'bold', margin: '4px 0 0' }}>{guide.fee}</p>
                </div>
                <div>
                  <span style={{ color: '#555', fontSize: 11 }}>발급 소요 시간</span>
                  <p style={{ color: '#FFD60A', fontSize: 15, fontWeight: 'bold', margin: '4px 0 0' }}>{guide.processDays}</p>
                </div>
                <div>
                  <span style={{ color: '#555', fontSize: 11 }}>API 방식</span>
                  <p style={{ color: '#fff', fontSize: 14, margin: '4px 0 0' }}>
                    {guide.type === 'rest' ? '🌐 REST API (인터넷)' : '🖥️ COM 모듈 (로컬)'}
                  </p>
                </div>
                <div>
                  <span style={{ color: '#555', fontSize: 11 }}>브릿지 서버</span>
                  <p style={{ color: guide.type === 'com' ? '#FF9F0A' : '#30D158', fontSize: 14, margin: '4px 0 0' }}>
                    {guide.type === 'com' ? '⚠️ 필요 (자동 설치)' : '✅ 불필요'}
                  </p>
                </div>
              </div>

              {/* 신청 절차 */}
              <div style={{ marginBottom: 24 }}>
                <h4 style={{ color: '#FFD60A', fontSize: 14, fontWeight: 'bold', marginBottom: 14 }}>
                  📝 신청 절차
                </h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {guide.steps.map((step, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                      <div style={{
                        width: 26, height: 26, borderRadius: '50%',
                        background: '#FFD60A', color: '#000',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 12, fontWeight: 'bold', flexShrink: 0,
                      }}>
                        {i + 1}
                      </div>
                      <p style={{ color: '#ddd', fontSize: 14, margin: 0, lineHeight: 1.6 }}>{step}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 입력 키 정보 */}
              <div style={{ marginBottom: 24 }}>
                <h4 style={{ color: '#3b82f6', fontSize: 14, fontWeight: 'bold', marginBottom: 14 }}>
                  🔑 알파시스템에 입력할 정보
                </h4>
                <div style={{
                  background: '#0d0d20', borderRadius: 12, border: '1px solid #1e2a4a',
                  overflow: 'hidden',
                }}>
                  {guide.keyFields.map((field, i) => (
                    <div key={i} style={{
                      padding: '12px 16px',
                      borderBottom: i < guide.keyFields.length - 1 ? '1px solid #1a1a3a' : 'none',
                      display: 'flex', alignItems: 'center', gap: 16,
                    }}>
                      <span style={{ color: '#aaa', fontSize: 13, width: 100, flexShrink: 0 }}>{field.label}</span>
                      <code style={{
                        color: '#60a5fa', fontSize: 12, fontFamily: 'monospace',
                        background: '#0a0a1a', padding: '3px 8px', borderRadius: 4,
                        maxWidth: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}>
                        {field.example}
                      </code>
                    </div>
                  ))}
                </div>
              </div>

              {/* 유의사항 */}
              {guide.notes.length > 0 && (
                <div>
                  <h4 style={{ color: '#FF9F0A', fontSize: 14, fontWeight: 'bold', marginBottom: 14 }}>
                    ⚠️ 유의사항
                  </h4>
                  <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                    {guide.notes.map((note, i) => (
                      <li key={i} style={{
                        color: '#bbb', fontSize: 13, marginBottom: 8,
                        paddingLeft: 16, position: 'relative', lineHeight: 1.5,
                      }}>
                        <span style={{ position: 'absolute', left: 0, color: '#FF9F0A' }}>•</span>
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 하단 CTA */}
              <div style={{
                marginTop: 28, padding: '16px 20px',
                background: '#0a1a2a', borderRadius: 12,
                border: '1px solid #1a3a5a',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <div>
                  <p style={{ color: '#60a5fa', fontSize: 13, fontWeight: 'bold', margin: 0 }}>
                    API 발급 완료 후
                  </p>
                  <p style={{ color: '#777', fontSize: 12, margin: '4px 0 0' }}>
                    상단 연결 설정에서 {guide.name} 선택 후 키 입력
                  </p>
                </div>
                <div style={{
                  padding: '8px 16px', borderRadius: 8,
                  background: '#FFD60A', color: '#000',
                  fontSize: 12, fontWeight: 'bold',
                }}>
                  ✅ 가이드 완료
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
