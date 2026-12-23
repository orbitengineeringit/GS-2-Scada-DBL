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
    // A two-row WTP toolbar can change height in phone landscape too.
    const fitViewport = window.matchMedia(
      scene.classList.contains('wtp-overview-fit')
        ? '(min-width: 901px), (max-height: 480px)'
        : '(min-width: 901px)',
    );
    const measure = () => {
      if (!fitViewport.matches) return;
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
    // Only the preceding toolbars determine the top edge. Skip layout of the
    // large SVG subtree until its final available height is known, before paint.
    if (fitViewport.matches) {
      const visibility = scene.style.contentVisibility;
      scene.style.contentVisibility = 'hidden';
      measure();
      scene.style.contentVisibility = visibility;
    }
    fitViewport.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    document.addEventListener('fullscreenchange', measure);
    return () => {
      observer.disconnect();
      fitViewport.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
      document.removeEventListener('fullscreenchange', measure);
      scene.style.removeProperty('--mimic-room');
    };
  }, [ref, enabled, expanded, bannerVisible]);
}
