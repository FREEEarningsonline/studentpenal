/**
 * Student LMS Portal — Phase 2 Views
 * Covers:
 *  - Progress Analytics Charts (Pure SVG Attendance Donut, Week-wise Attendance,
 *    Course Completion Bars, Pre vs Post Comparison, Per-Subject Breakdown)
 *  - Date Sheet & Printable Exam Entrance Slip
 *  - Weekly Lecture Schedule (Mon–Sat Time Grid)
 *  - Study Scheme / Syllabus
 *  - Digital e-ID Card (Front & Back, Printable)
 *  - Expandable Tree-View Student Handbook (Searchable + Admin Controlled)
 */
import {
  courseGradient,
  esc,
  formatShortDate,
  getModeLabels,
  pillClass,
  todayStr,
  triggerPrint,
} from "./lms-shared.js";
import { clearActiveTimers } from "./student-views.js";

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
  const stuPortal = String(state.session?.studentId || "").toUpperCase();
  return state.submissions.filter((s) =>
    s.studentDocId === stuKey ||
    (stuPortal && String(s.studentPortalId || "").toUpperCase() === stuPortal)
  );
}

function studentProgressList(state) {
  const stuKey = state.session?.studentDocId || state.session?.studentId || "";
  const stuPortal = String(state.session?.studentId || "").toUpperCase();
  return state.lessonProgress.filter((p) =>
    p.studentDocId === stuKey ||
    (stuPortal && String(p.studentPortalId || "").toUpperCase() === stuPortal)
  );
}

/** Pure-SVG Donut Chart (Zero external dependencies, offline & print safe) */
function renderSvgDonut(segments, centerTop, centerSub, size = 168) {
  const r = 56;
  const circ = 2 * Math.PI * r;
  const total = segments.reduce((a, s) => a + Math.max(0, Number(s.value || 0)), 0);
  let offset = 0;
  const arcs = total > 0
    ? segments
        .filter((s) => Number(s.value || 0) > 0)
        .map((s) => {
          const frac = Number(s.value) / total;
          const len = Math.max(2, frac * circ);
          const svg = `<circle cx="80" cy="80" r="${r}" fill="none" stroke="${s.color}" stroke-width="20" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 80 80)" />`;
          offset += len;
          return svg;
        })
        .join("")
    : `<circle cx="80" cy="80" r="${r}" fill="none" stroke="#E2E8F0" stroke-width="20" />`;

  return `
    <div class="donut-wrap">
      <svg viewBox="0 0 160 160" width="${size}" height="${size}" role="img" aria-label="${esc(centerTop)} ${esc(centerSub)}">
        <circle cx="80" cy="80" r="${r}" fill="none" stroke="#F1F5F9" stroke-width="20" />
        ${arcs}
        <text x="80" y="76" text-anchor="middle" font-size="22" font-weight="900" fill="#0B2545">${esc(centerTop)}</text>
        <text x="80" y="96" text-anchor="middle" font-size="11" font-weight="700" fill="#64748B">${esc(centerSub)}</text>
      </svg>
      <div class="donut-legend">
        ${segments.map((s) => `
          <div class="legend-row">
            <span class="legend-dot" style="background:${s.color};"></span>
            <span>${esc(s.label)}</span>
            <strong>${Number(s.value || 0)}</strong>
          </div>`).join("")}
      </div>
    </div>`;
}

/** Deterministic SVG verification barcode pattern for e-ID card */
function renderPseudoBarcode(seedText) {
  const txt = String(seedText || "ABC-LMS-ID");
  let x = 0;
  const bars = [];
  for (let i = 0; i < 36; i++) {
    const code = txt.charCodeAt(i % txt.length) + i * 7;
    const w = (code % 3) + 1.5;
    if (code % 2 === 0 || i % 3 === 0) {
      bars.push(`<rect x="${x}" y="0" width="${w}" height="32" fill="#0F172A" />`);
    }
    x += w + ((code % 2) + 1.5);
  }
  return `<svg viewBox="0 0 ${Math.ceil(x)} 32" width="100%" height="30" preserveAspectRatio="none" aria-hidden="true">${bars.join("")}</svg>`;
}

