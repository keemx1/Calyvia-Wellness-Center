import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';

import { BUILD_INFO, uptimeSeconds } from './build-info';

@ApiTags('System')
@Controller()
export class AppController {
  @Get('health')
  @ApiOperation({ summary: 'Lightweight health check endpoint' })
  @ApiResponse({ status: 200, description: 'API service is operational' })
  getHealth() {
    return {
      status: 'live',
      service: 'Calyvia Wellness Center API',
      // This is a liveness probe only; database and gateway readiness are not checked.
      dependencyChecks: 'not_performed',
      timestamp: new Date().toISOString(),
      // Which build is answering. compiledAt changes on every build, so
      // comparing it to the time you deployed tells you whether the new code
      // is live. It rides on this route because this is the route that answers
      // /health: a second controller for the same path is never reached.
      ...BUILD_INFO,
      uptimeSeconds: uptimeSeconds(),
    };
  }
}
