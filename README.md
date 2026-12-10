# Daily Income

A personal income and expense tracker with MySQL persistence.

## Requirements

- Node.js 20 or newer
- npm
- MySQL 8 or newer

## Configure MySQL

Set the local database connection in `.env.local`:

```text
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=your_mysql_user
MYSQL_PASSWORD=your_mysql_password
MYSQL_DATABASE=income_expense_app
API_PORT=5174
```

Install dependencies; do not run schema migration scripts against the existing database:

```powershell
npm.cmd install
```

## Run locally

Start the local MySQL API:

```powershell
npm.cmd run dev:api
```

Start Vite in a second terminal:

```powershell
npm.cmd run dev
```

Both services bind to loopback; the API rejects requests from other devices and untrusted browser origins.

Run the read-only MySQL API check while both services are running:

```powershell
$env:RUN_MYSQL_TESTS="1"; npm.cmd run test:mysql
```

This test only reads the existing ledger and never inserts or deletes records.

## Build

```powershell
npm.cmd run build
npm.cmd run preview
```

The production site is written to `dist/`. The Vercel deployment remains static and uses browser-local storage.
