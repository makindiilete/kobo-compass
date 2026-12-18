import { Alert, App, DatePicker, Flex, Form, Input, InputNumber, Modal, Segmented, Select, TimePicker, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo } from 'react'
import { WorkCalendar } from '../engine/calendar'
import { fromKobo, longDate, naira, toKobo } from '../engine/format'
import type { Flow, PotTxn } from '../engine/types'
import { newId } from '../store/reducer'
import { useStore } from '../store/useStore'
import { palette } from '../theme/tokens'
import { parseNaira } from './moneyInput'

type Kind = 'in' | 'out' | 'move' | 'statement'

interface Values {
  kind: Kind
  potId: string
  toPotId?: string
  amount: number
  date: Dayjs
  time?: Dayjs
  lockUntil?: Dayjs
  postedTo?: Dayjs
  note?: string
  settles: string
}

/** Settle choices that are not a flow id. */
const ADD_TO_PLAN = '__add'
const NOT_IN_PLAN = '__none'

interface Props {
  open: boolean
  onClose(): void
  /** Edit this transaction instead of logging a new one. */
  editing?: PotTxn
  /** Start with this planned flow selected (from "Mark as done"). */
  settleFlow?: Flow
  /** Start on this pot and kind (from a pot card). */
  preset?: { potId?: string; kind?: Kind }
}

const DATE = 'YYYY-MM-DD'
const isIn = (f: Flow) => f.kind === 'income' || f.kind === 'return'

