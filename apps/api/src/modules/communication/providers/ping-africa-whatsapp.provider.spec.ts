import { PingAfricaWhatsAppProvider } from './ping-africa-whatsapp.provider';

/**
 * Ping Africa WhatsApp driver. The account is a normal WhatsApp Business
 * number on Ping's side, so nothing here opens a socket or pairs a session.
 */
describe('PingAfricaWhatsAppProvider', () => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    (global as any).fetch = fetchMock;
    process.env.PING_API_TOKEN = 'test-token';
    process.env.WHATSAPP_INSTANCE_NAME = 'calyvia-main';
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    delete process.env.PING_API_TOKEN;
    delete process.env.WHATSAPP_INSTANCE_NAME;
    jest.restoreAllMocks();
  });

  const provider = () =>
    new PingAfricaWhatsAppProvider({
      get: async (envVar: string) => process.env[envVar],
    });

  const mockSend = (payload: unknown) =>
    fetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      text: async () => JSON.stringify(payload),
    });

  it('sends a text message to the configured instance', async () => {
    mockSend({
      success: true,
      data: { key: { id: 'MSG-1' }, status: 'PENDING', messageType: 'conversation' },
    });

    const result = await provider().send({ to: '+254712345678', body: 'Hello from Calyvia' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://bulk.ping.africa/api/whatsapp/messages/text',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    // Ping wants plain digits, never a leading '+'.
    expect(sent).toEqual({
      instanceName: 'calyvia-main',
      number: '254712345678',
      text: 'Hello from Calyvia',
    });
    expect(result).toMatchObject({
      provider: 'ping',
      providerMessageId: 'MSG-1',
      status: 'SENT',
      costKes: 0,
    });
  });

  it('delivers a document from a URL, not from bytes', async () => {
    mockSend({ success: true, data: { key: { id: 'DOC-1' }, status: 'PENDING' } });

    const result = await provider().sendDocument({
      to: '+254722000111',
      url: 'https://files.example.com/invoice.pdf',
      fileName: 'invoice.pdf',
      caption: 'Your invoice',
    });

    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(fetchMock.mock.calls[0][0]).toBe('https://bulk.ping.africa/api/whatsapp/messages/media');
    expect(sent).toMatchObject({
      instanceName: 'calyvia-main',
      number: '254722000111',
      mediatype: 'document',
      media: 'https://files.example.com/invoice.pdf',
      fileName: 'invoice.pdf',
    });
    expect(result.status).toBe('SENT');
    expect(result.providerMessageId).toBe('DOC-1');
  });

  it('refuses an attachment that has no URL to deliver from', async () => {
    const result = await provider().sendDocument({
      to: '+254722000111',
      buffer: Buffer.from('%PDF-1.4'),
      fileName: 'invoice.pdf',
    });

    expect(result.status).toBe('FAILED');
    expect(JSON.stringify(result.raw)).toContain('URL');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports FAILED when Ping rejects the message', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({ success: false, message: 'instance not open' }),
    });

    const result = await provider().send({ to: '+254712345678', body: 'Hello' });

    expect(result.status).toBe('FAILED');
    expect(result.providerMessageId).toBeNull();
  });

  it('reports FAILED when the request cannot reach Ping', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));

    const result = await provider().send({ to: '+254712345678', body: 'Hello' });

    expect(result.status).toBe('FAILED');
    expect(JSON.stringify(result.raw)).toContain('network down');
  });

  it('finds the connected instance on its own when none is named', async () => {
    delete process.env.WHATSAPP_INSTANCE_NAME;
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).endsWith('/whatsapp/instances')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              success: true,
              data: [
                { name: 'Calyvia Wellness Center', connectionStatus: 'open', profileName: 'Calyvia' },
              ],
            }),
        };
      }
      return {
        ok: true,
        status: 201,
        text: async () => JSON.stringify({ success: true, data: { key: { id: 'AUTO-1' } } }),
      };
    });

    const result = await provider().send({ to: '+254712345678', body: 'Hello' });

    expect(result.status).toBe('SENT');
    const sent = JSON.parse(
      fetchMock.mock.calls.find((call: any) => String(call[0]).endsWith('/messages/text'))[1].body,
    );
    expect(sent.instanceName).toBe('Calyvia Wellness Center');
  });

  it('fails clearly when the account has no WhatsApp instance to send from', async () => {
    delete process.env.WHATSAPP_INSTANCE_NAME;
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ success: true, data: [] }),
    });

    const result = await provider().send({ to: '+254712345678', body: 'Hello' });

    expect(result.status).toBe('FAILED');
    expect(JSON.stringify(result.raw)).toContain('No WhatsApp instance');
  });
});
