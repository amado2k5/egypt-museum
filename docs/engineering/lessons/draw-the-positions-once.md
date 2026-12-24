Summary: draw the positions as a picture and look at it once: a swapped latitude and longitude passes every test on the numbers and fails the eye at once.

The records hold a position as latitude, longitude (`geo`), and GeoJSON holds it as longitude, latitude. In Egypt both
numbers lie between 22 and 36, so a swapped pair is still "inside the country" for a check of the ranges. The first
night picture of the home page (24 December 2026) had its lights in the sea; all tests passed.

How to apply:
- Name the order at the place where the two meet, as `site/lib/night.ts` does.
- Test with two real places in one direction: Aswan lies below Cairo, Siwa lies to the left of it (`tests/home.test.ts`).
- Look at the picture.
