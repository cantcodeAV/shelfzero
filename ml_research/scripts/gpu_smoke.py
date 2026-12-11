import json, time, platform, torch, torchvision, timm, lightgbm, sklearn, numpy, pandas, pyarrow, onnxruntime, ortools
r = {"python": platform.python_version(), "torch": torch.__version__, "cuda": torch.version.cuda,
     "cudnn": torch.backends.cudnn.version(), "gpu": torch.cuda.get_device_name(0),
     "vram_gb": round(torch.cuda.get_device_properties(0).total_memory/2**30,2),
     "capability": torch.cuda.get_device_capability(0), "bf16": torch.cuda.is_bf16_supported(),
     "torchvision": torchvision.__version__, "timm": timm.__version__, "lightgbm": lightgbm.__version__,
     "sklearn": sklearn.__version__, "numpy": numpy.__version__, "pandas": pandas.__version__,
     "pyarrow": pyarrow.__version__, "onnxruntime": onnxruntime.__version__, "ortools": ortools.__version__}
torch.manual_seed(0)
a = torch.randn(8192, 8192, device="cuda"); b = torch.randn(8192, 8192, device="cuda")
ref = (a.double() @ b.double()).float()
for dt in (torch.float16, torch.bfloat16):
    with torch.autocast("cuda", dtype=dt):
        torch.cuda.synchronize(); t = time.perf_counter()
        for _ in range(20): c = a @ b
        torch.cuda.synchronize(); el = time.perf_counter() - t
    r[f"matmul_{dt}_tflops"] = round(20*2*8192**3/el/1e12, 1)
    r[f"matmul_{dt}_rel_err"] = float(((c.float()-ref).norm()/ref.norm()).item())
# AMP training step on a real model
m = timm.create_model("mobilenetv3_large_100", pretrained=False, num_classes=4).cuda()
opt = torch.optim.AdamW(m.parameters(), 1e-4); scaler = torch.amp.GradScaler()
x = torch.randn(64, 3, 224, 224, device="cuda"); y = torch.randint(0, 4, (64,), device="cuda")
torch.cuda.reset_peak_memory_stats()
for _ in range(5):
    with torch.autocast("cuda", dtype=torch.float16): loss = torch.nn.functional.cross_entropy(m(x), y)
    opt.zero_grad(); scaler.scale(loss).backward(); scaler.step(opt); scaler.update()
r["amp_train_loss_finite"] = bool(torch.isfinite(loss).item())
r["amp_train_peak_vram_gb"] = round(torch.cuda.max_memory_allocated()/2**30, 2)
X = numpy.random.rand(5000, 10); yy = X[:,0]*3 + numpy.random.rand(5000)
bst = lightgbm.train({"objective":"quantile","alpha":0.5,"verbose":-1,"num_threads":16}, lightgbm.Dataset(X, yy), 50)
r["lightgbm_quantile_ok"] = bool(numpy.isfinite(bst.predict(X[:5])).all())
print(json.dumps(r, indent=1))
