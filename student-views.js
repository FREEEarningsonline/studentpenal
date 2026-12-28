/**
 * Student LMS Portal — Phase 1 Views
 * Covers: My Courses, 4-Step Lesson Viewer (no cheat/skip buttons),
 * Assignments, Timed MCQ Quizzes, Grade Book + Live CGPA/Marks Calculator,
 * Attendance, Fee Challans (Account Book), To-Do Calendar, Announcements & Downloads.
 */
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";
import {
  GRADING_SCHEME,
  buildChallanPrintHtml,
  computeGradeInfo,
  courseGradient,
  daysRemaining,
  db,
  esc,
  formatShortDate,
  getModeLabels,
  isAfterDueDate,
  isSafeUrl,
  isWindowOpen,
  parseVideoEmbed,
  pillClass,
  safeHref,
  showToast,
  todayStr,
  triggerPrint,
} from "./lms-shared.js";

let activeWatchTimer = null;
let activeQuizTimer = null;

export function hasActiveTimer() {
  return Boolean(activeWatchTimer || activeQuizTimer);
}

export function clearActiveTimers() {
  if (activeWatchTimer) {
    clearInterval(activeWatchTimer);
    activeWatchTimer = null;
  }
  if (activeQuizTimer) {
    clearInterval(activeQuizTimer);
    activeQuizTimer = null;
  }
}

export function getCourseEnrollmentMeta(course, state) {
  const map = state.session?.courseEnrollments || {};
  const entry = map[course.id] || {};
  const startDate = entry.startDate || course.startDate || "";
  let endDate = entry.endDate || course.endDate || "";
  if (!endDate && startDate && Number(course.durationMonths || 0) > 0) {
    const dt = new Date(`${String(startDate).slice(0, 10)}T00:00:00`);
    if (Number.isFinite(dt.getTime())) {
      dt.setMonth(dt.getMonth() + Number(course.durationMonths));
      endDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
    }
  }
  const remDays = endDate ? daysRemaining(endDate) : null;
  const expired = Boolean(endDate && isAfterDueDate(endDate));
  const locked = Boolean(expired && state.lmsConfig?.autoLockExpiredCourses);
  return { startDate, endDate, remDays, expired, locked };
}

