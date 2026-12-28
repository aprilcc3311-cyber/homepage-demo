import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pipeline } from "@huggingface/transformers";

const BASE = path.dirname(fileURLToPath(import.meta.url));

const INPUT = path.join(
  BASE,
  "data",
  "processed",
  "chunks.jsonl"
);

const OUTPUT = path.join(BASE, "indexes");

fs.mkdirSync(OUTPUT, { recursive: true });

const MODEL = "Xenova/bge-small-zh-v1.5";

// 中文关键词切分
function tokenize(text) {
  const parts =
    text.toLowerCase().match(
      /[\u4e00-\u9fff]+|[a-z]+|\d+(?:\.\d+)?/g
    ) || [];

  const tokens = [];

  for (const part of parts) {
    if (/^[\u4e00-\u9fff]+$/.test(part)) {
      if (part.length === 1) {
        tokens.push(part);
      }

      for (let i = 0; i < part.length - 1; i++) {
        tokens.push(part.slice(i, i + 2));
      }
    } else {
      tokens.push(part);
    }
  }

  return tokens;
}

// 读取财报数据
function loadDocuments() {
  if (!fs.existsSync(INPUT)) {
    throw new Error("未找到 chunks.jsonl");
  }

  const documents = fs
    .readFileSync(INPUT, "utf8")
    .split(/\r?\n/)
    .filter(line => line.trim())
    .map(line => JSON.parse(line))
    .filter(doc => doc.content?.trim());

  if (!documents.length) {
    throw new Error("知识库数据为空");
  }

  return documents;
}

// 构建 BM25 倒排索引
function buildBM25(documents) {
  console.log("正在构建 BM25 索引...");

  const postings = new Map();
  const lengths = [];

  documents.forEach((doc, id) => {
    const text = [
      doc.company,
      doc.section,
      doc.content
    ].join(" ");

    const tokens = tokenize(text);

    lengths.push(tokens.length);

    const frequency = new Map();

    for (const token of tokens) {
      frequency.set(
        token,
        (frequency.get(token) || 0) + 1
      );
    }

    for (const [term, count] of frequency) {
      if (!postings.has(term)) {
        postings.set(term, []);
      }

      postings.get(term).push([id, count]);
    }

    if ((id + 1) % 1000 === 0) {
      console.log(
        `BM25进度：${id + 1}/${documents.length}`
      );
    }
  });

  const averageLength =
    lengths.reduce((a, b) => a + b, 0)
    / documents.length;

  const index = {
    k1: 1.5,
    b: 0.75,
    totalDocuments: documents.length,
    averageLength,
    lengths,
    postings: Object.fromEntries(postings)
  };

  fs.writeFileSync(
    path.join(OUTPUT, "bm25.json"),
    JSON.stringify(index)
  );

  console.log("✅ BM25 索引构建完成");
  console.log(`关键词数量：${postings.size}`);

  return postings.size;
}

// 构建向量索引
async function buildVectors(documents) {
  console.log("正在加载中文向量模型...");

  const extractor = await pipeline(
    "feature-extraction",
    MODEL,
    {
      dtype: "q8",
      device: "cpu"
    }
  );

  console.log("✅ 向量模型加载成功");

  const file = path.join(
    OUTPUT,
    "vectors.bin"
  );

  const fd = fs.openSync(file, "w");

  const batchSize = 8;
  let dimension = 0;

  try {
    for (
      let start = 0;
      start < documents.length;
      start += batchSize
    ) {
      const batch = documents.slice(
        start,
        start + batchSize
      );

      const texts = batch.map(doc =>
        `${doc.company} ${doc.section} ${doc.content}`
      );

      const result = await extractor(
        texts,
        {
          pooling: "cls",
          normalize: true
        }
      );

      dimension = result.dims.at(-1);

      const values = Float32Array.from(result.data);

      if (values.length !== batch.length * dimension) {
        throw new Error("向量维度异常");
      }

      fs.writeFileSync(
        fd,
        Buffer.from(values.buffer)
      );

      if (
        start % 200 === 0 ||
        start + batchSize >= documents.length
      ) {
        console.log(
          `向量进度：${Math.min(
            start + batchSize,
            documents.length
          )}/${documents.length}`
        );
      }
    }
  } finally {
    fs.closeSync(fd);
  }

  const actualSize = fs.statSync(file).size;

  const expectedSize =
    documents.length * dimension * 4;

  if (actualSize !== expectedSize) {
    throw new Error("向量文件大小校验失败");
  }

  console.log("✅ 向量索引构建完成");

  return dimension;
}

// 主程序
async function main() {
  console.log("================================");
  console.log("FinLens 财报知识库索引构建");
  console.log("================================");

  const documents = loadDocuments();

  const companies = [
    ...new Set(
      documents.map(doc => doc.company)
    )
  ];

  console.log(`公司数量：${companies.length}`);
  console.log(`数据块数量：${documents.length}`);

  if (companies.length !== 12) {
    throw new Error("知识库公司数量不足12家");
  }

  // 保存原始知识块及引用信息
  fs.writeFileSync(
    path.join(OUTPUT, "documents.json"),
    JSON.stringify(documents)
  );

  console.log("✅ 引用信息保存完成");

  const keywordCount = buildBM25(documents);

  const dimension = await buildVectors(documents);

  const metadata = {
    project: "FinLens",
    year: 2025,
    model: MODEL,
    dtype: "q8",
    pooling: "cls",
    normalized: true,
    dimension,
    documentCount: documents.length,
    companyCount: companies.length,
    companies,
    keywordCount,
    createdAt: new Date().toISOString()
  };

  fs.writeFileSync(
    path.join(OUTPUT, "metadata.json"),
    JSON.stringify(metadata, null, 2)
  );

  console.log("================================");
  console.log("🎉 财报知识库索引构建完成");
  console.log(`公司数量：${companies.length}`);
  console.log(`知识块数量：${documents.length}`);
  console.log(`向量维度：${dimension}`);
  console.log(`关键词数量：${keywordCount}`);
  console.log("================================");
}

main().catch(error => {
  console.error("❌ 索引构建失败", error);
  process.exit(1);
});
