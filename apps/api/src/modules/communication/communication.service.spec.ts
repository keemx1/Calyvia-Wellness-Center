import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { CommunicationService } from './communication.service';
import { PrismaService } from '../../database/prisma.service';
import { SystemSettingsService } from '../system-admin/settings.service';
import { CommunicationChannel } from '@calyvia/shared';

/**
 * Regression coverage for the `communication_logs` schema mapping.
 *
 * The table uses recipient_phone / message_type / message_body / provider_message_id /
 * delivery_status / recipient_type. An earlier version of this service wrote
 * `recipient`, `channel`, `subject`, `body`, `status`, `providerRef`, which matched NO
 * column, so every insert failed and the table stayed empty.
 */

/** Mirrors SystemSettingsService: deployment env wins, then system_settings. */
function makeSettings(db: Record<string, string> = {}) {
  return {
    get: jest.fn(async (envVar: string, settingKey: string) =>
      process.env[envVar]?.trim() || db[settingKey] || undefined,
    ),
    require: jest.fn(async (envVar: string, settingKey: string) => {
      const v = process.env[envVar]?.trim() || db[settingKey];
      if (!v) throw new Error(`missing ${envVar}`);
      return v;
    }),
    readSetting: jest.fn(async (k: string) => db[k] ?? null),
    set: jest.fn(async (k: string, v: string) => {
      db[k] = v;
      return { key: k, stored: true, isEncrypted: false };
    }),
    listGatewaySettings: jest.fn(),
    saveGatewaySettings: jest.fn(),
  };
}

