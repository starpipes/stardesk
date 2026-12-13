# Star Desk: getting it onto your phone and laptop

Everything here is free. Claude will walk you through each step; this is the overview.

## Step 1: Supabase (your private cloud database)

1. Go to supabase.com and sign up (the "Continue with GitHub" option is easiest).
2. Create a new project:
   - Name: **stardesk**
   - Region: **South Asia (Mumbai)**
   - Database password: let your password manager create one and save it there.
3. Open **SQL Editor**, then **New query**. Paste the whole of `supabase/schema.sql`, then press **Run**.
4. Open **Project Settings**, then **API**. Copy the **Project URL** and the **publishable (anon) key** and send both to Claude.
   - These two are meant to be public. Never share the *secret / service_role* key.
5. After you create your own account in the app: go to **Authentication**, then **Sign In / Providers**, and turn off **Allow new users to sign up**. Then nobody else can make an account.

## Step 2: GitHub Pages (where the app lives)

1. Go to github.com and sign up.
2. Create a new repository named **stardesk** and set it to **Public**.
   - The free plan needs public. Only the app's code goes there, never your tasks.
3. Choose **Add file**, then **Upload files**. Drag in everything from the app folder except the `.claude` folder.
4. Go to **Settings**, then **Pages**. Under *Source* choose **Deploy from a branch**, then **main**, then **/ (root)**, then **Save**.
5. After a minute your app is at `https://<your-username>.github.io/stardesk/`.
6. Back in Supabase, go to **Authentication**, then **URL Configuration**, and set **Site URL** to that address.

## Step 3: Install it

- **Android:** open the address in Chrome, sign in, then choose ⋮ and **Install app**.
- **Laptop:** open it in Chrome or Edge, then click the install icon in the address bar.

Sign in with the same email and password on both devices. Your tasks then sync between them.

## Step 4 (optional, with Claude): alerts while the app is closed

Reminders already pop up while the app is open or was used recently. For alerts when it's fully closed, Claude will help you with three things:
- add one small server function (`supabase/functions/send-reminders`)
- add its three secret settings
- set up a once-a-minute schedule in Supabase **Integrations**, then **Cron**
