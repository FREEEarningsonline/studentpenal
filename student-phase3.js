/**
 * Student LMS Portal — Phase 3 Views
 * Covers:
 *  - Graded Discussion Board (GDB)
 *  - Moderated Discussion Board / Live Community (MDB)
 *  - Categorized Student Service Requests
 *  - Department-wise Helpdesk Support Tickets
 *  - Course Selection Window (Admin Controlled Open/Closed)
 */
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from "https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js";
import {
  buildDiplomaCertificateHtml,
  db,
  esc,
  formatShortDate,
  getModeLabels,
  isWindowOpen,
  pillClass,
  showToast,
  todayStr,
  triggerPrint,
} from "./lms-shared.js";
import { clearActiveTimers, getCourseEnrollmentMeta } from "./student-views.js";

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

function stuKeyOf(state) {
  return state.session?.studentDocId || state.session?.studentId || "";
}

function stuPortalOf(state) {
  return String(state.session?.studentId || "").toUpperCase();
}

/* ==================== 1. GRADED DISCUSSION BOARD (GDB) ==================== */
export function renderStudentGdb(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  const stuKey = stuKeyOf(state);
  const stuPortal = stuPortalOf(state);
  const filterCourse = state.selectedCourseId || "ALL";

  const rows = (state.gdbList || [])
    .filter((g) => courses.some((c) => c.id === g.courseId))
    .filter((g) => filterCourse === "ALL" || g.courseId === filterCourse)
    .sort((a, b) => String(b.endDate || "").localeCompare(String(a.endDate || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>💬 Graded Discussion Board (GDB)</h3>
          <span class="tiny muted">Post thoughtful answers within the open window — graded scores sync to Grade Book</span>
        </div>
        <div class="chip-bar">
          <button class="chip ${filterCourse === "ALL" ? "active" : ""}" data-gf="ALL">All ${esc(L.coursesLabel)}</button>
          ${courses.map((c) => `<button class="chip ${filterCourse === c.id ? "active" : ""}" data-gf="${esc(c.id)}">${esc(c.code || c.title)}</button>`).join("")}
        </div>
      </div>

      ${rows.length ? rows.map((g, idx) => {
        const c = courses.find((x) => x.id === g.courseId);
        const sub = state.submissions.find((s) =>
          s.itemType === "gdb" && s.itemId === g.id &&
          (s.studentDocId === stuKey || String(s.studentPortalId || "").toUpperCase() === stuPortal)
        );
        const win = isWindowOpen(g.startDate, g.endDate, Boolean(g.openImmediately));
        const closedLabel = win.state === "Upcoming" ? `Opens ${formatShortDate(g.startDate)}` : "Window Closed";
        const closedCls = win.state === "Upcoming" ? "p-amber" : "p-rose";
        return `
          <article class="gdb-card">
            <div class="card-head" style="margin-bottom:8px;">
              <div>
                <span class="pill p-blue">#${idx + 1} • ${esc(c?.code || c?.title || "Course")}</span>
                <span class="pill ${pillClass(win.state)}">${esc(win.state)}</span>
                <h4 style="margin:6px 0 0;color:var(--navy);">${esc(g.title)}</h4>
              </div>
              <div style="text-align:right;">
                <strong>${Number(g.totalMarks || 0)} Marks</strong>
                <div class="tiny muted">${esc(formatShortDate(g.startDate))} → ${esc(formatShortDate(g.endDate))}</div>
              </div>
            </div>
            <p class="gdb-prompt">${esc(g.prompt || "")}</p>
            <div class="gdb-footer">
              <div>
                ${sub ? `
                  <span class="pill p-emerald">Submitted</span>
                  <span class="tiny muted">on ${esc(formatShortDate(sub.submittedAtLabel))}</span>
                  <div class="tiny" style="margin-top:4px;color:#334155;"><strong>Your Response:</strong> ${esc(sub.textAnswer || "")}</div>
                  ${sub.graded ? `<div class="gdb-grade-box"><strong>Score: ${sub.obtainedMarks} / ${Number(g.totalMarks || 0)}</strong> <span class="pill p-emerald">Graded</span> ${sub.teacherComments ? `<div class="tiny">${esc(sub.teacherComments)}</div>` : ""}</div>` : `<div class="tiny muted" style="margin-top:4px;">Awaiting instructor grading...</div>`}
                ` : `<span class="pill ${win.open ? "p-amber" : closedCls}">${win.open ? "Not Submitted Yet" : esc(closedLabel)}</span>`}
              </div>
              <div class="chip-bar">
                ${win.open && !sub?.graded && state.lmsConfig.allowStudentSubmissions !== false ? `
                  <button class="btn btn-sm btn-emerald" data-gdb-post="${esc(g.id)}">${sub ? "Edit Post" : "✍️ Post Message"}</button>
                ` : ""}
              </div>
            </div>
          </article>`;
      }).join("") : `<div class="empty-state"><div class="es-ico">💬</div><h3>No GDB Topics Posted Yet</h3><p class="muted">Your ${esc(L.teacherLabel.toLowerCase())} will post Graded Discussion Boards here.</p></div>`}
    </div>
  `;

  host.querySelectorAll("[data-gf]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.gf === "ALL" ? "" : b.dataset.gf;
      renderStudentGdb(host, state, ctx);
    };
  });

  host.querySelectorAll("[data-gdb-post]").forEach((b) => {
    b.onclick = () => {
      const g = rows.find((x) => x.id === b.dataset.gdbPost);
      if (!g) return;
      const existing = state.submissions.find((s) =>
        s.itemType === "gdb" && s.itemId === g.id &&
        (s.studentDocId === stuKey || String(s.studentPortalId || "").toUpperCase() === stuPortal)
      );
      ctx.openModal(`GDB Response — ${g.title}`, `
        <form id="gdbSubmitForm" class="form-stack">
          <div class="notice-item" style="margin:0;"><p>${esc(g.prompt)}</p></div>
          <label>Your Discussion Answer *
            <textarea name="textAnswer" rows="6" required placeholder="Write a concise, well-reasoned response...">${esc(existing?.textAnswer || "")}</textarea>
          </label>
          <div class="modal-actions">
            <button type="button" class="btn btn-outline" id="cancelGdbBtn">Cancel</button>
            <button type="submit" class="btn btn-emerald">💬 Submit GDB Post</button>
          </div>
        </form>
      `, (root) => {
        root.querySelector("#cancelGdbBtn").onclick = ctx.closeModal;
        root.querySelector("#gdbSubmitForm").onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const docId = `gdb_${stuKey}_${g.id}`.replace(/[^a-zA-Z0-9_-]/g, "_");
          await setDoc(doc(db, "users", state.session.schoolUid, "lmsSubmissions", docId), {
            itemType: "gdb",
            itemId: g.id,
            itemTitle: g.title,
            courseId: g.courseId,
            studentDocId: stuKey,
            studentPortalId: stuPortal,
            studentName: state.session.studentName || "Student",
            className: state.session.className || "",
            totalMarks: Number(g.totalMarks || 0),
            textAnswer: String(fd.get("textAnswer") || "").trim(),
            submittedAtLabel: todayStr(),
            status: "Submitted",
            graded: false,
            updatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          }, { merge: true });
          showToast("GDB post submitted!");
          ctx.closeModal();
        };
      });
    };
  });
}

/* ==================== 2. MDB — MODERATED DISCUSSION BOARD ==================== */
export function renderStudentMdb(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const courses = studentCoursesFor(state);
  const stuPortal = stuPortalOf(state);
  const filterCourse = state.selectedCourseId || "ALL";
  const mineOnly = Boolean(state.mdbMineOnly);

  const posts = (state.mdbPosts || [])
    .filter((p) => courses.some((c) => c.id === p.courseId))
    .filter((p) => filterCourse === "ALL" || p.courseId === filterCourse)
    .filter((p) => !mineOnly || String(p.authorPortalId || "").toUpperCase() === stuPortal)
    .sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>🗣️ MDB — Moderated Discussion Board</h3>
          <span class="tiny muted">Ask questions about lessons, topics, or concepts — your ${esc(L.teacherLabel)} replies here</span>
        </div>
        <div class="chip-bar">
          <label class="toggle-chip"><input type="checkbox" id="mdbMineChk" ${mineOnly ? "checked" : ""} /> Show My Posts</label>
          <button class="btn btn-sm btn-emerald" id="newMdbBtn" ${courses.length ? "" : "disabled"}>+ Ask Question</button>
        </div>
      </div>

      <div class="chip-bar" style="margin-bottom:14px;">
        <button class="chip ${filterCourse === "ALL" ? "active" : ""}" data-mf="ALL">All ${esc(L.coursesLabel)}</button>
        ${courses.map((c) => `<button class="chip ${filterCourse === c.id ? "active" : ""}" data-mf="${esc(c.id)}">${esc(c.code || c.title)}</button>`).join("")}
      </div>

      ${posts.length ? posts.map((p) => {
        const c = courses.find((x) => x.id === p.courseId);
        const replies = Array.isArray(p.replies) ? p.replies : [];
        return `
          <article class="mdb-thread">
            <div class="card-head" style="margin-bottom:6px;">
              <div>
                <span class="pill p-blue">${esc(c?.code || c?.title || "General")}</span>
                <strong style="margin-left:6px;color:var(--navy);">${esc(p.title)}</strong>
              </div>
              <span class="tiny muted">${esc(p.authorName)} • ${esc(formatShortDate(p.dateStr))}</span>
            </div>
            <p class="mdb-body">${esc(p.message)}</p>
            ${replies.length ? `
              <div class="mdb-replies">
                ${replies.map((r) => `
                  <div class="mdb-reply ${r.role === "teacher" ? "is-teacher" : ""}">
                    <div class="tiny"><strong>${r.role === "teacher" ? "👩‍🏫 " : ""}${esc(r.authorName)}</strong> <span class="muted">(${esc(r.role === "teacher" ? "Instructor" : "Student")}) • ${esc(r.dateStr || "")}</span></div>
                    <div>${esc(r.text)}</div>
                  </div>`).join("")}
              </div>
            ` : `<div class="tiny muted">No replies yet — waiting for instructor moderation.</div>`}
          </article>`;
      }).join("") : `<div class="empty-state"><div class="es-ico">🗣️</div><p>No discussions started yet. Click <strong>"+ Ask Question"</strong> to start a thread.</p></div>`}
    </div>
  `;

  host.querySelector("#mdbMineChk").onchange = (e) => {
    state.mdbMineOnly = e.target.checked;
    renderStudentMdb(host, state, ctx);
  };
  host.querySelectorAll("[data-mf]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.mf === "ALL" ? "" : b.dataset.mf;
      renderStudentMdb(host, state, ctx);
    };
  });
  host.querySelector("#newMdbBtn")?.addEventListener("click", () => {
    ctx.openModal("Ask a Question (MDB)", `
      <form id="mdbForm" class="form-stack">
        <label>${esc(L.courseLabel)} *
          <select name="courseId" required>
            ${courses.map((c) => `<option value="${esc(c.id)}" ${state.selectedCourseId === c.id ? "selected" : ""}>${esc(c.code || "")} — ${esc(c.title)}</option>`).join("")}
          </select>
        </label>
        <label>Question Title * <input name="title" required placeholder="e.g. Doubt in Lecture 2 example" /></label>
        <label>Question Details * <textarea name="message" rows="4" required placeholder="Explain your question clearly..."></textarea></label>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancelMdbBtn">Cancel</button>
          <button type="submit" class="btn btn-emerald">Post to MDB</button>
        </div>
      </form>
    `, (root) => {
      root.querySelector("#cancelMdbBtn").onclick = ctx.closeModal;
      root.querySelector("#mdbForm").onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsMdb"), {
          courseId: String(fd.get("courseId") || ""),
          title: String(fd.get("title") || "").trim(),
          message: String(fd.get("message") || "").trim(),
          authorName: state.session.studentName || "Student",
          authorPortalId: stuPortal,
          dateStr: todayStr(),
          replies: [],
          createdAt: serverTimestamp(),
        });
        showToast("Question posted to MDB!");
        ctx.closeModal();
      };
    });
  });
}

