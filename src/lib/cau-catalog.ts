export interface CauCategorySpec {
  name: string;
  slug: string;
  iconKey: string;
  aliases: string[];
  description: string;
}

export interface CauCourseSeed {
  name: string;
  parent: string;
  slug: string;
  iconKey: string;
  aliases: string[];
  description: string;
}

export interface CauMajorSpec {
  college: string;
  major: string;
  aliases: string[];
  coreCourses: string[];
  foundationCourses: string[];
}

export const CAU_CATEGORY_SPECS: CauCategorySpec[] = [
  { name: "理学", slug: "science", iconKey: "math", aliases: ["理学院", "基础理学"], description: "数学、物理、化学与统计等公共及理科基础课程。" },
  { name: "工学", slug: "engineering", iconKey: "engineering", aliases: ["工学院", "水院", "工程"], description: "机械、农业工程、水利土木、车辆与工程力学等课程。" },
  { name: "计算机", slug: "cs", iconKey: "cs", aliases: ["信电", "信息与电气"], description: "计算机科学、程序设计、信号系统与电子电气课程。" },
  { name: "生物", slug: "biology", iconKey: "agri", aliases: ["生院", "生命科学"], description: "生物化学、分子生物学、细胞生物学与微生物学等课程。" },
  { name: "农学与生命", slug: "agriculture", iconKey: "agri", aliases: ["农学院", "园艺", "植保", "动科", "动医", "资环", "食品", "草业"], description: "农学、园艺、植保、动科、动医、资环与食品核心课程。" },
  { name: "经济", slug: "economics", iconKey: "econ", aliases: ["经管", "经济学", "人文与发展"], description: "经济学、金融学、农林经管、社会学与法学课程。" },
  { name: "外语", slug: "languages", iconKey: "english", aliases: ["外语", "英语"], description: "大学英语、四六级备考与专业外语课程。" },
  { name: "思政", slug: "ideology", iconKey: "humanities", aliases: ["马院", "思政课"], description: "高校思想政治理论必修课程。" },
];

