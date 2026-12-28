/**
 * Teacher LMS Workspace Views (Scoped strictly to Teacher's assigned courses).
 * Allows Teachers to create 4-Step Lessons, Assignments + Grading,
 * Timed MCQ Quizzes, Course Announcements & Quick Attendance.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";
import {
  courseGradient,
  db,
  esc,
  formatShortDate,
  getModeLabels,
  isSafeUrl,
  pillClass,
  safeHref,
  showToast,
  todayStr,
} from "./lms-shared.js";
import { renderWeeklyScheduleGrid } from "./student-phase2.js";

function teacherCoursesFor(state) {
  const tid = String(state.session?.teacherId || "").trim().toUpperCase();
  const tDocId = state.session?.teacherDocId || "";
  const assignedIds = Array.isArray(state.session?.assignedCourseIds) ? state.session.assignedCourseIds : [];
  return state.courses.filter((c) => {
    if (c.active === false) return false;
    if (assignedIds.includes(c.id)) return true;
    if (tDocId && c.teacherDocId === tDocId) return true;
    if (tid && String(c.teacherPortalId || "").toUpperCase() === tid) return true;
    return false;
  });
}

function parseQuickMcqs(rawText) {
  // Format per line: Question | Opt A | Opt B | Opt C | Opt D | CorrectIndex(1-4)
  return String(rawText || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("|").map((p) => p.trim());
      if (parts.length < 3) return null;
      const question = parts[0];
      const maybeIdx = Number(parts[parts.length - 1]);
      const hasIdx = Number.isInteger(maybeIdx) && maybeIdx >= 1 && maybeIdx <= 4 && parts.length >= 4;
      const opts = hasIdx ? parts.slice(1, -1) : parts.slice(1);
      return { question, options: opts.slice(0, 4), correctIndex: hasIdx ? maybeIdx - 1 : 0 };
    })
    .filter(Boolean);
}

function mcqsToText(arr) {
  if (!Array.isArray(arr) || !arr.length) return "";
  return arr
    .map((q) => `${q.question} | ${(q.options || []).join(" | ")} | ${Number(q.correctIndex || 0) + 1}`)
    .join("\n");
}

/* ==================== 1. TEACHER DASHBOARD ==================== */
export function renderTeacherDashboard(host, state, ctx) {
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = teacherCoursesFor(state);
  const cIds = new Set(courses.map((c) => c.id));
  const lessons = state.lessons.filter((l) => cIds.has(l.courseId));
  const assigns = state.assignments.filter((a) => cIds.has(a.courseId));
  const quizzes = state.quizzes.filter((q) => cIds.has(q.courseId));
  const pendingGrade = state.submissions.filter((s) => cIds.has(s.courseId) && s.itemType === "assignment" && !s.graded).length;

  host.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-tile kpi-blue"><div class="kpi-ico">📚</div><div><span>Assigned ${esc(L.coursesLabel)}</span><strong>${courses.length}</strong><small>${esc(L.modeBadge)}</small></div></div>
      <div class="kpi-tile kpi-emerald"><div class="kpi-ico">🎬</div><div><span>Lessons Published</span><strong>${lessons.length}</strong><small>4-Step Format</small></div></div>
      <div class="kpi-tile kpi-amber"><div class="kpi-ico">📝</div><div><span>Pending Grading</span><strong>${pendingGrade}</strong><small>${assigns.length} Assignments</small></div></div>
      <div class="kpi-tile kpi-violet"><div class="kpi-ico">⏱️</div><div><span>Active Quizzes</span><strong>${quizzes.length}</strong><small>Auto-Graded MCQs</small></div></div>
    </div>

    ${courses.length ? `
      <div class="courses-grid">
        ${courses.map((c, idx) => {
          const lCount = lessons.filter((l) => l.courseId === c.id).length;
          const aCount = assigns.filter((a) => a.courseId === c.id).length;
          const qCount = quizzes.filter((q) => q.courseId === c.id).length;
          return `
            <article class="course-card">
              <div class="course-head" style="background:${courseGradient(c, idx)};">
                <div><span class="course-code">${esc(c.code || "CRS")}</span><h3>${esc(c.title)}</h3></div>
                <span class="course-meta-pill">${esc(c.className || L.unitPlaceholder)}</span>
              </div>
              <div class="course-body">
                <p class="tiny muted" style="margin:0;">${lCount} Lessons • ${aCount} Assignments • ${qCount} Quizzes • ${Number(c.creditHours || L.defaultCredit)} ${esc(L.creditsShort)}</p>
              </div>
              <div class="course-actions-grid" style="grid-template-columns:repeat(3,1fr);">
                <button class="c-act-btn" data-tgo="t_lessons" data-cid="${esc(c.id)}"><span class="c-act-ico">🎬</span><span>Lessons</span></button>
                <button class="c-act-btn" data-tgo="t_assignments" data-cid="${esc(c.id)}"><span class="c-act-ico">📝</span><span>Assign</span></button>
                <button class="c-act-btn" data-tgo="t_quizzes" data-cid="${esc(c.id)}"><span class="c-act-ico">⏱️</span><span>Quiz</span></button>
                <button class="c-act-btn" data-tgo="t_gdb" data-cid="${esc(c.id)}"><span class="c-act-ico">💬</span><span>GDB</span></button>
                <button class="c-act-btn" data-tgo="t_mdb" data-cid="${esc(c.id)}"><span class="c-act-ico">🗣️</span><span>MDB</span></button>
                <button class="c-act-btn" data-tgo="t_notices" data-cid="${esc(c.id)}"><span class="c-act-ico">📢</span><span>Notice</span></button>
              </div>
            </article>`;
        }).join("")}
      </div>
    ` : `
      <div class="empty-state">
        <div class="es-ico">👩‍🏫</div>
        <h3>No ${esc(L.coursesLabel)} Assigned Yet</h3>
        <p class="muted">Ask your Admin to assign your ${esc(L.courseLabel)}s in <strong>Admin Portal → LMS Control → Courses &amp; Teachers</strong>.</p>
      </div>
    `}
  `;

  host.querySelectorAll("[data-tgo]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.cid;
      ctx.navigate(b.dataset.tgo);
    };
  });
}

/* ==================== 2. TEACHER 4-STEP LESSON MANAGER ==================== */
export function renderTeacherLessons(host, state, ctx) {
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = teacherCoursesFor(state);
  if (!courses.length) {
    host.innerHTML = `<div class="empty-state"><p>No assigned courses yet.</p></div>`;
    return;
  }
  const course = courses.find((c) => c.id === state.selectedCourseId) || courses[0];
  state.selectedCourseId = course.id;
  const lessons = state.lessons.filter((l) => l.courseId === course.id).sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="chip-bar">
          ${courses.map((c) => `<button class="chip ${c.id === course.id ? "active" : ""}" data-tlc="${esc(c.id)}">${esc(c.code || "")} ${esc(c.title)}</button>`).join("")}
        </div>
        <button class="btn btn-emerald" id="addLessonBtn">+ Add 4-Step Lesson</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Lesson Title</th><th>Video</th><th>Slides / Notes</th><th>MCQs</th><th>Actions</th></tr></thead>
          <tbody>
            ${lessons.map((l, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><strong>${esc(l.title)}</strong><div class="tiny muted">${Number(l.durationMinutes || 5)} mins</div></td>
                <td>${isSafeUrl(l.videoUrl) ? `<span class="pill p-emerald">Linked</span>` : `<span class="pill p-amber">None</span>`}</td>
                <td>${isSafeUrl(l.slidesUrl) || isSafeUrl(l.readingUrl) ? `<span class="pill p-blue">Files</span>` : `<span class="tiny muted">Notes only</span>`}</td>
                <td class="tiny">Pre: ${(l.preQuestions || []).length} • Post: ${(l.postQuestions || []).length}</td>
                <td>
                  <div class="chip-bar">
                    <button class="btn btn-sm btn-outline" data-ledit="${esc(l.id)}">Edit</button>
                    <button class="btn btn-sm btn-danger" data-ldel="${esc(l.id)}">Del</button>
                  </div>
                </td>
              </tr>`).join("") || `<tr><td colspan="6" class="muted">No lessons added for ${esc(course.title)} yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-tlc]").forEach((b) => {
    b.onclick = () => { state.selectedCourseId = b.dataset.tlc; renderTeacherLessons(host, state, ctx); };
  });
  host.querySelector("#addLessonBtn").onclick = () => openLessonModal(null, course, lessons.length + 1, state, ctx);
  host.querySelectorAll("[data-ledit]").forEach((b) => {
    b.onclick = () => openLessonModal(lessons.find((x) => x.id === b.dataset.ledit), course, 1, state, ctx);
  });
  host.querySelectorAll("[data-ldel]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete this lesson?")) return;
      await deleteDoc(doc(db, "users", state.session.schoolUid, "lmsLessons", b.dataset.ldel));
      showToast("Lesson deleted");
    };
  });
}

function openLessonModal(existing, course, nextIdx, state, ctx) {
  const l = existing || {};
  ctx.openModal(existing ? `Edit Lesson: ${l.title}` : `New Lesson — ${course.title}`, `
    <form id="lessonForm" class="form-stack">
      <div class="grid-2-sm">
        <label>Lesson Title * <input name="title" value="${esc(l.title)}" required placeholder="e.g. Lecture 1 — Introduction" /></label>
        <label>Order # <input name="orderIndex" type="number" min="1" value="${Number(l.orderIndex || nextIdx)}" /></label>
      </div>
      <div class="grid-2-sm">
        <label>Video URL (YouTube / Vimeo / Google Drive) <input name="videoUrl" type="url" value="${esc(l.videoUrl)}" placeholder="https://youtu.be/..." /></label>
        <label>Est. Duration (Minutes) <input name="durationMinutes" type="number" min="1" value="${Number(l.durationMinutes || 5)}" /></label>
      </div>
      <div class="grid-2-sm">
        <label>Slides / PPT Link (https://...) <input name="slidesUrl" type="url" value="${esc(l.slidesUrl)}" /></label>
        <label>Reading PDF Link (https://...) <input name="readingUrl" type="url" value="${esc(l.readingUrl)}" /></label>
      </div>
      <label>Reading Notes <textarea name="readingNotes" rows="3" placeholder="Key summary points for students...">${esc(l.readingNotes)}</textarea></label>
      <label>Pre-Assessment MCQs (1 per line: Question | Opt1 | Opt2 | Opt3 | Opt4 | CorrectNum)
        <textarea name="preMcqs" rows="3" placeholder="2+2=? | 3 | 4 | 5 | 6 | 2">${esc(mcqsToText(l.preQuestions))}</textarea>
      </label>
      <label>Post-Assessment MCQs (same format)
        <textarea name="postMcqs" rows="3">${esc(mcqsToText(l.postQuestions))}</textarea>
      </label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="cancelLesBtn">Cancel</button>
        <button type="submit" class="btn btn-emerald">💾 Save Lesson</button>
      </div>
    </form>
  `, (root) => {
    root.querySelector("#cancelLesBtn").onclick = ctx.closeModal;
    root.querySelector("#lessonForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        courseId: course.id,
        title: String(fd.get("title") || "").trim(),
        orderIndex: Number(fd.get("orderIndex") || 1),
        videoUrl: String(fd.get("videoUrl") || "").trim(),
        durationMinutes: Number(fd.get("durationMinutes") || 5),
        slidesUrl: String(fd.get("slidesUrl") || "").trim(),
        readingUrl: String(fd.get("readingUrl") || "").trim(),
        readingNotes: String(fd.get("readingNotes") || "").trim(),
        preQuestions: parseQuickMcqs(fd.get("preMcqs")),
        postQuestions: parseQuickMcqs(fd.get("postMcqs")),
        updatedAt: serverTimestamp(),
      };
      if (existing) {
        await updateDoc(doc(db, "users", state.session.schoolUid, "lmsLessons", existing.id), payload);
        showToast("Lesson updated!");
      } else {
        payload.createdAt = serverTimestamp();
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsLessons"), payload);
        showToast("Lesson published!");
      }
      ctx.closeModal();
    };
  });
}

/* ==================== 3. TEACHER ASSIGNMENTS & GRADING ==================== */
export function renderTeacherAssignments(host, state, ctx) {
  const courses = teacherCoursesFor(state);
  if (!courses.length) { host.innerHTML = `<div class="empty-state"><p>No assigned courses yet.</p></div>`; return; }
  const course = courses.find((c) => c.id === state.selectedCourseId) || courses[0];
  state.selectedCourseId = course.id;
  const assigns = state.assignments.filter((a) => a.courseId === course.id);

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="chip-bar">
          ${courses.map((c) => `<button class="chip ${c.id === course.id ? "active" : ""}" data-tac="${esc(c.id)}">${esc(c.code || "")} ${esc(c.title)}</button>`).join("")}
        </div>
        <button class="btn btn-emerald" id="addAssignBtn">+ Create Assignment</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Due Date</th><th>Total</th><th>Submissions</th><th>Actions</th></tr></thead>
          <tbody>
            ${assigns.map((a) => {
              const subs = state.submissions.filter((s) => s.itemType === "assignment" && s.itemId === a.id);
              const gradedCnt = subs.filter((s) => s.graded).length;
              return `
                <tr>
                  <td><strong>${esc(a.title)}</strong><div class="tiny muted">${esc(a.description || "")}</div></td>
                  <td>${esc(formatShortDate(a.dueDate))}</td>
                  <td>${Number(a.totalMarks || 0)}</td>
                  <td><span class="pill p-blue">${subs.length} Submitted</span> <span class="pill p-emerald">${gradedCnt} Graded</span></td>
                  <td>
                    <div class="chip-bar">
                      <button class="btn btn-sm btn-primary" data-aview-subs="${esc(a.id)}">Grade (${subs.length})</button>
                      <button class="btn btn-sm btn-outline" data-aedit="${esc(a.id)}">Edit</button>
                      <button class="btn btn-sm btn-danger" data-adel="${esc(a.id)}">Del</button>
                    </div>
                  </td>
                </tr>`;
            }).join("") || `<tr><td colspan="5" class="muted">No assignments yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-tac]").forEach((b) => {
    b.onclick = () => { state.selectedCourseId = b.dataset.tac; renderTeacherAssignments(host, state, ctx); };
  });
  host.querySelector("#addAssignBtn").onclick = () => openAssignModal(null, course, state, ctx);
  host.querySelectorAll("[data-aedit]").forEach((b) => {
    b.onclick = () => openAssignModal(assigns.find((x) => x.id === b.dataset.aedit), course, state, ctx);
  });
  host.querySelectorAll("[data-adel]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete assignment?")) return;
      await deleteDoc(doc(db, "users", state.session.schoolUid, "lmsAssignments", b.dataset.adel));
      showToast("Assignment deleted");
    };
  });
  host.querySelectorAll("[data-aview-subs]").forEach((b) => {
    b.onclick = () => {
      const a = assigns.find((x) => x.id === b.dataset.aviewSubs);
      const subs = state.submissions.filter((s) => s.itemType === "assignment" && s.itemId === a.id);
      ctx.openModal(`Grade Submissions — ${a.title} (/${a.totalMarks})`, subs.length ? `
        <div class="form-stack">
          ${subs.map((s) => `
            <form class="notice-item" data-grade-form="${esc(s.id)}">
              <div class="card-head" style="margin-bottom:6px;">
                <div><strong>${esc(s.studentName)}</strong> <code class="tiny">${esc(s.studentPortalId)}</code></div>
                <span class="pill ${s.graded ? "p-emerald" : "p-amber"}">${s.graded ? "Graded" : "Pending"}</span>
              </div>
              <p class="tiny" style="margin-bottom:6px;">${esc(s.textAnswer || "No text note.")}</p>
              ${isSafeUrl(s.fileUrl) ? `<a class="link-btn tiny" href="${safeHref(s.fileUrl)}" target="_blank" rel="noopener noreferrer">Open Submitted File ↗</a>` : ""}
              <div class="grid-2-sm" style="margin-top:8px;">
                <input name="marks" type="number" step="0.5" min="0" max="${Number(a.totalMarks || 100)}" value="${s.obtainedMarks ?? ""}" placeholder="Marks" required />
                <input name="comments" value="${esc(s.teacherComments || "")}" placeholder="Instructor remarks..." />
              </div>
              <div style="margin-top:8px;"><button class="btn btn-sm btn-emerald" type="submit">Save Grade</button></div>
            </form>`).join("")}
        </div>
      ` : `<p class="muted">No students have submitted yet.</p>`, (root) => {
        root.querySelectorAll("[data-grade-form]").forEach((form) => {
          form.onsubmit = async (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            await updateDoc(doc(db, "users", state.session.schoolUid, "lmsSubmissions", form.dataset.gradeForm), {
              obtainedMarks: Number(fd.get("marks") || 0),
              teacherComments: String(fd.get("comments") || "").trim(),
              graded: true,
              status: "Graded",
              updatedAt: serverTimestamp(),
            });
            showToast("Grade saved & synced to Student Grade Book!");
          };
        });
      });
    };
  });
}

