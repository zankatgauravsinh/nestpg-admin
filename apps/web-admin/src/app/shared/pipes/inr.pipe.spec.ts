import { InrPipe } from './inr.pipe';

describe('InrPipe', () => {
  const inr = new InrPipe();

  it('formats positive amounts as before', () => {
    expect(inr.transform(95000)).toBe('₹950');
    expect(inr.transform(950000)).toBe('₹9.5K');
    expect(inr.transform(770000, 'full')).toBe('₹7,700');
    expect(inr.transform(null)).toBe('—');
  });

  it('puts the minus sign before the rupee symbol (a refund line)', () => {
    expect(inr.transform(-100000, 'full')).toBe('−₹1,000');
    expect(inr.transform(-100000)).toBe('−₹1.0K');
    expect(inr.transform(-50000)).toBe('−₹500');
  });
});
