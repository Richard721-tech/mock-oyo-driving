// Line icons (24 x 24, drawn in the current text colour) for services and pages.
const PATHS = {
    licence: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5.4 16.3c.7-1.4 1.8-2.1 3.1-2.1s2.4.7 3.1 2.1"/><path d="M14.5 10h4M14.5 13.5h4"/>',
    renew: '<path d="M20 11.5A8 8 0 0 0 6.1 6.6L4 8.5"/><path d="M4 4.5v4h4"/><path d="M4 12.5a8 8 0 0 0 13.9 4.9l2.1-1.9"/><path d="M20 19.5v-4h-4"/>',
    car: '<path d="M3 15.5v-2.8c0-.6.3-1.1.8-1.4L6 10l1.8-3.1A2 2 0 0 1 9.5 6h5a2 2 0 0 1 1.7.9L18 10l2.2 1.3c.5.3.8.8.8 1.4v2.8"/><path d="M6 10h12"/><path d="M3 15.5h1.6M9.4 15.5h5.2M19.4 15.5H21"/><circle cx="7" cy="16" r="2.3"/><circle cx="17" cy="16" r="2.3"/>',
    truck: '<path d="M3 6.5h10.5V16H3z"/><path d="M13.5 9.5h3.9l3.1 3.4V16h-7"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
    wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6"/><path d="M3.3 10.6l6.2.9M14.5 11.5l6.2-.9M12 14.6V21"/>',
    fingerprint: '<path d="M12 11.5v3.2c0 1.7-.4 3.3-1.1 4.7"/><path d="M8.6 18.4c.6-1.1.9-2.3.9-3.6v-2.4a2.5 2.5 0 0 1 5 0v1.4"/><path d="M17.2 16.6c.2-.8.3-1.6.3-2.5v-1.7a5.5 5.5 0 0 0-11 0v2.4c0 .7-.1 1.3-.3 1.9"/><path d="M4.4 14.4c.1-.6.1-1.2.1-1.9V12a7.5 7.5 0 0 1 13.2-4.9"/><path d="M19.4 9.8c.1.6.1 1.4.1 2.2"/>',
    receipt: '<path d="M6 3.5h12v17l-2.4-1.5-1.9 1.5-1.7-1.3-1.7 1.3-1.9-1.5L6 20.5z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
    pen: '<path d="M4 20l1.1-4.6L15.6 4.9a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.6 18.9z"/><path d="M14 6.5l3.5 3.5"/><path d="M13 20h7"/>',
    passport: '<rect x="5" y="3" width="14" height="18" rx="2.2"/><circle cx="12" cy="10.5" r="3.6"/><path d="M8.4 10.5h7.2"/><path d="M12 6.9c.9 1 1.3 2.2 1.3 3.6s-.4 2.6-1.3 3.6c-.9-1-1.3-2.2-1.3-3.6s.4-2.6 1.3-3.6z"/><path d="M9 17.5h6"/>',
    land: '<path d="M3.5 10.5L12 4l8.5 6.5"/><path d="M5.5 9v11h13V9"/><path d="M10 20v-5.5h4V20"/>',
    document: '<path d="M14 3H7.2A2.2 2.2 0 0 0 5 5.2v13.6A2.2 2.2 0 0 0 7.2 21h9.6a2.2 2.2 0 0 0 2.2-2.2V8z"/><path d="M14 3v5h5"/><path d="M8.5 12.5h7M8.5 16h4.5"/>',
    clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.2"/><path d="M9.5 3h5v3h-5z"/><path d="M8.8 13.3l2.2 2.2 4.4-4.6"/>',
    sign: '<path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.6 13.2a2 2 0 0 1-1.7 3H4.4a2 2 0 0 1-1.7-3z"/><path d="M12 9.5v4.2M12 16.8h.01"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8.2 12.4l2.6 2.6 5-5.2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    shield: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.4-7.5 9.5-4.3-1.1-7.5-4.9-7.5-9.5V6z"/><path d="M8.8 12.2l2.2 2.2 4.2-4.4"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    phone: '<path d="M5 4h3.5l1.8 4.4-2.2 1.4a11 11 0 0 0 6.1 6.1l1.4-2.2 4.4 1.8V19a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z"/>',
    send: '<path d="M21 3L10.2 13.8"/><path d="M21 3l-6.6 18-4.2-7.2L3 9.6z"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8h.01"/>',
};

/** An icon as SVG markup. */
export function icon(name, cls = "ico") {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] ?? PATHS.document}</svg>`;
}

// Each built-in service has its own icon; a service added on the admin page gets
// the icon of its group.
const BY_ID = {
    "fresh-licence-3yr": "licence", "fresh-licence-5yr": "licence",
    "renew-licence-3yr": "renew", "renew-licence-5yr": "renew",
    "vehicle-papers": "car", "driving-school": "wheel", "nin-print": "fingerprint",
    "tax-clearance": "receipt", "change-of-name": "pen", "passport": "passport", "land-documents": "land",
};
const BY_CATEGORY = { licence: "licence", vehicle: "car", papers: "document" };

/** The icon for a service, inside its rounded tile. */
export function serviceIcon(s) {
    return `<span class="svc-icon">${icon(BY_ID[s.id] ?? BY_CATEGORY[s.category] ?? "document", "")}</span>`;
}

/** The brand mark: a tick in a green tile. */
export const brandMark = (cls = "brand-mark") =>
    `<span class="${cls}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.8l4 4L18.2 8"/></svg></span>`;
