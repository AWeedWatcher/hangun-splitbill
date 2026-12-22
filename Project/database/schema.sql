-- ============================================================
-- ระบบหารค่าใช้จ่ายกับเพื่อน (HanGun - Split Bill)
-- Database Schema (MySQL 8+ / MariaDB 10.6+ Compatible)
-- Charset: utf8mb4 for full Thai & Emoji support
-- ============================================================

CREATE DATABASE IF NOT EXISTS hangun_splitbill
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE hangun_splitbill;

-- ลบตารางเดิมตามลำดับ Foreign Key (กรณีรันซ้ำ)
DROP VIEW IF EXISTS v_group_member_balances;
DROP VIEW IF EXISTS v_expense_details;
DROP TABLE IF EXISTS settlements;
DROP TABLE IF EXISTS expense_splits;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS group_members;
DROP TABLE IF EXISTS `groups`;
DROP TABLE IF EXISTS users;

-- ------------------------------------------------------------
-- 1. ตารางผู้ใช้ / สมาชิก (users)
-- ------------------------------------------------------------
CREATE TABLE users (
  user_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  display_name  VARCHAR(100) NOT NULL COMMENT 'ชื่อที่แสดงในระบบ',
  avatar_color  CHAR(7) NOT NULL DEFAULT '#0F766E' COMMENT 'โค้ดสีประจำตัว (#RRGGBB)',
  promptpay_id  VARCHAR(20) NULL COMMENT 'เบอร์โทร/รหัสพร้อมเพย์ (ไม่บังคับ)',
  note          VARCHAR(255) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_users_color CHECK (avatar_color REGEXP '^#[0-9A-Fa-f]{6}$')
) ENGINE=InnoDB COMMENT='ข้อมูลผู้ใช้/เพื่อนทั้งหมดในระบบ';

