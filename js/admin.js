import { adminSupabase as supabase } from "./supabaseClient.js";
import { SUPABASE_ANON_KEY, FUNCTIONS_URL } from "./config.js";
import { openPosterMaker } from "./poster.js";
import { svgIcon, svgDot } from "./icons.js";
import { loadReviewsAdmin } from "./review-admin.js";
import { initSignDesigner } from "./sign-designer.js";
import { initMessageMaker } from "./message-maker.js";
import { initStats, initCodeMembers, initRerunParts } from "./admin-extra.js";

const statsPanel = initStats();
const codeMembersPanel = initCodeMembers();
const rerunPartsPanel = initRerunParts();

// ============================================================
// Styled confirm/alert modal
// ============================================================
let dialogOverlay = null;

function ensureDialogOverlay() {
  if (dialogOverlay) return dialogOverlay;

  dialogOverlay = document.createElement("div");
  dialogOverlay.className = "modal-overlay";
  dialogOverlay.style.display = "none";
  dialogOverlay.style.zIndex = "99999";
  dialogOverlay.innerHTML = `
    <div class="admin-card modal-card" style="text-align:center;">
      <div id="appDialogIcon" class="verify-icon" style="display:none;"></div>
      <p id="appDialogMessage" style="font-size:14.5px; line-height:1.6; margin:6px 0 22px; white-space:pre-line;"></p>
      <div id="appDialogButtons" style="display:flex; gap:10px; justify-content:center;"></div>
    </div>
  `;
  document.body.appendChild(dialogOverlay);
  return dialogOverlay;
}

function appConfirm(message, { danger = false, confirmText = "ยืนยัน", cancelText = "ยกเลิก" } = {}) {
  const overlay = ensureDialogOverlay();
  const icon = overlay.querySelector("#appDialogIcon");
  const msgEl = overlay.querySelector("#appDialogMessage");
  const btnWrap = overlay.querySelector("#appDialogButtons");

  icon.style.display = "none";
  msgEl.textContent = message;
  btnWrap.innerHTML = `
    <button type="button" class="icon-btn" id="appDialogCancel" style="flex:1;">${cancelText}</button>
    <button type="button" class="btn-marquee" id="appDialogConfirm" style="flex:1; margin:0; ${danger ? "background:linear-gradient(135deg,#ff8a8a,#e8384f); box-shadow:0 10px 30px -8px rgba(232,56,79,0.6);" : ""}">${confirmText}</button>
  `;

  overlay.style.display = "flex";

  return new Promise((resolve) => {
    const cleanup = (result) => {
      overlay.style.display = "none";
      resolve(result);
    };
    overlay.querySelector("#appDialogCancel").onclick = () => cleanup(false);
    overlay.querySelector("#appDialogConfirm").onclick = () => cleanup(true);
    overlay.onclick = (e) => {
      if (e.target === overlay) cleanup(false);
    };
  });
}

function appAlert(message, { type = "info" } = {}) {
  const overlay = ensureDialogOverlay();
  const icon = overlay.querySelector("#appDialogIcon");
  const msgEl = overlay.querySelector("#appDialogMessage");
  const btnWrap = overlay.querySelector("#appDialogButtons");

  if (type === "success") {
    icon.style.display = "flex";
    icon.className = "verify-icon verify-icon-success";
    icon.innerHTML = svgIcon("check", 30, 3);
  } else if (type === "error") {
    icon.style.display = "flex";
    icon.className = "verify-icon verify-icon-failed";
    icon.innerHTML = svgIcon("x", 30, 3);
  } else {
    icon.style.display = "none";
  }

  msgEl.textContent = message;
  btnWrap.innerHTML = `<button type="button" class="btn-marquee" id="appDialogOk" style="margin:0; min-width:120px;">ตกลง</button>`;

  overlay.style.display = "flex";

  return new Promise((resolve) => {
    const cleanup = () => {
      overlay.style.display = "none";
      resolve();
    };
    overlay.querySelector("#appDialogOk").onclick = cleanup;
    overlay.onclick = (e) => {
      if (e.target === overlay) cleanup();
    };
  });
}

// ============================================================
// Slip Image Modal
// ============================================================
let slipModalOverlay = null;

function ensureSlipModalOverlay() {
  if (slipModalOverlay) return slipModalOverlay;

  slipModalOverlay = document.createElement("div");
  slipModalOverlay.className = "modal-overlay";
  slipModalOverlay.style.display = "none";
  slipModalOverlay.style.zIndex = "99999";
  slipModalOverlay.innerHTML = `
    <div class="admin-card modal-card" style="width:min(480px, 92vw); text-align:center; padding:16px;">
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
        <span style="font-family:'Prompt',sans-serif; font-weight:600; font-size:14.5px;">สลิปการโอนเงิน</span>
        <button type="button" id="slipModalClose" class="icon-btn ghost" style="padding:4px 10px; display:inline-flex; align-items:center;">${svgIcon("x", 14)}</button>
      </div>
      <img id="slipModalImage" src="" alt="สลิปการโอนเงิน" style="width:100%; max-height:70vh; object-fit:contain; border-radius:10px; background:#0d0d10;" />
      <a id="slipModalOpenNewTab" href="" target="_blank" rel="noopener" class="icon-btn ghost" style="display:inline-block; margin-top:14px; text-decoration:none;">เปิดในแท็บใหม่</a>
    </div>
  `;
  document.body.appendChild(slipModalOverlay);

  slipModalOverlay.querySelector("#slipModalClose").onclick = () => {
    slipModalOverlay.style.display = "none";
  };
  slipModalOverlay.onclick = (e) => {
    if (e.target === slipModalOverlay) slipModalOverlay.style.display = "none";
  };

  return slipModalOverlay;
}

function showSlipModal(imageUrl) {
  const overlay = ensureSlipModalOverlay();
  overlay.querySelector("#slipModalImage").src = imageUrl;
  overlay.querySelector("#slipModalOpenNewTab").href = imageUrl;
  overlay.style.display = "flex";
}

// ============================================================
// Auth Session Helper (ป้องกัน Session หลุด)
// ============================================================
async function ensureAuthSession() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (!session || error) {
    const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
    if (refreshErr || !refreshed.session) {
      await appAlert("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง", { type: "error" });
      supabase.auth.signOut();
      location.reload();
      return null;
    }
    return refreshed.session;
  }
  return session;
}

// --- DOM Elements ---
const loginScreen = document.getElementById("loginScreen");
const dashboard = document.getElementById("dashboard");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const loginBtn = document.getElementById("loginBtn");

const signupForm = document.getElementById("signupForm");
const signupError = document.getElementById("signupError");
const signupBtn = document.getElementById("signupBtn");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");

// ---------- Login gate (Supabase Auth - Admin Instance) ----------
const { data: { session } } = await supabase.auth.getSession();
if (session) showDashboard();

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  loginBtn.disabled = true;
  loginBtn.textContent = "กำลังเข้าสู่ระบบ...";

  const email = document.getElementById("adminEmail").value.trim();
  const password = document.getElementById("adminPassword").value;
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  loginBtn.disabled = false;
  loginBtn.textContent = "เข้าสู่ระบบ";

  if (error) {
    loginError.textContent = "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    return;
  }
  showDashboard();
});

document.getElementById("logoutBtn").addEventListener("click", async () => {
  stopOrdersPolling();
  stopLiveViewersPolling();
  await supabase.auth.signOut();
  location.reload();
});

document.getElementById("showSignup").addEventListener("click", (e) => {
  e.preventDefault();
  loginForm.style.display = "none";
  signupForm.style.display = "block";
  authTitle.textContent = "สมัครสมาชิกแอดมิน";
  authSubtitle.textContent = "ต้องมีรหัสเชิญจากผู้ดูแลระบบเท่านั้น";
});

document.getElementById("showLogin").addEventListener("click", (e) => {
  e.preventDefault();
  signupForm.style.display = "none";
  loginForm.style.display = "block";
  authTitle.textContent = "เข้าสู่ระบบผู้ดูแล";
  authSubtitle.textContent = "สำหรับจัดการงาน ออเดอร์ และการตั้งค่าระบบ";
});

signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  signupError.textContent = "";

  const email = document.getElementById("signupEmail").value.trim();
  const password = document.getElementById("signupPassword").value;
  const passwordConfirm = document.getElementById("signupPasswordConfirm").value;
  const inviteCode = document.getElementById("inviteCode").value.trim();

  if (password.length < 8) {
    signupError.textContent = "รหัสผ่านต้องมีอย่างน้อย 8 ตัว";
    return;
  }
  if (password !== passwordConfirm) {
    signupError.textContent = "รหัสผ่านทั้งสองช่องไม่ตรงกัน";
    return;
  }

  signupBtn.disabled = true;
  signupBtn.textContent = "กำลังสมัครสมาชิก...";

  let res, body;
  try {
    res = await fetch(`${FUNCTIONS_URL}/admin-signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify({ email, password, inviteCode }),
    });
    body = await res.json();
  } catch {
    signupBtn.disabled = false;
    signupBtn.textContent = "สมัครสมาชิก";
    signupError.textContent = "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง";
    return;
  }

  signupBtn.disabled = false;
  signupBtn.textContent = "สมัครสมาชิก";

  if (!res.ok) {
    const messages = {
      invalid_invite_code: "รหัสเชิญไม่ถูกต้อง",
      already_registered: "อีเมลนี้สมัครไว้แล้ว กรุณาเข้าสู่ระบบแทน",
      weak_password: "รหัสผ่านต้องมีอย่างน้อย 8 ตัว",
      missing_fields: "กรุณากรอกข้อมูลให้ครบ",
    };
    signupError.textContent = messages[body.error] || "สมัครไม่สำเร็จ กรุณาลองใหม่";
    return;
  }

  const { error: loginErr } = await supabase.auth.signInWithPassword({ email, password });
  if (loginErr) {
    signupForm.reset();
    document.getElementById("showLogin").click();
    return;
  }
  showDashboard();
});

supabase.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") {
    stopOrdersPolling();
    stopLiveViewersPolling();
    dashboard.style.display = "none";
    loginScreen.style.display = "flex";
  }
});

function showDashboard() {
  loginScreen.style.display = "none";
  dashboard.style.display = "block";
  loadEvents();
}

// ============================================================
// Tabs
// ============================================================
document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".admin-tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("eventsTab").style.display = btn.dataset.tab === "events" ? "block" : "none";
    document.getElementById("ordersTab").style.display = btn.dataset.tab === "orders" ? "block" : "none";
    document.getElementById("manualTab").style.display = btn.dataset.tab === "manual" ? "block" : "none";
    document.getElementById("liveTab").style.display = btn.dataset.tab === "live" ? "block" : "none";
    document.getElementById("summaryTab").style.display = btn.dataset.tab === "summary" ? "block" : "none";
    document.getElementById("discountTab").style.display = btn.dataset.tab === "discount" ? "block" : "none";
    document.getElementById("membersTab").style.display = btn.dataset.tab === "members" ? "block" : "none";
    document.getElementById("slipcheckTab").style.display = btn.dataset.tab === "slipcheck" ? "block" : "none";
    document.getElementById("reviewsTab").style.display = btn.dataset.tab === "reviews" ? "block" : "none";
    document.getElementById("signsTab").style.display = btn.dataset.tab === "signs" ? "block" : "none";
    document.getElementById("messagesTab").style.display = btn.dataset.tab === "messages" ? "block" : "none";

    if (btn.dataset.tab === "orders") {
      loadOrders();
      startOrdersPolling();
    } else {
      stopOrdersPolling();
    }

    if (btn.dataset.tab === "manual") {
      loadManualEventOptions();
    }

    if (btn.dataset.tab === "live") {
      loadLiveViewers();
      startLiveViewersPolling();
    } else {
      stopLiveViewersPolling();
    }

    if (btn.dataset.tab === "summary") {
      loadSummary();
    }

    if (btn.dataset.tab === "discount") {
      loadDiscountCodes();
    }

    if (btn.dataset.tab === "members") {
      loadMembers();
      codeMembersPanel.load();
    }

    if (btn.dataset.tab === "slipcheck") {
      loadSlipQuota();
    }

    if (btn.dataset.tab === "signs") {
      initSignDesigner();
    }

    if (btn.dataset.tab === "messages") {
      initMessageMaker(supabase);
    }

    if (btn.dataset.tab === "reviews") {
      loadReviewsAdmin(supabase);
    }
  });
});

// หยุด/เริ่ม poll ใหม่ตามการสลับแท็บของเบราว์เซอร์ (กันยิง request ตอนไม่ได้เปิดหน้าอยู่)
document.addEventListener("visibilitychange", () => {
  const ordersTabActive = document.getElementById("ordersTab").style.display !== "none";
  const liveTabActive = document.getElementById("liveTab").style.display !== "none";
  if (document.hidden) {
    stopOrdersPolling();
    stopLiveViewersPolling();
  } else {
    if (ordersTabActive) startOrdersPolling();
    if (liveTabActive) startLiveViewersPolling();
  }
});

// ============================================================
// Events: Form, Dynamic Days & Packages
// ============================================================
const eventFormCard = document.getElementById("eventFormCard");
const eventFormTitle = document.getElementById("eventFormTitle");
const eventForm = document.getElementById("eventForm");
const eventIdInput = document.getElementById("eventIdInput");
const evTitle = document.getElementById("evTitle");
const evDescription = document.getElementById("evDescription");
const evBannerFile = document.getElementById("evBannerFile");
const evBannerPreview = document.getElementById("evBannerPreview");
const evStatus = document.getElementById("evStatus");
const evPreviewUrl = document.getElementById("evPreviewUrl");
const evRerunMonths = document.getElementById("evRerunMonths");
const evLineGroupUrl = document.getElementById("evLineGroupUrl");
const evSlug = document.getElementById("evSlug");
const evSlugPreview = document.getElementById("evSlugPreview");
let slugColumnExists = false; // true เมื่อตาราง events มีคอลัมน์ slug แล้ว (ดูจากข้อมูลงานที่โหลดมา)
const RESERVED_SLUGS = ["admin", "login", "orders", "payment", "watch", "promotion", "review", "cardshop", "cardshop-admin", "event-detail", "index", "js", "css", "api", "assets", "static", "favicon"];
// สร้างชื่อลิงก์จากชื่องาน: เอาเฉพาะตัวอักษรอังกฤษ/ตัวเลข ที่เหลือแทนด้วยขีด (ชื่อภาษาไทยล้วนจะได้ค่าว่าง)
function slugifyTitle(t) {
  return String(t || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
}
function isValidSlug(s) {
  return /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(s) && !RESERVED_SLUGS.includes(s);
}
function updateSlugPreview() {
  if (!evSlug || !evSlugPreview) return;
  const v = evSlug.value.trim().toLowerCase();
  if (v) {
    evSlugPreview.textContent = `ลิงก์ที่ได้: ${window.location.origin}/${v}`;
    return;
  }
  const auto = slugifyTitle(document.getElementById("evTitle")?.value);
  evSlugPreview.textContent = isValidSlug(auto)
    ? `เว้นว่าง = ใช้ชื่องานอัตโนมัติ → ${window.location.origin}/${auto}`
    : "เว้นว่าง = ใช้ชื่องานอัตโนมัติ (ถ้าชื่องานเป็นภาษาไทยล้วน สร้างให้ไม่ได้ จะใช้ลิงก์แบบเดิม ควรตั้งเองเป็นภาษาอังกฤษ)";
}
// หาชื่อที่ยังว่างจริง: ถ้าซ้ำกับงานอื่นให้ต่อ -2, -3 ... (ไม่นับงานที่กำลังแก้อยู่เอง)
async function pickFreeSlug(base, selfId) {
  if (!isValidSlug(base)) return "";
  const { data, error } = await supabase.from("events").select("id, slug").ilike("slug", `${base}%`);
  if (error) return ""; // ยังไม่มีคอลัมน์ slug ฯลฯ — ข้ามการสร้างอัตโนมัติ
  const taken = new Set((data || []).filter((r) => String(r.id) !== String(selfId)).map((r) => String(r.slug || "").toLowerCase()));
  if (!taken.has(base)) return base;
  for (let n = 2; n < 100; n++) {
    const cand = `${base.slice(0, 46).replace(/-+$/, "")}-${n}`;
    if (!taken.has(cand)) return cand;
  }
  return "";
}
evSlug?.addEventListener("input", updateSlugPreview);
document.getElementById("evTitle")?.addEventListener("input", updateSlugPreview);
const dayRows = document.getElementById("dayRows");
const packageRows = document.getElementById("packageRows");
const eventFormError = document.getElementById("eventFormError");
const eventListWrap = document.getElementById("eventListWrap");
const eventEmptyState = document.getElementById("eventEmptyState");

let currentBannerUrl = "";
let dayRowCount = 0;

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];

// แปลง event_date (YYYY-MM-DD) เป็น "29 สิงหาคม" ให้อ่านง่ายกว่า "วันที่ N"
// ถ้ายังไม่ได้เลือกวันที่ (แถวใหม่ที่ยังไม่กรอก) จะ fallback ไปใช้ "วันที่ N" ไปก่อน
function formatDayLabel(dateStr, fallbackDayNumber) {
  if (!dateStr) return `วันที่ ${fallbackDayNumber}`;
  const d = new Date(dateStr + "T00:00:00");
  if (isNaN(d.getTime())) return `วันที่ ${fallbackDayNumber}`;
  return `${d.getDate()} ${THAI_MONTHS[d.getMonth()]}`;
}

// สร้าง label ของแพ็กเกจ (สิ่งที่ลูกค้าเห็นตอนเลือกรอบวันที่ซื้อบัตร) จากวันที่จริง
// เช่น ซื้อ 1 วัน -> "29 สิงหาคม", ซื้อ 2 วันจาก 3 วัน -> "29 สิงหาคม + 30 สิงหาคม", ซื้อครบทุกวัน -> "ทุกวัน (29-31 สิงหาคม)"
function formatComboLabel(combo, totalDaysCount) {
  const sorted = [...combo].sort((a, b) => a.day_number - b.day_number);
  const hasAllDates = sorted.every((d) => d.event_date);

  if (sorted.length === totalDaysCount && totalDaysCount > 1 && hasAllDates) {
    const dates = sorted.map((d) => d.event_date).sort();
    const dayNums = dates.map((d) => new Date(d + "T00:00:00").getDate());
    const lastMonth = THAI_MONTHS[new Date(dates[dates.length - 1] + "T00:00:00").getMonth()];
    return `ทุกวัน (${dayNums.join("-")} ${lastMonth})`;
  }

  if (hasAllDates) {
    return sorted.map((d) => formatDayLabel(d.event_date, d.day_number)).join(" + ");
  }

  // fallback กันเผื่อบางวันไม่มี event_date (ไม่ควรเกิดขึ้นจริง)
  return sorted.length === totalDaysCount && totalDaysCount > 1
    ? `ทุกวัน (${sorted.length} วัน)`
    : `วันที่ ${sorted.map((d) => d.day_number).join("+")}`;
}

evBannerFile.addEventListener("change", () => {
  const file = evBannerFile.files[0];
  if (!file) return;
  evBannerPreview.src = URL.createObjectURL(file);
  evBannerPreview.style.display = "block";
});

document.getElementById("addDayBtn").addEventListener("click", () => addDayRow());
document.getElementById("newEventBtn").addEventListener("click", () => openEventForm());
document.getElementById("cancelEventFormBtn").addEventListener("click", () => closeEventForm());

function addDayRow(dayData = {}) {
  dayRowCount++;
  const n = dayRowCount;
  
  const date = dayData.event_date || "";
  const label = dayData.label || "";
  const livePlatform = dayData.live_platform || "";
  const liveYt = dayData.live_youtube_url || "";
  const liveCf = dayData.live_cloudflare_uid || "";
  const rerunPlatform = dayData.rerun_platform || "";
  const rerunYt = dayData.rerun_youtube_url || "";
  const rerunCf = dayData.rerun_cloudflare_uid || "";
  const salesClosed = !!dayData.sales_closed;

  const row = document.createElement("div");
  row.className = "day-row";
  row.style.cssText = "background: rgba(255,255,255,0.02); border: 1px solid var(--border); padding: 14px; border-radius: 8px; margin-bottom: 12px;";
  row.dataset.dayNumber = n;

  row.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
      <span style="font-weight:600; font-size:14px;" class="day-title-label">${formatDayLabel(date, n)}</span>
      <button type="button" class="icon-btn ghost remove-day-btn" style="padding:4px 10px; font-size:12px;">ลบวันนี้</button>
    </div>

    <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; cursor:pointer; font-size:13px;">
      <input type="checkbox" class="day-sales-closed" ${salesClosed ? "checked" : ""} />
      <span>ปิดการขายวันนี้ <span class="muted" style="font-size:12px;">(ลูกค้าซื้อวันนี้ไม่ได้ ไม่ต้องลบวัน · คนที่ซื้อไปแล้วยังดูได้ตามปกติ · ถ้าปิดครบทุกวันงานจะไม่ขึ้นหน้าหลัก)</span></span>
    </label>
    
    <div style="display:grid; grid-template-columns: 1fr 1fr; gap:10px; margin-bottom:10px;">
      <input type="date" class="field-input day-date-input" value="${date}" required />
      <input type="text" class="field-input day-label-input" placeholder="ป้ายกำกับ เช่น Day 1 (ไม่บังคับ)" value="${escapeAttr(label)}" />
    </div>

    <div style="display:grid; grid-template-columns: 1fr 2fr; gap:10px; margin-bottom:8px;">
      <select class="field-input day-live-platform">
        <option value="">-- ไลฟ์: ยังไม่ตั้งค่า --</option>
        <option value="youtube" ${livePlatform === "youtube" ? "selected" : ""}>YouTube Live</option>
        <option value="cloudflare" ${livePlatform === "cloudflare" ? "selected" : ""}>Cloudflare Stream</option>
      </select>
      <input type="text" class="field-input day-live-url" placeholder="YouTube URL หรือ Cloudflare UID" value="${escapeAttr(livePlatform === "youtube" ? liveYt : liveCf)}" />
    </div>

    <div style="display:grid; grid-template-columns: 1fr 2fr; gap:10px;">
      <select class="field-input day-rerun-platform">
        <option value="">-- รีรัน: ยังไม่ตั้งค่า --</option>
        <option value="youtube" ${rerunPlatform === "youtube" ? "selected" : ""}>YouTube (รีรัน)</option>
        <option value="cloudflare" ${rerunPlatform === "cloudflare" ? "selected" : ""}>Cloudflare (รีรัน)</option>
      </select>
      <input type="text" class="field-input day-rerun-url" placeholder="YouTube URL หรือ Cloudflare UID" value="${escapeAttr(rerunPlatform === "youtube" ? rerunYt : rerunCf)}" />
    </div>
  `;

  row.querySelector(".remove-day-btn").addEventListener("click", () => {
    row.remove();
    renumberDayRows();
    rebuildPackageRows();
  });

  // อัปเดตหัวข้อวันที่แบบ live ตอนแอดมินเลือก/เปลี่ยนวันที่
  row.querySelector(".day-date-input").addEventListener("change", (e) => {
    row.querySelector(".day-title-label").textContent = formatDayLabel(e.target.value, row.dataset.dayNumber);
  });

  dayRows.appendChild(row);
  rebuildPackageRows();
}

function renumberDayRows() {
  [...dayRows.children].forEach((row, i) => {
    row.dataset.dayNumber = i + 1;
    const dateVal = row.querySelector(".day-date-input").value;
    row.querySelector(".day-title-label").textContent = formatDayLabel(dateVal, i + 1);
  });
  dayRowCount = dayRows.children.length;
}

function getDaysFromForm() {
  return [...dayRows.children].map((row, i) => {
    const livePlat = row.querySelector(".day-live-platform").value;
    const liveVal = row.querySelector(".day-live-url").value.trim();
    const rerunPlat = row.querySelector(".day-rerun-platform").value;
    const rerunVal = row.querySelector(".day-rerun-url").value.trim();
    const dateVal = row.querySelector(".day-date-input").value;

    return {
      day_number: i + 1,
      event_date: dateVal,
      label: row.querySelector(".day-label-input").value.trim() || formatDayLabel(dateVal, i + 1),
      live_platform: livePlat || null,
      live_youtube_url: livePlat === "youtube" ? liveVal : null,
      live_cloudflare_uid: livePlat === "cloudflare" ? liveVal : null,
      rerun_platform: rerunPlat || null,
      rerun_youtube_url: rerunPlat === "youtube" ? rerunVal : null,
      rerun_cloudflare_uid: rerunPlat === "cloudflare" ? rerunVal : null,
      sales_closed: !!row.querySelector(".day-sales-closed")?.checked,
    };
  });
}

function rebuildPackageRows() {
  const totalDays = dayRows.children.length;
  const existingValues = {};
  packageRows.querySelectorAll("[data-num-days]").forEach((row) => {
    const n = Number(row.dataset.numDays);
    existingValues[n] = {
      enabled: row.querySelector(".pkg-enable").checked,
      price: row.querySelector(".pkg-price").value,
    };
  });

  packageRows.innerHTML = "";
  [1, 2, 3].forEach((n) => {
    if (n > totalDays) return;
    const prev = existingValues[n] || { enabled: false, price: "" };
    const row = document.createElement("div");
    row.className = "package-row";
    row.dataset.numDays = n;
    row.innerHTML = `
      <label style="display:flex; align-items:center; gap:8px; flex:1; cursor:pointer;">
        <input type="checkbox" class="pkg-enable" ${prev.enabled ? "checked" : ""} />
        <span style="font-size:13.5px;">${n} วัน</span>
      </label>
      <input type="number" min="0" step="1" class="field-input pkg-price" placeholder="ราคา (บาท)" value="${escapeAttr(prev.price)}" style="max-width:140px;" />
    `;
    packageRows.appendChild(row);
  });
}

function openEventForm(event = null) {
  eventFormError.textContent = "";
  eventForm.reset();
  dayRows.innerHTML = "";
  packageRows.innerHTML = "";
  dayRowCount = 0;
  currentBannerUrl = "";
  evBannerPreview.style.display = "none";
  evBannerPreview.src = "";

  if (event) {
    eventFormTitle.textContent = "แก้ไขงาน";
    eventIdInput.value = event.id;
    evTitle.value = event.title;
    evDescription.value = event.description || "";
    evStatus.value = event.status;
    if (evPreviewUrl) evPreviewUrl.value = event.preview_youtube_url || "";
    if (evRerunMonths) evRerunMonths.value = event.rerun_duration_months || 6;
    if (evLineGroupUrl) evLineGroupUrl.value = event.line_group_url || "";
    slugColumnExists = "slug" in event;
    if (evSlug) evSlug.value = event.slug || "";
    updateSlugPreview();
    currentBannerUrl = event.banner_url || "";
    if (currentBannerUrl) {
      evBannerPreview.src = currentBannerUrl;
      evBannerPreview.style.display = "block";
    }

    const days = (event.event_days || []).sort((a, b) => a.day_number - b.day_number);
    if (days.length === 0) addDayRow();
    days.forEach((d) => addDayRow(d));

    rebuildPackageRows();
    (event.ticket_packages || []).forEach((pkg) => {
      const row = packageRows.querySelector(`[data-num-days="${pkg.num_days}"]`);
      if (row) {
        row.querySelector(".pkg-enable").checked = true;
        row.querySelector(".pkg-price").value = pkg.price;
      }
    });
  } else {
    eventFormTitle.textContent = "สร้างงานใหม่";
    eventIdInput.value = "";
    evStatus.value = "upcoming";
    if (evPreviewUrl) evPreviewUrl.value = "";
    if (evRerunMonths) evRerunMonths.value = 6;
    if (evLineGroupUrl) evLineGroupUrl.value = "";
    slugColumnExists = false;
    if (evSlug) evSlug.value = "";
    updateSlugPreview();
    addDayRow();
  }

  eventFormCard.style.display = "block";
  eventFormCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeEventForm() {
  eventFormCard.style.display = "none";
}

function combinations(arr, size) {
  if (size === arr.length) return [arr];
  if (size === 1) return arr.map((x) => [x]);
  const result = [];
  for (let i = 0; i <= arr.length - size; i++) {
    const rest = combinations(arr.slice(i + 1), size - 1);
    rest.forEach((r) => result.push([arr[i], ...r]));
  }
  return result;
}

// ------------------------------------------------------------
// บันทึก / แก้ไข Event
// ------------------------------------------------------------
eventForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  eventFormError.textContent = "";

  const session = await ensureAuthSession();
  if (!session) return;

  const days = getDaysFromForm();
  if (days.length === 0) {
    eventFormError.textContent = "กรุณาเพิ่มวันจัดงานอย่างน้อย 1 วัน";
    return;
  }
  if (days.some((d) => !d.event_date)) {
    eventFormError.textContent = "กรุณาเลือกวันที่ให้ครบทุกแถว";
    return;
  }

  const enabledPackages = [...packageRows.querySelectorAll("[data-num-days]")]
    .filter((row) => row.querySelector(".pkg-enable").checked)
    .map((row) => ({
      num_days: Number(row.dataset.numDays),
      price: Number(row.querySelector(".pkg-price").value),
    }));

  if (enabledPackages.length === 0) {
    eventFormError.textContent = "กรุณาเปิดใช้งานแพ็กเกจอย่างน้อย 1 แบบ พร้อมราคา";
    return;
  }
  if (enabledPackages.some((p) => !p.price || p.price <= 0)) {
    eventFormError.textContent = "กรุณากรอกราคาของแพ็กเกจที่เปิดใช้งานให้ครบ";
    return;
  }

  const previewUrlVal = evPreviewUrl ? evPreviewUrl.value.trim() : "";
  if (previewUrlVal && !/(youtube\.com|youtu\.be)\//i.test(previewUrlVal)) {
    eventFormError.textContent = "ลิงก์ตัวอย่าง/ทีเซอร์ต้องเป็นลิงก์ YouTube";
    return;
  }

  const lineGroupVal = evLineGroupUrl ? evLineGroupUrl.value.trim() : "";
  if (lineGroupVal && !/^https:\/\//i.test(lineGroupVal)) {
    eventFormError.textContent = "ลิงก์กลุ่ม LINE ต้องขึ้นต้นด้วย https://";
    return;
  }

  let slugVal = evSlug ? evSlug.value.trim().toLowerCase() : "";
  if (slugVal && (!/^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/.test(slugVal) || RESERVED_SLUGS.includes(slugVal))) {
    eventFormError.textContent = RESERVED_SLUGS.includes(slugVal)
      ? "ชื่อลิงก์นี้ชนกับหน้าอื่นของเว็บ กรุณาตั้งชื่ออื่น"
      : "ชื่อลิงก์ใช้ได้เฉพาะตัวอักษรอังกฤษพิมพ์เล็ก ตัวเลข และขีด (-) ความยาว 3-50 ตัว และต้องไม่ขึ้นต้น/ลงท้ายด้วยขีด";
    return;
  }

  const saveBtn = document.getElementById("saveEventBtn");
  saveBtn.disabled = true;
  saveBtn.textContent = "กำลังบันทึก...";

  try {
    // ไม่ได้กรอกชื่อลิงก์ -> สร้างจากชื่องานให้อัตโนมัติ (ชื่อภาษาไทยล้วนสร้างไม่ได้ จะไม่ตั้งลิงก์สั้นให้)
    if (!slugVal && evSlug) {
      slugVal = await pickFreeSlug(slugifyTitle(evTitle.value), eventIdInput.value);
      if (slugVal) evSlug.value = slugVal;
    }

    let bannerUrl = currentBannerUrl;
    const file = evBannerFile.files[0];
    if (file) {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("event-banners").upload(path, file, { upsert: false });
      if (uploadError) throw new Error("อัปโหลดโปสเตอร์ไม่สำเร็จ");
      const { data: publicUrlData } = supabase.storage.from("event-banners").getPublicUrl(path);
      bannerUrl = publicUrlData.publicUrl;
    }

    const rerunMonthsVal = Number(evRerunMonths.value) || 6;
    const eventPayload = {
      title: evTitle.value.trim(),
      description: evDescription.value.trim() || null,
      banner_url: bannerUrl || null,
      status: evStatus.value,
      preview_youtube_url: previewUrlVal || null,
      line_group_url: lineGroupVal || null,
      viewing_duration_months: rerunMonthsVal,
      rerun_duration_months: rerunMonthsVal,
    };
    // ส่ง slug เมื่อมีค่า หรือเมื่อคอลัมน์มีอยู่แล้ว (เพื่อให้ลบ/ล้างได้) — ถ้ายังไม่ได้รัน SQL และไม่ได้กรอก จะไม่แตะคอลัมน์นี้
    if (slugVal || slugColumnExists) eventPayload.slug = slugVal || null;

    const eventId = eventIdInput.value;
    let savedEventId = eventId;

    if (eventId) {
      const { error } = await supabase.from("events").update(eventPayload).eq("id", eventId);
      if (error) throw new Error(slugErrorMessage(error));
    } else {
      const { data, error } = await supabase.from("events").insert(eventPayload).select().single();
      if (error) throw new Error(slugErrorMessage(error));
      savedEventId = data.id;
    }

    // เก็บภาพก่อนแก้ไว้ (วันเดิม + ตัวเลือกวันเดิม) เพื่อย้ายสิทธิ์ของลูกค้าที่ซื้อไปแล้วให้ตามวันใหม่ หลังเลขวันถูกเลื่อน
    let oldDays = [];
    let oldOptions = [];
    if (eventId) {
      const { data: od } = await supabase.from("event_days").select("day_number, event_date").eq("event_id", savedEventId);
      oldDays = od || [];
      const { data: opk } = await supabase.from("ticket_packages").select("id").eq("event_id", savedEventId);
      const pkgIds = (opk || []).map((x) => x.id);
      if (pkgIds.length) {
        const { data: oo } = await supabase.from("ticket_package_day_options").select("id, package_id, day_numbers").in("package_id", pkgIds);
        oldOptions = oo || [];
      }
    }

    await supabase.from("event_days").delete().eq("event_id", savedEventId);
    const { data: insertedDays, error: daysError } = await supabase
      .from("event_days")
      .insert(days.map((d) => ({ ...d, event_id: savedEventId })))
      .select();
    if (daysError) throw new Error(daysError.message);

    const enabledNumDaysList = enabledPackages.map((p) => p.num_days);
    const { data: existingPkgs } = await supabase
      .from("ticket_packages")
      .select("id, num_days")
      .eq("event_id", savedEventId);

    if (existingPkgs) {
      for (const ep of existingPkgs) {
        if (!enabledNumDaysList.includes(ep.num_days)) {
          await supabase.from("ticket_package_day_options").delete().eq("package_id", ep.id);
          const { error: delPkgErr } = await supabase.from("ticket_packages").delete().eq("id", ep.id);
          if (delPkgErr) {
            console.warn("ไม่สามารถลบแพ็กเกจที่มีออเดอร์อ้างอิงได้");
          }
        }
      }
    }

    const sortedDays = insertedDays.sort((a, b) => a.day_number - b.day_number);

    for (const pkg of enabledPackages) {
      const { data: pkgRow, error: pkgError } = await supabase
        .from("ticket_packages")
        .upsert(
          { event_id: savedEventId, num_days: pkg.num_days, price: pkg.price },
          { onConflict: "event_id, num_days" }
        )
        .select()
        .single();
      if (pkgError) throw new Error(pkgError.message);

      // อย่าลบตัวเลือกวันทั้งหมดแล้วสร้างใหม่ — ออเดอร์เดิมอ้างอิง day_option_id อยู่ ถ้าลบจะทำให้ลูกค้าที่ซื้อไปแล้วเข้าชมไม่ได้
      // ("คุณไม่มีสิทธิ์รับชมวันนี้") จึงอัปเดตตัวที่มีอยู่ และลบเฉพาะตัวที่ไม่อยู่ในชุดใหม่แล้วเท่านั้น
      const combos = combinations(sortedDays, pkg.num_days);
      const optionRows = combos.map((combo) => ({
        package_id: pkgRow.id,
        day_numbers: combo.map((d) => d.day_number),
        label: formatComboLabel(combo, sortedDays.length),
      }));

      const { error: optError } = await supabase
        .from("ticket_package_day_options")
        .upsert(optionRows, { onConflict: "package_id, day_numbers" });
      if (optError) throw new Error(optError.message);

      const { data: oldOpts } = await supabase.from("ticket_package_day_options").select("id, day_numbers").eq("package_id", pkgRow.id);
      const keepKeys = new Set(optionRows.map((o) => JSON.stringify(o.day_numbers)));
      const staleIds = (oldOpts || []).filter((o) => !keepKeys.has(JSON.stringify(o.day_numbers))).map((o) => o.id);
      if (staleIds.length) {
        // ตัวที่ถูกออเดอร์อ้างอิงอยู่อาจลบไม่ได้ — ปล่อยไว้ ดีกว่าทำให้ลูกค้าเสียสิทธิ์
        await supabase.from("ticket_package_day_options").delete().in("id", staleIds);
      }
    }

    // ย้ายสิทธิ์ลูกค้าที่ซื้อไปแล้วให้ตามเลขวันใหม่ (จับคู่ด้วยวันที่จัดงาน) เช่น ลบวัน 1-2 แล้ววัน 3 กลายเป็นวัน 1
    let remapWarning = "";
    if (eventId && oldOptions.length) {
      try {
        const dateOf = new Map(oldDays.map((d) => [Number(d.day_number), String(d.event_date)]));
        const newByDate = new Map(sortedDays.map((d) => [String(d.event_date), Number(d.day_number)]));
        const sameSet = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
        const { data: newOptions } = await supabase
          .from("ticket_package_day_options")
          .select("id, package_id, day_numbers")
          .in("package_id", [...new Set(oldOptions.map((o) => o.package_id))]);
        const lostOptionIds = [];
        for (const old of oldOptions) {
          const oldNums = (old.day_numbers || []).map(Number).sort((a, b) => a - b);
          const mapped = oldNums.map((n) => newByDate.get(dateOf.get(n)));
          if (mapped.some((v) => v === undefined)) {
            lostOptionIds.push(old.id); // วันที่ซื้อไว้ถูกลบ/เปลี่ยนวันที่ — ย้ายอัตโนมัติไม่ได้
            continue;
          }
          const target = mapped.sort((a, b) => a - b);
          if (sameSet(oldNums, target)) continue; // เลขวันไม่เปลี่ยน ไม่ต้องย้าย
          const dest = (newOptions || []).find(
            (o) => o.package_id === old.package_id && sameSet((o.day_numbers || []).map(Number).sort((a, b) => a - b), target)
          );
          if (!dest) {
            lostOptionIds.push(old.id);
            continue;
          }
          await supabase.from("orders").update({ day_option_id: dest.id }).eq("day_option_id", old.id);
          await supabase.from("ticket_package_day_options").delete().eq("id", old.id); // ถ้ายังมีออเดอร์ชี้อยู่จะลบไม่ได้ ปล่อยผ่าน
        }
        if (lostOptionIds.length) {
          const { count } = await supabase.from("orders").select("id", { count: "exact", head: true }).in("day_option_id", lostOptionIds).eq("status", "paid");
          if (count) remapWarning = `\n\n⚠️ มี ${count} ออเดอร์ที่ซื้อวันซึ่งถูกลบ/เปลี่ยนวันที่ ระบบย้ายสิทธิ์ให้อัตโนมัติไม่ได้ กรุณาตรวจสอบและแก้ด้วยตนเอง`;
        }
      } catch (remapErr) {
        console.warn("ย้ายสิทธิ์ลูกค้าไม่สำเร็จ", remapErr);
        remapWarning = "\n\n⚠️ ย้ายสิทธิ์ลูกค้าที่ซื้อไปแล้วไม่สำเร็จ กรุณาตรวจสอบออเดอร์ของงานนี้";
      }
    }

    closeEventForm();
    await loadEvents();
    
    // แสดง Pop-up สำเร็จ
    await appAlert((eventId ? "แก้ไขงานสำเร็จเรียบร้อยแล้ว!" : "สร้างงานใหม่สำเร็จเรียบร้อยแล้ว!") + remapWarning, { type: remapWarning ? "error" : "success" });

  } catch (err) {
    eventFormError.textContent = err.message || "เกิดข้อผิดพลาด กรุณาลองใหม่";
    await appAlert("บันทึกไม่สำเร็จ: " + (err.message || "เกิดข้อผิดพลาด"), { type: "error" });
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = "บันทึกงาน";
  }
});