export function TransactionModal({ open, onClose, editing, settleFlow, preset }: Props) {
  const { state, derived, dispatch, whatIf } = useStore()
  const trying = whatIf.steps !== null
  const { message } = App.useApp()
  const [form] = Form.useForm<Values>()
  const cal = useMemo(() => new WorkCalendar(state.holidays), [state.holidays])
  const openPots = state.pots.filter((p) => !p.closed)

  const kind = Form.useWatch('kind', form) ?? 'in'
  const potId = Form.useWatch('potId', form)
  const toPotId = Form.useWatch('toPotId', form)
  const amount = Form.useWatch('amount', form)
  const date = Form.useWatch('date', form)
  const time = Form.useWatch('time', form)
  const settles = Form.useWatch('settles', form)
  const pot = state.pots.find((p) => p.id === potId)

  useEffect(() => {
    if (!open) return
    form.resetFields()
    const now = dayjs()
    if (editing) {
      form.setFieldsValue({
        kind: editing.type === 'deposit' ? 'in' : editing.type === 'withdraw' ? 'out' : 'statement',
        potId: editing.potId,
        amount: fromKobo(editing.amount),
        date: dayjs(editing.date),
        time: editing.time ? dayjs(`${editing.date}T${editing.time}`) : undefined,
        lockUntil: editing.lockUntil ? dayjs(editing.lockUntil) : undefined,
        postedTo: editing.postedTo ? dayjs(editing.postedTo) : undefined,
        note: editing.note,
        settles: editing.settles ?? NOT_IN_PLAN,
      })
      return
    }
    const flowKind: Kind = settleFlow ? (isIn(settleFlow) ? 'in' : 'out') : (preset?.kind ?? 'in')
    form.setFieldsValue({
      kind: flowKind,
      potId: preset?.potId ?? openPots.find((p) => p.product === state.settings.plan)?.id ?? openPots[0]?.id,
      amount: settleFlow ? fromKobo(settleFlow.amount) : undefined,
      date: now,
      time: now,
      settles: settleFlow?.id ?? ADD_TO_PLAN,
    })
    // only when the modal opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Planned flows this could settle: same direction, still planned (plus the flow already settled when editing), soonest first.
  const candidates = useMemo(() => {
    if (kind === 'move' || kind === 'statement') return []
    return state.flows
      .filter((f) => (f.status === 'planned' || f.id === editing?.settles) && (kind === 'in' ? isIn(f) : !isIn(f)))
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .slice(0, 40)
  }, [state.flows, kind, editing?.settles])

  const settleOptions = [
    ...candidates.map((f) => ({
      value: f.id,
      label: `Yes: ${f.reason} · ${naira(f.amount)} · planned ${longDate(f.date)}`,
    })),
    { value: ADD_TO_PLAN, label: kind === 'in' ? "No, it's new money: add it to the plan" : 'No, a new expense: add it to the plan' },
    { value: NOT_IN_PLAN, label: "No, and don't add it to the plan" },
  ]

  // What will happen, in words, before saving.
  const preview: string[] = []
  if (date && kind !== 'statement') {
    const iso = date.format(DATE)
    const hhmm = time?.format('HH:mm')
    const valueDate = pot?.product === 'piggyvest' ? iso : cal.valueDate(iso, hhmm, state.settings.cutoff)
    if (kind !== 'out') {
      preview.push(
        valueDate === iso
          ? `Earns from ${longDate(iso)} (sent before ${state.settings.cutoff} on a working day).`
          : `${cal.whyClosed(iso) ?? `After ${state.settings.cutoff}`}: earns from ${longDate(valueDate)}.`,
      )
    }
    const flow = state.flows.find((f) => f.id === settles)
    if (flow) {
      const moved = flow.date !== iso ? `, was planned for ${longDate(flow.date)}` : ''
      preview.push(`"${flow.reason}" is marked done on ${longDate(iso)}${moved}. Today, Plan, Compare and your reminders recalculate.`)
      if (amount && toKobo(amount) !== flow.amount) preview.push(`The plan said ${naira(flow.amount)}; the real ${naira(toKobo(amount))} is used from now on.`)
    } else if (settles === ADD_TO_PLAN && kind !== 'move') {
      preview.push('It is added to your plan as done, so every menu includes it.')
    }
  }
  const lockWarning = (() => {
    if (kind !== 'out' && kind !== 'move') return undefined
    if (pot?.product !== 'mmf' || !date || !amount) return undefined
    const view = derived.pots.find((p) => p.pot.id === potId)
    const free = (view?.holdings ?? []).filter((h) => !h.until || h.until <= date.format(DATE)).reduce((n, h) => n + h.amount, 0)
    return toKobo(amount) > free ? `Only ${naira(free)} of this pot is past its 30 days on ${longDate(date.format(DATE))}. GT may refuse the rest.` : undefined
  })()

  const onFinish = (v: Values) => {
    const iso = v.date.format(DATE)
    const hhmm = v.time?.format('HH:mm')
    const kobo = toKobo(v.amount)
    if (v.kind === 'move') {
      const from: PotTxn = { id: newId('t'), potId: v.potId, type: 'withdraw', date: iso, time: hhmm, amount: kobo, note: v.note ?? 'Moved between pots' }
      const to: PotTxn = { id: newId('t'), potId: v.toPotId!, type: 'deposit', date: iso, time: hhmm, amount: kobo, note: v.note ?? 'Moved between pots', lockUntil: v.lockUntil?.format(DATE) }
      dispatch({ type: 'logTxn', txn: from })
      dispatch({ type: 'logTxn', txn: to })
      message.success('Moved. Every figure has been recalculated.')
      onClose()
      return
    }
    let settlesId: string | undefined = v.settles === NOT_IN_PLAN || v.settles === ADD_TO_PLAN ? undefined : v.settles
    if (v.settles === ADD_TO_PLAN && v.kind !== 'statement') {
      const flow: Flow = {
        id: newId('f'),
        kind: v.kind === 'in' ? 'income' : 'bill',
        amount: kobo,
        date: iso,
        reason: v.note?.trim() || (v.kind === 'in' ? 'Extra money in' : 'Extra money out'),
        status: 'planned',
      }
      dispatch({ type: 'saveFlow', flow })
      settlesId = flow.id
    }
    const txn: PotTxn = {
      id: editing?.id ?? newId('t'),
      potId: v.potId,
      type: v.kind === 'in' ? 'deposit' : v.kind === 'out' ? 'withdraw' : 'statement',
      date: iso,
      time: hhmm,
      amount: kobo,
      lockUntil: v.lockUntil?.format(DATE),
      postedTo: v.postedTo?.format(DATE),
      note: v.note,
      settles: v.kind === 'statement' ? undefined : settlesId,
    }
    dispatch({ type: editing ? 'editTxn' : 'logTxn', txn })
    message.success(v.kind === 'statement' ? 'Statement checked.' : 'Saved. Every figure has been recalculated.')
    onClose()
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={editing ? 'Edit transaction' : 'Log a transaction'}
      okText="Save and recalculate"
      onOk={() => form.submit()}
      okButtonProps={{ disabled: trying }}
      destroyOnHidden
      width={560}
    >
      {trying && <Alert type="warning" showIcon style={{ marginTop: 12 }} title="A what-if trial is on" description="Real money is logged against your saved plan. Apply or discard the trial first." />}
      <Form form={form} layout="vertical" onFinish={onFinish} requiredMark style={{ marginTop: 16 }} initialValues={{ kind: 'in', settles: ADD_TO_PLAN }}>
        <Form.Item name="kind" style={{ marginBottom: 16 }}>
          <Segmented
            block
            options={[
              { label: 'Money in', value: 'in' },
              { label: 'Money out', value: 'out' },
              { label: 'Move', value: 'move', disabled: Boolean(editing) },
              { label: 'Statement', value: 'statement' },
            ]}
          />
        </Form.Item>

        <Form.Item
          name="amount"
          label={kind === 'statement' ? 'Accrued interest on the statement' : 'Amount'}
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
            formatter={(v) => (v === undefined || v === null || `${v}` === '' ? '' : Number(v).toLocaleString('en-NG', { maximumFractionDigits: 2 }))}
            parser={parseNaira}
          />
        </Form.Item>

        <Flex gap={12}>
          <Form.Item name="potId" label={kind === 'move' ? 'From' : kind === 'out' ? 'Out of' : kind === 'statement' ? 'Pot' : 'Into'} rules={[{ required: true, message: 'Choose a pot' }]} style={{ flex: 1 }}>
            <Select options={openPots.map((p) => ({ value: p.id, label: p.name }))} />
          </Form.Item>
          {kind === 'move' && (
            <Form.Item
              name="toPotId"
              label="To"
              style={{ flex: 1 }}
              dependencies={['potId']}
              rules={[
                { required: true, message: 'Choose where it goes' },
                ({ getFieldValue }) => ({
                  validator: (_, value) => (value && value === getFieldValue('potId') ? Promise.reject(new Error('Choose a different pot')) : Promise.resolve()),
                }),
              ]}
            >
              <Select options={openPots.map((p) => ({ value: p.id, label: p.name }))} />
            </Form.Item>
          )}
        </Flex>

        <Flex gap={12}>
          <Form.Item
            name="date"
            label={kind === 'statement' ? 'Statement date' : 'Sent on'}
            style={{ flex: 1 }}
            rules={[
              { required: true, message: 'Choose the date' },
              { validator: (_, v: Dayjs | undefined) => (v && v.isAfter(dayjs(), 'day') ? Promise.reject(new Error("Log money once it has moved; plan future moves on the Plan page")) : Promise.resolve()) },
            ]}
          >
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
          {kind !== 'statement' && (
            <Form.Item name="time" label="Time" style={{ width: 140 }} tooltip={`After ${state.settings.cutoff}, money earns from the next working day`}>
              <TimePicker style={{ width: '100%' }} format="h:mm a" use12Hours minuteStep={5} />
            </Form.Item>
          )}
        </Flex>

        {kind === 'statement' && (
          <Form.Item
            name="postedTo"
            label="Interest posted up to"
            tooltip="GT's statement shows interest up to a date, usually the last working day"
            rules={[{ required: true, message: 'Choose the posted-to date' }]}
          >
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
        )}

        {(kind === 'in' || kind === 'move') && state.pots.find((p) => p.id === (kind === 'move' ? toPotId : potId))?.product === 'piggyvest' && (
          <Form.Item
            name="lockUntil"
            label="SafeLock matures on"
            dependencies={['date']}
            rules={[
              { required: true, message: 'Choose the maturity date' },
              ({ getFieldValue }) => ({
                validator: (_, v: Dayjs | undefined) => (v && getFieldValue('date') && !v.isAfter(getFieldValue('date'), 'day') ? Promise.reject(new Error('Maturity must be after the lock date')) : Promise.resolve()),
              }),
            ]}
          >
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
        )}

        <Form.Item name="note" label="Note">
          <Input placeholder="Add a note so you remember why" maxLength={120} />
        </Form.Item>

        {(kind === 'in' || kind === 'out') && (
          <Form.Item name="settles" label="Does this settle something you planned?" rules={[{ required: true, message: 'Choose one' }]}>
            <Select options={settleOptions} showSearch={{ optionFilterProp: 'label' }} />
          </Form.Item>
        )}

        {lockWarning && <Alert type="warning" showIcon title={lockWarning} style={{ marginBottom: 12 }} />}

        {preview.length > 0 && (
          <Flex vertical gap={6} style={{ padding: 14, borderRadius: 12, background: palette.sidebar, border: `1px solid ${palette.line}` }}>
            <Typography.Text strong>What changes when you save</Typography.Text>
            {preview.map((p) => (
              <Typography.Text key={p} type="secondary">
                • {p}
              </Typography.Text>
            ))}
          </Flex>
        )}
      </Form>
    </Modal>
  )
}
