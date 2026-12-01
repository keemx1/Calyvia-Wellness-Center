import { resolveSmsProviderName } from './config-resolver';

describe('resolveSmsProviderName', () => {
  const original = process.env.NODE_ENV;

  afterEach(() => {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  });

  it('keeps mock available outside production (dev/tests still need a fake driver)', () => {
    process.env.NODE_ENV = 'test';
    expect(resolveSmsProviderName('mock')).toBe('mock');
    expect(resolveSmsProviderName(undefined)).toBe('');
  });

  it('never allows a stale mock setting in production and always uses Ping Africa', () => {
    process.env.NODE_ENV = 'production';
    expect(resolveSmsProviderName('mock')).toBe('ping');
    expect(resolveSmsProviderName('')).toBe('ping');
    expect(resolveSmsProviderName(undefined)).toBe('ping');
    expect(resolveSmsProviderName('PING')).toBe('ping');
  });

  it('maps a leftover legacy provider setting in production to Ping Africa', () => {
    process.env.NODE_ENV = 'production';
    expect(resolveSmsProviderName('legacy-gateway')).toBe('ping');
  });
});
