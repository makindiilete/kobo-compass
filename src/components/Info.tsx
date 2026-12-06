import { InfoCircleOutlined } from '@ant-design/icons'
import { Tooltip } from 'antd'
import type { ReactNode } from 'react'
import { palette } from '../theme/tokens'

/** The ⓘ on every card: hover on a laptop, tap on a phone. */
export function Info({ children }: { children: ReactNode }) {
  return (
    <Tooltip title={children} trigger={['hover', 'click']}>
      <InfoCircleOutlined aria-label="What is this?" style={{ color: palette.faint, cursor: 'help', fontSize: 14 }} />
    </Tooltip>
  )
}
