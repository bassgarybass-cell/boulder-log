"""Serial, warmed latency checks on two representative working images."""
import gc
import platform
import torch
from common import *
from models import Detector, ShadowFormer, AutomaticSAM, retinex


def main():
    torch.set_num_threads(6)
    rows = []
    for method in ["lsd", "elsed", "deeplsd", "hawpv3", "sold2", "shadowformer", "efficient12", "efficient24"]:
        if method in ["lsd", "elsed", "deeplsd", "hawpv3", "sold2"]:
            device = "cpu" if method in ["lsd", "elsed", "sold2"] else "mps"
            model = Detector(method, device)
            run = lambda image: model(image)[-1]
        elif method == "shadowformer":
            device = "mps"
            model = ShadowFormer(device)
            run = lambda image: model(image)[-1]
        else:
            device = "mps"
            model = AutomaticSAM(device, grid=12 if method == "efficient12" else 24)
            run = lambda image: model(image)[-1]
        for name in ["yellow-real", "wc-render-3"]:
            image = read_rgb(ROOT/"results/inputs"/f"{name}.png")
            run(image)
            times = [run(image) for _ in range(3)]
            row = {"method":method, "image":name, "device":device,
                   "seconds":times, "median_seconds":float(np.median(times))}
            rows.append(row)
            print(row, flush=True)
        del model
        gc.collect()
        torch.mps.empty_cache()
    write_json(ROOT/"research/evaluation/warm-latency.json", {
        "hardware":"Apple M5 Pro, 48 GiB RAM, macOS 26.6.1",
        "torch":torch.__version__, "numpy":np.__version__,
        "threads":6, "method":"one warm-up then 3 serial synchronized runs, model loading and disk IO excluded",
        "rows":rows})


if __name__ == "__main__":
    main()
