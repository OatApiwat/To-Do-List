# แผนการพัฒนา (Development Plan)
**โครงการ:** Web-based Project Management & Gantt Chart System
**อ้างอิง:** `Requirements.md` · **วันที่:** 11 ต.ค. 2026 · **สถานะ:** ร่าง รอ Oat อนุมัติ

---

## 0. สรุปการตัดสินใจหลัก (รออนุมัติ)

| เรื่อง | ข้อเสนอ | เหตุผล |
|---|---|---|
| Gantt Chart | **สร้างเองบน React** (Tree Grid + Timeline แบบ virtualized) | ต้องการแท่ง Plan/Actual คู่กัน, สีตามสถานะ, Tailwind และ 500+ งาน ซึ่ง library ฟรีส่วนใหญ่ทำได้ไม่ครบ (ดูข้อ 5) |
| State Management | **Zustand** + **TanStack Query** | Zustand เบากว่า Redux, TanStack Query จัดการ cache/refetch ของ API |
| ORM / Migration | **Prisma** | Schema อ่านง่าย, migration และ seed (admin/admin) ในตัว |
| Auth | JWT (access token) + bcrypt | ตรงกับ Username/Password ตาม SRS |
| ภาษา | TypeScript ทั้ง frontend และ backend | ลดบั๊กในส่วนคำนวณวันที่และ parent-child sync |
| โครงสร้าง repo | Monorepo `client/` + `server/` (npm workspaces) | รันพร้อมกันได้ง่าย |

---

## 1. Phases และ Milestones

| Phase | เนื้อหา | Milestone (ผลลัพธ์ที่เห็นได้) |
|---|---|---|
| **P0 Setup** | โครง monorepo, Vite + React + Tailwind, Express, PostgreSQL (Docker Compose), Prisma, ESLint/Prettier | `npm run dev` แล้วเปิดหน้าเว็บเปล่าที่ต่อ API ได้ |
| **P1 Auth & RBAC** | Login/Register, JWT, middleware ตรวจ role, seed `admin/admin` (บังคับเปลี่ยนรหัสครั้งแรก) | ล็อกอินด้วย admin ได้, หน้าแต่ละ role เห็นเมนูต่างกัน |
| **P2 System Settings** | CRUD Users/Roles, Departments, PIC (หลายแผนก), วันหยุด | Admin จัดการข้อมูลพื้นฐานครบ |
| **P3 Projects & Task Table** | CRUD Project + Assignees, Task Tree Grid (เลข 1, 1.1, ...), Working Day, Parent-Child Sync, Plan/Actual | สร้างโปรเจกต์ เพิ่มงาน/งานย่อย แล้ววันที่งานหลักคำนวณเอง |
| **P4 Gantt Chart** | Timeline P/A, Auto-coloring, Drag & Drop (ย้าย/ยืด), Zoom วัน/สัปดาห์/เดือน, virtualization | ลากแท่งแล้วตารางเปลี่ยนตาม, ลื่นที่ 500+ งาน |
| **P5 Filter & Dashboard** | Smart Filter (PIC/แผนก/สถานะ/ช่วงวัน), Dashboard List/Kanban/Grid, Daily Task | หน้าแรกแสดงงานวันนี้ของผู้ใช้ |
| **P6 Export** | Excel (`exceljs`), PowerPoint (`pptxgenjs` + `html2canvas`) | ดาวน์โหลด .xlsx และ .pptx ได้ |
| **P7 Hardening** | ทดสอบ, seed ข้อมูล 500+ งานเพื่อวัด performance, คู่มือติดตั้ง | พร้อมใช้งานจริง |

ลำดับนี้ทำให้มีของใช้ได้ตั้งแต่ P3 (ตารางงาน) ก่อนลงแรงหนักที่ Gantt ใน P4

---

## 2. Database Schema (PostgreSQL)

```
users (role: ADMIN / PM / USER)
users 1──0..1 pics ───< pic_departments >─── departments
projects ───< project_assignees >─── pics
projects ───< tasks (self-ref parent_id) >─── pics (task_assignees)
holidays
```

### ตาราง

**users**
| column | type | หมายเหตุ |
|---|---|---|
| id | serial PK | |
| username | varchar(50) UNIQUE NOT NULL | |
| password_hash | text NOT NULL | bcrypt |
| display_name | varchar(100) | |
| role | enum(`ADMIN`,`PM`,`USER`) NOT NULL default `USER` | |
| must_change_password | boolean default false | true สำหรับ admin เริ่มต้น |
| is_active | boolean default true | ลบแบบ soft |
| created_at / updated_at | timestamptz | |