async function loadEvents() {
  const { data, error } = await supabase
    .from("events")
    .select("*, event_days(*), ticket_packages(*)")
    .order("created_at", { ascending: false });

  if (error) {
    eventListWrap.innerHTML = `<p class="error-text">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(error.message)}</p>`;
    return;
  }

  // จำนวนออเดอร์ที่ชำระแล้วของแต่ละงาน (ไว้ดูประกอบการปักหมุดงานขายดี)
  await Promise.all(
    data.map(async (ev) => {
      const { count } = await supabase.from("orders").select("id", { count: "exact", head: true }).eq("event_id", ev.id).eq("status", "paid");
      ev._paidCount = count ?? 0;
    })
  );

  eventListWrap.innerHTML = "";
  eventEmptyState.style.display = data.length === 0 ? "block" : "none";
  // งานที่ปักหมุดไว้แสดงบนสุดของรายการ
  [...data].sort((a, b) => Number(!!b.is_pinned) - Number(!!a.is_pinned)).forEach((ev) => eventListWrap.appendChild(renderEventRow(ev)));
}

const STATUS_LABELS = { upcoming: "กำลังจะถึง", live: "กำลังถ่ายทอดสด", rerun: "รีรัน", ended: "ปิดแล้ว" };

function renderEventRow(ev) {
  const row = document.createElement("div");
  row.className = "session-row";

  const days = (ev.event_days || []).sort((a, b) => a.day_number - b.day_number);
  const dateRange = days.length ? `${days[0].event_date} ถึง ${days[days.length - 1].event_date}` : "ยังไม่กำหนดวัน";
  const prices = (ev.ticket_packages || []).map((p) => Number(p.price));
  const priceLabel = prices.length ? `เริ่มต้น ${Math.min(...prices).toLocaleString("th-TH")}฿` : "ยังไม่ตั้งราคา";

  row.innerHTML = `
    <div style="min-width:0;">
      <div style="font-family:'Prompt',sans-serif; font-weight:600; font-size:15px; margin-bottom:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
        ${escapeHtml(ev.title)}
      </div>
      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
        <span class="muted" style="font-size:12px;">${escapeHtml(dateRange)}</span>
        <span class="muted" style="font-size:12px;">${escapeHtml(priceLabel)}</span>
        <span class="muted" style="font-size:12px;">ขายแล้ว ${Number(ev._paidCount || 0).toLocaleString("th-TH")} ออเดอร์</span>
        ${ev.is_pinned ? `<span style="font-size:11px; font-weight:600; color:#1a1204; background:linear-gradient(135deg,#ffd84a,#ff8a3d); padding:2px 8px; border-radius:10px;">ปักหมุดขายดี</span>` : ""}
      </div>
    </div>
    <div style="display:flex; align-items:center; gap:8px; flex-shrink:0; flex-wrap:wrap;">
      <select class="field-input status-select" style="padding:8px 10px; width:auto;">
        ${Object.entries(STATUS_LABELS).map(([v, l]) => `<option value="${v}" ${ev.status === v ? "selected" : ""}>${l}</option>`).join("")}
      </select>
      <button class="icon-btn ${ev.is_pinned ? "" : "ghost"}" data-action="pin" title="ปักหมุดไว้บนสุดของหน้าแรก พร้อมป้าย ขายดี"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" style="vertical-align:-2px;"><path d="M16 3l5 5-2 1-3 3 .5 4.5-1.5 1.5-3.5-3.5L6 21l-1-1 5.5-5.5L7 11l1.5-1.5L13 10l3-3 1-2z"/></svg> ${ev.is_pinned ? "เลิกปักหมุด" : "ปักหมุด"}</button>
      <button class="icon-btn ghost" data-action="poster">สร้างโปสเตอร์</button>
      <button class="icon-btn ghost" data-action="edit">แก้ไข</button>
      <button class="icon-btn" data-action="delete">ลบ</button>
    </div>
  `;

  // เปลี่ยนสถานะ Event
  row.querySelector(".status-select").addEventListener("change", async (e) => {
    const session = await ensureAuthSession();
    if (!session) return;

    const newStatus = e.target.value;
    const { error } = await supabase.from("events").update({ status: newStatus }).eq("id", ev.id);
    
    if (error) {
      await appAlert("อัปเดตสถานะไม่สำเร็จ: " + error.message, { type: "error" });
      loadEvents();
    } else {
      await appAlert(`เปลี่ยนสถานะงานเป็น "${STATUS_LABELS[newStatus]}" สำเร็จ`, { type: "success" });
      loadEvents();
    }
  });

  row.querySelector('[data-action="pin"]').addEventListener("click", async () => {
    const session = await ensureAuthSession();
    if (!session) return;
    const { error } = await supabase.from("events").update({ is_pinned: !ev.is_pinned }).eq("id", ev.id);
    if (error) {
      const hint = /is_pinned/i.test(error.message) ? "\nยังไม่ได้รัน SQL เพิ่มคอลัมน์ is_pinned (ไฟล์ setup-event-pin.sql) ใน Supabase" : "";
      await appAlert("ปักหมุดไม่สำเร็จ: " + error.message + hint, { type: "error" });
      return;
    }
    loadEvents();
  });

  row.querySelector('[data-action="poster"]').addEventListener("click", () => openPosterMaker(ev));
  row.querySelector('[data-action="edit"]').addEventListener("click", () => openEventForm(ev));

  row.querySelector('[data-action="delete"]').addEventListener("click", async () => {
    const session = await ensureAuthSession();
    if (!session) return;

    const ok = await appConfirm(`ลบงาน "${ev.title}" ใช่หรือไม่?\n(ออเดอร์ที่เกี่ยวข้องจะถูกลบด้วย)`, { danger: true, confirmText: "ลบงานนี้" });
    if (!ok) return;

    const { error } = await supabase.from("events").delete().eq("id", ev.id);
    if (error) {
      await appAlert("ลบงานไม่สำเร็จ: " + error.message, { type: "error" });
    } else {
      await appAlert("ลบงานเรียบร้อยแล้ว", { type: "success" });
      loadEvents();
    }
  });

  return row;
}

// ============================================================
// Orders tab
// ============================================================
const ORDER_STATUS_LABELS = {
  pending_payment: "รอชำระเงิน",
  verifying: "กำลังตรวจสอบสลิป",
  paid: "ชำระเงินสำเร็จ",
  failed: "ตรวจสอบไม่สำเร็จ",
  cancelled: "ยกเลิก",
};

document.getElementById("orderStatusFilter").addEventListener("change", loadOrders);

// ---------- กรองออเดอร์ตามงาน (จำค่าที่เลือกไว้ในเครื่องแอดมิน) ----------
const orderEventFilter = document.getElementById("orderEventFilter");
const ORDER_EVENT_FILTER_KEY = "slo_admin_order_event_filter";
let orderEventOptionsSig = "";

async function loadOrderEventOptions() {
  const { data } = await supabase.from("events").select("id, title").order("created_at", { ascending: false });
  const events = data || [];
  const sig = JSON.stringify(events);
  if (sig === orderEventOptionsSig) return;
  orderEventOptionsSig = sig;

  let saved = orderEventFilter.value;
  if (!saved) {
    try {
      saved = localStorage.getItem(ORDER_EVENT_FILTER_KEY) || "";
    } catch {}
  }
  orderEventFilter.innerHTML =
    `<option value="">ทุกงาน</option>` +
    events.map((ev) => `<option value="${escapeAttr(ev.id)}">${escapeHtml(ev.title)}</option>`).join("");
  orderEventFilter.value = events.some((ev) => String(ev.id) === String(saved)) ? saved : "";
}

orderEventFilter.addEventListener("change", () => {
  try {
    localStorage.setItem(ORDER_EVENT_FILTER_KEY, orderEventFilter.value);
  } catch {}
  lastOrdersSignature = null;
  loadOrders();
});

// ปุ่มรีเฟรชกลม (ข้างช่องค้นหา): โหลดใหม่ทันที หมุนระหว่างโหลด
const orderRefreshBtn = document.getElementById("orderRefreshBtn");
orderRefreshBtn.addEventListener("click", async () => {
  if (orderRefreshBtn.disabled) return;
  orderRefreshBtn.disabled = true;
  orderRefreshBtn.classList.add("is-spinning");
  const scrollY = window.scrollY;
  try {
    await loadOrders({ silent: false });
  } finally {
    orderRefreshBtn.classList.remove("is-spinning");
    orderRefreshBtn.disabled = false;
    window.scrollTo(0, scrollY);
  }
});

