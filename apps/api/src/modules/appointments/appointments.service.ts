import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';

const FACILITY_NAME = 'Calyvia Wellness Center';
const FACILITY_PHONE = '+254700534306';

export interface CreateAppointmentDto {
  title: string;
  patientId?: string;
  staffMemberName: string;
  appointmentType: string;
  startTime: string;
  endTime: string;
  location: string;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private prisma: PrismaService,
    @Optional() private communication?: CommunicationService,
  ) {}

  async createAppointment(dto: CreateAppointmentDto) {
    try {
      if (this.prisma && this.prisma.appointment) {
        const appointment = await this.prisma.appointment.create({
          data: {
            title: dto.title,
            patientId: dto.patientId || null,
            staffMemberName: dto.staffMemberName,
            appointmentType: dto.appointmentType,
            startTime: new Date(dto.startTime),
            endTime: new Date(dto.endTime),
            location: dto.location,
          },
        });
        await this.sendAppointmentReminder(dto);
        return appointment;
      }
    } catch (err) {
      console.error('Failed to create appointment:', err);
      throw err;
    }
    throw new Error('Database connection unavailable');
  }

  /** Reminds the patient when the appointment is booked. Never fails the booking. */
  private async sendAppointmentReminder(dto: CreateAppointmentDto) {
    if (!dto.patientId || !this.communication?.notifyQuietly) return;
    const patient = this.prisma?.patient?.findUnique
      ? await this.prisma.patient.findUnique({ where: { id: dto.patientId } })
      : null;
    const phone = String(patient?.phone ?? '').trim();
    if (!phone) return;

    const start = new Date(dto.startTime);
    const when = Number.isNaN(start.getTime())
      ? String(dto.startTime)
      : start.toLocaleString('en-GB', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

    await this.communication.notifyQuietly({
      recipient: phone,
      templateKey: 'APPOINTMENT_REMINDER',
      recipientType: 'PATIENT',
      variables: {
        patient_name: patient?.firstName || 'Client',
        facility: FACILITY_NAME,
        appointment_date: when,
        phone: FACILITY_PHONE,
      },
    });
  }

  async getUpcomingAppointments() {
    try {
      if (this.prisma && this.prisma.appointment) {
        return await this.prisma.appointment.findMany({
          orderBy: { startTime: 'asc' },
        });
      }
    } catch (err) {
      console.warn('Appointments fetch error:', err);
    }
    return [];
  }
}
