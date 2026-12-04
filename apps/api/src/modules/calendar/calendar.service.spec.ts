import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CalendarService } from './calendar.service';
import { CreateCalendarEventDto, UpdateCalendarEventDto } from './dto/calendar.dto';

function makePrisma() {
  return {
    calendarEvent: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn().mockResolvedValue(null),
    },
  };
}

describe('CalendarService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: CalendarService;

  beforeEach(() => {
    prisma = makePrisma();
    service = new CalendarService(prisma as any);
  });

  describe('create', () => {
    it('creates an event for the signed-in user on the given day', async () => {
      prisma.calendarEvent.create.mockImplementation(({ data }: any) => ({ id: 'ev-1', ...data }));

      const created = await service.createEvent('user-1', {
        title: '  Family session in Room 2  ',
        notes: 'Bring the signed consent form.',
        eventDate: '2026-12-14',
        startTime: '14:00',
        endTime: '15:00',
        category: 'Family',
      } as CreateCalendarEventDto);

      expect(prisma.calendarEvent.create).toHaveBeenCalledWith({
        data: {
          title: 'Family session in Room 2',
          notes: 'Bring the signed consent form.',
          eventDate: '2026-12-14',
          startTime: '14:00',
          endTime: '15:00',
          category: 'Family',
          createdBy: 'user-1',
        },
      });
      expect(created.id).toBe('ev-1');
    });

    it('stores blank optional fields as null and rejects an end time before the start time', async () => {
      prisma.calendarEvent.create.mockImplementation(({ data }: any) => ({ id: 'ev-2', ...data }));

      await service.createEvent('user-1', {
        title: 'Weekly requisition',
        eventDate: '2026-12-17',
      } as CreateCalendarEventDto);

      expect(prisma.calendarEvent.create).toHaveBeenCalledWith({
        data: {
          title: 'Weekly requisition',
          notes: null,
          eventDate: '2026-12-17',
          startTime: null,
          endTime: null,
          category: null,
          createdBy: 'user-1',
        },
      });

      await expect(
        service.createEvent('user-1', {
          title: 'Overlap',
          eventDate: '2026-12-17',
          startTime: '15:00',
          endTime: '14:00',
        } as CreateCalendarEventDto),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('range filtering', () => {
    it('queries the requested inclusive date range ordered by day and time', async () => {
      prisma.calendarEvent.findMany.mockResolvedValue([{ id: 'ev-1', eventDate: '2026-12-14' }]);

      const rows = await service.listEvents('2026-12-01', '2026-12-31');

      expect(prisma.calendarEvent.findMany).toHaveBeenCalledWith({
        where: { eventDate: { gte: '2026-12-01', lte: '2026-12-31' } },
        orderBy: { eventDate: 'asc', startTime: 'asc' },
      });
      expect(rows).toEqual([{ id: 'ev-1', eventDate: '2026-12-14' }]);
    });

    it('defaults to the current month when no range is given', async () => {
      await service.listEvents();

      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      const lastDay = new Date(year, month, 0).getDate();
      const pad = (value: number) => String(value).padStart(2, '0');

      expect(prisma.calendarEvent.findMany).toHaveBeenCalledWith({
        where: {
          eventDate: {
            gte: `${year}-${pad(month)}-01`,
            lte: `${year}-${pad(month)}-${pad(lastDay)}`,
          },
        },
        orderBy: { eventDate: 'asc', startTime: 'asc' },
      });
    });

    it('rejects a range that ends before it starts', async () => {
      await expect(service.listEvents('2026-12-31', '2026-12-01')).rejects.toThrow(BadRequestException);
      expect(prisma.calendarEvent.findMany).not.toHaveBeenCalled();
    });
  });

  describe('update and delete', () => {
    it('updates only the fields that were sent', async () => {
      prisma.calendarEvent.findUnique.mockResolvedValue({
        id: 'ev-1',
        title: 'Family session',
        eventDate: '2026-12-14',
        startTime: '14:00',
        endTime: null,
      });
      prisma.calendarEvent.update.mockImplementation(({ data }: any) => ({ id: 'ev-1', ...data }));

      const updated = await service.updateEvent('ev-1', {
        title: '  Family session in Room 2  ',
        endTime: '15:00',
      } as UpdateCalendarEventDto);

      const call = prisma.calendarEvent.update.mock.calls[0][0];
      expect(call.where).toEqual({ id: 'ev-1' });
      expect(call.data.title).toBe('Family session in Room 2');
      expect(call.data.endTime).toBe('15:00');
      expect(call.data).not.toHaveProperty('notes');
      expect(updated.title).toBe('Family session in Room 2');
    });

    it('reports a missing event and confirms deletions', async () => {
      await expect(
        service.updateEvent('missing', { title: 'x' } as UpdateCalendarEventDto),
      ).rejects.toThrow(NotFoundException);
      await expect(service.deleteEvent('missing')).rejects.toThrow(NotFoundException);

      prisma.calendarEvent.findUnique.mockResolvedValue({ id: 'ev-9' });
      prisma.calendarEvent.delete.mockResolvedValue({ id: 'ev-9' });

      const result = await service.deleteEvent('ev-9');
      expect(prisma.calendarEvent.delete).toHaveBeenCalledWith({ where: { id: 'ev-9' } });
      expect(result).toEqual({ success: true, id: 'ev-9' });
    });
  });
});
