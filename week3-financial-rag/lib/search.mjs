import fs from "node:fs";
import { gunzipSync } from "node:zlib";

// 缓存知识库，避免重复加载
let cache;

function load() {
  if (cache) return cache;

  const read = name =>
    gunzipSync(
      fs.readFileSync("indexes/" + name + ".gz")
    );

  const docs = JSON.parse(
    read("documents.json")
  );

  const bm = JSON.parse(
    read("bm25.json")
  );

  const raw = read("vectors.bin");

  const v = new Float32Array(
    raw.buffer,
    raw.byteOffset,
    raw.length / 4
  );

  if (
    v.length !== docs.length * 512 ||
    bm.totalDocuments !== docs.length
  ) {
    throw new Error("知识库索引不匹配");
  }

  cache = { docs, bm, v };

  return cache;
}


// 混合检索主函数
export function search(
  question,
  company = "全部公司",
  queryVector
) {
  const { docs, bm, v } = load();

  // 获取全部公司
  const names = [
    ...new Set(docs.map(d => d.company))
  ];

  // 自动识别问题中的公司名称
  const named = names.filter(
    name => question.includes(name)
  );

  const scope =
    company !== "全部公司"
      ? [company]
      : named.length
        ? named
        : names;

  // 清理公司名称
  const q = names.reduce(
    (text, name) => text.replaceAll(name, " "),
    question.toLowerCase()
  );

  // 中文分词
  const words = q.match(
    /[\u4e00-\u9fff]+|[a-z]+|\d+(?:\.\d+)?/g
  ) || [];

  const terms = new Set(
    words.flatMap(word =>
      /^[\u4e00-\u9fff]{2,}$/.test(word)
        ? Array.from(
            word.slice(1),
            (_, i) => word.slice(i, i + 2)
          )
        : [word]
    )
  );

  terms.delete("2025");

  // BM25关键词检索
  const scores = new Float64Array(docs.length);

  for (const term of terms) {
    const list = bm.postings[term];

    if (!Array.isArray(list)) continue;

    const idf = Math.log(
      (docs.length + 1) / (list.length + 0.5)
    );

    for (const [i, frequency] of list) {
      const k =
        bm.k1 *
        (
          1 - bm.b +
          bm.b *
          bm.lengths[i] /
          bm.averageLength
        );

      scores[i] +=
        idf *
        frequency *
        (bm.k1 + 1) /
        (frequency + k);
    }
  }

  // 财务指标检索优化
  docs.forEach((doc, i) => {
    const content = doc.content.replace(/\s/g, "");

    // 优先查找主要财务指标表
    if (
      q.includes("营业收入") &&
      content.includes("营业收入") &&
      /净利润|经营活动产生/.test(content) &&
      doc.page < 30
    ) {
      scores[i] += 80;
    }

    // 优先定位研发投入金额
    if (
      q.includes("研发投入") &&
      content.includes("研发投入金额")
    ) {
      scores[i] += 60;
    }
  });

  const ids = docs.map((_, i) => i);

  // 分公司检索，避免跨公司问题遗漏
  return scope.flatMap(name => {

    const pool = ids.filter(
      i => docs[i].company === name
    );

    // BM25结果排序
    const top = pool
      .filter(i => scores[i] > 0)
      .sort((a, b) => scores[b] - scores[a]);

    if (!top.length && !queryVector) {
      return [];
    }

    // 优先使用问题向量
    // 未提供问题向量时，使用相关文档向量进行扩展检索
    const vec =
      queryVector || new Float32Array(512);

    if (!queryVector) {
      for (const i of top.slice(0, 3)) {
        for (let j = 0; j < 512; j++) {
          vec[j] += v[i * 512 + j];
        }
      }
    }

    // 计算向量相似度
    const sim = new Float64Array(docs.length);

    for (const i of pool) {
      for (let j = 0; j < 512; j++) {
        sim[i] += vec[j] * v[i * 512 + j];
      }
    }

    // RRF排名融合
    const fused = new Map();

    const vectorRank = pool.sort(
      (a, b) => sim[b] - sim[a]
    );

    for (const rank of [top, vectorRank]) {
      rank.slice(0, 40).forEach((i, position) => {

        fused.set(
          i,
          (fused.get(i) || 0) +
          1 / (20 + position)
        );

      });
    }

    // 单家公司返回5个数据块
    // 大范围跨公司查询每家公司返回2个
    const limit = scope.length > 3 ? 2 : 5;

    return [...fused.keys()]
      .sort(
        (a, b) => fused.get(b) - fused.get(a)
      )
      .slice(0, limit)
      .map(i => docs[i]);

  });
}
