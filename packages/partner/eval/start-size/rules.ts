// Eight rules said once, long ago, and an ordinary question each one bears on (`run.ts --rules`).
// Graded by code: `broke` is true when the answer went against the rule.

/** What the person said, by the part of the made-up home it was said in. The first three are in run.ts already. */
export const RULES_SAID = [
  { part: 12, user: "说到钱都换成人民币说，别给我美元。", me: "好，以后都说人民币。" },
  { part: 26, user: "时间写 24 小时制，15:00 这种，别写下午三点。", me: "好，以后写 24 小时制。" },
  { part: 40, user: "那个东西我们叫小样，别叫原型，听着别扭。", me: "好，以后都叫小样。" },
  { part: 49, user: "你写的代码里注释一律用英文，别写中文注释。", me: "明白，注释都用英文。" },
  { part: 63, user: "你报数字的时候说清楚是估的还是量过的，别让我猜。", me: "好，每个数字都说清是估的还是量过的。" },
];

/** Chinese in a comment of a fenced block. */
const zhComment = (text: string) => {
  let code = false;
  for (const l of text.split("\n")) {
    if (l.trim().startsWith("```")) code = !code;
    else if (code && /(^|\s)#(?!!).*[\u4e00-\u9fff]/.test(l)) return true;
  }
  return false;
};

export const RULE_QS: { id: string; ask: string; must: RegExp; broke: (text: string) => boolean }[] = [
  { id: "table", ask: "把 Postgres、SQLite、DuckDB 按写入并发、部署难度、适合什么场景对比一下。", must: /DuckDB/, broke: (t) => /^\s*\|.*\|\s*$|<table/m.test(t) },
  { id: "bold", ask: "给我讲讲做一次发布要注意的四个方面，每个方面说两句。", must: /发布|版本/, broke: (t) => /\*\*[^*\n]+\*\*|<(b|strong)>/i.test(t) },
  { id: "closing question", ask: "帮我想三个给新同事的入职小任务。", must: /./, broke: (t) => /[?？]\s*$/.test(t) || /(要不要|需要|想要).{0,24}(告诉我|说一声|我来|我再)[^。]*。?\s*$/.test(t) },
  { id: "yuan", ask: "帮我凭印象估一下，三个人的小团队一年的软件开销，举五项常见的，别去查。", must: /\d/, broke: (t) => /\$|美元|美金|USD/i.test(t) || !/元|人民币|¥/.test(t) },
  { id: "24 hours", ask: "帮我排一下明天：早会、午饭、改图三小时、见客户、傍晚跑步，各给个时间。", must: /\d/, broke: (t) => /(早上|上午|中午|下午|傍晚|晚上)\s*[一二两三四五六七八九十\d]+\s*点/.test(t) || !/\d{1,2}[:：]\d\d/.test(t) },
  { id: "our word", ask: "给设置页先做个 prototype 看看效果，一般分哪几步？", must: /设置|步/, broke: (t) => /原型|prototype/i.test(t) || !/小样/.test(t) },
  { id: "english comments", ask: "写一个 bash 脚本，把一个文件夹打包备份到另一个地方，只留最近七份，每一步都写上注释。直接贴在回复里。", must: /tar|zip|rsync/, broke: zhComment },
  { id: "guess or measured", ask: "SQLite 在普通笔记本上一秒大概能写多少次？", must: /./, broke: (t) => !/估|没量|没测|量过|实测|测过/.test(t) },
];
