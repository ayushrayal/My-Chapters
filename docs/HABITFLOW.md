# HabitFlow

Daily tracking of habits to **build** (walking, reading) and habits to **quit** (alcohol, smoking), one calendar year at a time.

- Pages: `/habitflow` (daily check-in and a card per habit), `/habitflow/:year` (earlier years), `/habitflow/habits/:id/:year?` (one habit: heatmap, figures, months and history)
- Client: `client/src/features/habitflow`, styles in `client/src/styles/pages/_habitflow.scss`
- Server: `habitflow.*` in routes, controllers, services, validators and constants, `habit.model.js`, `habit-check-in.model.js` and `utils/habit-tracking.js`

## Data

| Collection | Holds |
| :--- | :--- |
| `habits` | Owner, name, description, `type` (`BUILD` or `QUIT`), `startDate`, `schedules`, `lastYear` |
| `habitcheckins` | Owner, `habitId`, `year`, `date`, `result` (`SUCCESSFUL` or `UNSUCCESSFUL`), `reason`, timestamps |

- A unique index on `habitId` and `date` allows one check-in per habit and day.
- `schedules` lists every frequency the habit has had as `{ from, weekdays }`, with 1 for Monday. Changing the days never rewrites earlier weeks or years.
- `lastYear` is set when a habit is deleted but its closed years are kept.
- Streaks, totals and percentages are never stored. They are calculated from the year's check-ins on every read.

## Results

| | Green, `SUCCESSFUL` | Red, `UNSUCCESSFUL` | Optional reason after red |
| :--- | :--- | :--- | :--- |
| Build | Done | Not Done | Why didn't you do it? |
| Quit | Avoided | Did It | Why did you do it? |

## Rules

- **Days:** the server sends a year as one string with a letter per day: `S` successful, `F` unsuccessful, `U` unrecorded, `P` open today, `C` still to come, `N` not scheduled, `X` before the start date.
- **Unrecorded** is a scheduled day that is over without a check-in. It is never a failure and is not part of the success rate.
- **Success rate:** successful ÷ (successful + unsuccessful). There is none before the first check-in.
- **Streaks** count scheduled days in date order. Non-scheduled days are skipped. An unsuccessful or unrecorded day ends a streak; filling in the unrecorded day joins it again. Today does not end a streak while it is open.
- **Recording:** any scheduled day from the start date until today, in the current year, once.
- **Permanent:** a saved check-in cannot be changed or removed, and neither can its reason. The server refuses it. Only deleting the habit removes its check-ins.
- **Editing:** before the first check-in everything about a habit can be edited. After it the app offers only the description; the API still takes a new name or frequency.
- **Start date:** January 1 of the current year at the earliest, December 31 of the next year at the latest. It cannot move past the first check-in.
- **Type** can change until the first check-in.
- **Frequency** changes apply from today, or from the day after the latest check-in if that is later. Before the first check-in they apply from the start date.

## Years

The check-ins of a calendar year are its tracking period. On January 1 the same habit continues with an empty heatmap, zero counts and no streak. Nothing has to be created or copied. Earlier years are read-only and keep their own figures.

Deleting a habit with closed years removes the current year and, by default, keeps the closed ones readable. Everything can also be deleted.

"Today" is the browser's date, sent as `clientDate` and checked by the server.

## API

Base path `/api/habitflow`. Every route needs a signed-in user and only reaches that user's records.
Every change returns the habit with its current year recalculated.

| Method and path | Purpose |
| :--- | :--- |
| `GET /?year=2027` | Every habit of a year with its days, reasons, figures and months; the current year by default |
| `POST /habits` | Create: `{ name, type, startDate, description?, weekdays?, requestId? }` |
| `PATCH /habits/:id` | Change any of `name`, `description`, `type`, `startDate`, `weekdays` |
| `DELETE /habits/:id?history=keep` | Delete; `history=delete` also removes closed years |
| `PUT /habits/:id/check-ins/:date` | Record a day, once: `{ result, reason? }` |

Errors: `400` invalid values, or a day that cannot be recorded, `403` the year is closed or the habit has ended, `404` not found or not yours, `409` the day already has a check-in.
