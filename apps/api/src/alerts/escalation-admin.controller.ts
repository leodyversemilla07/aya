import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Req } from '@nestjs/common';
import { UseGuards } from '@nestjs/common';
import { actorFromRequest } from '../audit/audit';
import type { AuthenticatedRequest } from '../auth/request';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { EscalationAdminService } from './escalation-admin.service';

/** Administrator-only CRUD for escalation policies and channels. */
@Controller('admin/escalations')
@Roles('admin')
@UseGuards(RolesGuard)
export class EscalationAdminController {
  constructor(
    @Inject(EscalationAdminService) private readonly escalations: EscalationAdminService,
  ) {}

  @Get('channels')
  listChannels() {
    return this.escalations.listChannels();
  }

  @Post('channels')
  createChannel(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.escalations.createChannel(body, actorFromRequest(request), request.requestId);
  }

  @Patch('channels/:id')
  updateChannel(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.escalations.updateChannel(id, body, actorFromRequest(request), request.requestId);
  }

  @Delete('channels/:id')
  deleteChannel(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.escalations.deleteChannel(id, actorFromRequest(request), request.requestId);
  }

  @Get('policies')
  listPolicies() {
    return this.escalations.listPolicies();
  }

  @Post('policies')
  createPolicy(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.escalations.createPolicy(body, actorFromRequest(request), request.requestId);
  }

  @Patch('policies/:id')
  updatePolicy(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.escalations.updatePolicy(id, body, actorFromRequest(request), request.requestId);
  }

  @Delete('policies/:id')
  deletePolicy(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.escalations.deletePolicy(id, actorFromRequest(request), request.requestId);
  }
}
