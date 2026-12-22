# หารกัน (HanGun) — ระบบหารค่าใช้จ่ายกับเพื่อน (Split Bill)

โปรเจคระบบหารค่าใช้จ่ายแบบ Splitwise พร้อมโครงสร้างฐานข้อมูลเชิงสัมพันธ์ (Relational Database) **7 ตาราง** และเว็บแอป HTML/CSS/JS ที่เปิดใช้งานได้ทันทีโดยไม่ต้องติดตั้งเซิร์ฟเวอร์ (รองรับ **GitHub Pages**)

![ภาพตัวอย่างหน้าเว็บ หารกัน (HanGun)](assets/preview.png)

## โครงสร้างไฟล์

```text
hangun-splitbill/
├── index.html               # หน้าเว็บหลัก (เปิดไฟล์นี้ในเบราว์เซอร์หรือ GitHub Pages ได้เลย)
├── styles.css               # Design System & Responsive Layout
├── js/
│   ├── db.js                # ฐานข้อมูลฝั่งเว็บ (Mirror 7 ตารางใน localStorage) + ตัวสร้าง SQL Dump
│   ├── logic.js             # สูตรคำนวณสตางค์, 3 โหมดหารบิล, Net Balance, Greedy Debt Simplify
│   └── app.js               # Controller เชื่อมหน้าจอทั้งหมด, กราฟ SVG, Modal และ DB Inspector
├── database/
│   ├── schema.sql           # คำสั่ง DDL สร้างฐานข้อมูล 7 ตาราง + Views + Constraints (MySQL 8+)
│   ├── seed.sql             # ข้อมูลตัวอย่างภาษาไทยสำหรับนำเข้าทดสอบ
│   ├── queries.sql          # ตัวอย่าง SQL Queries ออกรายงาน & Integrity Check
│   └── er-diagram.md        # ER Diagram (Mermaid) และคำอธิบายความสัมพันธ์
├── assets/
│   └── preview.png          # ภาพตัวอย่างหน้าจอแอปสำหรับหน้า README
├── .gitignore
├── .gitattributes
├── .nojekyll                # สำหรับเปิดใช้งาน GitHub Pages
├── LICENSE                  # MIT License
└── README.md                # คู่มือการใช้งาน
```

## วิธีเปิดใช้งาน

1. ดับเบิลคลิกไฟล์ `index.html` เพื่อเปิดในเบราว์เซอร์ (Chrome / Edge / Firefox) ได้ทันที — **ไม่ต้องลง Node.js, Python หรือเปิดเซิร์ฟเวอร์**
2. มีข้อมูลตัวอย่างเริ่มต้น 3 กลุ่มให้ลองใช้งานทันที:
   - **ทริปเชียงใหม่ 3 วัน 2 คืน** (สาธิตครบทั้ง 3 แบบการหาร: เท่ากัน, ระบุเงิน, เปอร์เซ็นต์)
   - **แชร์ค่าห้อง & บิลรายเดือน**
   - **กินเลี้ยงปิดโปรเจค**
3. เปลี่ยน **"กำลังดูในมุมมองของ"** ที่แถบซ้ายบน เพื่อสลับดูยอดได้คืน/ค้างจ่ายในมุมของเพื่อนแต่ละคน

## ฟีเจอร์หลัก

- **สร้างและจัดการกลุ่มค่าใช้จ่าย (`groups`, `group_members`)** พร้อมเลือกไอคอนอีโมจิ
- **จัดการเพื่อนทั้งหมด (`users`)** พร้อมสีประจำตัว รหัสพร้อมเพย์ และสรุปยอดสุทธิข้ามทุกกลุ่ม
- **เพิ่ม/แก้ไข/ลบบิลค่าใช้จ่าย (`expenses`, `expense_splits`)** รองรับ **3 โหมดการหาร**:
  - **หารเท่ากัน (Equal)** — เลือกติ๊กคนที่ร่วมหารได้ พร้อมปัดเศษสตางค์อัตโนมัติ
  - **ระบุจำนวนเงิน (Exact Amount)** — ตรวจเช็กยอดรวมสดว่าตรงกับบิลหรือไม่
  - **หารตามเปอร์เซ็นต์ (Percent %)** — คำนวณยอดเงินแต่ละคนทันทีและตรวจให้ครบ 100%
