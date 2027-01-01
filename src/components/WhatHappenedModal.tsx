import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Alert, App, Button, DatePicker, Flex, Form, Input, InputNumber, Modal, Radio, Select, TimePicker, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { addDays, daysBetween } from '../engine/calendar'
import { fromKobo, longDate, naira, shortDate, toKobo } from '../engine/format'
import { isMoneyIn, potFor, preview, type BillEntry, type MovedEntry, type PaidEntry, type PaidPart, type Start } from '../engine/record'
import type { Flow } from '../engine/types'
import { useStore } from '../store/useStore'
import { palette } from '../theme/tokens'
import { parseNaira } from './moneyInput'

type What = 'paid' | 'moved' | 'bill'

interface PartValues {
  potId?: string
  amount?: number
  lockUntil?: Dayjs
  forBill?: string
}

interface Values {
  what?: What
  flowId?: string
  name?: string
  amount?: number
  parts?: PartValues[]
  from?: string
  to?: string
  lockUntil?: Dayjs
  date?: Dayjs
  time?: Dayjs
  note?: string
}

interface Props {
  open: boolean
  onClose(): void
  /** Start with this answer filled in (from "Mark as done", or a matured SafeLock). */
  start?: Start
}

const DATE = 'YYYY-MM-DD'
/** "Something else" in the pay and bill lists. */
const OTHER = '__other'

const CHOICES: { value: What; title: string; text: string }[] = [
  { value: 'paid', title: 'I got paid', text: 'New money came in. Your total goes up.' },
  { value: 'moved', title: 'I moved my own money', text: 'Like PiggyVest to the MMF. Your total stays the same.' },
  { value: 'bill', title: 'I paid a bill', text: 'Money left for good. Your total goes down.' },
]

