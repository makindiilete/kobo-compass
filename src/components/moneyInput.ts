/** Show naira typed in an InputNumber with thousands separators: 1070000 → 1,070,000. */
export function formatNaira(value: number | string | undefined): string {
  return value === undefined || value === null || `${value}` === '' ? '' : Number(value).toLocaleString('en-NG')
}

/** Read it back. An emptied box stays empty (not 0), so typing into it starts fresh. */
export function parseNaira(text: string | undefined): number {
  const digits = (text ?? '').replace(/[^\d.]/g, '')
  return (digits === '' ? undefined : Number(digits)) as number
}
