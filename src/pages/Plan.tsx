import { CheckOutlined, DeleteOutlined, EditOutlined, PlusOutlined, RollbackOutlined, StopOutlined, UndoOutlined } from '@ant-design/icons'
import { App, Button, DatePicker, Flex, Form, Input, InputNumber, Modal, Popconfirm, Segmented, Select, Switch, Table, Tag, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { FlowModal } from '../components/FlowModal'
import { Section } from '../components/Section'
import { StackedList } from '../components/StackedList'
import { useIsPhone } from '../components/useIsPhone'
import { useWas } from '../components/useWas'
import { Was, WasInline } from '../components/Was'
import { breakEvenRate, PRODUCT_NAMES, PRODUCTS } from '../engine/derive'
import { longDate, naira, percent, shortDate } from '../engine/format'
import { rateOn } from '../engine/rates'
import { groupLedger, type EventRow } from '../engine/events'
import type { LedgerKind } from '../engine/simulate'
import type { Flow, Holiday, Product, RateEntry } from '../engine/types'
import { newId } from '../store/reducer'
import { useStore } from '../store/useStore'
import { palette, potColor } from '../theme/tokens'

type Filter = 'all' | 'in' | 'out' | 'interest'
const IN: LedgerKind[] = ['income', 'return', 'park', 'invest', 'lock']
const OUT: LedgerKind[] = ['bill', 'takeOut', 'request', 'divert']
const INTEREST: LedgerKind[] = ['dividend', 'maturity']
const PLACE: Record<string, string> = { mmf: 'GT MMF', fund724: 'Fund 724', piggyvest: 'PiggyVest', outside: 'You', transit: 'On its way' }

interface Row extends EventRow {
  cancelled?: boolean
}

export function PlanPage() {
  const { state, derived: d, dispatch, canUndo } = useStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [flowModal, setFlowModal] = useState<{ open: boolean; flow?: Flow }>({ open: false })
  const flows = useMemo(() => new Map(state.flows.map((f) => [f.id, f])), [state.flows])
  const phone = useIsPhone()
  const was = useWas()

  const rows: Row[] = useMemo(() => {
    const cancelled: Row[] = state.flows
      .filter((f) => f.status === 'cancelled')
      .map((f) => ({ id: `x-${f.id}`, rowIds: [], primaryId: '', date: f.date, endDate: f.date, kinds: [f.kind], label: f.reason, amount: f.kind === 'income' || f.kind === 'return' ? f.amount : -f.amount, place: 'outside', flowId: f.id, action: false, balance: 0, status: 'planned', steps: [], cancelled: true }))
    const all: Row[] = [...groupLedger(d.sim.ledger), ...cancelled].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    const keep = filter === 'in' ? IN : filter === 'out' ? OUT : filter === 'interest' ? INTEREST : undefined
    return keep ? all.filter((r) => r.kinds.some((k) => keep.includes(k))) : all
  }, [d.sim.ledger, state.flows, filter])

  return (
    <Flex vertical gap={20}>
      <Flex align="end" justify="space-between" wrap gap={12}>
        <Flex vertical gap={2}>
          <Typography.Title level={1} className="display" style={{ margin: 0, fontSize: 30 }}>
            Your plan, event by event
          </Typography.Title>
          <Typography.Text type="secondary">One row for each thing that happens to your money, with its steps underneath. Change one, and every row after it, every menu and every reminder recalculates.</Typography.Text>
        </Flex>
        <Flex gap={10} wrap>
          <Button icon={<UndoOutlined />} disabled={!canUndo} onClick={() => dispatch({ type: 'undo' })}>
            Undo last change
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setFlowModal({ open: true })}>
            Add a planned move
          </Button>
        </Flex>
      </Flex>

      <Section
        title={`${PRODUCT_NAMES[d.plan]} plan`}
        info="Each row is one saving, bill or move, with its steps underneath. Balance is the total of everything you hold after the row's last step. Grey rows are done; rows you can change have a pencil. “To do” means there is something left for you to do."
        extra={
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { label: 'All', value: 'all' },
              { label: 'Money in', value: 'in' },
              { label: 'Money out', value: 'out' },
              { label: 'Interest', value: 'interest' },
            ]}
          />
        }
      >
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {longDate(state.settings.start)} → {longDate(state.settings.end)} · {rows.length} events · balance is the total after each event's last step
        </Typography.Text>
        {phone ? (
          <StackedList<Row> items={rows} rowKey={(r) => r.id} pageSize={25} render={(r) => <LedgerItem row={r} flows={flows} was={was} onEdit={(flow) => setFlowModal({ open: true, flow })} />} />
        ) : (
        <Table<Row>
          size="middle"
          rowKey="id"
          dataSource={rows}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          scroll={{ x: 900 }}
          rowClassName={(r) => (r.status === 'done' ? 'row-done' : '')}
          onRow={(r) => ({ style: { opacity: r.cancelled ? 0.5 : r.status === 'done' ? 0.75 : 1 } })}
          columns={[
            {
              title: 'Date',
              dataIndex: 'date',
              width: 150,
              render: (v: string, r) => (
                <Flex vertical>
                  <span className="num">{shortDate(v)} {v.slice(0, 4)}</span>
                  {r.moved && <Typography.Text type="secondary" style={{ fontSize: 11 }}>moved from {shortDate(r.moved.from)} · {r.moved.why}</Typography.Text>}
                </Flex>
              ),
            },
            {
              title: 'What',
              dataIndex: 'label',
              render: (v: string, r) => (
                <Flex vertical>
                  <Typography.Text delete={r.cancelled} strong={r.action}>
                    {v}
                  </Typography.Text>
                  {r.note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.note}</Typography.Text>}
                  <Steps steps={r.steps} />
                </Flex>
              ),
            },
            {
              title: 'Where',
              dataIndex: 'place',
              width: 120,
              render: (v: string) => <Place place={v} />,
            },
            { title: 'Amount', dataIndex: 'amount', align: 'right', width: 140, render: (v: number, r) => <WasAmount row={r} was={was}><Amount value={v} /></WasAmount> },
            { title: 'Balance after', dataIndex: 'balance', align: 'right', width: 150, render: (v: number, r) => (r.cancelled ? '—' : <WasBalance row={r} was={was}><span className="num">{naira(v)}</span></WasBalance>) },
            {
              title: 'Status',
              dataIndex: 'status',
              width: 110,
              render: (_, r) => <StatusTag row={r} />,
            },
            {
              title: '',
              key: 'actions',
              width: 92,
              render: (_, r) => <RowActions row={r} flows={flows} onEdit={(flow) => setFlowModal({ open: true, flow })} />,
            },
          ]}
        />
        )}
      </Section>

      <div className="grid-2">
        <RatesCard />
        <HolidaysCard />
      </div>

      <FlowModal open={flowModal.open} flow={flowModal.flow} onClose={() => setFlowModal({ open: false })} />
    </Flex>
  )
}