/* ==================== 1. PROGRESS ANALYTICS CHARTS ==================== */
export function renderStudentProgress(host, state) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  const subs = studentSubmissions(state);
  const progs = studentProgressList(state);
  const att = state.studentAttendance || [];

  const present = att.filter((a) => a.status === "Present").length;
  const absent = att.filter((a) => a.status === "Absent").length;
  const late = att.filter((a) => a.status === "Late").length;
  const leave = att.filter((a) => a.status === "Leave").length;
  const attPct = att.length ? Math.round(((present + late) * 100) / att.length) : Number(state.session?.attendancePercent ?? 100);

  // Build week-wise attendance summary (group by ISO week label)
  const weekMap = new Map();
  att.forEach((a) => {
    const dStr = String(a.dateStr || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dStr)) return;
    const d = new Date(`${dStr}T00:00:00`);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const mon = new Date(d.setDate(diff));
    const key = mon.toISOString().slice(0, 10);
    if (!weekMap.has(key)) weekMap.set(key, { weekStart: key, present: 0, absent: 0, late: 0, leave: 0 });
    const row = weekMap.get(key);
    if (a.status === "Present") row.present++;
    else if (a.status === "Absent") row.absent++;
    else if (a.status === "Late") row.late++;
    else if (a.status === "Leave") row.leave++;
  });
  const weekRows = [...weekMap.values()].sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 8);

  // Overall completion
  const totalLessonsAll = state.lessons.filter((l) => courses.some((c) => c.id === l.courseId)).length;
  const completedLessonsAll = state.lessons
    .filter((l) => courses.some((c) => c.id === l.courseId))
    .filter((l) => {
      const p = progs.find((x) => x.lessonId === l.id);
      return Boolean(p?.completed || (p?.preDone && p?.videoDone && p?.readingDone && p?.postDone));
    }).length;
  const compPct = totalLessonsAll ? Math.round((completedLessonsAll * 100) / totalLessonsAll) : 0;

  // Per-course metrics & Pre vs Post scores
  const courseStats = courses.map((c) => {
    const cLessons = state.lessons.filter((l) => l.courseId === c.id);
    const cProgs = progs.filter((p) => p.courseId === c.id);
    const doneCount = cLessons.filter((l) => {
      const p = cProgs.find((x) => x.lessonId === l.id);
      return Boolean(p?.completed || (p?.preDone && p?.videoDone && p?.readingDone && p?.postDone));
    }).length;
    const lessonPct = cLessons.length ? Math.round((doneCount * 100) / cLessons.length) : 0;

    const preVals = cProgs.filter((p) => p.preDone && p.preScore !== undefined).map((p) => Number(p.preScore || 0));
    const postVals = cProgs.filter((p) => p.postDone && p.postScore !== undefined).map((p) => Number(p.postScore || 0));
    const preAvg = preVals.length ? Math.round(preVals.reduce((a, b) => a + b, 0) / preVals.length) : 0;
    const postAvg = postVals.length ? Math.round(postVals.reduce((a, b) => a + b, 0) / postVals.length) : 0;

    const cAssigns = state.assignments.filter((a) => a.courseId === c.id);
    const aDone = cAssigns.filter((a) => subs.some((s) => s.itemType === "assignment" && s.itemId === a.id)).length;
    const aGraded = subs.filter((s) => s.courseId === c.id && s.itemType === "assignment" && s.graded);
    const aPct = aGraded.length
      ? Math.round((aGraded.reduce((acc, s) => acc + Number(s.obtainedMarks || 0), 0) * 100) / Math.max(1, aGraded.reduce((acc, s) => acc + Number(s.totalMarks || 0), 0)))
      : 0;

    const cQuizzes = state.quizzes.filter((q) => q.courseId === c.id);
    const qDone = cQuizzes.filter((q) => subs.some((s) => s.itemType === "quiz" && s.itemId === q.id)).length;
    const qGraded = subs.filter((s) => s.courseId === c.id && s.itemType === "quiz" && s.graded);
    const qPct = qGraded.length
      ? Math.round((qGraded.reduce((acc, s) => acc + Number(s.obtainedMarks || 0), 0) * 100) / Math.max(1, qGraded.reduce((acc, s) => acc + Number(s.totalMarks || 0), 0)))
      : 0;

    return { course: c, totalLessons: cLessons.length, doneCount, lessonPct, preAvg, postAvg, aTotal: cAssigns.length, aDone, aPct, qTotal: cQuizzes.length, qDone, qPct };
  });

  host.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h3>📊 Overall Attendance Chart</h3><span class="pill ${attPct >= 75 ? "p-emerald" : "p-rose"}">${attPct}%</span></div>
        ${renderSvgDonut([
          { label: "Present", value: present, color: "#10B981" },
          { label: "Absent", value: absent, color: "#EF4444" },
          { label: "Late", value: late, color: "#F59E0B" },
          { label: "Leave", value: leave, color: "#3B82F6" },
        ], `${attPct}%`, "Attendance")}
      </div>

      <div class="card">
        <div class="card-head"><h3>🎬 Course Content Completion</h3><span class="pill p-blue">${completedLessonsAll} / ${totalLessonsAll}</span></div>
        ${renderSvgDonut([
          { label: "Completed Lessons", value: completedLessonsAll, color: "#0D9488" },
          { label: "Remaining Lessons", value: Math.max(0, totalLessonsAll - completedLessonsAll), color: "#CBD5E1" },
        ], `${compPct}%`, "Completed")}
      </div>
    </div>

    <div class="card">
      <div class="card-head">
        <div><h3>📈 Pre-Assessment vs Post-Assessment Progress</h3><span class="tiny muted">Compare your average score before and after studying each ${esc(L.courseLabel.toLowerCase())}</span></div>
        <div class="chip-bar"><span class="legend-chip"><i style="background:#94A3B8;"></i> Pre-Score</span><span class="legend-chip"><i style="background:#10B981;"></i> Post-Score</span></div>
      </div>
      ${courseStats.length ? `
        <div class="compare-bars">
          ${courseStats.map((st) => `
            <div class="compare-row">
              <div class="compare-label"><strong>${esc(st.course.code || "SUB")}</strong> — ${esc(st.course.title)}</div>
              <div class="compare-track-pair">
                <div class="cbar"><span style="width:${st.preAvg}%;background:#94A3B8;"></span><em>Pre: ${st.preAvg}%</em></div>
                <div class="cbar"><span style="width:${st.postAvg}%;background:linear-gradient(90deg,#059669,#10B981);"></span><em>Post: ${st.postAvg}%</em></div>
              </div>
            </div>`).join("")}
        </div>
      ` : `<p class="muted">No ${esc(L.coursesLabel.toLowerCase())} available yet.</p>`}
    </div>

    <div class="card">
      <div class="card-head"><h3>🎯 Per-${esc(L.courseLabel)} Performance Breakdown</h3></div>
      <div class="courses-grid">
        ${courseStats.map((st, idx) => `
          <article class="course-card">
            <div class="course-head" style="background:${courseGradient(st.course, idx)};padding:12px 16px;">
              <div><span class="course-code">${esc(st.course.code || "SUB")}</span><h3 style="font-size:14.5px;">${esc(st.course.title)}</h3></div>
              <span class="course-meta-pill">${st.lessonPct}%</span>
            </div>
            <div class="course-body" style="gap:9px;">
              <div class="mini-metric">
                <div class="progress-top"><span>Lessons Completed</span><span>${st.doneCount}/${st.totalLessons} (${st.lessonPct}%)</span></div>
                <div class="progress-track"><div class="progress-fill" style="width:${st.lessonPct}%;"></div></div>
              </div>
              <div class="mini-metric">
                <div class="progress-top"><span>Assignments (${st.aDone}/${st.aTotal} done)</span><span>Avg: ${st.aPct}%</span></div>
                <div class="progress-track"><div class="progress-fill" style="width:${st.aPct}%;background:linear-gradient(90deg,#2563EB,#3B82F6);"></div></div>
              </div>
              <div class="mini-metric">
                <div class="progress-top"><span>Quizzes (${st.qDone}/${st.qTotal} done)</span><span>Avg: ${st.qPct}%</span></div>
                <div class="progress-track"><div class="progress-fill" style="width:${st.qPct}%;background:linear-gradient(90deg,#7C3AED,#A855F7);"></div></div>
              </div>
            </div>
          </article>`).join("") || `<p class="muted">No analytics available yet.</p>`}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>📅 Week-wise Attendance Timeline</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Week Starting</th><th>Present</th><th>Absent</th><th>Late</th><th>Leave</th><th>Standing</th></tr></thead>
          <tbody>
            ${weekRows.map((w) => {
              const tot = w.present + w.absent + w.late + w.leave;
              const pct = tot ? Math.round(((w.present + w.late) * 100) / tot) : 0;
              return `
                <tr>
                  <td><strong>${esc(formatShortDate(w.weekStart))}</strong></td>
                  <td><span class="pill p-emerald">${w.present}</span></td>
                  <td><span class="pill p-rose">${w.absent}</span></td>
                  <td><span class="pill p-amber">${w.late}</span></td>
                  <td><span class="pill p-blue">${w.leave}</span></td>
                  <td><strong>${pct}%</strong></td>
                </tr>`;
            }).join("") || `<tr><td colspan="6" class="muted">No weekly attendance records yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/* ==================== 2. DATE SHEET & EXAM ENTRANCE SLIP ==================== */
export function renderStudentDatesheet(host, state) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const stuClass = String(state.session?.className || "").trim().toLowerCase();
  const exams = (state.allExams || [])
    .filter((e) => (e.kind || "exam") === "exam")
    .filter((e) => !stuClass || !e.className || String(e.className).toLowerCase() === stuClass)
    .sort((a, b) => String(a.dateStr || "").localeCompare(String(b.dateStr || "")));

  const ec = state.lmsConfig || {};
  const examTerm = ec.examTermTitle || `${L.termExamLabel} ${new Date().getFullYear()}`;
  const examCenter = ec.examCenterLabel || `${state.session?.schoolName || "Main Campus"} — Examination Hall`;
  const examPassword = ec.examSlipCode || `EXM-${String(state.session?.rollNo || state.session?.studentId || "000").slice(-4).toUpperCase()}`;
  const lateFeeNote = ec.examLateFeeNote || "Submit any date sheet / center change requests before the deadline declared by Administration.";
  const instructions = String(ec.examInstructions || "1. Bring a printed copy of this Entrance Slip and your Student e-ID Card.\n2. Arrive at least 20 minutes before the paper start time.\n3. Mobile phones and unauthorized notes are strictly prohibited inside the examination hall.").split("\n").filter(Boolean);

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>📅 Exam Date Sheet &amp; Entrance Slip</h3>
          <span class="tiny muted">${esc(examTerm)} • ${esc(examCenter)}</span>
        </div>
        <button class="btn btn-primary" id="printEntranceSlipBtn">🖨️ Print Entrance Slip</button>
      </div>

      <div class="entrance-slip-preview">
        <div class="slip-head">
          <div>
            <h2 style="margin:0;color:var(--navy);">${esc(state.session?.schoolName || "ABC Institute")}</h2>
            <div class="tiny muted"><strong>EXAM ENTRANCE SLIP</strong> — ${esc(examTerm)}</div>
          </div>
          <div class="slip-photo">
            ${state.session?.photoUrl ? `<img src="${esc(state.session.photoUrl)}" alt="Student" />` : esc((state.session?.studentName || "S").charAt(0))}
          </div>
        </div>

        <div class="slip-meta-grid">
          <div><span class="muted">Student Name:</span> <strong>${esc(state.session?.studentName || "-")}</strong></div>
          <div><span class="muted">${esc(L.studentIdLabel)}:</span> <code>${esc(state.session?.studentId || "-")}</code></div>
          <div><span class="muted">${esc(L.unitLabel)}:</span> <strong>${esc(state.session?.className || "-")} (${esc(state.session?.section || "A")})</strong></div>
          <div><span class="muted">Exam Entry Code:</span> <code style="background:#DBEAFE;color:#1E40AF;font-weight:900;">${esc(examPassword)}</code></div>
        </div>

        <div class="table-wrap" style="margin-top:12px;">
          <table>
            <thead><tr><th>Sr.</th><th>${esc(L.courseLabel)} / Paper</th><th>Exam Date</th><th>Start Time</th><th>Examination Center</th><th>Status</th></tr></thead>
            <tbody>
              ${exams.map((ex, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><strong>${esc(ex.subject || ex.title)}</strong><div class="tiny muted">${esc(ex.title || "")}</div></td>
                  <td>${esc(formatShortDate(ex.dateStr))}</td>
                  <td>${esc(ex.timeSlot || "09:00 AM")}</td>
                  <td class="tiny">${esc(ex.center || examCenter)}</td>
                  <td><span class="pill ${pillClass(ex.status)}">${esc(ex.status || "Upcoming")}</span></td>
                </tr>`).join("") || `<tr><td colspan="6" class="muted">No exam schedule published for ${esc(state.session?.className || "your class")} yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-head"><h3>📋 Examination Instructions</h3></div>
        <ul class="clean-list">
          ${instructions.map((line) => `<li>${esc(line)}</li>`).join("")}
        </ul>
      </div>
      <div class="card">
        <div class="card-head"><h3>⚠️ Deadline &amp; Late Fee Notice</h3></div>
        <p style="margin:0;line-height:1.65;color:#334155;">${esc(lateFeeNote)}</p>
      </div>
    </div>
  `;

  host.querySelector("#printEntranceSlipBtn").onclick = () => {
    triggerPrint(`
      <div class="a4-sheet">
        <div class="a4-header" style="display:flex;justify-content:space-between;align-items:center;text-align:left;">
          <div>
            <h2 style="margin:0;">${esc(state.session?.schoolName || "ABC Institute")}</h2>
            <div class="tiny muted"><strong>OFFICIAL EXAM ENTRANCE SLIP</strong> • ${esc(examTerm)}</div>
          </div>
          <div class="slip-photo" style="width:82px;height:94px;">
            ${state.session?.photoUrl ? `<img src="${esc(state.session.photoUrl)}" alt="Student" />` : esc((state.session?.studentName || "S").charAt(0))}
          </div>
        </div>
        <p style="font-size:13px;">
          <strong>Name:</strong> ${esc(state.session?.studentName)} &nbsp;|&nbsp;
          <strong>ID:</strong> ${esc(state.session?.studentId)} &nbsp;|&nbsp;
          <strong>${esc(L.unitLabel)}:</strong> ${esc(state.session?.className)} &nbsp;|&nbsp;
          <strong>Exam Code:</strong> ${esc(examPassword)}
        </p>
        <table>
          <thead><tr><th>Sr.</th><th>Paper / Subject</th><th>Date</th><th>Time</th><th>Examination Center</th></tr></thead>
          <tbody>
            ${exams.map((ex, i) => `<tr><td>${i + 1}</td><td>${esc(ex.subject || ex.title)}</td><td>${esc(formatShortDate(ex.dateStr))}</td><td>${esc(ex.timeSlot || "09:00 AM")}</td><td>${esc(ex.center || examCenter)}</td></tr>`).join("") || `<tr><td colspan="5">No papers scheduled.</td></tr>`}
          </tbody>
        </table>
        <div style="margin-top:16px;font-size:12px;">
          <strong>Instructions:</strong>
          <ul>${instructions.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:42px;font-size:12px;font-weight:700;">
          <span style="border-top:1.5px solid #475569;padding-top:4px;min-width:150px;text-align:center;">Student Signature</span>
          <span style="border-top:1.5px solid #475569;padding-top:4px;min-width:150px;text-align:center;">Controller of Examinations</span>
        </div>
      </div>
    `);
  };
}

