import { Flex, Typography } from 'antd'
import { useState } from 'react'
import type { CompareRow } from '../engine/derive'
import type { Product } from '../engine/types'
import { PRODUCT_NAMES, PRODUCTS } from '../engine/derive'
import { longDate, monthLabel, naira } from '../engine/format'
import { palette, potColor } from '../theme/tokens'
import { useIsPhone } from './useIsPhone'

// Drawn at roughly the size it is shown, so the labels stay readable: wide on a laptop, narrow on a phone.
const LAPTOP = { W: 900, H: 300, pad: { left: 64, right: 32, top: 16, bottom: 32 }, labels: 7 }
const PHONE = { W: 360, H: 240, pad: { left: 48, right: 16, top: 12, bottom: 28 }, labels: 3 }

/** Interest earned over time, one line per product. Hover or tap a month to read it. */
export function InterestChart({ rows, marker, was }: { rows: CompareRow[]; marker?: string; was?: { rows: CompareRow[]; product: Product } }) {
  const [hover, setHover] = useState<number>()
  const { W, H, pad: PAD, labels } = useIsPhone() ? PHONE : LAPTOP
  if (rows.length < 2) return null
  const max = Math.max(1, ...rows.flatMap((r) => PRODUCTS.map((p) => r.interest[p])), ...(was?.rows.map((r) => r.interest[was.product]) ?? []))
  const step = niceStep(max / 4)
  const top = Math.ceil(max / step) * step
  const x = (i: number) => PAD.left + (i / (rows.length - 1)) * (W - PAD.left - PAD.right)
  const y = (v: number) => H - PAD.bottom - (v / top) * (H - PAD.top - PAD.bottom)
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
  const every = Math.max(1, Math.ceil((rows.length - 1) / (labels - 1)))
  const markerIndex = marker ? rows.findIndex((r) => r.date >= marker) : -1
  const active = hover ?? (markerIndex >= 0 ? markerIndex : undefined)

  return (
    <Flex vertical gap={12}>
      <Flex gap={16} wrap>
        {PRODUCTS.map((p) => (
          <Flex key={p} align="center" gap={6}>
            <span style={{ width: 14, height: 3, borderRadius: 2, background: potColor[p] }} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{PRODUCT_NAMES[p]}</Typography.Text>
          </Flex>
        ))}
        {was && (
          <Flex align="center" gap={6}>
            <span style={{ width: 14, height: 0, borderTop: `2px dashed ${potColor[was.product]}`, opacity: 0.6 }} />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{PRODUCT_NAMES[was.product]} · your saved plan</Typography.Text>
          </Flex>
        )}
      </Flex>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Interest earned over time by plan" onMouseLeave={() => setHover(undefined)} style={{ touchAction: 'pan-y' }}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={palette.line} />
            <text x={PAD.left - 10} y={y(t) + 4} textAnchor="end" fontSize="11" fill={palette.faint}>
              {short(t)}
            </text>
          </g>
        ))}
        {rows.map((r, i) =>
          i % every === 0 || i === rows.length - 1 ? (
            <text key={`label-${r.date}`} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill={palette.faint}>
              {monthLabel(r.date).replace(/ 20(\d\d)$/, " '$1")}
            </text>
          ) : null,
        )}
        {was && was.rows.length === rows.length && (
          <polyline fill="none" stroke={potColor[was.product]} strokeOpacity={0.6} strokeWidth={2} strokeDasharray="6 5" points={was.rows.map((r, i) => `${x(i)},${y(r.interest[was.product])}`).join(' ')} />
        )}
        {PRODUCTS.map((p) => (
          <polyline key={p} fill="none" stroke={potColor[p]} strokeWidth={p === 'mmf' ? 2.5 : 2} strokeLinejoin="round" points={rows.map((r, i) => `${x(i)},${y(r.interest[p])}`).join(' ')} />
        ))}
        {active !== undefined && (
          <g>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} stroke={palette.lineStrong} strokeDasharray="4 4" />
            {PRODUCTS.map((p) => (
              <circle key={p} cx={x(active)} cy={y(rows[active].interest[p])} r={4} fill={potColor[p]} />
            ))}
          </g>
        )}
        {rows.map((r, i) => (
          <rect key={`hit-${r.date}`} x={x(i) - (W / rows.length) / 2} y={PAD.top} width={W / rows.length} height={H - PAD.top - PAD.bottom} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
        ))}
      </svg>
      {active !== undefined && (
        <Flex gap={16} wrap>
          <Typography.Text type="secondary">By {longDate(rows[active].date)}:</Typography.Text>
          {PRODUCTS.map((p) => (
            <Typography.Text key={p} className="num" style={{ color: potColor[p] }}>
              {naira(rows[active].interest[p])}
            </Typography.Text>
          ))}
        </Flex>
      )}
    </Flex>
  )
}

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(Math.max(1, raw)))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow
}

function short(kobo: number): string {
  const n = kobo / 100
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, '')}m`
  if (n >= 1_000) return `₦${Math.round(n / 1_000)}k`
  return `₦${Math.round(n)}`
}
