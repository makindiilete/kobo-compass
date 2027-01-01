import { DeleteOutlined, EditOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons'
import { App, Button, Empty, Flex, Form, Input, Modal, Popconfirm, Select, Switch, Table, Tag, Timeline, Typography } from 'antd'
import { useEffect, useState } from 'react'
import { Section } from '../components/Section'
import { StackedList } from '../components/StackedList'
import { useIsPhone } from '../components/useIsPhone'
import { CheckBalanceModal } from '../components/CheckBalanceModal'
import { EditTransactionModal } from '../components/EditTransactionModal'
import { WhatHappenedModal } from '../components/WhatHappenedModal'
import { longDate, naira, nairaExact, percent, shortDate } from '../engine/format'
import type { PotView } from '../engine/pots'
import { potFor, type Start } from '../engine/record'
import type { Pot, PotTxn, Product } from '../engine/types'
import { newId } from '../store/reducer'
import { useStore } from '../store/useStore'
import { fonts, palette, potColor } from '../theme/tokens'

const PRODUCT_LABEL: Record<Product, string> = { mmf: 'GT Money Market Fund', fund724: 'GT Fund 724', piggyvest: 'PiggyVest SafeLock' }

export function PotsPage() {
  const { state, derived: d, dispatch, canUndo } = useStore()
  const [log, setLog] = useState<{ open: boolean; start?: Start }>({ open: false })
  const [editing, setEditing] = useState<PotTxn>()
  const [check, setCheck] = useState<{ open: boolean; potId?: string }>({ open: false })
  const [potModal, setPotModal] = useState<{ open: boolean; pot?: Pot }>({ open: false })
  const [showClosed, setShowClosed] = useState(false)
  const visible = d.pots.filter((p) => showClosed || !p.pot.closed)
  const phone = useIsPhone()
  const txns = [...state.txns].sort((a, b) => (a.date < b.date ? 1 : -1))
  const potName = (id: string) => state.pots.find((p) => p.id === id)?.name
  const flowName = (id?: string) => state.flows.find((f) => f.id === id)?.reason
  const what = (t: PotTxn) => {
    const bill = flowName(t.forBill)
    return [flowName(t.settles), bill && `waiting for ${bill}`].filter(Boolean).join(' · ') || (t.moveId ? t.note : undefined)
  }
  const actions = (t: PotTxn) => (
    <Flex gap={4}>
      {t.balance === undefined && <Button type="text" size="small" aria-label="Edit" icon={<EditOutlined />} onClick={() => setEditing(t)} />}
      <Popconfirm title="Delete this transaction?" description={t.moveId ? 'Both sides of the move go. Every figure recalculates. You can undo it.' : 'Every figure recalculates. You can undo it.'} okText="Delete" onConfirm={() => dispatch({ type: 'deleteTxn', id: t.id })}>
        <Button type="text" size="small" danger aria-label="Delete" icon={<DeleteOutlined />} />
      </Popconfirm>
    </Flex>
  )

  return (
    <Flex vertical gap={20}>
      <Flex align="end" justify="space-between" wrap gap={12}>
        <Flex vertical gap={2}>
          <Typography.Title level={1} className="display" style={{ margin: 0, fontSize: 30 }}>
            Your pots
          </Typography.Title>
          <Typography.Text type="secondary">What's really where. Say what happened when money moves, and check any pot against what the GT app shows.</Typography.Text>
        </Flex>
        <Flex gap={10} wrap>
          <Button icon={<PlusOutlined />} onClick={() => setPotModal({ open: true })}>
            Open a pot
          </Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setLog({ open: true })}>
            Log what happened
          </Button>
        </Flex>
      </Flex>

      <Flex align="center" gap={8}>
        <Switch size="small" checked={showClosed} onChange={setShowClosed} aria-label="Show closed pots" />
        <Typography.Text type="secondary">Show closed pots</Typography.Text>
      </Flex>

      <div className="grid-3">
        {visible.map((p) => (
          <PotCard
            key={p.pot.id}
            view={p}
            today={d.today}
            onMove={() => setLog({ open: true, start: { type: 'moved', from: p.pot.id, to: potFor(state, state.settings.plan)?.id ?? '', amount: p.matured?.amount ?? 0 } })}
            onCheck={() => setCheck({ open: true, potId: p.pot.id })}
            onEditPot={() => setPotModal({ open: true, pot: p.pot })}
          />
        ))}
      </div>

      <Section title="Transactions" info="Every real movement you logged. Edit or delete one and every figure recalculates; a transaction that settled a planned move puts it back to planned when deleted.">
        {phone ? (
          <StackedList<PotTxn>
            items={txns}
            rowKey={(t) => t.id}
            pageSize={8}
            empty={<Empty description="Nothing logged yet" />}
            render={(t) => (
                <Flex vertical gap={4}>
                  <Flex justify="space-between" align="baseline" gap={12}>
                    <Typography.Text type="secondary" className="num" style={{ fontSize: 13 }}>
                      {longDate(t.date)}
                      {t.time ? ` · ${t.time}` : ''}
                    </Typography.Text>
                    <span className="num" style={{ whiteSpace: 'nowrap' }}>{t.type === 'statement' ? nairaExact(t.amount) : naira(t.amount)}</span>
                  </Flex>
                  <Typography.Text>{potName(t.potId)}</Typography.Text>
                  <Flex justify="space-between" align="center" gap={8}>
                    <Flex align="center" gap={6} wrap style={{ minWidth: 0 }}>
                      <TypeTag txn={t} />
                      {what(t) && <Typography.Text type="secondary" style={{ fontSize: 12 }}>{what(t)}</Typography.Text>}
                    </Flex>
                    {actions(t)}
                  </Flex>
                </Flex>
            )}
          />
        ) : (
        <Table<PotTxn>
          size="middle"
          rowKey="id"
          dataSource={txns}
          pagination={{ pageSize: 8, hideOnSinglePage: true }}
          scroll={{ x: 720 }}
          locale={{ emptyText: <Empty description="Nothing logged yet" /> }}
          columns={[
            { title: 'Date', dataIndex: 'date', render: (v: string, t) => <span className="num">{longDate(v)}{t.time ? ` · ${t.time}` : ''}</span> },
            { title: 'Pot', dataIndex: 'potId', render: (v: string) => potName(v) },
            {
              title: 'Type',
              dataIndex: 'type',
              render: (_, t) => <TypeTag txn={t} />,
            },
            { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v: number, t) => <span className="num">{t.type === 'statement' ? nairaExact(v) : naira(v)}</span> },
            { title: 'What for', key: 'for', render: (_, t) => what(t) ?? <Typography.Text type="secondary">—</Typography.Text> },
            {
              title: '',
              key: 'actions',
              width: 96,
              render: (_, t) => actions(t),
            },
          ]}
        />
        )}
      </Section>

      <Section
        title="Change history"
        info="Every change you made, newest first. Undo goes back one change at a time (this session)."
        extra={
          <Button icon={<UndoOutlined />} disabled={!canUndo} onClick={() => dispatch({ type: 'undo' })}>
            Undo last change
          </Button>
        }
      >
        {state.changes.length === 0 ? (
          <Empty description="No changes yet" />
        ) : (
          <Timeline
            items={state.changes.slice(0, 12).map((c) => ({
              key: c.id,
              content: (
                <Flex vertical>
                  <Typography.Text>{c.summary}</Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {new Date(c.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </Typography.Text>
                </Flex>
              ),
            }))}
          />
        )}
      </Section>

      <WhatHappenedModal open={log.open} start={log.start} onClose={() => setLog({ open: false })} />
      <CheckBalanceModal open={check.open} potId={check.potId} onClose={() => setCheck({ open: false })} onLog={() => (setCheck({ open: false }), setLog({ open: true }))} />
      <EditTransactionModal txn={editing} onClose={() => setEditing(undefined)} />
      <PotModal open={potModal.open} pot={potModal.pot} onClose={() => setPotModal({ open: false })} />
    </Flex>
  )
}

function PotCard({ view, today, onMove, onCheck, onEditPot }: { view: PotView; today: string; onMove(): void; onCheck(): void; onEditPot(): void }) {
  const { pot } = view
  const stmt = view.statements[view.statements.length - 1]
  const locked = pot.product === 'piggyvest' && view.holdings.some((h) => h.until && h.until > today)
  return (
    <Section
      title={
        <Flex align="center" gap={8}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: pot.closed ? palette.lineStrong : potColor[pot.product] }} />
          {pot.name}
        </Flex>
      }
      info={`${PRODUCT_LABEL[pot.product]}. ${pot.inPlan ? 'Counts toward plan vs reality.' : 'Kept outside the plan.'}`}
      extra={pot.closed ? <Tag>Closed</Tag> : <Tag color={view.matured ? 'warning' : locked ? 'processing' : 'success'}>{view.matured ? 'Matured' : locked ? 'Locked' : 'Open'}</Tag>}
    >
      <span className="display num" style={{ fontSize: 34, fontWeight: 700, fontFamily: fonts.display }}>
        {naira(view.value - view.onTheWay)}
      </span>
      {view.coming.map((c) => (
        <Typography.Text key={c.txnId} type="secondary">
          Plus {naira(c.amount)} on its way, earning from {shortDate(c.landsOn)}
        </Typography.Text>
      ))}
      <Flex vertical gap={8}>
        {pot.product === 'mmf' && (
          <>
            <Line label="Units at ₦1.00" value={naira(view.units - view.onTheWay)} />
            <Line label={stmt ? `Accrued interest · statement to ${shortDate(stmt.postedTo)}, then estimated` : 'Accrued interest (estimated)'} value={nairaExact(view.interest)} />
            <Line label="Rate today" value={percent(view.rate)} />
          </>
        )}
        {pot.product === 'fund724' && (
          <>
            <Line label="Put in" value={naira(view.principal)} />
            <Line label="Interest · simple, no tax" value={nairaExact(view.interest)} />
            <Line label="Rate" value={percent(view.rate)} />
          </>
        )}
        {pot.product === 'piggyvest' &&
          view.holdings.map((h) => (
            <Flex key={h.txnId} vertical gap={4}>
              <Line label={`Locked ${shortDate(h.date)}`} value={naira(h.amount)} />
              {h.until && h.payout !== undefined && <Line label={`${h.until <= today ? 'Matured' : 'Pays to Flexi'} · ${shortDate(h.until)}`} value={naira(h.payout)} />}
            </Flex>
          ))}
      </Flex>

      {pot.product === 'mmf' && view.holdings.length > 0 && (
        <Flex vertical gap={6}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Subscriptions (30-day minimum each)
          </Typography.Text>
          {view.holdings.map((h) => (
            <Flex key={h.txnId} justify="space-between" style={{ fontSize: 13 }}>
              <span className="num">
                {shortDate(h.date)} · {naira(h.amount)}
              </span>
              <Typography.Text type={h.until && h.until > today ? 'warning' : 'success'} style={{ fontSize: 13 }}>
                {h.until && h.until > today ? `unlocks ${shortDate(h.until)}` : 'free to withdraw'}
              </Typography.Text>
            </Flex>
          ))}
        </Flex>
      )}

      {stmt && (
        <Flex vertical gap={2} style={{ padding: 12, borderRadius: 10, background: palette.sidebar, border: `1px solid ${palette.line}` }}>
          <Typography.Text style={{ fontSize: 13 }}>
            Statement to {shortDate(stmt.postedTo)}: {nairaExact(stmt.actual)} vs {nairaExact(stmt.expected)} expected
          </Typography.Text>
          {stmt.newRate !== undefined && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              That's {percent(Number(stmt.newRate.toFixed(2)))} a year over {stmt.days} days. Add it to the rate history on the Plan page so every figure follows it.
            </Typography.Text>
          )}
        </Flex>
      )}

      {!pot.closed && (
        <Flex gap={8} wrap style={{ marginTop: 'auto' }}>
          {view.matured && (
            <Button size="small" type="primary" onClick={onMove}>
              I moved it
            </Button>
          )}
          {pot.product !== 'piggyvest' && (
            <Button size="small" onClick={onCheck}>
              Does GT show the same?
            </Button>
          )}
          <Button size="small" type="text" icon={<EditOutlined />} onClick={onEditPot} aria-label="Edit pot" />
        </Flex>
      )}
    </Section>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <Flex justify="space-between" gap={12}>
      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
        {label}
      </Typography.Text>
      <Typography.Text className="num" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
        {value}
      </Typography.Text>
    </Flex>
  )
}

