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
  return new Date().toISOString().slice(0, 10);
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

export function isWindowOpen(startStr, endStr) {
  const now = Date.now();
  if (startStr) {
    const s = new Date(String(startStr).includes("T") ? startStr : `${startStr}T00:00:00`).getTime();
    if (Number.isFinite(s) && now < s) return { open: false, state: "Upcoming" };
  }
  if (endStr) {
    const e = new Date(String(endStr).includes("T") ? endStr : `${endStr}T23:59:59`).getTime();
    if (Number.isFinite(e) && now > e) return { open: false, state: "Closed" };
  }
  return { open: true, state: "Open" };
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
  if (["active", "paid", "present", "pass", "open", "graded", "completed", "submitted", "attempted", "published", "approved", "resolved"].includes(s)) return "p-emerald";
  if (["pending", "late", "leave", "upcoming", "due soon", "in progress", "in review", "replied"].includes(s)) return "p-amber";
  if (["absent", "overdue", "blocked", "fail", "closed", "missed", "inactive", "expired", "rejected"].includes(s)) return "p-rose";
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
