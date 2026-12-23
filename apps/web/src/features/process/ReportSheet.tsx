import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type Section = { id: string; title: string; label: string };

export function ReportSections({
  sections,
  active,
  onSelect,
}: {
  sections: readonly Section[];
  active: string;
  onSelect: (id: string) => void;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [[left, right], setEdges] = useState([false, false]);
  // Global and embedded reports have different navigation above and below
  // them. Reserve space for the tabs without measuring on every data sample.
  useLayoutEffect(() => {
    const strip = rail.current!.parentElement!;
    const sheet = strip.closest<HTMLElement>('.report-sheet');
    if (!sheet) return;
    const nav = document.querySelector(
      'nav[aria-label="Mobile bottom navigation"]',
    );
    let frame = 0;
    function fit() {
      const grid = sheet!.querySelector('.report-grid,.report-message');
      if (!grid) return;
      const bottom = strip.getBoundingClientRect().bottom + window.scrollY;
      const room =
        window.innerHeight - (nav?.getBoundingClientRect().height ?? 0) - 15;
      const height = Math.max(
        170,
        Math.floor(room - bottom + grid.getBoundingClientRect().height),
      );
      sheet!.style.setProperty('--grid-height', height + 'px');
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(sheet);
    if (nav) observer.observe(nav);
    window.addEventListener('resize', schedule);
    fit();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      sheet.style.removeProperty('--grid-height');
    };
  }, []);
  useLayoutEffect(() => {
    const el = rail.current!;
    const update = () =>
      setEdges([
        el.scrollLeft > 1,
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      ]);
    // Scroll the strip only. scrollIntoView would also pull the page down.
    const reveal = () => {
      const selected = el.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (selected) {
        const x = selected.offsetLeft;
        if (
          x < el.scrollLeft ||
          x + selected.offsetWidth > el.scrollLeft + el.clientWidth
        )
          el.scrollLeft = x - (el.clientWidth - selected.offsetWidth) / 2;
      }
      update();
    };
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(el);
    el.addEventListener('scroll', update);
    return () => {
      resize.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, [active, sections.length]);

  function move(direction: number) {
    const el = rail.current!;
    el.scrollBy({ left: direction * el.clientWidth * 0.8 });
  }

  return (
    <div className="report-sections">
      <button
        type="button"
        aria-label="Scroll sections left"
        disabled={!left}
        onClick={() => move(-1)}
      >
        <ChevronLeft size={18} />
      </button>
      <div
        ref={rail}
        role="group"
        aria-label="Report sections"
        onKeyDown={(event) => {
          const buttons = Array.from(
            event.currentTarget.querySelectorAll('button'),
          );
          const current = buttons.indexOf(event.target as HTMLButtonElement);
          const index = {
            ArrowLeft: current - 1,
            ArrowRight: current + 1,
            Home: 0,
            End: buttons.length - 1,
          }[event.key];
          if (index === undefined) return;
          event.preventDefault();
          buttons[(index + buttons.length) % buttons.length].focus();
        }}
      >
        {sections.map(({ id, label, title }) => (
          <button
            key={id}
            type="button"
            title={title}
            aria-pressed={active === id}
            onClick={() => onSelect(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        type="button"
        aria-label="Scroll sections right"
        disabled={!right}
        onClick={() => move(1)}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}