export const CAU_COURSE_SEEDS: CauCourseSeed[] = [
  // 理学
  { name: "高等数学", parent: "理学", slug: "advanced-math", iconKey: "math", aliases: ["高数", "微积分"], description: "全校理工农经管类核心数学基础课。" },
  { name: "线性代数", parent: "理学", slug: "linear-algebra", iconKey: "math", aliases: ["线代"], description: "矩阵、向量空间、特征值与二次型。" },
  { name: "概率论与数理统计", parent: "理学", slug: "probability-stats", iconKey: "math", aliases: ["概率论", "概统"], description: "随机变量、分布函数、参数估计与假设检验。" },
  { name: "数学分析", parent: "理学", slug: "math-analysis", iconKey: "math", aliases: ["数分"], description: "理学院数学与应用数学专业核心基础课。" },
  { name: "高等代数", parent: "理学", slug: "advanced-algebra", iconKey: "math", aliases: ["高代"], description: "多项式、线性空间与线性变换。" },
  { name: "解析几何", parent: "理学", slug: "analytic-geometry", iconKey: "math", aliases: ["解几"], description: "空间解析几何与向量代数。" },
  { name: "大学物理", parent: "理学", slug: "college-physics", iconKey: "physics", aliases: ["大物", "普通物理"], description: "力学、热学、电磁学、光学与近代物理。" },
  { name: "大学物理实验", parent: "理学", slug: "physics-lab", iconKey: "physics", aliases: ["大物实验"], description: "大学物理基础实验原理与数据处理。" },
  { name: "无机及分析化学", parent: "理学", slug: "inorganic-analytical-chem", iconKey: "math", aliases: ["无机化学", "分析化学"], description: "农生食环类必修化学基础课。" },
  { name: "有机化学", parent: "理学", slug: "organic-chemistry", iconKey: "math", aliases: ["有机"], description: "有机化合物结构、反应机理与合成。" },
  { name: "生物统计学", parent: "理学", slug: "biostatistics", iconKey: "math", aliases: ["试验设计与生物统计", "生统"], description: "方差分析、回归设计与试验统计。" },

  // 计算机与信息电气
  { name: "Python程序设计", parent: "计算机", slug: "python-programming", iconKey: "cs", aliases: ["Python"], description: "Python 语言基础与科学计算应用。" },
  { name: "C语言程序设计", parent: "计算机", slug: "c-programming", iconKey: "cs", aliases: ["程序设计基础", "C语言"], description: "全校工科与信息类程序设计基础。" },
  { name: "数据结构与算法", parent: "计算机", slug: "data-structures", iconKey: "cs", aliases: ["数据结构"], description: "线性表、树、图、排序与查找算法。" },
  { name: "计算机组成原理", parent: "计算机", slug: "computer-organization", iconKey: "cs", aliases: ["计组"], description: "指令系统、CPU、存储与总线结构。" },
  { name: "操作系统", parent: "计算机", slug: "operating-systems", iconKey: "cs", aliases: ["OS"], description: "进程调度、内存管理与文件系统。" },
  { name: "数据库系统原理", parent: "计算机", slug: "database-systems", iconKey: "cs", aliases: ["数据库"], description: "关系模型、SQL、事务并发与索引。" },
  { name: "电路与电子技术", parent: "计算机", slug: "circuits-electronics", iconKey: "cs", aliases: ["电路", "模电", "数电"], description: "电路分析、模拟与数字电子技术基础。" },
  { name: "信号与系统", parent: "计算机", slug: "signals-systems", iconKey: "cs", aliases: ["信号"], description: "连续与离散信号分析、傅里叶与拉普拉斯变换。" },
  { name: "自动控制原理", parent: "计算机", slug: "automatic-control", iconKey: "cs", aliases: ["自控原理"], description: "经典控制理论、根轨迹与频域分析。" },

  // 工学
  { name: "画法几何与工程制图", parent: "工学", slug: "engineering-drawing", iconKey: "engineering", aliases: ["工程制图", "CAD"], description: "正投影、三视图、零件图与装配图。" },
  { name: "理论力学", parent: "工学", slug: "theoretical-mechanics", iconKey: "engineering", aliases: ["理力"], description: "静力学、运动学与动力学基础。" },
  { name: "材料力学", parent: "工学", slug: "mechanics-of-materials", iconKey: "engineering", aliases: ["材力"], description: "轴向拉压、扭转、弯曲强度与稳定性。" },
  { name: "机械设计基础", parent: "工学", slug: "mechanical-design", iconKey: "engineering", aliases: ["机械原理", "机械设计"], description: "机构运动、齿轮传动与通用机械零件设计。" },
  { name: "液压与气压传动", parent: "工学", slug: "hydraulics-pneumatics", iconKey: "engineering", aliases: ["液压传动"], description: "流体力学基础及液压系统设计。" },
  { name: "水力学", parent: "工学", slug: "hydraulics", iconKey: "engineering", aliases: ["流体力学"], description: "水静力学、管流、明渠流与渗流。" },
  { name: "结构力学", parent: "工学", slug: "structural-mechanics", iconKey: "engineering", aliases: ["结力"], description: "静定与超静定结构内力及位移计算。" },

  // 生物
  { name: "生物化学", parent: "生物", slug: "biochemistry", iconKey: "agri", aliases: ["生化"], description: "蛋白质、核酸结构功能与物质能量代谢。" },
  { name: "分子生物学", parent: "生物", slug: "molecular-biology", iconKey: "agri", aliases: ["分生"], description: "基因复制、转录、翻译与表达调控。" },
  { name: "细胞生物学", parent: "生物", slug: "cell-biology", iconKey: "agri", aliases: ["细生"], description: "细胞器结构、膜转运、信号转导与细胞周期。" },
  { name: "遗传学", parent: "生物", slug: "genetics", iconKey: "agri", aliases: ["普通遗传学"], description: "经典遗传、连锁互换、数量与群体遗传。" },
  { name: "微生物学", parent: "生物", slug: "microbiology", iconKey: "agri", aliases: ["微生"], description: "细菌、真菌、病毒生理代谢与分类。" },

  // 农学与生命
  { name: "现代农业概论", parent: "农学与生命", slug: "modern-agriculture", iconKey: "agri", aliases: ["农业概论"], description: "现代农业生产体系与前沿进展。" },
  { name: "植物生理学", parent: "农学与生命", slug: "plant-physiology", iconKey: "agri", aliases: ["植生"], description: "植物水分矿质代谢、光合呼吸与生长发育。" },
  { name: "农业生态学", parent: "农学与生命", slug: "agroecology", iconKey: "agri", aliases: ["生态学"], description: "农业生态系统结构、能量流动与物质循环。" },
  { name: "作物栽培学", parent: "农学与生命", slug: "crop-cultivation", iconKey: "agri", aliases: ["作物育种学", "农学核心"], description: "主要大田作物生长规律与高产栽培。" },
  { name: "普通植物病理学", parent: "农学与生命", slug: "plant-pathology", iconKey: "agri", aliases: ["植病", "普通昆虫学"], description: "植物病害诊断、病原生物学与防治。" },
  { name: "动物营养学", parent: "农学与生命", slug: "animal-nutrition", iconKey: "agri", aliases: ["动营", "动物遗传育种学"], description: "营养物质代谢、饲养标准与配方设计。" },
  { name: "家畜解剖及组织胚胎学", parent: "农学与生命", slug: "veterinary-anatomy", iconKey: "agri", aliases: ["动解", "兽医内科学", "兽医传染病学"], description: "动物医学专业核心基础与临床解剖。" },
  { name: "食品化学", parent: "农学与生命", slug: "food-chemistry", iconKey: "agri", aliases: ["食品微生物学", "食品工程原理"], description: "食品组分化学变化与加工保藏原理。" },
  { name: "土壤肥料学", parent: "农学与生命", slug: "soil-fertilizer", iconKey: "agri", aliases: ["土壤学", "植物营养学"], description: "土壤理化性质、养分循环与科学施肥。" },

  // 经济与人文
  { name: "微观经济学", parent: "经济", slug: "microeconomics", iconKey: "econ", aliases: ["微观"], description: "消费者行为、厂商理论、市场结构与博弈论。" },
  { name: "宏观经济学", parent: "经济", slug: "macroeconomics", iconKey: "econ", aliases: ["宏观"], description: "国民收入核算、IS-LM、经济增长与宏观政策。" },
  { name: "计量经济学", parent: "经济", slug: "econometrics", iconKey: "econ", aliases: ["计量"], description: "一元/多元线性回归、时间序列与面板数据。" },
  { name: "管理学原理", parent: "经济", slug: "management-principles", iconKey: "econ", aliases: ["管理学"], description: "组织行为、决策、激励与运营管理基础。" },
  { name: "农业经济学", parent: "经济", slug: "agricultural-economics", iconKey: "econ", aliases: ["农林经济管理"], description: "农产品市场、农业政策与农村发展分析。" },
  { name: "社会学研究方法", parent: "经济", slug: "sociology-methods", iconKey: "humanities", aliases: ["社会学概论", "传播学概论"], description: "定性与定量社会调查方法与论文写作。" },

  // 外语 & 思政
  { name: "大学英语", parent: "外语", slug: "college-english", iconKey: "english", aliases: ["四级", "六级", "CET4", "CET6"], description: "大学英语读写译及四六级真题资料。" },
  { name: "习近平新时代中国特色社会主义思想概论", parent: "思政", slug: "xigai", iconKey: "humanities", aliases: ["习概", "新思想"], description: "高校思政核心课课件与教材。" },
];

