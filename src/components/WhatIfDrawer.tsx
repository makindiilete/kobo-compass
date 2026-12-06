import { App, Button, DatePicker, Drawer, Flex, Form, Input, InputNumber, Popconfirm, Segmented, Select, Tag, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useState } from 'react'
import { PRODUCT_NAMES, PRODUCTS } from '../engine/derive'
import { naira, toKobo } from '../engine/format'
import type { Product } from '../engine/types'
import { useStore } from '../store/useStore'
import { monthlySavings, oneOff, rateFrom } from '../store/whatIf'
import { Info } from './Info'
import { useIsPhone } from './useIsPhone'
import { WhatIfCompare } from './WhatIfCompare'
import { formatNaira, parseNaira } from './moneyInput'

type Kind = 'monthly' | 'in' | 'out' | 'rate'

interface Values {
  mode?: 'add' | 'set'
  amount?: number
  from?: Dayjs
  until?: Dayjs
  reason?: string
  date?: Dayjs
  product?: Product
  rate?: number
}

const KINDS: { value: Kind; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'in', label: 'In once' },
  { value: 'out', label: 'Out once' },
  { value: 'rate', label: 'Rate' },
]

/** Try changes to the plan without saving them: every menu shows the result until you apply or discard. */
export function WhatIfDrawer({ open, onClose }: { open: boolean; onClose(): void }) {
  const { state, real, whatIf } = useStore()
  const { message } = App.useApp()
  const phone = useIsPhone()
  const [kind, setKind] = useState<Kind>('monthly')
  const [form] = Form.useForm<Values>()
  const mode = Form.useWatch('mode', form) ?? 'add'
  const steps = whatIf.steps ?? []
  // What your saved plan puts away each month now, to start from.
  const series = real.state.flows.filter((f) => f.kind === 'income' && f.seriesId && f.status === 'planned')
  const currentMonthly = series.length ? series[0].amount : 0

  const onFinish = (v: Values) => {
    const step =
      kind === 'monthly'
        ? monthlySavings(state, toKobo(v.amount!), v.from!.format('YYYY-MM'), v.until?.format('YYYY-MM'), v.mode)
        : kind === 'rate'
          ? rateFrom(v.product!, PRODUCT_NAMES[v.product!], v.rate!, v.date!.format('YYYY-MM-DD'))
          : oneOff(kind, v.reason!.trim(), toKobo(v.amount!), v.date!.format('YYYY-MM-DD'))
    if (step.actions.length === 0) {
      void message.warning('No planned monthly savings fall in those months.')
      return
    }
    whatIf.add(step)
    form.resetFields()
  }

  const amountLabel = { monthly: mode === 'add' ? 'Extra to save each month' : 'Save this much each month', in: 'Money in, once', out: 'Money out, once', rate: '' }[kind]
  const setNote = mode === 'set' ? '; later months may be higher, and setting replaces them too' : ''
  const amountHint = kind === 'monthly' && currentMonthly > 0 ? `Your saved plan: ${naira(currentMonthly)} a month now${setNote}.` : undefined

  const applyAndClose = () => {
    whatIf.apply()
    onClose()
  }

  const money = (
    <InputNumber<number>
      style={{ width: '100%' }}
      prefix="₦"
      precision={0}
      formatter={formatNaira}
      parser={parseNaira}
    />
  )

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement={phone ? 'bottom' : 'right'}
      size={phone ? '88%' : 520}
      title={
        <Flex align="center" gap={8}>
          What if…
          <Info>Try a change and every menu shows the result. Nothing is saved to your plan or synced until you press Apply. Discard drops it.</Info>
        </Flex>
      }
      footer={
        steps.length > 0 && (
          <Flex gap={8} justify="end" wrap>
            <Button onClick={whatIf.discard}>Discard</Button>
            <Popconfirm title="Write these changes to your plan?" description="They sync to your Gist. You can undo it in one step." okText="Apply" onConfirm={applyAndClose}>
              <Button type="primary">Apply to my plan</Button>
            </Popconfirm>
          </Flex>
        )
      }
    >
      <Flex vertical gap={20}>
        <Segmented<Kind> block value={kind} onChange={(k) => (setKind(k), form.resetFields())} options={KINDS} />
        <Form
          key={kind}
          form={form}
          layout="vertical"
          onFinish={onFinish}
          initialValues={{ mode: 'add', from: dayjs(), date: dayjs(), product: state.settings.plan }}
        >
          {kind === 'monthly' && (
            <Form.Item name="mode" label="Change each month by">
              <Segmented
                block
                options={[
                  { value: 'add', label: 'Adding to it' },
                  { value: 'set', label: 'Setting it to' },
                ]}
              />
            </Form.Item>
          )}
          {(kind === 'monthly' || kind === 'in' || kind === 'out') && (
            <Form.Item
              name="amount"
              label={amountLabel}
              extra={amountHint}
              rules={[{ required: true, message: 'Enter an amount' }, { type: 'number', min: 1, message: 'Enter an amount above ₦0' }]}
            >
              {money}
            </Form.Item>
          )}
          {kind === 'monthly' && (
            <Flex gap={12}>
              <Form.Item name="from" label="From" style={{ flex: 1 }} rules={[{ required: true, message: 'Choose a month' }]}>
                <DatePicker picker="month" format="MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name="until"
                label="Until (optional)"
                style={{ flex: 1 }}
                dependencies={['from']}
                rules={[({ getFieldValue }) => ({ validator: (_, v?: Dayjs) => (v && v.isBefore(getFieldValue('from'), 'month') ? Promise.reject(new Error('Must be after From')) : Promise.resolve()) })]}
              >
                <DatePicker picker="month" format="MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Flex>
          )}
          {(kind === 'in' || kind === 'out') && (
            <Form.Item name="reason" label="Name" rules={[{ required: true, whitespace: true, message: 'Give it a name' }, { max: 60, message: 'Keep it under 60 characters' }]}>
              <Input placeholder={kind === 'in' ? 'e.g. Contract gig' : 'e.g. New laptop'} />
            </Form.Item>
          )}
          {kind === 'rate' && (
            <Flex gap={12}>
              <Form.Item name="product" label="Plan" style={{ flex: 1 }} rules={[{ required: true }]}>
                <Select options={PRODUCTS.map((p) => ({ value: p, label: PRODUCT_NAMES[p] }))} />
              </Form.Item>
              <Form.Item name="rate" label="Rate a year" style={{ width: 130 }} rules={[{ required: true, message: 'Enter a rate' }, { type: 'number', min: 0.01, max: 100, message: '0.01–100%' }]}>
                <InputNumber<number> suffix="%" step={0.01} style={{ width: '100%' }} />
              </Form.Item>
            </Flex>
          )}
          {kind !== 'monthly' && (
            <Form.Item name="date" label={kind === 'rate' ? 'From' : 'On'} rules={[{ required: true, message: 'Choose a date' }]}>
              <DatePicker format="ddd D MMM YYYY" style={{ width: '100%' }} />
            </Form.Item>
          )}
          <Button htmlType="submit" type={steps.length ? 'default' : 'primary'} block>
            Try it
          </Button>
        </Form>

        {steps.length > 0 && (
          <Flex vertical gap={12}>
            <Flex wrap gap={6}>
              {steps.map((s) => (
                <Tag key={s.id} closable onClose={() => whatIf.remove(s.id)} color="gold" style={{ whiteSpace: 'normal', marginInlineEnd: 0 }}>
                  {s.label}
                </Tag>
              ))}
            </Flex>
            <Typography.Text strong>What changes</Typography.Text>
            <WhatIfCompare />
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Every menu shows this trial while it is on. Edits you make on Plan are added to it too.
            </Typography.Text>
          </Flex>
        )}
      </Flex>
    </Drawer>
  )
}
