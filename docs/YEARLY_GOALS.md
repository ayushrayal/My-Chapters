# Yearly Goals & Tasks

Goals for one calendar year, broken down as **Goal → Task → Subtask → Mini-task**. Nothing can be added inside a mini-task.

- Page: `/goals` (current year) and `/goals/:year` (previous years)
- Client: `client/src/features/yearlygoals`
- Server: `yearly-goals.*` in routes, controllers, services, validators and constants, and `utils/goal-progress.js`

## Data

| Collection | Holds |
| :--- | :--- |
| `yearlygoals` | A Main Goal: owner, `year`, title, description, target date, reflection |
| `yearlygoalitems` | A Task, Subtask or Mini-task: owner, `year`, `goalId`, `parentId` (null for a Task), `level`, title, description, target date, `completedDate`, `completedTime` |

A workspace is the `year` on each record, so a new year needs no setup and nothing carries forward.
Progress, status and the completion of parents are never stored. They are derived on every read.

## Rules

- **Progress:** each direct child has an equal share of its parent, whatever is inside it.
- **Completion:** only an item without children can be marked. A parent is completed by its children, on the date of the last one. A goal without tasks is 0%.
- **Adding** to a completed item reopens it. **Deleting** the last child leaves the parent unfinished.
- **Status:** `ACTIVE` has no target date, `PENDING` is due today or later, `INCOMPLETE` is past its target date or its year has ended, `COMPLETED` is done. The Active task filter includes Pending.
- **Dates:** target and completion dates must be in the workspace's year. A completion cannot be in the future.
- **Year end:** previous years are read-only. Until January 3, a completion dated in the previous year can still be recorded; nothing else can be changed, and it cannot be undone.

"Today" is the browser's date, sent as `clientDate` and checked by the server.

## API

Base path `/api/yearly-goals`. Every route needs a signed-in user and only reaches that user's records.
Every change to a goal or its items returns the whole updated goal.

| Method and path | Purpose |
| :--- | :--- |
| `GET /years` | Years that can be opened |
| `GET /?year=2026` | A year's goals, overview and what can be changed; the current year by default |
| `POST /goals` | Add a goal to the current year: `{ title, description?, targetDate?, requestId? }` |
| `PATCH /goals/:id` | Change title, description or target date |
| `DELETE /goals/:id` | Delete a goal with everything inside |
| `PUT /goals/:id/reflection` | Save the reflection of a completed goal: `{ reflection }` |
| `POST /goals/:id/tasks` | Add a Task |
| `POST /items/:id/children` | Add a Subtask to a Task, or a Mini-task to a Subtask |
| `PATCH /items/:id` | Change title, description or target date |
| `DELETE /items/:id` | Delete an item with everything inside |
| `POST /items/:id/completion` | Mark as completed: `{ date: "YYYY-MM-DD", time: "HH:mm" }` |
| `DELETE /items/:id/completion` | Reopen |

Errors: `400` invalid values or a wrong level, `403` the year is closed, `404` not found or not yours, `409` already completed on another date.