function openAssignModal(existing, course, state, ctx) {
  const a = existing || {};
  ctx.openModal(existing ? `Edit Assignment` : `New Assignment — ${course.title}`, `
    <form id="tAssignForm" class="form-stack">
      <label>Title * <input name="title" value="${esc(a.title)}" required placeholder="e.g. Assignment #1" /></label>
      <label>Instructions <textarea name="description" rows="2">${esc(a.description)}</textarea></label>
      <div class="grid-2-sm">
        <label>Start Date <input type="date" name="startDate" value="${esc(a.startDate || todayStr())}" /></label>
        <label>Due Date * <input type="date" name="dueDate" value="${esc(a.dueDate || todayStr())}" required /></label>
      </div>
      <div class="grid-2-sm">
        <label>Total Marks * <input type="number" name="totalMarks" value="${Number(a.totalMarks || 20)}" required /></label>
        <label>Question File URL <input type="url" name="questionUrl" value="${esc(a.questionUrl)}" placeholder="https://drive.google.com/..." /></label>
      </div>
      <label>Solution File URL (optional — post after deadline) <input type="url" name="solutionUrl" value="${esc(a.solutionUrl)}" /></label>
      <label style="flex-direction:row;align-items:center;gap:8px;font-weight:600;">
        <input type="checkbox" name="openImmediately" style="width:auto;" ${a.openImmediately !== false ? "checked" : ""} />
        Allow immediate submission before Start Date
      </label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="cancelAsBtn">Cancel</button>
        <button type="submit" class="btn btn-emerald">Save Assignment</button>
      </div>
    </form>
  `, (root) => {
    root.querySelector("#cancelAsBtn").onclick = ctx.closeModal;
    root.querySelector("#tAssignForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        courseId: course.id,
        title: String(fd.get("title") || "").trim(),
        description: String(fd.get("description") || "").trim(),
        startDate: String(fd.get("startDate") || todayStr()),
        dueDate: String(fd.get("dueDate") || todayStr()),
        totalMarks: Number(fd.get("totalMarks") || 20),
        questionUrl: String(fd.get("questionUrl") || "").trim(),
        solutionUrl: String(fd.get("solutionUrl") || "").trim(),
        openImmediately: fd.get("openImmediately") === "on",
        updatedAt: serverTimestamp(),
      };
      if (existing) {
        await updateDoc(doc(db, "users", state.session.schoolUid, "lmsAssignments", existing.id), payload);
        showToast("Assignment updated!");
      } else {
        payload.createdAt = serverTimestamp();
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsAssignments"), payload);
        showToast("Assignment created!");
      }
      ctx.closeModal();
    };
  });
}

