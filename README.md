# Qwick Ads Admin

Admin panel for Qwick Ads: tablets in cabs, the video campaigns they play, areas, and reports for clients.

## Run it

```
npm install
npm run dev      # open the address it prints
npm test
npm run build    # output goes to dist/
```

It starts on demo data, kept in the browser. Nothing reaches the live database or a real cab.

## Host it on Hostinger

Upload the contents of `dist/` to the site's `public_html`. The included `.htaccess` makes page links work.
Use a separate address such as `admin.qwickads.com`, not the main website.

## Connect the live database

Do these in order. The tablets use the same Firebase project, so test with one tablet before all of them.

1. Get the Android app's source and confirm how it signs in, and which fields it reads and writes.
2. In Firebase Authentication, turn on email and password sign-in and create the admin accounts.
3. Give each admin account the custom claim `admin: true`. The panel refuses accounts without it.
4. Write Firestore rules that allow admin changes only with that claim, let tablets do only what the app needs,
   and allow public reads of single `campaigns` and `areas` documents if client report links are used.
   Hiding or replacing the old panel does not protect the database. The rules do.
5. Copy `.env.example` to `.env`, fill it in, set `VITE_DATA_SOURCE=firestore`, and build again.

Check with the Android app that it obeys `isActive: false`, because Pause relies on it.

## Differences from the old panel

- Plays are the recorded number. The old panel doubled them.
- Editing a campaign keeps its schedule. The old panel restarted it on every save.
- Saves send only the changed fields, so they cannot overwrite plays recorded by tablets meanwhile.
- "Online" is now "Active today", because the data only records the day a tablet last played.
