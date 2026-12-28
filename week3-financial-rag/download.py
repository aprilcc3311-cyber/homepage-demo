import csv
import hashlib
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import fitz

# 12家上市公司2025年财报
# 数据来源：巨潮资讯网

REPORTS = [
    ("002594", "比亚迪", "finalpage/2026-03-28/1225045351.PDF"),
    ("600104", "上汽集团", "finalpage/2026-04-02/1225071780.PDF"),
    ("601633", "长城汽车", "finalpage/2026-03-28/1225047452.PDF"),
    ("000625", "长安汽车", "finalpage/2026-04-11/1225093372.PDF"),
    ("601238", "广汽集团", "finalpage/2026-03-28/1225047542.PDF"),
    ("300750", "宁德时代", "finalpage/2026-03-10/1225002214.PDF"),
    ("300014", "亿纬锂能", "finalpage/2026-03-28/1225045391.PDF"),
    ("002074", "国轩高科", "finalpage/2026-04-29/1225254220.pdf"),
    ("002460", "赣锋锂业", "finalpage/2026-03-31/1225059953.PDF"),
    ("002466", "天齐锂业", "finalpage/2026-03-28/1225044817.PDF"),
    ("002050", "三花智控", "finalpage/2026-03-24/1225026522.PDF"),
    ("601689", "拓普集团", "finalpage/2026-03-24/1225026446.PDF")
]

DATA = Path(__file__).resolve().parent / "data"
PDF = DATA / "reports"


def download(item):
    code, name, path = item

    url = "https://static.cninfo.com.cn/" + path

    target = PDF / f"{code}_{name}_2025.pdf"
    temp = target.with_suffix(".part")

    try:
        print(f"正在下载：{name}", flush=True)

        subprocess.run([
            "curl",
            "-fsSL",
            "--retry", "3",
            "--max-time", "100",
            "--connect-timeout", "15",
            "-o", str(temp),
            url
        ], check=True)

        with fitz.open(str(temp), filetype="pdf") as doc:
            pages = len(doc)

            first = "".join(
                doc[i].get_text()
                for i in range(min(3, pages))
            )

            text = "".join(first.split())

            if (
                pages < 50
                or "2025" not in text
                or "年度报告" not in text
            ):
                raise ValueError("请核对财报内容")

        digest = hashlib.sha256(
            temp.read_bytes()
        ).hexdigest()

        temp.replace(target)

        print(
            f"✅ {name} 下载成功，共 {pages} 页",
            flush=True
        )

        return [
            code,
            name,
            2025,
            path.split("/")[1],
            pages,
            target.name,
            url,
            digest
        ]

    except Exception as e:
        print(f"❌ {name} 下载失败：{e}", flush=True)

    finally:
        temp.unlink(missing_ok=True)


if __name__ == "__main__":

    print("🚀 开始下载新能源汽车行业财报")

    PDF.mkdir(parents=True, exist_ok=True)

    with ThreadPoolExecutor(4) as pool:
        rows = [
            row for row in pool.map(download, REPORTS)
            if row
        ]

    with (DATA / "reports_manifest.csv").open(
        "w",
        encoding="utf-8-sig",
        newline=""
    ) as f:

        writer = csv.writer(f)

        writer.writerow([
            "code",
            "company",
            "year",
            "date",
            "pages",
            "file",
            "url",
            "sha256"
        ])

        writer.writerows(rows)

    print(f"下载成功：{len(rows)}/12")

    if len(rows) != 12:
        raise SystemExit("部分财报下载失败，请查看日志")

    print("🎉 全部财报下载完成！")