const orderSearchInput = document.getElementById("orderSearchInput");
let orderSearchDebounce = null;
orderSearchInput.addEventListener("input", () => {
  clearTimeout(orderSearchDebounce);
  orderSearchDebounce = setTimeout(() => loadOrders(), 300);
});

// ---------- Auto-refresh: poll ออเดอร์ใหม่ทุก 10 วิ เฉพาะตอนเปิด tab นี้อยู่ ----------
const ORDERS_POLL_MS = 10000;
let ordersPollTimer = null;

function startOrdersPolling() {
  if (ordersPollTimer) return; // กันตั้งซ้ำ
  ordersPollTimer = setInterval(() => {
    loadOrders({ silent: true });
  }, ORDERS_POLL_MS);
}

function stopOrdersPolling() {
  if (ordersPollTimer) {
    clearInterval(ordersPollTimer);
    ordersPollTimer = null;
  }
}

let lastOrdersSignature = null;

function slugErrorMessage(error) {
  const m = error.message || "";
  if (/slug/i.test(m) && /(duplicate|unique)/i.test(m)) return "ชื่อลิงก์นี้ถูกใช้กับงานอื่นแล้ว กรุณาตั้งชื่ออื่น";
  if (/slug/i.test(m) && /(column|schema)/i.test(m)) return "ยังไม่ได้รัน SQL เพิ่มคอลัมน์ slug (ไฟล์ setup-event-slug.sql) ใน Supabase";
  return m;
}

async function loadOrders({ silent = false } = {}) {
  const listEl = document.getElementById("adminOrderList");
  const emptyEl = document.getElementById("orderEmptyState");
  const filter = document.getElementById("orderStatusFilter").value;
  const searchTerm = orderSearchInput.value.trim();
  await loadOrderEventOptions();
  const eventFilter = orderEventFilter.value;

  let query = supabase
    .from("orders")
    .select("*, events(title, status, rerun_special_notes, line_group_url, event_days(event_date)), ticket_packages(num_days), ticket_package_day_options(label)")
    .order("created_at", { ascending: false })
    .limit(eventFilter ? 500 : 100);

  if (filter) query = query.eq("status", filter);
  if (eventFilter) query = query.eq("event_id", eventFilter);

  if (searchTerm) {
    const term = searchTerm.replace(/[%,]/g, ""); // กันอักขระที่ไปชนกับ syntax ของ .or()
    query = query.or(
      `order_number.ilike.%${term}%,access_code.ilike.%${term}%,customer_note.ilike.%${term}%`
    );
  }

  const { data, error } = await query;

  if (error) {
    if (!silent) {
      listEl.innerHTML = `<p class="error-text">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(error.message)}</p>`;
    }
    return;
  }

  // ดึงชื่อโค้ดส่วนลดของออเดอร์ที่ใช้โค้ด (แยก query เพื่อไม่ให้หน้าออเดอร์พังถ้าโหลดไม่สำเร็จ)
  const discountCodeById = new Map();
  const discountIds = [...new Set(data.map((o) => o.discount_code_id).filter(Boolean))];
  if (discountIds.length) {
    const { data: codes } = await supabase.from("discount_codes").select("id, code").in("id", discountIds);
    (codes || []).forEach((c) => discountCodeById.set(c.id, c.code));
  }

  // ดึงชื่อ/อีเมลของผู้ซื้อ (ออเดอร์ที่ล็อกอินสั่งเอง) — แยก query เหมือนกัน กันหน้าออเดอร์พังถ้าโหลดไม่สำเร็จ
  const profileById = new Map();
  const userIds = [...new Set(data.map((o) => o.user_id).filter(Boolean))];
  if (userIds.length) {
    const { data: profiles } = await supabase.from("profiles").select("id, display_name, email").in("id", userIds);
    (profiles || []).forEach((p) => profileById.set(p.id, p));
  }

  // รีเฟรชอัตโนมัติ (silent): ถ้าข้อมูลเหมือนเดิมทุกอย่าง ไม่ต้องวาดใหม่เลย หน้าจะนิ่ง ไม่กระตุก
  const signature = JSON.stringify([data, [...discountCodeById], [...profileById]]);
  if (silent && signature === lastOrdersSignature) return;
  lastOrdersSignature = signature;

  // สร้างแถวทั้งหมดให้เสร็จก่อน แล้วสลับเข้าไปทีเดียว (เดิมล้างลิสต์ก่อนแล้วค่อยรอโหลด ทำให้หน้าสั้นลงชั่วคราวและเด้งขึ้นบน)
  const scrollY = window.scrollY;
  const fragment = document.createDocumentFragment();
  data.forEach((order) => fragment.appendChild(renderOrderRow(order, discountCodeById, profileById)));
  listEl.replaceChildren(fragment);

  emptyEl.style.display = data.length === 0 ? "block" : "none";
  emptyEl.textContent = searchTerm ? "ไม่พบออเดอร์ที่ตรงกับคำค้นหา" : eventFilter ? "ยังไม่มีออเดอร์ของงานนี้ในหมวดนี้" : "ไม่มีออเดอร์ในหมวดนี้";

  // คงตำแหน่งที่ผู้ใช้เลื่อนดูอยู่ (ทั้งทันทีและหลังเบราว์เซอร์จัดเลย์เอาต์เสร็จ กันมือถือดีดกลับ)
  if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
  requestAnimationFrame(() => {
    if (Math.abs(window.scrollY - scrollY) > 2) window.scrollTo(0, scrollY);
  });
}

function renderOrderRow(order, discountCodeById = new Map(), profileById = new Map()) {
  const row = document.createElement("div");
  row.className = "session-row";
  row.style.alignItems = "flex-start";

  const created = new Date(order.created_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });

  // บรรทัดที่ 3: "ซื้อโดย ..." แล้วตามด้วย "ใช้โค้ดส่วนลด ..." (ถ้ามี)
  // - มี user_id = ลูกค้าสั่งผ่านเว็บ -> แสดงชื่อ + อีเมล
  // - ไม่มี user_id = แอดมินออกรหัสให้เองผ่านระบบออกรหัส -> "ซื้อผ่าน Line"
  let buyerText;
  if (order.user_id) {
    const profile = profileById.get(order.user_id);
    const name = (profile?.display_name || "").trim();
    const email = (profile?.email || "").trim();
    if (name && email) buyerText = `ซื้อโดย ${escapeHtml(name)} (${escapeHtml(email)})`;
    else if (name || email) buyerText = `ซื้อโดย ${escapeHtml(name || email)}`;
    else buyerText = "ซื้อโดย (ไม่พบข้อมูลสมาชิก)";
  } else if (order.guest_token) {
    // สั่งผ่านเว็บแบบไม่สมัครสมาชิก (ชื่อ/LINE ID ที่กรอกอยู่ในช่อง customer_note ที่แสดงด้านบน)
    buyerText = "ซื้อผ่านเว็บ (ไม่สมัครสมาชิก)";
  } else {
    buyerText = "ซื้อผ่าน Line";
  }

  const usedDiscountCode = order.discount_code_id ? discountCodeById.get(order.discount_code_id) : null;
  const discountAmountNum = Number(order.discount_amount || 0);
  const hasDiscount = !!order.discount_code_id || discountAmountNum > 0;
  const discountText = hasDiscount
    ? ` · <span style="color:var(--amber);">${svgIcon("tag", 13, 2, "vertical-align:-2px; margin-right:4px")}ใช้โค้ดส่วนลด <strong style="letter-spacing:0.05em;">${escapeHtml(usedDiscountCode || "(โค้ดถูกลบแล้ว)")}</strong>${discountAmountNum > 0 ? ` · ลด ${discountAmountNum.toLocaleString("th-TH")}฿` : ""}</span>`
    : "";
  const discountLine = `<div style="margin-top:6px; font-size:12.5px;" class="muted">${buyerText}${discountText}</div>`;

  row.innerHTML = `
    <div style="min-width:0;">
      <div style="font-family:'Prompt',sans-serif; font-weight:600; font-size:14.5px; margin-bottom:6px;">
        ${escapeHtml(order.order_number)} — ${escapeHtml(order.events?.title || "-")}
      </div>
      <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; font-size:12px;" class="muted">
        <span>${order.ticket_packages?.num_days || "-"} วัน (${escapeHtml(order.ticket_package_day_options?.label || "-")})</span>
        <span>${Number(order.amount).toLocaleString("th-TH")}฿</span>
        <span>${created}</span>
        ${order.access_code ? `<span class="pin-chip">${escapeHtml(order.access_code)}</span>` : ""}
        ${order.customer_note ? `<span>${svgIcon("user", 13, 2, "vertical-align:-2px; margin-right:4px")}${escapeHtml(order.customer_note)}</span>` : ""}
      </div>
      ${discountLine}
      ${order.status === "failed" && order.verification_reason ? `<p class="error-text" style="margin:6px 0 0;">${escapeHtml(order.verification_reason)}</p>` : ""}
    </div>
    <div style="display:flex; align-items:center; gap:8px; flex-shrink:0; flex-wrap:wrap;">
      <span class="status-pill status-${escapeHtml(order.status)}" style="font-size:12.5px;">${ORDER_STATUS_LABELS[order.status] || order.status}</span>
      ${order.slip_image_url ? `<button class="icon-btn ghost" data-action="view-slip">ดูสลิป</button>` : `<button class="icon-btn ghost" data-action="attach-slip">เพิ่มสลิป</button>`}
      ${order.access_code ? `<button class="icon-btn ghost" data-action="copy-message">คัดลอกข้อความ</button>` : ""}
      ${order.status !== "paid" && order.status !== "cancelled" ? `<button class="icon-btn" data-action="manual-approve" style="border-color:#46c882; color:#46c882;">อนุมัติด้วยมือ</button>` : ""}
      <button class="icon-btn ghost" data-action="delete-order" style="border-color:var(--crimson); color:var(--crimson);">ลบ</button>
    </div>
  `;

  const copyMessageBtn = row.querySelector('[data-action="copy-message"]');
  if (copyMessageBtn) {
    copyMessageBtn.addEventListener("click", async () => {
      const lines = await buildCustomerMessageLines({
        eventTitle: order.events?.title || "-",
        eventDateLabel: formatEventDateLabel(order.events?.event_days),
        packageNumDays: order.ticket_packages?.num_days || "-",
        dayOptionLabel: order.ticket_package_day_options?.label || "-",
        accessCode: order.access_code,
        expiresAt: order.access_code_expires_at,
        eventStatus: order.events?.status,
        rerunSpecialNotes: order.events?.rerun_special_notes,
        lineGroupUrl: order.events?.line_group_url,
      });
      manualResultText.value = lines.join("\n");
      manualResultOverlay.style.display = "flex";
    });
  }

  const attachSlipBtn = row.querySelector('[data-action="attach-slip"]');
  if (attachSlipBtn) {
    attachSlipBtn.addEventListener("click", () => openAttachSlipPicker(order, attachSlipBtn));
  }

  const slipBtn = row.querySelector('[data-action="view-slip"]');
  if (slipBtn) {
    slipBtn.addEventListener("click", async () => {
      const originalText = slipBtn.textContent;
      slipBtn.disabled = true;
      slipBtn.textContent = "กำลังโหลด...";

      const { data, error } = await supabase.storage.from("payment-slips").createSignedUrl(order.slip_image_url, 120);

      slipBtn.disabled = false;
      slipBtn.textContent = originalText;

      if (error || !data?.signedUrl) {
        await appAlert("เปิดรูปสลิปไม่สำเร็จ: " + (error?.message || "ไม่พบไฟล์ในระบบ"), { type: "error" });
        return;
      }

      showSlipModal(data.signedUrl);
    });
  }

  const approveBtn = row.querySelector('[data-action="manual-approve"]');
  if (approveBtn) {
    approveBtn.addEventListener("click", async () => {
      const session = await ensureAuthSession();
      if (!session) return;

      const ok = await appConfirm(
        `ยืนยันว่าตรวจสลิปของออเดอร์ ${order.order_number} ด้วยตาแล้วว่าเป็นสลิปจริง\nและต้องการออกรหัสเข้าชมให้ลูกค้าใช่หรือไม่?`,
        { confirmText: "อนุมัติ" }
      );
      if (!ok) return;

      approveBtn.disabled = true;
      approveBtn.textContent = "กำลังอนุมัติ...";

      let body;
      try {
        const res = await fetch(`${FUNCTIONS_URL}/admin-approve-order`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ orderId: order.id }),
        });
        body = await res.json();
        if (!res.ok || !body.success) throw new Error(body.detail || body.error || "อนุมัติไม่สำเร็จ");
      } catch (err) {
        await appAlert("อนุมัติไม่สำเร็จ: " + err.message, { type: "error" });
        approveBtn.disabled = false;
        approveBtn.textContent = "อนุมัติด้วยมือ";
        return;
      }

      await appAlert(`ออกรหัสเข้าชมให้ลูกค้าสำเร็จแล้ว!\nรหัสเข้าชมคือ: ${body.access_code}`, { type: "success" });
      loadOrders();
    });
  }

  const deleteBtn = row.querySelector('[data-action="delete-order"]');
  deleteBtn.addEventListener("click", async () => {
    const session = await ensureAuthSession();
    if (!session) return;

    const warning =
      order.status === "paid"
        ? `คำเตือน: ออเดอร์นี้จ่ายเงินแล้วและมีรหัสเข้าชม ${order.access_code} อยู่\nลบแล้วลูกค้าจะดูไม่ได้อีกเลย\nยืนยันลบ ${order.order_number} ใช่หรือไม่?`
        : `ยืนยันลบออเดอร์ ${order.order_number} ใช่หรือไม่?\n(ลบแล้วกู้คืนไม่ได้)`;
    const ok = await appConfirm(warning, { danger: true, confirmText: "ลบออเดอร์นี้" });
    if (!ok) return;

    deleteBtn.disabled = true;
    const { error } = await supabase.from("orders").delete().eq("id", order.id);
    if (error) {
      await appAlert("ลบไม่สำเร็จ: " + error.message, { type: "error" });
      deleteBtn.disabled = false;
      return;
    }
    await appAlert(`ลบออเดอร์ ${order.order_number} เรียบร้อยแล้ว`, { type: "success" });
    loadOrders();
  });

  return row;
}

// ---------- แนบ/เปลี่ยนสลิปให้ออเดอร์ที่มีอยู่แล้ว (สำหรับสลิปมีปัญหา หรือออเดอร์ไลน์ที่ยังไม่ได้แนบ) ----------
let attachSlipInput = null;

function ensureAttachSlipInput() {
  if (attachSlipInput) return attachSlipInput;
  attachSlipInput = document.createElement("input");
  attachSlipInput.type = "file";
  attachSlipInput.accept = "image/*";
  attachSlipInput.style.display = "none";
  document.body.appendChild(attachSlipInput);
  return attachSlipInput;
}

