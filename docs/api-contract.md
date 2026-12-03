# API contract (frontend/server/CLI)

Current default: `CONTENT_PROCESSING_MODE=local`. Member `/uploads` routes return 403; administrator maintenance remains. Cloud arrangement returns 409; worker does not process jobs. Resource text/ask read prepared caches only; ask without available text returns 409 before quota reservation/provider use. `GET /ai/status` includes `mode,memberUploads,cloudProcessing`.

Prepared text: `PUT /imports/:id/text` (own import bearer) or `PUT /admin/assets/:id/text` (admin cookie + Origin), body `{sha256,chunks:[{locator,text}],truncated}`. Requires a complete original and matching SHA. Server assigns citation IDs. Maximum 60 chunks, 2000 characters/chunk, locator 200 characters, existing 128KiB JSON body limit. Source is locally extracted text; no cloud parsing. See [local-maintenance.md](local-maintenance.md).

Stage 2 additions and precise limits are specified in [stage2-contract.md](stage2-contract.md): member upload/draft/asset routes, course aliases and packs, MATERIAL_REQUEST and attached-resource replies, resource text extraction and bounded AI ask. Existing endpoints below remain backward compatible. New asset formats are jpg/png/webp; progress additionally supports docx and image formats. GET /resources now includes total/page/pageSize and supports metadata filters.

All JSON. List endpoints return `{items: [...]}`. Error `{error: string}`. User cookies are opaque sessions. Require Origin matching APP_URL for cookie mutations. Import bearer tokens only authenticate /imports routes. Strings rendered as plain text, no HTML.

## DTOs

User: `{id,username,nickname,role:'ADMIN'|'MEMBER',major,year,bio,disabled:boolean}`. Profile optional strings may be null.
Course: `{id,slug,name,description,followed:boolean,resourceCount:number}`.
Resource: `{id,title,kind:'COURSE'|'GENERAL'|'LITERATURE',author,description,source,tags:string[],courseId,course:{id,name}|null,format:'pdf'|'epub'|'txt'|'docx'|'pptx'|'xlsx',fileSize:number,status:'DRAFT'|'PUBLISHED'|'HIDDEN',createdAt,publishedAt,bookmarked:boolean,uploadedBy:{id,nickname}}`.
Topic: `{id,title,content,category:'QUESTION'|'READING'|'WRITING'|'GENERAL',courseId,course:{id,name}|null,resolved:boolean,createdAt,author:{id,username,nickname},commentCount:number}`.
Comment: `{id,content,createdAt,deleted:boolean,author:{id,username,nickname},parentId,replies:Comment[]}`. GET returns root comments and replies. Deleted comments retain tombstone text. No HTML/markdown rendering.
CheckIn: `{id,date:'YYYY-MM-DD',content,type:'STUDY'|'READING'|'WRITING'|'OTHER',visibility:'MEMBERS'|'PRIVATE',minutes:number|null,user:{id,nickname},createdAt}`.
Quote: `{id,text,author,source,date:'YYYY-MM-DD'}`. /quotes/today may return null if never scheduled, otherwise latest scheduled date <= Beijing today (retain actual date).
Notification: `{id,text,href,read:boolean,createdAt}`.
Progress: `{format:'pdf'|'epub'|'txt',position:string,percentage:number}` with percentage 0..100.

## Member endpoints

