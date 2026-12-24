# Qwick Ads admin panel

Runs video campaigns on tablets inside cabs: campaigns, tablets, areas, analytics, QR codes and client reports.

| Part | What it is |
| --- | --- |
| `src/` | The panel. React and TypeScript, built with Vite. |
| `public/api/` | The server: one PHP file and a MySQL schema. Runs on Hostinger web hosting. |
| `/qr` | Public page where brands make QR codes. |
| `/report/<campaign>` | Report for a client. Anyone with the link can open it. |
| `/q/<campaign>` | The address inside a QR code. `?a=<video>` names the ad. Counts the scan, then opens that ad's link, or the campaign link when the ad has none. |

## Work on it

```
npm install
npm run dev        # demo data, kept in this browser only
npm test           # figures, forms, QR codes and pages
npm run build:live # the version for Hostinger, in dist/
npm run test:api   # real PHP and MariaDB in Docker. Build first, and start from an empty database:
                   # docker compose -f test/server/compose.yml down
```

## Put it on Hostinger

1. Create the website and a MySQL database for it.
The live panel is https://admin.qwickads.com. For an update, do only step 3, and step 4 if the schema changed.

2. Put `qwick-config.php` one folder **above** `public_html`, where no browser can reach it:
   ```php
   <?php
   return ['url' => 'https://<address>', 'db_host' => '127.0.0.1', 'db_name' => '', 'db_user' => '', 'db_password' => '', 'setup_code' => ''];
   ```
   Never put this file in the repository.
3. Upload everything in `dist/` to `public_html`, including `.htaccess`. On every update, give the files a new date on the server (`find . -type f -exec touch {} +`), or visitors can keep getting the old page from the cache.
4. Create the tables: `php public_html/api/install.php`. It is safe to run again.
5. Open the panel and create the first admin with the setup code. The code stops working after that.

Printed QR codes contain the panel's address, so do not change the address after codes are in use.

## What the tablet app must do

All requests are `POST` with JSON. Times are milliseconds. Days and hours are counted in India time.

**Connect once.** The admin adds the tablet in the panel and gets a code that works once, for 24 hours.

`POST /api/tablet/pair` with `{"id": "hyd-cab-042", "code": "ABCD2345"}` returns `{"tabletId", "key"}`.
Store the key safely on the tablet and send it as the header `X-Tablet-Key` from then on.

**Every `nextSyncSeconds`** (2 minutes, or 5 with more than 200 tablets), and when the internet comes back: `POST /api/tablet/sync`

```json
{
  "version": "the version from the last reply, or empty",
  "status": { "model": "Lenovo Tab M8", "androidVersion": "11", "appVersion": "2.0.1", "network": "4G",
              "battery": 81, "charging": true, "lat": 17.4483, "lng": 78.3741, "locationAt": 1798022468249 },
  "batchId": "a new random id for each batch",
  "plays": [{ "campaignId": "…", "videoId": "v1a2b3c4d", "at": 1798022468249, "count": 1 }]
}
```

The reply is `{"now", "counted", "version", "playlist", "nextSyncSeconds"}`.

- `playlist` is `null` when nothing changed. Otherwise it is the complete list to play. **Delete every downloaded video that is not in it.** This is how paused, finished and deleted ads leave the tablet.
- Each campaign has `campaignId`, `endsAt` (stop at that time even without internet; 0 means no end), `scanUrl` and `videos` with `id`, `url` and each ad's own `scanUrl` (show it as the QR code with `?a=<video id>&t=<tablet id>`; `null` means no code). The campaign's `scanUrl` is only for app 2.0.0.
- `GET /pulse.txt` is 16 letters that change with every change to campaigns, areas or tablets. The app looks at it every 10 seconds and syncs when it is different.
- Keep plays on the tablet until the server answers. If there is no answer, send the same batch again with the **same** `batchId`. It is counted once.
- Count a play when a video finishes. Send at most 5,000 entries at once.
- Error 401 means the tablet was removed or connected again elsewhere: ask for a new pairing code.
- A tablet shows as online for 12 minutes after its last sync.

## Google Maps

The maps use OpenStreetMap until a Google Maps key is saved in Settings. Make the key in the client's own Google Cloud account (it needs billing): turn on *Maps JavaScript API* and allow only `https://admin.qwickads.com/*`. If Google refuses the key, the page goes back to OpenStreetMap by itself. Clients see positions rounded to about 1 km; admins see exact ones.
