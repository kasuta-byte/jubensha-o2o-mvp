import type { Script } from "./types.js";
import { normalizeScriptMetadata } from "./script-metadata.js";

const coverBaseUrl = process.env.PUBLIC_BASE_URL ?? "http://127.0.0.1:4000";

type QianDaoRow = {
  cover: string;
  title: string;
  topics: string;
  publisher: string;
  people: string;
  author: string;
  releaseMethod: string;
  duration: string;
  difficulty: string;
  intro: string;
  crossGender: string;
};

const rows: QianDaoRow[] = [
  { cover: "363597345570653130.jpg", title: "极限光程原理（又名费马原理）", topics: "开放 现代 硬核", publisher: "无限轮回工作室（Loop工作室）", people: "4人", author: "", releaseMethod: "盒装", duration: "", difficulty: "", intro: "2012年冬天，燕华大学化学系教授带着四名学生来到海坨山木屋别墅。暴风雪封锁了山庄，一场意外让所有人开始重新审视彼此。", crossGender: "可反串" },
  { cover: "363597345570653114.jpg", title: "阿依达", topics: "新手 开放 情感 现代", publisher: "推理大师", people: "2男2女", author: "", releaseMethod: "盒装", duration: "", difficulty: "", intro: "戏剧社的毕业大戏即将开演，女主角却在演出途中突然消失。一次冷漠的围观、一次退缩的驻足，最终汇聚成无法言说的痛苦。", crossGender: "不可反串" },
  { cover: "363597345570653178.jpg", title: "消失的女孩", topics: "本格 开放 现代", publisher: "北京万娱汇剧文化传媒有限公司", people: "8人", author: "", releaseMethod: "盒装", duration: "", difficulty: "进阶,新手", intro: "独居少女突然消失，只留下模糊的监控、多人份外卖和最后一张网约车订单。让身边的人消失，究竟有多简单？", crossGender: "可反串" },
  { cover: "363597345570653108.jpg", title: "录像厅杀人事件", topics: "本格 硬核 封闭 现代 推理", publisher: "故事王国工作室", people: "4人", author: "", releaseMethod: "盒装", duration: "", difficulty: "进阶", intro: "龙阳镇录像厅的放映室发现一具尸体，现场内外封锁，三名嫌疑人却都藏着另一桩案件的隐情。", crossGender: "可反串" },
  { cover: "363597345570653098.jpg", title: "四大名捕进阶版神侯府", topics: "武侠 进阶", publisher: "剧情推理游戏工作室", people: "4人", author: "", releaseMethod: "盒装", duration: "", difficulty: "", intro: "血龙珠在神侯府被盗，四大名捕各展所长，在蛛丝马迹中寻找真正的盗宝者。", crossGender: "可反串" },
  { cover: "363597345570653043.jpg", title: "命运的枷锁", topics: "新手 欧式", publisher: "", people: "2男2女", author: "", releaseMethod: "盒装", duration: "", difficulty: "", intro: "公主在订婚宴上为保护国王身受重伤，第二天王子却被发现吊死在房间。自杀还是谋杀？", crossGender: "可反串" },
  { cover: "363597345570652903.jpg", title: "无常", topics: "进阶 现代 情感", publisher: "珠海凤凰社", people: "2男2女", author: "", releaseMethod: "盒装", duration: "", difficulty: "", intro: "一部适合安静分享的剧情还原本，玩家在禁闭环境中交换文字与情绪，感受一段容易治愈也容易致郁的故事。", crossGender: "可反串" },
  { cover: "363597345570653002.jpg", title: "年轮", topics: "现代 推理 硬核 中式 都市 还原", publisher: "天津剧盟侦探推理社", people: "3男2女", author: "峤然,王鑫", releaseMethod: "盒装", duration: "4-5H", difficulty: "困难", intro: "山谷废墟曾在一夜之间被大火吞没，多年后，一群人再次聚集到这里，风吹过石壁时仍像有冤魂哭诉。", crossGender: "可反串" },
  { cover: "363597345570653155.jpg", title: "长夜", topics: "欧式 硬核 开放 还原 情感", publisher: "灵思格格", people: "3男3女", author: "", releaseMethod: "盒装", duration: "", difficulty: "烧脑,进阶", intro: "纪元1325年的冬夜，一群人被困在冬领大学图书馆。亲情、事业、真理与爱情，哪一种追求值得付出一切？", crossGender: "可反串" },
  { cover: "363597345570652955.jpg", title: "过阴", topics: "进阶 半封闭 现代 恐怖", publisher: "空山工作室", people: "3男3女", author: "", releaseMethod: "盒装", duration: "", difficulty: "", intro: "1996年香港深水埗，六个人在农历七月十五的午夜，为一桩多年前的悬案寻找真相。", crossGender: "不可反串" },
  { cover: "363597345570653075.jpg", title: "漠生人", topics: "开放 现代 欢乐", publisher: "M谋已久工作室", people: "4男2女", author: "", releaseMethod: "盒装", duration: "", difficulty: "新手", intro: "面对网络暴力，我们该做些什么？有时候一束光照进黑暗，人们却开始不停抱怨。", crossGender: "可反串" },
  { cover: "363597345570653016.jpg", title: "桃花扇2-绣佛", topics: "阵营 开放 古代 硬核 情感 本格", publisher: "真相骑士", people: "5男1女", author: "", releaseMethod: "盒装", duration: "", difficulty: "进阶", intro: "弘光元年，南明朝局风雨飘摇。南京城落下纸钱雨，每张纸钱都藏着一个令人不安的字。", crossGender: "不可反串" }
];

function primaryType(topics: string) {
  if (topics.includes("情感")) return "情感";
  if (topics.includes("推理") || topics.includes("本格")) return "推理";
  if (topics.includes("欢乐")) return "欢乐";
  if (topics.includes("武侠")) return "武侠";
  return topics.split(" ")[0] || "其他";
}

const qianDaoMetadata = rows.map((row) => {
  const hours = row.duration.match(/^(\d+)(?:-(\d+))?H$/i);
  return normalizeScriptMetadata({
    author: row.author.replaceAll(",", "、"),
    releaseFormat: row.releaseMethod,
    tags: row.topics.split(" "),
    difficulty: row.difficulty.split(","),
    durationMinutes: hours ? { min: Number(hours[1]) * 60, max: Number(hours[2] ?? hours[1]) * 60 } : undefined
  });
});

export function getScriptMetadata(script: Script) {
  if (script.metadata) return script.metadata;
  const index = Number(script.id.match(/^script-qian-dao-(\d+)$/)?.[1]) - 1;
  return rows[index]?.title === script.title ? qianDaoMetadata[index] : undefined;
}

export const qianDaoScripts: Script[] = rows.map((row, index) => ({
  id: `script-qian-dao-${index + 1}`,
  metadata: qianDaoMetadata[index],
  title: row.title,
  cover: `${coverBaseUrl}/uploads/script-covers/${row.cover}`,
  type: primaryType(row.topics),
  subType: `${row.topics} · ${row.people}${row.duration ? ` · ${row.duration}` : ""}`,
  publisher: row.publisher || "千岛剧本库收录",
  releaseDate: "千岛剧本库收录",
  rating: 0,
  intro: row.intro,
  detail: `题材：${row.topics}\n人数：${row.people}\n作者：${row.author || "未提供"}\n发售方式：${row.releaseMethod}\n时长：${row.duration || "未提供"}\n难度：${row.difficulty || "未提供"}\n${row.crossGender}\n\n${row.intro}`,
  yearRank: index + 10,
  seasonRank: index + 10,
  characters: [],
  relationshipMap: "",
  reviews: []
}));
