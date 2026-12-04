import { Module } from '@nestjs/common';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';
import { PrismaService } from '../../database/prisma.service';
import { WorkforceModule } from '../workforce/workforce.module';
import { WorkforceNotificationService } from '../workforce/workforce-notification.service';

@Module({
  imports: [WorkforceModule],
  controllers: [IncidentsController],
  providers: [IncidentsService, PrismaService, WorkforceNotificationService],
  exports: [IncidentsService],
})
export class IncidentsModule {}
