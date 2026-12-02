// 탭바 — 기존 ALPHA-LABEL 5개 탭 정밀 재현 + 커스텀 헤더
//   홈 · 시스템 · 계좌 · 정보 · 시세
// 신규 기능(예약매매/인스턴스/SNIPER)은 시스템 탭 안에서 카드로 진입

import { Tabs } from 'expo-router';
import { Platform, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight } from '@/constants/colors';
import { ModeProvider } from '../../src/context/ModeContext';
import TopHeader from '../../src/ui/TopHeader';
import { FillToast } from '../../src/ui';
import { INFO_TAB_LABEL } from '../../src/lib/conditionSearchGuide';
import { SYSTEM_TAB_LABEL } from '../../src/lib/scheduledResumeGuide';
import { useNotificationUnread } from '../../src/hooks/useNotificationUnread';

type IconName = keyof typeof Ionicons.glyphMap;

function TabIcon({ name, focused, color }: { name: IconName; focused: boolean; color: string }) {
  return <Ionicons name={focused ? name : (`${name}-outline` as IconName)} size={22} color={color} />;
}

function TabLayoutInner() {
  /**
   * ★상단줄 알림 아이콘의 빨간 점은 여기서 «한 번» 센다(조각 ᵈʳᵛ-ʰᵈʳᵈᵒᵗ)★
   *
   * 헤더(`TopHeader`)는 켜 둔 탭마다 하나씩 만들어진다 — `BottomTabView` 가
   * `routes.map` 안에서 `header({...})` 를 부르기 때문이다. 그래서 헤더가 직접
   * 세면 같은 조회가 탭 수만큼 나간다. 이 자리에서 세어 넘기면 한 번이다.
   *
   * ★언제 다시 세는가★ 훅은 `useFocusEffect` 로 세고(타이머 없음 — 폰 배터리),
   * 그 포커스가 사는 동안 **포그라운드로 푸시가 도착한 회**에 한 번 더 센다
   * (`lib/notificationBus` · 조각 ᵈʳᵛ-ʰᵈʳᵈᵒᵗ²). 이 `_layout` 은 루트 스택의
   * `(tabs)` 갈래에 있으므로, 고객이 알림함(`/notifications` — 스택 위의 다른
   * 화면)에서 **돌아올 때**도 다시 센다. 그래서 다 읽고 돌아오면 점이 사라지고,
   * ★탭에 머무는 동안 도착한 알림도 그 자리에서 점을 켠다.★
   */
  const notificationUnread = useNotificationUnread();
  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: Colors.tabActive,
        tabBarInactiveTintColor: Colors.tabInactive,
        tabBarStyle: {
          backgroundColor: Colors.tabBackground,
          borderTopColor: Colors.tabBorder,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 84 : 62,
          paddingBottom: Platform.OS === 'ios' ? 28 : 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: FontSize.xs,
          fontWeight: FontWeight.semibold,
          letterSpacing: 0.2,
        },
        header: () => <TopHeader variant="main" notificationUnread={notificationUnread} />,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '홈',
          tabBarIcon: ({ focused, color }) => <TabIcon name="home" focused={focused} color={color} />,
        }}
      />
      <Tabs.Screen
        name="system"
        options={{
          title: SYSTEM_TAB_LABEL,
          tabBarIcon: ({ focused, color }) => <TabIcon name="stats-chart" focused={focused} color={color} />,
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: '계좌',
          tabBarIcon: ({ focused, color }) => <TabIcon name="wallet" focused={focused} color={color} />,
        }}
      />
      <Tabs.Screen
        name="info"
        options={{
          title: INFO_TAB_LABEL,
          tabBarIcon: ({ focused, color }) => <TabIcon name="reader" focused={focused} color={color} />,
        }}
      />
      <Tabs.Screen
        name="market"
        options={{
          title: '시세',
          tabBarIcon: ({ focused, color }) => <TabIcon name="trending-up" focused={focused} color={color} />,
        }}
      />

      {/* 신규 v9 화면들 — 탭바 hide (시스템 탭에서 카드로 진입) */}
      <Tabs.Screen name="instances" options={{ href: null }} />
      <Tabs.Screen name="scheduled" options={{ href: null }} />
      <Tabs.Screen name="sniper" options={{ href: null }} />
      <Tabs.Screen name="crypto-home" options={{ href: null }} />
    </Tabs>
    {/* D13 — 체결 알림 배너 (전 탭 위 오버레이, 실체결만) */}
    <FillToast />
    </View>
  );
}

export default function TabLayout() {
  return (
    <ModeProvider>
      <TabLayoutInner />
    </ModeProvider>
  );
}
