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
  { name: "理学", slug: "science", iconKey: "math", aliases: ["理学院", "基础理学"], description: "数学、物理、化学、力学与统计等公共及理科基础课程。" },
  { name: "工学", slug: "engineering", iconKey: "engineering", aliases: ["工学院", "水院", "工程"], description: "机械、农业工程、水利土木、农建、城乡规划与车辆工程课程。" },
  { name: "计算机", slug: "cs", iconKey: "cs", aliases: ["信电", "信息与电气", "萨里学院"], description: "计算机科学、人工智能、通信工程、信号系统与电子电气课程。" },
  { name: "生物", slug: "biology", iconKey: "agri", aliases: ["生院", "生命科学", "未来技术学院", "营养与健康"], description: "生物化学、分子生物学、细胞生物学、生物育种与营养健康课程。" },
  { name: "农学与生命", slug: "agriculture", iconKey: "agri", aliases: ["农学院", "园艺", "植保", "动科", "动医", "资环", "土院", "食品", "草业", "烟台研究院"], description: "农学、园艺园林、植保、动科水产、动医、资环土院、食品酿酒与草业课程。" },
  { name: "经济", slug: "economics", iconKey: "econ", aliases: ["经管", "经济学", "人文与发展", "国际学院", "法学"], description: "经济学、金融、国贸、农林经管、会计、法学、社会学与传播学课程。" },
  { name: "外语", slug: "languages", iconKey: "english", aliases: ["外语", "英语", "中外合作"], description: "大学英语、四六级备考与专业全英文/外语课程。" },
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
  { name: "工程力学", parent: "理学", slug: "engineering-mechanics", iconKey: "physics", aliases: ["弹性力学", "流体与固体力学"], description: "理学院工程力学及工科力学核心课程。" },
  { name: "无机及分析化学", parent: "理学", slug: "inorganic-analytical-chem", iconKey: "math", aliases: ["无机化学", "分析化学", "大学化学"], description: "农生食环类必修化学基础课。" },
  { name: "有机化学", parent: "理学", slug: "organic-chemistry", iconKey: "math", aliases: ["有机"], description: "有机化合物结构、反应机理与合成。" },
  { name: "物理化学", parent: "理学", slug: "physical-chemistry", iconKey: "math", aliases: ["物化"], description: "化学热力学、化学动力学与电化学基础。" },
  { name: "生物统计学", parent: "理学", slug: "biostatistics", iconKey: "math", aliases: ["试验设计与生物统计", "生统"], description: "方差分析、回归设计与试验统计。" },

  // 计算机与信息电气（含信电/萨里）
  { name: "Python程序设计", parent: "计算机", slug: "python-programming", iconKey: "cs", aliases: ["Python"], description: "Python 语言基础与科学计算应用。" },
  { name: "C语言程序设计", parent: "计算机", slug: "c-programming", iconKey: "cs", aliases: ["程序设计基础", "C语言"], description: "全校工科与信息类程序设计基础。" },
  { name: "数据结构与算法", parent: "计算机", slug: "data-structures", iconKey: "cs", aliases: ["数据结构"], description: "线性表、树、图、排序与查找算法。" },
  { name: "计算机组成原理", parent: "计算机", slug: "computer-organization", iconKey: "cs", aliases: ["计组"], description: "指令系统、CPU、存储与总线结构。" },
  { name: "操作系统", parent: "计算机", slug: "operating-systems", iconKey: "cs", aliases: ["OS"], description: "进程调度、内存管理与文件系统。" },
  { name: "计算机网络", parent: "计算机", slug: "computer-networks", iconKey: "cs", aliases: ["计网"], description: "TCP/IP 协议栈、路由交换与网络安全。" },
  { name: "数据库系统原理", parent: "计算机", slug: "database-systems", iconKey: "cs", aliases: ["数据库"], description: "关系模型、SQL、事务并发与索引。" },
  { name: "软件工程", parent: "计算机", slug: "software-engineering", iconKey: "cs", aliases: ["软工"], description: "需求分析、架构设计、测试与敏捷开发。" },
  { name: "人工智能与机器学习", parent: "计算机", slug: "ai-machine-learning", iconKey: "cs", aliases: ["机器学习", "深度学习", "AI"], description: "监督学习、神经网络与农业智能应用。" },
  { name: "电路与电子技术", parent: "计算机", slug: "circuits-electronics", iconKey: "cs", aliases: ["电路", "模电", "数电", "电工电子技术"], description: "电路分析、模拟与数字电子技术基础。" },
  { name: "信号与系统", parent: "计算机", slug: "signals-systems", iconKey: "cs", aliases: ["信号"], description: "连续与离散信号分析、傅里叶与拉普拉斯变换。" },
  { name: "通信原理", parent: "计算机", slug: "communication-principles", iconKey: "cs", aliases: ["通信工程", "数字通信"], description: "信源编码、调制解调与现代通信系统。" },
  { name: "自动控制原理", parent: "计算机", slug: "automatic-control", iconKey: "cs", aliases: ["自控原理"], description: "经典控制理论、根轨迹与频域分析。" },
  { name: "地理信息系统", parent: "计算机", slug: "gis", iconKey: "cs", aliases: ["GIS", "遥感概论", "土地信息技术"], description: "空间数据结构、GIS 分析与国土遥感应用。" },

  // 工学（含工学院/水院）
  { name: "画法几何与工程制图", parent: "工学", slug: "engineering-drawing", iconKey: "engineering", aliases: ["工程制图", "CAD"], description: "正投影、三视图、零件图与装配图。" },
  { name: "理论力学", parent: "工学", slug: "theoretical-mechanics", iconKey: "engineering", aliases: ["理力"], description: "静力学、运动学与动力学基础。" },
  { name: "材料力学", parent: "工学", slug: "mechanics-of-materials", iconKey: "engineering", aliases: ["材力"], description: "轴向拉压、扭转、弯曲强度与稳定性。" },
  { name: "机械设计基础", parent: "工学", slug: "mechanical-design", iconKey: "engineering", aliases: ["机械原理", "机械设计"], description: "机构运动、齿轮传动与通用机械零件设计。" },
  { name: "工程热力学与传热学", parent: "工学", slug: "thermodynamics-heat-transfer", iconKey: "engineering", aliases: ["热力学", "传热学"], description: "热力学定律、工质性质与导热对流辐射。" },
  { name: "液压与气压传动", parent: "工学", slug: "hydraulics-pneumatics", iconKey: "engineering", aliases: ["液压传动"], description: "流体力学基础及液压系统设计。" },
  { name: "水力学", parent: "工学", slug: "hydraulics", iconKey: "engineering", aliases: ["流体力学"], description: "水静力学、管流、明渠流与渗流。" },
  { name: "结构力学", parent: "工学", slug: "structural-mechanics", iconKey: "engineering", aliases: ["结力"], description: "静定与超静定结构内力及位移计算。" },
  { name: "农业建筑环境与能源工程概论", parent: "工学", slug: "agri-building-energy", iconKey: "engineering", aliases: ["农建", "生物环境工程"], description: "设施农业建筑结构、环控与生物质能源。" },
  { name: "城乡规划原理", parent: "工学", slug: "urban-rural-planning", iconKey: "engineering", aliases: ["城乡规划", "城市规划"], description: "城乡空间布局、村镇规划与控制性详规。" },

  // 生物（含生院/未来技术/营养健康）
  { name: "生物化学", parent: "生物", slug: "biochemistry", iconKey: "agri", aliases: ["生化"], description: "蛋白质、核酸结构功能与物质能量代谢。" },
  { name: "分子生物学", parent: "生物", slug: "molecular-biology", iconKey: "agri", aliases: ["分生"], description: "基因复制、转录、翻译与表达调控。" },
  { name: "细胞生物学", parent: "生物", slug: "cell-biology", iconKey: "agri", aliases: ["细生"], description: "细胞器结构、膜转运、信号转导与细胞周期。" },
  { name: "遗传学", parent: "生物", slug: "genetics", iconKey: "agri", aliases: ["普通遗传学"], description: "经典遗传、连锁互换、数量与群体遗传。" },
  { name: "微生物学", parent: "生物", slug: "microbiology", iconKey: "agri", aliases: ["微生"], description: "细菌、真菌、病毒生理代谢与分类。" },
  { name: "普通生物学", parent: "生物", slug: "general-biology", iconKey: "agri", aliases: ["普生", "植物学", "动物学"], description: "生物多样性、形态结构与进化基础。" },
  { name: "营养与健康科学基础", parent: "生物", slug: "nutrition-health-science", iconKey: "agri", aliases: ["营养学", "分子营养"], description: "营养代谢、人群营养与慢病防控前沿。" },

  // 农学与生命（含农/园/植/动/资/土/食/草/烟台）
  { name: "现代农业概论", parent: "农学与生命", slug: "modern-agriculture", iconKey: "agri", aliases: ["农业概论"], description: "现代农业生产体系与前沿进展。" },
  { name: "植物生理学", parent: "农学与生命", slug: "plant-physiology", iconKey: "agri", aliases: ["植生"], description: "植物水分矿质代谢、光合呼吸与生长发育。" },
  { name: "农业生态学", parent: "农学与生命", slug: "agroecology", iconKey: "agri", aliases: ["生态学"], description: "农业生态系统结构、能量流动与物质循环。" },
  { name: "作物栽培学", parent: "农学与生命", slug: "crop-cultivation", iconKey: "agri", aliases: ["作物育种学", "种子学", "生物育种"], description: "大田作物生长规律、生物育种与高产栽培。" },
  { name: "园艺学概论", parent: "农学与生命", slug: "horticulture", iconKey: "agri", aliases: ["果树学", "蔬菜学", "观赏园艺", "园林"], description: "果树、蔬菜、花卉栽培及园林植物景观。" },
  { name: "普通植物病理学", parent: "农学与生命", slug: "plant-pathology", iconKey: "agri", aliases: ["植病", "普通昆虫学", "植物化学保护"], description: "植物病虫害诊断、病原生物学与综合防治。" },
  { name: "草地学与牧草育种", parent: "农学与生命", slug: "grassland-science", iconKey: "agri", aliases: ["草业", "草坪科学"], description: "草地资源管理、牧草栽培与草坪科学。" },
  { name: "动物营养学", parent: "农学与生命", slug: "animal-nutrition", iconKey: "agri", aliases: ["动营", "动物遗传育种学", "水产养殖学"], description: "营养物质代谢、饲养标准与养殖科学。" },
  { name: "家畜解剖及组织胚胎学", parent: "农学与生命", slug: "veterinary-anatomy", iconKey: "agri", aliases: ["动解", "兽医内科学", "兽医传染病学", "兽医药理学"], description: "动物医学专业核心基础与临床解剖。" },
  { name: "食品化学", parent: "农学与生命", slug: "food-chemistry", iconKey: "agri", aliases: ["食品微生物学", "食品营养学"], description: "食品组分化学变化与营养特性。" },
  { name: "食品工程原理", parent: "农学与生命", slug: "food-engineering", iconKey: "agri", aliases: ["食品加工", "葡萄酒工程", "酿酒工程"], description: "食品加工单元操作、传热传质与发酵酿酒。" },
  { name: "土壤肥料学", parent: "农学与生命", slug: "soil-fertilizer", iconKey: "agri", aliases: ["土壤学", "植物营养学"], description: "土壤理化性质、养分循环与科学施肥。" },
  { name: "土地资源管理学", parent: "农学与生命", slug: "land-resource-management", iconKey: "agri", aliases: ["土地经济学", "土地整治工程", "土地科学与技术"], description: "土地调查评价、国土空间规划与土地整治工程。" },
  { name: "环境科学与工程概论", parent: "农学与生命", slug: "environmental-science", iconKey: "agri", aliases: ["环境科学", "环境工程", "水土保持"], description: "水气固污染控制、环境监测与生态修复。" },

  // 经济、管理、法学与人文（含经管/人发/国际）
  { name: "微观经济学", parent: "经济", slug: "microeconomics", iconKey: "econ", aliases: ["微观"], description: "消费者行为、厂商理论、市场结构与博弈论。" },
  { name: "宏观经济学", parent: "经济", slug: "macroeconomics", iconKey: "econ", aliases: ["宏观"], description: "国民收入核算、IS-LM、经济增长与宏观政策。" },
  { name: "计量经济学", parent: "经济", slug: "econometrics", iconKey: "econ", aliases: ["计量"], description: "一元/多元线性回归、时间序列与面板数据。" },
  { name: "管理学原理", parent: "经济", slug: "management-principles", iconKey: "econ", aliases: ["管理学", "工商管理", "市场营销"], description: "组织行为、决策、激励与运营管理基础。" },
  { name: "会计学与财务管理", parent: "经济", slug: "accounting-finance", iconKey: "econ", aliases: ["会计学", "财务管理", "金融学"], description: "财务报表分析、成本核算与公司理财。" },
  { name: "农业经济学", parent: "经济", slug: "agricultural-economics", iconKey: "econ", aliases: ["农林经济管理", "国际经济与贸易"], description: "农产品市场、国际贸易与农村发展分析。" },
  { name: "社会学研究方法", parent: "经济", slug: "sociology-methods", iconKey: "humanities", aliases: ["社会学概论", "传播学概论", "农村区域发展"], description: "定性与定量社会调查方法、传播与区域发展。" },
  { name: "法学基础与民商法", parent: "经济", slug: "law-civil-commercial", iconKey: "humanities", aliases: ["法理学", "民法学", "经济法"], description: "法学基础理论、民法典与农村土地法规。" },

  // 外语 & 思政
  { name: "大学英语", parent: "外语", slug: "college-english", iconKey: "english", aliases: ["四级", "六级", "CET4", "CET6", "学术英语"], description: "大学英语读写译、四六级及全英文课程基础。" },
  { name: "习近平新时代中国特色社会主义思想概论", parent: "思政", slug: "xigai", iconKey: "humanities", aliases: ["习概", "新思想"], description: "高校思政核心课课件与教材。" },
  { name: "马克思主义基本原理", parent: "思政", slug: "marxism-principles", iconKey: "humanities", aliases: ["马原", "毛概", "近代史纲要", "思修"], description: "马原、毛概、纲要与思修等思政公共必修课。" },
];