/* ==================== 4. TEACHER TIMED QUIZ BUILDER ==================== */
export function renderTeacherQuizzes(host, state, ctx) {
  const courses = teacherCoursesFor(state);
  if (!courses.length) { host.innerHTML = `<div class="empty-state"><p>No assigned courses yet.</p></div>`; return; }
  const course = courses.find((c) => c.id === state.selectedCourseId) || courses[0];
  state.selectedCourseId = course.id;
  const quizzes = state.quizzes.filter((q) => q.courseId === course.id);

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="chip-bar">
          ${courses.map((c) => `<button class="chip ${c.id === course.id ? "active" : ""}" data-tqc="${esc(c.id)}">${esc(c.code || "")} ${esc(c.title)}</button>`).join("")}
        </div>
        <button class="btn btn-emerald" id="addQuizBtn">+ Create Timed Quiz</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Window</th><th>MCQs / Duration</th><th>Attempts</th><th>Actions</th></tr></thead>
          <tbody>
            ${quizzes.map((q) => {
              const subs = state.submissions.filter((s) => s.itemType === "quiz" && s.itemId === q.id);
              return `
                <tr>
                  <td><strong>${esc(q.title)}</strong><div class="tiny muted">Total: ${Number(q.totalMarks || 0)} Marks</div></td>
                  <td class="tiny">${esc(formatShortDate(q.startDate))} → ${esc(formatShortDate(q.endDate))}</td>
                  <td>${(q.questions || []).length} MCQs • ${Number(q.durationMinutes || 10)}m</td>
                  <td><button class="btn btn-sm btn-primary" data-qres="${esc(q.id)}">Results (${subs.length})</button></td>
                  <td><button class="btn btn-sm btn-danger" data-qdel="${esc(q.id)}">Del</button></td>
                </tr>`;
            }).join("") || `<tr><td colspan="5" class="muted">No quizzes created yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-tqc]").forEach((b) => {
    b.onclick = () => { state.selectedCourseId = b.dataset.tqc; renderTeacherQuizzes(host, state, ctx); };
  });
  host.querySelector("#addQuizBtn").onclick = () => {
    ctx.openModal(`Create Timed Quiz — ${course.title}`, `
      <form id="tQuizForm" class="form-stack">
        <label>Quiz Title * <input name="title" required placeholder="e.g. Quiz #1 — Chapter 1" /></label>
        <div class="grid-2-sm">
          <label>Start Date <input type="date" name="startDate" value="${todayStr()}" /></label>
          <label>End Date * <input type="date" name="endDate" value="${todayStr()}" required /></label>
        </div>
        <div class="grid-2-sm">
          <label>Duration (Minutes) <input type="number" name="durationMinutes" min="1" value="10" /></label>
          <label>Total Marks <input type="number" name="totalMarks" min="1" value="10" /></label>
        </div>
        <label>MCQ Questions (1 per line: Question | Opt1 | Opt2 | Opt3 | Opt4 | CorrectNum 1-4) *
          <textarea name="mcqs" rows="5" required placeholder="Capital of Pakistan? | Lahore | Islamabad | Karachi | Quetta | 2"></textarea>
        </label>
        <label style="flex-direction:row;align-items:center;gap:8px;font-weight:600;">
          <input type="checkbox" name="openImmediately" style="width:auto;" />
          Open quiz immediately (ignore Start Date if scheduled ahead)
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancelQzBtn">Cancel</button>
          <button type="submit" class="btn btn-emerald">Publish Quiz</button>
        </div>
      </form>
    `, (root) => {
      root.querySelector("#cancelQzBtn").onclick = ctx.closeModal;
      root.querySelector("#tQuizForm").onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const questions = parseQuickMcqs(fd.get("mcqs"));
        if (!questions.length) return showToast("Add at least 1 valid MCQ line using | separators.", true);
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsQuizzes"), {
          courseId: course.id,
          title: String(fd.get("title") || "").trim(),
          startDate: String(fd.get("startDate") || todayStr()),
          endDate: String(fd.get("endDate") || todayStr()),
          durationMinutes: Number(fd.get("durationMinutes") || 10),
          totalMarks: Number(fd.get("totalMarks") || questions.length),
          openImmediately: fd.get("openImmediately") === "on",
          questions,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(`Quiz published with ${questions.length} MCQs!`);
        ctx.closeModal();
      };
    });
  };
  host.querySelectorAll("[data-qres]").forEach((b) => {
    b.onclick = () => {
      const q = quizzes.find((x) => x.id === b.dataset.qres);
      const subs = state.submissions.filter((s) => s.itemType === "quiz" && s.itemId === q.id);
      ctx.openModal(`Results — ${q.title}`, subs.length ? `
        <table><thead><tr><th>Student</th><th>Score</th><th>Tab Switches</th><th>Date</th></tr></thead><tbody>
        ${subs.map((s) => `<tr><td><strong>${esc(s.studentName)}</strong> (${esc(s.studentPortalId)})</td><td><strong>${s.obtainedMarks}/${s.totalMarks}</strong></td><td>${s.tabSwitches || 0}</td><td>${esc(s.submittedAtLabel)}</td></tr>`).join("")}
        </tbody></table>` : `<p class="muted">No attempts yet.</p>`);
    };
  });
  host.querySelectorAll("[data-qdel]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete quiz?")) return;
      await deleteDoc(doc(db, "users", state.session.schoolUid, "lmsQuizzes", b.dataset.qdel));
      showToast("Quiz deleted");
    };
  });
}

/* ==================== 5. TEACHER ANNOUNCEMENTS & ATTENDANCE ==================== */
export function renderTeacherNotices(host, state, ctx) {
  const courses = teacherCoursesFor(state);
  if (!courses.length) { host.innerHTML = `<div class="empty-state"><p>No assigned courses yet.</p></div>`; return; }
  const course = courses.find((c) => c.id === state.selectedCourseId) || courses[0];
  state.selectedCourseId = course.id;
  const list = state.announcements.filter((a) => a.courseId === course.id);

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="chip-bar">
          ${courses.map((c) => `<button class="chip ${c.id === course.id ? "active" : ""}" data-tnc="${esc(c.id)}">${esc(c.code || "")} ${esc(c.title)}</button>`).join("")}
        </div>
        <button class="btn btn-emerald" id="addTNoticeBtn">+ Post Announcement</button>
      </div>
      ${list.map((n) => `
        <div class="notice-item">
          <div class="card-head" style="margin-bottom:4px;">
            <h4>${esc(n.title)}</h4>
            <div class="chip-bar"><span class="tiny muted">${esc(formatShortDate(n.dateStr))}</span><button class="btn btn-sm btn-danger" data-tndel="${esc(n.id)}">Del</button></div>
          </div>
          <p>${esc(n.content)}</p>
        </div>`).join("") || `<p class="muted">No course announcements yet.</p>`}
    </div>
  `;
  host.querySelectorAll("[data-tnc]").forEach((b) => {
    b.onclick = () => { state.selectedCourseId = b.dataset.tnc; renderTeacherNotices(host, state, ctx); };
  });
  host.querySelector("#addTNoticeBtn").onclick = () => {
    ctx.openModal(`Post Announcement — ${course.title}`, `
      <form id="tnForm" class="form-stack">
        <label>Title * <input name="title" required /></label>
        <label>Message * <textarea name="content" rows="4" required></textarea></label>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancelTnBtn">Cancel</button>
          <button type="submit" class="btn btn-emerald">Publish</button>
        </div>
      </form>
    `, (root) => {
      root.querySelector("#cancelTnBtn").onclick = ctx.closeModal;
      root.querySelector("#tnForm").onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsAnnouncements"), {
          courseId: course.id,
          title: String(fd.get("title") || "").trim(),
          content: String(fd.get("content") || "").trim(),
          authorName: state.session.teacherName || "Teacher",
          dateStr: todayStr(),
          createdAt: serverTimestamp(),
        });
        showToast("Announcement published!");
        ctx.closeModal();
      };
    });
  };
  host.querySelectorAll("[data-tndel]").forEach((b) => {
    b.onclick = async () => {
      await deleteDoc(doc(db, "users", state.session.schoolUid, "lmsAnnouncements", b.dataset.tndel));
      showToast("Deleted");
    };
  });
}

