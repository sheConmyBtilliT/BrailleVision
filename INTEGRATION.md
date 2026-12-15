# Running the live recognition module

How to run Tan Jun Yew's Computer Vision service alongside this one, so a
photograph of a real Braille sheet is marked end to end.

This has been done and verified: a photograph of sheet S014 went through his
detector, this gateway, and the marker, and scored 6 of 6 in about 600 ms.
The notes below are what it took.

---

## What you need

From his repository (`BrailleVision-main`), the `Development` folder. It
already contains the trained weights at
`Development/runs/braillevision-baseline-v1/weights/best.pt` (about 6 MB), so
there is nothing to train.

Python 3.10 or newer. The dependencies are heavy — PyTorch, torchvision,
OpenCV and Ultralytics come to roughly 2.5 GB — so allow time and disk for the
first install.

## Install

In a terminal, in his `Development` folder:

```
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements-api.txt
```

If the PyTorch download is slow or fails, install the CPU build first and then
the rest:

```
pip install torch==2.15.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements-api.txt
```

The CPU build is enough. His service answered in about 600 ms on CPU, which is
fast enough to demonstrate.

## Run his service

From the `Development` folder, with the virtual environment active:

```
cd scripts
python -m uvicorn recognition_api:app --host 127.0.0.1 --port 8000
```

First start takes about thirty seconds while the detector loads. You will see
`Application startup complete`. Check it with `http://127.0.0.1:8000/health`,
which should answer `{"status":"ok"}`.

He also serves a demo page at `http://127.0.0.1:8000/` — useful for showing
his half on its own.

## Point this system at it

In `.env`:

```
RECOGNITION_MODE=live
RECOGNITION_URL=http://127.0.0.1:8000
```

Restart with `npm run dev`. It should print `Recognition mode: live`.

## Check it

```
npm run verify:live -- "<path to a photo>" "<path to a bad photo>"
```

His own test photographs are in `Development/final test/`. `S014_C01.jpg` is a
clean sheet and `blurry image.jpg` is one his quality check rejects. Seven
checks should pass: the photo is accepted, every word reads correctly, the
round trip is quick, a bad photo is refused with 422, the learner is told what
to do about it, and no attempt is recorded against them for a camera failure.

The words in the script are the first line of sheet S014 — *five ducks swim by
the bank*. Change them if you photograph a different sheet.

## His contract

Learned by running it, not by reading it — every assumption made beforehand
was wrong in some detail.

`POST /api/v1/recognize`, a multipart upload with the photograph in a field
named `image`. American spelling, versioned path, not a JSON body.

A successful response carries `translated_text`, `braille_matrix` (one array
of six integers per cell), `confidence` (one float per cell), `braille_cells`
(line, column, character, pattern, confidence), plus `quality_status`,
`quality_reasons`, `rescan_required` and `processing_time_ms`.

A rejected photo comes back with `rescan_required: true` and machine-readable
reasons such as `braille_at_crop_edge`. `adapter.js` turns those into
sentences a learner can act on, and `recognition.js` converts his integer
arrays into the six-character bit strings everything downstream expects.

## Two things worth knowing

**He reads a whole sheet; the answer key is per word.** One photograph of
sheet S014 returns 102 cells across 23 words. The gateway takes a single read
per submission and splits it into words by the blank cells and line breaks he
reports, then matches them to the answer key by position. If the sheet holds
more words than the assignment asks for, the extra ones are reported and
ignored rather than marked.

**His decoder handles lowercase a–z only** — no digits, punctuation or
capitals. Units 4 and 5 exist in the curriculum but cannot be demonstrated
against the live module. Keep live assignments to lowercase words.

## If it will not connect

`npm run dev` prints the mode at startup; if it says `stub`, the `.env` was
not picked up. `GET /api/health` reports the mode too.

If his service is not running, a submission fails with a message naming the
URL it tried. Set `RECOGNITION_MODE=stub` to carry on without him — the whole
system works on the stub, which is why it was built that way.
