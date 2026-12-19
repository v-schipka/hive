/* Inline SVG icons (stroke style). Static strings only, never built from user text. */
(function () {
  const wrap = (d) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  window.Icons = {
    link: wrap('<path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.7-1.7"/>'),
    text: wrap('<path d="M5 6h14M12 6v13M9 19h6"/>'),
    wand: wrap('<path d="M4 20L15 9"/><path d="M17 3l.9 2.1L20 6l-2.1.9L17 9l-.9-2.1L14 6l2.1-.9z"/><path d="M7 4v3M5.5 5.5h3"/>'),
    copy: wrap('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>'),
    edit: wrap('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
    trash: wrap('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
    down: wrap('<path d="M6 9l6 6 6-6"/>'),
    up: wrap('<path d="M6 15l6-6 6 6"/>'),
    check: wrap('<path d="M5 12l5 5 9-10"/>'),
    move: wrap('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
    image: wrap('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>'),
    close: wrap('<path d="M6 6l12 12M18 6L6 18"/>'),
    sliders: wrap('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
    bell: wrap('<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21a2 2 0 0 0 4 0"/>'),
    pause: wrap('<path d="M9 5v14M15 5v14"/>'),
    play: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor;stroke:none;width:14px;height:14px"><path d="M8 5l11 7-11 7z"/></svg>',
    folder: wrap('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    moon: wrap('<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>'),
    sun: wrap('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>'),
    plus: wrap('<path d="M12 5v14M5 12h14"/>'),
    info: wrap('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
    cancer: wrap('<path d="M4.56 4.91 L8.81 7.81"/><path d="M10.79 10.27 L10.83 10.36"/><path d="M11.93 14.38 L12.44 17.93"/><path d="M13.54 13.16 L19.39 15.77"/><path class="star" d="M2.50 1.60 L3.00 2.81 L4.31 2.91 L3.31 3.76 L3.62 5.04 L2.50 4.36 L1.38 5.04 L1.69 3.76 L0.69 2.91 L2.00 2.81 Z"/><path class="star" d="M10.17 7.69 L10.45 8.36 L11.17 8.41 L10.62 8.88 L10.79 9.59 L10.17 9.21 L9.55 9.59 L9.72 8.88 L9.17 8.41 L9.89 8.36 Z"/><path class="star" d="M11.63 10.80 L12.02 11.76 L13.05 11.84 L12.27 12.51 L12.51 13.52 L11.63 12.98 L10.74 13.52 L10.98 12.51 L10.20 11.84 L11.23 11.76 Z"/><path class="star" d="M12.71 18.51 L13.05 19.33 L13.94 19.41 L13.26 19.99 L13.47 20.86 L12.71 20.39 L11.94 20.86 L12.15 19.99 L11.47 19.41 L12.36 19.33 Z"/><path class="star" d="M21.67 14.88 L22.17 16.09 L23.48 16.20 L22.48 17.05 L22.79 18.32 L21.67 17.64 L20.55 18.32 L20.86 17.05 L19.86 16.20 L21.17 16.09 Z"/>'),
    stretch: wrap('<circle cx="12" cy="4.5" r="1.8"/><path d="M12 7.5v6.5M12 14l-3 6.5M12 14l3 6.5M4.5 4l4.5 4.5M19.5 4L15 8.5"/>'),
    coffee: wrap('<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8 3.5c-.8 1 .8 1.5 0 2.5M12 3.5c-.8 1 .8 1.5 0 2.5"/>'),
    lock: '<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="#6C757D" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Locked"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/></svg>'
  };
})();
