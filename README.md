# Port of Troy — React website

## Requirements
Node.js 22.12+ (a current LTS recommended), with npm. No XAMPP required.
This package uses React, React Router (hash routing), and Vite 7.

## Install
Extract the archive. Open a terminal in the extracted port-of-troy folder,
the one containing package.json, then run:

    npm install
    npm run dev

Open the local URL printed by Vite (normally http://localhost:5173).
Keep the terminal running; Ctrl+C stops the server.
You do not need npm create vite: the project files are already included.

## Build
    npm run build
    npm run preview

The build is written to dist/. Preview serves that build locally.
Hash-based navigation uses URLs such as /#/parken to avoid route fallback setup.

## Pages
Home, park search, park details, booking demo, account design, services.
Interface language: Dutch. Responsive CSS with local geometric illustrations.
No remote images or fonts required. Demo data: src/data/demoData.js.

## Scope
Filters and sorting use fictional parks and base prices. Stay selections are
passed in URL parameters. Booking dates, extras, totals and illustrative 30%
deposits work in React state. Data is not saved. Do not enter real personal data.
Account controls are disabled. There are no actual accounts, payment requests,
bookings, availability checks, seasonal prices, interactive maps or service bookings.
The five accommodation choices are demo types, not PostgreSQL physical units.
PostgreSQL is NOT connected. Existing database tables are unchanged.
A future server API must authenticate users, authorize access, validate dates and
prices, use parameterized SQL, handle booking races and verify provider callbacks.
Never put database credentials in browser code or VITE_ environment variables.

## Troubleshooting
- npm not recognized: install Node.js and reopen the terminal/editor.
- package.json not found: cd into the extracted project folder first.
- unsupported engine: upgrade Node to 22.12 or newer supported LTS.
- port busy: use the alternate local URL printed by Vite.
- do not open index.html directly or run through PHP/XAMPP.

## Validation
Files and relative module references were checked when generating this package.
Dependencies were not installed and a build/browser test was not run in the build
environment. Run npm install and npm run build locally to verify.
