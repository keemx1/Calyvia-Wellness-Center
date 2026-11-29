import { Body, Controller, Get, Param, Post, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { UserRole } from '@calyvia/shared';

import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ClinicalFormService } from './clinical-form.service';
import { CreateClinicalFormDto } from './dto/clinical-form.dto';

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

@ApiTags('03b. Patient Clinical Forms')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class ClinicalFormController {
  constructor(private readonly clinicalFormService: ClinicalFormService) {}

  @Post('clinical-forms')
  @Roles(...WRITE_ROLES)
  @AuditLog({ action: 'CREATE_CLINICAL_FORM', resource: 'PATIENT' })
  @ApiOperation({ summary: 'Save a completed clinical form and generate its filled PDF' })
  async create(@Body() dto: CreateClinicalFormDto, @CurrentUser('id') userId: string) {
    return this.clinicalFormService.create(dto, { userId });
  }

  @Get('patients/:patientId/clinical-forms')
  @Roles(...READ_ROLES)
  @AuditLog({ action: 'VIEW_PATIENT_CLINICAL_FORMS', resource: 'PATIENT' })
  @ApiOperation({ summary: 'List clinical forms saved for a patient' })
  async listForPatient(@Param('patientId') patientId: string) {
    return this.clinicalFormService.listForPatient(patientId);
  }

  @Get('clinical-forms/:id/pdf')
  @Roles(...READ_ROLES)
  @AuditLog({ action: 'DOWNLOAD_CLINICAL_FORM_PDF', resource: 'PATIENT' })
  @ApiOperation({ summary: 'Download a completed clinical form PDF' })
  async download(@Param('id') id: string, @Res() res: Response) {
    const { bytes, fileName } = await this.clinicalFormService.getPdf(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Content-Length': String(bytes.byteLength),
    });
    res.send(Buffer.from(bytes));
  }
}
