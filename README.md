# EstateShield — Digital Will Manager 🛡️
**Client-side encrypted vault + deadman switch + trustee recovery (2-of-N) + tamper-evident audit log + encrypted attachments**

EstateShield is a security-focused **digital inheritance** system where sensitive data is **encrypted in the browser** and stored on the server as **ciphertext only**. It includes a **deadman switch**, **trustee-based release approvals**, a **trustee recovery portal**, **tamper-evident audit logging (hash chain)**, and **encrypted file attachments (PDF/images)** — all protected by clear crypto boundaries and verification.

---

## ⭐ What this project demonstrates 
- **Applied cryptography** with clear client/server boundaries (WebCrypto **AES-GCM**, **PBKDF2**)
- **Zero-knowledge-ish storage**: server never sees vault plaintext (items or files)
- **Workflow engineering**: deadman switch → release events → **approval counting**
- **Trustee recovery design**: **2-of-N** Shamir-style shares + local reconstruction
- **Integrity & forensics**: tamper-evident **audit hash chain** + verification UI
- **Secure UX**: session-only key, auto-lock, least exposure patterns
- **Testing discipline**: API route tests + crypto unit tests

---

## ✅ Key Highlights
- 🔐 **Client-side encryption (AES-GCM)** for vault items and attachments  
- 🧱 **Server stores ciphertext only** (`encB64`, `ivB64`, `tagB64`) — never plaintext  
- ⏳ **Deadman switch** (check-in + grace) triggers release events when check-ins expire  
- 👥 **Trustee workflow**: invite links + **QR invites** + approval progress UI  
- 🧩 **Trustee Portal (`/t/:token`)**: approve → access package → **decrypt vault locally**  
- 🧾 **Audit Log Viewer (`/audit`)**: verify integrity via **hash chain** (tamper detection)  
- 🎛️ **Demo Mode / Seeded Demo** for fast reviewer experience  
- 🧪 **Tests included**: API route tests + crypto unit tests  

---

## 🔒 Features

### 1) Encrypted Vault (Client-side)
- Vault items are encrypted in the browser using **AES-GCM**
- Unlock happens client-side by decrypting a vault key bundle in the browser
- Server stores only ciphertext + AES-GCM params: `encB64`, `ivB64`, `tagB64`
- Supported categories: **credentials**, **document**, **crypto**, **note**
- UI: create/edit/delete, search + category filter, reveal/hide (requires unlock), copy-to-clipboard

### 2) Auto-Lock (Inactivity-Based)
- Vault unlock lives only in `sessionStorage`
- Auto-lock after inactivity (default ~10 minutes)
- Clears decrypted state + re-hides secrets to prevent accidental exposure

### 3) Deadman Switch (Check-in + Grace)
- Configurable schedule: `checkInDays`, `graceDays`, `approvalsRequired`
- Dashboard shows **SAFE / GRACE / TRIGGERED**, countdown timers, next due + grace end time
- One-click check-in resets timers

### 4) Trustee System (2-of-N Recovery)
- Owner adds trustees (name/email)
- Trustees receive **invite link + QR code**
- Owner generates recovery packages:
  - Vault key split into **2-of-N Shamir-style shares**
  - Each trustee gets one **encrypted share package**
  - Each trustee gets a **one-time recovery code** (shown once)

### 5) Trustee UI: QR Invites + Approval Progress
- One-click QR code for invite link
- Release approval progress per event (e.g., **1/2 approvals**)
- Clear UX: setup → generate packages → share invites

### 6) Trustee Portal (Release + Local Decrypt) — `/t/:token`
- Trustee can view release status + approvals count
- Approve release event
- Once released:
  - Enter recovery code → decrypt own share **locally**
  - Paste other trustee share(s) → client combines shares (**2-of-N**) → recover vault key
  - Decrypt vault items **locally in the browser**

### 7) Release Events + Approval Counting
- Release event supports:
  - `approvalsRequired`, `approvalsCount`
  - status: **ACTIVE → RELEASED**
- Trustee approvals are tracked per release event

### 8) Tamper-Evident Audit Log + Web Viewer — `/audit`
- View recent audit events + filter by category: **auth / vault / trustee / release**
- “Verify integrity” button:
  - ✅ Green when chain is valid
  - ❌ Red with the break point if tampered
- Audit events are chained using: `prevHash + eventFields → hash`
- Detects modification, reorder, or deletion attempts

### 9) Encrypted File Attachments (PDF / Images)
- Upload PDF/image → encrypted in browser with vault key (**AES-GCM**)
- Server stores encrypted blob fields (ciphertext + iv + tag)
- Download decrypts locally and saves the original file
- End-to-end encrypted: **client → server ciphertext → client decrypt**

### 10) Demo Mode / Seeded Demo Flow
A fast way for reviewers to try the system:
- Seeds sample vault items + trustees
- Lets reviewers walk through unlock → trustees → release approvals → audit verify → attachments

---

## 🧰 Tech Stack
**Frontend**
- React + TypeScript + Vite
- Tailwind CSS
- WebCrypto API (AES-GCM, PBKDF2)

**Backend**
- Node.js + Express
- Prisma + SQLite
- Argon2 (trustee recovery code hash)
- Audit hash-chain verification

**Testing**
- Vitest + Supertest (API route tests)
- Vitest crypto unit tests (roundtrip + failure cases)

---

## 🚀 Running Locally

### 1) Install dependencies (repo root)

```bash
pnpm install
```

### 2) Start API

```bash
cd apps/api
pnpm dev
```

### 3) Start Web

```bash
cd apps/web
pnpm dev
```

**Open:**

* Web: [http://localhost:5173](http://localhost:5173)
* API: [http://localhost:4000](http://localhost:4000) (or whatever your API prints)

If using a custom API URL, set:

**`apps/web/.env`**

```env
VITE_API_URL=http://localhost:4000
```

---

## 🧪 Running Tests

### API tests

```bash
cd apps/api
pnpm vitest run
```

### Web crypto tests

```bash
cd apps/web
pnpm vitest run
```

---

## ⚡ Quick Demo Flow (2–3 minutes)

1. Register + Login
2. Dashboard → Unlock vault
3. Create a couple encrypted vault items
4. Upload an encrypted attachment (PDF/image)
5. Trustees → add 2 trustees → generate packages → copy codes
6. Trigger release (demo)
7. Open Trustee Portal via invite link / QR:

   * Approve → Access → decrypt share → combine shares → decrypt vault locally
8. Visit `/audit` → Verify integrity (green)

---

## 🔐 Security Summary

See **`docs/security.md`** for the threat model and trust assumptions:

* What is encrypted client-side (and what the server never sees)
* Trustee and device trust assumptions (e.g., device compromise, XSS, extension risk)
* What an attacker gets if they steal the database (ciphertext + integrity evidence)
