import { Link } from 'react-router-dom';
import { processSections } from '../components/layout/processSections.js';

export function PlannedProcessPage({ path }: { path: '/wtp' | '/ips' }) {
  const section = processSections.find((item) => item.to === path)!;
  return (
    <section className="mx-auto mt-8 max-w-lg rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
      <section.icon className="mb-4 h-9 w-9 text-blue-600 dark:text-blue-400" aria-hidden />
      <h1 className="text-2xl font-bold">{section.title}</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-300">Process view planned</p>
      <Link to="/dashboard" className="mt-4 inline-flex min-h-[44px] items-center font-semibold text-blue-700 dark:text-blue-300">
        Back to dashboard
      </Link>
    </section>
  );
}
