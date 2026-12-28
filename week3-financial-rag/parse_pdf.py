import pdfplumber
import re
import json
import csv
from pathlib import Path

# 数据存储路径
BASE = Path(__file__).resolve().parent
DATA = BASE / "data"
PDF_DIR = DATA / "reports"
OUTPUT = DATA / "processed"

OUTPUT.mkdir(parents=True, exist_ok=True)

# 切块长度
CHUNK_SIZE = 700
OVERLAP = 100

# 读取官方来源清单
with open(
    DATA / "reports_manifest.csv",
    encoding="utf-8-sig"
) as f:
    reports = list(csv.DictReader(f))

if len(reports) != 12:
    raise ValueError("财报数量不足12份")


# 清洗文本
def clean_text(text):
    text = text.replace("\x00", "")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


# 识别章节标题
def detect_section(text, previous):
    pattern = re.compile(
        r"^第[一二三四五六七八九十百\d]+节"
        r"\s*(.{2,35})$"
    )

    for line in text.splitlines():
        line = line.strip()

        if "..." in line or "……" in line:
            continue

        if pattern.match(line):
            return line

    return previous


# 正文切块
def split_text(text):
    chunks = []
    start = 0

    while start < len(text):
        end = min(start + CHUNK_SIZE, len(text))
        chunk = text[start:end].strip()

        if chunk:
            chunks.append(chunk)

        if end == len(text):
            break

        start = end - OVERLAP

    return chunks


# 清洗表格单元格
def clean_cell(cell):
    if cell is None:
        return ""

    return str(cell).replace(
        "\n", " "
    ).strip()


# 表格转换为Markdown
def table_markdown(rows):
    if not rows:
        return ""

    width = max(len(row) for row in rows)

    lines = []

    for i, row in enumerate(rows):
        cells = row + [""] * (width - len(row))

        cells = [
            cell.replace("|", "\\|")
            for cell in cells
        ]

        lines.append(
            "| " + " | ".join(cells) + " |"
        )

        if i == 0:
            lines.append(
                "| " + " | ".join(
                    ["---"] * width
                ) + " |"
            )

    return "\n".join(lines)


# 解析单份财报
def parse_report(report, chunk_file, table_file):

    company = report["company"]
    code = report["code"]
    source = report["url"]

    pdf_path = PDF_DIR / report["file"]

    print(f"\n📖 正在解析：{company}", flush=True)

    section = "封面及其他内容"

    text_count = 0
    table_count = 0
    chunk_count = 0
    errors = 0

    with pdfplumber.open(pdf_path) as doc:

        total_pages = len(doc.pages)

        for page_number, page in enumerate(doc.pages, 1):

            # 提取当前页面文字
            text = clean_text(
                page.extract_text() or ""
            )

            # 获取章节信息
            section = detect_section(text, section)

            metadata = {
                "company": company,
                "stock_code": code,
                "year": 2025,
                "section": section,
                "page": page_number,
                "source": source,
                "source_page": (
                    f"{source}#page={page_number}"
                )
            }

            # 保存正文数据块
            for i, content in enumerate(
                split_text(text), 1
            ):

                chunk = {
                    **metadata,
                    "chunk_id": (
                        f"{code}_2025_"
                        f"P{page_number}_T{i}"
                    ),
                    "type": "text",
                    "content": content
                }

                chunk_file.write(
                    json.dumps(
                        chunk,
                        ensure_ascii=False
                    ) + "\n"
                )

                text_count += 1
                chunk_count += 1

            # 提取表格
            try:
                tables = page.find_tables()

                for table_index, table in enumerate(
            page.close()

            if page_number % 50 == 0:
                ):

                    raw_rows = table.extract()

                    if not raw_rows or len(raw_rows) < 2:
                        continue

                    rows = [
                        [
                            clean_cell(cell)
                            for cell in row
                        ]
                        for row in raw_rows
                    ]

                    if max(map(len, rows)) < 2:
                        continue

                    table_id = (
                        f"{code}_2025_"
                        f"P{page_number}_B{table_index}"
                    )

                    # 保存完整行列数据
                    table_record = {
                        **metadata,
                        "table_id": table_id,
                        "row_count": len(rows),
                        "column_count": max(
                            map(len, rows)
                        ),
                        "rows": rows
                    }

                    table_file.write(
                        json.dumps(
                            table_record,
                            ensure_ascii=False
                        ) + "\n"
                    )

                    table_count += 1

                    # 每15行切成一个表格块
                    # 每块重复保留第一行表头
                    header = rows[0]

                    for start in range(
                        1, len(rows), 15
                    ):

                        group = (
                            [header]
                            + rows[start:start + 15]
                        )

                        content = table_markdown(group)

                        chunk = {
                            **metadata,
                            "chunk_id": (
                                f"{table_id}_R{start}"
                            ),
                            "table_id": table_id,
                            "type": "table",
                            "content": content
                        }

                        chunk_file.write(
                            json.dumps(
                                chunk,
                                ensure_ascii=False
                            ) + "\n"
                        )

                        chunk_count += 1

            except Exception as e:
                errors += 1

                print(
                    f"⚠️ {company} 第{page_number}页"
                    f"表格解析异常：{e}",
                    flush=True
                )

            if page_number % 50 == 0:
                print(
                    f"  处理进度："
                    f"{page_number}/{total_pages}",
                    flush=True
                )

    print(f"✅ {company} 解析完成")
    print(f"  财报页数：{total_pages}")
    print(f"  正文块数：{text_count}")
    print(f"  表格数量：{table_count}")
    print(f"  数据块数：{chunk_count}")
    print(f"  表格异常页数：{errors}")

    return {
        "company": company,
        "code": code,
        "pages": total_pages,
        "text_chunks": text_count,
        "tables": table_count,
        "total_chunks": chunk_count,
        "table_errors": errors
    }


# 主程序
if __name__ == "__main__":

    print("=" * 50)
    print("🚀 FinLens 财报知识库解析系统")
    print("=" * 50)

    stats = []

    with (
        open(
            OUTPUT / "chunks.jsonl",
            "w",
            encoding="utf-8"
        ) as chunk_file,

        open(
            OUTPUT / "tables.jsonl",
            "w",
            encoding="utf-8"
        ) as table_file
    ):

        for report in reports:

            result = parse_report(
                report,
                chunk_file,
                table_file
            )

            stats.append(result)

    # 保存统计信息
    with open(
        OUTPUT / "statistics.csv",
        "w",
        encoding="utf-8-sig",
        newline=""
    ) as f:

        writer = csv.DictWriter(
            f,
            fieldnames=stats[0].keys()
        )

        writer.writeheader()
        writer.writerows(stats)

    total_pages = sum(
        item["pages"] for item in stats
    )

    total_tables = sum(
        item["tables"] for item in stats
    )

    total_chunks = sum(
        item["total_chunks"] for item in stats
    )

    total_errors = sum(
        item["table_errors"] for item in stats
    )

    print("\n" + "=" * 50)
    print("🎉 财报解析任务结束")
    print(f"公司数量：{len(stats)}")
    print(f"财报总页数：{total_pages}")
    print(f"提取表格数量：{total_tables}")
    print(f"知识库数据块：{total_chunks}")
    print(f"表格解析异常页数：{total_errors}")
    print("=" * 50)

    if total_chunks == 0 or total_tables == 0:
        raise RuntimeError("未成功提取正文或表格")
