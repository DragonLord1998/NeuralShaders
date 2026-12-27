"""Teaches a small network how light spreads in skin, and writes it as WGSL. About three minutes on one core.

    python train/train.py              # reads reference.npz, writes weights.json and the two generated files in src/

In:  the cosine between skin and light, how round the skin is, how thick, and how much blood is in it.
Out: how much light leaves the skin, for red, green and blue, as a share of what flat, thick skin would send back under full light.
The network adds what is missing to a soft step that costs next to nothing; two hidden layers of 16, 403 numbers in all."""

import json
import sys
from pathlib import Path

import numpy as np
import torch
from reference import Reference

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "src"
WIDE = 16


def soft_step(cos, curve):
    """max(cos, 0), rounded where the skin is round. numpy or torch"""
    w = 0.02 + 0.9 * curve / (curve + 1)
    return 0.5 * (cos + (cos * cos + w * w) ** 0.5)


def inputs(cos, curve, thick, blood, exp=np.exp):
    """the four numbers the network sees, each between about -1 and 1. curve per mm, thick in mm"""
    return cos, (curve / (curve + 0.15)) * 2 - 1, exp(-thick / 4) * 2 - 1, blood


def samples(n, rng):
    """skin of every kind: flat and thick most often, as most of a body is"""
    cos = rng.uniform(-1, 1, n)
    curve = np.where(rng.random(n) < 0.15, 0.0, 10 ** rng.uniform(-3, np.log10(0.6), n))
    thick = 10 ** rng.uniform(np.log10(0.6), np.log10(40), n)
    thick = np.where(rng.random(n) < 0.15, 100.0, thick)
    return cos, curve, thick, rng.uniform(-1, 1, n)


class Net(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.a, self.b, self.c = torch.nn.Linear(4, WIDE), torch.nn.Linear(WIDE, WIDE), torch.nn.Linear(WIDE, 3)

    def forward(self, x):
        bend = lambda v: v / (1 + v.abs())  # smooth, and cheap on a graphics card
        return self.c(bend(self.b(bend(self.a(x)))))


def data(n, seed):
    ref, s = Reference(), samples(n, np.random.default_rng(seed))
    cos, curve, thick, blood = s
    want = np.concatenate([ref.leaves(*(v[i : i + 20000] for v in s)) / ref.base(None, blood[i : i + 20000]) for i in range(0, n, 20000)])
    x = np.stack(inputs(*s), 1)
    return *(torch.tensor(v, dtype=torch.float32) for v in (x, soft_step(cos, curve)[:, None], want)), s


def learn(rounds=12000):
    torch.manual_seed(3)
    torch.set_num_threads(1)
    x, start, want, _ = data(400_000, 1)
    net = Net()
    best = torch.optim.Adam(net.parameters(), 0.01)
    slower = torch.optim.lr_scheduler.OneCycleLR(best, 0.012, total_steps=rounds, pct_start=0.1)
    for i in range(rounds):
        k = torch.randint(len(x), (4096,))
        off = start[k] + net(x[k]) - want[k]
        loss = (off * off).mean() + 0.02 * off.abs().mean()
        best.zero_grad()
        loss.backward()
        best.step()
        slower.step()
        if i % 2000 == 1999:
            print(f"round {i + 1}: off by {(off.detach() ** 2).mean() ** 0.5:.4f}", flush=True)
    return net


if __name__ == "__main__":
    net = learn(int(sys.argv[1]) if len(sys.argv) > 1 else 12000)
    (HERE / "weights.json").write_text(json.dumps({k: np.round(v.detach().numpy().astype(float), 5).tolist() for k, v in net.state_dict().items()}))
    from export import write

    write()
