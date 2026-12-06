import { Flex, Table, Typography } from 'antd'
import { compareWhatIf, type WhatIfRow } from '../engine/whatif'
import { naira, nairaSigned, shortDate } from '../engine/format'
import { useStore } from '../store/useStore'
import { palette } from '../theme/tokens'
import { StackedList } from './StackedList'
import { useIsPhone } from './useIsPhone'

/** Your plan against the trial, on the figures you plan by, plus every bill whose route changes. */
export function WhatIfCompare() {
  const { state, derived, real } = useStore()
  const phone = useIsPhone()
  const c = compareWhatIf(real.derived, derived, state.settings.end)
  const diff = (r: WhatIfRow) => <Diff value={r.trial - r.real} />
  return (
    <Flex vertical gap={12}>
      {phone ? (
        <StackedList<WhatIfRow>
          items={c.rows}
          rowKey={(r) => r.label}
          render={(r) => (
            <Flex vertical gap={2}>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>{r.label}</Typography.Text>
              <Flex justify="space-between" align="baseline" gap={8} wrap>
                <span className="num">
                  {naira(r.real)} → <strong>{naira(r.trial)}</strong>
                </span>
                {diff(r)}
              </Flex>
            </Flex>
          )}
        />
      ) : (
        <Table<WhatIfRow>
          size="small"
          rowKey="label"
          pagination={false}
          dataSource={c.rows}
          columns={[
            { title: 'Measure', dataIndex: 'label' },
            { title: 'Your plan', dataIndex: 'real', align: 'right', render: (v: number) => <span className="num">{naira(v)}</span> },
            { title: 'What if', dataIndex: 'trial', align: 'right', render: (v: number) => <strong className="num">{naira(v)}</strong> },
            { title: 'Difference', key: 'diff', align: 'right', render: (_, r) => diff(r) },
          ]}
        />
      )}
      {c.bills.length > 0 && (
        <Flex vertical gap={6}>
          <Typography.Text strong>Bills paid differently</Typography.Text>
          {c.bills.map((b) => (
            <Flex key={`${b.reason}-${b.due}`} vertical gap={0}>
              <Typography.Text>
                {b.reason} · {shortDate(b.due)} {b.due.slice(0, 4)}
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {b.real} → <span style={{ color: palette.text }}>{b.trial}</span>
              </Typography.Text>
            </Flex>
          ))}
        </Flex>
      )}
    </Flex>
  )
}

export function Diff({ value }: { value: number }) {
  if (Math.round(value / 100) === 0) return <Typography.Text type="secondary">no change</Typography.Text>
  return (
    <span className="num" style={{ color: value > 0 ? palette.gain : palette.out, whiteSpace: 'nowrap' }}>
      {nairaSigned(value)}
    </span>
  )
}
