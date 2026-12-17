import {
  usePlantScope,
  useAlarmBadge,
} from '../../features/process/usePlantScope.js';
import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { processSections } from './processSections.js';
import { Activity, LineChart, Bell, Clock } from 'lucide-react';

export const MobileNav: React.FC = () => {
  const scope = usePlantScope();
  const { count, description } = useAlarmBadge();
  const location = useLocation();
  const unack = count;

  const current = processSections.find(
    (section) => section.to === scope.plant,
  )!;
  const links = [
    { to: '/dashboard', label: 'Home', icon: <Activity className="w-5 h-5" /> },
    {
      to: current.to,
      label: current.label,
      icon: <current.icon className="w-5 h-5" />,
    },
    { to: '/trends', label: 'Trends', icon: <LineChart className="w-5 h-5" /> },
    {
      to: '/alarms',
      label: 'Alarms',
      icon: <Bell className="w-5 h-5" />,
      badge: unack,
    },
    { to: '/history', label: 'Reports', icon: <Clock className="w-5 h-5" /> },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-scada-panel-dark/95 backdrop-blur-md border-t border-scada-border-light dark:border-scada-border-dark px-1.5 pt-1 safe-area-bottom shadow-lg"
    >
      <div className="flex items-center justify-around gap-0.5 max-w-lg mx-auto">
        {links.map((link) => {
          const isMatch =
            location.pathname.startsWith(link.to + '/') ||
            location.pathname === link.to;
          return (
            <NavLink
              key={link.to}
              to={scope.link(link.to)}
              aria-label={
                link.badge !== undefined && link.badge > 0
                  ? `${link.label} (${link.badge} · ${description})`
                  : link.label
              }
              className={() =>
                `relative flex-1 flex flex-col items-center justify-center min-w-[44px] min-h-[48px] py-1 px-1 rounded-xl transition-colors ${
                  isMatch
                    ? 'text-scada-primary dark:text-scada-cyanGlow font-bold bg-sky-50/70 dark:bg-blue-950/40'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`
              }
            >
              {link.icon}
              <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-full">
                {link.label}
              </span>
              {link.badge !== undefined && link.badge > 0 && (
                <span className="absolute top-1 right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center leading-none">
                  {link.badge > 99 ? '99+' : link.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
};
