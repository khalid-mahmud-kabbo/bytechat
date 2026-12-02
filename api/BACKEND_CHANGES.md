# Backend: everything since the original zip (cumulative - copy over your api folder)

    npm install
    npx prisma migrate deploy      # 6 migrations in total
    npm run build                  # the server runs the compiled dist/ folder
    pm2 restart all                # log: "Hey Now BD API running" and "[db] connections warmed up"

Deploy this BEFORE using the updated web version: the web version calls the new endpoints.

.env additions (see .env.example): GIPHY_API_KEY (GIF search), WEB_APP_URL (your web address, so invite
pages offer "Open in the browser"), SMTP_* (email codes), TURN_SECRET.

Note: an earlier zip of mine contained a small demo web client in a `web/` folder and served it at /web.
You now have your own (much fuller) web version, so you can delete that `web/` folder; nothing depends on it.

## New endpoints
GIFs /gifs/trending, /gifs/search | linked devices /auth/device/start|status|approve, /auth/sessions
invite links /chats/:id/invite, /invites/:code, /join/:code | pins, message info, polls, mentions,
disappearing messages, find friends, starred, privacy, link previews, channels, communities, admins,
delete account (POST /users/me/delete), email+phone login (+ link the other method later).

## SECURITY - please do this
Rotate the database password, JWT/OTP secrets and the TURN password (they were in the zip you sent).