/* ==================== 3. WEEKLY LECTURE SCHEDULE (TIMETABLE) ==================== */
export function renderWeeklyScheduleGrid(host, rows, heading, subtitle) {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const slots = [...new Set(rows.map((r) => String(r.timeSlot || "TBD").trim()))].sort();

  const colors = ["#DBEAFE", "#DCFCE7", "#F3E8FF", "#FEF3C7", "#FFE4E6", "#CFFAFE"];
  const colorFor = (txt) => {
    let h = 0;
    for (let i = 0; i < String(txt).length; i++) h += String(txt).charCodeAt(i);
    return colors[h % colors.length];
  };

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>🗓️ ${esc(heading)}</h3><span class="tiny muted">${esc(subtitle)}</span></div>
        <button class="btn btn-sm btn-outline" id="printTtLmsBtn">🖨️ Print Schedule</button>
      </div>
      ${rows.length ? `
        <div class="table-wrap">
          <table class="tt-grid-table">
            <thead>
              <tr>
                <th style="min-width:120px;">Time Slot</th>
                ${days.map((d) => `<th style="min-width:130px;">${d}</th>`).join("")}
              </tr>
            </thead>
            <tbody>
              ${slots.map((slot) => `
                <tr>
                  <td><strong>${esc(slot)}</strong></td>
                  ${days.map((day) => {
                    const matched = rows.filter((r) =>
                      String(r.dayOfWeek || "").trim().toLowerCase().startsWith(day.slice(0, 3).toLowerCase()) &&
                      String(r.timeSlot || "TBD").trim() === slot
                    );
                    if (!matched.length) return `<td class="tt-empty">—</td>`;
                    return `<td>${matched.map((m) => `
                      <div class="tt-chip" style="background:${colorFor(m.title)};">
                        <strong>${esc(m.title)}</strong>
                        <small>${esc(m.subtitle || "")}</small>
                        ${m.codeOrSection ? `<small class="tiny">${esc(m.codeOrSection)}</small>` : ""}
                      </div>`).join("")}</td>`;
                  }).join("")}
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      ` : `<div class="empty-state"><div class="es-ico">🗓️</div><p>No weekly timetable published yet. Admin can add slots under <strong>Academics → Weekly Timetable</strong>.</p></div>`}
    </div>
  `;

  host.querySelector("#printTtLmsBtn")?.addEventListener("click", () => {
    triggerPrint(`
      <div class="a4-sheet">
        <div class="a4-header"><h2>${esc(heading)}</h2><div class="tiny muted">${esc(subtitle)}</div></div>
        <table><thead><tr><th>Day</th><th>Time Slot</th><th>Subject</th><th>Teacher / Room</th><th>Class</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${esc(r.dayOfWeek)}</td><td>${esc(r.timeSlot)}</td><td><strong>${esc(r.title)}</strong></td><td>${esc(r.subtitle)}</td><td>${esc(r.codeOrSection)}</td></tr>`).join("")}
        </tbody></table>
      </div>
    `);
  });
}

export function renderStudentSchedule(host, state) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const stuClass = String(state.session?.className || "").trim().toLowerCase();
  const tt = (state.academics || [])
    .filter((a) => a.kind === "timetable")
    .filter((a) => !stuClass || !a.codeOrSection || String(a.codeOrSection).toLowerCase().includes(stuClass));
  renderWeeklyScheduleGrid(
    host,
    tt,
    `Weekly Lecture Schedule`,
    `${state.session?.schoolName || ""} • ${L.unitLabel}: ${state.session?.className || "All"}`
  );
}

/* ==================== 4. STUDY SCHEME / SYLLABUS ==================== */
export function renderStudentScheme(host, state) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const customScheme = state.studyScheme || [];
  const courses = studentCoursesFor(state);

  // Merge custom Admin Study Scheme; fall back to enrolled courses if empty
  const rows = customScheme.length
    ? customScheme.map((r) => ({
        term: r.term || state.session?.className || L.unitPlaceholder,
        code: r.code || "SUB",
        title: r.title || "",
        category: r.category || "Core",
        type: r.type || "Compulsory",
        credits: Number(r.credits || L.defaultCredit),
        group: r.group || "General",
      }))
    : courses.map((c) => ({
        term: c.className || state.session?.className || L.unitPlaceholder,
        code: c.code || "CRS",
        title: c.title,
        category: "Core",
        type: "Enrolled",
        credits: Number(c.creditHours || L.defaultCredit),
        group: c.teacherName || "Assigned",
      }));

  const terms = ["ALL", ...new Set(rows.map((r) => r.term))];
  const filterTerm = state.schemeTermFilter || "ALL";
  const visible = rows.filter((r) => filterTerm === "ALL" || r.term === filterTerm);
  const totalCredits = visible.reduce((a, r) => a + r.credits, 0);

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>📚 Study Scheme &amp; Syllabus (${visible.length})</h3>
          <span class="tiny muted">Total ${esc(L.creditsShort)}: <strong>${totalCredits}</strong> • ${esc(L.modeBadge)}</span>
        </div>
        <div class="chip-bar">
          ${terms.map((t) => `<button class="chip ${t === filterTerm ? "active" : ""}" data-sterm="${esc(t)}">${esc(t === "ALL" ? "All Terms" : t)}</button>`).join("")}
          <button class="btn btn-sm btn-outline" id="printSchemeBtn">🖨️ Print</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>${esc(L.unitLabel)}</th><th>Code</th><th>${esc(L.courseLabel)} Title</th><th>Category</th><th>Type</th><th>${esc(L.creditsShort)}</th><th>Group / Faculty</th></tr></thead>
          <tbody>
            ${visible.map((r) => `
              <tr>
                <td><span class="pill p-blue">${esc(r.term)}</span></td>
                <td><code>${esc(r.code)}</code></td>
                <td><strong>${esc(r.title)}</strong></td>
                <td>${esc(r.category)}</td>
                <td>${esc(r.type)}</td>
                <td><strong>${r.credits}</strong></td>
                <td class="tiny muted">${esc(r.group)}</td>
              </tr>`).join("") || `<tr><td colspan="7" class="muted">No study scheme published yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-sterm]").forEach((b) => {
    b.onclick = () => { state.schemeTermFilter = b.dataset.sterm; renderStudentScheme(host, state); };
  });
  host.querySelector("#printSchemeBtn").onclick = () => {
    triggerPrint(`
      <div class="a4-sheet">
        <div class="a4-header"><h2>${esc(state.session?.schoolName)} — Study Scheme</h2><div class="tiny muted">${esc(L.modeBadge)} • Total ${esc(L.creditsShort)}: ${totalCredits}</div></div>
        <table><thead><tr><th>${esc(L.unitLabel)}</th><th>Code</th><th>Title</th><th>Category</th><th>Type</th><th>${esc(L.creditsShort)}</th></tr></thead><tbody>
        ${visible.map((r) => `<tr><td>${esc(r.term)}</td><td>${esc(r.code)}</td><td>${esc(r.title)}</td><td>${esc(r.category)}</td><td>${esc(r.type)}</td><td>${r.credits}</td></tr>`).join("")}
        </tbody></table>
      </div>
    `);
  };
}

