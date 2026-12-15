# Recorded recognition readings

Verbatim responses from Tan Jun Yew's recognition service, captured by running
it against the photographs in `sheets/`. They are his module's real output, not
hand-written fixtures.

With `RECOGNITION_MODE=replay` the gateway answers from these instead of
calling his service, matching a submitted photograph to a recording by
filename. Everything after the reading — the adapter, the confidence policy,
the marker, the feedback — runs exactly as it does live. Tests TC-163 to
TC-166 assert that replay and live produce the same marking from the same
photograph.

| Sheet | Result |
|---|---|
| `S014_C01.jpg` | 102 cells, "five ducks swim by the bank", 85.8% average confidence |
| `S014_C02.jpg` | 102 cells, same text, a second view of the sheet |
| `S014_C03.jpg` | 102 cells, same text, a third view |
| `blurry image.jpg` | rejected: `braille_at_crop_edge`, asks for a retake |

**What replay is not.** It does not run his detector. It cannot read a
photograph it has no recording for, and refuses rather than returning another
sheet's cells. It is a demonstration and development aid, never evidence
about recognition accuracy — for that, run the live service.

To record another sheet: start his service, then

    curl -X POST http://127.0.0.1:8000/api/v1/recognize \
         -F "image=@your-sheet.jpg" -o "your-sheet.json"

Put the JSON here and the photograph in `sheets/`, named identically.
