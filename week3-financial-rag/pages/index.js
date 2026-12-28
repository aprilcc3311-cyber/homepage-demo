import Head from "next/head";
import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  Plus,
  ArrowUp,
  ArrowUpRight,
  ChartNoAxesCombined,
  Building2,
  BookOpen,
  Globe2,
  ShieldCheck,
  FlaskConical,
  Menu,
  X,
  Layers,
  FileText,
  LoaderCircle
} from "lucide-react";

import metadata from "../indexes/metadata.json";

const companies = metadata.companies;

const questions = [
  {
    icon: ChartNoAxesCombined,
    title: "营业收入排名",
    text: "2025年营业收入排名前三的公司有哪些？"
  },
  {
    icon: FlaskConical,
    title: "研发投入",
    text: "比亚迪2025年的研发投入是多少？"
  },
  {
    icon: Globe2,
    title: "海外市场",
    text: "比亚迪在海外市场有哪些主要业务布局？"
  },
  {
    icon: ShieldCheck,
    title: "经营风险",
    text: "宁德时代在年度报告中披露了哪些经营风险？"
  }
];

export default function Home() {
  const [company, setCompany] = useState("全部公司");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [menu, setMenu] = useState(false);

  const bottom = useRef(null);
  const controller = useRef(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({
      behavior: "smooth"
    });
  }, [messages, loading]);

  function reset() {
    controller.current?.abort();
    controller.current = null;
    setMessages([]);
    setInput("");
    setLoading(false);
    setMenu(false);
    setCompany("全部公司");
  }

  async function ask(question, scope = company) {
    const text = question.trim();

    if (!text || loading) return;

    const request = new AbortController();
    controller.current = request;

    setMessages(old => [
      ...old,
      {
        role: "user",
        content: text,
        company: scope
      }
    ]);

    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          question: text,
          company: scope
        }),
        signal: request.signal
      });

      if (response.status === 404) {
        throw new Error("问答接口尚未配置，请先完成后端部署。");
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "问答服务暂时不可用");
      }

      if (!data.answer) {
        throw new Error("没有收到有效回答");
      }

      if (controller.current !== request) return;

      setMessages(old => [
        ...old,
        {
          role: "assistant",
          content: data.answer,
          sources: data.sources || []
        }
      ]);
    } catch (error) {
      if (
        error.name !== "AbortError" &&
        controller.current === request
      ) {
        setMessages(old => [
          ...old,
          {
            role: "assistant",
            content: error.message,
            error: true
          }
        ]);
      }
    } finally {
      if (controller.current === request) {
        setLoading(false);
        controller.current = null;
      }
    }
  }

  return (
    <>
      <Head>
        <title>FinLens · 财报智能助手</title>
        <meta
          name="description"
          content="新能源汽车产业链上市公司财报智能问答知识库"
        />
      </Head>

      <div className="app">
        {menu && (
          <button
            className="overlay"
            onClick={() => setMenu(false)}
            aria-label="关闭菜单"
          />
        )}

        <aside className={menu ? "sidebar open" : "sidebar"}>
          <div className="brand">
            <div className="logo">
              <ChartNoAxesCombined size={22} />
            </div>

            <span>FinLens</span>

            <button
              className="mobile close"
              onClick={() => setMenu(false)}
              aria-label="关闭"
            >
              <X size={20} />
            </button>
          </div>

          <button className="new" onClick={reset}>
            <Plus size={18} />
            新建对话
          </button>

          <div className="sideTitle">财报知识库</div>

          <div className="companyList">
            {["全部公司", ...companies].map(name => (
              <button
                key={name}
                className={
                  "company " +
                  (name === company ? "selected" : "")
                }
                onClick={() => {
                  setCompany(name);
                  setMenu(false);
                }}
              >
                {name === "全部公司" ? (
                  <Layers size={17} />
                ) : (
                  <Building2 size={16} />
                )}

                {name}

                {name === company && (
                  <span className="selectedDot" />
                )}
              </button>
            ))}
          </div>

          <div className="sideFooter">
            <BookOpen size={17} />

            <div>
              <strong>{metadata.year} 年度报告</strong>
              <small>新能源汽车产业链</small>
            </div>
          </div>
        </aside>

        <main>
          <header>
            <div className="headerLeft">
              <button
                className="mobile"
                onClick={() => setMenu(true)}
                aria-label="打开菜单"
              >
                <Menu size={22} />
              </button>

              <strong>财报智能助手</strong>

              <span className="year">
                {metadata.year}
              </span>
            </div>

            <div className="headerRight">
              <BookOpen size={16} />
              {metadata.companyCount} 家上市公司
            </div>
          </header>

          <div className="scrollArea">
            {messages.length === 0 ? (
              <div className="welcome">
                <div className="heroIcon">
                  <ChartNoAxesCombined size={35} />
                </div>

                <h1>今天想研究哪家公司的财报？</h1>

                <p className="subtitle">
                  从年度报告中查找数据、比较企业、理解经营变化
                </p>

                <div className="stats">
                  <span>
                    {metadata.companyCount} 家公司
                  </span>

                  <i />

                  <span>
                    {metadata.documentCount.toLocaleString(
                      "en-US"
                    )} 个知识块
                  </span>

                  <i />

                  <span>2025 年报</span>
                </div>

                <div className="cards">
                  {questions.map(item => (
                    <button
                      key={item.title}
                      className="card"
                      onClick={() => {
                        setCompany("全部公司");
                        ask(item.text, "全部公司");
                      }}
                    >
                      <div className="cardTop">
                        <item.icon size={20} />
                        <ArrowUpRight size={16} />
                      </div>

                      <strong>{item.title}</strong>
                      <span>{item.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="chat">
                {messages.map((message, index) => (
                  <div
                    key={index}
                    className={
                      message.role === "user"
                        ? "userRow"
                        : "answerRow"
                    }
                  >
                    {message.role === "user" ? (
                      <div>
                        <div className="scope">
                          {message.company}
                        </div>

                        <div className="bubble">
                          {message.content}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="author">
                          <div className="miniLogo">
                            <ChartNoAxesCombined size={17} />
                          </div>
                          FinLens
                        </div>

                        <div
                          className={
                            message.error
                              ? "markdown error"
                              : "markdown"
                          }
                        >
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                          >
                            {message.content}
                          </ReactMarkdown>
                        </div>

                        {message.sources?.length > 0 && (
                          <details className="sources">
                            <summary>
                              查看引用来源与召回数据块
                              （{message.sources.length}）
                            </summary>

                            {message.sources.map((s, i) => (
                              <div
                                className="source"
                                key={s.chunk_id || i}
                              >
                                <div className="sourceTop">
                                  <FileText size={16} />

                                  <strong>
                                    [{i + 1}] {s.company}
                                  </strong>

                                  <span>
                                    PDF 第 {s.page} 页
                                  </span>
                                </div>

                                <p>{s.section}</p>

                                <div className="sourceText">
                                  {s.content}
                                </div>

                                <div className="sourceBottom">
                                  <code>{s.chunk_id}</code>

                                  {s.source_page?.startsWith(
                                    "https://"
                                  ) && (
                                    <a
                                      href={s.source_page}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      查看原文 ↗
                                    </a>
                                  )}
                                </div>
                              </div>
                            ))}
                          </details>
                        )}
                      </>
                    )}
                  </div>
                ))}

                {loading && (
                  <div className="loading">
                    <LoaderCircle
                      size={18}
                      className="spinner"
                    />
                    正在检索年度报告并整理回答…
                  </div>
                )}

                <div ref={bottom} />
              </div>
            )}
          </div>

          <footer>
            <div className="inputBox">
              <textarea
                placeholder="输入你想了解的财报问题…"
                value={input}
                rows={2}
                maxLength={1000}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
              />

              <div className="inputBottom">
                <button
                  className="scopeButton"
                  onClick={() => setMenu(!menu)}
                >
                  <Layers size={15} />
                  {company}
                </button>

                <button
                  className="send"
                  disabled={!input.trim() || loading}
                  onClick={() => ask(input)}
                  aria-label="发送问题"
                >
                  {loading ? (
                    <LoaderCircle
                      size={19}
                      className="spinner"
                    />
                  ) : (
                    <ArrowUp size={21} />
                  )}
                </button>
              </div>
            </div>

            <div className="notice">
              回答仅供研究参考，请以公司披露的年度报告原文为准。
            </div>
          </footer>
        </main>
      </div>

      <style jsx global>{`
        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          background: #fff;
          color: #202724;
          font-family: -apple-system, BlinkMacSystemFont,
            "Segoe UI", "PingFang SC", "Microsoft YaHei",
            sans-serif;
        }

        button, textarea {
          font: inherit;
        }

        button {
          cursor: pointer;
          border: 0;
          background: none;
          color: inherit;
        }

        .app {
          display: flex;
          height: 100dvh;
          overflow: hidden;
        }

        .sidebar {
          width: 244px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          padding: 24px 14px 16px;
          background: #f7f8f7;
          border-right: 1px solid #eef0ee;
        }

        .brand, .headerLeft, .headerRight,
        .new, .company, .sideFooter, .author,
        .sourceTop, .loading, .scopeButton {
          display: flex;
          align-items: center;
          gap: 10px;
        }

        .brand {
          padding: 0 10px;
          font-size: 23px;
          font-weight: 700;
          letter-spacing: -0.8px;
        }

        .logo, .miniLogo, .heroIcon {
          display: grid;
          place-items: center;
          background: #17684f;
          color: white;
          border-radius: 10px;
          width: 35px;
          height: 35px;
        }

        .new {
          margin: 28px 0 25px;
          padding: 13px 16px;
          background: white;
          border: 1px solid #e1e5e2;
          border-radius: 12px;
          font-size: 14px;
          font-weight: 500;
        }

        .new:hover, .company:hover {
          background: #edf0ee;
        }

        .sideTitle {
          font-size: 12px;
          color: #89918d;
          padding: 0 13px 12px;
        }

        .companyList {
          flex: 1;
          overflow-y: auto;
        }

        .company {
          width: 100%;
          text-align: left;
          padding: 11px 14px;
          border-radius: 9px;
          font-size: 14px;
          margin-bottom: 3px;
          color: #505a55;
        }

        .selected, .selected:hover {
          color: #17684f;
          background: #e2eee8;
          font-weight: 600;
        }

        .selectedDot {
          margin-left: auto;
          width: 6px;
          height: 6px;
          background: #218261;
          border-radius: 50%;
        }

        .sideFooter {
          margin-top: 14px;
          border-top: 1px solid #e4e8e5;
          padding: 19px 12px 5px;
          font-size: 13px;
        }

        .sideFooter small {
          display: block;
          color: #89918d;
          margin-top: 5px;
        }

        main {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
        }

        header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          height: 72px;
          padding: 0 35px;
          flex-shrink: 0;
        }

        .headerLeft {
          font-size: 16px;
        }

        .year, .headerRight {
          font-size: 12px;
          color: #78827d;
        }

        .year {
          background: #f2f4f2;
          padding: 4px 8px;
          border-radius: 6px;
        }

        .scrollArea {
          flex: 1;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
        }

        .welcome {
          max-width: 760px;
          width: 100%;
          margin: auto;
          text-align: center;
          padding: 35px 25px 45px;
        }

        .heroIcon {
          width: 60px;
          height: 60px;
          border-radius: 18px;
          margin: 0 auto 22px;
        }

        h1 {
          font-size: clamp(24px, 3vw, 34px);
          letter-spacing: -1px;
          margin: 0;
          font-weight: 600;
        }

        .subtitle {
          font-size: 15px;
          line-height: 1.8;
          color: #79837e;
          margin: 13px 0;
        }

        .stats {
          display: flex;
          justify-content: center;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
          color: #68736d;
          font-size: 12px;
          margin: 20px 0 36px;
        }

        .stats i {
          width: 3px;
          height: 3px;
          background: #a5afa9;
          border-radius: 50%;
        }

        .cards {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 13px;
        }

        .card {
          text-align: left;
          border: 1px solid #e5e9e6;
          border-radius: 16px;
          padding: 19px 21px;
          transition: all 0.2s;
        }

        .card:hover {
          background: #f7faf8;
          border-color: #a8cabc;
          transform: translateY(-2px);
        }

        .cardTop, .inputBottom, .sourceBottom {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .cardTop {
          color: #23765b;
          margin-bottom: 15px;
        }

        .cardTop svg:last-child {
          color: #a5aea9;
        }

        .card strong {
          display: block;
          font-size: 15px;
          margin-bottom: 7px;
        }

        .card span {
          font-size: 13px;
          line-height: 1.6;
          color: #79837e;
        }

        footer {
          width: 100%;
          max-width: 820px;
          padding: 12px 24px 18px;
          margin: 0 auto;
        }

        .inputBox {
          border: 1px solid #dce2de;
          border-radius: 23px;
          padding: 17px 18px 13px;
          box-shadow: 0 4px 22px #172e2110;
          background: #fff;
        }

        .inputBox:focus-within {
          border-color: #79a994;
        }

        textarea {
          width: 100%;
          border: none;
          resize: none;
          outline: none;
          line-height: 1.6;
          font-size: 15px;
          color: #202724;
        }

        textarea::placeholder {
          color: #9ca59f;
        }

        .scopeButton {
          background: #f1f5f2;
          padding: 7px 12px;
          font-size: 12px;
          border-radius: 20px;
          color: #476252;
        }

        .send {
          width: 37px;
          height: 37px;
          background: #17684f;
          border-radius: 50%;
          color: white;
          display: grid;
          place-items: center;
        }

        .send:disabled {
          background: #c7d2cc;
          cursor: default;
        }

        .notice {
          text-align: center;
          margin-top: 13px;
          font-size: 11px;
          color: #929c96;
        }

        .chat {
          max-width: 810px;
          width: 100%;
          padding: 30px 28px;
          margin: 0 auto;
        }

        .userRow {
          display: flex;
          justify-content: flex-end;
          margin-bottom: 32px;
          overflow-wrap: anywhere;
        }

        .userRow > div {
          max-width: 85%;
        }

        .scope {
          font-size: 11px;
          color: #89918d;
          text-align: right;
          margin-bottom: 6px;
        }

        .bubble {
          background: #f0f3f1;
          padding: 13px 20px;
          border-radius: 20px;
          line-height: 1.7;
          white-space: pre-wrap;
        }

        .answerRow {
          margin-bottom: 40px;
        }

        .miniLogo {
          width: 28px;
          height: 28px;
          border-radius: 8px;
        }

        .author {
          font-weight: 600;
          margin-bottom: 12px;
        }

        .markdown {
          line-height: 1.9;
          font-size: 15px;
          overflow-x: auto;
          overflow-wrap: anywhere;
        }

        .markdown table {
          border-collapse: collapse;
          width: 100%;
          font-size: 14px;
          margin: 16px 0;
        }

        .markdown th, .markdown td {
          border: 1px solid #e1e7e3;
          padding: 10px 14px;
          text-align: left;
        }

        .markdown th {
          background: #f3f7f4;
        }

        .error {
          color: #ad493a;
        }

        .sources {
          margin-top: 18px;
          border: 1px solid #e3e9e5;
          border-radius: 14px;
          padding: 15px;
          font-size: 13px;
        }

        summary {
          cursor: pointer;
          color: #17684f;
          font-weight: 500;
        }

        .source {
          margin-top: 16px;
          padding: 16px;
          background: #f7f9f7;
          border-radius: 10px;
        }

        .source p, .sourceTop span {
          color: #75817b;
        }

        .sourceText {
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          line-height: 1.8;
          max-height: 220px;
          overflow-y: auto;
        }

        .sourceBottom {
          margin-top: 14px;
          flex-wrap: wrap;
          gap: 8px;
        }

        code {
          color: #78847d;
          font-size: 11px;
        }

        a {
          color: #17684f;
          text-decoration: none;
        }

        .loading {
          color: #17684f;
          font-size: 14px;
          padding: 15px 0;
        }

        .spinner {
          animation: spin 1s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        .mobile, .overlay {
          display: none;
        }

        @media (max-width: 760px) {
          .sidebar {
            position: fixed;
            inset: 0 auto 0 0;
            z-index: 10;
            transform: translateX(-100%);
            transition: transform 0.2s;
          }

          .sidebar.open {
            transform: translateX(0);
          }

          .overlay {
            display: block;
            position: fixed;
            inset: 0;
            background: #0004;
            z-index: 9;
          }

          .mobile {
            display: flex;
          }

          .close {
            margin-left: auto;
          }

          header {
            padding: 0 16px;
            height: 60px;
          }

          .headerRight {
            display: none;
          }

          .welcome {
            padding: 25px 17px;
          }

          .cards {
            gap: 10px;
          }

          .card {
            padding: 14px;
          }

          .card span {
            font-size: 12px;
          }

          .chart {
            width: 100%;
          }

          footer {
            padding: 10px 14px 14px;
          }

          .chat {
            padding: 20px 18px;
          }

          textarea {
            font-size: 16px;
          }
        }
      `}</style>
    </>
  );
}
