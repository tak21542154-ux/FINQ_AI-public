import React, { useState, useEffect } from 'react';

interface NewsItem {
  id: number;
  title: string;
  summary: string;
  url: string;
  source: string;
  category: string;
  tags: string[];
  published_at: string;
  score: number;
}

export default function AINewsPage() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // ★§178 정직 원칙 — 더미 뉴스 제거됨★
  //   과거 이 페이지는 API 연동 전이라는 이유로 **실재하지 않는 뉴스**를
  //   500ms 지연까지 넣어 진짜 로딩처럼 표시했다:
  //     "Google DeepMind AI 안전성 새 프레임워크 발표" (url: example.com/news1)
  //     "증권가 'AI 반도체 수요 폭증' — 삼성전자 목표가 상향" (source: 네이버금융)
  //   출처(Reddit/GitHub/HackerNews/네이버금융)와 점수(95·87·82·78)까지 붙어
  //   실제 수집 결과로 보였고, 링크는 전부 example.com 이었다.
  //   ※항목 3의 요약에는 컴플라이언스 금지어 '자동매매'도 들어 있었다.
  //   뉴스 수집 API 가 붙기 전까지는 **미연동임을 명시**한다.
  useEffect(() => {
    setNews([]);
    setLoading(false);
  }, []);

  const categories = [
    { id: 'all', label: '전체', icon: '📰' },
    { id: 'headline', label: '오늘의 핵심', icon: '⭐' },
    { id: 'today', label: 'TODAY', icon: '📅' },
    { id: 'tools', label: 'TOOLS', icon: '🔧' },
    { id: 'community', label: 'COMMUNITY', icon: '💬' },
    { id: 'research', label: 'RESEARCH', icon: '📊' }
  ];

  const filteredNews = selectedCategory === 'all' 
    ? news 
    : news.filter(item => item.category === selectedCategory);

  const getSourceColor = (source: string) => {
    const colors: { [key: string]: string } = {
      'Reddit': '#FF4500',
      'GitHub': '#181717',
      'HackerNews': '#FF6600',
      '네이버금융': '#03C75A'
    };
    return colors[source] || '#64748b';
  };

  const getTagColor = (tag: string) => {
    const colors: { [key: string]: string } = {
      'DEEP DIVE': '#8b5cf6',
      'NEW': '#22c55e',
      'TRENDING': '#f59e0b',
      'AI': '#3b82f6',
      'TOOLS': '#ec4899',
      'TRADING': '#10b981'
    };
    return colors[tag] || '#64748b';
  };

  if (loading) {
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '400px',
        color: '#94a3b8'
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>📰</div>
          <div>뉴스를 불러오는 중...</div>
        </div>
      </div>
    );
  }

  // 수집 API 미연동 — 빈 상태 + 사유(§178: 예시 뉴스로 대체하지 않음)
  if (news.length === 0) {
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '400px',
        color: '#94a3b8',
        backgroundColor: '#0f172a',
      }}>
        <div style={{ textAlign: 'center', maxWidth: 480, padding: 24 }}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>📰</div>
          <div style={{ fontSize: 16, color: '#e2e8f0', marginBottom: 8 }}>
            뉴스 수집이 아직 연동되지 않았습니다
          </div>
          <div style={{ fontSize: 13, lineHeight: 1.6 }}>
            뉴스 수집 API가 연결되면 이곳에 실제 기사만 표시됩니다.
            예시 기사로 대체하지 않습니다.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      padding: '24px',
      maxWidth: '1400px',
      margin: '0 auto',
      backgroundColor: '#0f172a',
      minHeight: '100vh'
    }}>
      {/* Header */}
      <div style={{
        marginBottom: '32px',
        paddingBottom: '24px',
        borderBottom: '1px solid #1e293b'
      }}>
        <h1 style={{
          fontSize: '32px',
          fontWeight: '700',
          color: '#f1f5f9',
          marginBottom: '8px',
          display: 'flex',
          alignItems: 'center',
          gap: '12px'
        }}>
          📰 AI Trading Lab
        </h1>
        <p style={{
          fontSize: '14px',
          color: '#94a3b8'
        }}>
          AI와 트레이딩 관련 최신 뉴스를 한눈에
        </p>
      </div>

      {/* Category Filter */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '24px',
        overflowX: 'auto',
        paddingBottom: '8px'
      }}>
        {categories.map(cat => (
          <button
            key={cat.id}
            onClick={() => setSelectedCategory(cat.id)}
            style={{
              padding: '10px 16px',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: selectedCategory === cat.id ? '#3b82f6' : '#1e293b',
              color: selectedCategory === cat.id ? '#ffffff' : '#94a3b8',
              fontSize: '14px',
              fontWeight: '500',
              cursor: 'pointer',
              transition: 'all 0.2s',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
            onMouseEnter={(e) => {
              if (selectedCategory !== cat.id) {
                e.currentTarget.style.backgroundColor = '#334155';
              }
            }}
            onMouseLeave={(e) => {
              if (selectedCategory !== cat.id) {
                e.currentTarget.style.backgroundColor = '#1e293b';
              }
            }}
          >
            <span>{cat.icon}</span>
            <span>{cat.label}</span>
          </button>
        ))}
      </div>

      {/* Hero Card - 첫 번째 뉴스 강조 */}
      {filteredNews.length > 0 && (selectedCategory === 'all' || selectedCategory === 'headline') && (
        <div style={{
          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
          borderRadius: '16px',
          padding: '32px',
          marginBottom: '24px',
          border: '1px solid #334155',
          boxShadow: '0 4px 6px rgba(0, 0, 0, 0.3)'
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '16px'
          }}>
            <span style={{
              fontSize: '12px',
              fontWeight: '600',
              color: '#fbbf24',
              textTransform: 'uppercase',
              letterSpacing: '0.05em'
            }}>
              ⭐ 오늘의 핵심
            </span>
          </div>
          <h2 style={{
            fontSize: '28px',
            fontWeight: '700',
            color: '#f1f5f9',
            marginBottom: '12px',
            lineHeight: '1.3'
          }}>
            {filteredNews[0].title}
          </h2>
          <p style={{
            fontSize: '16px',
            color: '#cbd5e1',
            marginBottom: '20px',
            lineHeight: '1.6'
          }}>
            {filteredNews[0].summary}
          </p>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            flexWrap: 'wrap'
          }}>
            {filteredNews[0].tags.map(tag => (
              <span
                key={tag}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '12px',
                  fontWeight: '600',
                  backgroundColor: getTagColor(tag) + '20',
                  color: getTagColor(tag),
                  border: `1px solid ${getTagColor(tag)}40`
                }}
              >
                {tag}
              </span>
            ))}
            <span style={{
              padding: '6px 12px',
              borderRadius: '6px',
              fontSize: '12px',
              fontWeight: '500',
              backgroundColor: getSourceColor(filteredNews[0].source) + '20',
              color: getSourceColor(filteredNews[0].source),
              border: `1px solid ${getSourceColor(filteredNews[0].source)}40`
            }}>
              {filteredNews[0].source}
            </span>
            <span style={{
              fontSize: '13px',
              color: '#64748b',
              marginLeft: 'auto'
            }}>
              {filteredNews[0].published_at}
            </span>
          </div>
        </div>
      )}

      {/* News Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))',
        gap: '16px'
      }}>
        {filteredNews.slice(1).map(item => (
          <a
            key={item.id}
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'block',
              backgroundColor: '#1e293b',
              borderRadius: '12px',
              padding: '20px',
              border: '1px solid #334155',
              textDecoration: 'none',
              transition: 'all 0.2s',
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#3b82f6';
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 8px 12px rgba(0, 0, 0, 0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = '#334155';
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = 'none';
            }}
          >
            <h3 style={{
              fontSize: '16px',
              fontWeight: '600',
              color: '#f1f5f9',
              marginBottom: '8px',
              lineHeight: '1.4'
            }}>
              {item.title}
            </h3>
            <p style={{
              fontSize: '14px',
              color: '#94a3b8',
              marginBottom: '16px',
              lineHeight: '1.5'
            }}>
              {item.summary}
            </p>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap'
            }}>
              {item.tags.map(tag => (
                <span
                  key={tag}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '4px',
                    fontSize: '11px',
                    fontWeight: '600',
                    backgroundColor: getTagColor(tag) + '20',
                    color: getTagColor(tag)
                  }}
                >
                  {tag}
                </span>
              ))}
              <span style={{
                padding: '4px 8px',
                borderRadius: '4px',
                fontSize: '11px',
                fontWeight: '500',
                backgroundColor: getSourceColor(item.source) + '20',
                color: getSourceColor(item.source)
              }}>
                {item.source}
              </span>
              <span style={{
                fontSize: '12px',
                color: '#64748b',
                marginLeft: 'auto'
              }}>
                {item.published_at}
              </span>
            </div>
          </a>
        ))}
      </div>

      {/* Empty State */}
      {filteredNews.length === 0 && (
        <div style={{
          textAlign: 'center',
          padding: '64px 20px',
          color: '#64748b'
        }}>
          <div style={{ fontSize: '64px', marginBottom: '16px' }}>🔍</div>
          <div style={{ fontSize: '18px', fontWeight: '500', marginBottom: '8px' }}>
            뉴스가 없습니다
          </div>
          <div style={{ fontSize: '14px' }}>
            다른 카테고리를 선택해보세요
          </div>
        </div>
      )}
    </div>
  );
}
