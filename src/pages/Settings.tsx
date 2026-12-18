import { CloudSyncOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons'
import { Alert, App, Badge, Button, DatePicker, Descriptions, Flex, Form, Input, InputNumber, Popconfirm, TimePicker, Typography, Upload } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useEffect } from 'react'
import { Section } from '../components/Section'
import { SYNC_TEXT } from '../store/syncText'
import { fromKobo, toKobo } from '../engine/format'
import type { Settings, State } from '../engine/types'
import { useStore } from '../store/useStore'

export function SettingsPage() {
  return (
    <Flex vertical gap={20}>
      <Flex vertical gap={2}>
        <Typography.Title level={1} className="display" style={{ margin: 0, fontSize: 30 }}>
          Settings
        </Typography.Title>
        <Typography.Text type="secondary">Sync between your phone and laptop, back up your data, and adjust the rules.</Typography.Text>
      </Flex>
      <div className="grid-2">
        <SyncCard />
        <BackupCard />
      </div>
      <RulesCard />
    </Flex>
  )
}

function SyncCard() {
  const { sync, connect, disconnect, syncNow, resolveConflict } = useStore()
  const { message } = App.useApp()
  const [form] = Form.useForm<{ token: string; gistId?: string }>()
  const connected = Boolean(sync.settings)

  const onFinish = async (v: { token: string; gistId?: string }) => {
    try {
      await connect(v.token.trim(), v.gistId?.trim() || undefined)
      message.success(v.gistId ? 'Connected. Your data is loaded from the Gist.' : 'A new private Gist was created with your data.')
    } catch (e) {
      message.error((e as Error).message)
    }
  }

  return (
    <Section title="Sync with a private Gist" info="Your data is saved in a private GitHub Gist, so your phone and laptop see the same figures. The token stays in this browser only. Nothing is stored in the public repo.">
      {connected ? (
        <>
          <Descriptions
            size="small"
            column={1}
            items={[
              { key: 's', label: 'Status', children: <Badge status={SYNC_TEXT[sync.status].status} text={SYNC_TEXT[sync.status].text} /> },
              { key: 'g', label: 'Gist', children: <Typography.Text copyable code>{sync.settings!.gistId}</Typography.Text> },
              { key: 't', label: 'Last synced', children: sync.settings!.syncedAt ? new Date(sync.settings!.syncedAt).toLocaleString('en-GB') : 'Not yet' },
            ]}
          />
          {sync.message && <Alert type="error" showIcon title={sync.message} />}
          {sync.status === 'conflict' && (
            <Alert
              type="warning"
              showIcon
              title="Your data changed on another device."
              description="Keep this device's version (it overwrites the Gist) or load the other device's version (this device's unsaved edits are dropped)."
              action={
                <Flex vertical gap={6}>
                  <Button size="small" onClick={() => void resolveConflict('theirs')}>
                    Load the other device's
                  </Button>
                  <Button size="small" type="primary" onClick={() => void resolveConflict('mine')}>
                    Keep this device's
                  </Button>
                </Flex>
              }
            />
          )}
          <Flex gap={10} wrap>
            <Button icon={<CloudSyncOutlined />} onClick={() => void syncNow()}>
              Sync now
            </Button>
            <Popconfirm title="Disconnect this device?" description="Your data stays in the Gist and in this browser." onConfirm={disconnect}>
              <Button danger>Disconnect</Button>
            </Popconfirm>
          </Flex>
        </>
      ) : (
        <Form form={form} layout="vertical" onFinish={onFinish}>
          <Form.Item
            name="token"
            label="GitHub token (classic, gist scope only)"
            rules={[
              { required: true, message: 'Paste your token' },
              { pattern: /^(ghp_|github_pat_|gho_)[A-Za-z0-9_]+$/, message: 'That does not look like a GitHub token' },
            ]}
            extra={
              <a href="https://github.com/settings/tokens/new?scopes=gist&description=Kobo%20Compass" target="_blank" rel="noreferrer">
                Create one with only the gist scope
              </a>
            }
          >
            <Input.Password autoComplete="off" placeholder="ghp_…" />
          </Form.Item>
          <Form.Item name="gistId" label="Gist id" extra="Leave empty to create a new private Gist from what this device holds now." rules={[{ pattern: /^[a-f0-9]{20,40}$/, message: 'A Gist id is 32 letters and digits' }]}>
            <Input placeholder="e.g. 3f2a…" />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={sync.status === 'loading' || sync.status === 'saving'}>
            Connect
          </Button>
        </Form>
      )}
    </Section>
  )
}

