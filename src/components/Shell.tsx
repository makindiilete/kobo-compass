import { AppstoreOutlined, CalendarOutlined, ExperimentOutlined, LineChartOutlined, SettingOutlined, WalletOutlined } from '@ant-design/icons'
import { Alert, Badge, Button, Flex, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { PRODUCT_NAMES } from '../engine/derive'
import { SYNC_TEXT } from '../store/syncText'
import { useStore } from '../store/useStore'
import { fonts, palette } from '../theme/tokens'
import { WhatIfBanner } from './WhatIfBanner'
import { WhatIfDrawer } from './WhatIfDrawer'

const LINKS = [
  { to: '/today', label: 'Today', icon: <AppstoreOutlined /> },
  { to: '/compare', label: 'Compare', icon: <LineChartOutlined /> },
  { to: '/plan', label: 'Plan', icon: <CalendarOutlined /> },
  { to: '/pots', label: 'Pots', icon: <WalletOutlined /> },
  { to: '/settings', label: 'Settings', icon: <SettingOutlined /> },
]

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
  const { state, sync, isSample, whatIf } = useStore()
  const navigate = useNavigate()
  const [whatIfOpen, setWhatIfOpen] = useState(false)
  // On a phone the content scrolls inside <main>: start each menu at its top.
  const mainRef = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  useEffect(() => {
    mainRef.current?.scrollTo(0, 0)
  }, [pathname])
  const openWhatIf = () => (whatIf.start(), setWhatIfOpen(true))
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
        <Button icon={<ExperimentOutlined />} onClick={openWhatIf} block>
          What if…
        </Button>
        <Flex vertical gap={4} style={{ marginTop: 'auto', padding: 12, borderRadius: 12, background: palette.card, border: `1px solid ${palette.line}` }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Your plan
          </Typography.Text>
          <Typography.Text strong>{PRODUCT_NAMES[state.settings.plan]}</Typography.Text>
          <Badge status={s.status} text={<span style={{ color: palette.muted, fontSize: 12 }}>{s.text}</span>} />
        </Flex>
      </nav>
      <main className="main" ref={mainRef}>
        <Flex justify="end" className="phone-only" style={{ marginBottom: 12 }}>
          <Button size="small" icon={<ExperimentOutlined />} onClick={openWhatIf}>
            What if…
          </Button>
        </Flex>
        <WhatIfBanner onOpen={() => setWhatIfOpen(true)} />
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
      <WhatIfDrawer open={whatIfOpen} onClose={() => setWhatIfOpen(false)} />
    </div>
  )
}
