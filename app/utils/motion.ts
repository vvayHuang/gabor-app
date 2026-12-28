// True when the system asks for less motion (iOS: Settings > Accessibility > Motion > Reduce Motion)
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
