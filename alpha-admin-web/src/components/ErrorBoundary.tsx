import { Component, ErrorInfo, ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { hasError: boolean; message: string; stack: string }

/**
 * 앱 전역 에러 경계. 렌더 중 예외가 나도 흰 화면 대신 원인을 화면에 표시한다.
 * (이전: ErrorBoundary 부재 → 어떤 예외든 통째로 흰 화면 → 원인 불명)
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '', stack: '' }

  static getDerivedStateFromError(err: Error): State {
    return { hasError: true, message: err?.message || String(err), stack: err?.stack || '' }
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    // 콘솔에도 남겨 디버깅을 돕는다.
    console.error('[ErrorBoundary]', err, info?.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#0f1420', color: '#e7ebf0', fontFamily: 'Pretendard, "Malgun Gothic", sans-serif',
        padding: '24px',
      }}>
        <div style={{
          maxWidth: 560, width: '100%', background: '#161d2b', border: '1px solid #26303f',
          borderRadius: 16, padding: '28px 26px',
        }}>
          <div style={{ fontSize: 34, fontStyle: 'italic', fontWeight: 800, color: '#FF231F', lineHeight: 1 }}>α</div>
          <h1 style={{ fontSize: 19, fontWeight: 800, marginTop: 12 }}>화면을 표시하는 중 오류가 발생했습니다</h1>
          <p style={{ color: '#aab4c2', fontSize: 14, marginTop: 8, lineHeight: 1.6 }}>
            아래 오류 내용을 확인해 주세요. 백엔드 연결/DB 문제일 수 있습니다.
          </p>
          <pre style={{
            marginTop: 16, background: '#0f1420', border: '1px solid #26303f', borderRadius: 10,
            padding: '12px 14px', fontSize: 12.5, color: '#ff9aa6', whiteSpace: 'pre-wrap',
            wordBreak: 'break-word', maxHeight: 220, overflow: 'auto',
          }}>{this.state.message}</pre>
          <button
            onClick={() => { window.location.href = '/admin/' }}
            style={{
              marginTop: 18, background: '#e94560', color: '#fff', fontWeight: 800, fontSize: 14,
              border: 'none', borderRadius: 12, padding: '11px 20px', cursor: 'pointer',
            }}
          >다시 불러오기</button>
        </div>
      </div>
    )
  }
}
