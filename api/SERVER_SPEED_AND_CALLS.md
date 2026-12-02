# Faster server + calls that connect far away

## 1. Why the server is slow (found in your config)
- Your database (Neon) is in **us-east-2 (Ohio)**, but your API server (and TURN) are at an AWS
  **Sydney** address. Every single database query crosses the Pacific (~200+ ms each way), and a new
  database connection costs ~1 second (TLS + login). A screen that needs 3-5 queries takes seconds.
  That matches your log: GET /users/me 1.3 s, GET /chats 2-4 s.

## What I changed in the code (already in this zip)
- Database connections are kept open (the old default dropped them after 10 s, so most requests paid
  the 1 s reconnect) and are opened at start-up; a tiny ping every 4 min stops Neon from sleeping
  (DB_KEEPALIVE_SECONDS=0 turns it off; it uses a little Neon compute time).
- The chat list used one database query PER chat for unread counts. It is now ONE query.
- Responses are gzip-compressed (smaller on mobile data).

## What you must do for the big win: put the database next to the server
Pick ONE:
A) (simplest) Move the database to **Sydney (aws-ap-southeast-2)**, same region as the server.
B) (best for Bangladesh) Move database + API + TURN to **Singapore (ap-southeast-1)**. Bangladesh
   to Singapore is much closer than to Sydney, so chat and calls feel faster too.
   (If the server address changes, tell me and I will update the app's server address.)

Move the data (about 10 minutes, do it when nobody is using the app):
    pm2 stop all
    pg_dump "<OLD DIRECT_URL>" --no-owner --no-acl -Fc -f hey.dump
    # create a new Neon project in the new region, copy its DIRECT (non-pooled) and POOLED urls
    pg_restore --no-owner --no-acl -d "<NEW DIRECT_URL>" hey.dump
    # edit .env: DATABASE_URL = NEW pooled url (host contains -pooler), DIRECT_URL = NEW direct url
    npx prisma migrate deploy
    pm2 restart all
Keep the old project for a few days as a backup, then delete it.

## 2. Calls stuck on "Connecting" when the other person is far / on another network
Two phones on different networks can only connect through a TURN relay. You already have a TURN
server, but a call far away still fails when ANY of these is true. Check them in order:

1. **Firewall / AWS security group** of the TURN machine must allow:
   UDP 3478, TCP 3478, TCP 5349, and UDP **49152-65535** (the relay ports; this range is the one
   most often forgotten, and without it calls hang on "Connecting").
2. **coturn config** (/etc/turnserver.conf), replace the <...> values:
       listening-port=3478
       tls-listening-port=5349
       listening-ip=0.0.0.0
       external-ip=<PUBLIC_IP>/<PRIVATE_IP>      # on EC2 use both
       min-port=49152
       max-port=65535
       fingerprint
       use-auth-secret
       static-auth-secret=<LONG RANDOM SECRET>
       realm=<your domain>
       no-multicast-peers
       no-cli
       cert=/etc/letsencrypt/live/<your domain>/fullchain.pem
       pkey=/etc/letsencrypt/live/<your domain>/privkey.pem
   then:  sudo systemctl restart coturn
3. **.env of the API** (use the SAME secret; this gives every call short-lived logins instead of one
   fixed password that every user's phone receives):
       TURN_URLS=turn:<host>:3478?transport=udp,turn:<host>:3478?transport=tcp,turns:<host>:5349?transport=tcp
       TURN_SECRET=<the same LONG RANDOM SECRET>
   and remove TURN_USERNAME / TURN_CREDENTIAL. Then: pm2 restart all
   (the turns: / tcp entries matter: some mobile networks block UDP completely.)
4. **Test it**: open https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/ ,
   add your turn: URL with a username/password (for TURN_SECRET: username = <unix time in the
   future>:test, password = base64(HMAC-SHA1(secret, username))), press "Gather candidates".
   You must see candidates of type **relay**. No relay candidate = step 1 or 2 is wrong.

Also: the TURN password currently in your .env is easy to guess and is sent to every logged-in
phone, so anyone can use your server as a free relay. Switch to TURN_SECRET as above.

The app now gives up after 40 s with "Could not connect. Check your internet and try again." (instead
of "Connecting" forever), waits 12 s through short network drops, and starts gathering relay paths
earlier so far-away calls connect faster.