export const CAU_MAJORS: CauMajorSpec[] = [
  { college: "信息与电气工程学院", major: "计算机科学与技术", aliases: ["计科", "计算机"], coreCourses: ["数据结构与算法", "计算机组成原理", "操作系统", "数据库系统原理", "C语言程序设计", "Python程序设计"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学英语"] },
  { college: "信息与电气工程学院", major: "电子信息工程", aliases: ["电信", "电子信息"], coreCourses: ["电路与电子技术", "信号与系统", "C语言程序设计", "数据结构与算法"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学物理"] },
  { college: "信息与电气工程学院", major: "电气工程及其自动化", aliases: ["电气"], coreCourses: ["电路与电子技术", "自动控制原理", "信号与系统", "C语言程序设计"], foundationCourses: ["高等数学", "线性代数", "大学物理", "大学物理实验"] },
  { college: "信息与电气工程学院", major: "自动化", aliases: ["自控"], coreCourses: ["自动控制原理", "电路与电子技术", "信号与系统", "数据结构与算法"], foundationCourses: ["高等数学", "线性代数", "大学物理", "Python程序设计"] },
  { college: "信息与电气工程学院", major: "智慧农业", aliases: ["智慧农业"], coreCourses: ["Python程序设计", "数据结构与算法", "现代农业概论", "植物生理学"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },
  { college: "工学院", major: "机械设计制造及其自动化", aliases: ["机制", "机械"], coreCourses: ["画法几何与工程制图", "理论力学", "材料力学", "机械设计基础", "液压与气压传动"], foundationCourses: ["高等数学", "线性代数", "大学物理", "C语言程序设计"] },
  { college: "工学院", major: "农业机械化及其自动化", aliases: ["农机"], coreCourses: ["画法几何与工程制图", "理论力学", "材料力学", "机械设计基础", "现代农业概论"], foundationCourses: ["高等数学", "大学物理", "大学物理实验"] },
  { college: "工学院", major: "车辆工程", aliases: ["车辆"], coreCourses: ["画法几何与工程制图", "理论力学", "材料力学", "机械设计基础", "自动控制原理"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "水利与土木工程学院", major: "农业水利工程", aliases: ["农水"], coreCourses: ["水力学", "理论力学", "材料力学", "画法几何与工程制图", "结构力学"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "水利与土木工程学院", major: "水利水电工程", aliases: ["水电"], coreCourses: ["水力学", "理论力学", "材料力学", "结构力学", "画法几何与工程制图"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计"] },
  { college: "水利与土木工程学院", major: "土木工程", aliases: ["土木"], coreCourses: ["理论力学", "材料力学", "结构力学", "画法几何与工程制图"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "理学院", major: "数学与应用数学", aliases: ["数学", "数应"], coreCourses: ["数学分析", "高等代数", "解析几何", "概率论与数理统计"], foundationCourses: ["Python程序设计", "大学英语", "习近平新时代中国特色社会主义思想概论"] },
  { college: "理学院", major: "应用物理学", aliases: ["物理", "应物"], coreCourses: ["大学物理", "大学物理实验", "高等数学", "线性代数"], foundationCourses: ["Python程序设计", "大学英语"] },
  { college: "理学院", major: "应用化学", aliases: ["化学", "应化"], coreCourses: ["无机及分析化学", "有机化学", "大学物理实验"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },
  { college: "理学院", major: "统计学", aliases: ["统计"], coreCourses: ["数学分析", "高等代数", "概率论与数理统计", "计量经济学"], foundationCourses: ["Python程序设计", "大学英语"] },
  { college: "生物学院", major: "生物科学", aliases: ["生科", "生物"], coreCourses: ["生物化学", "分子生物学", "细胞生物学", "遗传学", "微生物学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学", "高等数学"] },
  { college: "生物学院", major: "生物技术", aliases: ["生技"], coreCourses: ["生物化学", "分子生物学", "细胞生物学", "微生物学", "遗传学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学"] },
  { college: "农学院", major: "农学", aliases: ["作物学", "种子"], coreCourses: ["植物生理学", "遗传学", "农业生态学", "作物栽培学", "现代农业概论"], foundationCourses: ["生物化学", "生物统计学", "无机及分析化学"] },
  { college: "园艺学院", major: "园艺", aliases: ["设施农业"], coreCourses: ["植物生理学", "遗传学", "农业生态学", "现代农业概论"], foundationCourses: ["生物化学", "生物统计学", "土壤肥料学"] },
  { college: "植物保护学院", major: "植物保护", aliases: ["植保"], coreCourses: ["普通植物病理学", "植物生理学", "农业生态学", "遗传学"], foundationCourses: ["生物化学", "微生物学", "生物统计学"] },
  { college: "动物科学技术学院", major: "动物科学", aliases: ["动科", "草业"], coreCourses: ["动物营养学", "遗传学", "生物化学", "生物统计学"], foundationCourses: ["无机及分析化学", "有机化学", "现代农业概论"] },
  { college: "动物医学院", major: "动物医学", aliases: ["动医", "兽医"], coreCourses: ["家畜解剖及组织胚胎学", "生物化学", "微生物学", "分子生物学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学"] },
  { college: "资源与环境学院", major: "资源环境科学", aliases: ["资环", "环境科学", "环境工程"], coreCourses: ["土壤肥料学", "农业生态学", "无机及分析化学", "微生物学"], foundationCourses: ["高等数学", "概率论与数理统计", "大学英语"] },
  { college: "食品科学与营养工程学院", major: "食品科学与工程", aliases: ["食品", "食工", "食安"], coreCourses: ["食品化学", "生物化学", "微生物学", "无机及分析化学", "有机化学"], foundationCourses: ["高等数学", "大学物理", "生物统计学"] },
  { college: "经济管理学院", major: "经济学", aliases: ["经济"], coreCourses: ["微观经济学", "宏观经济学", "计量经济学", "管理学原理"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学英语"] },
  { college: "经济管理学院", major: "金融学", aliases: ["金融"], coreCourses: ["微观经济学", "宏观经济学", "计量经济学", "概率论与数理统计"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },
  { college: "经济管理学院", major: "农林经济管理", aliases: ["农经", "工商管理"], coreCourses: ["微观经济学", "宏观经济学", "管理学原理", "农业经济学", "计量经济学"], foundationCourses: ["高等数学", "概率论与数理统计", "现代农业概论"] },
  { college: "人文与发展学院", major: "社会学", aliases: ["人发", "传播学", "法学", "农村区域发展"], coreCourses: ["社会学研究方法", "管理学原理", "微观经济学"], foundationCourses: ["大学英语", "习近平新时代中国特色社会主义思想概论"] },
  { college: "人文与发展学院", major: "英语", aliases: ["外语"], coreCourses: ["大学英语"], foundationCourses: ["社会学研究方法", "习近平新时代中国特色社会主义思想概论"] },
];

export function coursesForMajor(rawMajor: string | null | undefined): {
  matchedMajor: string | null;
  college: string | null;
  coreCourses: string[];
  foundationCourses: string[];
} {
  const query = (rawMajor ?? "").trim().toLowerCase();
  if (query.length < 2) {
    return { matchedMajor: null, college: null, coreCourses: [], foundationCourses: [] };
  }

  let best: CauMajorSpec | undefined = CAU_MAJORS.find(
    (m) => m.major.toLowerCase() === query,
  );
  if (!best) {
    best = CAU_MAJORS.find(
      (m) =>
        m.aliases.some((a) => a.toLowerCase() === query) ||
        query.includes(m.major.toLowerCase()) ||
        m.major.toLowerCase().includes(query) ||
        m.aliases.some((a) => query.includes(a.toLowerCase())),
    );
  }
  if (!best) {
    return { matchedMajor: null, college: null, coreCourses: [], foundationCourses: [] };
  }
  return {
    matchedMajor: best.major,
    college: best.college,
    coreCourses: best.coreCourses,
    foundationCourses: best.foundationCourses,
  };
}
