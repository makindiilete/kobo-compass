import { Alert, App, DatePicker, Flex, Form, Input, InputNumber, Modal, Select, TimePicker, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect } from 'react'
import { fromKobo, longDate, naira, toKobo } from '../engine/format'
import { isMoneyIn } from '../engine/record'
import type { PotTxn } from '../engine/types'
import { useStore } from '../store/useStore'
import { parseNaira } from './moneyInput'

interface Values {
  potId: string
  amount: number
  date: Dayjs
  time?: Dayjs
  lockUntil?: Dayjs
  postedTo?: Dayjs
  note?: string
  settles: string
}

const NOT_IN_PLAN = '__none'
const DATE = 'YYYY-MM-DD'

/** Corrects one transaction that is already logged. New ones go through "What happened?". */
export function EditTransactionModal({ txn, onClose }: { txn?: PotTxn; onClose(): void }) {
  const { state, dispatch, whatIf } = useStore()
  const trying = whatIf.steps !== null
  const { message } = App.useApp()
  const [form] = Form.useForm<Values>()
  const potId = Form.useWatch('potId', form)
  const statement = txn?.type === 'statement'
  const into = txn?.type === 'deposit'
  const product = state.pots.find((p) => p.id === potId)?.product

  useEffect(() => {
    if (!txn) return
    form.resetFields()
    form.setFieldsValue({
      potId: txn.potId,
      amount: fromKobo(txn.amount),
      date: dayjs(txn.date),
      time: txn.time ? dayjs(`${txn.date}T${txn.time}`) : undefined,
      lockUntil: txn.lockUntil ? dayjs(txn.lockUntil) : undefined,
      postedTo: txn.postedTo ? dayjs(txn.postedTo) : undefined,
      note: txn.note,
      settles: txn.settles ?? NOT_IN_PLAN,
    })
  }, [txn, form])

  // What it can belong to: the same direction, still planned, or the one it already settles.
  const flows = state.flows
    .filter((f) => f.id === txn?.settles || (f.status === 'planned' && isMoneyIn(f) === into))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .slice(0, 40)

  const save = (v: Values) => {
    if (!txn) return
    const date = v.date.format(DATE)
    dispatch({
      type: 'editTxn',
      txn: {
        ...txn,
        potId: v.potId,
        amount: toKobo(v.amount),
        date,
        time: v.time?.format('HH:mm'),
        lockUntil: into && product === 'piggyvest' ? v.lockUntil?.format(DATE) : undefined,
        postedTo: statement ? v.postedTo?.format(DATE) : undefined,
        forBill: product === 'fund724' ? txn.forBill : undefined,
        landed: date === txn.date && v.potId === txn.potId ? txn.landed : undefined,
        note: v.note,
        settles: statement || txn.moveId || v.settles === NOT_IN_PLAN ? undefined : v.settles,
      },
    })
    message.success('Saved. Every figure has been recalculated.')
    onClose()
  }

  return (
    <Modal open={Boolean(txn)} onCancel={onClose} title="Edit transaction" okText="Save and recalculate" onOk={() => form.submit()} okButtonProps={{ disabled: trying }} destroyOnHidden width={560}>
      {trying && <Alert type="warning" showIcon style={{ marginTop: 12 }} title="A what-if trial is on" description="Real money is logged against your saved plan. Apply or discard the trial first." />}
      {txn && (
        <Form form={form} layout="vertical" onFinish={save} requiredMark={false} style={{ marginTop: 16 }}>
          <Typography.Paragraph type="secondary">
            {txn.moveId ? 'Your own money, moved between two pots. Its amount, date and time change on both sides.' : statement ? 'A statement check.' : into ? 'Money in.' : 'Money out.'}
          </Typography.Paragraph>
          <Form.Item
            name="amount"
            label={statement ? 'Accrued interest on the statement' : 'Amount'}
            rules={[
              { required: true, message: 'Enter an amount' },
              { type: 'number', min: 0.01, message: 'Enter an amount above ₦0' },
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
          <Form.Item name="potId" label={statement ? 'Pot' : into ? 'Into' : 'Out of'} rules={[{ required: true, message: 'Choose a pot' }]}>
            <Select options={state.pots.filter((p) => !p.closed || p.id === txn.potId).map((p) => ({ value: p.id, label: p.name }))} />
          </Form.Item>
          <Flex gap={12}>
            <Form.Item
              name="date"
              label={statement ? 'Statement date' : 'Sent on'}
              style={{ flex: 1, minWidth: 0 }}
              rules={[
                { required: true, message: 'Choose the date' },
                { validator: (_, x: Dayjs | undefined) => (x && x.isAfter(dayjs(), 'day') ? Promise.reject(new Error('Log money once it has moved; plan future moves on the Plan page')) : Promise.resolve()) },
              ]}
            >
              <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
            </Form.Item>
            {!statement && (
              <Form.Item name="time" label="Time" style={{ width: 130 }} tooltip={`After ${state.settings.cutoff}, money earns from the next working day`}>
                <TimePicker style={{ width: '100%' }} format="h:mm a" use12Hours minuteStep={5} />
              </Form.Item>
            )}
          </Flex>
          {statement && (
            <Form.Item name="postedTo" label="Interest posted up to" rules={[{ required: true, message: 'Choose the posted-to date' }]}>
              <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
            </Form.Item>
          )}
          {into && product === 'piggyvest' && (
            <Form.Item
              name="lockUntil"
              label="SafeLock matures on"
              dependencies={['date']}
              rules={[
                { required: true, message: 'Choose the maturity date' },
                ({ getFieldValue }) => ({
                  validator: (_, x: Dayjs | undefined) => (x && getFieldValue('date') && !x.isAfter(getFieldValue('date'), 'day') ? Promise.reject(new Error('Maturity must be after the lock date')) : Promise.resolve()),
                }),
              ]}
            >
              <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
            </Form.Item>
          )}
          {!statement && !txn.moveId && (
            <Form.Item name="settles" label={into ? 'Which pay was it?' : 'Which bill was it?'}>
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                options={[...flows.map((f) => ({ value: f.id, label: `${f.reason} · ${naira(f.amount)} · planned ${longDate(f.date)}` })), { value: NOT_IN_PLAN, label: 'None of these' }]}
              />
            </Form.Item>
          )}
          <Form.Item name="note" label="Note">
            <Input placeholder="Add a note so you remember why" maxLength={120} />
          </Form.Item>
        </Form>
      )}
    </Modal>
  )
}