function openAttachSlipPicker(order, triggerBtn) {
  const input = ensureAttachSlipInput();
  input.value = "";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;

    const originalText = triggerBtn.textContent;
    triggerBtn.disabled = true;
    triggerBtn.textContent = "กำลังอัปโหลด...";

    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `manual/${order.id}-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("payment-slips").upload(path, file, { upsert: false });
      if (uploadError) throw new Error(uploadError.message);

      const { error: updateError } = await supabase.from("orders").update({ slip_image_url: path }).eq("id", order.id);
      if (updateError) throw new Error(updateError.message);

      await appAlert("แนบสลิปเรียบร้อยแล้ว", { type: "success" });
      loadOrders();
    } catch (err) {
      await appAlert("แนบสลิปไม่สำเร็จ: " + err.message, { type: "error" });
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalText;
    }
  };
  input.click();
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, "&quot;");
}

// ============================================================
// ออกรหัสไลน์ (Manual order — แอดมินตรวจสลิปเองผ่านแชท)
// ============================================================
const manualEventSelect = document.getElementById("manualEventSelect");
const manualPackageSelect = document.getElementById("manualPackageSelect");
const manualDayOptionSelect = document.getElementById("manualDayOptionSelect");
const manualCustomerNote = document.getElementById("manualCustomerNote");
const manualSlipFile = document.getElementById("manualSlipFile");
const manualSlipPreview = document.getElementById("manualSlipPreview");
const manualOrderForm = document.getElementById("manualOrderForm");
const manualOrderError = document.getElementById("manualOrderError");
const manualOrderSubmitBtn = document.getElementById("manualOrderSubmitBtn");

const manualResultOverlay = document.getElementById("manualResultOverlay");
const manualResultText = document.getElementById("manualResultText");
const manualResultCloseBtn = document.getElementById("manualResultCloseBtn");
const manualResultCopyBtn = document.getElementById("manualResultCopyBtn");

let manualEventsCache = [];

manualSlipFile.addEventListener("change", () => {
  const file = manualSlipFile.files[0];
  if (!file) return;
  manualSlipPreview.src = URL.createObjectURL(file);
  manualSlipPreview.style.display = "block";
});

async function loadManualEventOptions() {
  manualOrderError.textContent = "";
  const { data, error } = await supabase
    .from("events")
    .select("id, title, status, event_days(day_number, event_date), ticket_packages(id, num_days, price, ticket_package_day_options(id, day_numbers, label))")
    .order("created_at", { ascending: false });

  if (error) {
    manualOrderError.textContent = "โหลดรายการงานไม่สำเร็จ: " + error.message;
    return;
  }

  manualEventsCache = data || [];

  manualEventSelect.innerHTML =
    `<option value="">-- เลือกงาน --</option>` +
    manualEventsCache.map((ev) => `<option value="${escapeAttr(ev.id)}">${escapeHtml(ev.title)}</option>`).join("");

  manualPackageSelect.innerHTML = `<option value="">-- เลือกงานก่อน --</option>`;
  manualPackageSelect.disabled = true;
  manualDayOptionSelect.innerHTML = `<option value="">-- เลือกแพ็กเกจก่อน --</option>`;
  manualDayOptionSelect.disabled = true;
}

manualEventSelect.addEventListener("change", () => {
  const ev = manualEventsCache.find((e) => e.id === manualEventSelect.value);
  manualDayOptionSelect.innerHTML = `<option value="">-- เลือกแพ็กเกจก่อน --</option>`;
  manualDayOptionSelect.disabled = true;

  if (!ev || !ev.ticket_packages?.length) {
    manualPackageSelect.innerHTML = `<option value="">-- งานนี้ยังไม่มีแพ็กเกจ --</option>`;
    manualPackageSelect.disabled = true;
    return;
  }

  manualPackageSelect.innerHTML =
    `<option value="">-- เลือกแพ็กเกจ --</option>` +
    ev.ticket_packages
      .map((p) => `<option value="${escapeAttr(p.id)}">${p.num_days} วัน — ${Number(p.price).toLocaleString("th-TH")}฿</option>`)
      .join("");
  manualPackageSelect.disabled = false;
});

manualPackageSelect.addEventListener("change", () => {
  const ev = manualEventsCache.find((e) => e.id === manualEventSelect.value);
  const pkg = ev?.ticket_packages?.find((p) => p.id === manualPackageSelect.value);

  if (!pkg || !pkg.ticket_package_day_options?.length) {
    manualDayOptionSelect.innerHTML = `<option value="">-- ไม่มีตัวเลือกรอบวัน --</option>`;
    manualDayOptionSelect.disabled = true;
    return;
  }

  manualDayOptionSelect.innerHTML =
    `<option value="">-- เลือกรอบวันที่ --</option>` +
    pkg.ticket_package_day_options
      .map((opt) => `<option value="${escapeAttr(opt.id)}">${escapeHtml(opt.label)}</option>`)
      .join("");
  manualDayOptionSelect.disabled = false;
});

manualOrderForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  manualOrderError.textContent = "";

  const session = await ensureAuthSession();
  if (!session) return;

  const eventId = manualEventSelect.value;
  const packageId = manualPackageSelect.value;
  const dayOptionId = manualDayOptionSelect.value;

  if (!eventId || !packageId || !dayOptionId) {
    manualOrderError.textContent = "กรุณาเลือกงาน/แพ็กเกจ/รอบวันที่ให้ครบ";
    return;
  }

  manualOrderSubmitBtn.disabled = true;
  manualOrderSubmitBtn.textContent = "กำลังออกรหัส...";

  let body;
  try {
    const res = await fetch(`${FUNCTIONS_URL}/admin-issue-manual-code`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        eventId,
        packageId,
        dayOptionId,
        customerNote: manualCustomerNote.value.trim() || null,
      }),
    });
    body = await res.json();
    if (!res.ok || !body.success) throw new Error(body.detail || body.error || "ออกรหัสไม่สำเร็จ");
  } catch (err) {
    manualOrderError.textContent = err.message;
    manualOrderSubmitBtn.disabled = false;
    manualOrderSubmitBtn.textContent = "ออกรหัส";
    return;
  }

  manualOrderSubmitBtn.disabled = false;
  manualOrderSubmitBtn.textContent = "ออกรหัส";

  // แนบสลิปเก็บไว้อ้างอิง (ถ้าแอดมินเลือกไฟล์ไว้) — ไม่บังคับ ถ้าอัปโหลดพลาดก็ไม่ทำให้การออกรหัสที่สำเร็จแล้วเสียหาย
  const slipFile = manualSlipFile.files[0];
  if (slipFile && body.orderId) {
    try {
      const ext = slipFile.name.split(".").pop() || "jpg";
      const path = `manual/${body.orderId}-${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("payment-slips").upload(path, slipFile, { upsert: false });
      if (!uploadError) {
        await supabase.from("orders").update({ slip_image_url: path }).eq("id", body.orderId);
      }
    } catch {
      // ไม่ต้องแจ้ง error ผู้ใช้ เพราะรหัสออกสำเร็จไปแล้ว การแนบสลิปเป็นแค่ของเสริมไว้อ้างอิง
    }
  }

  await showManualResult(body, eventId);

  manualOrderForm.reset();
  manualSlipPreview.style.display = "none";
  manualPackageSelect.innerHTML = `<option value="">-- เลือกงานก่อน --</option>`;
  manualPackageSelect.disabled = true;
  manualDayOptionSelect.innerHTML = `<option value="">-- เลือกแพ็กเกจก่อน --</option>`;
  manualDayOptionSelect.disabled = true;
});

// ---------- สร้างข้อความส่งลูกค้า (ใช้ร่วมกันทั้งออกรหัสไลน์ และปุ่มคัดลอกในหน้าออเดอร์) ----------
async function buildCustomerMessageLines({
  eventTitle,
  eventDateLabel,
  packageNumDays,
  dayOptionLabel,
  accessCode,
  expiresAt,
  eventStatus,
  rerunSpecialNotes,
  lineGroupUrl,
}) {
  const watchUrl = `${window.location.origin}/watch?code=${accessCode}`;
  const expiresLabel = new Date(expiresAt).toLocaleDateString("th-TH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const isRerun = eventStatus === "rerun";

  const lines = [
    `🎫 STAR LIVE OFFICIAL`,
    ``,
    `คอนเสิร์ต: ${eventTitle}`,
    `วันที่จัดงาน: ${eventDateLabel || "-"}`,
    `แพ็กเกจ: ${packageNumDays} วัน (${dayOptionLabel})`,
    ``,
    `รหัสเข้าชม: ${accessCode}`,
    isRerun
      ? `ลิงก์เข้าชม (ใช้ดูรีรัน): ${watchUrl}`
      : `ลิงก์เข้าชม (ใช้ดูได้ทั้งถ่ายทอดสดและรีรัน): ${watchUrl}`,
    ``,
    `📅 ใช้งานได้ถึงวันที่: ${expiresLabel}`,
  ];

  if (isRerun) {
    // งานที่เป็นรีรันแล้ว: ไม่ชวน LINE OpenChat อีก โชว์รายละเอียดพิเศษของงานนั้นแทน (ถ้าตั้งไว้)
    const notes = rerunSpecialNotes?.trim();
    if (notes) {
      lines.push(``);
      lines.push(notes);
    }
  } else {
    // ดึงลิงก์ LINE OpenChat ตัวเดียวกับที่บันทึกไว้ในหน้าตั้งค่า (หมวดช่องทางติดต่อ & โซเชียล)
    const { data: settings } = await supabase
      .from("app_settings")
      .select("line_openchat_url, line_openchat_message")
      .eq("id", 1)
      .maybeSingle();

    // กลุ่มของงานนั้นก่อน ถ้าไม่ได้ตั้งไว้ใช้กลุ่มรวมจากหน้าตั้งค่า
    const groupUrl = lineGroupUrl || settings?.line_openchat_url;
    if (groupUrl) {
      lines.push(``);
      lines.push(settings?.line_openchat_message?.trim() || `เข้าร่วม LINE OpenChat เพื่อรับข่าวสารและอัปเดตล่าสุดจากเรา`);
      lines.push(groupUrl);
    }
  }

  lines.push(``);
  lines.push(`ขอบคุณที่อุดหนุน STAR LIVE OFFICIAL ครับ 💛`);

  return lines;
}

function formatEventDateLabel(eventDays) {
  const dates = (eventDays || []).map((d) => d.event_date).filter(Boolean).sort();
  if (!dates.length) return "";
  return dates.length === 1 ? dates[0] : `${dates[0]} ถึง ${dates[dates.length - 1]}`;
}

async function showManualResult(result, eventId) {
  let eventStatus = null;
  let rerunSpecialNotes = null;
  let lineGroupUrl = null;
  if (eventId) {
    const { data: ev } = await supabase.from("events").select("status, rerun_special_notes, line_group_url").eq("id", eventId).maybeSingle();
    eventStatus = ev?.status;
    rerunSpecialNotes = ev?.rerun_special_notes;
    lineGroupUrl = ev?.line_group_url;
  }

  const lines = await buildCustomerMessageLines({
    eventTitle: result.event_title,
    eventDateLabel: result.event_date_label,
    packageNumDays: result.package_num_days,
    dayOptionLabel: result.day_option_label,
    accessCode: result.access_code,
    expiresAt: result.access_code_expires_at,
    eventStatus,
    rerunSpecialNotes,
  });

  manualResultText.value = lines.join("\n");
  manualResultOverlay.style.display = "flex";
}

manualResultCloseBtn.addEventListener("click", () => {
  manualResultOverlay.style.display = "none";
});
manualResultOverlay.addEventListener("click", (e) => {
  if (e.target === manualResultOverlay) manualResultOverlay.style.display = "none";
});
manualResultCopyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(manualResultText.value);
  } catch {
    manualResultText.select();
    document.execCommand("copy");
  }
  const original = manualResultCopyBtn.textContent;
  manualResultCopyBtn.textContent = "คัดลอกแล้ว!";
  setTimeout(() => (manualResultCopyBtn.textContent = original), 1500);
});

// ============================================================
// กำลังดูอยู่ตอนนี้ (Live viewers — อิงจาก viewing_sessions ที่ heartbeat จริง)
// ============================================================
const LIVE_VIEWERS_POLL_MS = 10000;
const MAX_DEVICES_PER_CODE = 2; // 1 รหัสดูพร้อมกันได้กี่เครื่อง (ต้องตรงกับ verify-access-code)
const HEARTBEAT_TIMEOUT_SECONDS = 30; // ต้องตรงกับค่าใน Edge Function verify-access-code/heartbeat
const VIEW_START_STORAGE_KEY = "slo_admin_view_starts";
let liveViewersPollTimer = null;
let liveViewersTickTimer = null;

function startLiveViewersPolling() {
  if (!liveViewersPollTimer) {
    liveViewersPollTimer = setInterval(() => loadLiveViewers({ silent: true }), LIVE_VIEWERS_POLL_MS);
  }
  // เดินนาฬิกาทุก 1 วินาที เพื่อให้ตัวเลข "ดูแล้ว.." และ "อัปเดตเมื่อ.." ขยับเองระหว่างรอ poll รอบถัดไป
  if (!liveViewersTickTimer) {
    liveViewersTickTimer = setInterval(tickLiveViewerTimes, 1000);
  }
}

function stopLiveViewersPolling() {
  if (liveViewersPollTimer) {
    clearInterval(liveViewersPollTimer);
    liveViewersPollTimer = null;
  }
  if (liveViewersTickTimer) {
    clearInterval(liveViewersTickTimer);
    liveViewersTickTimer = null;
  }
}

