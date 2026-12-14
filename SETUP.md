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
changes: the password limits below live in the rules, and without them every reset
request is refused as "too many".

### The password limits in the rules

- **Reset links:** at most 3 per email address in 24 hours.
- **Wrong passwords:** 5 within 6 hours lock logging in with that email for 6 hours.
  The login page says when the lock ends. Setting a new password with "Forgot
  password?" unlocks it at once.
- Both count every email typed, with or without an account, so they never show who
  is registered. Email addresses are stored only as a one-way code.
- To change a number, change it in `firestore.rules` and in `driving-cbt/js/limits.js`.

These limits cover everything done through the website. The site has no server of its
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

## 5. Password reset and verification emails (optional, recommended)

"Forgot password?" works without this step: Firebase emails a link to its own plain
page where people type a new password. These settings make the emails open this
website's own page instead, and say who they are from.

1. **Build → Authentication → Settings → Authorized domains → Add domain**:
   `richard721-tech.github.io`. Then the email's "Continue" button returns people to
   the login page.
2. **Build → Authentication → Templates → Password reset**, press the pencil, then
   **Customize action URL** and enter
   `https://richard721-tech.github.io/mock-oyo-driving/driving-cbt/reset-password.html`
   and save. This one setting is shared by all the email templates, so the
   verification email opens the same page too; the page handles both.
3. While there, set the **Sender name** (for example your business name) so the emails
   are easy to recognise. Tell customers to check their spam folder.

## Free plan limits

The free Firestore plan allows 50,000 reads and 20,000 writes a day. Each page view
writes twice (the page and the whole-site counter), so the counters alone fit about
10,000 page views a day. The admin page shows the numbers.

---

## For development: running the tests

The tests need Node.js and Java (the Firebase emulator runs on Java).

```
npm install
npm run test:pricing      # prices, the ₦25,000 limit, blanks
npm run test:rules        # the database rules, against the real Firestore emulator
npm run test:e2e          # the whole flow in Edge: customer request, admin, prices
```

To try the site by hand on this computer, double-click `start-local.cmd`. It starts
the local test database and web server, adds sample accounts (owner@test.local /
owner123 is the admin) and opens http://localhost:5500/index.html?emulator=1. Keep
its window open while testing; closing it stops everything and clears the test data.
The `?emulator=1` switch only works on localhost, never on the live site.
