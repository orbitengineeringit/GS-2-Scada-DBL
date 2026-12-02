import React from 'react';

export const AppFooter: React.FC = () => {
  return (
    <footer className="w-full border-t border-scada-border-light dark:border-scada-border-dark py-5 px-4 bg-white/60 dark:bg-scada-panel-dark/60 text-xs text-slate-600 dark:text-slate-300">
      <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-center sm:text-left">
          <p className="font-semibold text-scada-navy dark:text-slate-200">
            Dilip Buildcon Limited (DBL) — Gandhisagar Package
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            District Neemuch, Madhya Pradesh · 12 Overhead Tanks (OHT) Water WebSCADA
          </p>
        </div>

        <div className="flex flex-col items-center sm:items-end text-center sm:text-right text-[11px] text-slate-500 dark:text-slate-400">
          <span>Read-Only Supervisory Monitoring System</span>
          <span className="text-[10.5px] text-amber-700 dark:text-amber-400 mt-0.5 font-medium">
            Prototype Environment: HiveMQ 1883 · Private TLS Broker Required for Production
          </span>
        </div>
      </div>
    </footer>
  );
};
