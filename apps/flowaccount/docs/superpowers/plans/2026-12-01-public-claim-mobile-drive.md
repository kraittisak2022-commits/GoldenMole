# Public Claim Mobile UX & Multi-Photo Google Drive Receipts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task using TDD (`superpowers:test-driven-development`). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable multi-photo Google Drive receipt uploads on `/claim/:token`, redesign the public claim page with a mobile-first minimalist UI and `"ส่งข้อมูล"` CTA, and add a multi-receipt gallery viewer in `ReimbursementsPage`.

**Architecture:** Share-token-verified serverless endpoints (`/api/drive/claim-start`, `/api/drive/claim-complete`) reuse `ph_settings` Google Drive OAuth from `api/_lib/landDriveServer.ts` to upload files into `GoldenMole Reimbursements/<payerName>/<YYYY-MM>`. Receipts are stored backward-compatibly as JSON in `fa_reimbursements.receipt_url` via `src/lib/reimbursementReceipts.ts`, uploaded by `src/data/claimDriveUpload.ts`, rendered in a redesigned mobile-first `ClaimPage.tsx`, and inspected via `ReceiptGalleryModal.tsx` in both `ClaimPage` and `ReimbursementsPage`.

**Tech Stack:** React 18, TypeScript, Tailwind CSS 3, Lucide icons, Vite devApi / Vercel Serverless Functions, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-01-public-claim-mobile-drive-design.md`

## Global Constraints
- Submit button text on `/claim/:token` MUST be exact copy `"ส่งข้อมูล"` (replacing `"ส่งรายการเบิกคืน"`).
- Receipt attachments MUST go to Google Drive only (no silent fallback to Supabase Storage); disconnected/unconfigured Drive returns a clear Thai message instructing admin to connect Google Drive (`DRIVE_MOCK_API=1` supported locally).
- Multiple photos/PDFs per line item MUST append across repeated picks and support removing individual files.
- Legacy single-URL `fa_reimbursements.receipt_url` values MUST continue parsing and displaying cleanly without DB migration.
- Mobile inputs use `text-base` (`16px`) and `>= 44px` touch targets; sticky bottom bar respects `safe-area-inset-bottom`.
- Verification must pass `npm run lint`, `npm run build`, and `npm test` with 0 errors and 0 warnings.

## Review Focus
1. Repeated photo picks (camera then gallery) append to existing files for that item without overwriting earlier files — pinned in Task 4 (`ClaimPage.test.tsx`).
2. Unsupported file extension or `> 50 MB` file is rejected immediately with a clear Thai message while keeping previously selected valid files intact — pinned in Task 3 & Task 4.
3. Disconnected/unconfigured Google Drive (`503`) blocks submission with clear Thai instructions for admin and preserves user-entered form inputs — pinned in Task 3 & Task 4.
4. Invalid or inactive `shareToken` sent to `/api/drive/claim-start` or `/api/drive/claim-complete` fails with `401 invalid_claim_token` — pinned in Task 2.
5. Both legacy single-URL `receiptUrl` strings and multi-receipt Google Drive JSON arrays render cleanly in `ReimbursementsPage` and open the gallery modal — pinned in Task 1 & Task 5.

---

### Task 1: Multi-Receipt Parser & Serializer

**Files:**
- Create: `src/lib/reimbursementReceipts.ts`
- Test: `src/lib/reimbursementReceipts.test.ts`

**Interfaces:**
- Produces:
  - `export interface ReimbursementReceipt { url: string; name: string; mimeType: string; sizeBytes?: number; driveFileId?: string | null; driveFolderId?: string | null; previewUrl?: string | null; thumbUrl?: string | null; downloadUrl?: string | null; }`
  - `export function parseReceiptAttachments(raw?: string | null): ReimbursementReceipt[]`
  - `export function serializeReceiptAttachments(receipts: ReimbursementReceipt[]): string | null`
  - `export function isImageReceipt(receipt: Pick<ReimbursementReceipt, 'mimeType' | 'name' | 'url'>): boolean`

- [ ] **Step 1: Write failing tests in `src/lib/reimbursementReceipts.test.ts`** covering empty/null, legacy plain Supabase URL, legacy Google Drive URL (extracting `driveFileId` + `thumbUrl` + `previewUrl`), multi-receipt JSON round-trip, malformed JSON graceful handling, and `isImageReceipt`.
- [ ] **Step 2: Run `npx vitest run src/lib/reimbursementReceipts.test.ts`** — expect FAIL (module not found).
- [ ] **Step 3: Implement `src/lib/reimbursementReceipts.ts`** reusing `extractDriveFileId` and `buildDriveFileUrls` from `src/lib/googleDrive.ts`.
- [ ] **Step 4: Run `npx vitest run src/lib/reimbursementReceipts.test.ts`** — expect PASS.

---

### Task 2: Share-Token-Verified Google Drive Claim API Endpoints

**Files:**
- Modify: `api/_lib/landDriveServer.ts`
- Create: `api/drive/claim-start.ts`
- Create: `api/drive/claim-complete.ts`
- Test: `src/data/claimDriveApi.test.ts`

**Interfaces:**
- Produces in `api/_lib/landDriveServer.ts`:
  - `export const REIMB_DRIVE_ROOT_NAME = 'GoldenMole Reimbursements'`
  - `export async function requireActiveClaimPayer(shareToken: string): Promise<{ id: string; name: string }>`
  - `export async function ensureReimbursementDriveFolder(payerName: string, dateStr?: string): Promise<string>`
- Produces HTTP endpoints:
  - `POST /api/drive/claim-start` -> `{ uploadUrl: string; folderId: string; mockFileId?: string }`
  - `POST /api/drive/claim-complete` -> `{ driveFileId: string; driveFolderId: string | null; name: string; mimeType: string; sizeBytes: number }`

- [ ] **Step 1: Write failing tests in `src/data/claimDriveApi.test.ts`** covering:
  - Missing/empty `shareToken` returns `401 invalid_claim_token` on both `claim-start` and `claim-complete`.
  - Unsupported mime type / oversized file returns `400`.
  - Mock mode (`DRIVE_MOCK_API=1`) accepts valid `shareToken` + file metadata, returns `mockFileId` on `claim-start` and returns normalized file metadata on `claim-complete`.
  - Invalid `fileId` format on `claim-complete` returns `400`.
- [ ] **Step 2: Run `npx vitest run src/data/claimDriveApi.test.ts`** — expect FAIL.
- [ ] **Step 3: Implement helper functions in `api/_lib/landDriveServer.ts` and create `api/drive/claim-start.ts` & `api/drive/claim-complete.ts`**.
- [ ] **Step 4: Run `npx vitest run src/data/claimDriveApi.test.ts`** — expect PASS.

---

### Task 3: Client Google Drive Claim Upload Helper

**Files:**
- Create: `src/data/claimDriveUpload.ts`
- Test: `src/data/claimDriveUpload.test.ts`

**Interfaces:**
- Consumes: `validateLandAttachmentFile`, `uploadResumableToDrive`, `buildDriveFileUrls` from `../lib/googleDrive`; `ReimbursementReceipt` from `../lib/reimbursementReceipts`.
- Produces:
  - `export interface ClaimDriveReadyStatus { ready: boolean; mode: 'server' | 'mock' | 'unconfigured'; email: string | null; rootFolder: string; }`
  - `export async function checkClaimDriveReady(): Promise<ClaimDriveReadyStatus>`
  - `export async function uploadClaimReceiptToDrive(args: { file: File; shareToken: string; date?: string; onProgress?: (percent: number) => void }): Promise<ReimbursementReceipt>`

- [ ] **Step 1: Write failing tests in `src/data/claimDriveUpload.test.ts`** covering:
  - 3-step resumable upload (`claim-start` -> `uploadResumableToDrive` -> `claim-complete`) returning `ReimbursementReceipt` with Drive URLs & progress callbacks.
  - Mock server response (`mockFileId` with empty `uploadUrl`) completing cleanly without XHR upload.
  - Rejects unsupported extensions / oversized files before calling `fetch`.
  - Translates `503 drive_not_connected` / `not_configured` into clear Thai error telling user to contact admin to connect Google Drive.
  - `checkClaimDriveReady()` returns `ready: true` when connected/mock, `ready: false` when unconfigured/disconnected/network error.
- [ ] **Step 2: Run `npx vitest run src/data/claimDriveUpload.test.ts`** — expect FAIL.
- [ ] **Step 3: Implement `src/data/claimDriveUpload.ts`**.
- [ ] **Step 4: Run `npx vitest run src/data/claimDriveUpload.test.ts`** — expect PASS.

---

### Task 4: Reusable Receipt Gallery Modal & Mobile-First Minimalist `ClaimPage`

**Files:**
- Create: `src/components/ReceiptGalleryModal.tsx`
- Modify: `src/pages/ClaimPage.tsx`
- Test: `src/pages/ClaimPage.test.tsx`

**Interfaces:**
- Produces `ReceiptGalleryModal({ open, title, receipts, initialIndex, onClose })` accepting `ReimbursementReceipt[]`.
- Consumes in `ClaimPage.tsx`: `getPayerByToken`, `saveReimbursementBatch`, `checkClaimDriveReady`, `uploadClaimReceiptToDrive`, `serializeReceiptAttachments`, `validateLandAttachmentFile`, `ReceiptGalleryModal`.

- [ ] **Step 1: Write failing tests in `src/pages/ClaimPage.test.tsx`** covering:
  - Renders payer name, minimalist form fields, and submit button labeled exact copy `"ส่งข้อมูล"` (and NOT `"ส่งรายการเบิกคืน"`).
  - Supports attaching multiple photos per item across repeated picks (append without overwriting) and removing a single photo.
  - Rejects invalid file type immediately without losing already-selected valid files.
  - Uploads all attached photos to Google Drive via `uploadClaimReceiptToDrive` and saves serialized JSON array into `saveReimbursementBatch` `receiptUrl`, then renders confirmation screen with summary.
  - Preserves entered items and shows clear Thai error when Drive upload fails (`drive_not_connected`).
  - Displays non-blocking Drive notice when `checkClaimDriveReady()` returns `ready: false`.
- [ ] **Step 2: Run `npx vitest run src/pages/ClaimPage.test.tsx`** — expect FAIL.
- [ ] **Step 3: Create `src/components/ReceiptGalleryModal.tsx` and redesign `src/pages/ClaimPage.tsx`** with mobile-first minimalist styling, camera + multi-photo triggers, thumbnail previews, upload progress, and sticky bottom bar with `"ส่งข้อมูล"`.
- [ ] **Step 4: Run `npx vitest run src/pages/ClaimPage.test.tsx`** — expect PASS.

---

### Task 5: Admin Multi-Receipt Viewer in `ReimbursementsPage`

**Files:**
- Modify: `src/pages/ReimbursementsPage.tsx`
- Modify: `src/pages/ReimbursementsPage.test.tsx`

**Interfaces:**
- Consumes: `parseReceiptAttachments`, `ReimbursementReceipt` from `../lib/reimbursementReceipts`; `ReceiptGalleryModal` from `../components/ReceiptGalleryModal`.

- [ ] **Step 1: Add failing test cases in `src/pages/ReimbursementsPage.test.tsx`** verifying:
  - Legacy single URL `receiptUrl` shows `ดูใบเสร็จ (1)` button and opens modal showing the receipt.
  - Multi-receipt Google Drive JSON `receiptUrl` shows `ดูใบเสร็จ (2)` button, opens modal, and lets admin view/switch between both receipts and open in Google Drive.
  - Rows with no `receiptUrl` display `—`.
- [ ] **Step 2: Run `npx vitest run src/pages/ReimbursementsPage.test.tsx`** — expect FAIL.
- [ ] **Step 3: Update `src/pages/ReimbursementsPage.tsx`** to add the `ใบเสร็จ` column and `<ReceiptGalleryModal>` state.
- [ ] **Step 4: Run `npx vitest run src/pages/ReimbursementsPage.test.tsx`** — expect PASS.

---

### Task 6: Final Verification & Fresh Review

- [ ] **Step 1: Run `npm run lint`** — expect 0 errors, 0 warnings.
- [ ] **Step 2: Run `npm run build`** — expect exit 0 (`tsc --noEmit && vite build`).
- [ ] **Step 3: Run full `npm test`** — expect all test files and tests passing.
- [ ] **Step 4: Visual/review check** — inspect diff & verify mobile/desktop rendering on dev server if helpful, check all Review Focus items, and report exact evidence.