export function renderTeacherAttendance(host, state, ctx) {
  const courses = teacherCoursesFor(state);
  const classNames = [...new Set(courses.map((c) => c.className).filter(Boolean))];
  const students = state.schoolStudents.filter((s) => !classNames.length || classNames.some((cn) => cn.toLowerCase() === String(s.className || "").toLowerCase()));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>✅ Quick Class Attendance</h3><span class="tiny muted">Saves directly to School Attendance (visible to Admin, Parents &amp; Students)</span></div>
        <input type="date" id="tAttDate" value="${todayStr()}" style="padding:7px 10px;border:1px solid #CBD5E1;border-radius:9px;font-weight:700;" />
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Student</th><th>Class</th><th>Mark Today</th></tr></thead>
          <tbody>
            ${students.map((s) => `
              <tr>
                <td><strong>${esc(s.name)}</strong><div class="tiny muted">Roll #${esc(s.rollNo)}</div></td>
                <td>${esc(s.className)}</td>
                <td>
                  <div class="chip-bar">
                    ${["Present", "Absent", "Late", "Leave"].map((st) => `
                      <button class="btn btn-sm ${st === "Present" ? "btn-emerald" : st === "Absent" ? "btn-danger" : "btn-outline"}" data-tmark="${esc(s.name)}" data-tcls="${esc(s.className)}" data-tstatus="${st}">${st}</button>
                    `).join("")}
                  </div>
                </td>
              </tr>`).join("") || `<tr><td colspan="3" class="muted">No students found in your assigned classes.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-tmark]").forEach((b) => {
    b.onclick = async () => {
      const dateStr = host.querySelector("#tAttDate")?.value || todayStr();
      await addDoc(collection(db, "users", state.session.schoolUid, "attendance"), {
        userId: state.session.schoolUid,
        personName: b.dataset.tmark,
        className: b.dataset.tcls,
        dateStr,
        status: b.dataset.tstatus,
        timeStr: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        recordType: "Student",
        markedBy: state.session.teacherName || "Teacher",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`${b.dataset.tmark}: ${b.dataset.tstatus} (${dateStr})`);
    };
  });
}

/* ==================== 6. TEACHER WEEKLY LECTURE SCHEDULE ==================== */
export function renderTeacherSchedule(host, state) {
  const courses = teacherCoursesFor(state);
  const myName = String(state.session?.teacherName || "").trim().toLowerCase();
  const classNames = courses.map((c) => String(c.className || "").toLowerCase()).filter(Boolean);
  const tt = (state.academics || [])
    .filter((a) => a.kind === "timetable")
    .filter((a) => {
      const sub = String(a.subtitle || "").toLowerCase();
      const cls = String(a.codeOrSection || "").toLowerCase();
      if (myName && sub.includes(myName)) return true;
      if (classNames.some((c) => c && cls.includes(c))) return true;
      return !myName && !classNames.length;
    });
  renderWeeklyScheduleGrid(
    host,
    tt,
    "My Teaching Schedule",
    `${state.session?.schoolName || ""} • ${state.session?.teacherName || "Instructor"}`
  );
}

/* ==================== 7. TEACHER GDB MANAGEMENT & GRADING ==================== */
export function renderTeacherGdb(host, state, ctx) {
  const courses = teacherCoursesFor(state);
  if (!courses.length) { host.innerHTML = `<div class="empty-state"><p>No assigned courses yet.</p></div>`; return; }
  const course = courses.find((c) => c.id === state.selectedCourseId) || courses[0];
  state.selectedCourseId = course.id;
  const gdbs = (state.gdbList || [])
    .filter((g) => g.courseId === course.id)
    .sort((a, b) => String(b.endDate || "").localeCompare(String(a.endDate || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div class="chip-bar">
          ${courses.map((c) => `<button class="chip ${c.id === course.id ? "active" : ""}" data-tgc="${esc(c.id)}">${esc(c.code || "")} ${esc(c.title)}</button>`).join("")}
        </div>
        <button class="btn btn-emerald" id="addGdbBtn">+ Create GDB Topic</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>GDB Topic</th><th>Window</th><th>Total Marks</th><th>Posts</th><th>Actions</th></tr></thead>
          <tbody>
            ${gdbs.map((g) => {
              const subs = state.submissions.filter((s) => s.itemType === "gdb" && s.itemId === g.id);
              const gradedCnt = subs.filter((s) => s.graded).length;
              return `
                <tr>
                  <td><strong>${esc(g.title)}</strong><div class="tiny muted">${esc(String(g.prompt || "").slice(0, 120))}${String(g.prompt || "").length > 120 ? "..." : ""}</div></td>
                  <td class="tiny">${esc(formatShortDate(g.startDate))} → ${esc(formatShortDate(g.endDate))}</td>
                  <td><strong>${Number(g.totalMarks || 0)}</strong></td>
                  <td><span class="pill p-blue">${subs.length} Posts</span> <span class="pill p-emerald">${gradedCnt} Graded</span></td>
                  <td>
                    <div class="chip-bar">
                      <button class="btn btn-sm btn-primary" data-gdb-grade="${esc(g.id)}">Grade (${subs.length})</button>
                      <button class="btn btn-sm btn-outline" data-gdb-edit="${esc(g.id)}">Edit</button>
                      <button class="btn btn-sm btn-danger" data-gdb-del="${esc(g.id)}">Del</button>
                    </div>
                  </td>
                </tr>`;
            }).join("") || `<tr><td colspan="5" class="muted">No GDB topics posted for ${esc(course.title)} yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-tgc]").forEach((b) => {
    b.onclick = () => { state.selectedCourseId = b.dataset.tgc; renderTeacherGdb(host, state, ctx); };
  });
  host.querySelector("#addGdbBtn").onclick = () => openGdbModal(null, course, state, ctx);
  host.querySelectorAll("[data-gdb-edit]").forEach((b) => {
    b.onclick = () => openGdbModal(gdbs.find((x) => x.id === b.dataset.gdbEdit), course, state, ctx);
  });
  host.querySelectorAll("[data-gdb-del]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete this GDB topic?")) return;
      await deleteDoc(doc(db, "users", state.session.schoolUid, "lmsGdb", b.dataset.gdbDel));
      showToast("GDB topic deleted");
    };
  });
  host.querySelectorAll("[data-gdb-grade]").forEach((b) => {
    b.onclick = () => {
      const g = gdbs.find((x) => x.id === b.dataset.gdbGrade);
      if (!g) return;
      const subs = state.submissions.filter((s) => s.itemType === "gdb" && s.itemId === g.id);
      ctx.openModal(`Grade GDB — ${g.title} (/${g.totalMarks})`, subs.length ? `
        <div class="form-stack">
          ${subs.map((s) => `
            <form class="notice-item" data-gdb-gform="${esc(s.id)}">
              <div class="card-head" style="margin-bottom:6px;">
                <div><strong>${esc(s.studentName)}</strong> <code class="tiny">${esc(s.studentPortalId)}</code></div>
                <span class="pill ${s.graded ? "p-emerald" : "p-amber"}">${s.graded ? "Graded" : "Pending"}</span>
              </div>
              <p class="tiny" style="margin-bottom:8px;white-space:pre-wrap;">${esc(s.textAnswer || "")}</p>
              <div class="grid-2-sm">
                <input name="marks" type="number" step="0.5" min="0" max="${Number(g.totalMarks || 100)}" value="${s.obtainedMarks ?? ""}" placeholder="Marks" required />
                <input name="comments" value="${esc(s.teacherComments || "")}" placeholder="Instructor feedback..." />
              </div>
              <div style="margin-top:8px;"><button class="btn btn-sm btn-emerald" type="submit">Save GDB Grade</button></div>
            </form>`).join("")}
        </div>
      ` : `<p class="muted">No student posts submitted yet.</p>`, (root) => {
        root.querySelectorAll("[data-gdb-gform]").forEach((form) => {
          form.onsubmit = async (e) => {
            e.preventDefault();
            const fd = new FormData(form);
            await updateDoc(doc(db, "users", state.session.schoolUid, "lmsSubmissions", form.dataset.gdbGform), {
              obtainedMarks: Number(fd.get("marks") || 0),
              teacherComments: String(fd.get("comments") || "").trim(),
              graded: true,
              status: "Graded",
              updatedAt: serverTimestamp(),
            });
            showToast("GDB grade saved & synced to Grade Book!");
          };
        });
      });
    };
  });
}

