import { CheckCircleFilled, ClockCircleOutlined, CloseCircleFilled, PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Empty, Flex, Progress, Tag, Typography } from 'antd'
import { useEffect, useMemo, useState } from 'react'
import { FlowModal } from '../components/FlowModal'
import { Section } from '../components/Section'
import { CheckBalanceModal } from '../components/CheckBalanceModal'
import { WhatHappenedModal } from '../components/WhatHappenedModal'
import { useWas } from '../components/useWas'
import { Was, WasInline } from '../components/Was'
import { Diff, WhatIfCompare } from '../components/WhatIfCompare'
import { daysBetween } from '../engine/calendar'
import { idleCost, PRODUCT_NAMES, PRODUCTS, type BillView } from '../engine/derive'
import { describeMove } from '../engine/describe'
import { longDate, naira, nairaSigned, percent, relativeDays, shortDate } from '../engine/format'
import type { PotView } from '../engine/pots'
import { rateOn } from '../engine/rates'
import { startFrom, type Start } from '../engine/record'
import type { Flow } from '../engine/types'
import { useStore } from '../store/useStore'
import { palette, potColor } from '../theme/tokens'

const TONE = {
  green: { color: palette.gain, bg: palette.gainSoft, icon: <CheckCircleFilled /> },
  lime: { color: palette.lime, bg: palette.limeSoft, icon: <ClockCircleOutlined /> },
  red: { color: palette.out, bg: palette.outSoft, icon: <CloseCircleFilled /> },
}

/** The total keeps ticking during the day, at the day's rate. */
function useLiveTotal(value: number, perDay: number): number {
  const [base, setBase] = useState(() => ({ value, at: Date.now() }))
  const [now, setNow] = useState(() => Date.now())
  // A new figure from the engine restarts the ticker from that moment.
  if (base.value !== value) setBase({ value, at: now })
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return value + (perDay * Math.max(0, now - base.at)) / 86_400_000
}

