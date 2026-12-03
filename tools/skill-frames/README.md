# Board-frame detection: how it was tuned

`run.mjs` feeds a video file through `shared/skillframes.js` at 2 samples a second (as the
recording does) and writes the kept frames plus `sheet.png`, to judge by eye.

Measured 2026-11-15 on two 3-minute sections from archive.org (YouTube refused the lab):
3Blue1Brown, Essence of linear algebra ch. 14 (2:00–5:00), and MIT 18.06 lecture 21 (10:00–13:00).

| setting (still / change)  | 3Blue1Brown | MIT chalkboard |
|---------------------------|-------------|----------------|
| 0.03 / 0.04 (the default) | 16 frames, every new idea (matrix, "stretched by 3", rotation matrix, "eigenvalue = 1"), a few repeats of a turning cube | 14 frames of about 4 different boards |
| 0.03 / 0.08               | 8, loses the rotation matrix and the eigenvalue labels | 12 |
| 0.03 / 0.12               | 4, most ideas gone | 12 |

How still the picture is between samples: 3Blue1Brown holds still about 80% of the time
(an animation, then a pause while it's explained); the lecture about 30% (the camera pans and
cuts, the lecturer walks).

Conclusion: pixel differences can't tell "the same board from another camera angle", so a
higher threshold only throws away animation content. The default stays tuned for animations;
repeats are dropped later by the model, which sees the frames (the per-clip prompt asks it to
use a frame only when it shows something the kept ones don't).
