import { App as AntApp, ConfigProvider } from 'antd'
import enGB from 'antd/locale/en_GB'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/Shell'
import { ComparePage } from './pages/Compare'
import { PlanPage } from './pages/Plan'
import { PotsPage } from './pages/Pots'
import { SettingsPage } from './pages/Settings'
import { TodayPage } from './pages/Today'
import { StoreProvider } from './store/StoreContext'
import { antdTheme } from './theme/tokens'

export default function App() {
  return (
    <ConfigProvider theme={antdTheme} locale={enGB}>
      <AntApp>
        <StoreProvider>
          <HashRouter>
            <Routes>
              <Route element={<Shell />}>
                <Route path="/today" element={<TodayPage />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/plan" element={<PlanPage />} />
                <Route path="/pots" element={<PotsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/today" replace />} />
              </Route>
            </Routes>
          </HashRouter>
        </StoreProvider>
      </AntApp>
    </ConfigProvider>
  )
}
