/* ==========================================================================
   HavenStay — Hostel Management System
   Vanilla JavaScript · LocalStorage Persistence · Zero External Dependencies
   ========================================================================== */

(function () {
  "use strict";

  // ========================================================================
  // 1. CONSTANTS & APPLICATION STATE
  // ========================================================================

  const STORAGE_KEY = "havenstay_hostel_data_v1";
  const MAX_HISTORY_ROWS = 20;

  const VIEW_META = {
    dashboard: {
      title: "Dashboard",
      subtitle: "Overview of rooms, bed occupancy, and monthly fee collection.",
      action: null,
    },
    rooms: {
      title: "Rooms",
      subtitle: "Manage room inventory, bed capacity, and monthly rent rates.",
      action: { label: "Add Room", id: "open-add-room-btn", type: "room" },
    },
    residents: {
      title: "Residents",
      subtitle: "Register residents, assign available beds, and track check-outs.",
      action: { label: "Add Resident", id: "open-add-resident-btn", type: "resident" },
    },
    payments: {
      title: "Payments",
      subtitle: "Record rent payments, monitor monthly balances, and review history.",
      action: null,
    },
  };

  /** @type {{ rooms: Array, residents: Array, payments: Array }} */
  let state = {
    rooms: [],
    residents: [],
    payments: [],
  };

  // UI view state
  let currentSection = "dashboard";
  let roomSearchQuery = "";
  let residentSearchQuery = "";
  let residentStatusFilter = "active"; // "active" | "checked_out" | "all"
  let feeMonthFilter = getCurrentMonthKey();

  // Active confirmation dialog callback
  let pendingConfirmAction = null;

  // ========================================================================
  // 2. SECURITY, DATE & FORMATTING HELPERS
  // ========================================================================

  /**
   * Escape any user-supplied text before injecting into HTML templates.
   * @param {unknown} value
   * @returns {string}
   */
  function escapeHTML(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Generate a lightweight unique ID for records.
   * @param {string} prefix
   * @returns {string}
   */
  function generateId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  /**
   * Format a numeric value as Bangladeshi Taka (৳).
   * @param {number} amount
   * @returns {string}
   */
  function formatCurrency(amount) {
    const safe = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
    return `৳${safe.toLocaleString("en-US")}`;
  }

  /**
   * Return today's local date as YYYY-MM-DD.
   * @returns {string}
   */
  function getTodayDateString() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  /**
   * Return the current month as YYYY-MM.
   * @returns {string}
   */
  function getCurrentMonthKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }

  /**
   * Shift a YYYY-MM month key by a number of months (e.g. -1 for previous month).
   * @param {string} monthKey
   * @param {number} offset
   * @returns {string}
   */
  function shiftMonthKey(monthKey, offset) {
    const [year, month] = monthKey.split("-").map(Number);
    const dt = new Date(year, month - 1 + offset, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  }

  /**
   * Build a valid YYYY-MM-DD date within a given month, clamped to month length.
   * @param {string} monthKey
   * @param {number} day
   * @returns {string}
   */
  function buildDateInMonth(monthKey, day) {
    const [year, month] = monthKey.split("-").map(Number);
    const maxDay = new Date(year, month, 0).getDate();
    const safeDay = Math.min(Math.max(1, day), maxDay);
    return `${year}-${String(month).padStart(2, "0")}-${String(safeDay).padStart(2, "0")}`;
  }

  /**
   * Format YYYY-MM into a readable label such as "December 2026".
   * @param {string} monthKey
   * @returns {string}
   */
  function formatMonthLabel(monthKey) {
    if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return "—";
    const [year, month] = monthKey.split("-").map(Number);
    const date = new Date(year, month - 1, 1);
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }

  /**
   * Format YYYY-MM-DD into a compact readable date such as "12 Dec 2026".
   * @param {string} dateStr
   * @returns {string}
   */
  function formatDateDisplay(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return "—";
    const [year, month, day] = dateStr.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    return date.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  // ========================================================================
  // 3. SAMPLE DATA & LOCALSTORAGE PERSISTENCE
  // ========================================================================

  /**
   * Generate realistic demo data:
   * - 4 rooms (Single, Double, Triple, Dormitory)
   * - 5 residents (4 active, 1 checked out)
   * - Payments covering both current and previous month
   */
  function createSampleData() {
    const curMonth = getCurrentMonthKey();
    const prevMonth = shiftMonthKey(curMonth, -1);
    const twoMonthsAgo = shiftMonthKey(curMonth, -2);
    const todayDay = new Date().getDate();

    const rooms = [
      { id: "room_101", number: "101", type: "Single", capacity: 1, rent: 6500 },
      { id: "room_102", number: "102", type: "Double", capacity: 2, rent: 4500 },
      { id: "room_201", number: "201", type: "Triple", capacity: 3, rent: 3800 },
      { id: "room_301", number: "301", type: "Dormitory", capacity: 4, rent: 2500 },
    ];

    const residents = [
      {
        id: "res_101",
        code: "RES-101",
        name: "Tanvir Ahmed",
        phone: "01711-234567",
        roomId: "room_101",
        lastRoomNumber: "101",
        joinDate: buildDateInMonth(twoMonthsAgo, 4),
        leaveDate: null,
        status: "active",
      },
      {
        id: "res_102",
        code: "RES-102",
        name: "Nafis Rahman",
        phone: "01812-345678",
        roomId: "room_102",
        lastRoomNumber: "102",
        joinDate: buildDateInMonth(twoMonthsAgo, 10),
        leaveDate: null,
        status: "active",
      },
      {
        id: "res_103",
        code: "RES-103",
        name: "Rakib Hasan",
        phone: "01915-456789",
        roomId: "room_102",
        lastRoomNumber: "102",
        joinDate: buildDateInMonth(prevMonth, 2),
        leaveDate: null,
        status: "active",
      },
      {
        id: "res_104",
        code: "RES-104",
        name: "Mehedi Karim",
        phone: "01614-567890",
        roomId: "room_201",
        lastRoomNumber: "201",
        joinDate: buildDateInMonth(prevMonth, 6),
        leaveDate: null,
        status: "active",
      },
      {
        id: "res_105",
        code: "RES-105",
        name: "Farhan Siddiqui",
        phone: "01719-678901",
        roomId: "room_301",
        lastRoomNumber: "301",
        joinDate: buildDateInMonth(twoMonthsAgo, 1),
        leaveDate: buildDateInMonth(prevMonth, 28),
        status: "left",
      },
    ];

    const baseTime = Date.now() - 86400000 * 35;

    const payments = [
      // Previous month payments
      {
        id: "pay_1",
        residentId: "res_101",
        month: prevMonth,
        amount: 6500,
        datePaid: buildDateInMonth(prevMonth, 5),
        createdAt: baseTime + 1000,
      },
      {
        id: "pay_2",
        residentId: "res_102",
        month: prevMonth,
        amount: 4500,
        datePaid: buildDateInMonth(prevMonth, 6),
        createdAt: baseTime + 2000,
      },
      {
        id: "pay_3",
        residentId: "res_103",
        month: prevMonth,
        amount: 4500,
        datePaid: buildDateInMonth(prevMonth, 7),
        createdAt: baseTime + 3000,
      },
      {
        id: "pay_4",
        residentId: "res_104",
        month: prevMonth,
        amount: 3800,
        datePaid: buildDateInMonth(prevMonth, 9),
        createdAt: baseTime + 4000,
      },
      {
        id: "pay_5",
        residentId: "res_105",
        month: prevMonth,
        amount: 2500,
        datePaid: buildDateInMonth(prevMonth, 4),
        createdAt: baseTime + 5000,
      },
      // Current month payments (Paid + Partial; remaining two residents are Due)
      {
        id: "pay_6",
        residentId: "res_101",
        month: curMonth,
        amount: 6500,
        datePaid: buildDateInMonth(curMonth, Math.min(todayDay, 5)),
        createdAt: baseTime + 100000,
      },
      {
        id: "pay_7",
        residentId: "res_102",
        month: curMonth,
        amount: 2500,
        datePaid: buildDateInMonth(curMonth, Math.min(todayDay, 8)),
        createdAt: baseTime + 200000,
      },
    ];

    return { rooms, residents, payments };
  }

  /**
   * Persist current state to LocalStorage.
   */
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      showToast("Unable to save changes to LocalStorage. Storage may be full or blocked.", "error");
    }
  }

  /**
   * Load persisted state from LocalStorage, seeding demo data only on first run.
   */
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        state = createSampleData();
        saveState();
        return;
      }

      const parsed = JSON.parse(raw);
      if (
        parsed &&
        Array.isArray(parsed.rooms) &&
        Array.isArray(parsed.residents) &&
        Array.isArray(parsed.payments)
      ) {
        state = {
          rooms: parsed.rooms,
          residents: parsed.residents,
          payments: parsed.payments,
        };
      } else {
        throw new Error("Invalid data structure");
      }
    } catch (error) {
      state = createSampleData();
      saveState();
      showToast("Saved data could not be read, so sample data was restored.", "warning");
    }
  }

  // ========================================================================
  // 4. BUSINESS RULES & SELECTORS
  // ========================================================================

  function getRoomById(roomId) {
    return state.rooms.find((room) => room.id === roomId) || null;
  }

  function getResidentById(residentId) {
    return state.residents.find((res) => res.id === residentId) || null;
  }

  function getActiveResidents() {
    return state.residents.filter((res) => res.status === "active");
  }

  function getActiveResidentsInRoom(roomId) {
    return state.residents.filter(
      (res) => res.status === "active" && res.roomId === roomId
    );
  }

  function getRoomOccupiedCount(roomId) {
    return getActiveResidentsInRoom(roomId).length;
  }

  /**
   * Free beds = room capacity minus active residents in that room.
   */
  function getRoomFreeBeds(room) {
    return Math.max(0, Number(room.capacity) - getRoomOccupiedCount(room.id));
  }

  /**
   * Sort rooms naturally (e.g. 101, 102, 201, A-1).
   */
  function getSortedRooms() {
    return [...state.rooms].sort((a, b) =>
      String(a.number).localeCompare(String(b.number), undefined, {
        numeric: true,
        sensitivity: "base",
      })
    );
  }

  /**
   * Monthly rent is always taken from the resident's current room.
   */
  function getMonthlyRentForResident(resident) {
    if (!resident) return 0;
    const room = getRoomById(resident.roomId);
    return room ? Number(room.rent) || 0 : 0;
  }

  /**
   * Sum all payments recorded for a resident in a specific month (YYYY-MM).
   */
  function getPaidAmountForMonth(residentId, monthKey) {
    return state.payments.reduce((total, payment) => {
      if (payment.residentId === residentId && payment.month === monthKey) {
        return total + (Number(payment.amount) || 0);
      }
      return total;
    }, 0);
  }

  /**
   * Balance = monthly rent minus amount paid. Never return a negative number.
   */
  function getResidentBalance(rent, paid) {
    return Math.max(0, (Number(rent) || 0) - (Number(paid) || 0));
  }

  /**
   * Determine fee status badge details for a resident in a month.
   */
  function getFeeStatus(rent, paid) {
    if (paid >= rent) {
      return { key: "paid", label: "Paid", className: "status-paid" };
    }
    if (paid > 0) {
      return { key: "partial", label: "Partial", className: "status-partial" };
    }
    return { key: "due", label: "Due", className: "status-due" };
  }

  /**
   * Calculate aggregate fees due across all active residents for a month.
   */
  function getTotalFeesDueForMonth(monthKey) {
    return getActiveResidents().reduce((sum, resident) => {
      const rent = getMonthlyRentForResident(resident);
      const paid = getPaidAmountForMonth(resident.id, monthKey);
      return sum + getResidentBalance(rent, paid);
    }, 0);
  }

  // ========================================================================
  // 5. TOAST NOTIFICATIONS & MODALS
  // ========================================================================

  const TOAST_ICONS = {
    success: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    error: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`,
    warning: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"></path><path d="M12 17h.01"></path><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path></svg>`,
    info: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`,
  };

  /**
   * Show a small toast notification message.
   * @param {string} message
   * @param {"success" | "error" | "warning" | "info"} [type="success"]
   */
  function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "toast-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = TOAST_ICONS[type] || TOAST_ICONS.info;

    const text = document.createElement("span");
    text.className = "toast-message";
    text.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", "Dismiss notification");
    closeBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      toast.classList.add("is-leaving");
      setTimeout(() => toast.remove(), 180);
    };

    closeBtn.addEventListener("click", dismiss);
    toast.append(icon, text, closeBtn);
    container.appendChild(toast);

    setTimeout(dismiss, 3800);
  }

  /**
   * Open a modal by element ID and optionally focus a field inside.
   */
  function openModal(modalId, focusSelector) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.hidden = false;
    document.body.classList.add("scroll-locked");

    if (focusSelector) {
      requestAnimationFrame(() => {
        const target = modal.querySelector(focusSelector);
        if (target && !target.disabled) {
          target.focus();
        }
      });
    }
  }

  /**
   * Close a modal by element ID.
   */
  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.hidden = true;

    if (modalId === "confirm-modal") {
      pendingConfirmAction = null;
    }

    const anyOpen = document.querySelector(".modal-overlay:not([hidden])");
    const sidebarOpen = document.getElementById("sidebar").classList.contains("is-open");
    if (!anyOpen && !sidebarOpen) {
      document.body.classList.remove("scroll-locked");
    }
  }

  /**
   * Show a reusable confirmation modal dialog before destructive actions.
   */
  function openConfirmDialog({
    title,
    message,
    confirmLabel = "Delete",
    confirmVariant = "danger",
    onConfirm,
  }) {
    document.getElementById("confirm-modal-title").textContent = title;
    document.getElementById("confirm-modal-message").textContent = message;

    const okBtn = document.getElementById("confirm-ok-btn");
    okBtn.textContent = confirmLabel;
    okBtn.className = `btn ${confirmVariant === "primary" ? "btn-primary" : "btn-danger"}`;

    pendingConfirmAction = onConfirm;
    openModal("confirm-modal", "#confirm-cancel-btn");
  }

  function showFormError(bannerId, message) {
    const banner = document.getElementById(bannerId);
    if (!banner) return;
    if (!message) {
      banner.textContent = "";
      banner.hidden = true;
    } else {
      banner.textContent = message;
      banner.hidden = false;
    }
  }

  // ========================================================================
  // 6. SIDEBAR DRAWER & SECTION NAVIGATION
  // ========================================================================

  function openSidebar() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const menuBtn = document.getElementById("menu-toggle-btn");

    backdrop.hidden = false;
    // Trigger reflow for smooth transition
    void backdrop.offsetWidth;
    backdrop.classList.add("is-open");
    sidebar.classList.add("is-open");
    menuBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("scroll-locked");
  }

  function closeSidebar() {
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    const menuBtn = document.getElementById("menu-toggle-btn");

    sidebar.classList.remove("is-open");
    backdrop.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");

    setTimeout(() => {
      if (!backdrop.classList.contains("is-open")) {
        backdrop.hidden = true;
      }
    }, 200);

    const anyModalOpen = document.querySelector(".modal-overlay:not([hidden])");
    if (!anyModalOpen) {
      document.body.classList.remove("scroll-locked");
    }
  }

  function switchSection(sectionKey) {
    if (!VIEW_META[sectionKey]) return;
    currentSection = sectionKey;

    // Update sidebar active link state
    document.querySelectorAll(".nav-item").forEach((btn) => {
      const isActive = btn.dataset.section === sectionKey;
      btn.classList.toggle("is-active", isActive);
      if (isActive) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    // Show target section
    document.querySelectorAll(".view-section").forEach((section) => {
      section.classList.toggle("is-active", section.id === `view-${sectionKey}`);
    });

    // Update page header text and contextual primary action button
    const meta = VIEW_META[sectionKey];
    document.getElementById("page-title").textContent = meta.title;
    document.getElementById("page-subtitle").textContent = meta.subtitle;

    const actionsEl = document.getElementById("page-header-actions");
    if (meta.action) {
      actionsEl.innerHTML = `
        <button type="button" class="btn btn-primary" id="${meta.action.id}" data-action-type="${meta.action.type}">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>${escapeHTML(meta.action.label)}</span>
        </button>
      `;
    } else {
      actionsEl.innerHTML = "";
    }

    closeSidebar();
    renderAll();
  }

  // ========================================================================
  // 7. RENDER FUNCTIONS
  // ========================================================================

  function renderAll() {
    renderDashboard();
    renderRooms();
    renderResidents();
    renderPayments();
  }

  /**
   * Render Dashboard stat cards and room occupancy overview table.
   */
  function renderDashboard() {
    const rooms = getSortedRooms();
    const totalRooms = rooms.length;
    const totalCapacity = rooms.reduce((sum, r) => sum + Number(r.capacity), 0);
    const activeResidents = getActiveResidents().length;
    const occupiedBeds = rooms.reduce((sum, r) => sum + getRoomOccupiedCount(r.id), 0);
    const vacantBeds = Math.max(0, totalCapacity - occupiedBeds);
    const currentMonthKey = getCurrentMonthKey();
    const feesDue = getTotalFeesDueForMonth(currentMonthKey);
    const occupancyRate = totalCapacity > 0 ? Math.round((occupiedBeds / totalCapacity) * 100) : 0;

    const statsEl = document.getElementById("dashboard-stats");
    statsEl.innerHTML = `
      <div class="stat-card">
        <div class="stat-card-top">
          <span class="stat-label">Total Rooms</span>
          <span class="stat-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 10.5L12 3l9 7.5"></path>
              <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"></path>
            </svg>
          </span>
        </div>
        <div class="stat-value">${totalRooms}</div>
        <div class="stat-caption">${totalCapacity} total bed${totalCapacity === 1 ? "" : "s"}</div>
      </div>

      <div class="stat-card is-accent">
        <div class="stat-card-top">
          <span class="stat-label">Occupied Beds</span>
          <span class="stat-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 4v16"></path>
              <path d="M2 8h18a2 2 0 0 1 2 2v10"></path>
              <path d="M2 17h20"></path>
              <path d="M6 8v9"></path>
            </svg>
          </span>
        </div>
        <div class="stat-value">${occupiedBeds}</div>
        <div class="stat-caption">${occupancyRate}% occupancy rate</div>
      </div>

      <div class="stat-card is-success">
        <div class="stat-card-top">
          <span class="stat-label">Vacant Beds</span>
          <span class="stat-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9"></circle>
              <polyline points="9 12 11 14 15 10"></polyline>
            </svg>
          </span>
        </div>
        <div class="stat-value">${vacantBeds}</div>
        <div class="stat-caption">Ready for assignment</div>
      </div>

      <div class="stat-card">
        <div class="stat-card-top">
          <span class="stat-label">Active Residents</span>
          <span class="stat-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
              <circle cx="9" cy="7" r="4"></circle>
            </svg>
          </span>
        </div>
        <div class="stat-value">${activeResidents}</div>
        <div class="stat-caption">${state.residents.length - activeResidents} checked out</div>
      </div>

      <div class="stat-card ${feesDue > 0 ? "is-danger" : "is-success"}">
        <div class="stat-card-top">
          <span class="stat-label">Fees Due</span>
          <span class="stat-icon" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="5" width="20" height="14" rx="2"></rect>
              <line x1="2" y1="10" x2="22" y2="10"></line>
            </svg>
          </span>
        </div>
        <div class="stat-value">${formatCurrency(feesDue)}</div>
        <div class="stat-caption">${escapeHTML(formatMonthLabel(currentMonthKey))}</div>
      </div>
    `;

    document.getElementById("dashboard-occupancy-meta").textContent =
      totalRooms > 0
        ? `${totalRooms} room${totalRooms === 1 ? "" : "s"} · ${occupiedBeds} of ${totalCapacity} beds occupied`
        : "No rooms configured yet";

    const tbody = document.getElementById("dashboard-occupancy-body");
    if (rooms.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8">
            <div class="empty-state">
              <p class="empty-state-title">No rooms added yet</p>
              <p class="empty-state-text">Add your first hostel room to start tracking occupancy and rent.</p>
              <div class="empty-state-action">
                <button type="button" class="btn btn-primary btn-sm" data-action-type="room">Add First Room</button>
              </div>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = rooms
      .map((room) => {
        const occupied = getRoomOccupiedCount(room.id);
        const vacant = getRoomFreeBeds(room);
        const isFull = vacant === 0;
        const pct = room.capacity > 0 ? Math.round((occupied / room.capacity) * 100) : 0;
        const fillClass = isFull ? "is-full" : occupied === 0 ? "is-empty" : "";
        const statusClass = isFull ? "status-full" : "status-available";
        const statusLabel = isFull ? "Full" : "Available";

        return `
          <tr class="${isFull ? "row-full" : ""}">
            <td><span class="cell-primary mono-text">Room ${escapeHTML(room.number)}</span></td>
            <td>${escapeHTML(room.type)}</td>
            <td class="num">${room.capacity}</td>
            <td class="num">${occupied}</td>
            <td class="num">${vacant}</td>
            <td>
              <div class="occupancy-cell">
                <div class="progress-track" aria-hidden="true">
                  <div class="progress-fill ${fillClass}" style="width: ${pct}%"></div>
                </div>
                <span class="occupancy-pct">${pct}%</span>
              </div>
            </td>
            <td class="num mono-text">${formatCurrency(room.rent)}</td>
            <td><span class="status-tag ${statusClass}">${statusLabel}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  /**
   * Render Rooms management table with search filtering.
   */
  function renderRooms() {
    const allRooms = getSortedRooms();
    const query = roomSearchQuery.trim().toLowerCase();

    const filtered = allRooms.filter((room) => {
      if (!query) return true;
      return (
        String(room.number).toLowerCase().includes(query) ||
        String(room.type).toLowerCase().includes(query) ||
        String(room.rent).includes(query)
      );
    });

    const countLabel = document.getElementById("rooms-count-label");
    countLabel.textContent = query
      ? `${filtered.length} of ${allRooms.length} rooms`
      : `${allRooms.length} room${allRooms.length === 1 ? "" : "s"}`;

    const tbody = document.getElementById("rooms-table-body");
    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <p class="empty-state-title">${
                query ? "No matching rooms found" : "No rooms in your hostel yet"
              }</p>
              <p class="empty-state-text">${
                query
                  ? "Try searching with a different room number, type, or rent amount."
                  : "Click Add Room to create your first room entry."
              }</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered
      .map((room) => {
        const occupied = getRoomOccupiedCount(room.id);
        const vacant = getRoomFreeBeds(room);
        const isFull = vacant === 0;
        const statusTag = isFull
          ? `<span class="status-tag status-full">Full</span>`
          : `<span class="status-tag status-available">${vacant} Free</span>`;

        return `
          <tr class="${isFull ? "row-full" : ""}">
            <td><span class="cell-primary mono-text">Room ${escapeHTML(room.number)}</span></td>
            <td>${escapeHTML(room.type)}</td>
            <td class="num mono-text">${occupied} / ${room.capacity}</td>
            <td class="num">${vacant}</td>
            <td class="num mono-text">${formatCurrency(room.rent)}</td>
            <td>${statusTag}</td>
            <td class="actions-col">
              <div class="row-actions">
                <button
                  type="button"
                  class="btn btn-ghost-neutral btn-xs"
                  data-edit-room="${escapeHTML(room.id)}"
                >
                  Edit
                </button>
                <button
                  type="button"
                  class="btn btn-ghost-danger btn-xs"
                  data-delete-room="${escapeHTML(room.id)}"
                >
                  Delete
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  /**
   * Render Residents table with search and status filter (Active / Checked Out / All).
   */
  function renderResidents() {
    const query = residentSearchQuery.trim().toLowerCase();

    const filtered = state.residents
      .filter((resident) => {
        if (residentStatusFilter === "active") return resident.status === "active";
        if (residentStatusFilter === "checked_out") return resident.status === "left";
        return true;
      })
      .filter((resident) => {
        if (!query) return true;
        const room = getRoomById(resident.roomId);
        const roomLabel = room ? `room ${room.number}` : resident.lastRoomNumber || "";
        return (
          resident.name.toLowerCase().includes(query) ||
          resident.code.toLowerCase().includes(query) ||
          resident.phone.toLowerCase().includes(query) ||
          roomLabel.toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        // Show active residents before checked-out residents, then by join date descending
        if (a.status !== b.status) return a.status === "active" ? -1 : 1;
        return String(b.joinDate).localeCompare(String(a.joinDate));
      });

    const tbody = document.getElementById("residents-table-body");
    if (filtered.length === 0) {
      const emptyMsg =
        query
          ? "No residents match your search query."
          : residentStatusFilter === "active"
          ? "There are currently no active residents."
          : residentStatusFilter === "checked_out"
          ? "No residents have checked out yet."
          : "No residents registered yet.";

      tbody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <p class="empty-state-title">No residents found</p>
              <p class="empty-state-text">${emptyMsg}</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered
      .map((resident) => {
        const room = getRoomById(resident.roomId);
        const isActive = resident.status === "active";
        const roomDisplay = room
          ? `Room ${escapeHTML(room.number)}`
          : resident.lastRoomNumber
          ? `Room ${escapeHTML(resident.lastRoomNumber)} (removed)`
          : "—";

        const statusTag = isActive
          ? `<span class="status-tag status-active">Active</span>`
          : `<span class="status-tag status-left">Left</span>`;

        return `
          <tr class="${isActive ? "" : "row-left"}">
            <td>
              <span class="cell-primary">${escapeHTML(resident.name)}</span>
              <span class="cell-secondary mono-text">${escapeHTML(resident.code)}</span>
            </td>
            <td class="mono-text">${escapeHTML(resident.phone)}</td>
            <td class="mono-text">${roomDisplay}</td>
            <td class="mono-text">${formatDateDisplay(resident.joinDate)}</td>
            <td class="mono-text">${isActive ? "—" : formatDateDisplay(resident.leaveDate)}</td>
            <td>${statusTag}</td>
            <td class="actions-col">
              <div class="row-actions">
                <button
                  type="button"
                  class="btn btn-ghost-neutral btn-xs"
                  data-edit-resident="${escapeHTML(resident.id)}"
                >
                  Edit
                </button>
                ${
                  isActive
                    ? `<button
                        type="button"
                        class="btn btn-ghost-warning btn-xs"
                        data-checkout-resident="${escapeHTML(resident.id)}"
                      >
                        Check Out
                      </button>`
                    : ""
                }
                <button
                  type="button"
                  class="btn btn-ghost-danger btn-xs"
                  data-delete-resident="${escapeHTML(resident.id)}"
                >
                  Delete
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  /**
   * Render Payments section: active resident dropdown, live hint,
   * monthly fee status table, and latest 20 payment history rows.
   */
  function renderPayments() {
    renderPaymentResidentDropdown();
    updatePaymentHint();
    renderFeeStatusTable();
    renderPaymentHistoryTable();
  }

  /**
   * Populate Record Payment dropdown with ACTIVE residents only,
   * preserving current selection when possible.
   */
  function renderPaymentResidentDropdown() {
    const select = document.getElementById("payment-resident");
    const previousValue = select.value;
    const activeResidents = [...getActiveResidents()].sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    if (activeResidents.length === 0) {
      select.innerHTML = `<option value="">No active residents available</option>`;
      select.value = "";
      return;
    }

    select.innerHTML = [
      `<option value="">Select active resident</option>`,
      ...activeResidents.map((resident) => {
        const room = getRoomById(resident.roomId);
        const roomLabel = room ? `Room ${room.number}` : "No room";
        return `<option value="${escapeHTML(resident.id)}">${escapeHTML(
          resident.name
        )} (${escapeHTML(resident.code)} · ${escapeHTML(roomLabel)})</option>`;
      }),
    ].join("");

    // Keep previous selection only if the resident is still active
    const stillActive = activeResidents.some((r) => r.id === previousValue);
    select.value = stillActive ? previousValue : "";
  }

  /**
   * Update the live payment hint line showing Monthly Rent, Already Paid, and Balance.
   */
  function updatePaymentHint() {
    const hintEl = document.getElementById("payment-hint");
    const residentId = document.getElementById("payment-resident").value;
    const monthKey = document.getElementById("payment-month").value;

    if (!residentId || !monthKey) {
      hintEl.textContent =
        "Select a resident and month to see monthly rent, paid amount, and remaining balance.";
      return;
    }

    const resident = getResidentById(residentId);
    if (!resident || resident.status !== "active") {
      hintEl.textContent = "Please choose an active resident to record a payment.";
      return;
    }

    const rent = getMonthlyRentForResident(resident);
    const paid = getPaidAmountForMonth(resident.id, monthKey);
    const balance = getResidentBalance(rent, paid);

    hintEl.innerHTML = `
      Monthly rent: <span class="hint-strong">${formatCurrency(rent)}</span>
      <span class="hint-sep" aria-hidden="true">·</span>
      Already paid (${escapeHTML(formatMonthLabel(monthKey))}): <span class="hint-paid">${formatCurrency(paid)}</span>
      <span class="hint-sep" aria-hidden="true">·</span>
      Remaining balance: <span class="${balance > 0 ? "hint-due" : "hint-paid"}">${formatCurrency(balance)}</span>${
        balance === 0 ? " (Paid in full)" : ""
      }
    `;
  }

  /**
   * Render Monthly Fee Status table for all active residents in the chosen month.
   */
  function renderFeeStatusTable() {
    const monthInput = document.getElementById("fee-month-filter");
    if (!monthInput.value) {
      monthInput.value = feeMonthFilter;
    } else {
      feeMonthFilter = monthInput.value;
    }

    const activeResidents = [...getActiveResidents()].sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    const tbody = document.getElementById("fee-status-body");
    const summaryEl = document.getElementById("fee-status-summary");

    if (activeResidents.length === 0) {
      summaryEl.textContent = `No active residents for ${formatMonthLabel(feeMonthFilter)}`;
      tbody.innerHTML = `
        <tr>
          <td colspan="7">
            <div class="empty-state">
              <p class="empty-state-title">No active residents</p>
              <p class="empty-state-text">Add or reactivate residents to track monthly fee statuses.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    let totalRent = 0;
    let totalPaid = 0;
    let totalBalance = 0;

    const rowsHtml = activeResidents
      .map((resident) => {
        const room = getRoomById(resident.roomId);
        const rent = getMonthlyRentForResident(resident);
        const paid = getPaidAmountForMonth(resident.id, feeMonthFilter);
        const balance = getResidentBalance(rent, paid);
        const status = getFeeStatus(rent, paid);

        totalRent += rent;
        totalPaid += paid;
        totalBalance += balance;

        return `
          <tr>
            <td>
              <span class="cell-primary">${escapeHTML(resident.name)}</span>
              <span class="cell-secondary mono-text">${escapeHTML(resident.code)}</span>
            </td>
            <td class="mono-text">${room ? `Room ${escapeHTML(room.number)}` : "—"}</td>
            <td class="num mono-text">${formatCurrency(rent)}</td>
            <td class="num mono-text">${formatCurrency(paid)}</td>
            <td class="num mono-text">${formatCurrency(balance)}</td>
            <td><span class="status-tag ${status.className}">${status.label}</span></td>
            <td class="actions-col">
              ${
                balance > 0
                  ? `<button
                      type="button"
                      class="btn btn-ghost-accent btn-xs"
                      data-prefill-payment="${escapeHTML(resident.id)}"
                      data-prefill-month="${escapeHTML(feeMonthFilter)}"
                      data-prefill-amount="${balance}"
                    >
                      Pay Due
                    </button>`
                  : `<span class="cell-secondary" style="margin:0;">Settled</span>`
              }
            </td>
          </tr>
        `;
      })
      .join("");

    summaryEl.textContent = `${formatMonthLabel(feeMonthFilter)} · Expected ${formatCurrency(
      totalRent
    )} · Collected ${formatCurrency(totalPaid)} · Due ${formatCurrency(totalBalance)}`;

    const summaryRowHtml = `
      <tr class="table-summary-row">
        <td colspan="2">Total (${activeResidents.length} active resident${
      activeResidents.length === 1 ? "" : "s"
    })</td>
        <td class="num mono-text">${formatCurrency(totalRent)}</td>
        <td class="num mono-text">${formatCurrency(totalPaid)}</td>
        <td class="num mono-text">${formatCurrency(totalBalance)}</td>
        <td colspan="2"></td>
      </tr>
    `;

    tbody.innerHTML = rowsHtml + summaryRowHtml;
  }

  /**
   * Render Payment History table showing the latest 20 payments.
   */
  function renderPaymentHistoryTable() {
    const sorted = [...state.payments].sort((a, b) => {
      const dateCmp = String(b.datePaid).localeCompare(String(a.datePaid));
      if (dateCmp !== 0) return dateCmp;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });

    const latest = sorted.slice(0, MAX_HISTORY_ROWS);
    const metaEl = document.getElementById("payment-history-meta");

    if (sorted.length === 0) {
      metaEl.textContent = "No payments recorded yet";
    } else if (sorted.length > MAX_HISTORY_ROWS) {
      metaEl.textContent = `Showing latest ${MAX_HISTORY_ROWS} of ${sorted.length} payments`;
    } else {
      metaEl.textContent = `Showing ${sorted.length} recorded payment${
        sorted.length === 1 ? "" : "s"
      }`;
    }

    const tbody = document.getElementById("payment-history-body");
    if (latest.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">
            <div class="empty-state">
              <p class="empty-state-title">No payment history yet</p>
              <p class="empty-state-text">Recorded rent payments will appear here automatically.</p>
            </div>
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = latest
      .map((payment) => {
        const resident = getResidentById(payment.residentId);
        const residentName = resident ? resident.name : "Unknown Resident";
        const residentSub = resident
          ? `${resident.code}${resident.status === "left" ? " · Left" : ""}`
          : "Removed";

        return `
          <tr>
            <td class="mono-text">${formatDateDisplay(payment.datePaid)}</td>
            <td>
              <span class="cell-primary">${escapeHTML(residentName)}</span>
              <span class="cell-secondary mono-text">${escapeHTML(residentSub)}</span>
            </td>
            <td>${escapeHTML(formatMonthLabel(payment.month))}</td>
            <td class="num mono-text">${formatCurrency(payment.amount)}</td>
            <td class="actions-col">
              <button
                type="button"
                class="btn btn-ghost-danger btn-xs"
                data-delete-payment="${escapeHTML(payment.id)}"
              >
                Delete
              </button>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // ========================================================================
  // 8. ROOM CRUD HANDLERS
  // ========================================================================

  function openAddRoomModal() {
    document.getElementById("room-modal-title").textContent = "Add Room";
    document.getElementById("room-submit-btn").textContent = "Add Room";
    document.getElementById("room-edit-id").value = "";
    document.getElementById("room-number").value = "";
    document.getElementById("room-type").value = "Double";
    document.getElementById("room-capacity").value = "2";
    document.getElementById("room-capacity").min = "1";
    document.getElementById("room-capacity-helper").textContent = "";
    document.getElementById("room-rent").value = "";
    showFormError("room-form-error", "");
    openModal("room-modal", "#room-number");
  }

  function openEditRoomModal(roomId) {
    const room = getRoomById(roomId);
    if (!room) return;

    const occupied = getRoomOccupiedCount(room.id);
    document.getElementById("room-modal-title").textContent = `Edit Room ${room.number}`;
    document.getElementById("room-submit-btn").textContent = "Save Changes";
    document.getElementById("room-edit-id").value = room.id;
    document.getElementById("room-number").value = room.number;
    document.getElementById("room-type").value = room.type;
    document.getElementById("room-capacity").value = String(room.capacity);
    document.getElementById("room-capacity").min = String(Math.max(1, occupied));
    document.getElementById("room-capacity-helper").textContent =
      occupied > 0
        ? `Currently ${occupied} active resident${occupied === 1 ? "" : "s"} in this room (minimum ${occupied}).`
        : "No active residents currently assigned.";
    document.getElementById("room-rent").value = String(room.rent);
    showFormError("room-form-error", "");
    openModal("room-modal", "#room-number");
  }

  function handleRoomFormSubmit(event) {
    event.preventDefault();

    const editId = document.getElementById("room-edit-id").value;
    const roomNumber = document.getElementById("room-number").value.trim();
    const roomType = document.getElementById("room-type").value;
    const capacityRaw = document.getElementById("room-capacity").value.trim();
    const rentRaw = document.getElementById("room-rent").value.trim();

    if (!roomNumber) {
      showFormError("room-form-error", "Please enter a room number.");
      return;
    }

    // Check unique room number (case-insensitive)
    const duplicate = state.rooms.some(
      (r) =>
        r.id !== editId &&
        r.number.trim().toLowerCase() === roomNumber.toLowerCase()
    );
    if (duplicate) {
      const msg = `Room "${roomNumber}" already exists. Room numbers must be unique.`;
      showFormError("room-form-error", msg);
      showToast(msg, "error");
      return;
    }

    const capacity = Number(capacityRaw);
    if (!Number.isInteger(capacity) || capacity < 1) {
      showFormError("room-form-error", "Capacity must be a whole number of at least 1 bed.");
      return;
    }

    const rent = Number(rentRaw);
    if (rentRaw === "" || !Number.isFinite(rent) || rent < 0) {
      showFormError("room-form-error", "Monthly rent must be 0 or a positive amount.");
      return;
    }

    if (editId) {
      const room = getRoomById(editId);
      if (!room) return;

      const occupied = getRoomOccupiedCount(room.id);
      if (capacity < occupied) {
        const msg = `Cannot reduce capacity below ${occupied} because ${occupied} active resident${
          occupied === 1 ? " is" : "s are"
        } currently in Room ${room.number}.`;
        showFormError("room-form-error", msg);
        showToast(msg, "error");
        return;
      }

      room.number = roomNumber;
      room.type = roomType;
      room.capacity = capacity;
      room.rent = Math.round(rent);

      // Keep snapshot label synced on residents linked to this room
      state.residents.forEach((res) => {
        if (res.roomId === room.id) {
          res.lastRoomNumber = roomNumber;
        }
      });

      saveState();
      closeModal("room-modal");
      renderAll();
      showToast(`Room ${room.number} updated successfully.`, "success");
    } else {
      const newRoom = {
        id: generateId("room"),
        number: roomNumber,
        type: roomType,
        capacity,
        rent: Math.round(rent),
      };

      state.rooms.push(newRoom);
      saveState();
      closeModal("room-modal");
      renderAll();
      showToast(`Room ${newRoom.number} added successfully.`, "success");
    }
  }

  function handleDeleteRoom(roomId) {
    const room = getRoomById(roomId);
    if (!room) return;

    const occupied = getRoomOccupiedCount(room.id);
    if (occupied > 0) {
      showToast(
        `Room ${room.number} has ${occupied} active resident${
          occupied === 1 ? "" : "s"
        }. Please check them out first before deleting this room.`,
        "error"
      );
      return;
    }

    openConfirmDialog({
      title: `Delete Room ${room.number}?`,
      message: `This will permanently remove Room ${room.number} (${room.type}, ${formatCurrency(
        room.rent
      )}/month). This action cannot be undone.`,
      confirmLabel: "Delete Room",
      onConfirm: () => {
        state.rooms = state.rooms.filter((r) => r.id !== roomId);
        saveState();
        renderAll();
        showToast(`Room ${room.number} deleted.`, "success");
      },
    });
  }

  // ========================================================================
  // 9. RESIDENT CRUD & CHECK-OUT HANDLERS
  // ========================================================================

  /**
   * Populate the Resident modal Room dropdown with rooms that have at least one free bed.
   * When editing an active resident, also include their current room even if full.
   */
  function populateResidentRoomSelect(editingResident) {
    const select = document.getElementById("resident-room");
    const helper = document.getElementById("resident-room-helper");
    const isEditingLeft = editingResident && editingResident.status === "left";

    if (isEditingLeft) {
      const prevRoom = getRoomById(editingResident.roomId);
      const label = prevRoom
        ? `Room ${prevRoom.number} (Checked out)`
        : editingResident.lastRoomNumber
        ? `Room ${editingResident.lastRoomNumber} (Checked out)`
        : "No room (Checked out)";
      select.innerHTML = `<option value="${escapeHTML(editingResident.roomId || "")}">${escapeHTML(
        label
      )}</option>`;
      select.disabled = true;
      helper.textContent = "Checked-out residents no longer occupy a bed.";
      return;
    }

    select.disabled = false;
    const currentRoomId = editingResident ? editingResident.roomId : null;

    const availableRooms = getSortedRooms().filter((room) => {
      const freeBeds = getRoomFreeBeds(room);
      return freeBeds > 0 || room.id === currentRoomId;
    });

    if (availableRooms.length === 0) {
      select.innerHTML = `<option value="">No rooms with free beds available</option>`;
      select.value = "";
      helper.textContent =
        "All rooms are currently full. Add a room or increase capacity first.";
      return;
    }

    select.innerHTML = [
      `<option value="">Select available room</option>`,
      ...availableRooms.map((room) => {
        const freeBeds = getRoomFreeBeds(room);
        const isCurrent = room.id === currentRoomId;
        const suffix = isCurrent
          ? `Current · ${freeBeds} free`
          : `${freeBeds} free bed${freeBeds === 1 ? "" : "s"}`;
        return `<option value="${escapeHTML(room.id)}">Room ${escapeHTML(
          room.number
        )} — ${escapeHTML(room.type)} (${formatCurrency(room.rent)}/mo · ${suffix})</option>`;
      }),
    ].join("");

    select.value = currentRoomId || "";
    helper.textContent = "Only rooms with an available bed are listed.";
  }

  function openAddResidentModal() {
    document.getElementById("resident-modal-title").textContent = "Add Resident";
    document.getElementById("resident-submit-btn").textContent = "Add Resident";
    document.getElementById("resident-edit-id").value = "";
    document.getElementById("resident-name").value = "";
    document.getElementById("resident-code").value = "";
    document.getElementById("resident-phone").value = "";
    document.getElementById("resident-join-date").value = getTodayDateString();
    populateResidentRoomSelect(null);
    showFormError("resident-form-error", "");
    openModal("resident-modal", "#resident-name");
  }

  function openEditResidentModal(residentId) {
    const resident = getResidentById(residentId);
    if (!resident) return;

    document.getElementById("resident-modal-title").textContent = `Edit ${resident.name}`;
    document.getElementById("resident-submit-btn").textContent = "Save Changes";
    document.getElementById("resident-edit-id").value = resident.id;
    document.getElementById("resident-name").value = resident.name;
    document.getElementById("resident-code").value = resident.code;
    document.getElementById("resident-phone").value = resident.phone;
    document.getElementById("resident-join-date").value = resident.joinDate;
    populateResidentRoomSelect(resident);
    showFormError("resident-form-error", "");
    openModal("resident-modal", "#resident-name");
  }

  function handleResidentFormSubmit(event) {
    event.preventDefault();

    const editId = document.getElementById("resident-edit-id").value;
    const editingResident = editId ? getResidentById(editId) : null;
    const isEditingLeft = editingResident && editingResident.status === "left";

    const name = document.getElementById("resident-name").value.trim();
    const code = document.getElementById("resident-code").value.trim();
    const phone = document.getElementById("resident-phone").value.trim();
    const roomId = document.getElementById("resident-room").value;
    const joinDate = document.getElementById("resident-join-date").value;

    if (!name) {
      showFormError("resident-form-error", "Please enter the resident's full name.");
      return;
    }

    if (!code) {
      showFormError("resident-form-error", "Please enter a unique resident ID.");
      return;
    }

    // Unique resident ID validation (case-insensitive)
    const duplicateId = state.residents.some(
      (res) =>
        res.id !== editId &&
        res.code.trim().toLowerCase() === code.toLowerCase()
    );
    if (duplicateId) {
      const msg = `Resident ID "${code}" is already in use. Please enter a unique ID.`;
      showFormError("resident-form-error", msg);
      showToast(msg, "error");
      return;
    }

    if (!phone) {
      showFormError("resident-form-error", "Please enter a contact phone number.");
      return;
    }

    if (!joinDate) {
      showFormError("resident-form-error", "Please select a join date.");
      return;
    }

    // Validate room availability for active or new residents
    let selectedRoom = null;
    if (!isEditingLeft) {
      selectedRoom = getRoomById(roomId);
      if (!selectedRoom) {
        const msg = "Please select a room with a free bed.";
        showFormError("resident-form-error", msg);
        showToast(msg, "error");
        return;
      }

      const isChangingRoom = !editingResident || editingResident.roomId !== selectedRoom.id;
      if (isChangingRoom && getRoomFreeBeds(selectedRoom) <= 0) {
        const msg = `Room ${selectedRoom.number} is full and cannot accept another resident.`;
        showFormError("resident-form-error", msg);
        showToast(msg, "error");
        return;
      }
    }

    if (editingResident) {
      editingResident.name = name;
      editingResident.code = code;
      editingResident.phone = phone;
      editingResident.joinDate = joinDate;
      if (!isEditingLeft && selectedRoom) {
        editingResident.roomId = selectedRoom.id;
        editingResident.lastRoomNumber = selectedRoom.number;
      }

      saveState();
      closeModal("resident-modal");
      renderAll();
      showToast(`${editingResident.name} updated successfully.`, "success");
    } else {
      const newResident = {
        id: generateId("res"),
        code,
        name,
        phone,
        roomId: selectedRoom.id,
        lastRoomNumber: selectedRoom.number,
        joinDate,
        leaveDate: null,
        status: "active",
      };

      state.residents.push(newResident);
      saveState();
      closeModal("resident-modal");
      renderAll();
      showToast(
        `${newResident.name} assigned to Room ${selectedRoom.number}.`,
        "success"
      );
    }
  }

  function handleCheckOutResident(residentId) {
    const resident = getResidentById(residentId);
    if (!resident || resident.status !== "active") return;

    const room = getRoomById(resident.roomId);
    const roomText = room ? `Room ${room.number}` : "their room";
    const today = getTodayDateString();

    openConfirmDialog({
      title: `Check out ${resident.name}?`,
      message: `This will mark ${resident.name} as Left, record ${formatDateDisplay(
        today
      )} as the leave date, and free their bed in ${roomText}.`,
      confirmLabel: "Check Out",
      confirmVariant: "primary",
      onConfirm: () => {
        resident.status = "left";
        resident.leaveDate = today;
        if (room) {
          resident.lastRoomNumber = room.number;
        }
        saveState();
        renderAll();
        showToast(`${resident.name} checked out. Bed in ${roomText} is now free.`, "success");
      },
    });
  }

  function handleDeleteResident(residentId) {
    const resident = getResidentById(residentId);
    if (!resident) return;

    const paymentCount = state.payments.filter((p) => p.residentId === residentId).length;
    const paymentNote =
      paymentCount > 0
        ? ` This will also permanently delete ${paymentCount} linked payment record${
            paymentCount === 1 ? "" : "s"
          }.`
        : "";

    openConfirmDialog({
      title: `Delete ${resident.name}?`,
      message: `Remove ${resident.name} (${resident.code}) from the system?${paymentNote} This action cannot be undone.`,
      confirmLabel: "Delete Resident",
      onConfirm: () => {
        state.residents = state.residents.filter((r) => r.id !== residentId);
        state.payments = state.payments.filter((p) => p.residentId !== residentId);
        saveState();
        renderAll();
        showToast(
          paymentCount > 0
            ? `${resident.name} and ${paymentCount} payment record${
                paymentCount === 1 ? "" : "s"
              } deleted.`
            : `${resident.name} deleted.`,
          "success"
        );
      },
    });
  }

  // ========================================================================
  // 10. PAYMENT HANDLERS
  // ========================================================================

  function handlePaymentFormSubmit(event) {
    event.preventDefault();

    const residentId = document.getElementById("payment-resident").value;
    const month = document.getElementById("payment-month").value;
    const amountRaw = document.getElementById("payment-amount").value.trim();
    const datePaid = document.getElementById("payment-date").value;

    const resident = getResidentById(residentId);
    if (!resident || resident.status !== "active") {
      showToast("Please select an active resident.", "error");
      return;
    }

    if (!month) {
      showToast("Please select a payment month.", "error");
      return;
    }

    const amount = Number(amountRaw);
    if (amountRaw === "" || !Number.isFinite(amount) || amount <= 0) {
      showToast("Please enter a valid payment amount greater than ৳0.", "error");
      return;
    }

    if (!datePaid) {
      showToast("Please select the date paid.", "error");
      return;
    }

    const payment = {
      id: generateId("pay"),
      residentId: resident.id,
      month,
      amount: Math.round(amount),
      datePaid,
      createdAt: Date.now(),
    };

    state.payments.push(payment);
    saveState();

    // Sync fee status view to the month just recorded for instant feedback
    feeMonthFilter = month;
    document.getElementById("fee-month-filter").value = month;
    document.getElementById("payment-amount").value = "";

    renderAll();
    showToast(
      `Recorded ${formatCurrency(payment.amount)} for ${resident.name} (${formatMonthLabel(
        month
      )}).`,
      "success"
    );
  }

  function handleDeletePayment(paymentId) {
    const payment = state.payments.find((p) => p.id === paymentId);
    if (!payment) return;

    const resident = getResidentById(payment.residentId);
    const residentName = resident ? resident.name : "this resident";

    openConfirmDialog({
      title: "Delete Payment Record?",
      message: `Delete the ${formatCurrency(payment.amount)} payment for ${residentName} (${formatMonthLabel(
        payment.month
      )}, paid on ${formatDateDisplay(payment.datePaid)})?`,
      confirmLabel: "Delete Payment",
      onConfirm: () => {
        state.payments = state.payments.filter((p) => p.id !== paymentId);
        saveState();
        renderAll();
        showToast("Payment record deleted.", "success");
      },
    });
  }

  function prefillPaymentForm(residentId, monthKey, amountDue) {
    const residentSelect = document.getElementById("payment-resident");
    const monthInput = document.getElementById("payment-month");
    const amountInput = document.getElementById("payment-amount");
    const dateInput = document.getElementById("payment-date");

    residentSelect.value = residentId;
    monthInput.value = monthKey;
    amountInput.value = String(amountDue);
    if (!dateInput.value) {
      dateInput.value = getTodayDateString();
    }

    updatePaymentHint();
    document.getElementById("payment-form").scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    setTimeout(() => amountInput.focus(), 200);
  }

  // ========================================================================
  // 11. RESET SAMPLE DATA
  // ========================================================================

  function handleResetSampleData() {
    openConfirmDialog({
      title: "Reset Sample Data?",
      message:
        "This will replace all current rooms, residents, and payments stored in this browser with the original demo dataset.",
      confirmLabel: "Reset Data",
      onConfirm: () => {
        state = createSampleData();
        saveState();

        // Reset search boxes and filters cleanly
        roomSearchQuery = "";
        residentSearchQuery = "";
        residentStatusFilter = "active";
        feeMonthFilter = getCurrentMonthKey();

        document.getElementById("room-search").value = "";
        document.getElementById("resident-search").value = "";
        document.getElementById("fee-month-filter").value = feeMonthFilter;
        document.getElementById("payment-month").value = feeMonthFilter;
        document.getElementById("payment-date").value = getTodayDateString();
        document.getElementById("payment-amount").value = "";
        document.getElementById("payment-resident").value = "";

        document.querySelectorAll("[data-resident-filter]").forEach((btn) => {
          const isActive = btn.dataset.residentFilter === "active";
          btn.classList.toggle("is-active", isActive);
          btn.setAttribute("aria-selected", String(isActive));
        });

        closeSidebar();
        renderAll();
        showToast("Sample data has been restored.", "success");
      },
    });
  }

  // ========================================================================
  // 12. EVENT LISTENERS & INITIALIZATION
  // ========================================================================

  function bindEvents() {
    // Sidebar navigation items
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });

    // Mobile hamburger drawer controls
    document.getElementById("menu-toggle-btn").addEventListener("click", openSidebar);
    document.getElementById("sidebar-close-btn").addEventListener("click", closeSidebar);
    document.getElementById("sidebar-backdrop").addEventListener("click", closeSidebar);

    // Reset sample data button
    document.getElementById("reset-data-btn").addEventListener("click", handleResetSampleData);

    // Search inputs
    document.getElementById("room-search").addEventListener("input", (event) => {
      roomSearchQuery = event.target.value;
      renderRooms();
    });

    document.getElementById("resident-search").addEventListener("input", (event) => {
      residentSearchQuery = event.target.value;
      renderResidents();
    });

    // Resident status segmented filter
    document.querySelectorAll("[data-resident-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        residentStatusFilter = btn.dataset.residentFilter;
        document.querySelectorAll("[data-resident-filter]").forEach((item) => {
          const isSelected = item === btn;
          item.classList.toggle("is-active", isSelected);
          item.setAttribute("aria-selected", String(isSelected));
        });
        renderResidents();
      });
    });

    // Payment form & live hint listeners
    document.getElementById("payment-form").addEventListener("submit", handlePaymentFormSubmit);
    document.getElementById("payment-resident").addEventListener("change", updatePaymentHint);
    document.getElementById("payment-month").addEventListener("input", updatePaymentHint);
    document.getElementById("fee-month-filter").addEventListener("input", (event) => {
      feeMonthFilter = event.target.value || getCurrentMonthKey();
      renderFeeStatusTable();
    });

    // Room & Resident modal form submissions
    document.getElementById("room-form").addEventListener("submit", handleRoomFormSubmit);
    document.getElementById("resident-form").addEventListener("submit", handleResidentFormSubmit);

    // Confirmation dialog controls
    document.getElementById("confirm-cancel-btn").addEventListener("click", () => {
      closeModal("confirm-modal");
    });

    document.getElementById("confirm-ok-btn").addEventListener("click", () => {
      const action = pendingConfirmAction;
      closeModal("confirm-modal");
      if (typeof action === "function") {
        action();
      }
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay) {
          closeModal(overlay.id);
        }
      });
    });

    // Escape key closes active modal or mobile drawer
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;

      const openModals = Array.from(document.querySelectorAll(".modal-overlay:not([hidden])"));
      if (openModals.length > 0) {
        closeModal(openModals[openModals.length - 1].id);
        return;
      }

      if (document.getElementById("sidebar").classList.contains("is-open")) {
        closeSidebar();
      }
    });

    // Global delegated click handler for dynamic table & header actions
    document.addEventListener("click", (event) => {
      const target = event.target.closest("button");
      if (!target) return;

      if (target.dataset.goto) {
        switchSection(target.dataset.goto);
        return;
      }

      if (target.dataset.actionType === "room") {
        openAddRoomModal();
        return;
      }

      if (target.dataset.actionType === "resident") {
        openAddResidentModal();
        return;
      }

      if (target.dataset.editRoom) {
        openEditRoomModal(target.dataset.editRoom);
        return;
      }

      if (target.dataset.deleteRoom) {
        handleDeleteRoom(target.dataset.deleteRoom);
        return;
      }

      if (target.dataset.editResident) {
        openEditResidentModal(target.dataset.editResident);
        return;
      }

      if (target.dataset.checkoutResident) {
        handleCheckOutResident(target.dataset.checkoutResident);
        return;
      }

      if (target.dataset.deleteResident) {
        handleDeleteResident(target.dataset.deleteResident);
        return;
      }

      if (target.dataset.deletePayment) {
        handleDeletePayment(target.dataset.deletePayment);
        return;
      }

      if (target.dataset.prefillPayment) {
        prefillPaymentForm(
          target.dataset.prefillPayment,
          target.dataset.prefillMonth,
          Number(target.dataset.prefillAmount) || 0
        );
      }
    });
  }

  /**
   * Boot the application.
   */
  function init() {
    loadState();

    // Initialize default date & month inputs
    const currentMonth = getCurrentMonthKey();
    feeMonthFilter = currentMonth;
    document.getElementById("payment-month").value = currentMonth;
    document.getElementById("payment-date").value = getTodayDateString();
    document.getElementById("fee-month-filter").value = currentMonth;

    bindEvents();
    switchSection("dashboard");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
