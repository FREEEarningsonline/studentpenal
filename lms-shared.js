/**
 * Shared Firebase configuration, helpers, dual-mode label dictionary
 * (School Mode vs College/University Mode), grading scale, and safe URL parsers.
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCOcida1Rfc3ek3E7IYbT9L6w_9UqRV7jo",
  authDomain: "gen-lang-client-0187698588.firebaseapp.com",
  projectId: "gen-lang-client-0187698588",
  storageBucket: "gen-lang-client-0187698588.firebasestorage.app",
  messagingSenderId: "914481659135",
  appId: "1:914481659135:web:7292b661e652b32423a0ca",
};

export const FIRESTORE_DB_ID = "ai-studio-android-kotlinwe-5f7fab15-ff55-4cf2-8374-cd35edb6e79b";

export const app = initializeApp(FIREBASE_CONFIG);
export const db = getFirestore(app, FIRESTORE_DB_ID);

export const STUDENT_HASH_PREFIX = "ABC_STUDENT_V1";
export const TEACHER_HASH_PREFIX = "ABC_TEACHER_V1";
export const SESSION_KEY = "abc_student_lms_session_v1";

/** Escape HTML special chars to prevent XSS */
export function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Validate external URL (allow only https/http or safe relative links) */
export function isSafeUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function safeHref(raw) {
  return isSafeUrl(raw) ? esc(raw.trim()) : "#";
}

