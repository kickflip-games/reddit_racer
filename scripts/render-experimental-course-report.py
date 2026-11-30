"""Render paired daily maps, speed/elevation profiles and silhouette comparisons.

Run with: python3 scripts/render-experimental-course-report.py comparison.json output-dir
Requires matplotlib and NumPy.
"""

import argparse
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import LineCollection
from matplotlib.colors import Normalize
from matplotlib.lines import Line2D
from matplotlib.patches import Patch


INK = "#173132"
MUTED = "#536d6b"
PAPER = "#f0f4ec"
GRASS = "#e5efdb"
GRID = "#dfe9df"
CONTROL = "#235e86"
HOLD = "#8a9399"
RECOVERY = "#9d5d20"
BRAKE = "#f3cc9b"
AIR = "#bcbdf0"


def road_arrays(track):
    points = [*track["samples"], dict(track["samples"][0], s=track["totalLength"])]
    return np.array([[point[key] for key in ("x", "z", "s", "y")] for point in points])


def road_plan(ax, row, points, width, color_scale):
    track = row["track"]
    start = track["samples"][0]
    # Insert the exact lip boundaries so the missing deck appears on the map.
    gaps = [(jump["takeoff"], jump["landing"]) for jump in track.get("jumps", [])]
    arc = np.unique(np.r_[points[:, 2], np.array(gaps).ravel()])
    x, z, y = (np.interp(arc, points[:, 2], points[:, column]) for column in (0, 1, 3))
    planar = np.column_stack((x, z))
    mid = (arc[:-1] + arc[1:]) / 2
    deck = np.ones(len(mid), dtype=bool)
    for a, b in gaps:
        deck &= (mid < a) | (mid >= b)
    segments = np.stack((planar[:-1], planar[1:]), axis=1)[deck]
    pieces = LineCollection(
        segments, cmap="viridis", norm=color_scale, linewidths=2.6, capstyle="round"
    )
    pieces.set_array(((y[:-1] + y[1:]) / 2)[deck])
    ax.add_collection(pieces)
    for crossing in row["crossings"]:
        upper = (crossing["upperS"] + np.linspace(-12, 12, 25)) % track["totalLength"]
        bridge = (np.interp(upper, arc, x), np.interp(upper, arc, z))
        ax.plot(*bridge, color=GRASS, linewidth=5.6, zorder=4)
        ax.plot(*bridge, color=plt.get_cmap("viridis")(color_scale(crossing["upperY"])),
                linewidth=2.8, zorder=5)
    ax.annotate(
        "", xy=(start["x"] + 11 * start["tx"], start["z"] + 11 * start["tz"]),
        xytext=(start["x"] - start["tx"], start["z"] - start["tz"]),
        arrowprops={"arrowstyle": "-|>", "lw": 1.4, "color": "#d45e23"}, zorder=6,
    )
    center = (planar.max(axis=0) + planar.min(axis=0)) / 2
    ax.set_xlim(center[0] - width / 2, center[0] + width / 2)
    ax.set_ylim(center[1] + width / 2, center[1] - width / 2)
    ax.set_aspect("equal")
    ax.set_xticks([])
    ax.set_yticks([])
    ax.set_facecolor(GRASS)
    for spine in ax.spines.values():
        spine.set_visible(False)


def style_axis(ax, label=None):
    ax.set_facecolor("white")
    if label:
        ax.set_ylabel(label, fontsize=8, color=MUTED)
    ax.tick_params(axis="both", labelsize=7, length=2, color=MUTED, labelcolor=MUTED)
    ax.grid(axis="y", linewidth=0.6, color=GRID)
    ax.set_axisbelow(True)
    for spine in ax.spines.values():
        spine.set_color(GRID)