/* ==================== 3. STUDENT SERVICE REQUESTS ==================== */
const SERVICE_CATEGORIES = [
  { group: "Academics", icon: "📚", items: ["Course Exemption", "Study Guide Request", "Add/Drop Support"] },
  { group: "Accounts & Scholarships", icon: "💰", items: ["Fee Installment", "Need-Based Scholarship", "Challan Correction"] },
  { group: "Examinations", icon: "🎫", items: ["Paper Rechecking", "Official Transcript", "Date Sheet Change"] },
  { group: "Registrar", icon: "🏛️", items: ["Freeze Semester / Leave", "Profile / Name Correction", "Bonafide Certificate", "Photo Change Request"] },
];

export function renderStudentServices(host, state, ctx) {
  clearActiveTimers();
  const stuPortal = stuPortalOf(state);
  const myReqs = (state.serviceRequests || [])
    .filter((r) => String(r.studentPortalId || "").toUpperCase() === stuPortal)
    .sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>🏛️ Student Services Portal</h3><span class="tiny muted">Submit official online applications directly to institute Administration</span></div>
      </div>
      <div class="grid-2">
        ${SERVICE_CATEGORIES.map((cat) => `
          <div class="svc-group-box">
            <h4 style="margin:0 0 10px;color:var(--navy);">${cat.icon} ${esc(cat.group)}</h4>
            <div class="chip-bar">
              ${cat.items.map((it) => `<button class="btn btn-sm btn-outline" data-svc-cat="${esc(cat.group)}" data-svc-type="${esc(it)}">+ ${esc(it)}</button>`).join("")}
            </div>
          </div>`).join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-head"><h3>📋 My Service Applications (${myReqs.length})</h3></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Category &amp; Type</th><th>Details</th><th>Date</th><th>Status</th><th>Admin Remarks</th></tr></thead>
          <tbody>
            ${myReqs.map((r) => `
              <tr>
                <td><span class="pill p-blue">${esc(r.category)}</span><div style="margin-top:3px;"><strong>${esc(r.serviceType)}</strong></div></td>
                <td class="tiny">${esc(r.details)}</td>
                <td>${esc(formatShortDate(r.dateStr))}</td>
                <td><span class="pill ${pillClass(r.status)}">${esc(r.status || "Pending")}</span></td>
                <td class="tiny muted">${esc(r.adminReply || "Under review")}</td>
              </tr>`).join("") || `<tr><td colspan="5" class="muted">You haven't submitted any service applications yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-svc-type]").forEach((b) => {
    b.onclick = () => {
      const category = b.dataset.svcCat;
      const serviceType = b.dataset.svcType;
      ctx.openModal(`Apply — ${serviceType}`, `
        <form id="svcForm" class="form-stack">
          <div class="tiny muted">Department: <strong>${esc(category)}</strong></div>
          <label>Application Reason / Details *
            <textarea name="details" rows="4" required placeholder="Provide complete details, dates, or reference numbers..."></textarea>
          </label>
          <div class="modal-actions">
            <button type="button" class="btn btn-outline" id="cancelSvcBtn">Cancel</button>
            <button type="submit" class="btn btn-primary">Submit Application</button>
          </div>
        </form>
      `, (root) => {
        root.querySelector("#cancelSvcBtn").onclick = ctx.closeModal;
        root.querySelector("#svcForm").onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          await addDoc(collection(db, "users", state.session.schoolUid, "lmsServiceRequests"), {
            category,
            serviceType,
            details: String(fd.get("details") || "").trim(),
            studentDocId: stuKeyOf(state),
            studentPortalId: stuPortal,
            studentName: state.session.studentName || "Student",
            className: state.session.className || "",
            dateStr: todayStr(),
            status: "Pending",
            adminReply: "",
            createdAt: serverTimestamp(),
          });
          showToast("Application submitted to Administration!");
          ctx.closeModal();
        };
      });
    };
  });
}

/* ==================== 4. HELPDESK / SUPPORT TICKETS ==================== */
export function renderStudentTickets(host, state, ctx) {
  clearActiveTimers();
  const stuPortal = stuPortalOf(state);
  const search = String(state.ticketSearch || "").trim().toLowerCase();
  const myTickets = (state.tickets || [])
    .filter((t) => String(t.studentPortalId || "").toUpperCase() === stuPortal)
    .filter((t) => !search || `${t.subject} ${t.department} ${t.message}`.toLowerCase().includes(search))
    .sort((a, b) => String(b.dateStr || "").localeCompare(String(a.dateStr || "")));

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div><h3>🎧 Helpdesk &amp; Support Tickets (${myTickets.length})</h3><span class="tiny muted">Need help with fees, exams, portal login, or subjects? Open a ticket.</span></div>
        <div class="chip-bar">
          <input id="tktSearchInput" type="search" value="${esc(state.ticketSearch || "")}" placeholder="Search tickets..." style="padding:7px 10px;border:1px solid #CBD5E1;border-radius:9px;font-size:13px;" />
          <button class="btn btn-sm btn-emerald" id="newTicketBtn">+ New Ticket</button>
        </div>
      </div>

      ${myTickets.length ? myTickets.map((t) => `
        <article class="mdb-thread">
          <div class="card-head" style="margin-bottom:6px;">
            <div>
              <span class="pill p-blue">${esc(t.department)}</span>
              <strong style="margin-left:6px;color:var(--navy);">${esc(t.subject)}</strong>
            </div>
            <div class="chip-bar">
              <span class="tiny muted">${esc(formatShortDate(t.dateStr))}</span>
              <span class="pill ${pillClass(t.status)}">${esc(t.status || "Open")}</span>
            </div>
          </div>
          <p class="mdb-body">${esc(t.message)}</p>
          ${t.adminReply ? `<div class="gdb-grade-box"><strong>Support Reply:</strong> ${esc(t.adminReply)}</div>` : `<div class="tiny muted">Ticket queued — Administration will reply shortly.</div>`}
        </article>
      `).join("") : `<div class="empty-state"><div class="es-ico">🎧</div><p>No support tickets submitted yet.</p></div>`}
    </div>
  `;

  const inp = host.querySelector("#tktSearchInput");
  inp.oninput = () => {
    state.ticketSearch = inp.value;
    const pos = inp.selectionStart || 0;
    renderStudentTickets(host, state, ctx);
    const ni = host.querySelector("#tktSearchInput");
    if (ni) { ni.focus(); ni.setSelectionRange(pos, pos); }
  };

  host.querySelector("#newTicketBtn").onclick = () => {
    ctx.openModal("Open Support Ticket", `
      <form id="tktForm" class="form-stack">
        <label>Department *
          <select name="department">
            <option>Academics / Subjects</option>
            <option>Finance / Fee Accounts</option>
            <option>Examinations / Date Sheet</option>
            <option>IT / Portal Login</option>
            <option>Registrar / Records</option>
          </select>
        </label>
        <label>Subject * <input name="subject" required placeholder="Short summary of your issue" /></label>
        <label>Message * <textarea name="message" rows="4" required placeholder="Describe the issue clearly..."></textarea></label>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="cancelTktBtn">Cancel</button>
          <button type="submit" class="btn btn-emerald">Submit Ticket</button>
        </div>
      </form>
    `, (root) => {
      root.querySelector("#cancelTktBtn").onclick = ctx.closeModal;
      root.querySelector("#tktForm").onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        await addDoc(collection(db, "users", state.session.schoolUid, "lmsTickets"), {
          department: String(fd.get("department")),
          subject: String(fd.get("subject") || "").trim(),
          message: String(fd.get("message") || "").trim(),
          studentDocId: stuKeyOf(state),
          studentPortalId: stuPortal,
          studentName: state.session.studentName || "Student",
          className: state.session.className || "",
          dateStr: todayStr(),
          status: "Open",
          adminReply: "",
          createdAt: serverTimestamp(),
        });
        showToast("Support ticket opened!");
        ctx.closeModal();
      };
    });
  };
}

/* ==================== 5. COURSE SELECTION WINDOW ==================== */
export function renderStudentCourseSelection(host, state, ctx) {
  clearActiveTimers();
  const L = getModeLabels(state.lmsConfig.educationMode);
  const isOpen = Boolean(state.lmsConfig?.courseSelectionOpen);
  const deadline = state.lmsConfig?.courseSelectionDeadline || "";
  const maxCredits = Math.max(3, Number(state.lmsConfig?.maxCourseCredits || (L.isCollege ? 18 : 40)));
  const stuKey = stuKeyOf(state);
  const stuPortal = stuPortalOf(state);
  const currentEnrolled = studentCoursesFor(state).map((c) => c.id);

  const existingReq = (state.courseSelections || []).find((s) =>
    s.studentDocId === stuKey || String(s.studentPortalId || "").toUpperCase() === stuPortal
  );
  const allCourses = state.courses.filter((c) => c.active !== false);

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>✅ ${esc(L.courseLabel)} Selection Window</h3>
          <span class="tiny muted">${isOpen ? `OPEN ${deadline ? `until ${formatShortDate(deadline)}` : ""} • Max ${maxCredits} ${L.creditsShort}` : "Currently closed by Administration"}</span>
        </div>
        <span class="pill ${isOpen ? "p-emerald" : "p-rose"}">${isOpen ? "Open" : "Closed"}</span>
      </div>

      ${existingReq ? `
        <div class="notice-item" style="margin-bottom:14px;">
          <strong>Last Selection Request:</strong> <span class="pill ${pillClass(existingReq.status)}">${esc(existingReq.status)}</span>
          <span class="tiny muted">(${(existingReq.courseIds || []).length} ${esc(L.courseLabel)}s • ${existingReq.totalCredits || 0} ${esc(L.creditsShort)})</span>
          ${existingReq.adminReply ? `<div class="tiny" style="margin-top:4px;">${esc(existingReq.adminReply)}</div>` : ""}
        </div>
      ` : ""}

      ${isOpen ? `
        <form id="courseSelForm">
          <div class="table-wrap">
            <table>
              <thead><tr><th>Select</th><th>Code</th><th>${esc(L.courseLabel)}</th><th>${esc(L.unitLabel)}</th><th>${esc(L.creditsShort)}</th><th>${esc(L.teacherLabel)}</th></tr></thead>
              <tbody>
                ${allCourses.map((c) => {
                  const cr = Number(c.creditHours || L.defaultCredit);
                  const checked = (existingReq?.courseIds || currentEnrolled).includes(c.id);
                  return `
                    <tr>
                      <td><input type="checkbox" name="selCourse" value="${esc(c.id)}" data-cr="${cr}" ${checked ? "checked" : ""} /></td>
                      <td><code>${esc(c.code || "CRS")}</code></td>
                      <td><strong>${esc(c.title)}</strong></td>
                      <td>${esc(c.className || "-")}</td>
                      <td><strong>${cr}</strong></td>
                      <td class="tiny muted">${esc(c.teacherName || "-")}</td>
                    </tr>`;
                }).join("") || `<tr><td colspan="6" class="muted">No ${esc(L.courseLabel.toLowerCase())}s offered yet.</td></tr>`}
              </tbody>
            </table>
          </div>
          <div class="watch-bar-box" style="margin-top:14px;">
            <strong id="selCreditTotal">Selected: 0 / ${maxCredits} ${esc(L.creditsShort)}</strong>
            <button type="submit" class="btn btn-emerald" id="submitSelBtn">Submit ${esc(L.courseLabel)} Selection</button>
          </div>
        </form>
      ` : `
        <div class="empty-state">
          <div class="es-ico">🔒</div>
          <h3>${esc(L.courseLabel)} Selection Is Currently Closed</h3>
          <p class="muted">When your institution opens enrollment, you will be able to select your ${esc(L.coursesLabel.toLowerCase())} here for Admin approval.</p>
        </div>
      `}
    </div>
  `;

  if (!isOpen) return;
  const updateTotal = () => {
    let total = 0;
    host.querySelectorAll("input[name='selCourse']:checked").forEach((chk) => { total += Number(chk.dataset.cr || 0); });
    const out = host.querySelector("#selCreditTotal");
    if (out) out.textContent = `Selected: ${total} / ${maxCredits} ${L.creditsShort}`;
    const btn = host.querySelector("#submitSelBtn");
    if (btn) btn.disabled = total === 0 || total > maxCredits;
  };
  updateTotal();
  host.querySelectorAll("input[name='selCourse']").forEach((chk) => { chk.onchange = updateTotal; });

  host.querySelector("#courseSelForm").onsubmit = async (e) => {
    e.preventDefault();
    const checkedIds = [...host.querySelectorAll("input[name='selCourse']:checked")].map((x) => x.value);
    const totalCredits = [...host.querySelectorAll("input[name='selCourse']:checked")].reduce((a, x) => a + Number(x.dataset.cr || 0), 0);
    const docId = `sel_${stuKey}`.replace(/[^a-zA-Z0-9_-]/g, "_");
    await setDoc(doc(db, "users", state.session.schoolUid, "lmsCourseSelections", docId), {
      studentDocId: stuKey,
      studentPortalId: stuPortal,
      studentName: state.session.studentName || "Student",
      className: state.session.className || "",
      courseIds: checkedIds,
      courseTitles: checkedIds.map((id) => allCourses.find((c) => c.id === id)?.title || id),
      totalCredits,
      dateStr: todayStr(),
      status: "Pending",
      adminReply: "",
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    }, { merge: true });
    showToast(`${L.courseLabel} selection submitted for Admin approval!`);
  };
}

/* ==================== 6. SHORT COURSES & COURSE DIPLOMAS ==================== */
export function renderStudentDiplomas(host, state, ctx) {
  clearActiveTimers();
  const stuKey = stuKeyOf(state);
  const stuPortal = stuPortalOf(state);
  const courses = studentCoursesFor(state);
  const shortOrDiplomaCourses = courses.filter((c) => c.diplomaEligible || c.courseType === "short_course" || Number(c.durationMonths || 0) > 0);

  const myDiplomas = (state.diplomas || []).filter((d) =>
    d.studentDocId === stuKey ||
    (stuPortal && String(d.studentPortalId || "").toUpperCase() === stuPortal)
  );

  const progs = state.lessonProgress.filter((p) =>
    p.studentDocId === stuKey || (stuPortal && String(p.studentPortalId || "").toUpperCase() === stuPortal)
  );

  host.innerHTML = `
    <div class="card">
      <div class="card-head">
        <div>
          <h3>🏆 Earned Diplomas &amp; Course Certificates (${myDiplomas.filter((d) => d.status === "Issued").length})</h3>
          <span class="tiny muted">Complete all verified lectures of a diploma-eligible course to earn or request your official certificate</span>
        </div>
      </div>

      ${myDiplomas.length ? `
        <div class="courses-grid" style="margin-bottom:18px;">
          ${myDiplomas.map((d) => {
            const issued = d.status === "Issued";
            return `
              <article class="course-card">
                <div class="course-head" style="background:${issued ? "linear-gradient(135deg,#4C1D95,#7C3AED)" : "linear-gradient(135deg,#B45309,#D97706)"};">
                  <div>
                    <span class="course-code">${esc(d.serialNo || "CERT")} • ${esc(d.durationLabel || `${d.durationMonths || 3}M`)}</span>
                    <h3>${esc(d.courseTitle)}</h3>
                  </div>
                  <span class="course-meta-pill">${esc(d.status || "Pending Approval")}</span>
                </div>
                <div class="course-body">
                  <div class="tiny"><strong>Student:</strong> ${esc(d.studentName)} ${d.fatherName ? `(${esc(d.fatherName)})` : ""}</div>
                  <div class="tiny muted">Modules Covered: ${esc(d.syllabusTopics || `${d.lessonsCompleted || 0} Lessons Completed`)}</div>
                  <div class="tiny muted">${issued ? `Issued on ${esc(formatShortDate(d.issuedAtLabel))}` : `Requested on ${esc(formatShortDate(d.requestedAtLabel))} — awaiting Admin approval`}</div>
                  <div style="margin-top:auto;">
                    ${issued ? `<button class="btn btn-primary" style="width:100%;" data-print-dip="${esc(d.id)}">🖨️ Print / Download Diploma PDF</button>` : `<span class="pill p-amber">Pending Admin Approval</span>`}
                  </div>
                </div>
              </article>`;
          }).join("")}
        </div>
      ` : `<div class="notice-item"><p>No diplomas earned yet. Complete all lectures in a diploma-eligible course below to unlock your certificate.</p></div>`}
    </div>

    <div class="card">
      <div class="card-head">
        <div>
          <h3>🎓 Short Courses &amp; Certificate Programs (${shortOrDiplomaCourses.length})</h3>
          <span class="tiny muted">Track course duration, active window &amp; lecture completion toward diploma eligibility</span>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Course</th><th>Duration</th><th>Window</th><th>Progress</th><th>Diploma Eligibility</th><th>Action</th></tr></thead>
          <tbody>
            ${shortOrDiplomaCourses.map((c) => {
              const lessons = state.lessons.filter((l) => l.courseId === c.id);
              const doneCnt = lessons.filter((l) => {
                const p = progs.find((x) => x.lessonId === l.id);
                return Boolean(p && (p.completed || (p.preDone && p.videoDone && p.readingDone && p.postDone)));
              }).length;
              const pct = lessons.length ? Math.round((doneCnt * 100) / lessons.length) : 0;
              const meta = getCourseEnrollmentMeta(c, state);
              const dip = myDiplomas.find((d) => d.courseId === c.id);
              return `
                <tr>
                  <td><code>${esc(c.code || "CRS")}</code> <strong>${esc(c.title)}</strong>${c.syllabusTopics ? `<div class="tiny muted">${esc(c.syllabusTopics)}</div>` : ""}</td>
                  <td>${esc(c.durationLabel || `${Number(c.durationMonths || 3)} Month(s)`)}</td>
                  <td class="tiny">${meta.startDate ? esc(formatShortDate(meta.startDate)) : "-"} → ${meta.endDate ? esc(formatShortDate(meta.endDate)) : "Open"}</td>
                  <td><strong>${doneCnt}/${lessons.length}</strong> (${pct}%)</td>
                  <td>
                    ${dip ? `<span class="pill ${pillClass(dip.status)}">${esc(dip.status)}</span>` : (c.diplomaEligible ? `<span class="pill p-blue">Diploma Eligible</span>` : `<span class="pill p-amber">Certificate N/A</span>`)}
                  </td>
                  <td><button class="btn btn-sm btn-outline" data-dip-go="${esc(c.id)}">${meta.locked ? "🔒 Locked" : "🎬 Lessons"}</button></td>
                </tr>`;
            }).join("") || `<tr><td colspan="6" class="muted">No short courses or diploma programs assigned yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  host.querySelectorAll("[data-print-dip]").forEach((b) => {
    b.onclick = () => {
      const dip = myDiplomas.find((x) => x.id === b.dataset.printDip);
      if (!dip) return;
      triggerPrint(buildDiplomaCertificateHtml({
        schoolName: state.session?.schoolName || "Institute",
        address: state.lmsConfig?.campusAddress || "",
        phone: state.lmsConfig?.campusPhone || "",
        email: state.lmsConfig?.campusEmail || "",
        logoUrl: state.session?.schoolLogoUrl || "",
        principalName: state.lmsConfig?.principalName || "Principal / Director",
        diploma: {
          ...dip,
          fatherName: dip.fatherName || state.session?.fatherName || "",
          photoUrl: dip.photoUrl || state.session?.photoUrl || "",
        },
        accentColor: state.lmsConfig?.diplomaAccentColor || "#4C1D95",
      }));
    };
  });

  host.querySelectorAll("[data-dip-go]").forEach((b) => {
    b.onclick = () => {
      state.selectedCourseId = b.dataset.dipGo;
      state.selectedLessonId = "";
      ctx.navigate("lessons");
    };
  });
}
