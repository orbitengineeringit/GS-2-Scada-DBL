import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.js';
import { useTheme } from '../context/ThemeContext.js';
import {
  Lock,
  User,
  Eye,
  EyeOff,
  MapPin,
  ArrowRight,
  AlertCircle,
  Sun,
  Moon,
} from 'lucide-react';
import { DblLogo } from '../components/scada/DblLogo.js';
import { OrbitLogo } from '../components/scada/OrbitLogo.js';
import { CardWaterWave } from '../components/scada/CardWaterWave.js';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!username.trim() || !password) {
      setErrorMessage('Please enter both username and password');
      return;
    }

    setLoading(true);
    const result = await login(username.trim(), password);
    setLoading(false);

    if (result.success) {
      navigate('/dashboard');
    } else {
      setErrorMessage(result.error || 'Invalid credentials');
    }
  };

  return (
    <div className="relative min-h-screen min-h-[100dvh] w-full overflow-x-hidden flex flex-col justify-between bg-slate-900 selection:bg-blue-500 selection:text-white">
      {/* Photorealistic Clean Background Scenery */}
      <div
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat pointer-events-none"
        style={{
          backgroundImage: "url('/assets/login_bg_sunset.jpg')",
        }}
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 z-0 pointer-events-none bg-slate-950/10 dark:bg-slate-950/55 transition-colors"
        aria-hidden="true"
      />

      {/* Top Masthead Header */}
      <header className="relative z-20 w-full flex items-center justify-between gap-2 px-3 py-3 sm:px-7 sm:py-5 shrink-0 safe-area-top">
        <div className="min-w-0 transition-transform hover:scale-[1.01]">
          <DblLogo variant="full" className="h-[34px] sm:h-[50px]" />
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="transition-transform hover:scale-[1.01]">
            <OrbitLogo className="h-[24px] sm:h-[38px]" />
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            aria-pressed={theme === 'dark'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/85 dark:bg-slate-900/85 backdrop-blur-sm border border-white/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-sm hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4.5 h-4.5 text-amber-400" />
            ) : (
              <Moon className="w-4.5 h-4.5 text-slate-700" />
            )}
          </button>
        </div>
      </header>

      {/* Main Centered Login Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-3 py-3 sm:py-6 safe-area-bottom">
        <div
          id="login-card"
          className="w-full max-w-[336px] sm:max-w-[356px] rounded-[24px] sm:rounded-[28px] shadow-[0_20px_50px_rgba(0,0,0,0.28)] border border-white dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md text-center overflow-hidden flex flex-col justify-between transition-colors duration-200"
        >
          <div className="px-5 pt-4 pb-2 flex flex-col items-center">
            {/* Centered DBL Swirl Logo & Company Title */}
            <div className="flex flex-col items-center justify-center">
              <img
                src="/assets/dbl_logo_swirl.png"
                alt="Dilip Buildcon Limited"
                className="w-[72px] h-[64px] sm:w-[82px] sm:h-[74px] object-contain mx-auto"
              />
              <span className="text-[12.5px] font-bold text-slate-950 dark:text-white tracking-[0.06em] uppercase mt-1 leading-tight font-serif block">
                DILIP BUILDCON LIMITED
              </span>
              <span className="text-[8px] font-bold text-slate-600 dark:text-slate-300 tracking-[0.18em] uppercase mt-0.5 leading-tight font-sans block">
                INFRASTRUCTURE & BEYOND
              </span>
              <span className="text-[9.5px] font-bold text-[#1e3a8a] dark:text-blue-300 tracking-wider uppercase mt-0.5 leading-tight font-sans block">
                MP JAL NIGAM
              </span>
            </div>

            {/* Blue Accent Divider Bar */}
            <div className="w-12 h-[2px] bg-[#1a66ff] dark:bg-blue-400 mx-auto my-2 rounded-full" />

            {/* Royal Blue SCADA Title */}
            <h1 className="text-[26px] sm:text-[28px] font-black text-[#1a66ff] dark:text-blue-400 tracking-wider leading-none">
              SCADA
            </h1>

            {/* Scheme Title */}
            <h2 className="text-[11px] font-bold text-[#1e40af] dark:text-blue-200 mt-1 leading-tight">
              OHT Monitoring WebSCADA · Augmentation of Water Supply Scheme
            </h2>

            {/* Location with Blue Map Pin */}
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold text-[#2563eb] dark:text-sky-300 mt-1">
              <MapPin className="w-3.5 h-3.5 text-[#2563eb] dark:text-sky-300 flex-shrink-0" aria-hidden="true" />
              <span>Gandhisagar Package, Dist. Neemuch (M.P.)</span>
            </div>

            {/* Error Alert Box */}
            {errorMessage && (
              <div
                id="login-error"
                role="alert"
                aria-live="assertive"
                className="w-full mt-2.5 p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 flex items-center gap-2 text-rose-700 dark:text-rose-200 text-xs font-medium text-left animate-shake"
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500 dark:text-rose-400" aria-hidden="true" />
                <span className="flex-1 leading-snug">{errorMessage}</span>
              </div>
            )}

            {/* Form Inputs */}
            <form onSubmit={handleSubmit} className="w-full mt-3 space-y-2.5" noValidate>
              {/* Username Input */}
              <div className="relative text-left">
                <label htmlFor="username-input" className="sr-only">
                  Operator Username
                </label>
                <User
                  className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  id="username-input"
                  name="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  autoComplete="username"
                  required
                  aria-invalid={Boolean(errorMessage)}
                  aria-describedby={errorMessage ? 'login-error' : undefined}
                  className="w-full min-h-[44px] h-11 pl-10 pr-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-400 text-sm sm:text-xs font-medium shadow-xs transition-all focus:bg-white dark:focus:bg-slate-800 focus:border-[#2563eb] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#2563eb]/20 outline-none"
                />
              </div>

              {/* Password Input */}
              <div className="relative text-left">
                <label htmlFor="password-input" className="sr-only">
                  Operator Password
                </label>
                <Lock
                  className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password-input"
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                  aria-invalid={Boolean(errorMessage)}
                  aria-describedby={errorMessage ? 'login-error' : undefined}
                  className="w-full min-h-[44px] h-11 pl-10 pr-12 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-400 text-sm sm:text-xs font-medium shadow-xs transition-all focus:bg-white dark:focus:bg-slate-800 focus:border-[#2563eb] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#2563eb]/20 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors rounded-r-2xl cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {/* Sign In Button (>= 44px height) */}
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] h-11 mt-1 rounded-full bg-gradient-to-r from-[#0062ff] to-[#0088ff] hover:from-[#0052cc] hover:to-[#007ae6] text-white font-bold text-sm sm:text-xs shadow-md shadow-blue-500/25 flex items-center justify-between pl-6 pr-1.5 transition-all active:scale-[0.99] disabled:opacity-75 cursor-pointer"
              >
                <span className="flex-1 text-center font-bold tracking-wide">
                  {loading ? 'Signing in...' : 'Sign In'}
                </span>
                <span
                  className="w-8 h-8 rounded-full bg-white flex items-center justify-center text-[#0062ff] shadow-xs flex-shrink-0"
                  aria-hidden="true"
                >
                  <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                </span>
              </button>
            </form>

            {/* Security Notice */}
            <div className="flex items-center justify-center gap-2 mt-3 mb-1 text-left">
              <svg className="w-4 h-4 flex-shrink-0 drop-shadow-xs" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 2L3 6v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V6l-9-4z" fill="#0062ff" />
                <path d="M9 12.5l2 2 4.5-4.5" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div>
                <p className="text-[10px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  Authorized personnel only (Read-Only SCADA)
                </p>
                <p className="text-[8.5px] font-medium text-slate-500 dark:text-slate-400 leading-tight">
                  Shared control-room session · Activities logged and monitored
                </p>
              </div>
            </div>
          </div>

          {/* Crystal Blue Water Wave Ribbon at Bottom */}
          <div className="w-full overflow-hidden pointer-events-none select-none leading-none" aria-hidden="true">
            <CardWaterWave />
          </div>
        </div>
      </main>
    </div>
  );
};
