import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Login from './Login';
import ForgotPassword from './ForgotPassword';
// Removed standalone Signup to keep original multi-step design
import RequireAuth from './components/auth/RequireAuth';
import FirstnameLastname from './CreateAcc/FirstnameLastname';
import Email from './CreateAcc/Email';
import Dashboard from './Student/Dashboard';
import AttendanceLogs from './Student/AttendanceLogs';
import Notes from './Student/Notes';
import Group from './Student/Group';
import StudentProfile from './Student/StudentProfile';
import InstructorDashboard from './Instructor/Dashboard';
import './App.css';
import DepCourse from './CreateAcc/DepCourse';
import Role from './CreateAcc/Role';
import Only_ID from './CreateAcc/Only_ID';
import ConCode from './CreateAcc/ConCode';
import Confirm from './CreateAcc/Confirm';
import Dashboard2 from './Instructor/Dashboard';
import History from './Instructor/History';
import Group2 from './Instructor/Group';
import Note2 from './Instructor/Notes';
import CreateGroup from './Instructor/CreateGroup';
import GroupSettings from './Instructor/GroupSetting';
import Intructor_Profile from './Instructor/Instructor_Profile';
import ADDashboard from './Admin/ADDashboard';
import AttendanceReceiver from './components/AttendanceReceiver';

function App() {
  return (
    <Router>
      <div className="App">
        <Routes>
          {/* Default route: Login page */}
        <Route path="/" element={<Login />} />
        <Route path="/forgot" element={<ForgotPassword />} />
          <Route path="/login" element={<Login />} />
          {/* Removed /signup route to avoid alternate form UI */}
          <Route path="/instructor-dashboard" element={<RequireAuth roles={["instructor"]}><Dashboard2 /></RequireAuth>} />
          <Route path="/Note2" element={<RequireAuth roles={["instructor"]}><Note2 /></RequireAuth>} />
          <Route path="/Group2" element={<RequireAuth roles={["instructor"]}><Group2 /></RequireAuth>} />
          <Route path="/history" element={<RequireAuth roles={["instructor"]}><History /></RequireAuth>} />
          <Route path="/create-account" element={<FirstnameLastname />} />
          <Route path="/create-account/email" element={<Email />} />
          <Route path="/email/role" element={<Role />} />
          <Route path="/concode/confirm" element={<Confirm />} />
          <Route path="/onlyid/concode" element={<ConCode />} />
          <Route path="/dep-course/onlyid" element={<Only_ID />} />
          <Route path="/role/dep-course" element={<DepCourse />} />
          <Route path="/dashboard" element={<RequireAuth roles={["student"]}><Dashboard /></RequireAuth>} />
          <Route path="/attendance-logs" element={<RequireAuth roles={["student"]}><AttendanceLogs /></RequireAuth>} />
          <Route path="/notes" element={<RequireAuth roles={["student"]}><Notes /></RequireAuth>} />
          <Route path="/group" element={<RequireAuth roles={["student"]}><Group /></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth roles={["student"]}><StudentProfile /></RequireAuth>} />
          
          <Route path="/create-group" element={<RequireAuth roles={["instructor"]}><CreateGroup /></RequireAuth>} />
          <Route path="/group-settings/:id" element={<RequireAuth roles={["instructor"]}><GroupSettings /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/login" replace />} />
          <Route path="/I_Profile" element={<Intructor_Profile />} />
          <Route path="/adminD" element={<RequireAuth roles={["admin"]}><ADDashboard /></RequireAuth>} />
          <Route path="/attendance-receiver" element={<AttendanceReceiver />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
