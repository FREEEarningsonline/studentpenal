/**
 * ABC Student LMS Portal — Main Controller & Auth Orchestrator
 * Strictly NO Google Login required:
 *  - Students log in with Admin-issued Student ID + Password -> `/studentPortals/{sha256}`
 *  - Teachers log in with Admin-issued Teacher ID + Password -> `/teacherPortals/{sha256}`
 */
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";
import {
  SESSION_KEY,
  STUDENT_HASH_PREFIX,
  TEACHER_HASH_PREFIX,
  computeGradeInfo,
  db,
  esc,
  formatShortDate,
  getModeLabels,
  sha256Hex,
  showToast,
  todayStr,
} from "./lms-shared.js";
import {
  clearActiveTimers,
  hasActiveTimer,
  renderStudentAnnouncements,
  renderStudentAssignments,
  renderStudentAttendance,
  renderStudentCalendar,
  renderStudentCourses,
  renderStudentDownloads,
  renderStudentFees,
  renderStudentGrades,
  renderStudentQuizzes,
  renderLessonViewer,
} from "./student-views.js";
import {
  renderTeacherAssignments,
  renderTeacherAttendance,
  renderTeacherDashboard,
  renderTeacherGdb,
  renderTeacherLessons,
  renderTeacherMdb,
  renderTeacherNotices,
  renderTeacherQuizzes,
  renderTeacherSchedule,
} from "./teacher-views.js";
import {
  renderStudentDatesheet,
  renderStudentEidCard,
  renderStudentHandbook,
  renderStudentProgress,
  renderStudentSchedule,
  renderStudentScheme,
} from "./student-phase2.js";
import {
  renderStudentCourseSelection,
  renderStudentDiplomas,
  renderStudentGdb,
  renderStudentMdb,
  renderStudentServices,
  renderStudentTickets,
} from "./student-phase3.js";

const STUDENT_NAV = [
  { id: "courses", icon: "📚", label: "My Courses" },
  { id: "lessons", icon: "🎬", label: "4-Step Lessons" },
  { id: "assignments", icon: "📝", label: "Assignments" },
  { id: "quizzes", icon: "⏱️", label: "Quizzes" },
  { id: "gdb", icon: "💬", label: "GDB Discussions" },
  { id: "mdb", icon: "🗣️", label: "MDB Community" },
  { id: "calendar", icon: "🗓️", label: "To Do Calendar" },
  { id: "progress", icon: "📈", label: "Progress Charts" },
  { id: "grades", icon: "📊", label: "Grade Book & Calc" },
  { id: "attendance", icon: "✅", label: "Attendance" },
  { id: "fees", icon: "💳", label: "Account Book (Fees)" },
  { id: "diplomas", icon: "🏆", label: "Diplomas & Certs" },
  { id: "selection", icon: "✅", label: "Course Selection" },
  { id: "datesheet", icon: "🎫", label: "Datesheet & Slip" },
  { id: "schedule", icon: "🕒", label: "Lecture Schedule" },
  { id: "scheme", icon: "📖", label: "Study Scheme" },
  { id: "services", icon: "🏛️", label: "Student Services" },
  { id: "tickets", icon: "🎧", label: "Helpdesk Tickets" },
  { id: "eid", icon: "🪪", label: "Digital e-ID Card" },
  { id: "announcements", icon: "📢", label: "Notice Board" },
  { id: "downloads", icon: "📥", label: "Downloads / Slides" },
  { id: "handbook", icon: "📘", label: "Student Handbook" },
];

const TEACHER_NAV = [
  { id: "t_dashboard", icon: "📊", label: "My Courses" },
  { id: "t_lessons", icon: "🎬", label: "Lessons Manager" },
  { id: "t_assignments", icon: "📝", label: "Assignments & Grade" },
  { id: "t_quizzes", icon: "⏱️", label: "Timed Quizzes" },
  { id: "t_gdb", icon: "💬", label: "GDB & Grading" },
  { id: "t_mdb", icon: "🗣️", label: "MDB Moderation" },
  { id: "t_schedule", icon: "🕒", label: "My Schedule" },
  { id: "t_notices", icon: "📢", label: "Announcements" },
  { id: "t_attendance", icon: "✅", label: "Quick Attendance" },
];

