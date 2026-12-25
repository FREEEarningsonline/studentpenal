# ABC Student LMS Portal (Phase 1 + Phase 2 + Phase 3 — Student & Teacher PWA)

A standalone, mobile- and desktop-friendly Learning Management System connected live to your existing Firebase Firestore database. **No Google Login is required** for students or teachers.

## Dual Institute Mode (Admin Controlled)
Toggle inside **School Admin Portal → School Settings** or **Student LMS Control**:
- **School Mode**: Class 1–12, Periods/Week, Marks & Percentage, Term/Annual Exams.
- **College / University Mode**: Semester, Credit Hours, GPA/CGPA (4.0 scale), Midterm/Final Exams.

## Features Included
### Phase 1 — Core LMS
- **Student Login (`STU-XXXX` / Password)**: My Courses, 4-Step Sequential Lesson Viewer (Pre-Assessment → Video w/ genuine 25% watch tracking → Reading/Slides → Post-Assessment), Assignments, Timed MCQ Quizzes, Grade Book & Live Projected CGPA/Marks Calculator, Attendance, Fee Account Book, To-Do Calendar, Notice Board, Downloads.
- **Teacher Login (`TCH-XXXX` / Password)**: Scoped strictly to assigned courses — 4-Step Lesson Manager, Assignment Creation & Grading, Timed MCQ Quiz Builder & Results, Course Announcements, Quick Class Attendance.

### Phase 2 — Exams, Analytics & Campus Guides
- **Progress Analytics Charts**: Pure-SVG Attendance Donut, Content Completion Donut, Pre- vs Post-Assessment comparison bars, Per-Subject breakdown meters & Week-wise Attendance table.
- **Date Sheet & Exam Entrance Slip**: Live exam schedule, entry code, instructions, late-fee notice & Printable Entrance Slip.
- **Weekly Lecture Schedule**: Mon–Sat visual timetable grid (also available for Teachers).
- **Study Scheme / Syllabus**: Class/Semester-wise curriculum table with term filters & print support.
- **Digital e-ID Card**: Printable Front & Back identity card with logo, photo, valid session & verification barcode.
- **Student Handbook**: Searchable expandable tree-view policy guide (Admin-controlled chapters + built-in defaults).

### Phase 3 — Discussions, Support & Course Selection
- **Graded Discussion Board (GDB)**: Open/closed topic windows, student responses & Teacher grading synced to Grade Book.
- **Moderated Discussion Board (MDB)**: Course-wise live Q&A community with "Show My Posts" filter, Teacher official replies & moderation.
- **Student Services Portal**: Categorized online applications (Academics, Accounts, Exams, Registrar) with Admin Approve/Reject remarks.
- **Helpdesk Support Tickets**: Department-wise searchable tickets with live Admin replies & resolution status.
- **Course Selection Window**: Admin-controlled Open/Closed toggle, credit/period limit & 1-click Approve & Auto-Enroll synced to Student LMS.

## Deploy on GitHub Pages
Upload all files inside `student-portal/` to a GitHub repository (e.g., `student-lms-portal`) and enable **Settings → Pages → Deploy from `main`**.
Make sure `manifest.webmanifest` keeps its exact filename (without `.txt`).
