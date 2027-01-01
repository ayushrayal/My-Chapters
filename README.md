# My Chapters

**Your life. Your choices. Your space.**

My Chapters is a personal life documentation web app. It brings daily planning, workouts, money, wishlists, good moments, travel memories, yearly goals and habits together in one private Space.

It is a full-stack JavaScript project: a React single-page app and an Express REST API backed by MongoDB. In production, one Node.js server serves both.

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Documentation](#documentation)
- [License](#license)

## Features

| Section | Route | What it does |
| --- | --- | --- |
| **Dashboard** | `/dashboard` | Summary of Dayflow, GymFlow and Someday. Dayflow and GymFlow figures follow a selectable period. |
| **Dayflow** | `/dayflow` | Plan a day in time blocks with tasks. Reusable templates, rest days, a calendar and analytics. The blocks and tasks of a day can be reused on any number of other days, each with its own progress. Skipping a task needs a reason, and a finished day is locked. |
| **GymFlow** | `/gymflow` | Workout templates, a weekly schedule and set-by-set logging, including treadmill time. Each workout gets a score out of 100 and is compared with earlier sessions. |
| **SpendWise** | `/spendwise` | Salary, expenses, savings, additional income and loans. Balances and category budgets follow the salary cycle, which starts on the day a salary is received. The 365-Day Savings Challenge, a yearly grid of boxes worth ₹1 to ₹365, is kept apart from the balance. |
| **Someday** | `/someday` | A wishlist with categories, links and notes. Items are either planned or purchased. |
| **Good Bits** | `/goodbits` | A calendar of good moments, with memories from the same day of earlier months and years. |
| **MemoSpace** | `/memospace` | Travel memories with photos, videos, notes, audio and background music, shown in one of four galleries: Curved Gallery, Orbit Gallery, 3D World Gallery or Memory Book. |
| **Yearly Goals** | `/goals` | Goals for one calendar year, broken down as Goal → Task → Subtask → Mini-task. Progress is calculated from the items inside. |
| **HabitFlow** | `/habitflow` | Daily check-ins for habits to build or quit, on every day or chosen weekdays. Each habit has a yearly heatmap, streaks and a monthly breakdown. |
| **Three Second Video** | `/three-second-video` | A video diary: one clip of at most 3 seconds for every day, recorded or cut from a longer video. After the year has ended, all clips become one film to watch and download. |
| **Profile** | `/profile` | Account and Space details. |

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 18, Vite 6, React Router 6, TanStack Query 5, Axios, Sass, Three.js |
| Backend | Node.js, Express 5, Mongoose 9, Zod 4 |
| Database | MongoDB (replica set) |
| Authentication | JSON Web Tokens in an HttpOnly cookie, with sessions stored in MongoDB |
| Media storage | ImageKit (optional, for MemoSpace and Three Second Video) |
| Video processing | FFmpeg |
| Testing | Vitest and React Testing Library; Node.js test runner, Supertest and an in-memory MongoDB |

## Getting started

### Prerequisites

- **Node.js** 22.22.2 or later in version 22, or 24.15 or later in version 24
- **npm**
- **MongoDB** running as a replica set, either locally or on MongoDB Atlas. Several sections use transactions, which a standalone server does not support.
- An **ImageKit** account, only if you want MemoSpace or Three Second Video uploads
- **FFmpeg** for Three Second Video. `npm install` in `server` brings it for development, and Render has it installed.

### 1. Clone and install

The client and the server each have their own dependencies.

```bash
git clone https://github.com/ayushrayal/My-Chapters.git
cd My-Chapters
npm --prefix server install
npm --prefix client install
```

### 2. Start MongoDB

Skip this step if you use Atlas. For a local replica set, start MongoDB with an existing data folder:

```bash
mongod --dbpath /path/to/data --replSet rs0
```

The first time only, open `mongosh` in another terminal and run:

```js
rs.initiate()
```

### 3. Configure the server

```bash
cp server/.env.example server/.env
```

In `server/.env`, set at least `MONGODB_URI`, `JWT_SECRET` and `ACCESS_CODE`. Replace the example values with your own. To generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

The client needs no configuration for local development.

### 4. Run the app

Use two terminals, both in the project root:

```bash
npm run server:dev   # API on http://localhost:5000
```

```bash
npm run client:dev   # App on http://localhost:5173
```

Open <http://localhost:5173>, choose **Register with Access Code**, and enter the `ACCESS_CODE` from your `server/.env`.

To check that the API is running, open <http://localhost:5000/api/health>.

## Environment variables

Never commit `.env` files. The server checks its variables at startup and stops with a clear message if one is missing or invalid.

### Server (`server/.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `MONGODB_URI` | Yes | – | MongoDB connection string |
| `JWT_SECRET` | Yes | – | Signs session tokens. At least 32 characters. |
| `ACCESS_CODE` | Yes | – | Code that a new user must enter to register |
| `CLIENT_URL` | Yes | – | Frontend address allowed to call the API, such as `http://localhost:5173` |
| `NODE_ENV` | No | `development` | `development`, `production` or `test` |
| `PORT` | No | `5000` | Server port |
| `JWT_EXPIRES_IN` | No | `7d` | How long a session lasts |
| `ALLOWED_ORIGINS` | No | – | More allowed frontend origins, separated by commas |
| `COOKIE_DOMAIN` | No | – | Cookie domain, for use across subdomains |
| `COOKIE_SAMESITE` | No | `lax` | `lax`, `strict` or `none` |
| `USE_CUSTOM_DNS` | No | On outside production | Uses Google DNS for lookups. Set to `false` to use your system's DNS. |
| `AUTH_CACHE_TTL_SECONDS` | No | `45` | How long session lookups are cached |
| `AUTH_CACHE_MAX_ENTRIES` | No | `1000` | Maximum size of that cache |
| `ENABLE_QUERY_PROFILING` | No | `true` | Turns database query profiling on or off |
| `SLOW_QUERY_THRESHOLD_MS` | No | `100` | Time after which a query counts as slow |
| `IMAGEKIT_PRIVATE_KEY` | For MemoSpace and Three Second Video uploads | – | ImageKit private key. Keep it on the server. |
| `IMAGEKIT_URL_ENDPOINT` | No | – | Only if ImageKit delivers your files from its own domain |
| `MEMOSPACE_MAX_IMAGE_MB` | No | `25` | Largest photo |
| `MEMOSPACE_MAX_VIDEO_MB` | No | `100` | Largest video |
| `MEMOSPACE_MAX_AUDIO_MB` | No | `25` | Largest audio file |
| `THREE_SECOND_VIDEO_MAX_UPLOAD_MB` | No | `200` | Largest video that can be sent. Only its three seconds are stored. |
| `THREE_SECOND_VIDEO_FILM_PART_MB` | No | `20` | Size of the pieces a yearly film is stored in |
| `FFMPEG_PATH` | No | – | Path to FFmpeg, if it is not found by itself |

### Client (`client/.env`, optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:5000/api` in development, `/api` in production | Address of the API |

Vite builds this value into the app. Leave it unset for a production build where the server also serves the frontend.

## Scripts

Run these from the project root.

| Command | What it does |
| --- | --- |
| `npm run server:dev` | Starts the API and restarts it when a file changes |
| `npm run client:dev` | Starts the Vite development server (`npm run dev` does the same) |
| `npm run build` | Builds the client and copies it to `server/public` |
| `npm start` | Starts the server, which also serves the built client |
| `npm run server:test` | Runs the server tests (`npm test` does the same) |
| `npm --prefix client test` | Runs the client tests |
| `npm --prefix server run check:three-second-video` | Checks FFmpeg and your ImageKit account with one small file, which is deleted again |
| `npm --prefix server run migrate:someday` | Adds the default "Other" category to Spaces without one. The server also does this at startup. |

## Project structure

```text
My-Chapters/
├── client/                  React app
│   ├── public/              Icons
│   └── src/
│       ├── components/      Shared UI and navigation
│       ├── context/         Toast notifications
│       ├── features/        One folder per section, with its pages, components, hooks, API calls and tests
│       ├── layouts/         Signed-in and signed-out page layouts
│       ├── lib/             Axios, query client and query keys
│       ├── routes/          App routes
│       └── styles/          Sass styles
├── server/                  Express API
│   ├── src/
│   │   ├── config/          Environment, database and allowed origins
│   │   ├── constants/       Fixed values for each feature
│   │   ├── controllers/     Request handling
│   │   ├── middleware/      Authentication, validation, uploads and errors
│   │   ├── models/          Mongoose models
│   │   ├── routes/          API routes
│   │   ├── services/        Business logic
│   │   ├── utils/           Shared helpers
│   │   └── validators/      Zod schemas
│   ├── scripts/             Benchmarks and load tests
│   └── tests/               API tests
├── docs/                    Detailed documentation
└── scripts/                 Production build and checks
```

A request passes through **route → middleware → controller → service → model**.

## API overview

All routes start with `/api`. Everything except the health check, signup, signin and logout needs a signed-in user.

| Base path | Purpose |
| --- | --- |
| `GET /api/health` | Server status |
| `/api/auth` | Signup, signin, logout and the current user |
| `/api/dashboard` | Dashboard overview |
| `/api/dayflow` | Templates, schedules, calendar and analytics |
| `/api/gymflow` | Templates, weekly schedule, workouts and analytics |
| `/api/spendwise` | Dashboard, salary, categories, expenses, income, savings, loans and the 365-Day Savings Challenge |
| `/api/someday` | Categories and items |
| `/api/goodbits` | Entries by month or date, and past memories |
| `/api/memospace` | Templates, songs, memories and media |
| `/api/yearly-goals` | Years, goals, items and completion |
| `/api/habitflow` | Habits, daily check-ins and yearly figures |
| `/api/three-second-video` | Daily clips and yearly films |

Responses share one format:

```json
{ "success": true, "message": "User fetched successfully", "data": {} }
```

```json
{ "success": false, "message": "Validation failed", "errors": [{ "field": "email", "message": "Invalid email address format" }] }
```

## Security

- Each user belongs to one Space. The server takes the Space from the session, never from the request.
- The session token is kept in an HttpOnly cookie, and logging out revokes the session.
- Passwords are hashed with bcrypt.
- Requests that change data are rejected if they come from an unapproved origin.
- Signup and signin are each limited to 10 requests per 15 minutes per IP address.
- MemoSpace and Three Second Video files are stored as private and opened through signed links that expire.

See [docs/SECURITY.md](docs/SECURITY.md) for details.

## Testing

```bash
npm run server:test
npm --prefix client test
```

- The server tests need the required variables in `server/.env`, but not your database. They use a temporary in-memory MongoDB, which is downloaded on the first run.
- MemoSpace and Three Second Video tests use a local stand-in for ImageKit, so no account is needed.
- Three Second Video tests make real videos with FFmpeg, and are skipped without it.

`node scripts/verify-production.js` checks a built app that is running on port 5000. It registers a test account in the connected database, so do not run it against production data.

## Deployment

The app runs as a single Node.js service. The build script supports [Render](https://render.com), and other Node.js hosts should work with the same settings.

| Setting | Value |
| --- | --- |
| Root directory | Project root |
| Build command | `npm run build` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Before going live:

1. Set `NODE_ENV=production`.
2. Set `MONGODB_URI` to a replica set, such as a MongoDB Atlas cluster.
3. Use a new, random `JWT_SECRET`.
4. Choose a private `ACCESS_CODE`. Do not keep the one from `.env.example`.
5. Set `CLIENT_URL` to the exact HTTPS address of the app.
6. Add the ImageKit key if you use MemoSpace or Three Second Video.

## Documentation

| Document | Contents |
| --- | --- |
| [API documentation](docs/API_DOCUMENTATION.md) | Authentication endpoints and response format |
| [Frontend documentation](docs/FRONTEND_DOCUMENTATION.md) | Routing, authentication state and styling |
| [Design system](docs/DESIGN_SYSTEM.md) | Colours, light and dark theme, typography and components |
| [Security](docs/SECURITY.md) | Sessions, cookies and request protection |
| [Testing](docs/TESTING.md) | Authentication tests and Postman guide |
| [Someday API](docs/SOMEDAY_API.md) | Someday endpoints and rules |
| [Someday testing](docs/SOMEDAY_TESTING.md) | Someday tests and manual checks |
| [MemoSpace](docs/MEMOSPACE.md) | Setup, uploads, limits and gallery templates |
| [Yearly Goals](docs/YEARLY_GOALS.md) | Data, rules and endpoints |
| [HabitFlow](docs/HABITFLOW.md) | Data, rules and endpoints |
| [Three Second Video](docs/THREE_SECOND_VIDEO.md) | Rules, video processing, yearly film, limits and endpoints |

## License

No license has been chosen for this project yet. Until one is added, all rights are reserved by the author.