export const CAU_MAJORS: CauMajorSpec[] = [
  // 1. 农学院
  { college: "农学院", major: "农学", aliases: ["作物学", "智能农业"], coreCourses: ["植物生理学", "遗传学", "农业生态学", "作物栽培学", "现代农业概论"], foundationCourses: ["生物化学", "生物统计学", "无机及分析化学"] },
  { college: "农学院", major: "种子科学与工程", aliases: ["种子"], coreCourses: ["作物栽培学", "遗传学", "植物生理学", "普通生物学", "现代农业概论"], foundationCourses: ["生物化学", "生物统计学", "无机及分析化学"] },
  { college: "农学院", major: "生物育种科学", aliases: ["强基生物育种", "生物育种"], coreCourses: ["遗传学", "分子生物学", "作物栽培学", "细胞生物学", "生物化学"], foundationCourses: ["高等数学", "生物统计学", "普通生物学"] },

  // 2. 园艺学院
  { college: "园艺学院", major: "园艺", aliases: ["果树", "蔬菜"], coreCourses: ["园艺学概论", "植物生理学", "遗传学", "农业生态学", "土壤肥料学"], foundationCourses: ["生物化学", "生物统计学", "普通生物学"] },
  { college: "园艺学院", major: "设施农业科学与工程", aliases: ["设施农业"], coreCourses: ["园艺学概论", "植物生理学", "工程热力学与传热学", "农业建筑环境与能源工程概论"], foundationCourses: ["高等数学", "大学物理", "生物统计学"] },
  { college: "园艺学院", major: "园林", aliases: ["风景园林"], coreCourses: ["园艺学概论", "城乡规划原理", "画法几何与工程制图", "农业生态学"], foundationCourses: ["植物生理学", "大学英语", "习近平新时代中国特色社会主义思想概论"] },

  // 3. 植物保护学院
  { college: "植物保护学院", major: "植物保护", aliases: ["植保", "智慧植保"], coreCourses: ["普通植物病理学", "植物生理学", "农业生态学", "遗传学", "普通生物学"], foundationCourses: ["生物化学", "微生物学", "生物统计学"] },

  // 4. 生物学院 / 未来技术学院 / 营养与健康系
  { college: "生物学院", major: "生物科学", aliases: ["生科", "生物", "强基生物"], coreCourses: ["生物化学", "分子生物学", "细胞生物学", "遗传学", "微生物学", "普通生物学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学", "高等数学"] },
  { college: "生物学院", major: "生物技术", aliases: ["生技"], coreCourses: ["生物化学", "分子生物学", "细胞生物学", "微生物学", "遗传学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学"] },
  { college: "生物学院", major: "生态学", aliases: ["生态"], coreCourses: ["农业生态学", "普通生物学", "遗传学", "植物生理学", "生物统计学"], foundationCourses: ["高等数学", "无机及分析化学", "地理信息系统"] },
  { college: "营养与健康系", major: "生物工程（营养与健康）", aliases: ["生物工程", "营养与健康"], coreCourses: ["营养与健康科学基础", "生物化学", "分子生物学", "细胞生物学", "食品化学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学"] },

  // 5. 资源与环境学院
  { college: "资源与环境学院", major: "资源环境科学", aliases: ["资环", "农业资源与环境"], coreCourses: ["土壤肥料学", "农业生态学", "环境科学与工程概论", "地理信息系统", "微生物学"], foundationCourses: ["无机及分析化学", "高等数学", "概率论与数理统计"] },
  { college: "资源与环境学院", major: "环境科学", aliases: ["环科"], coreCourses: ["环境科学与工程概论", "土壤肥料学", "农业生态学", "无机及分析化学"], foundationCourses: ["高等数学", "有机化学", "生物统计学"] },
  { college: "资源与环境学院", major: "环境工程", aliases: ["环工"], coreCourses: ["环境科学与工程概论", "水力学", "物理化学", "无机及分析化学"], foundationCourses: ["高等数学", "画法几何与工程制图", "有机化学"] },

  // 6. 土地科学与技术学院（土院）
  { college: "土地科学与技术学院", major: "土地科学与技术", aliases: ["土院", "智慧国土"], coreCourses: ["土地资源管理学", "地理信息系统", "土壤肥料学", "农业生态学"], foundationCourses: ["高等数学", "Python程序设计", "大学英语"] },
  { college: "土地科学与技术学院", major: "土地资源管理", aliases: ["土管"], coreCourses: ["土地资源管理学", "地理信息系统", "微观经济学", "管理学原理"], foundationCourses: ["高等数学", "概率论与数理统计", "法学基础与民商法"] },
  { college: "土地科学与技术学院", major: "地理信息科学", aliases: ["地信", "GIS", "地理科学类"], coreCourses: ["地理信息系统", "土地资源管理学", "Python程序设计", "数据结构与算法", "数据库系统原理"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计"] },
  { college: "土地科学与技术学院", major: "土地整治工程", aliases: ["土地工程"], coreCourses: ["土地资源管理学", "土壤肥料学", "地理信息系统", "画法几何与工程制图"], foundationCourses: ["高等数学", "水力学", "大学物理"] },

  // 7. 动物科学技术学院 & 动物医学院 & 草业学院
  { college: "动物科学技术学院", major: "动物科学", aliases: ["动科", "伴侣动物"], coreCourses: ["动物营养学", "遗传学", "生物化学", "生物统计学", "普通生物学"], foundationCourses: ["无机及分析化学", "有机化学", "现代农业概论"] },
  { college: "动物科学技术学院", major: "水产养殖学", aliases: ["水产", "烟台水产"], coreCourses: ["动物营养学", "微生物学", "普通生物学", "生物化学", "农业生态学"], foundationCourses: ["无机及分析化学", "生物统计学", "现代农业概论"] },
  { college: "动物医学院", major: "动物医学", aliases: ["动医", "兽医"], coreCourses: ["家畜解剖及组织胚胎学", "生物化学", "微生物学", "分子生物学", "普通生物学"], foundationCourses: ["无机及分析化学", "有机化学", "生物统计学"] },
  { college: "草业科学与技术学院", major: "草业科学", aliases: ["草业", "草院", "草坪科学与工程"], coreCourses: ["草地学与牧草育种", "植物生理学", "农业生态学", "土壤肥料学", "遗传学"], foundationCourses: ["生物化学", "生物统计学", "普通生物学"] },

  // 8. 食品科学与营养工程学院
  { college: "食品科学与营养工程学院", major: "食品科学与工程", aliases: ["食品", "食工", "生物质科学与工程"], coreCourses: ["食品化学", "食品工程原理", "生物化学", "微生物学", "物理化学"], foundationCourses: ["无机及分析化学", "有机化学", "高等数学", "生物统计学"] },
  { college: "食品科学与营养工程学院", major: "食品质量与安全", aliases: ["食安", "食品营养"], coreCourses: ["食品化学", "微生物学", "生物化学", "无机及分析化学", "生物统计学"], foundationCourses: ["有机化学", "高等数学", "大学英语"] },
  { college: "食品科学与营养工程学院", major: "葡萄与葡萄酒工程", aliases: ["葡萄酒", "酿酒工程", "烟台葡萄酒"], coreCourses: ["食品工程原理", "食品化学", "微生物学", "植物生理学", "生物化学"], foundationCourses: ["无机及分析化学", "有机化学", "大学英语"] },

  // 9. 工学院
  { college: "工学院", major: "机械设计制造及其自动化", aliases: ["机制", "机械"], coreCourses: ["画法几何与工程制图", "理论力学", "材料力学", "机械设计基础", "液压与气压传动"], foundationCourses: ["高等数学", "线性代数", "大学物理", "C语言程序设计"] },
  { college: "工学院", major: "农业机械化及其自动化", aliases: ["农机", "农业智能装备工程"], coreCourses: ["画法几何与工程制图", "理论力学", "材料力学", "机械设计基础", "自动控制原理"], foundationCourses: ["高等数学", "大学物理", "C语言程序设计"] },
  { college: "工学院", major: "车辆工程", aliases: ["车辆"], coreCourses: ["画法几何与工程制图", "理论力学", "材料力学", "机械设计基础", "自动控制原理"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "工学院", major: "能源与动力工程", aliases: ["能动", "热能"], coreCourses: ["工程热力学与传热学", "水力学", "画法几何与工程制图", "理论力学", "自动控制原理"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "工学院", major: "工业设计", aliases: ["工设"], coreCourses: ["画法几何与工程制图", "机械设计基础", "软件工程", "管理学原理"], foundationCourses: ["高等数学", "大学英语", "习近平新时代中国特色社会主义思想概论"] },

  // 10. 水利与土木工程学院（水院）
  { college: "水利与土木工程学院", major: "农业水利工程", aliases: ["农水", "水院"], coreCourses: ["水力学", "理论力学", "材料力学", "画法几何与工程制图", "结构力学"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "水利与土木工程学院", major: "水利水电工程", aliases: ["水电"], coreCourses: ["水力学", "理论力学", "材料力学", "结构力学", "画法几何与工程制图"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计"] },
  { college: "水利与土木工程学院", major: "土木工程", aliases: ["土木"], coreCourses: ["理论力学", "材料力学", "结构力学", "画法几何与工程制图", "水力学"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "水利与土木工程学院", major: "农业建筑环境与能源工程", aliases: ["农建"], coreCourses: ["农业建筑环境与能源工程概论", "工程热力学与传热学", "结构力学", "材料力学", "画法几何与工程制图"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },
  { college: "水利与土木工程学院", major: "城乡规划", aliases: ["城规", "烟台城规"], coreCourses: ["城乡规划原理", "画法几何与工程制图", "地理信息系统", "农业生态学"], foundationCourses: ["高等数学", "社会学研究方法", "大学英语"] },

  // 11. 信息与电气工程学院（信电）
  { college: "信息与电气工程学院", major: "计算机科学与技术", aliases: ["计科", "计算机"], coreCourses: ["数据结构与算法", "计算机组成原理", "操作系统", "计算机网络", "数据库系统原理", "软件工程"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "C语言程序设计", "Python程序设计"] },
  { college: "信息与电气工程学院", major: "数据科学与大数据技术", aliases: ["大数据", "数据科学"], coreCourses: ["数据结构与算法", "人工智能与机器学习", "数据库系统原理", "Python程序设计", "概率论与数理统计"], foundationCourses: ["高等数学", "线性代数", "数学分析", "大学英语"] },
  { college: "信息与电气工程学院", major: "人工智能", aliases: ["AI", "智能科学"], coreCourses: ["人工智能与机器学习", "数据结构与算法", "Python程序设计", "信号与系统", "自动控制原理"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "C语言程序设计"] },
  { college: "信息与电气工程学院", major: "电子信息工程", aliases: ["电信", "电子信息"], coreCourses: ["电路与电子技术", "信号与系统", "通信原理", "C语言程序设计", "数据结构与算法"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学物理"] },
  { college: "信息与电气工程学院", major: "通信工程", aliases: ["通信"], coreCourses: ["信号与系统", "通信原理", "电路与电子技术", "计算机网络", "C语言程序设计"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学物理"] },
  { college: "信息与电气工程学院", major: "电气工程及其自动化", aliases: ["电气"], coreCourses: ["电路与电子技术", "自动控制原理", "信号与系统", "C语言程序设计"], foundationCourses: ["高等数学", "线性代数", "大学物理", "大学物理实验"] },
  { college: "信息与电气工程学院", major: "自动化", aliases: ["自控"], coreCourses: ["自动控制原理", "电路与电子技术", "信号与系统", "数据结构与算法"], foundationCourses: ["高等数学", "线性代数", "大学物理", "Python程序设计"] },
  { college: "信息与电气工程学院", major: "智慧农业", aliases: ["智慧农业"], coreCourses: ["Python程序设计", "人工智能与机器学习", "现代农业概论", "植物生理学", "地理信息系统"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },

  // 12. 萨里学院（中英萨里大学联合学院）
  { college: "萨里学院", major: "计算机科学与技术（萨里学院）", aliases: ["萨里计科", "萨里计算机", "萨里联合学院"], coreCourses: ["数据结构与算法", "操作系统", "计算机网络", "数据库系统原理", "软件工程", "人工智能与机器学习"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学英语"] },
  { college: "萨里学院", major: "人工智能（萨里学院）", aliases: ["萨里AI", "萨里人工智能"], coreCourses: ["人工智能与机器学习", "数据结构与算法", "Python程序设计", "信号与系统", "概率论与数理统计"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },
  { college: "萨里学院", major: "电子信息工程（萨里学院）", aliases: ["萨里电信", "萨里电子"], coreCourses: ["电路与电子技术", "信号与系统", "通信原理", "C语言程序设计", "计算机网络"], foundationCourses: ["高等数学", "线性代数", "大学物理", "大学英语"] },

  // 13. 理学院
  { college: "理学院", major: "数学与应用数学", aliases: ["数学", "数应"], coreCourses: ["数学分析", "高等代数", "解析几何", "概率论与数理统计"], foundationCourses: ["Python程序设计", "大学英语", "习近平新时代中国特色社会主义思想概论"] },
  { college: "理学院", major: "应用物理学", aliases: ["物理", "应物"], coreCourses: ["大学物理", "大学物理实验", "高等数学", "线性代数", "电路与电子技术"], foundationCourses: ["Python程序设计", "大学英语"] },
  { college: "理学院", major: "应用化学", aliases: ["化学", "应化", "分子科学"], coreCourses: ["无机及分析化学", "有机化学", "物理化学", "大学物理实验"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },
  { college: "理学院", major: "统计学", aliases: ["统计"], coreCourses: ["数学分析", "高等代数", "概率论与数理统计", "计量经济学", "生物统计学"], foundationCourses: ["Python程序设计", "大学英语"] },
  { college: "理学院", major: "工程力学", aliases: ["力学"], coreCourses: ["工程力学", "理论力学", "材料力学", "结构力学", "水力学"], foundationCourses: ["高等数学", "线性代数", "大学物理"] },

  // 14. 经济管理学院
  { college: "经济管理学院", major: "经济学", aliases: ["经济"], coreCourses: ["微观经济学", "宏观经济学", "计量经济学", "管理学原理", "农业经济学"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学英语"] },
  { college: "经济管理学院", major: "金融学", aliases: ["金融"], coreCourses: ["微观经济学", "宏观经济学", "计量经济学", "会计学与财务管理", "概率论与数理统计"], foundationCourses: ["高等数学", "线性代数", "大学英语"] },
  { college: "经济管理学院", major: "国际经济与贸易", aliases: ["国贸"], coreCourses: ["微观经济学", "宏观经济学", "农业经济学", "计量经济学", "大学英语"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计"] },
  { college: "经济管理学院", major: "农林经济管理", aliases: ["农经", "农业经济"], coreCourses: ["微观经济学", "宏观经济学", "管理学原理", "农业经济学", "计量经济学"], foundationCourses: ["高等数学", "概率论与数理统计", "现代农业概论"] },
  { college: "经济管理学院", major: "工商管理", aliases: ["工管", "会计学", "财务管理", "市场营销"], coreCourses: ["管理学原理", "会计学与财务管理", "微观经济学", "宏观经济学", "计量经济学"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计", "大学英语"] },

  // 15. 人文与发展学院
  { college: "人文与发展学院", major: "法学", aliases: ["法律"], coreCourses: ["法学基础与民商法", "社会学研究方法", "微观经济学"], foundationCourses: ["大学英语", "马克思主义基本原理", "习近平新时代中国特色社会主义思想概论"] },
  { college: "人文与发展学院", major: "社会学", aliases: ["人发"], coreCourses: ["社会学研究方法", "管理学原理", "微观经济学", "农业经济学"], foundationCourses: ["大学英语", "马克思主义基本原理", "习近平新时代中国特色社会主义思想概论"] },
  { college: "人文与发展学院", major: "传播学", aliases: ["媒体", "新闻传播"], coreCourses: ["社会学研究方法", "管理学原理", "法学基础与民商法"], foundationCourses: ["大学英语", "马克思主义基本原理", "习近平新时代中国特色社会主义思想概论"] },
  { college: "人文与发展学院", major: "农村区域发展", aliases: ["农发", "发展学"], coreCourses: ["农业经济学", "社会学研究方法", "管理学原理", "现代农业概论"], foundationCourses: ["大学英语", "马克思主义基本原理", "习近平新时代中国特色社会主义思想概论"] },
  { college: "人文与发展学院", major: "英语", aliases: ["外语"], coreCourses: ["大学英语", "社会学研究方法"], foundationCourses: ["马克思主义基本原理", "习近平新时代中国特色社会主义思想概论"] },

  // 16. 国际学院（国院中外合作）
  { college: "国际学院", major: "国际经济与贸易（国际学院）", aliases: ["国院国贸", "UCD国贸", "国院"], coreCourses: ["微观经济学", "宏观经济学", "农业经济学", "计量经济学", "大学英语"], foundationCourses: ["高等数学", "线性代数", "概率论与数理统计"] },
  { college: "国际学院", major: "传播学（国际学院）", aliases: ["国院传播", "UCD传播"], coreCourses: ["社会学研究方法", "管理学原理", "大学英语", "微观经济学"], foundationCourses: ["习近平新时代中国特色社会主义思想概论", "马克思主义基本原理"] },
  { college: "国际学院", major: "农林经济管理（国际学院）", aliases: ["国院农经", "OSU农经"], coreCourses: ["农业经济学", "微观经济学", "宏观经济学", "管理学原理", "大学英语"], foundationCourses: ["高等数学", "概率论与数理统计", "现代农业概论"] },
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
