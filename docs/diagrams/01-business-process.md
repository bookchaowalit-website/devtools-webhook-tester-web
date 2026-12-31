# 01 — Business process (As-Is / To-Be)

devtools-webhook-tester-web คือที่รับ webhook ชั่วคราวแบบไม่ต้องมีบัญชี: นักพัฒนาได้ capture URL เพื่อดู method, header และ body ที่ส่งมา โดยเก็บใน memory ของ server instance เดียว (หายเมื่อ cold start; คิวที่ idle เกิน 1 ชั่วโมงจะถูกลบเมื่อมี webhook ใหม่เข้ามา ไม่ใช่ลบเมื่อครบ 1 ชั่วโมงพอดี) และมี `/api/mcp` ให้ agent อ่านคิวเดียวกัน

Last reviewed: 2026-11-28 · commit `069744a`

## As-Is (จากโค้ดวันนี้)

```mermaid
flowchart LR
  DEV["นักพัฒนา เปิดหน้า /"] --> HOOKID["สร้าง hook id (UUID) เก็บใน localStorage"]
  HOOKID --> URL["แสดง capture URL /api/hook/id + Copy + Send test"]
  SENDER["ระบบต้นทางส่ง webhook (GET/POST/PUT/PATCH/DELETE)"] --> CAP["/api/hook/id"]
  CAP -->|"id ไม่ใช่ 1-64 ตัวอักษร A-Z a-z 0-9 - _"| BAD["400"]
  CAP --> SAN["sanitizeHeaders ตามชื่อ header เท่านั้น: ชื่อตรงกฎ/แพตเทิร์น credential = [redacted], ตัด header IP ที่รู้จักและ x-vercel-* (header ชื่ออื่นเก็บค่าเดิม)"]
  SAN --> STORE[("webhook-store ใน memory ต่อ instance: 50 req/hook, 200 hooks, idle เกิน 1 ชม. ถูก prune ตอนมี capture ใหม่ (อ่านไม่ลบ), body ตัดที่ 65,536 หน่วย UTF-16 ไม่ใช่ไบต์ และไม่ตัดอีโมจิครึ่งตัว")]
  DEV --> POLL["หน้า poll GET /api/hook/id/requests ทุก 2.5 วินาที"]
  POLL --> STORE
  POLL -->|"เข้าถึง server ไม่ได้"| RETRY["แสดง Can't reach the server, retrying"]
  DEV --> CLEAR["Clear queue: DELETE พร้อม ids (ปกติรอ Undo 6 วินาที; reload/ออกจากหน้า (pagehide) = ส่งทันที, โฟกัสใน toast = ตัวจับเวลาหยุด)"]
  SCRIPT["สคริปต์ DELETE /requests ไม่มี body (0 ไบต์)"] -->|"200 ล้างทั้งคิว"| STORE
  CLEAR -->|"body มาไม่ครบ/ใหญ่เกิน/ids ผิดรูป"| REJ["400 หรือ 413 ไม่ลบอะไร"]
  CLEAR --> STORE
  AGENT["MCP client"] --> MCP["POST /api/mcp : list_requests, get_request"]
  MCP --> STORE
  MCP -->|"hookId ผิด, tool/method ไม่รู้จัก"| RPCERR["JSON-RPC error"]
  CAP -->|"error"| SENTRY["Sentry ถ้ามี DSN (ตัด request/user/breadcrumbs/extra/frame vars; error จาก browser และ server)"]
```

Sources: `app/page.tsx`, `app/api/hook/[id]/route.ts`, `app/api/hook/[id]/requests/route.ts`, `app/api/mcp/route.ts`, `lib/webhook-store.ts`, `lib/redact-headers.ts`, `lib/sentry.ts`, `PRODUCT.md`

หมายเหตุจากโค้ด: ใครรู้ URL ก็อ่านและล้างคิวได้ (ไม่มีการยืนยันตัวตน); เมื่อมีหลาย serverless instance คิวอาจไม่ตรงกัน; ขีดจำกัดที่ยอมรับแล้วระบุใน `PRODUCT.md` §Known limits (frozen 2026-11-20). สถานะ deploy: Vercel Git link ของโปรเจกต์ `bookchaowalit-webhook-tester-frontend` deploy push ไป `main` (ตรวจผ่าน Vercel API 2026-11-28); production รัน 069744a ผ่าน Vercel Git; `main` HEAD e812c02 นำหน้าเฉพาะ commit ใน docs/ (ตรวจ 2026-11-28)

## To-Be (`PRODUCT.md` §Live URL and deploy state)

```mermaid
flowchart LR
  OWNER["owner push main + CI"] --> DEPLOY["Vercel Git deploy จาก repo นี้ (push = deploy)"]
  DEPLOY --> SITE["webhook-tester.bookchaowalit.com รุ่นล่าสุด"]
```

Sources: `PRODUCT.md` (owner action D9: reconnect Vercel Git to this repository)

## Gap

| ID | As-Is → To-Be | Status | Owner | Evidence |
|---|---|---|---|---|
| G1 | deploy ด้วย Vercel CLI, Git link ชี้ repo เก่า (ณ 2026-10-23) → เชื่อม Vercel Git กับ repo นี้ | done | owner | `PRODUCT.md` §Live URL and deploy state (owner action D9); Vercel API 2026-11-28: project `bookchaowalit-webhook-tester-frontend` Git link → `bookchaowalit-website/devtools-webhook-tester-web`, production branch `main` |

## Open questions

- ไม่มีคำถามค้างเรื่อง Vercel Git link: ตรวจผ่าน Vercel API แล้ว 2026-11-28 (ดู G1)
