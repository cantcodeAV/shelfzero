"""R7 ASR: Whisper on IndicVoices Marathi + Hindi (speaker-disjoint splits from r7_prep.py).
  python r7_asr.py zeroshot <hf_model>                 -> dev + test WER/CER, no training
  python r7_asr.py finetune <hf_model> [epochs] [bs]   -> fine-tune on train, select checkpoint on DEV WER, test once
Weights are saved with safetensors. Selection never looks at test."""
import os, sys, re, json, time, math, unicodedata, numpy as np, pandas as pd, torch
from torch.utils.data import Dataset, DataLoader
from transformers import WhisperForConditionalGeneration, WhisperProcessor
import jiwer

ROOT = os.environ.get("SHELFZERO_ML_ROOT", "L:/shelfzero_ml")
R7 = os.path.join(ROOT, "r7")
MODE, MODEL = sys.argv[1], sys.argv[2]
EPOCHS = int(sys.argv[3]) if len(sys.argv) > 3 else 4
BS = int(sys.argv[4]) if len(sys.argv) > 4 else 32
TAG = MODEL.split("/")[-1] + ("_ft" if MODE == "finetune" else "_zs")
OUT = os.path.join(R7, TAG); os.makedirs(OUT, exist_ok=True)
LANG = {"marathi": "mr", "hindi": "hi"}
IDX = pd.read_parquet(os.path.join(R7, "index.parquet"))
proc = WhisperProcessor.from_pretrained(MODEL)
tok, fe = proc.tokenizer, proc.feature_extractor
dev = torch.device("cuda")
torch.backends.cuda.matmul.allow_tf32 = True
# Never let the caching allocator exceed dedicated VRAM: on Windows WDDM the excess silently spills to system RAM (~3x slower).
# (VRAM cap is applied inside main(): calling CUDA at import time made every DataLoader worker create a CUDA context)


def norm(s):
    s = unicodedata.normalize("NFC", s)
    s = re.sub(r"[^\w\s]", " ", s)  # drop punctuation (Devanagari danda etc.)
    return re.sub(r"\s+", " ", s).strip()


class DS(Dataset):
    def __init__(self, df): self.df = df.reset_index(drop=True); self.mm = None
    def __len__(self): return len(self.df)
    def __getitem__(self, i):
        if self.mm is None: self.mm = np.load(os.path.join(R7, "audio_int16.npy"), mmap_mode="r")
        r = self.df.iloc[i]
        a = np.asarray(self.mm[r.offset:r.offset + r.n], dtype=np.float32) / 32768.0
        feat = fe(a, sampling_rate=16000, return_tensors="np").input_features[0]
        pre = tok.convert_tokens_to_ids([f"<|{LANG[r.lang]}|>", "<|transcribe|>", "<|notimestamps|>"])
        lab = pre + tok(r.text, add_special_tokens=False).input_ids[:440] + [tok.eos_token_id]
        return feat, lab, i


def collate(b):
    f = torch.tensor(np.stack([x[0] for x in b]))
    L = max(len(x[1]) for x in b)
    lab = torch.full((len(b), L), -100, dtype=torch.long)
    for j, x in enumerate(b): lab[j, :len(x[1])] = torch.tensor(x[1])
    return f, lab, [x[2] for x in b]


@torch.no_grad()
def evaluate(model, df, bs=32, max_n=None):
    torch.cuda.empty_cache(); model.eval(); res = {}; preds_all = []
    for lang, g in df.groupby("lang"):
        if max_n: g = g.sample(min(max_n, len(g)), random_state=0)
        dl = DataLoader(DS(g), batch_size=bs, num_workers=int(os.environ.get("NW_EVAL", "4")), collate_fn=collate, persistent_workers=False)
        hyp = []
        for f, _, _ in dl:
            with torch.autocast("cuda", dtype=torch.bfloat16):
                out = model.generate(f.to(dev, torch.bfloat16 if model.dtype == torch.bfloat16 else torch.float32), language=LANG[lang], task="transcribe", max_new_tokens=225)
            hyp += tok.batch_decode(out, skip_special_tokens=True)
        ref = [norm(t) for t in g.text]; hyp_n = [norm(h) for h in hyp]
        keep = [k for k, r in enumerate(ref) if r]
        R, Hh = [ref[k] for k in keep], [hyp_n[k] for k in keep]
        res[lang] = {"n": len(R), "WER": float(jiwer.wer(R, Hh)), "CER": float(jiwer.cer(R, Hh))}
        preds_all += [{"lang": lang, "ref": r, "hyp": h} for r, h in zip(R, Hh)]
    res["mean_WER"] = float(np.mean([res[l]["WER"] for l in LANG]))
    torch.cuda.empty_cache(); model.train(); return res, preds_all