describe('CommunicationService (SMS & WhatsApp dispatch)', () => {
  let service: CommunicationService;
  let mockPrisma: any;
  let mockSettings: ReturnType<typeof makeSettings>;

  beforeEach(async () => {
    mockPrisma = {
      communicationLog: {
        create: jest.fn().mockImplementation((args: any) =>
          Promise.resolve({ id: 'comm-test-1', ...args.data }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        delete: jest.fn().mockImplementation((args: any) =>
          Promise.resolve({ id: args.where.id }),
        ),
      },
    };
    mockSettings = makeSettings();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CommunicationService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: SystemSettingsService, useValue: mockSettings },
      ],
    }).compile();

    service = module.get<CommunicationService>(CommunicationService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('deletes a communication log by id', async () => {
    await expect(service.deleteLog('comm-test-1')).resolves.toEqual({
      success: true,
      id: 'comm-test-1',
    });
    expect(mockPrisma.communicationLog.delete).toHaveBeenCalledWith({
      where: { id: 'comm-test-1' },
    });
  });

  it('renders a saved message format instead of dispatching a raw body', async () => {
    await service.sendMessage({
      recipient: '0712345678',
      channel: CommunicationChannel.SMS,
      templateKey: 'APPOINTMENT_REMINDER',
      variables: {
        caregiver_name: 'Mary Wanjiku',
        patient_name: 'Hannah',
        facility: 'Calyvia Wellness Center',
        appointment_date: '27 Nov at 10:00 AM',
        phone: '+254700534306',
      },
      body: 'this must be ignored when a template is selected',
    });

    const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
    expect(data.messageBody).toContain('Hannah');
    expect(data.messageBody).toContain('27 Nov at 10:00 AM');
    expect(data.messageBody).not.toContain('{{');
    expect(data.messageBody).not.toContain('this must be ignored');
  });

  it('rejects a template with missing variables before any dispatch', async () => {
    await expect(
      service.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        templateKey: 'APPOINTMENT_REMINDER',
        variables: { caregiver_name: 'Mary Wanjiku', patient_name: 'Hannah' },
      }),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.communicationLog.create).not.toHaveBeenCalled();
  });

  it('dispatches the edited wording on the very next message', async () => {
    // The complaint this pins: a message format is edited, and the system goes
    // on sending the old words. What is saved is what goes out, on the next
    // dispatch - nothing is baked in when the message is first written.
    await service.updateSmsTemplates([
      {
        key: 'APPOINTMENT_REMINDER',
        label: 'Appointment reminder',
        body: 'Edited: {{patient_name}} sees us on {{appointment_date}}. Call {{phone}}.',
        variables: ['caregiver_name', 'patient_name', 'facility', 'appointment_date', 'phone'],
        enabled: true,
      },
    ]);

    await service.sendMessage({
      recipient: '0712345678',
      channel: CommunicationChannel.SMS,
      templateKey: 'APPOINTMENT_REMINDER',
      variables: {
        caregiver_name: 'Mary Wanjiku',
        patient_name: 'Hannah',
        facility: 'Calyvia Wellness Center',
        appointment_date: '27 Nov at 10:00 AM',
        phone: '+254700534306',
      },
    });

    const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
    expect(data.messageBody).toContain('Edited: Hannah sees us on 27 Nov at 10:00 AM.');
    expect(data.messageBody).not.toContain('a reminder that');
  });

  describe('schema mapping (regression)', () => {
    it('persists using the real column names of communication_logs', async () => {
      await service.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        body: 'Your appointment is tomorrow at 10:00.',
      });

      expect(mockPrisma.communicationLog.create).toHaveBeenCalledTimes(1);
      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;

      // Exactly the live columns - no phantom fields like `recipient`, `channel`, `subject`.
      expect(Object.keys(data).sort()).toEqual(
        [
          'costKes',
          'deliveryStatus',
          'messageBody',
          'messageType',
          'provider',
          'providerMessageId',
          'recipientPhone',
          'recipientType',
          'sentAt',
        ].sort(),
      );

      expect(data.recipientPhone).toBe('+254712345678');
      expect(data.messageType).toBe('SMS');
      expect(data.messageBody).toBe('Your appointment is tomorrow at 10:00.');
      expect(data.recipientType).toBe('PATIENT');
      expect(data.deliveryStatus).toBe('SENT');
    });

    it('never writes the undefined legacy columns', async () => {
      await service.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        subject: 'Reminder',
        body: 'Hello',
      });

      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data).not.toHaveProperty('recipient');
      expect(data).not.toHaveProperty('channel');
      expect(data).not.toHaveProperty('subject');
      expect(data).not.toHaveProperty('body');
      expect(data).not.toHaveProperty('status');
      expect(data).not.toHaveProperty('providerRef');
    });

    it('stores a redacted log body when sending one-time credentials', async () => {
      await service.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        body: 'Temporary password: Secret#123',
        logBody: 'Staff login credentials delivered.',
      });

      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data.messageBody).toBe('Staff login credentials delivered.');
      expect(data.messageBody).not.toContain('Secret#123');
    });

    it('normalizes Kenyan phone numbers to E.164', async () => {
      const cases: Array<[string, string]> = [
        ['0712345678', '+254712345678'],
        ['712345678', '+254712345678'],
        ['+254712345678', '+254712345678'],
        ['254712345678', '+254712345678'],
      ];

      for (const [input, expected] of cases) {
        jest.clearAllMocks();
        await service.sendMessage({
          recipient: input,
          channel: CommunicationChannel.SMS,
          body: 'test',
        });
        expect(mockPrisma.communicationLog.create.mock.calls[0][0].data.recipientPhone).toBe(expected);
      }
    });
  });

  describe('channel dispatch', () => {
    it('routes SMS through the SMS provider and records its message id', async () => {
      const result = await service.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        body: 'Reminder',
      });

      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data.provider).toBe('MOCK');
      expect(data.providerMessageId).toEqual(expect.stringContaining('MOCK-SMS-'));
      expect(result.providerRef).toEqual(expect.stringContaining('MOCK-SMS-'));
    });

    it('routes WhatsApp through the WhatsApp provider at zero cost', async () => {
      await service.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.WHATSAPP,
        body: 'Reminder',
      });

      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data.messageType).toBe('WHATSAPP');
      // WhatsApp is free; a 0 cost must not be replaced by the DB default of 1.00.
      expect(data.costKes).toBe(0);
    });

    it('rejects EMAIL until a mail provider exists', async () => {
      await expect(
        service.sendMessage({
          recipient: 'someone@example.com',
          channel: CommunicationChannel.EMAIL,
          body: 'Hello',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrisma.communicationLog.create).not.toHaveBeenCalled();
    });
  });

  describe('validation', () => {
    it('rejects an empty body', async () => {
      await expect(
        service.sendMessage({ recipient: '0712345678', channel: CommunicationChannel.SMS, body: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a missing recipient', async () => {
      await expect(
        service.sendMessage({ recipient: '', channel: CommunicationChannel.SMS, body: 'Hello' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a malformed phone number', async () => {
      await expect(
        service.sendMessage({ recipient: '123', channel: CommunicationChannel.SMS, body: 'Hello' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mockPrisma.communicationLog.create).not.toHaveBeenCalled();
    });

    it('rejects an unknown channel', async () => {
      await expect(
        service.sendMessage({ recipient: '0712345678', channel: 'CARRIER_PIGEON' as any, body: 'Hello' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('log read path', () => {
    it('translates DB columns into the shape the admin UI renders', async () => {
      mockPrisma.communicationLog.findMany.mockResolvedValue([
        {
          id: 'row-1',
          recipientPhone: '+254712345678',
          messageType: 'SMS',
          messageBody: 'Hello there',
          providerMessageId: 'PING-123',
          deliveryStatus: 'SENT',
          provider: 'PING',
          sentAt: new Date('2026-11-19T10:00:00Z'),
          costKes: 0.2,
        },
      ]);

      const logs = await service.getRecentLogs();

      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({
        id: 'row-1',
        recipient: '+254712345678',
        channel: 'SMS',
        body: 'Hello there',
        providerRef: 'PING-123',
        status: 'SENT',
        provider: 'PING',
        costKes: 0.2,
      });
    });

    it('returns an empty list instead of throwing when the DB is unavailable', async () => {
      mockPrisma.communicationLog.findMany.mockRejectedValue(new Error('connection refused'));
      await expect(service.getRecentLogs()).resolves.toEqual([]);
    });
  });

  describe('driver failure handling', () => {
    const ORIGINAL_SMS_PROVIDER = process.env.SMS_PROVIDER;

    afterEach(() => {
      if (ORIGINAL_SMS_PROVIDER === undefined) delete process.env.SMS_PROVIDER;
      else process.env.SMS_PROVIDER = ORIGINAL_SMS_PROVIDER;
    });

    it('stays bootable and reports a FAILED dispatch when a driver cannot be constructed', async () => {
      // A misconfigured gateway must not take the whole API down.
      delete process.env.SMS_PROVIDER;
      delete process.env.PING_API_TOKEN;

      mockSettings = makeSettings({
        'gateway.sms.provider': 'ping',
        // deliberately no api_token
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();

      const localService = module.get<CommunicationService>(CommunicationService);
      expect(localService).toBeDefined();

      await expect(
        localService.sendMessage({
          recipient: '0712345678',
          channel: CommunicationChannel.SMS,
          body: 'Hello',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);

      // The attempt is still recorded so there is an audit trail of the failure.
      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data.deliveryStatus).toBe('FAILED');
      expect(data.provider).toBe('PING');
      expect(data.providerMessageId).toBeNull();
    });
  });

  /**
   * The hybrid config contract: system_settings is the operator-editable fallback,
   * and the deployment environment always wins.
   */
  describe('gateway configuration resolution', () => {
    const ENV_KEYS = ['SMS_PROVIDER', 'PING_API_TOKEN', 'PING_SENDER_ID', 'PING_SMS_COST_KES'] as const;
    const saved: Record<string, string | undefined> = {};

    beforeEach(() => {
      for (const k of ENV_KEYS) {
        saved[k] = process.env[k];
        delete process.env[k];
      }
    });

    afterEach(() => {
      for (const k of ENV_KEYS) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k]!;
      }
    });

    it('dispatches using Ping Africa credentials stored in system_settings when the environment is empty', async () => {
      const fetchSpy = jest
        .spyOn(globalThis, 'fetch' as any)
        .mockResolvedValue({
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({ success: true, message: { id: 'PING-999', status: 'sent' }, credits_charged: '0.20' }),
        } as any);

      mockSettings = makeSettings({
        'gateway.sms.provider': 'ping',
        'gateway.sms.ping.api_token': 'db-stored-key',
        'gateway.sms.ping.sender_id': 'CALYVIA',
      });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();

      const localService = module.get<CommunicationService>(CommunicationService);

      await localService.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        body: 'Reminder from system_settings config',
      });

      // The DB-configured driver really ran, with no environment override.
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0] as any[];
      expect(String(url)).toBe('https://bulk.ping.africa/api/sms/send');
      expect((init as any).headers.Authorization).toBe('Bearer db-stored-key');
      expect(JSON.parse((init as any).body)).toEqual({
        recipient: '+254712345678',
        message: 'Reminder from system_settings config',
        sender_id: 'CALYVIA',
      });

      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data.provider).toBe('PING');
      expect(data.providerMessageId).toBe('PING-999');
      expect(data.deliveryStatus).toBe('SENT');
    });

    it('lets an environment variable override system_settings', async () => {
      process.env.SMS_PROVIDER = 'mock';

      const fetchSpy = jest.spyOn(globalThis, 'fetch' as any);

      mockSettings = makeSettings({ 'gateway.sms.provider': 'ping' });

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();

      const localService = module.get<CommunicationService>(CommunicationService);

      await localService.sendMessage({
        recipient: '0712345678',
        channel: CommunicationChannel.SMS,
        body: 'env wins',
      });

      // mock won over the DB's "ping" setting, so no HTTP call and a MOCK ref.
      expect(fetchSpy).not.toHaveBeenCalled();
      const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
      expect(data.provider).toBe('MOCK');
    });

    it('ignores a stale SMS_PROVIDER=mock in production and dispatches via Ping Africa', async () => {
      const originalEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      process.env.SMS_PROVIDER = 'mock';

      const fetchSpy = jest
        .spyOn(globalThis, 'fetch' as any)
        .mockResolvedValue({
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({
              success: true,
              message: { id: 'PING-PROD-1', status: 'sent' },
              credits_charged: '0.20',
            }),
        } as any);

      mockSettings = makeSettings({
        'gateway.sms.provider': 'ping',
        'gateway.sms.ping.api_token': 'ping-prod-token',
      });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();
      const localService = module.get<CommunicationService>(CommunicationService);

      try {
        await localService.sendMessage({
          recipient: '0703377395',
          channel: CommunicationChannel.SMS,
          body: 'Production must not use the mock driver',
        });

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(String(fetchSpy.mock.calls[0][0])).toBe('https://bulk.ping.africa/api/sms/send');
        const data = mockPrisma.communicationLog.create.mock.calls[0][0].data;
        expect(data.provider).toBe('PING');
        expect(data.deliveryStatus).toBe('SENT');
      } finally {
        if (originalEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalEnv;
      }
    });

    it('tests the saved Ping Africa token and sends a real SMS even when SMS_PROVIDER=mock', async () => {
      process.env.SMS_PROVIDER = 'mock';
      const fetchSpy = jest
        .spyOn(globalThis, 'fetch' as any)
        .mockResolvedValue({
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({ success: true, message: { id: 'PING-TEST-1', status: 'sent' }, credits_charged: '0.20' }),
        } as any);

      mockSettings = makeSettings({
        'gateway.sms.ping.api_token': 'saved-test-key',
        'gateway.sms.ping.sender_id': 'PING-AFRICA',
      });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();
      const localService = module.get<CommunicationService>(CommunicationService);

      const result = await localService.testSms('0703377395');

      expect(result).toMatchObject({
        success: true,
        status: 'SENT',
        provider: 'ping',
        recipient: '+254703377395',
        endpoint: 'https://bulk.ping.africa/api',
        providerMessageId: 'PING-TEST-1',
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toBe('https://bulk.ping.africa/api/sms/send');
      expect((fetchSpy.mock.calls[0][1] as any).headers.Authorization).toBe('Bearer saved-test-key');
      // Secrets are never echoed back to the caller.
      expect(JSON.stringify(result)).not.toContain('saved-test-key');
    });

    it('uses PING_API_TOKEN from the deployment environment for diagnostics', async () => {
      process.env.PING_API_TOKEN = 'coolify-test-key';
      process.env.PING_SENDER_ID = 'CALYVIA';
      const fetchSpy = jest.spyOn(globalThis, 'fetch' as any).mockResolvedValue({
        ok: true,
        status: 201,
        text: async () =>
          JSON.stringify({ success: true, message: { id: 'PING-ENV-1', status: 'sent' }, credits_charged: '0.20' }),
      } as any);

      mockSettings = makeSettings();
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();
      const localService = module.get<CommunicationService>(CommunicationService);

      const result = await localService.testSms('0703377395');

      expect(result).toMatchObject({
        success: true,
        status: 'SENT',
        providerMessageId: 'PING-ENV-1',
        senderId: 'CALYVIA',
      });
      const [, init] = fetchSpy.mock.calls[0] as any[];
      expect(init.headers.Authorization).toBe('Bearer coolify-test-key');
      expect(JSON.parse(init.body).sender_id).toBe('CALYVIA');
      expect(JSON.stringify(result)).not.toContain('coolify-test-key');
      // The DB token is not needed when the deployment token is present.
      expect(mockSettings.get).toHaveBeenCalledWith('PING_API_TOKEN', 'gateway.sms.ping.api_token');
    });

    it('refuses to claim success when no token is configured anywhere', async () => {
      await expect(service.testSms('0703377395')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('reads the Ping balance and live SMS price without echoing the token', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch' as any).mockImplementation(async (url: string) => {
        if (String(url).includes('/credits/pricing')) {
          return {
            ok: true,
            status: 200,
            text: async () =>
              JSON.stringify({
                pricing: [{ service_type: 'sms_local', credits_per_unit: '0.2500', is_active: true }],
              }),
          } as any;
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ balance: 100 }),
        } as any;
      });

      mockSettings = makeSettings({ 'gateway.sms.ping.api_token': 'saved-balance-key' });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();
      const localService = module.get<CommunicationService>(CommunicationService);

      const result = await localService.getSmsBalance();

      expect(result).toMatchObject({
        success: true,
        balanceKes: 100,
        smsAvailable: null,
        costPerSmsKes: 0.25,
        costSource: 'ping',
        estimatedSmsAvailable: 400,
        topUpUrl: 'https://bulk.ping.africa',
      });
      const urls = fetchSpy.mock.calls.map((call) => String(call[0]));
      expect(urls).toContain('https://bulk.ping.africa/api/credits/pricing');
      expect(urls).toContain('https://bulk.ping.africa/api/credits/balance');
      expect(JSON.stringify(result)).not.toContain('saved-balance-key');
    });

    it('falls back to PING_SMS_COST_KES when Ping pricing is unavailable', async () => {
      process.env.PING_SMS_COST_KES = '0.30';
      const fetchSpy = jest.spyOn(globalThis, 'fetch' as any).mockImplementation(async (url: string) => {
        if (String(url).includes('/credits/pricing')) {
          return { ok: false, status: 503, text: async () => 'unavailable' } as any;
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ balance: 90 }),
        } as any;
      });

      mockSettings = makeSettings({ 'gateway.sms.ping.api_token': 'saved-balance-key' });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();
      const localService = module.get<CommunicationService>(CommunicationService);

      const result = await localService.getSmsBalance();

      expect(result).toMatchObject({
        success: true,
        balanceKes: 90,
        costPerSmsKes: 0.3,
        costSource: 'fallback',
        estimatedSmsAvailable: 300,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('reports a failed balance lookup instead of inventing numbers', async () => {
      jest.spyOn(globalThis, 'fetch' as any).mockResolvedValue({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ message: 'Unauthenticated.' }),
      } as any);

      mockSettings = makeSettings({ 'gateway.sms.ping.api_token': 'bad-key' });
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          CommunicationService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: SystemSettingsService, useValue: mockSettings },
        ],
      }).compile();
      const localService = module.get<CommunicationService>(CommunicationService);

      const result = await localService.getSmsBalance();

      expect(result).toMatchObject({ success: false, balanceKes: null, smsAvailable: null });
      expect(JSON.stringify(result)).not.toContain('bad-key');
    });
  });
});
