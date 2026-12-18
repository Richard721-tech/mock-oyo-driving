# Setting up the services, account and admin pages

The new pages keep their data (prices, requests, reminders, visitor counts) in
Firebase's database, **Firestore**, in the same Firebase project the logins already
use. These steps are done once, by the owner, in the Firebase console. Nothing here
costs money on the free plan.

## 1. Create the database

1. Open https://console.firebase.google.com and choose the project
   **nigeria-driving-cbt-mock-test**.
2. In the left menu: **Build → Firestore Database → Create database**.
3. Choose **production mode**.
4. Location: pick **africa-south1 (Johannesburg)** if it is offered, otherwise
   **europe-west1 (Belgium)**. This cannot be changed later.

## 2. Publish the rules (who may see and change what)

1. In Firestore, open the **Rules** tab.
2. Delete what is there, paste the whole of the file `firestore.rules` from this
   repository, and press **Publish**.

Without this step the database refuses everything and the new pages show errors.
Publish the rules **before** uploading new pages, and again whenever `firestore.rules`
changes: the login lock below lives in the rules, and without them wrong passwords
cannot be counted.

### The login lock in the rules

- **Wrong passwords:** 5 within 6 hours lock logging in with that email for 6 hours.
  The login page says when the lock ends. Setting a new password with "Forgot
  password?" unlocks it at once, whichever page the reset email opens.
- It counts every email typed, with or without an account, so it never shows who
  is registered. Email addresses are stored only as a one-way code.
- To change a number, change it in `firestore.rules` and in `driving-cbt/js/limits.js`.
- Reset emails are not limited by the website; Firebase limits how many it sends.

### The block on each device

Wrong passwords for 3 different emails within 10 hours block logging in from that
browser for 10 hours; a right password forgets that email's wrong ones. It is kept in
the browser itself (the site cannot see IP addresses), so it holds back someone trying
accounts by hand on the website; a private window or cleared browser data gets past
it. The numbers are in `driving-cbt/js/device-guard.js`.

The lock and the block cover everything done through the website. The site has no server of its
own, so someone using Firebase's sign-in service directly is held back only by
Firebase's own protection against repeated guessing (it blocks a device that tries
too often). A limit that also covers that route needs Firebase's paid "Blaze" plan
with a small server function.

## 3. Make your account the admin

1. On the website, sign up (or log in) with the email you will use as the owner, and
   verify it from the email Firebase sends.
2. In the console: **Build → Authentication → Users**. Find your email and copy the
   **User UID** (a long code).
3. In **Firestore Database → Data**: **Start collection**, collection ID `admins`.
   Document ID: paste your User UID. Add one field, for example `note` = `owner`,
   and save.
4. Open `admin.html` on the website and log in. You now see the admin page.

Only accounts listed in `admins` can open the admin page or change prices. To add a
helper later, add their User UID the same way; to remove them, delete their document.

## 4. Save the price table once

On the admin page, open **Prices**, check the numbers, fill in what you know, and
press **Save prices**. Until the first save the website shows the starting prices
built into the code (`driving-cbt/js/default-prices.js`).

## 5. Password reset and verification emails (optional)

Everything works without this step: the emails open Firebase's own plain page, and a
password set there still unlocks the login lock. These settings make the emails open
this website's own page instead, and say who they are from. Firebase refuses step 2
on some projects (error `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`); that is fine, skip it.

1. **Build → Authentication → Settings → Authorized domains → Add domain**:
   `richard721-tech.github.io`. Then the email's "Continue" button returns people to
   the login page.
2. **Build → Authentication → Templates → Password reset**, press the pencil, then
   **Customize action URL** and enter
   `https://richard721-tech.github.io/mock-oyo-driving/driving-cbt/reset-password.html`
   and save. This one setting is shared by all the email templates, so the
   verification email opens the same page too; the page handles both.
3. While there, set the **Sender name** (for example Sorted9ja) so the emails
   are easy to recognise. Tell customers to check their spam folder.

## 6. App Check (keeps bots out)

The website asks reCAPTCHA for a pass in the background (no puzzle for visitors; a
small reCAPTCHA badge shows in the corner) and sends it with every request to
Firebase. Once App Check is enforced, Firebase refuses requests without a valid pass,
so a script that skips the website cannot sign in or touch the database.

1. The reCAPTCHA key **Sorted9ja** (score based, domain `richard721-tech.github.io`)
   is in this Firebase project's Google Cloud account: console.cloud.google.com →
   Security → reCAPTCHA (part of Google Cloud Fraud Defense). Its key ID is in
   `driving-cbt/js/firebase.js`. There is no secret key to keep.
2. **Security → App Check → Apps**, open the web app, choose **reCAPTCHA
   Enterprise**, paste the key ID, set the token time to live to 1 day and save.
3. Wait a day or two, then open **Security → App Check → APIs**. When nearly all
   requests for Cloud Firestore and Authentication show as verified, press
   **Enforce** on each. Unverified ones are old tabs or bots.
4. reCAPTCHA is free for 10,000 checks a month; each visitor uses about one a day.
   Past that, Google needs billing turned on, and an enforced App Check without
   checks left would turn visitors away until the month ends. Look at the monthly
   count (the reCAPTCHA page above) before enforcing, and again as the site grows.
5. If the site moves to its own domain, add that domain to the key first; with App
   Check enforced, the site does not work on an address the key does not list.

Testing on this computer (localhost) leaves App Check off, because the key only works
on the live address.

## Free plan limits

The free Firestore plan allows 50,000 reads and 20,000 writes a day. Each page view
writes twice (the page and the whole-site counter), so the counters alone fit about
10,000 page views a day. The admin page shows the numbers.

---

## JAMB mock questions

The questions are in `driving-cbt/js/jamb-bank/`, one file per subject. Each question has
an `id`, a `topic`, the question `q`, four `options`, the `answer` (0 to 3: which option is
right, counted before shuffling) and an `explain` shown in the review. English
comprehension questions also name their `passage`. Write `**word**` to underline a word.
Options are shuffled for every attempt, so never write "all of the above" or refer to an
option by its letter. Write new questions yourself; do not copy JAMB past papers. After
any change run `npm run test:jamb`.

---

## For development: running the tests

The tests need Node.js and Java (the Firebase emulator runs on Java).

```
npm install
npm run test:pricing      # prices, the ₦25,000 limit, blanks
npm run test:rules        # the database rules, against the real Firestore emulator
npm run test:e2e          # the whole flow in Edge: customer request, admin, prices
npm run test:jamb         # the JAMB mock rules and every question in the six subject banks
npm run test:jamb-e2e     # the JAMB mock in Edge: practice, full mock, score, review, clock
```

To try the site by hand on this computer, double-click `start-local.cmd`. It starts
the local test database and web server, adds sample accounts (owner@test.local /
owner123 is the admin) and opens http://localhost:5500/index.html?emulator=1. Keep
its window open while testing; closing it stops everything and clears the test data.
The `?emulator=1` switch only works on localhost, never on the live site.