def main():
    global model
    torch.cuda.set_per_process_memory_fraction(float(os.environ.get("VRAM_FRAC", "0.90")))
    model = WhisperForConditionalGeneration.from_pretrained(MODEL, torch_dtype=torch.float32).to(dev)
    model.generation_config.forced_decoder_ids = None
    log = {"model": MODEL, "mode": MODE, "splits": IDX.groupby(["lang", "split"]).size().to_dict().__repr__()}
    t0 = time.time()
    if MODE == "zeroshot":
        model = model.to(torch.bfloat16)
        log["dev"], _ = evaluate(model, IDX[IDX.split == "dev"])
        log["test"], P = evaluate(model, IDX[IDX.split == "test"])
    else:
        model.config.use_cache = False
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
        ACC = 2  # effective batch = BS * ACC
        model.train()  # from_pretrained returns eval mode; gradient checkpointing only runs in train mode
        tr = IDX[IDX.split == "train"]
        dl = DataLoader(DS(tr), batch_size=BS, shuffle=True, num_workers=int(os.environ.get("NW", "6")), collate_fn=collate, persistent_workers=True, prefetch_factor=4, drop_last=True)
        steps = EPOCHS * len(dl) // ACC; warm = min(500, steps // 10)
        opt = torch.optim.AdamW(model.parameters(), lr=1e-5 if "small" not in MODEL else 2e-5, weight_decay=0.01, fused=True)
        sch = torch.optim.lr_scheduler.LambdaLR(opt, lambda s: min(1, (s + 1) / warm) * max(0.0, 0.5 * (1 + math.cos(math.pi * min(1, s / steps)))))
        best, step, hist, micro = None, 0, [], 0
        eval_every = max(500, len(dl) // (2 * ACC))
        for ep in range(EPOCHS):
            for f, lab, _ in dl:
                f, lab = f.to(dev, non_blocking=True), lab.to(dev, non_blocking=True)
                with torch.autocast("cuda", dtype=torch.bfloat16):
                    loss = model(input_features=f, labels=lab).loss / ACC
                loss.backward(); micro += 1
                if micro % ACC: continue
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                opt.step(); sch.step(); opt.zero_grad(set_to_none=True); step += 1; loss = loss * ACC
                if step % 100 == 0: print(f"ep {ep} step {step}/{steps} loss {loss.item():.4f} {time.time()-t0:.0f}s maxmem {torch.cuda.max_memory_reserved()/2**30:.1f}GB", flush=True)
                if step % eval_every == 0 or step == steps:
                    model.config.use_cache = True
                    r, _ = evaluate(model, IDX[IDX.split == "dev"])
                    model.config.use_cache = False
                    hist.append({"step": step, **{k: (v if isinstance(v, float) else v["WER"]) for k, v in r.items()}}); print("DEV", hist[-1], flush=True)
                    if best is None or r["mean_WER"] < best:
                        best = r["mean_WER"]; model.save_pretrained(os.path.join(OUT, "best"), safe_serialization=True); proc.save_pretrained(os.path.join(OUT, "best"))
        log["dev_history"] = hist; log["best_dev_mean_WER"] = best
        model = WhisperForConditionalGeneration.from_pretrained(os.path.join(OUT, "best"), torch_dtype=torch.bfloat16).to(dev)
        model.generation_config.forced_decoder_ids = None
        log["dev"], _ = evaluate(model, IDX[IDX.split == "dev"])
        log["test"], P = evaluate(model, IDX[IDX.split == "test"])
    log["seconds"] = round(time.time() - t0); log["peak_vram_gb"] = round(torch.cuda.max_memory_allocated() / 2 ** 30, 2)
    pd.DataFrame(P).to_parquet(os.path.join(OUT, "test_predictions.parquet"))
    json.dump(log, open(os.path.join(OUT, "metrics.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False, default=str)
    print(json.dumps({k: log[k] for k in ("dev", "test", "seconds", "peak_vram_gb")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