const state = {
  loginRole: "student",
  role: "student",
  session: null,
  lmsConfig: { educationMode: "school", passingPercent: 40, minVideoWatchPct: 25, allowStudentSubmissions: true, handbookText: "", courseSelectionOpen: false, courseSelectionDeadline: "", maxCourseCredits: 18 },
  courses: [],
  lessons: [],
  assignments: [],
  quizzes: [],
  submissions: [],
  announcements: [],
  lessonProgress: [],
  gdbList: [],
  mdbPosts: [],
  serviceRequests: [],
  tickets: [],
  courseSelections: [],
  diplomas: [],
  mdbMineOnly: false,
  ticketSearch: "",
  studentAttendance: [],
  studentFees: [],
  studentExams: [],
  allExams: [],
  academics: [],
  studyScheme: [],
  handbookItems: [],
  handbookSearch: "",
  schemeTermFilter: "ALL",
  globalNotices: [],
  schoolStudents: [],
  activeView: "courses",
  selectedCourseId: "",
  selectedLessonId: "",
  lessonStep: "pre",
  navStack: [],
};

let unsubs = [];
let deferredInstallPrompt = null;

/* ==================== PWA INSTALL ==================== */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById("installPwaBtn");
  if (btn) btn.hidden = false;
});
document.getElementById("installPwaBtn").onclick = async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
  }
};

/* ==================== MODAL & DRAWER ==================== */
const modalBackdrop = document.getElementById("modalBackdrop");
const closeModal = () => { modalBackdrop.hidden = true; };
function openModal(title, bodyHtml, onMount) {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHtml;
  modalBackdrop.hidden = false;
  if (onMount) onMount(document.getElementById("modalBody"));
}
document.getElementById("modalCloseBtn").onclick = closeModal;
modalBackdrop.onclick = (e) => { if (e.target === modalBackdrop) closeModal(); };

const sidebar = document.getElementById("sidebar");
const drawerBackdrop = document.getElementById("drawerBackdrop");
const closeDrawer = () => { sidebar.classList.remove("open"); drawerBackdrop.classList.remove("open"); };
document.getElementById("menuToggleBtn").onclick = () => { sidebar.classList.toggle("open"); drawerBackdrop.classList.toggle("open"); };
drawerBackdrop.onclick = closeDrawer;

/* ==================== LOGIN UI ==================== */
const loginIdLabel = document.getElementById("loginIdLabel");
const loginIdInput = document.getElementById("loginIdInput");
const loginPwdInput = document.getElementById("loginPwdInput");
const loginError = document.getElementById("loginError");
const roleTabStudent = document.getElementById("roleTabStudent");
const roleTabTeacher = document.getElementById("roleTabTeacher");

function setLoginRole(role) {
  state.loginRole = role;
  roleTabStudent.classList.toggle("active", role === "student");
  roleTabTeacher.classList.toggle("active", role === "teacher");
  loginIdLabel.textContent = role === "teacher" ? "Teacher Portal ID" : "Student ID";
  loginIdInput.placeholder = role === "teacher" ? "e.g. TCH-2041" : "e.g. STU-1042";
  loginError.hidden = true;
}
roleTabStudent.onclick = () => setLoginRole("student");
roleTabTeacher.onclick = () => setLoginRole("teacher");

document.getElementById("togglePwdBtn").onclick = () => {
  loginPwdInput.type = loginPwdInput.type === "password" ? "text" : "password";
};

document.getElementById("forgotPwdBtn").onclick = () => {
  openModal("Forgot Password Request", `
    <form id="forgotForm" class="form-stack">
      <p class="tiny muted">Send a reset request directly to your School/College Admin. They will verify your identity and reset your password.</p>
      <label>Your Portal ID * <input name="portalId" placeholder="e.g. STU-1042" required /></label>
      <label>Your Full Name * <input name="personName" required /></label>
      <label>Contact Phone / Email <input name="contact" /></label>
      <label>School Code (optional) <input name="schoolNote" placeholder="Campus / Class / Dept" /></label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="cancelFpBtn">Cancel</button>
        <button type="submit" class="btn btn-primary">Send Request</button>
      </div>
    </form>
  `, (root) => {
    root.querySelector("#cancelFpBtn").onclick = closeModal;
    root.querySelector("#forgotForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      if (state.session?.schoolUid) {
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsPasswordRequests"), {
          portalId: String(fd.get("portalId")).trim().toUpperCase(),
          personName: String(fd.get("personName")).trim(),
          contact: String(fd.get("contact") || "").trim(),
          schoolNote: String(fd.get("schoolNote") || "").trim(),
          status: "Pending",
          createdAt: serverTimestamp(),
        }).catch(() => {});
      } else {
        await addDoc(collection(db, "lmsPublicResetRequests"), {
          portalId: String(fd.get("portalId")).trim().toUpperCase(),
          personName: String(fd.get("personName")).trim(),
          contact: String(fd.get("contact") || "").trim(),
          schoolNote: String(fd.get("schoolNote") || "").trim(),
          role: state.loginRole,
          status: "Pending",
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      showToast("Reset request sent! Please contact your institution Admin.");
      closeModal();
    };
  });
};

