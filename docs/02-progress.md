# NextGen PMS 2027 - Build Progress

- [x] Initial project scaffolding, Prisma setup, and docs initialized.
- [x] Isolated local PostgreSQL database configured (`nextgen_pms_2027` on `localhost:5432`).
- [x] Local dev server configured to run on port `3001`.
- [x] Local Git repository configured (`main` branch).
- [x] Restricted database user configured (`nextgen_pms_app`: `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`; privileges granted only on `nextgen_pms_2027`).
- [x] Dedicated Prisma shadow database configured (`nextgen_pms_2027_shadow`, via `SHADOW_DATABASE_URL` in `.env` and `prisma7.config.ts`).
