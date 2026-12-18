import { CheckCircleFilled, DeleteOutlined, DownOutlined, EditOutlined, PlusOutlined, RightOutlined, RollbackOutlined, StopOutlined, UndoOutlined, WarningFilled } from '@ant-design/icons'
import { Alert, App, Button, DatePicker, Empty, Flex, Form, Input, InputNumber, Modal, Popconfirm, Segmented, Select, Switch, Tag, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect, useMemo, useState } from 'react'
import { FlowModal } from '../components/FlowModal'
import { Info } from '../components/Info'
import { Section } from '../components/Section'
import { useIsPhone } from '../components/useIsPhone'
import { useWas } from '../components/useWas'
import { Was, WasInline } from '../components/Was'
import { breakEvenRate, PRODUCT_NAMES, PRODUCTS } from '../engine/derive'
import { longDate, naira, nairaSigned, percent, shortDate } from '../engine/format'
import type { BudgetItem, MonthMove, MonthStatement } from '../engine/monthly'
import { rateOn } from '../engine/rates'
import type { Flow, Holiday, Product, RateEntry } from '../engine/types'
import { newId } from '../store/reducer'
import { useStore } from '../store/useStore'
import { palette, potColor } from '../theme/tokens'

type Filter = 'all' | 'todo' | 'bills'

const POT_DOT_COLOR: Record<Product | 'waiting', string> = {
  ...potColor,
  waiting: palette.muted,
}

