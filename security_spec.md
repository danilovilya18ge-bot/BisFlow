# BisFlow Multi-Tenant Firestore Security Specification

## 1. Data Invariants
1. **Strict Multi-Tenant Ownership**: Every `/companies/{companyId}` document belongs strictly to one authenticated, email-verified user (`ownerId == request.auth.uid`). Users can create and manage multiple companies of their own, and can never read, list, create, update, or delete another user's company or its subcollections.
2. **Master Gate Relational Sync**: Every subcollection document (`products`, `orders`, `clients`, `couriers`, `expenses`, `settings`, `syncLogs`) MUST verify via `get(/databases/$(database)/documents/companies/$(companyId))` that the parent company exists and `ownerId == request.auth.uid` on single-document operations (`get`, `create`, `update`, `delete`), and enforce `incoming().companyId == companyId` and `incoming().ownerId == request.auth.uid`.
3. **Secure List Queries**: Every `allow list` rule strictly evaluates `isSignedIn() && isVerified() && existing().ownerId == request.auth.uid` without calling `get()` or `exists()` inside `allow list`.
4. **Temporal & Field Immutability**: `id`, `ownerId`, `companyId`, and `createdAt` are immutable after creation. All `createdAt` (on create) and `updatedAt` (on create/update) MUST equal `request.time`.
5. **Strict Key & Size Guards**: Every document uses a standalone `isValid[Entity](data)` helper checking `hasAll`, `hasOnly`, data types, numeric ranges, array length bounds, and string `.size()` limits. Every single-doc path variable is validated with `isValidId()`.
6. **PII Isolation**: Client phone numbers, emails, addresses, and company tax IDs are readable only by the verified `ownerId`.

## 2. The "Dirty Dozen" Attack Payloads (All MUST return PERMISSION_DENIED)
1. **Identity Spoofing on Create**: User A creates `/companies/comp-1` with `{ ownerId: "user-B", ... }`.
2. **Unverified Email Write**: User with `email_verified: false` tries to create a company or product.
3. **Shadow Field Injection**: Owner updates `/companies/comp-1/products/p1` adding `{ isFeaturedByAdmin: true }`.
4. **Cross-Tenant Read (PII Leak)**: User B attempts `get` on `/companies/comp-A/clients/cl-1`.
5. **Unscoped List Scraping**: User B queries `collection(db, "companies")` without `where("ownerId", "==", userB.uid)`.
6. **Orphaned Subcollection Write**: User A creates `/companies/nonexistent-id/products/p1`.
7. **Cross-Company Pointer Mismatch**: Owner of `comp-A` creates `/companies/comp-A/orders/ord-1` with `companyId: "comp-B"`.
8. **Immutable Owner Tampering**: Owner updates `/companies/comp-A/orders/ord-1` changing `ownerId` or `createdAt`.
9. **Client Timestamp Forgery**: Owner creates a product with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
10. **ID Poisoning**: Owner attempts to create `/companies/comp-A/products/bad..id/../../etc` or a 200-character ID.
11. **Value Poisoning on Update**: Owner updates `/companies/comp-A/products/p1` setting `price: -999999` or `name: <5000-char string>`.
12. **Audit Log Tampering**: Owner attempts to `update` or `delete` `/companies/comp-A/syncLogs/log-1`.
