import { BadRequestException } from '@nestjs/common';

import { JobCardLinkService } from './job-card-link.service';

/**
 * The magic link is the only credential a casual worker holds, so these cover
 * the two things that must not break: it cannot be used by anyone else's card,
 * and closing it is a one-way door.
 */
describe('JobCardLinkService', () => {
  let prisma: any;
  let communication: any;
  let service: JobCardLinkService;
  let links: any[];
  let cards: any[];

  const card = {
    id: 'card-1',
    domain: 'JANITOR',
    recordType: 'JOB_CARD',
    title: 'Janitor job card - Mary Wanjiku - 2026-12-05',
    status: 'Assigned',
    data: {
      janitorName: 'Mary Wanjiku',
      janitorMobileNumber: '0722000111',
      location: 'Ward A',
      dutiesSummary: 'Mop wards, Wipe windows',
      duties: [
        { title: 'Mop wards', status: 'Not yet marked' },
        { title: 'Wipe windows', status: 'Not yet marked' },
      ],
    },
  };

  const casualRegistration = {
    firstName: 'Mary',
    surname: 'Wanjiku',
    phone: '0722000111',
    employmentType: 'Casual',
  };

  beforeEach(() => {
    links = [];
    cards = [card];
    let counter = 0;
    prisma = {
      jobCardLink: {
        findMany: jest.fn(async ({ where }: any) =>
          links.filter((row) => row.token === where.token || row.jobCardId === where.jobCardId),
        ),
        findUnique: jest.fn(async ({ where }: any) => links.find((row) => row.id === where.id) ?? null),
        create: jest.fn(async ({ data }: any) => {
          const row = { id: `link-${++counter}`, ...data };
          links.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const row = links.find((item) => item.id === where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      staffOperation: {
        findUnique: jest.fn(async ({ where }: any) => cards.find((row) => row.id === where.id) ?? null),
        update: jest.fn(async ({ where, data }: any) => {
          const row = cards.find((item) => item.id === where.id);
          Object.assign(row, data);
          return row;
        }),
      },
      staffRegistration: { findMany: jest.fn(async () => [casualRegistration]) },
      user: {
        findMany: jest.fn(async () => [{ id: 'director-1', phone: '0700000001', fullName: 'Director' }]),
      },
    };

    communication = {
      notifyQuietly: jest.fn(async () => true),
    };

    service = new JobCardLinkService(prisma as any, communication as any);
  });

  it('texts the casual worker a link to their own job card', async () => {
    const result = await service.createLink({ id: 'manager-1' }, { jobCardId: 'card-1' } as any);

    expect(result.casualName).toBe('Mary Wanjiku');
    expect(result.status).toBe('ACTIVE');
    expect(result.url).toMatch(/\/job-card\/[A-Za-z0-9_-]{10,}$/);
    expect(communication.notifyQuietly).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: '0722000111',
        templateKey: 'JOB_CARD_LINK',
        variables: expect.objectContaining({ worker_name: 'Mary Wanjiku', link: result.url }),
      }),
    );
  });

  it('sends the link using only the job card, whatever a personnel file says', async () => {
    // A casual labourer is not a system user. Nothing about them is looked up
    // in Staff Registration: the name and number on the card are enough to send
    // their work, so a registered employee is not blocked either.
    prisma.staffRegistration.findMany.mockResolvedValue([
      { ...casualRegistration, employmentType: 'Permanent' },
    ]);

    const result = await service.createLink({ id: 'manager-1' }, { jobCardId: 'card-1' } as any);

    expect(result.casualName).toBe('Mary Wanjiku');
    expect(result.status).toBe('ACTIVE');
    expect(communication.notifyQuietly).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: '0722000111' }),
    );
  });

  it('sends the link with no personnel file at all', async () => {
    prisma.staffRegistration.findMany.mockResolvedValue([]);

    const result = await service.createLink({ id: 'manager-1' }, { jobCardId: 'card-1' } as any);

    expect(result.status).toBe('ACTIVE');
    expect(communication.notifyQuietly).toHaveBeenCalled();
  });

  it('refuses when the job card carries no phone number to send to', async () => {
    cards = [{ ...card, data: { ...card.data, janitorMobileNumber: '' } }];

    await expect(service.createLink({}, { jobCardId: 'card-1' } as any)).rejects.toThrow(
      /phone number for Mary Wanjiku/,
    );
    expect(links).toHaveLength(0);
    expect(communication.notifyQuietly).not.toHaveBeenCalled();
  });

  it('lets the worker acknowledge the card and records the name they typed', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);

    const result = await service.acknowledge(created.url.split('/').pop()!, {
      name: '  Mary   Wanjiku ',
    } as any);

    expect(result).toMatchObject({ status: 'ACKNOWLEDGED', casualName: 'Mary Wanjiku' });
    expect(links[0].acknowledgedAt).toBeTruthy();
  });

  it('submits the work, records the duty result and closes the link for good', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);
    const token = created.url.split('/').pop()!;

    const result = await service.complete(token, {
      name: 'Mary Wanjiku',
      dutyStatuses: [
        { title: 'Mop wards', status: 'Completed' },
        { title: 'Wipe windows', status: 'Not completed' },
      ],
      notes: 'Windows skipped, no ladder available.',
    } as any);

    expect(result.status).toBe('COMPLETED');
    // Management sees the outcome on the job card itself.
    expect(cards[0].status).toBe('Submitted for Review');
    expect(cards[0].data.duties[0].status).toBe('Completed');
    expect(cards[0].data.duties[1].status).toBe('Not completed');
    expect(cards[0].data.submittedBy).toBe('Mary Wanjiku');
    // The link is now dead.
    expect(links[0].status).toBe('COMPLETED');
    expect(links[0].completedAt).toBeTruthy();
  });

  it('tells both sides the work is done', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);
    await service.complete(created.url.split('/').pop()!, {
      name: 'Mary Wanjiku',
      dutyStatuses: [{ title: 'Mop wards', status: 'Completed' }],
    } as any);

    const templates = communication.notifyQuietly.mock.calls.map((call: any) => call[0].templateKey);
    expect(templates).toEqual(expect.arrayContaining(['JOB_CARD_DONE_WORKER', 'JOB_CARD_DONE_DIRECTOR']));
  });

  it('will not accept a second completion once the link is closed', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);
    const token = created.url.split('/').pop()!;
    await service.complete(token, { name: 'Mary Wanjiku' } as any);

    await expect(service.complete(token, { name: 'Mary Wanjiku' } as any)).rejects.toThrow(
      /already been marked done/,
    );
  });

  it('stops working the moment management revokes it', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);
    const token = created.url.split('/').pop()!;

    await service.revoke(created.id);

    await expect(service.view(token)).rejects.toThrow(/withdrawn/);
  });

  it('refuses an expired link', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);
    links[0].expiresAt = new Date(Date.now() - 1000).toISOString();

    await expect(service.view(created.url.split('/').pop()!)).rejects.toThrow(/expired/);
  });

  it('never exposes anything beyond the one card the link was made for', async () => {
    const created = await service.createLink({}, { jobCardId: 'card-1' } as any);

    const view = await service.view(created.url.split('/').pop()!);

    expect(Object.keys(view.card).sort()).toEqual(
      ['duties', 'dutiesSummary', 'id', 'location', 'notes', 'scheduledDate', 'title'].sort(),
    );
  });

  it('rejects an unknown token without leaking anything', async () => {
    await expect(service.view('not-a-real-token')).rejects.toThrow(/not valid/);
  });
});
