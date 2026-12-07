# Website Content Publishing (CMS)

Staff can publish **career opportunities**, **vlogs** and **announcements** from the admin portal. Publishing triggers a Netlify build hook, and the public website (`https://calyviawellness.co.ke`) regenerates its static content from the management API. The existing website pages, branding and navigation remain intact; only new routes are added.

## What was added

| Layer | Files |
| :--- | :--- |
| Database | `supabase/sql/12_cms_public_content.sql` — `cms_posts` table + anon-safe `published_cms_posts` view |
| API | `apps/api/src/modules/cms/` — DTOs, service, controller, Netlify publisher, tests |
| Admin UI | `apps/admin/src/components/CmsManager.tsx`, nav entry in `Sidebar.tsx`, view in `app/page.tsx` |
| Shared | CMS enums, `Permission.CMS_MANAGE`, role module access in `packages/shared/src/index.ts` |
| Website | `scripts/generate-cms-content.mjs`, `src/data/cms*`, `src/components/cms/*`, `/careers`, `/vlogs`, `/news` routes, nav/footer links, sitemap updates |

## Public routes (added, not replacing anything)

- `/careers` and `/careers/:slug`
- `/vlogs` and `/vlogs/:slug`
- `/news` and `/news/:slug`

Vlogs accept YouTube, Vimeo, TikTok and Facebook links. Each is normalized server-side onto the provider's own embed host - `youtube-nocookie.com/embed/...`, `player.vimeo.com/video/...`, `tiktok.com/embed/v2/...` or `facebook.com/plugins/video.php?href=...`. Arbitrary iframe URLs are rejected by the API and re-validated by the website before rendering. Shortened links (`vm.tiktok.com`, `fb.watch`) carry no video id and are rejected with a message asking for the full link.

The published post also carries `provider` and `watchUrl`, derived from the stored embed, so the site can render the vlog as a **snippet** - cover image, title, summary, platform name and a "Watch on ..." link - alongside or instead of the embedded player.

## One-time setup (required before publishing works)

1. **Apply the database migration.** Run `supabase/sql/12_cms_public_content.sql` in the Supabase SQL editor (or `psql`) as an owner/migration role. It is idempotent. Confirm with:
   ```sql
   SELECT count(*) AS published_posts FROM public.published_cms_posts;
   ```
   A fresh database returns `0`.

2. **Create a Netlify build hook** for the `calyvia-website` site (Netlify → Site configuration → Build & deploy → Build hooks). Point it at the branch Netlify deploys. Copy the generated URL.

3. **Set the secret in Coolify only.** Add `NETLIFY_CMS_BUILD_HOOK_URL=<your Netlify build hook URL>` to the API service environment variables and restart the API. Do **not** paste the URL into chat, a repo file, or a committed `.env`. The API accepts only URLs beginning with `https://api.netlify.com/build_hooks/` and never logs the value.

4. **Push the website repo changes** to `keemx1/calyvia-website` so Netlify builds the new routes and prebuild script. Optional: set `VITE_CMS_API_URL` in Netlify's environment UI if the API origin differs from `https://api.calyviawellness.co.ke/api/v1`.

## How publishing works

1. A user with `SUPER_ADMIN`, `FACILITY_ADMIN` or `MANAGEMENT_EXECUTIVE` role opens **Administration → Website Content** in the portal.
2. They create a draft, enter plain text (HTML is stripped), and optionally add an HTTPS cover image, YouTube/Vimeo video, location, employment details or expiry date.
3. They click **Publish**. The API writes the row, sets `published_at`, emits an audit log, and calls the Netlify build hook.
4. During the rebuild, `scripts/generate-cms-content.mjs` calls `GET /api/v1/cms/published` (public, no token), sanitizes the response, and writes `src/data/cms-generated.ts` + `.json`. The sitemap generator then adds the live post routes.
5. Vite builds the static site into `out/`. The new post is live in roughly 1–2 minutes.

Editing a published post, or unpublishing it, triggers the same rebuild. Drafts are never exposed: the public endpoint reads only the `published_cms_posts` view.

## Existing site is untouched

No deployment configuration file was added or changed. The site continues to use its existing Netlify build settings and `public/_redirects` SPA fallback. The only change to the build is the `prebuild` script, which now also generates CMS data before Vite runs. If the CMS API is unreachable, the prebuild logs a warning and produces an empty list so the site still builds.

## Security properties

- `anon` and `authenticated` have **no privileges** on `cms_posts`; only `service_role` can write through RLS.
- The public view has `security_barrier = true` and hard-filters `status = 'PUBLISHED'`, `published_at <= now()` and unexpired posts.
- Content is stored as structured blocks (`heading`, `paragraph`, `list`, `quote`). There is no raw HTML field and no `dangerouslySetInnerHTML` in the website renderer.
- The website build is fail-open: if the CMS API is unavailable, the site still builds with an empty post list and the existing pages remain live.
- Build-hook failures are reported to the staff member in the portal; the post is saved and can be republished after fixing configuration.

