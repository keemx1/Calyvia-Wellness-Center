import { Module } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { IntakeController } from './intake.controller';
import { IntakePdfService } from './intake-pdf.service';
import { IntakeService } from './intake.service';

@Module({
  controllers: [IntakeController],
  providers: [IntakeService, IntakePdfService, PrismaService],
  exports: [IntakeService],
})
export class IntakeModule {}
