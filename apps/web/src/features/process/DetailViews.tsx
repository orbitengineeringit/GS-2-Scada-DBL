import { Activity, TrendingUp, Clock3, Bell } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import './detailViews.css';

const views = [
  ['process', 'Process Mimic & Instrumentation', 'Mimic', Activity],
  ['trends', 'Realtime & Historical Trends', 'Trends', TrendingUp],
  ['history', 'Historical Records', 'Records', Clock3],
  ['alarms', 'Alarms', 'Alarms', Bell],
] as const;
type View = (typeof views)[number][0];
export function viewSuffix(panel: View) {
  return panel === 'process' ? '' : '?tab=' + panel;
}

// Use the URL for Back, bookmarks and switching between stations. Only a
// signal in the current asset's catalogue can be opened by a deep link.
export function useDetailView<Id extends string>(
  signals: readonly Id[],
  fallback: Id,
) {
  const [params, setParams] = useSearchParams();
  const panel =
    views.find(([id]) => id === params.get('tab'))?.[0] ?? 'process';
  const trend = signals.find((id) => id === params.get('signal')) ?? fallback;
  function setPanel(next: View, signal?: Id) {
    const target = new URLSearchParams();
    if (next !== 'process') target.set('tab', next);
    if (next === 'trends' && signal && signals.includes(signal))
      target.set('signal', signal);
    if (target.toString() !== params.toString()) setParams(target);
  }
  return { panel, trend, setPanel };
}

export function DetailViews({
  label,
  className = '',
  panel,
  setPanel,
}: {
  label: string;
  className?: string;
  panel: View;
  setPanel: (view: View) => void;
}) {
  return (
    <nav aria-label={label} className={'detail-views ' + className}>
      {views.map(([id, long, short, Icon]) => (
        <button
          key={id}
          type="button"
          aria-label={long}
          title={long}
          aria-pressed={id === panel}
          onClick={() => {
            if (id !== panel) setPanel(id);
          }}
        >
          <Icon size={17} aria-hidden />
          <span className="view-long">{long}</span>
          <span className="view-short">{short}</span>
        </button>
      ))}
    </nav>
  );
}