function TypeTag({ txn: t }: { txn: PotTxn }) {
  if (t.type === 'statement') return <Tag color="processing">{t.balance === undefined ? 'Statement' : 'Balance check'}</Tag>
  const into = t.type === 'deposit'
  if (t.moveId) return <Tag>{into ? 'Moved in' : 'Moved out'}</Tag>
  return <Tag color={into ? 'success' : 'error'}>{into ? 'Money in' : 'Money out'}</Tag>
}

function PotModal({ open, pot, onClose }: { open: boolean; pot?: Pot; onClose(): void }) {
  const { dispatch } = useStore()
  const { message } = App.useApp()
  const [form] = Form.useForm<Pot>()
  useEffect(() => {
    if (!open) return
    form.resetFields()
    form.setFieldsValue(pot ?? { name: '', product: 'fund724', inPlan: true, closed: false })
  }, [open, pot, form])
  return (
    <Modal open={open} title={pot ? 'Edit pot' : 'Open a pot'} okText="Save" onCancel={onClose} onOk={() => form.submit()} destroyOnHidden>
      <Form
        form={form}
        layout="vertical"
        style={{ marginTop: 16 }}
        onFinish={(v) => {
          dispatch({ type: 'savePot', pot: { ...v, id: pot?.id ?? newId('p'), name: v.name.trim() } })
          message.success('Saved.')
          onClose()
        }}
      >
        <Form.Item name="name" label="Name" rules={[{ required: true, whitespace: true, message: 'Give the pot a name' }]}>
          <Input placeholder="e.g. Fund 724 · Savings" maxLength={50} />
        </Form.Item>
        <Form.Item name="product" label="Product" rules={[{ required: true }]}>
          <Select disabled={Boolean(pot)} options={(Object.keys(PRODUCT_LABEL) as Product[]).map((p) => ({ value: p, label: PRODUCT_LABEL[p] }))} />
        </Form.Item>
        <Form.Item name="inPlan" label="Counts toward your plan" valuePropName="checked" tooltip="Turn off for money kept for something else, like construction">
          <Switch />
        </Form.Item>
        <Form.Item name="closed" label="Closed" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  )
}
