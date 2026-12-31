# MemoSpace

Personal travel memories. A memory has a title, an optional travel date, an optional note, and photos and videos that hang in a gallery template. Every photo and video has its own optional note and audio. A memory can have background music.

## Setup

Set these on the server (Render: *Environment*). Without them the app runs normally, and MemoSpace says that storage is not set up.

| Variable | Needed | Purpose |
| --- | --- | --- |
| `IMAGEKIT_PRIVATE_KEY` | yes | Uploads, deletions and URL signing. Server only. |
| `IMAGEKIT_URL_ENDPOINT` | no | Only if your account delivers from its own domain, which is then added to the security policy. The delivery address itself is read from what ImageKit returns for each upload. |
| `IMAGEKIT_PUBLIC_KEY` | no | Only for uploads straight from a browser, which this app does not do. Not read. |
| `MEMOSPACE_MAX_IMAGE_MB`, `MEMOSPACE_MAX_VIDEO_MB`, `MEMOSPACE_MAX_AUDIO_MB` | no | Default 25, 100, 25: ImageKit's free plan. Raise them only on a larger plan. |

Keep *automatic format optimisation* on in the ImageKit dashboard (it is by default). HEIC photos need it to be shown.

## Data

| Collection | Holds |
| --- | --- |
| `Memory` | Title, date, `description` (the note about the whole trip), `templateId`, `coverMediaId` (null: first photo), `mediaCount`, `nextSortOrder`, `folderName`, `music` (`songId`, `startTime`, `endTime`, `volume`, or null) |
| `MemoryMedia` | One photo or video: ImageKit ID, path and URL, size, dimensions, duration, `sortOrder`, `note`, `audio` |
| `MemorySong` | An uploaded song: ImageKit ID, path and URL, size, duration, waveform (up to 240 numbers, only for drawing) |
| `MemoryTemplate` | A Space's own name for a template |
| `MediaCleanup` | ImageKit files and folders still to be deleted |

- Every record has `spaceId`, and all but `MediaCleanup` have `userId`. Every query filters by both.
- The template's name is not stored on memories, so a rename shows everywhere at once.
- A memory is listed once its first file has arrived. Empty ones older than a day are removed when the next memory is created.

## API

All under `/api/memospace`, with the usual session cookie and response format.

| Method and path | Purpose |
| --- | --- |
| `GET /templates` | Templates, upload limits, whether storage is ready |
| `PATCH /templates/:templateId` | Rename `{ name }` |
| `GET /songs` | The user's songs, newest first |
| `POST /songs` | Multipart `audio`, `duration` in seconds, optional `waveform` as `12,80,45` |
| `GET /memories?page&limit` | List with covers, without music |
| `POST /memories` | Create `{ title, templateId, travelDate?, description?, music? }` |
| `GET, PATCH, DELETE /memories/:id` | Read; change `{ title?, travelDate?, description?, templateId?, coverMediaId?, music? }`; delete with all files |
| `GET /memories/:id/media?page&limit` | Media in order |
| `POST /memories/:id/media` | Multipart: `files` (up to 10), and per file an optional `requestId` and `sortOrder` |
| `PUT /memories/:id/media/order` | `{ mediaIds }`, the complete new order |
| `PATCH, DELETE /memories/:id/media/:mediaId` | Change `{ note }`; delete |
| `PUT, DELETE /memories/:id/media/:mediaId/audio` | Multipart `audio`: add or replace; remove |

`music` is `{ songId, startTime, endTime, volume? }`: 1 to 60 seconds of one of the user's own songs, or null for none.

An upload answers 201 when every file was saved and 207 with one result per file when some were.

## Uploads