**departments**
| id serial PK | name varchar(100) UNIQUE NOT NULL | code varchar(20) | is_active boolean |

**pics** (ผู้รับผิดชอบ)
| column | type | หมายเหตุ |
|---|---|---|
| id | serial PK | |
| name | varchar(100) NOT NULL | |
| email | varchar(150) | |
| user_id | int FK → users.id UNIQUE NULL, ON DELETE SET NULL | ผูกกับบัญชีผู้ใช้ เพื่อให้ Daily Task รู้ว่างานไหนเป็นของใคร |
| is_active | boolean | |

**pic_departments** (หลายต่อหลาย)
| pic_id FK → pics ON DELETE CASCADE | department_id FK → departments ON DELETE RESTRICT | PK(pic_id, department_id) |

**projects**
| column | type | หมายเหตุ |
|---|---|---|
| id | serial PK | |
| name | varchar(200) NOT NULL | |
| description | text | |
| owner_id | int FK → users.id ON DELETE RESTRICT | PM ที่เป็นเจ้าของ |
| status | enum(`ACTIVE`,`ON_HOLD`,`DONE`,`ARCHIVED`) | ใช้กับ Kanban |
| exclude_weekends | boolean default true | ใช้คำนวณ Working Day |
| created_at / updated_at | timestamptz | |

**project_assignees**
| project_id FK → projects ON DELETE CASCADE | pic_id FK → pics ON DELETE RESTRICT | PK(project_id, pic_id) |

**tasks**
| column | type | หมายเหตุ |
|---|---|---|
| id | serial PK | |
| project_id | int FK → projects ON DELETE CASCADE | |
| parent_id | int FK → tasks.id ON DELETE CASCADE NULL | self-referencing |
| sort_order | int NOT NULL | ลำดับในระดับเดียวกัน (ใช้สร้างเลข 1.1, 1.2) |
| name | varchar(300) NOT NULL | |
| plan_start / plan_end | date NOT NULL, CHECK(plan_end >= plan_start) | |
| actual_start / actual_end | date NULL | |
| progress | smallint 0–100 CHECK | |
| status | enum(`NOT_STARTED`,`IN_PROGRESS`,`DONE`) | "ล่าช้า" คำนวณ ไม่เก็บ |
| completed_at | timestamptz NULL | กด "จบงาน" |
| created_at / updated_at | timestamptz | |

Index: `(project_id, parent_id, sort_order)`, `(plan_start, plan_end)`

**task_assignees** (PIC ของงาน, รองรับหลายคน)
| task_id FK → tasks ON DELETE CASCADE | pic_id FK → pics ON DELETE RESTRICT | PK(task_id, pic_id) |

**holidays**
| id serial PK | date date UNIQUE NOT NULL | name varchar(100) |

### ค่าที่คำนวณ (ไม่เก็บใน DB)
- **No (1, 1.1, 1.2):** คำนวณจากลำดับ tree ตอนส่ง API
- **Working Day:** จำนวนวันระหว่าง start–end หักเสาร์-อาทิตย์ (ถ้าเปิด) และ `holidays`
- **Delayed:** `status != DONE` และ `plan_end < today` (หรือ progress ต่ำกว่าที่ควรเป็นตามเวลา)

---

## 3. Core Logic (ฝั่ง Backend เป็นตัวตัดสิน)

ทุกครั้งที่สร้าง/แก้/ลบ/ย้ายงาน ให้รันใน **transaction เดียว** แล้วไล่ขึ้นไปหา root:

1. **Parent-Child Sync:** งานหลัก `plan_start = MIN(ลูก.plan_start)`, `plan_end = MAX(ลูก.plan_end)` (งานที่มีลูกแก้วันที่ตรงๆ ไม่ได้ ให้ลากลูกแทน)
2. **Actual Sync:** งานหลัก `actual_start = MIN(ลูก.actual_start)`, `actual_end = MAX(ลูก.actual_end)` เมื่อลูกเสร็จครบ
3. **Progress Rollup:** progress งานหลัก = ค่าเฉลี่ยถ่วงน้ำหนักด้วย Working Day ของลูก
4. **Auto Actual:** เมื่อ progress จาก 0 → >0 ตั้ง `actual_start = today`; เมื่อถึง 100 หรือกด "จบงาน" ตั้ง `actual_end = today`, `status = DONE`

API ส่งกลับรายการงานที่เปลี่ยนทั้งหมด (ตัวเองและบรรพบุรุษ) เพื่อให้หน้าจออัปเดตได้โดยไม่ต้องโหลดใหม่

