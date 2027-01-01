import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { AuthLayout } from '../layouts/AuthLayout.jsx';
import { DashboardLayout } from '../layouts/DashboardLayout.jsx';
import { ProtectedRoute } from '../components/common/ProtectedRoute.jsx';
import { Loader } from '../components/common/Loader.jsx';

// Route-based code splitting for production bundle optimization
const Signup = lazy(() => import('../features/auth/pages/Signup.jsx').then((m) => ({ default: m.Signup })));
const Signin = lazy(() => import('../features/auth/pages/Signin.jsx').then((m) => ({ default: m.Signin })));
const Dashboard = lazy(() => import('../features/dashboard/pages/Dashboard.jsx').then((m) => ({ default: m.Dashboard })));
const Someday = lazy(() => import('../features/someday/pages/Someday.jsx').then((m) => ({ default: m.Someday })));
const Dayflow = lazy(() => import('../features/dayflow/pages/Dayflow.jsx').then((m) => ({ default: m.Dayflow })));
const GymFlow = lazy(() => import('../features/gymflow/pages/GymFlow.jsx').then((m) => ({ default: m.GymFlow })));
const GoodBits = lazy(() => import('../features/goodbits/pages/GoodBits.jsx').then((m) => ({ default: m.GoodBits })));
const SpendWise = lazy(() => import('../features/spendwise/pages/SpendWise.jsx').then((m) => ({ default: m.SpendWise })));
const MemoSpace = lazy(() => import('../features/memospace/pages/MemoSpace.jsx').then((m) => ({ default: m.MemoSpace })));
const MemoryCreate = lazy(() => import('../features/memospace/pages/MemoryCreate.jsx').then((m) => ({ default: m.MemoryCreate })));
const MemoryEdit = lazy(() => import('../features/memospace/pages/MemoryEdit.jsx').then((m) => ({ default: m.MemoryEdit })));
const MemoryGallery = lazy(() => import('../features/memospace/pages/MemoryGallery.jsx').then((m) => ({ default: m.MemoryGallery })));
const YearlyGoals = lazy(() => import('../features/yearlygoals/pages/YearlyGoals.jsx').then((m) => ({ default: m.YearlyGoals })));
const HabitFlow = lazy(() => import('../features/habitflow/pages/HabitFlow.jsx').then((m) => ({ default: m.HabitFlow })));
const HabitDetail = lazy(() => import('../features/habitflow/pages/HabitDetail.jsx').then((m) => ({ default: m.HabitDetail })));
const ThreeSecondVideo = lazy(() => import('../features/threesecondvideo/pages/ThreeSecondVideo.jsx').then((m) => ({ default: m.ThreeSecondVideo })));
const Profile = lazy(() => import('../features/profile/pages/Profile.jsx').then((m) => ({ default: m.Profile })));

function PageFallback() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
      <Loader size="lg" text="Loading..." />
    </div>
  );
}

function NotFound() {
  return (
    <div className="not-found">
      <div className="auth-card">
        <h2 className="auth-card__title">404 — Page Not Found</h2>
        <p className="auth-card__subtitle">
          The page you are looking for does not exist in My Chapters.
        </p>
        <Link to="/dashboard" className="btn btn--primary btn--full">
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Root redirect to /dashboard (which redirects to /signin if unauthenticated) */}
        <Route path="/" element={<Navigate to="/dashboard" replace />} />

        {/* Public Auth Routes wrapped in AuthLayout (redirects to /dashboard if already signed in) */}
        <Route element={<AuthLayout />}>
          <Route path="/signup" element={<Signup />} />
          <Route path="/signin" element={<Signin />} />
        </Route>

        {/* Protected Routes wrapped in ProtectedRoute & DashboardLayout */}
        <Route
          element={
            <ProtectedRoute>
              <DashboardLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/dayflow" element={<Dayflow />} />
          <Route path="/gymflow" element={<GymFlow />} />
          <Route path="/spendwise/:section?" element={<SpendWise />} />
          <Route path="/someday" element={<Someday />} />
          <Route path="/goodbits" element={<GoodBits />} />
          <Route path="/memospace" element={<MemoSpace />} />
          <Route path="/memospace/new" element={<MemoryCreate />} />
          <Route path="/memospace/:memoryId/edit" element={<MemoryEdit />} />
          <Route path="/goals/:year?" element={<YearlyGoals />} />
          <Route path="/habitflow/:year?" element={<HabitFlow />} />
          <Route path="/habitflow/habits/:habitId/:year?" element={<HabitDetail />} />
          <Route path="/three-second-video/:year?" element={<ThreeSecondVideo />} />
          <Route path="/profile" element={<Profile />} />
        </Route>

        {/* A memory opens full screen, without the app navigation */}
        <Route
          path="/memospace/:memoryId"
          element={
            <ProtectedRoute>
              <MemoryGallery />
            </ProtectedRoute>
          }
        />

        {/* Catch-all 404 Not Found */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
