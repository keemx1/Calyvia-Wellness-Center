import { UserRole } from '@calyvia/shared';

/** Domains served by the non-clinical workforce module. */
export enum WorkforceDomainEnum {
  MARKETING = 'MARKETING',
  JANITOR = 'JANITOR',
  SECURITY = 'SECURITY',
  CHEF = 'CHEF',
}

export const WORKFORCE_DOMAINS = Object.values(WorkforceDomainEnum) as WorkforceDomainEnum[];

/** The single staff role that owns each domain. */
export const DOMAIN_ROLES: Record<WorkforceDomainEnum, UserRole> = {
  [WorkforceDomainEnum.MARKETING]: UserRole.DIGITAL_MARKETER,
  [WorkforceDomainEnum.JANITOR]: UserRole.JANITOR,
  [WorkforceDomainEnum.SECURITY]: UserRole.SECURITY_OFFICER,
  [WorkforceDomainEnum.CHEF]: UserRole.CHEF,
};

/** SUPER_ADMIN is the Director; FACILITY_ADMIN is the Facility Manager. */
export const WRITE_MANAGER_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN];
export const READ_MANAGER_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN,
  UserRole.FACILITY_ADMIN,
  UserRole.MANAGEMENT_EXECUTIVE,
];
export const DIRECTOR_ROLES: UserRole[] = [UserRole.SUPER_ADMIN];
export const STAFF_ROLES: UserRole[] = [
  UserRole.DIGITAL_MARKETER,
  UserRole.JANITOR,
  UserRole.SECURITY_OFFICER,
  UserRole.CHEF,
];

export const LEAD_READ_ROLES: UserRole[] = [
  UserRole.DIGITAL_MARKETER,
  UserRole.SUPER_ADMIN,
  UserRole.FACILITY_ADMIN,
  UserRole.MANAGEMENT_EXECUTIVE,
  UserRole.ADMISSIONS_FRONT_DESK,
];
export const LEAD_WRITE_ROLES: UserRole[] = [
  UserRole.DIGITAL_MARKETER,
  UserRole.SUPER_ADMIN,
  UserRole.FACILITY_ADMIN,
  UserRole.ADMISSIONS_FRONT_DESK,
];

export const ALL_WORKFORCE_READ_ROLES: UserRole[] = [...STAFF_ROLES, ...READ_MANAGER_ROLES];
export const ALL_WORKFORCE_WRITE_ROLES: UserRole[] = [...STAFF_ROLES, ...WRITE_MANAGER_ROLES];
export const MEAL_PLAN_ROLES: UserRole[] = [
  UserRole.CHEF,
  UserRole.SUPER_ADMIN,
  UserRole.FACILITY_ADMIN,
  UserRole.MANAGEMENT_EXECUTIVE,
];

export const MARKETING = {
  taskStatuses: ['Assigned', 'In Progress', 'Submitted for Review', 'Completed', 'Blocked'],
  platforms: ['Facebook', 'Instagram', 'TikTok', 'WhatsApp', 'Website', 'YouTube', 'Other'],
  formats: [
    'Video / Reel',
    'Poster / Graphic',
    'Photo',
    'Educational post',
    'Article',
    'Story',
    'Other',
  ],
  contentStatuses: ['Draft', 'Awaiting Approval', 'Approved', 'Published', 'Changes Required'],
  sources: [
    'WhatsApp',
    'Facebook',
    'Instagram',
    'TikTok',
    'Website',
    'Phone call',
    'Referral',
    'Walk-in',
    'Other',
  ],
  interests: [
    'General enquiry',
    'Counselling',
    'Teen Wellness',
    'Family support / aftercare',
    'Behavioural addiction support',
    'Recovery programme',
    'Other',
  ],
  followUpStatuses: [
    'New',
    'Contacted',
    'Follow-up required',
    'Referred to admissions / clinical team',
    'Converted (confirmed)',
    'Not converted',
    'Closed',
  ],
  activityTypes: [
    'Social media campaign',
    'Influencer / creator engagement',
    'Community outreach',
    'Church / partner engagement',
    'Website / Google Business update',
    'Paid advertising',
    'Other',
  ],
  expenseTypes: [
    'Paid advertising',
    'Influencer / creator fee',
    'Printing / design',
    'Transport / outreach',
    'Event / activation',
    'Other',
  ],
} as const;