async function maybeIssueCourseDiploma(course, state, lessons, progMap) {
  if (!course?.diplomaEligible || !lessons.length) return;
  const allDone = lessons.every((l) => isLessonCompleted(progMap.get(l.id)));
  if (!allDone) return;

  const uid = state.session?.schoolUid;
  const stuKey = state.session?.studentDocId || state.session?.studentId || "";
  if (!uid || !stuKey) return;

  const docId = `dip_${stuKey}_${course.id}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const existing = (state.diplomas || []).find((d) => d.id === docId || (d.studentDocId === stuKey && d.courseId === course.id));
  if (existing && existing.status === "Issued") return;

  const issueMode = state.lmsConfig?.diplomaIssueMode === "manual" ? "manual" : "auto";
  const nextStatus = issueMode === "auto" ? "Issued" : "Pending Approval";
  const durLabel = course.durationLabel || (course.durationMonths ? `${course.durationMonths} Month${Number(course.durationMonths) > 1 ? "s" : ""} Course` : "Short Course");

  await setDoc(doc(db, "users", uid, "lmsDiplomas", docId), {
    studentDocId: stuKey,
    studentPortalId: String(state.session?.studentId || "").toUpperCase(),
    studentName: state.session?.studentName || "Student",
    fatherName: state.session?.fatherName || "",
    rollNo: state.session?.rollNo || "",
    photoUrl: state.session?.photoUrl || "",
    courseId: course.id,
    courseCode: course.code || "CRS",
    courseTitle: course.title || "Certificate Course",
    durationMonths: Number(course.durationMonths || 3),
    durationLabel: durLabel,
    syllabusTopics: course.syllabusTopics || "",
    lessonsCompleted: lessons.length,
    serialNo: existing?.serialNo || `DIP-${Date.now().toString().slice(-6)}`,
    status: nextStatus,
    issuedAtLabel: nextStatus === "Issued" ? todayStr() : (existing?.issuedAtLabel || ""),
    requestedAtLabel: todayStr(),
    updatedAt: serverTimestamp(),
    createdAt: existing?.createdAt || serverTimestamp(),
  }, { merge: true });

  if (nextStatus === "Issued") {
    showToast("🎓 All lectures complete! Your Course Diploma is ready in Diplomas & Certs!");
  } else {
    showToast("🎓 All lectures complete! Diploma request sent to Admin for approval.");
  }
}

function studentCoursesFor(state) {
  const stuId = state.session?.studentDocId || "";
  const stuClass = String(state.session?.className || "").trim().toLowerCase();
  const explicitIds = Array.isArray(state.session?.enrolledCourseIds) ? state.session.enrolledCourseIds : [];
  return state.courses.filter((c) => {
    if (c.active === false) return false;
    if (explicitIds.includes(c.id)) return true;
    const cIds = Array.isArray(c.enrolledStudentIds) ? c.enrolledStudentIds : [];
    if (stuId && cIds.includes(stuId)) return true;
    const cClass = String(c.className || "").trim().toLowerCase();
    return cClass && stuClass && cClass === stuClass;
  });
}

function studentSubmissions(state) {
  const stuKey = state.session?.studentDocId || state.session?.studentId || "";
  return state.submissions.filter((s) =>
    s.studentDocId === stuKey ||
    (s.studentPortalId && s.studentPortalId.toUpperCase() === String(state.session?.studentId || "").toUpperCase())
  );
}

function lessonProgressMap(state) {
  const stuKey = state.session?.studentDocId || state.session?.studentId || "";
  const map = new Map();
  state.lessonProgress.forEach((p) => {
    if (p.studentDocId === stuKey || p.studentPortalId === String(state.session?.studentId || "").toUpperCase()) {
      map.set(p.lessonId, p);
    }
  });
  return map;
}

function isLessonCompleted(prog) {
  if (!prog) return false;
  return Boolean(prog.completed || (prog.preDone && prog.videoDone && prog.readingDone && prog.postDone));
}

function computeCourseStats(course, state, subs, progMap) {
  const lessons = state.lessons.filter((l) => l.courseId === course.id).sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
  const completedLessons = lessons.filter((l) => isLessonCompleted(progMap.get(l.id))).length;
  const pct = lessons.length ? Math.round((completedLessons * 100) / lessons.length) : 0;

  const assignments = state.assignments.filter((a) => a.courseId === course.id);
  const pendingAssign = assignments.filter((a) => !subs.some((s) => s.itemType === "assignment" && s.itemId === a.id)).length;

  const quizzes = state.quizzes.filter((q) => q.courseId === course.id);
  const pendingQuizzes = quizzes.filter((q) => !subs.some((s) => s.itemType === "quiz" && s.itemId === q.id)).length;

  const announcements = state.announcements.filter((a) => a.courseId === course.id).length;
  const downloads = lessons.filter((l) => isSafeUrl(l.slidesUrl) || isSafeUrl(l.readingUrl)).length;

  return { lessons, completedLessons, pct, assignments, pendingAssign, quizzes, pendingQuizzes, announcements, downloads };
}

/* ==================== 1. MY COURSES DASHBOARD ==================== */
export function renderStudentCourses(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  const subs = studentSubmissions(state);
  const progMap = lessonProgressMap(state);

  const totalPendingAssign = courses.reduce((acc, c) => acc + computeCourseStats(c, state, subs, progMap).pendingAssign, 0);
  const totalPendingQuiz = courses.reduce((acc, c) => acc + computeCourseStats(c, state, subs, progMap).pendingQuizzes, 0);

  const attList = state.studentAttendance || [];
  const presentCnt = attList.filter((a) => a.status === "Present" || a.status === "Late").length;
  const attPct = attList.length ? Math.round((presentCnt * 100) / attList.length) : Number(state.session?.attendancePercent ?? 100);

  const dueSoon = [
    ...state.assignments
      .filter((a) => courses.some((c) => c.id === a.courseId) && !subs.some((s) => s.itemType === "assignment" && s.itemId === a.id))
      .map((a) => ({ type: "Assignment", title: a.title, course: courses.find((c) => c.id === a.courseId)?.title || "", date: a.dueDate, nav: "assignments", courseId: a.courseId })),
    ...state.quizzes
      .filter((q) => courses.some((c) => c.id === q.courseId) && !subs.some((s) => s.itemType === "quiz" && s.itemId === q.id))
      .map((q) => ({ type: "Quiz", title: q.title, course: courses.find((c) => c.id === q.courseId)?.title || "", date: q.endDate, nav: "quizzes", courseId: q.courseId })),
  ].sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999"))).slice(0, 5);

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-tile kpi-blue">
        <div class="kpi-ico">📚</div>
        <div><span>${esc(L.coursesLabel)}</span><strong>${courses.length}</strong><small>${esc(state.session?.className || L.unitPlaceholder)}</small></div>
      </div>
      <div class="kpi-tile kpi-emerald">
        <div class="kpi-ico">✅</div>
        <div><span>Attendance</span><strong>${attPct}%</strong><small>${presentCnt} / ${attList.length || 0} Present</small></div>
      </div>
      <div class="kpi-tile kpi-amber">
        <div class="kpi-ico">📝</div>
        <div><span>Pending Tasks</span><strong>${totalPendingAssign + totalPendingQuiz}</strong><small>${totalPendingAssign} Assign • ${totalPendingQuiz} Quiz</small></div>
      </div>
      <div class="kpi-tile kpi-violet">
        <div class="kpi-ico">🎓</div>
        <div><span>${esc(L.scoreMetricLabel)}</span><strong>${esc(ctx.computeOverallSummary().display)}</strong><small>${esc(L.modeBadge)}</small></div>
      </div>
    </div>

    ${dueSoon.length ? `
      <div class="card">
        <div class="card-head">
          <h3>⏰ Upcoming Deadlines</h3>
          <button class="btn btn-sm btn-outline" id="openTodoCalBtn">View Calendar →</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Type</th><th>Title</th><th>${esc(L.courseLabel)}</th><th>Due Date</th><th>Action</th></tr></thead>
            <tbody>
              ${dueSoon.map((d) => {
                const rem = daysRemaining(d.date);
                const remText = rem === null ? "-" : rem < 0 ? "Overdue" : rem === 0 ? "Due Today" : `${rem}d left`;
                return `
                  <tr>
                    <td><span class="pill ${d.type === "Quiz" ? "p-blue" : "p-amber"}">${esc(d.type)}</span></td>
                    <td><strong>${esc(d.title)}</strong></td>
                    <td>${esc(d.course)}</td>
                    <td>${esc(formatShortDate(d.date))} <span class="tiny muted">(${remText})</span></td>
                    <td><button class="btn btn-sm btn-primary" data-jump-nav="${esc(d.nav)}" data-jump-course="${esc(d.courseId)}">Open →</button></td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    ` : ""}

    <div class="card-head" style="margin:6px 0 14px;">
      <h2 style="margin:0;color:var(--navy);">${esc(L.coursesLabel)} (${courses.length})</h2>
      <span class="tiny muted">${esc(L.unitLabel)}: <strong>${esc(state.session?.className || "-")}</strong></span>
    </div>

    ${courses.length ? `
      <div class="courses-grid">
        ${courses.map((c, idx) => {
          const st = computeCourseStats(c, state, subs, progMap);
          const meta = getCourseEnrollmentMeta(c, state);
          const isShort = c.courseType === "short_course" || Number(c.durationMonths || 0) > 0;
          return `
            <article class="course-card">
              <div class="course-head" style="background:${courseGradient(c, idx)};">
                <div>
                  <span class="course-code">${esc(c.code || "CRS")}${isShort ? ` • ${Number(c.durationMonths || 3)}M Course` : ""}</span>
                  <h3>${esc(c.title)}</h3>
                </div>
                <span class="course-meta-pill">${meta.locked ? "🔒 Expired" : `${Number(c.creditHours || L.defaultCredit)} ${esc(L.creditsShort)}`}</span>
              </div>
              <div class="course-body">
                <div class="course-teacher-row">
                  <div class="teacher-mini-avatar">${esc((c.teacherName || "T").charAt(0).toUpperCase())}</div>
                  <div>
                    <strong style="font-size:13.5px;display:block;">${esc(c.teacherName || `Assigned ${L.teacherLabel}`)}</strong>
                    <small class="muted">${esc(c.className || state.session?.className || "")} • ${st.lessons.length} Lessons${c.diplomaEligible ? " • 🏆 Diploma" : ""}</small>
                  </div>
                </div>
                ${meta.endDate ? `<div class="tiny muted">${meta.expired ? `⏱️ Duration ended ${formatShortDate(meta.endDate)}` : `⏳ Active until ${formatShortDate(meta.endDate)} (${meta.remDays}d left)`}</div>` : ""}
                <div class="progress-row">
                  <div class="progress-top">
                    <span>Lecture Progress</span>
                    <span>${st.completedLessons} / ${st.lessons.length} (${st.pct}%)</span>
                  </div>
                  <div class="progress-track"><div class="progress-fill" style="width:${st.pct}%"></div></div>
                </div>
              </div>
              <div class="course-actions-grid">
                <button class="c-act-btn" data-cact="lessons" data-cid="${esc(c.id)}">
                  <span class="c-act-ico">${meta.locked ? "🔒" : "🎬"}</span><span>Lessons</span>
                </button>
                <button class="c-act-btn" data-cact="assignments" data-cid="${esc(c.id)}">
                  <span class="c-act-ico">📝</span><span>Assignments</span>
                  ${st.pendingAssign ? `<em class="c-act-badge">${st.pendingAssign}</em>` : ""}
                </button>
                <button class="c-act-btn" data-cact="quizzes" data-cid="${esc(c.id)}">
                  <span class="c-act-ico">⏱️</span><span>Quizzes</span>
                  ${st.pendingQuizzes ? `<em class="c-act-badge">${st.pendingQuizzes}</em>` : ""}
                </button>
                <button class="c-act-btn" data-cact="announcements" data-cid="${esc(c.id)}">
                  <span class="c-act-ico">📢</span><span>Notices</span>
                  ${st.announcements ? `<em class="c-act-badge">${st.announcements}</em>` : ""}
                </button>
                <button class="c-act-btn" data-cact="downloads" data-cid="${esc(c.id)}">
                  <span class="c-act-ico">📥</span><span>Files</span>
                </button>
                <button class="c-act-btn" data-cact="grades" data-cid="${esc(c.id)}">
                  <span class="c-act-ico">📊</span><span>${esc(L.scoreMetricShort)}</span>
                </button>
              </div>
            </article>`;
        }).join("")}
      </div>
    ` : `
      <div class="empty-state">
        <div class="es-ico">📚</div>
        <h3>No ${esc(L.coursesLabel)} Assigned Yet</h3>
        <p class="muted">Ask your school/college Admin to create ${esc(L.courseLabel)}s for <strong>${esc(state.session?.className || "your class")}</strong> and assign them to your account.</p>
      </div>
    `}
  `;

  host.querySelector("#openTodoCalBtn")?.addEventListener("click", () => ctx.navigate("calendar"));
  host.querySelectorAll("[data-jump-nav]").forEach((btn) => {
    btn.onclick = () => {
      state.selectedCourseId = btn.dataset.jumpCourse || "";
      ctx.navigate(btn.dataset.jumpNav);
    };
  });
  host.querySelectorAll("[data-cact]").forEach((btn) => {
    btn.onclick = () => {
      state.selectedCourseId = btn.dataset.cid;
      state.selectedLessonId = "";
      ctx.navigate(btn.dataset.cact);
    };
  });
}

/* ==================== 2. 4-STEP SEQUENTIAL LESSON VIEWER ==================== */
export function renderLessonViewer(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  if (!courses.length) {
    host.innerHTML = `<div class="empty-state"><div class="es-ico">🎬</div><h3>No Courses Available</h3></div>`;
    return;
  }

  const course = courses.find((c) => c.id === state.selectedCourseId) || courses[0];
  state.selectedCourseId = course.id;
  const lessons = state.lessons
    .filter((l) => l.courseId === course.id)
    .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

  const progMap = lessonProgressMap(state);
  const currentLesson = lessons.find((l) => l.id === state.selectedLessonId) || lessons[0] || null;
  if (currentLesson) state.selectedLessonId = currentLesson.id;

  const step = state.lessonStep || "pre";
  const prog = currentLesson ? (progMap.get(currentLesson.id) || {}) : {};
  const minWatchPct = Math.max(20, Math.min(100, Number(state.lmsConfig.minVideoWatchPct || 25)));
  const minWatchSec = Math.max(15, Math.round(((Number(currentLesson?.durationMinutes || 5) * 60) * minWatchPct) / 100));

  host.innerHTML = `
    <div class="card" style="padding:14px 18px;">
      <div class="chip-bar" style="justify-content:space-between;">
        <div class="chip-bar">
          ${courses.map((c) => `<button class="chip ${c.id === course.id ? "active" : ""}" data-lcourse="${esc(c.id)}">${esc(c.code || "")} ${esc(c.title)}</button>`).join("")}
        </div>
        <button class="btn btn-sm btn-outline" id="backCoursesFromLessons">← All ${esc(L.coursesLabel)}</button>
      </div>
    </div>

    ${currentLesson ? `
      <div class="lesson-layout">
        <aside class="lesson-list-panel">
          <div class="lesson-list-head">📖 ${esc(course.title)} (${lessons.length})</div>
          ${lessons.map((les, idx) => {
            const p = progMap.get(les.id);
            const done = isLessonCompleted(p);
            return `
              <button class="lesson-item-btn ${les.id === currentLesson.id ? "active" : ""}" data-lid="${esc(les.id)}">
                <span>${done ? "✅" : "○"}</span>
                <span><strong>${idx + 1}.</strong> ${esc(les.title)}</span>
              </button>`;
          }).join("")}
        </aside>

        <section class="card" style="margin:0;">
          <div class="card-head">
            <div>
              <h3>${esc(currentLesson.title)}</h3>
              <span class="tiny muted">Est. ${Number(currentLesson.durationMinutes || 5)} mins • Min ${minWatchPct}% video watch required</span>
            </div>
            <div class="chip-bar">
              <button class="btn btn-sm btn-outline" id="prevLessonBtn">← Prev</button>
              <button class="btn btn-sm btn-outline" id="nextLessonBtn">Next →</button>
            </div>
          </div>

          <div class="step-tabs">
            <button class="step-tab ${step === "pre" ? "active" : ""} ${prog.preDone ? "done" : ""}" data-step="pre">${prog.preDone ? "✅" : "1."} Pre-Assessment</button>
            <button class="step-tab ${step === "video" ? "active" : ""} ${prog.videoDone ? "done" : ""}" data-step="video">${prog.videoDone ? "✅" : "2."} Video Lecture</button>
            <button class="step-tab ${step === "reading" ? "active" : ""} ${prog.readingDone ? "done" : ""}" data-step="reading">${prog.readingDone ? "✅" : "3."} Reading &amp; Slides</button>
            <button class="step-tab ${step === "post" ? "active" : ""} ${prog.postDone ? "done" : ""}" data-step="post">${prog.postDone ? "✅" : "4."} Post-Assessment</button>
          </div>

          <div id="lessonStepBody"></div>
        </section>
      </div>
    ` : `
      <div class="empty-state">
        <div class="es-ico">🎬</div>
        <h3>No Lessons Published Yet</h3>
        <p class="muted">Your ${esc(L.teacherLabel.toLowerCase())} hasn't added video lessons for <strong>${esc(course.title)}</strong> yet.</p>
      </div>
    `}
  `;

  host.querySelector("#backCoursesFromLessons")?.addEventListener("click", () => ctx.navigate("courses"));
  host.querySelectorAll("[data-lcourse]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.lcourse;
      state.selectedLessonId = "";
      state.lessonStep = "pre";
      renderLessonViewer(host, state, ctx);
    };
  });

  if (!currentLesson) return;

  const lessonIdx = lessons.findIndex((l) => l.id === currentLesson.id);
  const prevBtn = host.querySelector("#prevLessonBtn");
  const nextBtn = host.querySelector("#nextLessonBtn");
  if (prevBtn) {
    prevBtn.disabled = lessonIdx <= 0;
    prevBtn.onclick = () => {
      state.selectedLessonId = lessons[lessonIdx - 1].id;
      state.lessonStep = "pre";
      renderLessonViewer(host, state, ctx);
    };
  }
  if (nextBtn) {
    nextBtn.disabled = lessonIdx >= lessons.length - 1;
    nextBtn.onclick = () => {
      state.selectedLessonId = lessons[lessonIdx + 1].id;
      state.lessonStep = "pre";
      renderLessonViewer(host, state, ctx);
    };
  }

  host.querySelectorAll("[data-lid]").forEach((b) => {
    b.onclick = () => {
      state.selectedLessonId = b.dataset.lid;
      state.lessonStep = "pre";
      renderLessonViewer(host, state, ctx);
    };
  });

  host.querySelectorAll("[data-step]").forEach((b) => {
    b.onclick = () => {
      state.lessonStep = b.dataset.step;
      renderLessonViewer(host, state, ctx);
    };
  });

  const saveProgress = async (patch) => {
    const uid = state.session.schoolUid;
    const stuKey = state.session.studentDocId || state.session.studentId;
    const docId = `${stuKey}_${currentLesson.id}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    const merged = {
      ...prog,
      ...patch,
      studentDocId: stuKey,
      studentPortalId: String(state.session.studentId || "").toUpperCase(),
      courseId: course.id,
      lessonId: currentLesson.id,
      updatedAt: serverTimestamp(),
    };
    merged.completed = Boolean(merged.preDone && merged.videoDone && merged.readingDone && merged.postDone);
    await setDoc(doc(db, "users", uid, "lmsLessonProgress", docId), merged, { merge: true });
    const existingIdx = state.lessonProgress.findIndex((p) => p.lessonId === currentLesson.id && p.studentDocId === stuKey);
    if (existingIdx >= 0) state.lessonProgress[existingIdx] = { ...state.lessonProgress[existingIdx], ...merged };
    else state.lessonProgress.push(merged);
    if (merged.completed) {
      progMap.set(currentLesson.id, merged);
      await maybeIssueCourseDiploma(course, state, lessons, progMap);
    }
  };

  const courseMeta = getCourseEnrollmentMeta(course, state);
  if (courseMeta.locked) {
    host.querySelector("#lessonStepBody").innerHTML = `
      <div class="empty-state">
        <div class="es-ico">🔒</div>
        <h3>Course Duration Completed (${esc(formatShortDate(courseMeta.endDate))})</h3>
        <p class="muted">Your enrollment window for this course has ended. Earned diplomas and certificates remain saved in <strong>Diplomas &amp; Certs</strong>.</p>
      </div>`;
    return;
  }

  const body = host.querySelector("#lessonStepBody");
  if (step === "pre" || step === "post") {
    const list = Array.isArray(step === "pre" ? currentLesson.preQuestions : currentLesson.postQuestions)
      ? (step === "pre" ? currentLesson.preQuestions : currentLesson.postQuestions)
      : [];
    const doneFlag = step === "pre" ? "preDone" : "postDone";
    const scoreFlag = step === "pre" ? "preScore" : "postScore";
    if (!list.length) {
      body.innerHTML = `
        <div class="empty-state">
          <div class="es-ico">✅</div>
          <p>No ${step === "pre" ? "Pre-Assessment" : "Post-Assessment"} questions attached for this lesson.</p>
          <button class="btn btn-emerald" id="markNoQuizDone">Mark Step Complete &amp; Continue →</button>
        </div>`;
      body.querySelector("#markNoQuizDone").onclick = async () => {
        await saveProgress({ [doneFlag]: true, [scoreFlag]: 100 });
        showToast("Step marked complete!");
        state.lessonStep = step === "pre" ? "video" : "post";
        renderLessonViewer(host, state, ctx);
      };
    } else {
      body.innerHTML = `
        <p class="tiny muted">${prog[doneFlag] ? `Previous Score: <strong>${prog[scoreFlag] ?? 0}%</strong> (You may retake to practice)` : "Answer all questions below to complete this step."}</p>
        <form id="stepMcqForm">
          ${list.map((q, qi) => `
            <div class="mcq-card">
              <strong>Q${qi + 1}. ${esc(q.question)}</strong>
              ${(q.options || []).map((opt, oi) => `
                <label class="mcq-opt">
                  <input type="radio" name="q_${qi}" value="${oi}" required />
                  <span>${esc(opt)}</span>
                </label>`).join("")}
            </div>`).join("")}
          <button class="btn btn-emerald" type="submit">Submit ${step === "pre" ? "Pre-Assessment" : "Post-Assessment"}</button>
        </form>
        <div id="stepMcqResult" style="margin-top:12px;"></div>
      `;
      body.querySelector("#stepMcqForm").onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        let correct = 0;
        list.forEach((q, qi) => {
          if (Number(fd.get(`q_${qi}`)) === Number(q.correctIndex || 0)) correct++;
        });
        const pct = Math.round((correct * 100) / list.length);
        await saveProgress({ [doneFlag]: true, [scoreFlag]: pct });
        body.querySelector("#stepMcqResult").innerHTML = `
          <div class="watch-bar-box">
            <strong>Score: ${correct} / ${list.length} (${pct}%) — Step Complete!</strong>
            ${step === "pre" ? `<button type="button" class="btn btn-sm btn-primary" id="goNextStepBtn">Go to Video Lecture →</button>` : `<span class="pill p-emerald">Lesson Progress Saved</span>`}
          </div>`;
        showToast(`${step === "pre" ? "Pre" : "Post"}-Assessment saved (${pct}%)`);
        body.querySelector("#goNextStepBtn")?.addEventListener("click", () => {
          state.lessonStep = "video";
          renderLessonViewer(host, state, ctx);
        });
      };
    }
  } else if (step === "video") {
    const embed = parseVideoEmbed(currentLesson.videoUrl);
    let watchedSec = Number(prog.watchedSec || 0);
    body.innerHTML = `
      ${embed ? (embed.type === "iframe"
        ? `<div class="video-stage"><iframe src="${esc(embed.embedUrl)}" allowfullscreen allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"></iframe></div>`
        : embed.type === "video"
        ? `<div class="video-stage"><video controls src="${esc(embed.embedUrl)}"></video></div>`
        : `<div class="empty-state"><p>External video link (${esc(embed.provider)})</p><a class="btn btn-primary" href="${safeHref(embed.embedUrl)}" target="_blank" rel="noopener noreferrer">Open Lecture Video ↗</a></div>`)
        : `<div class="empty-state"><div class="es-ico">🎥</div><p>No video link attached for this lesson yet.</p></div>`}

      <div class="watch-bar-box">
        <div>
          <strong id="watchStatusText">${prog.videoDone ? "✅ Minimum Watch Time Verified!" : `⏳ Tracking Active Study Time: ${watchedSec}s / ${minWatchSec}s (${minWatchPct}%)`}</strong>
          <div class="tiny muted">Keep this lesson open while watching to unlock verified completion.</div>
        </div>
        <button class="btn btn-sm btn-primary" id="proceedReadingBtn" ${prog.videoDone ? "" : "disabled"}>Continue to Reading →</button>
      </div>
    `;
    const goReading = body.querySelector("#proceedReadingBtn");
    goReading.onclick = () => {
      state.lessonStep = "reading";
      renderLessonViewer(host, state, ctx);
    };
    if (!prog.videoDone) {
      activeWatchTimer = setInterval(async () => {
        if (document.hidden) return;
        watchedSec += 1;
        const statusEl = body.querySelector("#watchStatusText");
        if (statusEl) {
          statusEl.textContent = `⏳ Tracking Active Study Time: ${watchedSec}s / ${minWatchSec}s (${minWatchPct}%)`;
        }
        if (watchedSec >= minWatchSec) {
          clearActiveTimers();
          await saveProgress({ videoDone: true, watchedSec });
          if (statusEl) statusEl.textContent = "✅ Minimum Watch Time Verified!";
          goReading.disabled = false;
          showToast("Video watch requirement completed!");
        }
      }, 1000);
    }
  } else {
    body.innerHTML = `
      <div style="background:#F8FAFC;border:1px solid var(--border);border-radius:12px;padding:16px;margin-bottom:14px;white-space:pre-wrap;line-height:1.65;">
        ${esc(currentLesson.readingNotes || "Review the downloadable lecture slides and notes linked below.")}
      </div>
      <div class="chip-bar" style="margin-bottom:14px;">
        ${isSafeUrl(currentLesson.slidesUrl) ? `<a class="btn btn-primary" href="${safeHref(currentLesson.slidesUrl)}" target="_blank" rel="noopener noreferrer">📥 Download Slides / PPT</a>` : ""}
        ${isSafeUrl(currentLesson.readingUrl) ? `<a class="btn btn-outline" href="${safeHref(currentLesson.readingUrl)}" target="_blank" rel="noopener noreferrer">📄 Open Reading PDF</a>` : ""}
      </div>
      <button class="btn btn-emerald" id="markReadingDoneBtn">${prog.readingDone ? "✅ Reading Completed — Go to Post-Assessment →" : "Mark Reading Complete & Continue →"}</button>
    `;
    body.querySelector("#markReadingDoneBtn").onclick = async () => {
      await saveProgress({ readingDone: true });
      showToast("Reading step saved!");
      state.lessonStep = "post";
      renderLessonViewer(host, state, ctx);
    };
  }
}

/* ==================== 3. ASSIGNMENTS ==================== */
export function renderStudentAssignments(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  const subs = studentSubmissions(state);
  const filterCourse = state.selectedCourseId || "ALL";

  const rows = state.assignments
    .filter((a) => courses.some((c) => c.id === a.courseId))
    .filter((a) => filterCourse === "ALL" || a.courseId === filterCourse)
    .sort((a, b) => String(b.dueDate || "").localeCompare(String(a.dueDate || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>📝 Assignments</h3><span class="tiny muted">Submit your work link (Google Drive / Doc / Image URL) before the due date</span></div>
        <div class="chip-bar">
          <button class="chip ${filterCourse === "ALL" ? "active" : ""}" data-af="ALL">All ${esc(L.coursesLabel)}</button>
          ${courses.map((c) => `<button class="chip ${filterCourse === c.id ? "active" : ""}" data-af="${esc(c.id)}">${esc(c.code || c.title)}</button>`).join("")}
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Sr.</th><th>Assignment &amp; Files</th><th>Due Date</th><th>Total</th><th>My Submission</th><th>Score &amp; Remarks</th></tr></thead>
          <tbody>
            ${rows.map((a, idx) => {
              const c = courses.find((x) => x.id === a.courseId);
              const sub = subs.find((s) => s.itemType === "assignment" && s.itemId === a.id);
              const pastDue = isAfterDueDate(a.dueDate);
              const canSubmit = !pastDue && state.lmsConfig.allowStudentSubmissions !== false;
              const win = isWindowOpen(a.startDate, a.dueDate, Boolean(a.openImmediately));
              const badgeLabel = pastDue ? "Closed" : (win.state === "Upcoming" ? `Open (Due ${formatShortDate(a.dueDate)})` : "Open");
              const badgeCls = pastDue ? "p-rose" : (win.state === "Upcoming" ? "p-amber" : "p-emerald");
              return `
                <tr>
                  <td>${idx + 1}</td>
                  <td>
                    <strong>${esc(a.title)}</strong>
                    <div class="tiny muted">${esc(c?.title || "")}</div>
                    ${a.description ? `<div class="tiny" style="margin-top:4px;">${esc(a.description)}</div>` : ""}
                    <div class="chip-bar" style="margin-top:6px;">
                      ${isSafeUrl(a.questionUrl) ? `<a class="btn btn-sm btn-outline" href="${safeHref(a.questionUrl)}" target="_blank" rel="noopener noreferrer">📄 Question</a>` : ""}
                      ${isSafeUrl(a.solutionUrl) ? `<a class="btn btn-sm btn-outline" href="${safeHref(a.solutionUrl)}" target="_blank" rel="noopener noreferrer">✅ Solution</a>` : ""}
                    </div>
                  </td>
                  <td>${esc(formatShortDate(a.dueDate))}<div><span class="pill ${badgeCls}">${esc(badgeLabel)}</span></div></td>
                  <td><strong>${Number(a.totalMarks || 0)}</strong></td>
                  <td>
                    ${sub ? `
                      <span class="pill p-emerald">Submitted</span>
                      <div class="tiny muted">${esc(formatShortDate(sub.submittedAtLabel || sub.submittedAt))}</div>
                      ${isSafeUrl(sub.fileUrl) ? `<a class="link-btn tiny" href="${safeHref(sub.fileUrl)}" target="_blank" rel="noopener noreferrer">View File ↗</a>` : ""}
                      ${canSubmit && !sub.graded ? `<div><button class="btn btn-sm btn-outline" data-sub-assign="${esc(a.id)}" style="margin-top:4px;">Update</button></div>` : ""}
                    ` : (canSubmit
                      ? `<button class="btn btn-sm btn-primary" data-sub-assign="${esc(a.id)}">📤 Submit</button>`
                      : `<span class="pill p-rose">Deadline Passed</span>`)}
                  </td>
                  <td>
                    ${sub?.graded ? `<strong>${sub.obtainedMarks} / ${Number(a.totalMarks || 0)}</strong> <span class="pill p-emerald">Graded</span><div class="tiny muted">${esc(sub.teacherComments || "")}</div>`
                      : (sub ? `<span class="pill p-amber">Pending Review</span>` : `<span class="tiny muted">-</span>`)}
                  </td>
                </tr>`;
            }).join("") || `<tr><td colspan="6" class="muted">No assignments posted yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-af]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.af === "ALL" ? "" : b.dataset.af;
      renderStudentAssignments(host, state, ctx);
    };
  });

  host.querySelectorAll("[data-sub-assign]").forEach((b) => {
    b.onclick = () => {
      const a = rows.find((x) => x.id === b.dataset.subAssign);
      if (!a) return;
      const existing = subs.find((s) => s.itemType === "assignment" && s.itemId === a.id);
      ctx.openModal(`Submit: ${a.title}`, `
        <form id="assignSubmitForm" class="form-stack">
          <label>Google Drive / File Link (https://...)
            <input name="fileUrl" type="url" value="${esc(existing?.fileUrl || "")}" placeholder="https://drive.google.com/..." />
          </label>
          <label>Written Answer / Submission Note *
            <textarea name="textAnswer" rows="4" required placeholder="Type your answer summary or note for teacher...">${esc(existing?.textAnswer || "")}</textarea>
          </label>
          <p class="tiny muted">Note: Share Drive files as "Anyone with the link can view" so your teacher can open it.</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-outline" id="cancelSubBtn">Cancel</button>
            <button type="submit" class="btn btn-emerald">📤 Submit Assignment</button>
          </div>
        </form>
      `, (root) => {
        root.querySelector("#cancelSubBtn").onclick = ctx.closeModal;
        root.querySelector("#assignSubmitForm").onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const fileUrl = String(fd.get("fileUrl") || "").trim();
          if (fileUrl && !isSafeUrl(fileUrl)) return showToast("Enter a valid https:// URL", true);
          const stuKey = state.session.studentDocId || state.session.studentId;
          const docId = `assign_${stuKey}_${a.id}`.replace(/[^a-zA-Z0-9_-]/g, "_");
          await setDoc(doc(db, "users", state.session.schoolUid, "lmsSubmissions", docId), {
            itemType: "assignment",
            itemId: a.id,
            itemTitle: a.title,
            courseId: a.courseId,
            studentDocId: stuKey,
            studentPortalId: String(state.session.studentId || "").toUpperCase(),
            studentName: state.session.studentName || "Student",
            className: state.session.className || "",
            totalMarks: Number(a.totalMarks || 0),
            fileUrl,
            textAnswer: String(fd.get("textAnswer") || "").trim(),
            submittedAtLabel: todayStr(),
            status: "Submitted",
            graded: false,
            updatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          }, { merge: true });
          showToast("Assignment submitted successfully!");
          ctx.closeModal();
        };
      });
    };
  });
}

