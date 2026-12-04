# BisFlow Multi-Tenant Firestore Security Specification

## 1. Data Invariants
1. **Persistent User Profiles & Anti-Privilege-Escalation**: Every authenticated user creates and maintains a persistent profile at `/users/{userId}` where `userId == request.auth.uid`. Non-admin users MUST create with `role == 'user'` and `active == true`, and can NEVER modify `role` or `active`. Only a verified platform admin (`danilovilya18ge@gmail.com` or an entry in `/admins/{uid}`) may read/list all users or modify RBAC fields (`role`, `active`).
2. **Strict Multi-Tenant Ownership**: Every `/companies/{companyId}` document belongs strictly to one authenticated, email-verified user (`ownerId == request.auth.uid`) or is inspected by a verified platform admin. Regular users can never read, list, create, update, or delete another user's company or its subcollections.
3. **Master Gate Relational Sync**: Every subcollection document (`products`, `orders`, `clients`, `couriers`, `expenses`, `settings`, `syncLogs`) MUST verify via `get(/databases/$(database)/documents/companies/$(companyId))` that the parent company exists and `ownerId == request.auth.uid` (or `isAdmin()`) on single-document operations (`get`, `create`, `update`, `delete`), and enforce `incoming().companyId == companyId` and `incoming().ownerId == parent.ownerId`.
4. **Secure List Queries**: Every `allow list` rule strictly evaluates `isAdmin() || (isVerified() && existing().ownerId == request.auth.uid)` without calling `get()` or `exists()` inside `allow list` (except `/admins` lookup inside `isAdmin()`).
5. **Temporal & Field Immutability**: `id`, `ownerId`, `companyId`, and `createdAt` are immutable after creation. All `createdAt` (on create) and `updatedAt` (on create/update) MUST equal `request.time`.
6. **Strict Key & Size Guards**: Every document uses a standalone `isValid[Entity](data)` helper checking `hasAll`, `hasOnly`, data types, numeric ranges, array length bounds, and string `.size()` limits. Every single-doc path variable is validated with `isValidId()`.
7. **PII Isolation**: User emails, client phone numbers, addresses, and company tax IDs are readable only by the verified owner or verified platform admin.

## 2. The "Dirty Dozen" Attack Payloads (All MUST return PERMISSION_DENIED)
1. **Self-Assigned Admin Role on Signup**: Regular user creates `/users/{uid}` with `{ role: "platform_admin", ... }`.
2. **Role Escalation on Update**: Regular user updates `/users/{uid}` changing `role` to `"platform_admin"` or setting `active: true` when suspended.
3. **Identity Spoofing on Company Create**: User A creates `/companies/comp-1` with `{ ownerId: "user-B", ... }`.
4. **Unverified Email Write**: User with `email_verified: false` tries to create a user profile, company, or product.
5. **Shadow Field Injection**: Owner updates `/companies/comp-1/products/p1` adding `{ isFeaturedByAdmin: true }`.
6. **Cross-Tenant Read (PII Leak)**: User B attempts `get` on `/companies/comp-A/clients/cl-1` or `/users/user-A`.
7. **Unscoped List Scraping**: User B queries `collection(db, "companies")` without `where("ownerId", "==", userB.uid)` or queries `collection(db, "users")`.
8. **Orphaned Subcollection Write**: User A creates `/companies/nonexistent-id/products/p1`.
9. **Cross-Company Pointer Mismatch**: Owner of `comp-A` creates `/companies/comp-A/orders/ord-1` with `companyId: "comp-B"`.
10. **Immutable Owner/Timestamp Tampering**: Owner updates `/companies/comp-A/orders/ord-1` changing `ownerId` or `createdAt`, or creates with client-forged `createdAt`.
11. **ID Poisoning**: Owner attempts to create `/companies/comp-A/products/bad..id` or a 200-character ID.
12. **Value Poisoning on Update**: Owner updates `/companies/comp-A/products/p1` setting `price: -999999` or `name: <5000-char string>`, or updates `/companies/comp-A/syncLogs/log-1`.
