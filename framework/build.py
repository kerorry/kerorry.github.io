#!/usr/bin/env python3
"""把 framework/ 源码构建为自包含静态站点，输出到仓库根目录的 dist/。

规则：
  - 仅内联本地 CSS / JS，CDN 外链保持原样
  - CSS 中的相对 url() 资源改写为站点根绝对路径，避免内联后路径错位
  - 页面级内联 CSS/JS 打 data-page-asset 标记，配合 SPA 切换注入
  - 带 defer 的本地脚本内联后改由 DOMContentLoaded 触发，保持执行时机
  - 复制其余静态文件（partials / json / favicon / assets 等）到 dist/
  - 每次运行先清空 dist/ 再全量写入，幂等可重复执行

用法：python framework/build.py
"""

import re
import shutil
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent
DST = SRC.parent / "dist"

LINK_RE = re.compile(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>')
SCRIPT_RE = re.compile(r'<script\s+src="([^"]+)"(\s+defer)?\s*></script>')
CSS_URL_RE = re.compile(r'url\(\s*["\']?([^"\')]+)["\']?\s*\)')


def is_remote(ref):
    return ref.startswith(("http://", "https://", "//"))


def resolve_local(ref, html_path):
    """按 HTML 所在位置解析本地资源路径，返回相对 SRC 的路径。"""
    if ref.startswith("/"):
        rel = ref.lstrip("/")
    else:
        rel = str((html_path.parent / ref).relative_to(SRC)).replace("\\", "/")
    path = (SRC / rel).resolve()
    if not path.is_relative_to(SRC.resolve()):
        raise ValueError(f"资源越出源码目录: {ref}")
    return rel, path


def rewrite_css_urls(css_text, css_path):
    """把 CSS 中的相对 url() 改写为站点根绝对路径，避免内联后按页面目录解析出错。"""
    def repl(match):
        ref = match.group(1).strip()
        if is_remote(ref) or ref.startswith(("data:", "#", "/")):
            return match.group(0)
        asset = (css_path.parent / ref).resolve()
        if not asset.is_file():
            raise FileNotFoundError(f"CSS 引用的资源不存在: {css_path} -> {ref}")
        rel = asset.relative_to(SRC.resolve()).as_posix()
        return f'url("/{rel}")'

    return CSS_URL_RE.sub(repl, css_text)


def safe_js(js_text):
    """避免 JS 内容中的 </script> 提前闭合内联标签。"""
    return js_text.replace("</script>", "<\\/script>")


def is_page_asset(rel):
    """非全站公共目录（css/、js/）下的资源视为页面级资源。"""
    return not rel.startswith(("css/", "js/"))


def build_html(html_path):
    text = html_path.read_text(encoding="utf-8")
    stats = {"css": 0, "js": 0, "url_rewrite": 0, "defer": 0}

    def replace_link(match):
        ref = match.group(1)
        if is_remote(ref):
            return match.group(0)
        rel, path = resolve_local(ref, html_path)
        if not path.is_file():
            raise FileNotFoundError(f"CSS 不存在: {html_path.name} -> {ref}")
        source = path.read_text(encoding="utf-8")
        css = rewrite_css_urls(source, path)
        stats["url_rewrite"] += len(CSS_URL_RE.findall(source))
        stats["css"] += 1
        if is_page_asset(rel):
            return f'<style data-page-asset="css" data-page-asset-key="{rel}">\n{css}\n    </style>'
        return f"<style>\n{css}\n    </style>"

    def replace_script(match):
        ref, defer = match.group(1), match.group(2)
        if is_remote(ref):
            return match.group(0)
        rel, path = resolve_local(ref, html_path)
        if not path.is_file():
            raise FileNotFoundError(f"JS 不存在: {html_path.name} -> {ref}")
        js = safe_js(path.read_text(encoding="utf-8"))
        stats["js"] += 1
        if defer:
            js = f"document.addEventListener('DOMContentLoaded', function () {{\n{js}\n}});"
            stats["defer"] += 1
        tag = '<script data-page-asset="js">' if is_page_asset(rel) else "<script>"
        return f"{tag}\n{js}\n    </script>"

    text = LINK_RE.sub(replace_link, text)
    text = SCRIPT_RE.sub(replace_script, text)
    return text, stats


def copy_static():
    copied = []
    for item in sorted(SRC.rglob("*")):
        if not item.is_file():
            continue
        rel = item.relative_to(SRC).as_posix()
        # 项目说明与许可证只属于仓库根目录，不随站点产物发布
        if rel in ("build.py", ".gitignore", "README.md", "LICENSE"):
            continue
        if rel.startswith(("css/", "js/", "__pycache__/")):
            continue
        # partials/*.html 是运行时 fetch 依赖，必须复制；其余 HTML/CSS/JS 已内联
        if rel.endswith((".html", ".css", ".js")) and not rel.startswith("partials/"):
            continue
        target = DST / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(item, target)
        copied.append(rel)
    return copied


def clean_dst():
    """逐文件清空产物目录，避免整目录删除受系统回收站机制限制。"""
    if not DST.exists():
        return
    for item in sorted(DST.rglob("*"), key=lambda p: len(p.parts), reverse=True):
        try:
            if item.is_file() or item.is_symlink():
                item.unlink()
            elif item.is_dir():
                item.rmdir()
        except OSError as exc:
            print(f"[WARN] 无法清理 {item.relative_to(DST)}: {exc}", file=sys.stderr)
    try:
        DST.rmdir()
    except OSError:
        pass


def main():
    clean_dst()
    DST.mkdir(parents=True, exist_ok=True)

    htmls = sorted(
        p for p in SRC.rglob("*.html")
        if not p.relative_to(SRC).as_posix().startswith("partials/")
    )
    total = {"css": 0, "js": 0, "url_rewrite": 0, "defer": 0}
    for html in htmls:
        rel = html.relative_to(SRC)
        out = DST / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        built, stats = build_html(html)
        out.write_text(built, encoding="utf-8")
        for k in total:
            total[k] += stats[k]
        print(f"[HTML] {rel.as_posix()}  css={stats['css']} js={stats['js']} "
              f"url重写={stats['url_rewrite']} defer包装={stats['defer']}")

    copied = copy_static()
    print(f"[STATIC] 复制 {len(copied)} 个静态文件")
    print(f"[DONE] 输出至 {DST} | 内联 CSS {total['css']}、JS {total['js']}、"
          f"URL 改写 {total['url_rewrite']}、defer 包装 {total['defer']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
