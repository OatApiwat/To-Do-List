# Deploy ด้วย PM2 (Windows)

แอปทั้งหมดรันบนพอร์ตเดียว: เซิร์ฟเวอร์ Express ให้บริการทั้ง API (`/api`) และหน้าเว็บที่ build แล้ว (`client/dist`)

## วิธีเร็ว: ดับเบิลคลิก `deploy.bat`

ใช้ได้ทั้งติดตั้งครั้งแรกและอัปเดตทุกครั้ง สคริปต์จะ:

1. ตรวจ Node.js (ต้อง 20 ขึ้นไป)
2. ตรวจ `server\.env` ถ้า JWT_SECRET ยังเป็นค่าตัวอย่าง จะสุ่มค่าใหม่ให้เอง
3. หยุดแอปเดิม (ถ้ามี) แล้ว `npm ci`
4. `prisma migrate deploy` (อัปเดตตาราง ไม่ลบข้อมูล) และสร้างบัญชี admin ถ้ายังไม่มี (admin / admin บังคับเปลี่ยนรหัสครั้งแรก)
5. `npm run build`
6. ติดตั้ง PM2 ถ้ายังไม่มี แล้ว `pm2 startOrReload` และ `pm2 save`
7. เช็กว่า `http://localhost:4000/api/health` ตอบกลับ

ขั้นตอนด้านล่างคือสิ่งเดียวกันแบบทำเอง

## 1. ติดตั้งครั้งแรก

```powershell
# ต้องมี Node.js 20+ และ PostgreSQL 18 ที่รันอยู่
npm install -g pm2
cd D:\ProjectAP\ToDoList
npm ci
```

## 2. ตั้งค่า `server\.env`

```env
DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/todolist?schema=public"
JWT_SECRET="<สุ่มใหม่ 64 ตัวอักษร ดูคำสั่งด้านล่าง>"
PORT=4000
CLIENT_ORIGIN="http://<ชื่อเครื่องหรือ IP>:4000"
APP_TIMEZONE="Asia/Bangkok"
```

สร้าง JWT_SECRET:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

ในโหมด production เซิร์ฟเวอร์จะไม่ยอมเริ่มทำงานถ้า JWT_SECRET ยังเป็นค่าตัวอย่างหรือสั้นกว่า 32 ตัวอักษร

## 3. เตรียมฐานข้อมูล

```powershell
cd server
npx prisma migrate deploy   # สร้าง/อัปเดตตาราง (ไม่ลบข้อมูล)
npm run db:seed             # ครั้งแรกเท่านั้น: สร้างบัญชี admin
cd ..
```

## 4. Build และเริ่มด้วย PM2

```powershell
npm run build
pm2 start ecosystem.config.cjs
pm2 save
```

เปิด `http://localhost:4000` (หรือ `http://<IP เครื่อง>:4000` จากเครื่องอื่น)

## 5. ให้เริ่มเองเมื่อเปิดเครื่อง (Windows)

`pm2 startup` ใช้กับ Windows ไม่ได้ ให้ใช้:

```powershell
npm install -g pm2-windows-startup
pm2-startup install
pm2 save
```

## 6. อัปเดตเวอร์ชันใหม่

```powershell
cd D:\ProjectAP\ToDoList
npm ci
cd server; npx prisma migrate deploy; cd ..
npm run build
pm2 restart todolist
```

## 7. ย้ายข้อมูลไปเครื่องอื่น (ข้อมูลเดิมไม่หาย)

ข้อมูลทั้งหมด (โปรเจกต์ งาน ผู้ใช้ PIC วันหยุด งานประจำ การตั้งค่า) อยู่ในฐานข้อมูล PostgreSQL ไม่ได้อยู่ในโฟลเดอร์โค้ด
การ copy โฟลเดอร์ไปเครื่องใหม่แล้วรัน `deploy.bat` จะได้ฐานข้อมูลว่าง ต้องย้ายข้อมูลด้วย 2 ไฟล์นี้:

