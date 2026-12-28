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