/* Quick Links on Login Screen */
document.getElementById("qlDateSheetBtn").onclick = () => {
  openModal("📅 Exam Datesheet & Instructions", `
    <p class="muted">Sign in with your <strong>Student ID &amp; Password</strong> to view your personalized exam datesheet, schedules, and assignments.</p>
    <div class="notice-item">
      <h4>General Exam Instructions</h4>
      <p>1. Keep your Student ID &amp; Admit Card ready.<br/>2. Online quizzes auto-submit when the timer finishes.<br/>3. Switching browser tabs during a live quiz is logged for instructor review.</p>
    </div>
  `);
};
document.getElementById("qlNoticeBtn").onclick = () => {
  openModal("🔔 Notice Board", `
    <div class="notice-item"><h4>Welcome to the LMS Portal</h4><p>Sign in with your institution-issued ID &amp; Password to see live class announcements, homework, deadlines, and fee updates.</p></div>
  `);
};
document.getElementById("qlHandbookBtn").onclick = () => {
  openModal("📘 Student Handbook & Rules", `
    <div class="notice-item"><h4>How to Complete a 4-Step Lesson</h4><p>Every lecture has 4 steps: <strong>Pre-Assessment → Video Lecture (min 25% watch tracked) → Reading &amp; Slides → Post-Assessment</strong>.</p></div>
    <div class="notice-item"><h4>Dual Institute Mode</h4><p>Your portal automatically switches between <strong>School Mode (Class 1–12, Marks &amp; %)</strong> and <strong>College/University Mode (Semester, Credit Hours &amp; CGPA)</strong> as configured by Admin.</p></div>
    <div class="notice-item"><h4>Assignments &amp; Quizzes</h4><p>Upload work via Google Drive share links (set to "Anyone with the link can view"). Quiz scores auto-sync to your Grade Book.</p></div>
  `);
};
document.getElementById("qlContactBtn").onclick = () => {
  openModal("📞 Contact Support", `<p>Contact your school/college administration for ID, Password, course enrollment, or fee challan assistance.</p><p class="tiny muted">Platform Support: +92 03105784772 • nazimmustafa911@gmail.com</p>`);
};
document.getElementById("qlHelpBtn").onclick = () => {
  openModal("❓ Help & Quick Guide", `<p><strong>Students:</strong> Select <em>Student Login</em>, enter the ID &amp; Password given by your Admin.<br/><strong>Teachers:</strong> Select <em>Teacher Login</em>, enter your <code>TCH-XXXX</code> credentials to manage lessons, assignments, quizzes, and attendance.</p>`);
};

