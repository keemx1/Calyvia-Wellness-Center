import type { Metadata } from 'next';

import { JobCardLinkClient } from './JobCardLinkClient';

export const metadata: Metadata = {
  title: 'Your job card · Calyvia Wellness Center',
  description:
    'Your job card from Calyvia Wellness Center. Review your duties, acknowledge the card and mark the work done — no sign-in needed.',
};

/**
 * Public magic-link route for casual labourers. Deliberately outside the admin
 * shell: no sidebar, no header, no authentication — the token is the credential.
 */
export default function JobCardLinkPage({ params }: { params: { token: string } }) {
  return <JobCardLinkClient token={params.token} />;
}