-- ------------------------------------------------------------
-- 2. ตารางกลุ่มค่าใช้จ่าย (groups)
-- ------------------------------------------------------------
CREATE TABLE `groups` (
  group_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_name    VARCHAR(120) NOT NULL COMMENT 'ชื่อกลุ่ม/ทริป',
  description   VARCHAR(255) NULL COMMENT 'รายละเอียดกลุ่ม',
  icon          VARCHAR(16) NOT NULL DEFAULT '💸' COMMENT 'อีโมจิประจำกลุ่ม',
  currency      CHAR(3) NOT NULL DEFAULT 'THB' COMMENT 'สกุลเงิน ISO 4217',
  created_by    INT UNSIGNED NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_groups_created_by
    FOREIGN KEY (created_by) REFERENCES users(user_id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='กลุ่มสำหรับหารค่าใช้จ่าย เช่น ทริป, ค่าห้อง, กินเลี้ยง';

-- ------------------------------------------------------------
-- 3. ตารางเชื่อมสมาชิกกับกลุ่ม (group_members) - Many-to-Many
-- ------------------------------------------------------------
CREATE TABLE group_members (
  group_id      INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  role          ENUM('owner', 'member') NOT NULL DEFAULT 'member',
  joined_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, user_id),
  CONSTRAINT fk_gm_group
    FOREIGN KEY (group_id) REFERENCES `groups`(group_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_gm_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB COMMENT='ตารางความสัมพันธ์ M:N ระหว่างกลุ่มและสมาชิก';

-- ------------------------------------------------------------
-- 4. ตารางหมวดหมู่ค่าใช้จ่าย (categories)
-- ------------------------------------------------------------
CREATE TABLE categories (
  category_id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  category_name  VARCHAR(60) NOT NULL UNIQUE COMMENT 'ชื่อหมวดหมู่',
  icon           VARCHAR(16) NOT NULL DEFAULT '📦',
  color          CHAR(7) NOT NULL DEFAULT '#64748B'
) ENGINE=InnoDB COMMENT='หมวดหมู่สำหรับจัดประเภทบิลค่าใช้จ่าย';

-- ------------------------------------------------------------
-- 5. ตารางบิลค่าใช้จ่าย (expenses)
-- ------------------------------------------------------------
CREATE TABLE expenses (
  expense_id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id      INT UNSIGNED NOT NULL,
  category_id   INT UNSIGNED NULL,
  paid_by       INT UNSIGNED NOT NULL COMMENT 'ผู้ที่สำรองจ่ายไปก่อน',
  title         VARCHAR(150) NOT NULL COMMENT 'ชื่อรายการค่าใช้จ่าย',
  amount        DECIMAL(12, 2) NOT NULL COMMENT 'ยอดเงินรวมทั้งบิล (ต้อง > 0)',
  split_type    ENUM('equal', 'exact', 'percent') NOT NULL DEFAULT 'equal' COMMENT 'วิธีหาร',
  expense_date  DATE NOT NULL COMMENT 'วันที่เกิดค่าใช้จ่าย',
  note          TEXT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_expenses_amount CHECK (amount > 0),
  CONSTRAINT fk_expenses_group
    FOREIGN KEY (group_id) REFERENCES `groups`(group_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_expenses_category
    FOREIGN KEY (category_id) REFERENCES categories(category_id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_expenses_paid_by
    FOREIGN KEY (paid_by) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_expenses_group_date (group_id, expense_date),
  INDEX idx_expenses_paid_by (paid_by)
) ENGINE=InnoDB COMMENT='รายการบิลค่าใช้จ่ายแต่ละรายการในกลุ่ม';

-- ------------------------------------------------------------
-- 6. ตารางรายละเอียดการหารต่อคนในแต่ละบิล (expense_splits)
-- ------------------------------------------------------------
CREATE TABLE expense_splits (
  split_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  expense_id    INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED NOT NULL COMMENT 'สมาชิกที่ร่วมหารในบิลนี้',
  share_amount  DECIMAL(12, 2) NOT NULL COMMENT 'ยอดที่ต้องรับผิดชอบ (บาท)',
  share_percent DECIMAL(5, 2) NULL COMMENT 'เปอร์เซ็นต์ (ใช้เมื่อ split_type = percent)',
  CONSTRAINT chk_splits_amount CHECK (share_amount >= 0),
  CONSTRAINT chk_splits_percent CHECK (share_percent IS NULL OR (share_percent >= 0 AND share_percent <= 100)),
  CONSTRAINT uq_expense_user UNIQUE (expense_id, user_id),
  CONSTRAINT fk_splits_expense
    FOREIGN KEY (expense_id) REFERENCES expenses(expense_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_splits_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_splits_user (user_id)
) ENGINE=InnoDB COMMENT='ส่วนแบ่งค่าใช้จ่ายของสมาชิกแต่ละคนต่อ 1 บิล';

-- ------------------------------------------------------------
-- 7. ตารางการโอนเคลียร์ยอด (settlements)
-- ------------------------------------------------------------
CREATE TABLE settlements (
  settlement_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  group_id      INT UNSIGNED NOT NULL,
  from_user_id  INT UNSIGNED NOT NULL COMMENT 'ผู้โอนเงินคืน (ลูกหนี้)',
  to_user_id    INT UNSIGNED NOT NULL COMMENT 'ผู้รับเงินคืน (เจ้าหนี้)',
  amount        DECIMAL(12, 2) NOT NULL COMMENT 'จำนวนเงินที่โอนเคลียร์',
  settled_date  DATE NOT NULL COMMENT 'วันที่โอน',
  method        ENUM('promptpay', 'bank_transfer', 'cash', 'other') NOT NULL DEFAULT 'promptpay',
  note          VARCHAR(255) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_settlements_amount CHECK (amount > 0),
  CONSTRAINT chk_settlements_diff_users CHECK (from_user_id <> to_user_id),
  CONSTRAINT fk_settlements_group
    FOREIGN KEY (group_id) REFERENCES `groups`(group_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_settlements_from_user
    FOREIGN KEY (from_user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_settlements_to_user
    FOREIGN KEY (to_user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_settlements_group_date (group_id, settled_date)
) ENGINE=InnoDB COMMENT='ประวัติการโอนเงินเคลียร์หนี้ระหว่างสมาชิก';

-- ------------------------------------------------------------
-- Views สำหรับดึงข้อมูลสรุปได้สะดวก
-- ------------------------------------------------------------

-- View 1: รายละเอียดบิลพร้อมชื่อกลุ่ม หมวดหมู่ และผู้จ่าย
CREATE VIEW v_expense_details AS
SELECT
  e.expense_id,
  e.group_id,
  g.group_name,
  e.title,
  e.amount,
  e.split_type,
  e.expense_date,
  c.category_name,
  c.icon AS category_icon,
  u.display_name AS paid_by_name,
  (SELECT COUNT(*) FROM expense_splits es WHERE es.expense_id = e.expense_id) AS split_count
FROM expenses e
JOIN `groups` g ON g.group_id = e.group_id
JOIN users u ON u.user_id = e.paid_by
LEFT JOIN categories c ON c.category_id = e.category_id;

-- View 2: ยอดสุทธิ (Net Balance) ของสมาชิกทุกคนในแต่ละกลุ่ม
-- ค่าบวก (+) = คนอื่นติดเงินเรา (ต้องได้รับคืน)
-- ค่าลบ (-) = เราติดเงินคนอื่น (ต้องจ่ายเพิ่ม)
CREATE VIEW v_group_member_balances AS
SELECT
  gm.group_id,
  g.group_name,
  gm.user_id,
  u.display_name,
  COALESCE(paid.total_paid, 0) AS total_paid,
  COALESCE(owed.total_share, 0) AS total_share,
  COALESCE(sent.total_sent, 0) AS total_settlement_sent,
  COALESCE(recv.total_recv, 0) AS total_settlement_received,
  (
    COALESCE(paid.total_paid, 0)
    - COALESCE(owed.total_share, 0)
    + COALESCE(sent.total_sent, 0)
    - COALESCE(recv.total_recv, 0)
  ) AS net_balance
FROM group_members gm
JOIN `groups` g ON g.group_id = gm.group_id
JOIN users u ON u.user_id = gm.user_id
LEFT JOIN (
  SELECT group_id, paid_by AS user_id, SUM(amount) AS total_paid
  FROM expenses
  GROUP BY group_id, paid_by
) paid ON paid.group_id = gm.group_id AND paid.user_id = gm.user_id
LEFT JOIN (
  SELECT e.group_id, es.user_id, SUM(es.share_amount) AS total_share
  FROM expense_splits es
  JOIN expenses e ON e.expense_id = es.expense_id
  GROUP BY e.group_id, es.user_id
) owed ON owed.group_id = gm.group_id AND owed.user_id = gm.user_id
LEFT JOIN (
  SELECT group_id, from_user_id AS user_id, SUM(amount) AS total_sent
  FROM settlements
  GROUP BY group_id, from_user_id
) sent ON sent.group_id = gm.group_id AND sent.user_id = gm.user_id
LEFT JOIN (
  SELECT group_id, to_user_id AS user_id, SUM(amount) AS total_recv
  FROM settlements
  GROUP BY group_id, to_user_id
) recv ON recv.group_id = gm.group_id AND recv.user_id = gm.user_id;
