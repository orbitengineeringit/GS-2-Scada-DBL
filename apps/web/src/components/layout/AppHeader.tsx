import { usePlantScope, useAlarmBadge } from '../../features/process/usePlantScope.js';
import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { useTheme } from '../../context/ThemeContext.js';
import { processSections } from './processSections.js';
import './processHeader.css';
import orbitMark from '../../assets/orbit-header.webp';
import dblMark from '../../assets/dbl-mark.webp';
import { useLiveTelemetryStore } from '../../features/live/useLiveTelemetry.js';
import {
  Home,
  Bell,
  FileText,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
} from 'lucide-react';

const DblLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <img
    src={dblMark}
    alt="DBL Logo"
    className={`object-contain flex-shrink-0 ${className}`}
  />
);

const WaterTowerIcon: React.FC<{ className?: string }> = ({ className = 'w-4.5 h-4.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M7 3h10a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
    <line x1="6" y1="7" x2="18" y2="7" />
    <path d="M7 11l-2 10" />
    <path d="M17 11l2 10" />
    <line x1="12" y1="11" x2="12" y2="21" />
    <line x1="6" y1="17" x2="18" y2="17" />
  </svg>
);

export const AppHeader: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const scope = usePlantScope();
  const { count, description } = useAlarmBadge();
  const wsConnected = useLiveTelemetryStore((state) => state.wsConnected);
  const navigate = useNavigate();
  const location = useLocation();
  const route = location.pathname.replace(/\/$/, '');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeDrawerButtonRef = useRef<HTMLButtonElement>(null);

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    setProfileDropdownOpen(false);
    await logout();
    navigate('/login');
  };

  useEffect(() => {
    setMobileMenuOpen(false);
    setProfileDropdownOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileDropdownOpen(false);
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          menuButtonRef.current?.focus();
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const wideHeader = window.matchMedia('(min-width: 1280px)');
    const closeOnWideHeader = () => {
      if (wideHeader.matches) setMobileMenuOpen(false);
    };
    wideHeader.addEventListener('change', closeOnWideHeader);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeDrawerButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      wideHeader.removeEventListener('change', closeOnWideHeader);
    };
  }, [mobileMenuOpen]);

  const unackAlarms = count;

  const navLinks = [
    { to: '/dashboard', label: 'Home', icon: <Home className="w-4 h-4 sm:w-4.5 sm:h-4.5" /> },
    ...processSections.filter((item) => item.to !== '/oht').map(({ to, label, icon: Icon }) => ({
      to, label, icon: <Icon className="w-4 h-4" aria-hidden />, badge: undefined,
    })),
    { to: '/oht', label: 'OHTs', icon: <WaterTowerIcon className="w-4 h-4 sm:w-4.5 sm:h-4.5" /> },
    { to: '/history', label: 'Reports', icon: <FileText className="w-4 h-4 sm:w-4.5 sm:h-4.5" /> },
    {
      to: '/alarms',
      label: 'Alarms',
      icon: <Bell className="w-4 h-4 sm:w-4.5 sm:h-4.5" />,
      badge: unackAlarms > 0 ? unackAlarms : undefined,
    },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-2xs safe-area-top">
        <div className="app-header-inner w-full max-w-[1440px] mx-auto px-2.5 min-[375px]:px-3 sm:px-6">
          <div className="app-header-row flex items-center justify-between gap-1.5 min-[375px]:gap-2 h-14 sm:h-15">
            {/* Brand Masthead: DBL Logo + DBL | Gandhisagar SCADA */}
            <div className="flex items-center min-w-0 shrink-0">
              <NavLink
                to={scope.link("/dashboard")}
                className="flex items-center gap-1.5 sm:gap-2 min-h-[44px] py-1 pr-1 rounded-xl group"
              >
                <DblLogoIcon className="w-7 h-7 sm:w-8.5 sm:h-8.5" />
                <div className="app-wordmark flex items-center min-w-0">
                  <span className="text-sm sm:text-lg font-black tracking-tight text-slate-900 dark:text-white">
                    DBL
                  </span>
                  <span className="text-slate-300 dark:text-slate-600 mx-1 min-[375px]:mx-1.5 sm:mx-2 font-light text-sm sm:text-base">
                    |
                  </span>
                  <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 hidden sm:inline">
                    Gandhisagar
                  </span>
                  <span className="text-xs sm:text-sm font-black text-[#0084ff] dark:text-blue-400 sm:ml-1">
                    SCADA
                  </span>
                </div>
              </NavLink>
            </div>

            {/* Desktop Center Navigation Links (>= 1280px) */}
            <nav
              aria-label="Primary navigation"
              className="app-primary-nav hidden xl:flex items-center gap-1"
            >
              {navLinks.map((link) => {
                const isMatch =
                  (link.to === '/oht' && location.pathname.startsWith('/oht')) ||
                  (link.to === '/ips' && route.startsWith('/ips/')) ||
                  route === link.to;
                return (
                  <NavLink
                    key={link.to}
                    to={scope.link(link.to)}
                    className={() =>
                      `flex items-center gap-2 min-h-[44px] px-3 xl:px-4 py-2 text-xs xl:text-[13.5px] rounded-xl cursor-pointer whitespace-nowrap ${
                        isMatch
                          ? 'bg-[#e0f2fe] text-[#0284c7] dark:bg-blue-900/50 dark:text-blue-300 font-bold shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 font-medium'
                      }`
                    }
                  >
                    {link.icon}
                    <span>{link.label}</span>
                    {link.badge !== undefined && (
                      <span className="app-nav-alarm-count w-[18px] h-[18px] min-w-[18px] min-h-[18px] shrink-0 rounded-full bg-[#ef4444] text-white text-[10px] font-black flex items-center justify-center leading-none ml-0.5 shadow-2xs">
                        {link.badge > 99 ? '99+' : link.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>

            <div className="orbit-credit flex items-center gap-2 shrink-0 text-slate-500 dark:text-slate-300">
  <img
    src={orbitMark}
    srcSet={`${orbitMark} 4x, /assets/orbit-engineering-solutions.png 25x`}
    alt="Orbit"
    width="40"
    height="40"
  />
  <span>Powered By <strong className="text-slate-800 dark:text-slate-100">Orbit Engineering Solutions</strong></span>
</div>

            {/* Right Header Controls */}
            <div className="app-header-controls flex items-center gap-0.5 min-[375px]:gap-1 sm:gap-2 shrink-0">
              <div className="app-header-divider hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />

              {/* Theme Toggle Button (>= 44x44px) */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                aria-pressed={theme === 'dark'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-5 h-5 text-amber-400" />
                ) : (
                  <Moon className="w-5 h-5 text-slate-600" />
                )}
              </button>

              {/* Bell Notification (>= 44x44px; hidden <375px to keep 320px header overflow-free; Alarms also in MobileNav & drawer) */}
              <Link
                to={scope.link("/alarms")}
                title={description}
                aria-label={`${description}${unackAlarms ? " ("+unackAlarms+")" : ""}`}
                className="app-header-bell relative min-w-[44px] min-h-[44px] hidden min-[375px]:flex items-center justify-center rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="w-5 h-5" />
                {unackAlarms > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-[18px] h-[18px] min-w-[18px] min-h-[18px] shrink-0 text-[10px] bg-[#ef4444] text-white font-black rounded-full flex items-center justify-center leading-none shadow-xs">
                    {unackAlarms > 99 ? '99+' : unackAlarms}
                  </span>
                )}
              </Link>

              {/* User Avatar & Dropdown (>= 44x44px) */}
              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  aria-expanded={profileDropdownOpen}
                  aria-haspopup="menu"
                  aria-label="Operator menu"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-all cursor-pointer"
                  title="Gandhisagar Package (Control Room)"
                >
                  <span className="app-header-avatar w-8 h-8 sm:w-8.5 sm:h-8.5 text-xs sm:text-sm rounded-full bg-[#5c54c7] text-white font-extrabold flex items-center justify-center shadow-2xs">
                    G
                  </span>
                </button>

                {profileDropdownOpen && (
                  <div
                    role="menu"
                    className="scada-profile-menu absolute right-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-200/80 dark:border-slate-700 py-1.5 z-50"
                  >
                    <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-700">
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        Gandhisagar Package (Control Room)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize mt-0.5">
                        {user?.username ? `${user.username} · ` : ''}
                        {user?.role || 'Control Room Operator'}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            wsConnected ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span>
                          {wsConnected ? 'Gateway Stream Connected' : 'Gateway Reconnecting'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="w-full min-h-[44px] flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Mobile & Tablet Hamburger Button (< 1024px, >= 44x44px) */}
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-expanded={mobileMenuOpen}
                aria-controls="mobile-nav-drawer"
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="xl:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Touch-Friendly Slide-Out Navigation Drawer for Mobile & Tablet (< 1024px) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 xl:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
          onKeyDown={(event) => {
            if (event.key !== 'Tab') return;
            const targets = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button');
            const first = targets[0];
            const last = targets[targets.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
          id="mobile-nav-drawer"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={() => {
              setMobileMenuOpen(false);
              menuButtonRef.current?.focus();
            }}
            aria-hidden="true"
          />

          {/* Slide-out Panel */}
          <div className="relative z-10 w-72 max-w-[85vw] h-[100dvh] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto safe-area-top safe-area-bottom">
            <div>
              <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <DblLogoIcon className="w-8 h-8" />
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-900 dark:text-white truncate">
                      DBL Gandhisagar
                    </div>
                    <div className="text-[11px] font-semibold text-scada-primary dark:text-blue-400">
                      Read-Only SCADA
                    </div>
                  </div>
                </div>
                <button
                  ref={closeDrawerButtonRef}
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    menuButtonRef.current?.focus();
                  }}
                  aria-label="Close navigation menu"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav aria-label="Drawer navigation" className="p-3 space-y-1.5">
                {navLinks.map((link) => {
                  const isMatch =
                    (link.to === '/oht' && location.pathname.startsWith('/oht')) ||
                    (link.to === '/ips' && route.startsWith('/ips/')) ||
                    location.pathname === link.to;
                  return (
                    <NavLink
                      key={link.to}
                      to={scope.link(link.to)}
                      onClick={() => setMobileMenuOpen(false)}
                      className={() =>
                        `flex items-center justify-between min-h-[48px] px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                          isMatch
                            ? 'bg-[#e0f2fe] text-[#0284c7] dark:bg-blue-900/50 dark:text-blue-300 font-bold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium'
                        }`
                      }
                    >
                      <span className="flex items-center gap-3">
                        {link.icon}
                        <span>{link.label}</span>
                      </span>
                      {link.badge !== undefined && (
                        <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#ef4444] text-white text-[11px] font-bold flex items-center justify-center">
                          {link.badge > 99 ? '99+' : link.badge}
                        </span>
                      )}
                    </NavLink>
                  );
                })}
              </nav>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-900/80">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      wsConnected ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  <span className="truncate">
                    {wsConnected ? 'Gateway Live' : 'Reconnecting'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-4 h-4 text-amber-400" />
                      <span>Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4 text-slate-600" />
                      <span>Dark</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  User:{' '}
                  <span className="font-bold text-slate-900 dark:text-white">
                    {user?.username || 'Operator'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
