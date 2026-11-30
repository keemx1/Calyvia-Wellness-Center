import { Module } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { ProgrammeAdmissionController } from './programme-admission.controller';
import { ProgrammeAdmissionPdfService } from './programme-admission-pdf.service';
import { ProgrammeAdmissionService } from './programme-admission.service';

@Module({
  controllers: [ProgrammeAdmissionController],
  providers: [ProgrammeAdmissionService, ProgrammeAdmissionPdfService, PrismaService],
  exports: [ProgrammeAdmissionService],
})
export class ProgrammeAdmissionModule {}
