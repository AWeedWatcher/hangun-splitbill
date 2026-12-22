/* ============================================================
   HanGunLogic — Money Math (Satang), Split Engine,
   Net Balances & Minimum-Transfer Debt Simplification
   ============================================================ */

(function (global) {
  'use strict';

  function toSatang(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100);
  }

  function fromSatang(satang) {
    return Number((satang / 100).toFixed(2));
  }

  function formatBaht(amount, opts = {}) {
    const { showSign = false, currency = '฿' } = opts;
    const sat = toSatang(amount);
    const abs = Math.abs(sat) / 100;
    const formatted = abs.toLocaleString('th-TH', {
      minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
    if (sat === 0) return `${currency}0`;
    if (sat < 0) return `-${currency}${formatted}`;
    return showSign ? `+${currency}${formatted}` : `${currency}${formatted}`;
  }

  function formatExactBaht(amount) {
    const n = fromSatang(toSatang(amount));
    return n.toLocaleString('th-TH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  /**
   * Equal split using integer satang with fair remainder distribution
   */
  function computeEqualSplits(totalAmount, userIds) {
    const totalSat = toSatang(totalAmount);
    if (!userIds.length || totalSat <= 0) return [];
    const base = Math.floor(totalSat / userIds.length);
    let remainder = totalSat - base * userIds.length;
    return userIds.map((uid) => {
      const sat = base + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      return {
        user_id: Number(uid),
        share_amount: fromSatang(sat),
        share_percent: null
      };
    });
  }

  /**
   * Percent split using integer satang with largest-remainder rounding
   * entries: [{ user_id, percent }]
   */
  function computePercentSplits(totalAmount, entries) {
    const totalSat = toSatang(totalAmount);
    if (!entries.length || totalSat <= 0) return [];
    const raw = entries.map((e, idx) => {
      const exact = (totalSat * Number(e.percent || 0)) / 100;
      const floorVal = Math.floor(exact);
      return {
        idx,
        user_id: Number(e.user_id),
        percent: Number(e.percent || 0),
        floorVal,
        frac: exact - floorVal
      };
    });
    const sumPct = entries.reduce((acc, e) => acc + Number(e.percent || 0), 0);
    // Only distribute rounding remainder when percent sum is ~100%
    if (Math.abs(Math.round(sumPct * 100) - 10000) <= 1) {
      let rem = totalSat - raw.reduce((acc, r) => acc + r.floorVal, 0);
      const order = [...raw].sort((a, b) => b.frac - a.frac);
      for (let i = 0; i < rem; i++) {
        order[i % order.length].floorVal += 1;
      }
    }
    return raw.map((r) => ({
      user_id: r.user_id,
      share_amount: fromSatang(r.floorVal),
      share_percent: Number(r.percent.toFixed(2))
    }));
  }

  /**
   * Calculate member balances within a group — matches SQL view v_group_member_balances
   */
  function getGroupMemberBalances(state, groupId) {
    const gid = Number(groupId);
    const memberRows = state.group_members.filter((m) => m.group_id === gid);
    const userMap = new Map(state.users.map((u) => [u.user_id, u]));

    const paidSat = new Map();
    const shareSat = new Map();
    const sentSat = new Map();
    const recvSat = new Map();

    const groupExpenses = state.expenses.filter((e) => e.group_id === gid);
    const expenseIds = new Set(groupExpenses.map((e) => e.expense_id));

    for (const e of groupExpenses) {
      paidSat.set(e.paid_by, (paidSat.get(e.paid_by) || 0) + toSatang(e.amount));
    }

    for (const sp of state.expense_splits) {
      if (!expenseIds.has(sp.expense_id)) continue;
      shareSat.set(sp.user_id, (shareSat.get(sp.user_id) || 0) + toSatang(sp.share_amount));
    }

    for (const st of state.settlements) {
      if (st.group_id !== gid) continue;
      const amt = toSatang(st.amount);
      sentSat.set(st.from_user_id, (sentSat.get(st.from_user_id) || 0) + amt);
      recvSat.set(st.to_user_id, (recvSat.get(st.to_user_id) || 0) + amt);
    }

    return memberRows
      .map((gm) => {
        const u = userMap.get(gm.user_id);
        if (!u) return null;
        const p = paidSat.get(u.user_id) || 0;
        const s = shareSat.get(u.user_id) || 0;
        const sent = sentSat.get(u.user_id) || 0;
        const recv = recvSat.get(u.user_id) || 0;
        const net = p - s + sent - recv;
        return {
          user_id: u.user_id,
          display_name: u.display_name,
          avatar_color: u.avatar_color,
          promptpay_id: u.promptpay_id || '',
          role: gm.role,
          total_paid: fromSatang(p),
          total_share: fromSatang(s),
          total_sent: fromSatang(sent),
          total_received: fromSatang(recv),
          net_satang: net,
          net_balance: fromSatang(net)
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.net_satang - a.net_satang);
  }

  /**
   * Greedy Minimum-Transfer Settlement Algorithm
   * Returns fewest transfers [{ from_user_id, to_user_id, amount, from_name, to_name, ... }]
   */
  function simplifyDebts(balances) {
    const creditors = balances
      .filter((b) => b.net_satang > 0)
      .map((b) => ({ ...b, rem: b.net_satang }))
      .sort((a, b) => b.rem - a.rem);

    const debtors = balances
      .filter((b) => b.net_satang < 0)
      .map((b) => ({ ...b, rem: Math.abs(b.net_satang) }))
      .sort((a, b) => b.rem - a.rem);

    const transfers = [];
    let i = 0;
    let j = 0;

    while (i < debtors.length && j < creditors.length) {
      const d = debtors[i];
      const c = creditors[j];
      const pay = Math.min(d.rem, c.rem);
      if (pay > 0) {
        transfers.push({
          from_user_id: d.user_id,
          from_name: d.display_name,
          from_color: d.avatar_color,
          to_user_id: c.user_id,
          to_name: c.display_name,
          to_color: c.avatar_color,
          to_promptpay: c.promptpay_id,
          amount_satang: pay,
          amount: fromSatang(pay)
        });
      }
      d.rem -= pay;
      c.rem -= pay;
      if (d.rem === 0) i++;
      if (c.rem === 0) j++;
    }

    return transfers;
  }

  function getCategorySummary(state, groupId) {
    const gid = Number(groupId);
    const catMap = new Map(state.categories.map((c) => [c.category_id, c]));
    const totals = new Map();
    let grandTotalSat = 0;

    for (const e of state.expenses) {
      if (e.group_id !== gid) continue;
      const sat = toSatang(e.amount);
      grandTotalSat += sat;
      const cid = e.category_id || 6;
      const cur = totals.get(cid) || { count: 0, satang: 0 };
      cur.count += 1;
      cur.satang += sat;
      totals.set(cid, cur);
    }

    return Array.from(totals.entries())
      .map(([cid, info]) => {
        const cat = catMap.get(cid) || { category_id: cid, category_name: 'อื่นๆ', icon: '📦', color: '#64748B' };
        return {
          category_id: cid,
          category_name: cat.category_name,
          icon: cat.icon,
          color: cat.color,
          count: info.count,
          amount: fromSatang(info.satang),
          percent: grandTotalSat > 0 ? (info.satang / grandTotalSat) * 100 : 0
        };
      })
      .sort((a, b) => b.amount - a.amount);
  }

  function getGroupTotals(state, groupId) {
    const gid = Number(groupId);
    const expenses = state.expenses.filter((e) => e.group_id === gid);
    const totalSat = expenses.reduce((sum, e) => sum + toSatang(e.amount), 0);
    const settlements = state.settlements.filter((s) => s.group_id === gid);
    const settledSat = settlements.reduce((sum, s) => sum + toSatang(s.amount), 0);
    return {
      expense_count: expenses.length,
      settlement_count: settlements.length,
      total_spent: fromSatang(totalSat),
      total_settled: fromSatang(settledSat)
    };
  }

  /**
   * Matches SQL Integrity Check query:
   * Every expense's SUM(expense_splits.share_amount) must equal expenses.amount
   */
  function checkIntegrity(state) {
    const issues = [];
    for (const e of state.expenses) {
      const splits = state.expense_splits.filter((s) => s.expense_id === e.expense_id);
      const splitSumSat = splits.reduce((acc, s) => acc + toSatang(s.share_amount), 0);
      const billSat = toSatang(e.amount);
      if (splitSumSat !== billSat) {
        issues.push({
          expense_id: e.expense_id,
          title: e.title,
          bill_amount: fromSatang(billSat),
          split_sum: fromSatang(splitSumSat),
          diff: fromSatang(billSat - splitSumSat)
        });
      }
    }
    return { ok: issues.length === 0, issues };
  }

  function canRemoveMemberFromGroup(state, groupId, userId) {
    const gid = Number(groupId);
    const uid = Number(userId);
    const paid = state.expenses.some((e) => e.group_id === gid && e.paid_by === uid);
    if (paid) return { ok: false, reason: 'สมาชิกคนนี้เป็นผู้จ่ายในบางบิลของกลุ่ม (FK RESTRICT)' };
    const groupExpIds = new Set(state.expenses.filter((e) => e.group_id === gid).map((e) => e.expense_id));
    const inSplit = state.expense_splits.some((s) => groupExpIds.has(s.expense_id) && s.user_id === uid);
    if (inSplit) return { ok: false, reason: 'สมาชิกคนนี้มีชื่อร่วมหารในบิลของกลุ่ม (FK RESTRICT)' };
    const inSettle = state.settlements.some(
      (st) => st.group_id === gid && (st.from_user_id === uid || st.to_user_id === uid)
    );
    if (inSettle) return { ok: false, reason: 'สมาชิกคนนี้มีประวัติโอนเคลียร์ยอดในกลุ่ม (FK RESTRICT)' };
    return { ok: true };
  }

  function canDeleteUser(state, userId) {
    const uid = Number(userId);
    const inGroups = state.group_members.filter((m) => m.user_id === uid).length;
    if (inGroups > 0) {
      return { ok: false, reason: `ยังเป็นสมาชิกอยู่ใน ${inGroups} กลุ่ม (กรุณานำออกจากกลุ่มก่อนตามกฎ FK RESTRICT)` };
    }
    const inExpenses = state.expenses.some((e) => e.paid_by === uid);
    if (inExpenses) return { ok: false, reason: 'ยังมีบิลที่ผู้ใช้คนนี้เป็นผู้สำรองจ่าย' };
    const inSplits = state.expense_splits.some((s) => s.user_id === uid);
    if (inSplits) return { ok: false, reason: 'ยังมีรายการส่วนแบ่งบิลที่ผูกอยู่' };
    const inSettle = state.settlements.some((st) => st.from_user_id === uid || st.to_user_id === uid);
    if (inSettle) return { ok: false, reason: 'ยังมีประวัติโอนเคลียร์ยอดที่ผูกอยู่' };
    return { ok: true };
  }

  function getUserGlobalSummary(state, userId) {
    const uid = Number(userId);
    const groupIds = state.group_members.filter((m) => m.user_id === uid).map((m) => m.group_id);
    let totalPaid = 0;
    let totalShare = 0;
    let netSat = 0;
    for (const gid of groupIds) {
      const bal = getGroupMemberBalances(state, gid).find((b) => b.user_id === uid);
      if (bal) {
        totalPaid += toSatang(bal.total_paid);
        totalShare += toSatang(bal.total_share);
        netSat += bal.net_satang;
      }
    }
    return {
      group_count: groupIds.length,
      total_paid: fromSatang(totalPaid),
      total_share: fromSatang(totalShare),
      net_balance: fromSatang(netSat)
    };
  }

  global.HanGunLogic = {
    toSatang,
    fromSatang,
    formatBaht,
    formatExactBaht,
    computeEqualSplits,
    computePercentSplits,
    getGroupMemberBalances,
    simplifyDebts,
    getCategorySummary,
    getGroupTotals,
    checkIntegrity,
    canRemoveMemberFromGroup,
    canDeleteUser,
    getUserGlobalSummary
  };
})(window);
