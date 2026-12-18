# HOSTEL OS — Commercial Hostel & PG Management SaaS

Production-oriented multi-tenant SaaS for hostels, student accommodations, and PG businesses across India, built with **React + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL, Auth, Storage, RLS, Edge Functions)**.

---

## Portals & Roles

1. **Hostel Admin App (`/admin/*`)**: Dashboard, Residents (Admission/Transfer/Checkout), Rooms & Beds (Buildings/Floors/Occupancy/Maintenance), Fees & Payments (Invoices, Receipts, Razorpay Webhooks, Reminders), Attendance & Outpass (Immutable Ledger, QR), Food & Mess (Separate Intention vs Presence vs Consumption), Complaints, Staff RBAC, Inventory & Expenses, Reports (PDF & Excel).
2. **Resident Mobile-First PWA (`/resident/*`)**: Home, Attendance/Outpass + Expiring QR, One-Tap Food Selection (IST cutoff enforced), Fees & PDF Receipts, Complaints with Photos, Profile & Notification Preferences.
3. **SaaS Super Admin (`/super-admin/*`)**: Platform Overview & Quota Telemetry, Tenant Approval/Suspension, Configurable Subscription Plans (`Starter`, `Professional`, `Enterprise`), Support Tickets & Immutable Audit Log.

---

## Local Development Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and supply your **Supabase URL** and **Anon Key**:
   ```bash
   cp .env.example .env.local
   ```
3. Push PostgreSQL migrations (`supabase/migrations/202612180001` through `0007`) to your Supabase project:
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
4. Optionally apply development seed (`supabase/seed.sql`) and bootstrap your first Platform Super Admin in SQL Editor:
   ```sql
   INSERT INTO public.user_roles (user_id, tenant_id, role, is_active)
   SELECT id, NULL, 'platform_super_admin'::public.app_role, true
   FROM auth.users
   WHERE email = 'founder@your-domain.in'
   ON CONFLICT DO NOTHING;
   ```
5. Run locally and verify tests:
   ```bash
   npm run dev
   npm run build
   npm test
   ```

---

## Supabase Edge Functions & External Credentials

Deploy all 5 Edge Functions:
```bash
supabase functions deploy create-razorpay-order
supabase functions deploy razorpay-webhook --no-verify-jwt
supabase functions deploy verify-attendance-qr
supabase functions deploy dispatch-notification
supabase functions deploy invite-member
```

Set server-side secrets (never put these in `.env.local` or `VITE_*` variables):
```bash
supabase secrets set \
  RAZORPAY_KEY_ID=rzp_live_xxx \
  RAZORPAY_KEY_SECRET=xxx \
  RAZORPAY_WEBHOOK_SECRET=xxx \
  RESEND_API_KEY=re_xxx \
  EMAIL_FROM=notifications@yourdomain.in \
  WHATSAPP_API_TOKEN=xxx \
  WHATSAPP_PHONE_NUMBER_ID=xxx
```

### Integrations Awaiting Credentials
- **Supabase Live Project**: Requires `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`.
- **Razorpay Online Payments**: Order creation and HMAC-SHA256 webhook verification are implemented; requires `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `VITE_RAZORPAY_KEY_ID`.
- **Email & WhatsApp Delivery**: `dispatch-notification` logs honest `awaiting_credentials` statuses until `RESEND_API_KEY` / `WHATSAPP_API_TOKEN` are supplied.

---

## Production Deployment (Vercel + Supabase)

1. Import repository in Vercel (uses `vercel.json` SPA rewrites and security headers).
2. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_URL`, and `VITE_RAZORPAY_KEY_ID` in Vercel Project Settings.
3. Point your custom domain and configure Razorpay Dashboard Webhook URL to:
   `https://<your-project-ref>.supabase.co/functions/v1/razorpay-webhook` (subscribe to `payment.captured`).

## Backup & Rollback Guidance

- **Backups**: Enable Supabase Point-in-Time Recovery (PITR) or scheduled daily `pg_dump` snapshots before schema releases.
- **Database Rollback**: Every migration in `supabase/migrations/` is additive and ordered (`0001`–`0007`). Take a pre-deploy snapshot and restore via PITR if a destructive rollback is required; never delete historical `payments` or `attendance_events` rows in production.
- **Frontend Rollback**: Use Vercel instant deployment promotion to revert to the previous immutable production build.
