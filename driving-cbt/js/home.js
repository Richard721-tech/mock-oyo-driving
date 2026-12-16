// The home page: the service boxes get their live prices, and a signed-in person is
// greeted. The boxes are already in the page, so nothing waits for this script.
import { loadPrices } from "./data.js";
import { watchUser } from "./ui.js";
import { serviceCard, activeServices } from "./service-card.js";

const grid = document.getElementById("home-services");
loadPrices()
    .then((prices) => { grid.innerHTML = activeServices(prices).map((s) => serviceCard(s)).join(""); })
    .finally(() => grid.removeAttribute("aria-busy"));

watchUser((user) => {
    const first = (user?.displayName || "").trim().split(/\s+/)[0];
    document.getElementById("hero-hello-name").textContent = first ? `Welcome back, ${first}.` : "Welcome back.";
    document.getElementById("hero-hello").hidden = !user;
});