1. The browser checks type and size, then sends **one file per request, three at a time**. The next ones start while ImageKit is still saving, up to five in total. Each has its own progress, and a retry sends only what failed. `requestId` makes a repeated request safe.
2. Photos over 1.5 MB (JPEG, HEIC) are first made smaller in the browser: at most 7 megapixels, JPEG quality 85. The stored file then has no EXIF data such as the camera or place. "Keep photos in original quality" switches this off. Videos are always sent as they are.
3. The server checks ownership before it reads the upload, streams it to a temporary file, and recognises the type from the content, not from the name.
4. At most five files go to ImageKit at a time. They are streamed from disk with a custom `fetch` (`utils/streaming-fetch.js`), because the SDK's `files.upload()` holds the whole file in memory.
5. Files are stored as **private** in `my-chapters/memospace/{title}/images|videos|audio`, for example `memospace/Rishikesh/images`. There is no `covers` folder: a cover is one of the photos.

### Folder names

- ImageKit allows only English letters, digits, `_` and `-`, so *Goa & Hampi* becomes `Goa_Hampi`. A title without any of them, for example in Hindi, becomes `Memory`.
- A second memory with the same title gets a number: `Rishikesh_2`. This also keeps Spaces apart.
- A new title moves the files to a new folder in the background. Folders from before names were used are moved at the next server start.
- A folder is only deleted when no saved file is in it any more. Moved videos use their video units again.

The API returns signed URLs that expire after 24 to 48 hours. Anyone who is given such a URL can open that one file until then.

Deletions are recorded in the same transaction as the database change and removed once ImageKit confirms. What fails is tried again after the next deletion and at every server start.

- Deleting a photo or video deletes its file and its audio. Deleting a memory deletes every file in it, then the empty folder. Files are always deleted by their stored ImageKit file ID.
- A file that another record still uses is kept. One that is already gone counts as deleted.
- Choosing another cover never deletes anything: a cover is one of the photos, not a copy.

## Background music

- Songs belong to the user, not to a memory, and are stored in `my-chapters/memospace-songs/{spaceId}`. Deleting a memory keeps its song, because others may use it.
- The browser reads length and waveform before the upload (`utils/music.js`). A song longer than 15 minutes gets a plain waveform.
- `MemoryGallery` owns one `MusicPlayer` (`utils/music-player.js`, through `hooks/useMusicPlayer.js`). Templates and the viewer do not play music, so nothing they do can restart or double it.
- The volume follows from the position in the song: 3 seconds in, 3 seconds out, on every round. A part shorter than 6 seconds shares its time between the two.
- It starts when the visitor enters: with "Start Exploring", or by opening the Memory Book. Only memories with music have that button. If a browser still refuses, the next click or key starts it.
- The audio of a photo, and a video that plays, pause the music. It goes on at the same position.
- A link that has expired is replaced without losing the position. A fresh link alone never interrupts the music.
- The song goes through a Web Audio gain node, because iPhones ignore `audio.volume`. That needs CORS headers, which ImageKit sends.

## Limits

| Limit | Value | Effect |
| --- | --- | --- |
| ImageKit free plan, file size | 25 MB photo, 100 MB video, 25 MB audio | Checked before the upload |
| ImageKit free plan, photo resolution | 25 megapixels | Larger photos may upload but not be shown |
| ImageKit free plan, storage and traffic | 3 GB in total, 20 GB a month | About 30 full-size videos fill the storage |
| ImageKit free plan, video units | 500 a month | A video uses about 12 once: a 10-second silent 480p preview and a poster. A 720p copy is only made for a browser that cannot play the original |
| Render, one request | 100 minutes | Not reached. The server allows 30 minutes |
| Render, disk | Lost on restart | Only temporary files are kept there |
| Render, free instance | 512 MB memory, sleeps after 15 idle minutes | The first request can take a minute. A restart during an upload fails those files, and they can be retried |

Plan values are from ImageKit's and Render's websites in December 2026 and can change.

## Templates

