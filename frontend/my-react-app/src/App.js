// src/App.js
import React, { useContext } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import "@fontsource/noto-kufi-arabic";

import { AuthProvider, AuthContext } from "./pages/AuthContext";

import LoginPage from "./pages/LoginPage";
import ObserverPage from "./pages/observerPage";
import AdminPage from "./pages/adminPage";
import TeacherPage from "./pages/TeacherPage";
import StudentPage from "./pages/StudentPage";
import ObserverDashbord from "./pages/ObserverDashbord";
import StudentListHall from "./pages/StudentListHall";
import AddObserver from "./pages/AddObserver";
import AddExamSession from "./pages/AddExamSession";
import AddSession from "./pages/AddSession";
import AddStudent from "./pages/AddStudent";
import AddSubject from "./pages/AddSubject";
import AddSection from "./pages/AddSection";
import AssignStudentSubject from "./pages/AssignStudentSubject";
import AssignTeacherSubjects from "./pages/AssignTeacherSubjects";
import Footer from "./pages/Footer";
import ViewStudents from "./pages/ViewStudents";
import ViewSubjects from "./pages/ViewSubjects";
import StudentsRecord from "./pages/studentsRecord";
import AttendancePage from "./pages/AttendancePage";
import AttendanceSummary from "./pages/AttendanceSummary";
import ExamRecords from "./pages/ExamRecords";
import LoginRecorde from "./pages/loginRecorde";
import UserDetailes from "./pages/UserDetailes";
import TeachersPage from "./pages/TeachersPage";
import NavBar from "./pages/NavBar";
import StudentsWithSessions from "./pages/StudentsWithSessions";
import ExamAttendanceSummary from "./pages/ExamAttendanceSummary";
import Layout from "./pages/Layout";
import ChangeAvatar from "./pages/ChangeAvatar";
import ChangePassword from "./pages/ChangePassword";

function RequireAuth({ children, allowed }) {
  const { currentUser, loading } = useContext(AuthContext);
  if (loading) return null;
  if (!currentUser) return <Navigate to="/" replace />;

  const role = String(currentUser.position || "").trim().toLowerCase();
  if (allowed && !allowed.includes(role)) {
    return <Navigate to={`/${role}`} replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Layout>
        <AuthContext.Consumer>
          {({ currentUser, logout }) =>
            currentUser ? <NavBar onLogout={logout} /> : null
          }
        </AuthContext.Consumer>

        <Routes>
          <Route path="/" element={<LoginPage />} />

          {/* لوحات رئيسية */}
          <Route
            path="/admin"
            element={
              <RequireAuth allowed={["admin"]}>
                <AdminPage />
              </RequireAuth>
            }
          />
          <Route
            path="/teacher"
            element={
              <RequireAuth allowed={["teacher"]}>
                <TeacherPage />
              </RequireAuth>
            }
          />
          <Route
            path="/student"
            element={
              <RequireAuth allowed={["student"]}>
                <StudentPage />
              </RequireAuth>
            }
          />
          <Route
            path="/observer"
            element={
              <RequireAuth allowed={["observer", "admin"]}>
                <ObserverDashbord />
              </RequireAuth>
            }
          />

          {/* صفحات التحقق */}
          <Route
            path="/observer-check"
            element={
              <RequireAuth allowed={["observer"]}>
                <ObserverPage restrictToAssigned />
              </RequireAuth>
            }
          />
          <Route
            path="/face-check"
            element={
              <RequireAuth allowed={["admin", "teacher"]}>
                <ObserverPage restrictToAssigned={false} />
              </RequireAuth>
            }
          />

          {/* صفحات الإدارة */}
          <Route
            path="/AddObserver"
            element={
              <RequireAuth allowed={["admin"]}>
                <AddObserver />
              </RequireAuth>
            }
          />
          <Route
            path="/AddExamSession"
            element={
              <RequireAuth allowed={["admin"]}>
                <AddExamSession />
              </RequireAuth>
            }
          />
          <Route
            path="/assign-teacher-subjects"
            element={
              <RequireAuth allowed={["admin"]}>
                <AssignTeacherSubjects />
              </RequireAuth>
            }
          />
          <Route
            path="/addSession"
            element={
              <RequireAuth allowed={["admin"]}>
                <AddSession />
              </RequireAuth>
            }
          />
          <Route
            path="/examRecords"
            element={
              <RequireAuth allowed={["admin"]}>
                <ExamRecords />
              </RequireAuth>
            }
          />
          <Route
            path="/loginRecorde"
            element={
              <RequireAuth allowed={["admin"]}>
                <LoginRecorde />
              </RequireAuth>
            }
          />
          <Route
            path="/studentsRecord"
            element={
              <RequireAuth allowed={["admin"]}>
                <StudentsRecord />
              </RequireAuth>
            }
          />
          <Route
            path="/teachers"
            element={
              <RequireAuth allowed={["admin"]}>
                <TeachersPage />
              </RequireAuth>
            }
          />

          {/* صفحات المعلّم */}
          <Route
            path="/addStudent"
            element={
              <RequireAuth allowed={["teacher"]}>
                <AddStudent />
              </RequireAuth>
            }
          />
          <Route
            path="/viewStudents"
            element={
              <RequireAuth allowed={["teacher"]}>
                <ViewStudents />
              </RequireAuth>
            }
          />
          <Route
            path="/addSubject"
            element={
              <RequireAuth allowed={["teacher", "admin"]}>
                <AddSubject />
              </RequireAuth>
            }
          />
          <Route
            path="/assign-subject"
            element={
              <RequireAuth allowed={["teacher"]}>
                <AssignStudentSubject />
              </RequireAuth>
            }
          />
          <Route
            path="/viewSubjects"
            element={
              <RequireAuth allowed={["teacher", "admin"]}>
                <ViewSubjects />
              </RequireAuth>
            }
          />
          <Route
            path="/attendance"
            element={
              <RequireAuth allowed={["teacher"]}>
                <AttendancePage />
              </RequireAuth>
            }
          />
          <Route
            path="/attendanceSummary/:id"
            element={
              <RequireAuth allowed={["teacher"]}>
                <AttendanceSummary />
              </RequireAuth>
            }
          />
          <Route
            path="/addSection"
            element={
              <RequireAuth allowed={["teacher"]}>
                <AddSection />
              </RequireAuth>
            }
          />

          {/* صفحات مشتركة */}
          <Route
            path="/userDetailes"
            element={
              <RequireAuth allowed={["admin", "teacher", "observer", "student"]}>
                <UserDetailes />
              </RequireAuth>
            }
          />
          <Route
            path="/students-with-sessions"
            element={
              <RequireAuth>
                <StudentsWithSessions />
              </RequireAuth>
            }
          />
          <Route
            path="/change-avatar"
            element={
              <RequireAuth>
                <ChangeAvatar />
              </RequireAuth>
            }
          />
          <Route
            path="/change-password"
            element={
              <RequireAuth>
                <ChangePassword />
              </RequireAuth>
            }
          />
          <Route
            path="/student-list-hall"
            element={
              <RequireAuth allowed={["observer"]}>
                <StudentListHall />
              </RequireAuth>
            }
          />
          <Route
            path="/examAttendanceSummary/:id"
            element={
              <RequireAuth>
                <ExamAttendanceSummary />
              </RequireAuth>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>

      </Layout>
    </AuthProvider>
  );
}