export function PlanPage() {
  const { state, real, derived: d, dispatch, canUndo } = useStore()
  const [filter, setFilter] = useState<Filter>('all')
  const [flowModal, setFlowModal] = useState<{ open: boolean; flow?: Flow; defaultDate?: string }>({ open: false })
  const [cancelFlow, setCancelFlow] = useState<Flow>()
  const was = useWas()

  // Default expanded: current month, next month, and any month with a shortfall.
  const currentMonth = d.today.slice(0, 7)
  const defaultOpen = useMemo(() => {
    const set = new Set<string>()
    const idx = d.months.findIndex((m) => m.month >= currentMonth)
    if (idx >= 0) {
      set.add(d.months[idx].month)
      if (d.months[idx + 1]) set.add(d.months[idx + 1].month)
    } else if (d.months[0]) {
      set.add(d.months[0].month)
    }
    for (const m of d.months) {
      if (m.hasShortfall) set.add(m.month)
    }
    return set
  }, [d.months, currentMonth])

  const [openOverrides, setOpenOverrides] = useState<Record<string, boolean>>({})
  const isOpen = (month: string) => openOverrides[month] ?? defaultOpen.has(month)
  const toggleMonth = (month: string) => setOpenOverrides((prev) => ({ ...prev, [month]: !isOpen(month) }))
  const setAllOpen = (open: boolean) => {
    const next: Record<string, boolean> = {}
    for (const m of d.months) next[m.month] = open
    setOpenOverrides(next)
  }

  const visibleMonths = useMemo(() => {
    if (filter === 'todo') return d.months.filter((m) => m.todoCount > 0 || m.hasShortfall)
    if (filter === 'bills') return d.months.filter((m) => m.budget.some((b) => b.amount < 0))
    return d.months
  }, [d.months, filter])

  const realMonthsByKey = useMemo(() => new Map((was.real?.months ?? []).map((m) => [m.month, m])), [was.real?.months])
  const realFlowsById = useMemo(() => new Map(real.state.flows.map((f) => [f.id, f])), [real.state.flows])
  const allExpanded = visibleMonths.length > 0 && visibleMonths.every((m) => isOpen(m.month))
  const phone = useIsPhone()

  return (
    <Flex vertical gap={phone ? 16 : 20}>
      <Flex align={phone ? 'stretch' : 'end'} justify="space-between" vertical={phone} wrap gap={12}>
        <Flex vertical gap={2}>
          <Typography.Title level={1} className="display" style={{ margin: 0, fontSize: phone ? 24 : 30 }}>
            Your plan, month by month
          </Typography.Title>
          <Typography.Text type="secondary" style={{ fontSize: phone ? 13 : 14 }}>
            Every month reconciles: Opening + Money in − Money out + Interest = Closing. Change any item and every month after it recalculates.
          </Typography.Text>
        </Flex>
        <Flex gap={8} wrap>
          <Button size={phone ? 'middle' : 'middle'} icon={<UndoOutlined />} disabled={!canUndo} onClick={() => dispatch({ type: 'undo' })} style={phone ? { flex: 1 } : undefined}>
            Undo last change
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setFlowModal({ open: true })} style={phone ? { flex: 1 } : undefined}>
            Add a planned move
          </Button>
        </Flex>
      </Flex>

      {/* Plan Toolbar + Monthly Statement Cards (directly on canvas so cards never double-nest on phones) */}
      <Flex vertical gap={12}>
        <Flex vertical={phone} align={phone ? 'stretch' : 'center'} justify="space-between" gap={10}>
          <Flex vertical gap={2}>
            <Flex align="center" gap={8}>
              <Typography.Title level={2} className="display" style={{ margin: 0, fontSize: 18 }}>
                {PRODUCT_NAMES[d.plan]} plan
              </Typography.Title>
              <Info>
                Each month is its own statement: Opening + Money in − Money out + Interest = Closing. Your Budget holds only real cash in and out; How Your Money Moves shows splits, transfers, and automatic interest reinvestments without double-counting.
              </Info>
            </Flex>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {longDate(state.settings.start)} → {longDate(state.settings.end)} · {visibleMonths.length} {visibleMonths.length === 1 ? 'month' : 'months'}
            </Typography.Text>
          </Flex>
          <Flex gap={8} align="center" justify={phone ? 'space-between' : 'end'} wrap>
            <Segmented<Filter>
              size={phone ? 'small' : 'middle'}
              value={filter}
              onChange={setFilter}
              options={[
                { label: 'All months', value: 'all' },
                { label: 'To do', value: 'todo' },
                { label: 'With bills', value: 'bills' },
              ]}
            />
            {visibleMonths.length > 0 && (
              <Button size="small" onClick={() => setAllOpen(!allExpanded)}>
                {allExpanded ? 'Collapse all' : 'Expand all'}
              </Button>
            )}
          </Flex>
        </Flex>

        {visibleMonths.length === 0 ? (
          <Empty description="No months match this filter" />
        ) : (
          <Flex vertical gap={14}>
            {visibleMonths.map((m) => (
              <MonthCard
                key={m.month}
                statement={m}
                open={isOpen(m.month)}
                onToggle={() => toggleMonth(m.month)}
                onAdd={(defaultDate) => setFlowModal({ open: true, defaultDate })}
                onEdit={(flow) => setFlowModal({ open: true, flow })}
                onCancelFlow={(flow) => setCancelFlow(flow)}
                realMonth={realMonthsByKey.get(m.month)}
                realFlowsById={realFlowsById}
                trying={was.trying}
              />
            ))}
          </Flex>
        )}
      </Flex>

      <div className="grid-2">
        <RatesCard />
        <HolidaysCard />
      </div>

      <FlowModal
        open={flowModal.open}
        flow={flowModal.flow}
        defaultDate={flowModal.defaultDate}
        onClose={() => setFlowModal({ open: false })}
      />
      <CancelFlowModal flow={cancelFlow} onClose={() => setCancelFlow(undefined)} />
    </Flex>
  )
}

interface MonthCardProps {
  statement: MonthStatement
  open: boolean
  onToggle(): void
  onAdd(defaultDate: string): void
  onEdit(flow: Flow): void
  onCancelFlow(flow: Flow): void
  realMonth?: MonthStatement
  realFlowsById: Map<string, Flow>
  trying: boolean
}