/* ==================== 5. DIGITAL e-ID CARD (FRONT & BACK) ==================== */
export function renderStudentEidCard(host, state) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const s = state.session || {};
  const validThru = state.lmsConfig?.eidValidSession || state.session?.currentSession || "2025-2026";
  const campusPhone = state.lmsConfig?.campusPhone || "+92 03105784772";
  const campusAddress = state.lmsConfig?.campusAddress || "Main Campus";

  const cardMarkup = `
    <div class="eid-stage">
      <!-- FRONT -->
      <article class="eid-card eid-front">
        <div class="eid-banner">
          <div class="eid-logo">${s.schoolLogoUrl ? `<img src="${esc(s.schoolLogoUrl)}" alt="Logo" />` : "🎓"}</div>
          <div>
            <strong>${esc(s.schoolName || "ABC Institute")}</strong>
            <small>${esc(L.modeBadge)}</small>
          </div>
        </div>
        <div class="eid-ribbon">DIGITAL STUDENT e-ID CARD</div>
        <div class="eid-photo-ring">
          ${s.photoUrl ? `<img src="${esc(s.photoUrl)}" alt="${esc(s.studentName)}" />` : esc((s.studentName || "S").charAt(0).toUpperCase())}
        </div>
        <h3 class="eid-name">${esc(s.studentName || "Student Name")}</h3>
        <div class="eid-id-pill">${esc(s.studentId || "STU-0000")}</div>
        <div class="eid-details">
          <div><span>${esc(L.unitLabel)}:</span><strong>${esc(s.className || "-")} (${esc(s.section || "A")})</strong></div>
          <div><span>Roll No:</span><strong>#${esc(s.rollNo || "-")}</strong></div>
          <div><span>Valid Session:</span><strong>${esc(validThru)}</strong></div>
        </div>
        <div class="eid-barcode">${renderPseudoBarcode(s.studentId || s.rollNo)}</div>
      </article>

      <!-- BACK -->
      <article class="eid-card eid-back">
        <div class="eid-banner" style="background:linear-gradient(135deg,#0B2545,#1E3A8A);">
          <div style="text-align:center;width:100%;">
            <strong>IMPORTANT CARD INSTRUCTIONS</strong>
            <small>Authorized LMS Identity Card</small>
          </div>
        </div>
        <div class="eid-back-body">
          <ul class="clean-list tiny">
            <li>This digital e-ID card is non-transferable and valid only for active enrolled students.</li>
            <li>Present this card during examinations, library checkouts, and campus entry.</li>
            <li>If found, please return to the institute administration office below.</li>
          </ul>
          <div class="eid-contact-box">
            <div><strong>Institute:</strong> ${esc(s.schoolName || "ABC Institute")}</div>
            <div><strong>Campus:</strong> ${esc(campusAddress)}</div>
            <div><strong>Contact:</strong> ${esc(campusPhone)}</div>
          </div>
          <div class="eid-sign-area">
            <div>Authorized Signatory</div>
          </div>
        </div>
      </article>
    </div>
  `;

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>🪪 Digital Student e-ID Card</h3><span class="tiny muted">Front &amp; Back printable identity card synced live from your profile</span></div>
        <button class="btn btn-primary" id="printEidBtn">🖨️ Print / Save PDF</button>
      </div>
      ${cardMarkup}
    </div>
  `;

  host.querySelector("#printEidBtn").onclick = () => triggerPrint(cardMarkup);
}

/* ==================== 6. EXPANDABLE TREE-VIEW STUDENT HANDBOOK ==================== */
export const DEFAULT_HANDBOOK_ITEMS = [
  {
    category: "Getting Started",
    title: "How to Sign In & Keep Account Safe",
    body: "Use your institution-issued Student ID (e.g., STU-XXXX) and Password to sign in. No Google account is needed. Never share your password with classmates. If you forget your password, click 'Forgot Password?' on the login screen to notify Admin.",
  },
  {
    category: "Academic Learning",
    title: "4-Step Sequential Lesson Completion Rules",
    body: "Every lesson consists of 4 steps: (1) Pre-Assessment MCQ, (2) Video Lecture with minimum watch-time tracking (default 25%), (3) Reading Notes & Downloadable Slides, and (4) Post-Assessment MCQ. All 4 checkmarks are required to mark a lesson complete.",
  },
  {
    category: "Assessments",
    title: "Assignments & Timed Online Quizzes",
    body: "Assignments must be submitted before the due date via Google Drive link (shared as 'Anyone with the link can view') or written answer box. Timed Quizzes auto-submit when the countdown hits zero, and browser tab switches are logged for instructor review.",
  },
  {
    category: "Exams & Grading",
    title: "Dual Mode Grading & Attendance Standing",
    body: "The portal automatically adapts between School Mode (Class 1–12, Marks & %) and College/University Mode (Semester, Credit Hours & 4.0 GPA). A minimum of 75% attendance is recommended for exam eligibility unless exempted by Administration.",
  },
  {
    category: "Fees & Accounts",
    title: "Account Book & Printable Fee Challans",
    body: "All billed fees, paid receipts, balances, and payment modes are displayed under Account Book. Click 'Print' on any row to generate an official fee voucher/receipt.",
  },
];

export function renderStudentHandbook(host, state) {
  clearActiveTimers();
  const custom = state.handbookItems || [];
  const allItems = custom.length ? [...custom, ...DEFAULT_HANDBOOK_ITEMS] : DEFAULT_HANDBOOK_ITEMS;
  const search = String(state.handbookSearch || "").trim().toLowerCase();
  const filtered = search
    ? allItems.filter((h) => `${h.category} ${h.title} ${h.body}`.toLowerCase().includes(search))
    : allItems;

  const grouped = new Map();
  filtered.forEach((item) => {
    const cat = item.category || "General Policy";
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(item);
  });

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>📘 Student Handbook &amp; Policies</h3><span class="tiny muted">Searchable tree-view guide for rules, lessons, exams &amp; fees</span></div>
        <input id="handbookSearchInput" type="search" value="${esc(state.handbookSearch || "")}" placeholder="Search handbook..." style="min-width:220px;padding:8px 12px;border:1px solid #CBD5E1;border-radius:10px;font-size:13px;" />
      </div>

      ${grouped.size ? [...grouped.entries()].map(([cat, items], ci) => `
        <div class="hb-group">
          <div class="hb-cat-title">📂 ${esc(cat)} <span class="tiny muted">(${items.length})</span></div>
          ${items.map((it, ii) => `
            <details class="hb-item" ${ci === 0 && ii === 0 ? "open" : ""}>
              <summary>${esc(it.title)}</summary>
              <div class="hb-body">${esc(it.body)}</div>
            </details>`).join("")}
        </div>
      `).join("") : `<div class="empty-state"><p>No matching handbook topics found.</p></div>`}
    </div>
  `;

  const inp = host.querySelector("#handbookSearchInput");
  inp.oninput = () => {
    state.handbookSearch = inp.value;
    const pos = inp.selectionStart || 0;
    renderStudentHandbook(host, state);
    const nextInp = host.querySelector("#handbookSearchInput");
    if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(pos, pos); }
  };
}
