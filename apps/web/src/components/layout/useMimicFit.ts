import { useEffect, useLayoutEffect, type RefObject } from 'react';

export const useBrowserLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Measure the actual toolbar stack, including wrapped rows and status banners.
// Use document coordinates so scrolling down to the readings never enlarges the scene.
export function useMimicFit(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  expanded = false,
  bannerVisible = false,
) {
  useBrowserLayoutEffect(() => {
    const scene = ref.current;
    if (!scene || !enabled) return;
    const measure = () => {
      const top =
        scene.getBoundingClientRect().top +
        (expanded
          ? (scene.closest('.intake-page')?.scrollTop ?? 0)
          : window.scrollY);
      scene.style.setProperty(
        '--mimic-room',
        'calc(100dvh - ' + Math.ceil(top) + 'px)',
      );
    };
    const observer = new ResizeObserver(measure);
    // Observe preceding blocks only. The scene's own size depends on the measurement.
    for (
      let node: Element | null = scene;
      node && node !== document.body;
      node = node.parentElement
    ) {
      for (
        let sibling = node.previousElementSibling;
        sibling;
        sibling = sibling.previousElementSibling
      ) {
        observer.observe(sibling);
      }
    }
    measure();
    window.addEventListener('resize', measure);
    document.addEventListener('fullscreenchange', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('fullscreenchange', measure);
      scene.style.removeProperty('--mimic-room');
    };
  }, [ref, enabled, expanded, bannerVisible]);
}