interface RowProps {
  row: Row
  flows: Map<string, Flow>
  onEdit(flow: Flow): void
}

type WasLookup = ReturnType<typeof useWas>

/** One ledger row as a stacked item, for phones: date and amount, then what, then where and the balance. */
function LedgerItem({ row: r, flows, onEdit, was }: RowProps & { was: WasLookup }) {
  return (
    <Flex vertical gap={4} style={{ opacity: r.cancelled ? 0.5 : r.status === 'done' ? 0.75 : 1 }}>
        <Flex justify="space-between" align="baseline" gap={12}>
          <Typography.Text type="secondary" className="num" style={{ fontSize: 13 }}>
            {shortDate(r.date)} {r.date.slice(0, 4)}
          </Typography.Text>
          <WasAmount row={r} was={was}>
            <Amount value={r.amount} />
          </WasAmount>
        </Flex>
        <Typography.Text delete={r.cancelled} strong={r.action}>
          {r.label}
        </Typography.Text>
        {r.note && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{r.note}</Typography.Text>}
        <Steps steps={r.steps} />
        {r.moved && <Typography.Text type="secondary" style={{ fontSize: 11 }}>moved from {shortDate(r.moved.from)} · {r.moved.why}</Typography.Text>}
        <Flex justify="space-between" align="center" gap={8} wrap>
          <Flex align="center" gap={8} style={{ fontSize: 12 }}>
            <Place place={r.place} />
            {!r.cancelled && (
              <Typography.Text type="secondary" className="num" style={{ fontSize: 12 }}>
                · balance {naira(r.balance)}
                <WasInline was={wasBalance(r, was)} now={r.balance} />
              </Typography.Text>
            )}
          </Flex>
          <Flex align="center" gap={4}>
            <StatusTag row={r} />
            <RowActions row={r} flows={flows} onEdit={onEdit} />
          </Flex>
        </Flex>
    </Flex>
  )
}

