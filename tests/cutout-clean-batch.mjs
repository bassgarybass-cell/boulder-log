// Real SlimSAM evaluation on the same 19 palette entries plus newwall blue/black.
// The sources are the colour-first corrected photos; only its yellow quad is manual.
process.env.OUT ??= 'cutout-clean'
process.env.CUTOUT_CLEAN='1'
await import('./cutout-batch.mjs')
