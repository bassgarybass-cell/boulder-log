# CODEX_MERGE — merged photographic cutout round (strategy 2 main line)

You are working in the git worktree `~/boulder-codex/cutout-merge` on branch `cutout-merge`
(created from strategy 2's commit `fb28e3a`). Work fully autonomously; do not ask questions.

## Context — read these first
- `~/boulder-codex/cutout-seg/cutout/REPORT.md` — **strategy 2** (segment everything with SlimSAM AMG, assign masks by colour + containment hierarchy). Best of three: 11 better / 4 same / 4 worse vs round 4. **This is the main line; this worktree already contains its code.**
- `~/boulder-codex/cutout-layer/cutout/REPORT.md` — **strategy 3** (branch `cutout-layer`, commit `a20b9b6`): holds layer over a separate volume layer, occluded volume areas filled. 10 / 4 / 5.
- `~/boulder-codex/cutout/cutout/REPORT.md` — **strategy 1** (branch `cutout`, commit `c00a776`): colour-first, per-hold crop + SlimSAM refinement. 8 / 6 / 5.
- `RESEARCH.md` in this directory (survey of mature open-source parts and licences), and `CODEX_CUTOUT.md` (the original cutout brief; its constraints still apply).
- Use `git show cutout-layer:<path>` / `git show cutout:<path>` (or `git diff fb28e3a cutout-layer -- src/lib/cutout`) to read the other strategies' code. Port ideas/code; do not merge whole branches blindly.
- Strategy 2's committed outputs (your "strategy 2" baseline images) are in `~/boulder-codex/cutout-seg/cutout/` (identical to `cutout/` at `fb28e3a` here). Treat that directory as read-only reference. You may overwrite `cutout/` in this worktree with the merged deliverables (history is in git).

## Goal
The user's direction: do not redraw holds. Precisely extract the real holds **and the volumes they sit on** from the photo (route holds are mostly highly saturated and contrast strongly with the wall), clean them (edges, colour, light), and place them on a clean background in the F1 charcoal card. Combine the best working parts of the three strategies into one pipeline that beats strategy 2.

## What to merge
Main line = **strategy 2** (segment-everything + colour assignment + containment hierarchy: big mask containing same-colour smaller masks = volume, smaller = holds on it). Add:
1. From **strategy 3**: two-layer stacking (holds layer composited over the volume layer) and filling the volume pixels occluded by foreign/removed holds with the surrounding volume colour/shading (simple, smooth fill; no invented texture). **Avoid its bugs**: the black notch on the edge of the right big yellow volume (yellow-real) and the dropped worn small hold. Keep s3's crisp straight volume edges where the edge is genuinely straight.
2. From **strategy 1**: its edge-complexity and material-purity checks (reject jagged / contaminated masks, wall-colour spill), used as quality gates / tie-breakers inside the s2 pipeline.

## Problems to fix (all seen in the three reports)
- The **rectangular cutout-layer frame** visible on the wc-render-4 card (s2). No visible layer bounds anywhere.
- **Dark/black routes and dark volumes are unreadable on the dark grey background.** Use an adaptive background (e.g. light/paper background, or a lighter charcoal plate/halo) automatically when the route/volume luminance is low; keep F1 charcoal for normal routes.
- **Neutral/grey support detection**: s2 misses thin middle supports; the rule that drops neutral blobs > 5% of the image can delete real large supports (find a better criterion: e.g. containment of route holds, boundary evidence, planar shading, not touching most of the frame); wc-render-3 lower support fragmented (s1). Supports that carry route holds must be extracted whole.
- **Small green holds look like they are floating** — they should sit visibly on their volume/wall context (contact shadow, retained volume, or subtle wall context).
- **Edge softness/blur** in s2 vs s3's crisp edges: smooth anti-aliased but sharp edges; no jaggies, no halos, no blur.
- **Speed**: s2 AMG takes ~9–11 s/photo on desktop. Try SAM grid 16×16 → 8×8 or adaptive (coarse grid + colour-seeded prompts + refinement only where needed), encode once and cache the embedding across all route colours, avoid redundant decoder calls, move heavy cleanup off the UI thread. Aim for much faster. Report measured desktop timings and an honest phone estimate (state the multiplier/assumptions; do not claim measured phone numbers).

## Hard constraints
- No custom model training. No generated-image pixels. Fully automatic: no per-photo coordinates, thresholds tuned per photo, or hand tracing.
- Only commercial-OK licences (Apache/MIT/BSD). Small on-device models only (SlimSAM already present; DeepLSD/Depth Anything V2 Small exist in `public/models/` if genuinely needed — justify any extra MB). Keep the code as simple as possible.
- Smooth anti-aliased edges. Start/top holds are **never** auto-detected or inferred.
- Keep the app minimal: F1 charcoal card style, with 原角度 (original angle) and 正面 (frontal) modes working.
- Frontal test set only: yellow-real, wall-red-blue, wc-render-1, wc-render-2, wc-render-3, wc-render-4 — the **same 19 routes** used by the three cutout strategies. Do not use the angled/side photos.
- Do not deploy, do not `git push`, do not touch Vercel. Do not modify other worktrees/branches.

## Process & deliverables (all under `cutout/`)
1. Write `cutout/PLAN.md` first (what you take from each strategy, how you fix each problem, how you will measure), and commit it.
2. Implement. **Commit on `cutout-merge` regularly** (after each meaningful step), so a usage-limit interruption never loses work. Do not commit huge intermediate renders (keep the committed outputs under ~50 MB; gitignore `cutout/validation/` and bulky per-route intermediates; keep comparisons, reports, JSON).
3. `cutout/REPORT.md` — honest: per-route better/same/worse **vs round 4 AND vs strategy 2** with one-line reasons, what came from which strategy, timings (desktop measured, phone estimated), model sizes, test results, open problems. Do not overclaim.
4. `cutout/overview.png` (all 19 routes), per-route side-by-sides `cutout/<wall>/<route>/comparison.png` with 4 panels: **original | round 4 | strategy 2 | merged**, and `cutout/yellow-volumes-closeup.png` (the small holds on the big yellow volumes in yellow-real, same 4 panels).
5. All existing tests pass (`npm test`, typecheck/lint/build, the cutout checks/UI script). Final commit on `cutout-merge`.
