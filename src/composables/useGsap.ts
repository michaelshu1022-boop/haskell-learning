import { onMounted, onUnmounted, type Ref } from 'vue';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export interface GsapMotionConditions {
  isDesktop: boolean;
  isMobile: boolean;
  reduceMotion: boolean;
}

export type GsapSetupCallback = (
  ctx: {
    gsap: typeof gsap;
    ScrollTrigger: typeof ScrollTrigger;
    conditions: GsapMotionConditions;
  }
) => void | (() => void);

/**
 * Vue 3 composable wrapping gsap.matchMedia() with automatic scoping
 * and guaranteed revert() cleanup on unmount.
 */
export function useGsap(
  scopeRef: Ref<HTMLElement | null>,
  setup: GsapSetupCallback
) {
  let mm: gsap.MatchMedia | null = null;

  const init = () => {
    mm?.revert();
    mm = null;
    if (!scopeRef.value) return;

    mm = gsap.matchMedia();
    mm.add(
      {
        isDesktop: '(min-width: 768px)',
        isMobile: '(max-width: 767px)',
        reduceMotion: '(prefers-reduced-motion: reduce)',
      },
      (context) => {
        const raw = (context.conditions ?? {}) as Partial<GsapMotionConditions>;
        const conditions: GsapMotionConditions = {
          isDesktop: Boolean(raw.isDesktop),
          isMobile: Boolean(raw.isMobile),
          reduceMotion: Boolean(raw.reduceMotion),
        };
        return setup({ gsap, ScrollTrigger, conditions });
      },
      scopeRef.value
    );
  };

  const refresh = (safe?: boolean) => {
    if (typeof window === 'undefined') return;
    ScrollTrigger.refresh(safe);
  };

  onMounted(() => {
    init();
  });

  onUnmounted(() => {
    mm?.revert();
    mm = null;
  });

  return {
    gsap,
    ScrollTrigger,
    refresh,
    reinit: init,
  };
}
