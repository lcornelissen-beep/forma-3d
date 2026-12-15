import type { ReactNode } from 'react';

const Svg = ({ children }: { children: ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const Icon = {
  select: () => <Svg><path d="M5 3l14 8-6 1.6L10 19z" /></Svg>,
  line: () => <Svg><path d="M4 18L10 8l5 6 5-9" /><circle cx="4" cy="18" r="1.2" /><circle cx="20" cy="5" r="1.2" /></Svg>,
  arc: () => <Svg><path d="M4 18a9 9 0 0116 -6" /><circle cx="4" cy="18" r="1.2" /><circle cx="20" cy="12" r="1.2" /></Svg>,
  circle: () => <Svg><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="0.8" /></Svg>,
  offset: () => <Svg><rect x="7" y="8" width="10" height="8" rx="1" /><rect x="3" y="4" width="18" height="16" rx="3" strokeDasharray="3 2" /></Svg>,
  rect: () => <Svg><rect x="4" y="6" width="16" height="12" rx="1" /></Svg>,
  pushpull: () => <Svg><path d="M4 14l8 4 8-4M4 14l8-4 8 4" /><path d="M12 10V3M9 6l3-3 3 3" /></Svg>,
  fillet: () => <Svg><path d="M4 20V11a7 7 0 017-7h9" /><path d="M4 20h16V4" strokeDasharray="2 2" /></Svg>,
  shell: () => <Svg><path d="M4 7v12h16V7" /><path d="M7 7v9h10V7" /></Svg>,
  mirror: () => <Svg><path d="M12 3v18" strokeDasharray="2 2" /><path d="M9 6L4 18h5zM15 6l5 12h-5z" /></Svg>,
  pattern: () => <Svg><rect x="3" y="9" width="5" height="6" rx="1" /><rect x="10" y="9" width="5" height="6" rx="1" /><rect x="17" y="9" width="4" height="6" rx="1" /></Svg>,
  circular: () => <Svg><circle cx="12" cy="12" r="7" strokeDasharray="2 3" /><circle cx="12" cy="5" r="2" /><circle cx="18" cy="15.5" r="2" /><circle cx="6" cy="15.5" r="2" /></Svg>,
  eye: () => <Svg><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Svg>,
  eyeOff: () => <Svg><path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.2M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6" /></Svg>,
  lock: () => <Svg><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></Svg>,
  unlock: () => <Svg><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 017.5-2" /></Svg>,
  wall: () => <Svg><path d="M3 18V8l6-3 12 4v10l-6 2z" /><path d="M9 5v13M15 9v12M3 8l12 4 6-3" /></Svg>,
  door: () => <Svg><path d="M5 21V4h10v17" /><path d="M3 21h18" /><circle cx="12" cy="13" r="0.8" /></Svg>,
  window: () => <Svg><rect x="4" y="5" width="16" height="14" rx="1" /><path d="M12 5v14M4 12h16" /></Svg>,
  slab: () => <Svg><path d="M2 14l10-5 10 5-10 5z" /><path d="M2 14v2l10 5 10-5v-2" /></Svg>,
  photo: () => <Svg><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /><path d="M19 3l.5 1.5L21 5l-1.5.5L19 7l-.5-1.5L17 5l1.5-.5z" /></Svg>,
  revolve: () => <Svg><path d="M12 3v18" strokeDasharray="2 2" /><ellipse cx="12" cy="6" rx="6" ry="2" /><path d="M6 6c0 5 3 6 3 9s-1 3-1 4M18 6c0 5-3 6-3 9s1 3 1 4" /><ellipse cx="12" cy="19" rx="4" ry="1.5" /></Svg>,
  loft: () => <Svg><rect x="4" y="16" width="16" height="5" rx="1" /><circle cx="12" cy="5" r="3" /><path d="M4 16L9 5M20 16L15 5" /></Svg>,
  spline: () => <Svg><path d="M3 17c3-9 6-9 9-5s6 4 9-5" /><circle cx="3" cy="17" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="21" cy="7" r="1.2" /></Svg>,
  sweep: () => <Svg><path d="M4 18c4 0 6-2 8-6s4-6 8-6" strokeWidth="4" strokeOpacity="0.35" /><path d="M4 18c4 0 6-2 8-6s4-6 8-6" /><circle cx="4" cy="18" r="2.5" /></Svg>,
  subd: () => <Svg><rect x="4" y="4" width="16" height="16" rx="1" strokeDasharray="2 2" /><rect x="6" y="6" width="12" height="12" rx="5" /></Svg>,
  zebra: () => <Svg><circle cx="12" cy="12" r="8" /><path d="M6 7c4 1 8 1 12 0M4.5 11c5 1.5 10 1.5 15 0M4.5 15c5 1.5 10 1.5 15 0M7 18.5c3.5 1 6.5 1 10 0" /></Svg>,
  section: () => <Svg><path d="M4 7l8-4 8 4v10l-8 4-8-4z" /><path d="M2 12h20" strokeDasharray="3 2" /></Svg>,
  roof: () => <Svg><path d="M2 12L12 4l10 8" /><path d="M5 10v10h14V10" /></Svg>,
  stair: () => <Svg><path d="M3 20h4v-4h4v-4h4V8h4V4h2" /><path d="M3 20h18" /></Svg>,
  plan: () => <Svg><rect x="3" y="3" width="18" height="18" rx="1" /><path d="M3 12h7v9M14 3v6h7" /><path d="M10 12a4 4 0 014 4" strokeDasharray="2 2" /></Svg>,
  boolean: () => <Svg><rect x="3" y="3" width="12" height="12" rx="1" /><circle cx="15" cy="15" r="6" /></Svg>,
  undo: () => <Svg><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></Svg>,
  redo: () => <Svg><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 000 12h3" /></Svg>,
  search: () => <Svg><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Svg>,
  sun: () => <Svg><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Svg>,
  moon: () => <Svg><path d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z" /></Svg>,
  help: () => <Svg><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 015 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01" /></Svg>,
  trash: () => <Svg><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></Svg>,
  warn: () => <Svg><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18h.01" /></Svg>,
  fit: () => <Svg><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></Svg>,
  cube: () => <Svg><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" /></Svg>,
  save: () => <Svg><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></Svg>,
  open: () => <Svg><path d="M3 7h6l2 2h10v10H3z" /></Svg>,
};
