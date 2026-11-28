# Setting up logins (Firebase) and the website (Netlify)

You only do this once. It takes about 20 minutes. Everything here is free.

## Part 1 — Firebase (logins + online database)

1. Go to <https://console.firebase.google.com> and sign in with a Google account.
2. Click **Create a project**. Name it something like `dance-studio`. You can turn Google Analytics **off**.
3. **Turn on email logins:** left menu → **Build → Authentication** → **Get started** →
   **Email/Password** → switch on the first toggle → **Save**.
4. **Create the database:** left menu → **Build → Firestore Database** → **Create database** →
   pick the location closest to you → choose **Start in production mode** → **Create**.
5. **Add the security rules** (these are what keep staff from seeing your costs):
   in Firestore, open the **Rules** tab, delete everything there, paste in the whole contents of
   the file `firestore.rules` from this project, and click **Publish**.
6. **Register the website:** click the ⚙️ gear next to *Project Overview* → **Project settings** →
   scroll to **Your apps** → click the **`</>`** (Web) icon → give it a nickname → **Register app**.
   Firebase shows a block of code with `apiKey`, `authDomain`, `projectId`, … — copy those values.
7. Put those values into `src/firebaseConfig.js` (or just send them to Claude and it will do it).
   They are not secret — the security rules are what protect your data.

> You do **not** need Firebase Storage or a paid plan. Photos are shrunk on the phone and saved
> in the database, which stays within the free tier.

## Part 2 — Netlify (the website address)

1. Go to <https://app.netlify.com> and sign up with your **GitHub** account.
2. **Add new site → Import an existing project → GitHub** → choose the `Dance-Show` repository
   and the branch you want live.
3. The build settings fill in automatically (from `netlify.toml`): build command `npm run build`,
   publish directory `dist`. Click **Deploy**.
4. After a minute you get an address like `https://something.netlify.app`. You can rename it under
   **Site configuration → Change site name** (e.g. `yourstudio-costumes.netlify.app`).
5. Back in Firebase: **Authentication → Settings → Authorized domains → Add domain** and add your
   Netlify address (without `https://`).

Every time changes are pushed to that GitHub branch, Netlify rebuilds the site automatically.

## Part 3 — First sign-in

1. Open your site **on the computer where you've been using the app** (so your existing routines,
   costumes and measurements get copied up to your online account).
2. You'll see **Create the owner account** — enter your name, email and a password.
   Only the very first account can become the owner.
3. Go to the **Staff** tab → **Add staff member**. Enter their name and email, tick their classes,
   and give them the temporary password shown. They sign in at the same web address.

## How access works

| | Owner (you) | Staff |
|---|---|---|
| Routines, lineup, analytics, import | ✅ | ❌ |
| Costs, sizes, measurements, size charts, orders | ✅ | ❌ |
| Labels and pickup | ✅ | ❌ |
| Costume photo, name, vendor, tights | ✅ all classes | ✅ only their assigned classes |
| Add staff / assign classes | ✅ | ❌ |

These limits are enforced by Firebase's servers (`firestore.rules`), not just hidden on screen.

## Testing locally (for developers)

```bash
npm install
npm install -g firebase-tools
firebase emulators:start --only auth,firestore --project demo-dance-show
VITE_USE_EMULATORS=true npm run dev
```
