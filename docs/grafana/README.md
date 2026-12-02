# Grafana 대시보드 — Alpha System v9

## 임포트 절차

1. Grafana 좌측 메뉴 → `+` (Add) → **Import dashboard**
2. `alpha-v9.json` 파일 업로드 (또는 JSON 붙여넣기)
3. Datasource 선택 → 백엔드의 Prometheus 인스턴스
4. **Import**

## 사전 조건

알파시스템 백엔드의 `/metrics` 엔드포인트가 Prometheus 에 등록되어 있어야 합니다.

`prometheus.yml` 예시:
```yaml
scrape_configs:
  - job_name: alpha-system
    metrics_path: /metrics
    scrape_interval: 15s
    static_configs:
      - targets: ['localhost:8000']   # 또는 백엔드 호스트
```

## 패널 13개

| ID | 제목 | 메트릭 |
|----|------|--------|
| 1 | 📈 Paper Equity (KOSPI) | `alpha_paper_equity{asset_class="kospi"}` |
| 2 | 📈 Paper P&L % (KOSPI) | `alpha_paper_pnl_pct{asset_class="kospi"}` |
| 3 | 🏆 Champion Score (KOSPI) | `alpha_autoresearch_champion_score{asset_class="kospi"}` |
| 4 | 🏆 Champion Score (Crypto) | `alpha_autoresearch_champion_score{asset_class="crypto"}` |
| 5 | 📊 Paper Ticks Rate (/min) | `rate(alpha_paper_ticks_total[5m])` |
| 6 | 💹 Paper Trades (cumulative) | `sum(alpha_paper_trades_total) by (asset_class, side)` |
| 7 | 🔬 Autoresearch Cycles (kept/discarded) | `rate(alpha_autoresearch_cycles_total[10m])` |
| 8 | ⏱ Cycle Duration Heatmap | `alpha_autoresearch_cycle_duration_seconds_bucket` |
| 9 | 🤖 Anthropic Requests Rate | `rate(alpha_anthropic_requests_total[10m])` |
| 10 | 💰 Anthropic Tokens (input/output) | `alpha_anthropic_tokens_total` |
| 11 | ⚡ Workflow Runs (24h) | `increase(alpha_workflow_runs_total[24h])` |
| 12 | 📨 HTTP Requests Rate | `rate(alpha_http_requests_total[5m])` |
| 13 | 🕓 HTTP p95 latency | `histogram_quantile(0.95, ...)` |

## 권장 알람

Prometheus alertmanager 또는 Grafana alerting:

```promql
# Anthropic 일일 비용 한도 80% 초과
sum(alpha_anthropic_tokens_total{direction="input"}) > 800000

# Paper trading 가용 인스턴스 0
absent(alpha_paper_equity)

# HTTP 5xx 오류율 5% 초과
sum(rate(alpha_http_errors_total{status_code=~"5.."}[5m]))
  / sum(rate(alpha_http_requests_total[5m])) > 0.05
```
