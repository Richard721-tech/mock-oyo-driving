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

To try the pages by hand against the local emulators: `npm run emulators` in one
window, `node tests/serve.mjs` in another, then open
http://localhost:5500/services.html?emulator=1 (the `?emulator=1` switch only works on
localhost, never on the live site).