function MonthCard({ statement: m, open, onToggle, onAdd, onEdit, onCancelFlow, realMonth, realFlowsById, trying }: MonthCardProps) {
  const phone = useIsPhone()
  return (
    <div
      data-month={m.month}
      style={{
        background: palette.card,
        border: `1px solid ${m.hasShortfall ? palette.out : open ? palette.lineStrong : palette.line}`,
        borderRadius: 14,
        overflow: 'hidden',
      }}
    >
      {/* Card Header */}
      <Flex vertical gap={10} style={{ padding: phone ? '14px' : '16px 18px' }}>
        <Flex justify="space-between" align="center" gap={8}>
          <Flex align="center" gap={6} style={{ minWidth: 0 }}>
            <Button
              type="text"
              size="small"
              aria-expanded={open}
              aria-label={`${open ? 'Collapse' : 'Expand'} ${m.label}`}
              icon={open ? <DownOutlined /> : <RightOutlined />}
              onClick={onToggle}
              style={{ paddingInline: 4, fontWeight: 700, fontSize: 16, color: palette.text }}
            >
              {m.label}
            </Button>
            {m.hasShortfall ? (
              <Tag color="error" icon={<WarningFilled />} style={{ marginInlineEnd: 0 }}>
                Shortfall
              </Tag>
            ) : m.todoCount > 0 ? (
              <Tag color="gold" style={{ marginInlineEnd: 0 }}>
                {m.todoCount} to do
              </Tag>
            ) : m.budget.length > 0 || m.moves.length > 0 ? (
              <Tag color="success" style={{ marginInlineEnd: 0 }}>
                Done
              </Tag>
            ) : null}
          </Flex>
          <Flex vertical={phone} align="end" gap={phone ? 0 : 8} style={{ flex: 'none' }}>
            {!phone && (
              <Typography.Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Closing balance
              </Typography.Text>
            )}
            <Was was={realMonth?.closing} now={m.closing}>
              <Typography.Text className="num" strong style={{ fontSize: phone ? 17 : 18, whiteSpace: 'nowrap' }}>
                {naira(m.closing)}
              </Typography.Text>
            </Was>
          </Flex>
        </Flex>

        {/* Exact Equation Bar: clean vertical statement rows on phone, single horizontal equation on desktop */}
        {phone ? (
          <Flex
            vertical
            gap={6}
            style={{
              background: palette.sidebar,
              border: `1px solid ${palette.line}`,
              borderRadius: 10,
              padding: '10px 12px',
            }}
          >
            <PhoneStatRow label="Opening balance" value={naira(m.opening)} />
            <PhoneStatRow label="+ Money in" value={m.totalIn > 0 ? `+${naira(m.totalIn)}` : '₦0'} color={m.totalIn > 0 ? palette.gain : undefined} />
            <PhoneStatRow label="− Money out" value={m.totalOut > 0 ? `−${naira(m.totalOut)}` : '₦0'} color={m.totalOut > 0 ? palette.out : undefined} />
            <PhoneStatRow
              label="+ Interest earned"
              value={m.totalInterest > 0 ? `+${naira(m.totalInterest)}` : '₦0'}
              color={palette.gold}
              extra={trying ? <WasInline was={realMonth?.totalInterest} now={m.totalInterest} /> : undefined}
            />
            <Flex
              justify="space-between"
              align="center"
              style={{ paddingTop: 7, marginTop: 2, borderTop: `1px solid ${palette.lineStrong}` }}
            >
              <Flex align="center" gap={8}>
                <Typography.Text strong style={{ fontSize: 13 }}>
                  Closing
                </Typography.Text>
                {m.hasShortfall ? (
                  <Tag color="error" style={{ marginInlineEnd: 0, fontSize: 11 }}>
                    Uncovered bill
                  </Tag>
                ) : m.exactMatch ? (
                  <Tag color="success" icon={<CheckCircleFilled />} style={{ marginInlineEnd: 0, fontSize: 11 }}>
                    Exact match
                  </Tag>
                ) : null}
              </Flex>
              <Typography.Text className="num" strong style={{ fontSize: 14 }}>
                {naira(m.closing)}
              </Typography.Text>
            </Flex>
          </Flex>
        ) : (
          <Flex
            align="center"
            wrap
            gap={10}
            style={{
              background: palette.sidebar,
              border: `1px solid ${palette.line}`,
              borderRadius: 10,
              padding: '9px 12px',
            }}
          >
            <EqItem label="Opening" value={naira(m.opening)} />
            <EqOp>+</EqOp>
            <EqItem label="Money in" value={naira(m.totalIn)} color={m.totalIn > 0 ? palette.gain : undefined} />
            <EqOp>−</EqOp>
            <EqItem label="Money out" value={naira(m.totalOut)} color={m.totalOut > 0 ? palette.out : undefined} />
            <EqOp>+</EqOp>
            <EqItem
              label="Interest"
              value={naira(m.totalInterest)}
              color={palette.gold}
              extra={trying ? <WasInline was={realMonth?.totalInterest} now={m.totalInterest} /> : undefined}
            />
            <EqOp>=</EqOp>
            <EqItem label="Closing" value={naira(m.closing)} strong />
            <div style={{ marginLeft: 'auto' }}>
              {m.hasShortfall ? (
                <Tag color="error" style={{ marginInlineEnd: 0 }}>
                  Uncovered bill
                </Tag>
              ) : m.exactMatch ? (
                <Tag color="success" icon={<CheckCircleFilled />} style={{ marginInlineEnd: 0 }}>
                  Exact match
                </Tag>
              ) : null}
            </div>
          </Flex>
        )}
      </Flex>

      {/* Expandable Body */}
      {open && (
        <Flex
          vertical
          gap={phone ? 0 : 14}
          style={{
            borderTop: `1px solid ${palette.line}`,
            padding: phone ? 0 : 16,
            background: phone ? palette.card : palette.ink,
          }}
        >
          <div className="grid-2" style={{ gap: phone ? 0 : 14 }}>
            {/* Panel 1: Your Budget */}
            <Flex
              vertical
              gap={4}
              style={
                phone
                  ? { padding: '14px', borderBottom: `1px solid ${palette.lineStrong}` }
                  : {
                      background: palette.card,
                      border: `1px solid ${palette.line}`,
                      borderRadius: 10,
                      padding: '12px 14px',
                    }
              }
            >
              <Flex justify="space-between" align="center" gap={8} style={{ paddingBottom: 8, borderBottom: `1px solid ${palette.line}` }}>
                <Flex vertical gap={0} style={{ minWidth: 0 }}>
                  <Typography.Text strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em', color: palette.soft }}>
                    1. Your Budget
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
                    Real cash in &amp; out · editable
                  </Typography.Text>
                </Flex>
                <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => onAdd(m.to)} style={{ flex: 'none' }}>
                  Add
                </Button>
              </Flex>

              {m.budget.length === 0 ? (
                <Typography.Text type="secondary" style={{ fontSize: 13, paddingBlock: 8 }}>
                  No planned deposits or bills this month.
                </Typography.Text>
              ) : (
                m.budget.map((b, i) => (
                  <BudgetRow
                    key={b.flow.id}
                    item={b}
                    last={i === m.budget.length - 1}
                    phone={phone}
                    onEdit={() => onEdit(b.flow)}
                    onCancel={() => onCancelFlow(b.flow)}
                    realFlow={trying ? realFlowsById.get(b.flow.id) : undefined}
                    trying={trying}
                  />
                ))
              )}
            </Flex>

            {/* Panel 2: How Your Money Moves */}
            <Flex
              vertical
              gap={4}
              style={
                phone
                  ? { padding: '14px', borderBottom: `1px solid ${palette.lineStrong}` }
                  : {
                      background: palette.card,
                      border: `1px solid ${palette.line}`,
                      borderRadius: 10,
                      padding: '12px 14px',
                    }
              }
            >
              <Flex vertical gap={0} style={{ paddingBottom: 8, borderBottom: `1px solid ${palette.line}` }}>
                <Typography.Text strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.05em', color: palette.soft }}>
                  2. How Your Money Moves
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 11.5 }}>
                  Transfers, splits &amp; automatic reinvestments
                </Typography.Text>
              </Flex>

              {m.moves.length === 0 ? (
                <Typography.Text type="secondary" style={{ fontSize: 13, paddingBlock: 8 }}>
                  No transfers this month — your savings keep earning daily interest.
                </Typography.Text>
              ) : (
                m.moves.map((mv, i) => <MoveRow key={mv.id} move={mv} last={i === m.moves.length - 1} phone={phone} />)
              )}
            </Flex>
          </div>

          {/* Footer: Interest Breakdown & End-of-Month Pots */}
          {phone ? (
            <Flex vertical gap={10} style={{ padding: '12px 14px', background: palette.sidebar }}>
              <Flex vertical gap={4}>
                <Typography.Text strong className="num" style={{ fontSize: 12, color: palette.gold }}>
                  Interest earned ({naira(m.totalInterest)})
                </Typography.Text>
                {m.interest.length === 0 ? (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    ₦0
                  </Typography.Text>
                ) : (
                  m.interest.map((i) => (
                    <Flex key={i.pot} justify="space-between" align="center" style={{ fontSize: 12.5 }}>
                      <Flex align="center" gap={6}>
                        <span style={{ width: 7, height: 7, borderRadius: 2, background: POT_DOT_COLOR[i.pot], display: 'inline-block' }} />
                        <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                          {i.label}
                        </Typography.Text>
                      </Flex>
                      <span className="num">{naira(i.amount)}</span>
                    </Flex>
                  ))
                )}
              </Flex>
              <Flex vertical gap={4} style={{ paddingTop: 8, borderTop: `1px solid ${palette.line}` }}>
                <Typography.Text strong className="num" style={{ fontSize: 12, color: palette.soft }}>
                  Month-end total ({naira(m.closing)})
                </Typography.Text>
                {m.endPots.map((p) => (
                  <Flex key={p.pot} justify="space-between" align="center" style={{ fontSize: 12.5 }}>
                    <Flex align="center" gap={6}>
                      <span style={{ width: 7, height: 7, borderRadius: 2, background: POT_DOT_COLOR[p.pot], display: 'inline-block' }} />
                      <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
                        {p.label}
                      </Typography.Text>
                    </Flex>
                    <span className="num">{naira(p.amount)}</span>
                  </Flex>
                ))}
              </Flex>
            </Flex>
          ) : (
            <Flex
              justify="space-between"
              align="center"
              wrap
              gap={10}
              style={{
                background: palette.sidebar,
                border: `1px solid ${palette.line}`,
                borderRadius: 10,
                padding: '10px 12px',
                fontSize: 12,
              }}
            >
              <Typography.Text type="secondary" className="num" style={{ fontSize: 12 }}>
                <strong style={{ color: palette.gold }}>Interest earned ({naira(m.totalInterest)}):</strong>{' '}
                {m.interest.length > 0 ? m.interest.map((i) => `${i.label} ${naira(i.amount)}`).join(' · ') : '₦0'}
              </Typography.Text>
              <Flex align="center" wrap gap={10}>
                <Typography.Text strong className="num" style={{ fontSize: 12, color: palette.soft }}>
                  Month-end total ({naira(m.closing)}):
                </Typography.Text>
                {m.endPots.map((p) => (
                  <Flex key={p.pot} align="center" gap={5} className="num" style={{ fontSize: 12 }}>
                    <span style={{ width: 7, height: 7, borderRadius: 2, background: POT_DOT_COLOR[p.pot], display: 'inline-block' }} />
                    <span>
                      {p.label} {naira(p.amount)}
                    </span>
                  </Flex>
                ))}
              </Flex>
            </Flex>
          )}
        </Flex>
      )}
    </div>
  )
}

