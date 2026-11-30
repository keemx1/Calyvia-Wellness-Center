import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationModule } from '../communication/communication.module';
import { WorkforceController } from './workforce.controller';
import { WorkforceNotificationService } from './workforce-notification.service';
import { WorkforceReminderService } from './workforce-reminder.service';
import { WorkforceService } from './workforce.service';

@Module({
  imports: [CommunicationModule],
  controllers: [WorkforceController],
  providers: [
    WorkforceService,
    WorkforceNotificationService,
    WorkforceReminderService,
    PrismaService,
  ],
  exports: [WorkforceService, WorkforceReminderService, WorkforceNotificationService],
})
export class WorkforceModule {}
