-- ==============================================================================
-- 14_website_gallery_seed_existing.sql
-- Restores the original website gallery photos into the owner-managed gallery.
--
-- Run AFTER 13_website_gallery.sql, once, in the Supabase SQL editor.
--
-- These rows point to the images already hosted on the public website
-- (Netlify, /img/...). They are intentionally NOT copied into Supabase Storage:
-- the original files remain where they always were, and the owner can hide or
-- remove each row from the admin portal just like a newly uploaded image.
--
-- Idempotent: rows are inserted only when the same public_url is not present.
-- ==============================================================================

SET search_path = public, extensions;

WITH existing_images (storage_path, public_url, title, alt_text, category, sort_order) AS (
    VALUES
        ('legacy/Calyvia-house.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-house.jpg',
         'Calyvia Residence', 'Calyvia Residence', 'Outdoors', 0),
        ('legacy/Calyvia-reception.jpeg',
         'https://calyviawellness.co.ke/img/Calyvia-reception.jpeg',
         'Reception Area', 'Reception Area', 'Interior', 1),
        ('legacy/Calyvia-arielview1.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-arielview1.jpg',
         'Meditation Garden', 'Meditation Garden', 'Outdoors', 2),
        ('legacy/Calyvia-beds.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-beds.jpg',
         'Private Accommodation', 'Private Room', 'Rooms', 3),
        ('legacy/Calyvia-outdoor.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-outdoor.jpg',
         'Group Therapy Space', 'Group Therapy Room', 'Therapy', 4),
        ('legacy/Calyvia-kitchen.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-kitchen.jpg',
         'Kitchen', 'Kitchen', 'Interior', 5),
        ('legacy/Calyvia-food.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-food.jpg',
         'Food Served', 'Food Served', 'Wellness', 6),
        ('legacy/Calyvia-conferenceroom.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-conferenceroom.jpg',
         'Conference Room', 'Conference Room', 'Therapy', 7),
        ('legacy/Calyvia-lounge.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-lounge.jpg',
         'Residents Lounge', 'Lounge Area', 'Interior', 8),
        ('legacy/Calyvia-leisureroom.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-leisureroom.jpg',
         'Creative Workshop', 'Art Therapy Room', 'Wellness', 9),
        ('legacy/Calyvia-outdoorrest.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-outdoorrest.jpg',
         'Evening Terrace', 'Terrace View', 'Outdoors', 10),
        ('legacy/Calyvia-medicroom.jpg',
         'https://calyviawellness.co.ke/img/Calyvia-medicroom.jpg',
         'Medical Office', 'Medical Office', 'Therapy', 11)
)
INSERT INTO public.website_gallery_images
    (storage_path, public_url, title, alt_text, category, sort_order, is_visible, uploaded_by)
SELECT
    e.storage_path,
    e.public_url,
    e.title,
    e.alt_text,
    e.category,
    e.sort_order,
    TRUE,
    NULL
FROM existing_images e
WHERE NOT EXISTS (
    SELECT 1
    FROM public.website_gallery_images g
    WHERE g.public_url = e.public_url
       OR g.storage_path = e.storage_path
);

-- Verification:
-- SELECT id, title, public_url, sort_order
-- FROM public.published_website_gallery_images
-- ORDER BY sort_order;