/** Records real money by asking what happened, and shows the total before and after it is saved. */
export function WhatHappenedModal({ open, onClose, start }: Props) {
  const { state, derived: d, dispatch, whatIf } = useStore()
  const trying = whatIf.steps !== null
  const { message } = App.useApp()
  const [form] = Form.useForm<Values>()
  const v = (Form.useWatch([], form) ?? {}) as Values
  const [confirmed, setConfirmed] = useState<string>()

  const pots = state.pots.filter((p) => !p.closed)
  const potOptions = pots.map((p) => ({ value: p.id, label: p.name }))
  const product = (id?: string) => pots.find((p) => p.id === id)?.product
  const planPot = potFor(state, state.settings.plan)
  const matured = d.pots.find((p) => p.matured)

  /** Planned ones soonest first, then what was logged this week (more of it can come later). */
  const flowsFor = (match: (f: Flow) => boolean) => {
    const day = (f: Flow) => f.arrivesOn ?? f.date
    const planned = state.flows.filter((f) => f.status === 'planned' && !f.lockedIn && match(f)).sort((a, b) => (day(a) < day(b) ? -1 : 1))
    const lately = state.flows.filter((f) => f.status === 'done' && !f.lockedIn && match(f) && f.actual && daysBetween(f.actual.date, d.today) <= 7)
    const option = (f: Flow) => ({ value: f.id, label: `${f.reason} · ${naira(f.amount)} · ${longDate(day(f))}` })
    const soon = [
      ...planned.slice(0, 4).map(option),
      ...lately.map((f) => ({ value: f.id, label: `More of ${f.reason} · ${naira(f.actual!.amount)} logged already` })),
      { value: OTHER, label: 'Something else' },
    ]
    // "Something else" stays in sight: years of planned ones would push it off the list.
    return [{ label: 'Next', options: soon }, ...(planned.length > 4 ? [{ label: 'Later', options: planned.slice(4).map(option) }] : [])]
  }
  const bills = state.flows.filter((f) => f.status === 'planned' && f.kind === 'bill' && f.date >= d.today).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 12)

  /** The pot a bill is paid from: where its money already waits, else the plan's pot. */
  const payingPot = (flowId?: string) => {
    const aside = state.txns.find((t) => t.type === 'deposit' && flowId && t.forBill === flowId)?.potId
    const waits = (d.sim.bills.find((b) => b.flowId === flowId)?.fromParked ?? 0) > 0
    return aside ?? (waits ? potFor(state, 'fund724')?.id : undefined) ?? planPot?.id
  }

  /** What each answer starts with, so the common case needs only an amount. */
  const begin = (what: What, from?: Start): Values => {
    if (from?.type === 'paid') {
      const [first, ...rest] = from.parts
      return {
        what,
        flowId: from.flowId,
        amount: fromKobo(from.parts.reduce((n, p) => n + p.amount, 0)),
        parts: [{ potId: first?.potId ?? planPot?.id, forBill: first?.forBill }, ...rest.map((p) => ({ potId: p.potId, amount: fromKobo(p.amount), forBill: p.forBill }))],
      }
    }
    if (from?.type === 'moved') return { what, from: from.from, to: from.to, amount: fromKobo(from.amount) }
    if (from?.type === 'bill') return { what, flowId: from.flowId, from: from.potId, amount: fromKobo(from.amount) }
    if (what === 'paid') return { what, parts: [{ potId: planPot?.id }] }
    if (what === 'moved') return matured ? { what, from: matured.pot.id, to: planPot?.id, amount: fromKobo(matured.matured!.amount) } : { what, to: planPot?.id }
    return { what }
  }

  const fill = (values: Values) => {
    const keep = form.getFieldsValue(['date', 'time', 'note'])
    form.resetFields()
    form.setFieldsValue({ date: dayjs(), time: dayjs(), ...keep, ...values })
    setConfirmed(undefined)
  }

  useEffect(() => {
    if (!open) return
    form.resetFields()
    setConfirmed(undefined)
    form.setFieldsValue({ date: dayjs(), time: dayjs(), ...(start ? begin(start.type, start) : {}) })
    // only when the form opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const total = toKobo(v.amount ?? 0)
  const others = (v.parts ?? []).slice(1).reduce((n, p) => n + toKobo(p?.amount ?? 0), 0)
  const rest = total - others

  const entry = useMemo<PaidEntry | MovedEntry | BillEntry | undefined>(() => {
    if (!v.what || !v.date || total <= 0) return undefined
    const when = { date: v.date.format(DATE), time: v.time?.format('HH:mm'), note: v.note }
    const flow = v.flowId === OTHER ? { name: v.name } : { flowId: v.flowId }
    if (v.what === 'moved') return v.from && v.to ? { type: 'moved', ...when, from: v.from, to: v.to, amount: total, lockUntil: product(v.to) === 'piggyvest' ? v.lockUntil?.format(DATE) : undefined } : undefined
    if (!v.flowId) return undefined
    if (v.what === 'bill') return v.from ? { type: 'bill', ...when, ...flow, potId: v.from, amount: total } : undefined
    const parts = (v.parts ?? []).map<PaidPart | undefined>((p, i) => {
      const amount = i === 0 ? rest : toKobo(p?.amount ?? 0)
      if (!p?.potId || amount <= 0) return undefined
      return { potId: p.potId, amount, lockUntil: product(p.potId) === 'piggyvest' ? p.lockUntil?.format(DATE) : undefined, forBill: product(p.potId) === 'fund724' ? p.forBill : undefined }
    })
    return parts.length > 0 && parts.every((p) => p) ? { type: 'paid', ...when, ...flow, parts: parts as PaidPart[] } : undefined
    // `v` is a new object whenever any field changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, state])
  const p = useMemo(() => (open && entry ? preview(state, entry, new Date()) : undefined), [open, entry, state])
  const asking = p?.ask && confirmed !== p.ask.text ? p.ask : undefined

  const save = () => {
    if (!entry || !p || p.error || asking) return
    dispatch({ type: 'record', entry })
    message.success(`Saved. Your total is now ${naira(p.after)}.`)
    onClose()
  }

  const money = (label: string, name = 'amount') => (
    <Form.Item name={name} label={label} rules={amountRules}>
      <InputNumber<number> style={{ width: '100%' }} size="large" {...nairaInput} />
    </Form.Item>
  )

  const pickFlow = (label: string, match: (f: Flow) => boolean, placeholder: string) => (
    <>
      <Form.Item name="flowId" label={label} rules={[{ required: true, message: 'Choose one' }]}>
        <Select
          options={flowsFor(match)}
          placeholder={placeholder}
          showSearch={{ optionFilterProp: 'label' }}
          onChange={(id: string) => {
            const flow = state.flows.find((f) => f.id === id)
            if (flow?.status === 'planned') form.setFieldsValue({ amount: fromKobo(flow.amount) })
            if (v.what === 'bill') form.setFieldsValue({ from: payingPot(id) })
          }}
        />
      </Form.Item>
      {v.flowId === OTHER && (
        <Form.Item name="name" label="What was it?" rules={[{ required: true, whitespace: true, message: 'Give it a name' }]}>
          <Input placeholder={v.what === 'bill' ? 'e.g. Car repair' : 'e.g. Gift from a friend'} maxLength={60} />
        </Form.Item>
      )}
    </>
  )

  const lockField = (name: (string | number)[] | string) => (
    <Form.Item
      name={name}
      label="SafeLock matures on"
      dependencies={['date']}
      rules={[
        { required: true, message: 'Choose the maturity date' },
        ({ getFieldValue }) => ({
          validator: (_, until: Dayjs | undefined) => (until && getFieldValue('date') && !until.isAfter(getFieldValue('date'), 'day') ? Promise.reject(new Error('Maturity must be after the lock date')) : Promise.resolve()),
        }),
      ]}
    >
      <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
    </Form.Item>
  )

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title="What happened?"
      okText="Save"
      onOk={() => form.submit()}
      okButtonProps={{ disabled: trying || !v.what || Boolean(p?.error) || Boolean(asking) }}
      destroyOnHidden
      width={560}
    >
      {trying && <Alert type="warning" showIcon style={{ marginTop: 12 }} title="A what-if trial is on" description="Real money is logged against your saved plan. Apply or discard the trial first." />}
      <Form form={form} layout="vertical" onFinish={save} requiredMark={false} style={{ marginTop: 16 }}>
        <Form.Item name="what" style={{ marginBottom: 20 }}>
          <Radio.Group style={{ width: '100%' }} onChange={(e) => fill(begin(e.target.value as What))}>
            <Flex vertical gap={8}>
              {CHOICES.map((c) => (
                <Radio key={c.value} value={c.value} style={{ padding: '10px 14px', borderRadius: 12, border: `1px solid ${v.what === c.value ? palette.gold : palette.line}`, background: v.what === c.value ? palette.goldSoft : palette.sidebar, marginInlineEnd: 0 }}>
                  <Flex vertical>
                    <Typography.Text strong>{c.title}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                      {c.text}
                    </Typography.Text>
                  </Flex>
                </Radio>
              ))}
            </Flex>
          </Radio.Group>
        </Form.Item>

        {v.what === 'paid' && (
          <>
            {pickFlow('Which pay?', isMoneyIn, 'Choose the pay, or something else')}
            {money('How much came in, in total?')}
            <Form.List name="parts">
              {(fields, { add, remove }) => (
                <Flex vertical gap={10} style={{ marginBottom: 20 }}>
                  <Typography.Text>Where did it go?</Typography.Text>
                  {fields.map((f, i) => {
                    const where = product(v.parts?.[i]?.potId)
                    return (
                      <Flex key={f.key} vertical gap={8} style={{ padding: 12, borderRadius: 12, border: `1px solid ${palette.line}` }}>
                        <Flex gap={10} align="start">
                          <Form.Item name={[f.name, 'potId']} rules={[{ required: true, message: 'Choose a pot' }]} style={{ flex: 1, minWidth: 0, marginBottom: 0 }}>
                            <Select options={potOptions} placeholder="Choose a pot" aria-label={`Pot ${i + 1}`} />
                          </Form.Item>
                          {i === 0 ? (
                            <Flex vertical align="end" style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
                              <Typography.Text strong className="num" type={rest <= 0 && others > 0 ? 'danger' : undefined}>
                                {naira(Math.max(0, rest))}
                              </Typography.Text>
                              {fields.length > 1 && (
                                <Typography.Text type={rest <= 0 ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
                                  {rest > 0 ? 'the rest' : `the other places add up to ${naira(others)}`}
                                </Typography.Text>
                              )}
                            </Flex>
                          ) : (
                            <>
                              <Form.Item name={[f.name, 'amount']} rules={amountRules} style={{ flex: 1, minWidth: 0, marginBottom: 0 }}>
                                <InputNumber<number> style={{ width: '100%' }} aria-label={`Amount ${i + 1}`} {...nairaInput} />
                              </Form.Item>
                              <Button type="text" icon={<DeleteOutlined />} aria-label="Remove this place" onClick={() => remove(f.name)} />
                            </>
                          )}
                        </Flex>
                        {where === 'fund724' && bills.length > 0 && (
                          <Form.Item name={[f.name, 'forBill']} style={{ marginBottom: 0 }}>
                            <Select allowClear placeholder="Is it for a bill? Choose it (optional)" aria-label={`Bill ${i + 1}`} options={bills.map((b) => ({ value: b.id, label: `For ${b.reason} · ${naira(b.amount)} · ${shortDate(b.date)}` }))} />
                          </Form.Item>
                        )}
                        {where === 'piggyvest' && lockField([f.name, 'lockUntil'])}
                      </Flex>
                    )
                  })}
                  <Button
                    type="dashed"
                    icon={<PlusOutlined />}
                    onClick={() => add({ potId: pots.find((x) => !(v.parts ?? []).some((y) => y?.potId === x.id) && x.product !== 'piggyvest')?.id })}
                  >
                    Some of it went somewhere else
                  </Button>
                </Flex>
              )}
            </Form.List>
          </>
        )}

        {v.what === 'moved' && (
          <>
            <Flex gap={12}>
              <Form.Item name="from" label="From" rules={[{ required: true, message: 'Choose where it came from' }]} style={{ flex: 1, minWidth: 0 }}>
                <Select options={potOptions} placeholder="Choose a pot" />
              </Form.Item>
              <Form.Item name="to" label="To" rules={[{ required: true, message: 'Choose where it went' }]} style={{ flex: 1, minWidth: 0 }}>
                <Select options={potOptions} placeholder="Choose a pot" />
              </Form.Item>
            </Flex>
            {money('How much did you move?')}
            {product(v.to) === 'piggyvest' && lockField('lockUntil')}
          </>
        )}

        {v.what === 'bill' && (
          <>
            {pickFlow('Which bill?', (f) => !isMoneyIn(f), 'Choose the bill, or something else')}
            {money('How much did you pay?')}
            <Form.Item name="from" label="Paid from" rules={[{ required: true, message: 'Choose where the money came from' }]}>
              <Select options={potOptions} placeholder="Choose a pot" />
            </Form.Item>
          </>
        )}

        {v.what && (
          <>
            <Flex gap={12}>
              <Form.Item
                name="date"
                label="When?"
                style={{ flex: 1, minWidth: 0 }}
                rules={[
                  { required: true, message: 'Choose the date' },
                  { validator: (_, x: Dayjs | undefined) => (x && x.format(DATE) > addDays(d.today, 0) ? Promise.reject(new Error('Log money once it has moved; plan future moves on the Plan page')) : Promise.resolve()) },
                ]}
              >
                <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
              </Form.Item>
              <Form.Item name="time" label="Time" style={{ width: 130 }} tooltip="Money sent to the MMF after the cut-off earns from the next working day">
                <TimePicker style={{ width: '100%' }} format="h:mm a" use12Hours minuteStep={5} />
              </Form.Item>
            </Flex>
            <Form.Item name="note" label="Note (optional)">
              <Input placeholder="Anything you want to remember" maxLength={120} />
            </Form.Item>
          </>
        )}

        {p?.error && <Alert type="error" showIcon title={p.error} style={{ marginBottom: 12 }} />}
        {!p?.error && asking && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            title={asking.text}
            description={
              asking.kind === 'payout' ? (
                <Answers>
                  <Button type="primary" onClick={() => fill({ ...begin('moved'), from: asking.move!.from, amount: fromKobo(asking.move!.amount) })}>
                    Yes, I moved it
                  </Button>
                  <Button onClick={() => setConfirmed(asking.text)}>No, it's new money</Button>
                </Answers>
              ) : (
                <Answers>
                  <Button type="primary" onClick={onClose}>
                    No, don't save it again
                  </Button>
                  <Button onClick={() => setConfirmed(asking.text)}>Yes, it's a second one</Button>
                </Answers>
              )
            }
          />
        )}
        {!p?.error && p?.warning && <Alert type="warning" showIcon title={p.warning} style={{ marginBottom: 12 }} />}

        {p && !p.error && !asking && (
          <Flex vertical gap={8} style={{ padding: 14, borderRadius: 12, background: palette.sidebar, border: `1px solid ${palette.line}` }} data-testid="before-after">
            <Typography.Text type="secondary">Your total</Typography.Text>
            <Flex align="baseline" gap={10} wrap className="num">
              <Typography.Text style={{ fontSize: 16, color: palette.muted }}>{naira(p.before)}</Typography.Text>
              <Typography.Text type="secondary">→</Typography.Text>
              <Typography.Text strong className="display" style={{ fontSize: 22 }}>
                {naira(p.after)}
              </Typography.Text>
            </Flex>
            {p.notes.map((n) => (
              <Typography.Text key={n} type="secondary" style={{ fontSize: 13 }}>
                • {n}
              </Typography.Text>
            ))}
          </Flex>
        )}
      </Form>
    </Modal>
  )
}

const Answers = ({ children }: { children: ReactNode }) => (
  <Flex gap={8} wrap style={{ marginTop: 8 }}>
    {children}
  </Flex>
)

const amountRules = [
  { required: true, message: 'Enter an amount' },
  { type: 'number' as const, min: 0.01, message: 'Enter an amount above ₦0' },
]

const nairaInput = {
  prefix: '₦',
  precision: 2,
  formatter: (x: number | string | undefined) => (x === undefined || x === null || `${x}` === '' ? '' : Number(x).toLocaleString('en-NG', { maximumFractionDigits: 2 })),
  parser: parseNaira,
}
