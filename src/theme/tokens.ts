import { theme, type ThemeConfig } from 'antd'
import type { Product } from '../engine/types'

/** Night Ledger: ink ground, one gold accent for actions, a colour per pot. */
export const palette = {
  ink: '#0B1016',
  sidebar: '#0F151D',
  card: '#141B24',
  raised: '#1A2330',
  line: '#222D3A',
  lineStrong: '#2C3846',
  text: '#EEF2F6',
  soft: '#C9D2DC',
  muted: '#A3AFBC',
  faint: '#8592A0',
  gold: '#F4B740',
  goldInk: '#1B1404',
  goldSoft: '#2A2410',
  gain: '#3DD6B0',
  gainSoft: '#12302A',
  lime: '#C6E26B',
  limeSoft: '#252C12',
  out: '#FF8A7A',
  outSoft: '#331B18',
  info: '#6CB8FF',
  infoSoft: '#132538',
} as const

export const potColor: Record<Product, string> = {
  mmf: palette.gold,
  fund724: '#B39BFF',
  piggyvest: '#6CB8FF',
}

export const fonts = {
  display: "'Space Grotesk', Inter, system-ui, sans-serif",
  body: "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",
}

export const antdTheme: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: palette.gold,
    colorTextLightSolid: palette.goldInk,
    colorSuccess: palette.gain,
    colorError: palette.out,
    colorWarning: palette.gold,
    colorInfo: palette.info,
    colorLink: palette.gold,
    colorBgLayout: palette.ink,
    colorBgContainer: palette.card,
    colorBgElevated: palette.raised,
    colorBorder: palette.lineStrong,
    colorBorderSecondary: palette.line,
    colorText: palette.text,
    colorTextSecondary: palette.muted,
    colorTextTertiary: palette.faint,
    fontFamily: fonts.body,
    fontSize: 14,
    borderRadius: 10,
    borderRadiusLG: 16,
    controlHeight: 40,
    controlHeightLG: 44,
  },
  components: {
    Card: { colorBgContainer: palette.card, paddingLG: 24 },
    Table: { colorBgContainer: palette.card, headerBg: palette.sidebar, rowHoverBg: palette.raised },
    Modal: { contentBg: palette.card, headerBg: palette.card },
    Input: { colorBgContainer: palette.sidebar },
    InputNumber: { colorBgContainer: palette.sidebar },
    Select: { colorBgContainer: palette.sidebar },
    DatePicker: { colorBgContainer: palette.sidebar },
    Button: { primaryColor: palette.goldInk, fontWeight: 600 },
    Segmented: { itemSelectedBg: palette.raised, trackBg: palette.sidebar },
    Tooltip: { colorBgSpotlight: palette.raised, colorTextLightSolid: palette.text },
  },
}
