import csv, json, re
from pathlib import Path
import pdfplumber

data = Path(__file__).resolve().parent / "data"
out = data / "processed"
out.mkdir(exist_ok=True)

def save(f, obj):
    print(json.dumps(obj, ensure_ascii=False), file=f)

def parse(r, chunks, tables):
    name, code = r["company"], r["code"]
    print("开始解析", name, flush=True)
    section = "封面及其他"
    texts = count = total = errors = 0

    with pdfplumber.open(data / "reports" / r["file"]) as pdf:
        pages = len(pdf.pages)

        for p, page in enumerate(pdf.pages, 1):
            text = (page.extract_text() or "").strip()

            # 自动识别财报章节
            for line in text.splitlines():
                title = re.sub(r"\s+", "", line)

                if re.fullmatch(
                    r"第[一二三四五六七八九十百0-9]+节[^.…]{2,35}",
                    title
                ):
                    section = title
                    break

            # 保存来源信息
            meta = dict(
                company=name,
                stock_code=code,
                year=2025,
                page=p,
                section=section,
                source=r["url"],
                source_page=f"{r['url']}#page={p}"
            )

            key = f"{code}_2025_P{p}"

            # 正文切块
            for i in range(0, len(text), 600):

                save(
                    chunks,
                    dict(
                        meta,
                        type="text",
                        chunk_id=f"{key}_T{i}",
                        content=text[i:i+700]
                    )
                )

                texts += 1
                total += 1

                if i + 700 >= len(text):
                    break

            # 提取表格
            try:
                grids = page.extract_tables()

            except Exception as e:
                print(name, p, "表格异常", e)
                errors += 1
                grids = []

            # 还原表格行列
            for j, grid in enumerate(grids, 1):

                if len(grid) < 2 or len(grid[0]) < 2:
                    continue

                rows = [
                    [
                        (v or "").replace("\n", " ")
                        for v in row
                    ]
                    for row in grid
                ]

                tid = f"{key}_B{j}"

                # 保存完整表格
                save(
                    tables,
                    dict(
                        meta,
                        table_id=tid,
                        rows=rows,
                        row_count=len(rows),
                        column_count=len(rows[0])
                    )
                )

                count += 1

                # 表格按15行切块
                for k in range(1, len(rows), 15):

                    group = rows[:1] + rows[k:k+15]

                    body = "\n".join(
                        " | ".join(row)
                        for row in group
                    )

                    save(
                        chunks,
                        dict(
                            meta,
                            type="table",
                            table_id=tid,
                            chunk_id=f"{tid}_R{k}",
                            content=body
                        )
                    )

                    total += 1

            # 释放内存
            page.close()

            if p % 50 == 0:
                print(name, p, "/", pages, flush=True)

    if not texts or not count:
        raise ValueError(
            f"{name} 未提取到正文或表格"
        )

    print(
        name,
        pages, "页",
        count, "张表",
        total, "块"
    )

    return [
        name,
        code,
        pages,
        texts,
        count,
        total,
        errors
    ]


# 主程序
def main():

    print("🚀 FinLens 开始解析财报")

    with (data / "reports_manifest.csv").open(
        encoding="utf-8-sig"
    ) as f:
        reports = list(csv.DictReader(f))

    if (
        len(reports) != 12
        or len({r["code"] for r in reports}) != 12
    ):
        raise ValueError("需要12家不同公司的年报")

    with (
        (out / "chunks.jsonl").open(
            "w", encoding="utf-8"
        ) as chunks,

        (out / "tables.jsonl").open(
            "w", encoding="utf-8"
        ) as tables,

        (out / "statistics.csv").open(
            "w",
            encoding="utf-8-sig",
            newline=""
        ) as stats
    ):

        writer = csv.writer(stats)

        writer.writerow([
            "company",
            "code",
            "pages",
            "text_chunks",
            "tables",
            "total_chunks",
            "table_errors"
        ])

        for report in reports:
            writer.writerow(
                parse(report, chunks, tables)
            )
            stats.flush()

    print("✅ 12家公司解析完成")
    print("✅ 正文切块保存成功")
    print("✅ 表格数据保存成功")
    print("✅ 统计文件生成成功")
    print("🎉 FinLens 财报处理完成")


if __name__ == "__main__":
    main()
