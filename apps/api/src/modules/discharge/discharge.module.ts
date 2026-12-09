import { Module } from '@nestjs/common';
import { DischargeController } from './discharge.controller';
import { DischargeService } from './discharge.service';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationModule } from '../communication/communication.module';
import { WorkforceModule } from '../workforce/workforce.module';

@Module({
  imports: [CommunicationModule, WorkforceModule],
  controllers: [DischargeController],
  providers: [DischargeService, PrismaService],
  exports: [DischargeService],
})
export class DischargeModule {}
