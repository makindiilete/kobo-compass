import { Alert, Button, Flex, Form, InputNumber, Modal, Select, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { naira, nairaExact, toKobo } from '../engine/format'
import { matchBalance, type BalanceMatch } from '../engine/record'
import { lagosNow } from '../engine/derive'
import { useStore } from '../store/useStore'
import { parseNaira } from './moneyInput'

interface Props {
  open: boolean
  onClose(): void
  /** Start on this pot. */
  potId?: string
  /** Opens the "What happened?" form, to log what is missing. */
  onLog(): void
}

/** Type what the GT app shows for a pot: the app says whether it agrees, and what looks wrong if not. */
export function CheckBalanceModal({ open, onClose, potId, onLog }: Props) {
  const { state, dispatch, whatIf } = useStore()
  const trying = whatIf.steps !== null
  const [form] = Form.useForm<{ potId: string; balance: number }>()
  const [result, setResult] = useState<BalanceMatch>()
  const pots = state.pots.filter((p) => !p.closed && p.product !== 'piggyvest')
  const name = (id?: string) => pots.find((p) => p.id === id)?.name ?? 'this pot'

  useEffect(() => {
    if (!open) return
    form.resetFields()
    form.setFieldsValue({ potId: potId ?? pots[0]?.id })
    setResult(undefined)
    // only when it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const check = (v: { potId: string; balance: number }) => {
    const now = new Date()
    const balance = toKobo(v.balance)
    const match = matchBalance(state, v.potId, balance, now)
    if (match.ok) {
      const { today, time } = lagosNow(now)
      dispatch({ type: 'record', entry: { type: 'check', potId: v.potId, balance, date: today, time } })
    }
    setResult(match)
  }

  const waiting = (result?.notShowing ?? []).reduce((n, t) => n + (t.type === 'deposit' ? t.amount : -t.amount), 0)
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="Does GT show the same?"
      destroyOnHidden
      width={480}
      footer={
        result?.ok ? (
          <Button type="primary" onClick={onClose}>
            Done
          </Button>
        ) : (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="primary" disabled={trying} onClick={() => form.submit()}>
              Check
            </Button>
          </>
        )
      }
    >
      {trying && <Alert type="warning" showIcon style={{ marginTop: 12 }} title="A what-if trial is on" description="Apply or discard the trial before checking real money." />}
      <Form form={form} layout="vertical" requiredMark={false} onFinish={check} onValuesChange={() => setResult(undefined)} style={{ marginTop: 16 }}>
        <Form.Item name="potId" label="Pot" rules={[{ required: true, message: 'Choose a pot' }]}>
          <Select options={pots.map((p) => ({ value: p.id, label: p.name }))} />
        </Form.Item>
        <Form.Item
          name="balance"
          label="What the GT app shows for it, in total"
          extra="The full balance, interest included. A statement from today works too."
          rules={[
            { required: true, message: 'Enter the balance' },
            { type: 'number', min: 0, message: 'Enter ₦0 or more' },
          ]}
        >
          <InputNumber<number>
            style={{ width: '100%' }}
            size="large"
            prefix="₦"
            precision={2}
            formatter={(x) => (x === undefined || x === null || `${x}` === '' ? '' : Number(x).toLocaleString('en-NG', { maximumFractionDigits: 2 }))}
            parser={parseNaira}
          />
        </Form.Item>
      </Form>
      {result?.ok && (
        <Alert
          type="success"
          showIcon
          title={waiting > 0 ? `It matches, with ${naira(waiting)} still on its way.` : 'It matches.'}
          description={`${name(form.getFieldValue('potId'))} now follows GT's figure, ${nairaExact(toKobo(form.getFieldValue('balance')))}, and carries on from there.`}
        />
      )}
      {result && !result.ok && (
        <Alert
          type="warning"
          showIcon
          title="It doesn't match yet"
          description={
            <Flex vertical gap={10} align="start">
              <Typography.Text>{result.problem}</Typography.Text>
              <Typography.Text type="secondary">Nothing has been changed.</Typography.Text>
              <Button onClick={onLog}>Log what happened</Button>
            </Flex>
          }
        />
      )}
    </Modal>
  )
}