function greeting(): string {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** One line on where a pot's money stands. Money on its way has its own line, so it is left out here. */
function potLine(p: PotView, today: string): string {
  if (p.pot.closed) return 'Closed'
  if (p.pot.product === 'mmf') return `${naira(p.units - p.onTheWay)} units + ${naira(p.interest)} interest`
  if (p.value === 0) return 'Empty'
  if (p.matured) return `Matured ${shortDate(p.matured.since)} · ${naira(p.matured.amount)} to move`
  const lock = p.holdings.map((h) => h.until).filter((u) => u && u > today).sort()[0]
  return lock ? `Locked till ${shortDate(lock)}` : `${naira(p.principal)} + ${naira(p.interest)} interest`
}

export function TodayPage() {
  const { state, derived: d, dispatch, isSample, real, whatIf } = useStore()
  const trying = Boolean(whatIf.steps?.length)
  const was = useWas()
  const [logOpen, setLogOpen] = useState(false)
  const [start, setStart] = useState<Start>()
  const [checking, setChecking] = useState(false)
  const [editFlow, setEditFlow] = useState<Flow>()
  const [allBills, setAllBills] = useState(false)
  const live = useLiveTotal(d.total.landed, d.total.perDay)
  const open = d.pots.filter((p) => !p.pot.closed && p.value > 0)
  const move = d.nextMove
  const moveText = useMemo(() => (move ? describeMove(move, state, d.sim.bills) : undefined), [move, state, d.sim.bills])
  const moveFlow = state.flows.find((f) => f.id === move?.flowId)
  const pvr = d.planVsReality
  const best = Math.max(...PRODUCTS.map((p) => d.year.interest[p]))

  const log = (from?: Start) => {
    setStart(from)
    setLogOpen(true)
  }

  return (
    <Flex vertical gap={20}>
      <Flex align="end" justify="space-between" wrap gap={12}>
        <Flex vertical gap={2}>
          <Typography.Text type="secondary">{longDate(d.today)} · Lagos</Typography.Text>
          <Typography.Title level={1} className="display" style={{ margin: 0, fontSize: 30 }}>
            {greeting()}
          </Typography.Title>
        </Flex>
        <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => log()}>
          Log what happened
        </Button>
      </Flex>

      {trying && (
        <Section title="What changes" info="Your saved plan against the what-if trial. Every figure on every menu shows the trial until you apply or discard it.">
          <WhatIfCompare />
        </Section>
      )}

      <CutoffBanner />

      <div className="grid-2">
        <Section title="All your money · live" info="What your pots show right now, including the interest earned so far today. Money you sent that has not landed is listed below it: it is yours, but it earns nothing until it lands." extra={isSample ? <Tag color="warning">Sample figures · not yours</Tag> : <Typography.Text type="secondary" style={{ fontSize: 12 }}>includes today's interest so far</Typography.Text>}>
          <Flex align="baseline" gap={14} wrap>
            <span className="display num" style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.1 }}>
              {naira(live)}
            </span>
            <Tag color="success" style={{ fontSize: 13, padding: '2px 10px' }}>
              {nairaSigned(d.total.perDay)} a day
            </Tag>
          </Flex>
          {d.total.onTheWay > 0 && (
            <Flex vertical gap={8} style={{ padding: 12, borderRadius: 12, background: palette.sidebar, border: `1px solid ${palette.line}` }} data-testid="on-its-way">
              {d.pots.flatMap((p) =>
                p.coming.map((c) => (
                  <Flex key={c.txnId} align="center" justify="space-between" gap={10} wrap>
                    <Typography.Text>
                      <strong className="num">{naira(c.amount)}</strong> on its way · earns from {shortDate(c.landsOn)}
                    </Typography.Text>
                    <Button size="small" onClick={() => dispatch({ type: 'landed', id: c.txnId })}>
                      It's showing now
                    </Button>
                  </Flex>
                )),
              )}
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                Your total once it all lands: <span className="num">{naira(live + d.total.onTheWay)}</span>
              </Typography.Text>
            </Flex>
          )}
          <Flex style={{ height: 8, borderRadius: 4, overflow: 'hidden', background: palette.sidebar }} aria-hidden>
            {open.map((p) => (
              <span key={p.pot.id} style={{ width: `${((p.value - p.onTheWay) / Math.max(1, d.total.landed)) * 100}%`, background: potColor[p.pot.product] }} />
            ))}
          </Flex>
          <Flex vertical gap={10}>
            {d.pots.map((p) => (
              <Flex key={p.pot.id} align="center" gap={10}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: p.pot.closed ? palette.lineStrong : potColor[p.pot.product], flex: 'none' }} />
                <Flex vertical style={{ flex: 1, minWidth: 0 }}>
                  <Typography.Text>{p.pot.name}</Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {potLine(p, d.today)}
                  </Typography.Text>
                </Flex>
                <Typography.Text className="num" strong={!p.pot.closed} type={p.pot.closed ? 'secondary' : undefined}>
                  {p.pot.closed ? '—' : naira(p.value - p.onTheWay)}
                </Typography.Text>
              </Flex>
            ))}
          </Flex>
          <Button type="link" style={{ alignSelf: 'start', padding: 0, height: 'auto' }} onClick={() => setChecking(true)}>
            Does GT show the same?
          </Button>
        </Section>

        <Section title="Your next move" info="The next thing you need to do, worked out from your plan. Change the plan and this changes with it.">
          {move && moveText ? (
            <>
              <Flex align="baseline" gap={10}>
                <span className="display num" style={{ fontSize: 46, fontWeight: 700, color: palette.gold, lineHeight: 1 }}>
                  {Math.max(0, daysBetween(d.today, move.date))}
                </span>
                <Typography.Text type="secondary">
                  {daysBetween(d.today, move.date) === 1 ? 'day' : 'days'} · {longDate(move.date)}
                  {move.action && move.kind !== 'lock' ? ', before 2:00pm' : ''}
                </Typography.Text>
              </Flex>
              <span style={{ marginBottom: -8, marginInlineStart: -6 }}>
                <WasInline was={was.row(move)?.amount} now={move.amount} after=" in your saved plan" />
              </span>
              <Typography.Title level={3} className="display" style={{ margin: 0, fontSize: 22 }}>
                {moveText.title}
              </Typography.Title>
              {moveText.detail && <Typography.Paragraph type="secondary" style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>{moveText.detail}</Typography.Paragraph>}
              {move.moved && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  Moved from {shortDate(move.moved.from)} · {move.moved.why}
                </Typography.Text>
              )}
              <Flex gap={10} wrap style={{ marginTop: 'auto' }}>
                <Button type="primary" onClick={() => log(startFrom(state, d, move))}>
                  Mark as done
                </Button>
                {moveFlow && <Button onClick={() => setEditFlow(moveFlow)}>I changed my mind</Button>}
              </Flex>
            </>
          ) : (
            <Empty description="Nothing to do. Add a planned move on the Plan page." />
          )}
        </Section>
      </div>

      <div className="grid-2">
        <Section title="Upcoming bills" info="Every planned bill, soonest first, and how it gets paid. Green: paid from money already there. Lime: you need to request it. Red: the fund can't release enough in time." extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>{d.bills.length} planned</Typography.Text>}>
          {d.bills.length === 0 ? <Empty description="No bills planned" /> : d.bills.slice(0, allBills ? undefined : 3).map((b) => <BillRow key={b.flowId} bill={b} today={d.today} wasNote={was.real?.bills.find((x) => x.flowId === b.flowId)?.note} />)}
          {d.bills.length > 3 && (
            <Button type="link" style={{ alignSelf: 'start', padding: 0 }} onClick={() => setAllBills(!allBills)}>
              {allBills ? 'Show fewer' : `Show all ${d.bills.length} bills`}
            </Button>
          )}
        </Section>

        <Section title="Coming up" info="The next steps of your plan, in date order. Each one comes from the plan, so it changes when you change something.">
          {d.comingUp.length === 0 ? (
            <Empty description="Nothing coming up" />
          ) : (
            d.comingUp.slice(0, 6).map((r) => (
              <Flex key={r.id} gap={14} style={{ paddingBottom: 10, borderBottom: `1px solid ${palette.line}` }}>
                <Typography.Text className="num" type="secondary" style={{ width: 92, flex: 'none' }}>
                  {shortDate(r.date)}
                </Typography.Text>
                <Flex vertical style={{ minWidth: 0 }}>
                  <Typography.Text>
                    {r.label}{' '}
                    {was.trying && was.isNew(r) && <Tag color="gold" style={{ fontSize: 10, lineHeight: '16px' }}>new</Tag>}
                    <WasInline was={was.row(r)?.amount} now={r.amount} />
                    <strong className="num">{naira(Math.abs(r.amount))}</strong>
                  </Typography.Text>
                  {(r.note || r.moved) && (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {r.moved ? `Moved from ${shortDate(r.moved.from)} · ${r.moved.why}` : r.note}
                    </Typography.Text>
                  )}
                </Flex>
              </Flex>
            ))
          )}
        </Section>
      </div>

      <div className="grid-2">
        <Section
          title="Plan vs reality"
          info="Only the money you put in and took out, against your current plan, changes included. Interest is never counted: rate moves are out of your control."
          extra={
            <Tag color={pvr.status === 'to put in' ? 'warning' : 'success'} icon={pvr.status === 'to put in' ? <ClockCircleOutlined /> : <CheckCircleFilled />}>
              {pvr.status === 'on track' ? 'On track' : pvr.status === 'ahead' ? 'Ahead' : `${naira(-pvr.gap)} to put in`}
            </Tag>
          }
        >
          <Typography.Text style={{ fontSize: 15 }}>
            {pvr.gap >= 0 ? `Every naira you planned is in${pvr.gap > 0 ? `, plus ${naira(pvr.gap)}` : ''}.` : `${naira(-pvr.gap)} of planned money isn't logged yet.`}
          </Typography.Text>
          <Row label="Planned to put in by today" value={naira(pvr.planned)} />
          <Row label="You put in" value={naira(pvr.actual)} strong />
          {pvr.takenOut > 0 && <Row label="Taken out as planned" value={naira(pvr.takenOut)} />}
          {pvr.pending.length > 0 && (
            <Typography.Text type="warning" style={{ fontSize: 13 }}>
              Not logged yet: {pvr.pending.map((f) => `${f.reason} (${shortDate(f.date)})`).join(', ')}
            </Typography.Text>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            Interest follows the rate in your rate history (MMF {percent(rateOn(state.rates, 'mmf', d.today))} today). Rate moves are never counted against you.
          </Typography.Text>
        </Section>

        <Section title={`Interest by ${longDate(d.year.horizon)}`} info="What each plan earns by this date, with the same money in and out. The horizon date is set on the Plan page.">
          <Was was={was.real?.year.interest[d.plan]} now={d.year.interest[d.plan]} align="start">
            <span className="display num" style={{ fontSize: 38, fontWeight: 700 }}>
              {naira(d.year.interest[d.plan])}
            </span>
          </Was>
          <Typography.Text type="secondary">{PRODUCT_NAMES[d.plan]} · your plan</Typography.Text>
          {trying && (
            <Typography.Text>
              <Diff value={d.year.interest[d.plan] - real.derived.year.interest[d.plan]} /> vs your saved plan
            </Typography.Text>
          )}
          <Flex vertical gap={10}>
            {PRODUCTS.map((p) => (
              <Flex key={p} vertical gap={2}>
                <Flex justify="space-between">
                  <Typography.Text>{PRODUCT_NAMES[p]}</Typography.Text>
                  <Was was={was.real?.year.interest[p]} now={d.year.interest[p]}>
                    <Typography.Text className="num">{naira(d.year.interest[p])}</Typography.Text>
                  </Was>
                </Flex>
                <Progress percent={(d.year.interest[p] / Math.max(1, best)) * 100} showInfo={false} strokeColor={potColor[p]} railColor={palette.sidebar} size="small" />
              </Flex>
            ))}
          </Flex>
        </Section>
      </div>

      <WhatHappenedModal open={logOpen} onClose={() => setLogOpen(false)} start={start} />
      <CheckBalanceModal open={checking} onClose={() => setChecking(false)} onLog={() => (setChecking(false), log())} />
      <FlowModal open={Boolean(editFlow)} flow={editFlow} onClose={() => setEditFlow(undefined)} />
    </Flex>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Flex justify="space-between" style={{ paddingBottom: 8, borderBottom: `1px solid ${palette.line}` }}>
      <Typography.Text type="secondary">{label}</Typography.Text>
      <Typography.Text className="num" strong={strong}>
        {value}
      </Typography.Text>
    </Flex>
  )
}

