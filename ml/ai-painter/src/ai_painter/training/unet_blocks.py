"""Layer sequences shared by the discrete-pixel and structure-guided U-Nets."""


def build_double_conv_layers(nn, source: int, target: int):
    groups = min(8, target)
    return nn.Sequential(
        nn.Conv2d(source, target, 3, padding=1),
        nn.GroupNorm(groups, target),
        nn.SiLU(),
        nn.Conv2d(target, target, 3, padding=1),
        nn.GroupNorm(groups, target),
        nn.SiLU(),
    )