/** The steps of an event, one small line each: the day, then what happens. */
function Steps({ steps }: { steps: Row['steps'] }) {
  if (steps.length === 0) return null
  return (
    <Flex vertical gap={1}>
      {steps.map((st, i) => (
        <Typography.Text key={i} type="secondary" style={{ fontSize: 12 }}>
          {st.status === 'done' ? <CheckOutlined style={{ marginInlineEnd: 4 }} /> : null}
          <span className="num">{shortDate(st.date)}</span> · {st.text}
        </Typography.Text>
      ))}
    </Flex>
  )
}

function Place({ place }: { place: string }) {
  return (
    <Flex align="center" gap={6}>
      {place in potColor && <span style={{ width: 8, height: 8, borderRadius: 2, background: potColor[place as Product] }} />}
      {PLACE[place] ?? place}
    </Flex>
  )
}

function Amount({ value }: { value: number }) {
  return <span className="num" style={{ color: value < 0 ? palette.out : undefined, whiteSpace: 'nowrap' }}>{value < 0 ? `−${naira(-value)}` : naira(value)}</span>
}

/** The row's amount, with the saved plan's amount above it in what-if mode. */
function WasAmount({ row, was, children }: { row: Row; was: WasLookup; children: ReactNode }) {
  if (!was.trying || row.cancelled) return <>{children}</>
  return (
    <Was was={was.rowById(row.primaryId)?.amount} now={row.amount} isNew={was.isNewById(row.primaryId)}>
      {children}
    </Was>
  )
}

/** The row's balance, with the saved plan's balance on that date above it in what-if mode. */
function WasBalance({ row, was, children }: { row: Row; was: WasLookup; children: ReactNode }) {
  return (
    <Was was={wasBalance(row, was)} now={row.balance}>
      {children}
    </Was>
  )
}

function wasBalance(row: Row, was: WasLookup): number | undefined {
  if (!was.trying) return undefined
  return was.rowById(row.rowIds[row.rowIds.length - 1])?.balance ?? was.real?.sim.balanceOn(row.endDate)
}

function StatusTag({ row: r }: { row: Row }) {
  if (r.cancelled) return <Tag>Cancelled</Tag>
  if (r.status === 'done') return <Tag color="success">Done</Tag>
  return r.action ? <Tag color="gold">To do</Tag> : null
}

/** Change, cancel or restore the planned move behind a row. */
function RowActions({ row: r, flows, onEdit }: RowProps) {
  const { dispatch } = useStore()
  const flow = r.flowId ? flows.get(r.flowId) : undefined
  if (!flow || !r.kinds.some((k) => ['income', 'bill', 'takeOut', 'return'].includes(k))) return null
  return (
    <Flex gap={2}>
      <Button type="text" size="small" aria-label="Change" icon={<EditOutlined />} onClick={() => onEdit(flow)} />
      {flow.status === 'cancelled' ? (
        <Button type="text" size="small" aria-label="Restore" icon={<RollbackOutlined />} onClick={() => dispatch({ type: 'restoreFlow', id: flow.id })} />
      ) : (
        flow.status === 'planned' && (
          <Popconfirm title={`Cancel ${flow.reason}?`} description="It stays in the list; you can restore it." okText="Cancel it" cancelText="Keep" onConfirm={() => dispatch({ type: 'cancelFlow', id: flow.id })}>
            <Button type="text" size="small" aria-label="Cancel" icon={<StopOutlined />} />
          </Popconfirm>
        )
      )}
    </Flex>
  )
}

