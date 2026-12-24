# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["mlx-whisper", "faster-whisper", "av<16"]
# ///
"""Makes a DRAFT of the captions of one film or sound, with two speech models that run on this machine.

  uv run tools/media/transcribe.py <slug> <language>

The first model (whisper-large-v3-turbo) gives the words and their times. The second (faster-whisper small) hears the
same sound again, and the tool prints every place where the two do not agree. The draft goes to
$EGYPT_WORK/media-work/captions/<slug>.<language>.vtt. It is not the caption file: a reviewer reads it against the
second model and against any text of the source, corrects it, writes [unclear] where nobody can tell, and puts it at
content/en/av/<slug>.<language>.vtt. A model writes words where there is only noise, so a transcript of a sound
without speech means nothing (docs/engineering/lessons/).
"""
import difflib, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.environ.get("EGYPT_RAW", "/Volumes/LaCie/egypt-museum-raw")
WORK = os.environ.get("EGYPT_WORK", "/Volumes/egypt-build/out")
OUT = os.path.join(WORK, "media-work", "captions")
LINE, LONG = 42, 6.5


def cues(words):
    """Captions of at most two lines of 42 letters and about 6.5 seconds, cut at the end of a sentence or a phrase."""
    out, now = [], []
    size = lambda ws: len("".join(w[0] for w in ws).strip())
    for i, w in enumerate(words):
        if now and (size(now + [w]) > 2 * LINE - 4 or w[2] - now[0][1] > LONG or w[1] - now[-1][2] > 1.2):
            # Go back to the last comma of the caption, when there is one in its second half.
            cut = max((k + 1 for k in range(len(now)) if re.search(r"[,;:]$", now[k][0]) and size(now[:k + 1]) > size(now) / 2), default=len(now))
            out.append(now[:cut]); now = now[cut:]
        now.append(w)
        if re.search(r"[.!?]$", w[0]) and size(now) > 24:
            out.append(now); now = []
    return out + ([now] if now else [])


def lines(text):
    """One or two lines, the two as equal as the words allow."""
    if len(text) <= LINE: return text
    spots = [m.start() for m in re.finditer(" ", text)]
    at = min(spots, key=lambda k: abs(k - len(text) / 2))
    return text[:at] + "\n" + text[at + 1:]


def clock(s):
    return f"{int(s // 3600):02d}:{int(s // 60) % 60:02d}:{s % 60:06.3f}"


def main(slug, lang):
    piece = next(p for p in json.load(open(os.path.join(ROOT, "schema", "film-sound-shapes.json"), encoding="utf8"))["pieces"] if p["slug"] == slug)
    os.makedirs(OUT, exist_ok=True)
    wav = os.path.join(OUT, f"{slug}.wav")
    cut = ["-ss", str(piece["cut"][0]), "-t", str(piece["cut"][1] - piece["cut"][0])] if piece.get("cut") else []
    subprocess.run(["ffmpeg", "-v", "error", "-y", *cut, "-i", os.path.join(RAW, piece["from"]), "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
    import mlx_whisper
    from faster_whisper import WhisperModel
    first = mlx_whisper.transcribe(wav, path_or_hf_repo="mlx-community/whisper-large-v3-turbo", language=lang, word_timestamps=True, condition_on_previous_text=False)
    words = [(w["word"], float(w["start"]), float(w["end"])) for s in first["segments"] for w in s.get("words", [])]
    second = " ".join(s.text for s in WhisperModel("Systran/faster-whisper-small", compute_type="int8", cpu_threads=4).transcribe(wav, language=lang, condition_on_previous_text=False)[0])
    plain = lambda t: re.findall(r"[\w'-]+", t.lower())
    a, b = plain("".join(w[0] for w in words)), plain(second)
    match = difflib.SequenceMatcher(None, a, b, autojunk=False)
    print(f"{slug}: {len(a)} words and {len(b)} words, {match.ratio():.1%} the same")
    for kind, i, j, k, l in match.get_opcodes():
        if kind != "equal": print(f"  … {' '.join(a[max(0, i - 4):i])} [{' '.join(a[i:j])} | {' '.join(b[k:l])}]")
    path = os.path.join(OUT, f"{slug}.{lang}.vtt")
    parts = cues(words)
    with open(path, "w", encoding="utf8") as f:
        f.write("WEBVTT\n")
        for n, c in enumerate(parts):
            end = c[-1][2] + 0.4
            if n + 1 < len(parts): end = min(end, parts[n + 1][0][1])
            f.write(f"\n{clock(c[0][1])} --> {clock(end)}\n{lines(''.join(w[0] for w in c).strip())}\n")
    print(path)


if __name__ == "__main__":
    main(*sys.argv[1:3])