function openGdbModal(existing, course, state, ctx) {
  const g = existing || {};
  ctx.openModal(existing ? `Edit GDB Topic` : `New GDB Topic — ${course.title}`, `
    <form id="tGdbForm" class="form-stack">
      <label>Topic Title * <input name="title" value="${esc(g.title || "")}" required placeholder="e.g. GDB #1 — Impact of AI in Education" /></label>
      <label>Discussion Prompt / Question * <textarea name="prompt" rows="4" required placeholder="Explain what students should discuss...">${esc(g.prompt || "")}</textarea></label>
      <div class="grid-2-sm">
        <label>Start Date * <input type="date" name="startDate" value="${esc(g.startDate || todayStr())}" required /></label>
        <label>End Date * <input type="date" name="endDate" value="${esc(g.endDate || todayStr())}" required /></label>
      </div>
      <label>Total Marks * <input type="number" name="totalMarks" min="1" value="${Number(g.totalMarks || 10)}" required /></label>
      <label style="flex-direction:row;align-items:center;gap:8px;font-weight:600;">
        <input type="checkbox" name="openImmediately" style="width:auto;" ${g.openImmediately ? "checked" : ""} />
        Open GDB immediately (ignore future Start Date)
      </label>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="cancelGdbMdlBtn">Cancel</button>
        <button type="submit" class="btn btn-emerald">Save GDB Topic</button>
      </div>
    </form>
  `, (root) => {
    root.querySelector("#cancelGdbMdlBtn").onclick = ctx.closeModal;
    root.querySelector("#tGdbForm").onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        courseId: course.id,
        title: String(fd.get("title") || "").trim(),
        prompt: String(fd.get("prompt") || "").trim(),
        startDate: String(fd.get("startDate") || todayStr()),
        endDate: String(fd.get("endDate") || todayStr()),
        totalMarks: Number(fd.get("totalMarks") || 10),
        openImmediately: fd.get("openImmediately") === "on",
        updatedAt: serverTimestamp(),
      };
      if (existing) {
        await updateDoc(doc(db, "users", state.session.schoolUid, "lmsGdb", existing.id), payload);
        showToast("GDB topic updated!");
      } else {
        payload.createdAt = serverTimestamp();
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsGdb"), payload);
        showToast("GDB topic published!");
      }
      ctx.closeModal();
    };
  });
}

