# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict Ownership & PII Isolation (`/users/{userId}`)**:
   - A `UserProfile` document contains PII (`email`, `displayName`, `photoURL`) and may only be read, created, or updated by the authenticated, email-verified user whose `request.auth.uid == userId`.
   - Blanket `list` on `/users` is strictly denied (`allow list: if false`).
   - `uid` and `createdAt` are immutable after creation; `createdAt`/`updatedAt` must equal `request.time`.
2. **Table Ownership & Schema Bounds (`/tables/{tableId}`)**:
   - Every `DataTable` must have `ownerId == request.auth.uid` on creation. `ownerId` and `createdAt` are immutable.
   - `columns` must be a non-empty list of at most 12 column definition maps, with `columns[0]` strictly typed (`key`, `label`, `type`).
   - `allow list` enforces `resource.data.ownerId == request.auth.uid` on the rule side (never delegated to client).
3. **Master Gate & Relational Integrity (`/tables/{tableId}/records/{recordId}`)**:
   - A `DataRecord` cannot exist without an existing parent `DataTable` at `/tables/{tableId}` whose `ownerId == request.auth.uid`.
   - `record.ownerId` must equal `request.auth.uid` and `record.tableId` must equal the path wildcard `tableId`. Both `ownerId`, `tableId`, and `createdAt` are immutable.
   - `status == 'archived'` is terminal: once archived, a record cannot be updated (it may only be deleted by its owner).
4. **Path Variable & Payload Size Hardening**:
   - All single-document path IDs (`userId`, `tableId`, `recordId`) must match `^[a-zA-Z0-9_\-]+$` and `<= 128` characters.
   - Every string field has explicit `.size()` upper bounds matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/tables/t1` with `request.auth == null`.
2. **Unverified Email Spoof**: Creating `/tables/t1` with `request.auth.token.email_verified == false`.
3. **Identity Spoofing on Table**: Creating `/tables/t1` with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
4. **Shadow / Ghost Field Injection**: Creating `/users/attacker_uid` with extra field `isAdmin: true` or `role: "superadmin"`.
5. **PII Cross-User Read**: Reading `/users/victim_uid` as `"attacker_uid"`.
6. **Blanket User List Scraping**: Listing `/users` collection as an authenticated user.
7. **Unscoped Table List Scraping**: Listing `/tables` without filtering `where("ownerId", "==", request.auth.uid)`.
8. **Orphaned Record Creation**: Creating `/tables/nonexistent_table/records/r1` where parent `/tables/nonexistent_table` does not exist.
9. **Cross-Tenant Record Injection**: Creating `/tables/victim_table/records/r1` where `victim_table.ownerId != request.auth.uid`.
10. **Path Variable Poisoning**: Accessing `/tables/invalid$id..with_1500_chars...` violating `isValidId()`.
11. **Terminal State Mutation**: Updating `/tables/t1/records/r1` when `existing().status == 'archived'`.
12. **Client-Forged Timestamp / Immutable Field Tamper**: Updating `createdAt` or `ownerId` or setting `updatedAt` to a past timestamp instead of `request.time`.