function PhoneStatRow({ label, value, color, extra }: { label: string; value: string; color?: string; extra?: React.ReactNode }) {
  return (
    <Flex justify="space-between" align="baseline" gap={8}>
      <Typography.Text type="secondary" style={{ fontSize: 12.5 }}>
        {label}
      </Typography.Text>
      <Flex align="baseline" gap={6}>
        {extra}
        <Typography.Text className="num" strong={Boolean(color)} style={{ fontSize: 13.5, color, whiteSpace: 'nowrap' }}>
          {value}
        </Typography.Text>
      </Flex>
    </Flex>
  )
}

function EqItem({ label, value, color, strong, extra }: { label: string; value: string; color?: string; strong?: boolean; extra?: React.ReactNode }) {
  return (
    <Flex vertical gap={0} style={{ minWidth: 74 }}>
      <Typography.Text type="secondary" style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {label}
      </Typography.Text>
      <Flex align="baseline" gap={4}>
        <Typography.Text className="num" strong={strong || Boolean(color)} style={{ fontSize: 13.5, color }}>
          {value}
        </Typography.Text>
        {extra}
      </Flex>
    </Flex>
  )
}

function EqOp({ children }: { children: string }) {
  return (
    <Typography.Text type="secondary" strong style={{ fontSize: 14 }}>
      {children}
    </Typography.Text>
  )
}