def road_profile(height_axis, speed_axis, row, points, max_height, max_speed):
    length = row["track"]["totalLength"]
    held = row["policies"]["hold"]
    controlled = row["policies"][row["controlled"]]
    for axis, unit, maximum in ((height_axis, "m", max_height), (speed_axis, "m/s", max_speed)):
        style_axis(axis)
        axis.set(xlim=(0, length), ylim=(0, maximum))
        axis.set_ylabel(unit, fontsize=7, color=MUTED, rotation=0, labelpad=10, va="center")
        for flight in controlled["flights"]:
            if flight["endTick"] - flight["startTick"] >= 12:
                axis.axvspan(flight["startS"], flight["endS"], color=AIR, alpha=0.5, lw=0)
    height_axis.plot(points[:, 2], points[:, 3], color="#377c65", linewidth=1.4)
    height_axis.set_yticks([0, max_height / 2, max_height])
    height_axis.set_xticks([])
    inputs = controlled["inputs"]
    for index, transition in enumerate(inputs):
        end = inputs[index + 1]["s"] if index + 1 < len(inputs) else controlled["stoppedAt"]
        if not transition["held"]:
            speed_axis.axvspan(transition["s"], end, 0, 0.15, color=BRAKE, lw=0, zorder=3)
    for run, color in ((held, HOLD), (controlled, CONTROL)):
        profile = np.array(run["profile"])
        speed_axis.plot(profile[:, 0], profile[:, 2], color=color, linewidth=1.15)
        for crash in run["crashes"]:
            speed_axis.scatter(crash["s"], 2, marker="x", color=RECOVERY, s=9, zorder=4)
    speed_axis.set_yticks([0, 15, 30])
    speed_axis.set_xticks([0, length / 2, length], ["0 m", f"{length / 2:.0f}", f"{length:.0f}"])
    flight_count = controlled["cleanAirEvents"]
    flight_label = "clean flight" if flight_count == 1 else "clean flights"
    height_axis.text(
        0.018, 0.91, f'{flight_count} {flight_label} · {controlled["airtimeSeconds"]:.2f} s airtime',
        transform=height_axis.transAxes, va="top", color=INK, fontsize=7,
    )
    hold_time = f'{held["finishSeconds"]:.2f} s' if held["finishSeconds"] is not None else "DNF"
    speed_axis.text(
        0.018, 0.92,
        f'{controlled["finishSeconds"]:.2f} s controlled · {hold_time} hold · {controlled["meaningfulBrakes"]} brakes',
        transform=speed_axis.transAxes, va="top", color=INK, fontsize=7,
    )


