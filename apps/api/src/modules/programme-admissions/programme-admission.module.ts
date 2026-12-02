import { Module } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { CommunicationModule } from '../communication/communication.module';
import { ProgrammeAdmissionController } from './programme-admission.controller';
import { ProgrammeAdmissionPdfService } from './programme-admission-pdf.service';
import { ProgrammeAdmissionService } from './programme-admission.service';

@Module({
  imports: [CommunicationModule],
  controllers: [ProgrammeAdmissionController],
  providers: [ProgrammeAdmissionService, ProgrammeAdmissionPdfService, PrismaService],
  exports: [ProgrammeAdmissionService],
})
export class ProgrammeAdmissionModule {}
