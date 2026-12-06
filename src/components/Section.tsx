import { Card, Flex, Typography } from 'antd'
import type { CSSProperties, ReactNode } from 'react'
import { fonts } from '../theme/tokens'
import { Info } from './Info'
import { useIsPhone } from './useIsPhone'

interface Props {
  title: ReactNode
  info?: ReactNode
  extra?: ReactNode
  children: ReactNode
  style?: CSSProperties
  id?: string
}

/** A card with a heading, its ⓘ explanation and an optional extra: on the right on a laptop, below the heading on a phone. */
export function Section({ title, info, extra, children, style, id }: Props) {
  const phone = useIsPhone()
  return (
    <Card id={id} style={{ height: '100%', ...style }} styles={{ body: { display: 'flex', flexDirection: 'column', gap: 14 } }}>
      <Flex vertical={phone} align={phone ? 'stretch' : 'center'} justify="space-between" gap={phone ? 10 : 12}>
        <Flex align="center" gap={8} style={{ minWidth: 0 }}>
          <Typography.Title level={2} style={{ margin: 0, fontSize: 18, fontFamily: fonts.display, fontWeight: 600 }}>
            {title}
          </Typography.Title>
          {info && <Info>{info}</Info>}
        </Flex>
        {extra && <div className="section-extra">{extra}</div>}
      </Flex>
      {children}
    </Card>
  )
}
