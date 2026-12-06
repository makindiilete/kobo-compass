import { AppstoreOutlined, CalendarOutlined, LineChartOutlined, SettingOutlined, WalletOutlined } from '@ant-design/icons'
import { Alert, Badge, Flex, Typography } from 'antd'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { PRODUCT_NAMES } from '../engine/derive'
import type { SyncStatus } from '../store/StoreContext'
import { useStore } from '../store/useStore'
import { fonts, palette } from '../theme/tokens'

const LINKS = [
  { to: '/today', label: 'Today', icon: <AppstoreOutlined /> },
  { to: '/compare', label: 'Compare', icon: <LineChartOutlined /> },
  { to: '/plan', label: 'Plan', icon: <CalendarOutlined /> },
  { to: '/pots', label: 'Pots', icon: <WalletOutlined /> },
  { to: '/settings', label: 'Settings', icon: <SettingOutlined /> },
]

const SYNC_TEXT: Record<SyncStatus, { text: string; status: 'success' | 'processing' | 'warning' | 'error' | 'default' }> = {
  off: { text: 'Only on this device', status: 'default' },
  loading: { text: 'Loading from your Gist…', status: 'processing' },
  saved: { text: 'Synced · phone and laptop', status: 'success' },
  saving: { text: 'Saving…', status: 'processing' },
  unsaved: { text: 'Saving shortly…', status: 'processing' },
  conflict: { text: 'Changed on another device', status: 'warning' },
  error: { text: "Couldn't sync", status: 'error' },
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="none" stroke={palette.gold} strokeWidth="2" />
      <path d="M16 6 L20 16 L16 26 L12 16 Z" fill={palette.gold} />
      <circle cx="16" cy="16" r="2.2" fill={palette.sidebar} />
    </svg>
  )
}

export function Shell() {
  const { state, sync, isSample } = useStore()
  const navigate = useNavigate()
  const s = SYNC_TEXT[sync.status]
  const links = LINKS.map((l) => (
    <NavLink key={l.to} to={l.to} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
      {l.icon}
      <span>{l.label}</span>
    </NavLink>
  ))
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <Flex align="center" gap={10} style={{ padding: '0 8px' }}>
          <Logo />
          <span style={{ fontFamily: fonts.display, fontWeight: 700, fontSize: 18, color: palette.text }}>Kobo Compass</span>
        </Flex>
        <Flex vertical gap={4}>
          {links}
        </Flex>
        <Flex vertical gap={4} style={{ marginTop: 'auto', padding: 12, borderRadius: 12, background: palette.card, border: `1px solid ${palette.line}` }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Your plan
          </Typography.Text>
          <Typography.Text strong>{PRODUCT_NAMES[state.settings.plan]}</Typography.Text>
          <Badge status={s.status} text={<span style={{ color: palette.muted, fontSize: 12 }}>{s.text}</span>} />
        </Flex>
      </nav>
      <main className="main">
        {isSample && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 20 }}
            title="You are looking at a made-up sample plan."
            description="Connect your private Gist in Settings (the first card, “Sync with a private Gist”) to load your own figures. Nothing here is real money."
            action={<a onClick={() => navigate('/settings')}>Open Settings</a>}
          />
        )}
        {sync.status === 'conflict' && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 20 }}
            title="Your data changed on another device since this one last synced."
            action={<a onClick={() => navigate('/settings')}>Choose which to keep</a>}
          />
        )}
        <Outlet />
      </main>
      <nav className="bottom-tabs" aria-label="Main">
        {links}
      </nav>
    </div>
  )
}
