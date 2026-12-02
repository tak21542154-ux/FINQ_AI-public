/**
 * ToolWindowHost — 열린 부가서비스를 ToolWindow(플로팅 창)로 렌더(#28)
 *
 * useToolWindowStore.openTool 에 맞는 패널을 창 본문에 넣는다.
 * 부가서비스 탭들이 메인 화면을 덮지 않고 이동·크기조절 가능한 창으로 뜬다.
 */
import ToolWindow from './ToolWindow'
import { useToolWindowStore } from '../../store/useToolWindowStore'
import TrainingSystem from '../../screens/TrainingSystem'
import WChartPanel from '../trading/WChartPanel'
import MultiOrderbook from '../trading/MultiOrderbook'
import ThemePanel from '../trading/ThemePanel'
import OrderbookPlayback from '../trading/OrderbookPlayback'
import MarketplacePanel from '../marketplace/MarketplacePanel'
import WebhookPanel from '../webhooks/WebhookPanel'
import InvestmentDashboard from '../analysis/InvestmentDashboard'

const TOOL_META: Record<string, { title: string; render: () => JSX.Element }> = {
  training: { title: '트레이닝', render: () => <TrainingSystem /> },
  wchart: { title: 'W차트', render: () => <WChartPanel /> },
  multibook: { title: '멀티호가', render: () => <MultiOrderbook /> },
  theme: { title: '테마', render: () => <ThemePanel /> },
  playback: { title: '호가플레이어', render: () => <OrderbookPlayback /> },
  marketplace: { title: '전략마켓', render: () => <MarketplacePanel /> },
  webhooks: { title: '웹훅', render: () => <WebhookPanel /> },
  analysis: { title: '투자분석', render: () => <InvestmentDashboard /> },
}

export default function ToolWindowHost() {
  const openTool = useToolWindowStore((s) => s.openTool)
  if (!openTool) return null
  const meta = TOOL_META[openTool]
  if (!meta) return null
  return (
    <ToolWindow title={meta.title}>
      <div className="h-full overflow-auto">{meta.render()}</div>
    </ToolWindow>
  )
}
