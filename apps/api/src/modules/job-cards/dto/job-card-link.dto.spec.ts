import { validate } from 'class-validator';
import { CreateJobCardLinkDto, JobCardLinkActionDto } from './job-card-link.dto';

/**
 * The job-card link is minted by `POST /job-cards/:id/links`, so the job card
 * is named by the route and the body legitimately arrives empty. Requiring the
 * id in the body as well rejected that call outright, which is what "Send job
 * card link" was doing. These tests hold the contract at the boundary where it
 * broke.
 */
describe('CreateJobCardLinkDto', () => {
  const dtoWith = (body: Record<string, unknown>) => Object.assign(new CreateJobCardLinkDto(), body);

  it('accepts an empty body, because the job card comes from the route', async () => {
    const errors = await validate(dtoWith({}));
    expect(errors).toHaveLength(0);
  });

  it('still accepts a job card id sent in the body', async () => {
    const errors = await validate(dtoWith({ jobCardId: 'card-1' }));
    expect(errors).toHaveLength(0);
  });

  it('accepts an expiry given as a number as well as a string', async () => {
    expect(await validate(dtoWith({ expiresInDays: 14 }))).toHaveLength(0);
    expect(await validate(dtoWith({ expiresInDays: '14' }))).toHaveLength(0);
  });
});

describe('JobCardLinkActionDto', () => {
  const actionWith = (body: Record<string, unknown>) => Object.assign(new JobCardLinkActionDto(), body);

  it('still requires the worker to type their name', async () => {
    // A magic link authenticates nobody. The typed name is the assertion that
    // travels with every action, so it may not be dropped or left blank.
    for (const name of ['', '   ', undefined]) {
      const errors = await validate(actionWith({ name }));
      expect(errors.length).toBeGreaterThan(0);
      expect(JSON.stringify(errors)).toContain('Enter your full name before continuing.');
    }
  });

  it('accepts a typed name', async () => {
    expect(await validate(actionWith({ name: 'Kim Njeri' }))).toHaveLength(0);
  });
});