// ---------- เวลาเริ่มดู ----------
// ปกติจะอ่านจากคอลัมน์ started_at ของตาราง viewing_sessions (ดู SQL ที่แนบให้)
// ถ้ายังไม่ได้เพิ่มคอลัมน์ จะ fallback มาจำเวลาที่แอดมินเห็น session_token นี้ครั้งแรกไว้ใน localStorage แทน
function readViewStarts() {
  try {
    return JSON.parse(localStorage.getItem(VIEW_START_STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function resolveViewStart(session) {
  const raw = session.started_at || session.session_started_at || session.created_at;
  if (raw) {
    const ms = new Date(raw).getTime();
    if (!isNaN(ms)) return { ms, exact: true };
  }

  // fallback: ผูกกับ session_token — กรอกรหัสใหม่ = token ใหม่ = เริ่มนับใหม่
  const key = `${session.order_id || session.id}:${session.session_token || ""}`;
  const store = readViewStarts();
  const now = Date.now();

  if (!store[key]) store[key] = now;

  // ล้างของเก่าเกิน 24 ชม. กัน localStorage บวม
  for (const k of Object.keys(store)) {
    if (now - store[k] > 24 * 60 * 60 * 1000) delete store[k];
  }
  try {
    localStorage.setItem(VIEW_START_STORAGE_KEY, JSON.stringify(store));
  } catch {}

  return { ms: store[key], exact: false };
}

function formatWatchedLabel(startMs, exact) {
  const totalSeconds = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const prefix = exact ? "" : "≈";

  if (totalSeconds < 60) return `${prefix}ดูแล้วไม่ถึง 1 นาที`;
  if (hours === 0) return `${prefix}ดูแล้ว ${minutes} นาที`;
  return `${prefix}ดูแล้ว ${hours} ชม. ${minutes} นาที`;
}

function formatLastSeenLabel(lastSeenMs) {
  const seconds = Math.max(0, Math.floor((Date.now() - lastSeenMs) / 1000));
  if (seconds < 5) return "อัปเดตเมื่อครู่นี้";
  return `อัปเดตเมื่อ ${seconds} วินาทีที่แล้ว`;
}

// อัปเดตเฉพาะตัวเลขเวลาในแถวที่ render ไว้แล้ว (ไม่ยิง request ใหม่)
function tickLiveViewerTimes() {
  document.querySelectorAll("[data-watched-start]").forEach((el) => {
    el.textContent = formatWatchedLabel(Number(el.dataset.watchedStart), el.dataset.watchedExact === "1");
  });
  document.querySelectorAll("[data-last-seen]").forEach((el) => {
    el.textContent = formatLastSeenLabel(Number(el.dataset.lastSeen));
  });
}

async function loadLiveViewers({ silent = false } = {}) {
  const countEl = document.getElementById("liveViewerCount");
  const listEl = document.getElementById("liveViewerList");
  const emptyEl = document.getElementById("liveViewerEmptyState");

  const cutoff = new Date(Date.now() - HEARTBEAT_TIMEOUT_SECONDS * 1000).toISOString();

  const { data, error } = await supabase
    .from("viewing_sessions")
    .select("*, orders(order_number, access_code, events(title, event_days(day_number, event_date)))")
    .gte("last_seen_at", cutoff)
    .order("last_seen_at", { ascending: false });

  if (error) {
    if (!silent) {
      listEl.innerHTML = `<p class="error-text">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(error.message)}</p>`;
    }
    return;
  }

  const sessions = data || [];
  countEl.textContent = sessions.length; // จำนวนเครื่องที่กำลังดู

  listEl.innerHTML = "";
  emptyEl.style.display = sessions.length === 0 ? "block" : "none";

  // รวมเป็น 1 การ์ดต่อ 1 รหัส แล้วแสดง "n/2 เครื่อง" ว่าใช้ไปกี่เครื่องจากที่ได้
  const byOrder = new Map();
  sessions.forEach((s) => {
    const key = s.order_id || s.id;
    if (!byOrder.has(key)) byOrder.set(key, []);
    byOrder.get(key).push(s);
  });

  byOrder.forEach((list) => {
    const first = list[0];
    const full = list.length >= MAX_DEVICES_PER_CODE;

    const deviceLines = list
      .map((s, i) => {
        const lastSeenMs = new Date(s.last_seen_at).getTime();
        const start = resolveViewStart(s);
        const matchedDay = s.orders?.events?.event_days?.find((d) => d.day_number === s.day_number);
        const dayLabel = formatDayLabel(matchedDay?.event_date, s.day_number);
        return `
        <div style="font-size:12px; margin-top:4px; display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          <span class="muted">เครื่อง ${i + 1}</span>
          <span class="muted">${dayLabel}</span>
          <span style="color:#46c882;" data-watched-start="${start.ms}" data-watched-exact="${start.exact ? 1 : 0}">${formatWatchedLabel(start.ms, start.exact)}</span>
          <span class="muted" data-last-seen="${lastSeenMs}">${formatLastSeenLabel(lastSeenMs)}</span>
        </div>`;
      })
      .join("");

    const row = document.createElement("div");
    row.className = "session-row";
    row.innerHTML = `
      <div style="min-width:0;">
        <div style="font-family:'Prompt',sans-serif; font-weight:600; font-size:14.5px; margin-bottom:4px;">
          ${escapeHtml(first.orders?.events?.title || "-")}
        </div>
        <div class="muted" style="font-size:12px;">
          ${escapeHtml(first.orders?.order_number || "-")} · รหัส ${escapeHtml(first.orders?.access_code || "-")}
        </div>
        ${deviceLines}
      </div>
      <span class="status-pill" style="color:${full ? "var(--amber)" : "#46c882"}; font-size:12.5px; flex-shrink:0;" title="ใช้ไป ${list.length} จาก ${MAX_DEVICES_PER_CODE} เครื่อง">${svgDot(9)}${list.length}/${MAX_DEVICES_PER_CODE} เครื่อง</span>
    `;
    listEl.appendChild(row);
  });
}

// ============================================================
// สรุปยอด (รวมยอดแต่ละงาน + จำนวนลูกค้า)
// ============================================================
document.getElementById("summaryRangeSelect").addEventListener("change", loadSummary);
document.getElementById("summaryRefreshBtn").addEventListener("click", () => loadSummary());

// นับ "คน" ให้ใกล้ความจริงที่สุด: ลูกค้าที่ล็อกอินนับจาก user_id,
// ส่วนออเดอร์ที่แอดมินออกรหัสเองผ่านไลน์ (ไม่มี user_id) นับจากชื่อ/ข้อมูลลูกค้าที่บันทึกไว้
function customerKeyOf(order) {
  if (order.user_id) return `u:${order.user_id}`;
  const note = (order.customer_note || "").trim().toLowerCase();
  if (note) return `n:${note}`;
  return `o:${order.id}`; // ไม่มีข้อมูลอะไรเลย ถือเป็นคนละคน
}

function summaryRangeStartISO() {
  const value = document.getElementById("summaryRangeSelect").value;
  if (value === "all") return null;
  if (value === "today") {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }
  return new Date(Date.now() - Number(value) * 24 * 60 * 60 * 1000).toISOString();
}

async function loadSummary() {
  const listEl = document.getElementById("summaryEventList");
  const emptyEl = document.getElementById("summaryEmptyState");

  let query = supabase
    .from("orders")
    .select("id, amount, user_id, customer_note, event_id, created_at, events(title)")
    .eq("status", "paid")
    .limit(5000);

  const since = summaryRangeStartISO();
  if (since) query = query.gte("created_at", since);

  const { data, error } = await query;

  if (error) {
    listEl.innerHTML = `<p class="error-text">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(error.message)}</p>`;
    return;
  }

  const orders = data || [];

  // รวมยอดแยกตามงาน
  const byEvent = new Map();
  const allCustomers = new Set();
  let grandRevenue = 0;

  orders.forEach((o) => {
    const key = o.event_id || "unknown";
    if (!byEvent.has(key)) {
      byEvent.set(key, {
        title: o.events?.title || "(ไม่พบชื่องาน)",
        revenue: 0,
        orders: 0,
        customers: new Set(),
      });
    }
    const bucket = byEvent.get(key);
    const amount = Number(o.amount) || 0;

    bucket.revenue += amount;
    bucket.orders += 1;
    bucket.customers.add(customerKeyOf(o));

    grandRevenue += amount;
    allCustomers.add(customerKeyOf(o));
  });

  document.getElementById("summaryTotalRevenue").textContent = `${grandRevenue.toLocaleString("th-TH")}฿`;
  document.getElementById("summaryTotalCustomers").textContent = allCustomers.size.toLocaleString("th-TH");
  document.getElementById("summaryTotalOrders").textContent = orders.length.toLocaleString("th-TH");

  const rows = [...byEvent.values()].sort((a, b) => b.revenue - a.revenue);

  listEl.innerHTML = "";
  emptyEl.style.display = rows.length === 0 ? "block" : "none";

  rows.forEach((ev) => {
    const row = document.createElement("div");
    row.className = "session-row";
    row.innerHTML = `
      <div style="min-width:0;">
        <div style="font-family:'Prompt',sans-serif; font-weight:600; font-size:14.5px; margin-bottom:4px;">
          ${escapeHtml(ev.title)}
        </div>
        <div class="muted" style="font-size:12px;">
          ลูกค้า ${ev.customers.size.toLocaleString("th-TH")} คน · ขายได้ ${ev.orders.toLocaleString("th-TH")} บัตร
        </div>
      </div>
      <span class="display" style="color:var(--amber); font-weight:800; font-size:17px; flex-shrink:0;">
        ${ev.revenue.toLocaleString("th-TH")}฿
      </span>
    `;
    listEl.appendChild(row);
  });
}

// ============================================================
// โค้ดส่วนลด (Discount codes)
// ============================================================
const DISCOUNT_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

const discountForm = document.getElementById("discountForm");
const discountCodeCreateInput = document.getElementById("discountCodeCreateInput");
const discountTypeSelect = document.getElementById("discountTypeSelect");
const discountValueInput = document.getElementById("discountValueInput");
const discountValueLabel = document.getElementById("discountValueLabel");
const discountMaxUsesInput = document.getElementById("discountMaxUsesInput");
const discountFormError = document.getElementById("discountFormError");
const createDiscountBtn = document.getElementById("createDiscountBtn");
const randomDiscountCodeBtn = document.getElementById("randomDiscountCodeBtn");
const randomDiscountLengthSelect = document.getElementById("randomDiscountLengthSelect");
const discountEventSelect = document.getElementById("discountEventSelect");
const discountExpiresInput = document.getElementById("discountExpiresInput");
const discountStartsInput = document.getElementById("discountStartsInput");

discountCodeCreateInput.addEventListener("input", () => {
  discountCodeCreateInput.value = discountCodeCreateInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
});

discountTypeSelect.addEventListener("change", () => {
  discountValueLabel.textContent = discountTypeSelect.value === "percent" ? "ลดกี่เปอร์เซ็นต์ (%)" : "ลดกี่บาท";
  discountValueInput.placeholder = discountTypeSelect.value === "percent" ? "เช่น 10" : "เช่น 50";
});

randomDiscountCodeBtn.addEventListener("click", () => {
  // สุ่มได้ 6–10 ตัว ตามที่เลือกในช่องข้างปุ่ม
  const len = Math.min(10, Math.max(6, Number(randomDiscountLengthSelect.value) || 6));
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < len; i++) code += DISCOUNT_CHARSET[bytes[i] % DISCOUNT_CHARSET.length];
  discountCodeCreateInput.value = code;
});

discountForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  discountFormError.textContent = "";

  const session = await ensureAuthSession();
  if (!session) return;

  const code = discountCodeCreateInput.value.trim();
  const discountType = discountTypeSelect.value;
  const discountValue = Number(discountValueInput.value);
  const maxUses = Number(discountMaxUsesInput.value);

  if (!/^[A-Z0-9]{6,}$/.test(code)) {
    discountFormError.textContent = "โค้ดต้องมีอย่างน้อย 6 ตัว เป็นตัวเลขหรือตัวอักษรพิมพ์ใหญ่เท่านั้น";
    return;
  }
  if (!discountValue || discountValue <= 0) {
    discountFormError.textContent = "กรุณากรอกจำนวนส่วนลดให้ถูกต้อง";
    return;
  }
  if (discountType === "percent" && discountValue > 100) {
    discountFormError.textContent = "ลดเป็นเปอร์เซ็นต์ต้องไม่เกิน 100%";
    return;
  }
  if (!maxUses || maxUses <= 0) {
    discountFormError.textContent = "กรุณากรอกจำนวนสิทธิ์ให้ถูกต้อง";
    return;
  }

  // วันหมดอายุ: ใช้ได้ถึงสิ้นวันที่เลือก (23:59:59 เวลาไทย) / เว้นว่าง = ไม่หมดอายุ
  const expiresDate = discountExpiresInput.value;
  let expiresAt = null;
  if (expiresDate) {
    expiresAt = new Date(`${expiresDate}T23:59:59+07:00`);
    if (isNaN(expiresAt.getTime()) || expiresAt < new Date()) {
      discountFormError.textContent = "วันหมดอายุต้องไม่เป็นวันที่ผ่านมาแล้ว";
      return;
    }
    expiresAt = expiresAt.toISOString();
  }
  // วันเริ่มใช้โค้ด: 00:00 น. เวลาไทยของวันที่เลือก (ตั้งล่วงหน้าได้)
  const startsDate = discountStartsInput ? discountStartsInput.value : "";
  let startsAt = null;
  if (startsDate) {
    const startsObj = new Date(`${startsDate}T00:00:00+07:00`);
    if (isNaN(startsObj.getTime())) {
      discountFormError.textContent = "วันเริ่มใช้โค้ดไม่ถูกต้อง";
      return;
    }
    if (expiresDate && startsDate > expiresDate) {
      discountFormError.textContent = "วันเริ่มใช้ต้องไม่เกินวันหมดอายุ";
      return;
    }
    startsAt = startsObj.toISOString();
  }
  const eventId = discountEventSelect.value || null;

  createDiscountBtn.disabled = true;
  createDiscountBtn.textContent = "กำลังสร้าง...";

  const { error } = await supabase.from("discount_codes").insert({
    code,
    discount_type: discountType,
    discount_value: discountValue,
    max_uses: maxUses,
    event_id: eventId,
    expires_at: expiresAt,
    starts_at: startsAt,
  });

  createDiscountBtn.disabled = false;
  createDiscountBtn.textContent = "สร้างโค้ด";

  if (error) {
    discountFormError.textContent = error.message.includes("duplicate")
      ? "โค้ดนี้มีอยู่แล้ว กรุณาใช้โค้ดอื่น"
      : "สร้างโค้ดไม่สำเร็จ: " + error.message;
    return;
  }

  discountForm.reset();
  discountValueLabel.textContent = "ลดกี่บาท";
  discountEventSelect.value = "";
  await appAlert(`สร้างโค้ด ${code} เรียบร้อยแล้ว`, { type: "success" });
  loadDiscountCodes();
});

async function loadDiscountCodes() {
  const listEl = document.getElementById("discountListWrap");
  const emptyEl = document.getElementById("discountEmptyState");

  const [codesRes, eventsRes] = await Promise.all([
    supabase.from("discount_codes").select("*").order("created_at", { ascending: false }),
    supabase.from("events").select("id, title").order("created_at", { ascending: false }),
  ]);
  const { data, error } = codesRes;

  if (error) {
    listEl.innerHTML = `<p class="error-text">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(error.message)}</p>`;
    return;
  }

  // เติมรายการงานในช่อง "ใช้ได้กับงาน" (คงค่าที่เลือกไว้เดิม)
  const events = eventsRes.data || [];
  const keepValue = discountEventSelect.value;
  discountEventSelect.innerHTML =
    `<option value="">ทุกงาน</option>` +
    events.map((ev) => `<option value="${escapeAttr(ev.id)}">${escapeHtml(ev.title)}</option>`).join("");
  discountEventSelect.value = keepValue;
  const eventTitleById = new Map(events.map((ev) => [String(ev.id), ev.title]));

  listEl.innerHTML = "";
  emptyEl.style.display = data.length === 0 ? "block" : "none";
  data.forEach((code) => listEl.appendChild(renderDiscountRow(code, eventTitleById)));
}

function renderDiscountRow(code, eventTitleById = new Map()) {
  const row = document.createElement("div");
  row.className = "session-row";

  const valueLabel = code.discount_type === "percent" ? `ลด ${code.discount_value}%` : `ลด ${Number(code.discount_value).toLocaleString("th-TH")}฿`;
  const isExhausted = code.used_count >= code.max_uses;
  const isExpired = !!code.expires_at && new Date(code.expires_at) < new Date();
  const eventLabel = code.event_id ? (eventTitleById.get(String(code.event_id)) || "งานที่ถูกลบแล้ว") : "ทุกงาน";
  const isNotStarted = !!code.starts_at && new Date(code.starts_at) > new Date();
  const startLabel = code.starts_at
    ? "เริ่มใช้ " + new Date(code.starts_at).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" })
    : "ใช้ได้ทันที";
  const expiryLabel = code.expires_at
    ? "ใช้ได้ถึง " + new Date(code.expires_at).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" })
    : "ไม่มีวันหมดอายุ";

  row.innerHTML = `
    <div style="min-width:0;">
      <div style="font-family:'Prompt',sans-serif; font-weight:700; font-size:16px; letter-spacing:0.05em; margin-bottom:6px; color:var(--amber);">
        ${escapeHtml(code.code)}
      </div>
      <div class="muted" style="font-size:12.5px;">
        ${escapeHtml(valueLabel)} · ใช้ไปแล้ว ${code.used_count}/${code.max_uses} สิทธิ์
        ${isExhausted ? ' · <span style="color:var(--crimson);">ใช้ครบแล้ว</span>' : ""}
        <br>งาน: ${escapeHtml(eventLabel)} · ${escapeHtml(startLabel)} · ${escapeHtml(expiryLabel)}
        ${isNotStarted ? ' · <span style="color:var(--amber);">ยังไม่ถึงวันเริ่มใช้</span>' : ""}
        ${isExpired ? ' · <span style="color:var(--crimson);">หมดอายุแล้ว</span>' : ""}
        ${!code.is_active ? ' · <span style="color:var(--muted);">ปิดใช้งาน</span>' : ""}
        ${code.is_public === false ? ' · <span style="color:var(--amber);">ซ่อนจากหน้าโปรโมชั่น</span>' : ' · <span style="color:#46c882;">แสดงในหน้าโปรโมชั่น</span>'}
      </div>
    </div>
    <div style="display:flex; align-items:center; gap:8px; flex-shrink:0; flex-wrap:wrap;">
      <button class="icon-btn ghost" data-action="toggle-public">${code.is_public === false ? "แสดง" : "ซ่อน"}</button>
      <button class="icon-btn ghost" data-action="toggle-active">${code.is_active ? "ปิดใช้งาน" : "เปิดใช้งาน"}</button>
      <button class="icon-btn ghost" data-action="delete-discount" style="border-color:var(--crimson); color:var(--crimson);">ลบ</button>
    </div>
  `;

  row.querySelector('[data-action="toggle-public"]').addEventListener("click", async () => {
    const session = await ensureAuthSession();
    if (!session) return;
    const { error } = await supabase.from("discount_codes").update({ is_public: code.is_public === false }).eq("id", code.id);
    if (error) {
      await appAlert("อัปเดตไม่สำเร็จ (ต้องรัน SQL เพิ่มคอลัมน์ is_public ก่อน): " + error.message, { type: "error" });
      return;
    }
    loadDiscountCodes();
  });

  row.querySelector('[data-action="toggle-active"]').addEventListener("click", async () => {
    const session = await ensureAuthSession();
    if (!session) return;
    const { error } = await supabase.from("discount_codes").update({ is_active: !code.is_active }).eq("id", code.id);
    if (error) {
      await appAlert("อัปเดตไม่สำเร็จ: " + error.message, { type: "error" });
      return;
    }
    loadDiscountCodes();
  });

  row.querySelector('[data-action="delete-discount"]').addEventListener("click", async () => {
    const session = await ensureAuthSession();
    if (!session) return;
    const ok = await appConfirm(`ลบโค้ด "${code.code}" ใช่หรือไม่?`, { danger: true, confirmText: "ลบโค้ดนี้" });
    if (!ok) return;
    const { error } = await supabase.from("discount_codes").delete().eq("id", code.id);
    if (error) {
      await appAlert("ลบไม่สำเร็จ: " + error.message, { type: "error" });
      return;
    }
    loadDiscountCodes();
  });

  return row;
}

// ============================================================
// สมาชิก (Members) — ดูว่าใครสมัครเข้ามาใช้งานบ้าง
// ============================================================
let membersCache = [];

document.getElementById("memberSearchInput").addEventListener("input", (e) => {
  renderMemberList(filterMembers(e.target.value.trim()));
});

function filterMembers(term) {
  if (!term) return membersCache;
  const lower = term.toLowerCase();
  return membersCache.filter(
    (m) =>
      (m.display_name || "").toLowerCase().includes(lower) ||
      (m.email || "").toLowerCase().includes(lower) ||
      (m.phone || "").toLowerCase().includes(lower)
  );
}

async function loadMembers() {
  const listEl = document.getElementById("memberListWrap");
  const emptyEl = document.getElementById("memberEmptyState");
  const countEl = document.getElementById("memberCountLabel");

  listEl.innerHTML = `<p class="muted" style="text-align:center; padding:20px 0;">กำลังโหลด...</p>`;

  // 1. ดึงรายชื่อสมาชิก (ไม่รวมบัญชีแอดมิน)
  const { data: members, error } = await supabase
    .from("profiles")
    .select("id, display_name, email, phone, created_at")
    .eq("is_admin", false)
    .order("created_at", { ascending: false });

  if (error) {
    listEl.innerHTML = `<p class="error-text">โหลดข้อมูลไม่สำเร็จ: ${escapeHtml(error.message)}</p>`;
    return;
  }

  // 2. นับจำนวนออเดอร์ของแต่ละคน (เอาไว้ดูคร่าว ๆ ว่าใครซื้อไปแล้วกี่ครั้ง)
  const { data: orders } = await supabase.from("orders").select("user_id, status").not("user_id", "is", null);
  const orderCountByUser = {};
  (orders || []).forEach((o) => {
    if (o.status !== "paid") return;
    orderCountByUser[o.user_id] = (orderCountByUser[o.user_id] || 0) + 1;
  });

  membersCache = (members || []).map((m) => ({ ...m, paidOrderCount: orderCountByUser[m.id] || 0 }));

  countEl.textContent = `ทั้งหมด ${membersCache.length} คน`;
  emptyEl.style.display = membersCache.length === 0 ? "block" : "none";

  renderMemberList(membersCache);
}

function renderMemberList(members) {
  const listEl = document.getElementById("memberListWrap");
  listEl.innerHTML = "";

  if (members.length === 0) {
    listEl.innerHTML = `<p class="muted" style="text-align:center; padding:30px 0;">ไม่พบสมาชิกที่ตรงกับคำค้นหา</p>`;
    return;
  }

  members.forEach((m) => {
    const joined = new Date(m.created_at).toLocaleDateString("th-TH", { year: "numeric", month: "long", day: "numeric" });

    const row = document.createElement("div");
    row.className = "session-row";
    row.innerHTML = `
      <div style="min-width:0;">
        <div style="font-family:'Prompt',sans-serif; font-weight:600; font-size:14.5px; margin-bottom:4px;">
          ${escapeHtml(m.display_name || "ไม่ได้ตั้งชื่อ")}
        </div>
        <div class="muted" style="font-size:12px;">
          ${escapeHtml(m.email || "-")} ${m.phone ? "· " + escapeHtml(m.phone) : ""}
        </div>
        <div class="muted" style="font-size:12px; margin-top:2px;">
          สมัครเมื่อ ${joined} · ซื้อสำเร็จแล้ว ${m.paidOrderCount} ครั้ง
        </div>
      </div>
    `;
    listEl.appendChild(row);
  });
}

// ============================================================
// Settings Modal (ปุ่มตั้งค่าระบบ)
// ============================================================
const settingsBtn = document.getElementById("settingsBtn");
const settingsOverlay = document.getElementById("settingsOverlay");
const settingsForm = document.getElementById("settingsForm");
const closeSettingsBtn = document.getElementById("closeSettingsBtn");
const cancelSettingsBtn = document.getElementById("cancelSettingsBtn");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const settingsError = document.getElementById("settingsError");
const settingsSaved = document.getElementById("settingsSaved");
const promptpayIdInput = document.getElementById("promptpayIdInput");
const promptpayNameInput = document.getElementById("promptpayNameInput");
const shopNameInput = document.getElementById("shopNameInput");
const lineOaInput = document.getElementById("lineOaInput");
const lineOpenchatUrlInput = document.getElementById("lineOpenchatUrlInput");
const lineOpenchatMessageInput = document.getElementById("lineOpenchatMessageInput");
const tiktokUrlInput = document.getElementById("tiktokUrlInput");
const watchRulesNoticeInput = document.getElementById("watchRulesNoticeInput");
const promptpayLogoFile = document.getElementById("promptpayLogoFile");
const promptpayLogoPreview = document.getElementById("promptpayLogoPreview");
let currentPromptpayLogoUrl = "";

promptpayLogoFile.addEventListener("change", () => {
  const file = promptpayLogoFile.files[0];
  if (!file) return;
  promptpayLogoPreview.src = URL.createObjectURL(file);
  promptpayLogoPreview.style.display = "block";
});

settingsBtn.addEventListener("click", openSettings);
closeSettingsBtn.addEventListener("click", closeSettings);
cancelSettingsBtn.addEventListener("click", closeSettings);
settingsOverlay.addEventListener("click", (e) => {
  if (e.target === settingsOverlay) closeSettings();
});

// ---------- เมนูหมวดหมู่การตั้งค่า ----------
const settingsMenu = document.getElementById("settingsMenu");
const settingsTitle = document.getElementById("settingsTitle");
const settingsBackBtn = document.getElementById("settingsBackBtn");
const settingsFooterButtons = document.getElementById("settingsFooterButtons");
const settingsCategoryPanels = document.querySelectorAll(".settings-category");

// ไอคอน SVG ของหน้าตั้งค่าระบบ (แทนอิโมจิ) — สีตาม currentColor
const SETTINGS_ICON_PATHS = {
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  shop: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0"/><path d="M10 20v-5h4v5"/>',
  payment: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
  contact: '<path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.4A8 8 0 1121 12z"/>',
  rules: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6M9 15h6"/>',
  special: '<path d="M12 21s-6-5.6-6-10a6 6 0 1112 0c0 4.4-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/>',
  ephoto: '<path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.5"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  rerun: '<path d="M4 7h12M4 12h12M4 17h8M19 9l3 3-3 3"/>',
  kick: '<path d="M4 6h16a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V7a1 1 0 011-1z"/><path d="M8 21h8M12 17v4"/><path d="M10 9.5v3l3-1.5z"/>'
};

function settingsIcon(name, size = 18) {
  return `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SETTINGS_ICON_PATHS[name] || ""}</svg>`;
}

function setSettingsTitle(icon, text) {
  settingsTitle.innerHTML = `${settingsIcon(icon)}<span>${text}</span>`;
}

const SETTINGS_CATEGORY_LABELS = {
  shop: { icon: "shop", text: "ข้อมูลร้าน" },
  payment: { icon: "payment", text: "การชำระเงิน" },
  contact: { icon: "contact", text: "ช่องทางติดต่อ & โซเชียล" },
  rules: { icon: "rules", text: "กฎการรับชม" },
  special: { icon: "special", text: "รายละเอียดพิเศษ" },
  ephoto: { icon: "ephoto", text: "E-Photo" },
  kick: { icon: "kick", text: "การรับชมพิเศษ" },
  stats: { icon: "stats", text: "สถิติการใช้งาน" },
  rerun: { icon: "rerun", text: "รีรันหลายพาท" },
};

function showSettingsMenu() {
  settingsMenu.style.display = "flex";
  settingsCategoryPanels.forEach((panel) => (panel.style.display = "none"));
  settingsBackBtn.style.display = "none";
  settingsFooterButtons.style.display = "none";
  setSettingsTitle("gear", "ตั้งค่าระบบ");
}

function showSettingsCategory(category) {
  settingsMenu.style.display = "none";
  settingsCategoryPanels.forEach((panel) => {
    panel.style.display = panel.id === `settingsCategory${capitalize(category)}` ? "block" : "none";
  });
  settingsBackBtn.style.display = "inline-flex";
  // หมวด "รายละเอียดพิเศษ" มีปุ่มบันทึกของตัวเองแยกต่างหาก (บันทึกต่องาน ไม่ใช่ค่าตายตัวแบบหมวดอื่น)
  settingsFooterButtons.style.display = category === "special" || category === "ephoto" || category === "kick" || category === "stats" || category === "rerun" ? "none" : "flex";
  const label = SETTINGS_CATEGORY_LABELS[category];
  if (label) setSettingsTitle(label.icon, label.text);
  else setSettingsTitle("gear", "ตั้งค่าระบบ");

  if (category === "special") loadSpecialNotesEventOptions();
  if (category === "ephoto") loadEphotoEventOptions();
  if (category === "kick") loadKickEventOptions();
  if (category === "stats") statsPanel.open();
  if (category === "rerun") rerunPartsPanel.open();
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

document.querySelectorAll(".settings-menu-item").forEach((btn) => {
  btn.addEventListener("click", () => showSettingsCategory(btn.dataset.category));
});
settingsBackBtn.addEventListener("click", showSettingsMenu);

async function openSettings() {
  settingsError.textContent = "";
  settingsSaved.textContent = "";
  settingsOverlay.style.display = "flex";
  showSettingsMenu();

  const { data: appData, error: appError } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();

  if (appError) {
    settingsError.textContent = "โหลดการตั้งค่าไม่สำเร็จ: " + appError.message;
    return;
  }

  promptpayIdInput.value = appData?.promptpay_id || "";
  promptpayNameInput.value = appData?.promptpay_name || "";
  shopNameInput.value = appData?.shop_name || "";
  lineOaInput.value = appData?.line_oa_url || "";
  lineOpenchatUrlInput.value = appData?.line_openchat_url || "";
  lineOpenchatMessageInput.value = appData?.line_openchat_message || "";
  tiktokUrlInput.value = appData?.tiktok_url || "";

  currentPromptpayLogoUrl = appData?.promptpay_logo_url || "";
  promptpayLogoFile.value = "";
  if (currentPromptpayLogoUrl) {
    promptpayLogoPreview.src = currentPromptpayLogoUrl;
    promptpayLogoPreview.style.display = "block";
  } else {
    promptpayLogoPreview.style.display = "none";
  }

  const { data: sysData } = await supabase
    .from("system_settings")
    .select("value")
    .eq("key", "watch_rules_notice")
    .maybeSingle();

  watchRulesNoticeInput.value = sysData?.value || "1. ห้ามบันทึกภาพหน้าจอหรือนำคลิปไปเผยแพร่โดยไม่ได้รับอนุญาต\n2. รหัสเข้าชมใช้งานได้ทีละ 1 เครื่องเท่านั้น\n3. หากมีการเข้าใช้งานซ้อน ระบบจะตัดการเชื่อมต่อทันที";
}

function closeSettings() {
  settingsOverlay.style.display = "none";
}

// ---------- หมวด: รายละเอียดพิเศษ (บันทึกแยกต่อ event ไม่รวมกับปุ่มบันทึกหลัก) ----------
const specialEventSelect = document.getElementById("specialEventSelect");
const specialNotesInput = document.getElementById("specialNotesInput");
const specialNotesError = document.getElementById("specialNotesError");
const specialNotesSaved = document.getElementById("specialNotesSaved");
const saveSpecialNotesBtn = document.getElementById("saveSpecialNotesBtn");

async function loadSpecialNotesEventOptions() {
  specialNotesError.textContent = "";
  specialNotesSaved.textContent = "";
  specialNotesInput.value = "";
  saveSpecialNotesBtn.disabled = true;

  const { data, error } = await supabase.from("events").select("id, title").order("created_at", { ascending: false });

  if (error) {
    specialNotesError.textContent = "โหลดรายการงานไม่สำเร็จ: " + error.message;
    return;
  }

  specialEventSelect.innerHTML =
    `<option value="">-- เลือกงาน --</option>` +
    (data || []).map((ev) => `<option value="${escapeAttr(ev.id)}">${escapeHtml(ev.title)}</option>`).join("");
}

specialEventSelect.addEventListener("change", async () => {
  specialNotesError.textContent = "";
  specialNotesSaved.textContent = "";
  specialNotesInput.value = "";

  const eventId = specialEventSelect.value;
  if (!eventId) {
    saveSpecialNotesBtn.disabled = true;
    return;
  }

  const { data, error } = await supabase.from("events").select("rerun_special_notes").eq("id", eventId).maybeSingle();
  if (error) {
    specialNotesError.textContent = "โหลดข้อมูลไม่สำเร็จ: " + error.message;
    return;
  }

  specialNotesInput.value = data?.rerun_special_notes || "";
  saveSpecialNotesBtn.disabled = false;
});

saveSpecialNotesBtn.addEventListener("click", async () => {
  const eventId = specialEventSelect.value;
  if (!eventId) return;

  const session = await ensureAuthSession();
  if (!session) return;

  specialNotesError.textContent = "";
  specialNotesSaved.textContent = "";
  saveSpecialNotesBtn.disabled = true;
  saveSpecialNotesBtn.textContent = "กำลังบันทึก...";

  const { error } = await supabase
    .from("events")
    .update({ rerun_special_notes: specialNotesInput.value.trim() || null })
    .eq("id", eventId);

  saveSpecialNotesBtn.disabled = false;
  saveSpecialNotesBtn.textContent = "บันทึกรายละเอียดพิเศษ";

  if (error) {
    specialNotesError.textContent = "บันทึกไม่สำเร็จ: " + error.message;
    return;
  }

  specialNotesSaved.textContent = "บันทึกเรียบร้อยแล้ว";
  setTimeout(() => (specialNotesSaved.textContent = ""), 2000);
});

// ---------- หมวด: E-Photo (ลิงก์ต่อวันของแต่ละงาน — เก็บในตาราง event_day_ephotos คีย์ event_id + day_number) ----------
// ไม่เก็บไว้ใน event_days เพราะตอนบันทึกงานระบบลบ-สร้างแถววันใหม่ทุกครั้ง ลิงก์จะหายและไม่ปลอดภัย
// (event_days ลูกค้าอ่านได้ ส่วนตารางนี้อ่านได้เฉพาะแอดมิน ลูกค้าขอผ่าน edge function get-ephoto เท่านั้น)
const ephotoEventSelect = document.getElementById("ephotoEventSelect");
const ephotoDaysList = document.getElementById("ephotoDaysList");
const ephotoError = document.getElementById("ephotoError");
const ephotoSaved = document.getElementById("ephotoSaved");
const saveEphotoBtn = document.getElementById("saveEphotoBtn");
let ephotoLoadedDayNumbers = [];

async function loadEphotoEventOptions() {
  ephotoError.textContent = "";
  ephotoSaved.textContent = "";
  ephotoDaysList.innerHTML = "";
  saveEphotoBtn.disabled = true;

  const { data, error } = await supabase.from("events").select("id, title").order("created_at", { ascending: false });
  if (error) {
    ephotoError.textContent = "โหลดรายการงานไม่สำเร็จ: " + error.message;
    return;
  }

  ephotoEventSelect.innerHTML =
    `<option value="">-- เลือกงาน --</option>` +
    (data || []).map((ev) => `<option value="${escapeAttr(ev.id)}">${escapeHtml(ev.title)}</option>`).join("");
}

function formatEphotoDayLabel(day) {
  const d = new Date(day.event_date + "T00:00:00");
  const dateText = isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
  return `วันที่ ${day.day_number}${dateText ? " — " + dateText : ""}`;
}

ephotoEventSelect.addEventListener("change", async () => {
  ephotoError.textContent = "";
  ephotoSaved.textContent = "";
  ephotoDaysList.innerHTML = "";
  ephotoLoadedDayNumbers = [];
  saveEphotoBtn.disabled = true;

  const eventId = ephotoEventSelect.value;
  if (!eventId) return;

  const [daysRes, linksRes] = await Promise.all([
    supabase.from("event_days").select("day_number, event_date").eq("event_id", eventId).order("day_number"),
    supabase.from("event_day_ephotos").select("day_number, url").eq("event_id", eventId),
  ]);

  if (daysRes.error || linksRes.error) {
    ephotoError.textContent = "โหลดข้อมูลไม่สำเร็จ: " + (daysRes.error || linksRes.error).message;
    return;
  }

  const linkByDay = new Map((linksRes.data || []).map((r) => [Number(r.day_number), r.url]));
  ephotoLoadedDayNumbers = (daysRes.data || []).map((d) => Number(d.day_number));

  ephotoDaysList.innerHTML = (daysRes.data || [])
    .map(
      (day) => `
      <div>
        <label class="field-label">${escapeHtml(formatEphotoDayLabel(day))}</label>
        <input type="url" class="field-input ephoto-url-input" data-day="${escapeAttr(day.day_number)}"
          placeholder="https://drive.google.com/..." value="${escapeAttr(linkByDay.get(Number(day.day_number)) || "")}" />
      </div>`
    )
    .join("");

  saveEphotoBtn.disabled = false;
});

saveEphotoBtn.addEventListener("click", async () => {
  const eventId = ephotoEventSelect.value;
  if (!eventId) return;

  const inputs = [...ephotoDaysList.querySelectorAll(".ephoto-url-input")];
  const toSave = [];
  const toDelete = [];

  for (const input of inputs) {
    const dayNumber = Number(input.dataset.day);
    const url = input.value.trim();
    if (!url) {
      toDelete.push(dayNumber);
      continue;
    }
    if (!/^https?:\/\//i.test(url)) {
      ephotoError.textContent = `ลิงก์ของวันที่ ${dayNumber} ต้องขึ้นต้นด้วย https://`;
      return;
    }
    toSave.push({ event_id: eventId, day_number: dayNumber, url, updated_at: new Date().toISOString() });
  }

  const session = await ensureAuthSession();
  if (!session) return;

  ephotoError.textContent = "";
  ephotoSaved.textContent = "";
  saveEphotoBtn.disabled = true;
  saveEphotoBtn.textContent = "กำลังบันทึก...";

  let errMsg = "";
  if (toSave.length) {
    const { error } = await supabase.from("event_day_ephotos").upsert(toSave, { onConflict: "event_id,day_number" });
    if (error) errMsg = error.message;
  }
  if (!errMsg && toDelete.length) {
    const { error } = await supabase
      .from("event_day_ephotos")
      .delete()
      .eq("event_id", eventId)
      .in("day_number", toDelete);
    if (error) errMsg = error.message;
  }

  saveEphotoBtn.disabled = false;
  saveEphotoBtn.textContent = "บันทึกลิงก์ E-Photo";

  if (errMsg) {
    ephotoError.textContent = "บันทึกไม่สำเร็จ: " + errMsg;
    return;
  }

  ephotoSaved.textContent = "บันทึกเรียบร้อยแล้ว";
  setTimeout(() => (ephotoSaved.textContent = ""), 2000);
});

// ---------- หมวด: การรับชมพิเศษ (ลิงก์ Kick แยกรายวัน — ตาราง event_day_special_streams คีย์ event_id + day_number) ----------
// ตารางนี้อ่านได้เฉพาะแอดมิน ลูกค้าได้ลิงก์ผ่าน edge function verify-access-code หลังกรอกรหัสเข้าชมถูกต้องเท่านั้น
const kickEventSelect = document.getElementById("kickEventSelect");
const kickDaysList = document.getElementById("kickDaysList");
const kickError = document.getElementById("kickError");
const kickSaved = document.getElementById("kickSaved");
const saveKickBtn = document.getElementById("saveKickBtn");

// รับ "https://kick.com/ชื่อช่อง" หรือพิมพ์แค่ชื่อช่อง -> คืน URL มาตรฐาน (ไม่ผ่านรูปแบบ = null)
const KICK_RESERVED_PATHS = ["video", "videos", "categories", "category", "browse", "following", "dashboard", "search", "clips", "api"];
// รองรับ: ลิงก์ช่อง (ถ่ายทอดสด) และลิงก์วิดีโอย้อนหลัง kick.com/video/<id> หรือ kick.com/<ช่อง>/videos/<id> (รีรันชั่วคราว)
function normalizeKickUrl(raw) {
  const v = String(raw || "").trim();
  // ลิงก์ Google Drive: drive.google.com/file/d/<id>/view?... หรือ drive.google.com/open?id=<id> -> เก็บแบบมาตรฐาน (รีรันชั่วคราว)
  const drive = v.match(/^(?:https?:\/\/)?drive\.google\.com\/(?:file\/d\/([A-Za-z0-9_-]{15,80})|(?:open|uc)\?(?:[^#]*&)?id=([A-Za-z0-9_-]{15,80}))/i);
  if (drive) return `https://drive.google.com/file/d/${drive[1] || drive[2]}/view`;
  const vid = v.match(/^(?:https?:\/\/)?(?:www\.|player\.)?kick\.com\/(?:video\/|[A-Za-z0-9_-]{1,30}\/videos?\/)([A-Za-z0-9-]{8,64})\/?(?:\?.*)?$/i);
  if (vid) return `https://kick.com/video/${vid[1]}`;
  const m = v.match(/^(?:https?:\/\/)?(?:www\.|player\.)?(?:kick\.com\/)?([A-Za-z0-9_-]{1,30})\/?(?:\?.*)?$/i);
  if (!m || KICK_RESERVED_PATHS.includes(m[1].toLowerCase())) return null;
  return `https://kick.com/${m[1]}`;
}

async function loadKickEventOptions() {
  kickError.textContent = "";
  kickSaved.textContent = "";
  kickDaysList.innerHTML = "";
  saveKickBtn.disabled = true;

  const [evRes, linkRes] = await Promise.all([
    supabase.from("events").select("id, title").order("created_at", { ascending: false }),
    supabase.from("event_day_special_streams").select("event_id"),
  ]);
  if (evRes.error) {
    kickError.textContent = "โหลดรายการงานไม่สำเร็จ: " + evRes.error.message;
    return;
  }
  if (linkRes.error) {
    kickError.textContent = "โหลดข้อมูลไม่สำเร็จ (ยังไม่ได้รัน special-stream-setup.sql ใน Supabase?): " + linkRes.error.message;
  }
  const active = new Set((linkRes.data || []).map((r) => r.event_id));
  kickEventSelect.innerHTML =
    `<option value="">-- เลือกงาน --</option>` +
    (evRes.data || [])
      .map((ev) => `<option value="${escapeAttr(ev.id)}">${escapeHtml(ev.title)}${active.has(ev.id) ? " ● เปิดใช้การรับชมพิเศษ" : ""}</option>`)
      .join("");
}

kickEventSelect.addEventListener("change", async () => {
  kickError.textContent = "";
  kickSaved.textContent = "";
  kickDaysList.innerHTML = "";
  saveKickBtn.disabled = true;

  const eventId = kickEventSelect.value;
  if (!eventId) return;

  const [daysRes, linksRes] = await Promise.all([
    supabase.from("event_days").select("day_number, event_date").eq("event_id", eventId).order("day_number"),
    supabase.from("event_day_special_streams").select("day_number, url").eq("event_id", eventId),
  ]);
  if (daysRes.error || linksRes.error) {
    kickError.textContent = "โหลดข้อมูลไม่สำเร็จ: " + (daysRes.error || linksRes.error).message;
    return;
  }

  const linkByDay = new Map((linksRes.data || []).map((r) => [Number(r.day_number), r.url]));
  kickDaysList.innerHTML = (daysRes.data || [])
    .map(
      (day) => `
      <div>
        <label class="field-label">${escapeHtml(formatEphotoDayLabel(day))}</label>
        <input type="text" class="field-input kick-url-input" data-day="${escapeAttr(day.day_number)}" autocomplete="off"
          placeholder="ลิงก์ช่อง Kick (ไลฟ์) · kick.com/video/... หรือลิงก์ Google Drive (รีรัน) · เว้นว่าง = ใช้ปกติ" value="${escapeAttr(linkByDay.get(Number(day.day_number)) || "")}" />
      </div>`
    )
    .join("");

  saveKickBtn.disabled = !(daysRes.data || []).length;
  if (!(daysRes.data || []).length) kickError.textContent = "งานนี้ยังไม่มีวันจัดงาน";
});

saveKickBtn.addEventListener("click", async () => {
  const eventId = kickEventSelect.value;
  if (!eventId) return;

  const inputs = [...kickDaysList.querySelectorAll(".kick-url-input")];
  const toSave = [];
  const toDelete = [];
  for (const input of inputs) {
    const dayNumber = Number(input.dataset.day);
    const raw = input.value.trim();
    if (!raw) {
      toDelete.push(dayNumber);
      continue;
    }
    const url = normalizeKickUrl(raw);
    if (!url) {
      kickError.textContent = `ลิงก์ของวันที่ ${dayNumber} ไม่ถูกต้อง — ใส่ลิงก์ช่อง https://kick.com/ชื่อช่อง (ไลฟ์สด) หรือลิงก์วิดีโอ Kick / ลิงก์ Google Drive (รีรัน) · ไม่รองรับลิงก์คลิป`;
      return;
    }
    toSave.push({ event_id: eventId, day_number: dayNumber, url, updated_at: new Date().toISOString() });
  }

  const session = await ensureAuthSession();
  if (!session) return;

  kickError.textContent = "";
  kickSaved.textContent = "";
  saveKickBtn.disabled = true;
  saveKickBtn.textContent = "กำลังบันทึก...";

  let errMsg = "";
  if (toSave.length) {
    const { error } = await supabase.from("event_day_special_streams").upsert(toSave, { onConflict: "event_id,day_number" });
    if (error) errMsg = error.message;
  }
  if (!errMsg && toDelete.length) {
    const { error } = await supabase
      .from("event_day_special_streams")
      .delete()
      .eq("event_id", eventId)
      .in("day_number", toDelete);
    if (error) errMsg = error.message;
  }

  saveKickBtn.disabled = false;
  saveKickBtn.textContent = "บันทึกการรับชมพิเศษ";

  if (errMsg) {
    kickError.textContent = "บันทึกไม่สำเร็จ: " + errMsg;
    return;
  }

  // แสดงลิงก์ในรูปแบบมาตรฐานที่บันทึกจริง
  const savedByDay = new Map(toSave.map((r) => [r.day_number, r.url]));
  inputs.forEach((input) => (input.value = savedByDay.get(Number(input.dataset.day)) || ""));
  kickSaved.textContent = "บันทึกเรียบร้อยแล้ว";
  setTimeout(() => (kickSaved.textContent = ""), 2500);
  loadKickEventOptions().then(() => (kickEventSelect.value = eventId));
});

settingsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  settingsError.textContent = "";
  settingsSaved.textContent = "";

  const session = await ensureAuthSession();
  if (!session) return;

  saveSettingsBtn.disabled = true;
  saveSettingsBtn.textContent = "กำลังบันทึก...";

  try {
    let promptpayLogoUrl = currentPromptpayLogoUrl;
    const logoFile = promptpayLogoFile.files[0];
    if (logoFile) {
      const ext = logoFile.name.split(".").pop() || "png";
      const path = `promptpay-logo-${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("event-banners").upload(path, logoFile, { upsert: false });
      if (uploadError) throw new Error("อัปโหลดโลโก้พร้อมเพย์ไม่สำเร็จ: " + uploadError.message);
      const { data: publicUrlData } = supabase.storage.from("event-banners").getPublicUrl(path);
      promptpayLogoUrl = publicUrlData.publicUrl;
    }

    const payload = {
      id: 1,
      promptpay_id: promptpayIdInput.value.trim() || null,
      promptpay_name: promptpayNameInput.value.trim() || null,
      shop_name: shopNameInput.value.trim() || null,
      promptpay_logo_url: promptpayLogoUrl || null,
      line_oa_url: lineOaInput.value.trim() || null,
      line_openchat_url: lineOpenchatUrlInput.value.trim() || null,
      line_openchat_message: lineOpenchatMessageInput.value.trim() || null,
      tiktok_url: tiktokUrlInput.value.trim() || null,
    };

    const { error: appErr } = await supabase.from("app_settings").upsert(payload);
    if (appErr) throw new Error("บันทึกข้อมูลทั่วไปไม่สำเร็จ: " + appErr.message);

    const watchRulesValue = watchRulesNoticeInput.value.trim();
    const { error: sysErr } = await supabase
      .from("system_settings")
      .upsert({ key: "watch_rules_notice", value: watchRulesValue, updated_at: new Date() });

    if (sysErr) throw new Error("บันทึกกฎไม่สำเร็จ: " + sysErr.message);

    closeSettings();
    await appAlert("บันทึกการตั้งค่าระบบเรียบร้อยแล้ว!", { type: "success" });

  } catch (err) {
    settingsError.textContent = err.message;
    await appAlert(err.message, { type: "error" });
  } finally {
    saveSettingsBtn.disabled = false;
    saveSettingsBtn.textContent = "บันทึกการตั้งค่า";
  }
});


// ============================================================
// แท็บ "ตรวจสลิป" — ดูโควต้า Thunder (เช่น 10/400) + สลิปที่ตรวจไม่ผ่านล่าสุด
// ============================================================
async function loadSlipQuota() {
  const mainEl = document.getElementById("slipQuotaMain");
  const subEl = document.getElementById("slipQuotaSub");
  const barEl = document.getElementById("slipQuotaBar");
  const errEl = document.getElementById("slipQuotaErr");
  const rawEl = document.getElementById("slipQuotaRaw");
  const failEl = document.getElementById("slipFailList");

  mainEl.textContent = "-";
  subEl.textContent = "กำลังโหลด...";
  barEl.style.width = "0%";
  errEl.textContent = "";
  failEl.innerHTML = "";

  try {
    const { data: sd } = await supabase.auth.getSession();
    const token = sd.session?.access_token;
    const res = await fetch(`${FUNCTIONS_URL}/slip-quota`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      body: "{}",
    });
    const body = await res.json();
    if (!res.ok || !body.success) throw new Error(body.error || "โหลดไม่สำเร็จ");

    const q = body.quota || {};
    rawEl.textContent = JSON.stringify(body.raw ?? null, null, 2);

    if (q.used != null && q.total != null) {
      mainEl.textContent = `${q.used.toLocaleString("th-TH")} / ${q.total.toLocaleString("th-TH")}`;
      const left = q.remaining != null ? q.remaining : q.total - q.used;
      subEl.textContent = `ใช้ไปแล้ว ${q.used.toLocaleString("th-TH")} ครั้ง · เหลือ ${left.toLocaleString("th-TH")} ครั้ง`;
      barEl.style.width = `${Math.min(100, Math.round((q.used / Math.max(1, q.total)) * 100))}%`;
      if (left <= Math.ceil(q.total * 0.1)) barEl.style.background = "var(--crimson)";
    } else {
      mainEl.textContent = "อ่านค่าโควต้าไม่ได้";
      subEl.textContent = "ดูข้อมูลดิบจาก Thunder ด้านล่าง แล้วแจ้งชื่อฟิลด์มาเพื่อปรับให้ตรง";
    }
    if (body.quotaError) errEl.textContent = "ดึงโควต้าจาก Thunder ไม่สำเร็จ: " + body.quotaError;

    const fails = body.recentFailures || [];
    failEl.innerHTML = fails.length
      ? fails
          .map(
            (f) => `<div style="display:flex; gap:10px; justify-content:space-between; padding:8px 0; border-bottom:1px solid var(--line); font-size:13px;">
              <span>${escapeHtml(f.reason || "-")}</span>
              <span class="muted" style="white-space:nowrap;">${escapeHtml(f.shop)} · ${f.created_at ? new Date(f.created_at).toLocaleString("th-TH") : ""}</span></div>`
          )
          .join("")
      : `<p class="muted">ยังไม่มีสลิปที่ตรวจไม่ผ่าน</p>`;
  } catch (err) {
    mainEl.textContent = "-";
    subEl.textContent = "";
    errEl.textContent = "โหลดข้อมูลไม่สำเร็จ: " + (err.message || err);
  }
}
document.getElementById("slipQuotaRefresh")?.addEventListener("click", loadSlipQuota);
