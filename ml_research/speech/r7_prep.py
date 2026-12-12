"""R7 data prep for IndicVoices (Marathi + Hindi subset). Decodes audio once to a 16 kHz int16 memmap + index.
Speaker-disjoint splits (the official `valid` shares speakers with train shards, so it is NOT used as-is):
  test  = valid utterances whose speaker never appears in any downloaded train shard
  dev   = ~6% of train-shard speakers (grouped by speaker), used for checkpoint selection only
  train = remaining train-shard speakers
Drops clips > 30 s (Whisper window) and empty transcripts."""
import os, io, glob, json, hashlib, numpy as np, pandas as pd, pyarrow.parquet as pq, soundfile as sf
from concurrent.futures import ProcessPoolExecutor

ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
OUT = os.path.join(ROOT, "r7"); os.makedirs(OUT, exist_ok=True)
SR = 16000


def decode(b):
    a, sr = sf.read(io.BytesIO(b), dtype="int16", always_2d=False)
    if a.ndim > 1: a = a.mean(1).astype("int16")
    if sr != SR:
        import librosa
        a = (librosa.resample(a.astype("float32") / 32768, orig_sr=sr, target_sr=SR) * 32767).astype("int16")
    return a


def main():
    rows = []
    for lang in ("marathi", "hindi"):
        for f in sorted(glob.glob(os.path.join(ROOT, "data", "raw", "S01", lang, "*.parquet"))):
            t = pq.read_table(f, columns=["speaker_id", "duration", "normalized", "scenario"]).to_pandas()
            t["lang"] = lang; t["src_file"] = f; t["row"] = range(len(t)); t["official"] = "valid" if "valid-" in f else "train"
            rows.append(t)
    D = pd.concat(rows, ignore_index=True)
    D["text"] = D.normalized.fillna("").str.strip()
    D = D[(D.duration <= 30) & (D.text.str.len() > 0)].copy()
    split = pd.Series("drop", index=D.index)
    for lang, g in D.groupby("lang"):
        tr_spk = set(g[g.official == "train"].speaker_id)
        split[g.index[(g.official == "valid") & ~g.speaker_id.isin(tr_spk)]] = "test"
        spk = sorted(tr_spk)
        dev_spk = {s for s in spk if int(hashlib.md5(s.encode()).hexdigest(), 16) % 100 < 6}
        tri = g.index[g.official == "train"]
        split[tri] = np.where(g.loc[tri, "speaker_id"].isin(dev_spk), "dev", "train")
    D["split"] = split
    D = D[D.split != "drop"].reset_index(drop=True)
    # decode to memmap
    total = int((D.duration * SR).sum() * 1.02) + 10 ** 6
    mm = np.lib.format.open_memmap(os.path.join(OUT, "audio_int16.npy"), mode="w+", dtype="int16", shape=(total,))
    off = 0; offs, lens = np.zeros(len(D), np.int64), np.zeros(len(D), np.int64)
    with ProcessPoolExecutor(16) as ex:
        for f, g in D.groupby("src_file"):
            tbl = pq.read_table(f, columns=["audio_filepath"]).column(0).to_pylist()
            for i, a in zip(g.index, ex.map(decode, [tbl[r]["bytes"] for r in g.row], chunksize=64)):
                n = len(a); mm[off:off + n] = a; offs[i], lens[i] = off, n; off += n
            print("decoded", os.path.basename(os.path.dirname(f)), os.path.basename(f), flush=True)
    mm.flush()
    D["offset"], D["n"] = offs, lens
    D.drop(columns=["normalized", "src_file", "row"]).to_parquet(os.path.join(OUT, "index.parquet"))
    s = D.groupby(["lang", "split"]).agg(utts=("n", "size"), hours=("duration", lambda x: round(x.sum() / 3600, 2)), speakers=("speaker_id", "nunique"))
    print(s)
    ov = {l: {a + "/" + b: len(set(g[g.split == a].speaker_id) & set(g[g.split == b].speaker_id)) for a, b in (("train", "test"), ("train", "dev"), ("dev", "test"))} for l, g in D.groupby("lang")}
    print("speaker overlap", ov)
    json.dump({"summary": s.reset_index().to_dict("records"), "speaker_overlap": ov, "samples_used": int(off)}, open(os.path.join(OUT, "prep_summary.json"), "w"), indent=1, default=str)


if __name__ == "__main__":
    main()
