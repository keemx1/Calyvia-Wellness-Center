import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { BUILD_INFO, uptimeSeconds } from '../../build-info';

/**
 * Reports which build is answering. Deliberately unauthenticated and free of
 * anything internal: its whole purpose is that "is my deploy actually live?"
 * is a ten-second question rather than a guess.
 *
 * Mounted at /health/build rather than /health: the liveness route answers
 * /health, and a second controller for the same path is never reached - which
 * is how this marker came to be invisible in production.
 */
@ApiTags('00. Health')
@Controller('health')
export class HealthController {
  @Get('build')
  @ApiOperation({
    summary: 'Which build is running',
    description:
      'compiledAt changes on every build, so comparing it to the time you deployed tells you whether the new code is live.',
  })
  check() {
    return {
      status: 'ok',
      ...BUILD_INFO,
      uptimeSeconds: uptimeSeconds(),
    };
  }
}
