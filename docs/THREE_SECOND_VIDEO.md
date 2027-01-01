# Three Second Video

A video diary: one clip of at most 3 seconds for every day, and one film of the whole year. Page: `/three-second-video`.

## Rules

| Rule | How it works |
| --- | --- |
| One video per day | A unique index on Space, user and date. Two uploads at the same moment leave one video. |
| Missed days | Every day up to today can be filled, without a deadline. Days to come are closed. |
| Replacing | Within 24 hours of the upload of the **current** video, so a replacement gets its own 24 hours. Checked before the upload and again in the same step that saves it. |
| Locked | After that there is no way to replace or delete a video. It can still be played. |
| After December 31 | Empty days of the year stay open until its film is made, because the film needs all of them. |
| The film | Only after the year has ended, and only with a video for every day. The page lists the days that are missing. |
| Finished year | Read-only from the moment its film is being made. If that fails, it opens again. |
| A year without any video | Cannot be started after it has ended. |

Dates are those of the user's own calendar. The browser sends its date and the server accepts it only if it is the current date somewhere on Earth (`utils/calendar-date.js`), so a wrong clock cannot open a day or a film early.

## Setup

ImageKit needs the key that MemoSpace uses. There is nothing else to set on Render.

| Variable | Default | Purpose |
| --- | --- | --- |
| `IMAGEKIT_PRIVATE_KEY` | – | Shared with MemoSpace |
| `THREE_SECOND_VIDEO_MAX_UPLOAD_MB` | 200 | Largest video that can be sent. Only its three seconds are stored. |
| `THREE_SECOND_VIDEO_FILM_PART_MB` | 20 | Size of the pieces of a film. Below the raw file limit of the ImageKit plan (25 MB on the free plan). |
| `FFMPEG_PATH` | – | Only if FFmpeg is not found |

FFmpeg is looked for in this order: `FFMPEG_PATH`, the installed `ffmpeg`, the development package `ffmpeg-static`. Render's native Node.js runtime has it installed. On your computer `npm --prefix server install` brings it.

`npm --prefix server run check:three-second-video` checks FFmpeg and your real ImageKit account with one 1 MB file, which it deletes again. Run it once.

## How a clip is made

1. The browser records with `MediaRecorder` or takes a file. Anything longer than 3 seconds opens the trimmer, which only chooses a start and a length. Nothing is cut in the browser, because browsers do that differently or not at all.
2. The server checks the day before it reads the upload, then streams the file to its disk.
3. The type is read from the content (MP4, MOV or WebM). FFmpeg is told which reader to use, so a disguised playlist cannot make it open other files or addresses.
4. FFmpeg makes the clip (`services/clip-processing.service.js`): H.264, 1280 × 720 or 720 × 1280, 30 frames a second, CRF 23 with at most 2.5 Mbit/s, AAC stereo at 96 kbit/s. Phone videos are turned upright. Nothing is cropped: the rest of the frame is black. A shorter video keeps its length. Place and device details are removed.
5. Only this clip goes to ImageKit, as a private file. Then the database changes, in one transaction with the cleanup of the replaced file. If anything fails before that, the day stays as it was.

The shape (landscape or portrait) is chosen with the first video of a year and stays, because all clips of a film need the same one.

## How a film is made

All clips of a year already have the same format, so the film is **joined without encoding anything again**. There is no loss of quality, and a small server can do it.

1. `POST /years/:year/film` marks the film as `GENERATING` and answers at once.
2. In the background, one film at a time: collect the clips by date, join them, check the length, store the result.
3. A year is larger than one file may be on ImageKit's free plan (100 MB for a video). So the film is stored in pieces of 20 MB, and `GET /years/:year/film` sends them as one MP4, with seeking and download.
4. The server that works on a film renews a claim every 30 seconds. If it is stopped, the work starts again after 2 minutes: when the page is opened, or at the next server start. Pieces of the interrupted attempt are deleted.
5. A finished film is never made again and never deleted.

Measured with 365 clips of 3 seconds: joined in about 3 seconds with 73 MB of memory, 18:15 minutes long, about 180 to 200 MB.

## Data

| Collection | Holds |
| --- | --- |
| `ThreeSecondClip` | `date`, `year`, ImageKit ID, path and URL, `fileSize`, `duration`, `width`, `height`, `uploadedAt` |
| `ThreeSecondYear` | `year`, `frame`, and `film`: `status` (`GENERATING`, `READY`, `FAILED`), `progress`, `parts` (ImageKit ID, path, URL, size), `size`, `duration`, `clipCount`, `generatedAt`, `error` |
| `MediaCleanup` | ImageKit files still to be deleted, shared with MemoSpace |

Files are in the ImageKit folder `my-chapters/three-second-video`: `2027-01-02-{id}.mp4` for a day and `2027-film-{id}-001.bin` for a piece of a film.

## API

All under `/api/three-second-video`, with the usual session cookie and response format. Add `clientDate=YYYY-MM-DD`, the date in the browser.

| Method and path | Purpose |
| --- | --- |
| `GET /?year` | One year: its clips with signed URLs, missing days once it has ended, and its film |
| `POST /clips/:date` | Add. Multipart `video`, optional `startTime`, `duration` (0.5 to 3) and, for the first video of a year, `frame` (`LANDSCAPE` or `PORTRAIT`) |
| `PUT /clips/:date` | Replace, same fields. 403 once locked |
| `POST /years/:year/film` | Make the film. 403 before the year has ended, 409 with the missing days |
| `GET /years/:year/film` | The film as one MP4, with `Range`. `?download=1` to download |

Clips open through signed URLs that expire after 24 to 48 hours. The film is only sent to its signed-in owner.

## Limits

| Limit | Effect |
| --- | --- |
| Render, free instance: 0.1 CPU | Making a clip takes about 1 second of full CPU time for a 1080p video, so roughly 10 to 20 seconds there. A 4K video at 60 frames needs about 10 seconds of it, so one to two minutes. |
| Render, free instance: 512 MB memory | A 1080p video needs about 140 MB, a 4K one about 340 MB. That is close to the limit, and the instance may restart. Nothing is saved then, and the day can be tried again. Recording in the app or choosing 1080p avoids it. |
| Render, free instance: sleeps after 15 idle minutes | A film that is interrupted continues by itself. |
| Render, outbound traffic | The film passes through the server, so every complete view or download counts with its full size. Daily clips come from ImageKit directly. |
| ImageKit free plan: 3 GB in total | A year needs about 400 MB with its film, and up to 600 MB with a lot of movement. Shared with MemoSpace. |
| ImageKit free plan: video units | Clips are delivered as they are and need none. Each day needs one thumbnail. |
| Browsers | Recording needs HTTPS or `localhost`. A video the browser cannot show, such as some HEVC files on Windows, is saved with its first 3 seconds and without a preview. |
| HDR videos | Are converted to normal colours and can look a little paler. |

Plan values are from the websites of ImageKit and Render in January 2027 and can change.

## Tests

- `server/tests/three-second-video.processing.test.js` makes real videos and runs the real FFmpeg. No database.
- `server/tests/three-second-video.test.js` tests the API with MongoDB in memory and a local stand-in for ImageKit that keeps its files (`tests/fake-media-store.js`), up to a film of 366 days.
- `client/src/features/threesecondvideo/__tests__` tests the page, the recorder steps and the trimmer.

Without FFmpeg the server tests are skipped with a message.
