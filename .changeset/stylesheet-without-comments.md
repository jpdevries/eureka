---
"@markuptips/eureka-css": patch
---

The shipped stylesheet carries no comments (10 PERF-26): `dist/eureka.css` goes from 12.3 kB to 7.9 kB gzip with
the same rules, byte for byte once comments and blank lines are set aside. The commented source still ships in
`src/`. The budget had 4 bytes left; this is the room the Quick Preview's styles needed.
