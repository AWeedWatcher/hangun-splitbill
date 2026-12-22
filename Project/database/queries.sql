-- ============================================================
-- ตัวอย่าง SQL Queries สำหรับนำเสนอ / ออกรายงาน
-- ระบบหารค่าใช้จ่ายกับเพื่อน (HanGun - Split Bill)
-- ============================================================

USE hangun_splitbill;

-- 1. ดูยอดสุทธิ (Net Balance) ของสมาชิกทุกคนในกลุ่มทริปเชียงใหม่
-- บวก (+) = เจ้าหนี้ (รอรับเงินคืน), ลบ (-) = ลูกหนี้ (ต้องโอนเพิ่ม)
SELECT
  display_name AS 'สมาชิก',
  total_paid AS 'สำรองจ่ายรวม',
  total_share AS 'ส่วนแบ่งที่ต้องจ่าย',
  total_settlement_sent AS 'โอนคืนแล้ว',
  total_settlement_received AS 'ได้รับโอนแล้ว',
  net_balance AS 'ยอดสุทธิ'
FROM v_group_member_balances
WHERE group_id = 1
ORDER BY net_balance DESC;

-- 2. สรุปยอดใช้จ่ายรวมแยกตามหมวดหมู่ในแต่ละกลุ่ม
SELECT
  g.group_name AS 'กลุ่ม',
  c.icon AS 'ไอคอน',
  c.category_name AS 'หมวดหมู่',
  COUNT(e.expense_id) AS 'จำนวนบิล',
  SUM(e.amount) AS 'ยอดรวม (บาท)',
  ROUND(SUM(e.amount) * 100.0 / SUM(SUM(e.amount)) OVER (PARTITION BY g.group_id), 2) AS 'สัดส่วน (%)'
FROM expenses e
JOIN `groups` g ON g.group_id = e.group_id
LEFT JOIN categories c ON c.category_id = e.category_id
GROUP BY g.group_id, g.group_name, c.category_id, c.icon, c.category_name
ORDER BY g.group_id, SUM(e.amount) DESC;

-- 3. ตรวจสอบความถูกต้องของข้อมูล (Integrity Check):
--    ผลรวมของ expense_splits.share_amount ต้องเท่ากับ expenses.amount ทุกบิล
SELECT
  e.expense_id,
  e.title,
  e.amount AS bill_total,
  COALESCE(SUM(es.share_amount), 0) AS split_total,
  e.amount - COALESCE(SUM(es.share_amount), 0) AS diff
FROM expenses e
LEFT JOIN expense_splits es ON es.expense_id = e.expense_id
GROUP BY e.expense_id, e.title, e.amount
HAVING diff <> 0;

-- 4. รายงานว่าใครสำรองจ่ายมากที่สุดในแต่ละกลุ่ม (Top Payer)
SELECT
  g.group_name,
  u.display_name,
  COUNT(e.expense_id) AS bills_paid,
  SUM(e.amount) AS total_paid
FROM expenses e
JOIN `groups` g ON g.group_id = e.group_id
JOIN users u ON u.user_id = e.paid_by
GROUP BY g.group_id, g.group_name, u.user_id, u.display_name
ORDER BY g.group_id, total_paid DESC;

-- 5. ประวัติการโอนเงินเคลียร์หนี้ทั้งหมด
SELECT
  s.settled_date AS 'วันที่โอน',
  g.group_name AS 'กลุ่ม',
  uf.display_name AS 'ผู้โอน',
  ut.display_name AS 'ผู้รับ',
  s.amount AS 'จำนวนเงิน',
  s.method AS 'ช่องทาง',
  s.note AS 'หมายเหตุ'
FROM settlements s
JOIN `groups` g ON g.group_id = s.group_id
JOIN users uf ON uf.user_id = s.from_user_id
JOIN users ut ON ut.user_id = s.to_user_id
ORDER BY s.settled_date DESC, s.settlement_id DESC;

-- 6. ดูยอดสุทธิรวมของแต่ละคนข้ามทุกกลุ่ม
SELECT
  u.display_name AS 'สมาชิก',
  COUNT(DISTINCT b.group_id) AS 'จำนวนกลุ่ม',
  SUM(b.total_paid) AS 'จ่ายรวมทุกกลุ่ม',
  SUM(b.total_share) AS 'ส่วนแบ่งรวมทุกกลุ่ม',
  SUM(b.net_balance) AS 'ยอดสุทธิรวม'
FROM v_group_member_balances b
JOIN users u ON u.user_id = b.user_id
GROUP BY u.user_id, u.display_name
ORDER BY SUM(b.net_balance) DESC;
