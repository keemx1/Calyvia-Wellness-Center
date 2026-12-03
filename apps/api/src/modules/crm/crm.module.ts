import { Module } from '@nestjs/common';
import { CrmController } from './crm.controller';
import { CrmService } from './crm.service';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationModule } from '../communication/communication.module';
import { IntakeModule } from '../intake/intake.module';

@Module({
  imports: [CommunicationModule, IntakeModule],
  controllers: [CrmController],
  providers: [CrmService, PrismaService],
  exports: [CrmService],
})
export class CrmModule {}
