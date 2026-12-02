# Hey Now BD Web

The web version of the app (Next.js, built as a plain static site).

## Put it on your server (no build needed)
The API zip already contains the ready-made site in its `web/` folder. After you copy the API files
and restart (`pm2 restart all`), open:

    https://YOUR-SERVER-ADDRESS/web/

## Change it and rebuild
    npm install
    npm run build          # creates the `out/` folder
    # copy everything inside out/ into  api/web/  on the server (replace the old files)

## Run it on your computer while you work on it
    # point it at your server (or a local API) and start:
    NEXT_PUBLIC_API_BASE=https://YOUR-SERVER/api/v1 npm run dev
    # then open http://localhost:3000/web/   (add http://localhost:3000 to CLIENT_ORIGINS in the API .env)

## What it can do
QR-code login (scan with Settings > Linked devices on the phone) or login with an email / phone code,
chat list with search and filters, messages in real time (text, photos, video, voice, files, GIFs,
polls with voting, locations, contacts), replies, reactions, typing and read ticks, send files,
GIF search, new chats, desktop notifications.
Not in the web version yet: voice / video calls, status updates, creating groups.