function RatesCard() {
  const { state, derived: d, dispatch } = useStore()
  const [rateModal, setRateModal] = useState<{ open: boolean; product?: Product }>({ open: false })
  const s = state.settings
  const history = [...state.rates].sort((a, b) => (a.from < b.from ? 1 : -1))
  return (
    <Section title="Rates and rules" info="The engine uses the rate in force on each day. Add a new rate when GT changes it or a statement shows a different one; replaced rates stay for history.">
      <Flex gap={12} wrap>
        <Flex vertical gap={4} style={{ flex: 1, minWidth: 180 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>Your plan</Typography.Text>
          <Select value={s.plan} onChange={(plan: Product) => dispatch({ type: 'saveSettings', settings: { ...s, plan } })} options={PRODUCTS.map((p) => ({ value: p, label: PRODUCT_NAMES[p] }))} />
        </Flex>
        <Flex vertical gap={4} style={{ flex: 1, minWidth: 180 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>Measure "one year" by</Typography.Text>
          <DatePicker
            allowClear={false}
            value={dayjs(s.horizon)}
            format="ddd D MMM YYYY"
            onChange={(v: Dayjs | null) => v && dispatch({ type: 'saveSettings', settings: { ...s, horizon: v.format('YYYY-MM-DD') } })}
            disabledDate={(v) => v.isBefore(dayjs(s.start)) || v.isAfter(dayjs(s.end))}
          />
        </Flex>
      </Flex>
      <Flex gap={12} wrap>
        {PRODUCTS.map((p) => (
          <Flex key={p} vertical gap={2} style={{ flex: 1, minWidth: 140, padding: 12, borderRadius: 12, background: palette.sidebar, border: `1px solid ${palette.line}` }}>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{PRODUCT_NAMES[p]}</Typography.Text>
            <Typography.Text className="display num" style={{ fontSize: 22, fontWeight: 600 }}>
              {percent(rateOn(state.rates, p, d.today))}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>{p === 'piggyvest' ? `− ${s.piggyvestTaxPercent}% tax on interest` : 'no tax'}</Typography.Text>
            <Button size="small" type="link" style={{ padding: 0, alignSelf: 'start' }} onClick={() => setRateModal({ open: true, product: p })}>
              New rate
            </Button>
          </Flex>
        ))}
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        Break-even {percent(breakEvenRate(state, d.today))}: PiggyVest pays this after tax, so the MMF and Fund 724 must beat it.
      </Typography.Text>
      <Flex vertical gap={8}>
        <Typography.Text strong>Rate history</Typography.Text>
        {history.map((r) => (
          <Flex key={r.id} justify="space-between" align="center" gap={8} style={{ opacity: r.replaced ? 0.55 : 1 }}>
            <Flex vertical style={{ minWidth: 0 }}>
              <Typography.Text delete={r.replaced}>
                {PRODUCT_NAMES[r.product]} · from {shortDate(r.from)} {r.from.slice(0, 4)}: <strong>{percent(r.rate)}</strong>
              </Typography.Text>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {r.source === 'statement' ? 'From your statement' : r.source === 'quoted' ? 'Quoted' : 'Set by you'}
                {r.note ? ` · ${r.note}` : ''}
                {r.replaced ? ' · replaced' : ''}
              </Typography.Text>
            </Flex>
            <Flex gap={2}>
              <Switch size="small" checked={!r.replaced} aria-label="Use this rate" onChange={(on) => dispatch({ type: 'saveRate', rate: { ...r, replaced: !on } })} />
              <Popconfirm title="Delete this rate?" onConfirm={() => dispatch({ type: 'deleteRate', id: r.id })}>
                <Button type="text" size="small" danger aria-label="Delete rate" icon={<DeleteOutlined />} />
              </Popconfirm>
            </Flex>
          </Flex>
        ))}
      </Flex>
      <RateModal open={rateModal.open} product={rateModal.product} onClose={() => setRateModal({ open: false })} />
    </Section>
  )
}

function RateModal({ open, product, onClose }: { open: boolean; product?: Product; onClose(): void }) {
  const { dispatch } = useStore()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ product: Product; from: Dayjs; rate: number; source: RateEntry['source']; note?: string }>()
  useEffect(() => {
    if (open) {
      form.resetFields()
      form.setFieldsValue({ product: product ?? 'mmf', from: dayjs(), source: 'statement' })
    }
  }, [open, product, form])
  return (
    <Modal open={open} title="Add a rate" okText="Save and recalculate" onCancel={onClose} onOk={() => form.submit()} destroyOnHidden>
      <Form
        form={form}
        layout="vertical"
        style={{ marginTop: 16 }}
        onFinish={(v) => {
          dispatch({ type: 'saveRate', rate: { id: newId('r'), product: v.product, from: v.from.format('YYYY-MM-DD'), rate: v.rate, source: v.source, note: v.note } })
          message.success('Rate added. Every figure has been recalculated.')
          onClose()
        }}
      >
        <Form.Item name="product" label="Product" rules={[{ required: true }]}>
          <Select options={PRODUCTS.map((p) => ({ value: p, label: PRODUCT_NAMES[p] }))} />
        </Form.Item>
        <Flex gap={12}>
          <Form.Item name="rate" label="Yearly rate" style={{ flex: 1 }} rules={[{ required: true, message: 'Enter the rate' }, { type: 'number', min: 0.01, max: 100, message: 'Between 0.01% and 100%' }]}>
            <InputNumber<number> style={{ width: '100%' }} suffix="%" precision={2} step={0.01} />
          </Form.Item>
          <Form.Item name="from" label="From" style={{ flex: 1 }} rules={[{ required: true, message: 'Choose the date' }]}>
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
        </Flex>
        <Form.Item name="source" label="Where it comes from" rules={[{ required: true }]}>
          <Select options={[{ value: 'statement', label: 'A statement' }, { value: 'quoted', label: 'Quoted in the app or website' }, { value: 'manual', label: 'My own estimate' }]} />
        </Form.Item>
        <Form.Item name="note" label="Note">
          <Input maxLength={100} />
        </Form.Item>
      </Form>
    </Modal>
  )
}

function HolidaysCard() {
  const { state, derived: d, dispatch } = useStore()
  const [modal, setModal] = useState<{ open: boolean; holiday?: Holiday }>({ open: false })
  const [showAll, setShowAll] = useState(false)
  const phone = useIsPhone()
  const upcoming = state.holidays.filter((h) => h.date >= d.today)
  const list = showAll ? upcoming : upcoming.slice(0, 8)
  return (
    <Section
      title="Non-working days"
      info="Money sent on these days, or after 2:00pm, earns from the next working day. ≈ means the date waits for the Federal Government's announcement."
      extra={
        <Button size="small" icon={<PlusOutlined />} onClick={() => setModal({ open: true })}>
          Add a day
        </Button>
      }
    >
      {list.map((h) => (
        <Flex key={h.date} justify="space-between" align="center" gap={8} style={{ paddingBottom: 8, borderBottom: `1px solid ${palette.line}` }}>
          <Flex gap={phone ? 2 : 12} align={phone ? 'start' : 'center'} vertical={phone} style={{ minWidth: 0 }}>
            <span className="num" style={{ width: phone ? undefined : 120, color: phone ? palette.muted : undefined, fontSize: phone ? 13 : undefined }}>{shortDate(h.date)} {h.date.slice(2, 4)}</span>
            <Flex gap={8} align="center" wrap>
              <Typography.Text>{h.name}</Typography.Text>
              {h.approx && <Tag color="warning">≈ approx</Tag>}
            </Flex>
          </Flex>
          <Flex gap={2}>
            <Button type="text" size="small" aria-label="Edit day" icon={<EditOutlined />} onClick={() => setModal({ open: true, holiday: h })} />
            <Popconfirm title={`Remove ${h.name}?`} onConfirm={() => dispatch({ type: 'deleteHoliday', date: h.date })}>
              <Button type="text" size="small" danger aria-label="Remove day" icon={<DeleteOutlined />} />
            </Popconfirm>
          </Flex>
        </Flex>
      ))}
      {upcoming.length > 8 && (
        <Button type="link" style={{ alignSelf: 'start', padding: 0 }} onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show fewer' : `+ ${upcoming.length - 8} more to ${shortDate(upcoming[upcoming.length - 1].date)} ${upcoming[upcoming.length - 1].date.slice(0, 4)}`}
        </Button>
      )}
      <HolidayModal open={modal.open} holiday={modal.holiday} onClose={() => setModal({ open: false })} />
    </Section>
  )
}

function HolidayModal({ open, holiday, onClose }: { open: boolean; holiday?: Holiday; onClose(): void }) {
  const { state, dispatch } = useStore()
  const [form] = Form.useForm<{ date: Dayjs; name: string; approx: boolean }>()
  useEffect(() => {
    if (!open) return
    form.resetFields()
    form.setFieldsValue(holiday ? { date: dayjs(holiday.date), name: holiday.name, approx: Boolean(holiday.approx) } : { approx: false })
  }, [open, holiday, form])
  return (
    <Modal open={open} title={holiday ? 'Edit a non-working day' : 'Add a non-working day'} okText="Save and recalculate" onCancel={onClose} onOk={() => form.submit()} destroyOnHidden>
      <Form
        form={form}
        layout="vertical"
        style={{ marginTop: 16 }}
        onFinish={(v) => {
          dispatch({ type: 'saveHoliday', previousDate: holiday?.date, holiday: { date: v.date.format('YYYY-MM-DD'), name: v.name.trim(), approx: v.approx || undefined } })
          onClose()
        }}
      >
        <Form.Item
          name="date"
          label="Date"
          rules={[
            { required: true, message: 'Choose the date' },
            { validator: (_, v: Dayjs | undefined) => (v && v.format('YYYY-MM-DD') !== holiday?.date && state.holidays.some((h) => h.date === v.format('YYYY-MM-DD')) ? Promise.reject(new Error('That day is already in the list')) : Promise.resolve()) },
          ]}
        >
          <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, message: 'Give it a name' }]}>
          <Input maxLength={60} />
        </Form.Item>
        <Form.Item name="approx" label="Date not announced yet" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  )
}
