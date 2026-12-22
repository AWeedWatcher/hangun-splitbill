/* ============================================================
   หารกัน (HanGun) — Main UI Application Controller
   ============================================================ */

(function () {
  'use strict';

  const DB = window.HanGunDB;
  const L = window.HanGunLogic;

  const GROUP_EMOJIS = ['⛰️', '🏖️', '🏠', '🍜', '🍖', '✈️', '🚗', '🎉', '🎮', '☕', '🛒', '🎬'];
  const AVATAR_COLORS = ['#0F766E', '#2563EB', '#D97706', '#7C3AED', '#E11D48', '#0891B2', '#4F46E5', '#15803D', '#BE185D', '#475569'];
  const METHOD_LABELS = {
    promptpay: 'พร้อมเพย์',
    bank_transfer: 'โอนบัญชีธนาคาร',
    cash: 'เงินสด',
    other: 'อื่นๆ'
  };
  const SPLIT_LABELS = {
    equal: { text: 'หารเท่ากัน', cls: 'badge-equal' },
    exact: { text: 'ระบุจำนวนเงิน', cls: 'badge-exact' },
    percent: { text: 'เปอร์เซ็นต์ %', cls: 'badge-percent' }
  };

  let state = DB.load();

  // UI view state
  const ui = {
    page: 'group', // 'group' | 'friends' | 'db'
    groupTab: 'overview', // 'overview' | 'expenses' | 'settlements' | 'members'
    dbTable: 'expenses',
    expandedExpenseIds: new Set(),
    expenseSearch: '',
    expenseCategoryFilter: 'all',
    expensePayerFilter: 'all',
    showSqlPreview: false
  };

  // Validate active IDs
  function ensureActiveRefs() {
    if (!state.users.some((u) => u.user_id === state.meta.active_user_id)) {
      state.meta.active_user_id = state.users[0] ? state.users[0].user_id : null;
    }
    if (!state.groups.some((g) => g.group_id === state.meta.active_group_id)) {
      state.meta.active_group_id = state.groups[0] ? state.groups[0].group_id : null;
    }
  }

  function persist() {
    ensureActiveRefs();
    DB.save(state);
  }

  // ---------------- Utilities ----------------
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initial(name) {
    const t = String(name || '?').trim();
    if (!t) return '?';
    // Skip Thai leading vowels (เ แ โ ใ ไ) so e.g. "แพรว" displays "พ"
    const chars = Array.from(t);
    const leading = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ']);
    if (leading.has(chars[0]) && chars.length > 1) return chars[1];
    return chars[0];
  }

  function todayStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function formatDateThai(isoDate) {
    if (!isoDate) return '-';
    const parts = String(isoDate).slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const m = months[Number(parts[1]) - 1] || parts[1];
    return `${Number(parts[2])} ${m} ${Number(parts[0]) + 543}`;
  }

  function userById(id) {
    return state.users.find((u) => u.user_id === Number(id)) || { user_id: id, display_name: 'ไม่ทราบชื่อ', avatar_color: '#64748B' };
  }

  function catById(id) {
    return state.categories.find((c) => c.category_id === Number(id)) || { category_id: 6, category_name: 'อื่นๆ', icon: '📦', color: '#64748B' };
  }

  function groupById(id) {
    return state.groups.find((g) => g.group_id === Number(id)) || null;
  }

  function toast(message, type = 'default') {
    const wrap = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s';
      setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------- Sidebar Drawer (Mobile) ----------------
  function toggleSidebar(open) {
    const sb = document.getElementById('sidebar');
    const bd = document.getElementById('sidebar-backdrop');
    sb.classList.toggle('open', open);
    bd.classList.toggle('open', open);
  }

  // ---------------- Modal System ----------------
  const modalRoot = document.getElementById('modal-root');
  const modalPanel = document.getElementById('modal-panel');

  function openModal(html, onMount) {
    modalPanel.innerHTML = html;
    modalRoot.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    modalPanel.focus();
    if (typeof onMount === 'function') onMount(modalPanel);
  }

  function closeModal() {
    modalRoot.classList.add('hidden');
    modalPanel.innerHTML = '';
    document.body.style.overflow = '';
  }

  function confirmModal({ title, message, confirmText = 'ยืนยันลบ', danger = true, onConfirm }) {
    openModal(
      `
      <div class="modal-header">
        <h3 class="modal-title">${esc(title)}</h3>
        <button class="icon-btn" type="button" data-close-modal="true" aria-label="ปิด">✕</button>
      </div>
      <div class="modal-body">
        <p style="margin:0;color:var(--text-secondary);line-height:1.6;">${esc(message)}</p>
      </div>
      <div class="modal-footer">
        <button class="btn" type="button" data-close-modal="true">ยกเลิก</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" id="confirm-ok-btn">${esc(confirmText)}</button>
      </div>
      `,
      (panel) => {
        panel.querySelector('#confirm-ok-btn').addEventListener('click', () => {
          closeModal();
          onConfirm();
        });
      }
    );
  }

  // ---------------- SVG Donut Chart ----------------
  function buildDonutSVG(catSummary, totalSpent) {
    const r = 58;
    const c = 2 * Math.PI * r;
    if (!catSummary.length || totalSpent <= 0) {
      return `<svg class="donut-svg" viewBox="0 0 156 156">
        <circle cx="78" cy="78" r="${r}" fill="none" stroke="#e1e8e5" stroke-width="20"></circle>
        <text x="78" y="82" text-anchor="middle" font-size="13" fill="#768a84" font-weight="600">ยังไม่มีบิล</text>
      </svg>`;
    }

    let offset = 0;
    const segs = catSummary
      .map((item) => {
        const len = (item.percent / 100) * c;
        const dash = `${len.toFixed(2)} ${(c - len).toFixed(2)}`;
        const seg = `<circle cx="78" cy="78" r="${r}" fill="none" stroke="${esc(item.color)}" stroke-width="20" stroke-dasharray="${dash}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 78 78)"></circle>`;
        offset += len;
        return seg;
      })
      .join('');

    return `<svg class="donut-svg" viewBox="0 0 156 156" role="img" aria-label="สัดส่วนค่าใช้จ่ายตามหมวดหมู่">
      <circle cx="78" cy="78" r="${r}" fill="none" stroke="#eef3f1" stroke-width="20"></circle>
      ${segs}
      <text x="78" y="72" text-anchor="middle" font-size="11" fill="#768a84" font-weight="600">ยอดรวมกลุ่ม</text>
      <text x="78" y="92" text-anchor="middle" font-size="15" fill="#13221f" font-weight="700">${esc(L.formatBaht(totalSpent))}</text>
    </svg>`;
  }

  // ---------------- Render Sidebar ----------------
  function renderSidebar() {
    ensureActiveRefs();
    const viewerSelect = document.getElementById('viewer-select');
    const viewerAvatar = document.getElementById('viewer-avatar');
    const activeUser = userById(state.meta.active_user_id);

    viewerSelect.innerHTML = state.users
      .map((u) => `<option value="${u.user_id}" ${u.user_id === activeUser.user_id ? 'selected' : ''}>${esc(u.display_name)}</option>`)
      .join('');
    viewerAvatar.style.background = activeUser.avatar_color || '#0F766E';
    viewerAvatar.textContent = initial(activeUser.display_name);

    const groupsNav = document.getElementById('groups-nav');
    if (!state.groups.length) {
      groupsNav.innerHTML = `<div style="padding:14px 8px;color:var(--text-muted);font-size:12.5px;text-align:center;">ยังไม่มีกลุ่ม กด "+ สร้างกลุ่ม" เพื่อเริ่มต้น</div>`;
    } else {
      groupsNav.innerHTML = state.groups
        .map((g) => {
          const isActive = ui.page === 'group' && g.group_id === state.meta.active_group_id;
          const balances = L.getGroupMemberBalances(state, g.group_id);
          const myBal = balances.find((b) => b.user_id === activeUser.user_id);
          let balHtml = '<span class="bal-mini zero">ไม่ได้อยู่ในกลุ่ม</span>';
          if (myBal) {
            if (myBal.net_satang > 0) balHtml = `<span class="bal-mini pos">ได้คืน ${L.formatBaht(myBal.net_balance)}</span>`;
            else if (myBal.net_satang < 0) balHtml = `<span class="bal-mini neg">ค้าง ${L.formatBaht(Math.abs(myBal.net_balance))}</span>`;
            else balHtml = `<span class="bal-mini zero">เคลียร์แล้ว</span>`;
          }
          return `<button type="button" class="group-nav-item ${isActive ? 'active' : ''}" data-select-group="${g.group_id}">
            <span class="group-nav-icon">${esc(g.icon || '💸')}</span>
            <span class="group-nav-meta">
              <div class="group-nav-name">${esc(g.group_name)}</div>
              <div class="group-nav-sub">
                <span>${balances.length} คน</span>
                ${balHtml}
              </div>
            </span>
          </button>`;
        })
        .join('');
    }

    document.getElementById('friends-count-pill').textContent = state.users.length;
    document.getElementById('nav-friends').classList.toggle('active', ui.page === 'friends');
    document.getElementById('nav-db').classList.toggle('active', ui.page === 'db');
  }

  // ---------------- Render Main ----------------
  function render() {
    ensureActiveRefs();
    renderSidebar();

    const titleWrap = document.getElementById('topbar-title-wrap');
    const actionsWrap = document.getElementById('topbar-actions');
    const tabsBar = document.getElementById('group-tabs-bar');
    const container = document.getElementById('view-container');

    if (ui.page === 'friends') {
      tabsBar.classList.add('hidden');
      titleWrap.innerHTML = `
        <div class="page-emoji">👥</div>
        <div>
          <h1 class="page-title">จัดการเพื่อนทั้งหมด (users)</h1>
          <p class="page-subtitle">เพิ่ม แก้ไข หรือตรวจสอบยอดสุทธิข้ามทุกกลุ่มของสมาชิกแต่ละคน</p>
        </div>`;
      actionsWrap.innerHTML = `<button class="btn btn-primary" type="button" id="btn-add-friend">+ เพิ่มเพื่อนใหม่</button>`;
      container.innerHTML = renderFriendsView();
      bindFriendsEvents();
      return;
    }

    if (ui.page === 'db') {
      tabsBar.classList.add('hidden');
      titleWrap.innerHTML = `
        <div class="page-emoji">🗄️</div>
        <div>
          <h1 class="page-title">ฐานข้อมูล (DB Inspector)</h1>
          <p class="page-subtitle">โครงสร้าง 7 ตารางแบบ Relational · ส่งออก SQL Dump และตรวจสอบ Integrity</p>
        </div>`;
      actionsWrap.innerHTML = `
        <button class="btn btn-soft" type="button" id="btn-export-sql">⬇ ส่งออก .sql</button>
        <button class="btn" type="button" id="btn-export-json">ส่งออก JSON</button>`;
      container.innerHTML = renderDbInspectorView();
      bindDbInspectorEvents();
      return;
    }

    // Group Page
    const group = groupById(state.meta.active_group_id);
    if (!group) {
      tabsBar.classList.add('hidden');
      titleWrap.innerHTML = `
        <div class="page-emoji">÷</div>
        <div>
          <h1 class="page-title">ยินดีต้อนรับสู่ หารกัน (HanGun)</h1>
          <p class="page-subtitle">เริ่มต้นสร้างกลุ่มแรกเพื่อหารค่าใช้จ่ายกับเพื่อน</p>
        </div>`;
      actionsWrap.innerHTML = `<button class="btn btn-primary" type="button" id="btn-empty-new-group">+ สร้างกลุ่มใหม่</button>`;
      container.innerHTML = `
        <div class="card"><div class="empty-state">
          <div class="empty-icon">💸</div>
          <div class="empty-title">ยังไม่มีกลุ่มค่าใช้จ่าย</div>
          <div class="empty-desc">สร้างกลุ่มสำหรับทริป ค่าห้อง หรือมื้อกินเลี้ยงได้เลย</div>
          <button class="btn btn-primary" type="button" id="btn-empty-new-group-2">+ สร้างกลุ่มแรก</button>
        </div></div>`;
      container.querySelector('#btn-empty-new-group-2')?.addEventListener('click', () => openGroupModal(null));
      document.getElementById('btn-empty-new-group')?.addEventListener('click', () => openGroupModal(null));
      return;
    }

    const totals = L.getGroupTotals(state, group.group_id);
    const balances = L.getGroupMemberBalances(state, group.group_id);

    titleWrap.innerHTML = `
      <div class="page-emoji">${esc(group.icon || '💸')}</div>
      <div>
        <h1 class="page-title">${esc(group.group_name)}</h1>
        <p class="page-subtitle">${esc(group.description || 'กลุ่มหารค่าใช้จ่าย')} · ${balances.length} สมาชิก</p>
      </div>`;

    actionsWrap.innerHTML = `
      <button class="btn" type="button" id="btn-edit-group" title="แก้ไขกลุ่ม">⚙️ ตั้งค่ากลุ่ม</button>
      <button class="btn btn-soft" type="button" id="btn-record-settle">⇄ บันทึกโอนเงิน</button>
      <button class="btn btn-primary" type="button" id="btn-add-expense">+ เพิ่มบิล</button>`;

    tabsBar.classList.remove('hidden');
    tabsBar.querySelectorAll('.tab-btn').forEach((btn) => {
      const active = btn.dataset.tab === ui.groupTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.getElementById('tab-expenses-count').textContent = totals.expense_count;
    document.getElementById('tab-settlements-count').textContent = totals.settlement_count;
    document.getElementById('tab-members-count').textContent = balances.length;

    if (ui.groupTab === 'overview') {
      container.innerHTML = renderOverviewTab(group, balances, totals);
      bindOverviewEvents(group);
    } else if (ui.groupTab === 'expenses') {
      container.innerHTML = renderExpensesTab(group, balances);
      bindExpensesEvents(group);
    } else if (ui.groupTab === 'settlements') {
      container.innerHTML = renderSettlementsTab(group);
      bindSettlementsEvents(group);
    } else if (ui.groupTab === 'members') {
      container.innerHTML = renderMembersTab(group, balances);
      bindMembersEvents(group);
    }
  }

  // ---------------- Overview Tab ----------------
  function renderOverviewTab(group, balances, totals) {
    const activeUserId = state.meta.active_user_id;
    const myBal = balances.find((b) => b.user_id === activeUserId);
    const activeUser = userById(activeUserId);
    const transfers = L.simplifyDebts(balances);
    const catSummary = L.getCategorySummary(state, group.group_id);
    const maxAbs = Math.max(1, ...balances.map((b) => Math.abs(b.net_satang)));

    const myNetVal = myBal ? myBal.net_balance : 0;
    const myNetCls = myBal ? (myBal.net_satang > 0 ? 'pos' : myBal.net_satang < 0 ? 'neg' : '') : '';
    const myNetLabel = !myBal
      ? 'ไม่ได้อยู่ในกลุ่มนี้'
      : myBal.net_satang > 0
      ? 'เพื่อนต้องโอนคืนให้คุณ'
      : myBal.net_satang < 0
      ? 'คุณต้องโอนเพิ่มให้เพื่อน'
      : 'เคลียร์ยอดเรียบร้อยแล้ว';

    const transfersHtml = !transfers.length
      ? `<div class="empty-state" style="padding:24px 12px;">
          <div class="empty-icon">🎉</div>
          <div class="empty-title">เคลียร์ยอดครบทุกคนแล้ว!</div>
          <div class="empty-desc">ไม่มียอดค้างโอนในกลุ่มนี้</div>
        </div>`
      : `<div class="transfer-list">${transfers
          .map((t, idx) => {
            const isMine = t.from_user_id === activeUserId || t.to_user_id === activeUserId;
            return `<div class="transfer-item" style="${isMine ? 'border-color:var(--primary-border);background:#f1fbf9;' : ''}">
              <div class="transfer-flow">
                <span class="person-chip">
                  <span class="avatar avatar-sm" style="background:${esc(t.from_color)}">${esc(initial(t.from_name))}</span>
                  ${esc(t.from_name)}
                </span>
                <span class="transfer-arrow">โอนให้ →</span>
                <span class="person-chip">
                  <span class="avatar avatar-sm" style="background:${esc(t.to_color)}">${esc(initial(t.to_name))}</span>
                  ${esc(t.to_name)}
                </span>
              </div>
              <div class="transfer-right">
                <span class="transfer-amount">${L.formatBaht(t.amount)}</span>
                <button class="btn btn-primary btn-sm" type="button" data-quick-settle="${idx}">บันทึกโอนแล้ว</button>
              </div>
            </div>`;
          })
          .join('')}</div>`;

    const balancesHtml = !balances.length
      ? `<div class="empty-state"><div class="empty-desc">ยังไม่มีสมาชิกในกลุ่ม</div></div>`
      : `<div class="balance-list">${balances
          .map((b) => {
            const cls = b.net_satang > 0 ? 'pos' : b.net_satang < 0 ? 'neg' : 'zero';
            const pct = Math.round((Math.abs(b.net_satang) / maxAbs) * 100);
            const tag = b.user_id === activeUserId ? ' <span class="badge badge-neutral">คุณ</span>' : '';
            return `<div class="balance-row">
              <div class="balance-row-top">
                <span class="person-chip">
                  <span class="avatar avatar-sm" style="background:${esc(b.avatar_color)}">${esc(initial(b.display_name))}</span>
                  ${esc(b.display_name)}${tag}
                </span>
                <span class="balance-num ${cls}">${b.net_satang === 0 ? '฿0 (เคลียร์)' : L.formatBaht(b.net_balance, { showSign: true })}</span>
              </div>
              <div class="balance-bar-track">
                <div class="balance-bar-fill ${cls}" style="width:${pct}%"></div>
              </div>
              <div class="balance-detail">
                <span>สำรองจ่าย ${L.formatBaht(b.total_paid)}</span>
                <span>ส่วนแบ่ง ${L.formatBaht(b.total_share)}</span>
                ${b.total_sent > 0 ? `<span>โอนคืน ${L.formatBaht(b.total_sent)}</span>` : ''}
                ${b.total_received > 0 ? `<span>รับโอน ${L.formatBaht(b.total_received)}</span>` : ''}
              </div>
            </div>`;
          })
          .join('')}</div>`;

    const legendHtml = !catSummary.length
      ? `<div style="color:var(--text-muted);font-size:13px;">เพิ่มบิลแรกเพื่อดูสัดส่วนตามหมวดหมู่</div>`
      : catSummary
          .map(
            (c) => `<div class="legend-item">
              <div class="legend-left">
                <span class="legend-dot" style="background:${esc(c.color)}"></span>
                <span>${esc(c.icon)} ${esc(c.category_name)}</span>
              </div>
              <div class="legend-right">
                ${L.formatBaht(c.amount)}
                <span class="legend-pct">(${c.percent.toFixed(0)}%)</span>
              </div>
            </div>`
          )
          .join('');

    return `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">ยอดใช้จ่ายรวมกลุ่ม</div>
          <div class="kpi-value">${L.formatBaht(totals.total_spent)}</div>
          <div class="kpi-foot">ทั้งหมด ${totals.expense_count} บิล</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">ยอดสุทธิของ ${esc(activeUser.display_name)}</div>
          <div class="kpi-value ${myNetCls}">${L.formatBaht(myNetVal, { showSign: myNetVal !== 0 })}</div>
          <div class="kpi-foot">${myNetLabel}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">โอนเคลียร์แล้วทั้งหมด</div>
          <div class="kpi-value">${L.formatBaht(totals.total_settled)}</div>
          <div class="kpi-foot">${totals.settlement_count} รายการโอน</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">จำนวนโอนที่แนะนำ</div>
          <div class="kpi-value">${transfers.length} ครั้ง</div>
          <div class="kpi-foot">${transfers.length ? 'ลดรอบโอนด้วย Greedy Simplify' : 'ไม่ต้องโอนเพิ่มแล้ว'}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">⇄ วิธีโอนเคลียร์ยอด (น้อยที่สุด)</h2>
              <div class="card-subtitle">คำนวณอัตโนมัติจากยอดสุทธิของสมาชิกทุกคน</div>
            </div>
          </div>
          <div class="card-body">${transfersHtml}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">📊 ยอดสุทธิรายบุคคล</h2>
              <div class="card-subtitle">+ รอรับคืน · − ต้องจ่ายเพิ่ม</div>
            </div>
          </div>
          <div class="card-body">${balancesHtml}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">🏷️ สรุปค่าใช้จ่ายตามหมวดหมู่</h2>
            <div class="card-subtitle">ดึงข้อมูลเชื่อมโยงจากตาราง expenses ⋈ categories</div>
          </div>
        </div>
        <div class="card-body">
          <div class="chart-wrap">
            ${buildDonutSVG(catSummary, totals.total_spent)}
            <div class="legend-list">${legendHtml}</div>
          </div>
        </div>
      </div>
    `;
  }

  function bindOverviewEvents(group) {
    const balances = L.getGroupMemberBalances(state, group.group_id);
    const transfers = L.simplifyDebts(balances);
    document.querySelectorAll('[data-quick-settle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = transfers[Number(btn.dataset.quickSettle)];
        if (t) openSettlementModal(group, t);
      });
    });
  }

  // ---------------- Expenses Tab ----------------
  function renderExpensesTab(group, balances) {
    const q = ui.expenseSearch.trim().toLowerCase();
    const catF = ui.expenseCategoryFilter;
    const payF = ui.expensePayerFilter;
    const activeUserId = state.meta.active_user_id;

    let rows = state.expenses
      .filter((e) => e.group_id === group.group_id)
      .sort((a, b) => (b.expense_date || '').localeCompare(a.expense_date || '') || b.expense_id - a.expense_id);

    if (catF !== 'all') rows = rows.filter((e) => String(e.category_id) === String(catF));
    if (payF !== 'all') rows = rows.filter((e) => String(e.paid_by) === String(payF));
    if (q) {
      rows = rows.filter((e) => {
        const payer = userById(e.paid_by).display_name;
        return (
          (e.title || '').toLowerCase().includes(q) ||
          (e.note || '').toLowerCase().includes(q) ||
          payer.toLowerCase().includes(q)
        );
      });
    }

    const filterHtml = `
      <div class="filter-bar">
        <input id="exp-search" class="input" type="search" placeholder="ค้นหาชื่อบิล ผู้จ่าย หรือหมายเหตุ..." value="${esc(ui.expenseSearch)}" />
        <select id="exp-cat-filter" class="select">
          <option value="all">ทุกหมวดหมู่</option>
          ${state.categories.map((c) => `<option value="${c.category_id}" ${String(catF) === String(c.category_id) ? 'selected' : ''}>${esc(c.icon)} ${esc(c.category_name)}</option>`).join('')}
        </select>
        <select id="exp-payer-filter" class="select">
          <option value="all">ทุกคนที่จ่าย</option>
          ${balances.map((b) => `<option value="${b.user_id}" ${String(payF) === String(b.user_id) ? 'selected' : ''}>จ่ายโดย ${esc(b.display_name)}</option>`).join('')}
        </select>
      </div>`;

    if (!rows.length) {
      return `${filterHtml}
        <div class="card"><div class="empty-state">
          <div class="empty-icon">🧾</div>
          <div class="empty-title">ไม่พบบิลค่าใช้จ่าย</div>
          <div class="empty-desc">ลองล้างตัวกรอง หรือกด "+ เพิ่มบิล" เพื่อบันทึกรายการใหม่</div>
          <button class="btn btn-primary" type="button" id="btn-empty-add-exp">+ เพิ่มบิลแรก</button>
        </div></div>`;
    }

    const listHtml = rows
      .map((e) => {
        const cat = catById(e.category_id);
        const payer = userById(e.paid_by);
        const splits = state.expense_splits.filter((s) => s.expense_id === e.expense_id);
        const expanded = ui.expandedExpenseIds.has(e.expense_id);
        const spInfo = SPLIT_LABELS[e.split_type] || SPLIT_LABELS.equal;

        // Viewer impact
        const mySplit = splits.find((s) => s.user_id === activeUserId);
        const myPaidSat = e.paid_by === activeUserId ? L.toSatang(e.amount) : 0;
        const myShareSat = mySplit ? L.toSatang(mySplit.share_amount) : 0;
        const impactSat = myPaidSat - myShareSat;
        let impactHtml = `<span class="expense-my-impact zero">ไม่ได้ร่วมหาร</span>`;
        if (myPaidSat > 0 || myShareSat > 0) {
          if (impactSat > 0) impactHtml = `<span class="expense-my-impact pos">ได้คืน ${L.formatBaht(L.fromSatang(impactSat))}</span>`;
          else if (impactSat < 0) impactHtml = `<span class="expense-my-impact neg">คุณออก ${L.formatBaht(L.fromSatang(Math.abs(impactSat)))}</span>`;
          else impactHtml = `<span class="expense-my-impact zero">พอดีตัว</span>`;
        }

        const splitPills = expanded
          ? `<div class="expense-splits-panel">
              ${splits
                .map((sp) => {
                  const u = userById(sp.user_id);
                  const isPayer = sp.user_id === e.paid_by;
                  const pctTxt = sp.share_percent !== null && sp.share_percent !== undefined ? ` (${Number(sp.share_percent)}%)` : '';
                  return `<span class="split-pill ${isPayer ? 'payer' : ''}">
                    <span class="avatar avatar-sm" style="width:20px;height:20px;font-size:10px;background:${esc(u.avatar_color)}">${esc(initial(u.display_name))}</span>
                    ${esc(u.display_name)}${isPayer ? ' (จ่าย)' : ''}: <strong>${L.formatBaht(sp.share_amount)}</strong>${pctTxt}
                  </span>`;
                })
                .join('')}
              ${e.note ? `<span class="split-pill" style="color:var(--text-muted);">📝 ${esc(e.note)}</span>` : ''}
            </div>`
          : '';

        return `<div class="expense-row">
          <div class="expense-main" data-toggle-exp="${e.expense_id}">
            <div class="expense-cat-icon">${esc(cat.icon)}</div>
            <div>
              <div class="expense-title-line">
                <span class="expense-title">${esc(e.title)}</span>
                <span class="badge ${spInfo.cls}">${spInfo.text}</span>
              </div>
              <div class="expense-meta">
                <span>${formatDateThai(e.expense_date)}</span>
                <span>·</span>
                <span>จ่ายโดย <strong>${esc(payer.display_name)}</strong></span>
                <span>·</span>
                <span>หาร ${splits.length} คน ${expanded ? '▲' : '▼'}</span>
              </div>
            </div>
            <div class="expense-amount-col">
              <div class="expense-total">${L.formatBaht(e.amount)}</div>
              ${impactHtml}
            </div>
            <div class="expense-actions">
              <button class="icon-btn" type="button" data-edit-exp="${e.expense_id}" title="แก้ไขบิล">✏️</button>
              <button class="icon-btn danger" type="button" data-del-exp="${e.expense_id}" title="ลบบิล">🗑️</button>
            </div>
          </div>
          ${splitPills}
        </div>`;
      })
      .join('');

    return `${filterHtml}<div class="card"><div class="expense-list">${listHtml}</div></div>`;
  }

  function bindExpensesEvents(group) {
    const searchEl = document.getElementById('exp-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        ui.expenseSearch = searchEl.value;
        const pos = searchEl.selectionStart;
        render();
        const next = document.getElementById('exp-search');
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }
    document.getElementById('exp-cat-filter')?.addEventListener('change', (e) => {
      ui.expenseCategoryFilter = e.target.value;
      render();
    });
    document.getElementById('exp-payer-filter')?.addEventListener('change', (e) => {
      ui.expensePayerFilter = e.target.value;
      render();
    });
    document.getElementById('btn-empty-add-exp')?.addEventListener('click', () => openExpenseModal(group, null));

    document.querySelectorAll('[data-toggle-exp]').forEach((row) => {
      row.addEventListener('click', (ev) => {
        if (ev.target.closest('button')) return;
        const id = Number(row.dataset.toggleExp);
        if (ui.expandedExpenseIds.has(id)) ui.expandedExpenseIds.delete(id);
        else ui.expandedExpenseIds.add(id);
        render();
      });
    });

    document.querySelectorAll('[data-edit-exp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exp = state.expenses.find((x) => x.expense_id === Number(btn.dataset.editExp));
        if (exp) openExpenseModal(group, exp);
      });
    });

    document.querySelectorAll('[data-del-exp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const exp = state.expenses.find((x) => x.expense_id === Number(btn.dataset.delExp));
        if (!exp) return;
        confirmModal({
          title: 'ลบบิลค่าใช้จ่าย',
          message: `ต้องการลบบิล "${exp.title}" (${L.formatBaht(exp.amount)}) และรายการส่วนแบ่ง (expense_splits) ที่เกี่ยวข้องทั้งหมดหรือไม่?`,
          onConfirm: () => {
            state.expenses = state.expenses.filter((x) => x.expense_id !== exp.expense_id);
            state.expense_splits = state.expense_splits.filter((s) => s.expense_id !== exp.expense_id);
            ui.expandedExpenseIds.delete(exp.expense_id);
            persist();
            toast('ลบบิลเรียบร้อยแล้ว', 'success');
            render();
          }
        });
      });
    });
  }

  // ---------------- Settlements Tab ----------------
  function renderSettlementsTab(group) {
    const rows = state.settlements
      .filter((s) => s.group_id === group.group_id)
      .sort((a, b) => (b.settled_date || '').localeCompare(a.settled_date || '') || b.settlement_id - a.settlement_id);

    if (!rows.length) {
      return `<div class="card"><div class="empty-state">
        <div class="empty-icon">⇄</div>
        <div class="empty-title">ยังไม่มีประวัติโอนเคลียร์ยอด</div>
        <div class="empty-desc">เมื่อเพื่อนโอนเงินคืนกัน สามารถกดบันทึกไว้เพื่อตัดยอดค้างอัตโนมัติ</div>
        <button class="btn btn-primary" type="button" id="btn-empty-settle">+ บันทึกการโอนเงิน</button>
      </div></div>`;
    }

    return `<div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">ประวัติการโอนเคลียร์ยอด (settlements)</h2>
          <div class="card-subtitle">ทุกรายการจะถูกนำไปปรับยอดสุทธิของทั้งผู้โอนและผู้รับทันที</div>
        </div>
        <button class="btn btn-primary btn-sm" type="button" id="btn-empty-settle">+ บันทึกโอนเงิน</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>วันที่โอน</th>
              <th>ผู้โอน → ผู้รับ</th>
              <th>ช่องทาง</th>
              <th>หมายเหตุ</th>
              <th class="num-col">จำนวนเงิน</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((s) => {
                const from = userById(s.from_user_id);
                const to = userById(s.to_user_id);
                return `<tr>
                  <td>${formatDateThai(s.settled_date)}</td>
                  <td>
                    <span class="person-chip">
                      <span class="avatar avatar-sm" style="background:${esc(from.avatar_color)}">${esc(initial(from.display_name))}</span>
                      ${esc(from.display_name)}
                      <span style="color:var(--text-muted)">→</span>
                      <span class="avatar avatar-sm" style="background:${esc(to.avatar_color)}">${esc(initial(to.display_name))}</span>
                      ${esc(to.display_name)}
                    </span>
                  </td>
                  <td><span class="badge badge-neutral">${esc(METHOD_LABELS[s.method] || s.method)}</span></td>
                  <td style="color:var(--text-muted)">${esc(s.note || '-')}</td>
                  <td class="num-col" style="font-weight:700;color:var(--positive);">${L.formatBaht(s.amount)}</td>
                  <td class="num-col">
                    <button class="icon-btn danger" type="button" data-del-settle="${s.settlement_id}" title="ยกเลิกรายการโอน">🗑️</button>
                  </td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }

  function bindSettlementsEvents(group) {
    document.getElementById('btn-empty-settle')?.addEventListener('click', () => openSettlementModal(group, null));
    document.querySelectorAll('[data-del-settle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = state.settlements.find((s) => s.settlement_id === Number(btn.dataset.delSettle));
        if (!st) return;
        const from = userById(st.from_user_id).display_name;
        const to = userById(st.to_user_id).display_name;
        confirmModal({
          title: 'ลบประวัติการโอนเงิน',
          message: `ต้องการลบรายการ ${from} โอนให้ ${to} จำนวน ${L.formatBaht(st.amount)} หรือไม่? ยอดสุทธิจะถูกคำนวณกลับทันที`,
          onConfirm: () => {
            state.settlements = state.settlements.filter((s) => s.settlement_id !== st.settlement_id);
            persist();
            toast('ลบรายการโอนแล้ว', 'success');
            render();
          }
        });
      });
    });
  }

  // ---------------- Members Tab ----------------
  function renderMembersTab(group, balances) {
    const memberIds = new Set(balances.map((b) => b.user_id));
    const availableUsers = state.users.filter((u) => !memberIds.has(u.user_id));

    return `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">เพิ่มสมาชิกเข้ากลุ่ม</h2>
            <div class="card-subtitle">เลือกจากรายชื่อเพื่อนที่มีอยู่ หรือสร้างเพื่อนใหม่เข้าสู่ระบบพร้อมเข้ากลุ่มทันที</div>
          </div>
        </div>
        <div class="card-body" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
          ${
            availableUsers.length
              ? `<select id="add-existing-member-select" class="select" style="max-width:260px;">
                  ${availableUsers.map((u) => `<option value="${u.user_id}">${esc(u.display_name)}</option>`).join('')}
                </select>
                <button class="btn btn-soft" type="button" id="btn-add-existing-member">+ เพิ่มเข้ากลุ่ม</button>`
              : `<span style="color:var(--text-muted);font-size:13px;">เพื่อนทุกคนอยู่ในกลุ่มนี้ครบแล้ว</span>`
          }
          <button class="btn btn-primary" type="button" id="btn-create-friend-in-group">+ สร้างเพื่อนใหม่ &amp; เข้ากลุ่ม</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">สมาชิกทั้งหมด (${balances.length} คน)</h2>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ชื่อสมาชิก</th>
                <th>บทบาท</th>
                <th>พร้อมเพย์</th>
                <th class="num-col">สำรองจ่าย</th>
                <th class="num-col">ส่วนแบ่ง</th>
                <th class="num-col">ยอดสุทธิ</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${balances
                .map((b) => {
                  const cls = b.net_satang > 0 ? 'pos' : b.net_satang < 0 ? 'neg' : '';
                  const guard = L.canRemoveMemberFromGroup(state, group.group_id, b.user_id);
                  return `<tr>
                    <td>
                      <span class="person-chip">
                        <span class="avatar avatar-sm" style="background:${esc(b.avatar_color)}">${esc(initial(b.display_name))}</span>
                        ${esc(b.display_name)}
                      </span>
                    </td>
                    <td><span class="badge ${b.role === 'owner' ? 'badge-equal' : 'badge-neutral'}">${b.role === 'owner' ? 'เจ้าของกลุ่ม' : 'สมาชิก'}</span></td>
                    <td class="mono" style="color:var(--text-muted)">${esc(b.promptpay_id || '-')}</td>
                    <td class="num-col">${L.formatBaht(b.total_paid)}</td>
                    <td class="num-col">${L.formatBaht(b.total_share)}</td>
                    <td class="num-col" style="font-weight:700;color:${cls === 'pos' ? 'var(--positive)' : cls === 'neg' ? 'var(--negative)' : 'var(--text-muted)'}">${L.formatBaht(b.net_balance, { showSign: b.net_satang !== 0 })}</td>
                    <td class="num-col">
                      <button class="icon-btn danger" type="button" data-remove-member="${b.user_id}" title="${guard.ok ? 'นำออกจากกลุ่ม' : esc(guard.reason)}">✕</button>
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindMembersEvents(group) {
    document.getElementById('btn-add-existing-member')?.addEventListener('click', () => {
      const sel = document.getElementById('add-existing-member-select');
      if (!sel) return;
      const uid = Number(sel.value);
      state.group_members.push({ group_id: group.group_id, user_id: uid, role: 'member', joined_at: DB.nowIso() });
      persist();
      toast(`เพิ่ม ${userById(uid).display_name} เข้ากลุ่มแล้ว`, 'success');
      render();
    });

    document.getElementById('btn-create-friend-in-group')?.addEventListener('click', () => {
      openFriendModal(null, group.group_id);
    });

    document.querySelectorAll('[data-remove-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = Number(btn.dataset.removeMember);
        const guard = L.canRemoveMemberFromGroup(state, group.group_id, uid);
        if (!guard.ok) {
          toast(`นำออกไม่ได้: ${guard.reason}`, 'error');
          return;
        }
        const name = userById(uid).display_name;
        confirmModal({
          title: 'นำสมาชิกออกจากกลุ่ม',
          message: `ต้องการนำ "${name}" ออกจากกลุ่ม "${group.group_name}" หรือไม่?`,
          confirmText: 'นำออก',
          onConfirm: () => {
            state.group_members = state.group_members.filter((m) => !(m.group_id === group.group_id && m.user_id === uid));
            persist();
            toast(`นำ ${name} ออกจากกลุ่มแล้ว`, 'success');
            render();
          }
        });
      });
    });
  }

  // ---------------- Global Friends View ----------------
  function renderFriendsView() {
    return `<div class="friends-grid">
      ${state.users
        .map((u) => {
          const sum = L.getUserGlobalSummary(state, u.user_id);
          const netCls = sum.net_balance > 0 ? 'var(--positive)' : sum.net_balance < 0 ? 'var(--negative)' : 'var(--text-muted)';
          const guard = L.canDeleteUser(state, u.user_id);
          return `<div class="friend-card">
            <div class="friend-card-top">
              <span class="avatar avatar-lg" style="background:${esc(u.avatar_color)}">${esc(initial(u.display_name))}</span>
              <div style="flex:1;min-width:0;">
                <div class="friend-name">${esc(u.display_name)} ${u.user_id === state.meta.active_user_id ? '<span class="badge badge-equal">มุมมองปัจจุบัน</span>' : ''}</div>
                <div class="friend-sub">${esc(u.note || 'สมาชิกในระบบ')}</div>
              </div>
            </div>
            <div style="font-size:12.5px;color:var(--text-secondary);">
              พร้อมเพย์: <span class="mono">${esc(u.promptpay_id || 'ยังไม่ระบุ')}</span>
            </div>
            <div class="friend-stats">
              <div>
                <div style="color:var(--text-muted);font-size:11.5px;">เข้าร่วม</div>
                <strong>${sum.group_count} กลุ่ม</strong>
              </div>
              <div>
                <div style="color:var(--text-muted);font-size:11.5px;">สำรองจ่ายรวม</div>
                <strong>${L.formatBaht(sum.total_paid)}</strong>
              </div>
              <div style="text-align:right;">
                <div style="color:var(--text-muted);font-size:11.5px;">ยอดสุทธิรวม</div>
                <strong style="color:${netCls}">${L.formatBaht(sum.net_balance, { showSign: sum.net_balance !== 0 })}</strong>
              </div>
            </div>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
              <button class="btn btn-sm" type="button" data-edit-friend="${u.user_id}">แก้ไข</button>
              <button class="btn btn-sm btn-danger" type="button" data-del-friend="${u.user_id}" title="${guard.ok ? 'ลบเพื่อน' : esc(guard.reason)}">ลบ</button>
            </div>
          </div>`;
        })
        .join('')}
    </div>`;
  }

  function bindFriendsEvents() {
    document.getElementById('btn-add-friend')?.addEventListener('click', () => openFriendModal(null, null));
    document.querySelectorAll('[data-edit-friend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = state.users.find((x) => x.user_id === Number(btn.dataset.editFriend));
        if (u) openFriendModal(u, null);
      });
    });
    document.querySelectorAll('[data-del-friend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = Number(btn.dataset.delFriend);
        const guard = L.canDeleteUser(state, uid);
        if (!guard.ok) {
          toast(`ลบไม่ได้: ${guard.reason}`, 'error');
          return;
        }
        const u = userById(uid);
        confirmModal({
          title: 'ลบรายชื่อเพื่อน',
          message: `ต้องการลบ "${u.display_name}" ออกจากตาราง users หรือไม่?`,
          onConfirm: () => {
            state.users = state.users.filter((x) => x.user_id !== uid);
            persist();
            toast(`ลบ ${u.display_name} แล้ว`, 'success');
            render();
          }
        });
      });
    });
  }

  // ---------------- DB Inspector View ----------------
  function renderDbInspectorView() {
    const tableNames = Object.keys(DB.TABLE_META);
    const activeMeta = DB.TABLE_META[ui.dbTable] || DB.TABLE_META.expenses;
    const rows = state[ui.dbTable] || [];
    const integrity = L.checkIntegrity(state);

    const banner = integrity.ok
      ? `<div class="integrity-banner ok">✅ SQL Integrity Check ผ่าน: ผลรวม <code>expense_splits.share_amount</code> เท่ากับ <code>expenses.amount</code> ครบทั้ง ${state.expenses.length} บิล</div>`
      : `<div class="integrity-banner err">⚠️ พบความคลาดเคลื่อน ${integrity.issues.length} บิล! กรุณาตรวจสอบตาราง expense_splits</div>`;

    const tabs = tableNames
      .map((t) => {
        const active = t === ui.dbTable;
        return `<button type="button" class="db-table-chip ${active ? 'active' : ''}" data-db-tab="${t}">
          <span>${t}</span>
          <span class="chip-count">${(state[t] || []).length}</span>
        </button>`;
      })
      .join('');

    const thead = activeMeta.columns
      .map((col) => {
        const keyBadge = col.key
          ? col.key.includes('PK')
            ? `<span class="badge badge-pk">${col.key}</span>`
            : `<span class="badge badge-fk">${col.key}</span>`
          : '';
        return `<th>
          <div style="display:flex;align-items:center;gap:5px;">
            <span class="mono">${col.name}</span>${keyBadge}
          </div>
          <div style="font-size:10.5px;font-weight:500;color:var(--text-muted);margin-top:2px;">${col.type}</div>
        </th>`;
      })
      .join('');

    const tbody = !rows.length
      ? `<tr><td colspan="${activeMeta.columns.length}" style="text-align:center;color:var(--text-muted);padding:28px;">ยังไม่มีข้อมูลในตารางนี้</td></tr>`
      : rows
          .map(
            (r) =>
              `<tr>${activeMeta.columns
                .map((col) => {
                  const val = r[col.name];
                  if (val === null || val === undefined || val === '') {
                    return `<td class="mono" style="color:var(--text-muted);">NULL</td>`;
                  }
                  if (col.name === 'amount' || col.name === 'share_amount') {
                    return `<td class="num-col mono">${Number(val).toFixed(2)}</td>`;
                  }
                  if (col.name === 'avatar_color' || col.name === 'color') {
                    return `<td class="mono"><span style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${esc(val)};vertical-align:middle;margin-right:5px;"></span>${esc(val)}</td>`;
                  }
                  return `<td class="mono">${esc(val)}</td>`;
                })
                .join('')}</tr>`
          )
          .join('');

    const sqlSection = ui.showSqlPreview
      ? `<div class="card" style="margin-top:16px;">
          <div class="card-header">
            <h2 class="card-title">ตัวอย่าง SQL Dump (สร้างจากข้อมูลปัจจุบันแบบ Real-time)</h2>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm" type="button" id="btn-copy-sql">คัดลอก SQL</button>
              <button class="btn btn-primary btn-sm" type="button" id="btn-download-sql-2">ดาวน์โหลด .sql</button>
            </div>
          </div>
          <div class="card-body"><pre class="sql-preview">${esc(DB.generateSQLDump(state))}</pre></div>
        </div>`
      : '';

    return `
      ${banner}

      <div class="db-toolbar">
        <div class="db-table-tabs" style="margin-bottom:0;">${tabs}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" type="button" id="btn-toggle-sql">${ui.showSqlPreview ? 'ซ่อน SQL Dump' : 'ดู SQL Dump'}</button>
          <button class="btn btn-sm" type="button" id="btn-import-json">นำเข้า JSON</button>
          <button class="btn btn-sm btn-danger" type="button" id="btn-reset-db">รีเซ็ตข้อมูลตัวอย่าง</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title"><span class="mono">${activeMeta.label}</span> <span class="badge badge-neutral">${rows.length} rows</span></h2>
            <div class="card-subtitle">${esc(activeMeta.desc)} · เก็บจริงใน localStorage (mirror ตาม <code>database/schema.sql</code>)</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>${thead}</tr></thead>
            <tbody>${tbody}</tbody>
          </table>
        </div>
      </div>

      ${sqlSection}
    `;
  }

  function bindDbInspectorEvents() {
    document.querySelectorAll('[data-db-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.dbTable = btn.dataset.dbTab;
        render();
      });
    });

    document.getElementById('btn-toggle-sql')?.addEventListener('click', () => {
      ui.showSqlPreview = !ui.showSqlPreview;
      render();
    });

    const doSqlDownload = () => {
      downloadFile('hangun_dump.sql', DB.generateSQLDump(state), 'text/sql;charset=utf-8');
      toast('ดาวน์โหลด hangun_dump.sql แล้ว', 'success');
    };

    document.getElementById('btn-export-sql')?.addEventListener('click', doSqlDownload);
    document.getElementById('btn-download-sql-2')?.addEventListener('click', doSqlDownload);

    document.getElementById('btn-copy-sql')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(DB.generateSQLDump(state));
        toast('คัดลอก SQL Dump แล้ว', 'success');
      } catch {
        toast('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณากดดาวน์โหลด .sql', 'error');
      }
    });

    document.getElementById('btn-export-json')?.addEventListener('click', () => {
      downloadFile('hangun_backup.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
      toast('ส่งออกข้อมูลสำรอง JSON แล้ว', 'success');
    });

    document.getElementById('btn-import-json')?.addEventListener('click', () => {
      document.getElementById('json-import-input').click();
    });

    document.getElementById('btn-reset-db')?.addEventListener('click', () => {
      confirmModal({
        title: 'รีเซ็ตข้อมูลกลับเป็นตัวอย่างเริ่มต้น',
        message: 'ข้อมูลที่แก้ไขทั้งหมดจะถูกลบ และแทนที่ด้วยชุดข้อมูลตัวอย่างเริ่มต้น (ทริปเชียงใหม่, ค่าห้อง, ปิ้งย่าง) ยืนยันหรือไม่?',
        confirmText: 'รีเซ็ตข้อมูล',
        onConfirm: () => {
          state = DB.reset();
          ui.expandedExpenseIds.clear();
          toast('รีเซ็ตข้อมูลตัวอย่างเรียบร้อยแล้ว', 'success');
          render();
        }
      });
    });
  }

  // ---------------- Modals: Group ----------------
  function openGroupModal(existing) {
    const isEdit = Boolean(existing);
    let selectedIcon = existing ? existing.icon : '⛰️';
    const existingMemberIds = new Set(
      isEdit ? state.group_members.filter((m) => m.group_id === existing.group_id).map((m) => m.user_id) : state.users.slice(0, 3).map((u) => u.user_id)
    );

    const html = `
      <div class="modal-header">
        <h3 class="modal-title">${isEdit ? 'แก้ไขข้อมูลกลุ่ม' : 'สร้างกลุ่มค่าใช้จ่ายใหม่'}</h3>
        <button class="icon-btn" type="button" data-close-modal="true">✕</button>
      </div>
      <form id="group-form">
        <div class="modal-body">
          <div class="field">
            <label>ไอคอนกลุ่ม</label>
            <div class="emoji-picker" id="group-emoji-picker">
              ${GROUP_EMOJIS.map((em) => `<button type="button" class="emoji-opt ${em === selectedIcon ? 'active' : ''}" data-emoji="${em}">${em}</button>`).join('')}
            </div>
          </div>
          <div class="field">
            <label for="group-name-input">ชื่อกลุ่ม *</label>
            <input id="group-name-input" class="input" required maxlength="120" placeholder="เช่น ทริปภูเก็ต, แชร์ Netflix, ค่าห้อง" value="${esc(existing ? existing.group_name : '')}" />
          </div>
          <div class="field">
            <label for="group-desc-input">คำอธิบายสั้นๆ</label>
            <input id="group-desc-input" class="input" maxlength="255" placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)" value="${esc(existing ? existing.description || '' : '')}" />
          </div>
          ${
            !isEdit
              ? `<div class="field">
                  <label>เลือกสมาชิกเริ่มต้น</label>
                  <div class="member-check-list">
                    ${state.users
                      .map(
                        (u) => `<label class="member-check-item">
                          <input type="checkbox" name="gm_user" value="${u.user_id}" ${existingMemberIds.has(u.user_id) ? 'checked' : ''} />
                          <span class="avatar avatar-sm" style="background:${esc(u.avatar_color)}">${esc(initial(u.display_name))}</span>
                          <span>${esc(u.display_name)}</span>
                        </label>`
                      )
                      .join('')}
                  </div>
                </div>`
              : ''
          }
        </div>
        <div class="modal-footer" style="justify-content:${isEdit ? 'space-between' : 'flex-end'};">
          ${isEdit ? `<button type="button" class="btn btn-danger" id="btn-delete-group">ลบกลุ่ม</button>` : ''}
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn" data-close-modal="true">ยกเลิก</button>
            <button type="submit" class="btn btn-primary">${isEdit ? 'บันทึกการแก้ไข' : 'สร้างกลุ่ม'}</button>
          </div>
        </div>
      </form>`;

    openModal(html, (panel) => {
      panel.querySelectorAll('[data-emoji]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedIcon = btn.dataset.emoji;
          panel.querySelectorAll('[data-emoji]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      panel.querySelector('#btn-delete-group')?.addEventListener('click', () => {
        confirmModal({
          title: 'ลบกลุ่มค่าใช้จ่าย',
          message: `การลบกลุ่ม "${existing.group_name}" จะลบบิล ส่วนแบ่ง และประวัติโอนเงินทั้งหมดในกลุ่มนี้แบบ ON DELETE CASCADE ยืนยันหรือไม่?`,
          confirmText: 'ลบกลุ่มทั้งหมด',
          onConfirm: () => {
            const gid = existing.group_id;
            const expIds = new Set(state.expenses.filter((e) => e.group_id === gid).map((e) => e.expense_id));
            state.expense_splits = state.expense_splits.filter((s) => !expIds.has(s.expense_id));
            state.expenses = state.expenses.filter((e) => e.group_id !== gid);
            state.settlements = state.settlements.filter((s) => s.group_id !== gid);
            state.group_members = state.group_members.filter((m) => m.group_id !== gid);
            state.groups = state.groups.filter((g) => g.group_id !== gid);
            persist();
            toast('ลบกลุ่มเรียบร้อยแล้ว', 'success');
            render();
          }
        });
      });

      panel.querySelector('#group-form').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const name = panel.querySelector('#group-name-input').value.trim();
        const desc = panel.querySelector('#group-desc-input').value.trim();
        if (!name) return;

        if (isEdit) {
          existing.group_name = name;
          existing.description = desc;
          existing.icon = selectedIcon;
          persist();
          closeModal();
          toast('แก้ไขกลุ่มแล้ว', 'success');
          render();
        } else {
          const checked = Array.from(panel.querySelectorAll('input[name="gm_user"]:checked')).map((el) => Number(el.value));
          if (!checked.length) {
            toast('กรุณาเลือกสมาชิกอย่างน้อย 1 คน', 'error');
            return;
          }
          const newId = DB.nextId(state, 'groups');
          state.groups.push({
            group_id: newId,
            group_name: name,
            description: desc,
            icon: selectedIcon,
            currency: 'THB',
            created_by: state.meta.active_user_id,
            created_at: DB.nowIso()
          });
          checked.forEach((uid, idx) => {
            state.group_members.push({
              group_id: newId,
              user_id: uid,
              role: idx === 0 || uid === state.meta.active_user_id ? 'owner' : 'member',
              joined_at: DB.nowIso()
            });
          });
          state.meta.active_group_id = newId;
          ui.page = 'group';
          ui.groupTab = 'overview';
          persist();
          closeModal();
          toast(`สร้างกลุ่ม "${name}" แล้ว`, 'success');
          render();
        }
      });
    });
  }

  // ---------------- Modals: Expense (3 Split Modes) ----------------
  function openExpenseModal(group, existing) {
    const isEdit = Boolean(existing);
    const members = L.getGroupMemberBalances(state, group.group_id);
    if (!members.length) {
      toast('กรุณาเพิ่มสมาชิกเข้ากลุ่มก่อนเพิ่มบิล', 'error');
      return;
    }

    let splitType = existing ? existing.split_type : 'equal';
    const oldSplits = existing ? state.expense_splits.filter((s) => s.expense_id === existing.expense_id) : [];
    const oldMap = new Map(oldSplits.map((s) => [s.user_id, s]));

    const checkedSet = new Set(existing ? oldSplits.map((s) => s.user_id) : members.map((m) => m.user_id));
    const exactValues = new Map();
    const pctValues = new Map();
    members.forEach((m) => {
      const sp = oldMap.get(m.user_id);
      exactValues.set(m.user_id, sp ? String(sp.share_amount) : '');
      if (sp && sp.share_percent !== null && sp.share_percent !== undefined) {
        pctValues.set(m.user_id, String(sp.share_percent));
      } else {
        pctValues.set(m.user_id, (100 / members.length).toFixed(2).replace(/\.00$/, ''));
      }
    });

    const defaultPayer = existing
      ? existing.paid_by
      : members.some((m) => m.user_id === state.meta.active_user_id)
      ? state.meta.active_user_id
      : members[0].user_id;

    const html = `
      <div class="modal-header">
        <h3 class="modal-title">${isEdit ? 'แก้ไขบิลค่าใช้จ่าย' : 'เพิ่มบิลค่าใช้จ่ายใหม่'}</h3>
        <button class="icon-btn" type="button" data-close-modal="true">✕</button>
      </div>
      <form id="expense-form">
        <div class="modal-body">
          <div class="field">
            <label for="exp-title">ชื่อรายการ *</label>
            <input id="exp-title" class="input" required maxlength="150" placeholder="เช่น ค่าข้าวเย็น, ค่าน้ำมัน, ค่าที่พัก" value="${esc(existing ? existing.title : '')}" />
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="exp-amount">จำนวนเงินรวม (บาท) *</label>
              <input id="exp-amount" class="input tabular" type="number" step="0.01" min="0.01" required placeholder="0.00" value="${existing ? Number(existing.amount) : ''}" />
            </div>
            <div class="field">
              <label for="exp-date">วันที่ *</label>
              <input id="exp-date" class="input" type="date" required value="${esc(existing ? existing.expense_date : todayStr())}" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="field">
              <label for="exp-payer">ใครเป็นคนสำรองจ่าย *</label>
              <select id="exp-payer" class="select">
                ${members.map((m) => `<option value="${m.user_id}" ${m.user_id === defaultPayer ? 'selected' : ''}>${esc(m.display_name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="exp-category">หมวดหมู่</label>
              <select id="exp-category" class="select">
                ${state.categories.map((c) => `<option value="${c.category_id}" ${(existing ? existing.category_id : 1) === c.category_id ? 'selected' : ''}>${esc(c.icon)} ${esc(c.category_name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="field">
            <label>วิธีหารค่าใช้จ่าย (expense_splits)</label>
            <div class="segmented" id="split-mode-tabs">
              <button type="button" class="seg-btn ${splitType === 'equal' ? 'active' : ''}" data-mode="equal">หารเท่ากัน</button>
              <button type="button" class="seg-btn ${splitType === 'exact' ? 'active' : ''}" data-mode="exact">ระบุจำนวนเงิน</button>
              <button type="button" class="seg-btn ${splitType === 'percent' ? 'active' : ''}" data-mode="percent">เปอร์เซ็นต์ %</button>
            </div>
          </div>
          <div id="split-editor" class="split-rows"></div>
          <div class="field">
            <label for="exp-note">หมายเหตุ</label>
            <input id="exp-note" class="input" maxlength="300" placeholder="รายละเอียดเพิ่มเติม (ไม่บังคับ)" value="${esc(existing ? existing.note || '' : '')}" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" data-close-modal="true">ยกเลิก</button>
          <button type="submit" class="btn btn-primary" id="btn-save-expense">${isEdit ? 'บันทึกการแก้ไข' : 'บันทึกบิล'}</button>
        </div>
      </form>`;

    openModal(html, (panel) => {
      const amountInput = panel.querySelector('#exp-amount');
      const splitEditor = panel.querySelector('#split-editor');

      function updateSplitStatusOnly() {
        const total = Number(amountInput.value) || 0;
        const totalSat = L.toSatang(total);
        const statusEl = splitEditor.querySelector('#split-status-bar');
        if (!statusEl) return;

        if (splitType === 'equal') {
          const ids = Array.from(checkedSet);
          const splits = L.computeEqualSplits(total, ids);
          const map = new Map(splits.map((s) => [s.user_id, s.share_amount]));
          splitEditor.querySelectorAll('[data-eq-preview]').forEach((el) => {
            const uid = Number(el.dataset.eqPreview);
            el.textContent = map.has(uid) ? L.formatBaht(map.get(uid)) : '฿0';
          });
          if (!ids.length) {
            statusEl.className = 'split-status err';
            statusEl.innerHTML = '<span>เลือกผู้ร่วมหารอย่างน้อย 1 คน</span>';
          } else {
            statusEl.className = 'split-status ok';
            statusEl.innerHTML = `<span>หาร ${ids.length} คน (ปัดเศษสตางค์อัตโนมัติ)</span><span>รวม ${L.formatBaht(total)}</span>`;
          }
        } else if (splitType === 'exact') {
          let sumSat = 0;
          members.forEach((m) => (sumSat += L.toSatang(exactValues.get(m.user_id) || 0)));
          const diffSat = totalSat - sumSat;
          statusEl.className = `split-status ${diffSat === 0 && totalSat > 0 ? 'ok' : 'err'}`;
          statusEl.innerHTML = `<span>รวมที่กรอก: ${L.formatBaht(L.fromSatang(sumSat))}</span><span>${
            diffSat === 0 ? '✓ ตรงกับยอดบิลแล้ว' : diffSat > 0 ? `ขาดอีก ${L.formatBaht(L.fromSatang(diffSat))}` : `เกินมา ${L.formatBaht(L.fromSatang(Math.abs(diffSat)))}`
          }</span>`;
        } else if (splitType === 'percent') {
          const entries = members.map((m) => ({ user_id: m.user_id, percent: Number(pctValues.get(m.user_id) || 0) }));
          const sumPct = entries.reduce((acc, e) => acc + e.percent, 0);
          const previews = L.computePercentSplits(total, entries);
          const pMap = new Map(previews.map((p) => [p.user_id, p.share_amount]));
          splitEditor.querySelectorAll('[data-pct-preview]').forEach((el) => {
            const uid = Number(el.dataset.pctPreview);
            el.textContent = L.formatBaht(pMap.get(uid) || 0);
          });
          const ok = Math.abs(Math.round(sumPct * 100) - 10000) <= 1;
          statusEl.className = `split-status ${ok ? 'ok' : 'err'}`;
          statusEl.innerHTML = `<span>รวมเปอร์เซ็นต์: ${sumPct.toFixed(2).replace(/\.00$/, '')}%</span><span>${ok ? '✓ ครบ 100%' : 'ต้องรวมเท่ากับ 100%'}</span>`;
        }
      }

      function renderSplitEditor() {
        if (splitType === 'equal') {
          splitEditor.innerHTML =
            members
              .map(
                (m) => `<div class="split-member-row">
                  <label class="split-check-label">
                    <input type="checkbox" data-eq-check="${m.user_id}" ${checkedSet.has(m.user_id) ? 'checked' : ''} />
                    <span class="avatar avatar-sm" style="background:${esc(m.avatar_color)}">${esc(initial(m.display_name))}</span>
                    <span>${esc(m.display_name)}</span>
                  </label>
                  <span class="split-preview-amt" data-eq-preview="${m.user_id}">฿0</span>
                </div>`
              )
              .join('') + `<div id="split-status-bar" class="split-status ok"></div>`;

          splitEditor.querySelectorAll('[data-eq-check]').forEach((chk) => {
            chk.addEventListener('change', () => {
              const uid = Number(chk.dataset.eqCheck);
              if (chk.checked) checkedSet.add(uid);
              else checkedSet.delete(uid);
              updateSplitStatusOnly();
            });
          });
        } else if (splitType === 'exact') {
          splitEditor.innerHTML =
            members
              .map(
                (m) => `<div class="split-member-row">
                  <span class="person-chip">
                    <span class="avatar avatar-sm" style="background:${esc(m.avatar_color)}">${esc(initial(m.display_name))}</span>
                    ${esc(m.display_name)}
                  </span>
                  <div class="split-input-wrap">
                    <input type="number" step="0.01" min="0" class="input" data-exact-in="${m.user_id}" placeholder="0.00" value="${esc(exactValues.get(m.user_id))}" />
                    <span style="color:var(--text-muted);font-size:12.5px;">฿</span>
                  </div>
                </div>`
              )
              .join('') + `<div id="split-status-bar" class="split-status"></div>`;

          splitEditor.querySelectorAll('[data-exact-in]').forEach((inp) => {
            inp.addEventListener('input', () => {
              exactValues.set(Number(inp.dataset.exactIn), inp.value);
              updateSplitStatusOnly();
            });
          });
        } else if (splitType === 'percent') {
          splitEditor.innerHTML =
            members
              .map(
                (m) => `<div class="split-member-row">
                  <span class="person-chip" style="flex:1;">
                    <span class="avatar avatar-sm" style="background:${esc(m.avatar_color)}">${esc(initial(m.display_name))}</span>
                    ${esc(m.display_name)}
                  </span>
                  <div class="split-input-wrap" style="width:110px;">
                    <input type="number" step="0.01" min="0" max="100" class="input" data-pct-in="${m.user_id}" placeholder="0" value="${esc(pctValues.get(m.user_id))}" />
                    <span style="color:var(--text-muted);font-size:12.5px;">%</span>
                  </div>
                  <span class="split-preview-amt" data-pct-preview="${m.user_id}">฿0</span>
                </div>`
              )
              .join('') + `<div id="split-status-bar" class="split-status"></div>`;

          splitEditor.querySelectorAll('[data-pct-in]').forEach((inp) => {
            inp.addEventListener('input', () => {
              pctValues.set(Number(inp.dataset.pctIn), inp.value);
              updateSplitStatusOnly();
            });
          });
        }
        updateSplitStatusOnly();
      }

      panel.querySelectorAll('#split-mode-tabs .seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          splitType = btn.dataset.mode;
          panel.querySelectorAll('#split-mode-tabs .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
          renderSplitEditor();
        });
      });

      amountInput.addEventListener('input', updateSplitStatusOnly);
      renderSplitEditor();

      panel.querySelector('#expense-form').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const title = panel.querySelector('#exp-title').value.trim();
        const total = L.fromSatang(L.toSatang(amountInput.value));
        const expense_date = panel.querySelector('#exp-date').value;
        const paid_by = Number(panel.querySelector('#exp-payer').value);
        const category_id = Number(panel.querySelector('#exp-category').value);
        const note = panel.querySelector('#exp-note').value.trim();

        if (!title || total <= 0) {
          toast('กรุณากรอกชื่อรายการและยอดเงินให้ถูกต้อง', 'error');
          return;
        }

        let splits = [];
        if (splitType === 'equal') {
          const ids = Array.from(checkedSet);
          if (!ids.length) {
            toast('กรุณาเลือกผู้ร่วมหารอย่างน้อย 1 คน', 'error');
            return;
          }
          splits = L.computeEqualSplits(total, ids);
        } else if (splitType === 'exact') {
          let sumSat = 0;
          members.forEach((m) => {
            const sat = L.toSatang(exactValues.get(m.user_id) || 0);
            if (sat > 0) {
              sumSat += sat;
              splits.push({ user_id: m.user_id, share_amount: L.fromSatang(sat), share_percent: null });
            }
          });
          if (sumSat !== L.toSatang(total)) {
            toast('ผลรวมยอดที่ระบุต้องเท่ากับยอดบิลพอดี', 'error');
            return;
          }
        } else if (splitType === 'percent') {
          const entries = members
            .map((m) => ({ user_id: m.user_id, percent: Number(pctValues.get(m.user_id) || 0) }))
            .filter((e) => e.percent > 0);
          const sumPct = entries.reduce((acc, e) => acc + e.percent, 0);
          if (Math.abs(Math.round(sumPct * 100) - 10000) > 1) {
            toast('ผลรวมเปอร์เซ็นต์ต้องเท่ากับ 100%', 'error');
            return;
          }
          splits = L.computePercentSplits(total, entries);
        }

        if (isEdit) {
          existing.title = title;
          existing.amount = total;
          existing.expense_date = expense_date;
          existing.paid_by = paid_by;
          existing.category_id = category_id;
          existing.split_type = splitType;
          existing.note = note;
          state.expense_splits = state.expense_splits.filter((s) => s.expense_id !== existing.expense_id);
          splits.forEach((sp) => {
            state.expense_splits.push({
              split_id: DB.nextId(state, 'expense_splits'),
              expense_id: existing.expense_id,
              user_id: sp.user_id,
              share_amount: sp.share_amount,
              share_percent: sp.share_percent
            });
          });
          toast('แก้ไขบิลเรียบร้อยแล้ว', 'success');
        } else {
          const eid = DB.nextId(state, 'expenses');
          state.expenses.push({
            expense_id: eid,
            group_id: group.group_id,
            category_id,
            paid_by,
            title,
            amount: total,
            split_type: splitType,
            expense_date,
            note
          });
          splits.forEach((sp) => {
            state.expense_splits.push({
              split_id: DB.nextId(state, 'expense_splits'),
              expense_id: eid,
              user_id: sp.user_id,
              share_amount: sp.share_amount,
              share_percent: sp.share_percent
            });
          });
          ui.expandedExpenseIds.add(eid);
          toast(`เพิ่มบิล "${title}" แล้ว`, 'success');
        }

        persist();
        closeModal();
        render();
      });
    });
  }

  // ---------------- Modals: Settlement ----------------
  function openSettlementModal(group, preset) {
    const members = L.getGroupMemberBalances(state, group.group_id);
    if (members.length < 2) {
      toast('ต้องมีสมาชิกอย่างน้อย 2 คนเพื่อบันทึกการโอนเงิน', 'error');
      return;
    }

    const fromDefault = preset ? preset.from_user_id : members[members.length - 1].user_id;
    const toDefault = preset ? preset.to_user_id : members[0].user_id;
    const amtDefault = preset ? preset.amount : '';

    const html = `
      <div class="modal-header">
        <h3 class="modal-title">บันทึกการโอนเงินเคลียร์ยอด</h3>
        <button class="icon-btn" type="button" data-close-modal="true">✕</button>
      </div>
      <form id="settle-form">
        <div class="modal-body">
          <div class="form-grid-2">
            <div class="field">
              <label for="st-from">ผู้โอนเงิน (ลูกหนี้)</label>
              <select id="st-from" class="select">
                ${members.map((m) => `<option value="${m.user_id}" ${m.user_id === fromDefault ? 'selected' : ''}>${esc(m.display_name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="st-to">ผู้รับเงิน (เจ้าหนี้)</label>
              <select id="st-to" class="select">
                ${members.map((m) => `<option value="${m.user_id}" ${m.user_id === toDefault ? 'selected' : ''}>${esc(m.display_name)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div id="st-promptpay-hint" class="field-hint"></div>
          <div class="form-grid-2">
            <div class="field">
              <label for="st-amount">จำนวนเงิน (บาท) *</label>
              <input id="st-amount" class="input tabular" type="number" step="0.01" min="0.01" required value="${amtDefault}" />
            </div>
            <div class="field">
              <label for="st-date">วันที่โอน *</label>
              <input id="st-date" class="input" type="date" required value="${todayStr()}" />
            </div>
          </div>
          <div class="field">
            <label for="st-method">ช่องทาง</label>
            <select id="st-method" class="select">
              ${Object.entries(METHOD_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="st-note">หมายเหตุ</label>
            <input id="st-note" class="input" maxlength="255" placeholder="เช่น โอนครบแล้ว, รอบแรก" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" data-close-modal="true">ยกเลิก</button>
          <button type="submit" class="btn btn-primary">บันทึกการโอน</button>
        </div>
      </form>`;

    openModal(html, (panel) => {
      const toSel = panel.querySelector('#st-to');
      const hint = panel.querySelector('#st-promptpay-hint');
      function updateHint() {
        const u = userById(toSel.value);
        hint.textContent = u.promptpay_id ? `พร้อมเพย์ของผู้รับ (${u.display_name}): ${u.promptpay_id}` : '';
      }
      toSel.addEventListener('change', updateHint);
      updateHint();

      panel.querySelector('#settle-form').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const from_user_id = Number(panel.querySelector('#st-from').value);
        const to_user_id = Number(panel.querySelector('#st-to').value);
        const amount = L.fromSatang(L.toSatang(panel.querySelector('#st-amount').value));
        const settled_date = panel.querySelector('#st-date').value;
        const method = panel.querySelector('#st-method').value;
        const note = panel.querySelector('#st-note').value.trim();

        if (from_user_id === to_user_id) {
          toast('ผู้โอนและผู้รับต้องไม่เป็นคนเดียวกัน (CHECK Constraint)', 'error');
          return;
        }
        if (amount <= 0) {
          toast('จำนวนเงินต้องมากกว่า 0', 'error');
          return;
        }

        state.settlements.push({
          settlement_id: DB.nextId(state, 'settlements'),
          group_id: group.group_id,
          from_user_id,
          to_user_id,
          amount,
          settled_date,
          method,
          note
        });
        persist();
        closeModal();
        toast(`บันทึกการโอน ${L.formatBaht(amount)} เรียบร้อยแล้ว`, 'success');
        render();
      });
    });
  }

  // ---------------- Modals: Friend / User ----------------
  function openFriendModal(existing, autoJoinGroupId) {
    const isEdit = Boolean(existing);
    let selectedColor = existing ? existing.avatar_color : AVATAR_COLORS[state.users.length % AVATAR_COLORS.length];

    const html = `
      <div class="modal-header">
        <h3 class="modal-title">${isEdit ? 'แก้ไขข้อมูลเพื่อน' : autoJoinGroupId ? 'สร้างเพื่อนใหม่ & เข้ากลุ่ม' : 'เพิ่มเพื่อนใหม่ (users)'}</h3>
        <button class="icon-btn" type="button" data-close-modal="true">✕</button>
      </div>
      <form id="friend-form">
        <div class="modal-body">
          <div class="field">
            <label for="fr-name">ชื่อแสดง *</label>
            <input id="fr-name" class="input" required maxlength="100" placeholder="เช่น นนท์, พลอย, กิต" value="${esc(existing ? existing.display_name : '')}" />
          </div>
          <div class="field">
            <label>สีประจำตัว</label>
            <div class="color-picker">
              ${AVATAR_COLORS.map((c) => `<button type="button" class="color-opt ${c === selectedColor ? 'active' : ''}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}
            </div>
          </div>
          <div class="field">
            <label for="fr-pp">พร้อมเพย์ (เบอร์โทร / เลขบัญชี)</label>
            <input id="fr-pp" class="input mono" maxlength="20" placeholder="08x-xxx-xxxx (ไม่บังคับ)" value="${esc(existing ? existing.promptpay_id || '' : '')}" />
          </div>
          <div class="field">
            <label for="fr-note">หมายเหตุ</label>
            <input id="fr-note" class="input" maxlength="255" placeholder="เช่น เพื่อนสาขา, เพื่อนร่วมห้อง" value="${esc(existing ? existing.note || '' : '')}" />
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" data-close-modal="true">ยกเลิก</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'บันทึก' : 'เพิ่มเพื่อน'}</button>
        </div>
      </form>`;

    openModal(html, (panel) => {
      panel.querySelectorAll('[data-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedColor = btn.dataset.color;
          panel.querySelectorAll('[data-color]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });

      panel.querySelector('#friend-form').addEventListener('submit', (ev) => {
        ev.preventDefault();
        const display_name = panel.querySelector('#fr-name').value.trim();
        const promptpay_id = panel.querySelector('#fr-pp').value.trim();
        const note = panel.querySelector('#fr-note').value.trim();
        if (!display_name) return;

        if (isEdit) {
          existing.display_name = display_name;
          existing.avatar_color = selectedColor;
          existing.promptpay_id = promptpay_id;
          existing.note = note;
          toast(`แก้ไขข้อมูล "${display_name}" แล้ว`, 'success');
        } else {
          const uid = DB.nextId(state, 'users');
          state.users.push({
            user_id: uid,
            display_name,
            avatar_color: selectedColor,
            promptpay_id,
            note,
            created_at: DB.nowIso()
          });
          if (autoJoinGroupId) {
            state.group_members.push({
              group_id: autoJoinGroupId,
              user_id: uid,
              role: 'member',
              joined_at: DB.nowIso()
            });
          }
          toast(`เพิ่ม "${display_name}" แล้ว`, 'success');
        }
        persist();
        closeModal();
        render();
      });
    });
  }

  // ---------------- Global Event Wiring ----------------
  document.getElementById('viewer-select').addEventListener('change', (e) => {
    state.meta.active_user_id = Number(e.target.value);
    persist();
    render();
  });

  document.getElementById('groups-nav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-group]');
    if (!btn) return;
    state.meta.active_group_id = Number(btn.dataset.selectGroup);
    ui.page = 'group';
    ui.groupTab = 'overview';
    ui.expenseSearch = '';
    ui.expenseCategoryFilter = 'all';
    ui.expensePayerFilter = 'all';
    persist();
    toggleSidebar(false);
    render();
  });

  document.getElementById('btn-new-group').addEventListener('click', () => {
    toggleSidebar(false);
    openGroupModal(null);
  });

  document.getElementById('nav-friends').addEventListener('click', () => {
    ui.page = 'friends';
    toggleSidebar(false);
    render();
  });

  document.getElementById('nav-db').addEventListener('click', () => {
    ui.page = 'db';
    toggleSidebar(false);
    render();
  });

  document.getElementById('group-tabs-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    ui.groupTab = btn.dataset.tab;
    render();
  });

  document.getElementById('topbar-actions').addEventListener('click', (e) => {
    const group = groupById(state.meta.active_group_id);
    if (e.target.closest('#btn-add-expense') && group) openExpenseModal(group, null);
    if (e.target.closest('#btn-record-settle') && group) openSettlementModal(group, null);
    if (e.target.closest('#btn-edit-group') && group) openGroupModal(group);
  });

  document.getElementById('btn-open-sidebar').addEventListener('click', () => toggleSidebar(true));
  document.getElementById('btn-close-sidebar').addEventListener('click', () => toggleSidebar(false));
  document.getElementById('sidebar-backdrop').addEventListener('click', () => toggleSidebar(false));

  modalRoot.addEventListener('click', (e) => {
    if (e.target.dataset.closeModal === 'true' || e.target.closest('[data-close-modal="true"]')) {
      closeModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalRoot.classList.contains('hidden')) {
      closeModal();
    }
  });

  document.getElementById('json-import-input').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!DB.isValidState(parsed)) {
          toast('ไฟล์ JSON ไม่ตรงโครงสร้างตารางของระบบ', 'error');
          return;
        }
        state = parsed;
        persist();
        toast('นำเข้าข้อมูล JSON เรียบร้อยแล้ว', 'success');
        render();
      } catch {
        toast('อ่านไฟล์ JSON ไม่สำเร็จ', 'error');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  // Boot
  render();
})();
