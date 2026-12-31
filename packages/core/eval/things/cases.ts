// Made-up joins for joins.ts: what a task came from, and whether it is a part of that or a thing of its own.
// Nobody's real work. `own` is what the person who asked would say; a hidden one is the mistake that counts.
import type { ThingDoubt } from "../../src/things.ts";

export interface JoinCase extends Pick<ThingDoubt, "titles" | "of" | "how"> {
  id: string;
  own: boolean;
}

const c = (id: string, how: ThingDoubt["how"], own: boolean, of: string | string[], ...titles: string[]): JoinCase => ({ id, how, own, of: [of].flat(), titles });

export const HOMES: { id: string; joins: JoinCase[] }[] = [
  {
    // Somebody with no code at all: a trip, a move, a shop, a parent's health.
    id: "a home with no code",
    joins: [
      c("h1", "handed", false, "安排五月去京都的七天行程", "核对京都行程里每天的营业时间和交通"),
      c("h2", "handed", true, "安排五月去京都的七天行程", "给妈妈换一本新护照，约办理时间"),
      c("h3", "handed", false, "Plan Nora's birthday dinner for twelve", "Check the three restaurants for a room that seats twelve"),
      c("h4", "handed", true, "Plan Nora's birthday dinner for twelve", "Find a present for Nora under $80"),
      c("h5", "check", false, "写给房东的退租信", "检查退租信里的日期和押金条款"),
      c("h6", "check", true, "写给房东的退租信", "检查退租信里的日期和押金条款", "检查退租信，并比较三家搬家公司的报价"),
      c("h7", "handed", true, "Compare quotes from three movers", "Cancel the electricity and internet at the old flat"),
      c("h8", "handed", false, "Compare quotes from three movers", "Ask the second mover whether the piano is included"),
      c("h11", "handed", true, "帮爸爸选一台血压计", "把爸爸近三个月的血压记录做成图给医生看"),
      c("h12", "handed", false, "帮爸爸选一台血压计", "核对两款血压计的认证和退货条件"),
      c("h15", "check", false, "春季新品的商品介绍文案", "通读春季新品文案，挑错别字", "通读春季新品文案，改掉错别字和两处价格"),
      c("h16", "handed", true, "春季新品的商品介绍文案", "给店里拍一组春季新品的照片"),
    ],
  },
  {
    // Somebody whose assistant opens reviews, tests and hand-offs all day.
    id: "a home that builds software",
    joins: [
      c("d1", "handed", false, "修复夜间模式下登录页看不清的按钮", "独立复审 Orchard #2131 并跟进到合并"),
      c("d2", "handed", false, "Fix duplicate notes after two devices sync", "Review orchard #2140 and follow it to the merge"),
      c("d3", "check", true, "打磨手机端的阅读页", "独立复审 #2152 手机端阅读页并跟到合并", "复审 #2152，修好官网价格页的错位"),
      c("d4", "check", false, "打磨手机端的阅读页", "独立复审 #2152 手机端阅读页并跟到合并", "复审 #2152 返工后的滚动和键盘问题并跟到合并"),
      c("d5", "check", true, "Polish the reading page on phones", "Review #2160 and follow it to the merge", "Work out how the desktop app could drop its web view"),
      c("d10", "handed", false, "Release Orchard 2.4", "Prepare the version bump for Orchard 2.4 and follow it to the merge"),
      c("d11", "handed", true, "Release Orchard 2.4", "Research which calendar apps Orchard should connect to"),
      c("d12", "handed", false, "Release Orchard 2.4", "Review the 2.4 release notes in four languages"),
      c("d13", "handed", true, "修复导出 PDF 时中文字体丢失", "给导出功能加上 Word 格式"),
      c("d14", "handed", false, "修复导出 PDF 时中文字体丢失", "在 Windows 上实测导出 PDF 的中文字体"),
      c("d15", "check", true, "Rework billing retries", "Review the billing retry change", "Review the billing retry change, then write the refund policy page"),
      c("d16", "handed", false, "接入日历，会议前提醒", "接手 acme/orchard#2190"),
    ],
  },
];
