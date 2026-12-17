import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, Search } from 'lucide-react';
import './scadaSelect.css';

type Props = Omit<ComponentPropsWithoutRef<'select'>, 'multiple' | 'size'>;
type Item = { value: string; text: string; group: string };
function optionsOf(select: HTMLSelectElement): Item[] {
  return Array.from(select.options)
    .filter((option) => !option.matches(':disabled') && !option.hidden)
    .map((option) => ({
      text: option.label,
      value: option.value,
      group: option.closest('optgroup')?.label ?? '',
    }));
}

// Keep the form control, labels and existing change handlers. Render only the
// open choices in a portal so tables, drawers and mimic panels cannot clip them.
export function ScadaSelect({ className = '', ...props }: Props) {
  const id = useId();
  const trigger = useRef<HTMLSelectElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [filter, setFilter] = useState('');
  const [index, setIndex] = useState(0);
  const open = items !== null;
  const searchable = (items?.length ?? 0) >= 9;
  const term = filter.trim().toLowerCase();
  const choices = term
    ? items?.filter((item) =>
        (item.group + ' ' + item.text + ' ' + item.value)
          .toLowerCase()
          .includes(term),
      )
    : items;
  const active = choices?.[index] ? id + '-' + index : undefined;
  const select = trigger.current;

  function show(term = '') {
    const control = trigger.current!;
    const all = optionsOf(control);
    setItems(all);
    setFilter(all.length >= 9 ? term : '');
    setIndex(
      term
        ? all.length >= 9
          ? 0
          : Math.max(
              0,
              all.findIndex((item) =>
                item.text.toLowerCase().startsWith(term.toLowerCase()),
              ),
            )
        : Math.max(
            0,
            all.findIndex((item) => item.value === control.value),
          ),
    );
    control.focus({ preventScroll: true });
  }
  function close(restore = true) {
    setItems(null);
    if (restore) trigger.current?.focus({ preventScroll: true });
  }
  function choose(item: Item) {
    const control = trigger.current!;
    close();
    if (
      control.value === item.value ||
      !optionsOf(control).some((o) => o.value === item.value)
    )
      return;
    control.value = item.value;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function keys(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    const typing = e.target === search.current;
    const letter =
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key !== ' ';
    if (!open) {
      if (
        !['Enter', ' ', 'ArrowDown', 'ArrowUp', 'F4'].includes(e.key) &&
        !letter
      )
        return;
      e.preventDefault();
      show(letter ? e.key : '');
      return;
    }
    if (e.key === 'Tab') {
      close();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Enter' || (e.key === ' ' && !typing)) {
      e.preventDefault();
      const item = choices?.[index];
      if (item) choose(item);
      return;
    }
    if (letter && !typing) {
      e.preventDefault();
      if (searchable) {
        search.current?.focus();
        setFilter(filter + e.key);
        setIndex(0);
      } else {
        const match = items.findIndex((item) =>
          item.text.toLowerCase().startsWith(e.key.toLowerCase()),
        );
        if (match >= 0) setIndex(match);
      }
      return;
    }
    const last = (choices?.length ?? 0) - 1;
    if (typing && ['Home', 'End'].includes(e.key)) return;
    const moves: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: last,
      PageDown: index + 6,
      PageUp: index - 6,
    };
    if (Object.hasOwn(moves, e.key)) {
      e.preventDefault();
      setIndex(Math.max(0, Math.min(last, moves[e.key])));
    }
  }

  useLayoutEffect(() => {
    const menu = popover.current;
    if (!open || !menu || !select) return;
    const viewport = window.visualViewport;
    const bottomNav = document.querySelector(
      'nav[aria-label="Mobile bottom navigation"]',
    );
    const needsSearch = search.current;

    function place() {
      const rect = select!.getBoundingClientRect();
      const x = viewport?.offsetLeft ?? 0,
        y = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? window.innerWidth,
        height = viewport?.height ?? window.innerHeight;
      const nav = bottomNav?.getBoundingClientRect();
      const bottom =
        Math.min(y + height, nav?.height ? nav.top : Infinity) - 10;
      const below = bottom - rect.bottom - 6,
        above = rect.top - y - 16;
      const flip =
        below < Math.min(340, menu!.scrollHeight + 12) && above > below;
      const available = Math.max(above, below);
      const floating = available < 160 || rect.bottom > bottom || rect.top < y;
      const w = Math.min(
        width - 20,
        Math.max(rect.width, searchable ? 288 : 184),
      );
      const room = Math.min(
        390,
        floating ? bottom - y - 10 : flip ? above : below,
      );
      // Avoid a half-visible last row in a plain list. Grouped rows can wrap.
      const row = menu!.querySelector<HTMLElement>('[role="option"]');
      const step = row ? row.offsetHeight + 1 : 0;
      const chrome = 14 + (needsSearch ? needsSearch.offsetHeight + 8 : 0);
      const h =
        step && room > chrome + step && !menu!.querySelector('.scada-group')
          ? chrome + Math.floor((room - chrome) / step) * step
          : room;
      menu!.dataset.side = flip ? 'top' : 'bottom';
      Object.assign(menu!.style, {
        width: w + 'px',
        maxHeight: h + 'px',
        left: Math.max(x + 10, Math.min(rect.left, x + width - w - 10)) + 'px',
        top: (floating ? y + 10 : flip ? rect.top - 6 : rect.bottom + 6) + 'px',
      });
      menu!.style.transform = flip && !floating ? 'translateY(-100%)' : 'none';
    }
    function outside(e: Event) {
      if (
        e.target instanceof Node &&
        !menu!.contains(e.target) &&
        !select!.contains(e.target)
      )
        close(false);
    }
    function scroll(e: Event) {
      if (e.target instanceof Node && menu!.contains(e.target)) return;
      const rect = select!.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) close(false);
      else place();
    }
    place();
    if (!matchMedia('(pointer: coarse)').matches || needsSearch?.value)
      needsSearch?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', place);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [open, select, searchable]);
  useLayoutEffect(() => {
    if (active)
      document.getElementById(active)?.scrollIntoView({ block: 'nearest' });
  }, [active, filter]);

  return (
    <>
      <select
        {...props}
        ref={trigger}
        className={'scada-select ' + className}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={active}
        onMouseDown={(e) => {
          if (e.button === 0) e.preventDefault();
        }}
        onClick={(e) => {
          e.preventDefault();
          if (open) close();
          else show();
        }}
        onKeyDown={keys}
      />
      {select &&
        choices &&
        createPortal(
          <div
            className="scada-options"
            ref={popover}
            onKeyDown={keys}
            onClick={(e) => e.stopPropagation()}
          >
            {searchable && (
              <div className="scada-search">
                <Search size={17} aria-hidden />
                <input
                  type="search"
                  autoComplete="off"
                  ref={search}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={id}
                  aria-autocomplete="list"
                  aria-activedescendant={active}
                  aria-label="Search options"
                  placeholder="Search"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setIndex(0);
                  }}
                />
                <span aria-live="polite">{choices.length}</span>
              </div>
            )}
            <div
              className="scada-list"
              id={id}
              role="listbox"
              aria-label={
                props['aria-label'] ??
                select.labels?.[0]?.firstChild?.textContent?.trim() ??
                'Options'
              }
            >
              {choices.map((item, i) => (
                <div key={item.value} role="presentation">
                  {item.group && item.group !== choices[i - 1]?.group && (
                    <div className="scada-group">{item.group}</div>
                  )}
                  <div
                    id={id + '-' + i}
                    role="option"
                    aria-selected={select.value === item.value}
                    data-active={i === index}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(item)}
                  >
                    {item.text}
                    {select.value === item.value && (
                      <Check size={17} strokeWidth={2.5} aria-hidden />
                    )}
                  </div>
                </div>
              ))}
              {!choices.length && <p role="status">No matching options</p>}
            </div>
          </div>,
          select.closest('dialog[open]') ??
            document.fullscreenElement ??
            document.body,
        )}
    </>
  );
}
