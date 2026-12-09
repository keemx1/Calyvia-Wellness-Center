import { Injectable, BadRequestException, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { IncidentSeverity, UserRole } from '@calyvia/shared';
import { WorkforceNotificationService } from '../workforce/workforce-notification.service';

const FACILITY_NAME = 'Calyvia Wellness Center';

export interface CreateIncidentDto {
  patientId?: string;
  severity: IncidentSeverity;
  category: string; // ABSCONDING, MEDICAL_EMERGENCY, CONTRABAND, SELF_HARM_ATTEMPT
  description: string;
  immediateAction: string;
  reportedBy: string;
}

@Injectable()
export class IncidentsService {
  private readonly logger = new Logger(IncidentsService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private notifications?: WorkforceNotificationService,
  ) {}

  private generateIncidentNumber(): string {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `INC-${new Date().getFullYear()}-${rand}`;
  }

  async reportIncident(dto: CreateIncidentDto) {
    if (!dto.description || !dto.category || !dto.severity) {
      throw new BadRequestException('Incident category, severity, and description are required.');
    }

    const incNumber = this.generateIncidentNumber();

    let incident: any;
    try {
      if (this.prisma && this.prisma.incidentReport) {
        incident = await this.prisma.incidentReport.create({
          data: {
            incidentNumber: incNumber,
            patientId: dto.patientId || null,
            severity: dto.severity as any,
            category: dto.category,
            description: dto.description.trim(),
            immediateAction: dto.immediateAction?.trim() || 'Immediate nursing & security evaluation',
            reportedBy: dto.reportedBy || 'Staff Member',
          },
        });
      } else {
        throw new Error('Database connection unavailable');
      }
    } catch (err: any) {
      throw new BadRequestException(`Failed to report incident: ${err.message || 'Database error'}`);
    }

    // Any staff member may report an incident, so the Director is alerted at
    // once. The report is already saved: a gateway problem is logged, not raised.
    await this.alertDirector(incident, dto);
    return incident;
  }

  private async alertDirector(incident: any, dto: CreateIncidentDto) {
    if (!this.notifications?.notifyRolesTemplate) return;
    const number = incident?.incidentNumber ?? incident?.incident_number ?? '';
    const severity = String(dto.severity || '').toUpperCase();
    try {
      // The wording is the CRITICAL_EVENT_ALERT message format, not text written
      // into the code: an operator who edits that format changes what these
      // alerts say, on the next alert.
      await this.notifications.notifyRolesTemplate(
        [UserRole.SUPER_ADMIN, UserRole.DIRECTOR],
        'CRITICAL_EVENT_ALERT',
        {
          facility: FACILITY_NAME,
          summary: `Incident ${number} (${severity}): ${dto.category} - ${dto.description.trim().slice(0, 120)}`,
          staff_name: dto.reportedBy || 'Staff Member',
          staff_role: 'Incident reporter',
          time: new Date().toLocaleString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      );
    } catch (err: any) {
      this.logger.warn(`Director alert for incident ${number} failed: ${err?.message || err}`);
    }
  }

  async getIncidents() {
    try {
      if (this.prisma && this.prisma.incidentReport) {
        return await this.prisma.incidentReport.findMany({
          orderBy: { incidentNumber: 'desc' },
        });
      }
    } catch (err) {
      console.warn('Incident reports fetch error:', err);
    }
    return [];
  }
}
