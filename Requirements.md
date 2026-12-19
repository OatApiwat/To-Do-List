# เอกสารความต้องการของระบบ (Software Requirements Specification)
**ชื่อโครงการ:** Web-based Project Management & Gantt Chart System
**สถาปัตยกรรมระบบ (Tech Stack):**
*   **Frontend:** React.js + Tailwind CSS
*   **Backend:** Node.js (Express.js)
*   **Database:** PostgreSQL

---

## 1. โครงสร้างหน้าจอแสดงผล (ปรับปรุงใหม่เพื่อ UX ที่ดีขึ้น)
เพื่อความสะดวกในการใช้งาน แบ่งระบบออกเป็น 4 หน้าหลัก (Modules) ดังนี้:
1.  **Authentication Page:** สำหรับ Login / Register
2.  **Dashboard Page (หน้าแรกหลังเข้าสู่ระบบ):** แสดงภาพรวมโปรเจกต์และ Daily Task ของผู้ใช้งาน
3.  **Project & Gantt Workspace (หน้าหลักของการทำงาน):** จัดการงาน, งานย่อย และแผนภูมิ Gantt Chart
4.  **System Settings (หน้าตั้งค่าระบบ):** จัดการผู้ใช้งาน, สิทธิ์, และข้อมูลพื้นฐาน (แผนก/ฝ่าย)

---

## 2. รายละเอียดฟังก์ชันการทำงาน (Functional Requirements)

### 2.1. Authentication (ระบบยืนยันตัวตน)
*   **Login / Register:** รองรับการเข้าสู่ระบบด้วย Username และ Password
*   **Default Admin:** เมื่อเริ่มระบบครั้งแรก ต้องมีบัญชี Default เป็น `Username: admin`, `Password: admin`
*   **Role-based Access Control (RBAC):** ระบบกำหนดสิทธิ์ผู้ใช้งาน เช่น Admin (จัดการได้ทุกอย่าง), Project Manager (จัดการโปรเจกต์ตัวเอง), User (ดูและอัปเดตงานของตัวเอง)

### 2.2. System Settings (หน้าตั้งค่าระบบ)
*   **User & Role Management:** เพิ่ม/ลบ/แก้ไข ข้อมูลผู้ใช้งาน และกำหนดสิทธิ์การใช้งาน
*   **Department Management:** จัดการข้อมูลแผนก (Departments) เพื่อนำไปผูกกับผู้รับผิดชอบ (PIC)
*   **PIC Management:** จัดการรายชื่อผู้รับผิดชอบ โดย 1 คนสามารถสังกัดได้ 1 หรือหลายแผนก

### 2.3. Dashboard & Daily Task (หน้าภาพรวม)
*   **Project List View:** แสดงรายการโปรเจกต์ทั้งหมดที่ผู้ใช้มีส่วนร่วม สามารถเลือกดูแบบ List, Kanban Board หรือ Grid View ได้
*   **Daily Task:** ดึงข้อมูลจาก Gantt Chart มาแสดงผลว่า "วันนี้" ผู้ใช้ (User ที่ล็อกอิน) มีงานอะไรที่ต้องทำหรือถึงกำหนดส่งบ้าง 

### 2.4. Project & Gantt Workspace (ระบบจัดการแผนงาน)
หน้าต่างนี้เป็นหน้าหลักในการจัดการข้อมูลโปรเจกต์ ประกอบด้วย 2 ส่วนหลักคือ ตารางข้อมูล (Table) และ แผนภูมิ (Gantt Chart)

**2.4.1. การจัดการโปรเจกต์ (Project Management)**
*   **Project Details:** สามารถเพิ่มชื่อโปรเจกต์, รายละเอียด, และกำหนดผู้รับผิดชอบโปรเจกต์ (Assignees) ได้หลายคน (ดึงข้อมูลจาก PIC และแสดงแผนกของแต่ละคนได้)

