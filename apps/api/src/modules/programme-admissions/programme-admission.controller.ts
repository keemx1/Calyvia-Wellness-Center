import { Body, Controller, Get, Param, Post, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { UserRole } from '@calyvia/shared';

import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateProgrammeAdmissionDto } from './dto/programme-admission.dto';
import { ProgrammeAdmissionService } from './programme-admission.service';

const READ_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.FACILITY_ADMIN,
  UserRole.MEDICAL_DIRECTOR,
  UserRole.ADMISSIONS_FRONT_DESK,
  UserRole.DOCTOR_PSYCHIATRIST,
  UserRole.NURSE,
  UserRole.COUNSELLOR,
  UserRole.MANAGEMENT_EXECUTIVE,
];

const WRITE_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.FACILITY_ADMIN,
  UserRole.MEDICAL_DIRECTOR,
  UserRole.ADMISSIONS_FRONT_DESK,
  UserRole.DOCTOR_PSYCHIATRIST,
  UserRole.NURSE,
  UserRole.COUNSELLOR,
];

@ApiTags('03c. Programme Admission Forms')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class ProgrammeAdmissionController {
  constructor(private readonly service: ProgrammeAdmissionService) {}

  @Post('programme-admissions')
  @Roles(...WRITE_ROLES)
  @AuditLog({ action: 'CREATE_PROGRAMME_ADMISSION_FORMS', resource: 'PATIENT' })
  @ApiOperation({ summary: 'Save a completed programme admission step bundle and generate PDFs' })
  async create(@Body() dto: CreateProgrammeAdmissionDto, @CurrentUser('id') userId: string) {
    return this.service.create(dto, { userId });
  }

  @Get('patients/:patientId/programme-admissions')
  @Roles(...READ_ROLES)
  @AuditLog({ action: 'VIEW_PATIENT_PROGRAMME_ADMISSIONS', resource: 'PATIENT' })
  @ApiOperation({ summary: 'List programme admission documents saved for a patient' })
  async listForPatient(@Param('patientId') patientId: string) {
    return this.service.listForPatient(patientId);
  }

  @Get('programme-admissions/:id/pdf')
  @Roles(...READ_ROLES)
  @AuditLog({ action: 'DOWNLOAD_PROGRAMME_ADMISSION_PDF', resource: 'PATIENT' })
  @ApiOperation({ summary: 'Download a completed programme admission form PDF' })
  async download(@Param('id') id: string, @Res() res: Response) {
    const { bytes, fileName } = await this.service.getPdf(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Content-Length': String(bytes.byteLength),
    });
    res.send(Buffer.from(bytes));
  }
}