function BackupCard() {
  const { state, dispatch } = useStore()
  const { message, modal } = App.useApp()

  const download = () => {
    const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `kobo-compass-${dayjs().format('YYYY-MM-DD')}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Section title="Back up and restore" info="Download everything as one JSON file, or load one back. Loading replaces what this device holds, then syncs to your Gist.">
      <Typography.Text type="secondary">
        {state.flows.length} planned moves · {state.txns.length} transactions · {state.pots.length} pots · {state.changes.length} changes logged
      </Typography.Text>
      <Flex gap={10} wrap>
        <Button icon={<DownloadOutlined />} onClick={download}>
          Download a backup
        </Button>
        <Upload
          accept="application/json,.json"
          showUploadList={false}
          beforeUpload={(file) => {
            file
              .text()
              .then((text) => {
                const next = JSON.parse(text) as State
                if (next.version !== 1 || !Array.isArray(next.flows) || !next.settings) throw new Error('This is not a Kobo Compass backup.')
                modal.confirm({
                  title: 'Replace this device’s data?',
                  content: `${next.flows.length} planned moves and ${next.txns.length} transactions will replace what is here. You can undo it.`,
                  okText: 'Replace',
                  onOk: () => {
                    // A normal edit, so it can be undone and is synced.
                    dispatch({ type: 'replace', state: next })
                    message.success('Restored.')
                  },
                })
              })
              .catch((e: Error) => message.error(e.message))
            return false
          }}
        >
          <Button icon={<UploadOutlined />}>Restore from a file</Button>
        </Upload>
        {import.meta.env.DEV && (
          <Button
            onClick={() => {
              fetch(`${import.meta.env.BASE_URL}__local-seed`)
                .then((res) => {
                  if (!res.ok) throw new Error('No seed.local.json found in the repo root.')
                  return res.json() as Promise<State>
                })
                .then((seed) => {
                  if (seed.version !== 1 || !Array.isArray(seed.flows)) throw new Error('seed.local.json is not a valid backup.')
                  dispatch({ type: 'replace', state: seed })
                  message.success('Loaded seed.local.json into this browser.')
                })
                .catch((e: Error) => message.error(e.message))
            }}
          >
            Load local seed
          </Button>
        )}
      </Flex>
    </Section>
  )
}

interface RuleValues {
  start: Dayjs
  end: Dayjs
  cutoff: Dayjs
  mmfMinHoldDays: number
  requestLeadDays: number
  overflowRoundTo: number
  piggyvestTaxPercent: number
  fund724InstantLimit: number
}

function RulesCard() {
  const { state, dispatch } = useStore()
  const { message } = App.useApp()
  const [form] = Form.useForm<RuleValues>()
  const s = state.settings
  useEffect(() => {
    form.setFieldsValue({
      start: dayjs(s.start),
      end: dayjs(s.end),
      cutoff: dayjs(`2000-01-01T${s.cutoff}`),
      mmfMinHoldDays: s.mmfMinHoldDays,
      requestLeadDays: s.requestLeadDays,
      overflowRoundTo: fromKobo(s.overflowRoundTo),
      piggyvestTaxPercent: s.piggyvestTaxPercent,
      fund724InstantLimit: fromKobo(s.fund724InstantLimit),
    })
  }, [s, form])

  const onFinish = (v: RuleValues) => {
    const settings: Settings = {
      ...s,
      start: v.start.format('YYYY-MM-DD'),
      end: v.end.format('YYYY-MM-DD'),
      cutoff: v.cutoff.format('HH:mm'),
      mmfMinHoldDays: v.mmfMinHoldDays,
      requestLeadDays: v.requestLeadDays,
      overflowRoundTo: toKobo(v.overflowRoundTo),
      piggyvestTaxPercent: v.piggyvestTaxPercent,
      fund724InstantLimit: toKobo(v.fund724InstantLimit),
    }
    if (settings.horizon < settings.start || settings.horizon > settings.end) settings.horizon = settings.end
    dispatch({ type: 'saveSettings', settings })
    message.success('Saved. Every figure has been recalculated.')
  }

  return (
    <Section title="Rules" info="The rules the engine follows. The defaults match GT and PiggyVest today; change them only if a provider changes its terms.">
      <Form form={form} layout="vertical" onFinish={onFinish}>
        <div className="grid-3" style={{ gap: '0 20px' }}>
          <Form.Item name="start" label="Plan starts" rules={[{ required: true }]}>
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
          <Form.Item
            name="end"
            label="Plan ends"
            dependencies={['start']}
            rules={[
              { required: true },
              ({ getFieldValue }) => ({ validator: (_, v: Dayjs) => (v && !v.isAfter(getFieldValue('start'), 'day') ? Promise.reject(new Error('Must be after the start')) : Promise.resolve()) }),
            ]}
          >
            <DatePicker style={{ width: '100%' }} format="ddd D MMM YYYY" />
          </Form.Item>
          <Form.Item name="cutoff" label="Same-day cut-off" rules={[{ required: true }]}>
            <TimePicker style={{ width: '100%' }} format="h:mm a" use12Hours minuteStep={15} />
          </Form.Item>
          <Form.Item name="mmfMinHoldDays" label="MMF minimum hold" rules={[{ required: true }, { type: 'number', min: 0, max: 365 }]}>
            <InputNumber<number> style={{ width: '100%' }} suffix="days" precision={0} />
          </Form.Item>
          <Form.Item name="requestLeadDays" label="Request withdrawals" rules={[{ required: true }, { type: 'number', min: 0, max: 10 }]}>
            <InputNumber<number> style={{ width: '100%' }} suffix="working days early" precision={0} />
          </Form.Item>
          <Form.Item name="overflowRoundTo" label="Round Fund 724 overflow up to" rules={[{ required: true }, { type: 'number', min: 1 }]}>
            <InputNumber<number> style={{ width: '100%' }} prefix="₦" precision={0} />
          </Form.Item>
          <Form.Item name="piggyvestTaxPercent" label="PiggyVest tax on interest" rules={[{ required: true }, { type: 'number', min: 0, max: 100 }]}>
            <InputNumber<number> style={{ width: '100%' }} suffix="%" precision={1} />
          </Form.Item>
          <Form.Item name="fund724InstantLimit" label="Fund 724 instant payout up to" rules={[{ required: true }, { type: 'number', min: 0 }]}>
            <InputNumber<number> style={{ width: '100%' }} prefix="₦" precision={0} />
          </Form.Item>
        </div>
        <Button type="primary" htmlType="submit">
          Save rules
        </Button>
      </Form>
    </Section>
  )
}