/* ==================== 4. TIMED MCQ QUIZZES ==================== */
export function renderStudentQuizzes(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  const subs = studentSubmissions(state);
  const filterCourse = state.selectedCourseId || "ALL";

  const rows = state.quizzes
    .filter((q) => courses.some((c) => c.id === q.courseId))
    .filter((q) => filterCourse === "ALL" || q.courseId === filterCourse)
    .sort((a, b) => String(b.endDate || "").localeCompare(String(a.endDate || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>⏱️ Quizzes</h3><span class="tiny muted">Timed MCQ quizzes auto-grade and post directly to your Grade Book</span></div>
        <div class="chip-bar">
          <button class="chip ${filterCourse === "ALL" ? "active" : ""}" data-qf="ALL">All ${esc(L.coursesLabel)}</button>
          ${courses.map((c) => `<button class="chip ${filterCourse === c.id ? "active" : ""}" data-qf="${esc(c.id)}">${esc(c.code || c.title)}</button>`).join("")}
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Sr.</th><th>Quiz Title</th><th>Window</th><th>Duration</th><th>Total</th><th>Status / Result</th></tr></thead>
          <tbody>
            ${rows.map((q, idx) => {
              const c = courses.find((x) => x.id === q.courseId);
              const sub = subs.find((s) => s.itemType === "quiz" && s.itemId === q.id);
              const win = isWindowOpen(q.startDate, q.endDate, Boolean(q.openImmediately));
              const statusPill = win.open
                ? `<span class="pill p-amber">No MCQs</span>`
                : win.state === "Upcoming"
                  ? `<span class="pill p-amber">Opens ${esc(formatShortDate(q.startDate))}</span>`
                  : `<span class="pill p-rose">Closed</span>`;
              return `
                <tr>
                  <td>${idx + 1}</td>
                  <td><strong>${esc(q.title)}</strong><div class="tiny muted">${esc(c?.title || "")} • ${(q.questions || []).length} MCQs</div></td>
                  <td class="tiny">${esc(formatShortDate(q.startDate))} → ${esc(formatShortDate(q.endDate))}<div><span class="pill ${pillClass(win.state)}">${esc(win.state)}</span></div></td>
                  <td>${Number(q.durationMinutes || 10)} mins</td>
                  <td><strong>${Number(q.totalMarks || 0)}</strong></td>
                  <td>
                    ${sub ? `<span class="pill p-emerald">Attempted</span> <strong>${sub.obtainedMarks} / ${sub.totalMarks}</strong><div class="tiny muted">${esc(formatShortDate(sub.submittedAtLabel))}</div>`
                      : (win.open && (q.questions || []).length
                        ? `<button class="btn btn-sm btn-primary" data-start-quiz="${esc(q.id)}">▶ Start Quiz</button>`
                        : statusPill)}
                  </td>
                </tr>`;
            }).join("") || `<tr><td colspan="6" class="muted">No quizzes scheduled yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-qf]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.qf === "ALL" ? "" : b.dataset.qf;
      renderStudentQuizzes(host, state, ctx);
    };
  });

  host.querySelectorAll("[data-start-quiz]").forEach((b) => {
    b.onclick = () => {
      const q = rows.find((x) => x.id === b.dataset.startQuiz);
      if (q) launchTimedQuiz(host, state, ctx, q);
    };
  });
}

function launchTimedQuiz(host, state, ctx, quiz) {
  clearActiveTimers();
  const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
  let secondsLeft = Math.max(60, Number(quiz.durationMinutes || 10) * 60);
  let tabSwitches = 0;

  const onVis = () => {
    if (document.hidden) {
      tabSwitches += 1;
      const warn = host.querySelector("#quizTabWarn");
      if (warn) warn.textContent = `⚠️ Tab Switches Detected: ${tabSwitches}`;
    }
  };
  document.addEventListener("visibilitychange", onVis);

  const cleanup = () => {
    clearActiveTimers();
    document.removeEventListener("visibilitychange", onVis);
  };

  host.innerHTML = `
    <div class="card">
      <div class="quiz-timer-bar">
        <div>
          <div style="font-size:17px;">⏱️ ${esc(quiz.title)}</div>
          <small style="opacity:0.9;">${questions.length} MCQs • Total ${Number(quiz.totalMarks || questions.length)} Marks</small>
        </div>
        <div style="text-align:right;">
          <div id="quizClock" style="font-size:24px;font-weight:900;">--:--</div>
          <small id="quizTabWarn" style="color:#FEF08A;">Stay on this tab until submitted</small>
        </div>
      </div>

      <form id="liveQuizForm">
        ${questions.map((item, qi) => `
          <div class="mcq-card">
            <strong>Q${qi + 1}. ${esc(item.question)}</strong>
            ${(item.options || []).map((opt, oi) => `
              <label class="mcq-opt">
                <input type="radio" name="qq_${qi}" value="${oi}" />
                <span>${esc(opt)}</span>
              </label>`).join("")}
          </div>`).join("")}
        <div class="chip-bar">
          <button type="submit" class="btn btn-emerald btn-lg">✅ Submit Quiz</button>
          <button type="button" class="btn btn-outline" id="abortQuizBtn">Cancel</button>
        </div>
      </form>
    </div>
  `;

  const submitQuizNow = async (auto = false) => {
    cleanup();
    const form = host.querySelector("#liveQuizForm");
    const fd = form ? new FormData(form) : new FormData();
    let correct = 0;
    questions.forEach((item, qi) => {
      const picked = fd.get(`qq_${qi}`);
      if (picked !== null && Number(picked) === Number(item.correctIndex || 0)) correct++;
    });
    const totalMarks = Number(quiz.totalMarks || questions.length);
    const obtainedMarks = Math.round((correct * totalMarks) / Math.max(1, questions.length) * 10) / 10;
    const stuKey = state.session.studentDocId || state.session.studentId;
    const docId = `quiz_${stuKey}_${quiz.id}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    await setDoc(doc(db, "users", state.session.schoolUid, "lmsSubmissions", docId), {
      itemType: "quiz",
      itemId: quiz.id,
      itemTitle: quiz.title,
      courseId: quiz.courseId,
      studentDocId: stuKey,
      studentPortalId: String(state.session.studentId || "").toUpperCase(),
      studentName: state.session.studentName || "Student",
      className: state.session.className || "",
      totalMarks,
      obtainedMarks,
      correctCount: correct,
      totalQuestions: questions.length,
      tabSwitches,
      submittedAtLabel: todayStr(),
      status: "Attempted",
      graded: true,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    }, { merge: true });
    showToast(auto ? `Time up! Auto-submitted: ${obtainedMarks}/${totalMarks}` : `Quiz submitted! Score: ${obtainedMarks}/${totalMarks}`);
    ctx.navigate("quizzes");
  };

  const renderClock = () => {
    const m = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
    const s = String(secondsLeft % 60).padStart(2, "0");
    const el = host.querySelector("#quizClock");
    if (el) el.textContent = `${m}:${s}`;
  };
  renderClock();

  activeQuizTimer = setInterval(() => {
    secondsLeft -= 1;
    renderClock();
    if (secondsLeft <= 0) submitQuizNow(true);
  }, 1000);

  host.querySelector("#liveQuizForm").onsubmit = (e) => {
    e.preventDefault();
    submitQuizNow(false);
  };
  host.querySelector("#abortQuizBtn").onclick = () => {
    cleanup();
    renderStudentQuizzes(host, state, ctx);
  };
}

/* ==================== 5. GRADE BOOK, TRANSCRIPT & LIVE CALCULATOR ==================== */
export function renderStudentGrades(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const passingPct = Number(state.lmsConfig.passingPercent || 40);
  const courses = studentCoursesFor(state);
  const subs = studentSubmissions(state);

  // Merge LMS graded submissions + Admin Exam results per course/subject
  const examRows = (state.studentExams || []).filter((e) => e.kind === "result");
  const subjectRows = [];

  courses.forEach((c) => {
    const cSubs = subs.filter((s) => s.courseId === c.id && s.graded);
    const totalSub = cSubs.reduce((a, x) => a + Number(x.totalMarks || 0), 0);
    const obtSub = cSubs.reduce((a, x) => a + Number(x.obtainedMarks || 0), 0);
    const matchedExam = examRows.find((e) => String(e.subject || "").toLowerCase() === String(c.title || "").toLowerCase());
    const tot = totalSub + Number(matchedExam?.totalMarks || 0);
    const obt = obtSub + Number(matchedExam?.obtainedMarks || 0);
    const pct = tot > 0 ? Math.round((obt * 100) / tot) : 0;
    const gi = tot > 0 ? computeGradeInfo(pct, passingPct) : null;
    subjectRows.push({
      id: c.id,
      code: c.code || "SUB",
      title: c.title,
      credits: Number(c.creditHours || L.defaultCredit),
      totalMarks: tot,
      obtainedMarks: obt,
      pct,
      gradeInfo: gi,
      include: true,
    });
  });

  // Also include exam subjects not mapped to an LMS course
  examRows.forEach((e, idx) => {
    if (!subjectRows.some((r) => r.title.toLowerCase() === String(e.subject || "").toLowerCase())) {
      const tot = Number(e.totalMarks || 100);
      const obt = Number(e.obtainedMarks || 0);
      const pct = tot > 0 ? Math.round((obt * 100) / tot) : 0;
      subjectRows.push({
        id: `exam_${idx}`,
        code: "EXM",
        title: e.subject || e.title,
        credits: L.defaultCredit,
        totalMarks: tot,
        obtainedMarks: obt,
        pct,
        gradeInfo: computeGradeInfo(pct, passingPct),
        include: true,
      });
    }
  });

  const graded = subjectRows.filter((r) => r.gradeInfo);
  const totalCredits = subjectRows.reduce((a, r) => a + r.credits, 0);
  const earnedCredits = graded.filter((r) => r.gradeInfo.pass).reduce((a, r) => a + r.credits, 0);
  const gpaNum = graded.reduce((a, r) => a + (r.gradeInfo.gpa * r.credits), 0);
  const gpaDen = graded.reduce((a, r) => a + r.credits, 0);
  const cgpa = gpaDen > 0 ? (gpaNum / gpaDen).toFixed(2) : "0.00";
  const allTot = graded.reduce((a, r) => a + r.totalMarks, 0);
  const allObt = graded.reduce((a, r) => a + r.obtainedMarks, 0);
  const overallPct = allTot > 0 ? Math.round((allObt * 100) / allTot) : 0;

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-tile kpi-violet">
        <div class="kpi-ico">🎓</div>
        <div><span>${esc(L.isCollege ? "Current CGPA" : "Overall Percentage")}</span><strong>${L.isCollege ? cgpa : `${overallPct}%`}</strong><small>${L.isCollege ? `${overallPct}% Equivalent` : `GPA ${cgpa} / 4.00`}</small></div>
      </div>
      <div class="kpi-tile kpi-emerald">
        <div class="kpi-ico">✅</div>
        <div><span>${esc(L.earnedLabel)}</span><strong>${L.isCollege ? earnedCredits : graded.filter((r) => r.gradeInfo.pass).length}</strong><small>of ${L.isCollege ? totalCredits : subjectRows.length} ${L.isCollege ? "Credits" : "Subjects"}</small></div>
      </div>
      <div class="kpi-tile kpi-amber">
        <div class="kpi-ico">⏳</div>
        <div><span>${esc(L.remainingLabel)}</span><strong>${L.isCollege ? Math.max(0, totalCredits - earnedCredits) : Math.max(0, subjectRows.length - graded.filter((r) => r.gradeInfo.pass).length)}</strong><small>Passing: ${passingPct}%</small></div>
      </div>
      <div class="kpi-tile kpi-blue">
        <div class="kpi-ico">📄</div>
        <div><span>Graded Items</span><strong>${subs.filter((s) => s.graded).length + examRows.length}</strong><small>LMS + ${esc(L.termExamLabel)}</small></div>
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div><h3>📊 ${esc(L.scoreHeading)}</h3><span class="tiny muted">Combined live totals from Assignments, Quizzes &amp; ${esc(L.termExamLabel)}</span></div>
        <button class="btn btn-sm btn-primary" id="printTranscriptBtn">🖨️ Print Academic Report</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>${esc(L.courseLabel)}</th><th>${esc(L.creditsShort)}</th><th>Marks</th><th>%</th><th>Grade</th><th>GPA</th></tr></thead>
          <tbody>
            ${subjectRows.map((r) => `
              <tr>
                <td><code>${esc(r.code)}</code></td>
                <td><strong>${esc(r.title)}</strong></td>
                <td>${r.credits}</td>
                <td>${r.totalMarks > 0 ? `${r.obtainedMarks} / ${r.totalMarks}` : "-"}</td>
                <td>${r.gradeInfo ? `${r.pct}%` : "-"}</td>
                <td>${r.gradeInfo ? `<span class="pill ${r.gradeInfo.pass ? "p-emerald" : "p-rose"}">${r.gradeInfo.grade}</span>` : `<span class="pill p-blue">In Progress</span>`}</td>
                <td>${r.gradeInfo ? r.gradeInfo.gpa.toFixed(2) : "-"}</td>
              </tr>`).join("") || `<tr><td colspan="7" class="muted">No graded records available yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h3>🧮 ${esc(L.calcTitle)}</h3><span class="tiny muted">Adjust % to simulate final result</span></div>
        <div id="calcRowsHost">
          ${subjectRows.map((r, i) => `
            <div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--border);">
              <input type="checkbox" data-calc-chk="${i}" checked />
              <div style="flex:1;min-width:0;">
                <strong style="font-size:13px;">${esc(r.title)}</strong>
                <div class="tiny muted">${r.credits} ${esc(L.creditsShort)}</div>
              </div>
              <input type="number" min="0" max="100" value="${r.gradeInfo ? r.pct : 75}" data-calc-pct="${i}" style="width:74px;padding:6px 8px;border:1px solid #CBD5E1;border-radius:8px;font-weight:700;" />
              <span class="tiny muted">%</span>
            </div>`).join("") || `<p class="muted">Add courses to use calculator.</p>`}
        </div>
        <div class="watch-bar-box" style="margin-top:14px;">
          <strong id="calcSummaryText">Projected ${esc(L.scoreMetricLabel)}: --</strong>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>📋 Grading Scheme</h3><span class="tiny muted">Passing Threshold: ${passingPct}%</span></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Grade</th><th>Min %</th><th>GPA</th><th>Remarks</th></tr></thead>
            <tbody>
              ${GRADING_SCHEME.map((g) => `<tr><td><strong>${g.grade}</strong></td><td>${g.min}%</td><td>${g.gpa.toFixed(1)}</td><td>${esc(g.remarks)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const recalc = () => {
    let wSum = 0, cSum = 0, pSum = 0, n = 0;
    subjectRows.forEach((r, i) => {
      const chk = host.querySelector(`[data-calc-chk="${i}"]`);
      const inp = host.querySelector(`[data-calc-pct="${i}"]`);
      if (chk?.checked && inp) {
        const val = Math.max(0, Math.min(100, Number(inp.value || 0)));
        const gi = computeGradeInfo(val, passingPct);
        wSum += gi.gpa * r.credits;
        cSum += r.credits;
        pSum += val;
        n++;
      }
    });
    const projGpa = cSum > 0 ? (wSum / cSum).toFixed(2) : "0.00";
    const projPct = n > 0 ? Math.round(pSum / n) : 0;
    const out = host.querySelector("#calcSummaryText");
    if (out) out.textContent = L.isCollege ? `Projected CGPA: ${projGpa} / 4.00 (${projPct}%)` : `Projected Percentage: ${projPct}% (GPA ${projGpa})`;
  };
  recalc();
  host.querySelectorAll("[data-calc-chk], [data-calc-pct]").forEach((el) => { el.oninput = recalc; el.onchange = recalc; });

  host.querySelector("#printTranscriptBtn").onclick = () => {
    triggerPrint(`
      <div class="a4-sheet">
        <div class="a4-header">
          <h2>${esc(state.session.schoolName || "ABC School")}</h2>
          <div class="tiny muted">${esc(L.modeBadge)} • Academic Report • ${todayStr()}</div>
        </div>
        <p><strong>Student:</strong> ${esc(state.session.studentName)} &nbsp;|&nbsp; <strong>ID:</strong> ${esc(state.session.studentId)} &nbsp;|&nbsp; <strong>${esc(L.unitLabel)}:</strong> ${esc(state.session.className)}</p>
        <p><strong>Overall:</strong> ${L.isCollege ? `CGPA ${cgpa} / 4.00 (${overallPct}%)` : `${overallPct}% (GPA ${cgpa})`}</p>
        <table><thead><tr><th>Code</th><th>${esc(L.courseLabel)}</th><th>${esc(L.creditsShort)}</th><th>Marks</th><th>%</th><th>Grade</th></tr></thead><tbody>
        ${subjectRows.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.title)}</td><td>${r.credits}</td><td>${r.obtainedMarks}/${r.totalMarks}</td><td>${r.pct}%</td><td>${r.gradeInfo ? r.gradeInfo.grade : "-"}</td></tr>`).join("")}
        </tbody></table>
      </div>
    `);
  };
}

/* ==================== 6. ATTENDANCE ==================== */
export function renderStudentAttendance(host, state) {
  clearActiveTimers();
  const list = state.studentAttendance || [];
  const present = list.filter((a) => a.status === "Present").length;
  const absent = list.filter((a) => a.status === "Absent").length;
  const late = list.filter((a) => a.status === "Late").length;
  const leave = list.filter((a) => a.status === "Leave").length;
  const pct = list.length ? Math.round(((present + late) * 100) / list.length) : Number(state.session?.attendancePercent ?? 100);

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-tile kpi-emerald"><div class="kpi-ico">✅</div><div><span>Overall Attendance</span><strong>${pct}%</strong><small>${list.length} Recorded Days</small></div></div>
      <div class="kpi-tile kpi-blue"><div class="kpi-ico">👍</div><div><span>Present</span><strong>${present}</strong><small>Late: ${late}</small></div></div>
      <div class="kpi-tile kpi-rose"><div class="kpi-ico">❌</div><div><span>Absent</span><strong>${absent}</strong><small>Leave: ${leave}</small></div></div>
    </div>

    <div class="card">
      <div class="card-head"><h3>Daily Attendance Register</h3></div>
      <div class="progress-row" style="margin-bottom:14px;">
        <div class="progress-top"><span>Attendance Standing</span><span>${pct}% ${pct >= 75 ? "(Good)" : "(Low — Attention Required)"}</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%;${pct < 75 ? "background:linear-gradient(90deg,#DC2626,#F97316);" : ""}"></div></div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Time</th><th>Class / Subject</th><th>Status</th></tr></thead>
          <tbody>
            ${list.map((a) => `
              <tr>
                <td><strong>${esc(formatShortDate(a.dateStr))}</strong></td>
                <td>${esc(a.timeStr || "-")}</td>
                <td>${esc(a.className || state.session?.className || "-")}</td>
                <td><span class="pill ${pillClass(a.status)}">${esc(a.status)}</span></td>
              </tr>`).join("") || `<tr><td colspan="4" class="muted">No attendance entries logged yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ==================== 7. ACCOUNT BOOK (FEE CHALLANS) ==================== */
export function renderStudentFees(host, state, ctx) {
  clearActiveTimers();
  const cur = state.session?.currency || "PKR";
  const fees = state.studentFees || [];
  const total = fees.reduce((a, f) => a + Number(f.feeAmount || 0), 0);
  const paid = fees.reduce((a, f) => a + Number(f.paidAmount || 0), 0);
  const balance = Math.max(0, total - paid);
  const challanCfg = state.lmsConfig?.challanConfig || {};

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-tile kpi-blue"><div class="kpi-ico">💳</div><div><span>Total Payable</span><strong>${cur} ${total.toLocaleString()}</strong><small>${fees.length} Challan(s)</small></div></div>
      <div class="kpi-tile kpi-emerald"><div class="kpi-ico">✅</div><div><span>Total Paid</span><strong>${cur} ${paid.toLocaleString()}</strong><small>Verified Receipts</small></div></div>
      <div class="kpi-tile ${balance > 0 ? "kpi-amber" : "kpi-emerald"}"><div class="kpi-ico">💰</div><div><span>Balance Due</span><strong>${cur} ${balance.toLocaleString()}</strong><small>${balance > 0 ? "Pending Payment" : "All Clear"}</small></div></div>
    </div>

    <div class="card">
      <div class="card-head">
        <div><h3>Fee Account Book &amp; Challans</h3><span class="tiny muted">Print Single-Copy Institute Slip or 4-Copy Bank Challan</span></div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Category</th><th>Date</th><th>Method</th><th>Payable</th><th>Paid</th><th>Status</th><th>Challan</th></tr></thead>
          <tbody>
            ${fees.map((f) => `
              <tr>
                <td><strong>${esc(f.category || "Tuition Fee")}</strong></td>
                <td>${esc(formatShortDate(f.dateStr))}</td>
                <td>${esc(f.method || "-")}</td>
                <td>${cur} ${Number(f.feeAmount || 0).toLocaleString()}</td>
                <td>${cur} ${Number(f.paidAmount || 0).toLocaleString()}</td>
                <td><span class="pill ${pillClass(f.status)}">${esc(f.status || "Pending")}</span></td>
                <td><button class="btn btn-sm btn-primary" data-print-fee="${esc(f.id)}">🖨️ Print Challan</button></td>
              </tr>`).join("") || `<tr><td colspan="7" class="muted">No fee challans found for your account.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-print-fee]").forEach((b) => {
    b.onclick = () => {
      const f = fees.find((x) => x.id === b.dataset.printFee);
      if (!f) return;
      const doPrintWith = (templateType) => {
        triggerPrint(buildChallanPrintHtml({
          schoolName: state.session?.schoolName || "Institute",
          tagline: state.lmsConfig?.tagline || "",
          address: state.lmsConfig?.campusAddress || "",
          phone: state.lmsConfig?.campusPhone || "",
          logoUrl: state.session?.schoolLogoUrl || "",
          currency: cur,
          student: state.session,
          fee: f,
          cfg: { ...challanCfg, templateType },
        }));
      };
      if (ctx?.openModal) {
        const defType = challanCfg.templateType === "4copy" ? "4copy" : "single";
        ctx.openModal(`Print Fee Challan — ${f.category || "Tuition Fee"}`, `
          <div class="form-stack">
            <p class="tiny muted">Select challan format to print / Save as PDF:</p>
            <div class="grid-2-sm">
              <button type="button" class="btn ${defType === "single" ? "btn-primary" : "btn-outline"}" id="prSingleChallan">🧾 Single-Copy Institute Challan</button>
              <button type="button" class="btn ${defType === "4copy" ? "btn-emerald" : "btn-outline"}" id="pr4CopyChallan">🏦 4-Copy Bank Challan (A4)</button>
            </div>
          </div>
        `, (root) => {
          root.querySelector("#prSingleChallan").onclick = () => { ctx.closeModal(); doPrintWith("single"); };
          root.querySelector("#pr4CopyChallan").onclick = () => { ctx.closeModal(); doPrintWith("4copy"); };
        });
      } else {
        doPrintWith(challanCfg.templateType || "single");
      }
    };
  });
}

/* ==================== 8. TO DO CALENDAR & CLASSIC TO DO ==================== */
export function renderStudentCalendar(host, state, ctx) {
  clearActiveTimers();
  const courses = studentCoursesFor(state);
  const subs = studentSubmissions(state);
  const now = new Date();
  const year = state.calYear ?? now.getFullYear();
  const month = state.calMonth ?? now.getMonth();
  state.calYear = year;
  state.calMonth = month;

  const events = [
    ...state.assignments.filter((a) => courses.some((c) => c.id === a.courseId)).map((a) => ({
      date: String(a.dueDate || "").slice(0, 10),
      label: `Assign: ${a.title}`,
      cls: "ev-assign",
      done: subs.some((s) => s.itemType === "assignment" && s.itemId === a.id),
      nav: "assignments",
      courseId: a.courseId,
    })),
    ...state.quizzes.filter((q) => courses.some((c) => c.id === q.courseId)).map((q) => ({
      date: String(q.endDate || "").slice(0, 10),
      label: `Quiz: ${q.title}`,
      cls: "ev-quiz",
      done: subs.some((s) => s.itemType === "quiz" && s.itemId === q.id),
      nav: "quizzes",
      courseId: q.courseId,
    })),
    ...(state.studentFees || []).filter((f) => String(f.status).toLowerCase() !== "paid").map((f) => ({
      date: String(f.dateStr || "").slice(0, 10),
      label: `Fee: ${f.category}`,
      cls: "ev-fee",
      done: false,
      nav: "fees",
      courseId: "",
    })),
  ].filter((e) => e.date);

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = new Date(year, month, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const todayIso = todayStr();

  const cells = [];
  for (let i = 0; i < firstDay; i++) cells.push(`<div class="cal-cell empty"></div>`);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const dayEvents = events.filter((e) => e.date === iso);
    cells.push(`
      <div class="cal-cell ${iso === todayIso ? "today" : ""}">
        <span class="cal-day-num">${d}</span>
        ${dayEvents.slice(0, 3).map((ev) => `<div class="cal-ev ${ev.cls}" title="${esc(ev.label)}">${ev.done ? "✓ " : ""}${esc(ev.label)}</div>`).join("")}
      </div>`);
  }

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <h3>🗓️ To Do Calendar — ${esc(monthLabel)}</h3>
        <div class="chip-bar">
          <button class="btn btn-sm btn-outline" id="calPrevBtn">← Prev</button>
          <button class="btn btn-sm btn-outline" id="calTodayBtn">Today</button>
          <button class="btn btn-sm btn-outline" id="calNextBtn">Next →</button>
        </div>
      </div>
      <div class="cal-grid" style="margin-bottom:6px;">
        ${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => `<div class="cal-head-cell">${w}</div>`).join("")}
      </div>
      <div class="cal-grid">${cells.join("")}</div>
    </div>

    <div class="card">
      <div class="card-head"><h3>📋 Classic To Do List (${events.filter((e) => !e.done).length} Pending)</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Task</th><th>Due Date</th><th>Remaining</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${events.sort((a, b) => a.date.localeCompare(b.date)).map((ev) => {
              const rem = daysRemaining(ev.date);
              return `
                <tr>
                  <td><strong>${esc(ev.label)}</strong></td>
                  <td>${esc(formatShortDate(ev.date))}</td>
                  <td>${ev.done ? "Done" : rem < 0 ? "Overdue" : rem === 0 ? "Today" : `${rem} day(s)`}</td>
                  <td><span class="pill ${ev.done ? "p-emerald" : rem < 0 ? "p-rose" : "p-amber"}">${ev.done ? "Completed" : rem < 0 ? "Overdue" : "Pending"}</span></td>
                  <td><button class="btn btn-sm btn-outline" data-todo-go="${esc(ev.nav)}" data-todo-cid="${esc(ev.courseId)}">Open →</button></td>
                </tr>`;
            }).join("") || `<tr><td colspan="5" class="muted">No scheduled tasks right now.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelector("#calPrevBtn").onclick = () => {
    if (state.calMonth === 0) { state.calMonth = 11; state.calYear -= 1; } else state.calMonth -= 1;
    renderStudentCalendar(host, state, ctx);
  };
  host.querySelector("#calNextBtn").onclick = () => {
    if (state.calMonth === 11) { state.calMonth = 0; state.calYear += 1; } else state.calMonth += 1;
    renderStudentCalendar(host, state, ctx);
  };
  host.querySelector("#calTodayBtn").onclick = () => {
    state.calYear = now.getFullYear();
    state.calMonth = now.getMonth();
    renderStudentCalendar(host, state, ctx);
  };
  host.querySelectorAll("[data-todo-go]").forEach((b) => {
    b.onclick = () => {
      if (b.dataset.todoCid) state.selectedCourseId = b.dataset.todoCid;
      ctx.navigate(b.dataset.todoGo);
    };
  });
}

/* ==================== 9. ANNOUNCEMENTS & DOWNLOADS ==================== */
export function renderStudentAnnouncements(host, state) {
  clearActiveTimers();
  const courses = studentCoursesFor(state);
  const items = [
    ...state.announcements
      .filter((a) => courses.some((c) => c.id === a.courseId))
      .map((a) => ({ title: a.title, content: a.content, dateStr: a.dateStr, tag: courses.find((c) => c.id === a.courseId)?.title || "Course" })),
    ...(state.globalNotices || []).map((n) => ({ title: n.title, content: n.content, dateStr: n.dateStr, tag: "Notice Board" })),
  ].sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>📢 Course Announcements &amp; Notice Board (${items.length})</h3></div>
      ${items.map((n) => `
        <article class="notice-item">
          <div class="card-head" style="margin-bottom:4px;">
            <h4>${esc(n.title)}</h4>
            <div class="chip-bar"><span class="pill p-blue">${esc(n.tag)}</span><span class="tiny muted">${esc(formatShortDate(n.dateStr))}</span></div>
          </div>
          <p>${esc(n.content)}</p>
        </article>`).join("") || `<div class="empty-state"><div class="es-ico">📢</div><p>No announcements yet.</p></div>`}
    </div>
  `;
}

export function renderStudentDownloads(host, state) {
  clearActiveTimers();
  const courses = studentCoursesFor(state);
  const files = state.lessons
    .filter((l) => courses.some((c) => c.id === l.courseId) && (isSafeUrl(l.slidesUrl) || isSafeUrl(l.readingUrl)))
    .map((l) => ({ ...l, courseTitle: courses.find((c) => c.id === l.courseId)?.title || "" }));

  host.innerHTML = `
    <div class="card">
      <div class="card-head"><h3>📥 Lecture Slides &amp; Download Library (${files.length})</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Lesson</th><th>Course</th><th>Available Files</th></tr></thead>
          <tbody>
            ${files.map((f) => `
              <tr>
                <td><strong>${esc(f.title)}</strong></td>
                <td>${esc(f.courseTitle)}</td>
                <td>
                  <div class="chip-bar">
                    ${isSafeUrl(f.slidesUrl) ? `<a class="btn btn-sm btn-primary" href="${safeHref(f.slidesUrl)}" target="_blank" rel="noopener noreferrer">Slides / PPT ↗</a>` : ""}
                    ${isSafeUrl(f.readingUrl) ? `<a class="btn btn-sm btn-outline" href="${safeHref(f.readingUrl)}" target="_blank" rel="noopener noreferrer">Reading PDF ↗</a>` : ""}
                  </div>
                </td>
              </tr>`).join("") || `<tr><td colspan="3" class="muted">No downloadable files uploaded yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
