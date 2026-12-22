/* ============================================================
   HanGunDB — Client-side Relational Database Mirror
   Mirrors database/schema.sql (7 normalized tables) in localStorage
   ============================================================ */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'hangun_splitbill_db_v1';

  const TABLE_META = {
    users: {
      label: 'users',
      desc: 'ข้อมูลผู้ใช้ / เพื่อนทั้งหมดในระบบ',
      columns: [
        { name: 'user_id', key: 'PK', type: 'INT' },
        { name: 'display_name', type: 'VARCHAR(100)' },
        { name: 'avatar_color', type: 'CHAR(7)' },
        { name: 'promptpay_id', type: 'VARCHAR(20)' },
        { name: 'note', type: 'VARCHAR(255)' },
        { name: 'created_at', type: 'DATETIME' }
      ]
    },
    groups: {
      label: 'groups',
      desc: 'กลุ่มค่าใช้จ่าย เช่น ทริป, ค่าห้อง, กินเลี้ยง',
      columns: [
        { name: 'group_id', key: 'PK', type: 'INT' },
        { name: 'group_name', type: 'VARCHAR(120)' },
        { name: 'description', type: 'VARCHAR(255)' },
        { name: 'icon', type: 'VARCHAR(16)' },
        { name: 'currency', type: 'CHAR(3)' },
        { name: 'created_by', key: 'FK', type: 'INT → users' },
        { name: 'created_at', type: 'DATETIME' }
      ]
    },
    group_members: {
      label: 'group_members',
      desc: 'ตารางเชื่อม M:N ระหว่างกลุ่มกับสมาชิก',
      columns: [
        { name: 'group_id', key: 'PK,FK', type: 'INT → groups' },
        { name: 'user_id', key: 'PK,FK', type: 'INT → users' },
        { name: 'role', type: "ENUM('owner','member')" },
        { name: 'joined_at', type: 'DATETIME' }
      ]
    },
    categories: {
      label: 'categories',
      desc: 'หมวดหมู่สำหรับจัดประเภทบิล',
      columns: [
        { name: 'category_id', key: 'PK', type: 'INT' },
        { name: 'category_name', type: 'VARCHAR(60) UQ' },
        { name: 'icon', type: 'VARCHAR(16)' },
        { name: 'color', type: 'CHAR(7)' }
      ]
    },
    expenses: {
      label: 'expenses',
      desc: 'รายการบิลค่าใช้จ่ายทั้งหมดในแต่ละกลุ่ม',
      columns: [
        { name: 'expense_id', key: 'PK', type: 'INT' },
        { name: 'group_id', key: 'FK', type: 'INT → groups' },
        { name: 'category_id', key: 'FK', type: 'INT → categories' },
        { name: 'paid_by', key: 'FK', type: 'INT → users' },
        { name: 'title', type: 'VARCHAR(150)' },
        { name: 'amount', type: 'DECIMAL(12,2)' },
        { name: 'split_type', type: 'ENUM' },
        { name: 'expense_date', type: 'DATE' },
        { name: 'note', type: 'TEXT' }
      ]
    },
    expense_splits: {
      label: 'expense_splits',
      desc: 'ส่วนแบ่งต่อคนในแต่ละบิล (SUM = expenses.amount)',
      columns: [
        { name: 'split_id', key: 'PK', type: 'INT' },
        { name: 'expense_id', key: 'FK', type: 'INT → expenses' },
        { name: 'user_id', key: 'FK', type: 'INT → users' },
        { name: 'share_amount', type: 'DECIMAL(12,2)' },
        { name: 'share_percent', type: 'DECIMAL(5,2)' }
      ]
    },
    settlements: {
      label: 'settlements',
      desc: 'ประวัติการโอนเงินเคลียร์หนี้ระหว่างสมาชิก',
      columns: [
        { name: 'settlement_id', key: 'PK', type: 'INT' },
        { name: 'group_id', key: 'FK', type: 'INT → groups' },
        { name: 'from_user_id', key: 'FK', type: 'INT → users' },
        { name: 'to_user_id', key: 'FK', type: 'INT → users' },
        { name: 'amount', type: 'DECIMAL(12,2)' },
        { name: 'settled_date', type: 'DATE' },
        { name: 'method', type: 'ENUM' },
        { name: 'note', type: 'VARCHAR(255)' }
      ]
    }
  };

  function nowIso() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function createSeedState() {
    return {
      meta: {
        version: 1,
        active_user_id: 1,
        active_group_id: 1,
        next_ids: {
          users: 6,
          groups: 4,
          categories: 7,
          expenses: 9,
          expense_splits: 29,
          settlements: 3
        }
      },
      users: [
        { user_id: 1, display_name: 'มินต์', avatar_color: '#0F766E', promptpay_id: '081-234-5678', note: 'เจ้าของทริป / เหรัญญิก', created_at: '2026-12-01 09:00:00' },
        { user_id: 2, display_name: 'ภูมิ',  avatar_color: '#2563EB', promptpay_id: '082-345-6789', note: 'สายขับรถ', created_at: '2026-12-01 09:01:00' },
        { user_id: 3, display_name: 'แพรว',  avatar_color: '#D97706', promptpay_id: '083-456-7890', note: 'สายคาเฟ่และรูปสวย', created_at: '2026-12-01 09:02:00' },
        { user_id: 4, display_name: 'ต้น',   avatar_color: '#7C3AED', promptpay_id: '084-567-8901', note: 'สายกิน', created_at: '2026-12-01 09:03:00' },
        { user_id: 5, display_name: 'บีม',   avatar_color: '#E11D48', promptpay_id: '085-678-9012', note: 'เพื่อนร่วมห้อง', created_at: '2026-12-01 09:04:00' }
      ],
      categories: [
        { category_id: 1, category_name: 'อาหารและเครื่องดื่ม', icon: '🍜', color: '#EA580C' },
        { category_id: 2, category_name: 'ที่พัก', icon: '🏨', color: '#2563EB' },
        { category_id: 3, category_name: 'การเดินทาง', icon: '🚗', color: '#0F766E' },
        { category_id: 4, category_name: 'ท่องเที่ยว / กิจกรรม', icon: '🎟️', color: '#7C3AED' },
        { category_id: 5, category_name: 'ของใช้ / บิลประจำ', icon: '🏠', color: '#475569' },
        { category_id: 6, category_name: 'อื่นๆ', icon: '📦', color: '#64748B' }
      ],
      groups: [
        { group_id: 1, group_name: 'ทริปเชียงใหม่ 3 วัน 2 คืน', description: 'แก๊งมหาลัยลุยดอยสุเทพ นิมมาน แม่ริม', icon: '⛰️', currency: 'THB', created_by: 1, created_at: '2026-12-09 18:00:00' },
        { group_id: 2, group_name: 'แชร์ค่าห้อง & บิลรายเดือน', description: 'ห้อง 402 คอนโดใกล้รถไฟฟ้า', icon: '🏠', currency: 'THB', created_by: 1, created_at: '2026-12-01 10:00:00' },
        { group_id: 3, group_name: 'กินเลี้ยงปิดโปรเจค', description: 'ฉลองส่งงานจบเทอมที่ร้านปิ้งย่าง', icon: '🍖', currency: 'THB', created_by: 4, created_at: '2026-12-15 17:30:00' }
      ],
      group_members: [
        { group_id: 1, user_id: 1, role: 'owner',  joined_at: '2026-12-09 18:00:00' },
        { group_id: 1, user_id: 2, role: 'member', joined_at: '2026-12-09 18:02:00' },
        { group_id: 1, user_id: 3, role: 'member', joined_at: '2026-12-09 18:03:00' },
        { group_id: 1, user_id: 4, role: 'member', joined_at: '2026-12-09 18:04:00' },
        { group_id: 2, user_id: 1, role: 'owner',  joined_at: '2026-12-01 10:00:00' },
        { group_id: 2, user_id: 5, role: 'member', joined_at: '2026-12-01 10:01:00' },
        { group_id: 3, user_id: 4, role: 'owner',  joined_at: '2026-12-15 17:30:00' },
        { group_id: 3, user_id: 1, role: 'member', joined_at: '2026-12-15 17:31:00' },
        { group_id: 3, user_id: 2, role: 'member', joined_at: '2026-12-15 17:32:00' },
        { group_id: 3, user_id: 3, role: 'member', joined_at: '2026-12-15 17:33:00' },
        { group_id: 3, user_id: 5, role: 'member', joined_at: '2026-12-15 17:34:00' }
      ],
      expenses: [
        { expense_id: 1, group_id: 1, category_id: 2, paid_by: 1, title: 'ค่าพูลวิลล่าแม่ริม (2 คืน)', amount: 4800.00, split_type: 'equal', expense_date: '2026-12-10', note: 'รวมอาหารเช้า 4 คน' },
        { expense_id: 2, group_id: 1, category_id: 3, paid_by: 2, title: 'ค่าน้ำมันรถ + ทางด่วนไป-กลับ', amount: 2000.00, split_type: 'equal', expense_date: '2026-12-10', note: 'เติมเต็มถัง 2 รอบ' },
        { expense_id: 3, group_id: 1, category_id: 1, paid_by: 3, title: 'คาเฟ่นิมมาน (กาแฟ & เค้ก)', amount: 860.00, split_type: 'exact', expense_date: '2026-12-11', note: 'สั่งไม่เท่ากัน ระบุตามจริง' },
        { expense_id: 4, group_id: 1, category_id: 4, paid_by: 4, title: 'ค่าบัตรเข้าชมสวนพฤกษศาสตร์', amount: 400.00, split_type: 'equal', expense_date: '2026-12-11', note: 'คนละ 100 บาท' },
        { expense_id: 5, group_id: 1, category_id: 1, paid_by: 1, title: 'หมูกระทะบนดอย', amount: 1200.00, split_type: 'percent', expense_date: '2026-12-11', note: 'แพรวไม่กินเนื้อ หารน้อยลง' },
        { expense_id: 6, group_id: 2, category_id: 5, paid_by: 1, title: 'ค่าเช่าห้องประจำเดือน ธ.ค.', amount: 9000.00, split_type: 'equal', expense_date: '2026-12-01', note: 'โอนเข้าบัญชีเจ้าของห้องแล้ว' },
        { expense_id: 7, group_id: 2, category_id: 5, paid_by: 5, title: 'ค่าน้ำ + ค่าไฟ + อินเทอร์เน็ต', amount: 1850.00, split_type: 'percent', expense_date: '2026-12-05', note: 'มินต์อยู่ห้องมากกว่า 60/40' },
        { expense_id: 8, group_id: 3, category_id: 1, paid_by: 4, title: 'บุฟเฟ่ต์ปิ้งย่างเกาหลี', amount: 2495.00, split_type: 'equal', expense_date: '2026-12-15', note: 'คนละ 499 บาท x 5 คน' }
      ],
      expense_splits: [
        { split_id: 1, expense_id: 1, user_id: 1, share_amount: 1200.00, share_percent: null },
        { split_id: 2, expense_id: 1, user_id: 2, share_amount: 1200.00, share_percent: null },
        { split_id: 3, expense_id: 1, user_id: 3, share_amount: 1200.00, share_percent: null },
        { split_id: 4, expense_id: 1, user_id: 4, share_amount: 1200.00, share_percent: null },
        { split_id: 5, expense_id: 2, user_id: 1, share_amount: 500.00, share_percent: null },
        { split_id: 6, expense_id: 2, user_id: 2, share_amount: 500.00, share_percent: null },
        { split_id: 7, expense_id: 2, user_id: 3, share_amount: 500.00, share_percent: null },
        { split_id: 8, expense_id: 2, user_id: 4, share_amount: 500.00, share_percent: null },
        { split_id: 9, expense_id: 3, user_id: 1, share_amount: 210.00, share_percent: null },
        { split_id: 10, expense_id: 3, user_id: 2, share_amount: 180.00, share_percent: null },
        { split_id: 11, expense_id: 3, user_id: 3, share_amount: 290.00, share_percent: null },
        { split_id: 12, expense_id: 3, user_id: 4, share_amount: 180.00, share_percent: null },
        { split_id: 13, expense_id: 4, user_id: 1, share_amount: 100.00, share_percent: null },
        { split_id: 14, expense_id: 4, user_id: 2, share_amount: 100.00, share_percent: null },
        { split_id: 15, expense_id: 4, user_id: 3, share_amount: 100.00, share_percent: null },
        { split_id: 16, expense_id: 4, user_id: 4, share_amount: 100.00, share_percent: null },
        { split_id: 17, expense_id: 5, user_id: 1, share_amount: 360.00, share_percent: 30 },
        { split_id: 18, expense_id: 5, user_id: 2, share_amount: 360.00, share_percent: 30 },
        { split_id: 19, expense_id: 5, user_id: 3, share_amount: 120.00, share_percent: 10 },
        { split_id: 20, expense_id: 5, user_id: 4, share_amount: 360.00, share_percent: 30 },
        { split_id: 21, expense_id: 6, user_id: 1, share_amount: 4500.00, share_percent: null },
        { split_id: 22, expense_id: 6, user_id: 5, share_amount: 4500.00, share_percent: null },
        { split_id: 23, expense_id: 7, user_id: 1, share_amount: 1110.00, share_percent: 60 },
        { split_id: 24, expense_id: 7, user_id: 5, share_amount: 740.00, share_percent: 40 },
        { split_id: 25, expense_id: 8, user_id: 1, share_amount: 499.00, share_percent: null },
        { split_id: 26, expense_id: 8, user_id: 2, share_amount: 499.00, share_percent: null },
        { split_id: 27, expense_id: 8, user_id: 3, share_amount: 499.00, share_percent: null },
        { split_id: 28, expense_id: 8, user_id: 4, share_amount: 499.00, share_percent: null },
        { split_id: 29, expense_id: 8, user_id: 5, share_amount: 499.00, share_percent: null }
      ],
      settlements: [
        { settlement_id: 1, group_id: 1, from_user_id: 4, to_user_id: 1, amount: 1000.00, settled_date: '2026-12-12', method: 'promptpay', note: 'โอนมัดจำคืนรอบแรก' },
        { settlement_id: 2, group_id: 2, from_user_id: 5, to_user_id: 1, amount: 3000.00, settled_date: '2026-12-06', method: 'bank_transfer', note: 'โอนค่าห้องบางส่วน' }
      ]
    };
  }

  // Note: expense_splits has 29 rows so next_ids.expense_splits should be 30
  function fixedSeedState() {
    const s = createSeedState();
    s.meta.next_ids.expense_splits = 30;
    return s;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = fixedSeedState();
        save(seed);
        return seed;
      }
      const parsed = JSON.parse(raw);
      if (!isValidState(parsed)) {
        throw new Error('Invalid DB structure');
      }
      return parsed;
    } catch (err) {
      console.warn('Resetting corrupted DB state:', err);
      const seed = fixedSeedState();
      save(seed);
      return seed;
    }
  }

  function isValidState(obj) {
    return (
      obj &&
      typeof obj === 'object' &&
      obj.meta &&
      Array.isArray(obj.users) &&
      Array.isArray(obj.groups) &&
      Array.isArray(obj.group_members) &&
      Array.isArray(obj.categories) &&
      Array.isArray(obj.expenses) &&
      Array.isArray(obj.expense_splits) &&
      Array.isArray(obj.settlements)
    );
  }

  function save(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error('Failed to save DB:', err);
      return false;
    }
  }

  function reset() {
    const seed = fixedSeedState();
    save(seed);
    return seed;
  }

  function nextId(state, tableName) {
    if (!state.meta.next_ids) state.meta.next_ids = {};
    const current = Number(state.meta.next_ids[tableName] || 1);
    state.meta.next_ids[tableName] = current + 1;
    return current;
  }

  function sqlVal(v) {
    if (v === null || v === undefined || v === '') return 'NULL';
    if (typeof v === 'number') return String(v);
    const escaped = String(v).replace(/\\/g, '\\\\').replace(/'/g, "''");
    return `'${escaped}'`;
  }

  function generateSQLDump(state) {
    const lines = [
      '-- ============================================================',
      '-- HanGun Split Bill — Live SQL Data Dump',
      `-- Generated at: ${nowIso()}`,
      '-- Compatible with MySQL 8+ / MariaDB (run after schema.sql)',
      '-- ============================================================',
      'USE hangun_splitbill;',
      'SET FOREIGN_KEY_CHECKS = 0;',
      'TRUNCATE TABLE settlements;',
      'TRUNCATE TABLE expense_splits;',
      'TRUNCATE TABLE expenses;',
      'TRUNCATE TABLE group_members;',
      'TRUNCATE TABLE `groups`;',
      'TRUNCATE TABLE categories;',
      'TRUNCATE TABLE users;',
      'SET FOREIGN_KEY_CHECKS = 1;',
      ''
    ];

    if (state.users.length) {
      lines.push('-- 1. users');
      lines.push('INSERT INTO users (user_id, display_name, avatar_color, promptpay_id, note, created_at) VALUES');
      lines.push(
        state.users
          .map(
            (u) =>
              `  (${u.user_id}, ${sqlVal(u.display_name)}, ${sqlVal(u.avatar_color)}, ${sqlVal(u.promptpay_id)}, ${sqlVal(u.note)}, ${sqlVal(u.created_at || nowIso())})`
          )
          .join(',\n') + ';'
      );
      lines.push('');
    }

    if (state.categories.length) {
      lines.push('-- 2. categories');
      lines.push('INSERT INTO categories (category_id, category_name, icon, color) VALUES');
      lines.push(
        state.categories
          .map((c) => `  (${c.category_id}, ${sqlVal(c.category_name)}, ${sqlVal(c.icon)}, ${sqlVal(c.color)})`)
          .join(',\n') + ';'
      );
      lines.push('');
    }

    if (state.groups.length) {
      lines.push('-- 3. groups');
      lines.push('INSERT INTO `groups` (group_id, group_name, description, icon, currency, created_by, created_at) VALUES');
      lines.push(
        state.groups
          .map(
            (g) =>
              `  (${g.group_id}, ${sqlVal(g.group_name)}, ${sqlVal(g.description)}, ${sqlVal(g.icon)}, ${sqlVal(g.currency || 'THB')}, ${sqlVal(g.created_by)}, ${sqlVal(g.created_at || nowIso())})`
          )
          .join(',\n') + ';'
      );
      lines.push('');
    }

    if (state.group_members.length) {
      lines.push('-- 4. group_members');
      lines.push('INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES');
      lines.push(
        state.group_members
          .map((m) => `  (${m.group_id}, ${m.user_id}, ${sqlVal(m.role)}, ${sqlVal(m.joined_at || nowIso())})`)
          .join(',\n') + ';'
      );
      lines.push('');
    }

    if (state.expenses.length) {
      lines.push('-- 5. expenses');
      lines.push('INSERT INTO expenses (expense_id, group_id, category_id, paid_by, title, amount, split_type, expense_date, note) VALUES');
      lines.push(
        state.expenses
          .map(
            (e) =>
              `  (${e.expense_id}, ${e.group_id}, ${sqlVal(e.category_id)}, ${e.paid_by}, ${sqlVal(e.title)}, ${Number(e.amount).toFixed(2)}, ${sqlVal(e.split_type)}, ${sqlVal(e.expense_date)}, ${sqlVal(e.note)})`
          )
          .join(',\n') + ';'
      );
      lines.push('');
    }

    if (state.expense_splits.length) {
      lines.push('-- 6. expense_splits');
      lines.push('INSERT INTO expense_splits (split_id, expense_id, user_id, share_amount, share_percent) VALUES');
      lines.push(
        state.expense_splits
          .map(
            (s) =>
              `  (${s.split_id}, ${s.expense_id}, ${s.user_id}, ${Number(s.share_amount).toFixed(2)}, ${s.share_percent === null || s.share_percent === undefined ? 'NULL' : Number(s.share_percent).toFixed(2)})`
          )
          .join(',\n') + ';'
      );
      lines.push('');
    }

    if (state.settlements.length) {
      lines.push('-- 7. settlements');
      lines.push('INSERT INTO settlements (settlement_id, group_id, from_user_id, to_user_id, amount, settled_date, method, note) VALUES');
      lines.push(
        state.settlements
          .map(
            (st) =>
              `  (${st.settlement_id}, ${st.group_id}, ${st.from_user_id}, ${st.to_user_id}, ${Number(st.amount).toFixed(2)}, ${sqlVal(st.settled_date)}, ${sqlVal(st.method)}, ${sqlVal(st.note)})`
          )
          .join(',\n') + ';'
      );
      lines.push('');
    }

    return lines.join('\n');
  }

  global.HanGunDB = {
    STORAGE_KEY,
    TABLE_META,
    nowIso,
    load,
    save,
    reset,
    nextId,
    isValidState,
    generateSQLDump
  };
})(window);
