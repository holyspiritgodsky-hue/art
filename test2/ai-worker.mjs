const MAX_SOURCE = 500000;

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin"
    }
  });
}

async function sameSecret(actual, expected) {
  if (!actual || !expected) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(actual)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let different = 0;
  for (let i = 0; i < left.length; i++) different |= left[i] ^ right[i];
  return different === 0;
}

export function applyEdits(source, edits) {
  if (!Array.isArray(edits) || edits.length === 0 || edits.length > 8) {
    throw new Error("AI 返回的修改数量不正确。");
  }
  const crlf = source.includes("\r\n");
  if (crlf && /(^|[^\r])\n|\r(?!\n)/.test(source)) {
    throw new Error("游戏文件换行格式不统一，无法安全修改。");
  }
  const normalize = text => crlf ? text.replace(/\r?\n/g, "\r\n") : text;
  const locations = edits.map(edit => {
    if (!edit || typeof edit.before !== "string" || typeof edit.after !== "string" ||
        !edit.before || edit.before.length > 16000 || edit.after.length > 16000 ||
        edit.before === edit.after) throw new Error("AI 返回的代码修改无效。");
    const before = normalize(edit.before);
    const start = source.indexOf(before);
    if (start < 0 || source.indexOf(before, start + 1) !== -1) {
      throw new Error("AI 提供的原代码无法唯一匹配。");
    }
    return { start, end: start + before.length, after: normalize(edit.after) };
  }).sort((a, b) => a.start - b.start);
  for (let i = 1; i < locations.length; i++) {
    if (locations[i].start < locations[i - 1].end) throw new Error("AI 返回的修改有重叠。");
  }
  let updated = source;
  for (const edit of locations.reverse()) {
    updated = updated.slice(0, edit.start) + edit.after + updated.slice(edit.end);
  }
  return updated;
}

export async function handle(request, env) {
  const origin = request.headers.get("Origin");
  if (!env.FRONTEND_ORIGIN || origin !== env.FRONTEND_ORIGIN) {
    return json({ error: "访问来源未获授权。" }, 403, "null");
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
      "Access-Control-Max-Age": "600",
      "Vary": "Origin"
    } });
  }
  if (request.method !== "POST" || new URL(request.url).pathname !== "/generate") {
    return json({ error: "请求不存在。" }, 404, origin);
  }
  if (!env.DB || !env.DEEPSEEK_API_KEY || !env.ACCESS_CODE) {
    return json({ error: "后台尚未配置完成。" }, 503, origin);
  }
  if (!await sameSecret(request.headers.get("X-Access-Code"), env.ACCESS_CODE)) {
    return json({ error: "测试口令不正确。" }, 403, origin);
  }
  const length = Number(request.headers.get("Content-Length"));
  if (length > MAX_SOURCE * 6 + 12000) return json({ error: "请求过大。" }, 413, origin);
  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_SOURCE * 6 + 12000) return json({ error: "请求过大。" }, 413, origin);
    body = JSON.parse(text);
  } catch {
    return json({ error: "请求格式不正确。" }, 400, origin);
  }
  if (!body || typeof body.source !== "string" || !body.source || body.source.length > MAX_SOURCE ||
      typeof body.request !== "string" || !body.request.trim() || body.request.length > 2000) {
    return json({ error: "请输入不超过 2000 字的要求，并提供有效的游戏代码。" }, 400, origin);
  }
  const day = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  let reserved;
  try {
    reserved = await env.DB.prepare("INSERT INTO daily_calls (day, calls) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET calls = calls + 1 WHERE calls < 3 RETURNING calls").bind(day).first();
  } catch (error) {
    console.error("生成次数检查失败", error);
    return json({ error: "无法检查每日次数，已停止生成。" }, 503, origin);
  }
  if (!reserved) return json({ error: "今天的三次生成机会已用完，明天北京时间零点后可再试。" }, 429, origin);

  try {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "deepseek-chat",
        max_tokens: 8192,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "你是 JavaScript 游戏程序员。只返回 JSON 对象，格式为 {\"summary\":\"中文修改说明\",\"edits\":[{\"before\":\"原代码片段\",\"after\":\"替换后的代码片段\"}]}。before 必须与原代码逐字符完全一致且在文件中唯一，保留原始缩进和换行；每段修改不要重叠。只修改必要代码，最多8处，每处 before 和 after 最多16000字符。不要修改或引用其他文件，不要输出完整文件。若无法仅通过修改该文件实现，返回 {\"error\":\"中文原因\"}。不要执行或添加与要求无关的网络请求、数据收集或系统操作。" },
          { role: "user", content: JSON.stringify({ 修改要求: body.request.trim(), 游戏代码: body.source.replace(/\r\n/g, "\n") }) }
        ]
      }),
      signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) return json({ error: `AI 服务请求失败（HTTP ${response.status}）。本次已计入今日次数。` }, 502, origin);
    const result = await response.json();
    const content = result.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.length > 300000) throw new Error("AI 返回内容无效");
    const answer = JSON.parse(content);
    if (typeof answer.error === "string" && answer.error.trim()) {
      return json({ error: `无法完成：${answer.error.slice(0, 500)}。本次已计入今日次数。` }, 422, origin);
    }
    if (typeof answer.summary !== "string" || !answer.summary.trim() || answer.summary.length > 1000) {
      throw new Error("AI 未提供有效的修改说明");
    }
    const updated = applyEdits(body.source, answer.edits);
    if (updated.length > MAX_SOURCE) throw new Error("修改后的代码超出大小限制");
    return json({ summary: answer.summary, source: updated }, 200, origin);
  } catch (error) {
    console.error("AI 生成失败", error);
    return json({ error: "生成失败或返回了无效修改，本次已计入今日次数。" }, 502, origin);
  }
}

export default { fetch: handle };