/** SHA-256 hex digest */
export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function todayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function tsMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  if (typeof ts === "number") return ts;
  const parsed = Date.parse(String(ts));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatShortDate(raw) {
  if (!raw) return "-";
  const d = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw)
    ? new Date(`${raw.slice(0, 10)}T00:00:00`)
    : new Date(tsMillis(raw));
  if (!d || Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function daysRemaining(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${String(dateStr).slice(0, 10)}T23:59:59`).getTime();
  if (!Number.isFinite(target)) return null;
  const diff = target - Date.now();
  return Math.ceil(diff / 86400000);
}

export function isWindowOpen(startStr, endStr, openImmediately = false) {
  const now = Date.now();
  if (!openImmediately && startStr) {
    const s = new Date(String(startStr).includes("T") ? startStr : `${String(startStr).slice(0, 10)}T00:00:00`).getTime();
    if (Number.isFinite(s) && now < s) return { open: false, state: "Upcoming" };
  }
  if (endStr) {
    const e = new Date(String(endStr).includes("T") ? endStr : `${String(endStr).slice(0, 10)}T23:59:59`).getTime();
    if (Number.isFinite(e) && now > e) return { open: false, state: "Closed" };
  }
  return { open: true, state: "Open" };
}

export function isAfterDueDate(endStr) {
  if (!endStr) return false;
  const e = new Date(String(endStr).includes("T") ? endStr : `${String(endStr).slice(0, 10)}T23:59:59`).getTime();
  return Number.isFinite(e) && Date.now() > e;
}

/** Toast notification helper */
export function showToast(msg, isError = false) {
  const host = document.getElementById("toastHost");
  if (!host) return;
  const el = document.createElement("div");
  el.className = `toast ${isError ? "toast-err" : ""}`;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

export function pillClass(status) {
  const s = String(status || "").toLowerCase();
  if (["active", "paid", "present", "pass", "open", "graded", "completed", "submitted", "attempted", "published", "approved", "resolved", "issued"].includes(s)) return "p-emerald";
  if (["pending", "pending approval", "late", "leave", "upcoming", "due soon", "in progress", "in review", "replied"].includes(s)) return "p-amber";
  if (["absent", "overdue", "blocked", "fail", "closed", "missed", "inactive", "expired", "rejected", "locked"].includes(s)) return "p-rose";
  return "p-blue";
}

/**
 * Dual-Mode Label Dictionary — switches seamlessly between
 * School Mode (Class 1–12, Periods, Marks / %) and
 * College/University Mode (Semester, Credit Hours, CGPA / GPA).
 */
export function getModeLabels(educationMode = "school") {
  const isCollege = String(educationMode).toLowerCase() === "college";
  if (isCollege) {
    return {
      isCollege: true,
      modeBadge: "College / University Mode",
      modeIcon: "🎓",
      unitLabel: "Semester",
      unitPlaceholder: "Semester 1",
      courseLabel: "Course",
      coursesLabel: "My Courses",
      creditLabel: "Credit Hrs",
      creditsShort: "Cr. Hrs",
      defaultCredit: 3,
      scoreHeading: "CGPA & Grade Book",
      scoreMetricLabel: "CGPA",
      scoreMetricShort: "GPA",
      termExamLabel: "Midterm / Final",
      studentIdLabel: "Student ID",
      teacherLabel: "Instructor",
      calcTitle: "Projected CGPA Calculator",
      earnedLabel: "Credits Earned",
      remainingLabel: "Credits Remaining",
      requiredLabel: "Credits Required",
    };
  }
  return {
    isCollege: false,
    modeBadge: "School Mode (Class 1–12)",
    modeIcon: "🏫",
    unitLabel: "Class",
    unitPlaceholder: "Class 10",
    courseLabel: "Subject",
    coursesLabel: "My Subjects",
    creditLabel: "Periods / Wk",
    creditsShort: "Periods",
    defaultCredit: 5,
    scoreHeading: "Marks & Grade Book",
    scoreMetricLabel: "Percentage",
    scoreMetricShort: "%",
    termExamLabel: "Term / Annual Exam",
    studentIdLabel: "Roll / Student ID",
    teacherLabel: "Teacher",
    calcTitle: "Projected Marks & % Calculator",
    earnedLabel: "Subjects Passed",
    remainingLabel: "Pending Subjects",
    requiredLabel: "Total Subjects",
  };
}

/** Standard Grading Scale (used in both School & College/University modes) */
export const GRADING_SCHEME = [
  { grade: "A+", min: 90, gpa: 4.0, remarks: "Outstanding" },
  { grade: "A", min: 80, gpa: 3.7, remarks: "Excellent" },
  { grade: "B+", min: 75, gpa: 3.3, remarks: "Very Good" },
  { grade: "B", min: 70, gpa: 3.0, remarks: "Good" },
  { grade: "C+", min: 65, gpa: 2.7, remarks: "Above Average" },
  { grade: "C", min: 60, gpa: 2.3, remarks: "Satisfactory" },
  { grade: "D", min: 50, gpa: 2.0, remarks: "Pass" },
  { grade: "E", min: 40, gpa: 1.5, remarks: "Borderline Pass" },
  { grade: "F", min: 0, gpa: 0.0, remarks: "Fail / Repeat" },
];

export function computeGradeInfo(pct, passingPct = 40) {
  const clean = Math.max(0, Math.min(100, Number(pct || 0)));
  if (clean < passingPct) return { grade: "F", gpa: 0.0, remarks: "Fail", pass: false };
  const row = GRADING_SCHEME.find((g) => clean >= g.min) || GRADING_SCHEME[GRADING_SCHEME.length - 1];
  return { grade: row.grade, gpa: row.gpa, remarks: row.remarks, pass: row.grade !== "F" };
}

/** Extract safe embeddable video URL from YouTube, Vimeo, or Google Drive links */
export function parseVideoEmbed(rawUrl) {
  const urlStr = String(rawUrl || "").trim();
  if (!isSafeUrl(urlStr)) return null;
  try {
    const u = new URL(urlStr);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();

    // YouTube
    if (host === "youtu.be") {
      const id = u.pathname.replace("/", "").split("/")[0];
      if (id) return { type: "iframe", embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0`, provider: "YouTube" };
    }
    if (host.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return { type: "iframe", embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}?rel=0`, provider: "YouTube" };
      const parts = u.pathname.split("/").filter(Boolean);
      if ((parts[0] === "embed" || parts[0] === "shorts") && parts[1]) {
        return { type: "iframe", embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(parts[1])}?rel=0`, provider: "YouTube" };
      }
    }

    // Vimeo
    if (host.includes("vimeo.com")) {
      const id = u.pathname.split("/").filter(Boolean).pop();
      if (id && /^\d+$/.test(id)) {
        return { type: "iframe", embedUrl: `https://player.vimeo.com/video/${id}`, provider: "Vimeo" };
      }
    }

    // Google Drive
    if (host.includes("drive.google.com")) {
      const match = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = match?.[1] || u.searchParams.get("id");
      if (id) {
        return { type: "iframe", embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(id)}/preview`, provider: "Google Drive" };
      }
    }

    // Direct MP4 / WebM
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(u.pathname)) {
      return { type: "video", embedUrl: urlStr, provider: "Direct Video" };
    }

    return { type: "link", embedUrl: urlStr, provider: "External Video" };
  } catch {
    return null;
  }
}

export function triggerPrint(html) {
  const mount = document.getElementById("printMount");
  if (!mount) return;
  mount.innerHTML = html;
  setTimeout(() => window.print(), 120);
}

/** Palette for colorful course cards */
export const COURSE_GRADIENTS = [
  "linear-gradient(135deg, #1D4ED8 0%, #3B82F6 100%)",
  "linear-gradient(135deg, #047857 0%, #10B981 100%)",
  "linear-gradient(135deg, #6D28D9 0%, #8B5CF6 100%)",
  "linear-gradient(135deg, #B45309 0%, #F59E0B 100%)",
  "linear-gradient(135deg, #BE123C 0%, #F43F5E 100%)",
  "linear-gradient(135deg, #0E7490 0%, #06B6D4 100%)",
];

export function courseGradient(course, idx = 0) {
  if (course?.colorTheme && String(course.colorTheme).startsWith("linear-gradient")) return course.colorTheme;
  return COURSE_GRADIENTS[idx % COURSE_GRADIENTS.length];
}

export function numberToWords(num) {
  const n = Math.round(Number(num || 0));
  if (!Number.isFinite(n) || n <= 0) return "Zero";
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const belowThousand = (x) => {
    if (x === 0) return "";
    if (x < 20) return ones[x];
    if (x < 100) return `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`;
    return `${ones[Math.floor(x / 100)]} Hundred${x % 100 ? " " + belowThousand(x % 100) : ""}`;
  };
  const parts = [];
  const millions = Math.floor(n / 1000000);
  const thousands = Math.floor((n % 1000000) / 1000);
  const rest = n % 1000;
  if (millions) parts.push(`${belowThousand(millions)} Million`);
  if (thousands) parts.push(`${belowThousand(thousands)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ").trim();
}

export function currencyAmountWords(amount, currency = "PKR") {
  const word = numberToWords(amount);
  const prefix = String(currency).toUpperCase() === "PKR" ? "Rupees" : String(currency || "Rupees");
  return `${prefix} ${word} Only`;
}

export function renderPseudoBarcode(seedText) {
  const txt = String(seedText || "ABC-LMS-DOC");
  let x = 0;
  const bars = [];
  for (let i = 0; i < 36; i++) {
    const code = txt.charCodeAt(i % txt.length) + i * 7;
    const w = (code % 3) + 1.5;
    if (code % 2 === 0 || i % 3 === 0) {
      bars.push(`<rect x="${x}" y="0" width="${w}" height="28" fill="#0F172A" />`);
    }
    x += w + ((code % 2) + 1.4);
  }
  return `<svg viewBox="0 0 ${Math.ceil(x)} 28" width="100%" height="26" preserveAspectRatio="none" aria-hidden="true">${bars.join("")}</svg>`;
}

/**
 * Dual-Template Print-Ready Fee Challan HTML Builder
 * Supports:
 *  - "single": Institute Single-Copy Itemized Fee Challan (Bank + EasyPaisa/JazzCash + Late Fine)
 *  - "4copy": 4-Copy Printable Bank Challan on A4 (Student Copy, Campus Copy, Accounts Copy, Bank Copy)
 */
export function buildChallanPrintHtml({
  schoolName = "Institute Portal",
  tagline = "",
  address = "",
  phone = "",
  logoUrl = "",
  currency = "PKR",
  student = {},
  fee = {},
  cfg = {},
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(cfg.accentColor || "")) ? cfg.accentColor : "#1E3A8A";
  const templateType = cfg.templateType === "4copy" ? "4copy" : "single";
  const challanNo = fee.challanNo || fee.id?.slice(-6).toUpperCase() || String(Date.now()).slice(-6);
  const stuName = student.studentName || student.name || fee.studentName || "Student";
  const stuId = student.studentId || student.lmsPortalId || student.rollNo || "-";
  const stuClass = student.className || fee.className || "-";
  const sessionLabel = student.currentSession || cfg.sessionLabel || "";
  const issueDate = fee.dateStr || todayStr();
  const dueDate = fee.dueDate || cfg.defaultDueDate || issueDate;
  const validityDate = fee.validityDate || cfg.defaultValidityDate || dueDate;
  const bankName = cfg.bankName || "Bank Account";
  const bankAccount = cfg.bankAccount || "Configure in Admin Settings";
  const altLabel = cfg.walletLabel || "EasyPaisa / JazzCash";
  const altNumber = cfg.walletNumber || "-";
  const lateFinePerDay = Number(fee.lateFinePerDay ?? cfg.lateFinePerDay ?? 0);
  const noteText = cfg.challanNote || "All fee are non refundable.";

  const totalBilled = Number(fee.feeAmount || 0);
  const breakdown = {
    tuition: Number(fee.tuitionFee ?? (/tuition/i.test(fee.category || "") ? totalBilled : 0)),
    fine: Number(fee.fineFee ?? (/fine/i.test(fee.category || "") ? totalBilled : 0)),
    admission: Number(fee.admissionFee ?? (/admission/i.test(fee.category || "") ? totalBilled : 0)),
    reg: Number(fee.regFee ?? (/reg/i.test(fee.category || "") ? totalBilled : 0)),
    verif: Number(fee.verifFee ?? (/verif/i.test(fee.category || "") ? totalBilled : 0)),
    exam: Number(fee.examFee ?? (/exam/i.test(fee.category || "") ? totalBilled : 0)),
    hostel: Number(fee.hostelFee ?? (/hostel/i.test(fee.category || "") ? totalBilled : 0)),
  };
  const itemSum = Object.values(breakdown).reduce((a, b) => a + b, 0);
  if (itemSum === 0 && totalBilled > 0) breakdown.tuition = totalBilled;
  const grandTotal = itemSum > 0 ? itemSum : totalBilled;
  const afterDue = Number(fee.afterDueAmount || (grandTotal + (lateFinePerDay > 0 ? lateFinePerDay * 5 : 0)));

  if (templateType === "4copy") {
    const copies = ["Student Copy", "Campus Copy", "Accounts Copy", "Bank Copy"];
    const channelsHtml = (cfg.paymentChannels || "1. Deposit at designated Bank Branch\n2. IBFT / Mobile Banking App\n3. EasyPaisa / JazzCash Bill Payment")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((line) => `<div>${esc(line)}</div>`)
      .join("");

    return `
      <div class="challan-4copy-page" style="--challan-accent:${esc(accent)};">
        ${copies.map((copyLabel) => `
          <div class="challan-strip">
            <div class="challan-side-label">${esc(copyLabel)}</div>
            <div class="challan-strip-body">
              <div class="challan-strip-head">
                <div class="challan-brand-row">
                  ${logoUrl ? `<img class="challan-logo" src="${esc(logoUrl)}" alt="Logo" />` : `<div class="challan-logo-box">${esc(schoolName.charAt(0))}</div>`}
                  <div>
                    <div class="challan-inst-name">${esc(schoolName)}</div>
                    <div class="challan-inst-sub">${esc(tagline || address || "Official Fee Voucher")}</div>
                  </div>
                </div>
                <div class="challan-due-tag">Due Date: <strong>${esc(formatShortDate(dueDate))}</strong></div>
              </div>

              <div class="challan-strip-grid">
                <div class="challan-meta-col">
                  <div><span>Issue Date:</span> <strong>${esc(formatShortDate(issueDate))}</strong></div>
                  <div><span>Fee Period:</span> <strong>${esc(fee.feePeriod || fee.category || "Tuition Fee")}</strong></div>
                  <div><span>Challan ID:</span> <strong>${esc(challanNo)}</strong></div>
                  <div><span>Student ID:</span> <strong>${esc(stuId)}</strong></div>
                  <div><span>Class / Sec:</span> <strong>${esc(stuClass)}</strong></div>
                  <div><span>Bank / Code:</span> <strong>${esc(bankName)} (${esc(bankAccount)})</strong></div>
                </div>
                <div class="challan-amt-col">
                  <table>
                    <thead><tr><th>Fee Description</th><th style="text-align:right;">Amount (${esc(currency)})</th></tr></thead>
                    <tbody>
                      <tr><td>${esc(fee.category || "Institute Fee")}</td><td style="text-align:right;">${grandTotal.toLocaleString()}</td></tr>
                      <tr><td><strong>Amount Payable (Within Due Date)</strong></td><td style="text-align:right;"><strong>${grandTotal.toLocaleString()}</strong></td></tr>
                      <tr><td colspan="2" class="challan-words">${esc(currencyAmountWords(grandTotal, currency))}</td></tr>
                      <tr><td>Amount Payable (After Due Date)</td><td style="text-align:right;">${afterDue.toLocaleString()}</td></tr>
                      <tr><td colspan="2" class="challan-words">${esc(currencyAmountWords(afterDue, currency))}</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div class="challan-strip-foot">
                <div class="challan-channels">
                  <strong>NOTE: Fee may be deposited via:</strong>
                  <div class="challan-chan-grid">${channelsHtml}</div>
                </div>
                <div class="challan-barcode-mini">${renderPseudoBarcode(`${challanNo}-${stuId}`)}</div>
              </div>
              <div class="challan-pv-line">
                <span>&gt;&gt;&gt; P.V. # ${esc(stuId)} &gt;&gt;&gt; Challan: ${esc(challanNo)} &gt;&gt;&gt; Name: ${esc(stuName.toUpperCase())} &gt;&gt;&gt; Status: ${esc(fee.status || "Pending")}</span>
              </div>
            </div>
          </div>
        `).join("")}
      </div>
    `;
  }

  return `
    <div class="challan-single-sheet" style="--challan-accent:${esc(accent)};">
      <div class="cs-top-row">
        <div class="cs-brand">
          ${logoUrl ? `<img class="cs-logo" src="${esc(logoUrl)}" alt="Logo" />` : `<div class="cs-logo-fallback">${esc(schoolName.charAt(0))}</div>`}
          <div>
            <h2>${esc(schoolName)}</h2>
            <div class="tiny muted">${esc(address || tagline || "")} ${phone ? `• ${esc(phone)}` : ""}</div>
          </div>
        </div>
        <div class="cs-challan-no">
          <span>Fee Challan No.</span>
          <strong>${esc(challanNo)}</strong>
        </div>
      </div>

      <div class="cs-bank-row">
        <div><span>${esc(bankName)}:</span> <strong>${esc(bankAccount)}</strong></div>
        <div><span>${esc(altLabel)}:</span> <strong>${esc(altNumber)}</strong></div>
      </div>

      <div class="cs-stu-row">
        <div><span>Name:</span> <strong>${esc(stuName)}</strong></div>
        <div><span>Class / Program:</span> <strong>${esc(stuClass)}</strong></div>
        <div><span>Session:</span> <strong>${esc(sessionLabel || "-")}</strong></div>
        <div><span>Roll / ID:</span> <strong>${esc(stuId)}</strong></div>
      </div>

      <div class="cs-dates-row">
        <div><span>Fee From:</span> <strong>${esc(fee.feePeriod || fee.category || "-")}</strong></div>
        <div><span>Issue Date:</span> <strong>${esc(formatShortDate(issueDate))}</strong></div>
        <div><span>Due Date:</span> <strong>${esc(formatShortDate(dueDate))}</strong></div>
        <div><span>Validity:</span> <strong>${esc(formatShortDate(validityDate))}</strong></div>
      </div>

      <table class="cs-fee-table">
        <thead>
          <tr>
            <th>Tuition Fee</th><th>Fine</th><th>Admission Fee</th><th>Reg Fee</th>
            <th>Verif Fee</th><th>Exam Fee</th><th>Hostel Fee</th><th>Total (${esc(currency)})</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>${breakdown.tuition ? breakdown.tuition.toLocaleString() : "-"}</td>
            <td>${breakdown.fine ? breakdown.fine.toLocaleString() : "-"}</td>
            <td>${breakdown.admission ? breakdown.admission.toLocaleString() : "-"}</td>
            <td>${breakdown.reg ? breakdown.reg.toLocaleString() : "-"}</td>
            <td>${breakdown.verif ? breakdown.verif.toLocaleString() : "-"}</td>
            <td>${breakdown.exam ? breakdown.exam.toLocaleString() : "-"}</td>
            <td>${breakdown.hostel ? breakdown.hostel.toLocaleString() : "-"}</td>
            <td><strong>${grandTotal.toLocaleString()}</strong></td>
          </tr>
        </tbody>
      </table>

      <div class="cs-bottom-meta">
        <div>
          <div class="tiny"><strong>In Words:</strong> ${esc(currencyAmountWords(grandTotal, currency))} &nbsp;|&nbsp; <strong>Paid:</strong> ${esc(currency)} ${Number(fee.paidAmount || 0).toLocaleString()} (${esc(fee.status || "Pending")})</div>
          <div class="tiny"><strong>Note:</strong> ${esc(noteText)} ${lateFinePerDay > 0 ? `${esc(currency)} ${lateFinePerDay} per day late fee fine after due date.` : ""}</div>
        </div>
        <div class="cs-sign-box">
          <div class="cs-sig-line">Accounts / Cashier Sig &amp; Stamp</div>
        </div>
      </div>
    </div>
  `;
}

/** Landscape Short-Course Certificate / Diploma Printer (Image 3 style) */
export function buildDiplomaCertificateHtml({
  schoolName = "Learning Institute",
  address = "",
  phone = "",
  email = "",
  logoUrl = "",
  principalName = "Principal / Director",
  diploma = {},
  accentColor = "#4C1D95",
}) {
  const accent = /^#[0-9a-fA-F]{6}$/.test(String(accentColor || "")) ? accentColor : "#4C1D95";
  const stuName = diploma.studentName || "Student Name";
  const fatherName = diploma.fatherName || "";
  const relation = diploma.relationLabel || "S/O - D/O";
  const courseTitle = diploma.courseTitle || "Certificate Course";
  const durationLabel = diploma.durationLabel || `${diploma.durationMonths || 3} Month Course`;
  const topics = Array.isArray(diploma.syllabusTopics)
    ? diploma.syllabusTopics
    : String(diploma.syllabusTopics || "").split(",").map((x) => x.trim()).filter(Boolean);
  const serial = diploma.serialNo || "CERT-001";
  const issueDate = formatShortDate(diploma.issuedAtLabel || todayStr());

  return `
    <div class="diploma-cert-sheet" style="--cert-accent:${esc(accent)};">
      <div class="diploma-ribbon-border">
        <div class="diploma-top-banner">
          <div class="diploma-banner-title">${esc(schoolName.toUpperCase())}</div>
          ${address ? `<div class="diploma-banner-sub">${esc(address)}</div>` : ""}
        </div>

        <div class="diploma-meta-strip">
          <div>
            <div><strong>Roll / Reg No:</strong> ${esc(diploma.rollNo || diploma.studentPortalId || "-")}</div>
            <div class="tiny muted"><strong>Cert ID:</strong> ${esc(serial)}</div>
          </div>
          <div class="diploma-brand-center">
            ${logoUrl ? `<img src="${esc(logoUrl)}" alt="Crest" class="diploma-crest" />` : `<div class="diploma-crest-fallback">🎓</div>`}
            <div class="diploma-cert-heading">CERTIFICATE OF COMPLETION</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Date of Issue:</strong></div>
            <div>${esc(issueDate)}</div>
            ${diploma.photoUrl ? `<img src="${esc(diploma.photoUrl)}" alt="${esc(stuName)}" class="diploma-stu-photo" />` : ""}
          </div>
        </div>

        <div class="diploma-narrative">
          <div class="diploma-intro">This Certificate has been awarded to</div>
          <div class="diploma-stu-name">${esc(stuName)}</div>
          ${fatherName ? `<div class="diploma-father">${esc(relation)} <strong>${esc(fatherName)}</strong></div>` : ""}
          <div class="diploma-intro" style="margin-top:6px;">For Successful Completion of</div>
          <div class="diploma-course-title">${esc(durationLabel)} — ${esc(courseTitle)}</div>
        </div>

        <div class="diploma-bottom-grid">
          <div class="diploma-courses-box">
            <div class="diploma-courses-hd">Courses / Modules Covered:</div>
            <div class="diploma-courses-list">
              ${topics.length ? topics.map((t) => `<span class="diploma-topic-tag">• ${esc(t)}</span>`).join("") : `<span>• Complete Practical &amp; Theoretical Curriculum Completed (${esc(diploma.lessonsCompleted || 0)} Verified Modules)</span>`}
            </div>
          </div>

          <div class="diploma-seal-col">
            <div class="diploma-gold-seal">
              <span>VERIFIED</span>
              <strong>${esc(diploma.grade ? `GRADE ${diploma.grade}` : "DIPLOMA")}</strong>
            </div>
            <div class="diploma-sig-block">
              <div class="diploma-sig-line"><strong>${esc(principalName)}</strong><br/><span>Principal / Controller</span></div>
            </div>
          </div>
        </div>

        <div class="diploma-footer-bar">
          <div>${esc(schoolName)} ${address ? `• ${esc(address)}` : ""} ${phone ? `• Ph: ${esc(phone)}` : ""} ${email ? `• ${esc(email)}` : ""}</div>
          <div class="diploma-barcode-box">${renderPseudoBarcode(`${serial}-${stuName}`)}</div>
        </div>
      </div>
    </div>
  `;
}
