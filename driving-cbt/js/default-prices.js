// The starting price table. The live prices are kept in the database and edited on
// the admin page; this list is only used the very first time (and by the tests).
// Amounts in naira. null = not filled in yet ("to be confirmed").
export const DEFAULT_PRICES = {
    checkedOn: "2026-12-12",
    services: [
        {
            id: "fresh-licence-3yr", category: "licence", order: 1, active: true, kind: "stages",
            title: "New driver's licence (3 years)",
            summary: "For first-timers: we enrol you in a driving school, get your learner's permit, book your VIO CBT test and process your licence.",
            cap: null,
            stages: [
                { name: "Stage 1: Enrolment", when: "Pay to start", items: [
                    { label: "Driving school (about 26 working days)", amount: 10000, type: "third" },
                    { label: "Learner's permit", amount: 1000, type: "official" },
                    { label: "Our service fee", amount: 4000, type: "service" },
                ] },
                { name: "Stage 2: Test and licence", when: "When your driving school certificate is ready", items: [
                    { label: "VIO CBT test", amount: 5800, type: "official" },
                    { label: "Driver's licence (3 years)", amount: 17000, type: "official" },
                    { label: "Our service fee", amount: 6700, type: "service" },
                ] },
            ],
            addons: [],
            steps: ["Request received", "Stage 1 paid", "Enrolled in driving school", "Driving school certificate ready", "Stage 2 paid", "CBT test done", "Licence captured", "Licence ready for collection"],
        },
        {
            id: "fresh-licence-5yr", category: "licence", order: 2, active: true, kind: "stages",
            title: "New driver's licence (5 years)",
            summary: "The same as the 3-year licence, valid for 5 years.",
            cap: null,
            stages: [
                { name: "Stage 1: Enrolment", when: "Pay to start", items: [
                    { label: "Driving school (about 26 working days)", amount: 10000, type: "third" },
                    { label: "Learner's permit", amount: 1000, type: "official" },
                    { label: "Our service fee", amount: 4000, type: "service" },
                ] },
                { name: "Stage 2: Test and licence", when: "When your driving school certificate is ready", items: [
                    { label: "VIO CBT test", amount: 5800, type: "official" },
                    { label: "Driver's licence (5 years)", amount: 22500, type: "official" },
                    { label: "Our service fee", amount: 6700, type: "service" },
                ] },
            ],
            addons: [],
            steps: ["Request received", "Stage 1 paid", "Enrolled in driving school", "Driving school certificate ready", "Stage 2 paid", "CBT test done", "Licence captured", "Licence ready for collection"],
        },
        {
            id: "renew-licence-3yr", category: "licence", order: 3, active: true, kind: "stages",
            title: "Driver's licence renewal (3 years)",
            summary: "Renew your licence for 3 years. Tick fresh capture if your photo and fingerprints must be taken again.",
            cap: 25000,
            stages: [
                { name: "Renewal", when: "Pay to start", items: [
                    { label: "Driver's licence renewal (3 years)", amount: 17000, type: "official" },
                    { label: "Our service fee", amount: 5000, type: "service" },
                ] },
            ],
            addons: [
                { id: "capture", label: "Fresh capture (photo and fingerprints)", items: [
                    { label: "Capture fee", amount: 1000, type: "official" },
                    { label: "Capture handling", amount: 2000, type: "service" },
                ] },
            ],
            steps: ["Request received", "Payment received", "Renewal submitted", "Capture done (if needed)", "Licence ready for collection"],
        },
        {
            id: "renew-licence-5yr", category: "licence", order: 4, active: true, kind: "stages",
            title: "Driver's licence renewal (5 years)",
            summary: "Renew your licence for 5 years. Tick fresh capture if your photo and fingerprints must be taken again.",
            cap: null,
            stages: [
                { name: "Renewal", when: "Pay to start", items: [
                    { label: "Driver's licence renewal (5 years)", amount: 22500, type: "official" },
                    { label: "Our service fee", amount: 5000, type: "service" },
                ] },
            ],
            addons: [
                { id: "capture", label: "Fresh capture (photo and fingerprints)", items: [
                    { label: "Capture fee", amount: 1000, type: "official" },
                    { label: "Capture handling", amount: 2000, type: "service" },
                ] },
            ],
            steps: ["Request received", "Payment received", "Renewal submitted", "Capture done (if needed)", "Licence ready for collection"],
        },
        {
            id: "vehicle-papers", category: "vehicle", order: 5, active: true, kind: "matrix",
            title: "Vehicle papers renewal",
            summary: "Vehicle licence, road worthiness, insurance and more. The price depends on your vehicle type and engine size.",
            rows: [
                { id: "private-small", label: "Private car, engine up to 1.6 litres" },
                { id: "private-mid", label: "Private car, engine 1.7 to 2.0 litres" },
                { id: "private-large", label: "Private car, engine 2.1 to 3.0 litres" },
                { id: "private-xl", label: "Private car or SUV, engine above 3.0 litres" },
                { id: "commercial-car", label: "Commercial car (taxi)" },
                { id: "commercial-bus", label: "Commercial bus" },
                { id: "truck", label: "Truck or lorry" },
                { id: "motorcycle", label: "Motorcycle" },
                { id: "tricycle", label: "Tricycle (keke)" },
            ],
            columns: [
                { id: "vehicle-licence", label: "Vehicle licence" },
                // One payment covers both: paying for road worthiness includes proof of ownership.
                { id: "roadworthiness", label: "Road worthiness and proof of ownership" },
                { id: "insurance", label: "Third-party insurance" },
                { id: "hackney", label: "Hackney permit (commercial only)" },
            ],
            cells: {},
            serviceFee: null,
            steps: ["Request received", "Price confirmed", "Payment received", "Papers being processed", "Papers ready"],
        },
        { id: "nin-print", category: "papers", order: 6, active: true, kind: "quote", title: "NIN slip printing", summary: "Get your National Identification Number slip printed.", serviceFee: null },
        { id: "tax-clearance", category: "papers", order: 7, active: true, kind: "guide", title: "Oyo State tax clearance: how to get it", summary: "A free step-by-step guide to getting your tax clearance certificate (TCC) yourself, from the official Oyo State source." },
        { id: "change-of-name", category: "papers", order: 8, active: true, kind: "quote", title: "Change of name (marriage) and newspaper publication", summary: "Affidavit and newspaper publication of your new name.", serviceFee: null },
        { id: "passport", category: "papers", order: 9, active: true, kind: "guide", title: "International passport: how to apply", summary: "A free step-by-step guide to applying yourself, from the official Nigeria Immigration Service source." },
        { id: "driving-school", category: "licence", order: 10, active: true, kind: "quote", title: "Driving school enrolment (learn to drive)", summary: "Learn to drive with a trusted driving school in Oyo State.", serviceFee: null },
        { id: "land-documents", category: "papers", order: 11, active: true, kind: "quote", title: "Land documents (C of O)", summary: "Certificate of Occupancy and other land papers, through a trusted partner.", serviceFee: null },
    ],
};

export const CATEGORIES = { licence: "Driver's licence", vehicle: "Vehicle papers", papers: "Other papers" };