- POST /auth/login `{username,password}` -> `{user}` + cookie; POST /auth/register `{username,nickname,password,inviteCode}` -> `{user}` + cookie; POST /auth/logout -> `{ok:true}`.
- GET /me -> `{user}`; PATCH /me `{nickname,major,year,bio}` -> `{user}`.
- GET /stats -> `{members,resources,topics,todayCheckIns}` (only visible, nonprivate content counts).
- GET /courses -> items Course; POST /courses `{name,description?}` -> Course (any active member; generated slug, normalized duplicate names return 409; creator automatically follows); POST /courses/:id/follow -> `{followed}` toggle. Admin creation shares duplicate checks and may specify slug.
- GET /resources?q=&kind=&courseId=&bookmarked=1&following=1 (all optional) -> items Resource; GET /resources/:id -> Resource; POST /resources/:id/bookmark -> `{bookmarked}` toggle.
- GET /resources/:id/progress -> `{progress:Progress|null}`; PUT /resources/:id/progress Progress -> `{ok:true}`.
- GET /files/:resourceId -> private file, supports byte Range for PDF; `?download=1` sets attachment; Office always attachment.
- GET /topics?courseId=&q= -> items Topic; POST /topics `{title,content,category,courseId?}` -> Topic; GET /topics/:id -> Topic; PATCH /topics/:id `{resolved?:boolean,title?,content?}` author/admin only.
- GET /comments?targetType=RESOURCE|TOPIC&targetId=&offset=0&anchor= -> `{items:Comment[],total,offset,nextOffset,prevOffset}`; chronological bounded pages include parent context; optional anchor selects its page. POST /comments `{targetType,targetId,parentId?,content}` -> Comment; a reply to a child is stored under its root and notifies the selected child author. DELETE /comments/:id -> `{ok:true}` author/admin only.
- GET /checkins?mine=1 -> items CheckIn (without mine only public+own); POST /checkins `{content,type,visibility,minutes?}` -> CheckIn (upsert today, never arbitrary dates).
- GET /quotes/today -> `{quote:Quote|null}`.
- GET /notifications -> items Notification; PATCH /notifications `{id?:string}` -> `{ok:true}` (without id marks all read).
- POST /reports `{targetType:'RESOURCE'|'TOPIC'|'COMMENT',targetId,reason}` -> `{ok:true}`.

## Admin endpoints (ADMIN session required)

- GET /admin/overview -> `{users:User[],resources:Resource[],invites:Invite[],tokens:Token[],quotes:Quote[],reports:Report[],storage:{usedBytes,quotaBytes,freeBytes}}`.
- POST /admin/invites `{maxUses:number,expiresInDays:number}` -> `{code:string}`. Invite list `{id,uses,maxUses,expiresAt}`.
- POST /admin/tokens `{label:string}` -> `{id,token}`; DELETE /admin/tokens/:id -> `{ok:true}`. Token list `{id,label,createdAt,revoked:boolean}`.
- POST /admin/courses `{name,slug,description?}` -> Course.
- POST /admin/quotes `{text,author,source?,date}` -> Quote, replace existing date.
- PATCH /admin/users/:id `{disabled:boolean}` -> `{ok:true}`, forbid disabling self/last admin; revoke sessions and owned import tokens when disabling.
- PATCH /admin/resources/:id `{status?:'PUBLISHED'|'HIDDEN',title?,description?,author?,source?,tags?}` -> Resource; never publish without valid uploaded asset.
- PATCH /admin/reports/:id `{resolved:true}` -> `{ok:true}`. Report list `{id,reason,targetType,targetId,resolved,createdAt}`. Hidden topics not exposed in member lists/detail/comments; admin hides via PATCH /admin/topics/:id `{hidden:true}` and hides comments via DELETE /comments/:id.

## Import endpoints (Bearer token only)

- POST /imports `{key,title,kind,author?,description?,source?,tags?:string[],courseSlug?,fileName,size:number,sha256:string}` -> `{id,status:'PENDING'|'UPLOADED'|'PUBLISHED',resourceId}`. Stable key scoped by token owner; conflict on changed metadata/file. Repeats same input return same record, but active concurrent upload may return 409.
- GET /imports/:id -> same response; owner only.
- PUT /imports/:id/file raw application/octet-stream -> same response; stream, enforce actual size/hash, no buffering whole uploads, atomic publication of file, ignore user-supplied path. Uploaded/published returns existing record.
- POST /imports/:id/publish -> same response. Repeated publish no-op; refuse unfinished/hidden resources.

Default list maximum 100; accept `limit` bounded 1..100 where useful. Resource lists support explicit pagination. All resource/target reads enforce publication and owner permissions. GET requests never change auth, publication or user-authored state; extraction may populate a versioned private text cache.

Admin overview additionally returns `ai`: `configured`, `model`, `limits`, Beijing `dayStart`, `usage:{questions,arrangements,uploads,inputTokens,outputTokens}`, `activeQuestions`, `queue:{pending,running,failed}`, and recent `jobs`. Each job includes `id,resourceId,title,status,attempts,error,updatedAt,retryAllowed`; use the existing upload arrange endpoint with `?retry=1` to retry an eligible draft. Tokens are known reported usage, not a currency invoice; failure-before-response may have unreported provider usage. The API never returns the configured Key.
