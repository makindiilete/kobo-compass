import { DatePicker, Flex, Segmented, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'
import { InterestChart } from '../components/InterestChart'
import { Section } from '../components/Section'
import { StackedList } from '../components/StackedList'
import { useIsPhone } from '../components/useIsPhone'
import { useWas } from '../components/useWas'
import { Was, WasInline } from '../components/Was'
import { PRODUCT_NAMES, PRODUCTS, type CompareRow } from '../engine/derive'
import { longDate, naira, nairaSigned, percent } from '../engine/format'
import { rateOn } from '../engine/rates'
import { useStore } from '../store/useStore'
import { fonts, palette, potColor } from '../theme/tokens'

export function ComparePage() {
  const { state, derived: d } = useStore()
  const s = state.settings
  const [rawDate, setDate] = useState(s.horizon)
  const date = rawDate < s.start || rawDate > s.end ? s.horizon : rawDate
  const row = d.compareOn(date)
  const best = Math.max(...PRODUCTS.map((p) => row.interest[p]))
  const phone = useIsPhone()
  const was = useWas()
  const realRow = was.real?.compareOn(date)
  const realAt = (on: string) => was.real?.compare.find((x) => x.date === on)
  // When the plan ends on the "one year" date, one button covers both.
  const quick = s.end === s.horizon ? [{ label: 'One year · end of plan', value: s.horizon }] : [
    { label: 'One year', value: s.horizon },
    { label: 'End of plan', value: s.end },
  ]
  const order = [d.plan, ...PRODUCTS.filter((p) => p !== d.plan)]

  return (
    <Flex vertical gap={20}>
      <Flex vertical gap={2}>
        <Typography.Title level={1} className="display" style={{ margin: 0, fontSize: 30 }}>
          Where you'd be on each plan
        </Typography.Title>
        <Typography.Text type="secondary">The same money in and out on every plan. Only the rate and how interest compounds differ.</Typography.Text>
      </Flex>

      <Flex gap={12} wrap align="center">
        <Segmented value={quick.some((q) => q.value === date) ? date : 'custom'} onChange={(v) => v !== 'custom' && setDate(v)} options={[...quick, { label: 'Pick a date', value: 'custom' }]} />
        <DatePicker
          allowClear={false}
          value={dayjs(date)}
          format="ddd D MMM YYYY"
          onChange={(v) => v && setDate(v.format('YYYY-MM-DD'))}
          disabledDate={(v) => v.isBefore(dayjs(s.start)) || v.isAfter(dayjs(s.end))}
          aria-label="Measure by date"
        />
      </Flex>

      <div className="grid-3">
        {PRODUCTS.map((p) => (
          <Section
            key={p}
            title={
              <Flex align="center" gap={8}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: potColor[p] }} />
                {PRODUCT_NAMES[p]}
              </Flex>
            }
            info={
              p === 'mmf'
                ? 'Daily interest, paid as units each quarter-end; each subscription held 30 days; bills requested 2 working days early.'
                : p === 'fund724'
                  ? '15% simple interest, withdrawn and reinvested at each plan date; pays out in minutes.'
                  : 'Each month a new 30-day SafeLock: 16% less 10% tax on the interest; re-locked by hand.'
            }
            extra={
              <Flex gap={4}>
                {p === d.plan && <Tag color="gold">Your plan</Tag>}
                {row.interest[p] === best && <Tag color="success">Best</Tag>}
              </Flex>
            }
          >
            <Was was={realRow?.interest[p]} now={row.interest[p]} align="start">
              <span className="num" style={{ fontFamily: fonts.display, fontSize: 32, fontWeight: 700 }}>
                {naira(row.interest[p])}
              </span>
            </Was>
            <Typography.Text type="secondary">interest by {longDate(date)}</Typography.Text>
            {p !== d.plan && (
              <Typography.Text style={{ color: row.interest[p] >= row.interest[d.plan] ? palette.gain : palette.out }}>
                {nairaSigned(row.interest[p] - row.interest[d.plan])} vs your plan
              </Typography.Text>
            )}
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Balance that day {naira(row.balance[p])}
              <WasInline was={realRow?.balance[p]} now={row.balance[p]} /> · rate {percent(rateOn(state.rates, p, date))}
            </Typography.Text>
          </Section>
        ))}
      </div>

      <Section title="Interest earned over time" info="Each point is the interest earned from the start of the plan up to that month-end. Hover or tap to read a month.">
        <InterestChart rows={d.compare} marker={date} was={was.real ? { rows: was.real.compare, product: d.plan } : undefined} />
      </Section>

      <Section title="Interest earned, by date" info="Every row is measured on the date it names, at the end of that day.">
        {phone ? (
          <StackedList<CompareRow>
            items={d.compare}
            rowKey={(r) => r.date}
            render={(r) => (
                <Flex vertical gap={4}>
                  <Typography.Text className="num" type="secondary" style={{ fontSize: 13 }}>
                    {longDate(r.date)}
                  </Typography.Text>
                  {order.map((p) => (
                    <Flex key={p} justify="space-between" gap={12}>
                      <Flex align="center" gap={8}>
                        <span style={{ width: 8, height: 8, borderRadius: 2, background: potColor[p] }} />
                        <Typography.Text style={{ fontWeight: p === d.plan ? 600 : 400 }}>{PRODUCT_NAMES[p]}</Typography.Text>
                      </Flex>
                      <Was was={realAt(r.date)?.interest[p]} now={r.interest[p]}>
                        <span className="num" style={{ fontWeight: p === d.plan ? 600 : 400 }}>{naira(r.interest[p])}</span>
                      </Was>
                    </Flex>
                  ))}
                </Flex>
            )}
          />
        ) : (
        <Table<CompareRow>
          size="middle"
          rowKey="date"
          dataSource={d.compare}
          pagination={false}
          scroll={{ x: 640 }}
          columns={[
            { title: 'Interest earned by', dataIndex: 'date', render: (v: string) => <span className="num">{longDate(v)}</span> },
            ...PRODUCTS.map((p) => ({
              title: PRODUCT_NAMES[p],
              key: p,
              align: 'right' as const,
              render: (_: unknown, r: CompareRow) => (
                <Was was={realAt(r.date)?.interest[p]} now={r.interest[p]}>
                  <span className="num" style={{ fontWeight: p === d.plan ? 600 : 400 }}>{naira(r.interest[p])}</span>
                </Was>
              ),
            })),
          ]}
        />
        )}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          Rates today: MMF {percent(rateOn(state.rates, 'mmf', d.today))}, Fund 724 {percent(rateOn(state.rates, 'fund724', d.today))}, PiggyVest {percent(rateOn(state.rates, 'piggyvest', d.today))} less {s.piggyvestTaxPercent}% tax. GT plans skip weekends and holidays.
        </Typography.Text>
      </Section>
    </Flex>
  )
}