**2.4.2. ตารางจัดการงาน (Task Table)**
*   **โครงสร้างตาราง (Tree Grid):** รองรับระบบ งานหลัก (Parent Task) และ งานย่อย (Sub-task) สามารถกด Dropdown (ย่อ-ขยาย) เพื่อดูงานย่อยที่ซ้อนอยู่ได้
*   **คอลัมน์ในตาราง:**
    *   **No:** ลำดับงาน (เช่น 1, 1.1, 1.2, 2)
    *   **Task:** ชื่องาน
    *   **PIC:** ผู้รับผิดชอบงาน
    *   **Start Date & End Date:** วันที่เริ่มและสิ้นสุด
    *   **Working Day:** จำนวนวันทำงาน (คำนวณอัตโนมัติจาก Start/End Date โดยหักวันหยุดถ้าตั้งค่าไว้)
    *   **Progress (%):** เปอร์เซ็นต์ความคืบหน้า
    *   **Timeline (Gantt):** พื้นที่วาดกราฟ
    *   **Action:** ปุ่มจัดการ (เพิ่มงานย่อย, แก้ไขงาน, ลบงาน, จบงาน)

**2.4.3. ระบบความสัมพันธ์ของเวลาและการคำนวณอัตโนมัติ (Core Logic)**
*   **Parent-Child Sync:** เวลาของ "งานหลัก" จะต้องครอบคลุม "งานย่อย" เสมอ
    *   Start Date ของงานหลัก = Start Date ของงานย่อยที่เริ่มเร็วที่สุด
    *   End Date ของงานหลัก = End Date ของงานย่อยที่จบช้าที่สุด
*   **Plan (P) vs Actual (A):** 
    *   1 งานจะแสดงผลเป็น 2 เส้นกราฟคู่กันคือ Plan (แผนที่วางไว้) และ Actual (การทำงานจริง)
    *   Actual Date และ Actual Progress จะอัปเดตอัตโนมัติเมื่อมีการเปลี่ยนแปลงสถานะงานย่อย หรือเมื่อผู้ใช้อัปเดต Progress (%)

**2.4.4. แผนภูมิ Gantt Chart (Interactive Chart)**
*   **Drag & Drop:** สามารถคลิกลากปรับเปลี่ยนเวลา (Start/End Date) ของงานจากบนปฏิทิน Gantt Chart ได้โดยตรง และข้อมูลในส่วนอื่นๆ (ตาราง) จะเปลี่ยนตามอัตโนมัติ
*   **Auto-Coloring:** แท่งกราฟเปลี่ยนสีอัตโนมัติตามสถานะ (เช่น ล่าช้า=สีแดง, เสร็จแล้ว=สีเขียว, กำลังทำ=สีน้ำเงิน) และแยกสีระหว่าง Plan กับ Actual
*   **Zooming:** สามารถซูม ย่อ/ขยาย สเกลเวลาบน Gantt Chart ได้ (รายวัน, รายสัปดาห์, รายเดือน)

**2.4.5. ระบบกรองข้อมูล (Smart Filter)**
*   ปุ่ม Filter สำหรับกรองข้อมูลใน Gantt Chart:
    *   กรองตามรายชื่อบุคคล (PIC)
    *   กรองตามแผนก (Department)
    *   กรองตามสถานะงาน (เช่น เฉพาะงานที่ล่าช้า, งานที่เสร็จแล้ว)
    *   กรองตามช่วงเวลา (Date Range)

**2.4.6. ระบบ Export Report**
*   **Export to Excel:** ส่งออกข้อมูลตารางงาน, สถานะ, P/A เป็นไฟล์ `.xlsx` (แนะนำใช้ Library: `exceljs` หรือ `xlsx`)
*   **Export to PowerPoint:** ส่งออกภาพรวมโปรเจกต์และรูปภาพ Gantt Chart เป็นไฟล์ `.pptx` (แนะนำใช้ Library: `pptxgenjs` ร่วมกับการแปลง Gantt Chart เป็นรูปภาพด้วย `html2canvas`)

---

## 3. ข้อกำหนดทางเทคนิคเพิ่มเติม (Non-Functional Requirements)
*   **UI/UX:** หน้าจอต้องรองรับความละเอียดมาตรฐาน (Desktop/Laptop) เน้นความสะอาดตา ลดการโหลดหน้าเว็บใหม่โดยใช้ State Management (เช่น Redux หรือ Zustand ใน React)
*   **Database Relational:** PostgreSQL ต้องมีการออกแบบ Foreign Key อย่างรัดกุม โดยเฉพาะความสัมพันธ์แบบ Self-referencing สำหรับ Task และ Sub-task (parent_id)
*   **Performance:** Gantt chart ต้องทำงานได้ลื่นไหลแม้มี Task ย่อยมากกว่า 500 รายการใน 1 โปรเจกต์ (แนะนำให้พิจารณาใช้ Library เช่น DHTMLX Gantt หรือ Frappe Gantt มาปรับแต่งบน React)