export const JANITOR = {
  jobCardStatuses: ['Assigned', 'Approved', 'Declined', 'Submitted for Review', 'Closed'],
  visitStatuses: ['Submitted', 'Reviewed', 'Submitted for Review', 'Closed'],
  issueStatuses: ['Open', 'Resolved', 'Closed'],
  dutyStatuses: ['Not yet marked', 'Completed', 'Not completed'],
  issueTypes: [
    'Cleaning supplies running low',
    'Cleaning equipment faulty',
    'Plumbing / water leak',
    'Electrical / lighting',
    'Furniture / fixture',
    'Pest concern',
    'Other',
  ],
  supplyOptions: [
    'No',
    'Cleaning supplies running low',
    'Equipment damaged / faulty',
    'Maintenance issue noticed',
    'Other issue',
  ],
} as const;

export const SECURITY = {
  shifts: ['Day', 'Night'],
  securityStatuses: ['Normal', 'Attention required', 'Serious concern'],
  visitorPurposes: ['Patient visit', 'Official / management', 'Supplier / contractor', 'Other'],
  authorisations: ['Approved', 'Declined', 'Pending'],
  rooms: ['Room 1', 'Room 2', 'Room 3', 'Room 4', 'Room 5', 'Room 6'],
  inspectionItems: [
    'Beds and bedding',
    'Floor',
    'Bathroom / toilet',
    'Sink / shower',
    'Waste bin',
    'General organisation',
  ],
  inspectionResults: ['Satisfactory', 'Unsatisfactory'],
  patrolLocations: [
    'Main gate / access point',
    'Perimeter fence',
    'Patient accommodation',
    'Doors and windows',
    'Parking / external areas',
    'Lighting',
    'CCTV points',
    'Other',
  ],
  patrolConditions: ['Satisfactory', 'Attention required', 'Security concern'],
  incidentCategories: [
    'Unauthorised access',
    'Patient safety concern',
    'Prohibited items',
    'Missing / overdue patient',
    'Theft / property damage',
    'Disturbance / altercation',
    'Fire / emergency',
    'Hygiene / safety hazard',
    'Other',
  ],
  incidentSeverities: ['Routine', 'Major', 'Critical'],
  acknowledgements: ['Confirmed', 'Pending'],
} as const;

export const CHEF = {
  mealServices: [
    '7:00 AM – Breakfast',
    '10:00 AM – Snack',
    '1:00 PM – Lunch',
    '4:00 PM – Snack',
    '7:00 PM – Supper',
  ],
  mealStatuses: ['Served as scheduled', 'Delay', 'Not served', 'Approved change'],
  kitchenResults: ['All satisfactory', 'Issue needs attention', 'Urgent issue reported'],
  checklist: [
    'Worktops, utensils and equipment clean',
    'Hands and food handling practices hygienic',
    'Food covered and stored safely',
    'Raw and cooked foods kept separate',
    'Expiry dates checked',
    'Waste disposed of properly',
  ],
  requisitionStatuses: ['Awaiting Manager Review', 'Approved', 'Declined'],
  stockStatuses: [
    'Recorded',
    'Updated',
    'Pending',
    'All satisfactory',
    'Issue needs attention',
    'Urgent issue reported',
  ],
  procurementCadences: ['WEEKLY', 'MONTHLY'] as const,
  mealTimes: [
    '7:00 AM – Breakfast',
    '10:00 AM – Snack',
    '1:00 PM – Lunch',
    '4:00 PM – Snack',
    '7:00 PM – Supper',
  ],
  /** Approved static weekly menu from the chef prototype (seven rows). */
  weeklyMenu: [
    {
      day: 'Monday',
      breakfast: 'Tea, bread with Blue Band and eggs',
      snack10: 'Porridge',
      lunch: 'Rice, beans and sukuma wiki',
      snack16: 'Tea and bread',
      supper: 'Ugali, beef stew and cabbage',
      fruit: 'Bananas',
    },
    {
      day: 'Tuesday',
      breakfast: 'Tea, smokie and bread with Blue Band',
      snack10: 'Porridge',
      lunch: 'Githeri and vegetables',
      snack16: 'Tea and bread',
      supper: 'Chapati, ndengu stew and mixed vegetables',
      fruit: '—',
    },
    {
      day: 'Wednesday',
      breakfast: 'Tea and sweet potatoes',
      snack10: 'Porridge',
      lunch: 'Rice, njahi and vegetables',
      snack16: 'Tea and bread',
      supper: 'Ugali, omena and sukuma wiki',
      fruit: 'Pineapple',
    },
    {
      day: 'Thursday',
      breakfast: 'Tea and arrowroots',
      snack10: 'Porridge',
      lunch: 'Pilau and steamed vegetables',
      snack16: 'Tea and bread',
      supper: 'Ugali, beef stew and sukuma wiki',
      fruit: '—',
    },
    {
      day: 'Friday',
      breakfast: 'Tea, sausage and bread with Blue Band',
      snack10: 'Porridge',
      lunch: 'Matoke',
      snack16: 'Tea and bread',
      supper: 'Mukimo and beef stew',
      fruit: 'Oranges',
    },
    {
      day: 'Saturday',
      breakfast: 'Tea and sweet potatoes',
      snack10: 'Porridge',
      lunch: 'Rice, beef stew and mixed vegetables',
      snack16: 'Tea and bread',
      supper: 'Chapati, beans and cabbage',
      fruit: '—',
    },
    {
      day: 'Sunday',
      breakfast: 'Tea, bread with Blue Band and eggs',
      snack10: 'Porridge',
      lunch: 'Rice, minji and potatoes',
      snack16: 'Tea and bread',
      supper: 'Ugali, chicken stew and sukuma wiki',
      fruit: 'Melon',
    },
  ],
} as const;

