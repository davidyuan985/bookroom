import { createHash } from "node:crypto";
import { db } from "./db";
import { beijingDate } from "./security";

export type FortuneLevel = "大吉" | "中吉" | "小吉" | "中平" | "小凶" | "凶";

export type FortuneItem = {
  title: string;
  detail: string;
};

export type DailyFortune = {
  date: string;
  level: FortuneLevel;
  tone: "good" | "neutral" | "warn";
  summary: string;
  good: FortuneItem[];
  bad: FortuneItem[];
  streak: number;
  totalDays: number;
};

const FORTUNE_LEVELS: {
  level: FortuneLevel;
  tone: "good" | "neutral" | "warn";
  summary: string;
  weight: number;
}[] = [
  { level: "大吉", tone: "good", summary: "万事顺遂，思路格外通透", weight: 18 },
  { level: "中吉", tone: "good", summary: "稳中有进，适合啃下硬骨头", weight: 28 },
  { level: "小吉", tone: "good", summary: "细水长流，按自己的节奏走就好", weight: 24 },
  { level: "中平", tone: "neutral", summary: "平淡踏实，把眼前小事做完就很好", weight: 16 },
  { level: "小凶", tone: "warn", summary: "宜放慢节奏，别和自己较劲", weight: 10 },
  { level: "凶", tone: "warn", summary: "诸事忌急躁，早点休息也是生产力", weight: 4 },
];

const GOOD_ITEMS: FortuneItem[] = [
  { title: "去图书馆抢窗边位", detail: "阳光正好，高数题都顺眼三分" },
  { title: "早八坐前排", detail: "注意力在线，老师点头夸你认真" },
  { title: "整理一页错题本", detail: "考前一周你会感谢今天的自己" },
  { title: "把拖延的实验报告写完", detail: "交完就能安心刷剧打游戏" },
  { title: "约同学一起自习", detail: "有人互相督促，效率直接翻倍" },
  { title: "给手机开两小时专注模式", detail: "少刷五分钟短视频，多解一道大题" },
  { title: "去食堂加个鸡腿", detail: "碳水与蛋白质能治好一半的焦虑" },
  { title: "向老师或学长问个问题", detail: "卡了半天的思路三分钟就通了" },
  { title: "把课件重点抄成卡片", detail: "通勤和排队时翻两眼就记住了" },
  { title: "傍晚去操场散步或慢跑", detail: "吹吹晚风，脑子里的浆糊瞬间散开" },
  { title: "提前备份作业和代码", detail: "关键时刻稳如泰山，不怕电脑抽风" },
  { title: "精读一篇专业文献", detail: "读通一段引言，胜过囫囵翻十页" },
  { title: "在书房里写一条学习打卡", detail: "给今天的努力留个温柔的记号" },
  { title: "早睡二十分钟", detail: "明天早八清醒得像换了个人" },
  { title: "清理桌面和浏览器标签页", detail: "环境清爽了，思路也跟着利落" },
  { title: "和舍友分享一杯热饮", detail: "寝室气氛好了，赶 DDL 都不累" },
  { title: "重做一遍课后例题", detail: "考场原题往往就藏在例题变形里" },
  { title: "用自己的话复述一个概念", detail: "能讲给外行听懂，才算真掌握" },
  { title: "给远方的家人发条消息", detail: "一句问候就能攒满好心情" },
  { title: "把大任务拆成 25 分钟小块", detail: "只要开了头，拖延症就输了一半" },
];

const BAD_ITEMS: FortuneItem[] = [
  { title: "凌晨两点刷短视频", detail: "明天早八点名会让你怀疑人生" },
  { title: "空腹去食堂打饭", detail: "一不小心端回三盘荤菜吃不完" },
  { title: "躺在宿舍床上看网课", detail: "五分钟后自动进入深度睡眠模式" },
  { title: "考前只看目录和标题", detail: "合上书后发现大脑一片空白" },
  { title: "和别人比复习进度", detail: "节奏乱了最耗神，稳住自己最重要" },
  { title: "临近截止才动工写报告", detail: "格式调到凌晨三点容易血压飙升" },
  { title: "一边背单词一边回消息", detail: "半小时过去还停在 abandon 那一页" },
  { title: "跳过午休硬撑整个下午", detail: "效率减半还容易在课堂上点头钓鱼" },
  { title: "盲目下载十几个 G 的网盘资料", detail: "收藏夹吃灰，不如先看手头这一份" },
  { title: "遇到报错不看日志直接乱改", detail: "越改越远，先深呼吸看清第一行提示" },
  { title: "晚上喝太浓的冰美式", detail: "凌晨两点瞪着天花板思考人生" },
  { title: "小组作业全靠猜队友进度", detail: "提前群里对一句，少踩八成坑" },
  { title: "写完代码不保存就关窗口", detail: "Ctrl+S 是大学生最重要的护身符" },
  { title: "下雨天不看天气预报出门", detail: "回宿舍的路上容易变成落汤鸡" },
  { title: "死磕一道偏题两小时", detail: "先标记跳过，回头再看往往豁然开朗" },
  { title: "把情绪憋在心里内耗", detail: "找朋友聊十分钟，天就亮了一半" },
];

function seedInt(key: string): number {
  const hex = createHash("sha256").update(key).digest("hex").slice(0, 12);
  return parseInt(hex, 16);
}

function pickDistinct<T>(list: T[], seed: number, count: number): T[] {
  const pool = [...list];
  const out: T[] = [];
  let s = seed;
  while (out.length < count && pool.length) {
    const idx = s % pool.length;
    out.push(pool.splice(idx, 1)[0]);
    s = Math.floor(s / 7) + 131;
  }
  return out;
}

function shiftDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function computeFortune(
  userId: string,
  date: string,
  streak: number,
  totalDays: number,
): DailyFortune {
  const roll = seedInt(`${userId}:${date}:level`) % 100;
  let acc = 0;
  let chosen = FORTUNE_LEVELS[0];
  for (const item of FORTUNE_LEVELS) {
    acc += item.weight;
    if (roll < acc) {
      chosen = item;
      break;
    }
  }
  const good = pickDistinct(
    GOOD_ITEMS,
    seedInt(`${userId}:${date}:good`),
    2,
  );
  const bad = pickDistinct(
    BAD_ITEMS,
    seedInt(`${userId}:${date}:bad`),
    2,
  );
  return {
    date,
    level: chosen.level,
    tone: chosen.tone,
    summary: chosen.summary,
    good,
    bad,
    streak,
    totalDays,
  };
}

export async function drawQuoteForUser(userId: string, date: string) {
  const total = await db.quote.count();
  if (!total) return null;
  const skip = seedInt(`${userId}:${date}:quote`) % total;
  const rows = await db.quote.findMany({
    orderBy: { id: "asc" },
    skip,
    take: 1,
  });
  return rows[0] ?? null;
}

export async function getCheckInStats(userId: string, today = beijingDate()) {
  const rows = await db.checkIn.findMany({
    where: { userId },
    select: { date: true },
    orderBy: { date: "desc" },
  });
  const dates = new Set(rows.map((r) => r.date));
  const checkedIn = dates.has(today);
  let streak = 0;
  let cursor = checkedIn ? today : shiftDate(today, -1);
  while (dates.has(cursor)) {
    streak++;
    cursor = shiftDate(cursor, -1);
  }
  return { checkedIn, streak, totalDays: dates.size };
}