/* ==================== AUTHENTICATION ==================== */
async function authenticate(role, idRaw, pwdRaw) {
  loginError.hidden = true;
  const cleanId = String(idRaw || "").trim().toUpperCase();
  const cleanPwd = String(pwdRaw || "").trim();
  if (cleanId.length < 2 || !cleanPwd) {
    loginError.textContent = "Please enter both your Portal ID and Password.";
    loginError.hidden = false;
    return;
  }
  const btn = document.getElementById("loginSubmitBtn");
  btn.disabled = true;
  try {
    const prefix = role === "teacher" ? TEACHER_HASH_PREFIX : STUDENT_HASH_PREFIX;
    const colName = role === "teacher" ? "teacherPortals" : "studentPortals";
    const keyHash = await sha256Hex(`${prefix}|${cleanId}|${cleanPwd}`);
    const snap = await getDoc(doc(db, colName, keyHash));
    if (!snap.exists()) {
      throw new Error(role === "teacher"
        ? "Invalid Teacher ID or Password. Ask your Admin to check Teachers & HR."
        : "Invalid Student ID or Password. Ask your Admin to generate & sync your Student LMS login.");
    }
    const data = snap.data();
    if (data.active === false) {
      throw new Error("Your LMS account is currently disabled. Contact your institution Admin.");
    }
    if (!data.schoolUid) {
      throw new Error("Account is missing institution link. Ask your Admin to click Sync Student LMS.");
    }
    state.role = role;
    state.session = { ...data, keyHash, role };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ role, keyHash }));
    bootWorkspace();
  } catch (err) {
    loginError.textContent = err?.message || "Unable to sign in.";
    loginError.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

document.getElementById("lmsLoginForm").onsubmit = (e) => {
  e.preventDefault();
  authenticate(state.loginRole, loginIdInput.value, loginPwdInput.value);
};

/* ==================== LIVE FIRESTORE SYNC ==================== */
function stopListeners() {
  unsubs.forEach((u) => { try { u(); } catch {} });
  unsubs = [];
}

function startLiveSync() {
  stopListeners();
  const uid = state.session?.schoolUid;
  if (!uid) return;

  const watch = (colName, handler) => {
    unsubs.push(onSnapshot(collection(db, "users", uid, colName), (snap) => {
      handler(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      if (!hasActiveTimer()) renderCurrentView();
    }, (err) => {
      console.warn(`Live sync warning [${colName}]:`, err?.message || err);
    }));
  };

  // School settings + Dual Mode toggle (`educationMode`: school | college)
  unsubs.push(onSnapshot(doc(db, "users", uid), (s) => {
    if (s.exists()) {
      const d = s.data();
      state.session.schoolName = d.schoolName || state.session.schoolName;
      state.session.schoolLogoUrl = d.logoUrl || state.session.schoolLogoUrl;
      state.session.currency = d.defaultCurrency || state.session.currency || "PKR";
      state.session.currentSession = d.currentSession || state.session.currentSession || "2025-2026";
      state.lmsConfig = {
        ...state.lmsConfig,
        ...(d.lmsConfig || {}),
        tagline: d.tagline || state.lmsConfig.tagline || "",
        campusPhone: d.phone || state.lmsConfig.campusPhone || "",
        campusEmail: d.email || state.lmsConfig.campusEmail || "",
        campusAddress: d.address || state.lmsConfig.campusAddress || "",
        educationMode: d.lmsConfig?.educationMode || d.educationMode || state.session.educationMode || "school",
      };
      updateChrome();
      if (!hasActiveTimer()) renderCurrentView();
    }
  }));

  // Keep session snapshot fresh
  const portalCol = state.role === "teacher" ? "teacherPortals" : "studentPortals";
  if (state.session.keyHash) {
    unsubs.push(onSnapshot(doc(db, portalCol, state.session.keyHash), (s) => {
      if (s.exists()) {
        const d = s.data();
        if (d.active === false) {
          showToast("Your LMS access was disabled by Admin.", true);
          doLogout();
          return;
        }
        state.session = { ...state.session, ...d };
        updateChrome();
      }
    }));
  }

  watch("lmsCourses", (arr) => { state.courses = arr; });
  watch("lmsLessons", (arr) => { state.lessons = arr; });
  watch("lmsAssignments", (arr) => { state.assignments = arr; });
  watch("lmsQuizzes", (arr) => { state.quizzes = arr; });
  watch("lmsSubmissions", (arr) => { state.submissions = arr; });
  watch("lmsAnnouncements", (arr) => { state.announcements = arr; });
  watch("lmsLessonProgress", (arr) => { state.lessonProgress = arr; });
  watch("academics", (arr) => { state.academics = arr; });
  watch("lmsStudyScheme", (arr) => { state.studyScheme = arr; });
  watch("lmsHandbook", (arr) => { state.handbookItems = arr; });
  watch("lmsGdb", (arr) => { state.gdbList = arr; });
  watch("lmsMdb", (arr) => { state.mdbPosts = arr; });
  watch("lmsServiceRequests", (arr) => { state.serviceRequests = arr; });
  watch("lmsTickets", (arr) => { state.tickets = arr; });
  watch("lmsCourseSelections", (arr) => { state.courseSelections = arr; });
  watch("lmsDiplomas", (arr) => { state.diplomas = arr; });
  watch("communications", (arr) => {
    state.globalNotices = arr.filter((c) => /all|student|parent|teacher/i.test(c.audience || ""));
    const badge = document.getElementById("notifCountBadge");
    if (badge) {
      badge.textContent = String(state.globalNotices.length);
      badge.hidden = !state.globalNotices.length;
    }
  });

  if (state.role === "student") {
    const stuName = String(state.session.studentName || "").toLowerCase();
    const stuRoll = String(state.session.rollNo || "").toLowerCase();
    watch("attendance", (arr) => {
      state.studentAttendance = arr
        .filter((a) => a.recordType !== "Staff" && String(a.personName || "").toLowerCase() === stuName)
        .sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));
    });
    watch("fees", (arr) => {
      state.studentFees = arr
        .filter((f) => String(f.studentName || "").toLowerCase() === stuName)
        .sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));
    });
    watch("exams", (arr) => {
      state.allExams = arr;
      state.studentExams = arr.filter((e) =>
        String(e.studentName || "").toLowerCase() === stuName ||
        (stuRoll && String(e.rollNo || "").toLowerCase() === stuRoll)
      );
    });
  } else {
    watch("students", (arr) => {
      state.schoolStudents = arr.filter((s) => s.status !== "Inactive");
    });
  }
}

