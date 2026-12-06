import { Empty, Flex, Pagination } from 'antd'
import { useState, type Key, type ReactNode } from 'react'
import { palette } from '../theme/tokens'

interface Props<T> {
  items: T[]
  rowKey(item: T): Key
  render(item: T): ReactNode
  /** Leave out to show every item. */
  pageSize?: number
  empty?: ReactNode
}

/** A table's rows stacked one under the other, for phones, with the table's paging. */
export function StackedList<T>({ items, rowKey, render, pageSize, empty }: Props<T>) {
  const [page, setPage] = useState(1)
  if (items.length === 0) return <>{empty ?? <Empty />}</>
  const pages = pageSize ? Math.ceil(items.length / pageSize) : 1
  const current = Math.min(page, pages)
  const shown = pageSize ? items.slice((current - 1) * pageSize, current * pageSize) : items
  return (
    <Flex vertical>
      {shown.map((item) => (
        <div key={rowKey(item)} style={{ padding: '12px 0', borderBottom: `1px solid ${palette.line}` }}>
          {render(item)}
        </div>
      ))}
      {pageSize && pages > 1 && <Pagination size="small" align="center" current={current} pageSize={pageSize} total={items.length} onChange={setPage} showSizeChanger={false} style={{ marginTop: 12 }} />}
    </Flex>
  )
}