## Verification checklist

- [ ] Migration applied; `SELECT count(*) FROM public.published_cms_posts` succeeds.
- [ ] `NETLIFY_CMS_BUILD_HOOK_URL` set in Coolify (never in the repo).
- [ ] `GET https://api.calyviawellness.co.ke/api/v1/cms/published` returns `{"posts":[],"count":0}` initially, with no auth header.
- [ ] Unauthenticated `GET /cms/posts` returns 401; non-editor roles return 403.
- [ ] Create a draft in the portal → it is absent from `/cms/published`.
- [ ] Publish it → Netlify build starts → `/careers/<slug>` (or `/vlogs/<slug>`, `/news/<slug>`) renders live.
- [ ] Unpublish → the route shows "Content not found" after the next rebuild, and the sitemap entry is removed.
- [ ] A Vlog post with a YouTube, Vimeo, TikTok or Facebook link renders an iframe with a privacy-friendly host; an invalid link is rejected on save.
- [ ] The `/vlogs` list renders a snippet card per post - cover image, title, summary, platform name and a "Watch on ..." link.

> **Website repo (`keemx1/calyvia-website`)**: the embed allow-list in the CMS renderer must add `www.tiktok.com` and `www.facebook.com` alongside `www.youtube-nocookie.com` and `player.vimeo.com`, or the two new platforms will render blank. The snippet card reads `provider`, `watchUrl`, `coverImageUrl` and `summary` from `GET /api/v1/cms/published`, which are already returned.

## Owner-managed gallery images

The `/gallery` page is also CMS-backed. Only `SUPER_ADMIN` can upload, edit, reorder, hide or remove images.

| Layer | Files |
| :--- | :--- |
| Database | `supabase/sql/13_website_gallery.sql` — `website_gallery_images`, anon-safe `published_website_gallery_images` view, `website-gallery` storage bucket; `14_website_gallery_seed_existing.sql` restores the original 12 photos |
| API | `apps/api/src/modules/gallery/` — single and batch upload, list/edit/reorder/delete endpoints, magic-byte validation, audit logs |
| Admin UI | `apps/admin/src/components/GalleryManager.tsx`, nav submodule in `Sidebar.tsx`, view in `app/page.tsx` |
| Website | `scripts/generate-gallery-content.mjs`, `src/data/gallery.ts`, `src/data/gallery-generated.*`, `GalleryGrid.tsx` |

One-time setup:

1. Apply `supabase/sql/13_website_gallery.sql` in the Supabase SQL editor. It is idempotent.
   ```sql
   SELECT count(*) AS visible_gallery_images FROM public.published_website_gallery_images;
   SELECT id, public, file_size_limit FROM storage.buckets WHERE id = 'website-gallery';
   ```
2. Run `supabase/sql/14_website_gallery_seed_existing.sql` once to restore the original 12 gallery photos into the CMS. Those rows point to the images already hosted at `https://calyviawellness.co.ke/img/...`; they are not duplicated into Supabase Storage.
3. Use the same `NETLIFY_CMS_BUILD_HOOK_URL` secret described above. Gallery changes trigger the same build hook.
4. Push `keemx1/calyvia-website` with the gallery prebuild script. No new Netlify configuration is required.

How it works:

- The owner opens **Administration → Website Content → Gallery Images** in the portal.
- Uploads accept JPEG/PNG/WebP up to 5 MB. The API checks the file signature, strips markup from text, and stores the object in Supabase Storage. Up to 12 images can be selected and uploaded together; each image gets its own title and alt text, while category, starting sort order and visibility are shared.
- The admin gallery list intentionally does not display the underlying storage URLs.
- The website's `prebuild` fetches `GET /api/v1/cms/gallery/published` (public, no token) and writes `src/data/gallery-generated.ts` + `.json`.
- If the API cannot be reached, `src/data/gallery.ts` falls back to the original bundled photos. If the API responds successfully with an empty list, the gallery is intentionally empty — this is how the owner removes the last image. That is why the seed migration above is required before the first rebuild against the new API.
- Every change records an audit event (`UPLOAD_GALLERY_IMAGE`, `UPLOAD_GALLERY_IMAGES`, `UPDATE_GALLERY_IMAGE`, `DELETE_GALLERY_IMAGE`, `REORDER_GALLERY_IMAGES`) and starts a Netlify rebuild.

Gallery checklist:

- [ ] Migration applied and original photos seeded; visible-image count is 12.
- [ ] Non-`SUPER_ADMIN` roles cannot see the Gallery Images submodule or call the gallery write endpoints.
- [ ] Unauthenticated `GET /cms/gallery` returns 401; unauthenticated `GET /cms/gallery/published` returns the visible images only.
- [ ] Upload a JPEG (single or batch) → audit trail shows the named owner and `Uploaded gallery image(s) · Website gallery` after redeploy.
- [ ] Remove the image → the site updates after the rebuild; newly uploaded files are also deleted from storage.
- [ ] Hide an image → it disappears from `/cms/gallery/published` after the rebuild.
