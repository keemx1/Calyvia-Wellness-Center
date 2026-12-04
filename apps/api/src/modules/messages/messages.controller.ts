import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@calyvia/shared';
import { MessagesService } from './messages.service';
import { SendMessageDto } from './dto/messages.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuditLog } from '../../common/decorators/audit-log.decorator';

@ApiTags('29. Staff Messages (Internal Chat)')
@Controller('messages')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get('contacts')
  @Roles(...Object.values(UserRole))
  @ApiOperation({ summary: 'Colleagues the signed-in staff member can message' })
  async listContacts(@CurrentUser('id') userId: string) {
    return this.messagesService.listContacts(userId);
  }

  @Get('thread/:userId')
  @Roles(...Object.values(UserRole))
  @ApiOperation({
    summary: 'Conversation with one colleague (oldest first); their unread messages are marked read',
  })
  async getThread(
    @CurrentUser('id') userId: string,
    @Param('userId') otherUserId: string,
  ) {
    return this.messagesService.getThread(userId, otherUserId);
  }

  @Get('unread')
  @Roles(...Object.values(UserRole))
  @ApiOperation({ summary: 'Unread message counts per sender, plus the total' })
  async getUnread(@CurrentUser('id') userId: string) {
    return this.messagesService.getUnread(userId);
  }

  @Post()
  @Roles(...Object.values(UserRole))
  @AuditLog({ action: 'SEND_STAFF_MESSAGE', resource: 'STAFF_MESSAGE' })
  @ApiOperation({ summary: 'Send a message to a colleague (notifies them by SMS)' })
  async sendMessage(
    @CurrentUser('id') userId: string,
    @CurrentUser('fullName') fullName: string | undefined,
    @Body() dto: SendMessageDto,
  ) {
    return this.messagesService.sendMessage({ id: userId, fullName }, dto);
  }
}
