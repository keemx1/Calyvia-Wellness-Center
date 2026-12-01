import { NullConfigResolver } from './config-resolver';
import { PingAfricaSmsProvider } from './ping-africa-sms.provider';

const okResponse = (body: unknown, status = 201) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  }) as any;

describe('PingAfricaSmsProvider', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch' as any);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  const provider = (values: Record<string, string | undefined> = { 'gateway.sms.ping.api_token': 'tok-123' }) =>
    new PingAfricaSmsProvider(new NullConfigResolver(values));

  it('posts a bearer-authenticated send with the + international recipient and sender ID', async () => {
    fetchSpy.mockResolvedValue(
      okResponse({
        success: true,
        message: { id: 'msg-1', status: 'sent', recipient: '+254712345678', parts: 1 },
        credits_charged: '0.20',
      }),
    );

    const result = await provider({
      'gateway.sms.ping.api_token': 'tok-123',
      'gateway.sms.ping.sender_id': 'CALYVIA',
    }).send({ to: '254712345678', body: 'Hello' });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://bulk.ping.africa/api/sms/send');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok-123');
    expect(JSON.parse(init.body)).toEqual({
      recipient: '+254712345678',
      message: 'Hello',
      sender_id: 'CALYVIA',
    });
    expect(result).toEqual(
      expect.objectContaining({
        provider: 'ping',
        status: 'SENT',
        providerMessageId: 'msg-1',
        costKes: 0.2,
      }),
    );
  });

  it('defaults the sender to the shared PING-AFRICA sender', async () => {
    fetchSpy.mockResolvedValue(okResponse({ success: true, message: { id: 'msg-2' } }));

    await provider().send({ to: '+254712345678', body: 'Hi' });

    expect(JSON.parse(fetchSpy.mock.calls[0][1].body).sender_id).toBe('PING-AFRICA');
  });

  it('reports FAILED when Ping rejects the message', async () => {
    fetchSpy.mockResolvedValue(
      okResponse({ success: false, message: 'Insufficient credits' }, 402),
    );

    const result = await provider().send({ to: '+254712345678', body: 'Hi' });

    expect(result.status).toBe('FAILED');
    expect(result.providerMessageId).toBeNull();
    expect(result.costKes).toBe(0);
  });

  it('reports FAILED when the request cannot reach Ping', async () => {
    fetchSpy.mockRejectedValue(new Error('network down'));

    const result = await provider().send({ to: '+254712345678', body: 'Hi' });

    expect(result.status).toBe('FAILED');
    expect(result.raw).toEqual({ error: 'network down' });
  });

  it('refuses to send without an API token', async () => {
    await expect(provider({}).send({ to: '+254712345678', body: 'Hi' })).rejects.toThrow(
      /PING_API_TOKEN/,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads the account balance from /credits/balance', async () => {
    fetchSpy.mockResolvedValue(okResponse({ balance: 106.6 }, 200));

    const result = await provider().getBalance();

    expect(fetchSpy.mock.calls[0][0]).toBe('https://bulk.ping.africa/api/credits/balance');
    expect(result).toEqual({ status: 'OK', raw: { balance: 106.6 } });
  });
});
