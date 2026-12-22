# ER Diagram & Data Dictionary — ระบบหารค่าใช้จ่ายกับเพื่อน (HanGun)

## ER Diagram

```mermaid
erDiagram
    users ||--o{ groups : "creates (created_by)"
    users ||--o{ group_members : "joins"
    groups ||--o{ group_members : "has"
    groups ||--o{ expenses : "contains"
    categories ||--o{ expenses : "classifies"
    users ||--o{ expenses : "pays (paid_by)"
    expenses ||--|{ expense_splits : "splits into"
    users ||--o{ expense_splits : "owes"
    groups ||--o{ settlements : "tracks"
    users ||--o{ settlements : "sends (from_user_id)"
    users ||--o{ settlements : "receives (to_user_id)"

    users {
        INT user_id PK
        VARCHAR(100) display_name
        CHAR(7) avatar_color
        VARCHAR(20) promptpay_id
        VARCHAR(255) note
        DATETIME created_at
    }

    groups {
        INT group_id PK
        VARCHAR(120) group_name
        VARCHAR(255) description
        VARCHAR(16) icon
        CHAR(3) currency
        INT created_by FK
        DATETIME created_at
        DATETIME updated_at
    }

    group_members {
        INT group_id PK, FK
        INT user_id PK, FK
        ENUM role "owner | member"
        DATETIME joined_at
    }

    categories {
        INT category_id PK
        VARCHAR(60) category_name UK
        VARCHAR(16) icon
        CHAR(7) color
    }

    expenses {
        INT expense_id PK
        INT group_id FK
        INT category_id FK
        INT paid_by FK
        VARCHAR(150) title
        DECIMAL(12_2) amount
        ENUM split_type "equal | exact | percent"
        DATE expense_date
        TEXT note
        DATETIME created_at
        DATETIME updated_at
    }

    expense_splits {
        INT split_id PK
        INT expense_id FK
        INT user_id FK
        DECIMAL(12_2) share_amount
        DECIMAL(5_2) share_percent
    }

    settlements {
        INT settlement_id PK
        INT group_id FK
        INT from_user_id FK
        INT to_user_id FK
        DECIMAL(12_2) amount
        DATE settled_date
        ENUM method "promptpay | bank_transfer | cash | other"
        VARCHAR(255) note
        DATETIME created_at
    }
```

## ความสัมพันธ์สำคัญ (Cardinality & Business Rules)

| ความสัมพันธ์ | ประเภท | คำอธิบาย |
| :--- | :--- | :--- |
| `users` ↔ `groups` (ผ่าน `group_members`) | Many-to-Many (M:N) | เพื่อน 1 คนอยู่ได้หลายกลุ่ม และ 1 กลุ่มมีสมาชิกได้หลายคน |
| `groups` → `expenses` | One-to-Many (1:N) | 1 กลุ่มมีบิลค่าใช้จ่ายได้หลายรายการ (ลบกลุ่มจะ Cascade ลบบิล) |
| `categories` → `expenses` | One-to-Many (1:N) | 1 หมวดหมู่ถูกใช้กับหลายบิล (ลบหมวดหมู่จะ set `NULL`) |
| `users` → `expenses` (`paid_by`) | One-to-Many (1:N) | 1 บิลมีผู้สำรองจ่ายหลัก 1 คน |
| `expenses` → `expense_splits` | One-to-Many (1:N) | 1 บิลแตกเป็นส่วนแบ่งให้สมาชิกหลายคน ผลรวม `share_amount` ต้องเท่ากับ `amount` เสมอ |
| `users` → `settlements` | Two 1:N Roles | แยกบทบาทผู้โอน (`from_user_id`) และผู้รับ (`to_user_id`) พร้อม `CHECK (from_user_id <> to_user_id)` |

## สูตรคำนวณยอดสุทธิ (Net Balance)

สำหรับสมาชิก `u` ในกลุ่ม `g`:

$$\text{NetBalance}(u, g) = \sum \text{Paid}(u) - \sum \text{Share}(u) + \sum \text{SettlementSent}(u) - \sum \text{SettlementReceived}(u)$$

- **ค่าบวก (`> 0`)**: เจ้าหนี้ — เพื่อนคนอื่นต้องโอนเงินคืนให้
- **ค่าลบ (`< 0`)**: ลูกหนี้ — ต้องโอนเงินคืนให้เพื่อนคนอื่น
- **เท่ากับศูนย์ (`= 0`)**: เคลียร์ยอดครบแล้ว

จากนั้นนำยอดสุทธิของทุกคนมาจับคู่ด้วย **Greedy Debt Simplification** (จับคู่เจ้าหนี้ยอดสูงสุดกับลูกหนี้ยอดสูงสุด) เพื่อหาจำนวนครั้งในการโอนเงินให้น้อยที่สุด

## การจัดเก็บในฝั่งเว็บ (Client-side Mirror)

เพื่อให้เปิดไฟล์ `index.html` ใช้งานได้ทันทีโดยไม่ต้องติดตั้งเซิร์ฟเวอร์ เว็บแอปจะจำลองโครงสร้างทั้ง 7 ตารางข้างต้นไว้ใน `localStorage` พร้อมหน้า **ฐานข้อมูล (DB Inspector)** ให้:
- ดูข้อมูลทุกตารางแบบสด (พร้อม PK/FK และจำนวนแถว)
- ดาวน์โหลดไฟล์ **SQL Dump (`.sql`)** ที่แปลงข้อมูลปัจจุบันเป็นคำสั่ง `INSERT` จริง
- สำรอง/กู้คืนข้อมูลแบบ **JSON**
- รีเซ็ตกลับเป็นข้อมูลตัวอย่างตาม `database/seed.sql` ได้ตลอดเวลา
