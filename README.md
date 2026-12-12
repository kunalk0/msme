# MSME Explorer

MSME Explorer is a Next.js application for exploring public enterprise records supplied by the Government of India’s [Open Government Data Platform](https://www.data.gov.in/).

## Run locally

Use Node.js 22 or newer and npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. Add your Data.gov.in key to `DATA_GOV_API_KEY` and your specific API resource ID to `DATA_GOV_RESOURCE_ID` in `.env.local`. The optional `DATA_GOV_API_URL` defaults to `https://api.data.gov.in/resource`. Restart Next.js after editing your environment, then test the connection from Settings. Choose a resource that publishes individual enterprises to use the directory.

## Deploy with Vercel

1. Import this repository into Vercel. The repository sets the **Next.js** framework preset in `vercel.json`. Use the repository root as the Root Directory and leave the Output Directory override off.
2. Add `DATA_GOV_API_KEY` and `DATA_GOV_RESOURCE_ID` under Project Settings → Environment Variables for the desired deployment environments.
3. Deploy or redeploy after saving the variables. Check **Settings → Test API connection** on the deployed site.

If the deployment reports `STATIC_BUILD_NO_OUT_DIR` and looks for `public`, check that the project uses the **Next.js** preset and turn off any Output Directory override in **Settings → Build and Deployment**. Redeploy the latest commit on `main`.

The build works without credentials. The API routes read credentials at runtime. Keep API credentials out of Git and browser code.

## Data and directory behavior

- The directory reads one upstream page at a time. CSV export includes the fetched page before applying page-level search and filters.
- The verified UDYAM resource supports dataset-wide State and District filters, with selections preserved in the Explore URL. District suggestions come from loaded records in the chosen state, and you can also enter an exact district name. Enterprise name search, sorting, and remaining page filters apply to the current page. To enable a dataset-wide exact-match filter, first verify that a specific field ID works with the official `filters[field]` API on your resource, then add that exact ID to the optional comma-separated `DATA_GOV_VERIFIED_FILTERS` variable. The app checks the ID against the discovered business fields before forwarding it.
- The directory detects enterprise-level resources using recognized enterprise name or Udyam registration fields. It exposes only supported public business fields, including explicitly named business address fields. A new dataset schema may require adjusting the aliases in `lib/schema.ts`. Settings lists the field IDs returned by the upstream resource.
- The reported record total comes from the API. Dataset-wide classification, activity, industry and state totals need independently verified breakdowns and display **Data unavailable**. The Industries and States pages can chart counts from the first fetched page when the resource supplies the relevant fields.
- `GET /api/msme` accepts `offset`, `limit`, `refresh`, and an optional `field` and `value` pair. `GET /api/health` returns connection and dataset metadata. Both routes return sanitized errors and avoid exposing upstream credentials.
- The app uses a bounded, short-lived cache per server instance and combines concurrent identical requests. Serverless instances may each make their own upstream request.

## Private Saved data

Saved data is the default once configured. Live API remains available at `/live` and runs independently. Saved district snapshots live on the private `data/nashik-index-v1` branch in `kunalk0/msme-private-data`. The server reads the branch head approximately once per minute and uses its immutable revision for the district catalog and chunks. The files are fetched on demand and never included in the website bundle.

Set these **Production** environment variables in Vercel and redeploy:

- `MSME_SAVED_GITHUB_TOKEN`: a fine-grained GitHub token restricted to `kunalk0/msme-private-data` with **Contents: Read-only**.
- `MSME_SAVED_PASSWORD`: a unique password at least 20 characters long. Sign in with username `owner` and this password. Keep both values in Vercel and use HTTPS.

To add or refresh a district, publish a release in the private data repository with one complete Maharashtra UDYAM CSV per district. ZIPs containing CSV files are also supported. Upload the files before clicking Publish. The **Import district CSVs** GitHub Action validates the whole release, updates only the included district snapshots, and keeps the other districts selectable. For an existing release or a retry, run the workflow manually with its tag and turn off dry run when ready to update the data branch. No Vercel redeploy or new token is needed for subsequent imports.

You can build a district snapshot locally with `python3 scripts/build-saved-snapshot.py SOURCE.csv NEW_OUTPUT_DIRECTORY`. The builder preserves source rows and counts each row once per NIC code. Counts are source row counts because these CSVs have no stable enterprise ID.

Saved data also counts and filters sectors across the selected district using reported NIC divisions. The groups are Manufacturing (10–33), Services (49–99), and Trading (45–47, including motor vehicle repair under NIC division 45). Each row counts once per matching sector, and a row may count in multiple sectors. These groups derive from activities rather than an official primary sector field.

## Import a local file

Open **Local data** and choose a CSV, TSV, Excel (.xlsx), or JSON file. Use the first nonempty row for column headers in spreadsheets and delimited files. Excel imports the first sheet. JSON accepts an array of objects or a Data.gov.in-style object with a `records` array. The limit is 20 MB, 100,000 data rows, and 160 columns.

Search any column and filter by State, District, City, or Business activity when a recognized field is present. Counts and CSV export use all matching rows in the file. The browser keeps the import in memory for the current page. The file contents are never sent to the server.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The tests use synthetic API responses to verify integration behavior. No synthetic records are served by the application.

For Codex Cloud, a live API test requires runtime credentials and network access to `api.data.gov.in`. On Vercel, configure the environment variables in the project settings.