function BudgetRow({ item, last, phone, onEdit, onCancel, realFlow, trying }: { item: BudgetItem; last: boolean; phone: boolean; onEdit(): void; onCancel(): void; realFlow?: Flow; trying: boolean }) {
  const { dispatch } = useStore()
  const f = item.flow
  const cancelled = f.status === 'cancelled'
  const isIn = item.amount >= 0
  const realAmount = realFlow ? (realFlow.kind === 'income' || realFlow.kind === 'return' ? realFlow.amount : -realFlow.amount) : undefined

  const statusTag = cancelled ? (
    <Tag style={{ marginInlineEnd: 0 }}>Cancelled</Tag>
  ) : f.status === 'done' ? (
    <Tag color="success" style={{ marginInlineEnd: 0 }}>
      Done
    </Tag>
  ) : (
    <Tag color="gold" style={{ marginInlineEnd: 0 }}>
      Planned
    </Tag>
  )

  const actionButtons = (
    <Flex align="center" gap={4}>
      <Button type="text" size="small" aria-label={`Change ${f.reason}`} icon={<EditOutlined />} onClick={onEdit} />
      {cancelled ? (
        <Button size="small" aria-label={`Restore ${f.reason}`} icon={<RollbackOutlined />} onClick={() => dispatch({ type: 'restoreFlow', id: f.id })}>
          Restore
        </Button>
      ) : (
        f.status === 'planned' && (
          <Button size="small" danger aria-label={`Cancel ${f.reason}`} icon={<StopOutlined />} onClick={onCancel}>
            Cancel
          </Button>
        )
      )}
    </Flex>
  )

  const amountEl = (
    <Was was={trying && !cancelled ? realAmount : undefined} now={item.amount} isNew={trying && !realFlow}>
      <span className="num" style={{ fontSize: 14, fontWeight: 700, color: isIn ? palette.gain : palette.out, whiteSpace: 'nowrap' }}>
        {nairaSigned(item.amount)}
      </span>
    </Was>
  )

  if (phone) {
    return (
      <Flex
        vertical
        gap={4}
        style={{
          paddingBlock: 10,
          borderBottom: last ? 'none' : `1px solid ${palette.line}`,
          opacity: cancelled ? 0.55 : f.status === 'done' ? 0.85 : 1,
        }}
      >
        <Flex justify="space-between" align="baseline" gap={8}>
          <Typography.Text type="secondary" className="num" style={{ fontSize: 12 }}>
            {shortDate(item.date)} {item.date.slice(0, 4)}
          </Typography.Text>
          {amountEl}
        </Flex>
        <Typography.Text strong delete={cancelled} style={{ fontSize: 14 }}>
          {f.reason}
        </Typography.Text>
        {item.note && (
          <Typography.Text type={item.note.startsWith('Shortfall') ? 'danger' : 'secondary'} style={{ fontSize: 12.5 }}>
            {item.note}
          </Typography.Text>
        )}
        <Flex justify="space-between" align="center" gap={8} style={{ marginTop: 2 }}>
          {statusTag}
          {actionButtons}
        </Flex>
      </Flex>
    )
  }

  return (
    <Flex
      justify="space-between"
      align="start"
      gap={10}
      style={{
        paddingBlock: 8,
        borderBottom: last ? 'none' : `1px solid ${palette.line}`,
        opacity: cancelled ? 0.55 : f.status === 'done' ? 0.85 : 1,
      }}
    >
      <Flex vertical gap={1} style={{ minWidth: 0, flex: 1 }}>
        <Typography.Text type="secondary" className="num" style={{ fontSize: 11.5 }}>
          {shortDate(item.date)} {item.date.slice(0, 4)}
        </Typography.Text>
        <Typography.Text strong delete={cancelled} style={{ fontSize: 13.5 }}>
          {f.reason}
        </Typography.Text>
        {item.note && (
          <Typography.Text type={item.note.startsWith('Shortfall') ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
            {item.note}
          </Typography.Text>
        )}
      </Flex>

      <Flex vertical align="end" gap={5} style={{ flex: 'none' }}>
        {amountEl}
        <Flex align="center" gap={4} wrap justify="end">
          {statusTag}
          {actionButtons}
        </Flex>
      </Flex>
    </Flex>
  )
}

function CancelFlowModal({ flow, onClose }: { flow?: Flow; onClose(): void }) {
  const { dispatch } = useStore()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ reason: string }>()
  useEffect(() => {
    if (flow) form.resetFields()
  }, [flow, form])
  return (
    <Modal
      open={Boolean(flow)}
      title={flow ? `Cancel ${flow.reason}?` : 'Cancel planned move'}
      okText="Cancel it"
      okButtonProps={{ danger: true }}
      cancelText="Keep"
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        style={{ marginTop: 12 }}
        onFinish={(v) => {
          if (!flow) return
          dispatch({ type: 'cancelFlow', id: flow.id, reason: v.reason.trim() })
          message.success(`Cancelled ${flow.reason}. Every month has been recalculated.`)
          onClose()
        }}
      >
        <Typography.Paragraph type="secondary" style={{ marginBottom: 12 }}>
          {flow ? `${naira(flow.amount)} on ${shortDate(flow.date)} stays in the list as cancelled so you can restore it anytime.` : ''}
        </Typography.Paragraph>
        <Form.Item
          name="reason"
          label="Why are you cancelling this?"
          rules={[
            { required: true, whitespace: true, message: 'Add a short reason so you remember why' },
            { max: 160, message: 'Keep it under 160 characters' },
          ]}
        >
          <Input.TextArea rows={3} maxLength={160} placeholder="e.g. Spent on holiday travel, deferred to next month…" autoFocus />
        </Form.Item>
      </Form>
    </Modal>
  )
}

