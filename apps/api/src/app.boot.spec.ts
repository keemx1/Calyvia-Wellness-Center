import { Test } from '@nestjs/testing';

import { AppModule } from './app.module';

/**
 * A dependency-injection mistake is invisible to unit tests: every service can
 * pass on its own while the application refuses to start. This compiles the
 * whole module graph the way `NestFactory.create` does, so a module that
 * registers a provider whose dependencies are not available fails here — before
 * it takes the whole API down in production.
 */
describe('Application bootstrap', () => {
  it('resolves every module and provider in the application', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  }, 30000);
});
