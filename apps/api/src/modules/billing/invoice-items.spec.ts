import { sortInvoiceItems } from './invoice-items';

describe('invoice line order', () => {
  it('reads a monthly programme in the order the months were charged', () => {
    // What the database returned: newest first. A payer should read a bill
    // month 1, 2, 3 - the order the charge sheet is written in.
    const rows = [
      { description: 'Rehabilitation - Month 3 (30 days): Rehabilitation - Month 3' },
      { description: 'Rehabilitation - Month 2 (30 days): Rehabilitation - Month 2' },
      { description: 'Rehabilitation - Month 1 (30 days): Rehabilitation - Month 1' },
    ];

    expect(sortInvoiceItems(rows).map((row) => row.description)).toEqual([
      'Rehabilitation - Month 1 (30 days): Rehabilitation - Month 1',
      'Rehabilitation - Month 2 (30 days): Rehabilitation - Month 2',
      'Rehabilitation - Month 3 (30 days): Rehabilitation - Month 3',
    ]);
  });

  it('counts the numbers in a description as numbers', () => {
    // "Month 10" belongs after "Month 9", not after "Month 1".
    const rows = [
      { description: 'Session 10' },
      { description: 'Session 2' },
      { description: 'Session 1' },
    ];

    expect(sortInvoiceItems(rows).map((row) => row.description)).toEqual([
      'Session 1',
      'Session 2',
      'Session 10',
    ]);
  });

  it('leaves a list that is already in order alone', () => {
    const rows = [{ description: 'A' }, { description: 'B' }, { description: 'C' }];
    expect(sortInvoiceItems(rows).map((row) => row.description)).toEqual(['A', 'B', 'C']);
  });
});
