import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@calyvia/shared';

import { AuditLog } from '../../common/decorators/audit-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateJobCardLinkDto, JobCardLinkActionDto } from './dto/job-card-link.dto';
import { JobCardLinkService } from './job-card-link.service';

/**
 * Deliberately unauthenticated: the casual worker holding the link has no
 * system login. The token is the credential — long, random, single-purpose,
 * expiring and revocable — and it only ever exposes one worker's own card.
 * Nothing here can reach another card or any management action.
 */
@ApiTags('Job card links (public)')
@Controller('job-card-links')
export class JobCardLinkController {
  constructor(private readonly service: JobCardLinkService) {}

  @Get(':token')
  @ApiOperation({ summary: 'Open a job card from its magic link' })
  view(@Param('token') token: string) {
    return this.service.view(token);
  }

  @Post(':token/acknowledge')
  @ApiOperation({ summary: 'The casual worker accepts the job card and records their name' })
  acknowledge(@Param('token') token: string, @Body() dto: JobCardLinkActionDto) {
    return this.service.acknowledge(token, dto);
  }

  @Post(':token/progress')
  @ApiOperation({ summary: 'Tick duties and add notes before marking the work done' })
  saveProgress(@Param('token') token: string, @Body() dto: JobCardLinkActionDto) {
    return this.service.saveProgress(token, dto);
  }

  @Post(':token/complete')
  @ApiOperation({
    summary: 'Mark the work done. Notifies both sides and closes the link for good',
  })
  complete(@Param('token') token: string, @Body() dto: JobCardLinkActionDto) {
    return this.service.complete(token, dto);
  }
}

/**
 * Management of the links themselves. Minting a link is restricted to the
 * Director and Facility Manager, and only for a job card assigned to a
 * registered casual labourer.
 */
@ApiTags('Job card links (management)')
@Controller('job-cards')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class JobCardLinkAdminController {
  constructor(private readonly service: JobCardLinkService) {}

  @Post(':id/links')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN)
  @AuditLog({ action: 'CREATE_JOB_CARD_LINK', resource: 'STAFF_OPERATION' })
  @ApiOperation({ summary: 'Send a casual labourer a magic link to their job card' })
  create(@Param('id') id: string, @Body() dto: CreateJobCardLinkDto, @CurrentUser('id') userId: string) {
    return this.service.createLink({ id: userId }, { ...dto, jobCardId: id });
  }

  @Get(':id/links')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN)
  @ApiOperation({ summary: 'Every link minted for this job card' })
  list(@Param('id') id: string) {
    return this.service.listForJobCard(id);
  }

  @Post('links/:linkId/revoke')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN)
  @AuditLog({ action: 'REVOKE_JOB_CARD_LINK', resource: 'STAFF_OPERATION' })
  @ApiOperation({ summary: 'Withdraw a link so it stops working immediately' })
  revoke(@Param('linkId') linkId: string) {
    return this.service.revoke(linkId);
  }

  @Delete('links/:linkId')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN)
  @AuditLog({ action: 'REVOKE_JOB_CARD_LINK', resource: 'STAFF_OPERATION' })
  @ApiOperation({ summary: 'Withdraw a link (alias of revoke)' })
  remove(@Param('linkId') linkId: string) {
    return this.service.revoke(linkId);
  }
}
