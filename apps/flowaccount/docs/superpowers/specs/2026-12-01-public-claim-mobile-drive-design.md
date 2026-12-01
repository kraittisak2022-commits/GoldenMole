# Public Claim Page — Mobile-First UX & Multi-Photo Google Drive Receipts Design

**Date:** 2026-12-01  
**App:** `apps/flowaccount`  
**Route:** `/claim/:token` (public self-claim) and `/reimbursements` (admin view)

## 1. Goals
1. **Google Drive Multi-Receipt Storage:** Store receipt attachments uploaded from `/claim/:token` in Google Drive (not Supabase Storage) and allow attaching multiple photos/PDFs per line item.
2. **Mobile-First Minimalist UX/UI:** Redesign `ClaimPage` to feel calm, clean, thumb-friendly, and effortless on phones (iOS/Android), while remaining sharp on desktop.
3. **Button Copy Update:** Rename the submit button from `"ส่งรายการเบิกคืน"` to `"ส่งข้อมูล"`.
4. **Admin Multi-Receipt Visibility:** Display attached receipts (single legacy URL or multiple Google Drive files) inside `ReimbursementsPage` with a clean gallery preview modal.

## 2. Architecture Decisions

### 2.1 Token-Authorized Public Google Drive Upload
- Reuses the existing server-side Google Drive OAuth refresh token in `ph_settings` (`api/_lib/landDriveServer.ts`) so field staff never need to log in to Google.
- Adds two dedicated Vercel Serverless / Vite dev API endpoints:
  - `POST /api/drive/claim-start`
  - `POST /api/drive/claim-complete`
- Both endpoints authorize the request by verifying `shareToken` against active rows in `fa_reimb_payers` (`inactive = false`). Invalid or inactive tokens return `401 invalid_claim_token`.
- Folder hierarchy on Google Drive matches `apps/photo` (`https://photo.goldenmole.pro/`), cached in `ph_drive_folders` with concurrency-safe upsert and shared anyone-with-link reader:
  - `GoldenMole Reimbursements / <พ.ศ. เช่น 2569> / <MM-เดือน เช่น 10-ตุลาคม> / <ชื่อผู้สำรองจ่าย>`
- Resumable browser-to-Drive chunked uploads follow `apps/photo` (`bytes */total` resume recovery, retry without re-uploading already-uploaded `driveFileId`, mobile Wake Lock + `beforeunload` guard, and `lh3.googleusercontent.com` → `drive.google.com/thumbnail` fallback with `referrerPolicy="no-referrer"`).
- **Unconnected / Unconfigured Behavior (User-Approved):** Do NOT fall back to Supabase Storage. Return `503` with a clear Thai message instructing admin to connect Google Drive. Local development supports `DRIVE_MOCK_API=1`.

### 2.2 Backward-Compatible Multi-Receipt Persistence
- Uses existing `fa_reimbursements.receipt_url` (`TEXT`) column — zero DB schema migration needed.
- New utility `src/lib/reimbursementReceipts.ts`:
  - `ReimbursementReceipt`: `{ url, name, mimeType, sizeBytes?, driveFileId?, driveFolderId?, previewUrl?, thumbUrl?, downloadUrl? }`
  - `parseReceiptAttachments(raw?: string | null): ReimbursementReceipt[]`:
    - `null` / empty → `[]`
    - JSON array of receipt objects (or URL strings) → normalized `ReimbursementReceipt[]`
    - Legacy plain URL string → single-item `ReimbursementReceipt[]`
  - `serializeReceiptAttachments(receipts: ReimbursementReceipt[]): string | null`:
    - Empty → `null`
    - Non-empty → compact JSON string

### 2.3 Mobile-First Minimalist UI (`ClaimPage.tsx`)
- **Visual Direction:** Quiet Utility minimalism matching FlowAccount tokens (`#F8FAFC` canvas, `#FFFFFF` cards with subtle `border-slate-200/80`, `#0F172A` ink, `#0369A1` accent, `Kanit` font with `tabular-nums`).
- **Layout:** Single-column `max-w-lg` layout with generous breathing room and `16px` (`text-base`) inputs to prevent iOS Safari focus zoom.
- **Header:** Compact sticky/clean top card with payer pill (`ผู้เบิก: <ชื่อ>`) and inline date selector (`วันที่จ่าย`).
- **Line Item Cards:** Numbered header (`รายการที่ 1`), description field, compact mobile two-column row for `จำนวน` + `ราคา (บาท)`, and multi-photo receipt uploader:
  - Two tactile triggers: **"ถ่ายรูป"** (`capture="environment"`) and **"เลือกรูปเพิ่ม"** (`multiple` image + PDF).
  - Appends newly picked files instead of overwriting.
  - Responsive thumbnail grid with tap-to-preview and per-file remove (`×`) button.
  - Live upload progress feedback during submission.
- **Sticky Bottom Action Bar:** Respects `env(safe-area-inset-bottom)`, shows live item count + photo count + grand total, and full-width primary CTA button labeled **`ส่งข้อมูล`**.
- **Success Screen:** Minimalist confirmation card summarizing submitted date, item count, total amount, and uploaded Google Drive receipt count, with `"ส่งรายการเพิ่ม"` CTA.

### 2.4 Admin Multi-Receipt Viewer (`ReimbursementsPage.tsx`)
- Adds a `ใบเสร็จ` column to the reimbursement table showing `ดูใบเสร็จ (N)` when attachments exist (supporting both legacy single URLs and new multi-file Google Drive JSON).
- Clicking opens shared `ReceiptGalleryModal` with thumbnail strip, image/PDF preview, and external `"เปิดใน Google Drive"` link.
