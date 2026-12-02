import { Routes, Route, Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import { useAuthStore } from './stores/authStore'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Users from './pages/Users'
import MemberList from './pages/MemberList'
import UnifiedMembers from './pages/UnifiedMembers'
import TrialManage from './pages/TrialManage'
import LicenseManage from './pages/LicenseManage'
import ExpiryManage from './pages/ExpiryManage'
import ChurnRisk from './pages/ChurnRisk'
import CRM from './pages/CRM'
import Stocks from './pages/Stocks'
import StrategyManage from './pages/StrategyManage'
import BrokerMonitor from './pages/BrokerMonitor'
import InstanceMonitor from './pages/InstanceMonitor'
import SniperMonitor from './pages/SniperMonitor'
import ScheduledStrategyMonitor from './pages/ScheduledStrategyMonitor'
import AdminAuditActions from './pages/AdminAuditActions'
import UserActivity from './pages/UserActivity'
import RiskMonitor from './pages/RiskMonitor'
import AssetClassOverview from './pages/AssetClassOverview'
import TradeMonitor from './pages/TradeMonitor'
import Orders from './pages/Orders'
import Analytics from './pages/Analytics'
import TrafficAnalytics from './pages/TrafficAnalytics'
import RuleInterest from './pages/RuleInterest'
import ProfitStats from './pages/ProfitStats'
import NotificationManage from './pages/NotificationManage'
import Settings from './pages/Settings'
import Notices from './pages/Notices'
import HomepageMembers from './pages/HomepageMembers'
import HomepageContent from './pages/HomepageContent'
import HomepageInquiry from './pages/HomepageInquiry'
import HomepageStats from './pages/HomepageStats'
import CustomerService from './pages/CustomerService'
import SupportBoard from './pages/SupportBoard'
import CoinStrategyManage from './pages/CoinStrategyManage'
import MemberSystemTradingMonitor from './pages/MemberSystemTradingMonitor'
import TradingScreen from './pages/TradingScreen'
import MockTradingPlayground from './pages/MockTradingPlayground'
import BacktestPreview from './pages/BacktestPreview'
import AutoResearch from './pages/AutoResearch'
import PaperTradingMonitor from './pages/PaperTradingMonitor'
import VenuesMonitor from './pages/VenuesMonitor'
import KisBroker from './pages/KisBroker'
import AuditLog from './pages/AuditLog'
import BrokerSessions from './pages/BrokerSessions'
import LivePrices from './pages/LivePrices'
import ActivationFunnel from './pages/ActivationFunnel'
import LicenseReminders from './pages/LicenseReminders'
import LivePriceHealth from './pages/LivePriceHealth'
import Login from './pages/Login'
import SocialTrading from './pages/SocialTrading'
import RealtimeChat from './pages/RealtimeChat'
import AIRecommend from './pages/AIRecommend'
import AINewsPage from './pages/AINewsPage'
import StrategyImagePropose from './pages/StrategyImagePropose'
import AITeamPage from './pages/AITeamPage'
import AccessLogs from './pages/AccessLogs'
import TradeLogs from './pages/TradeLogs'
import MarketOverview from './pages/MarketOverview'
import PlatformHalt from './pages/PlatformHalt'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  if (!isAuthenticated) return <Navigate to="/login" replace />
  return <>{children}</>
}

export default function App() {
  const hydrate = useAuthStore(s => s.hydrate)
  useEffect(() => { hydrate() }, [hydrate])

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route index element={<Dashboard />} />

        {/* 회원 */}
        <Route path="users" element={<Users />} />
        <Route path="members" element={<MemberList />} />
        <Route path="unified-members" element={<UnifiedMembers />} />
        <Route path="trial" element={<TrialManage />} />
        <Route path="license" element={<LicenseManage />} />
        <Route path="expiry" element={<ExpiryManage />} />
        <Route path="churn-risk" element={<ChurnRisk />} />
        <Route path="crm" element={<CRM />} />
        <Route path="member-system-trading" element={<MemberSystemTradingMonitor />} />

        {/* 운영 */}
        <Route path="stocks" element={<Stocks />} />
        <Route path="strategies" element={<StrategyManage />} />
        <Route path="broker" element={<BrokerMonitor />} />
        <Route path="instances" element={<InstanceMonitor />} />
        <Route path="sniper" element={<SniperMonitor />} />
        <Route path="scheduled" element={<ScheduledStrategyMonitor />} />
        <Route path="platform-halt" element={<PlatformHalt />} />

        {/* v10 어드민 고도화 */}
        <Route path="v10/audit-actions" element={<AdminAuditActions />} />
        <Route path="v10/asset-classes" element={<AssetClassOverview />} />
        <Route path="v10/activity" element={<UserActivity />} />
        <Route path="v10/risk" element={<RiskMonitor />} />
        <Route path="v11/activation" element={<ActivationFunnel />} />
        <Route path="v13/license-reminders" element={<LicenseReminders />} />
        <Route path="v14/live-price-health" element={<LivePriceHealth />} />
        <Route path="trade" element={<TradeMonitor />} />
        <Route path="orders" element={<Orders />} />
        <Route path="trading" element={<TradingScreen />} />
        <Route path="v10/mock-trading" element={<MockTradingPlayground />} />
        <Route path="v10/backtest" element={<BacktestPreview />} />
        <Route path="coin" element={<CoinStrategyManage />} />

        {/* 분석 */}
        <Route path="analytics" element={<Analytics />} />
        <Route path="traffic" element={<TrafficAnalytics />} />
        <Route path="rule-interest" element={<RuleInterest />} />
        <Route path="market-overview" element={<MarketOverview />} />
        <Route path="profit" element={<ProfitStats />} />

        {/* v9.2 AI */}
        <Route path="autoresearch" element={<AutoResearch />} />
        <Route path="paper-trading" element={<PaperTradingMonitor />} />

        {/* v9.3 NXT */}
        <Route path="venues" element={<VenuesMonitor />} />

        {/* v9.4 실거래 게이트 */}
        <Route path="kis-broker" element={<KisBroker />} />
        <Route path="audit-log" element={<AuditLog />} />
        <Route path="access-logs" element={<AccessLogs />} />
        <Route path="trade-logs" element={<TradeLogs />} />
        <Route path="broker-sessions" element={<BrokerSessions />} />
        <Route path="live-prices" element={<LivePrices />} />

        {/* 고객 상담 */}
        <Route path="cs" element={<CustomerService />} />
        <Route path="support" element={<SupportBoard />} />

        {/* 관리 */}
        <Route path="notifications" element={<NotificationManage />} />
        <Route path="settings" element={<Settings />} />
        <Route path="notices" element={<Notices />} />

        {/* 홈페이지 관리 */}
        <Route path="hp/members" element={<HomepageMembers />} />
        <Route path="hp/content" element={<HomepageContent />} />
        <Route path="hp/inquiry" element={<HomepageInquiry />} />
        <Route path="hp/stats" element={<HomepageStats />} />

        {/* 소셜 트레이딩 */}
        <Route path="social" element={<SocialTrading />} />
        <Route path="chat" element={<RealtimeChat />} />
        <Route path="ai-recommend" element={<AIRecommend />} />
        <Route path="ai-news" element={<AINewsPage />} />
        <Route path="strategy-image" element={<StrategyImagePropose />} />

        {/* AI팀 (SSOT: GET /api/admin/ai-team) */}
        <Route path="ai-team" element={<AITeamPage />} />
      </Route>
    </Routes>
  )
}
