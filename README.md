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

## Deploy to Vercel

The Vercel deployment serves the Vite frontend from `dist/` and the `/api/health`
and `/api/ledger` endpoints as Node.js serverless functions. In the Vercel
project's **Settings → Environment Variables**, set these variables for each
environment you deploy (Production, and Preview if needed):

```text
MYSQL_HOST=<public host of your MySQL server>
MYSQL_PORT=3306
MYSQL_USER=<database user>
MYSQL_PASSWORD=<database password>
MYSQL_DATABASE=income_expense_app
```

Use the host and database name for the existing ledger database. The MySQL
server must accept connections from Vercel; `127.0.0.1` and other local-only
hosts work only for local development. The API enables TLS automatically for
non-local database hosts. Do not put database credentials in frontend code or
commit them to the repository. Redeploy after setting or changing environment
variables.

After deployment, open the app and confirm the status reads **MySQL connected**.
If it does not, check the Vercel function logs and verify the database host,
credentials, network access, and existing table names.