def comparison_pages(report, target):
    baseline = report["baseline"]
    trial = report["experimental"]
    courses = [*baseline, *trial]
    max_height = max(4, int(np.ceil(max(row["peakElevation"] for row in courses) / 2) * 2))
    max_speed = max(
        42, max(item[2] for row in courses for run in row["policies"].values() for item in run["profile"])
    )
    scale = Normalize(0, max_height)
    legend = [
        Line2D([], [], color=CONTROL, label="Controlled speed"),
        Line2D([], [], color=HOLD, label="Always hold"),
        Patch(facecolor=BRAKE, label="Released"),
        Patch(facecolor=AIR, alpha=0.5, label="Airborne"),
        Line2D([], [], color=RECOVERY, marker="x", ls="none", label="Recovery"),
    ]
    for page in range(0, len(baseline), 6):
        paired = list(zip(baseline[page:page + 6], trial[page:page + 6]))
        fig = plt.figure(figsize=(14, 12.1), facecolor=PAPER, dpi=145)
        panel = fig.add_gridspec(
            len(paired), 2, hspace=0.69, wspace=0.12,
            left=0.035, right=0.978, top=0.813, bottom=0.06,
        )
        fig.text(0.035, 0.965, "The Daily Lap · Daily course comparison", fontsize=22, color=INK, weight="bold")
        fig.text(
            0.035, 0.925,
            f'{paired[0][0]["day"]} through {paired[-1][0]["day"]} UTC · Same physical scale within each day',
            fontsize=10, color=MUTED,
        )
        fig.legend(handles=legend, loc="upper left", bbox_to_anchor=(0.03, 0.913),
                   ncol=5, frameon=False, labelcolor=INK, handlelength=1.3, fontsize=9)
        colorbar = fig.colorbar(
            plt.cm.ScalarMappable(norm=scale, cmap="viridis"),
            cax=fig.add_axes([0.82, 0.908, 0.145, 0.01]), orientation="horizontal",
        )
        colorbar.outline.set_visible(False)
        colorbar.set_ticks([0, max_height], labels=["0 m", f"{max_height} m"])
        colorbar.ax.tick_params(labelsize=7, length=0, labelcolor=MUTED)
        for col, rows in enumerate((baseline, trial)):
            fig.text(
                0.035 + 0.5 * col, 0.861,
                f'{"Current" if col == 0 else "Playground"} · {rows[0]["track"]["generatorVersion"]}',
                fontsize=11, color=INK, weight="bold",
            )
        for i, pair in enumerate(paired):
            geometries = [road_arrays(row["track"]) for row in pair]
            width = max(np.ptp(points[:, :2], axis=0).max() for points in geometries) * 1.10
            for j, (row, points) in enumerate(zip(pair, geometries)):
                card = panel[i, j].subgridspec(2, 2, wspace=0.24, hspace=0.11, width_ratios=(1, 2))
                map_axis = fig.add_subplot(card[:, 0])
                road_plan(map_axis, row, points, width, scale)
                road_profile(fig.add_subplot(card[0, 1]), fig.add_subplot(card[1, 1]), row, points, max_height, max_speed)
                crossings = len(row["crossings"])
                map_axis.set_title(
                    f'Dec {int(row["day"][-2:])} · {row["track"]["totalLength"]:.0f} m'
                    f' · {row.get("family", "").replace("-", " ")}'
                    f'\n{crossings} {"overpass" if crossings == 1 else "overpasses"}',
                    fontsize=8, color=INK, pad=3,
                )
        fig.text(0.035, 0.018,
                 "Orange arrow marks the start. Higher roads are drawn over underpasses. "
                 "Both runs use the ranked physics with a standing start.", fontsize=8, color=MUTED)
        fig.savefig(target / f"comparison-{page // 6 + 1:02d}.png", facecolor=fig.get_facecolor())
        plt.close(fig)


def similarity_page(report, target):
    sim = report["similarity"]
    dates = [row["day"][-2:] for row in report["baseline"]]
    labels = ["Current v6", "Playground v1"]
    matrices = [np.array(sim["baselineMatrix"]), np.array(sim["experimentalMatrix"])]
    fig, axes = plt.subplots(2, 2, figsize=(11, 10), facecolor=PAPER, dpi=145)
    fig.subplots_adjust(left=0.10, right=0.94, hspace=0.4, wspace=0.26, top=0.86, bottom=0.1)
    fig.text(0.10, 0.959, "Course shape similarity", fontsize=22, color=INK, weight="bold")
    fig.text(
        0.10, 0.908,
        "0 = same silhouette after alignment. Higher scores indicate different shapes.\n"
        "The comparison removes position, scale, rotation, reflection, direction and lap start.",
        fontsize=10, color=MUTED,
    )
    upper = max(np.max(matrix) for matrix in matrices)
    for ax, matrix, label, color in zip(axes[0], matrices, labels, (HOLD, CONTROL)):
        image = ax.imshow(matrix, vmin=0, vmax=upper, cmap="YlGnBu", interpolation="nearest")
        ax.set_title(label, color=color, weight="bold")
        ax.set_xticks(range(1, len(dates), 3), dates[1::3])
        ax.set_yticks(range(1, len(dates), 3), dates[1::3])
        ax.tick_params(axis="both", labelsize=8, color=MUTED, labelcolor=MUTED)
        ax.set_xlabel("UTC day in December", color=MUTED)
    fig.colorbar(image, ax=axes[0].tolist(), shrink=0.86, pad=0.025)
    for index, title in enumerate(("Each course’s closest match", "Day-to-day shape change")):
        ax = axes[1, index]
        style_axis(ax, "Fraction of courses")
        distributions = []
        for matrix in matrices:
            if index == 0:
                masked = matrix.copy()
                np.fill_diagonal(masked, np.inf)
                distances = masked.min(axis=1)
            else:
                distances = matrix.diagonal(1)
            distributions.append(np.sort(distances))
        xmax = max(x[-1] for x in distributions) * 1.08
        for values, label, color in zip(distributions, labels, (HOLD, CONTROL)):
            fraction = np.arange(len(values) + 1) / len(values)
            ax.step(np.r_[0, values, xmax], np.r_[fraction, 1], where="post",
                    label=label, color=color, linewidth=2)
        ax.set_title(title, color=INK, weight="bold")
        ax.set(xlim=(0, xmax), ylim=(0, 1.02), xlabel="Shape distance")
        ax.legend(frameon=False, labelcolor=INK, loc="lower right", fontsize=8)
    fig.savefig(target / "similarity-comparison.png", facecolor=fig.get_facecolor())
    plt.close(fig)