- **คำนวณวิธีโอนเคลียร์ยอดให้น้อยที่สุด** ด้วยอัลกอริทึม **Greedy Debt Simplification** พร้อมปุ่ม **"บันทึกโอนแล้ว"**
- **ประวัติการโอนเงินเคลียร์หนี้ (`settlements`)** และกราฟสรุปตามหมวดหมู่ (SVG Donut แบบไม่ต้องต่อเน็ต)
- **หน้าฐานข้อมูล (`DB Inspector`)** ภายในเว็บ:
  - ดูข้อมูลสดทั้ง 7 ตารางพร้อมป้าย `PK` / `FK`
  - ตรวจสอบ `SQL Integrity Check` (ยืนยันว่า `SUM(expense_splits) = expenses.amount` ทุกบิล)
  - ดูตัวอย่างและดาวน์โหลด **SQL Dump (`.sql`)** ที่แปลงจากข้อมูลปัจจุบันจริง
  - สำรอง/กู้คืนข้อมูลแบบ **JSON** และปุ่มรีเซ็ตกลับเป็นข้อมูลตัวอย่าง

## วิธีนำไฟล์ SQL ไปใช้กับ MySQL / phpMyAdmin / DBeaver

1. เปิด MySQL (เช่น ผ่าน XAMPP/Laragon หรือ DBeaver)
2. รันไฟล์ [`database/schema.sql`](database/schema.sql) เพื่อสร้างฐานข้อมูล `hangun_splitbill` พร้อม 7 ตารางและ 2 Views
3. รันไฟล์ [`database/seed.sql`](database/seed.sql) เพื่อนำเข้าข้อมูลตัวอย่าง (หรือใช้ไฟล์ `.sql` ที่ส่งออกจากหน้า **DB Inspector** ในเว็บแอป)
4. ทดสอบคิวรีออกรายงานด้วยไฟล์ [`database/queries.sql`](database/queries.sql)
5. ดูแผนภาพ ER Diagram แบบแสดงผลอัตโนมัติบน GitHub ได้ที่ [`database/er-diagram.md`](database/er-diagram.md)

## วิธีอัปโหลดขึ้น GitHub & เปิด GitHub Pages

### แบบที่ 1: อัปโหลดผ่านหน้าเว็บ GitHub (ไม่ต้องลง Git)
1. เข้า [GitHub](https://github.com/new) → สร้าง Repository ใหม่ (เช่น `hangun-splitbill`)
2. กด **uploading an existing file**
3. ลากไฟล์และโฟลเดอร์ทั้งหมดจากโฟลเดอร์โปรเจคเข้าไป (รวม `assets/`, `database/`, `js/`, `index.html`, `styles.css`, `README.md`)
4. กด **Commit changes**

### แบบที่ 2: อัปโหลดผ่าน Git CLI
```bash
git init
git add .
git commit -m "Initial commit: HanGun Split Bill database project"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO>.git
git push -u origin main
```

### เปิดลิงก์เว็บจริงด้วย GitHub Pages
1. ไปที่ **Settings → Pages** ใน Repository
2. ตรง **Source** เลือก `Deploy from a branch` → Branch: `main` / Folder: `/ (root)` → กด **Save**
3. รอสักครู่ จะได้ลิงก์ `https://<USERNAME>.github.io/<REPO>/` ใช้งานออนไลน์ได้ทันที

## สูตรคำนวณยอดสุทธิ (Net Balance)

$$\text{NetBalance}(u, g) = \sum \text{Paid}(u) - \sum \text{Share}(u) + \sum \text{SettlementSent}(u) - \sum \text{SettlementReceived}(u)$$

- ค่าบวก (`+`) = เจ้าหนี้ (รอรับเงินคืน)
- ค่าลบ (`-`) = ลูกหนี้ (ต้องโอนเงินเพิ่ม)
- เท่ากับ `0` = เคลียร์ยอดเรียบร้อยแล้ว

## สัญญาอนุญาต (License)

เผยแพร่ภายใต้ [MIT License](LICENSE)
