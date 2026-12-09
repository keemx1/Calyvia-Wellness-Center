/**
 * Invoice line items are read in the order they should be read in.
 *
 * `invoice_items` carries no timestamp and its id is a random UUID, so neither
 * the database nor the insertion order can be asked for the sequence the lines
 * were written in - which is why a three-month programme came out month 3, 2, 1.
 *
 * The descriptions are ordered naturally instead: "Month 1" before "Month 2"
 * before "Month 10", and everything else alphabetically. That is the order the
 * charge sheet is written in and the order a payer should read a bill in.
 */
export function sortInvoiceItems<T extends { description?: unknown }>(rows: T[]): T[] {
  return [...rows].sort((left, right) =>
    naturalCompare(String(left?.description ?? ''), String(right?.description ?? '')),
  );
}

/** Compares text so that numbers inside it count as numbers, not as characters. */
function naturalCompare(left: string, right: string): number {
  const parts = (text: string) => text.split(/(\d+)/).filter((part) => part !== '');
  const a = parts(left);
  const b = parts(right);
  const length = Math.max(a.length, b.length);

  for (let index = 0; index < length; index += 1) {
    const x = a[index] ?? '';
    const y = b[index] ?? '';
    if (x === y) continue;

    const bothNumbers = /^\d+$/.test(x) && /^\d+$/.test(y);
    if (bothNumbers) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff;
      // Same value written with different padding: the shorter one first.
      return x.length - y.length;
    }
    return x.localeCompare(y, 'en', { numeric: true });
  }
  return 0;
}
