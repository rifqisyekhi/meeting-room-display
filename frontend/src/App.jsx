import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import DisplayPage from "./pages/DisplayPage";
import DashboardPage from "./pages/DashboardPage";
import LoginPage from "./pages/LoginPage";
import BookingPage from "./pages/BookingPage";
import BookingHistoryPage from "./pages/BookingHistoryPage";
import MeetingPassPage from "./pages/MeetingPassPage";
import UserDashboardPage from "./pages/UserDashboardPage";
import NotulenAiPage from "./pages/NotulenAiPage";
import {
  bacaPenggunaAktif,
  hapusSesiBooking,
  isAdminOrPimpinanUser,
} from "./utils/sesi";

const ProtectedRoute = ({ children }) => {
  const location = useLocation();
  const [, setAuthTick] = useState(0);

  useEffect(() => {
    const onStorageChange = () => setAuthTick((n) => n + 1);
    window.addEventListener("storage", onStorageChange);
    return () => window.removeEventListener("storage", onStorageChange);
  }, []);

  const isBookingAuth =
    sessionStorage.getItem("booking_isAuthenticated") === "true" ||
    localStorage.getItem("booking_isAuthenticated") === "true";
  const isDashboardAuth =
    sessionStorage.getItem("dashboard_isAuthenticated") === "true" ||
    localStorage.getItem("dashboard_isAuthenticated") === "true" ||
    sessionStorage.getItem("isAuthenticated") === "true" ||
    localStorage.getItem("isAuthenticated") === "true";

  const isAuthenticated = isBookingAuth || isDashboardAuth;
  const currentUser = bacaPenggunaAktif();

  if (!isAuthenticated || !currentUser) {
    return (
      <Navigate
        to="/login?portal=booking"
        state={{ from: location, fromPortal: "booking" }}
        replace
      />
    );
  }

  /* Halaman booking hanya untuk User biasa; Admin dan Approval/Pimpinan
     dilempar ke dashboard. Batasannya diikat ke jalur booking, bukan ke
     seluruh ProtectedRoute: halaman Notulen AI yang dibuka lewat scan QR
     memakai penjaga yang sama, dan admin justru pengguna utamanya. Tanpa
     ikatan ini, admin yang memindai QR mendarat di dashboard. */
  if (location.pathname.startsWith("/booking") && isAdminOrPimpinanUser(currentUser)) {
    hapusSesiBooking();
    return <Navigate to="/dashboard" replace />;
  }

  try {
    const serialized = JSON.stringify(currentUser);
    if (!sessionStorage.getItem("booking_currentUser")) {
      sessionStorage.setItem("booking_currentUser", serialized);
    }
    if (sessionStorage.getItem("booking_isAuthenticated") !== "true") {
      sessionStorage.setItem("booking_isAuthenticated", "true");
    }
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }

  return children;
};

const DashboardRoute = ({ children }) => {
  const location = useLocation();

  const isDashboardAuth =
    sessionStorage.getItem("dashboard_isAuthenticated") === "true" ||
    localStorage.getItem("dashboard_isAuthenticated") === "true" ||
    sessionStorage.getItem("isAuthenticated") === "true" ||
    localStorage.getItem("isAuthenticated") === "true";

  const isBookingAuth =
    sessionStorage.getItem("booking_isAuthenticated") === "true" ||
    localStorage.getItem("booking_isAuthenticated") === "true";

  const currentUser = bacaPenggunaAktif();
  const isAdminOrPimpinan = isAdminOrPimpinanUser(currentUser);

  // Jika belum login sama sekali atau identitas pengguna tidak ditemukan
  if ((!isDashboardAuth && !isBookingAuth) || !currentUser) {
    return (
      <Navigate
        to="/login?portal=dashboard"
        state={{ from: location, fromPortal: "dashboard" }}
        replace
      />
    );
  }

  // Jika user adalah User biasa, tampilkan Dashboard User (UserDashboardPage)
  if (!isAdminOrPimpinan) {
    return <UserDashboardPage />;
  }

  // Admin / Pimpinan wajib punya sesi dashboard yang sah
  if (!isDashboardAuth) {
    hapusSesiBooking();
    return (
      <Navigate
        to="/login?portal=dashboard"
        state={{ from: location, fromPortal: "dashboard" }}
        replace
      />
    );
  }

  return children;
};

