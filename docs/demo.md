# 2-Minute Demo Flow

## 1) Install + run
From repo root:

- `pnpm install`

Terminal A (API):
- `pnpm -C apps/api dev`

Terminal B (Web):
- `pnpm -C apps/web dev`

## 2) Seed demo data (recommended)
If you don’t have a TS runner installed, do:

- `pnpm -C apps/api add -D tsx`

Then run:

- `pnpm -C apps/api tsx scripts/seed-demo.ts --reset`

The script prints:
- demo login email/password
- 2 trustee portal links + trustee codes

## 3) What to click (end-to-end)
1. Open web app (Vite usually: `http://localhost:5173`)
2. Login using the demo email/password printed by the script
3. Dashboard → Unlock vault (same password)
4. Trustees page:
   - see the seeded trustees
   - click **Trigger release (demo)**
5. Open each trustee portal link:
   - enter that trustee’s code
   - each trustee gets a “share”
6. Copy a share from Trustee A, paste into Trustee B’s “other shares” box
7. Click **Combine shares + decrypt vault**
8. You should see decrypted vault items appear client-side.

## 4) Audit log page
- Open `/audit`
- Click “Verify integrity” (should be green/ok)
- Use filters to view events by category