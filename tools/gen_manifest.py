#!/usr/bin/env python3
"""gen_manifest.py — 生成 ZeldaOOTMAP 增量更新清单 (app/update/manifest.json)。

设计对齐 TOTKmap：
- map 段：urlMode="path"，直接指向 https://oot.yalin.site/，仅收录 app/ 下 Git 已入库文件（跳过 update/），
  客户端比对本地 app/ sha256，只下载变更文件。
- nav 段：urlMode="hash"，内容寻址复制到 app/update/files/<sha256>，每次生成自动清理旧的废弃哈希文件，
  仓库只保留当前最新一份。

用法示例：
  python tools/gen_manifest.py \
      --nav-dir release/OOTNavi-Debug --nav-version v1.1.0 \
      --map-dir app --map-version V1.1.0 \
      --out app/update \
      --site-url https://oot.yalin.site/
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time

NAV_INCLUDE_FILES = {"OOTNavi.exe", "README.txt"}
MAP_SKIP_DIRS = {"update"}
MAP_SKIP_FILES = {".DS_Store", "Thumbs.db", ".gitattributes"}
MAP_SKIP_SUFFIX = (".tmp", ".bak", ".log")


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 16), b""):
            h.update(chunk)
    return h.hexdigest()


def compute_build_fingerprint(entries):
    h = hashlib.sha256()
    for e in sorted(entries, key=lambda x: x["p"]):
        h.update(f"{e['p']}:{e['h']}:{e['s']}\n".encode("utf-8"))
    return h.hexdigest()[:8]


def git_tracked_relpaths(root):
    try:
        r = subprocess.run(
            ["git", "-C", root, "ls-files", "."],
            capture_output=True, text=True, encoding="utf-8", check=True,
        )
        items = {ln.strip().replace("\\", "/") for ln in r.stdout.splitlines() if ln.strip()}
        return items if items else None
    except Exception:
        return None


def scan_map_dir(map_dir):
    tracked = git_tracked_relpaths(map_dir)
    entries = []
    total_bytes = 0
    for dirpath, dirnames, filenames in os.walk(map_dir):
        dirnames[:] = sorted(d for d in dirnames if d not in MAP_SKIP_DIRS)
        for fn in sorted(filenames):
            if fn in MAP_SKIP_FILES or fn.endswith(MAP_SKIP_SUFFIX):
                continue
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, map_dir).replace("\\", "/")
            if tracked is not None and rel not in tracked:
                continue
            size = os.path.getsize(full)
            digest = sha256_file(full)
            entries.append({"p": rel, "h": digest, "s": size})
            total_bytes += size
    entries.sort(key=lambda x: x["p"])
    return entries, total_bytes


def scan_nav_dir(nav_dir, files_out_dir):
    os.makedirs(files_out_dir, exist_ok=True)
    entries = []
    total_bytes = 0
    keep_hashes = set()
    for fn in sorted(NAV_INCLUDE_FILES):
        full = os.path.join(nav_dir, fn)
        if not os.path.isfile(full):
            continue
        size = os.path.getsize(full)
        digest = sha256_file(full)
        keep_hashes.add(digest)
        dst = os.path.join(files_out_dir, digest)
        if not os.path.isfile(dst) or os.path.getsize(dst) != size:
            shutil.copy2(full, dst)
        entries.append({"p": fn, "h": digest, "s": size})
        total_bytes += size

    # 清理不再被引用的旧哈希文件，避免 git 仓库膨胀
    for existing in os.listdir(files_out_dir):
        if existing not in keep_hashes:
            p = os.path.join(files_out_dir, existing)
            if os.path.isfile(p):
                os.remove(p)

    entries.sort(key=lambda x: x["p"])
    return entries, total_bytes


def main():
    ap = argparse.ArgumentParser(description="生成 ZeldaOOTMAP 增量更新清单")
    ap.add_argument("--nav-dir", required=True, help="包含 OOTNavi.exe 与 README.txt 的目录")
    ap.add_argument("--nav-version", required=True, help="导航程序版本号，如 v1.1.0")
    ap.add_argument("--nav-note", action="append", default=[], help="导航更新要点（可多次指定）")
    ap.add_argument("--map-dir", required=True, help="离线地图目录（通常为 app）")
    ap.add_argument("--map-version", required=True, help="地图版本号，如 V1.1.0")
    ap.add_argument("--map-note", action="append", default=[], help="地图更新要点（可多次指定）")
    ap.add_argument("--out", default="app/update", help="输出目录（默认 app/update）")
    ap.add_argument("--site-url", default="https://oot.yalin.site/", help="在线站点根地址")
    args = ap.parse_args()

    site_url = args.site_url.rstrip("/") + "/"
    files_url = site_url + "update/files/"
    os.makedirs(args.out, exist_ok=True)
    files_out_dir = os.path.join(args.out, "files")

    nav_files, nav_bytes = scan_nav_dir(args.nav_dir, files_out_dir)
    if not nav_files:
        print(f"ERROR: 未在 {args.nav_dir} 中找到 OOTNavi.exe", file=sys.stderr)
        sys.exit(1)

    map_files, map_bytes = scan_map_dir(args.map_dir)
    if not map_files:
        print(f"ERROR: 未在 {args.map_dir} 中找到任何地图文件", file=sys.stderr)
        sys.exit(1)

    manifest = {
        "schema": 1,
        "generated": time.strftime("%Y-%m-%dT%H:%M:%S+0800"),
        "filesUrl": files_url,
        "nav": {
            "version": args.nav_version,
            "build": compute_build_fingerprint(nav_files),
            "notes": args.nav_note or ["修复新版 Longshot (longshot-game.exe) 实时定位与存档自动同步"],
            "urlMode": "hash",
            "filesUrl": files_url,
            "files": nav_files,
            "count": len(nav_files),
            "bytes": nav_bytes,
        },
        "map": {
            "version": args.map_version,
            "build": compute_build_fingerprint(map_files),
            "notes": args.map_note or ["网页端支持直选存档免安装自动监听与地图设置开关控制"],
            "urlMode": "path",
            "filesUrl": site_url,
            "files": map_files,
            "count": len(map_files),
            "bytes": map_bytes,
        },
    }

    out_path = os.path.join(args.out, "manifest.json")
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(
        f"OK: {out_path}\n"
        f"  nav: {args.nav_version} (build={manifest['nav']['build']}, {len(nav_files)} files, {nav_bytes/1024/1024:.2f} MB)\n"
        f"  map: {args.map_version} (build={manifest['map']['build']}, {len(map_files)} files, {map_bytes/1024/1024:.2f} MB)"
    )


if __name__ == "__main__":
    main()