export const MEAL_PLAN_NOTES = [
  'Approved weekly menu. Any change requires a manager-approved “Approved change” meal record.',
  'Meal times: 7:00 AM breakfast, 10:00 AM snack, 1:00 PM lunch, 4:00 PM snack, 7:00 PM supper.',
] as const;

/** Exactly the prototype record types allowed in each domain. */
export const RECORD_TYPES_BY_DOMAIN: Record<WorkforceDomainEnum, readonly string[]> = {
  [WorkforceDomainEnum.MARKETING]: ['TASK', 'CONTENT', 'ACTIVITY', 'EXPENSE'],
  [WorkforceDomainEnum.JANITOR]: ['JOB_CARD', 'VISIT', 'ISSUE'],
  [WorkforceDomainEnum.SECURITY]: [
    'SHIFT',
    'VISITOR',
    'ROOM_INSPECTION',
    'PATROL',
    'INCIDENT',
    'HANDOVER',
  ],
  [WorkforceDomainEnum.CHEF]: ['MEAL', 'KITCHEN_CHECK', 'STOCK', 'REQUISITION'],
};

const MARKETING_GENERIC_STATUSES = [
  ...MARKETING.taskStatuses,
  ...MARKETING.contentStatuses,
  'Recorded',
  'Logged',
  'Paid',
] as const;

/** Prototype statuses, keyed by DOMAIN:RECORD_TYPE. */
export const STATUSES_BY_TYPE: Record<string, readonly string[]> = {
  'MARKETING:TASK': MARKETING.taskStatuses,
  'MARKETING:CONTENT': MARKETING.contentStatuses,
  'MARKETING:ACTIVITY': MARKETING_GENERIC_STATUSES,
  'MARKETING:EXPENSE': MARKETING_GENERIC_STATUSES,
  'JANITOR:JOB_CARD': JANITOR.jobCardStatuses,
  'JANITOR:VISIT': JANITOR.visitStatuses,
  'JANITOR:ISSUE': JANITOR.issueStatuses,
  'SECURITY:SHIFT': [
    ...SECURITY.securityStatuses,
    ...SECURITY.authorisations,
    'Open',
    'Resolved',
    'Completed',
  ],
  'SECURITY:VISITOR': SECURITY.authorisations,
  'SECURITY:ROOM_INSPECTION': SECURITY.inspectionResults,
  'SECURITY:PATROL': SECURITY.patrolConditions,
  'SECURITY:INCIDENT': [...SECURITY.incidentSeverities, 'Open', 'Resolved', 'Completed'],
  'SECURITY:HANDOVER': [...SECURITY.acknowledgements, 'Completed'],
  'CHEF:MEAL': CHEF.mealStatuses,
  'CHEF:KITCHEN_CHECK': CHEF.kitchenResults,
  'CHEF:STOCK': CHEF.stockStatuses,
  'CHEF:REQUISITION': CHEF.requisitionStatuses,
};

/**
 * Statuses that only the Director/Facility Manager may set. Staff may submit
 * work for review, but cannot approve or publish it themselves.
 */
export const MANAGER_ONLY_STATUSES: ReadonlySet<string> = new Set([
  'MARKETING:CONTENT:Approved',
  'MARKETING:CONTENT:Published',
  'CHEF:REQUISITION:Approved',
  'CHEF:REQUISITION:Declined',
]);

export const ALLOWED_ACTIONS = [
  'accept',
  'decline',
  'complete',
  'verify',
  'check-out',
  'resolve',
  'review-approve',
  'review-decline',
] as const;
export type WorkforceAction = (typeof ALLOWED_ACTIONS)[number];

export const PROCUREMENT_CADENCES = ['WEEKLY', 'MONTHLY'] as const;
export type ProcurementCadence = (typeof PROCUREMENT_CADENCES)[number];

export const RECENT_RECORDS_LIMIT = 10;
export const MAX_RECORDS_FETCH = 500;