| ID | What it is | Drawn with |
| --- | --- | --- |
| `curved-gallery` | A corridor to walk through | Three.js |
| `orbit-gallery` | Every item around a central point, each with a line to it | HTML elements and a canvas for the lines |
| `3d-world-gallery` | A floating park in space, with the items on its walls | Three.js |
| `memory-book` | A travel scrapbook that opens, with pages to turn | HTML elements in CSS 3D |

All of them show the same records in the same order. IDs never change; names can be edited per Space. The template of a memory can be changed on its edit page: that only changes `templateId`, no file or record of its media.

- **Orbit Gallery** (`templates/orbit-gallery`): `layout.js` places the items along a loosened sunflower spiral and moves overlapping ones apart. `orbit-stage.js` handles dragging, zooming and opening.
- **3D World Gallery** (`templates/world-gallery`): `layout.js` makes the walls as long as the items need. Up to 5 items hang on the back wall, up to 26 on three walls, more on four, and from 57 on in rows. `environment.js` builds the park, `camera-rig.js` moves the camera, `world-scene.js` ties it together.
- Walls with their back to the camera fade away. Items close to the camera get larger files, and one video at a time plays silently.
- The 3D World draws nothing 45 seconds after the last input, in a hidden tab, or while an item is open. On a slow device it lowers its resolution.
- **Memory Book** (`templates/memory-book`):
  - `binding.js` puts 2 to 4 items on a page, in order, and adds a title page and covers. On a screen that is too narrow for two pages it shows one taller page at a time.
  - `page-layout.js` tries several designs for each page, takes the one that shows its photos largest, and puts up to 3 stickers into the largest empty spots. Nothing is random: a page looks the same every time.
  - `book-stage.js` moves everything. A page that is turned is copied into upright strips that follow the curve of `paper.js`; it is removed when the page has landed. Only the open pages and their neighbours exist.
  - It uses `translate`, `rotate` and `scale`, never `transform`, because the app switches that off for people who prefer less motion. They see the pages change at once.
  - `Sticker.jsx` has all drawings, `theme.js` the papers and cover colours.
- `templates/shared` holds what several use: gestures, keys, and the way to an opened item and back.

| In the Memory Book | Mouse or touchpad | Phone | Keyboard |
| --- | --- | --- | --- |
| Open | Click the cover | Tap the cover | Right or Space |
| Next or previous page | Click beside the photos on the right or left half, drag a page, or scroll | Swipe or tap | Right, Left, Space |
| Front or back cover | | | `Home`, `End` |
| Look at a photo | Click it | Tap it | Tab, then Enter. Escape goes back |

An open memory is only for looking. On top of it is a back icon, and for an opened item with a note or audio an icon that hides them. Changes are made on the edit page. A template with a dark background sets `isDark` in the registry, which makes the icons white.

| In the 3D World | Touchpad or mouse | Phone | Keyboard |
| --- | --- | --- | --- |
| Forward and back | Scroll or pinch | Pinch | `W` `S`, up and down |
| Turn | Drag, or two fingers sideways | Drag | Left and right |
| Sideways, up and down | Drag with the right button or Shift | Two fingers | `A` `D`, `E` `Q` |
| Go to a place | Double click the floor or a wall | Double tap | `N` `P` for the next and previous item |
| See the whole park | Double click the sky | Double tap the sky | `0` |

## Adding a template

1. Add an entry to `GALLERY_TEMPLATES` in `server/src/constants/memospace.js`. Its `id` must never change.
2. Add a renderer to `client/src/features/memospace/templates/registry.js`. The comment there lists what it receives.

Background music works without anything in the template. Only one that has to be opened first, like the book, sets `hasEntrance` and calls `onEnter()`.

The create form, opened items, notes and audio work for every template. The list is only shown when a template cannot start.

## Tests

`npm test` in `server` and in `client`. `fake-audio.js` in the client tests plays sound in the time of fake timers. The server tests run the real ImageKit SDK against a local stand-in (`tests/fake-imagekit.js`), so no account or key is needed.
