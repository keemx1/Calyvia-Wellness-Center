import { HealthController } from './health.controller';
import { BUILD_INFO } from '../../build-info';
import { AppController } from '../../app.controller';

describe('HealthController', () => {
  const controller = new HealthController();

  it('reports the build that is answering', () => {
    const body = controller.check();

    expect(body.status).toBe('ok');
    expect(typeof body.uptimeSeconds).toBe('number');
  });

  it('reports a compile time that is a real moment', () => {
    const body = controller.check();

    expect(BUILD_INFO.compiledAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(Number.isNaN(Date.parse(BUILD_INFO.compiledAt as string))).toBe(false);
    expect(body.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('does not move the compile time between requests', () => {
    // The whole point of the field: it is when this code was built, not when
    // it was asked. If it advanced per request it could not tell a stale
    // container from a fresh one.
    const first = controller.check().compiledAt;
    const second = controller.check().compiledAt;

    expect(second).toBe(first);
  });

  it('is present on every build, even when no host tells us the commit', () => {
    // A missing commit is reported as null rather than invented, so an
    // unlabelled build is visible as unlabelled.
    expect(BUILD_INFO).toHaveProperty('commit');
    expect(BUILD_INFO).toHaveProperty('compiledAt');
    expect(BUILD_INFO).toHaveProperty('startedAt');
  });

  it('puts the build marker on the liveness route, where it cannot be shadowed', () => {
    // Two controllers once answered /health and the liveness one won, so the
    // marker never reached production and "is my deploy live?" stayed a guess.
    const liveness = new AppController().getHealth();

    expect(liveness.status).toBe('live');
    expect((liveness as any).compiledAt).toBe(BUILD_INFO.compiledAt);
  });
});
