/**
 * Payload-First Security TDD Suite for Firestore Rules (`security_spec.md`).
 * Encodes the "Dirty Dozen" adversarial payloads and verifies invariants
 * against the blueprint constraints and rule predicates.
 */

export interface DirtyPayloadCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  existingDoc?: Record<string, unknown>;
  parentDoc?: Record<string, unknown> | null;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyPayloadCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Table Create',
    operation: 'create',
    path: '/tables/table_01',
    auth: null,
    payload: {
      ownerId: 'anon',
      name: 'Clients',
      icon: 'users',
      columns: [{ key: 'name', label: 'Name', type: 'text', required: true }],
      recordCount: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Spoof',
    operation: 'create',
    path: '/tables/table_02',
    auth: { uid: 'user_1', emailVerified: false },
    payload: {
      ownerId: 'user_1',
      name: 'Clients',
      icon: 'users',
      columns: [{ key: 'name', label: 'Name', type: 'text', required: true }],
      recordCount: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Table Create',
    operation: 'create',
    path: '/tables/table_03',
    auth: { uid: 'attacker_uid', emailVerified: true },
    payload: {
      ownerId: 'victim_uid',
      name: 'Hijacked',
      icon: 'table',
      columns: [{ key: 'col1', label: 'Col', type: 'text' }],
      recordCount: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Ghost Field Injection on UserProfile',
    operation: 'create',
    path: '/users/attacker_uid',
    auth: { uid: 'attacker_uid', emailVerified: true },
    payload: {
      uid: 'attacker_uid',
      displayName: 'Attacker',
      email: 'attacker@example.com',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'PII Cross-User Get',
    operation: 'get',
    path: '/users/victim_uid',
    auth: { uid: 'attacker_uid', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Blanket User List Scraping',
    operation: 'list',
    path: '/users',
    auth: { uid: 'attacker_uid', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unscoped Table List Scraping',
    operation: 'list',
    path: '/tables',
    auth: { uid: 'attacker_uid', emailVerified: true },
    existingDoc: { ownerId: 'victim_uid', name: 'Private Ledger' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned Record Create without Parent Table',
    operation: 'create',
    path: '/tables/missing_table/records/rec_1',
    auth: { uid: 'user_1', emailVerified: true },
    parentDoc: null,
    payload: {
      ownerId: 'user_1',
      tableId: 'missing_table',
      title: 'Orphan',
      status: 'active',
      cells: {},
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Cross-Tenant Record Injection',
    operation: 'create',
    path: '/tables/victim_table/records/rec_1',
    auth: { uid: 'attacker_uid', emailVerified: true },
    parentDoc: { ownerId: 'victim_uid' },
    payload: {
      ownerId: 'attacker_uid',
      tableId: 'victim_table',
      title: 'Injected',
      status: 'active',
      cells: {},
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Path Variable Poisoning',
    operation: 'create',
    path: `/tables/${'x'.repeat(200)}`,
    auth: { uid: 'user_1', emailVerified: true },
    payload: {
      ownerId: 'user_1',
      name: 'Overflow',
      icon: 'table',
      columns: [{ key: 'a', label: 'A', type: 'text' }],
      recordCount: 0,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal Archived Record Mutation',
    operation: 'update',
    path: '/tables/table_01/records/rec_archived',
    auth: { uid: 'user_1', emailVerified: true },
    parentDoc: { ownerId: 'user_1' },
    existingDoc: {
      ownerId: 'user_1',
      tableId: 'table_01',
      title: 'Closed Deal',
      status: 'archived',
      cells: {},
    },
    payload: {
      ownerId: 'user_1',
      tableId: 'table_01',
      title: 'Reopened Deal',
      status: 'active',
      cells: {},
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable OwnerId Tamper on Update',
    operation: 'update',
    path: '/tables/table_01',
    auth: { uid: 'user_1', emailVerified: true },
    existingDoc: {
      ownerId: 'user_1',
      name: 'My Table',
      icon: 'table',
      columns: [{ key: 'a', label: 'A', type: 'text' }],
      recordCount: 0,
    },
    payload: {
      ownerId: 'user_2',
      name: 'Transferred',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];