/* ==================== WORKSPACE CHROME & NAVIGATION ==================== */
function computeOverallSummary() {
  const L = getModeLabels(state.lmsConfig.educationMode);
  const passingPct = Number(state.lmsConfig.passingPercent || 40);
  const stuKey = state.session?.studentDocId || state.session?.studentId;
  const subs = state.submissions.filter((s) =>
    s.graded && (s.studentDocId === stuKey || s.studentPortalId === String(state.session?.studentId || "").toUpperCase())
  );
  const tot = subs.reduce((a, x) => a + Number(x.totalMarks || 0), 0);
  const obt = subs.reduce((a, x) => a + Number(x.obtainedMarks || 0), 0);
  const pct = tot > 0 ? Math.round((obt * 100) / tot) : 0;
  const gi = computeGradeInfo(pct, passingPct);
  return {
    pct,
    gpa: gi.gpa.toFixed(2),
    display: tot > 0 ? (L.isCollege ? `${gi.gpa.toFixed(2)} GPA` : `${pct}%`) : "—",
  };
}

function updateChrome() {
  const L = getModeLabels(state.lmsConfig.educationMode);
  document.getElementById("sideSchoolName").textContent = state.session?.schoolName || "ABC Learning LMS";
  document.getElementById("sideModeLabel").textContent = state.role === "teacher" ? "Teacher LMS Panel" : L.modeBadge;
  const logoEl = document.getElementById("sideSchoolLogo");
  logoEl.innerHTML = state.session?.schoolLogoUrl ? `<img src="${esc(state.session.schoolLogoUrl)}" alt="Logo" />` : (state.role === "teacher" ? "👩‍🏫" : "🎓");

  const displayName = state.role === "teacher" ? (state.session?.teacherName || "Teacher") : (state.session?.studentName || "Student");
  const displayId = state.role === "teacher" ? (state.session?.teacherId || "-") : (state.session?.studentId || "-");
  document.getElementById("sideUserName").textContent = displayName;
  document.getElementById("sideUserId").textContent = `ID: ${displayId}`;
  const avEl = document.getElementById("sideAvatar");
  avEl.innerHTML = state.session?.photoUrl ? `<img src="${esc(state.session.photoUrl)}" alt="${esc(displayName)}" />` : esc(displayName.charAt(0).toUpperCase());

  document.getElementById("modePill").textContent = `${L.modeIcon} ${L.modeBadge}`;
  document.getElementById("topReportBtn").hidden = state.role !== "student";

  const navItems = state.role === "teacher" ? TEACHER_NAV : STUDENT_NAV;
  document.getElementById("sideNav").innerHTML = navItems.map((n) => `
    <button class="nav-item ${state.activeView === n.id ? "active" : ""}" data-nav="${esc(n.id)}">
      <span>${n.icon}</span>
      <span>${esc(n.label === "My Courses" && state.role === "student" ? L.coursesLabel : n.label)}</span>
    </button>
  `).join("");
  document.querySelectorAll("#sideNav .nav-item").forEach((b) => {
    b.onclick = () => navigate(b.dataset.nav);
  });
}