---

## 4. API Outline (REST, prefix `/api`)

| Method | Path | สิทธิ์ | หน้าที่ |
|---|---|---|---|
| POST | `/auth/login` | public | คืน JWT + ข้อมูลผู้ใช้ |
| POST | `/auth/register` | public | สมัคร (role = USER) |
| GET | `/auth/me` | login | ข้อมูลผู้ใช้ปัจจุบัน |
| POST | `/auth/change-password` | login | |
| GET/POST | `/users` | ADMIN | รายการ / เพิ่ม |
| PATCH/DELETE | `/users/:id` | ADMIN | แก้ / ปิดใช้งาน, เปลี่ยน role |
| GET/POST | `/departments` | ADMIN (GET: login) | |
| PATCH/DELETE | `/departments/:id` | ADMIN | |
| GET/POST | `/pics` | ADMIN (GET: login) | รวมแผนกของแต่ละคน |
| PATCH/DELETE | `/pics/:id` | ADMIN | รวมการกำหนดแผนก |
| GET/POST/DELETE | `/holidays` | ADMIN | |
| GET | `/projects?view=&status=` | login | เฉพาะโปรเจกต์ที่มีส่วนร่วม (ADMIN เห็นทั้งหมด) |
| POST | `/projects` | ADMIN, PM | |
| GET/PATCH/DELETE | `/projects/:id` | เจ้าของ/ADMIN | รวม assignees |
| GET | `/projects/:id/tasks?pic=&dept=&status=&from=&to=` | สมาชิกโปรเจกต์ | tree ทั้งหมด + ค่าคำนวณ (Smart Filter) |
| POST | `/projects/:id/tasks` | PM/ADMIN | สร้างงาน (ส่ง `parent_id` ได้) |
| PATCH | `/tasks/:id` | PM/ADMIN; USER แก้ได้เฉพาะ progress งานตัวเอง | แก้ข้อมูล/วันที่ (ใช้ตอนลาก Gantt) |
| PATCH | `/tasks/:id/progress` | ผู้รับผิดชอบงาน | อัปเดต % |
| POST | `/tasks/:id/complete` | ผู้รับผิดชอบ/PM | จบงาน |
| POST | `/tasks/:id/move` | PM/ADMIN | เปลี่ยน parent / ลำดับ |
| DELETE | `/tasks/:id` | PM/ADMIN | ลบรวมงานย่อย |
| GET | `/me/daily-tasks?date=` | login | งานของผู้ใช้ที่ active หรือครบกำหนดในวันนั้น |
| GET | `/me/dashboard` | login | สรุปตัวเลขโปรเจกต์ |
| GET | `/projects/:id/export/excel` | สมาชิก | สร้าง .xlsx ฝั่ง server ด้วย `exceljs` |

Export PowerPoint ทำฝั่ง client เพราะต้องจับภาพ Gantt ด้วย `html2canvas`

Validation ใช้ **zod** ทั้ง request body และ query

---

## 5. ทางเลือก Gantt Chart Library

| ตัวเลือก | ข้อดี | ข้อจำกัด |
|---|---|---|
| **DHTMLX Gantt (Standard, GPL)** | Tree grid, drag, zoom, smart rendering รองรับงานจำนวนมาก | การวาดแท่ง Actual คู่ Plan (baseline/custom layer) และฟีเจอร์ขั้นสูงหลายอย่างอยู่ในรุ่น PRO ที่เสียเงิน; GPL มีเงื่อนไขเรื่องการแจกจ่ายโค้ด; ปรับธีมให้เข้ากับ Tailwind ยาก |
| **Frappe Gantt** | เบา ฟรี (MIT) | ไม่มี tree grid, ไม่มี P/A สองแท่ง, ช้าเมื่อมีงานหลายร้อย |
| **SVAR React Gantt** | React native, MIT, มี grid + drag + zoom | ต้องตรวจว่ารุ่นฟรีรองรับ baseline (P/A) หรือไม่ |
| **สร้างเอง (แนะนำ)** | ควบคุม P/A, สี, Filter, Export ได้เต็มที่; ไม่มีปัญหา license; ใช้ Tailwind ได้ตรงๆ | ใช้เวลามากกว่าใน P4 |

