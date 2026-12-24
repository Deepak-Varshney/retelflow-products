# RetelFlow products

Three separate products. Each has its own `server`, `web`, database and docs.

| Product | Web | API | Database |
|---|---|---|---|
| School and college | http://localhost:3101 | 5101 | `rft_school` |
| Hotel | http://localhost:3102 | 5102 | `rft_hotel` |
| Hospital | http://localhost:3103 | 5103 | `rft_hospital` |

## Run one product

MongoDB must be running on this computer. Use two terminals:

```
cd school/server
npm run dev
```

```
cd school/web
npm run build
npm run start
```

Use `npm run dev` in `web` while changing code.

## Demo data

`npm run demo` in a `server` folder clears the demo data and creates it again. It only runs on a local database.
Every demo login uses the password in `DEMO_PASSWORD` in that product's `server/.env`. The script prints the logins.

## Before a real customer uses it

- Copy `.env.example` to `.env` on the server and set a new `JWT_ACCESS_SECRET` (and `DATA_KEY` for the hotel).
- Run `npm run seed` once to create the first owner. Do not run `demo`.
- WhatsApp messages are only recorded until `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are set.

Each product's `docs/PRD.md` explains what it does and why, and `docs/CONTRACT.md` lists the API.
