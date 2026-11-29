import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { UserRole } from '@calyvia/shared';

import { PrismaService } from '../../database/prisma.service';
import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateIntakeFormDto } from './dto/intake-form.dto';
import { IntakeService } from './intake.service';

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

@ApiTags('03. Admission Intake Forms')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class IntakeController {
  constructor(
    private readonly intakeService: IntakeService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('intake-forms')
  @Roles(
    UserRole.SUPER_ADMIN,
    UserRole.FACILITY_ADMIN,
    UserRole.ADMISSIONS_FRONT_DESK,
    UserRole.MEDICAL_DIRECTOR,
  )
  @AuditLog({ action: 'CREATE_ADMISSION_INTAKE_FORM', resource: 'PATIENT' })
  @ApiOperation({ summary: 'Save a completed admission intake form and generate its PDF' })
  async create(@Body() dto: CreateIntakeFormDto, @CurrentUser('id') userId: string) {
    const admission = dto.admissionId
      ? await this.prisma.admission.findUnique({ where: { id: dto.admissionId } })
      : null;
    return this.intakeService.create(dto, { admission, userId });
  }

  @Get('patients/:patientId/intake-forms')
  @Roles(...READ_ROLES)
  @AuditLog({ action: 'VIEW_PATIENT_INTAKE_FORMS', resource: 'PATIENT' })
  @ApiOperation({ summary: 'List admission intake forms saved for a patient' })
  async listForPatient(@Param('patientId') patientId: string) {
    return this.intakeService.listForPatient(patientId);
  }

  @Get('intake-forms/:id/pdf')
  @Roles(...READ_ROLES)
  @AuditLog({ action: 'DOWNLOAD_INTAKE_FORM_PDF', resource: 'PATIENT' })
  @ApiOperation({ summary: 'Download a completed admission intake form PDF' })
  async download(@Param('id') id: string, @Res() res: Response) {
    const { bytes, fileName } = await this.intakeService.getPdf(id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Content-Length': String(bytes.byteLength),
    });
    res.send(Buffer.from(bytes));
  }
}