**ข้อเสนอ:** สร้างเองด้วย
- **TanStack Table** สำหรับ Tree Grid (ย่อ/ขยาย, คอลัมน์)
- **TanStack Virtual** render เฉพาะแถวที่เห็น (ตอบโจทย์ 500+ งาน)
- Timeline วาดด้วย div ที่ absolute-position ในแต่ละแถว (แถวละ 2 แท่ง: Plan บน / Actual ล่าง), header วันที่ตาม zoom
- **date-fns** คำนวณวันที่, drag/resize ด้วย pointer events แล้ว snap เป็นรายวัน
- Grid กับ Timeline ใช้แถวชุดเดียวกัน จึง scroll แนวตั้งพร้อมกันเสมอ

ถ้าต้องการเร็วและยอมรับค่าลิขสิทธิ์ ทางเลือกสำรองคือ DHTMLX Gantt PRO (ข้อมูล license ข้างต้นเป็นความเข้าใจจากเอกสารสาธารณะ ควรตรวจหน้าราคาล่าสุดก่อนตัดสินใจ)

---

## 6. โครงสร้าง Frontend

```
client/src/
├── main.tsx, App.tsx, router.tsx        # React Router + route guard ตาม role
├── api/            # axios instance + ฟังก์ชันเรียก API แยกตาม resource
├── hooks/          # useProjects, useTasks ... (TanStack Query)
├── stores/         # Zustand: authStore, ganttStore (zoom, expanded, filter)
├── pages/
│   ├── auth/       LoginPage, RegisterPage, ChangePasswordPage
│   ├── dashboard/  DashboardPage (ProjectListView / KanbanView / GridView, DailyTaskPanel)
│   ├── workspace/  ProjectWorkspacePage (ProjectHeader, FilterBar, GanttBoard, TaskFormModal)
│   └── settings/   UsersTab, DepartmentsTab, PicsTab, HolidaysTab
├── components/
│   ├── gantt/      GanttBoard, TaskGrid, Timeline, TimelineHeader, TaskBar, useDragBar
│   ├── ui/         Button, Modal, Select, MultiSelect, DateRangePicker, Badge
│   └── layout/     AppShell, Sidebar, Topbar
├── lib/            workingDays.ts, taskTree.ts (build tree + numbering), statusColor.ts
└── export/         exportPptx.ts (html2canvas + pptxgenjs)
```

**สีสถานะ (เริ่มต้น):** Plan = เทาอ่อน/โปร่ง, Actual: กำลังทำ = น้ำเงิน, เสร็จ = เขียว, ล่าช้า = แดง, ยังไม่เริ่ม = เทา

**การลาก Gantt:** อัปเดต UI ทันที (optimistic) → `PATCH /tasks/:id` → ใช้ค่าที่ server ส่งกลับ (รวม parent ที่ sync แล้ว) ถ้า error ให้ย้อนกลับ

## 7. โครงสร้าง Backend

```
server/src/
├── index.ts, app.ts
├── config/         env
├── middleware/     auth (JWT), requireRole, errorHandler, validate (zod)
├── routes/         auth, users, departments, pics, holidays, projects, tasks, me, export
├── services/       taskService (sync/rollup), workingDays, exportExcel
└── prisma/         schema.prisma, migrations/, seed.ts (admin/admin, ตัวอย่าง)
```

---

## 8. ประเด็นที่ตีความเอง (แก้ได้ถ้าไม่ตรง)

1. **PIC กับ User:** PIC เป็นรายชื่อแยก แต่ผูกกับบัญชีผู้ใช้ได้ (ไม่บังคับ) เพื่อให้ Daily Task ทำงาน
2. **PIC ของงาน:** รองรับหลายคนต่อหนึ่งงาน (SRS ไม่ได้ระบุชัด)
3. **Register:** ผู้สมัครเองได้ role USER เสมอ, Admin เป็นคนเลื่อนเป็น PM
4. **admin/admin:** บังคับเปลี่ยนรหัสผ่านหลังล็อกอินครั้งแรกเพื่อความปลอดภัย
5. **วันหยุด:** ตั้งค่ากลางระดับระบบ + ตัวเลือกตัดเสาร์-อาทิตย์รายโปรเจกต์
6. **Dependency ระหว่างงาน (ลูกศรเชื่อมงาน):** ไม่อยู่ใน SRS จึงยังไม่ทำ
7. **"ล่าช้า":** งานที่ยังไม่เสร็จและเลย plan_end แล้ว

## 9. สิ่งที่ต้องมีบนเครื่องเพื่อเริ่ม P0
- Node.js 20 LTS ขึ้นไป
- PostgreSQL 15+ (ติดตั้งตรง หรือผ่าน Docker Desktop)
- Git (แนะนำสร้าง repo บน GitHub เพื่อเก็บโค้ด)
