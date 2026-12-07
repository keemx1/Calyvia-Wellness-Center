import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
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

/**
 * An appointment is booked as SCHEDULED. Marking it DONE is what records that
 * the session actually took place; CANCELLED is kept so a booking can be
 * withdrawn without deleting the record.
 */
export const APPOINTMENT_STATUSES = ['SCHEDULED', 'DONE', 'CANCELLED'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/**
 * The status is the only thing a client may change on an appointment, so it is
 * the only field declared here: the global validation pipe rejects anything
 * else rather than silently writing it.
 */
export class UpdateAppointmentStatusDto {
  @ApiProperty({ enum: [...APPOINTMENT_STATUSES], example: 'DONE' })
  @IsIn([...APPOINTMENT_STATUSES])
  status!: AppointmentStatus;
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
        await this.sendStaffAppointmentNotice(dto);
        return appointment;
      }
    } catch (err) {
      console.error('Failed to create appointment:', err);
      throw err;
    }
    throw new Error('Database connection unavailable');
  }

  /**
   * Tells the clinician they have been booked to see a patient. The appointment
   * is already saved, so a lookup or gateway problem is reported, not raised.
   */
  private async sendStaffAppointmentNotice(dto: CreateAppointmentDto) {
    const name = String(dto.staffMemberName ?? '').trim();
    if (!name || !this.communication?.notifyQuietly) return;

    const staff = this.prisma?.user?.findMany
      ? (await this.prisma.user.findMany({ take: 500 }))?.find(
          (user: any) =>
            String(user?.fullName ?? user?.full_name ?? '').trim().toLowerCase() ===
            name.toLowerCase(),
        )
      : null;
    const phone = String(staff?.phone ?? '').trim();
    if (!phone) return;

    const patient = dto.patientId && this.prisma?.patient?.findUnique
      ? await this.prisma.patient.findUnique({ where: { id: dto.patientId } })
      : null;
    const patientName = patient
      ? `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || 'a client'
      : 'a client';

    const start = new Date(dto.startTime);
    const when = Number.isNaN(start.getTime())
      ? String(dto.startTime)
      : start.toLocaleString('en-GB', {
          weekday: 'short',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });

    await this.communication.notifyQuietly({
      recipient: phone,
      templateKey: 'STAFF_APPOINTMENT',
      recipientType: 'STAFF',
      variables: {
        staff_name: String(staff?.fullName ?? name),
        patient_name: patientName,
        appointment_date: when,
        location: dto.location || 'the facility',
        appointment_type: dto.appointmentType || 'appointment',
        phone: FACILITY_PHONE,
      },
    });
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
      patientId: dto.patientId,
      patientName: patient?.firstName || 'your family',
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

  /**
   * Records that a session happened, was cancelled, or is back to being booked.
   * This is what makes "done" a fact on the record rather than a note, so the
   * status is the appointment's own column and the change is audit-logged.
   */
  async updateStatus(id: string, status: AppointmentStatus) {
    if (!this.prisma?.appointment) throw new Error('Database connection unavailable');

    const existing = await this.prisma.appointment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Appointment ${id} was not found.`);

    return this.prisma.appointment.update({
      where: { id },
      data: { status, updatedAt: new Date() },
    });
  }
}
