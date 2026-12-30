# Speak Freely — Firestore Security Specification

## Data Invariants
1. **Strict Anonymity**: `/messages/{referenceNumber}` documents never store `uid`, `email`, `name`, `phone`, `employeeId`, or IP addresses. Any unknown/shadow field is rejected via `keys().hasOnly(...)`.
2. **Exact Reference Keying**: Document IDs in `/messages/{referenceNumber}` must match `^SF-[0-9]{4}-[A-Z0-9]{6}$` and equal `data.referenceNumber`.
3. **Forced Initial State**: Public anonymous submissions can only be created with `replyStatus == 'Awaiting Response'`, `publicationStatus == 'Pending Review'`, `replyCount == 0`, and `submittedAt == request.time`.
4. **Public Read Isolation**: `allow list` on `/messages` returns only documents where `resource.data.publicationStatus == 'Published'` unless the caller is a verified administrator (`isAdmin()`).
5. **Verified Multi-Admin & RBAC**: Both verified primary administrators (`drahmajidatu@gmail.com` and `collinsdrah37@gmail.com`) hold unrestricted `SUPER_ADMIN` permissions simultaneously. Future admins use `/admins/{uid}` with `SUPER_ADMIN`, `DEPARTMENT_ADMIN`, or `MANAGEMENT_VIEWER` roles and `status == 'Active'`.
6. **Atomic Public Reply & Publish / Isolated Private Reply**: Creating or switching a reply to `Public` (`Published`) requires `getAfter(...)` verifying the parent message is `Published` in the same atomic batch. `Private` (`Hidden`) replies do not publish the parent message and are mirrored solely to `/messageStatus/{receiptHash}/privateReplies/{replyId}` (capability-gated by the 256-bit SHA-256 tracking-key hash).
7. **Temporal Integrity**: `submittedAt`, `repliedAt`, and `updatedAt` are validated strictly against `request.time`.
8. **Private/Pending Message Isolation**: Non-admins cannot `get` `/messages/{referenceNumber}` when `publicationStatus != 'Published'`. Status-only tracking before publication uses `/messageStatus/{receiptHash}` (keyed by SHA-256 of `referenceNumber + ':' + privateTrackingKey`, `allow list: if false`, zero message body/PII).
9. **Controlled Admin Invitations**: Only a `SUPER_ADMIN` can create/revoke/delete `/adminInvites/{email}`. Invited users must present a verified matching email and atomically claim their invite with the exact assigned role and departments.
10. **Reply Visibility Consistency**: `visibility: 'Private'` must pair with `publicationStatus: 'Hidden'`, and `visibility: 'Public'` must pair with `publicationStatus: 'Published'`. Non-admins can never `get` or `list` private replies under `/messages/{ref}/replies`.
11. **Capability Isolation & Immutable Follow-Ups**: New submissions store `receiptHash` solely in admin-only `/messageReceipts/{referenceNumber}` (never on publicly readable `/messages/{referenceNumber}`). Anonymous follow-up replies live under `/messageStatus/{receiptHash}/followUps/{followUpId}`, must match the parent receipt's `referenceNumber`, require `sender == 'Employee'`, and cannot be modified once sent.
12. **Department Scoping & Triage Integrity**: Public submissions cannot set `department` or `priority`. Only `SUPER_ADMIN` can assign/reassign `department`. `DEPARTMENT_ADMIN` accounts can read, reply to, and update `priority`/status solely on messages assigned to their own department(s).

## Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field / Identity Injection**: Creating a message with extra field `email: "alice@example.com"` or `ownerId: "abc"`.
2. **Forged Admin Status on Create**: Submitting a message with `replyStatus: "Resolved"` or `publicationStatus: "Published"`.
3. **Invalid Document ID Poisoning**: Creating `/messages/not-a-valid-ref-1500chars...`.
4. **Spoofed Submission Timestamp**: Creating a message with client timestamp in the past instead of `request.time`.
5. **Oversized Message Body**: Creating a message with `content` > 4000 characters.
6. **Unauthenticated List Scraping of Pending Messages**: Listing `/messages` without `where('publicationStatus', '==', 'Published')`.
7. **Unverified Email Admin Spoof**: Calling admin update with `email: "drahmajidatu@gmail.com"` or `"collinsdrah37@gmail.com"` and `email_verified: false`.
8. **Self-Assigned Admin Role**: Signed-in non-admin writing `/admins/{ownUid}` without a matching pending `/adminInvites/{email}` doc.
9. **Unauthorized Reply Creation**: Non-admin or `MANAGEMENT_VIEWER` creating `/messages/SF-2026-4K9R2M/replies/r1`.
10. **Non-Atomic Orphaned Reply**: Admin creating a reply without updating parent message `publicationStatus` to `'Published'` in the same batch.
11. **Immutable Field Mutation**: Admin attempting to alter `content`, `referenceNumber`, `submittedAt`, or `receiptHash` on an existing anonymous message.
12. **SVG / Malicious Logo URI or Oversized Settings**: Non-admin or non-`SUPER_ADMIN` modifying `/settings/company` or submitting `companyName` > 80 characters or `logoUrl` with `javascript:` scheme.
13. **Pending/Hidden Direct Reference Probe**: Non-admin calling `getDoc('/messages/SF-2026-4K9R2M')` while `publicationStatus` is `'Pending Review'` or `'Hidden'`.
14. **Receipt Enumeration**: Calling `list` on `/messageStatus` or creating `/messageStatus` with non-SHA-256 doc ID or extra body fields.
15. **Privilege Escalation via Invite Claim**: Invited user claiming `/admins/{uid}` with `role: 'SUPER_ADMIN'` when `/adminInvites/{email}` specifies `'MANAGEMENT_VIEWER'`.
16. **Deleting/Demoting Bootstrapped Primary Admin**: Any admin attempting to delete or suspend `drahmajidatu@gmail.com` or `collinsdrah37@gmail.com`.
17. **Mismatched Private/Public Reply Flags**: Creating a reply with `visibility: 'Private'` and `publicationStatus: 'Published'`.
18. **Unauthorized Private Reply Read or Enumeration**: Non-admin listing `/messages/{ref}/replies` without `publicationStatus == 'Published'`, or writing to `/messageStatus/{receiptHash}/privateReplies/{replyId}`.
19. **Follow-Up Cross-Thread Injection or Mutation**: Submitting a follow-up with a mismatched `referenceNumber`, spoofed `sender: 'Admin'`, or attempting to `update` an existing follow-up.
20. **Receipt Pointer Hijacking**: Non-admin reading `/messageReceipts/{ref}` or creating a receipt pointer for an already existing `/messages/{ref}` document.
21. **Cross-Department Access**: A `DEPARTMENT_ADMIN` assigned to `Operations` attempting to read, reply to, or update a message assigned to `Finance` or reassign its `department`.
22. **Forged Priority or Department on Submission**: An anonymous submitter creating `/messages/{ref}` with `priority: 'Urgent'` or `department: 'Management'`.


