import { Card, Flex, Typography } from 'antd'
import type { CSSProperties, ReactNode } from 'react'
import { fonts } from '../theme/tokens'
import { Info } from './Info'

interface Props {
  title: ReactNode
  info?: ReactNode
  extra?: ReactNode
  children: ReactNode
  style?: CSSProperties
  id?: string
}

/** A card with a heading, its ⓘ explanation and an optional right-hand extra. */
export function Section({ title, info, extra, children, style, id }: Props) {
  return (
    <Card id={id} style={{ height: '100%', ...style }} styles={{ body: { display: 'flex', flexDirection: 'column', gap: 14 } }}>
      <Flex align="center" justify="space-between" gap={12}>
        <Flex align="center" gap={8}>
          <Typography.Title level={2} style={{ margin: 0, fontSize: 18, fontFamily: fonts.display, fontWeight: 600 }}>
            {title}
          </Typography.Title>
          {info && <Info>{info}</Info>}
        </Flex>
        {extra}
      </Flex>
      {children}
    </Card>
  )
}
