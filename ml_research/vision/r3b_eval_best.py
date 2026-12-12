"""Evaluate the VAL-selected R3b checkpoint once on the test sets (used when training is stopped early by time limit)."""
import os, sys, json, torch, timm
from safetensors.torch import load_file
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import r3b_train_field as R


def main():
    BB = sys.argv[1] if len(sys.argv) > 1 else "efficientnet_b0"
    S, V2 = R.samples()
    m = timm.create_model(BB, pretrained=False, num_classes=3).cuda(); m.load_state_dict(load_file(str(R.ROOT / "r3b" / BB / "best.safetensors")))
    rep = {"backbone": BB, "note": "training stopped early by time limit; checkpoint = best V02 VAL macro-F1 epoch so far",
           "V02_val": R.metrics(V2["val"], R.predict(m, V2["val"])), "V02_test": R.metrics(V2["test"], R.predict(m, V2["test"])),
           "V01_test_in_domain_3cls": R.metrics(S["test_in_domain"], R.predict(m, S["test_in_domain"])),
           "V01_srt_out_of_source_3cls": R.metrics(S["test_out_of_source"], R.predict(m, S["test_out_of_source"]))}
    json.dump(rep, open(R.ROOT / "r3b" / BB / "report.json", "w"), indent=1); print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
