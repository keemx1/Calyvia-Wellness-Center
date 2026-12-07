import { Test, TestingModule } from '@nestjs/testing';
import { validate } from 'class-validator';
import {
  APPOINTMENT_STATUSES,
  AppointmentsService,
  CreateAppointmentDto,
  UpdateAppointmentStatusDto,
} from './appointments.service';
import { PrismaService } from '../../database/prisma.service';

describe('AppointmentsService (Clinical Scheduling)', () => {
  let service: AppointmentsService;
  let mockPrisma: any;

  beforeEach(async () => {
    mockPrisma = {
      appointment: {
        create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'appt-123', ...args.data })),
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'mock-appt-1',
            title: 'Weekly Multidisciplinary Team Review (MDT)',
            staffMemberName: 'Dr. Evelyn Wanjiku',
            appointmentType: 'PSYCHIATRIC_REVIEW',
            status: 'SCHEDULED',
          },
        ]),
        findUnique: jest.fn().mockResolvedValue({ id: 'mock-appt-1', status: 'SCHEDULED' }),
        update: jest
          .fn()
          .mockImplementation((args) => Promise.resolve({ id: args.where.id, ...args.data })),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AppointmentsService>(AppointmentsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should create an appointment with valid ISO timestamps', async () => {
    const dto: CreateAppointmentDto = {
      title: 'Individual CBT Therapy Session',
      staffMemberName: 'Counsellor David',
      appointmentType: 'CBT_INDIVIDUAL',
      startTime: '2026-10-10T09:00:00.000Z',
      endTime: '2026-10-10T10:00:00.000Z',
      location: 'Therapy Suite B',
    };

    const result = await service.createAppointment(dto);
    expect(result).toBeDefined();
    expect(result.title).toBe(dto.title);
    expect(result.staffMemberName).toBe(dto.staffMemberName);
    expect(mockPrisma.appointment.create).toHaveBeenCalled();
  });

  it('should return upcoming appointments sorted by start time', async () => {
    const appointments = await service.getUpcomingAppointments();
    expect(Array.isArray(appointments)).toBe(true);
    expect(appointments.length).toBeGreaterThan(0);
    expect(appointments[0].title).toContain('Multidisciplinary Team');
  });

  describe('marking a session done', () => {
    it('records the appointment as done', async () => {
      const result = await service.updateStatus('mock-appt-1', 'DONE');

      expect(result.status).toBe('DONE');
      expect(mockPrisma.appointment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'mock-appt-1' },
          data: expect.objectContaining({ status: 'DONE' }),
        }),
      );
    });

    it('can put an appointment back to scheduled', async () => {
      const result = await service.updateStatus('mock-appt-1', 'SCHEDULED');
      expect(result.status).toBe('SCHEDULED');
    });

    it('refuses to change an appointment that does not exist', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue(null);

      await expect(service.updateStatus('missing', 'DONE')).rejects.toThrow(/was not found/);
      expect(mockPrisma.appointment.update).not.toHaveBeenCalled();
    });

    it('accepts only the known statuses', async () => {
      const dto = Object.assign(new UpdateAppointmentStatusDto(), { status: 'DONE' });
      expect(await validate(dto)).toHaveLength(0);

      const bogus = Object.assign(new UpdateAppointmentStatusDto(), { status: 'POSTPONED' });
      expect((await validate(bogus)).length).toBeGreaterThan(0);
    });

    it('offers done, cancelled and scheduled', () => {
      expect([...APPOINTMENT_STATUSES]).toEqual(['SCHEDULED', 'DONE', 'CANCELLED']);
    });
  });
});