1. **เครื่องเดิม**: ดับเบิลคลิก `backup.bat` จะได้ไฟล์ `backups\todolist-ปีเดือนวัน-เวลา.dump` และถ้ามีไฟล์แนบในงาน จะได้ `todolist-ปีเดือนวัน-เวลา-files.zip` คู่กันด้วย
2. copy โฟลเดอร์โปรเจกต์ (ไม่ต้องเอา `node_modules`) พร้อมไฟล์ `.dump` และ `-files.zip` ไปเครื่องใหม่ วางทั้งสองไฟล์ไว้ในโฟลเดอร์ `backups`
3. **เครื่องใหม่**: ติดตั้ง Node.js 20+ และ PostgreSQL (เวอร์ชันเท่าเดิมหรือใหม่กว่า) แล้วสร้าง `server\.env` โดย copy จากเครื่องเดิม แก้ `DATABASE_URL` ให้ตรงกับรหัสผ่าน PostgreSQL ของเครื่องใหม่
4. **เครื่องใหม่**: ดับเบิลคลิก `deploy.bat` ก่อน เพื่อติดตั้งโปรแกรม (ตอนนี้ฐานข้อมูลยังว่าง)
5. **เครื่องใหม่**: ดับเบิลคลิก `restore.bat` พิมพ์ `YES` เพื่อยืนยัน (หรือลากไฟล์ `.dump` มาวางบน `restore.bat`)
   สคริปต์จะโหลดข้อมูลจากเครื่องเดิม อัปเดตตารางให้ตรงกับโค้ด คืนไฟล์แนบลง `server\uploads` แล้วเริ่มแอปใหม่
6. เปิด `http://localhost:4000` แล้วล็อกอินด้วยบัญชีเดิมของเครื่องเก่า ตรวจว่าโปรเจกต์และงานอยู่ครบ

หมายเหตุ
- `restore.bat` จะ **แทนที่** ข้อมูลทั้งหมดในฐานข้อมูลปลายทาง จึงถามยืนยันก่อนทุกครั้ง
- ใช้ `JWT_SECRET` ค่าเดียวกับเครื่องเดิม (copy จาก `server\.env` เดิม) ผู้ใช้จะไม่ต้องล็อกอินใหม่ ถ้าใช้ค่าใหม่ทุกคนต้องล็อกอินใหม่หนึ่งครั้ง
- `deploy.bat` และ `prisma migrate deploy` ไม่ลบข้อมูล อัปเดตเวอร์ชันโปรแกรมได้โดยข้อมูลอยู่ครบ
- ควรรัน `backup.bat` เป็นประจำ (เช่นตั้ง Task Scheduler ทุกวัน) และเก็บไฟล์ไว้อีกที่หนึ่ง

## การล็อกอิน

ล็อกอินแล้วไม่มีวันหมดอายุ จะหลุดเมื่อกดออกจากระบบ เปลี่ยนรหัสผ่าน ผู้ดูแลปิดบัญชี หรือเปลี่ยน `JWT_SECRET`

ถ้าลืมออกจากระบบบนเครื่องอื่นหรือเครื่องหาย ไปที่ "เปลี่ยนรหัสผ่าน" แล้วกด "ออกจากระบบทุกเครื่อง" เครื่องที่ใช้อยู่จะยังล็อกอินต่อได้

การสมัครสมาชิกเองเปิดไว้เป็นค่าเริ่มต้น ถ้าไม่ต้องการ ให้ Admin ปิดที่ Settings

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ใช้ทำอะไร |
| --- | --- |
| `pm2 status` | ดูสถานะ |
| `pm2 logs todolist` | ดู log |
| `pm2 restart todolist` | รีสตาร์ต |
| `pm2 stop todolist` | หยุด |

## หมายเหตุ

- เปิดพอร์ต 4000 ใน Windows Firewall ถ้าให้เครื่องอื่นในเครือข่ายเข้าใช้:
  `New-NetFirewallRule -DisplayName "ToDoList" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow` (รันแบบ Administrator)
- ถ้าต้องการใช้ชื่อโดเมนหรือ HTTPS ให้วาง IIS หรือ Nginx ไว้หน้า (reverse proxy ไปที่ `http://localhost:4000`)
- สำรองฐานข้อมูลเป็นประจำด้วย `backup.bat` (ดูข้อ 7)
