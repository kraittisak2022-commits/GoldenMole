# FlowAccount – Vercel deploy checklist

The app code is on `main` under `apps/flowaccount/`.

**Vercel project:** `goldenmole-flowaccount` (id `prj_rbJ921rOo6hzLGRK2n8OqZS7tD2k`)  
**Root Directory:** `apps/flowaccount` (already set)  
**Git:** `kraittisak2022-commits/GoldenMole` → production branch `main`

## Environment Variables (Vercel Dashboard → Settings → Environment Variables)

1. **Database (Required)**:
   - `VITE_SUPABASE_URL` (same as `golden-mole` / `photo`)
   - `VITE_SUPABASE_ANON_KEY`
2. **Google Drive Document Storage for Land Deals (`/api/drive/*`)**:
   - `SUPABASE_SERVICE_ROLE_KEY` (same service_role key as `photo`)
   - `GOOGLE_CLIENT_ID` (same Google OAuth Client ID as `photo`, with Authorized redirect URI `https://flowaccount.goldenmole.pro/api/drive/callback` added if connecting directly from FlowAccount)
   - `GOOGLE_CLIENT_SECRET` (same secret as `photo`)
   - `FLOWACCOUNT_SESSION_SECRET` (40+ random ASCII chars, or reuse `PHOTO_SESSION_SECRET`)
   - *Note:* FlowAccount shares the connected Google Drive account in `ph_settings` (`id = 1`) and stores land documents cleanly under `GoldenMole Land / <โครงการ> / <โฉนด>`.

## Domains & Verify

1. **Settings → Domains** → `flowaccount.goldenmole.pro`
2. **Deployments → Redeploy** after adding env vars
3. Open `https://flowaccount.goldenmole.pro/login`, sign in with a **SuperAdmin**, and open `/land` to verify Google Drive status (`เชื่อมต่อแล้ว`) and upload PDF/image deeds & receipts.
