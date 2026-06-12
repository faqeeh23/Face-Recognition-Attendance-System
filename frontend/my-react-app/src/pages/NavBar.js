import React, { useContext, useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { SlLogout } from "react-icons/sl";
import { FaHistory } from "react-icons/fa";
import { TbFaceId } from "react-icons/tb";
import { IoMdAddCircleOutline } from "react-icons/io";
import { GrDocumentUser } from "react-icons/gr";
import {
  MdHome,
  MdHistory,
  MdPersonAddAlt1,
  MdPeople,
  MdSchool,
  MdLibraryBooks,
  MdPlaylistAdd,
  MdMenuBook,
} from "react-icons/md";
import { AuthContext } from "./AuthContext";
import "./NavBar.css";
import yarmouk_logo from "../images/Yarmouk_University_logo.png";

export default function NavBar({ onLogout }) {
  const navigate = useNavigate();
  const { currentUser, logout } = useContext(AuthContext);
  const [now, setNow] = useState(new Date());
  const role = currentUser?.position?.toLowerCase() || "";

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const handleLogout = () => {
    (onLogout || logout)?.();
    navigate("/", { replace: true });
  };

  const handleHome = () => {
    const r = currentUser?.position?.toLowerCase() || "observer";
    if (r === "admin") navigate("/admin", { replace: true });
    else if (r === "teacher") navigate("/teacher", { replace: true });
    else if (r === "student") navigate("/student", { replace: true });
    else navigate("/observer", { replace: true });
  };

  return (
    <>
      <nav className="nav-bar">
        <div className="nav-right">
          <div className="websit-name-logo">
            <img src={yarmouk_logo} alt="logo" className="nav-logo" />
            <span className="uni-main">جامعة اليرموك - نظام حضور الاختبارات</span>
          </div>
          <div className="time">
            <span>{now.toLocaleDateString("en-JO")}</span>
            <span>{now.toLocaleTimeString("en-JO")}</span>
          </div>

          {currentUser && (
            <div className="nav-user-info">
              <span>{currentUser.name}</span> <span>({currentUser.position})</span>
            </div>
          )}
        </div>

        <div className="nav-left">
          {currentUser && (
            <>
              <button onClick={handleHome}>
                <MdHome size={20} /> الصفحة الرئيسية
              </button>
              <button className="logout" onClick={handleLogout}>
                <SlLogout size={15} /> تسجيل الخروج
              </button>
            </>
          )}
        </div>
      </nav>

      {role === "admin" && (
        <div className="admin-strip">
          <Link to="/loginRecorde"><FaHistory /> سجل الدخول</Link>
          <Link to="/AddObserver"><MdPersonAddAlt1 /> إضافة مستخدم</Link>
          <Link to="/addSubject"><MdLibraryBooks /> إضافة مادة</Link>
          <Link to="/viewSubjects"><MdMenuBook /> عرض كل المواد</Link>
          <Link to="/assign-teacher-subjects"><MdPlaylistAdd /> تكليف مدرس</Link>
          <Link to="/face-check"><TbFaceId /> التحقق من وجه طالب</Link>
          <Link to="/examRecords"><MdHistory /> سجلات الاختبارات</Link>
          <Link to="/AddExamSession"><IoMdAddCircleOutline /> إضافة جلسة</Link>
          <Link to="/studentsRecord"><GrDocumentUser /> سجل الطلاب</Link>
          <Link to="/students-with-sessions"><MdPeople /> الطلاب وجلساتهم</Link>
          <Link to="/teachers"><MdSchool /> الكادر التدريسي</Link>
        </div>
      )}
    </>
  );
}
