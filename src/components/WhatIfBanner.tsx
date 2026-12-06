import { ExperimentOutlined } from '@ant-design/icons'
import { Alert, Button, Flex, Popconfirm, Tag } from 'antd'
import { useStore } from '../store/useStore'

/** Shown on every menu while a what-if trial is on, so a trial is never mistaken for your plan. */
export function WhatIfBanner({ onOpen }: { onOpen(): void }) {
  const { whatIf } = useStore()
  if (!whatIf.steps) return null
  const steps = whatIf.steps
  return (
    <Alert
      type="warning"
      showIcon
      icon={<ExperimentOutlined />}
      style={{ marginBottom: 20 }}
      title="What if… · every figure shows this trial · nothing is saved"
      description={
        <Flex vertical gap={10} style={{ marginTop: 6 }}>
          {steps.length === 0 ? (
            <span>Add a change to try it.</span>
          ) : (
            <Flex wrap gap={6}>
              {steps.map((s) => (
                <Tag key={s.id} closable onClose={() => whatIf.remove(s.id)} color="gold" style={{ whiteSpace: 'normal', marginInlineEnd: 0 }}>
                  {s.label}
                </Tag>
              ))}
            </Flex>
          )}
          <Flex gap={8} wrap>
            <Button size="small" onClick={onOpen}>
              {steps.length ? 'See what changes' : 'Add a change'}
            </Button>
            {steps.length > 0 && (
              <Popconfirm title="Write these changes to your plan?" description="They sync to your Gist. You can undo it in one step." okText="Apply" onConfirm={whatIf.apply}>
                <Button size="small" type="primary">
                  Apply to my plan
                </Button>
              </Popconfirm>
            )}
            <Button size="small" onClick={whatIf.discard}>
              Discard
            </Button>
          </Flex>
        </Flex>
      }
    />
  )
}
