import { Module } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { CommunicationModule } from '../communication/communication.module';
import { ClinicalFormController } from './clinical-form.controller';
import { ClinicalFormPdfService } from './clinical-form-pdf.service';
import { ClinicalFormService } from './clinical-form.service';

@Module({
  imports: [CommunicationModule],
  controllers: [ClinicalFormController],
  providers: [ClinicalFormService, ClinicalFormPdfService, PrismaService],
  exports: [ClinicalFormService],
})
export class ClinicalFormModule {}
