import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { PatientStatus } from '@calyvia/shared';

const FACILITY_NAME = 'Calyvia Wellness Center';
const FACILITY_PHONE = '+254700534306';

export interface ProcessDischargeDto {
  patientId: string;
  medicalSummary: string;
  familyBriefingNotes?: string;
  signedByDoctor: string;
  relapseRiskLevel?: string;
}

@Injectable()
export class DischargeService {
  constructor(
    private prisma: PrismaService,
    @Optional() private communication?: CommunicationService,
  ) {}

  async processDischarge(dto: ProcessDischargeDto) {
    try {
      if (this.prisma && this.prisma.dischargeRecord) {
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

          // Create structured 90-day aftercare plan automatically
          await tx.aftercarePlan.create({
            data: {
              patientId: dto.patientId,
              dischargeRecordId: record.id,
              planStartDate: new Date(),
              counsellorInCharge: 'Counsellor Samuel Kioko',
              relapseRiskLevel: dto.relapseRiskLevel || 'MODERATE',
              supportGroupDetails: 'Calyvia Alumni Fellowship (Thursdays 18:00)',
            },
          });

          // Mark patient status as DISCHARGED
          await tx.patient.update({
            where: { id: dto.patientId },
            data: { status: PatientStatus.DISCHARGED },
          });

          return record;
        });

        await this.sendDischargeSummary(dto.patientId);
        return discharge;
      }
      throw new Error('Database service unavailable');
    } catch (err: any) {
      throw new Error(`Failed to process discharge: ${err.message}`);
    }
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
