# BrailleVision S014 confidence results

These raw scores were regenerated through the recognition API using the three
original S014 crops and the saved baseline YOLOv8n checkpoint. The regenerated
counts below 0.80 match the original test notes. The three crops are views of
the same physical sheet. Each API response reconstructed all 102 reference cells,
including 19 word spaces per crop.

## Files

- `S014-confidence-arrays.json` contains the three complete, unrounded arrays.
- `api-responses/` contains the exact API response bodies for the three clear
  crops and a separate retake example from the supplied blurry photo. All four
  responses returned HTTP 200. The retake response has
  `rescan_required: true`, `quality_reasons: ["braille_at_crop_edge"]`, and
  an empty confidence array.
- `S014-cells.csv` has one row per cell occurrence, with its position, expected
  and decoded character, six-bit pattern, score, and review flag. A word space
  is a literal space in the character columns and is marked by `is_word_space`.
- `S014-threshold-sweep.csv` shows how many correct cell occurrences would be
  flagged at each threshold using a strict less-than comparison.
- `S014-reference.txt` is the four-line transcription used as the answer key.

## How to interpret the scores

`confidence[i]`, `braille_matrix[i]` and `braille_cells[i]` describe the same
cell in reading order. Array indices start at zero. Cell lines and columns
start at one. Word spaces occupy entries and use all-zero patterns. Newlines
are represented in `translated_text` and via cell line numbers.

At 0.80, C01, C02 and C03 would flag 4, 5 and 1 correct cell occurrences,
respectively. If any one flag forced a retake, all three clear crops would
trigger it. These are simulated review flags from the API scores. The learning
app's handling still needs to be tested.

The score is the lowest detector confidence among the raised dots accepted for
the cell. An inferred word space takes the lower score of its neighbours.
Treat the score as a review signal. For an accepted photo, the learning app can
show the recognized text and highlight low-score cells for confirmation. Use
`rescan_required` to handle the backend's image-quality retake request.
The 0.25 detector cutoff operates earlier, when selecting dot detections.

S014 measures how often a threshold flags correct cells on this sheet. To
select a threshold for marking, also test incorrect recognitions on additional
sheets and measure how often those errors are flagged.