function BillRow({ bill, today, wasNote }: { bill: BillView; today: string; wasNote?: string }) {
  const tone = TONE[bill.tone]
  return (
    <Flex vertical gap={4} style={{ padding: 12, borderRadius: 12, background: palette.sidebar, border: `1px solid ${palette.line}` }}>
      <Flex justify="space-between" gap={12}>
        <Typography.Text strong>{bill.reason}</Typography.Text>
        <Typography.Text className="num" strong style={{ color: palette.out }}>
          −{naira(bill.amount)}
        </Typography.Text>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {longDate(bill.due)} · {relativeDays(bill.due, today)}
        {bill.haveBy !== bill.due ? ` · have it by ${shortDate(bill.haveBy)}` : ''}
      </Typography.Text>
      {wasNote && wasNote !== bill.note && (
        <Typography.Text style={{ fontSize: 12, color: palette.muted, textDecoration: 'line-through' }}>{wasNote}</Typography.Text>
      )}
      <Flex align="center" gap={6} style={{ color: tone.color, fontSize: 13 }}>
        {tone.icon}
        <span>{bill.note}</span>
      </Flex>
    </Flex>
  )
}

function CutoffBanner() {
  const { state, derived: d } = useStore()
  const c = d.cutoff
  if (c.earnsToday) {
    return <Alert type="success" showIcon title={`Money sent before ${c.cutoff === '14:00' ? '2:00pm' : c.cutoff} today earns from today.`} />
  }
  const lost = idleCost(state, c.idleDays, 1_000_000_00, d.today)
  const why = c.why ? `${c.why}: money` : 'After 2:00pm: money'
  return (
    <Alert
      type={c.idleDays > 1 && lost > 0 ? 'warning' : 'info'}
      showIcon
      title={`${why} sent now starts earning ${longDate(c.earnsFrom)}.`}
      description={
        c.idleDays > 1 && lost > 0
          ? `It would sit ${c.idleDays} days without earning: about ${naira(lost)} per ₦1,000,000 at the MMF rate.`
          : `Nothing is lost by waiting till ${shortDate(c.earnsFrom)} before 2:00pm.`
      }
    />
  )
}
