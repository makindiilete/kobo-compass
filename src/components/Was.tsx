import { Flex, Tag } from 'antd'
import type { ReactNode } from 'react'
import { naira } from '../engine/format'
import { palette } from '../theme/tokens'

interface Props {
  /** Your saved plan's figure. Leave out outside what-if mode: nothing extra shows. */
  was?: number
  /** The figure shown now (the trial's). */
  now: number
  /** True for a row that only exists in the trial. */
  isNew?: boolean
  align?: 'start' | 'end'
  children: ReactNode
}

/** In what-if mode, the saved plan's figure in small struck-through type above the trial's, when they differ. */
export function Was({ was, now, isNew, align = 'end', children }: Props) {
  if (!differs(was, now) && !isNew) return <>{children}</>
  return (
    <Flex vertical align={align === 'end' ? 'flex-end' : 'flex-start'} gap={0}>
      {isNew ? (
        <Tag color="gold" style={{ marginInlineEnd: 0, fontSize: 10, lineHeight: '16px' }}>
          new
        </Tag>
      ) : (
        <span className="num" style={{ fontSize: 12, color: palette.muted, textDecoration: 'line-through', lineHeight: 1.3, whiteSpace: 'nowrap' }}>
          {naira(was!)}
        </span>
      )}
      {children}
    </Flex>
  )
}

/** The saved plan's figure struck through, inline in a sentence; nothing when it hasn't changed. */
export function WasInline({ was, now, after = '' }: { was?: number; now: number; after?: string }) {
  if (!differs(was, now)) return null
  return (
    <span style={{ fontSize: 12, color: palette.muted, marginInline: 6 }}>
      <span className="num" style={{ textDecoration: 'line-through' }}>{naira(Math.abs(was!))}</span>
      {after}
    </span>
  )
}

/** True when the saved plan's figure differs from the trial's by at least ₦1. */
export function differs(was: number | undefined, now: number): boolean {
  return was !== undefined && Math.round(was / 100) !== Math.round(now / 100)
}