function updateBackBtn() {
  document.getElementById("navBackBtn").hidden = state.navStack.length <= 1;
}

function navigate(viewId, push = true) {
  clearActiveTimers();
  if (push && state.activeView !== viewId) {
    state.navStack.push(viewId);
    try { history.pushState({ viewId }, "", `#${viewId}`); } catch {}
  }
  state.activeView = viewId;
  updateBackBtn();
  updateChrome();
  closeDrawer();
  renderCurrentView();
  window.scrollTo({ top: 0, behavior: "instant" });
}

document.getElementById("navBackBtn").onclick = () => {
  if (state.navStack.length > 1) {
    state.navStack.pop();
    navigate(state.navStack[state.navStack.length - 1], false);
  }
};
window.addEventListener("popstate", (e) => {
  if (e.state?.viewId) {
    if (state.navStack.length > 1) state.navStack.pop();
    navigate(e.state.viewId, false);
  }
});

document.getElementById("topReportBtn").onclick = () => navigate("grades");
document.getElementById("notifBellBtn").onclick = () => navigate(state.role === "teacher" ? "t_notices" : "announcements");
document.getElementById("sideRefreshBtn").onclick = () => {
  startLiveSync();
  showToast("Synced with live cloud database!");
};

function renderCurrentView() {
  if (!state.session) return;
  const host = document.getElementById("contentHost");
  const L = getModeLabels(state.lmsConfig.educationMode);
  const ctx = { navigate, openModal, closeModal, computeOverallSummary };

  const titles = {
    courses: [L.coursesLabel, `${L.modeBadge} • Track lessons, assignments & quizzes`],
    lessons: ["4-Step Sequential Lesson Viewer", "Pre-Assessment → Video → Reading & Slides → Post-Assessment"],
    assignments: ["Assignments", "Download questions, submit work links & review teacher grades"],
    quizzes: ["Timed MCQ Quizzes", "Attempt online quizzes with live countdown timer"],
    gdb: ["Graded Discussion Board (GDB)", "Submit discussion responses & view graded scores"],
    mdb: ["MDB Community & Q&A", "Ask concept questions & read instructor replies"],
    calendar: ["To Do Calendar", "Track upcoming assignments, quizzes & fee deadlines"],
    progress: ["Progress & Analytics", "Attendance donut, completion progress & Pre vs Post comparison"],
    grades: [L.scoreHeading, `Live grades & ${L.calcTitle}`],
    diplomas: ["Diplomas & Short Courses", "Track course durations & print verified completion certificates"],
    attendance: ["Attendance Register", "View daily present/absent records"],
    fees: ["Account Book & Fee Challans", "Billed fees, paid receipts & printable challans"],
    selection: [`${L.courseLabel} Selection Window`, "Choose subjects/courses when Admin opens enrollment"],
    datesheet: ["Date Sheet & Exam Entrance Slip", "Exam schedule, entry code & printable entrance slip"],
    schedule: ["Weekly Lecture Schedule", "Monday–Saturday visual timetable grid"],
    scheme: ["Study Scheme & Syllabus", `Complete ${L.unitLabel}-wise subject plan & credits`],
    services: ["Student Services Portal", "Apply for certificates, fee installments & academic requests"],
    tickets: ["Helpdesk & Support Tickets", "Contact departments & track live Admin replies"],
    eid: ["Digital Student e-ID Card", "Printable Front & Back student identity card"],
    announcements: ["Notice Board & Announcements", "Course & campus updates"],
    downloads: ["Lecture Slides & Downloads", "Quick access to all course materials"],
    handbook: ["Student Handbook & Policies", "Searchable tree-view guide & institution rules"],
    t_dashboard: [`Teacher ${L.coursesLabel}`, "Manage only your assigned courses & students"],
    t_lessons: ["4-Step Lesson Manager", "Add video links, notes, slides & pre/post MCQs"],
    t_assignments: ["Assignments & Grading", "Create assignments and grade student submissions"],
    t_quizzes: ["Timed MCQ Quiz Builder", "Create timed quizzes and inspect student attempts"],
    t_gdb: ["GDB Topics & Grading", "Post graded discussion topics and score student answers"],
    t_mdb: ["MDB Moderation", "Reply to student questions & moderate course discussions"],
    t_schedule: ["My Teaching Schedule", "Weekly Monday–Saturday class timetable"],
    t_notices: ["Course Announcements", "Post updates directly to enrolled students"],
    t_attendance: ["Quick Class Attendance", "Syncs instantly with Admin, Parent & Student Portals"],
  };

  const [h, sub] = titles[state.activeView] || ["LMS Portal", ""];
  document.getElementById("pageHeading").textContent = h;
  document.getElementById("pageSubheading").textContent = sub;

  switch (state.activeView) {
    case "courses": return renderStudentCourses(host, state, ctx);
    case "lessons": return renderLessonViewer(host, state, ctx);
    case "assignments": return renderStudentAssignments(host, state, ctx);
    case "quizzes": return renderStudentQuizzes(host, state, ctx);
    case "gdb": return renderStudentGdb(host, state, ctx);
    case "mdb": return renderStudentMdb(host, state, ctx);
    case "calendar": return renderStudentCalendar(host, state, ctx);
    case "progress": return renderStudentProgress(host, state);
    case "grades": return renderStudentGrades(host, state, ctx);
    case "diplomas": return renderStudentDiplomas(host, state, ctx);
    case "attendance": return renderStudentAttendance(host, state);
    case "fees": return renderStudentFees(host, state, ctx);
    case "selection": return renderStudentCourseSelection(host, state, ctx);
    case "datesheet": return renderStudentDatesheet(host, state);
    case "schedule": return renderStudentSchedule(host, state);
    case "scheme": return renderStudentScheme(host, state);
    case "services": return renderStudentServices(host, state, ctx);
    case "tickets": return renderStudentTickets(host, state, ctx);
    case "eid": return renderStudentEidCard(host, state);
    case "announcements": return renderStudentAnnouncements(host, state);
    case "downloads": return renderStudentDownloads(host, state);
    case "handbook": return renderStudentHandbook(host, state);
    case "t_dashboard": return renderTeacherDashboard(host, state, ctx);
    case "t_lessons": return renderTeacherLessons(host, state, ctx);
    case "t_assignments": return renderTeacherAssignments(host, state, ctx);
    case "t_quizzes": return renderTeacherQuizzes(host, state, ctx);
    case "t_gdb": return renderTeacherGdb(host, state, ctx);
    case "t_mdb": return renderTeacherMdb(host, state, ctx);
    case "t_schedule": return renderTeacherSchedule(host, state);
    case "t_notices": return renderTeacherNotices(host, state, ctx);
    case "t_attendance": return renderTeacherAttendance(host, state, ctx);
  }
}

