# muse design

## Idea
The calm of Zen Browser with the familiar layout of Spotify and Apple Music. The twist: no bottom player bar. Video sits in a right-hand dock that becomes the room when friends join.

## Layout
- A tinted **frame** holds everything, with 8px gaps.
- Left: library sidebar (220px), directly on the frame.
- Middle: main panel, inset, 12px radius.
- Right: video dock (about 360px), inset. Hidden until something plays. The player is never smaller than 200 x 200.
- Under 900px: dock moves to the top, sidebar becomes a bottom tab bar.
- Compact mode: the sidebar hides and slides in on hover or keyboard focus.

## Color
Users pick a frame theme. Panels and text stay neutral.

| Theme | Light frame | Dark frame |
|---|---|---|
| Coral (default) | `#e9c3b4` | `#4a322b` |
| Sage | `#c3d3b8` | `#2f3b2c` |
| Mist | `#bccbe0` | `#2b3548` |
| Plum | `#d6c4de` | `#3d3046` |

| Token | Light | Dark |
|---|---|---|
| panel | `#f7f4ee` | `#242220` |
| text | `#2b2624` | `#eeeae4` |
| text-soft | `#57504b` | `#bdb6ae` |

- Define these as CSS variables. Components never use raw hex.
- Selected row and primary button take the frame color.
- The frame may have a soft two-tone gradient and fine grain. Nothing else does.
- Playlist colors appear as a small bar or square, never as large text.

## Type
- Newsreader italic: wordmark and page titles only.
- Figtree: everything else. 14px base, weights 400 and 600.

## Shape and motion
- Radius: 12px panels, 8px controls and thumbnails.
- No drop shadows on panels. Separate with the frame.
- Transitions of 150 to 250ms. Respect reduced motion.

## Do not
- Purple-blue gradients, glass blur, glow
- Grids of identical cards with icon, heading and blurb
- All-caps eyebrow labels, emoji as icons
- Gradient text

## Always
- Visible focus ring, full keyboard use
- Text contrast of at least 4.5:1
- Sentence case