def gameplay_summary(report, target):
    baseline = report["baseline"]
    trial = report["experimental"]
    dates = [int(row["day"][-2:]) for row in baseline]
    categories = np.arange(5)
    fig, axes = plt.subplots(2, 2, figsize=(12, 8), facecolor=PAPER, dpi=145)
    fig.subplots_adjust(left=0.085, right=0.965, hspace=0.4, wspace=0.27, top=0.84, bottom=0.11)
    fig.text(0.085, 0.94, "Braking, airtime and corner distribution", fontsize=22,
             color=INK, weight="bold")
    fig.text(0.085, 0.89,
             "Fastest controlled runs are chosen from four strategies, with fewer recoveries taking priority.",
             fontsize=10, color=MUTED)
    for index, (dataset, color, label) in enumerate(
        ((baseline, HOLD, "Current v6"), (trial, CONTROL, "Playground v1"))
    ):
        runs = [row["policies"][row["controlled"]] for row in dataset]
        for axis, values in zip(
            (axes[0, 0], axes[0, 1], axes[1, 0]),
            ([row["gainSeconds"] for row in dataset], [run["longestThrottleSeconds"] for run in runs],
             [run["airtimeSeconds"] for run in runs]),
        ):
            axis.plot(dates, values, ".-", color=color, alpha=0.9, label=label)
        hist = np.array([row["curvature"]["histogram"] for row in dataset]).mean(axis=0)
        axes[1, 1].bar(categories + (index - 0.5) * 0.34, hist * 100, width=0.34,
                        color=color, label=label)
    titles = [
        "Time gained over always holding", "Longest full-throttle stretch",
        "Airtime per lap", "Corner curvature",
    ]
    for ax, title, unit in zip(axes.flat, titles, ("Seconds", "Seconds", "Seconds", "% of road length")):
        style_axis(ax, unit)
        ax.set_title(title, fontsize=10, weight="bold", color=INK)
    for ax in (axes[0, 0], axes[0, 1], axes[1, 0]):
        ax.set_xlabel("UTC day in December", color=MUTED)
        ax.set_xticks(dates[::4], dates[::4])
    axes[1, 1].set_xticks(categories, ["<.004", ".004–.02", ".02–.04", ".04–.07", "≥.07"])
    axes[1, 1].set_xlabel("Absolute curvature (1/m)", color=MUTED)
    axes[0, 0].legend(frameon=False, fontsize=8, labelcolor=INK)
    fig.savefig(target / "comparison-metrics.png", facecolor=fig.get_facecolor())
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    report = json.loads(args.source.read_text())
    args.output.mkdir(parents=True, exist_ok=True)
    comparison_pages(report, args.output)
    similarity_page(report, args.output)
    gameplay_summary(report, args.output)


if __name__ == "__main__":
    main()