function bootWorkspace() {
  document.getElementById("loginScreen").hidden = true;
  document.getElementById("workspace").hidden = false;
  const startView = state.role === "teacher" ? "t_dashboard" : "courses";
  state.navStack = [startView];
  state.activeView = startView;
  updateChrome();
  updateBackBtn();
  startLiveSync();
  renderCurrentView();
}

function doLogout() {
  clearActiveTimers();
  stopListeners();
  sessionStorage.removeItem(SESSION_KEY);
  state.session = null;
  state.selectedCourseId = "";
  state.selectedLessonId = "";
  document.getElementById("workspace").hidden = true;
  document.getElementById("loginScreen").hidden = false;
  document.getElementById("lmsLoginForm").reset();
}
document.getElementById("logoutBtn").onclick = doLogout;

/* ==================== AUTO-RESTORE SESSION ==================== */
try {
  const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  if (saved?.keyHash && saved?.role) {
    const colName = saved.role === "teacher" ? "teacherPortals" : "studentPortals";
    getDoc(doc(db, colName, saved.keyHash)).then((snap) => {
      if (snap.exists() && snap.data().active !== false) {
        state.role = saved.role;
        state.session = { ...snap.data(), keyHash: saved.keyHash, role: saved.role };
        bootWorkspace();
      } else {
        sessionStorage.removeItem(SESSION_KEY);
      }
    }).catch(() => sessionStorage.removeItem(SESSION_KEY));
  }
} catch {}
