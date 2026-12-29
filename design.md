# Design notes

For people and AI agents changing this project.

## Principles

1. Motion explains a change. If it explains nothing, remove it.
2. Direct manipulation is immediate. The thing under the pointer never lags.
3. Nothing destructive happens without a preview or an undo.

## Motion

| Case | Value |
| --- | --- |
| Scrub follow | 0.1s, power2.out |
| Jump to a point | 0.22-0.35s, power3.out |
| Flick glide | 0.8s, expo.out |
| Clips settling | spring 420 / 34 |
| Neighbours during reorder | spring 700 / 45 |
| Playhead recovery | 0.6s, elastic.out(1, 0.35) |

Respect `prefers-reduced-motion`: no glide, squash or layout motion.

## Colour

Background `#12151a`, panel `#1a1f27`, text `#e9edf2`. Lime `#c8f250` marks the
playhead and primary actions. Red is only for material about to be cut.
Each scene owns one hue, used by its clip and waveform.

## Performance rules

- Never put the current time in React state.
- Cap the renderer pixel ratio at 1.5.
- Dispose GPU resources on unmount.
