/**
 * GitHub Pages has no server, so `npm run build:pages` leaves the AI out: nothing is asked for and nothing is sent.
 * `npm run build`, for a host that also runs server/, keeps it.
 */
export const AI_ON = import.meta.env.MODE !== 'pages';
