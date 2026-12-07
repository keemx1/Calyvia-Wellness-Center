import { Injectable, BadRequestException, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';

const FACILITY_NAME = 'Calyvia Wellness Center';
const FACILITY_PHONE = '+254700534306';

export interface RecordCheckinDto {
  aftercarePlanId: string;
  cadenceDay: number; // 7, 14, 30, 60, 90
  contactMethod: string; // PHONE_CALL, WHATSAPP, IN_PERSON
  sobrietyStatus: string; // SOBER, RELAPSED, STRUGGLING
  notes: string;
}

@Injectable()
export class AftercareService {
  constructor(
    private prisma: PrismaService,
    @Optional() private communication?: CommunicationService,
  ) {}

  async recordCheckin(dto: RecordCheckinDto) {
    try {
      if (this.prisma && this.prisma.aftercareCheckin) {
        return await this.prisma.aftercareCheckin.create({
          data: {
            aftercarePlanId: dto.aftercarePlanId,
            cadenceDay: dto.cadenceDay,
            contactMethod: dto.contactMethod,
            sobrietyStatus: dto.sobrietyStatus,
            notes: dto.notes,
          },
        });
      }
      throw new Error('Database service unavailable');
    } catch (err: any) {
      throw new Error(`Failed to record checkin: ${err.message}`);
    }
  }

  /**
   * Sends the client their scheduled aftercare check-in, asking for a 1-5
   * self-rating. Staff trigger it so the outreach follows their call schedule.
   */
  async sendCheckinReminder(planId: string) {
    if (!this.communication) {
      throw new BadRequestException('Messaging is unavailable, so no check-in could be sent.');
    }
    const plan = this.prisma?.aftercarePlan?.findUnique
      ? await this.prisma.aftercarePlan.findUnique({
          where: { id: planId },
          include: { patient: true },
        })
      : null;
    if (!plan) throw new NotFoundException(`Aftercare plan ${planId} not found.`);

    const patient = plan.patient ?? (this.prisma?.patient?.findUnique
      ? await this.prisma.patient.findUnique({ where: { id: plan.patientId } })
      : null);
    const phone = String(patient?.phone ?? '').trim();
    if (!phone) {
      throw new BadRequestException('This client has no phone number on file for a check-in.');
    }

    const sent = await this.communication.sendMessage({
      recipient: phone,
      channel: 'SMS' as any,
      templateKey: 'AFTERCARE_CHECKIN',
      recipientType: 'PATIENT',
      patientId: plan.patientId,
      patientName: patient?.firstName || 'your family',
      variables: {
        patient_name: patient?.firstName || 'Client',
        facility: FACILITY_NAME,
        phone: FACILITY_PHONE,
        staff_name: plan.counsellorInCharge || 'your counsellor',
      },
    });

    return { success: true, planId, recipient: phone, status: sent?.status || 'SENT' };
  }

  async getActivePlans() {
    try {
      if (this.prisma && this.prisma.aftercarePlan) {
        return await this.prisma.aftercarePlan.findMany({
          include: { patient: true, checkins: true },
          orderBy: { planStartDate: 'desc' },
        });
      }
    } catch (err) {
      console.warn('Aftercare plans fetch error:', err);
    }
    return [];
  }
}
