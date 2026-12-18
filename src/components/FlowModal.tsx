import { App, AutoComplete, DatePicker, Flex, Form, Input, InputNumber, Modal, Select, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo } from 'react'
import { fromKobo, toKobo } from '../engine/format'
import type { Flow, FlowKind, FlowStatus } from '../engine/types'
import { newId } from '../store/reducer'
import { useStore } from '../store/useStore'
import { formatNaira, parseNaira } from './moneyInput'

interface Values {
  kind: FlowKind
  reason: string
  amount: number
  date: Dayjs
  arrivesOn?: Dayjs
  status: FlowStatus
  linksTo?: string
  cancelReason?: string
}

interface Props {
  open: boolean
  onClose(): void
  /** Edit this planned event; leave out to add one. */
  flow?: Flow
  /** Pre-fill the date picker when adding a move inside a specific month. */
  defaultDate?: string
}

const DATE = 'YYYY-MM-DD'

const KINDS: { value: FlowKind; label: string }[] = [
  { value: 'income', label: 'Money in to save (monthly savings, lump sum)' },
  { value: 'bill', label: 'Money out for a bill' },
  { value: 'takeOut', label: 'Take money out (to pay back later)' },
  { value: 'return', label: 'Pay back money taken out' },
]

/** Add or change a planned money move. Everything recalculates on save. */
export function FlowModal({ open, onClose, flow, defaultDate }: Props) {
  const { state, dispatch } = useStore()
  const { message } = App.useApp()
  const [form] = Form.useForm<Values>()
  const kind = Form.useWatch('kind', form)
  const status = Form.useWatch('status', form)

  useEffect(() => {
    if (!open) return
    form.resetFields()
    if (flow) {
      form.setFieldsValue({
        kind: flow.kind,
        reason: flow.reason,
        amount: fromKobo(flow.amount),
        date: dayjs(flow.date),
        arrivesOn: flow.arrivesOn ? dayjs(flow.arrivesOn) : undefined,
        status: flow.status,
        linksTo: flow.linksTo,
        cancelReason: flow.cancelReason,
      })
    } else {
      form.setFieldsValue({ kind: 'bill', status: 'planned', date: defaultDate ? dayjs(defaultDate) : undefined })
    }
  }, [open, flow, defaultDate, form])

  // Names already used, so a bill is spelled the same way every time.
  const names = useMemo(() => [...new Set(state.flows.map((f) => f.reason))].sort().map((value) => ({ value })), [state.flows])
  const takeOuts = state.flows.filter((f) => f.kind === 'takeOut')

  const onFinish = (v: Values) => {
    const next: Flow = {
      ...(flow ?? { id: newId('f') }),
      kind: v.kind,
      reason: v.reason.trim(),
      amount: toKobo(v.amount),
      date: v.date.format(DATE),
      status: v.status,
      arrivesOn: v.kind === 'income' && v.arrivesOn ? v.arrivesOn.format(DATE) : undefined,
      linksTo: v.kind === 'return' ? v.linksTo : undefined,
      cancelReason: v.status === 'cancelled' ? v.cancelReason?.trim() || undefined : undefined,
    }
    if (v.status !== 'done') delete next.actual
    else if (!next.actual) next.actual = { date: next.date, amount: next.amount }
    // A series keeps the new name everywhere it is used.
    if (flow?.seriesId && flow.reason !== next.reason) {
      for (const f of state.flows.filter((x) => x.seriesId === flow.seriesId && x.id !== flow.id && x.reason === flow.reason)) {
        dispatch({ type: 'saveFlow', flow: { ...f, reason: next.reason } })
      }
    }
    dispatch({ type: 'saveFlow', flow: next })
    message.success('Saved. Every figure has been recalculated.')
    onClose()
  }

  return (
    <Modal open={open} onCancel={onClose} onOk={() => form.submit()} title={flow ? 'Change a planned move' : 'Add a planned move'} okText="Save and recalculate" destroyOnHidden width={520}>
      <Form form={form} layout="vertical" onFinish={onFinish} style={{ marginTop: 16 }}>
        <Form.Item name="kind" label="What is it?" rules={[{ required: true, message: 'Choose what it is' }]}>
          <Select options={KINDS} />
        </Form.Item>
        <Form.Item name="reason" label="Name" rules={[{ required: true, whitespace: true, message: 'Give it a name' }, { max: 60, message: 'Keep it under 60 characters' }]}>
          <AutoComplete options={names} placeholder="e.g. School fees" filterOption={(input, option) => (option?.value ?? '').toLowerCase().includes(input.toLowerCase())} />
        </Form.Item>
        <Form.Item name="amount" label="Amount" rules={[{ required: true, message: 'Enter an amount' }, { type: 'number', min: 1, message: 'Enter an amount above ₦0' }]}>
          <InputNumber<number>
            style={{ width: '100%' }}
            prefix="₦"
            precision={0}
            formatter={formatNaira}
            parser={parseNaira}
          />
        </Form.Item>
        <Flex gap={12}>
          <Form.Item name="date" label={kind === 'bill' ? 'Due on' : 'Planned for'} style={{ flex: 1 }} rules={[{ required: true, message: 'Choose a date' }]}>
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
          <Form.Item name="status" label="Status" style={{ width: 150 }} rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'planned', label: 'Planned' },
                { value: 'done', label: 'Done' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
            />
          </Form.Item>
        </Flex>
        {status === 'cancelled' && (
          <Form.Item
            name="cancelReason"
            label="Why are you cancelling this?"
            rules={[{ required: true, whitespace: true, message: 'Add a short reason so you remember why' }]}
          >
            <Input.TextArea rows={2} maxLength={160} placeholder="e.g. Spent on holiday travel, deferred to next quarter…" />
          </Form.Item>
        )}
        {kind === 'income' && (
          <Form.Item
            name="arrivesOn"
            label="Arrives earlier, on (optional)"
            tooltip="Savings that come in before the plan date wait in Fund 724 and earn until then"
            dependencies={['date']}
            rules={[
              ({ getFieldValue }) => ({
                validator: (_, v: Dayjs | undefined) => (v && !v.isBefore(getFieldValue('date'), 'day') ? Promise.reject(new Error('It must arrive before the plan date')) : Promise.resolve()),
              }),
            ]}
          >
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
        )}
        {kind === 'return' && (
          <Form.Item name="linksTo" label="Pays back" rules={[{ required: true, message: 'Choose what it pays back' }]}>
            <Select options={takeOuts.map((f) => ({ value: f.id, label: `${f.reason} · ${dayjs(f.date).format('D MMM YYYY')}` }))} />
          </Form.Item>
        )}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Money in and out is the same on every plan in Compare; only the product rules differ.
        </Typography.Text>
      </Form>
    </Modal>
  )
}
