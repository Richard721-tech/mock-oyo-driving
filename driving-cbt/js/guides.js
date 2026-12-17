// Guides for services we do NOT handle: we show no price and take no request, only
// the steps and the official source, so people can do it themselves. Every fact here
// comes from the official government pages linked below (checked on the date shown).
// Fees are never written here: they change, and the official site shows the current ones.
// The page shows these through js/guide-view.js; only https *.gov.ng links are shown.

export const GUIDES = {
    passport: {
        source: "Nigeria Immigration Service (NIS)",
        checkedOn: "17 December 2026",
        links: [
            { label: "Apply on the official NIS passport portal", url: "https://passport.immigration.gov.ng/" },
            { label: "NIS passport information", url: "https://immigration.gov.ng/passports/" },
            { label: "Track your application", url: "https://track.immigration.gov.ng/" },
            { label: "Check appointment dates", url: "https://appointments.immigration.gov.ng/availability" },
            { label: "Current passport fees (NIS notice)", url: "https://immigration.gov.ng/nigeria-immigration-service-announces-upward-review-of-nigerian-standard-passport-fees/" },
        ],
        steps: [
            "Make sure you have a National Identification Number (NIN) and that your details on it are correct: your passport is printed from your NIMC record.",
            "On the official NIS passport portal, choose Apply for Fresh Passport, or Apply for Renewal/Reissue (for a renewal, enter your current passport details too).",
            "Verify your NIN with your date of birth. Then choose a passport office and a booklet (32 or 64 pages), and upload a photo that meets the ICAO passport photo standard.",
            "Enter a valid email address, your contact address and your next of kin, and upload the documents the portal asks for.",
            "Submit, pay online on the portal, and book an appointment. The portal shows the current fee for the booklet and office you chose.",
            "On your appointment date, go in person to the passport office you chose for your photo and fingerprints. Take your payment and appointment slips, and your current passport if you are renewing.",
            "Track your application online with your Application Number and Reference Number, then collect your passport. The portal also offers courier delivery for an extra fee.",
        ],
        documents: [
            "Your National Identification Number (NIN)",
            "A birth certificate from the National Population Commission, or a declaration of age from the High Court",
            "A certificate of state of origin",
            "For a renewal: your current passport",
            "A marriage certificate, if it applies to you",
            "For a child: a parent's consent letter and proof of the parent's Nigerian citizenship",
            "The portal shows the exact list for your application, with the guarantor's form to download",
        ],
        notes: [
            "Passport offices in Oyo State listed by NIS: Ibadan (by the Agodi Gate area) and Oyo (NTA Road, Apitipiti). Confirm your office in the portal's list of processing offices.",
            "Living outside Nigeria? NIS uses a different portal for applications from abroad: passportintl.immigration.gov.ng.",
        ],
        warnings: [
            "NIS says the passport process is paid online only, to stop touts and middlemen. Do not pay anyone who offers to fast-track your passport.",
            "Payments on the portal are generally not refundable, so check your choices before you pay.",
            "Only use websites whose address ends in immigration.gov.ng.",
        ],
    },
    "tax-clearance": {
        source: "Oyo State Internal Revenue Service (OYSIRS)",
        checkedOn: "17 December 2026",
        links: [
            { label: "Oyo State Internal Revenue Service", url: "https://bir.oyostate.gov.ng/" },
            { label: "Get your national Tax ID", url: "https://taxid.jrb.gov.ng/" },
            { label: "OYSIRS contact details", url: "https://bir.oyostate.gov.ng/contact-us/" },
            { label: "OYSIRS notice on the TCC and its official portals", url: "https://bir.oyostate.gov.ng/oyo-govt-enforces-tax-clearance-certificate-as-precondition-for-business-transactions-by-mdas/" },
        ],
        steps: [
            "Get your Tax ID from the Joint Revenue Board's Tax ID website: individuals use their NIN, businesses their CAC number. It has been required since 1 January 2026.",
            "Register with the Oyo State Internal Revenue Service for a state Payer ID, on the self-service portal named on the OYSIRS website.",
            "If you are self-employed, file your annual tax return with the tax office for your area and get your assessment. If you are employed, your employer deducts your tax each month and must have filed its annual returns.",
            "Pay your tax online or at a designated bank, and keep every revenue receipt.",
            "If you are self-employed, submit a written application for the TCC to your tax office with your receipts. If you are employed, the tax office requests your TCC on your behalf, based on your employer's returns.",
            "Collect the TCC from the tax office when you are told it is ready. It covers the 3 years before the year you apply.",
            "Whoever receives your TCC (a ministry, bank or employer) can check it with Verify TCC on the OYSIRS self-service portal.",
        ],
        documents: [
            "Your Tax ID and state Payer ID",
            "A written application letter",
            "Your tax payment receipts (and tax card) for the last 3 years",
            "For a business: proof that its annual returns were filed",
        ],
        notes: [
            "Main office: OYSIRS Building, Oyo State Government Secretariat, Agodi, Ibadan. Monday to Friday, 8am to 4pm. Phone 0903 442 3126 or 0701 299 0552.",
            "OYSIRS has tax offices in all 33 local government areas. Ask the main office which one covers you.",
        ],
        warnings: [
            "OYSIRS says there is no fee for processing the TCC itself. Pay only your tax, and only through the official portals, a designated bank or the Revenue Mobile app.",
            "Do not buy a 'ready-made' TCC: every genuine TCC can be checked online.",
        ],
    },
};
