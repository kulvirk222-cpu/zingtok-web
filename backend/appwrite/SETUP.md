# Appwrite database setup (one time)

The Appwrite adapter in `src/services/data/appwriteDb.js` writes documents using the attribute names below.
Create one database, then one collection per row, with these attributes. Use the collection ID shown in the
right-hand column in `src/config.js` under `appwrite.collections`.

| Collection | Attributes (name : type) |
|---|---|
| videos | id : string (size 120), ownerId : string (120), handle : string (25), caption : string (150), sound : string (60), tone : integer, src : string (2048, optional), createdAt : integer |
| reactions | id : string (200), videoId : string (120), userId : string (120), kind : string (10), createdAt : integer |
| comments | id : string (120), videoId : string (120), videoOwnerId : string (120), userId : string (120), handle : string (25), text : string (300), createdAt : integer |
| reports | id : string (120), kind : string (10), targetId : string (120), targetOwnerId : string (120), reporterId : string (120), reason : string (80), createdAt : integer |
| blocks | id : string (250), blockerId : string (120), blockedId : string (120), createdAt : integer |

Create an index on `ownerId` (videos), `videoId` (reactions, comments), `videoOwnerId` (comments), `createdAt` (all) so sorting and filtering stay fast.

**Permissions.** Appwrite is client-direct, so each collection's permissions decide who can write. For a
backup, the recommended setting is: any user can read; create is allowed only for signed-in users; reports
collection is never readable by users. For stronger protection, use the gateway instead
(see `worker/`), which checks the signed-in user itself.

Set the platform (Settings > Platforms) to your web origin and to `https://localhost` for Android, or
requests from the app will be blocked.
