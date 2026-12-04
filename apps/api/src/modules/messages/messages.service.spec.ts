import { SendMessageDto } from './dto/messages.dto';
import { MessagesService, messagePreview } from './messages.service';

function makePrisma() {
  return {
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    staffMessage: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
}

function makeCommunication() {
  return {
    notifyQuietly: jest.fn().mockResolvedValue(true),
  };
}

const me = { id: 'user-me', fullName: 'Ann Admin' };

describe('MessagesService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let communication: ReturnType<typeof makeCommunication>;
  let service: MessagesService;

  beforeEach(() => {
    prisma = makePrisma();
    communication = makeCommunication();
    service = new MessagesService(prisma as any, communication as any);
  });

  describe('contacts', () => {
    it('lists active colleagues by name and leaves the caller out', async () => {
      prisma.user.findMany.mockResolvedValue([
        { id: 'user-b', fullName: 'Benta Nurse', email: 'benta@calyvia.test', role: 'NURSE' },
        { id: 'user-me', fullName: 'Ann Admin', email: 'ann@calyvia.test', role: 'SUPER_ADMIN' },
        { id: 'user-a', fullName: 'Zoe Cleaner', email: 'zoe@calyvia.test', role: 'JANITOR' },
        { id: 'user-c', fullName: 'Carl Chef', email: 'carl@calyvia.test', role: 'CHEF' },
      ]);

      const contacts = await service.listContacts('user-me');

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { isActive: true, id: { not: 'user-me' } },
        orderBy: { fullName: 'asc' },
      });
      expect(contacts.map((c) => c.fullName)).toEqual(['Benta Nurse', 'Carl Chef', 'Zoe Cleaner']);
      expect(contacts.map((c) => c.id)).not.toContain('user-me');
    });
  });

  describe('sending', () => {
    it('stores the message and returns it as the caller’s own', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-them',
        fullName: 'Benta Nurse',
        phone: '+254712345678',
      });
      prisma.staffMessage.create.mockImplementation(({ data }: any) => ({
        id: 'msg-1',
        ...data,
        readAt: null,
        createdAt: '2026-12-04T10:00:00.000Z',
      }));

      const dto = { recipientId: 'user-them', body: '  The 4pm session moved.  ' } as SendMessageDto;
      const view = await service.sendMessage(me, dto);

      expect(prisma.staffMessage.create).toHaveBeenCalledWith({
        data: { senderId: 'user-me', recipientId: 'user-them', body: 'The 4pm session moved.' },
      });
      expect(view).toMatchObject({
        id: 'msg-1',
        senderId: 'user-me',
        recipientId: 'user-them',
        body: 'The 4pm session moved.',
        readAt: null,
        mine: true,
      });
    });

    it('notifies the recipient by SMS with a short single-line preview', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-them',
        fullName: 'Benta Nurse',
        phone: '0712345678',
      });
      prisma.staffMessage.create.mockImplementation(({ data }: any) => ({ id: 'msg-1', ...data }));

      const body = 'Line one\nLine two that keeps going on and on well past the preview limit\nLine three';
      await service.sendMessage(me, { recipientId: 'user-them', body } as SendMessageDto);

      expect(communication.notifyQuietly).toHaveBeenCalledTimes(1);
      const payload: any = (communication.notifyQuietly as jest.Mock).mock.calls[0][0];
      expect(payload.recipient).toBe('0712345678');
      expect(payload.templateKey).toBe('STAFF_MESSAGE');
      expect(payload.variables).toMatchObject({
        staff_name: 'Benta Nurse',
        sender_name: 'Ann Admin',
        facility: 'Calyvia Wellness Center',
      });
      const preview = String(payload.variables.preview);
      expect(preview).not.toMatch(/[\r\n]/);
      expect(preview.length).toBeLessThanOrEqual(60);
    });

    it('still stores the message when the SMS gateway fails', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-them',
        fullName: 'Benta Nurse',
        phone: '+254712345678',
      });
      prisma.staffMessage.create.mockImplementation(({ data }: any) => ({ id: 'msg-1', ...data }));
      communication.notifyQuietly.mockRejectedValue(new Error('gateway down'));

      const view = await service.sendMessage(me, {
        recipientId: 'user-them',
        body: 'Hello',
      } as SendMessageDto);

      expect(view.id).toBe('msg-1');
      expect(prisma.staffMessage.create).toHaveBeenCalledTimes(1);
    });

    it('rejects empty text, messaging yourself and unknown recipients', async () => {
      await expect(
        service.sendMessage(me, { recipientId: 'user-them', body: '   ' } as SendMessageDto),
      ).rejects.toThrow(/message text is required/i);

      await expect(
        service.sendMessage(me, { recipientId: 'user-me', body: 'Hi' } as SendMessageDto),
      ).rejects.toThrow(/yourself/i);

      prisma.user.findUnique.mockResolvedValue(null);
      await expect(
        service.sendMessage(me, { recipientId: 'ghost', body: 'Hi' } as SendMessageDto),
      ).rejects.toThrow(/recipient was not found/i);

      expect(prisma.staffMessage.create).not.toHaveBeenCalled();
    });
  });

  describe('thread', () => {
    it('returns both directions oldest last-sorted and marks their unread messages read', async () => {
      prisma.staffMessage.findMany.mockImplementation(({ where }: any) => {
        if (where.readAt === null) {
          // Unread messages from the colleague awaiting a read receipt.
          return Promise.resolve([
            { id: 'm2', senderId: 'user-them', recipientId: 'user-me', body: 'b2', readAt: null, createdAt: '2026-12-04T09:30:00.000Z' },
            { id: 'm4', senderId: 'user-them', recipientId: 'user-me', body: 'b4', readAt: null, createdAt: '2026-12-04T09:50:00.000Z' },
          ]);
        }
        if (where.senderId === 'user-me') {
          return Promise.resolve([
            { id: 'm3', senderId: 'user-me', recipientId: 'user-them', body: 'b3', readAt: null, createdAt: '2026-12-04T09:40:00.000Z' },
            { id: 'm1', senderId: 'user-me', recipientId: 'user-them', body: 'b1', readAt: null, createdAt: '2026-12-04T09:20:00.000Z' },
          ]);
        }
        return Promise.resolve([
          { id: 'm4', senderId: 'user-them', recipientId: 'user-me', body: 'b4', readAt: null, createdAt: '2026-12-04T09:50:00.000Z' },
          { id: 'm2', senderId: 'user-them', recipientId: 'user-me', body: 'b2', readAt: null, createdAt: '2026-12-04T09:30:00.000Z' },
        ]);
      });
      prisma.staffMessage.update.mockImplementation(({ where, data }: any) => ({ id: where.id, ...data }));

      const thread = await service.getThread('user-me', 'user-them');

      expect(thread.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
      expect(thread.map((m) => m.mine)).toEqual([true, false, true, false]);
    });

    it('marks only the colleague’s unread messages as read', async () => {
      prisma.staffMessage.findMany.mockImplementation(({ where }: any) => {
        if (where.readAt === null) {
          return Promise.resolve([
            { id: 'm2', senderId: 'user-them', recipientId: 'user-me', body: 'b2', readAt: null, createdAt: '2026-12-04T09:30:00.000Z' },
          ]);
        }
        return Promise.resolve([]);
      });
      prisma.staffMessage.update.mockImplementation(({ where, data }: any) => ({ id: where.id, ...data }));

      await service.getThread('user-me', 'user-them');

      expect(prisma.staffMessage.findMany).toHaveBeenCalledWith({
        where: { senderId: 'user-them', recipientId: 'user-me', readAt: null },
      });
      expect(prisma.staffMessage.update).toHaveBeenCalledTimes(1);
      expect(prisma.staffMessage.update).toHaveBeenCalledWith({
        where: { id: 'm2' },
        data: { readAt: expect.any(String) },
      });
      expect(prisma.staffMessage.update).not.toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'm1' } }),
      );
    });
  });

  describe('unread counts', () => {
    it('counts unread messages per sender and totals them', async () => {
      prisma.staffMessage.findMany.mockResolvedValue([
        { id: 'm1', senderId: 'user-a', recipientId: 'user-me', readAt: null },
        { id: 'm2', senderId: 'user-b', recipientId: 'user-me', readAt: null },
        { id: 'm3', senderId: 'user-a', recipientId: 'user-me', readAt: null },
      ]);

      const unread = await service.getUnread('user-me');

      expect(prisma.staffMessage.findMany).toHaveBeenCalledWith({
        where: { recipientId: 'user-me', readAt: null },
      });
      expect(unread).toEqual({ total: 3, bySender: { 'user-a': 2, 'user-b': 1 } });
    });

    it('reports zero when nothing is unread', async () => {
      prisma.staffMessage.findMany.mockResolvedValue([]);
      await expect(service.getUnread('user-me')).resolves.toEqual({ total: 0, bySender: {} });
    });
  });

  describe('messagePreview', () => {
    it('strips newlines and caps the length', () => {
      expect(messagePreview('one\ntwo   three')).toBe('one two three');
      expect(messagePreview('x'.repeat(100)).length).toBe(60);
    });
  });
});
