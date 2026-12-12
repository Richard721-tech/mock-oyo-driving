// Counts a visit to this page (the admin page shows the numbers).
// The page name comes from <body data-page="...">.
import { trackVisit } from "./data.js";
const page = document.body.dataset.page;
if (page) trackVisit(page).catch(() => { /* counting must never break a page */ });
