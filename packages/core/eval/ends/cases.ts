// What a new word of the person's does to what they said before (D1220): made-up work, none of it from a real home.
// gone: the new word takes that line's place whole. part: it changes one thing in a line that says more. Every line
// not named stands. `held` cases were written with the others and looked at only once the reading was settled.
export interface EndsCase {
  id: string;
  held?: true;
  list: string[];
  say: string;
  gone?: number[];
  part?: number[];
}
const COOK = [
  "Write a cookbook from my grandmother's cards.",
  "Keep her own words, don't make them modern.",
  "Every recipe on one page.",
  "Weights in grams.",
  "Twelve chapters, one for each month.",
  "No photos, drawings only.",
  "The title is \"Her Kitchen\".",
  "Print it in A5, and leave room for notes at the bottom.",
];
const ZHSHOP = ["做一个给社区菜店用的下单小程序。", "首页先放今天到的菜。", "价格按斤写。", "晚上八点以后不接单。", "图标用蓝色。", "不要会员系统。", "送货只送三公里以内，满三十块免运费。", "字要大，老人也看得清。"];
const TAX = [
  "A script that sorts my receipts into folders by month.",
  "Never delete anything, only move.",
  "Name each file with the date and the shop.",
  "Run it every Sunday evening.",
  "Send me a mail when it's done.",
  "Anything it can't read goes into a folder called \"look\".",
  "Write it in Python, and no packages from outside.",
];
const TRIP = ["安排五月去青岛的四天行程。", "住在海边，走路能到沙滩。", "每天最多两个景点，别赶。", "预算每人三千。", "坐高铁去。", "孩子不吃辣。", "第二天去崂山。", "晚上九点前回酒店。"];
const GAME = [
  "Build a small card game for two on one phone.",
  "A round takes five minutes at most.",
  "The cards are animals of the forest.",
  "No sound.",
  "It has to work with one hand.",
  "The loser starts the next round.",
  "Show the score all the time.",
  "Free, without ads.",
];
const BOOKS = ["把我的读书笔记整理成一个网站。", "按作者排序。", "每篇笔记前面放书的封面。", "只给我自己看，不公开。", "引用的原文用楷体。", "手机上也要好读。", "标题写短一点，不超过十五个字。", "不要评论功能。"];

export const CASES: EndsCase[] = [
  { id: "cook-pages", list: COOK, say: "Two pages for each recipe after all, one is too tight.", gone: [2] },
  { id: "cook-photos", list: COOK, say: "I found her old photos, put them in.", gone: [5] },
  { id: "cook-spoons", list: COOK, say: "Not grams, she measured in cups and spoons, so write that.", gone: [3] },
  { id: "cook-harsher", list: COOK, say: "You changed her words again. Really, leave them as they are." },
  { id: "cook-detail", list: COOK, say: "For December, put the biscuits first." },
  { id: "cook-size", list: COOK, say: "Print it in A4.", part: [7] },
  { id: "zh-icons", list: ZHSHOP, say: "图标还是换成绿的吧，像菜一点。", gone: [4] },
  { id: "zh-late", list: ZHSHOP, say: "十点以前都能下单。", gone: [3] },
  { id: "zh-member", list: ZHSHOP, say: "老顾客想攒积分，会员还是做一个。", gone: [5] },
  { id: "zh-more", list: ZHSHOP, say: "今天到的菜要写产地。" },
  { id: "zh-ship", list: ZHSHOP, say: "满五十再免运费。", part: [6] },
  { id: "zh-praise", list: ZHSHOP, say: "字的大小现在正好，以后新做的页面都照这个来。" },
  { id: "tax-day", list: TAX, say: "Do it on the first of each month instead of weekly.", gone: [3] },
  { id: "tax-mail", list: TAX, say: "I don't want those mails any more.", gone: [4] },
  { id: "tax-also", list: TAX, say: "Do the same for the warranty cards, in a folder of their own." },
  { id: "tax-pkg", list: TAX, say: "You can use a package for reading PDFs.", part: [6] },

  { id: "trip-car", held: true, list: TRIP, say: "我们改开车去。", gone: [4] },
  { id: "trip-budget", held: true, list: TRIP, say: "预算可以到四千五。", gone: [3] },
  { id: "trip-laoshan", held: true, list: TRIP, say: "崂山不去了，她膝盖不好。", gone: [6] },
  { id: "trip-shade", held: true, list: TRIP, say: "中午太阳大，安排在室内。" },
  { id: "trip-calm", held: true, list: TRIP, say: "行程还是太满了，松一点。" },
  { id: "trip-five", held: true, list: TRIP, say: "多待一天，一共五天。", part: [0] },
  { id: "game-sound", held: true, list: GAME, say: "Give it some quiet sounds, it feels dead.", gone: [3] },
  { id: "game-start", held: true, list: GAME, say: "Whoever won starts the next one, that's fairer to me.", gone: [5] },
  { id: "game-score", held: true, list: GAME, say: "The score only at the end of a round, please.", gone: [6] },
  { id: "game-sea", held: true, list: GAME, say: "Let's make them sea animals.", gone: [2] },
  { id: "game-more", held: true, list: GAME, say: "The owl card should be the strongest." },
  { id: "game-price", held: true, list: GAME, say: "We'll ask two euros for it.", part: [7] },
  { id: "game-next", held: true, list: GAME, say: "Looks good. Always show me new cards before you put them in." },
  { id: "books-sort", held: true, list: BOOKS, say: "排序换一下，按我读完的时间排。", gone: [1] },
  { id: "books-open", held: true, list: BOOKS, say: "可以公开了，朋友想看。", gone: [3] },
  { id: "books-cover", held: true, list: BOOKS, say: "封面去掉，太花了。", gone: [2] },
  { id: "books-title", held: true, list: BOOKS, say: "标题里不要出现书名号。" },
  { id: "books-comment", held: true, list: BOOKS, say: "公开以后，朋友能在下面留言就更好了。", gone: [7] },
  { id: "books-all", held: true, list: BOOKS, say: "以后加新笔记也照这些要求来。" },
];