function DialogKeyboardSupport() {
  useEffect(() => {
    const selector = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
    let activeDialog = null;
    let returnFocus = null;
    const getFocusable = (dialog) => [...dialog.querySelectorAll(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )].filter((element) => element.getClientRects().length > 0);

    const syncDialog = () => {
      const nextDialog = [...document.querySelectorAll(selector)].find((dialog) => dialog.getClientRects().length > 0) || null;
      if (nextDialog === activeDialog) return;
      if (activeDialog && returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus();
      activeDialog = nextDialog;
      returnFocus = activeDialog ? document.activeElement : null;
      if (activeDialog) {
        const dialogToFocus = activeDialog;
        if (!dialogToFocus.hasAttribute("tabindex")) dialogToFocus.setAttribute("tabindex", "-1");
        requestAnimationFrame(() => {
          if (dialogToFocus.isConnected) (getFocusable(dialogToFocus)[0] || dialogToFocus).focus();
        });
      }
    };

    const onKeyDown = (event) => {
      if (!activeDialog?.isConnected) return;
      if (event.key === "Escape") {
        const closeButton = activeDialog.querySelector('button[aria-label="Tutup"], button[aria-label="Tutup Modal"], button[title="Tutup"]');
        closeButton?.click();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable(activeDialog);
      if (!focusable.length) {
        event.preventDefault();
        activeDialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const observer = new MutationObserver(syncDialog);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-modal"] });
    document.addEventListener("keydown", onKeyDown);
    syncDialog();
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return null;
}

/* Halaman perekam berdiri sendiri (bukan React): pindah ke file statisnya. */
function KePerekam() {
  window.location.replace("/perekam/index.html");
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <DialogKeyboardSupport />
      <Routes>
        {/* Tampilan Layar TV / Display Ruangan */}
        <Route path="/" element={<DisplayPage />} />
        <Route path="/display" element={<DisplayPage />} />
        <Route path="/tv" element={<DisplayPage />} />
        <Route path="/TV" element={<DisplayPage />} />

        {/* Halaman Khusus Pass Rapat & Presensi QR (Bisa diakses dari HP scan QR tanpa login) */}
        <Route path="/meeting/:id" element={<MeetingPassPage />} />
        <Route path="/m/:id" element={<MeetingPassPage />} />

        {/* Halaman Notulen AI yang dibuka lewat scan QR (wajib login) */}
        <Route
          path="/meeting/:id/notulen"
          element={
            <ProtectedRoute>
              <NotulenAiPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notulen/:id"
          element={
            <ProtectedRoute>
              <NotulenAiPage />
            </ProtectedRoute>
          }
        />

        {/* Halaman Login */}
        <Route path="/login" element={<LoginPage />} />

        {/* Halaman Booking untuk pengguna yang sudah login */}
        <Route
          path="/booking/history"
          element={
            <ProtectedRoute>
              <BookingHistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/booking"
          element={
            <ProtectedRoute>
              <BookingPage />
            </ProtectedRoute>
          }
        />

        {/* Tampilan Dashboard Admin / Pimpinan (Dilindungi ketat) */}
        <Route
          path="/dashboard/*"
          element={
            <DashboardRoute>
              <DashboardPage />
            </DashboardRoute>
          }
        />
        <Route path="/admin/*" element={<Navigate to="/dashboard" replace />} />

        {/* Perekam otomatis ruang rapat (halaman statis di public/perekam, tanpa login) */}
        <Route path="/perekam" element={<KePerekam />} />

        {/* Fallback ke Display jika URL tidak dikenali */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
