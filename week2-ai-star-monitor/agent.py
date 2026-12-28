import os
import smtplib
import requests
import pandas as pd
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from dotenv import load_dotenv

load_dotenv()

# 五个监测项目
PROJECTS = {
    "DeepSeek": "deepseek-ai/DeepSeek-R1",
    "Qwen": "QwenLM/Qwen3",
    "LangChain": "langchain-ai/langchain",
    "Dify": "langgenius/dify",
    "Ollama": "ollama/ollama"
}

CSV_FILE = "history.csv"

TOKEN = os.getenv("GITHUB_TOKEN")
EMAIL = os.getenv("SMTP_USER")
PASSWORD = os.getenv("SMTP_PASSWORD")

now = datetime.now(timezone(timedelta(hours=8)))
today = now.strftime("%Y-%m-%d %H:%M:%S")


# 1. 获取 GitHub 数据
def get_stars(repo):
    url = f"https://api.github.com/repos/{repo}"
    headers = {}

    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"

    response = requests.get(
        url,
        headers=headers,
        timeout=30
    )
    response.raise_for_status()

    return response.json()["stargazers_count"]


# 2. 获取历史数据并计算增长率
def collect_data():

    print("🚀 Agent 自动启动")
    print("运行时间：", today)
    print("📡 正在获取 GitHub 数据...")

    if os.path.exists(CSV_FILE):
        history = pd.read_csv(CSV_FILE)
    else:
        history = pd.DataFrame()

    results = []

    for name, repo in PROJECTS.items():

        stars = get_stars(repo)
        last_stars = None

        if not history.empty:
            previous = history[
                history["项目"] == name
            ]

            if not previous.empty:
                last_stars = int(
                    previous.iloc[-1]["累计Star"]
                )

        if last_stars is not None:
            increase = stars - last_stars
            rate = (
                round(increase / last_stars * 100, 5)
                if last_stars else None
            )
        else:
            increase = None
            rate = None

        results.append({
            "时间": today,
            "项目": name,
            "累计Star": stars,
            "新增Star": increase,
            "增长率(%)": rate
        })

        print(f"✅ {name}: {stars:,} Stars")

    current = pd.DataFrame(results)

    combined = pd.concat(
        [history, current],
        ignore_index=True
    )

    combined.to_csv(
        CSV_FILE,
        index=False,
        encoding="utf-8-sig"
    )

    print("✅ 历史数据已保存")
    print(current.to_string(index=False))

    return current


# 3. 调用 GitHub Models 进行 AI 分析
def analyze(data):

    print("🤖 正在生成 AI 热度分析...")

    prompt = f"""
    你是一名AI开源项目数据分析师。
    请根据以下GitHub项目数据，
    用中文生成一份简短的热度日报。

    数据：
    {data.to_string(index=False)}

    要求：
    1. 分析累计Star排名。
    2. 比较新增Star和增长率。
    3. 给出值得关注的项目。
    4. 控制在300字以内。
    5. 缺失数据表示首次采集，不要编造增长情况。
    """

    try:
        response = requests.post(
            "https://models.github.ai/inference/chat/completions",
            headers={
                "Authorization": f"Bearer {TOKEN}",
                "Content-Type": "application/json"
            },
            json={
                "model": "openai/gpt-4o-mini",
                "messages": [
                    {"role": "user", "content": prompt}
                ]
            },
            timeout=60
        )

        response.raise_for_status()

        result = response.json()[
            "choices"
        ][0]["message"]["content"]

        if not result.strip():
            raise ValueError("模型返回空内容")

        print("✅ AI 分析完成")
        print(result)

        return result

    except (requests.RequestException,
            KeyError, IndexError, ValueError, TypeError):

        print("⚠️ 模型暂时不可用，使用统计分析继续发送")

        top = data.loc[data["累计Star"].idxmax()]

        result = (
            f"【自动统计分析】\n"
            f"本次共监测 {len(data)} 个AI开源项目。\n"
            f"累计Star最高的是 {top['项目']}，"
            f"共有 {int(top['累计Star']):,} 个Star。\n"
        )

        if data["新增Star"].notna().any():
            fastest = data.loc[
                data["新增Star"].idxmax()
            ]
            result += (
                f"本次Star净变化最大的是"
                f"{fastest['项目']}，"
                f"净变化为{int(fastest['新增Star']):+d}。"
            )
        else:
            result += "首次采集已建立数据基线。"

        return result


# 4. 自动发送邮件
def send_email(data, analysis):

    print("📧 正在发送邮件...")

    if not EMAIL or not PASSWORD:
        raise ValueError("请配置邮箱地址及SMTP授权码")

    message = EmailMessage()

    message["Subject"] = (
        f"AI开源项目热度日报 | {today}"
    )
    message["From"] = EMAIL
    message["To"] = EMAIL

    report = f"""
AI 开源项目热度自动监测日报
================================

监测时间：{today}
监测平台：GitHub
监测项目：5个

一、项目热度数据
"""

    for _, row in data.iterrows():

        increase = (
            f"{int(row['新增Star']):+d}"
            if pd.notna(row["新增Star"])
            else "首次采集"
        )

        rate = (
            f"{row['增长率(%)']:.5f}%"
            if pd.notna(row["增长率(%)"])
            else "暂无数据"
        )

        report += f"""
【{row['项目']}】
累计 Star：{int(row['累计Star']):,}
新增 Star：{increase}
增长率：{rate}
"""

    report += f"""
================================

二、项目热度分析

{analysis}

================================

本报告由 AI Star Monitor 自动生成。
下次计划运行时间：北京时间20:00。
"""

    message.set_content(report)

    # 附加历史数据
    with open(CSV_FILE, "rb") as file:
        message.add_attachment(
            file.read(),
            maintype="text",
            subtype="csv",
            filename="history.csv"
        )

    with smtplib.SMTP_SSL(
        "smtp.qq.com", 465, timeout=30
    ) as server:
        server.login(EMAIL, PASSWORD)
        server.send_message(message)

    print("✅ 邮件已提交至QQ邮箱服务器")


# 5. Agent 主程序
if __name__ == "__main__":

    print("=" * 50)
    print("AI 开源项目热度自动监测助手")
    print("=" * 50)

    data = collect_data()
    analysis = analyze(data)
    send_email(data, analysis)

    print("🎉 Agent 全部任务执行完成！")
