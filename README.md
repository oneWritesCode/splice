# Splice

A small browser video timeline, built as a study in how editing should feel.
Independent demo by Deepak Singh. It is not affiliated with Cardboard.

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173).

## What to try

| Action | How |
| --- | --- |
| Scrub, flick to glide | Drag the ruler or empty timeline |
| Turn snapping off | Hold Alt |
| Reorder / trim | Drag a clip / drag its edge |
| Split, delete | S, Delete |
| Undo, redo | Ctrl+Z, Ctrl+Shift+Z |
| Shuttle | J, K, L |
| Zoom around the cursor | Ctrl + scroll |
| Edit by command | Ctrl+K, then "remove silences" |

## How it works

- **The clock is outside React.** Playback writes to the DOM and the GPU directly,
  so the component tree does not re-render each frame.
- **Edits are pure functions** (`src/model.ts`). Undo is a list of past cuts.
- **Commands are previewed first.** Striped areas show what will be removed.
- **The preview is a GLSL shader** with an 8x8 ordered-dither transition.

## Stock, effects, sound and text

Import video, images and audio on the Stock page; they are saved in this browser.
The left panel adds effects, sound effects and text.

## Honest limits

- The command bar is a rule-based parser, not a language model.
- No export yet, and the timeline resets on reload. Stock files stay.
- Text and sounds do not move when clips are cut or reordered.
- The beat grid is fixed at 120 bpm.

## Next

Save the project, export with WebCodecs.

## 60 second Loom script

1. (0-10s) "I'm Deepak. I built a timeline to explore how an editor should feel."
2. (10-25s) Scrub, flick, and show the snap. Say why the playhead has weight.
3. (25-40s) Run "remove silences". Point at the preview, apply, then undo.
4. (40-50s) Trim and reorder a clip.
5. (50-60s) Show `store.ts`: why the clock is outside React. Say what you would build next.