function MoveRow({ move: mv, last, phone }: { move: MonthMove; last: boolean; phone: boolean }) {
  const statusTag =
    mv.status === 'done' ? (
      <Tag color="success" style={{ marginInlineEnd: 0 }}>
        Done
      </Tag>
    ) : mv.status === 'auto' ? (
      <Tag color="processing" style={{ marginInlineEnd: 0 }}>
        Automatic
      </Tag>
    ) : mv.status === 'short' ? (
      <Tag color="error" style={{ marginInlineEnd: 0 }}>
        Action needed
      </Tag>
    ) : (
      <Tag color="gold" style={{ marginInlineEnd: 0 }}>
        To do
      </Tag>
    )

  const body = (
    <>
      <Typography.Text strong={mv.status === 'todo' || mv.status === 'short'} style={{ fontSize: phone ? 14 : 13.5 }}>
        {mv.title}
      </Typography.Text>
      {mv.splits && mv.splits.length > 0 && (
        <Flex wrap gap={6}>
          {mv.splits.map((s, i) => (
            <Flex
              key={`${s.pot}-${i}`}
              align="center"
              gap={5}
              className="num"
              style={{
                fontSize: 12,
                padding: '3px 9px',
                borderRadius: 6,
                background: palette.raised,
                border: `1px solid ${palette.lineStrong}`,
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: 2, background: POT_DOT_COLOR[s.pot], display: 'inline-block', flex: 'none' }} />
              <span>
                {s.label}: <strong>{naira(s.amount)}</strong>
              </span>
            </Flex>
          ))}
        </Flex>
      )}
      {mv.internal && (
        <Typography.Text type="secondary" className="num" style={{ fontSize: 12 }}>
          {mv.internal}
        </Typography.Text>
      )}
      {mv.note && (
        <Typography.Text type="secondary" style={{ fontSize: phone ? 12.5 : 12 }}>
          {mv.note}
        </Typography.Text>
      )}
      {mv.warning && <Alert type="error" showIcon title={mv.warning} style={{ marginTop: 4 }} />}
    </>
  )

  if (phone) {
    return (
      <Flex
        vertical
        gap={5}
        style={{
          paddingBlock: 10,
          borderBottom: last ? 'none' : `1px solid ${palette.line}`,
          opacity: mv.status === 'done' ? 0.8 : 1,
        }}
      >
        <Flex justify="space-between" align="center" gap={8}>
          <Typography.Text type="secondary" className="num" style={{ fontSize: 12 }}>
            {shortDate(mv.date)} {mv.date.slice(0, 4)}
          </Typography.Text>
          {statusTag}
        </Flex>
        {body}
      </Flex>
    )
  }

  return (
    <Flex
      justify="space-between"
      align="start"
      gap={10}
      style={{
        paddingBlock: 8,
        borderBottom: last ? 'none' : `1px solid ${palette.line}`,
        opacity: mv.status === 'done' ? 0.8 : 1,
      }}
    >
      <Flex vertical gap={4} style={{ minWidth: 0, flex: 1 }}>
        <Typography.Text type="secondary" className="num" style={{ fontSize: 11.5 }}>
          {shortDate(mv.date)} {mv.date.slice(0, 4)}
        </Typography.Text>
        {body}
      </Flex>
      <Flex style={{ flex: 'none' }}>{statusTag}</Flex>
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