/* ==================== 8. TEACHER MDB MODERATION ==================== */
export function renderTeacherMdb(host, state, ctx) {
  const courses = teacherCoursesFor(state);
  if (!courses.length) { host.innerHTML = `<div class="empty-state"><p>No assigned courses yet.</p></div>`; return; }
  const filterCourse = state.selectedCourseId && courses.some((c) => c.id === state.selectedCourseId)
    ? state.selectedCourseId
    : "ALL";
  const courseIds = new Set(courses.map((c) => c.id));
  const posts = (state.mdbPosts || [])
    .filter((p) => courseIds.has(p.courseId))
    .filter((p) => filterCourse === "ALL" || p.courseId === filterCourse)
    .sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>🗣️ MDB Moderation (${posts.length})</h3>
          <span class="tiny muted">Answer student questions and moderate threads in your assigned courses</span>
        </div>
        <div class="chip-bar">
          <button class="chip ${filterCourse === "ALL" ? "active" : ""}" data-tmc="ALL">All Assigned</button>
          ${courses.map((c) => `<button class="chip ${filterCourse === c.id ? "active" : ""}" data-tmc="${esc(c.id)}">${esc(c.code || c.title)}</button>`).join("")}
        </div>
      </div>

      ${posts.length ? posts.map((p) => {
        const c = courses.find((x) => x.id === p.courseId);
        const replies = Array.isArray(p.replies) ? p.replies : [];
        return `
          <article class="mdb-thread">
            <div class="card-head" style="margin-bottom:6px;">
              <div>
                <span class="pill p-blue">${esc(c?.code || c?.title || "Course")}</span>
                <strong style="margin-left:6px;color:var(--navy);">${esc(p.title)}</strong>
              </div>
              <div class="chip-bar">
                <span class="tiny muted">${esc(p.authorName)} (${esc(p.authorPortalId || "")}) • ${esc(formatShortDate(p.dateStr))}</span>
                <button class="btn btn-sm btn-danger" data-mdb-del="${esc(p.id)}">Delete</button>
              </div>
            </div>
            <p class="mdb-body">${esc(p.message)}</p>
            ${replies.length ? `
              <div class="mdb-replies" style="margin-bottom:10px;">
                ${replies.map((r) => `
                  <div class="mdb-reply ${r.role === "teacher" ? "is-teacher" : ""}">
                    <div class="tiny"><strong>${r.role === "teacher" ? "👩‍🏫 " : ""}${esc(r.authorName)}</strong> <span class="muted">(${esc(r.role === "teacher" ? "Instructor" : "Student")}) • ${esc(r.dateStr || "")}</span></div>
                    <div>${esc(r.text)}</div>
                  </div>`).join("")}
              </div>
            ` : `<div class="tiny muted" style="margin-bottom:8px;">No replies yet.</div>`}
            <form class="form-inline" data-mdb-reply="${esc(p.id)}" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              <input name="replyText" required placeholder="Write official instructor reply..." style="flex:1;min-width:220px;padding:8px 11px;border:1px solid #CBD5E1;border-radius:9px;font-size:13px;" />
              <button type="submit" class="btn btn-sm btn-emerald">👩‍🏫 Post Reply</button>
            </form>
          </article>`;
      }).join("") : `<div class="empty-state"><div class="es-ico">🗣️</div><p>No student questions posted in your assigned courses yet.</p></div>`}
    </div>
  `;

  host.querySelectorAll("[data-tmc]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.tmc === "ALL" ? "" : b.dataset.tmc;
      renderTeacherMdb(host, state, ctx);
    };
  });
  host.querySelectorAll("[data-mdb-del]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete this MDB discussion thread?")) return;
      await deleteDoc(doc(db, "users", state.session.schoolUid, "lmsMdb", b.dataset.mdbDel));
      showToast("Thread removed");
    };
  });
  host.querySelectorAll("[data-mdb-reply]").forEach((form) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const postId = form.dataset.mdbReply;
      const post = posts.find((x) => x.id === postId);
      if (!post) return;
      const text = String(new FormData(form).get("replyText") || "").trim();
      if (!text) return;
      const existingReplies = Array.isArray(post.replies) ? post.replies : [];
      const nextReplies = [
        ...existingReplies,
        {
          role: "teacher",
          authorName: state.session.teacherName || "Instructor",
          text,
          dateStr: todayStr(),
        },
      ];
      await updateDoc(doc(db, "users", state.session.schoolUid, "lmsMdb", postId), {
        replies: nextReplies,
        updatedAt: serverTimestamp(),
      });
      showToast("Instructor reply posted!");
    };
  });
}
