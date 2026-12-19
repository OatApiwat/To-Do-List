# Project Gantt (ToDoList)

ระบบจัดการโปรเจกต์และ Gantt Chart ตาม `Requirements.md` และ `Development-Plan.md` ใช้งานได้ทั้งภาษาไทยและอังกฤษ (ปุ่ม TH / EN มุมซ้ายบน)

- `client/` React + Vite + Tailwind CSS + TanStack Query/Virtual + Zustand
- `server/` Express + Prisma (PostgreSQL)

## สิ่งที่ต้องติดตั้ง
- Node.js 20 LTS ขึ้นไป
- PostgreSQL 15+ (ติดตั้งบน Windows ได้ตรงๆ ไม่ต้องใช้ Docker)

## เริ่มใช้งานครั้งแรก

```bash
npm install

# 1) สร้างไฟล์ตั้งค่า (Windows: copy server\.env.example server\.env)
#    แล้วแก้ DATABASE_URL ใน server/.env เป็น
#    postgresql://postgres:<รหัสของ postgres>@localhost:5432/todolist?schema=public
#    (ถ้าใช้ Docker แทน: npm run db:up แล้วใช้ค่าเดิมใน .env.example ได้เลย)

# 2) สร้างตารางและบัญชีเริ่มต้น
npm run db:migrate
npm run db:seed

# 3) รันทั้ง API และหน้าเว็บ
npm run dev
```

- หน้าเว็บ: http://localhost:5173
- บัญชีเริ่มต้น: `admin` / `admin` (ระบบบังคับเปลี่ยนรหัสผ่านเมื่อเข้าครั้งแรก)

## ข้อมูลตัวอย่าง (ไม่บังคับ)

```bash
npm run db:seed-demo
```

สร้างแผนก 5 แผนก, ผู้ใช้/PIC 5 คน (รหัสผ่าน `password`: somchai, suda, anan, malee, pm1) และโปรเจกต์ตัวอย่างที่มี 504 งานย่อย ใช้ทดสอบความลื่นของ Gantt รันซ้ำได้ (จะแทนที่โปรเจกต์ตัวอย่างเดิม)

## รันด้วย Docker (พร้อมสำรองข้อมูลอัตโนมัติ)

ต้องมี Docker Desktop / Docker Engine — ไม่ต้องติดตั้ง Node หรือ PostgreSQL บนเครื่องเลย

```bash
# 1) คัดลอกไฟล์ตั้งค่าแล้วแก้ JWT_SECRET (สำคัญ: อย่างน้อย 32 ตัวอักษร)
copy .env.docker.example .env     # Windows

# 2) build และเปิดทั้งระบบ (ฐานข้อมูล + app + ตัวสำรองข้อมูล) — หรือดับเบิลคลิก docker-up.bat
docker compose up -d --build
```

- เปิด http://localhost:4000 (บัญชีเริ่มต้น `admin` / `admin`)
- `migrate` service จะสร้างตารางและบัญชี admin ให้อัตโนมัติตอนเปิดครั้งแรก

### การสำรองข้อมูล (backup)

- service ชื่อ `backup` จะ `pg_dump` ฐานข้อมูล + ไฟล์แนบงาน (uploads) ทุกวัน (แก้ `BACKUP_INTERVAL_SECONDS`) เก็บเป็น `backups\todolist-<วันเวลา>.dump` (+ `-files.zip`) รูปแบบเดียวกับ `backup.bat` และลบไฟล์เก่าเกิน `BACKUP_RETENTION_DAYS` วัน
- สำรองทันที: ดับเบิลคลิก `docker-backup.bat` หรือ `docker compose run --rm backup once`
- กู้คืน: `docker compose stop app` → `docker compose run --rm --no-deps --entrypoint /scripts/restore.sh backup [ไฟล์.dump]` → `docker compose up -d app` (ไม่ระบุไฟล์ = ใช้ล่าสุด; ไฟล์จาก `backup.bat` ของเครื่อง Windows ก็ใช้ได้)
- นำไฟล์ `.dump` ไปคืนบนเครื่อง Windows: คัดลอกไปโฟลเดอร์ `backups\` แล้วรัน `restore.bat` ตามเดิม

## การใช้งานโดยย่อ

| บทบาท | ทำอะไรได้ |
|---|---|
| Admin | ทุกอย่าง รวมถึงหน้าตั้งค่า (ผู้ใช้, แผนก, PIC, วันหยุด) |
| Project Manager | สร้างโปรเจกต์ และจัดการโปรเจกต์ที่ตัวเองเป็นเจ้าของ |
| User | ดูโปรเจกต์ที่มีส่วนร่วม อัปเดต Progress และจบงานที่ตัวเองรับผิดชอบ |

- ผูก PIC กับบัญชีผู้ใช้ที่ Settings > ผู้รับผิดชอบ (PIC) เพื่อให้คนนั้นเห็นงานของตัวเองใน Daily Task
- งานหลักคำนวณวันที่, Progress (ถ่วงน้ำหนักตามวันทำงาน) และ Actual จากงานย่อยอัตโนมัติ
- Actual เริ่มถูกบันทึกเมื่อ Progress มากกว่า 0 และ Actual สิ้นสุดเมื่อ Progress ถึง 100% หรือกด "จบงาน"
- Gantt: ลากแท่ง Plan เพื่อเลื่อนวัน ลากขอบเพื่อปรับระยะเวลา ซูมรายวัน/สัปดาห์/เดือน และกรองตาม PIC, แผนก, สถานะ, ช่วงวันที่
- ส่งออก: Excel (.xlsx) และ PowerPoint (.pptx) ตามภาษาที่เลือกอยู่

## คำสั่งอื่น
| คำสั่ง | หน้าที่ |
|---|---|
| `npm test` | รัน unit test ของ logic คำนวณวันที่และ Progress |
| `npm run typecheck` | ตรวจ TypeScript ทั้ง client และ server |
| `npm run build` | build สำหรับ production |

`server/.env` ใช้ค่าสำหรับเครื่อง dev ถ้าจะใช้งานจริงให้เปลี่ยน `JWT_SECRET` เป็นค่าสุ่มยาวๆ
