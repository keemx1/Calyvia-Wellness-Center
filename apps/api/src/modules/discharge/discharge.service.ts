import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { WorkforceNotificationService } from '../workforce/workforce-notification.service';
import { PatientStatus, UserRole } from '@calyvia/shared';

const FACILITY_NAME = 'Calyvia Wellness Center';
const FACILITY_PHONE = '+254700534306';

export interface ProcessDischargeDto {
  patientId: string;
  medicalSummary: string;
  familyBriefingNotes?: string;
  signedByDoctor: string;
  relapseRiskLevel?: string;
  /**
   * Whether the family agreed to aftercare. The plan is only made when they
   * did: a discharge that ends in no follow-up should not leave behind a plan
   * nobody agreed to.
   */
  aftercareAgreed?: boolean;
  counsellorInCharge?: string;
  supportGroupDetails?: string;
}

@Injectable()
export class DischargeService {
  private readonly logger = new Logger(DischargeService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private communication?: CommunicationService,
    @Optional() private notifications?: WorkforceNotificationService,
  ) {}

  async processDischarge(dto: ProcessDischargeDto) {
    try {
      if (this.prisma && this.prisma.dischargeRecord) {
        const aftercareAgreed = dto.aftercareAgreed === true;
        const discharge = await this.prisma.$transaction(async (tx) => {
          const record = await tx.dischargeRecord.create({
            data: {
              patientId: dto.patientId,
              medicalSummary: dto.medicalSummary,
              familyBriefingNotes: dto.familyBriefingNotes || null,
              signedByDoctor: dto.signedByDoctor,
              clinicalClearance: true,
              financialClearance: true,
            },
          });

          // A plan is made only where the family agreed to one. A discharge
          // without follow-up must not leave behind a plan nobody accepted.
          if (aftercareAgreed) {
            await tx.aftercarePlan.create({
              data: {
                patientId: dto.patientId,
                dischargeRecordId: record.id,
                planStartDate: new Date(),
                counsellorInCharge: dto.counsellorInCharge || 'Counsellor Samuel Kioko',
                relapseRiskLevel: dto.relapseRiskLevel || 'MODERATE',
                supportGroupDetails:
                  dto.supportGroupDetails || 'Calyvia Alumni Fellowship (Thursdays 18:00)',
              },
            });
          }

          // Mark patient status as DISCHARGED
          await tx.patient.update({
            where: { id: dto.patientId },
            data: { status: PatientStatus.DISCHARGED },
          });

          return record;
        });

        await this.sendDischargeSummary(dto.patientId);
        // A notification that cannot be sent must never undo a discharge that
        // has already been made.
        try {
          await this.notifyDischarge(dto.patientId, aftercareAgreed, dto);
        } catch (err: any) {
          this.logger.warn(`Discharge notice failed: ${err?.message || 'unknown error'}`);
        }
        return discharge;
      }
      throw new Error('Database service unavailable');
    } catch (err: any) {
      throw new Error(`Failed to process discharge: ${err.message}`);
    }
  }

  /**
   * Tells the accountable officers a client has been discharged, and whether
   * aftercare was agreed. A discharge with no follow-up is the one they most
   * need to see, so it is stated plainly rather than left to be inferred from
   * the absence of a plan.
   */
  private async notifyDischarge(
    patientId: string,
    aftercareAgreed: boolean,
    dto: ProcessDischargeDto,
  ): Promise<void> {
    if (!this.notifications?.notifyRoles) return;
    const patient = this.prisma?.patient?.findUnique
      ? await this.prisma.patient.findUnique({ where: { id: patientId } })
      : null;
    const name = patient
      ? `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || 'A client'
      : 'A client';

    const aftercare = aftercareAgreed
      ? `Aftercare agreed${dto.counsellorInCharge ? ` with ${dto.counsellorInCharge}` : ''}.`
      : 'No aftercare agreed - the client leaves without a follow-up plan.';

    await this.notifications.notifyRoles(
      [UserRole.SUPER_ADMIN, UserRole.DIRECTOR],
      `Discharge recorded for ${name} at ${FACILITY_NAME}, signed off by ${dto.signedByDoctor}. ${aftercare}`,
    );
  }

  /** Confirms the discharge to the family. Never blocks the discharge record. */
  private async sendDischargeSummary(patientId: string) {
    if (!this.communication?.notifyQuietly) return;
    const patient = this.prisma?.patient?.findUnique
      ? await this.prisma.patient.findUnique({ where: { id: patientId } })
      : null;
    const phone = String(patient?.phone ?? '').trim();
    if (!phone) return;

    await this.communication.notifyQuietly({
      recipient: phone,
      templateKey: 'DISCHARGE_SUMMARY',
      recipientType: 'PATIENT',
      patientId,
      patientName: patient?.firstName || 'your family',
      variables: {
        patient_name: patient?.firstName || 'Client',
        facility: FACILITY_NAME,
        date: new Date().toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        phone: FACILITY_PHONE,
      },
    });
  }

  async getDischarges() {
    try {
      if (this.prisma && this.prisma.dischargeRecord) {
        return await this.prisma.dischargeRecord.findMany({
          include: { patient: true, aftercarePlan: true },
          orderBy: { dischargeDate: 'desc' },
        });
      }
    } catch (err) {
      console.warn('Discharge records fetch error:', err);
    }
    return [];
  }
}
