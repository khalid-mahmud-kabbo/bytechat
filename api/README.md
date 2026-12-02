# Hey Now BD API

    npm install
    cp .env.example .env        # fill DATABASE_URL and secrets
    npx prisma migrate dev --name init
    npm run dev

Auth flow: POST /api/v1/auth/request-otp -> POST /api/v1/auth/verify-otp -> use accessToken as `Authorization: Bearer ...`
Login is by phone number OR email: the 6-digit code is sent by SMS (TWILIO_* in .env) or email (SMTP_* in .env). With nothing configured, the code is printed in the server console (test mode). A logged-in user can add the other method to their account (POST /auth/link/request-otp, /auth/link/verify-otp).

After pulling this version run: `npm install && npx prisma migrate deploy` (adds the email column).
