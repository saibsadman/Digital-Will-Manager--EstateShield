import { Routes, Route, Navigate, Link, NavLink, useLocation } from "react-router-dom";
import { useEffect } from "react";
import Register from "./pages/Register";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Trustees from "./pages/Trustees";
import TrusteePortal from "./pages/TrusteePortal";
import Audit from "./pages/Audit";
import { BrandMark } from "./components/brand/BrandMark";
import { cn } from "./lib/cn";
import AppBackdrop from "./components/layout/AppBackdrop";

function isAuthed() {
  return Boolean(localStorage.getItem("token"));
}

function NavItem({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          "rounded-lg px-3 py-2 text-sm text-white/70 hover:text-white hover:bg-white/10 transition",
          isActive && "text-white bg-white/15"
        )
      }
    >
      {children}
    </NavLink>
  );
}

export default function App() {
  const location = useLocation();
  const path = location.pathname;

  const chromeHidden = path === "/login" || path === "/register" || path.startsWith("/t/");

  useEffect(() => {
    document.title = "EstateShield";
  }, []);

  return (
    <div className="relative min-h-screen text-zinc-100">
      <AppBackdrop />

      {!chromeHidden && (
        <header className="sticky top-0 z-40 border-b border-white/10 bg-white/[0.04] backdrop-blur-xl">
          <div className="mx-auto max-w-6xl px-4 py-4 flex items-center justify-between gap-4">
            <Link to="/" className="flex items-center gap-2 group">
              <span className="grid place-items-center h-9 w-9 rounded-xl bg-white/[0.06] border border-white/10 group-hover:bg-white/[0.10] transition">
                <BrandMark className="h-5 w-5" />
              </span>
              <div className="leading-tight">
                <div className="font-semibold tracking-tight">EstateShield</div>
                <div className="text-[11px] text-white/55 hidden sm:block">
                  Client-side encrypted digital vault + trustee release flow
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1">
              {isAuthed() ? (
                <>
                  <NavItem to="/dashboard">Dashboard</NavItem>
                  <NavItem to="/trustees">Trustees</NavItem>
                  <NavItem to="/audit">Audit</NavItem>

                  <button
                    className="rounded-lg px-3 py-2 text-sm text-white/70 hover:text-white hover:bg-white/10 transition"
                    onClick={() => {
                      localStorage.removeItem("token");
                      localStorage.removeItem("vaultBundle");
                      sessionStorage.removeItem("vaultKeyB64");
                      window.location.href = "/login";
                    }}
                  >
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <NavItem to="/login">Login</NavItem>
                  <NavItem to="/register">Register</NavItem>
                </>
              )}
            </nav>
          </div>
        </header>
      )}

      <main className={chromeHidden ? "relative" : "relative mx-auto max-w-6xl px-4 py-10"}>
        <Routes>
          <Route path="/" element={<Navigate to={isAuthed() ? "/dashboard" : "/login"} />} />
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />

          <Route path="/dashboard" element={isAuthed() ? <Dashboard /> : <Navigate to="/login" />} />
          <Route path="/trustees" element={isAuthed() ? <Trustees /> : <Navigate to="/login" />} />
          <Route path="/audit" element={isAuthed() ? <Audit /> : <Navigate to="/login" />} />

          <Route path="/t/:token" element={<TrusteePortal />} />
        </Routes>
      </main>
    </div>
  );
}